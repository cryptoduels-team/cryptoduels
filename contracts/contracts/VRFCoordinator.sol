// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {VRF} from "./vendor/VRF.sol";

/**
 * @title VRFCoordinator
 * @notice Self-operated VRF coordinator (ADR-0034): commits an oracle key and
 *         fulfills randomness requests with ECVRF proofs verified on chain.
 *         Non-upgradeable, no funds at rest beyond in-flight request fees.
 * @dev Interface parity with the production coordinator is contractual: the
 *      vault calls `requestRandomSeed(uint256,uint256,address,address)` via
 *      abi-encoded selector (VRFConsumer.sol enforces it) and receives
 *      `rawFulfillRandomSeed(bytes32,uint256)`. The proof is bound to the
 *      request by using `uint256(reqHash)` as the ECVRF input, so a proof can
 *      never be replayed onto a different request. If the consumer callback
 *      fails the seed is still consumed — the ADR-0033 settle ladder covers
 *      that liveness case, exactly like the production coordinator.
 */
contract VRFCoordinator is Ownable, VRF {
    constructor(address initialOwner) Ownable(initialOwner) {}

    error NoSuchRequest(bytes32 reqHash);
    error AlreadyFulfilled(bytes32 reqHash);
    error ProofKeyMismatch(bytes32 proofKeyHash, bytes32 committedKeyHash);
    error SeedMismatch(uint256 proofSeed, uint256 reqSeed);
    error UnauthorizedConsumer(address caller, address expected);
    error ZeroFee();
    error ZeroGasLimit();
    error ZeroRefundAddress();
    error PkNotOnCurve();

    event OracleKeySet(uint256[2] pk);
    event RandomSeedRequested(
        bytes32 indexed reqHash, address indexed consumer, uint256 nonce, uint256 callbackGasLimit, uint256 gasPrice, uint256 fee
    );
    event RandomSeedFulfilled(
        bytes32 indexed reqHash, uint256 seed, uint256 paymentAmount, uint256 refundAmount, bool callbackSucceeded
    );
    event RefundFailed(address indexed recipient, uint256 amount);

    struct RequestStatus {
        address consumer;
        address refundAddress;
        uint256 nonce;
        uint256 callbackGasLimit;
        uint256 gasPrice;
        uint256 paidFee;
        bool fulfilled;
        uint256 seed;
    }

    uint256[2] public oraclePk;
    bytes32 public keyHash;
    mapping(bytes32 reqHash => RequestStatus status) private _requests;
    mapping(address consumer => uint256 nonce) private _consumerNonces;

    /// @notice Register the oracle key. The committed `keyHash` lets anyone
    ///         verify which key may serve requests (S2).
    function setOracleKey(uint256[2] memory pk) external onlyOwner {
        // Custom error (not a require string) per the file's own convention:
        // every user-reachable guard reverts typed. VRF.sol keeps its string
        // requires — it is vendored verbatim from Chainlink and must not be
        // edited.
        if (!isOnCurve(pk)) revert PkNotOnCurve();
        oraclePk = pk;
        keyHash = keccak256(abi.encode(pk));
        emit OracleKeySet(pk);
    }

    /// @notice Request randomness. Caller pays the fee up front (S5) and is
    ///         refunded everything the fulfiller does not spend.
    /// @return reqHash The request id — also the ECVRF input the proof must
    ///         commit to, binding each proof to exactly one request (S3).
    function requestRandomSeed(
        uint256 callbackGasLimit,
        uint256 gasPrice,
        address consumer,
        address refundAddress
    ) external payable returns (bytes32 reqHash) {
        if (msg.sender != consumer) revert UnauthorizedConsumer(msg.sender, consumer);
        if (msg.value == 0) revert ZeroFee();
        if (callbackGasLimit == 0) revert ZeroGasLimit();
        // A zero refund address burns the unspent-fee refund forever; both
        // current callers pass msg.sender, but the coordinator is a reusable
        // contract and must not trust its callers to know this.
        if (refundAddress == address(0)) revert ZeroRefundAddress();

        uint256 nonce = _consumerNonces[consumer]++;
        reqHash = keccak256(
            abi.encode(
                block.chainid,
                address(this),
                consumer,
                nonce,
                callbackGasLimit,
                gasPrice,
                msg.value,
                refundAddress,
                block.number
            )
        );

        _requests[reqHash] = RequestStatus({
            consumer: consumer,
            refundAddress: refundAddress,
            nonce: nonce,
            callbackGasLimit: callbackGasLimit,
            gasPrice: gasPrice,
            paidFee: msg.value,
            fulfilled: false,
            seed: 0
        });

        emit RandomSeedRequested(reqHash, consumer, nonce, callbackGasLimit, gasPrice, msg.value);
    }

    /// @notice Fulfill a request with a valid ECVRF proof. Permissionless: any
    ///         account may deliver the proof and is paid from the escrowed fee.
    /// @dev Delivers the seed even if the consumer callback reverts; the seed
    ///      is consumed either way (production-coordinator semantics).
    function fulfillRandomSeed(VRF.Proof memory proof, bytes32 reqHash) external {
        uint256 startGas = gasleft();
        RequestStatus storage request = _requests[reqHash];
        if (request.consumer == address(0)) revert NoSuchRequest(reqHash);
        if (request.fulfilled) revert AlreadyFulfilled(reqHash);
        bytes32 proofKeyHash = keccak256(abi.encode(proof.pk));
        if (proofKeyHash != keyHash) revert ProofKeyMismatch(proofKeyHash, keyHash);
        if (proof.seed != uint256(reqHash)) revert SeedMismatch(proof.seed, uint256(reqHash));

        // Verifies the proof and derives the seed. Reverts on failure.
        uint256 seed = randomValueFromVRFProof(proof, uint256(reqHash));

        // Effects before any interaction.
        request.fulfilled = true;
        request.seed = seed;

        uint256 gasUsed = startGas - gasleft();
        uint256 paymentAmount = gasUsed * request.gasPrice;
        if (paymentAmount > request.paidFee) paymentAmount = request.paidFee;

        // Interactions: fulfiller, refund, consumer callback (last, capped).
        (bool paid,) = payable(msg.sender).call{value: paymentAmount}("");
        if (!paid) emit RefundFailed(msg.sender, paymentAmount);

        uint256 refundAmount = request.paidFee - paymentAmount;
        if (refundAmount != 0) {
            (bool sent,) = payable(request.refundAddress).call{value: refundAmount}("");
            if (!sent) emit RefundFailed(request.refundAddress, refundAmount);
        }

        bool callbackSucceeded;
        (callbackSucceeded,) = request.consumer.call{
            gas: request.callbackGasLimit
        }(abi.encodeWithSignature("rawFulfillRandomSeed(bytes32,uint256)", reqHash, seed));

        emit RandomSeedFulfilled(reqHash, seed, paymentAmount, refundAmount, callbackSucceeded);
    }

    /// @notice Full request state; `seed` is 0 until fulfilled (idempotency
    ///         view for consumers and the keeper service).
    function getRequest(bytes32 reqHash) external view returns (RequestStatus memory) {
        return _requests[reqHash];
    }
}
