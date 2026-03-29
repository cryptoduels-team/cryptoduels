export const Artifact_CryptoDuelsVault = /** @type {const} **/ ({
  "contractName": "CryptoDuelsVault",
  "sourceName": "contracts/CryptoDuelsVault.sol",
  "abi": [
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "_vrfCoordinator",
          "type": "address"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "constructor"
    },
    {
      "inputs": [],
      "name": "AccessControlBadConfirmation",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "account",
          "type": "address"
        },
        {
          "internalType": "bytes32",
          "name": "neededRole",
          "type": "bytes32"
        }
      ],
      "name": "AccessControlUnauthorizedAccount",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "target",
          "type": "address"
        }
      ],
      "name": "AddressEmptyCode",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "duelId",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "currentBlock",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "requiredBlock",
          "type": "uint256"
        }
      ],
      "name": "CancelTooEarly",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "duelId",
          "type": "uint256"
        },
        {
          "internalType": "enum CryptoDuelsVault.DuelStatus",
          "name": "currentStatus",
          "type": "uint8"
        }
      ],
      "name": "DuelNotActive",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "implementation",
          "type": "address"
        }
      ],
      "name": "ERC1967InvalidImplementation",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "ERC1967NonPayable",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "EnforcedPause",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "ExpectedPause",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "FailedCall",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint16",
          "name": "feeBps",
          "type": "uint16"
        },
        {
          "internalType": "uint16",
          "name": "maxFeeBps",
          "type": "uint16"
        }
      ],
      "name": "FeeBpsTooHigh",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "FeeReceiverImmutable",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "player",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "required",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "available",
          "type": "uint256"
        }
      ],
      "name": "InsufficientBalance",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "InvalidInitialization",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint8",
          "name": "tier",
          "type": "uint8"
        }
      ],
      "name": "InvalidTier",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "duelId",
          "type": "uint256"
        },
        {
          "internalType": "address",
          "name": "caller",
          "type": "address"
        }
      ],
      "name": "NotDuelParticipant",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "NotInitializing",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "have",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "want",
          "type": "address"
        }
      ],
      "name": "OnlyCoordinatorCanFulfill",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "player",
          "type": "address"
        }
      ],
      "name": "PlayerInDuel",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "ReentrancyGuardReentrantCall",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "token",
          "type": "address"
        }
      ],
      "name": "SafeERC20FailedOperation",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint8",
          "name": "tier",
          "type": "uint8"
        }
      ],
      "name": "TierNotActive",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "UUPSUnauthorizedCallContext",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "slot",
          "type": "bytes32"
        }
      ],
      "name": "UUPSUnsupportedProxiableUUID",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "ZeroAddress",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "ZeroAmount",
      "type": "error"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "player",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "Deposited",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "uint256",
          "name": "duelId",
          "type": "uint256"
        }
      ],
      "name": "DuelCancelled",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "uint256",
          "name": "duelId",
          "type": "uint256"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "player1",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "player2",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint8",
          "name": "gameType",
          "type": "uint8"
        },
        {
          "indexed": false,
          "internalType": "uint8",
          "name": "tier",
          "type": "uint8"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "DuelCreated",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "uint256",
          "name": "duelId",
          "type": "uint256"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "winner",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "seed",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint8",
          "name": "gameType",
          "type": "uint8"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "prize",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "fee",
          "type": "uint256"
        }
      ],
      "name": "DuelResolved",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "oldReceiver",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "newReceiver",
          "type": "address"
        }
      ],
      "name": "FeeReceiverOpsUpdated",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "oldResolver",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "newResolver",
          "type": "address"
        }
      ],
      "name": "GameResolverUpdated",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": false,
          "internalType": "uint64",
          "name": "version",
          "type": "uint64"
        }
      ],
      "name": "Initialized",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": false,
          "internalType": "address",
          "name": "account",
          "type": "address"
        }
      ],
      "name": "Paused",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "role",
          "type": "bytes32"
        },
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "previousAdminRole",
          "type": "bytes32"
        },
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "newAdminRole",
          "type": "bytes32"
        }
      ],
      "name": "RoleAdminChanged",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "role",
          "type": "bytes32"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "account",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "sender",
          "type": "address"
        }
      ],
      "name": "RoleGranted",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "bytes32",
          "name": "role",
          "type": "bytes32"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "account",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "sender",
          "type": "address"
        }
      ],
      "name": "RoleRevoked",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "uint8",
          "name": "tierId",
          "type": "uint8"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        },
        {
          "indexed": false,
          "internalType": "uint16",
          "name": "feeBps",
          "type": "uint16"
        },
        {
          "indexed": false,
          "internalType": "bool",
          "name": "active",
          "type": "bool"
        }
      ],
      "name": "TierUpdated",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": false,
          "internalType": "address",
          "name": "account",
          "type": "address"
        }
      ],
      "name": "Unpaused",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "implementation",
          "type": "address"
        }
      ],
      "name": "Upgraded",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "player",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "Withdrawn",
      "type": "event"
    },
    {
      "inputs": [],
      "name": "CANCEL_DELAY",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "DEFAULT_ADMIN_ROLE",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "MAX_FEE_BPS",
      "outputs": [
        {
          "internalType": "uint16",
          "name": "",
          "type": "uint16"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "OPERATOR_ROLE",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "UPGRADE_INTERFACE_VERSION",
      "outputs": [
        {
          "internalType": "string",
          "name": "",
          "type": "string"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "name": "balances",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "duelId",
          "type": "uint256"
        }
      ],
      "name": "cancelDuel",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "p1",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "p2",
          "type": "address"
        },
        {
          "internalType": "uint8",
          "name": "gameType",
          "type": "uint8"
        },
        {
          "internalType": "uint8",
          "name": "tierId",
          "type": "uint8"
        }
      ],
      "name": "createDuel",
      "outputs": [],
      "stateMutability": "payable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "deposit",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "duelCounter",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "name": "duels",
      "outputs": [
        {
          "internalType": "address",
          "name": "player1",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "player2",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        },
        {
          "internalType": "uint8",
          "name": "gameType",
          "type": "uint8"
        },
        {
          "internalType": "uint8",
          "name": "tier",
          "type": "uint8"
        },
        {
          "internalType": "enum CryptoDuelsVault.DuelStatus",
          "name": "status",
          "type": "uint8"
        },
        {
          "internalType": "uint256",
          "name": "createdBlock",
          "type": "uint256"
        },
        {
          "internalType": "bytes32",
          "name": "vrfRequestHash",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "feeReceiverOps",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "feeReceiverRON",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "feeReceiverTreasury",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "gameResolver",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "role",
          "type": "bytes32"
        }
      ],
      "name": "getRoleAdmin",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "role",
          "type": "bytes32"
        },
        {
          "internalType": "address",
          "name": "account",
          "type": "address"
        }
      ],
      "name": "grantRole",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "role",
          "type": "bytes32"
        },
        {
          "internalType": "address",
          "name": "account",
          "type": "address"
        }
      ],
      "name": "hasRole",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "name": "inDuel",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "_owner",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "_operator",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "_feeRON",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "_feeTreasury",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "_feeOps",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "_gameResolver",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "_usdc",
          "type": "address"
        }
      ],
      "name": "initialize",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "pause",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "paused",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "proxiableUUID",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "reqHash",
          "type": "bytes32"
        },
        {
          "internalType": "uint256",
          "name": "randomSeed",
          "type": "uint256"
        }
      ],
      "name": "rawFulfillRandomSeed",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "role",
          "type": "bytes32"
        },
        {
          "internalType": "address",
          "name": "callerConfirmation",
          "type": "address"
        }
      ],
      "name": "renounceRole",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "role",
          "type": "bytes32"
        },
        {
          "internalType": "address",
          "name": "account",
          "type": "address"
        }
      ],
      "name": "revokeRole",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "_feeOps",
          "type": "address"
        }
      ],
      "name": "setFeeReceiverOps",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "_resolver",
          "type": "address"
        }
      ],
      "name": "setGameResolver",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint8",
          "name": "tierId",
          "type": "uint8"
        },
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        },
        {
          "internalType": "uint16",
          "name": "feeBps",
          "type": "uint16"
        },
        {
          "internalType": "bool",
          "name": "active",
          "type": "bool"
        }
      ],
      "name": "setTier",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes4",
          "name": "interfaceId",
          "type": "bytes4"
        }
      ],
      "name": "supportsInterface",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint8",
          "name": "",
          "type": "uint8"
        }
      ],
      "name": "tiers",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        },
        {
          "internalType": "uint16",
          "name": "feeBps",
          "type": "uint16"
        },
        {
          "internalType": "bool",
          "name": "active",
          "type": "bool"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "totalEscrow",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "unpause",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "newImplementation",
          "type": "address"
        },
        {
          "internalType": "bytes",
          "name": "data",
          "type": "bytes"
        }
      ],
      "name": "upgradeToAndCall",
      "outputs": [],
      "stateMutability": "payable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "usdc",
      "outputs": [
        {
          "internalType": "contract IERC20",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "vrfCoordinator",
      "outputs": [
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "bytes32",
          "name": "",
          "type": "bytes32"
        }
      ],
      "name": "vrfRequestToDuelId",
      "outputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "withdraw",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "stateMutability": "payable",
      "type": "receive"
    }
  ],
  "bytecode": "0x60c060405230608052348015610013575f5ffd5b506040516129ae3803806129ae83398101604081905261003291610123565b8060017f9b779b17422d0df92223018b32b4d1fa46e071723d6817e2486d003becc55f00556001600160a01b031660a05261006b610071565b50610150565b7ff0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00805468010000000000000000900460ff16156100c15760405163f92ee8a960e01b815260040160405180910390fd5b80546001600160401b03908116146101205780546001600160401b0319166001600160401b0390811782556040519081527fc7f505b2f371ae2175ee4913f4499e1f2633a7b5936321eed1cdaeb6115181d29060200160405180910390a15b50565b5f60208284031215610133575f5ffd5b81516001600160a01b0381168114610149575f5ffd5b9392505050565b60805160a05161281a6101945f395f818161059d0152818161112701528181611169015261190801525f8181611a4501528181611a6e0152611baf015261281a5ff3fe608060405260043610610220575f3560e01c806379bfa2e81161011e578063c2e4a97b116100a8578063d55be8c61161006d578063d55be8c614610706578063d9c312f41461072e578063e4557f7e1461074d578063f273b15d1461076c578063f5b541a61461078b575f5ffd5b8063c2e4a97b1461061d578063c83bf4f61461063c578063d1d799741461065b578063d1ebdb0d146106bc578063d547741f146106e7575f5ffd5b8063a217fddf116100ee578063a217fddf14610567578063a3d898441461057a578063a3e56fa81461058f578063ad3cb1cc146105c1578063b6b55f25146105fe575f5ffd5b806379bfa2e8146104905780638456cb59146104af578063859a62d0146104c357806391d1485414610548575f5ffd5b80633736bec3116101aa5780634f1ef2861161016f5780634f1ef2861461041357806352d1902d14610426578063542dc2a61461043a5780635c975abb146104595780637496c5a61461047c575f5ffd5b80633736bec3146103815780633e413bee146103af5780633f4ba83a146103cd5780634135f69a146103e15780634df6a34c146103f4575f5ffd5b806327e235e3116101f057806327e235e3146102d85780632e1a7d4d146103035780632f2ff15d14610324578063358764761461034357806336568abe14610362575f5ffd5b806301ffc9a71461022b578063030758cd1461025f5780631570376e14610296578063248a9ca3146102b9575f5ffd5b3661022757005b5f5ffd5b348015610236575f5ffd5b5061024a6102453660046122f2565b6107be565b60405190151581526020015b60405180910390f35b34801561026a575f5ffd5b5060045461027e906001600160a01b031681565b6040516001600160a01b039091168152602001610256565b3480156102a1575f5ffd5b506102ab60055481565b604051908152602001610256565b3480156102c4575f5ffd5b506102ab6102d3366004612320565b6107f4565b3480156102e3575f5ffd5b506102ab6102f2366004612352565b60066020525f908152604090205481565b34801561030e575f5ffd5b5061032261031d366004612320565b610814565b005b34801561032f575f5ffd5b5061032261033e36600461236b565b610904565b34801561034e575f5ffd5b5061032261035d366004612395565b610926565b34801561036d575f5ffd5b5061032261037c36600461236b565b610bc8565b34801561038c575f5ffd5b5061024a61039b366004612352565b600a6020525f908152604090205460ff1681565b3480156103ba575f5ffd5b505f5461027e906001600160a01b031681565b3480156103d8575f5ffd5b50610322610c00565b6103226103ef366004612424565b610c12565b3480156103ff575f5ffd5b5060025461027e906001600160a01b031681565b61032261042136600461248d565b6110e2565b348015610431575f5ffd5b506102ab611101565b348015610445575f5ffd5b50610322610454366004612551565b61111c565b348015610464575f5ffd5b505f5160206127a55f395f51905f525460ff1661024a565b348015610487575f5ffd5b506102ab606481565b34801561049b575f5ffd5b506103226104aa366004612571565b6111a0565b3480156104ba575f5ffd5b506103226112ae565b3480156104ce575f5ffd5b506105346104dd366004612320565b60076020525f90815260409020805460018201546002830154600384015460048501546005909501546001600160a01b03948516959490931693919260ff8083169361010084048216936201000090049091169188565b6040516102569897969594939291906125f4565b348015610553575f5ffd5b5061024a61056236600461236b565b6112c0565b348015610572575f5ffd5b506102ab5f81565b348015610585575f5ffd5b506102ab600b5481565b34801561059a575f5ffd5b507f000000000000000000000000000000000000000000000000000000000000000061027e565b3480156105cc575f5ffd5b506105f1604051806040016040528060058152602001640352e302e360dc1b81525081565b6040516102569190612648565b348015610609575f5ffd5b50610322610618366004612320565b6112f6565b348015610628575f5ffd5b50610322610637366004612352565b6113ab565b348015610647575f5ffd5b5060035461027e906001600160a01b031681565b348015610666575f5ffd5b5061069c61067536600461267d565b60096020525f90815260409020805460019091015461ffff81169062010000900460ff1683565b6040805193845261ffff9092166020840152151590820152606001610256565b3480156106c7575f5ffd5b506102ab6106d6366004612320565b60086020525f908152604090205481565b3480156106f2575f5ffd5b5061032261070136600461236b565b61142e565b348015610711575f5ffd5b5061071b6103e881565b60405161ffff9091168152602001610256565b348015610739575f5ffd5b50610322610748366004612320565b61144a565b348015610758575f5ffd5b50610322610767366004612352565b611644565b348015610777575f5ffd5b5060015461027e906001600160a01b031681565b348015610796575f5ffd5b506102ab7f97667070c54ef182b0f5858b034beac1b6f3089aa2d3188bb1e8929f4fa9b92981565b5f6001600160e01b03198216637965db0b60e01b14806107ee57506301ffc9a760e01b6001600160e01b03198316145b92915050565b5f9081525f5160206127855f395f51905f52602052604090206001015490565b61081c6116c7565b805f0361083c57604051631f2a200560e01b815260040160405180910390fd5b335f90815260066020526040902054818110156108815760405163db42144d60e01b815233600482015260248101839052604481018290526064015b60405180910390fd5b61088b82826126ac565b335f8181526006602052604081209290925590546108b5916001600160a01b0390911690846116e2565b60405182815233907f7084f5476618d8e60b11ef0d7d3f06914655adb8793e28ff7f018d4c76d505d59060200160405180910390a25061090160015f5160206127c55f395f51905f5255565b50565b61090d826107f4565b61091681611717565b6109208383611721565b50505050565b5f61092f6117c9565b805490915060ff600160401b820416159067ffffffffffffffff165f811580156109565750825b90505f8267ffffffffffffffff1660011480156109725750303b155b905081158015610980575080155b1561099e5760405163f92ee8a960e01b815260040160405180910390fd5b845467ffffffffffffffff1916600117855583156109c857845460ff60401b1916600160401b1785555b6001600160a01b038c166109ef5760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038b16610a165760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038a16610a3d5760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038916610a645760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038816610a8b5760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038716610ab25760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038616610ad95760405163d92e233d60e01b815260040160405180910390fd5b610ae16117f1565b610ae96117f1565b610af35f8d611721565b50610b1e7f97667070c54ef182b0f5858b034beac1b6f3089aa2d3188bb1e8929f4fa9b9298c611721565b50600280546001600160a01b03199081166001600160a01b038d8116919091179092556003805482168c84161790556004805482168b84161790556001805482168a84161790555f80549091169188169190911790558315610bba57845460ff60401b19168555604051600181527fc7f505b2f371ae2175ee4913f4499e1f2633a7b5936321eed1cdaeb6115181d29060200160405180910390a15b505050505050505050505050565b6001600160a01b0381163314610bf15760405163334bd91960e11b815260040160405180910390fd5b610bfb82826117fb565b505050565b5f610c0a81611717565b610901611874565b7f97667070c54ef182b0f5858b034beac1b6f3089aa2d3188bb1e8929f4fa9b929610c3c81611717565b610c446118d3565b610c4c6116c7565b60ff8083165f9081526009602090815260408083208151606081018352815480825260019092015461ffff81169482019490945262010000909304909416151590820152919003610cb557604051635e50d4ab60e11b815260ff84166004820152602401610878565b8060400151610cdc57604051639ed9310d60e01b815260ff84166004820152602401610878565b6001600160a01b0386161580610cf957506001600160a01b038516155b15610d175760405163d92e233d60e01b815260040160405180910390fd5b80516001600160a01b0387165f90815260066020526040902054811115610d7a576001600160a01b0387165f818152600660205260409081902054905163db42144d60e01b81526004810192909252602482018390526044820152606401610878565b6001600160a01b0386165f90815260066020526040902054811115610ddb576001600160a01b0386165f818152600660205260409081902054905163db42144d60e01b81526004810192909252602482018390526044820152606401610878565b6001600160a01b0387165f908152600a602052604090205460ff1615610e1f576040516306a0938160e41b81526001600160a01b0388166004820152602401610878565b6001600160a01b0386165f908152600a602052604090205460ff1615610e63576040516306a0938160e41b81526001600160a01b0387166004820152602401610878565b6001600160a01b0387165f9081526006602052604081208054839290610e8a9084906126ac565b90915550506001600160a01b0386165f9081526006602052604081208054839290610eb69084906126ac565b90915550506001600160a01b038781165f908152600a60205260408082208054600160ff199182168117909255938a16835291208054909216179055610efd8160026126bf565b600b5f828254610f0d91906126d6565b909155505060058054600101908190555f610f294860026126bf565b610f38906404a817c8006126d6565b90505f610f4a346207a1208433611903565b60408051610100810182526001600160a01b03808e1682528c16602082015290810186905260ff808b1660608301528916608082015290915060a08101600181524360208083019190915260409182018490525f86815260078252829020835181546001600160a01b039182166001600160a01b03199182161783559285015160018301805491909216931692909217909155908201516002820155606082015160038083018054608086015160ff9081166101000261ffff199092169416939093179290921780835560a0850151929162ff000019909116906201000090849081111561103a5761103a6125c0565b021790555060c0820151600482015560e0909101516005909101555f81815260086020908152604091829020859055815160ff808c1682528a16918101919091529081018590526001600160a01b038a811691908c169085907fb77f6d0d7fe2cd0b82a1a75bab951d2c13baf062f0e24be650ce2e602326827a9060600160405180910390a450505050506110db60015f5160206127c55f395f51905f5255565b5050505050565b6110ea611a3a565b6110f382611ade565b6110fd8282611ae8565b5050565b5f61110a611ba4565b505f5160206127655f395f51905f5290565b336001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146111965760405163073e64fd60e21b81523360048201526001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000166024820152604401610878565b6110fd8282611bed565b5f6111aa81611717565b8460ff165f036111d257604051635e50d4ab60e11b815260ff86166004820152602401610878565b6103e861ffff84161115611207576040516384c6b9b560e01b815261ffff841660048201526103e86024820152604401610878565b604080516060808201835286825261ffff868116602080850182815288151586880181815260ff8e165f818152600986528a90209851895592516001909801805491511515620100000262ffffff1990921698909616979097179690961790935585518a8152908101919091529384019290925290917e1a3607561fdd1e2a8ff98ad38bf5b3138a008224bb47f46726d3e8c1f32176910160405180910390a25050505050565b5f6112b881611717565b610901611e84565b5f9182525f5160206127855f395f51905f52602090815260408084206001600160a01b0393909316845291905290205460ff1690565b6112fe6116c7565b6113066118d3565b805f0361132657604051631f2a200560e01b815260040160405180910390fd5b335f90815260066020526040812080548392906113449084906126d6565b90915550505f54611360906001600160a01b0316333084611ecc565b60405181815233907f2da466a7b24304f47e87fa2e1e5a81b9831ce54fec19055ce277ca2f39ba42c49060200160405180910390a261090160015f5160206127c55f395f51905f5255565b5f6113b581611717565b6001600160a01b0382166113dc5760405163d92e233d60e01b815260040160405180910390fd5b600180546001600160a01b038481166001600160a01b0319831681179093556040519116919082907f7e522393628591555dfdbb9c20565ccab1b36f2ad4eb5d0a77a51e1628bb1a5a905f90a3505050565b611437826107f4565b61144081611717565b61092083836117fb565b6114526116c7565b5f818152600760205260409020600160038281015462010000900460ff1690811115611480576114806125c0565b146114b357818160030160029054906101000a900460ff16604051636c89bb0760e01b81526004016108789291906126e9565b80546001600160a01b031633148015906114da575060018101546001600160a01b03163314155b1561150157604051631cbbd2c360e31b815260048101839052336024820152604401610878565b5f6064826004015461151391906126d6565b905080431161154557604051635ec4cb4b60e01b81526004810184905243602482015260448101829052606401610878565b60038201805462ff000019166203000017905581546001600160a01b039081165f908152600a60209081526040808320805460ff19908116909155600187015485168452818420805490911690556002860154865490941683526006909152812080549091906115b69084906126d6565b9091555050600282015460018301546001600160a01b03165f90815260066020526040812080549091906115eb9084906126d6565b9091555050600280830154600b8054919092029003905560405183907fe6869595d58c61aa991d00acb41ac260a2d3b5a40d58255f6aad94a14c2804a7905f90a2505061090160015f5160206127c55f395f51905f5255565b5f61164e81611717565b6001600160a01b0382166116755760405163d92e233d60e01b815260040160405180910390fd5b600480546001600160a01b038481166001600160a01b0319831681179093556040519116919082907f3d849f555610c4afdf70e6909aa52e03e92b62a343c68ce954f9e8b3a28e5a71905f90a3505050565b6116cf611f02565b60025f5160206127c55f395f51905f5255565b6116ef8383836001611f31565b610bfb57604051635274afe760e01b81526001600160a01b0384166004820152602401610878565b6109018133611f93565b5f5f5160206127855f395f51905f5261173a84846112c0565b6117b9575f848152602082815260408083206001600160a01b03871684529091529020805460ff1916600117905561176f3390565b6001600160a01b0316836001600160a01b0316857f2f8788117e7eff1d82e926ec794901d17c78024a50270940304540a733656f0d60405160405180910390a460019150506107ee565b5f9150506107ee565b5092915050565b5f807ff0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a006107ee565b6117f9611fcc565b565b5f5f5160206127855f395f51905f5261181484846112c0565b156117b9575f848152602082815260408083206001600160a01b0387168085529252808320805460ff1916905551339287917ff6391f5c32d9c69d2a47ea670b442974b53935d1edc7fd64eb21e047a839171b9190a460019150506107ee565b61187c611ff1565b5f5160206127a55f395f51905f52805460ff191681557f5db9ee0a495bf2e6ff9c91a7834c1ba4fdd244a5e8aa4e537bd38aeae4b073aa335b6040516001600160a01b03909116815260200160405180910390a150565b5f5160206127a55f395f51905f525460ff16156117f95760405163d93c066560e01b815260040160405180910390fd5b5f5f5f7f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316878787876040516024016119609392919092835260208301919091526001600160a01b0316604082015260600190565b60408051601f198184030181529181526020820180516001600160e01b03166330ac5e0b60e21b1790525161199591906126fd565b5f6040518083038185875af1925050503d805f81146119cf576040519150601f19603f3d011682016040523d82523d5f602084013e6119d4565b606091505b509150915081611a1b5760405162461bcd60e51b8152602060048201526012602482015271159491881c995c5d595cdd0819985a5b195960721b6044820152606401610878565b80806020019051810190611a2f9190612713565b979650505050505050565b306001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000161480611ac057507f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316611ab45f5160206127655f395f51905f52546001600160a01b031690565b6001600160a01b031614155b156117f95760405163703e46dd60e11b815260040160405180910390fd5b5f6110fd81611717565b816001600160a01b03166352d1902d6040518163ffffffff1660e01b8152600401602060405180830381865afa925050508015611b42575060408051601f3d908101601f19168201909252611b3f91810190612713565b60015b611b6a57604051634c9c8ce360e01b81526001600160a01b0383166004820152602401610878565b5f5160206127655f395f51905f528114611b9a57604051632a87526960e21b815260048101829052602401610878565b610bfb8383612020565b306001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146117f95760405163703e46dd60e11b815260040160405180910390fd5b611bf56116c7565b5f828152600860209081526040808320548084526007909252909120600160038281015462010000900460ff1690811115611c3257611c326125c0565b14611c3e575050611e6e565b6001546003820154604051632c76ae6b60e01b815260ff9091166004820152602481018590525f916001600160a01b031690632c76ae6b90604401602060405180830381865afa158015611c94573d5f5f3e3d5ffd5b505050506040513d601f19601f82011682018060405250810190611cb8919061272a565b6003830154610100900460ff9081165f90815260096020908152604080832081516060810183528154815260019091015461ffff8116938201939093526201000090920490931615159281019290925260028086015493945091929091611d1f91906126bf565b90505f612710836020015161ffff1683611d3991906126bf565b611d439190612745565b90505f611d5082846126ac565b90505f8560ff16600114611d715760018701546001600160a01b0316611d7d565b86546001600160a01b03165b60038801805462ff000019166202000017905587546001600160a01b039081165f908152600a60209081526040808320805460ff1990811690915560018d0154851684528184208054909116905592841682526006905290812080549293508492909190611dec9084906126d6565b9091555050600b805485900390558215611e0957611e0983612075565b6003870154604080518b815260ff90921660208301528101839052606081018490526001600160a01b0382169089907f14e1b533622198e7af6b13f7f6b172286c3df836c569643f342379b691c815c19060800160405180910390a350505050505050505b6110fd60015f5160206127c55f395f51905f5255565b611e8c6118d3565b5f5160206127a55f395f51905f52805460ff191660011781557f62e78cea01bee320cd4e420270b5ea74000d11b0c9f74754ebdbfc544b05a258336118b5565b611eda84848484600161211a565b61092057604051635274afe760e01b81526001600160a01b0385166004820152602401610878565b5f5160206127c55f395f51905f52546002036117f957604051633ee5aeb560e01b815260040160405180910390fd5b60405163a9059cbb60e01b5f8181526001600160a01b038616600452602485905291602083604481808b5af1925060015f51148316611f87578383151615611f7b573d5f823e3d81fd5b5f873b113d1516831692505b60405250949350505050565b611f9d82826112c0565b6110fd5760405163e2517d3f60e01b81526001600160a01b038216600482015260248101839052604401610878565b611fd4612187565b6117f957604051631afcd79f60e31b815260040160405180910390fd5b5f5160206127a55f395f51905f525460ff166117f957604051638dfc202b60e01b815260040160405180910390fd5b612029826121a0565b6040516001600160a01b038316907fbc7cd75a20ee27fd9adebab32041f755214dbc6bffa90cc0225b39da2e5c2d3b905f90a280511561206d57610bfb8282612203565b6110fd61229c565b5f612710612085836107d06126bf565b61208f9190612745565b90505f6127106120a1846107d06126bf565b6120ab9190612745565b90505f816120b984866126ac565b6120c391906126ac565b6002545f549192506120e2916001600160a01b039081169116856116e2565b6003545f546120fe916001600160a01b039182169116846116e2565b6004545f54610920916001600160a01b039182169116836116e2565b6040516323b872dd60e01b5f8181526001600160a01b038781166004528616602452604485905291602083606481808c5af1925060015f5114831661217657838315161561216a573d5f823e3d81fd5b5f883b113d1516831692505b604052505f60605295945050505050565b5f6121906117c9565b54600160401b900460ff16919050565b806001600160a01b03163b5f036121d557604051634c9c8ce360e01b81526001600160a01b0382166004820152602401610878565b5f5160206127655f395f51905f5280546001600160a01b0319166001600160a01b0392909216919091179055565b60605f61221084846122bb565b905080801561223157505f3d118061223157505f846001600160a01b03163b115b156122465761223e6122ce565b9150506107ee565b801561227057604051639996b31560e01b81526001600160a01b0385166004820152602401610878565b3d156122835761227e6122e7565b6117c2565b60405163d6bda27560e01b815260040160405180910390fd5b34156117f95760405163b398979f60e01b815260040160405180910390fd5b5f5f5f835160208501865af49392505050565b6040513d81523d5f602083013e3d602001810160405290565b6040513d5f823e3d81fd5b5f60208284031215612302575f5ffd5b81356001600160e01b031981168114612319575f5ffd5b9392505050565b5f60208284031215612330575f5ffd5b5035919050565b80356001600160a01b038116811461234d575f5ffd5b919050565b5f60208284031215612362575f5ffd5b61231982612337565b5f5f6040838503121561237c575f5ffd5b8235915061238c60208401612337565b90509250929050565b5f5f5f5f5f5f5f60e0888a0312156123ab575f5ffd5b6123b488612337565b96506123c260208901612337565b95506123d060408901612337565b94506123de60608901612337565b93506123ec60808901612337565b92506123fa60a08901612337565b915061240860c08901612337565b905092959891949750929550565b60ff81168114610901575f5ffd5b5f5f5f5f60808587031215612437575f5ffd5b61244085612337565b935061244e60208601612337565b9250604085013561245e81612416565b9150606085013561246e81612416565b939692955090935050565b634e487b7160e01b5f52604160045260245ffd5b5f5f6040838503121561249e575f5ffd5b6124a783612337565b9150602083013567ffffffffffffffff8111156124c2575f5ffd5b8301601f810185136124d2575f5ffd5b803567ffffffffffffffff8111156124ec576124ec612479565b604051601f8201601f19908116603f0116810167ffffffffffffffff8111828210171561251b5761251b612479565b604052818152828201602001871015612532575f5ffd5b816020840160208301375f602083830101528093505050509250929050565b5f5f60408385031215612562575f5ffd5b50508035926020909101359150565b5f5f5f5f60808587031215612584575f5ffd5b843561258f81612416565b935060208501359250604085013561ffff811681146125ac575f5ffd5b91506060850135801515811461246e575f5ffd5b634e487b7160e01b5f52602160045260245ffd5b600481106125f057634e487b7160e01b5f52602160045260245ffd5b9052565b6001600160a01b038981168252881660208201526040810187905260ff868116606083015285166080820152610100810161263260a08301866125d4565b60c082019390935260e001529695505050505050565b602081525f82518060208401528060208501604085015e5f604082850101526040601f19601f83011684010191505092915050565b5f6020828403121561268d575f5ffd5b813561231981612416565b634e487b7160e01b5f52601160045260245ffd5b818103818111156107ee576107ee612698565b80820281158282048414176107ee576107ee612698565b808201808211156107ee576107ee612698565b8281526040810161231960208301846125d4565b5f82518060208501845e5f920191825250919050565b5f60208284031215612723575f5ffd5b5051919050565b5f6020828403121561273a575f5ffd5b815161231981612416565b5f8261275f57634e487b7160e01b5f52601260045260245ffd5b50049056fe360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc02dd7bc7dec4dceedda775e58dd541e08a116c6c53815c0bd028192f7b626800cd5ed15c6e187e77e9aee88184c21f4f2182ab5827cb3b7e07fbedcd63f033009b779b17422d0df92223018b32b4d1fa46e071723d6817e2486d003becc55f00a2646970667358221220a4c5dfb951d741a81ff4294f11439599a8a022dc284fd38e767b67679fd7549b64736f6c634300081c0033",
  "deployedBytecode": "0x608060405260043610610220575f3560e01c806379bfa2e81161011e578063c2e4a97b116100a8578063d55be8c61161006d578063d55be8c614610706578063d9c312f41461072e578063e4557f7e1461074d578063f273b15d1461076c578063f5b541a61461078b575f5ffd5b8063c2e4a97b1461061d578063c83bf4f61461063c578063d1d799741461065b578063d1ebdb0d146106bc578063d547741f146106e7575f5ffd5b8063a217fddf116100ee578063a217fddf14610567578063a3d898441461057a578063a3e56fa81461058f578063ad3cb1cc146105c1578063b6b55f25146105fe575f5ffd5b806379bfa2e8146104905780638456cb59146104af578063859a62d0146104c357806391d1485414610548575f5ffd5b80633736bec3116101aa5780634f1ef2861161016f5780634f1ef2861461041357806352d1902d14610426578063542dc2a61461043a5780635c975abb146104595780637496c5a61461047c575f5ffd5b80633736bec3146103815780633e413bee146103af5780633f4ba83a146103cd5780634135f69a146103e15780634df6a34c146103f4575f5ffd5b806327e235e3116101f057806327e235e3146102d85780632e1a7d4d146103035780632f2ff15d14610324578063358764761461034357806336568abe14610362575f5ffd5b806301ffc9a71461022b578063030758cd1461025f5780631570376e14610296578063248a9ca3146102b9575f5ffd5b3661022757005b5f5ffd5b348015610236575f5ffd5b5061024a6102453660046122f2565b6107be565b60405190151581526020015b60405180910390f35b34801561026a575f5ffd5b5060045461027e906001600160a01b031681565b6040516001600160a01b039091168152602001610256565b3480156102a1575f5ffd5b506102ab60055481565b604051908152602001610256565b3480156102c4575f5ffd5b506102ab6102d3366004612320565b6107f4565b3480156102e3575f5ffd5b506102ab6102f2366004612352565b60066020525f908152604090205481565b34801561030e575f5ffd5b5061032261031d366004612320565b610814565b005b34801561032f575f5ffd5b5061032261033e36600461236b565b610904565b34801561034e575f5ffd5b5061032261035d366004612395565b610926565b34801561036d575f5ffd5b5061032261037c36600461236b565b610bc8565b34801561038c575f5ffd5b5061024a61039b366004612352565b600a6020525f908152604090205460ff1681565b3480156103ba575f5ffd5b505f5461027e906001600160a01b031681565b3480156103d8575f5ffd5b50610322610c00565b6103226103ef366004612424565b610c12565b3480156103ff575f5ffd5b5060025461027e906001600160a01b031681565b61032261042136600461248d565b6110e2565b348015610431575f5ffd5b506102ab611101565b348015610445575f5ffd5b50610322610454366004612551565b61111c565b348015610464575f5ffd5b505f5160206127a55f395f51905f525460ff1661024a565b348015610487575f5ffd5b506102ab606481565b34801561049b575f5ffd5b506103226104aa366004612571565b6111a0565b3480156104ba575f5ffd5b506103226112ae565b3480156104ce575f5ffd5b506105346104dd366004612320565b60076020525f90815260409020805460018201546002830154600384015460048501546005909501546001600160a01b03948516959490931693919260ff8083169361010084048216936201000090049091169188565b6040516102569897969594939291906125f4565b348015610553575f5ffd5b5061024a61056236600461236b565b6112c0565b348015610572575f5ffd5b506102ab5f81565b348015610585575f5ffd5b506102ab600b5481565b34801561059a575f5ffd5b507f000000000000000000000000000000000000000000000000000000000000000061027e565b3480156105cc575f5ffd5b506105f1604051806040016040528060058152602001640352e302e360dc1b81525081565b6040516102569190612648565b348015610609575f5ffd5b50610322610618366004612320565b6112f6565b348015610628575f5ffd5b50610322610637366004612352565b6113ab565b348015610647575f5ffd5b5060035461027e906001600160a01b031681565b348015610666575f5ffd5b5061069c61067536600461267d565b60096020525f90815260409020805460019091015461ffff81169062010000900460ff1683565b6040805193845261ffff9092166020840152151590820152606001610256565b3480156106c7575f5ffd5b506102ab6106d6366004612320565b60086020525f908152604090205481565b3480156106f2575f5ffd5b5061032261070136600461236b565b61142e565b348015610711575f5ffd5b5061071b6103e881565b60405161ffff9091168152602001610256565b348015610739575f5ffd5b50610322610748366004612320565b61144a565b348015610758575f5ffd5b50610322610767366004612352565b611644565b348015610777575f5ffd5b5060015461027e906001600160a01b031681565b348015610796575f5ffd5b506102ab7f97667070c54ef182b0f5858b034beac1b6f3089aa2d3188bb1e8929f4fa9b92981565b5f6001600160e01b03198216637965db0b60e01b14806107ee57506301ffc9a760e01b6001600160e01b03198316145b92915050565b5f9081525f5160206127855f395f51905f52602052604090206001015490565b61081c6116c7565b805f0361083c57604051631f2a200560e01b815260040160405180910390fd5b335f90815260066020526040902054818110156108815760405163db42144d60e01b815233600482015260248101839052604481018290526064015b60405180910390fd5b61088b82826126ac565b335f8181526006602052604081209290925590546108b5916001600160a01b0390911690846116e2565b60405182815233907f7084f5476618d8e60b11ef0d7d3f06914655adb8793e28ff7f018d4c76d505d59060200160405180910390a25061090160015f5160206127c55f395f51905f5255565b50565b61090d826107f4565b61091681611717565b6109208383611721565b50505050565b5f61092f6117c9565b805490915060ff600160401b820416159067ffffffffffffffff165f811580156109565750825b90505f8267ffffffffffffffff1660011480156109725750303b155b905081158015610980575080155b1561099e5760405163f92ee8a960e01b815260040160405180910390fd5b845467ffffffffffffffff1916600117855583156109c857845460ff60401b1916600160401b1785555b6001600160a01b038c166109ef5760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038b16610a165760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038a16610a3d5760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038916610a645760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038816610a8b5760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038716610ab25760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038616610ad95760405163d92e233d60e01b815260040160405180910390fd5b610ae16117f1565b610ae96117f1565b610af35f8d611721565b50610b1e7f97667070c54ef182b0f5858b034beac1b6f3089aa2d3188bb1e8929f4fa9b9298c611721565b50600280546001600160a01b03199081166001600160a01b038d8116919091179092556003805482168c84161790556004805482168b84161790556001805482168a84161790555f80549091169188169190911790558315610bba57845460ff60401b19168555604051600181527fc7f505b2f371ae2175ee4913f4499e1f2633a7b5936321eed1cdaeb6115181d29060200160405180910390a15b505050505050505050505050565b6001600160a01b0381163314610bf15760405163334bd91960e11b815260040160405180910390fd5b610bfb82826117fb565b505050565b5f610c0a81611717565b610901611874565b7f97667070c54ef182b0f5858b034beac1b6f3089aa2d3188bb1e8929f4fa9b929610c3c81611717565b610c446118d3565b610c4c6116c7565b60ff8083165f9081526009602090815260408083208151606081018352815480825260019092015461ffff81169482019490945262010000909304909416151590820152919003610cb557604051635e50d4ab60e11b815260ff84166004820152602401610878565b8060400151610cdc57604051639ed9310d60e01b815260ff84166004820152602401610878565b6001600160a01b0386161580610cf957506001600160a01b038516155b15610d175760405163d92e233d60e01b815260040160405180910390fd5b80516001600160a01b0387165f90815260066020526040902054811115610d7a576001600160a01b0387165f818152600660205260409081902054905163db42144d60e01b81526004810192909252602482018390526044820152606401610878565b6001600160a01b0386165f90815260066020526040902054811115610ddb576001600160a01b0386165f818152600660205260409081902054905163db42144d60e01b81526004810192909252602482018390526044820152606401610878565b6001600160a01b0387165f908152600a602052604090205460ff1615610e1f576040516306a0938160e41b81526001600160a01b0388166004820152602401610878565b6001600160a01b0386165f908152600a602052604090205460ff1615610e63576040516306a0938160e41b81526001600160a01b0387166004820152602401610878565b6001600160a01b0387165f9081526006602052604081208054839290610e8a9084906126ac565b90915550506001600160a01b0386165f9081526006602052604081208054839290610eb69084906126ac565b90915550506001600160a01b038781165f908152600a60205260408082208054600160ff199182168117909255938a16835291208054909216179055610efd8160026126bf565b600b5f828254610f0d91906126d6565b909155505060058054600101908190555f610f294860026126bf565b610f38906404a817c8006126d6565b90505f610f4a346207a1208433611903565b60408051610100810182526001600160a01b03808e1682528c16602082015290810186905260ff808b1660608301528916608082015290915060a08101600181524360208083019190915260409182018490525f86815260078252829020835181546001600160a01b039182166001600160a01b03199182161783559285015160018301805491909216931692909217909155908201516002820155606082015160038083018054608086015160ff9081166101000261ffff199092169416939093179290921780835560a0850151929162ff000019909116906201000090849081111561103a5761103a6125c0565b021790555060c0820151600482015560e0909101516005909101555f81815260086020908152604091829020859055815160ff808c1682528a16918101919091529081018590526001600160a01b038a811691908c169085907fb77f6d0d7fe2cd0b82a1a75bab951d2c13baf062f0e24be650ce2e602326827a9060600160405180910390a450505050506110db60015f5160206127c55f395f51905f5255565b5050505050565b6110ea611a3a565b6110f382611ade565b6110fd8282611ae8565b5050565b5f61110a611ba4565b505f5160206127655f395f51905f5290565b336001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146111965760405163073e64fd60e21b81523360048201526001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000166024820152604401610878565b6110fd8282611bed565b5f6111aa81611717565b8460ff165f036111d257604051635e50d4ab60e11b815260ff86166004820152602401610878565b6103e861ffff84161115611207576040516384c6b9b560e01b815261ffff841660048201526103e86024820152604401610878565b604080516060808201835286825261ffff868116602080850182815288151586880181815260ff8e165f818152600986528a90209851895592516001909801805491511515620100000262ffffff1990921698909616979097179690961790935585518a8152908101919091529384019290925290917e1a3607561fdd1e2a8ff98ad38bf5b3138a008224bb47f46726d3e8c1f32176910160405180910390a25050505050565b5f6112b881611717565b610901611e84565b5f9182525f5160206127855f395f51905f52602090815260408084206001600160a01b0393909316845291905290205460ff1690565b6112fe6116c7565b6113066118d3565b805f0361132657604051631f2a200560e01b815260040160405180910390fd5b335f90815260066020526040812080548392906113449084906126d6565b90915550505f54611360906001600160a01b0316333084611ecc565b60405181815233907f2da466a7b24304f47e87fa2e1e5a81b9831ce54fec19055ce277ca2f39ba42c49060200160405180910390a261090160015f5160206127c55f395f51905f5255565b5f6113b581611717565b6001600160a01b0382166113dc5760405163d92e233d60e01b815260040160405180910390fd5b600180546001600160a01b038481166001600160a01b0319831681179093556040519116919082907f7e522393628591555dfdbb9c20565ccab1b36f2ad4eb5d0a77a51e1628bb1a5a905f90a3505050565b611437826107f4565b61144081611717565b61092083836117fb565b6114526116c7565b5f818152600760205260409020600160038281015462010000900460ff1690811115611480576114806125c0565b146114b357818160030160029054906101000a900460ff16604051636c89bb0760e01b81526004016108789291906126e9565b80546001600160a01b031633148015906114da575060018101546001600160a01b03163314155b1561150157604051631cbbd2c360e31b815260048101839052336024820152604401610878565b5f6064826004015461151391906126d6565b905080431161154557604051635ec4cb4b60e01b81526004810184905243602482015260448101829052606401610878565b60038201805462ff000019166203000017905581546001600160a01b039081165f908152600a60209081526040808320805460ff19908116909155600187015485168452818420805490911690556002860154865490941683526006909152812080549091906115b69084906126d6565b9091555050600282015460018301546001600160a01b03165f90815260066020526040812080549091906115eb9084906126d6565b9091555050600280830154600b8054919092029003905560405183907fe6869595d58c61aa991d00acb41ac260a2d3b5a40d58255f6aad94a14c2804a7905f90a2505061090160015f5160206127c55f395f51905f5255565b5f61164e81611717565b6001600160a01b0382166116755760405163d92e233d60e01b815260040160405180910390fd5b600480546001600160a01b038481166001600160a01b0319831681179093556040519116919082907f3d849f555610c4afdf70e6909aa52e03e92b62a343c68ce954f9e8b3a28e5a71905f90a3505050565b6116cf611f02565b60025f5160206127c55f395f51905f5255565b6116ef8383836001611f31565b610bfb57604051635274afe760e01b81526001600160a01b0384166004820152602401610878565b6109018133611f93565b5f5f5160206127855f395f51905f5261173a84846112c0565b6117b9575f848152602082815260408083206001600160a01b03871684529091529020805460ff1916600117905561176f3390565b6001600160a01b0316836001600160a01b0316857f2f8788117e7eff1d82e926ec794901d17c78024a50270940304540a733656f0d60405160405180910390a460019150506107ee565b5f9150506107ee565b5092915050565b5f807ff0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a006107ee565b6117f9611fcc565b565b5f5f5160206127855f395f51905f5261181484846112c0565b156117b9575f848152602082815260408083206001600160a01b0387168085529252808320805460ff1916905551339287917ff6391f5c32d9c69d2a47ea670b442974b53935d1edc7fd64eb21e047a839171b9190a460019150506107ee565b61187c611ff1565b5f5160206127a55f395f51905f52805460ff191681557f5db9ee0a495bf2e6ff9c91a7834c1ba4fdd244a5e8aa4e537bd38aeae4b073aa335b6040516001600160a01b03909116815260200160405180910390a150565b5f5160206127a55f395f51905f525460ff16156117f95760405163d93c066560e01b815260040160405180910390fd5b5f5f5f7f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316878787876040516024016119609392919092835260208301919091526001600160a01b0316604082015260600190565b60408051601f198184030181529181526020820180516001600160e01b03166330ac5e0b60e21b1790525161199591906126fd565b5f6040518083038185875af1925050503d805f81146119cf576040519150601f19603f3d011682016040523d82523d5f602084013e6119d4565b606091505b509150915081611a1b5760405162461bcd60e51b8152602060048201526012602482015271159491881c995c5d595cdd0819985a5b195960721b6044820152606401610878565b80806020019051810190611a2f9190612713565b979650505050505050565b306001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000161480611ac057507f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316611ab45f5160206127655f395f51905f52546001600160a01b031690565b6001600160a01b031614155b156117f95760405163703e46dd60e11b815260040160405180910390fd5b5f6110fd81611717565b816001600160a01b03166352d1902d6040518163ffffffff1660e01b8152600401602060405180830381865afa925050508015611b42575060408051601f3d908101601f19168201909252611b3f91810190612713565b60015b611b6a57604051634c9c8ce360e01b81526001600160a01b0383166004820152602401610878565b5f5160206127655f395f51905f528114611b9a57604051632a87526960e21b815260048101829052602401610878565b610bfb8383612020565b306001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146117f95760405163703e46dd60e11b815260040160405180910390fd5b611bf56116c7565b5f828152600860209081526040808320548084526007909252909120600160038281015462010000900460ff1690811115611c3257611c326125c0565b14611c3e575050611e6e565b6001546003820154604051632c76ae6b60e01b815260ff9091166004820152602481018590525f916001600160a01b031690632c76ae6b90604401602060405180830381865afa158015611c94573d5f5f3e3d5ffd5b505050506040513d601f19601f82011682018060405250810190611cb8919061272a565b6003830154610100900460ff9081165f90815260096020908152604080832081516060810183528154815260019091015461ffff8116938201939093526201000090920490931615159281019290925260028086015493945091929091611d1f91906126bf565b90505f612710836020015161ffff1683611d3991906126bf565b611d439190612745565b90505f611d5082846126ac565b90505f8560ff16600114611d715760018701546001600160a01b0316611d7d565b86546001600160a01b03165b60038801805462ff000019166202000017905587546001600160a01b039081165f908152600a60209081526040808320805460ff1990811690915560018d0154851684528184208054909116905592841682526006905290812080549293508492909190611dec9084906126d6565b9091555050600b805485900390558215611e0957611e0983612075565b6003870154604080518b815260ff90921660208301528101839052606081018490526001600160a01b0382169089907f14e1b533622198e7af6b13f7f6b172286c3df836c569643f342379b691c815c19060800160405180910390a350505050505050505b6110fd60015f5160206127c55f395f51905f5255565b611e8c6118d3565b5f5160206127a55f395f51905f52805460ff191660011781557f62e78cea01bee320cd4e420270b5ea74000d11b0c9f74754ebdbfc544b05a258336118b5565b611eda84848484600161211a565b61092057604051635274afe760e01b81526001600160a01b0385166004820152602401610878565b5f5160206127c55f395f51905f52546002036117f957604051633ee5aeb560e01b815260040160405180910390fd5b60405163a9059cbb60e01b5f8181526001600160a01b038616600452602485905291602083604481808b5af1925060015f51148316611f87578383151615611f7b573d5f823e3d81fd5b5f873b113d1516831692505b60405250949350505050565b611f9d82826112c0565b6110fd5760405163e2517d3f60e01b81526001600160a01b038216600482015260248101839052604401610878565b611fd4612187565b6117f957604051631afcd79f60e31b815260040160405180910390fd5b5f5160206127a55f395f51905f525460ff166117f957604051638dfc202b60e01b815260040160405180910390fd5b612029826121a0565b6040516001600160a01b038316907fbc7cd75a20ee27fd9adebab32041f755214dbc6bffa90cc0225b39da2e5c2d3b905f90a280511561206d57610bfb8282612203565b6110fd61229c565b5f612710612085836107d06126bf565b61208f9190612745565b90505f6127106120a1846107d06126bf565b6120ab9190612745565b90505f816120b984866126ac565b6120c391906126ac565b6002545f549192506120e2916001600160a01b039081169116856116e2565b6003545f546120fe916001600160a01b039182169116846116e2565b6004545f54610920916001600160a01b039182169116836116e2565b6040516323b872dd60e01b5f8181526001600160a01b038781166004528616602452604485905291602083606481808c5af1925060015f5114831661217657838315161561216a573d5f823e3d81fd5b5f883b113d1516831692505b604052505f60605295945050505050565b5f6121906117c9565b54600160401b900460ff16919050565b806001600160a01b03163b5f036121d557604051634c9c8ce360e01b81526001600160a01b0382166004820152602401610878565b5f5160206127655f395f51905f5280546001600160a01b0319166001600160a01b0392909216919091179055565b60605f61221084846122bb565b905080801561223157505f3d118061223157505f846001600160a01b03163b115b156122465761223e6122ce565b9150506107ee565b801561227057604051639996b31560e01b81526001600160a01b0385166004820152602401610878565b3d156122835761227e6122e7565b6117c2565b60405163d6bda27560e01b815260040160405180910390fd5b34156117f95760405163b398979f60e01b815260040160405180910390fd5b5f5f5f835160208501865af49392505050565b6040513d81523d5f602083013e3d602001810160405290565b6040513d5f823e3d81fd5b5f60208284031215612302575f5ffd5b81356001600160e01b031981168114612319575f5ffd5b9392505050565b5f60208284031215612330575f5ffd5b5035919050565b80356001600160a01b038116811461234d575f5ffd5b919050565b5f60208284031215612362575f5ffd5b61231982612337565b5f5f6040838503121561237c575f5ffd5b8235915061238c60208401612337565b90509250929050565b5f5f5f5f5f5f5f60e0888a0312156123ab575f5ffd5b6123b488612337565b96506123c260208901612337565b95506123d060408901612337565b94506123de60608901612337565b93506123ec60808901612337565b92506123fa60a08901612337565b915061240860c08901612337565b905092959891949750929550565b60ff81168114610901575f5ffd5b5f5f5f5f60808587031215612437575f5ffd5b61244085612337565b935061244e60208601612337565b9250604085013561245e81612416565b9150606085013561246e81612416565b939692955090935050565b634e487b7160e01b5f52604160045260245ffd5b5f5f6040838503121561249e575f5ffd5b6124a783612337565b9150602083013567ffffffffffffffff8111156124c2575f5ffd5b8301601f810185136124d2575f5ffd5b803567ffffffffffffffff8111156124ec576124ec612479565b604051601f8201601f19908116603f0116810167ffffffffffffffff8111828210171561251b5761251b612479565b604052818152828201602001871015612532575f5ffd5b816020840160208301375f602083830101528093505050509250929050565b5f5f60408385031215612562575f5ffd5b50508035926020909101359150565b5f5f5f5f60808587031215612584575f5ffd5b843561258f81612416565b935060208501359250604085013561ffff811681146125ac575f5ffd5b91506060850135801515811461246e575f5ffd5b634e487b7160e01b5f52602160045260245ffd5b600481106125f057634e487b7160e01b5f52602160045260245ffd5b9052565b6001600160a01b038981168252881660208201526040810187905260ff868116606083015285166080820152610100810161263260a08301866125d4565b60c082019390935260e001529695505050505050565b602081525f82518060208401528060208501604085015e5f604082850101526040601f19601f83011684010191505092915050565b5f6020828403121561268d575f5ffd5b813561231981612416565b634e487b7160e01b5f52601160045260245ffd5b818103818111156107ee576107ee612698565b80820281158282048414176107ee576107ee612698565b808201808211156107ee576107ee612698565b8281526040810161231960208301846125d4565b5f82518060208501845e5f920191825250919050565b5f60208284031215612723575f5ffd5b5051919050565b5f6020828403121561273a575f5ffd5b815161231981612416565b5f8261275f57634e487b7160e01b5f52601260045260245ffd5b50049056fe360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc02dd7bc7dec4dceedda775e58dd541e08a116c6c53815c0bd028192f7b626800cd5ed15c6e187e77e9aee88184c21f4f2182ab5827cb3b7e07fbedcd63f033009b779b17422d0df92223018b32b4d1fa46e071723d6817e2486d003becc55f00a2646970667358221220a4c5dfb951d741a81ff4294f11439599a8a022dc284fd38e767b67679fd7549b64736f6c634300081c0033",
  "linkReferences": {},
  "deployedLinkReferences": {},
  "immutableReferences": {
    "1541": [
      {
        "length": 32,
        "start": 6725
      },
      {
        "length": 32,
        "start": 6766
      },
      {
        "length": 32,
        "start": 7087
      }
    ],
    "5093": [
      {
        "length": 32,
        "start": 1437
      },
      {
        "length": 32,
        "start": 4391
      },
      {
        "length": 32,
        "start": 4457
      },
      {
        "length": 32,
        "start": 6408
      }
    ]
  },
  "inputSourceName": "project/contracts/CryptoDuelsVault.sol",
  "devdoc": {
    "author": "CryptoDuels",
    "details": "UUPS upgradeable via hardhat-deploy. VRF coordinator is immutable      (set in constructor). Fee wallets for RON and Treasury are immutable      (set in initialize). Only feeReceiverOps is mutable.      Security invariants (must ALWAYS hold):        1. sum(balances[]) + sum(activeEscrows[]) == USDC.balanceOf(this)        2. A player cannot be in two duels simultaneously (inDuel mapping)        3. Only VRF coordinator can resolve duels        4. Fee never exceeds configured bps        5. withdraw() and cancelDuel() MUST work during pause",
    "errors": {
      "AccessControlBadConfirmation()": [
        {
          "details": "The caller of a function is not the expected one. NOTE: Don't confuse with {AccessControlUnauthorizedAccount}."
        }
      ],
      "AccessControlUnauthorizedAccount(address,bytes32)": [
        {
          "details": "The `account` is missing a role."
        }
      ],
      "AddressEmptyCode(address)": [
        {
          "details": "There's no code at `target` (it is not a contract)."
        }
      ],
      "ERC1967InvalidImplementation(address)": [
        {
          "details": "The `implementation` of the proxy is invalid."
        }
      ],
      "ERC1967NonPayable()": [
        {
          "details": "An upgrade function sees `msg.value > 0` that may be lost."
        }
      ],
      "EnforcedPause()": [
        {
          "details": "The operation failed because the contract is paused."
        }
      ],
      "ExpectedPause()": [
        {
          "details": "The operation failed because the contract is not paused."
        }
      ],
      "FailedCall()": [
        {
          "details": "A call to an address target failed. The target may have reverted."
        }
      ],
      "InvalidInitialization()": [
        {
          "details": "The contract is already initialized."
        }
      ],
      "NotInitializing()": [
        {
          "details": "The contract is not initializing."
        }
      ],
      "ReentrancyGuardReentrantCall()": [
        {
          "details": "Unauthorized reentrant call."
        }
      ],
      "SafeERC20FailedOperation(address)": [
        {
          "details": "An operation with an ERC-20 token failed."
        }
      ],
      "UUPSUnauthorizedCallContext()": [
        {
          "details": "The call is from an unauthorized context."
        }
      ],
      "UUPSUnsupportedProxiableUUID(bytes32)": [
        {
          "details": "The storage `slot` is unsupported as a UUID."
        }
      ]
    },
    "events": {
      "Initialized(uint64)": {
        "details": "Triggered when the contract has been initialized or reinitialized."
      },
      "Paused(address)": {
        "details": "Emitted when the pause is triggered by `account`."
      },
      "RoleAdminChanged(bytes32,bytes32,bytes32)": {
        "details": "Emitted when `newAdminRole` is set as ``role``'s admin role, replacing `previousAdminRole` `DEFAULT_ADMIN_ROLE` is the starting admin for all roles, despite {RoleAdminChanged} not being emitted to signal this."
      },
      "RoleGranted(bytes32,address,address)": {
        "details": "Emitted when `account` is granted `role`. `sender` is the account that originated the contract call. This account bears the admin role (for the granted role). Expected in cases where the role was granted using the internal {AccessControl-_grantRole}."
      },
      "RoleRevoked(bytes32,address,address)": {
        "details": "Emitted when `account` is revoked `role`. `sender` is the account that originated the contract call:   - if using `revokeRole`, it is the admin role bearer   - if using `renounceRole`, it is the role bearer (i.e. `account`)"
      },
      "Unpaused(address)": {
        "details": "Emitted when the pause is lifted by `account`."
      },
      "Upgraded(address)": {
        "details": "Emitted when the implementation is upgraded."
      }
    },
    "kind": "dev",
    "methods": {
      "cancelDuel(uint256)": {
        "details": "NEVER paused — players must always recover their funds.      Only callable by duel participants. Returns escrow to both players.",
        "params": {
          "duelId": "The duel to cancel."
        }
      },
      "constructor": {
        "custom:oz-upgrades-unsafe-allow": "constructor"
      },
      "createDuel(address,address,uint8,uint8)": {
        "details": "Only callable by OPERATOR_ROLE. Atomically re-verifies balances on-chain.      msg.value is forwarded to the VRF coordinator as payment.",
        "params": {
          "gameType": "Game type ID (0=CoinFlip, 1=Dice, 2=HigherLower).",
          "p1": "Player 1 address.",
          "p2": "Player 2 address.",
          "tierId": "Tier ID for entry amount and fee."
        }
      },
      "deposit(uint256)": {
        "details": "Uses SafeERC20. Caller must approve this contract first.",
        "params": {
          "amount": "Amount of USDC (6 decimals) to deposit."
        }
      },
      "getRoleAdmin(bytes32)": {
        "details": "Returns the admin role that controls `role`. See {grantRole} and {revokeRole}. To change a role's admin, use {_setRoleAdmin}."
      },
      "grantRole(bytes32,address)": {
        "details": "Grants `role` to `account`. If `account` had not been already granted `role`, emits a {RoleGranted} event. Requirements: - the caller must have ``role``'s admin role. May emit a {RoleGranted} event."
      },
      "hasRole(bytes32,address)": {
        "details": "Returns `true` if `account` has been granted `role`."
      },
      "initialize(address,address,address,address,address,address,address)": {
        "params": {
          "_feeOps": "60% fee wallet (mutable by admin).",
          "_feeRON": "20% fee wallet (IMMUTABLE after init).",
          "_feeTreasury": "20% fee wallet (IMMUTABLE after init).",
          "_gameResolver": "Address of the GameResolver contract.",
          "_operator": "Backend wallet that calls createDuel.",
          "_owner": "Admin (DEFAULT_ADMIN_ROLE). Should be a Gnosis Safe.",
          "_usdc": "Address of the USDC token on Ronin."
        }
      },
      "paused()": {
        "details": "Returns true if the contract is paused, and false otherwise."
      },
      "proxiableUUID()": {
        "details": "Implementation of the ERC-1822 {proxiableUUID} function. This returns the storage slot used by the implementation. It is used to validate the implementation's compatibility when performing an upgrade. IMPORTANT: A proxy pointing at a proxiable contract should not be considered proxiable itself, because this risks bricking a proxy that upgrades to it, by delegating to itself until out of gas. Thus it is critical that this function revert if invoked through a proxy. This is guaranteed by the `notDelegated` modifier."
      },
      "rawFulfillRandomSeed(bytes32,uint256)": {
        "details": "MUST NOT be overridden. Override `_fulfillRandomSeed` instead."
      },
      "renounceRole(bytes32,address)": {
        "details": "Revokes `role` from the calling account. Roles are often managed via {grantRole} and {revokeRole}: this function's purpose is to provide a mechanism for accounts to lose their privileges if they are compromised (such as when a trusted device is misplaced). If the calling account had been revoked `role`, emits a {RoleRevoked} event. Requirements: - the caller must be `callerConfirmation`. May emit a {RoleRevoked} event."
      },
      "revokeRole(bytes32,address)": {
        "details": "Revokes `role` from `account`. If `account` had been granted `role`, emits a {RoleRevoked} event. Requirements: - the caller must have ``role``'s admin role. May emit a {RoleRevoked} event."
      },
      "setFeeReceiverOps(address)": {
        "details": "feeReceiverRON and feeReceiverTreasury are IMMUTABLE."
      },
      "setGameResolver(address)": {
        "details": "Only call when no ACTIVE duels exist. New resolver applies to future duels."
      },
      "setTier(uint8,uint256,uint16,bool)": {
        "params": {
          "active": "Whether the tier accepts new duels.",
          "amount": "Entry amount in USDC (6 decimals).",
          "feeBps": "Fee in basis points (max MAX_FEE_BPS).",
          "tierId": "Tier identifier (1-255)."
        }
      },
      "supportsInterface(bytes4)": {
        "details": "Returns true if this contract implements the interface defined by `interfaceId`. See the corresponding https://eips.ethereum.org/EIPS/eip-165#how-interfaces-are-identified[ERC section] to learn more about how these ids are created. This function call must use less than 30 000 gas."
      },
      "upgradeToAndCall(address,bytes)": {
        "custom:oz-upgrades-unsafe-allow-reachable": "delegatecall",
        "details": "Upgrade the implementation of the proxy to `newImplementation`, and subsequently execute the function call encoded in `data`. Calls {_authorizeUpgrade}. Emits an {Upgraded} event."
      },
      "withdraw(uint256)": {
        "details": "NEVER paused — users must always access their funds.",
        "params": {
          "amount": "Amount of USDC (6 decimals) to withdraw."
        }
      }
    },
    "stateVariables": {
      "__gap": {
        "details": "Reserved storage for future upgrades."
      }
    },
    "title": "CryptoDuelsVault",
    "version": 1
  },
  "evm": {
    "bytecode": {
      "functionDebugData": {
        "@_3398": {
          "entryPoint": null,
          "id": 3398,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_3873": {
          "entryPoint": null,
          "id": 3873,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@_5110": {
          "entryPoint": null,
          "id": 5110,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@_disableInitializers_1479": {
          "entryPoint": 113,
          "id": 1479,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_getInitializableStorage_1524": {
          "entryPoint": null,
          "id": 1524,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@_initializableStorageSlot_1510": {
          "entryPoint": null,
          "id": 1510,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@_reentrancyGuardStorageSlot_3478": {
          "entryPoint": null,
          "id": 3478,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@getUint256Slot_3547": {
          "entryPoint": null,
          "id": 3547,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_address_fromMemory": {
          "entryPoint": 291,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint64__to_t_uint64__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        }
      },
      "generatedSources": [
        {
          "ast": {
            "nativeSrc": "0:511:33",
            "nodeType": "YulBlock",
            "src": "0:511:33",
            "statements": [
              {
                "nativeSrc": "6:3:33",
                "nodeType": "YulBlock",
                "src": "6:3:33",
                "statements": []
              },
              {
                "body": {
                  "nativeSrc": "95:209:33",
                  "nodeType": "YulBlock",
                  "src": "95:209:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "141:16:33",
                        "nodeType": "YulBlock",
                        "src": "141:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "150:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "150:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "153:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "153:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "143:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "143:6:33"
                              },
                              "nativeSrc": "143:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "143:12:33"
                            },
                            "nativeSrc": "143:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "143:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "116:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "116:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "125:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "125:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "112:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "112:3:33"
                            },
                            "nativeSrc": "112:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "112:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "137:2:33",
                            "nodeType": "YulLiteral",
                            "src": "137:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "108:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "108:3:33"
                        },
                        "nativeSrc": "108:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "108:32:33"
                      },
                      "nativeSrc": "105:52:33",
                      "nodeType": "YulIf",
                      "src": "105:52:33"
                    },
                    {
                      "nativeSrc": "166:29:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "166:29:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "185:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "185:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "179:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "179:5:33"
                        },
                        "nativeSrc": "179:16:33",
                        "nodeType": "YulFunctionCall",
                        "src": "179:16:33"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "170:5:33",
                          "nodeType": "YulTypedName",
                          "src": "170:5:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "258:16:33",
                        "nodeType": "YulBlock",
                        "src": "258:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "267:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "267:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "270:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "270:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "260:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "260:6:33"
                              },
                              "nativeSrc": "260:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "260:12:33"
                            },
                            "nativeSrc": "260:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "260:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "217:5:33",
                                "nodeType": "YulIdentifier",
                                "src": "217:5:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "228:5:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "228:5:33"
                                  },
                                  {
                                    "arguments": [
                                      {
                                        "arguments": [
                                          {
                                            "kind": "number",
                                            "nativeSrc": "243:3:33",
                                            "nodeType": "YulLiteral",
                                            "src": "243:3:33",
                                            "type": "",
                                            "value": "160"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "248:1:33",
                                            "nodeType": "YulLiteral",
                                            "src": "248:1:33",
                                            "type": "",
                                            "value": "1"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "shl",
                                          "nativeSrc": "239:3:33",
                                          "nodeType": "YulIdentifier",
                                          "src": "239:3:33"
                                        },
                                        "nativeSrc": "239:11:33",
                                        "nodeType": "YulFunctionCall",
                                        "src": "239:11:33"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "252:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "252:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "sub",
                                      "nativeSrc": "235:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "235:3:33"
                                    },
                                    "nativeSrc": "235:19:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "235:19:33"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "224:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "224:3:33"
                                },
                                "nativeSrc": "224:31:33",
                                "nodeType": "YulFunctionCall",
                                "src": "224:31:33"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "214:2:33",
                              "nodeType": "YulIdentifier",
                              "src": "214:2:33"
                            },
                            "nativeSrc": "214:42:33",
                            "nodeType": "YulFunctionCall",
                            "src": "214:42:33"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "207:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "207:6:33"
                        },
                        "nativeSrc": "207:50:33",
                        "nodeType": "YulFunctionCall",
                        "src": "207:50:33"
                      },
                      "nativeSrc": "204:70:33",
                      "nodeType": "YulIf",
                      "src": "204:70:33"
                    },
                    {
                      "nativeSrc": "283:15:33",
                      "nodeType": "YulAssignment",
                      "src": "283:15:33",
                      "value": {
                        "name": "value",
                        "nativeSrc": "293:5:33",
                        "nodeType": "YulIdentifier",
                        "src": "293:5:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "283:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "283:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_address_fromMemory",
                "nativeSrc": "14:290:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "61:9:33",
                    "nodeType": "YulTypedName",
                    "src": "61:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "72:7:33",
                    "nodeType": "YulTypedName",
                    "src": "72:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "84:6:33",
                    "nodeType": "YulTypedName",
                    "src": "84:6:33",
                    "type": ""
                  }
                ],
                "src": "14:290:33"
              },
              {
                "body": {
                  "nativeSrc": "408:101:33",
                  "nodeType": "YulBlock",
                  "src": "408:101:33",
                  "statements": [
                    {
                      "nativeSrc": "418:26:33",
                      "nodeType": "YulAssignment",
                      "src": "418:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "430:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "430:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "441:2:33",
                            "nodeType": "YulLiteral",
                            "src": "441:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "426:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "426:3:33"
                        },
                        "nativeSrc": "426:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "426:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "418:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "418:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "460:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "460:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "475:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "475:6:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "491:2:33",
                                        "nodeType": "YulLiteral",
                                        "src": "491:2:33",
                                        "type": "",
                                        "value": "64"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "495:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "495:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "487:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "487:3:33"
                                    },
                                    "nativeSrc": "487:10:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "487:10:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "499:1:33",
                                    "nodeType": "YulLiteral",
                                    "src": "499:1:33",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "483:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "483:3:33"
                                },
                                "nativeSrc": "483:18:33",
                                "nodeType": "YulFunctionCall",
                                "src": "483:18:33"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "471:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "471:3:33"
                            },
                            "nativeSrc": "471:31:33",
                            "nodeType": "YulFunctionCall",
                            "src": "471:31:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "453:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "453:6:33"
                        },
                        "nativeSrc": "453:50:33",
                        "nodeType": "YulFunctionCall",
                        "src": "453:50:33"
                      },
                      "nativeSrc": "453:50:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "453:50:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint64__to_t_uint64__fromStack_reversed",
                "nativeSrc": "309:200:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "377:9:33",
                    "nodeType": "YulTypedName",
                    "src": "377:9:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "388:6:33",
                    "nodeType": "YulTypedName",
                    "src": "388:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "399:4:33",
                    "nodeType": "YulTypedName",
                    "src": "399:4:33",
                    "type": ""
                  }
                ],
                "src": "309:200:33"
              }
            ]
          },
          "contents": "{\n    { }\n    function abi_decode_tuple_t_address_fromMemory(headStart, dataEnd) -> value0\n    {\n        if slt(sub(dataEnd, headStart), 32) { revert(0, 0) }\n        let value := mload(headStart)\n        if iszero(eq(value, and(value, sub(shl(160, 1), 1)))) { revert(0, 0) }\n        value0 := value\n    }\n    function abi_encode_tuple_t_uint64__to_t_uint64__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, sub(shl(64, 1), 1)))\n    }\n}",
          "id": 33,
          "language": "Yul",
          "name": "#utility.yul"
        }
      ],
      "linkReferences": {},
      "object": "60c060405230608052348015610013575f5ffd5b506040516129ae3803806129ae83398101604081905261003291610123565b8060017f9b779b17422d0df92223018b32b4d1fa46e071723d6817e2486d003becc55f00556001600160a01b031660a05261006b610071565b50610150565b7ff0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00805468010000000000000000900460ff16156100c15760405163f92ee8a960e01b815260040160405180910390fd5b80546001600160401b03908116146101205780546001600160401b0319166001600160401b0390811782556040519081527fc7f505b2f371ae2175ee4913f4499e1f2633a7b5936321eed1cdaeb6115181d29060200160405180910390a15b50565b5f60208284031215610133575f5ffd5b81516001600160a01b0381168114610149575f5ffd5b9392505050565b60805160a05161281a6101945f395f818161059d0152818161112701528181611169015261190801525f8181611a4501528181611a6e0152611baf015261281a5ff3fe608060405260043610610220575f3560e01c806379bfa2e81161011e578063c2e4a97b116100a8578063d55be8c61161006d578063d55be8c614610706578063d9c312f41461072e578063e4557f7e1461074d578063f273b15d1461076c578063f5b541a61461078b575f5ffd5b8063c2e4a97b1461061d578063c83bf4f61461063c578063d1d799741461065b578063d1ebdb0d146106bc578063d547741f146106e7575f5ffd5b8063a217fddf116100ee578063a217fddf14610567578063a3d898441461057a578063a3e56fa81461058f578063ad3cb1cc146105c1578063b6b55f25146105fe575f5ffd5b806379bfa2e8146104905780638456cb59146104af578063859a62d0146104c357806391d1485414610548575f5ffd5b80633736bec3116101aa5780634f1ef2861161016f5780634f1ef2861461041357806352d1902d14610426578063542dc2a61461043a5780635c975abb146104595780637496c5a61461047c575f5ffd5b80633736bec3146103815780633e413bee146103af5780633f4ba83a146103cd5780634135f69a146103e15780634df6a34c146103f4575f5ffd5b806327e235e3116101f057806327e235e3146102d85780632e1a7d4d146103035780632f2ff15d14610324578063358764761461034357806336568abe14610362575f5ffd5b806301ffc9a71461022b578063030758cd1461025f5780631570376e14610296578063248a9ca3146102b9575f5ffd5b3661022757005b5f5ffd5b348015610236575f5ffd5b5061024a6102453660046122f2565b6107be565b60405190151581526020015b60405180910390f35b34801561026a575f5ffd5b5060045461027e906001600160a01b031681565b6040516001600160a01b039091168152602001610256565b3480156102a1575f5ffd5b506102ab60055481565b604051908152602001610256565b3480156102c4575f5ffd5b506102ab6102d3366004612320565b6107f4565b3480156102e3575f5ffd5b506102ab6102f2366004612352565b60066020525f908152604090205481565b34801561030e575f5ffd5b5061032261031d366004612320565b610814565b005b34801561032f575f5ffd5b5061032261033e36600461236b565b610904565b34801561034e575f5ffd5b5061032261035d366004612395565b610926565b34801561036d575f5ffd5b5061032261037c36600461236b565b610bc8565b34801561038c575f5ffd5b5061024a61039b366004612352565b600a6020525f908152604090205460ff1681565b3480156103ba575f5ffd5b505f5461027e906001600160a01b031681565b3480156103d8575f5ffd5b50610322610c00565b6103226103ef366004612424565b610c12565b3480156103ff575f5ffd5b5060025461027e906001600160a01b031681565b61032261042136600461248d565b6110e2565b348015610431575f5ffd5b506102ab611101565b348015610445575f5ffd5b50610322610454366004612551565b61111c565b348015610464575f5ffd5b505f5160206127a55f395f51905f525460ff1661024a565b348015610487575f5ffd5b506102ab606481565b34801561049b575f5ffd5b506103226104aa366004612571565b6111a0565b3480156104ba575f5ffd5b506103226112ae565b3480156104ce575f5ffd5b506105346104dd366004612320565b60076020525f90815260409020805460018201546002830154600384015460048501546005909501546001600160a01b03948516959490931693919260ff8083169361010084048216936201000090049091169188565b6040516102569897969594939291906125f4565b348015610553575f5ffd5b5061024a61056236600461236b565b6112c0565b348015610572575f5ffd5b506102ab5f81565b348015610585575f5ffd5b506102ab600b5481565b34801561059a575f5ffd5b507f000000000000000000000000000000000000000000000000000000000000000061027e565b3480156105cc575f5ffd5b506105f1604051806040016040528060058152602001640352e302e360dc1b81525081565b6040516102569190612648565b348015610609575f5ffd5b50610322610618366004612320565b6112f6565b348015610628575f5ffd5b50610322610637366004612352565b6113ab565b348015610647575f5ffd5b5060035461027e906001600160a01b031681565b348015610666575f5ffd5b5061069c61067536600461267d565b60096020525f90815260409020805460019091015461ffff81169062010000900460ff1683565b6040805193845261ffff9092166020840152151590820152606001610256565b3480156106c7575f5ffd5b506102ab6106d6366004612320565b60086020525f908152604090205481565b3480156106f2575f5ffd5b5061032261070136600461236b565b61142e565b348015610711575f5ffd5b5061071b6103e881565b60405161ffff9091168152602001610256565b348015610739575f5ffd5b50610322610748366004612320565b61144a565b348015610758575f5ffd5b50610322610767366004612352565b611644565b348015610777575f5ffd5b5060015461027e906001600160a01b031681565b348015610796575f5ffd5b506102ab7f97667070c54ef182b0f5858b034beac1b6f3089aa2d3188bb1e8929f4fa9b92981565b5f6001600160e01b03198216637965db0b60e01b14806107ee57506301ffc9a760e01b6001600160e01b03198316145b92915050565b5f9081525f5160206127855f395f51905f52602052604090206001015490565b61081c6116c7565b805f0361083c57604051631f2a200560e01b815260040160405180910390fd5b335f90815260066020526040902054818110156108815760405163db42144d60e01b815233600482015260248101839052604481018290526064015b60405180910390fd5b61088b82826126ac565b335f8181526006602052604081209290925590546108b5916001600160a01b0390911690846116e2565b60405182815233907f7084f5476618d8e60b11ef0d7d3f06914655adb8793e28ff7f018d4c76d505d59060200160405180910390a25061090160015f5160206127c55f395f51905f5255565b50565b61090d826107f4565b61091681611717565b6109208383611721565b50505050565b5f61092f6117c9565b805490915060ff600160401b820416159067ffffffffffffffff165f811580156109565750825b90505f8267ffffffffffffffff1660011480156109725750303b155b905081158015610980575080155b1561099e5760405163f92ee8a960e01b815260040160405180910390fd5b845467ffffffffffffffff1916600117855583156109c857845460ff60401b1916600160401b1785555b6001600160a01b038c166109ef5760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038b16610a165760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038a16610a3d5760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038916610a645760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038816610a8b5760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038716610ab25760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038616610ad95760405163d92e233d60e01b815260040160405180910390fd5b610ae16117f1565b610ae96117f1565b610af35f8d611721565b50610b1e7f97667070c54ef182b0f5858b034beac1b6f3089aa2d3188bb1e8929f4fa9b9298c611721565b50600280546001600160a01b03199081166001600160a01b038d8116919091179092556003805482168c84161790556004805482168b84161790556001805482168a84161790555f80549091169188169190911790558315610bba57845460ff60401b19168555604051600181527fc7f505b2f371ae2175ee4913f4499e1f2633a7b5936321eed1cdaeb6115181d29060200160405180910390a15b505050505050505050505050565b6001600160a01b0381163314610bf15760405163334bd91960e11b815260040160405180910390fd5b610bfb82826117fb565b505050565b5f610c0a81611717565b610901611874565b7f97667070c54ef182b0f5858b034beac1b6f3089aa2d3188bb1e8929f4fa9b929610c3c81611717565b610c446118d3565b610c4c6116c7565b60ff8083165f9081526009602090815260408083208151606081018352815480825260019092015461ffff81169482019490945262010000909304909416151590820152919003610cb557604051635e50d4ab60e11b815260ff84166004820152602401610878565b8060400151610cdc57604051639ed9310d60e01b815260ff84166004820152602401610878565b6001600160a01b0386161580610cf957506001600160a01b038516155b15610d175760405163d92e233d60e01b815260040160405180910390fd5b80516001600160a01b0387165f90815260066020526040902054811115610d7a576001600160a01b0387165f818152600660205260409081902054905163db42144d60e01b81526004810192909252602482018390526044820152606401610878565b6001600160a01b0386165f90815260066020526040902054811115610ddb576001600160a01b0386165f818152600660205260409081902054905163db42144d60e01b81526004810192909252602482018390526044820152606401610878565b6001600160a01b0387165f908152600a602052604090205460ff1615610e1f576040516306a0938160e41b81526001600160a01b0388166004820152602401610878565b6001600160a01b0386165f908152600a602052604090205460ff1615610e63576040516306a0938160e41b81526001600160a01b0387166004820152602401610878565b6001600160a01b0387165f9081526006602052604081208054839290610e8a9084906126ac565b90915550506001600160a01b0386165f9081526006602052604081208054839290610eb69084906126ac565b90915550506001600160a01b038781165f908152600a60205260408082208054600160ff199182168117909255938a16835291208054909216179055610efd8160026126bf565b600b5f828254610f0d91906126d6565b909155505060058054600101908190555f610f294860026126bf565b610f38906404a817c8006126d6565b90505f610f4a346207a1208433611903565b60408051610100810182526001600160a01b03808e1682528c16602082015290810186905260ff808b1660608301528916608082015290915060a08101600181524360208083019190915260409182018490525f86815260078252829020835181546001600160a01b039182166001600160a01b03199182161783559285015160018301805491909216931692909217909155908201516002820155606082015160038083018054608086015160ff9081166101000261ffff199092169416939093179290921780835560a0850151929162ff000019909116906201000090849081111561103a5761103a6125c0565b021790555060c0820151600482015560e0909101516005909101555f81815260086020908152604091829020859055815160ff808c1682528a16918101919091529081018590526001600160a01b038a811691908c169085907fb77f6d0d7fe2cd0b82a1a75bab951d2c13baf062f0e24be650ce2e602326827a9060600160405180910390a450505050506110db60015f5160206127c55f395f51905f5255565b5050505050565b6110ea611a3a565b6110f382611ade565b6110fd8282611ae8565b5050565b5f61110a611ba4565b505f5160206127655f395f51905f5290565b336001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146111965760405163073e64fd60e21b81523360048201526001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000166024820152604401610878565b6110fd8282611bed565b5f6111aa81611717565b8460ff165f036111d257604051635e50d4ab60e11b815260ff86166004820152602401610878565b6103e861ffff84161115611207576040516384c6b9b560e01b815261ffff841660048201526103e86024820152604401610878565b604080516060808201835286825261ffff868116602080850182815288151586880181815260ff8e165f818152600986528a90209851895592516001909801805491511515620100000262ffffff1990921698909616979097179690961790935585518a8152908101919091529384019290925290917e1a3607561fdd1e2a8ff98ad38bf5b3138a008224bb47f46726d3e8c1f32176910160405180910390a25050505050565b5f6112b881611717565b610901611e84565b5f9182525f5160206127855f395f51905f52602090815260408084206001600160a01b0393909316845291905290205460ff1690565b6112fe6116c7565b6113066118d3565b805f0361132657604051631f2a200560e01b815260040160405180910390fd5b335f90815260066020526040812080548392906113449084906126d6565b90915550505f54611360906001600160a01b0316333084611ecc565b60405181815233907f2da466a7b24304f47e87fa2e1e5a81b9831ce54fec19055ce277ca2f39ba42c49060200160405180910390a261090160015f5160206127c55f395f51905f5255565b5f6113b581611717565b6001600160a01b0382166113dc5760405163d92e233d60e01b815260040160405180910390fd5b600180546001600160a01b038481166001600160a01b0319831681179093556040519116919082907f7e522393628591555dfdbb9c20565ccab1b36f2ad4eb5d0a77a51e1628bb1a5a905f90a3505050565b611437826107f4565b61144081611717565b61092083836117fb565b6114526116c7565b5f818152600760205260409020600160038281015462010000900460ff1690811115611480576114806125c0565b146114b357818160030160029054906101000a900460ff16604051636c89bb0760e01b81526004016108789291906126e9565b80546001600160a01b031633148015906114da575060018101546001600160a01b03163314155b1561150157604051631cbbd2c360e31b815260048101839052336024820152604401610878565b5f6064826004015461151391906126d6565b905080431161154557604051635ec4cb4b60e01b81526004810184905243602482015260448101829052606401610878565b60038201805462ff000019166203000017905581546001600160a01b039081165f908152600a60209081526040808320805460ff19908116909155600187015485168452818420805490911690556002860154865490941683526006909152812080549091906115b69084906126d6565b9091555050600282015460018301546001600160a01b03165f90815260066020526040812080549091906115eb9084906126d6565b9091555050600280830154600b8054919092029003905560405183907fe6869595d58c61aa991d00acb41ac260a2d3b5a40d58255f6aad94a14c2804a7905f90a2505061090160015f5160206127c55f395f51905f5255565b5f61164e81611717565b6001600160a01b0382166116755760405163d92e233d60e01b815260040160405180910390fd5b600480546001600160a01b038481166001600160a01b0319831681179093556040519116919082907f3d849f555610c4afdf70e6909aa52e03e92b62a343c68ce954f9e8b3a28e5a71905f90a3505050565b6116cf611f02565b60025f5160206127c55f395f51905f5255565b6116ef8383836001611f31565b610bfb57604051635274afe760e01b81526001600160a01b0384166004820152602401610878565b6109018133611f93565b5f5f5160206127855f395f51905f5261173a84846112c0565b6117b9575f848152602082815260408083206001600160a01b03871684529091529020805460ff1916600117905561176f3390565b6001600160a01b0316836001600160a01b0316857f2f8788117e7eff1d82e926ec794901d17c78024a50270940304540a733656f0d60405160405180910390a460019150506107ee565b5f9150506107ee565b5092915050565b5f807ff0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a006107ee565b6117f9611fcc565b565b5f5f5160206127855f395f51905f5261181484846112c0565b156117b9575f848152602082815260408083206001600160a01b0387168085529252808320805460ff1916905551339287917ff6391f5c32d9c69d2a47ea670b442974b53935d1edc7fd64eb21e047a839171b9190a460019150506107ee565b61187c611ff1565b5f5160206127a55f395f51905f52805460ff191681557f5db9ee0a495bf2e6ff9c91a7834c1ba4fdd244a5e8aa4e537bd38aeae4b073aa335b6040516001600160a01b03909116815260200160405180910390a150565b5f5160206127a55f395f51905f525460ff16156117f95760405163d93c066560e01b815260040160405180910390fd5b5f5f5f7f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316878787876040516024016119609392919092835260208301919091526001600160a01b0316604082015260600190565b60408051601f198184030181529181526020820180516001600160e01b03166330ac5e0b60e21b1790525161199591906126fd565b5f6040518083038185875af1925050503d805f81146119cf576040519150601f19603f3d011682016040523d82523d5f602084013e6119d4565b606091505b509150915081611a1b5760405162461bcd60e51b8152602060048201526012602482015271159491881c995c5d595cdd0819985a5b195960721b6044820152606401610878565b80806020019051810190611a2f9190612713565b979650505050505050565b306001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000161480611ac057507f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316611ab45f5160206127655f395f51905f52546001600160a01b031690565b6001600160a01b031614155b156117f95760405163703e46dd60e11b815260040160405180910390fd5b5f6110fd81611717565b816001600160a01b03166352d1902d6040518163ffffffff1660e01b8152600401602060405180830381865afa925050508015611b42575060408051601f3d908101601f19168201909252611b3f91810190612713565b60015b611b6a57604051634c9c8ce360e01b81526001600160a01b0383166004820152602401610878565b5f5160206127655f395f51905f528114611b9a57604051632a87526960e21b815260048101829052602401610878565b610bfb8383612020565b306001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146117f95760405163703e46dd60e11b815260040160405180910390fd5b611bf56116c7565b5f828152600860209081526040808320548084526007909252909120600160038281015462010000900460ff1690811115611c3257611c326125c0565b14611c3e575050611e6e565b6001546003820154604051632c76ae6b60e01b815260ff9091166004820152602481018590525f916001600160a01b031690632c76ae6b90604401602060405180830381865afa158015611c94573d5f5f3e3d5ffd5b505050506040513d601f19601f82011682018060405250810190611cb8919061272a565b6003830154610100900460ff9081165f90815260096020908152604080832081516060810183528154815260019091015461ffff8116938201939093526201000090920490931615159281019290925260028086015493945091929091611d1f91906126bf565b90505f612710836020015161ffff1683611d3991906126bf565b611d439190612745565b90505f611d5082846126ac565b90505f8560ff16600114611d715760018701546001600160a01b0316611d7d565b86546001600160a01b03165b60038801805462ff000019166202000017905587546001600160a01b039081165f908152600a60209081526040808320805460ff1990811690915560018d0154851684528184208054909116905592841682526006905290812080549293508492909190611dec9084906126d6565b9091555050600b805485900390558215611e0957611e0983612075565b6003870154604080518b815260ff90921660208301528101839052606081018490526001600160a01b0382169089907f14e1b533622198e7af6b13f7f6b172286c3df836c569643f342379b691c815c19060800160405180910390a350505050505050505b6110fd60015f5160206127c55f395f51905f5255565b611e8c6118d3565b5f5160206127a55f395f51905f52805460ff191660011781557f62e78cea01bee320cd4e420270b5ea74000d11b0c9f74754ebdbfc544b05a258336118b5565b611eda84848484600161211a565b61092057604051635274afe760e01b81526001600160a01b0385166004820152602401610878565b5f5160206127c55f395f51905f52546002036117f957604051633ee5aeb560e01b815260040160405180910390fd5b60405163a9059cbb60e01b5f8181526001600160a01b038616600452602485905291602083604481808b5af1925060015f51148316611f87578383151615611f7b573d5f823e3d81fd5b5f873b113d1516831692505b60405250949350505050565b611f9d82826112c0565b6110fd5760405163e2517d3f60e01b81526001600160a01b038216600482015260248101839052604401610878565b611fd4612187565b6117f957604051631afcd79f60e31b815260040160405180910390fd5b5f5160206127a55f395f51905f525460ff166117f957604051638dfc202b60e01b815260040160405180910390fd5b612029826121a0565b6040516001600160a01b038316907fbc7cd75a20ee27fd9adebab32041f755214dbc6bffa90cc0225b39da2e5c2d3b905f90a280511561206d57610bfb8282612203565b6110fd61229c565b5f612710612085836107d06126bf565b61208f9190612745565b90505f6127106120a1846107d06126bf565b6120ab9190612745565b90505f816120b984866126ac565b6120c391906126ac565b6002545f549192506120e2916001600160a01b039081169116856116e2565b6003545f546120fe916001600160a01b039182169116846116e2565b6004545f54610920916001600160a01b039182169116836116e2565b6040516323b872dd60e01b5f8181526001600160a01b038781166004528616602452604485905291602083606481808c5af1925060015f5114831661217657838315161561216a573d5f823e3d81fd5b5f883b113d1516831692505b604052505f60605295945050505050565b5f6121906117c9565b54600160401b900460ff16919050565b806001600160a01b03163b5f036121d557604051634c9c8ce360e01b81526001600160a01b0382166004820152602401610878565b5f5160206127655f395f51905f5280546001600160a01b0319166001600160a01b0392909216919091179055565b60605f61221084846122bb565b905080801561223157505f3d118061223157505f846001600160a01b03163b115b156122465761223e6122ce565b9150506107ee565b801561227057604051639996b31560e01b81526001600160a01b0385166004820152602401610878565b3d156122835761227e6122e7565b6117c2565b60405163d6bda27560e01b815260040160405180910390fd5b34156117f95760405163b398979f60e01b815260040160405180910390fd5b5f5f5f835160208501865af49392505050565b6040513d81523d5f602083013e3d602001810160405290565b6040513d5f823e3d81fd5b5f60208284031215612302575f5ffd5b81356001600160e01b031981168114612319575f5ffd5b9392505050565b5f60208284031215612330575f5ffd5b5035919050565b80356001600160a01b038116811461234d575f5ffd5b919050565b5f60208284031215612362575f5ffd5b61231982612337565b5f5f6040838503121561237c575f5ffd5b8235915061238c60208401612337565b90509250929050565b5f5f5f5f5f5f5f60e0888a0312156123ab575f5ffd5b6123b488612337565b96506123c260208901612337565b95506123d060408901612337565b94506123de60608901612337565b93506123ec60808901612337565b92506123fa60a08901612337565b915061240860c08901612337565b905092959891949750929550565b60ff81168114610901575f5ffd5b5f5f5f5f60808587031215612437575f5ffd5b61244085612337565b935061244e60208601612337565b9250604085013561245e81612416565b9150606085013561246e81612416565b939692955090935050565b634e487b7160e01b5f52604160045260245ffd5b5f5f6040838503121561249e575f5ffd5b6124a783612337565b9150602083013567ffffffffffffffff8111156124c2575f5ffd5b8301601f810185136124d2575f5ffd5b803567ffffffffffffffff8111156124ec576124ec612479565b604051601f8201601f19908116603f0116810167ffffffffffffffff8111828210171561251b5761251b612479565b604052818152828201602001871015612532575f5ffd5b816020840160208301375f602083830101528093505050509250929050565b5f5f60408385031215612562575f5ffd5b50508035926020909101359150565b5f5f5f5f60808587031215612584575f5ffd5b843561258f81612416565b935060208501359250604085013561ffff811681146125ac575f5ffd5b91506060850135801515811461246e575f5ffd5b634e487b7160e01b5f52602160045260245ffd5b600481106125f057634e487b7160e01b5f52602160045260245ffd5b9052565b6001600160a01b038981168252881660208201526040810187905260ff868116606083015285166080820152610100810161263260a08301866125d4565b60c082019390935260e001529695505050505050565b602081525f82518060208401528060208501604085015e5f604082850101526040601f19601f83011684010191505092915050565b5f6020828403121561268d575f5ffd5b813561231981612416565b634e487b7160e01b5f52601160045260245ffd5b818103818111156107ee576107ee612698565b80820281158282048414176107ee576107ee612698565b808201808211156107ee576107ee612698565b8281526040810161231960208301846125d4565b5f82518060208501845e5f920191825250919050565b5f60208284031215612723575f5ffd5b5051919050565b5f6020828403121561273a575f5ffd5b815161231981612416565b5f8261275f57634e487b7160e01b5f52601260045260245ffd5b50049056fe360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc02dd7bc7dec4dceedda775e58dd541e08a116c6c53815c0bd028192f7b626800cd5ed15c6e187e77e9aee88184c21f4f2182ab5827cb3b7e07fbedcd63f033009b779b17422d0df92223018b32b4d1fa46e071723d6817e2486d003becc55f00a2646970667358221220a4c5dfb951d741a81ff4294f11439599a8a022dc284fd38e767b67679fd7549b64736f6c634300081c0033",
      "opcodes": "PUSH1 0xC0 PUSH1 0x40 MSTORE ADDRESS PUSH1 0x80 MSTORE CALLVALUE DUP1 ISZERO PUSH2 0x13 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x40 MLOAD PUSH2 0x29AE CODESIZE SUB DUP1 PUSH2 0x29AE DUP4 CODECOPY DUP2 ADD PUSH1 0x40 DUP2 SWAP1 MSTORE PUSH2 0x32 SWAP2 PUSH2 0x123 JUMP JUMPDEST DUP1 PUSH1 0x1 PUSH32 0x9B779B17422D0DF92223018B32B4D1FA46E071723D6817E2486D003BECC55F00 SSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH1 0xA0 MSTORE PUSH2 0x6B PUSH2 0x71 JUMP JUMPDEST POP PUSH2 0x150 JUMP JUMPDEST PUSH32 0xF0C57E16840DF040F15088DC2F81FE391C3923BEC73E23A9662EFC9C229C6A00 DUP1 SLOAD PUSH9 0x10000000000000000 SWAP1 DIV PUSH1 0xFF AND ISZERO PUSH2 0xC1 JUMPI PUSH1 0x40 MLOAD PUSH4 0xF92EE8A9 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0x40 SHL SUB SWAP1 DUP2 AND EQ PUSH2 0x120 JUMPI DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0x40 SHL SUB NOT AND PUSH1 0x1 PUSH1 0x1 PUSH1 0x40 SHL SUB SWAP1 DUP2 OR DUP3 SSTORE PUSH1 0x40 MLOAD SWAP1 DUP2 MSTORE PUSH32 0xC7F505B2F371AE2175EE4913F4499E1F2633A7B5936321EED1CDAEB6115181D2 SWAP1 PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG1 JUMPDEST POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x133 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND DUP2 EQ PUSH2 0x149 JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH1 0x80 MLOAD PUSH1 0xA0 MLOAD PUSH2 0x281A PUSH2 0x194 PUSH0 CODECOPY PUSH0 DUP2 DUP2 PUSH2 0x59D ADD MSTORE DUP2 DUP2 PUSH2 0x1127 ADD MSTORE DUP2 DUP2 PUSH2 0x1169 ADD MSTORE PUSH2 0x1908 ADD MSTORE PUSH0 DUP2 DUP2 PUSH2 0x1A45 ADD MSTORE DUP2 DUP2 PUSH2 0x1A6E ADD MSTORE PUSH2 0x1BAF ADD MSTORE PUSH2 0x281A PUSH0 RETURN INVALID PUSH1 0x80 PUSH1 0x40 MSTORE PUSH1 0x4 CALLDATASIZE LT PUSH2 0x220 JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0x79BFA2E8 GT PUSH2 0x11E JUMPI DUP1 PUSH4 0xC2E4A97B GT PUSH2 0xA8 JUMPI DUP1 PUSH4 0xD55BE8C6 GT PUSH2 0x6D JUMPI DUP1 PUSH4 0xD55BE8C6 EQ PUSH2 0x706 JUMPI DUP1 PUSH4 0xD9C312F4 EQ PUSH2 0x72E JUMPI DUP1 PUSH4 0xE4557F7E EQ PUSH2 0x74D JUMPI DUP1 PUSH4 0xF273B15D EQ PUSH2 0x76C JUMPI DUP1 PUSH4 0xF5B541A6 EQ PUSH2 0x78B JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0xC2E4A97B EQ PUSH2 0x61D JUMPI DUP1 PUSH4 0xC83BF4F6 EQ PUSH2 0x63C JUMPI DUP1 PUSH4 0xD1D79974 EQ PUSH2 0x65B JUMPI DUP1 PUSH4 0xD1EBDB0D EQ PUSH2 0x6BC JUMPI DUP1 PUSH4 0xD547741F EQ PUSH2 0x6E7 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0xA217FDDF GT PUSH2 0xEE JUMPI DUP1 PUSH4 0xA217FDDF EQ PUSH2 0x567 JUMPI DUP1 PUSH4 0xA3D89844 EQ PUSH2 0x57A JUMPI DUP1 PUSH4 0xA3E56FA8 EQ PUSH2 0x58F JUMPI DUP1 PUSH4 0xAD3CB1CC EQ PUSH2 0x5C1 JUMPI DUP1 PUSH4 0xB6B55F25 EQ PUSH2 0x5FE JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0x79BFA2E8 EQ PUSH2 0x490 JUMPI DUP1 PUSH4 0x8456CB59 EQ PUSH2 0x4AF JUMPI DUP1 PUSH4 0x859A62D0 EQ PUSH2 0x4C3 JUMPI DUP1 PUSH4 0x91D14854 EQ PUSH2 0x548 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0x3736BEC3 GT PUSH2 0x1AA JUMPI DUP1 PUSH4 0x4F1EF286 GT PUSH2 0x16F JUMPI DUP1 PUSH4 0x4F1EF286 EQ PUSH2 0x413 JUMPI DUP1 PUSH4 0x52D1902D EQ PUSH2 0x426 JUMPI DUP1 PUSH4 0x542DC2A6 EQ PUSH2 0x43A JUMPI DUP1 PUSH4 0x5C975ABB EQ PUSH2 0x459 JUMPI DUP1 PUSH4 0x7496C5A6 EQ PUSH2 0x47C JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0x3736BEC3 EQ PUSH2 0x381 JUMPI DUP1 PUSH4 0x3E413BEE EQ PUSH2 0x3AF JUMPI DUP1 PUSH4 0x3F4BA83A EQ PUSH2 0x3CD JUMPI DUP1 PUSH4 0x4135F69A EQ PUSH2 0x3E1 JUMPI DUP1 PUSH4 0x4DF6A34C EQ PUSH2 0x3F4 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0x27E235E3 GT PUSH2 0x1F0 JUMPI DUP1 PUSH4 0x27E235E3 EQ PUSH2 0x2D8 JUMPI DUP1 PUSH4 0x2E1A7D4D EQ PUSH2 0x303 JUMPI DUP1 PUSH4 0x2F2FF15D EQ PUSH2 0x324 JUMPI DUP1 PUSH4 0x35876476 EQ PUSH2 0x343 JUMPI DUP1 PUSH4 0x36568ABE EQ PUSH2 0x362 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0x1FFC9A7 EQ PUSH2 0x22B JUMPI DUP1 PUSH4 0x30758CD EQ PUSH2 0x25F JUMPI DUP1 PUSH4 0x1570376E EQ PUSH2 0x296 JUMPI DUP1 PUSH4 0x248A9CA3 EQ PUSH2 0x2B9 JUMPI PUSH0 PUSH0 REVERT JUMPDEST CALLDATASIZE PUSH2 0x227 JUMPI STOP JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x236 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x24A PUSH2 0x245 CALLDATASIZE PUSH1 0x4 PUSH2 0x22F2 JUMP JUMPDEST PUSH2 0x7BE JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 ISZERO ISZERO DUP2 MSTORE PUSH1 0x20 ADD JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x26A JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x4 SLOAD PUSH2 0x27E SWAP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 SWAP2 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0x256 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x2A1 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH1 0x5 SLOAD DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0x256 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x2C4 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH2 0x2D3 CALLDATASIZE PUSH1 0x4 PUSH2 0x2320 JUMP JUMPDEST PUSH2 0x7F4 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x2E3 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH2 0x2F2 CALLDATASIZE PUSH1 0x4 PUSH2 0x2352 JUMP JUMPDEST PUSH1 0x6 PUSH1 0x20 MSTORE PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x30E JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x31D CALLDATASIZE PUSH1 0x4 PUSH2 0x2320 JUMP JUMPDEST PUSH2 0x814 JUMP JUMPDEST STOP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x32F JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x33E CALLDATASIZE PUSH1 0x4 PUSH2 0x236B JUMP JUMPDEST PUSH2 0x904 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x34E JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x35D CALLDATASIZE PUSH1 0x4 PUSH2 0x2395 JUMP JUMPDEST PUSH2 0x926 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x36D JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x37C CALLDATASIZE PUSH1 0x4 PUSH2 0x236B JUMP JUMPDEST PUSH2 0xBC8 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x38C JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x24A PUSH2 0x39B CALLDATASIZE PUSH1 0x4 PUSH2 0x2352 JUMP JUMPDEST PUSH1 0xA PUSH1 0x20 MSTORE PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD PUSH1 0xFF AND DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x3BA JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH0 SLOAD PUSH2 0x27E SWAP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x3D8 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0xC00 JUMP JUMPDEST PUSH2 0x322 PUSH2 0x3EF CALLDATASIZE PUSH1 0x4 PUSH2 0x2424 JUMP JUMPDEST PUSH2 0xC12 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x3FF JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x2 SLOAD PUSH2 0x27E SWAP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP2 JUMP JUMPDEST PUSH2 0x322 PUSH2 0x421 CALLDATASIZE PUSH1 0x4 PUSH2 0x248D JUMP JUMPDEST PUSH2 0x10E2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x431 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH2 0x1101 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x445 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x454 CALLDATASIZE PUSH1 0x4 PUSH2 0x2551 JUMP JUMPDEST PUSH2 0x111C JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x464 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27A5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SLOAD PUSH1 0xFF AND PUSH2 0x24A JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x487 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH1 0x64 DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x49B JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x4AA CALLDATASIZE PUSH1 0x4 PUSH2 0x2571 JUMP JUMPDEST PUSH2 0x11A0 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x4BA JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x12AE JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x4CE JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x534 PUSH2 0x4DD CALLDATASIZE PUSH1 0x4 PUSH2 0x2320 JUMP JUMPDEST PUSH1 0x7 PUSH1 0x20 MSTORE PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x40 SWAP1 KECCAK256 DUP1 SLOAD PUSH1 0x1 DUP3 ADD SLOAD PUSH1 0x2 DUP4 ADD SLOAD PUSH1 0x3 DUP5 ADD SLOAD PUSH1 0x4 DUP6 ADD SLOAD PUSH1 0x5 SWAP1 SWAP6 ADD SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP5 DUP6 AND SWAP6 SWAP5 SWAP1 SWAP4 AND SWAP4 SWAP2 SWAP3 PUSH1 0xFF DUP1 DUP4 AND SWAP4 PUSH2 0x100 DUP5 DIV DUP3 AND SWAP4 PUSH3 0x10000 SWAP1 DIV SWAP1 SWAP2 AND SWAP2 DUP9 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH2 0x256 SWAP9 SWAP8 SWAP7 SWAP6 SWAP5 SWAP4 SWAP3 SWAP2 SWAP1 PUSH2 0x25F4 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x553 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x24A PUSH2 0x562 CALLDATASIZE PUSH1 0x4 PUSH2 0x236B JUMP JUMPDEST PUSH2 0x12C0 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x572 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH0 DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x585 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH1 0xB SLOAD DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x59A JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH32 0x0 PUSH2 0x27E JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x5CC JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x5F1 PUSH1 0x40 MLOAD DUP1 PUSH1 0x40 ADD PUSH1 0x40 MSTORE DUP1 PUSH1 0x5 DUP2 MSTORE PUSH1 0x20 ADD PUSH5 0x352E302E3 PUSH1 0xDC SHL DUP2 MSTORE POP DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH2 0x256 SWAP2 SWAP1 PUSH2 0x2648 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x609 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x618 CALLDATASIZE PUSH1 0x4 PUSH2 0x2320 JUMP JUMPDEST PUSH2 0x12F6 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x628 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x637 CALLDATASIZE PUSH1 0x4 PUSH2 0x2352 JUMP JUMPDEST PUSH2 0x13AB JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x647 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x3 SLOAD PUSH2 0x27E SWAP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x666 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x69C PUSH2 0x675 CALLDATASIZE PUSH1 0x4 PUSH2 0x267D JUMP JUMPDEST PUSH1 0x9 PUSH1 0x20 MSTORE PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x40 SWAP1 KECCAK256 DUP1 SLOAD PUSH1 0x1 SWAP1 SWAP2 ADD SLOAD PUSH2 0xFFFF DUP2 AND SWAP1 PUSH3 0x10000 SWAP1 DIV PUSH1 0xFF AND DUP4 JUMP JUMPDEST PUSH1 0x40 DUP1 MLOAD SWAP4 DUP5 MSTORE PUSH2 0xFFFF SWAP1 SWAP3 AND PUSH1 0x20 DUP5 ADD MSTORE ISZERO ISZERO SWAP1 DUP3 ADD MSTORE PUSH1 0x60 ADD PUSH2 0x256 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x6C7 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH2 0x6D6 CALLDATASIZE PUSH1 0x4 PUSH2 0x2320 JUMP JUMPDEST PUSH1 0x8 PUSH1 0x20 MSTORE PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x6F2 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x701 CALLDATASIZE PUSH1 0x4 PUSH2 0x236B JUMP JUMPDEST PUSH2 0x142E JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x711 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x71B PUSH2 0x3E8 DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH2 0xFFFF SWAP1 SWAP2 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0x256 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x739 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x748 CALLDATASIZE PUSH1 0x4 PUSH2 0x2320 JUMP JUMPDEST PUSH2 0x144A JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x758 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x767 CALLDATASIZE PUSH1 0x4 PUSH2 0x2352 JUMP JUMPDEST PUSH2 0x1644 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x777 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x1 SLOAD PUSH2 0x27E SWAP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x796 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH32 0x97667070C54EF182B0F5858B034BEAC1B6F3089AA2D3188BB1E8929F4FA9B929 DUP2 JUMP JUMPDEST PUSH0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xE0 SHL SUB NOT DUP3 AND PUSH4 0x7965DB0B PUSH1 0xE0 SHL EQ DUP1 PUSH2 0x7EE JUMPI POP PUSH4 0x1FFC9A7 PUSH1 0xE0 SHL PUSH1 0x1 PUSH1 0x1 PUSH1 0xE0 SHL SUB NOT DUP4 AND EQ JUMPDEST SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 SWAP1 DUP2 MSTORE PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2785 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 PUSH1 0x1 ADD SLOAD SWAP1 JUMP JUMPDEST PUSH2 0x81C PUSH2 0x16C7 JUMP JUMPDEST DUP1 PUSH0 SUB PUSH2 0x83C JUMPI PUSH1 0x40 MLOAD PUSH4 0x1F2A2005 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST CALLER PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD DUP2 DUP2 LT ISZERO PUSH2 0x881 JUMPI PUSH1 0x40 MLOAD PUSH4 0xDB42144D PUSH1 0xE0 SHL DUP2 MSTORE CALLER PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 DUP2 ADD DUP4 SWAP1 MSTORE PUSH1 0x44 DUP2 ADD DUP3 SWAP1 MSTORE PUSH1 0x64 ADD JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0x88B DUP3 DUP3 PUSH2 0x26AC JUMP JUMPDEST CALLER PUSH0 DUP2 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 DUP2 KECCAK256 SWAP3 SWAP1 SWAP3 SSTORE SWAP1 SLOAD PUSH2 0x8B5 SWAP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 SWAP2 AND SWAP1 DUP5 PUSH2 0x16E2 JUMP JUMPDEST PUSH1 0x40 MLOAD DUP3 DUP2 MSTORE CALLER SWAP1 PUSH32 0x7084F5476618D8E60B11EF0D7D3F06914655ADB8793E28FF7F018D4C76D505D5 SWAP1 PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG2 POP PUSH2 0x901 PUSH1 0x1 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SSTORE JUMP JUMPDEST POP JUMP JUMPDEST PUSH2 0x90D DUP3 PUSH2 0x7F4 JUMP JUMPDEST PUSH2 0x916 DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH2 0x920 DUP4 DUP4 PUSH2 0x1721 JUMP JUMPDEST POP POP POP POP JUMP JUMPDEST PUSH0 PUSH2 0x92F PUSH2 0x17C9 JUMP JUMPDEST DUP1 SLOAD SWAP1 SWAP2 POP PUSH1 0xFF PUSH1 0x1 PUSH1 0x40 SHL DUP3 DIV AND ISZERO SWAP1 PUSH8 0xFFFFFFFFFFFFFFFF AND PUSH0 DUP2 ISZERO DUP1 ISZERO PUSH2 0x956 JUMPI POP DUP3 JUMPDEST SWAP1 POP PUSH0 DUP3 PUSH8 0xFFFFFFFFFFFFFFFF AND PUSH1 0x1 EQ DUP1 ISZERO PUSH2 0x972 JUMPI POP ADDRESS EXTCODESIZE ISZERO JUMPDEST SWAP1 POP DUP2 ISZERO DUP1 ISZERO PUSH2 0x980 JUMPI POP DUP1 ISZERO JUMPDEST ISZERO PUSH2 0x99E JUMPI PUSH1 0x40 MLOAD PUSH4 0xF92EE8A9 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST DUP5 SLOAD PUSH8 0xFFFFFFFFFFFFFFFF NOT AND PUSH1 0x1 OR DUP6 SSTORE DUP4 ISZERO PUSH2 0x9C8 JUMPI DUP5 SLOAD PUSH1 0xFF PUSH1 0x40 SHL NOT AND PUSH1 0x1 PUSH1 0x40 SHL OR DUP6 SSTORE JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP13 AND PUSH2 0x9EF JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP12 AND PUSH2 0xA16 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP11 AND PUSH2 0xA3D JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP10 AND PUSH2 0xA64 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP9 AND PUSH2 0xA8B JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND PUSH2 0xAB2 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND PUSH2 0xAD9 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0xAE1 PUSH2 0x17F1 JUMP JUMPDEST PUSH2 0xAE9 PUSH2 0x17F1 JUMP JUMPDEST PUSH2 0xAF3 PUSH0 DUP14 PUSH2 0x1721 JUMP JUMPDEST POP PUSH2 0xB1E PUSH32 0x97667070C54EF182B0F5858B034BEAC1B6F3089AA2D3188BB1E8929F4FA9B929 DUP13 PUSH2 0x1721 JUMP JUMPDEST POP PUSH1 0x2 DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB NOT SWAP1 DUP2 AND PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP14 DUP2 AND SWAP2 SWAP1 SWAP2 OR SWAP1 SWAP3 SSTORE PUSH1 0x3 DUP1 SLOAD DUP3 AND DUP13 DUP5 AND OR SWAP1 SSTORE PUSH1 0x4 DUP1 SLOAD DUP3 AND DUP12 DUP5 AND OR SWAP1 SSTORE PUSH1 0x1 DUP1 SLOAD DUP3 AND DUP11 DUP5 AND OR SWAP1 SSTORE PUSH0 DUP1 SLOAD SWAP1 SWAP2 AND SWAP2 DUP9 AND SWAP2 SWAP1 SWAP2 OR SWAP1 SSTORE DUP4 ISZERO PUSH2 0xBBA JUMPI DUP5 SLOAD PUSH1 0xFF PUSH1 0x40 SHL NOT AND DUP6 SSTORE PUSH1 0x40 MLOAD PUSH1 0x1 DUP2 MSTORE PUSH32 0xC7F505B2F371AE2175EE4913F4499E1F2633A7B5936321EED1CDAEB6115181D2 SWAP1 PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG1 JUMPDEST POP POP POP POP POP POP POP POP POP POP POP POP JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND CALLER EQ PUSH2 0xBF1 JUMPI PUSH1 0x40 MLOAD PUSH4 0x334BD919 PUSH1 0xE1 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0xBFB DUP3 DUP3 PUSH2 0x17FB JUMP JUMPDEST POP POP POP JUMP JUMPDEST PUSH0 PUSH2 0xC0A DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH2 0x901 PUSH2 0x1874 JUMP JUMPDEST PUSH32 0x97667070C54EF182B0F5858B034BEAC1B6F3089AA2D3188BB1E8929F4FA9B929 PUSH2 0xC3C DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH2 0xC44 PUSH2 0x18D3 JUMP JUMPDEST PUSH2 0xC4C PUSH2 0x16C7 JUMP JUMPDEST PUSH1 0xFF DUP1 DUP4 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x9 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 DUP2 MLOAD PUSH1 0x60 DUP2 ADD DUP4 MSTORE DUP2 SLOAD DUP1 DUP3 MSTORE PUSH1 0x1 SWAP1 SWAP3 ADD SLOAD PUSH2 0xFFFF DUP2 AND SWAP5 DUP3 ADD SWAP5 SWAP1 SWAP5 MSTORE PUSH3 0x10000 SWAP1 SWAP4 DIV SWAP1 SWAP5 AND ISZERO ISZERO SWAP1 DUP3 ADD MSTORE SWAP2 SWAP1 SUB PUSH2 0xCB5 JUMPI PUSH1 0x40 MLOAD PUSH4 0x5E50D4AB PUSH1 0xE1 SHL DUP2 MSTORE PUSH1 0xFF DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST DUP1 PUSH1 0x40 ADD MLOAD PUSH2 0xCDC JUMPI PUSH1 0x40 MLOAD PUSH4 0x9ED9310D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0xFF DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND ISZERO DUP1 PUSH2 0xCF9 JUMPI POP PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP6 AND ISZERO JUMPDEST ISZERO PUSH2 0xD17 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST DUP1 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD DUP2 GT ISZERO PUSH2 0xD7A JUMPI PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND PUSH0 DUP2 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 DUP2 SWAP1 KECCAK256 SLOAD SWAP1 MLOAD PUSH4 0xDB42144D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD SWAP3 SWAP1 SWAP3 MSTORE PUSH1 0x24 DUP3 ADD DUP4 SWAP1 MSTORE PUSH1 0x44 DUP3 ADD MSTORE PUSH1 0x64 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD DUP2 GT ISZERO PUSH2 0xDDB JUMPI PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND PUSH0 DUP2 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 DUP2 SWAP1 KECCAK256 SLOAD SWAP1 MLOAD PUSH4 0xDB42144D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD SWAP3 SWAP1 SWAP3 MSTORE PUSH1 0x24 DUP3 ADD DUP4 SWAP1 MSTORE PUSH1 0x44 DUP3 ADD MSTORE PUSH1 0x64 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0xA PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD PUSH1 0xFF AND ISZERO PUSH2 0xE1F JUMPI PUSH1 0x40 MLOAD PUSH4 0x6A09381 PUSH1 0xE4 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP9 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0xA PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD PUSH1 0xFF AND ISZERO PUSH2 0xE63 JUMPI PUSH1 0x40 MLOAD PUSH4 0x6A09381 PUSH1 0xE4 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 DUP2 KECCAK256 DUP1 SLOAD DUP4 SWAP3 SWAP1 PUSH2 0xE8A SWAP1 DUP5 SWAP1 PUSH2 0x26AC JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 DUP2 KECCAK256 DUP1 SLOAD DUP4 SWAP3 SWAP1 PUSH2 0xEB6 SWAP1 DUP5 SWAP1 PUSH2 0x26AC JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 DUP2 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0xA PUSH1 0x20 MSTORE PUSH1 0x40 DUP1 DUP3 KECCAK256 DUP1 SLOAD PUSH1 0x1 PUSH1 0xFF NOT SWAP2 DUP3 AND DUP2 OR SWAP1 SWAP3 SSTORE SWAP4 DUP11 AND DUP4 MSTORE SWAP2 KECCAK256 DUP1 SLOAD SWAP1 SWAP3 AND OR SWAP1 SSTORE PUSH2 0xEFD DUP2 PUSH1 0x2 PUSH2 0x26BF JUMP JUMPDEST PUSH1 0xB PUSH0 DUP3 DUP3 SLOAD PUSH2 0xF0D SWAP2 SWAP1 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0x5 DUP1 SLOAD PUSH1 0x1 ADD SWAP1 DUP2 SWAP1 SSTORE PUSH0 PUSH2 0xF29 BASEFEE PUSH1 0x2 PUSH2 0x26BF JUMP JUMPDEST PUSH2 0xF38 SWAP1 PUSH5 0x4A817C800 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0xF4A CALLVALUE PUSH3 0x7A120 DUP5 CALLER PUSH2 0x1903 JUMP JUMPDEST PUSH1 0x40 DUP1 MLOAD PUSH2 0x100 DUP2 ADD DUP3 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP1 DUP15 AND DUP3 MSTORE DUP13 AND PUSH1 0x20 DUP3 ADD MSTORE SWAP1 DUP2 ADD DUP7 SWAP1 MSTORE PUSH1 0xFF DUP1 DUP12 AND PUSH1 0x60 DUP4 ADD MSTORE DUP10 AND PUSH1 0x80 DUP3 ADD MSTORE SWAP1 SWAP2 POP PUSH1 0xA0 DUP2 ADD PUSH1 0x1 DUP2 MSTORE NUMBER PUSH1 0x20 DUP1 DUP4 ADD SWAP2 SWAP1 SWAP2 MSTORE PUSH1 0x40 SWAP2 DUP3 ADD DUP5 SWAP1 MSTORE PUSH0 DUP7 DUP2 MSTORE PUSH1 0x7 DUP3 MSTORE DUP3 SWAP1 KECCAK256 DUP4 MLOAD DUP2 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP2 DUP3 AND PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB NOT SWAP2 DUP3 AND OR DUP4 SSTORE SWAP3 DUP6 ADD MLOAD PUSH1 0x1 DUP4 ADD DUP1 SLOAD SWAP2 SWAP1 SWAP3 AND SWAP4 AND SWAP3 SWAP1 SWAP3 OR SWAP1 SWAP2 SSTORE SWAP1 DUP3 ADD MLOAD PUSH1 0x2 DUP3 ADD SSTORE PUSH1 0x60 DUP3 ADD MLOAD PUSH1 0x3 DUP1 DUP4 ADD DUP1 SLOAD PUSH1 0x80 DUP7 ADD MLOAD PUSH1 0xFF SWAP1 DUP2 AND PUSH2 0x100 MUL PUSH2 0xFFFF NOT SWAP1 SWAP3 AND SWAP5 AND SWAP4 SWAP1 SWAP4 OR SWAP3 SWAP1 SWAP3 OR DUP1 DUP4 SSTORE PUSH1 0xA0 DUP6 ADD MLOAD SWAP3 SWAP2 PUSH3 0xFF0000 NOT SWAP1 SWAP2 AND SWAP1 PUSH3 0x10000 SWAP1 DUP5 SWAP1 DUP2 GT ISZERO PUSH2 0x103A JUMPI PUSH2 0x103A PUSH2 0x25C0 JUMP JUMPDEST MUL OR SWAP1 SSTORE POP PUSH1 0xC0 DUP3 ADD MLOAD PUSH1 0x4 DUP3 ADD SSTORE PUSH1 0xE0 SWAP1 SWAP2 ADD MLOAD PUSH1 0x5 SWAP1 SWAP2 ADD SSTORE PUSH0 DUP2 DUP2 MSTORE PUSH1 0x8 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 SWAP2 DUP3 SWAP1 KECCAK256 DUP6 SWAP1 SSTORE DUP2 MLOAD PUSH1 0xFF DUP1 DUP13 AND DUP3 MSTORE DUP11 AND SWAP2 DUP2 ADD SWAP2 SWAP1 SWAP2 MSTORE SWAP1 DUP2 ADD DUP6 SWAP1 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP11 DUP2 AND SWAP2 SWAP1 DUP13 AND SWAP1 DUP6 SWAP1 PUSH32 0xB77F6D0D7FE2CD0B82A1A75BAB951D2C13BAF062F0E24BE650CE2E602326827A SWAP1 PUSH1 0x60 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG4 POP POP POP POP POP PUSH2 0x10DB PUSH1 0x1 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SSTORE JUMP JUMPDEST POP POP POP POP POP JUMP JUMPDEST PUSH2 0x10EA PUSH2 0x1A3A JUMP JUMPDEST PUSH2 0x10F3 DUP3 PUSH2 0x1ADE JUMP JUMPDEST PUSH2 0x10FD DUP3 DUP3 PUSH2 0x1AE8 JUMP JUMPDEST POP POP JUMP JUMPDEST PUSH0 PUSH2 0x110A PUSH2 0x1BA4 JUMP JUMPDEST POP PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2765 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SWAP1 JUMP JUMPDEST CALLER PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB PUSH32 0x0 AND EQ PUSH2 0x1196 JUMPI PUSH1 0x40 MLOAD PUSH4 0x73E64FD PUSH1 0xE2 SHL DUP2 MSTORE CALLER PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB PUSH32 0x0 AND PUSH1 0x24 DUP3 ADD MSTORE PUSH1 0x44 ADD PUSH2 0x878 JUMP JUMPDEST PUSH2 0x10FD DUP3 DUP3 PUSH2 0x1BED JUMP JUMPDEST PUSH0 PUSH2 0x11AA DUP2 PUSH2 0x1717 JUMP JUMPDEST DUP5 PUSH1 0xFF AND PUSH0 SUB PUSH2 0x11D2 JUMPI PUSH1 0x40 MLOAD PUSH4 0x5E50D4AB PUSH1 0xE1 SHL DUP2 MSTORE PUSH1 0xFF DUP7 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH2 0x3E8 PUSH2 0xFFFF DUP5 AND GT ISZERO PUSH2 0x1207 JUMPI PUSH1 0x40 MLOAD PUSH4 0x84C6B9B5 PUSH1 0xE0 SHL DUP2 MSTORE PUSH2 0xFFFF DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH2 0x3E8 PUSH1 0x24 DUP3 ADD MSTORE PUSH1 0x44 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x40 DUP1 MLOAD PUSH1 0x60 DUP1 DUP3 ADD DUP4 MSTORE DUP7 DUP3 MSTORE PUSH2 0xFFFF DUP7 DUP2 AND PUSH1 0x20 DUP1 DUP6 ADD DUP3 DUP2 MSTORE DUP9 ISZERO ISZERO DUP7 DUP9 ADD DUP2 DUP2 MSTORE PUSH1 0xFF DUP15 AND PUSH0 DUP2 DUP2 MSTORE PUSH1 0x9 DUP7 MSTORE DUP11 SWAP1 KECCAK256 SWAP9 MLOAD DUP10 SSTORE SWAP3 MLOAD PUSH1 0x1 SWAP1 SWAP9 ADD DUP1 SLOAD SWAP2 MLOAD ISZERO ISZERO PUSH3 0x10000 MUL PUSH3 0xFFFFFF NOT SWAP1 SWAP3 AND SWAP9 SWAP1 SWAP7 AND SWAP8 SWAP1 SWAP8 OR SWAP7 SWAP1 SWAP7 OR SWAP1 SWAP4 SSTORE DUP6 MLOAD DUP11 DUP2 MSTORE SWAP1 DUP2 ADD SWAP2 SWAP1 SWAP2 MSTORE SWAP4 DUP5 ADD SWAP3 SWAP1 SWAP3 MSTORE SWAP1 SWAP2 PUSH31 0x1A3607561FDD1E2A8FF98AD38BF5B3138A008224BB47F46726D3E8C1F32176 SWAP2 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG2 POP POP POP POP POP JUMP JUMPDEST PUSH0 PUSH2 0x12B8 DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH2 0x901 PUSH2 0x1E84 JUMP JUMPDEST PUSH0 SWAP2 DUP3 MSTORE PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2785 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP5 KECCAK256 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP4 SWAP1 SWAP4 AND DUP5 MSTORE SWAP2 SWAP1 MSTORE SWAP1 KECCAK256 SLOAD PUSH1 0xFF AND SWAP1 JUMP JUMPDEST PUSH2 0x12FE PUSH2 0x16C7 JUMP JUMPDEST PUSH2 0x1306 PUSH2 0x18D3 JUMP JUMPDEST DUP1 PUSH0 SUB PUSH2 0x1326 JUMPI PUSH1 0x40 MLOAD PUSH4 0x1F2A2005 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST CALLER PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 DUP2 KECCAK256 DUP1 SLOAD DUP4 SWAP3 SWAP1 PUSH2 0x1344 SWAP1 DUP5 SWAP1 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH0 SLOAD PUSH2 0x1360 SWAP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND CALLER ADDRESS DUP5 PUSH2 0x1ECC JUMP JUMPDEST PUSH1 0x40 MLOAD DUP2 DUP2 MSTORE CALLER SWAP1 PUSH32 0x2DA466A7B24304F47E87FA2E1E5A81B9831CE54FEC19055CE277CA2F39BA42C4 SWAP1 PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG2 PUSH2 0x901 PUSH1 0x1 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SSTORE JUMP JUMPDEST PUSH0 PUSH2 0x13B5 DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH2 0x13DC JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP5 DUP2 AND PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB NOT DUP4 AND DUP2 OR SWAP1 SWAP4 SSTORE PUSH1 0x40 MLOAD SWAP2 AND SWAP2 SWAP1 DUP3 SWAP1 PUSH32 0x7E522393628591555DFDBB9C20565CCAB1B36F2AD4EB5D0A77A51E1628BB1A5A SWAP1 PUSH0 SWAP1 LOG3 POP POP POP JUMP JUMPDEST PUSH2 0x1437 DUP3 PUSH2 0x7F4 JUMP JUMPDEST PUSH2 0x1440 DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH2 0x920 DUP4 DUP4 PUSH2 0x17FB JUMP JUMPDEST PUSH2 0x1452 PUSH2 0x16C7 JUMP JUMPDEST PUSH0 DUP2 DUP2 MSTORE PUSH1 0x7 PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 PUSH1 0x1 PUSH1 0x3 DUP3 DUP2 ADD SLOAD PUSH3 0x10000 SWAP1 DIV PUSH1 0xFF AND SWAP1 DUP2 GT ISZERO PUSH2 0x1480 JUMPI PUSH2 0x1480 PUSH2 0x25C0 JUMP JUMPDEST EQ PUSH2 0x14B3 JUMPI DUP2 DUP2 PUSH1 0x3 ADD PUSH1 0x2 SWAP1 SLOAD SWAP1 PUSH2 0x100 EXP SWAP1 DIV PUSH1 0xFF AND PUSH1 0x40 MLOAD PUSH4 0x6C89BB07 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH2 0x878 SWAP3 SWAP2 SWAP1 PUSH2 0x26E9 JUMP JUMPDEST DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND CALLER EQ DUP1 ISZERO SWAP1 PUSH2 0x14DA JUMPI POP PUSH1 0x1 DUP2 ADD SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND CALLER EQ ISZERO JUMPDEST ISZERO PUSH2 0x1501 JUMPI PUSH1 0x40 MLOAD PUSH4 0x1CBBD2C3 PUSH1 0xE3 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD DUP4 SWAP1 MSTORE CALLER PUSH1 0x24 DUP3 ADD MSTORE PUSH1 0x44 ADD PUSH2 0x878 JUMP JUMPDEST PUSH0 PUSH1 0x64 DUP3 PUSH1 0x4 ADD SLOAD PUSH2 0x1513 SWAP2 SWAP1 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 POP DUP1 NUMBER GT PUSH2 0x1545 JUMPI PUSH1 0x40 MLOAD PUSH4 0x5EC4CB4B PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD DUP5 SWAP1 MSTORE NUMBER PUSH1 0x24 DUP3 ADD MSTORE PUSH1 0x44 DUP2 ADD DUP3 SWAP1 MSTORE PUSH1 0x64 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x3 DUP3 ADD DUP1 SLOAD PUSH3 0xFF0000 NOT AND PUSH3 0x30000 OR SWAP1 SSTORE DUP2 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 DUP2 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0xA PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 DUP1 SLOAD PUSH1 0xFF NOT SWAP1 DUP2 AND SWAP1 SWAP2 SSTORE PUSH1 0x1 DUP8 ADD SLOAD DUP6 AND DUP5 MSTORE DUP2 DUP5 KECCAK256 DUP1 SLOAD SWAP1 SWAP2 AND SWAP1 SSTORE PUSH1 0x2 DUP7 ADD SLOAD DUP7 SLOAD SWAP1 SWAP5 AND DUP4 MSTORE PUSH1 0x6 SWAP1 SWAP2 MSTORE DUP2 KECCAK256 DUP1 SLOAD SWAP1 SWAP2 SWAP1 PUSH2 0x15B6 SWAP1 DUP5 SWAP1 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0x2 DUP3 ADD SLOAD PUSH1 0x1 DUP4 ADD SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 DUP2 KECCAK256 DUP1 SLOAD SWAP1 SWAP2 SWAP1 PUSH2 0x15EB SWAP1 DUP5 SWAP1 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0x2 DUP1 DUP4 ADD SLOAD PUSH1 0xB DUP1 SLOAD SWAP2 SWAP1 SWAP3 MUL SWAP1 SUB SWAP1 SSTORE PUSH1 0x40 MLOAD DUP4 SWAP1 PUSH32 0xE6869595D58C61AA991D00ACB41AC260A2D3B5A40D58255F6AAD94A14C2804A7 SWAP1 PUSH0 SWAP1 LOG2 POP POP PUSH2 0x901 PUSH1 0x1 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SSTORE JUMP JUMPDEST PUSH0 PUSH2 0x164E DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH2 0x1675 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x4 DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP5 DUP2 AND PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB NOT DUP4 AND DUP2 OR SWAP1 SWAP4 SSTORE PUSH1 0x40 MLOAD SWAP2 AND SWAP2 SWAP1 DUP3 SWAP1 PUSH32 0x3D849F555610C4AFDF70E6909AA52E03E92B62A343C68CE954F9E8B3A28E5A71 SWAP1 PUSH0 SWAP1 LOG3 POP POP POP JUMP JUMPDEST PUSH2 0x16CF PUSH2 0x1F02 JUMP JUMPDEST PUSH1 0x2 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SSTORE JUMP JUMPDEST PUSH2 0x16EF DUP4 DUP4 DUP4 PUSH1 0x1 PUSH2 0x1F31 JUMP JUMPDEST PUSH2 0xBFB JUMPI PUSH1 0x40 MLOAD PUSH4 0x5274AFE7 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH2 0x901 DUP2 CALLER PUSH2 0x1F93 JUMP JUMPDEST PUSH0 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2785 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE PUSH2 0x173A DUP5 DUP5 PUSH2 0x12C0 JUMP JUMPDEST PUSH2 0x17B9 JUMPI PUSH0 DUP5 DUP2 MSTORE PUSH1 0x20 DUP3 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND DUP5 MSTORE SWAP1 SWAP2 MSTORE SWAP1 KECCAK256 DUP1 SLOAD PUSH1 0xFF NOT AND PUSH1 0x1 OR SWAP1 SSTORE PUSH2 0x176F CALLER SWAP1 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP4 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP6 PUSH32 0x2F8788117E7EFF1D82E926EC794901D17C78024A50270940304540A733656F0D PUSH1 0x40 MLOAD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG4 PUSH1 0x1 SWAP2 POP POP PUSH2 0x7EE JUMP JUMPDEST PUSH0 SWAP2 POP POP PUSH2 0x7EE JUMP JUMPDEST POP SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 DUP1 PUSH32 0xF0C57E16840DF040F15088DC2F81FE391C3923BEC73E23A9662EFC9C229C6A00 PUSH2 0x7EE JUMP JUMPDEST PUSH2 0x17F9 PUSH2 0x1FCC JUMP JUMPDEST JUMP JUMPDEST PUSH0 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2785 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE PUSH2 0x1814 DUP5 DUP5 PUSH2 0x12C0 JUMP JUMPDEST ISZERO PUSH2 0x17B9 JUMPI PUSH0 DUP5 DUP2 MSTORE PUSH1 0x20 DUP3 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND DUP1 DUP6 MSTORE SWAP3 MSTORE DUP1 DUP4 KECCAK256 DUP1 SLOAD PUSH1 0xFF NOT AND SWAP1 SSTORE MLOAD CALLER SWAP3 DUP8 SWAP2 PUSH32 0xF6391F5C32D9C69D2A47EA670B442974B53935D1EDC7FD64EB21E047A839171B SWAP2 SWAP1 LOG4 PUSH1 0x1 SWAP2 POP POP PUSH2 0x7EE JUMP JUMPDEST PUSH2 0x187C PUSH2 0x1FF1 JUMP JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27A5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE DUP1 SLOAD PUSH1 0xFF NOT AND DUP2 SSTORE PUSH32 0x5DB9EE0A495BF2E6FF9C91A7834C1BA4FDD244A5E8AA4E537BD38AEAE4B073AA CALLER JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 SWAP2 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG1 POP JUMP JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27A5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SLOAD PUSH1 0xFF AND ISZERO PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD93C0665 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH0 PUSH0 PUSH0 PUSH32 0x0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP8 DUP8 DUP8 DUP8 PUSH1 0x40 MLOAD PUSH1 0x24 ADD PUSH2 0x1960 SWAP4 SWAP3 SWAP2 SWAP1 SWAP3 DUP4 MSTORE PUSH1 0x20 DUP4 ADD SWAP2 SWAP1 SWAP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH1 0x40 DUP3 ADD MSTORE PUSH1 0x60 ADD SWAP1 JUMP JUMPDEST PUSH1 0x40 DUP1 MLOAD PUSH1 0x1F NOT DUP2 DUP5 SUB ADD DUP2 MSTORE SWAP2 DUP2 MSTORE PUSH1 0x20 DUP3 ADD DUP1 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xE0 SHL SUB AND PUSH4 0x30AC5E0B PUSH1 0xE2 SHL OR SWAP1 MSTORE MLOAD PUSH2 0x1995 SWAP2 SWAP1 PUSH2 0x26FD JUMP JUMPDEST PUSH0 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 DUP6 DUP8 GAS CALL SWAP3 POP POP POP RETURNDATASIZE DUP1 PUSH0 DUP2 EQ PUSH2 0x19CF JUMPI PUSH1 0x40 MLOAD SWAP2 POP PUSH1 0x1F NOT PUSH1 0x3F RETURNDATASIZE ADD AND DUP3 ADD PUSH1 0x40 MSTORE RETURNDATASIZE DUP3 MSTORE RETURNDATASIZE PUSH0 PUSH1 0x20 DUP5 ADD RETURNDATACOPY PUSH2 0x19D4 JUMP JUMPDEST PUSH1 0x60 SWAP2 POP JUMPDEST POP SWAP2 POP SWAP2 POP DUP2 PUSH2 0x1A1B JUMPI PUSH1 0x40 MLOAD PUSH3 0x461BCD PUSH1 0xE5 SHL DUP2 MSTORE PUSH1 0x20 PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x12 PUSH1 0x24 DUP3 ADD MSTORE PUSH18 0x159491881C995C5D595CDD0819985A5B1959 PUSH1 0x72 SHL PUSH1 0x44 DUP3 ADD MSTORE PUSH1 0x64 ADD PUSH2 0x878 JUMP JUMPDEST DUP1 DUP1 PUSH1 0x20 ADD SWAP1 MLOAD DUP2 ADD SWAP1 PUSH2 0x1A2F SWAP2 SWAP1 PUSH2 0x2713 JUMP JUMPDEST SWAP8 SWAP7 POP POP POP POP POP POP POP JUMP JUMPDEST ADDRESS PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB PUSH32 0x0 AND EQ DUP1 PUSH2 0x1AC0 JUMPI POP PUSH32 0x0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH2 0x1AB4 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2765 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND EQ ISZERO JUMPDEST ISZERO PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0x703E46DD PUSH1 0xE1 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH0 PUSH2 0x10FD DUP2 PUSH2 0x1717 JUMP JUMPDEST DUP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH4 0x52D1902D PUSH1 0x40 MLOAD DUP2 PUSH4 0xFFFFFFFF AND PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x20 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 DUP7 GAS STATICCALL SWAP3 POP POP POP DUP1 ISZERO PUSH2 0x1B42 JUMPI POP PUSH1 0x40 DUP1 MLOAD PUSH1 0x1F RETURNDATASIZE SWAP1 DUP2 ADD PUSH1 0x1F NOT AND DUP3 ADD SWAP1 SWAP3 MSTORE PUSH2 0x1B3F SWAP2 DUP2 ADD SWAP1 PUSH2 0x2713 JUMP JUMPDEST PUSH1 0x1 JUMPDEST PUSH2 0x1B6A JUMPI PUSH1 0x40 MLOAD PUSH4 0x4C9C8CE3 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2765 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE DUP2 EQ PUSH2 0x1B9A JUMPI PUSH1 0x40 MLOAD PUSH4 0x2A875269 PUSH1 0xE2 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD DUP3 SWAP1 MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH2 0xBFB DUP4 DUP4 PUSH2 0x2020 JUMP JUMPDEST ADDRESS PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB PUSH32 0x0 AND EQ PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0x703E46DD PUSH1 0xE1 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0x1BF5 PUSH2 0x16C7 JUMP JUMPDEST PUSH0 DUP3 DUP2 MSTORE PUSH1 0x8 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 SLOAD DUP1 DUP5 MSTORE PUSH1 0x7 SWAP1 SWAP3 MSTORE SWAP1 SWAP2 KECCAK256 PUSH1 0x1 PUSH1 0x3 DUP3 DUP2 ADD SLOAD PUSH3 0x10000 SWAP1 DIV PUSH1 0xFF AND SWAP1 DUP2 GT ISZERO PUSH2 0x1C32 JUMPI PUSH2 0x1C32 PUSH2 0x25C0 JUMP JUMPDEST EQ PUSH2 0x1C3E JUMPI POP POP PUSH2 0x1E6E JUMP JUMPDEST PUSH1 0x1 SLOAD PUSH1 0x3 DUP3 ADD SLOAD PUSH1 0x40 MLOAD PUSH4 0x2C76AE6B PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0xFF SWAP1 SWAP2 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 DUP2 ADD DUP6 SWAP1 MSTORE PUSH0 SWAP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 PUSH4 0x2C76AE6B SWAP1 PUSH1 0x44 ADD PUSH1 0x20 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 DUP7 GAS STATICCALL ISZERO DUP1 ISZERO PUSH2 0x1C94 JUMPI RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY RETURNDATASIZE PUSH0 REVERT JUMPDEST POP POP POP POP PUSH1 0x40 MLOAD RETURNDATASIZE PUSH1 0x1F NOT PUSH1 0x1F DUP3 ADD AND DUP3 ADD DUP1 PUSH1 0x40 MSTORE POP DUP2 ADD SWAP1 PUSH2 0x1CB8 SWAP2 SWAP1 PUSH2 0x272A JUMP JUMPDEST PUSH1 0x3 DUP4 ADD SLOAD PUSH2 0x100 SWAP1 DIV PUSH1 0xFF SWAP1 DUP2 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x9 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 DUP2 MLOAD PUSH1 0x60 DUP2 ADD DUP4 MSTORE DUP2 SLOAD DUP2 MSTORE PUSH1 0x1 SWAP1 SWAP2 ADD SLOAD PUSH2 0xFFFF DUP2 AND SWAP4 DUP3 ADD SWAP4 SWAP1 SWAP4 MSTORE PUSH3 0x10000 SWAP1 SWAP3 DIV SWAP1 SWAP4 AND ISZERO ISZERO SWAP3 DUP2 ADD SWAP3 SWAP1 SWAP3 MSTORE PUSH1 0x2 DUP1 DUP7 ADD SLOAD SWAP4 SWAP5 POP SWAP2 SWAP3 SWAP1 SWAP2 PUSH2 0x1D1F SWAP2 SWAP1 PUSH2 0x26BF JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x2710 DUP4 PUSH1 0x20 ADD MLOAD PUSH2 0xFFFF AND DUP4 PUSH2 0x1D39 SWAP2 SWAP1 PUSH2 0x26BF JUMP JUMPDEST PUSH2 0x1D43 SWAP2 SWAP1 PUSH2 0x2745 JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x1D50 DUP3 DUP5 PUSH2 0x26AC JUMP JUMPDEST SWAP1 POP PUSH0 DUP6 PUSH1 0xFF AND PUSH1 0x1 EQ PUSH2 0x1D71 JUMPI PUSH1 0x1 DUP8 ADD SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH2 0x1D7D JUMP JUMPDEST DUP7 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND JUMPDEST PUSH1 0x3 DUP9 ADD DUP1 SLOAD PUSH3 0xFF0000 NOT AND PUSH3 0x20000 OR SWAP1 SSTORE DUP8 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 DUP2 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0xA PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 DUP1 SLOAD PUSH1 0xFF NOT SWAP1 DUP2 AND SWAP1 SWAP2 SSTORE PUSH1 0x1 DUP14 ADD SLOAD DUP6 AND DUP5 MSTORE DUP2 DUP5 KECCAK256 DUP1 SLOAD SWAP1 SWAP2 AND SWAP1 SSTORE SWAP3 DUP5 AND DUP3 MSTORE PUSH1 0x6 SWAP1 MSTORE SWAP1 DUP2 KECCAK256 DUP1 SLOAD SWAP3 SWAP4 POP DUP5 SWAP3 SWAP1 SWAP2 SWAP1 PUSH2 0x1DEC SWAP1 DUP5 SWAP1 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0xB DUP1 SLOAD DUP6 SWAP1 SUB SWAP1 SSTORE DUP3 ISZERO PUSH2 0x1E09 JUMPI PUSH2 0x1E09 DUP4 PUSH2 0x2075 JUMP JUMPDEST PUSH1 0x3 DUP8 ADD SLOAD PUSH1 0x40 DUP1 MLOAD DUP12 DUP2 MSTORE PUSH1 0xFF SWAP1 SWAP3 AND PUSH1 0x20 DUP4 ADD MSTORE DUP2 ADD DUP4 SWAP1 MSTORE PUSH1 0x60 DUP2 ADD DUP5 SWAP1 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND SWAP1 DUP10 SWAP1 PUSH32 0x14E1B533622198E7AF6B13F7F6B172286C3DF836C569643F342379B691C815C1 SWAP1 PUSH1 0x80 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG3 POP POP POP POP POP POP POP POP JUMPDEST PUSH2 0x10FD PUSH1 0x1 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SSTORE JUMP JUMPDEST PUSH2 0x1E8C PUSH2 0x18D3 JUMP JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27A5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE DUP1 SLOAD PUSH1 0xFF NOT AND PUSH1 0x1 OR DUP2 SSTORE PUSH32 0x62E78CEA01BEE320CD4E420270B5EA74000D11B0C9F74754EBDBFC544B05A258 CALLER PUSH2 0x18B5 JUMP JUMPDEST PUSH2 0x1EDA DUP5 DUP5 DUP5 DUP5 PUSH1 0x1 PUSH2 0x211A JUMP JUMPDEST PUSH2 0x920 JUMPI PUSH1 0x40 MLOAD PUSH4 0x5274AFE7 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP6 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SLOAD PUSH1 0x2 SUB PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0x3EE5AEB5 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x40 MLOAD PUSH4 0xA9059CBB PUSH1 0xE0 SHL PUSH0 DUP2 DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND PUSH1 0x4 MSTORE PUSH1 0x24 DUP6 SWAP1 MSTORE SWAP2 PUSH1 0x20 DUP4 PUSH1 0x44 DUP2 DUP1 DUP12 GAS CALL SWAP3 POP PUSH1 0x1 PUSH0 MLOAD EQ DUP4 AND PUSH2 0x1F87 JUMPI DUP4 DUP4 ISZERO AND ISZERO PUSH2 0x1F7B JUMPI RETURNDATASIZE PUSH0 DUP3 RETURNDATACOPY RETURNDATASIZE DUP2 REVERT JUMPDEST PUSH0 DUP8 EXTCODESIZE GT RETURNDATASIZE ISZERO AND DUP4 AND SWAP3 POP JUMPDEST PUSH1 0x40 MSTORE POP SWAP5 SWAP4 POP POP POP POP JUMP JUMPDEST PUSH2 0x1F9D DUP3 DUP3 PUSH2 0x12C0 JUMP JUMPDEST PUSH2 0x10FD JUMPI PUSH1 0x40 MLOAD PUSH4 0xE2517D3F PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 DUP2 ADD DUP4 SWAP1 MSTORE PUSH1 0x44 ADD PUSH2 0x878 JUMP JUMPDEST PUSH2 0x1FD4 PUSH2 0x2187 JUMP JUMPDEST PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0x1AFCD79F PUSH1 0xE3 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27A5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SLOAD PUSH1 0xFF AND PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0x8DFC202B PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0x2029 DUP3 PUSH2 0x21A0 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND SWAP1 PUSH32 0xBC7CD75A20EE27FD9ADEBAB32041F755214DBC6BFFA90CC0225B39DA2E5C2D3B SWAP1 PUSH0 SWAP1 LOG2 DUP1 MLOAD ISZERO PUSH2 0x206D JUMPI PUSH2 0xBFB DUP3 DUP3 PUSH2 0x2203 JUMP JUMPDEST PUSH2 0x10FD PUSH2 0x229C JUMP JUMPDEST PUSH0 PUSH2 0x2710 PUSH2 0x2085 DUP4 PUSH2 0x7D0 PUSH2 0x26BF JUMP JUMPDEST PUSH2 0x208F SWAP2 SWAP1 PUSH2 0x2745 JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x2710 PUSH2 0x20A1 DUP5 PUSH2 0x7D0 PUSH2 0x26BF JUMP JUMPDEST PUSH2 0x20AB SWAP2 SWAP1 PUSH2 0x2745 JUMP JUMPDEST SWAP1 POP PUSH0 DUP2 PUSH2 0x20B9 DUP5 DUP7 PUSH2 0x26AC JUMP JUMPDEST PUSH2 0x20C3 SWAP2 SWAP1 PUSH2 0x26AC JUMP JUMPDEST PUSH1 0x2 SLOAD PUSH0 SLOAD SWAP2 SWAP3 POP PUSH2 0x20E2 SWAP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 DUP2 AND SWAP2 AND DUP6 PUSH2 0x16E2 JUMP JUMPDEST PUSH1 0x3 SLOAD PUSH0 SLOAD PUSH2 0x20FE SWAP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP2 DUP3 AND SWAP2 AND DUP5 PUSH2 0x16E2 JUMP JUMPDEST PUSH1 0x4 SLOAD PUSH0 SLOAD PUSH2 0x920 SWAP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP2 DUP3 AND SWAP2 AND DUP4 PUSH2 0x16E2 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH4 0x23B872DD PUSH1 0xE0 SHL PUSH0 DUP2 DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 DUP2 AND PUSH1 0x4 MSTORE DUP7 AND PUSH1 0x24 MSTORE PUSH1 0x44 DUP6 SWAP1 MSTORE SWAP2 PUSH1 0x20 DUP4 PUSH1 0x64 DUP2 DUP1 DUP13 GAS CALL SWAP3 POP PUSH1 0x1 PUSH0 MLOAD EQ DUP4 AND PUSH2 0x2176 JUMPI DUP4 DUP4 ISZERO AND ISZERO PUSH2 0x216A JUMPI RETURNDATASIZE PUSH0 DUP3 RETURNDATACOPY RETURNDATASIZE DUP2 REVERT JUMPDEST PUSH0 DUP9 EXTCODESIZE GT RETURNDATASIZE ISZERO AND DUP4 AND SWAP3 POP JUMPDEST PUSH1 0x40 MSTORE POP PUSH0 PUSH1 0x60 MSTORE SWAP6 SWAP5 POP POP POP POP POP JUMP JUMPDEST PUSH0 PUSH2 0x2190 PUSH2 0x17C9 JUMP JUMPDEST SLOAD PUSH1 0x1 PUSH1 0x40 SHL SWAP1 DIV PUSH1 0xFF AND SWAP2 SWAP1 POP JUMP JUMPDEST DUP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND EXTCODESIZE PUSH0 SUB PUSH2 0x21D5 JUMPI PUSH1 0x40 MLOAD PUSH4 0x4C9C8CE3 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2765 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB NOT AND PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP3 SWAP1 SWAP3 AND SWAP2 SWAP1 SWAP2 OR SWAP1 SSTORE JUMP JUMPDEST PUSH1 0x60 PUSH0 PUSH2 0x2210 DUP5 DUP5 PUSH2 0x22BB JUMP JUMPDEST SWAP1 POP DUP1 DUP1 ISZERO PUSH2 0x2231 JUMPI POP PUSH0 RETURNDATASIZE GT DUP1 PUSH2 0x2231 JUMPI POP PUSH0 DUP5 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND EXTCODESIZE GT JUMPDEST ISZERO PUSH2 0x2246 JUMPI PUSH2 0x223E PUSH2 0x22CE JUMP JUMPDEST SWAP2 POP POP PUSH2 0x7EE JUMP JUMPDEST DUP1 ISZERO PUSH2 0x2270 JUMPI PUSH1 0x40 MLOAD PUSH4 0x9996B315 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP6 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST RETURNDATASIZE ISZERO PUSH2 0x2283 JUMPI PUSH2 0x227E PUSH2 0x22E7 JUMP JUMPDEST PUSH2 0x17C2 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH4 0xD6BDA275 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST CALLVALUE ISZERO PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0xB398979F PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH0 PUSH0 PUSH0 DUP4 MLOAD PUSH1 0x20 DUP6 ADD DUP7 GAS DELEGATECALL SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH1 0x40 MLOAD RETURNDATASIZE DUP2 MSTORE RETURNDATASIZE PUSH0 PUSH1 0x20 DUP4 ADD RETURNDATACOPY RETURNDATASIZE PUSH1 0x20 ADD DUP2 ADD PUSH1 0x40 MSTORE SWAP1 JUMP JUMPDEST PUSH1 0x40 MLOAD RETURNDATASIZE PUSH0 DUP3 RETURNDATACOPY RETURNDATASIZE DUP2 REVERT JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x2302 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 CALLDATALOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xE0 SHL SUB NOT DUP2 AND DUP2 EQ PUSH2 0x2319 JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x2330 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP CALLDATALOAD SWAP2 SWAP1 POP JUMP JUMPDEST DUP1 CALLDATALOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND DUP2 EQ PUSH2 0x234D JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x2362 JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x2319 DUP3 PUSH2 0x2337 JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x237C JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP3 CALLDATALOAD SWAP2 POP PUSH2 0x238C PUSH1 0x20 DUP5 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP1 POP SWAP3 POP SWAP3 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH0 PUSH0 PUSH0 PUSH0 PUSH1 0xE0 DUP9 DUP11 SUB SLT ISZERO PUSH2 0x23AB JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x23B4 DUP9 PUSH2 0x2337 JUMP JUMPDEST SWAP7 POP PUSH2 0x23C2 PUSH1 0x20 DUP10 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP6 POP PUSH2 0x23D0 PUSH1 0x40 DUP10 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP5 POP PUSH2 0x23DE PUSH1 0x60 DUP10 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP4 POP PUSH2 0x23EC PUSH1 0x80 DUP10 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP3 POP PUSH2 0x23FA PUSH1 0xA0 DUP10 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP2 POP PUSH2 0x2408 PUSH1 0xC0 DUP10 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP1 POP SWAP3 SWAP6 SWAP9 SWAP2 SWAP5 SWAP8 POP SWAP3 SWAP6 POP JUMP JUMPDEST PUSH1 0xFF DUP2 AND DUP2 EQ PUSH2 0x901 JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH0 PUSH0 PUSH0 PUSH0 PUSH1 0x80 DUP6 DUP8 SUB SLT ISZERO PUSH2 0x2437 JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x2440 DUP6 PUSH2 0x2337 JUMP JUMPDEST SWAP4 POP PUSH2 0x244E PUSH1 0x20 DUP7 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP3 POP PUSH1 0x40 DUP6 ADD CALLDATALOAD PUSH2 0x245E DUP2 PUSH2 0x2416 JUMP JUMPDEST SWAP2 POP PUSH1 0x60 DUP6 ADD CALLDATALOAD PUSH2 0x246E DUP2 PUSH2 0x2416 JUMP JUMPDEST SWAP4 SWAP7 SWAP3 SWAP6 POP SWAP1 SWAP4 POP POP JUMP JUMPDEST PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x41 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x249E JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x24A7 DUP4 PUSH2 0x2337 JUMP JUMPDEST SWAP2 POP PUSH1 0x20 DUP4 ADD CALLDATALOAD PUSH8 0xFFFFFFFFFFFFFFFF DUP2 GT ISZERO PUSH2 0x24C2 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP4 ADD PUSH1 0x1F DUP2 ADD DUP6 SGT PUSH2 0x24D2 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 CALLDATALOAD PUSH8 0xFFFFFFFFFFFFFFFF DUP2 GT ISZERO PUSH2 0x24EC JUMPI PUSH2 0x24EC PUSH2 0x2479 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1F DUP3 ADD PUSH1 0x1F NOT SWAP1 DUP2 AND PUSH1 0x3F ADD AND DUP2 ADD PUSH8 0xFFFFFFFFFFFFFFFF DUP2 GT DUP3 DUP3 LT OR ISZERO PUSH2 0x251B JUMPI PUSH2 0x251B PUSH2 0x2479 JUMP JUMPDEST PUSH1 0x40 MSTORE DUP2 DUP2 MSTORE DUP3 DUP3 ADD PUSH1 0x20 ADD DUP8 LT ISZERO PUSH2 0x2532 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 PUSH1 0x20 DUP5 ADD PUSH1 0x20 DUP4 ADD CALLDATACOPY PUSH0 PUSH1 0x20 DUP4 DUP4 ADD ADD MSTORE DUP1 SWAP4 POP POP POP POP SWAP3 POP SWAP3 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x2562 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP POP DUP1 CALLDATALOAD SWAP3 PUSH1 0x20 SWAP1 SWAP2 ADD CALLDATALOAD SWAP2 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH0 PUSH1 0x80 DUP6 DUP8 SUB SLT ISZERO PUSH2 0x2584 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP5 CALLDATALOAD PUSH2 0x258F DUP2 PUSH2 0x2416 JUMP JUMPDEST SWAP4 POP PUSH1 0x20 DUP6 ADD CALLDATALOAD SWAP3 POP PUSH1 0x40 DUP6 ADD CALLDATALOAD PUSH2 0xFFFF DUP2 AND DUP2 EQ PUSH2 0x25AC JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP2 POP PUSH1 0x60 DUP6 ADD CALLDATALOAD DUP1 ISZERO ISZERO DUP2 EQ PUSH2 0x246E JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x21 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST PUSH1 0x4 DUP2 LT PUSH2 0x25F0 JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x21 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST SWAP1 MSTORE JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP10 DUP2 AND DUP3 MSTORE DUP9 AND PUSH1 0x20 DUP3 ADD MSTORE PUSH1 0x40 DUP2 ADD DUP8 SWAP1 MSTORE PUSH1 0xFF DUP7 DUP2 AND PUSH1 0x60 DUP4 ADD MSTORE DUP6 AND PUSH1 0x80 DUP3 ADD MSTORE PUSH2 0x100 DUP2 ADD PUSH2 0x2632 PUSH1 0xA0 DUP4 ADD DUP7 PUSH2 0x25D4 JUMP JUMPDEST PUSH1 0xC0 DUP3 ADD SWAP4 SWAP1 SWAP4 MSTORE PUSH1 0xE0 ADD MSTORE SWAP7 SWAP6 POP POP POP POP POP POP JUMP JUMPDEST PUSH1 0x20 DUP2 MSTORE PUSH0 DUP3 MLOAD DUP1 PUSH1 0x20 DUP5 ADD MSTORE DUP1 PUSH1 0x20 DUP6 ADD PUSH1 0x40 DUP6 ADD MCOPY PUSH0 PUSH1 0x40 DUP3 DUP6 ADD ADD MSTORE PUSH1 0x40 PUSH1 0x1F NOT PUSH1 0x1F DUP4 ADD AND DUP5 ADD ADD SWAP2 POP POP SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x268D JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 CALLDATALOAD PUSH2 0x2319 DUP2 PUSH2 0x2416 JUMP JUMPDEST PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x11 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST DUP2 DUP2 SUB DUP2 DUP2 GT ISZERO PUSH2 0x7EE JUMPI PUSH2 0x7EE PUSH2 0x2698 JUMP JUMPDEST DUP1 DUP3 MUL DUP2 ISZERO DUP3 DUP3 DIV DUP5 EQ OR PUSH2 0x7EE JUMPI PUSH2 0x7EE PUSH2 0x2698 JUMP JUMPDEST DUP1 DUP3 ADD DUP1 DUP3 GT ISZERO PUSH2 0x7EE JUMPI PUSH2 0x7EE PUSH2 0x2698 JUMP JUMPDEST DUP3 DUP2 MSTORE PUSH1 0x40 DUP2 ADD PUSH2 0x2319 PUSH1 0x20 DUP4 ADD DUP5 PUSH2 0x25D4 JUMP JUMPDEST PUSH0 DUP3 MLOAD DUP1 PUSH1 0x20 DUP6 ADD DUP5 MCOPY PUSH0 SWAP3 ADD SWAP2 DUP3 MSTORE POP SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x2723 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP MLOAD SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x273A JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 MLOAD PUSH2 0x2319 DUP2 PUSH2 0x2416 JUMP JUMPDEST PUSH0 DUP3 PUSH2 0x275F JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x12 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST POP DIV SWAP1 JUMP INVALID CALLDATASIZE ADDMOD SWAP5 LOG1 EXTCODESIZE LOG1 LOG3 0x21 MOD PUSH8 0xC828492DB98DCA3E KECCAK256 PUSH23 0xCC3735A920A3CA505D382BBC02DD7BC7DEC4DCEEDDA775 0xE5 DUP14 0xD5 COINBASE 0xE0 DUP11 GT PUSH13 0x6C53815C0BD028192F7B626800 0xCD MCOPY 0xD1 TLOAD PUSH15 0x187E77E9AEE88184C21F4F2182AB58 0x27 0xCB EXTCODESIZE PUSH31 0x7FBEDCD63F033009B779B17422D0DF92223018B32B4D1FA46E071723D6817 0xE2 BASEFEE PUSH14 0x3BECC55F00A264697066735822 SLT KECCAK256 LOG4 0xC5 0xDF 0xB9 MLOAD 0xD7 COINBASE 0xA8 0x1F DELEGATECALL 0x29 0x4F GT NUMBER SWAP6 SWAP10 0xA8 LOG0 0x22 0xDC 0x28 0x4F 0xD3 DUP15 PUSH23 0x7B67679FD7549B64736F6C634300081C00330000000000 ",
      "sourceMap": "1504:15946:27:-:0;;;1084:4:15;1041:48;;5962:105:27;;;;;;;;;;;;;;;;;;;;;;;;;;;;:::i;:::-;6011:15;2365:1:24;1505:66;2539;-1:-1:-1;;;;;725:29:32;;;6038:22:27::1;:20;:22::i;:::-;5962:105:::0;1504:15946;;7709:422:14;3147:66;7898:15;;;;;;;7894:76;;;7936:23;;-1:-1:-1;;;7936:23:14;;;;;;;;;;;7894:76;7983:14;;-1:-1:-1;;;;;7983:14:14;;;:34;7979:146;;8033:33;;-1:-1:-1;;;;;;8033:33:14;-1:-1:-1;;;;;8033:33:14;;;;;8085:29;;453:50:33;;;8085:29:14;;441:2:33;426:18;8085:29:14;;;;;;;7979:146;7758:373;7709:422::o;14:290:33:-;84:6;137:2;125:9;116:7;112:23;108:32;105:52;;;153:1;150;143:12;105:52;179:16;;-1:-1:-1;;;;;224:31:33;;214:42;;204:70;;270:1;267;260:12;204:70;293:5;14:290;-1:-1:-1;;;14:290:33:o;309:200::-;1504:15946:27;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;"
    },
    "deployedBytecode": {
      "functionDebugData": {
        "@CANCEL_DELAY_3657": {
          "entryPoint": null,
          "id": 3657,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@DEFAULT_ADMIN_ROLE_28": {
          "entryPoint": null,
          "id": 28,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@MAX_FEE_BPS_3661": {
          "entryPoint": null,
          "id": 3661,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@OPERATOR_ROLE_3653": {
          "entryPoint": null,
          "id": 3653,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@UPGRADE_INTERFACE_VERSION_1545": {
          "entryPoint": null,
          "id": 1545,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_4764": {
          "entryPoint": null,
          "id": 4764,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@__AccessControl_init_63": {
          "entryPoint": null,
          "id": 63,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@__Pausable_init_476": {
          "entryPoint": 6129,
          "id": 476,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_authorizeUpgrade_4759": {
          "entryPoint": 6878,
          "id": 4759,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@_checkInitializing_1433": {
          "entryPoint": 8140,
          "id": 1433,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_checkNonPayable_1246": {
          "entryPoint": 8860,
          "id": 1246,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_checkNotDelegated_1639": {
          "entryPoint": 7076,
          "id": 1639,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_checkProxy_1623": {
          "entryPoint": 6714,
          "id": 1623,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_checkRole_129": {
          "entryPoint": 5911,
          "id": 129,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@_checkRole_150": {
          "entryPoint": 8083,
          "id": 150,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@_distributeFee_4748": {
          "entryPoint": 8309,
          "id": 4748,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@_fulfillRandomSeed_4556": {
          "entryPoint": 7149,
          "id": 4556,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@_getAccessControlStorage_46": {
          "entryPoint": null,
          "id": 46,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@_getInitializableStorage_1524": {
          "entryPoint": 6089,
          "id": 1524,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@_getPausableStorage_438": {
          "entryPoint": null,
          "id": 438,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@_grantRole_315": {
          "entryPoint": 5921,
          "id": 315,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "@_initializableStorageSlot_1510": {
          "entryPoint": null,
          "id": 1510,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@_isInitializing_1501": {
          "entryPoint": 8583,
          "id": 1501,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@_msgSender_394": {
          "entryPoint": null,
          "id": 394,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@_nonReentrantAfter_3455": {
          "entryPoint": null,
          "id": 3455,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_nonReentrantBeforeView_3428": {
          "entryPoint": 7938,
          "id": 3428,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_nonReentrantBefore_3443": {
          "entryPoint": 5831,
          "id": 3443,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_pause_547": {
          "entryPoint": 7812,
          "id": 547,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_reentrancyGuardEntered_3470": {
          "entryPoint": null,
          "id": 3470,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@_reentrancyGuardStorageSlot_3478": {
          "entryPoint": null,
          "id": 3478,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@_requestRandomness_5183": {
          "entryPoint": 6403,
          "id": 5183,
          "parameterSlots": 4,
          "returnSlots": 1
        },
        "@_requireNotPaused_510": {
          "entryPoint": 6355,
          "id": 510,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_requirePaused_523": {
          "entryPoint": 8177,
          "id": 523,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_revokeRole_361": {
          "entryPoint": 6139,
          "id": 361,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "@_safeTransferFrom_2741": {
          "entryPoint": 8474,
          "id": 2741,
          "parameterSlots": 5,
          "returnSlots": 1
        },
        "@_safeTransfer_2716": {
          "entryPoint": 7985,
          "id": 2716,
          "parameterSlots": 4,
          "returnSlots": 1
        },
        "@_setImplementation_1026": {
          "entryPoint": 8608,
          "id": 1026,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@_unpause_571": {
          "entryPoint": 6260,
          "id": 571,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_upgradeToAndCallUUPS_1690": {
          "entryPoint": 6888,
          "id": 1690,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@balances_3715": {
          "entryPoint": null,
          "id": 3715,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@bubbleRevert_3358": {
          "entryPoint": 8935,
          "id": 3358,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@cancelDuel_4219": {
          "entryPoint": 5194,
          "id": 4219,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@createDuel_4420": {
          "entryPoint": 3090,
          "id": 4420,
          "parameterSlots": 4,
          "returnSlots": 0
        },
        "@delegatecallNoReturn_3320": {
          "entryPoint": 8891,
          "id": 3320,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "@deposit_4045": {
          "entryPoint": 4854,
          "id": 4045,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@duelCounter_3711": {
          "entryPoint": null,
          "id": 3711,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@duels_3720": {
          "entryPoint": null,
          "id": 3720,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@feeReceiverOps_3709": {
          "entryPoint": null,
          "id": 3709,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@feeReceiverRON_3703": {
          "entryPoint": null,
          "id": 3703,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@feeReceiverTreasury_3706": {
          "entryPoint": null,
          "id": 3706,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@functionDelegateCall_3065": {
          "entryPoint": 8707,
          "id": 3065,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "@gameResolver_3700": {
          "entryPoint": null,
          "id": 3700,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@getAddressSlot_3514": {
          "entryPoint": null,
          "id": 3514,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@getImplementation_999": {
          "entryPoint": null,
          "id": 999,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@getRoleAdmin_171": {
          "entryPoint": 2036,
          "id": 171,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@getUint256Slot_3547": {
          "entryPoint": null,
          "id": 3547,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@grantRole_190": {
          "entryPoint": 2308,
          "id": 190,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@hasRole_116": {
          "entryPoint": 4800,
          "id": 116,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "@inDuel_3733": {
          "entryPoint": null,
          "id": 3733,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@initialize_4002": {
          "entryPoint": 2342,
          "id": 4002,
          "parameterSlots": 7,
          "returnSlots": 0
        },
        "@pause_4683": {
          "entryPoint": 4782,
          "id": 4683,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@paused_498": {
          "entryPoint": null,
          "id": 498,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@proxiableUUID_1581": {
          "entryPoint": 4353,
          "id": 1581,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@rawFulfillRandomSeed_5136": {
          "entryPoint": 4380,
          "id": 5136,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@renounceRole_232": {
          "entryPoint": 3016,
          "id": 232,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@returnDataSize_3344": {
          "entryPoint": null,
          "id": 3344,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@returnData_3352": {
          "entryPoint": 8910,
          "id": 3352,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@revokeRole_209": {
          "entryPoint": 5166,
          "id": 209,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@safeTransferFrom_2390": {
          "entryPoint": 7884,
          "id": 2390,
          "parameterSlots": 4,
          "returnSlots": 0
        },
        "@safeTransfer_2359": {
          "entryPoint": 5858,
          "id": 2359,
          "parameterSlots": 3,
          "returnSlots": 0
        },
        "@setFeeReceiverOps_4672": {
          "entryPoint": 5700,
          "id": 4672,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@setGameResolver_4639": {
          "entryPoint": 5035,
          "id": 4639,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@setTier_4606": {
          "entryPoint": 4512,
          "id": 4606,
          "parameterSlots": 4,
          "returnSlots": 0
        },
        "@supportsInterface_611": {
          "entryPoint": null,
          "id": 611,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@supportsInterface_91": {
          "entryPoint": 1982,
          "id": 91,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@tiers_3729": {
          "entryPoint": null,
          "id": 3729,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@totalEscrow_3736": {
          "entryPoint": null,
          "id": 3736,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@unpause_4694": {
          "entryPoint": 3072,
          "id": 4694,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@upgradeToAndCall_1062": {
          "entryPoint": 8224,
          "id": 1062,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@upgradeToAndCall_1601": {
          "entryPoint": 4322,
          "id": 1601,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@usdc_3698": {
          "entryPoint": null,
          "id": 3698,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@vrfCoordinator_5200": {
          "entryPoint": null,
          "id": 5200,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@vrfRequestToDuelId_3724": {
          "entryPoint": null,
          "id": 3724,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@withdraw_4102": {
          "entryPoint": 2068,
          "id": 4102,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "abi_decode_address": {
          "entryPoint": 9015,
          "id": null,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_address": {
          "entryPoint": 9042,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_addresst_addresst_addresst_addresst_addresst_addresst_address": {
          "entryPoint": 9109,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 7
        },
        "abi_decode_tuple_t_addresst_addresst_uint8t_uint8": {
          "entryPoint": 9252,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 4
        },
        "abi_decode_tuple_t_addresst_bytes_memory_ptr": {
          "entryPoint": 9357,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 2
        },
        "abi_decode_tuple_t_bytes32": {
          "entryPoint": 8992,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_bytes32_fromMemory": {
          "entryPoint": 10003,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_bytes32t_address": {
          "entryPoint": 9067,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 2
        },
        "abi_decode_tuple_t_bytes32t_uint256": {
          "entryPoint": 9553,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 2
        },
        "abi_decode_tuple_t_bytes4": {
          "entryPoint": 8946,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_uint256": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_uint8": {
          "entryPoint": 9853,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_uint8_fromMemory": {
          "entryPoint": 10026,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_uint8t_uint256t_uint16t_bool": {
          "entryPoint": 9585,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 4
        },
        "abi_encode_enum_DuelStatus": {
          "entryPoint": 9684,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "abi_encode_tuple_packed_t_bytes_memory_ptr__to_t_bytes_memory_ptr__nonPadded_inplace_fromStack_reversed": {
          "entryPoint": 9981,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_address__to_t_address__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_address_t_address__to_t_address_t_address__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 3,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_address_t_address_t_uint256_t_uint8_t_uint8_t_enum$_DuelStatus_$3670_t_uint256_t_bytes32__to_t_address_t_address_t_uint256_t_uint8_t_uint8_t_uint8_t_uint256_t_bytes32__fromStack_reversed": {
          "entryPoint": 9716,
          "id": null,
          "parameterSlots": 9,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_address_t_bytes32__to_t_address_t_bytes32__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 3,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_address_t_uint256_t_uint256__to_t_address_t_uint256_t_uint256__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 4,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_bool__to_t_bool__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_bytes32__to_t_bytes32__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_contract$_IERC20_$2284__to_t_address__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_rational_1_by_1__to_t_uint64__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_string_memory_ptr__to_t_string_memory_ptr__fromStack_reversed": {
          "entryPoint": 9800,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_stringliteral_531c9bb003a78c03b07a4a334c4346046e83d36e577853685efff7df5675b131__to_t_string_memory_ptr__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint16__to_t_uint16__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint16_t_uint16__to_t_uint16_t_uint16__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 3,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint256__to_t_uint256__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint256_t_address__to_t_uint256_t_address__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 3,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint256_t_enum$_DuelStatus_$3670__to_t_uint256_t_uint8__fromStack_reversed": {
          "entryPoint": 9961,
          "id": null,
          "parameterSlots": 3,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint256_t_uint16_t_bool__to_t_uint256_t_uint16_t_bool__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 4,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint256_t_uint256_t_address__to_t_uint256_t_uint256_t_address__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 4,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint256_t_uint256_t_uint256__to_t_uint256_t_uint256_t_uint256__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 4,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint256_t_uint8_t_uint256_t_uint256__to_t_uint256_t_uint8_t_uint256_t_uint256__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 5,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint8__to_t_uint8__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint8_t_uint256__to_t_uint8_t_uint256__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 3,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint8_t_uint8_t_uint256__to_t_uint8_t_uint8_t_uint256__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 4,
          "returnSlots": 1
        },
        "checked_add_t_uint256": {
          "entryPoint": 9942,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "checked_div_t_uint256": {
          "entryPoint": 10053,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "checked_mul_t_uint256": {
          "entryPoint": 9919,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "checked_sub_t_uint256": {
          "entryPoint": 9900,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "panic_error_0x11": {
          "entryPoint": 9880,
          "id": null,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "panic_error_0x21": {
          "entryPoint": 9664,
          "id": null,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "panic_error_0x41": {
          "entryPoint": 9337,
          "id": null,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "validator_revert_uint8": {
          "entryPoint": 9238,
          "id": null,
          "parameterSlots": 1,
          "returnSlots": 0
        }
      },
      "generatedSources": [
        {
          "ast": {
            "nativeSrc": "0:14032:33",
            "nodeType": "YulBlock",
            "src": "0:14032:33",
            "statements": [
              {
                "nativeSrc": "6:3:33",
                "nodeType": "YulBlock",
                "src": "6:3:33",
                "statements": []
              },
              {
                "body": {
                  "nativeSrc": "83:217:33",
                  "nodeType": "YulBlock",
                  "src": "83:217:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "129:16:33",
                        "nodeType": "YulBlock",
                        "src": "129:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "138:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "138:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "141:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "141:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "131:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "131:6:33"
                              },
                              "nativeSrc": "131:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "131:12:33"
                            },
                            "nativeSrc": "131:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "131:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "104:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "104:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "113:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "113:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "100:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "100:3:33"
                            },
                            "nativeSrc": "100:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "100:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "125:2:33",
                            "nodeType": "YulLiteral",
                            "src": "125:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "96:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "96:3:33"
                        },
                        "nativeSrc": "96:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "96:32:33"
                      },
                      "nativeSrc": "93:52:33",
                      "nodeType": "YulIf",
                      "src": "93:52:33"
                    },
                    {
                      "nativeSrc": "154:36:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "154:36:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "180:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "180:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "167:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "167:12:33"
                        },
                        "nativeSrc": "167:23:33",
                        "nodeType": "YulFunctionCall",
                        "src": "167:23:33"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "158:5:33",
                          "nodeType": "YulTypedName",
                          "src": "158:5:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "254:16:33",
                        "nodeType": "YulBlock",
                        "src": "254:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "263:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "263:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "266:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "266:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "256:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "256:6:33"
                              },
                              "nativeSrc": "256:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "256:12:33"
                            },
                            "nativeSrc": "256:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "256:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "212:5:33",
                                "nodeType": "YulIdentifier",
                                "src": "212:5:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "223:5:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "223:5:33"
                                  },
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "234:3:33",
                                        "nodeType": "YulLiteral",
                                        "src": "234:3:33",
                                        "type": "",
                                        "value": "224"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "239:10:33",
                                        "nodeType": "YulLiteral",
                                        "src": "239:10:33",
                                        "type": "",
                                        "value": "0xffffffff"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "230:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "230:3:33"
                                    },
                                    "nativeSrc": "230:20:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "230:20:33"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "219:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "219:3:33"
                                },
                                "nativeSrc": "219:32:33",
                                "nodeType": "YulFunctionCall",
                                "src": "219:32:33"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "209:2:33",
                              "nodeType": "YulIdentifier",
                              "src": "209:2:33"
                            },
                            "nativeSrc": "209:43:33",
                            "nodeType": "YulFunctionCall",
                            "src": "209:43:33"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "202:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "202:6:33"
                        },
                        "nativeSrc": "202:51:33",
                        "nodeType": "YulFunctionCall",
                        "src": "202:51:33"
                      },
                      "nativeSrc": "199:71:33",
                      "nodeType": "YulIf",
                      "src": "199:71:33"
                    },
                    {
                      "nativeSrc": "279:15:33",
                      "nodeType": "YulAssignment",
                      "src": "279:15:33",
                      "value": {
                        "name": "value",
                        "nativeSrc": "289:5:33",
                        "nodeType": "YulIdentifier",
                        "src": "289:5:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "279:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "279:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_bytes4",
                "nativeSrc": "14:286:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "49:9:33",
                    "nodeType": "YulTypedName",
                    "src": "49:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "60:7:33",
                    "nodeType": "YulTypedName",
                    "src": "60:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "72:6:33",
                    "nodeType": "YulTypedName",
                    "src": "72:6:33",
                    "type": ""
                  }
                ],
                "src": "14:286:33"
              },
              {
                "body": {
                  "nativeSrc": "400:92:33",
                  "nodeType": "YulBlock",
                  "src": "400:92:33",
                  "statements": [
                    {
                      "nativeSrc": "410:26:33",
                      "nodeType": "YulAssignment",
                      "src": "410:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "422:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "422:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "433:2:33",
                            "nodeType": "YulLiteral",
                            "src": "433:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "418:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "418:3:33"
                        },
                        "nativeSrc": "418:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "418:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "410:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "410:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "452:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "452:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "name": "value0",
                                    "nativeSrc": "477:6:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "477:6:33"
                                  }
                                ],
                                "functionName": {
                                  "name": "iszero",
                                  "nativeSrc": "470:6:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "470:6:33"
                                },
                                "nativeSrc": "470:14:33",
                                "nodeType": "YulFunctionCall",
                                "src": "470:14:33"
                              }
                            ],
                            "functionName": {
                              "name": "iszero",
                              "nativeSrc": "463:6:33",
                              "nodeType": "YulIdentifier",
                              "src": "463:6:33"
                            },
                            "nativeSrc": "463:22:33",
                            "nodeType": "YulFunctionCall",
                            "src": "463:22:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "445:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "445:6:33"
                        },
                        "nativeSrc": "445:41:33",
                        "nodeType": "YulFunctionCall",
                        "src": "445:41:33"
                      },
                      "nativeSrc": "445:41:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "445:41:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_bool__to_t_bool__fromStack_reversed",
                "nativeSrc": "305:187:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "369:9:33",
                    "nodeType": "YulTypedName",
                    "src": "369:9:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "380:6:33",
                    "nodeType": "YulTypedName",
                    "src": "380:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "391:4:33",
                    "nodeType": "YulTypedName",
                    "src": "391:4:33",
                    "type": ""
                  }
                ],
                "src": "305:187:33"
              },
              {
                "body": {
                  "nativeSrc": "598:102:33",
                  "nodeType": "YulBlock",
                  "src": "598:102:33",
                  "statements": [
                    {
                      "nativeSrc": "608:26:33",
                      "nodeType": "YulAssignment",
                      "src": "608:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "620:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "620:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "631:2:33",
                            "nodeType": "YulLiteral",
                            "src": "631:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "616:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "616:3:33"
                        },
                        "nativeSrc": "616:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "616:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "608:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "608:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "650:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "650:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "665:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "665:6:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "681:3:33",
                                        "nodeType": "YulLiteral",
                                        "src": "681:3:33",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "686:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "686:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "677:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "677:3:33"
                                    },
                                    "nativeSrc": "677:11:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "677:11:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "690:1:33",
                                    "nodeType": "YulLiteral",
                                    "src": "690:1:33",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "673:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "673:3:33"
                                },
                                "nativeSrc": "673:19:33",
                                "nodeType": "YulFunctionCall",
                                "src": "673:19:33"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "661:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "661:3:33"
                            },
                            "nativeSrc": "661:32:33",
                            "nodeType": "YulFunctionCall",
                            "src": "661:32:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "643:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "643:6:33"
                        },
                        "nativeSrc": "643:51:33",
                        "nodeType": "YulFunctionCall",
                        "src": "643:51:33"
                      },
                      "nativeSrc": "643:51:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "643:51:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_address__to_t_address__fromStack_reversed",
                "nativeSrc": "497:203:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "567:9:33",
                    "nodeType": "YulTypedName",
                    "src": "567:9:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "578:6:33",
                    "nodeType": "YulTypedName",
                    "src": "578:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "589:4:33",
                    "nodeType": "YulTypedName",
                    "src": "589:4:33",
                    "type": ""
                  }
                ],
                "src": "497:203:33"
              },
              {
                "body": {
                  "nativeSrc": "806:76:33",
                  "nodeType": "YulBlock",
                  "src": "806:76:33",
                  "statements": [
                    {
                      "nativeSrc": "816:26:33",
                      "nodeType": "YulAssignment",
                      "src": "816:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "828:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "828:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "839:2:33",
                            "nodeType": "YulLiteral",
                            "src": "839:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "824:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "824:3:33"
                        },
                        "nativeSrc": "824:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "824:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "816:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "816:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "858:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "858:9:33"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "869:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "869:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "851:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "851:6:33"
                        },
                        "nativeSrc": "851:25:33",
                        "nodeType": "YulFunctionCall",
                        "src": "851:25:33"
                      },
                      "nativeSrc": "851:25:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "851:25:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint256__to_t_uint256__fromStack_reversed",
                "nativeSrc": "705:177:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "775:9:33",
                    "nodeType": "YulTypedName",
                    "src": "775:9:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "786:6:33",
                    "nodeType": "YulTypedName",
                    "src": "786:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "797:4:33",
                    "nodeType": "YulTypedName",
                    "src": "797:4:33",
                    "type": ""
                  }
                ],
                "src": "705:177:33"
              },
              {
                "body": {
                  "nativeSrc": "957:156:33",
                  "nodeType": "YulBlock",
                  "src": "957:156:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "1003:16:33",
                        "nodeType": "YulBlock",
                        "src": "1003:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1012:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "1012:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1015:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "1015:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1005:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "1005:6:33"
                              },
                              "nativeSrc": "1005:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "1005:12:33"
                            },
                            "nativeSrc": "1005:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "1005:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "978:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "978:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "987:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "987:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "974:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "974:3:33"
                            },
                            "nativeSrc": "974:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "974:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "999:2:33",
                            "nodeType": "YulLiteral",
                            "src": "999:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "970:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "970:3:33"
                        },
                        "nativeSrc": "970:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "970:32:33"
                      },
                      "nativeSrc": "967:52:33",
                      "nodeType": "YulIf",
                      "src": "967:52:33"
                    },
                    {
                      "nativeSrc": "1028:14:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "1028:14:33",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "1041:1:33",
                        "nodeType": "YulLiteral",
                        "src": "1041:1:33",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "1032:5:33",
                          "nodeType": "YulTypedName",
                          "src": "1032:5:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1051:32:33",
                      "nodeType": "YulAssignment",
                      "src": "1051:32:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1073:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "1073:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "1060:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "1060:12:33"
                        },
                        "nativeSrc": "1060:23:33",
                        "nodeType": "YulFunctionCall",
                        "src": "1060:23:33"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "1051:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "1051:5:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1092:15:33",
                      "nodeType": "YulAssignment",
                      "src": "1092:15:33",
                      "value": {
                        "name": "value",
                        "nativeSrc": "1102:5:33",
                        "nodeType": "YulIdentifier",
                        "src": "1102:5:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "1092:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "1092:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_bytes32",
                "nativeSrc": "887:226:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "923:9:33",
                    "nodeType": "YulTypedName",
                    "src": "923:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "934:7:33",
                    "nodeType": "YulTypedName",
                    "src": "934:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "946:6:33",
                    "nodeType": "YulTypedName",
                    "src": "946:6:33",
                    "type": ""
                  }
                ],
                "src": "887:226:33"
              },
              {
                "body": {
                  "nativeSrc": "1219:76:33",
                  "nodeType": "YulBlock",
                  "src": "1219:76:33",
                  "statements": [
                    {
                      "nativeSrc": "1229:26:33",
                      "nodeType": "YulAssignment",
                      "src": "1229:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1241:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "1241:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1252:2:33",
                            "nodeType": "YulLiteral",
                            "src": "1252:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1237:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "1237:3:33"
                        },
                        "nativeSrc": "1237:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "1237:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "1229:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "1229:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1271:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "1271:9:33"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "1282:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "1282:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1264:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "1264:6:33"
                        },
                        "nativeSrc": "1264:25:33",
                        "nodeType": "YulFunctionCall",
                        "src": "1264:25:33"
                      },
                      "nativeSrc": "1264:25:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "1264:25:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_bytes32__to_t_bytes32__fromStack_reversed",
                "nativeSrc": "1118:177:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1188:9:33",
                    "nodeType": "YulTypedName",
                    "src": "1188:9:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1199:6:33",
                    "nodeType": "YulTypedName",
                    "src": "1199:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "1210:4:33",
                    "nodeType": "YulTypedName",
                    "src": "1210:4:33",
                    "type": ""
                  }
                ],
                "src": "1118:177:33"
              },
              {
                "body": {
                  "nativeSrc": "1349:124:33",
                  "nodeType": "YulBlock",
                  "src": "1349:124:33",
                  "statements": [
                    {
                      "nativeSrc": "1359:29:33",
                      "nodeType": "YulAssignment",
                      "src": "1359:29:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "offset",
                            "nativeSrc": "1381:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "1381:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "1368:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "1368:12:33"
                        },
                        "nativeSrc": "1368:20:33",
                        "nodeType": "YulFunctionCall",
                        "src": "1368:20:33"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "1359:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "1359:5:33"
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "1451:16:33",
                        "nodeType": "YulBlock",
                        "src": "1451:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1460:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "1460:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1463:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "1463:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1453:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "1453:6:33"
                              },
                              "nativeSrc": "1453:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "1453:12:33"
                            },
                            "nativeSrc": "1453:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "1453:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "1410:5:33",
                                "nodeType": "YulIdentifier",
                                "src": "1410:5:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "1421:5:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "1421:5:33"
                                  },
                                  {
                                    "arguments": [
                                      {
                                        "arguments": [
                                          {
                                            "kind": "number",
                                            "nativeSrc": "1436:3:33",
                                            "nodeType": "YulLiteral",
                                            "src": "1436:3:33",
                                            "type": "",
                                            "value": "160"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "1441:1:33",
                                            "nodeType": "YulLiteral",
                                            "src": "1441:1:33",
                                            "type": "",
                                            "value": "1"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "shl",
                                          "nativeSrc": "1432:3:33",
                                          "nodeType": "YulIdentifier",
                                          "src": "1432:3:33"
                                        },
                                        "nativeSrc": "1432:11:33",
                                        "nodeType": "YulFunctionCall",
                                        "src": "1432:11:33"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1445:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "1445:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "sub",
                                      "nativeSrc": "1428:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "1428:3:33"
                                    },
                                    "nativeSrc": "1428:19:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "1428:19:33"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "1417:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "1417:3:33"
                                },
                                "nativeSrc": "1417:31:33",
                                "nodeType": "YulFunctionCall",
                                "src": "1417:31:33"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "1407:2:33",
                              "nodeType": "YulIdentifier",
                              "src": "1407:2:33"
                            },
                            "nativeSrc": "1407:42:33",
                            "nodeType": "YulFunctionCall",
                            "src": "1407:42:33"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "1400:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "1400:6:33"
                        },
                        "nativeSrc": "1400:50:33",
                        "nodeType": "YulFunctionCall",
                        "src": "1400:50:33"
                      },
                      "nativeSrc": "1397:70:33",
                      "nodeType": "YulIf",
                      "src": "1397:70:33"
                    }
                  ]
                },
                "name": "abi_decode_address",
                "nativeSrc": "1300:173:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "offset",
                    "nativeSrc": "1328:6:33",
                    "nodeType": "YulTypedName",
                    "src": "1328:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value",
                    "nativeSrc": "1339:5:33",
                    "nodeType": "YulTypedName",
                    "src": "1339:5:33",
                    "type": ""
                  }
                ],
                "src": "1300:173:33"
              },
              {
                "body": {
                  "nativeSrc": "1548:116:33",
                  "nodeType": "YulBlock",
                  "src": "1548:116:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "1594:16:33",
                        "nodeType": "YulBlock",
                        "src": "1594:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1603:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "1603:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1606:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "1606:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1596:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "1596:6:33"
                              },
                              "nativeSrc": "1596:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "1596:12:33"
                            },
                            "nativeSrc": "1596:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "1596:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "1569:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "1569:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "1578:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "1578:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "1565:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "1565:3:33"
                            },
                            "nativeSrc": "1565:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "1565:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1590:2:33",
                            "nodeType": "YulLiteral",
                            "src": "1590:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "1561:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "1561:3:33"
                        },
                        "nativeSrc": "1561:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "1561:32:33"
                      },
                      "nativeSrc": "1558:52:33",
                      "nodeType": "YulIf",
                      "src": "1558:52:33"
                    },
                    {
                      "nativeSrc": "1619:39:33",
                      "nodeType": "YulAssignment",
                      "src": "1619:39:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1648:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "1648:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "1629:18:33",
                          "nodeType": "YulIdentifier",
                          "src": "1629:18:33"
                        },
                        "nativeSrc": "1629:29:33",
                        "nodeType": "YulFunctionCall",
                        "src": "1629:29:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "1619:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "1619:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_address",
                "nativeSrc": "1478:186:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1514:9:33",
                    "nodeType": "YulTypedName",
                    "src": "1514:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "1525:7:33",
                    "nodeType": "YulTypedName",
                    "src": "1525:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "1537:6:33",
                    "nodeType": "YulTypedName",
                    "src": "1537:6:33",
                    "type": ""
                  }
                ],
                "src": "1478:186:33"
              },
              {
                "body": {
                  "nativeSrc": "1739:156:33",
                  "nodeType": "YulBlock",
                  "src": "1739:156:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "1785:16:33",
                        "nodeType": "YulBlock",
                        "src": "1785:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1794:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "1794:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1797:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "1797:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1787:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "1787:6:33"
                              },
                              "nativeSrc": "1787:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "1787:12:33"
                            },
                            "nativeSrc": "1787:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "1787:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "1760:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "1760:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "1769:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "1769:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "1756:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "1756:3:33"
                            },
                            "nativeSrc": "1756:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "1756:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1781:2:33",
                            "nodeType": "YulLiteral",
                            "src": "1781:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "1752:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "1752:3:33"
                        },
                        "nativeSrc": "1752:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "1752:32:33"
                      },
                      "nativeSrc": "1749:52:33",
                      "nodeType": "YulIf",
                      "src": "1749:52:33"
                    },
                    {
                      "nativeSrc": "1810:14:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "1810:14:33",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "1823:1:33",
                        "nodeType": "YulLiteral",
                        "src": "1823:1:33",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "1814:5:33",
                          "nodeType": "YulTypedName",
                          "src": "1814:5:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1833:32:33",
                      "nodeType": "YulAssignment",
                      "src": "1833:32:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1855:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "1855:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "1842:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "1842:12:33"
                        },
                        "nativeSrc": "1842:23:33",
                        "nodeType": "YulFunctionCall",
                        "src": "1842:23:33"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "1833:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "1833:5:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1874:15:33",
                      "nodeType": "YulAssignment",
                      "src": "1874:15:33",
                      "value": {
                        "name": "value",
                        "nativeSrc": "1884:5:33",
                        "nodeType": "YulIdentifier",
                        "src": "1884:5:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "1874:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "1874:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_uint256",
                "nativeSrc": "1669:226:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1705:9:33",
                    "nodeType": "YulTypedName",
                    "src": "1705:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "1716:7:33",
                    "nodeType": "YulTypedName",
                    "src": "1716:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "1728:6:33",
                    "nodeType": "YulTypedName",
                    "src": "1728:6:33",
                    "type": ""
                  }
                ],
                "src": "1669:226:33"
              },
              {
                "body": {
                  "nativeSrc": "1987:213:33",
                  "nodeType": "YulBlock",
                  "src": "1987:213:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "2033:16:33",
                        "nodeType": "YulBlock",
                        "src": "2033:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "2042:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "2042:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "2045:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "2045:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "2035:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "2035:6:33"
                              },
                              "nativeSrc": "2035:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "2035:12:33"
                            },
                            "nativeSrc": "2035:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "2035:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "2008:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "2008:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "2017:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "2017:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "2004:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "2004:3:33"
                            },
                            "nativeSrc": "2004:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "2004:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "2029:2:33",
                            "nodeType": "YulLiteral",
                            "src": "2029:2:33",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "2000:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "2000:3:33"
                        },
                        "nativeSrc": "2000:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "2000:32:33"
                      },
                      "nativeSrc": "1997:52:33",
                      "nodeType": "YulIf",
                      "src": "1997:52:33"
                    },
                    {
                      "nativeSrc": "2058:14:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "2058:14:33",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "2071:1:33",
                        "nodeType": "YulLiteral",
                        "src": "2071:1:33",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "2062:5:33",
                          "nodeType": "YulTypedName",
                          "src": "2062:5:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "2081:32:33",
                      "nodeType": "YulAssignment",
                      "src": "2081:32:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "2103:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "2103:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "2090:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "2090:12:33"
                        },
                        "nativeSrc": "2090:23:33",
                        "nodeType": "YulFunctionCall",
                        "src": "2090:23:33"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "2081:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "2081:5:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "2122:15:33",
                      "nodeType": "YulAssignment",
                      "src": "2122:15:33",
                      "value": {
                        "name": "value",
                        "nativeSrc": "2132:5:33",
                        "nodeType": "YulIdentifier",
                        "src": "2132:5:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "2122:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "2122:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "2146:48:33",
                      "nodeType": "YulAssignment",
                      "src": "2146:48:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "2179:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "2179:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2190:2:33",
                                "nodeType": "YulLiteral",
                                "src": "2190:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "2175:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "2175:3:33"
                            },
                            "nativeSrc": "2175:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "2175:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "2156:18:33",
                          "nodeType": "YulIdentifier",
                          "src": "2156:18:33"
                        },
                        "nativeSrc": "2156:38:33",
                        "nodeType": "YulFunctionCall",
                        "src": "2156:38:33"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "2146:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "2146:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_bytes32t_address",
                "nativeSrc": "1900:300:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1945:9:33",
                    "nodeType": "YulTypedName",
                    "src": "1945:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "1956:7:33",
                    "nodeType": "YulTypedName",
                    "src": "1956:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "1968:6:33",
                    "nodeType": "YulTypedName",
                    "src": "1968:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "1976:6:33",
                    "nodeType": "YulTypedName",
                    "src": "1976:6:33",
                    "type": ""
                  }
                ],
                "src": "1900:300:33"
              },
              {
                "body": {
                  "nativeSrc": "2377:462:33",
                  "nodeType": "YulBlock",
                  "src": "2377:462:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "2424:16:33",
                        "nodeType": "YulBlock",
                        "src": "2424:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "2433:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "2433:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "2436:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "2436:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "2426:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "2426:6:33"
                              },
                              "nativeSrc": "2426:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "2426:12:33"
                            },
                            "nativeSrc": "2426:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "2426:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "2398:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "2398:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "2407:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "2407:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "2394:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "2394:3:33"
                            },
                            "nativeSrc": "2394:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "2394:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "2419:3:33",
                            "nodeType": "YulLiteral",
                            "src": "2419:3:33",
                            "type": "",
                            "value": "224"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "2390:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "2390:3:33"
                        },
                        "nativeSrc": "2390:33:33",
                        "nodeType": "YulFunctionCall",
                        "src": "2390:33:33"
                      },
                      "nativeSrc": "2387:53:33",
                      "nodeType": "YulIf",
                      "src": "2387:53:33"
                    },
                    {
                      "nativeSrc": "2449:39:33",
                      "nodeType": "YulAssignment",
                      "src": "2449:39:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "2478:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "2478:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "2459:18:33",
                          "nodeType": "YulIdentifier",
                          "src": "2459:18:33"
                        },
                        "nativeSrc": "2459:29:33",
                        "nodeType": "YulFunctionCall",
                        "src": "2459:29:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "2449:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "2449:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "2497:48:33",
                      "nodeType": "YulAssignment",
                      "src": "2497:48:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "2530:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "2530:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2541:2:33",
                                "nodeType": "YulLiteral",
                                "src": "2541:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "2526:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "2526:3:33"
                            },
                            "nativeSrc": "2526:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "2526:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "2507:18:33",
                          "nodeType": "YulIdentifier",
                          "src": "2507:18:33"
                        },
                        "nativeSrc": "2507:38:33",
                        "nodeType": "YulFunctionCall",
                        "src": "2507:38:33"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "2497:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "2497:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "2554:48:33",
                      "nodeType": "YulAssignment",
                      "src": "2554:48:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "2587:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "2587:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2598:2:33",
                                "nodeType": "YulLiteral",
                                "src": "2598:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "2583:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "2583:3:33"
                            },
                            "nativeSrc": "2583:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "2583:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "2564:18:33",
                          "nodeType": "YulIdentifier",
                          "src": "2564:18:33"
                        },
                        "nativeSrc": "2564:38:33",
                        "nodeType": "YulFunctionCall",
                        "src": "2564:38:33"
                      },
                      "variableNames": [
                        {
                          "name": "value2",
                          "nativeSrc": "2554:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "2554:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "2611:48:33",
                      "nodeType": "YulAssignment",
                      "src": "2611:48:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "2644:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "2644:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2655:2:33",
                                "nodeType": "YulLiteral",
                                "src": "2655:2:33",
                                "type": "",
                                "value": "96"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "2640:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "2640:3:33"
                            },
                            "nativeSrc": "2640:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "2640:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "2621:18:33",
                          "nodeType": "YulIdentifier",
                          "src": "2621:18:33"
                        },
                        "nativeSrc": "2621:38:33",
                        "nodeType": "YulFunctionCall",
                        "src": "2621:38:33"
                      },
                      "variableNames": [
                        {
                          "name": "value3",
                          "nativeSrc": "2611:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "2611:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "2668:49:33",
                      "nodeType": "YulAssignment",
                      "src": "2668:49:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "2701:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "2701:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2712:3:33",
                                "nodeType": "YulLiteral",
                                "src": "2712:3:33",
                                "type": "",
                                "value": "128"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "2697:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "2697:3:33"
                            },
                            "nativeSrc": "2697:19:33",
                            "nodeType": "YulFunctionCall",
                            "src": "2697:19:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "2678:18:33",
                          "nodeType": "YulIdentifier",
                          "src": "2678:18:33"
                        },
                        "nativeSrc": "2678:39:33",
                        "nodeType": "YulFunctionCall",
                        "src": "2678:39:33"
                      },
                      "variableNames": [
                        {
                          "name": "value4",
                          "nativeSrc": "2668:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "2668:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "2726:49:33",
                      "nodeType": "YulAssignment",
                      "src": "2726:49:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "2759:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "2759:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2770:3:33",
                                "nodeType": "YulLiteral",
                                "src": "2770:3:33",
                                "type": "",
                                "value": "160"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "2755:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "2755:3:33"
                            },
                            "nativeSrc": "2755:19:33",
                            "nodeType": "YulFunctionCall",
                            "src": "2755:19:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "2736:18:33",
                          "nodeType": "YulIdentifier",
                          "src": "2736:18:33"
                        },
                        "nativeSrc": "2736:39:33",
                        "nodeType": "YulFunctionCall",
                        "src": "2736:39:33"
                      },
                      "variableNames": [
                        {
                          "name": "value5",
                          "nativeSrc": "2726:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "2726:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "2784:49:33",
                      "nodeType": "YulAssignment",
                      "src": "2784:49:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "2817:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "2817:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2828:3:33",
                                "nodeType": "YulLiteral",
                                "src": "2828:3:33",
                                "type": "",
                                "value": "192"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "2813:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "2813:3:33"
                            },
                            "nativeSrc": "2813:19:33",
                            "nodeType": "YulFunctionCall",
                            "src": "2813:19:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "2794:18:33",
                          "nodeType": "YulIdentifier",
                          "src": "2794:18:33"
                        },
                        "nativeSrc": "2794:39:33",
                        "nodeType": "YulFunctionCall",
                        "src": "2794:39:33"
                      },
                      "variableNames": [
                        {
                          "name": "value6",
                          "nativeSrc": "2784:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "2784:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_addresst_addresst_addresst_addresst_addresst_addresst_address",
                "nativeSrc": "2205:634:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "2295:9:33",
                    "nodeType": "YulTypedName",
                    "src": "2295:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "2306:7:33",
                    "nodeType": "YulTypedName",
                    "src": "2306:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "2318:6:33",
                    "nodeType": "YulTypedName",
                    "src": "2318:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "2326:6:33",
                    "nodeType": "YulTypedName",
                    "src": "2326:6:33",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "2334:6:33",
                    "nodeType": "YulTypedName",
                    "src": "2334:6:33",
                    "type": ""
                  },
                  {
                    "name": "value3",
                    "nativeSrc": "2342:6:33",
                    "nodeType": "YulTypedName",
                    "src": "2342:6:33",
                    "type": ""
                  },
                  {
                    "name": "value4",
                    "nativeSrc": "2350:6:33",
                    "nodeType": "YulTypedName",
                    "src": "2350:6:33",
                    "type": ""
                  },
                  {
                    "name": "value5",
                    "nativeSrc": "2358:6:33",
                    "nodeType": "YulTypedName",
                    "src": "2358:6:33",
                    "type": ""
                  },
                  {
                    "name": "value6",
                    "nativeSrc": "2366:6:33",
                    "nodeType": "YulTypedName",
                    "src": "2366:6:33",
                    "type": ""
                  }
                ],
                "src": "2205:634:33"
              },
              {
                "body": {
                  "nativeSrc": "2960:102:33",
                  "nodeType": "YulBlock",
                  "src": "2960:102:33",
                  "statements": [
                    {
                      "nativeSrc": "2970:26:33",
                      "nodeType": "YulAssignment",
                      "src": "2970:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "2982:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "2982:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "2993:2:33",
                            "nodeType": "YulLiteral",
                            "src": "2993:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "2978:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "2978:3:33"
                        },
                        "nativeSrc": "2978:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "2978:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "2970:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "2970:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "3012:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "3012:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "3027:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "3027:6:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "3043:3:33",
                                        "nodeType": "YulLiteral",
                                        "src": "3043:3:33",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "3048:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "3048:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "3039:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "3039:3:33"
                                    },
                                    "nativeSrc": "3039:11:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "3039:11:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "3052:1:33",
                                    "nodeType": "YulLiteral",
                                    "src": "3052:1:33",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "3035:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "3035:3:33"
                                },
                                "nativeSrc": "3035:19:33",
                                "nodeType": "YulFunctionCall",
                                "src": "3035:19:33"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "3023:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "3023:3:33"
                            },
                            "nativeSrc": "3023:32:33",
                            "nodeType": "YulFunctionCall",
                            "src": "3023:32:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "3005:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "3005:6:33"
                        },
                        "nativeSrc": "3005:51:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3005:51:33"
                      },
                      "nativeSrc": "3005:51:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "3005:51:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_contract$_IERC20_$2284__to_t_address__fromStack_reversed",
                "nativeSrc": "2844:218:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "2929:9:33",
                    "nodeType": "YulTypedName",
                    "src": "2929:9:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "2940:6:33",
                    "nodeType": "YulTypedName",
                    "src": "2940:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "2951:4:33",
                    "nodeType": "YulTypedName",
                    "src": "2951:4:33",
                    "type": ""
                  }
                ],
                "src": "2844:218:33"
              },
              {
                "body": {
                  "nativeSrc": "3110:71:33",
                  "nodeType": "YulBlock",
                  "src": "3110:71:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "3159:16:33",
                        "nodeType": "YulBlock",
                        "src": "3159:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "3168:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "3168:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "3171:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "3171:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "3161:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "3161:6:33"
                              },
                              "nativeSrc": "3161:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "3161:12:33"
                            },
                            "nativeSrc": "3161:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "3161:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "3133:5:33",
                                "nodeType": "YulIdentifier",
                                "src": "3133:5:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "3144:5:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "3144:5:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "3151:4:33",
                                    "nodeType": "YulLiteral",
                                    "src": "3151:4:33",
                                    "type": "",
                                    "value": "0xff"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "3140:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "3140:3:33"
                                },
                                "nativeSrc": "3140:16:33",
                                "nodeType": "YulFunctionCall",
                                "src": "3140:16:33"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "3130:2:33",
                              "nodeType": "YulIdentifier",
                              "src": "3130:2:33"
                            },
                            "nativeSrc": "3130:27:33",
                            "nodeType": "YulFunctionCall",
                            "src": "3130:27:33"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "3123:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "3123:6:33"
                        },
                        "nativeSrc": "3123:35:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3123:35:33"
                      },
                      "nativeSrc": "3120:55:33",
                      "nodeType": "YulIf",
                      "src": "3120:55:33"
                    }
                  ]
                },
                "name": "validator_revert_uint8",
                "nativeSrc": "3067:114:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "value",
                    "nativeSrc": "3099:5:33",
                    "nodeType": "YulTypedName",
                    "src": "3099:5:33",
                    "type": ""
                  }
                ],
                "src": "3067:114:33"
              },
              {
                "body": {
                  "nativeSrc": "3303:412:33",
                  "nodeType": "YulBlock",
                  "src": "3303:412:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "3350:16:33",
                        "nodeType": "YulBlock",
                        "src": "3350:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "3359:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "3359:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "3362:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "3362:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "3352:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "3352:6:33"
                              },
                              "nativeSrc": "3352:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "3352:12:33"
                            },
                            "nativeSrc": "3352:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "3352:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "3324:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "3324:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "3333:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "3333:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "3320:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "3320:3:33"
                            },
                            "nativeSrc": "3320:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "3320:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "3345:3:33",
                            "nodeType": "YulLiteral",
                            "src": "3345:3:33",
                            "type": "",
                            "value": "128"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "3316:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "3316:3:33"
                        },
                        "nativeSrc": "3316:33:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3316:33:33"
                      },
                      "nativeSrc": "3313:53:33",
                      "nodeType": "YulIf",
                      "src": "3313:53:33"
                    },
                    {
                      "nativeSrc": "3375:39:33",
                      "nodeType": "YulAssignment",
                      "src": "3375:39:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "3404:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "3404:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "3385:18:33",
                          "nodeType": "YulIdentifier",
                          "src": "3385:18:33"
                        },
                        "nativeSrc": "3385:29:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3385:29:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "3375:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "3375:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "3423:48:33",
                      "nodeType": "YulAssignment",
                      "src": "3423:48:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "3456:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "3456:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "3467:2:33",
                                "nodeType": "YulLiteral",
                                "src": "3467:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "3452:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "3452:3:33"
                            },
                            "nativeSrc": "3452:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "3452:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "3433:18:33",
                          "nodeType": "YulIdentifier",
                          "src": "3433:18:33"
                        },
                        "nativeSrc": "3433:38:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3433:38:33"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "3423:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "3423:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "3480:45:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "3480:45:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "3510:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "3510:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "3521:2:33",
                                "nodeType": "YulLiteral",
                                "src": "3521:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "3506:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "3506:3:33"
                            },
                            "nativeSrc": "3506:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "3506:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "3493:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "3493:12:33"
                        },
                        "nativeSrc": "3493:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3493:32:33"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "3484:5:33",
                          "nodeType": "YulTypedName",
                          "src": "3484:5:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "value",
                            "nativeSrc": "3557:5:33",
                            "nodeType": "YulIdentifier",
                            "src": "3557:5:33"
                          }
                        ],
                        "functionName": {
                          "name": "validator_revert_uint8",
                          "nativeSrc": "3534:22:33",
                          "nodeType": "YulIdentifier",
                          "src": "3534:22:33"
                        },
                        "nativeSrc": "3534:29:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3534:29:33"
                      },
                      "nativeSrc": "3534:29:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "3534:29:33"
                    },
                    {
                      "nativeSrc": "3572:15:33",
                      "nodeType": "YulAssignment",
                      "src": "3572:15:33",
                      "value": {
                        "name": "value",
                        "nativeSrc": "3582:5:33",
                        "nodeType": "YulIdentifier",
                        "src": "3582:5:33"
                      },
                      "variableNames": [
                        {
                          "name": "value2",
                          "nativeSrc": "3572:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "3572:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "3596:47:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "3596:47:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "3628:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "3628:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "3639:2:33",
                                "nodeType": "YulLiteral",
                                "src": "3639:2:33",
                                "type": "",
                                "value": "96"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "3624:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "3624:3:33"
                            },
                            "nativeSrc": "3624:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "3624:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "3611:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "3611:12:33"
                        },
                        "nativeSrc": "3611:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3611:32:33"
                      },
                      "variables": [
                        {
                          "name": "value_1",
                          "nativeSrc": "3600:7:33",
                          "nodeType": "YulTypedName",
                          "src": "3600:7:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "value_1",
                            "nativeSrc": "3675:7:33",
                            "nodeType": "YulIdentifier",
                            "src": "3675:7:33"
                          }
                        ],
                        "functionName": {
                          "name": "validator_revert_uint8",
                          "nativeSrc": "3652:22:33",
                          "nodeType": "YulIdentifier",
                          "src": "3652:22:33"
                        },
                        "nativeSrc": "3652:31:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3652:31:33"
                      },
                      "nativeSrc": "3652:31:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "3652:31:33"
                    },
                    {
                      "nativeSrc": "3692:17:33",
                      "nodeType": "YulAssignment",
                      "src": "3692:17:33",
                      "value": {
                        "name": "value_1",
                        "nativeSrc": "3702:7:33",
                        "nodeType": "YulIdentifier",
                        "src": "3702:7:33"
                      },
                      "variableNames": [
                        {
                          "name": "value3",
                          "nativeSrc": "3692:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "3692:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_addresst_addresst_uint8t_uint8",
                "nativeSrc": "3186:529:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "3245:9:33",
                    "nodeType": "YulTypedName",
                    "src": "3245:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "3256:7:33",
                    "nodeType": "YulTypedName",
                    "src": "3256:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "3268:6:33",
                    "nodeType": "YulTypedName",
                    "src": "3268:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "3276:6:33",
                    "nodeType": "YulTypedName",
                    "src": "3276:6:33",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "3284:6:33",
                    "nodeType": "YulTypedName",
                    "src": "3284:6:33",
                    "type": ""
                  },
                  {
                    "name": "value3",
                    "nativeSrc": "3292:6:33",
                    "nodeType": "YulTypedName",
                    "src": "3292:6:33",
                    "type": ""
                  }
                ],
                "src": "3186:529:33"
              },
              {
                "body": {
                  "nativeSrc": "3752:95:33",
                  "nodeType": "YulBlock",
                  "src": "3752:95:33",
                  "statements": [
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "3769:1:33",
                            "nodeType": "YulLiteral",
                            "src": "3769:1:33",
                            "type": "",
                            "value": "0"
                          },
                          {
                            "arguments": [
                              {
                                "kind": "number",
                                "nativeSrc": "3776:3:33",
                                "nodeType": "YulLiteral",
                                "src": "3776:3:33",
                                "type": "",
                                "value": "224"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "3781:10:33",
                                "nodeType": "YulLiteral",
                                "src": "3781:10:33",
                                "type": "",
                                "value": "0x4e487b71"
                              }
                            ],
                            "functionName": {
                              "name": "shl",
                              "nativeSrc": "3772:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "3772:3:33"
                            },
                            "nativeSrc": "3772:20:33",
                            "nodeType": "YulFunctionCall",
                            "src": "3772:20:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "3762:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "3762:6:33"
                        },
                        "nativeSrc": "3762:31:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3762:31:33"
                      },
                      "nativeSrc": "3762:31:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "3762:31:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "3809:1:33",
                            "nodeType": "YulLiteral",
                            "src": "3809:1:33",
                            "type": "",
                            "value": "4"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "3812:4:33",
                            "nodeType": "YulLiteral",
                            "src": "3812:4:33",
                            "type": "",
                            "value": "0x41"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "3802:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "3802:6:33"
                        },
                        "nativeSrc": "3802:15:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3802:15:33"
                      },
                      "nativeSrc": "3802:15:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "3802:15:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "3833:1:33",
                            "nodeType": "YulLiteral",
                            "src": "3833:1:33",
                            "type": "",
                            "value": "0"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "3836:4:33",
                            "nodeType": "YulLiteral",
                            "src": "3836:4:33",
                            "type": "",
                            "value": "0x24"
                          }
                        ],
                        "functionName": {
                          "name": "revert",
                          "nativeSrc": "3826:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "3826:6:33"
                        },
                        "nativeSrc": "3826:15:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3826:15:33"
                      },
                      "nativeSrc": "3826:15:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "3826:15:33"
                    }
                  ]
                },
                "name": "panic_error_0x41",
                "nativeSrc": "3720:127:33",
                "nodeType": "YulFunctionDefinition",
                "src": "3720:127:33"
              },
              {
                "body": {
                  "nativeSrc": "3948:922:33",
                  "nodeType": "YulBlock",
                  "src": "3948:922:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "3994:16:33",
                        "nodeType": "YulBlock",
                        "src": "3994:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "4003:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "4003:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "4006:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "4006:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "3996:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "3996:6:33"
                              },
                              "nativeSrc": "3996:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "3996:12:33"
                            },
                            "nativeSrc": "3996:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "3996:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "3969:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "3969:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "3978:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "3978:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "3965:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "3965:3:33"
                            },
                            "nativeSrc": "3965:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "3965:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "3990:2:33",
                            "nodeType": "YulLiteral",
                            "src": "3990:2:33",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "3961:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "3961:3:33"
                        },
                        "nativeSrc": "3961:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "3961:32:33"
                      },
                      "nativeSrc": "3958:52:33",
                      "nodeType": "YulIf",
                      "src": "3958:52:33"
                    },
                    {
                      "nativeSrc": "4019:39:33",
                      "nodeType": "YulAssignment",
                      "src": "4019:39:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "4048:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "4048:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "4029:18:33",
                          "nodeType": "YulIdentifier",
                          "src": "4029:18:33"
                        },
                        "nativeSrc": "4029:29:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4029:29:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "4019:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "4019:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "4067:46:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "4067:46:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "4098:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "4098:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "4109:2:33",
                                "nodeType": "YulLiteral",
                                "src": "4109:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "4094:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "4094:3:33"
                            },
                            "nativeSrc": "4094:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "4094:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "4081:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "4081:12:33"
                        },
                        "nativeSrc": "4081:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4081:32:33"
                      },
                      "variables": [
                        {
                          "name": "offset",
                          "nativeSrc": "4071:6:33",
                          "nodeType": "YulTypedName",
                          "src": "4071:6:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "4156:16:33",
                        "nodeType": "YulBlock",
                        "src": "4156:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "4165:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "4165:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "4168:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "4168:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "4158:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "4158:6:33"
                              },
                              "nativeSrc": "4158:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "4158:12:33"
                            },
                            "nativeSrc": "4158:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "4158:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "offset",
                            "nativeSrc": "4128:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "4128:6:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "4136:18:33",
                            "nodeType": "YulLiteral",
                            "src": "4136:18:33",
                            "type": "",
                            "value": "0xffffffffffffffff"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "4125:2:33",
                          "nodeType": "YulIdentifier",
                          "src": "4125:2:33"
                        },
                        "nativeSrc": "4125:30:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4125:30:33"
                      },
                      "nativeSrc": "4122:50:33",
                      "nodeType": "YulIf",
                      "src": "4122:50:33"
                    },
                    {
                      "nativeSrc": "4181:32:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "4181:32:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "4195:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "4195:9:33"
                          },
                          {
                            "name": "offset",
                            "nativeSrc": "4206:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "4206:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "4191:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "4191:3:33"
                        },
                        "nativeSrc": "4191:22:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4191:22:33"
                      },
                      "variables": [
                        {
                          "name": "_1",
                          "nativeSrc": "4185:2:33",
                          "nodeType": "YulTypedName",
                          "src": "4185:2:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "4261:16:33",
                        "nodeType": "YulBlock",
                        "src": "4261:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "4270:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "4270:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "4273:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "4273:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "4263:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "4263:6:33"
                              },
                              "nativeSrc": "4263:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "4263:12:33"
                            },
                            "nativeSrc": "4263:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "4263:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "name": "_1",
                                    "nativeSrc": "4240:2:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "4240:2:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "4244:4:33",
                                    "nodeType": "YulLiteral",
                                    "src": "4244:4:33",
                                    "type": "",
                                    "value": "0x1f"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "4236:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "4236:3:33"
                                },
                                "nativeSrc": "4236:13:33",
                                "nodeType": "YulFunctionCall",
                                "src": "4236:13:33"
                              },
                              {
                                "name": "dataEnd",
                                "nativeSrc": "4251:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "4251:7:33"
                              }
                            ],
                            "functionName": {
                              "name": "slt",
                              "nativeSrc": "4232:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "4232:3:33"
                            },
                            "nativeSrc": "4232:27:33",
                            "nodeType": "YulFunctionCall",
                            "src": "4232:27:33"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "4225:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "4225:6:33"
                        },
                        "nativeSrc": "4225:35:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4225:35:33"
                      },
                      "nativeSrc": "4222:55:33",
                      "nodeType": "YulIf",
                      "src": "4222:55:33"
                    },
                    {
                      "nativeSrc": "4286:30:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "4286:30:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "_1",
                            "nativeSrc": "4313:2:33",
                            "nodeType": "YulIdentifier",
                            "src": "4313:2:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "4300:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "4300:12:33"
                        },
                        "nativeSrc": "4300:16:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4300:16:33"
                      },
                      "variables": [
                        {
                          "name": "length",
                          "nativeSrc": "4290:6:33",
                          "nodeType": "YulTypedName",
                          "src": "4290:6:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "4359:22:33",
                        "nodeType": "YulBlock",
                        "src": "4359:22:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [],
                              "functionName": {
                                "name": "panic_error_0x41",
                                "nativeSrc": "4361:16:33",
                                "nodeType": "YulIdentifier",
                                "src": "4361:16:33"
                              },
                              "nativeSrc": "4361:18:33",
                              "nodeType": "YulFunctionCall",
                              "src": "4361:18:33"
                            },
                            "nativeSrc": "4361:18:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "4361:18:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "length",
                            "nativeSrc": "4331:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "4331:6:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "4339:18:33",
                            "nodeType": "YulLiteral",
                            "src": "4339:18:33",
                            "type": "",
                            "value": "0xffffffffffffffff"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "4328:2:33",
                          "nodeType": "YulIdentifier",
                          "src": "4328:2:33"
                        },
                        "nativeSrc": "4328:30:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4328:30:33"
                      },
                      "nativeSrc": "4325:56:33",
                      "nodeType": "YulIf",
                      "src": "4325:56:33"
                    },
                    {
                      "nativeSrc": "4390:23:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "4390:23:33",
                      "value": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "4410:2:33",
                            "nodeType": "YulLiteral",
                            "src": "4410:2:33",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "4404:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "4404:5:33"
                        },
                        "nativeSrc": "4404:9:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4404:9:33"
                      },
                      "variables": [
                        {
                          "name": "memPtr",
                          "nativeSrc": "4394:6:33",
                          "nodeType": "YulTypedName",
                          "src": "4394:6:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "4422:85:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "4422:85:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "memPtr",
                            "nativeSrc": "4444:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "4444:6:33"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "arguments": [
                                          {
                                            "name": "length",
                                            "nativeSrc": "4468:6:33",
                                            "nodeType": "YulIdentifier",
                                            "src": "4468:6:33"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "4476:4:33",
                                            "nodeType": "YulLiteral",
                                            "src": "4476:4:33",
                                            "type": "",
                                            "value": "0x1f"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "add",
                                          "nativeSrc": "4464:3:33",
                                          "nodeType": "YulIdentifier",
                                          "src": "4464:3:33"
                                        },
                                        "nativeSrc": "4464:17:33",
                                        "nodeType": "YulFunctionCall",
                                        "src": "4464:17:33"
                                      },
                                      {
                                        "arguments": [
                                          {
                                            "kind": "number",
                                            "nativeSrc": "4487:2:33",
                                            "nodeType": "YulLiteral",
                                            "src": "4487:2:33",
                                            "type": "",
                                            "value": "31"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "not",
                                          "nativeSrc": "4483:3:33",
                                          "nodeType": "YulIdentifier",
                                          "src": "4483:3:33"
                                        },
                                        "nativeSrc": "4483:7:33",
                                        "nodeType": "YulFunctionCall",
                                        "src": "4483:7:33"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "and",
                                      "nativeSrc": "4460:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "4460:3:33"
                                    },
                                    "nativeSrc": "4460:31:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "4460:31:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "4493:2:33",
                                    "nodeType": "YulLiteral",
                                    "src": "4493:2:33",
                                    "type": "",
                                    "value": "63"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "4456:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "4456:3:33"
                                },
                                "nativeSrc": "4456:40:33",
                                "nodeType": "YulFunctionCall",
                                "src": "4456:40:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "4502:2:33",
                                    "nodeType": "YulLiteral",
                                    "src": "4502:2:33",
                                    "type": "",
                                    "value": "31"
                                  }
                                ],
                                "functionName": {
                                  "name": "not",
                                  "nativeSrc": "4498:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "4498:3:33"
                                },
                                "nativeSrc": "4498:7:33",
                                "nodeType": "YulFunctionCall",
                                "src": "4498:7:33"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "4452:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "4452:3:33"
                            },
                            "nativeSrc": "4452:54:33",
                            "nodeType": "YulFunctionCall",
                            "src": "4452:54:33"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "4440:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "4440:3:33"
                        },
                        "nativeSrc": "4440:67:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4440:67:33"
                      },
                      "variables": [
                        {
                          "name": "newFreePtr",
                          "nativeSrc": "4426:10:33",
                          "nodeType": "YulTypedName",
                          "src": "4426:10:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "4582:22:33",
                        "nodeType": "YulBlock",
                        "src": "4582:22:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [],
                              "functionName": {
                                "name": "panic_error_0x41",
                                "nativeSrc": "4584:16:33",
                                "nodeType": "YulIdentifier",
                                "src": "4584:16:33"
                              },
                              "nativeSrc": "4584:18:33",
                              "nodeType": "YulFunctionCall",
                              "src": "4584:18:33"
                            },
                            "nativeSrc": "4584:18:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "4584:18:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "newFreePtr",
                                "nativeSrc": "4525:10:33",
                                "nodeType": "YulIdentifier",
                                "src": "4525:10:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "4537:18:33",
                                "nodeType": "YulLiteral",
                                "src": "4537:18:33",
                                "type": "",
                                "value": "0xffffffffffffffff"
                              }
                            ],
                            "functionName": {
                              "name": "gt",
                              "nativeSrc": "4522:2:33",
                              "nodeType": "YulIdentifier",
                              "src": "4522:2:33"
                            },
                            "nativeSrc": "4522:34:33",
                            "nodeType": "YulFunctionCall",
                            "src": "4522:34:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "newFreePtr",
                                "nativeSrc": "4561:10:33",
                                "nodeType": "YulIdentifier",
                                "src": "4561:10:33"
                              },
                              {
                                "name": "memPtr",
                                "nativeSrc": "4573:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "4573:6:33"
                              }
                            ],
                            "functionName": {
                              "name": "lt",
                              "nativeSrc": "4558:2:33",
                              "nodeType": "YulIdentifier",
                              "src": "4558:2:33"
                            },
                            "nativeSrc": "4558:22:33",
                            "nodeType": "YulFunctionCall",
                            "src": "4558:22:33"
                          }
                        ],
                        "functionName": {
                          "name": "or",
                          "nativeSrc": "4519:2:33",
                          "nodeType": "YulIdentifier",
                          "src": "4519:2:33"
                        },
                        "nativeSrc": "4519:62:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4519:62:33"
                      },
                      "nativeSrc": "4516:88:33",
                      "nodeType": "YulIf",
                      "src": "4516:88:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "4620:2:33",
                            "nodeType": "YulLiteral",
                            "src": "4620:2:33",
                            "type": "",
                            "value": "64"
                          },
                          {
                            "name": "newFreePtr",
                            "nativeSrc": "4624:10:33",
                            "nodeType": "YulIdentifier",
                            "src": "4624:10:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "4613:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "4613:6:33"
                        },
                        "nativeSrc": "4613:22:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4613:22:33"
                      },
                      "nativeSrc": "4613:22:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "4613:22:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "memPtr",
                            "nativeSrc": "4651:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "4651:6:33"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "4659:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "4659:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "4644:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "4644:6:33"
                        },
                        "nativeSrc": "4644:22:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4644:22:33"
                      },
                      "nativeSrc": "4644:22:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "4644:22:33"
                    },
                    {
                      "body": {
                        "nativeSrc": "4716:16:33",
                        "nodeType": "YulBlock",
                        "src": "4716:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "4725:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "4725:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "4728:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "4728:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "4718:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "4718:6:33"
                              },
                              "nativeSrc": "4718:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "4718:12:33"
                            },
                            "nativeSrc": "4718:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "4718:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "name": "_1",
                                    "nativeSrc": "4689:2:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "4689:2:33"
                                  },
                                  {
                                    "name": "length",
                                    "nativeSrc": "4693:6:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "4693:6:33"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "4685:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "4685:3:33"
                                },
                                "nativeSrc": "4685:15:33",
                                "nodeType": "YulFunctionCall",
                                "src": "4685:15:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "4702:2:33",
                                "nodeType": "YulLiteral",
                                "src": "4702:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "4681:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "4681:3:33"
                            },
                            "nativeSrc": "4681:24:33",
                            "nodeType": "YulFunctionCall",
                            "src": "4681:24:33"
                          },
                          {
                            "name": "dataEnd",
                            "nativeSrc": "4707:7:33",
                            "nodeType": "YulIdentifier",
                            "src": "4707:7:33"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "4678:2:33",
                          "nodeType": "YulIdentifier",
                          "src": "4678:2:33"
                        },
                        "nativeSrc": "4678:37:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4678:37:33"
                      },
                      "nativeSrc": "4675:57:33",
                      "nodeType": "YulIf",
                      "src": "4675:57:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "memPtr",
                                "nativeSrc": "4758:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "4758:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "4766:2:33",
                                "nodeType": "YulLiteral",
                                "src": "4766:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "4754:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "4754:3:33"
                            },
                            "nativeSrc": "4754:15:33",
                            "nodeType": "YulFunctionCall",
                            "src": "4754:15:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "_1",
                                "nativeSrc": "4775:2:33",
                                "nodeType": "YulIdentifier",
                                "src": "4775:2:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "4779:2:33",
                                "nodeType": "YulLiteral",
                                "src": "4779:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "4771:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "4771:3:33"
                            },
                            "nativeSrc": "4771:11:33",
                            "nodeType": "YulFunctionCall",
                            "src": "4771:11:33"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "4784:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "4784:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldatacopy",
                          "nativeSrc": "4741:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "4741:12:33"
                        },
                        "nativeSrc": "4741:50:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4741:50:33"
                      },
                      "nativeSrc": "4741:50:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "4741:50:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "name": "memPtr",
                                    "nativeSrc": "4815:6:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "4815:6:33"
                                  },
                                  {
                                    "name": "length",
                                    "nativeSrc": "4823:6:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "4823:6:33"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "4811:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "4811:3:33"
                                },
                                "nativeSrc": "4811:19:33",
                                "nodeType": "YulFunctionCall",
                                "src": "4811:19:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "4832:2:33",
                                "nodeType": "YulLiteral",
                                "src": "4832:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "4807:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "4807:3:33"
                            },
                            "nativeSrc": "4807:28:33",
                            "nodeType": "YulFunctionCall",
                            "src": "4807:28:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "4837:1:33",
                            "nodeType": "YulLiteral",
                            "src": "4837:1:33",
                            "type": "",
                            "value": "0"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "4800:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "4800:6:33"
                        },
                        "nativeSrc": "4800:39:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4800:39:33"
                      },
                      "nativeSrc": "4800:39:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "4800:39:33"
                    },
                    {
                      "nativeSrc": "4848:16:33",
                      "nodeType": "YulAssignment",
                      "src": "4848:16:33",
                      "value": {
                        "name": "memPtr",
                        "nativeSrc": "4858:6:33",
                        "nodeType": "YulIdentifier",
                        "src": "4858:6:33"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "4848:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "4848:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_addresst_bytes_memory_ptr",
                "nativeSrc": "3852:1018:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "3906:9:33",
                    "nodeType": "YulTypedName",
                    "src": "3906:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "3917:7:33",
                    "nodeType": "YulTypedName",
                    "src": "3917:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "3929:6:33",
                    "nodeType": "YulTypedName",
                    "src": "3929:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "3937:6:33",
                    "nodeType": "YulTypedName",
                    "src": "3937:6:33",
                    "type": ""
                  }
                ],
                "src": "3852:1018:33"
              },
              {
                "body": {
                  "nativeSrc": "4962:259:33",
                  "nodeType": "YulBlock",
                  "src": "4962:259:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "5008:16:33",
                        "nodeType": "YulBlock",
                        "src": "5008:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "5017:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "5017:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "5020:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "5020:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "5010:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "5010:6:33"
                              },
                              "nativeSrc": "5010:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "5010:12:33"
                            },
                            "nativeSrc": "5010:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "5010:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "4983:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "4983:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "4992:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "4992:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "4979:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "4979:3:33"
                            },
                            "nativeSrc": "4979:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "4979:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "5004:2:33",
                            "nodeType": "YulLiteral",
                            "src": "5004:2:33",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "4975:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "4975:3:33"
                        },
                        "nativeSrc": "4975:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "4975:32:33"
                      },
                      "nativeSrc": "4972:52:33",
                      "nodeType": "YulIf",
                      "src": "4972:52:33"
                    },
                    {
                      "nativeSrc": "5033:14:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "5033:14:33",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "5046:1:33",
                        "nodeType": "YulLiteral",
                        "src": "5046:1:33",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "5037:5:33",
                          "nodeType": "YulTypedName",
                          "src": "5037:5:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "5056:32:33",
                      "nodeType": "YulAssignment",
                      "src": "5056:32:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "5078:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "5078:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "5065:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "5065:12:33"
                        },
                        "nativeSrc": "5065:23:33",
                        "nodeType": "YulFunctionCall",
                        "src": "5065:23:33"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "5056:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "5056:5:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "5097:15:33",
                      "nodeType": "YulAssignment",
                      "src": "5097:15:33",
                      "value": {
                        "name": "value",
                        "nativeSrc": "5107:5:33",
                        "nodeType": "YulIdentifier",
                        "src": "5107:5:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "5097:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "5097:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "5121:16:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "5121:16:33",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "5136:1:33",
                        "nodeType": "YulLiteral",
                        "src": "5136:1:33",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value_1",
                          "nativeSrc": "5125:7:33",
                          "nodeType": "YulTypedName",
                          "src": "5125:7:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "5146:43:33",
                      "nodeType": "YulAssignment",
                      "src": "5146:43:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "5174:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "5174:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "5185:2:33",
                                "nodeType": "YulLiteral",
                                "src": "5185:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "5170:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "5170:3:33"
                            },
                            "nativeSrc": "5170:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "5170:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "5157:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "5157:12:33"
                        },
                        "nativeSrc": "5157:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "5157:32:33"
                      },
                      "variableNames": [
                        {
                          "name": "value_1",
                          "nativeSrc": "5146:7:33",
                          "nodeType": "YulIdentifier",
                          "src": "5146:7:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "5198:17:33",
                      "nodeType": "YulAssignment",
                      "src": "5198:17:33",
                      "value": {
                        "name": "value_1",
                        "nativeSrc": "5208:7:33",
                        "nodeType": "YulIdentifier",
                        "src": "5208:7:33"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "5198:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "5198:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_bytes32t_uint256",
                "nativeSrc": "4875:346:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "4920:9:33",
                    "nodeType": "YulTypedName",
                    "src": "4920:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "4931:7:33",
                    "nodeType": "YulTypedName",
                    "src": "4931:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "4943:6:33",
                    "nodeType": "YulTypedName",
                    "src": "4943:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "4951:6:33",
                    "nodeType": "YulTypedName",
                    "src": "4951:6:33",
                    "type": ""
                  }
                ],
                "src": "4875:346:33"
              },
              {
                "body": {
                  "nativeSrc": "5341:586:33",
                  "nodeType": "YulBlock",
                  "src": "5341:586:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "5388:16:33",
                        "nodeType": "YulBlock",
                        "src": "5388:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "5397:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "5397:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "5400:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "5400:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "5390:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "5390:6:33"
                              },
                              "nativeSrc": "5390:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "5390:12:33"
                            },
                            "nativeSrc": "5390:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "5390:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "5362:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "5362:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "5371:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "5371:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "5358:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "5358:3:33"
                            },
                            "nativeSrc": "5358:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "5358:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "5383:3:33",
                            "nodeType": "YulLiteral",
                            "src": "5383:3:33",
                            "type": "",
                            "value": "128"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "5354:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "5354:3:33"
                        },
                        "nativeSrc": "5354:33:33",
                        "nodeType": "YulFunctionCall",
                        "src": "5354:33:33"
                      },
                      "nativeSrc": "5351:53:33",
                      "nodeType": "YulIf",
                      "src": "5351:53:33"
                    },
                    {
                      "nativeSrc": "5413:36:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "5413:36:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "5439:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "5439:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "5426:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "5426:12:33"
                        },
                        "nativeSrc": "5426:23:33",
                        "nodeType": "YulFunctionCall",
                        "src": "5426:23:33"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "5417:5:33",
                          "nodeType": "YulTypedName",
                          "src": "5417:5:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "value",
                            "nativeSrc": "5481:5:33",
                            "nodeType": "YulIdentifier",
                            "src": "5481:5:33"
                          }
                        ],
                        "functionName": {
                          "name": "validator_revert_uint8",
                          "nativeSrc": "5458:22:33",
                          "nodeType": "YulIdentifier",
                          "src": "5458:22:33"
                        },
                        "nativeSrc": "5458:29:33",
                        "nodeType": "YulFunctionCall",
                        "src": "5458:29:33"
                      },
                      "nativeSrc": "5458:29:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "5458:29:33"
                    },
                    {
                      "nativeSrc": "5496:15:33",
                      "nodeType": "YulAssignment",
                      "src": "5496:15:33",
                      "value": {
                        "name": "value",
                        "nativeSrc": "5506:5:33",
                        "nodeType": "YulIdentifier",
                        "src": "5506:5:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "5496:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "5496:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "5520:16:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "5520:16:33",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "5535:1:33",
                        "nodeType": "YulLiteral",
                        "src": "5535:1:33",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value_1",
                          "nativeSrc": "5524:7:33",
                          "nodeType": "YulTypedName",
                          "src": "5524:7:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "5545:43:33",
                      "nodeType": "YulAssignment",
                      "src": "5545:43:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "5573:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "5573:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "5584:2:33",
                                "nodeType": "YulLiteral",
                                "src": "5584:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "5569:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "5569:3:33"
                            },
                            "nativeSrc": "5569:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "5569:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "5556:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "5556:12:33"
                        },
                        "nativeSrc": "5556:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "5556:32:33"
                      },
                      "variableNames": [
                        {
                          "name": "value_1",
                          "nativeSrc": "5545:7:33",
                          "nodeType": "YulIdentifier",
                          "src": "5545:7:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "5597:17:33",
                      "nodeType": "YulAssignment",
                      "src": "5597:17:33",
                      "value": {
                        "name": "value_1",
                        "nativeSrc": "5607:7:33",
                        "nodeType": "YulIdentifier",
                        "src": "5607:7:33"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "5597:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "5597:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "5623:47:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "5623:47:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "5655:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "5655:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "5666:2:33",
                                "nodeType": "YulLiteral",
                                "src": "5666:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "5651:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "5651:3:33"
                            },
                            "nativeSrc": "5651:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "5651:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "5638:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "5638:12:33"
                        },
                        "nativeSrc": "5638:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "5638:32:33"
                      },
                      "variables": [
                        {
                          "name": "value_2",
                          "nativeSrc": "5627:7:33",
                          "nodeType": "YulTypedName",
                          "src": "5627:7:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "5724:16:33",
                        "nodeType": "YulBlock",
                        "src": "5724:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "5733:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "5733:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "5736:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "5736:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "5726:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "5726:6:33"
                              },
                              "nativeSrc": "5726:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "5726:12:33"
                            },
                            "nativeSrc": "5726:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "5726:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value_2",
                                "nativeSrc": "5692:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "5692:7:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value_2",
                                    "nativeSrc": "5705:7:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "5705:7:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "5714:6:33",
                                    "nodeType": "YulLiteral",
                                    "src": "5714:6:33",
                                    "type": "",
                                    "value": "0xffff"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "5701:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "5701:3:33"
                                },
                                "nativeSrc": "5701:20:33",
                                "nodeType": "YulFunctionCall",
                                "src": "5701:20:33"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "5689:2:33",
                              "nodeType": "YulIdentifier",
                              "src": "5689:2:33"
                            },
                            "nativeSrc": "5689:33:33",
                            "nodeType": "YulFunctionCall",
                            "src": "5689:33:33"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "5682:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "5682:6:33"
                        },
                        "nativeSrc": "5682:41:33",
                        "nodeType": "YulFunctionCall",
                        "src": "5682:41:33"
                      },
                      "nativeSrc": "5679:61:33",
                      "nodeType": "YulIf",
                      "src": "5679:61:33"
                    },
                    {
                      "nativeSrc": "5749:17:33",
                      "nodeType": "YulAssignment",
                      "src": "5749:17:33",
                      "value": {
                        "name": "value_2",
                        "nativeSrc": "5759:7:33",
                        "nodeType": "YulIdentifier",
                        "src": "5759:7:33"
                      },
                      "variableNames": [
                        {
                          "name": "value2",
                          "nativeSrc": "5749:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "5749:6:33"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "5775:47:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "5775:47:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "5807:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "5807:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "5818:2:33",
                                "nodeType": "YulLiteral",
                                "src": "5818:2:33",
                                "type": "",
                                "value": "96"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "5803:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "5803:3:33"
                            },
                            "nativeSrc": "5803:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "5803:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "5790:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "5790:12:33"
                        },
                        "nativeSrc": "5790:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "5790:32:33"
                      },
                      "variables": [
                        {
                          "name": "value_3",
                          "nativeSrc": "5779:7:33",
                          "nodeType": "YulTypedName",
                          "src": "5779:7:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "5879:16:33",
                        "nodeType": "YulBlock",
                        "src": "5879:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "5888:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "5888:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "5891:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "5891:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "5881:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "5881:6:33"
                              },
                              "nativeSrc": "5881:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "5881:12:33"
                            },
                            "nativeSrc": "5881:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "5881:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value_3",
                                "nativeSrc": "5844:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "5844:7:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "name": "value_3",
                                        "nativeSrc": "5867:7:33",
                                        "nodeType": "YulIdentifier",
                                        "src": "5867:7:33"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "iszero",
                                      "nativeSrc": "5860:6:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "5860:6:33"
                                    },
                                    "nativeSrc": "5860:15:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "5860:15:33"
                                  }
                                ],
                                "functionName": {
                                  "name": "iszero",
                                  "nativeSrc": "5853:6:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "5853:6:33"
                                },
                                "nativeSrc": "5853:23:33",
                                "nodeType": "YulFunctionCall",
                                "src": "5853:23:33"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "5841:2:33",
                              "nodeType": "YulIdentifier",
                              "src": "5841:2:33"
                            },
                            "nativeSrc": "5841:36:33",
                            "nodeType": "YulFunctionCall",
                            "src": "5841:36:33"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "5834:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "5834:6:33"
                        },
                        "nativeSrc": "5834:44:33",
                        "nodeType": "YulFunctionCall",
                        "src": "5834:44:33"
                      },
                      "nativeSrc": "5831:64:33",
                      "nodeType": "YulIf",
                      "src": "5831:64:33"
                    },
                    {
                      "nativeSrc": "5904:17:33",
                      "nodeType": "YulAssignment",
                      "src": "5904:17:33",
                      "value": {
                        "name": "value_3",
                        "nativeSrc": "5914:7:33",
                        "nodeType": "YulIdentifier",
                        "src": "5914:7:33"
                      },
                      "variableNames": [
                        {
                          "name": "value3",
                          "nativeSrc": "5904:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "5904:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_uint8t_uint256t_uint16t_bool",
                "nativeSrc": "5226:701:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "5283:9:33",
                    "nodeType": "YulTypedName",
                    "src": "5283:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "5294:7:33",
                    "nodeType": "YulTypedName",
                    "src": "5294:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "5306:6:33",
                    "nodeType": "YulTypedName",
                    "src": "5306:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "5314:6:33",
                    "nodeType": "YulTypedName",
                    "src": "5314:6:33",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "5322:6:33",
                    "nodeType": "YulTypedName",
                    "src": "5322:6:33",
                    "type": ""
                  },
                  {
                    "name": "value3",
                    "nativeSrc": "5330:6:33",
                    "nodeType": "YulTypedName",
                    "src": "5330:6:33",
                    "type": ""
                  }
                ],
                "src": "5226:701:33"
              },
              {
                "body": {
                  "nativeSrc": "5964:95:33",
                  "nodeType": "YulBlock",
                  "src": "5964:95:33",
                  "statements": [
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "5981:1:33",
                            "nodeType": "YulLiteral",
                            "src": "5981:1:33",
                            "type": "",
                            "value": "0"
                          },
                          {
                            "arguments": [
                              {
                                "kind": "number",
                                "nativeSrc": "5988:3:33",
                                "nodeType": "YulLiteral",
                                "src": "5988:3:33",
                                "type": "",
                                "value": "224"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "5993:10:33",
                                "nodeType": "YulLiteral",
                                "src": "5993:10:33",
                                "type": "",
                                "value": "0x4e487b71"
                              }
                            ],
                            "functionName": {
                              "name": "shl",
                              "nativeSrc": "5984:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "5984:3:33"
                            },
                            "nativeSrc": "5984:20:33",
                            "nodeType": "YulFunctionCall",
                            "src": "5984:20:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "5974:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "5974:6:33"
                        },
                        "nativeSrc": "5974:31:33",
                        "nodeType": "YulFunctionCall",
                        "src": "5974:31:33"
                      },
                      "nativeSrc": "5974:31:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "5974:31:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "6021:1:33",
                            "nodeType": "YulLiteral",
                            "src": "6021:1:33",
                            "type": "",
                            "value": "4"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "6024:4:33",
                            "nodeType": "YulLiteral",
                            "src": "6024:4:33",
                            "type": "",
                            "value": "0x21"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "6014:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "6014:6:33"
                        },
                        "nativeSrc": "6014:15:33",
                        "nodeType": "YulFunctionCall",
                        "src": "6014:15:33"
                      },
                      "nativeSrc": "6014:15:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "6014:15:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "6045:1:33",
                            "nodeType": "YulLiteral",
                            "src": "6045:1:33",
                            "type": "",
                            "value": "0"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "6048:4:33",
                            "nodeType": "YulLiteral",
                            "src": "6048:4:33",
                            "type": "",
                            "value": "0x24"
                          }
                        ],
                        "functionName": {
                          "name": "revert",
                          "nativeSrc": "6038:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "6038:6:33"
                        },
                        "nativeSrc": "6038:15:33",
                        "nodeType": "YulFunctionCall",
                        "src": "6038:15:33"
                      },
                      "nativeSrc": "6038:15:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "6038:15:33"
                    }
                  ]
                },
                "name": "panic_error_0x21",
                "nativeSrc": "5932:127:33",
                "nodeType": "YulFunctionDefinition",
                "src": "5932:127:33"
              },
              {
                "body": {
                  "nativeSrc": "6116:186:33",
                  "nodeType": "YulBlock",
                  "src": "6116:186:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "6158:111:33",
                        "nodeType": "YulBlock",
                        "src": "6158:111:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "6179:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "6179:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "arguments": [
                                    {
                                      "kind": "number",
                                      "nativeSrc": "6186:3:33",
                                      "nodeType": "YulLiteral",
                                      "src": "6186:3:33",
                                      "type": "",
                                      "value": "224"
                                    },
                                    {
                                      "kind": "number",
                                      "nativeSrc": "6191:10:33",
                                      "nodeType": "YulLiteral",
                                      "src": "6191:10:33",
                                      "type": "",
                                      "value": "0x4e487b71"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "shl",
                                    "nativeSrc": "6182:3:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "6182:3:33"
                                  },
                                  "nativeSrc": "6182:20:33",
                                  "nodeType": "YulFunctionCall",
                                  "src": "6182:20:33"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "6172:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "6172:6:33"
                              },
                              "nativeSrc": "6172:31:33",
                              "nodeType": "YulFunctionCall",
                              "src": "6172:31:33"
                            },
                            "nativeSrc": "6172:31:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "6172:31:33"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "6223:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "6223:1:33",
                                  "type": "",
                                  "value": "4"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "6226:4:33",
                                  "nodeType": "YulLiteral",
                                  "src": "6226:4:33",
                                  "type": "",
                                  "value": "0x21"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "6216:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "6216:6:33"
                              },
                              "nativeSrc": "6216:15:33",
                              "nodeType": "YulFunctionCall",
                              "src": "6216:15:33"
                            },
                            "nativeSrc": "6216:15:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "6216:15:33"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "6251:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "6251:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "6254:4:33",
                                  "nodeType": "YulLiteral",
                                  "src": "6254:4:33",
                                  "type": "",
                                  "value": "0x24"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "6244:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "6244:6:33"
                              },
                              "nativeSrc": "6244:15:33",
                              "nodeType": "YulFunctionCall",
                              "src": "6244:15:33"
                            },
                            "nativeSrc": "6244:15:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "6244:15:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "6139:5:33",
                                "nodeType": "YulIdentifier",
                                "src": "6139:5:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "6146:1:33",
                                "nodeType": "YulLiteral",
                                "src": "6146:1:33",
                                "type": "",
                                "value": "4"
                              }
                            ],
                            "functionName": {
                              "name": "lt",
                              "nativeSrc": "6136:2:33",
                              "nodeType": "YulIdentifier",
                              "src": "6136:2:33"
                            },
                            "nativeSrc": "6136:12:33",
                            "nodeType": "YulFunctionCall",
                            "src": "6136:12:33"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "6129:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "6129:6:33"
                        },
                        "nativeSrc": "6129:20:33",
                        "nodeType": "YulFunctionCall",
                        "src": "6129:20:33"
                      },
                      "nativeSrc": "6126:143:33",
                      "nodeType": "YulIf",
                      "src": "6126:143:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "pos",
                            "nativeSrc": "6285:3:33",
                            "nodeType": "YulIdentifier",
                            "src": "6285:3:33"
                          },
                          {
                            "name": "value",
                            "nativeSrc": "6290:5:33",
                            "nodeType": "YulIdentifier",
                            "src": "6290:5:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "6278:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "6278:6:33"
                        },
                        "nativeSrc": "6278:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "6278:18:33"
                      },
                      "nativeSrc": "6278:18:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "6278:18:33"
                    }
                  ]
                },
                "name": "abi_encode_enum_DuelStatus",
                "nativeSrc": "6064:238:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "value",
                    "nativeSrc": "6100:5:33",
                    "nodeType": "YulTypedName",
                    "src": "6100:5:33",
                    "type": ""
                  },
                  {
                    "name": "pos",
                    "nativeSrc": "6107:3:33",
                    "nodeType": "YulTypedName",
                    "src": "6107:3:33",
                    "type": ""
                  }
                ],
                "src": "6064:238:33"
              },
              {
                "body": {
                  "nativeSrc": "6609:476:33",
                  "nodeType": "YulBlock",
                  "src": "6609:476:33",
                  "statements": [
                    {
                      "nativeSrc": "6619:27:33",
                      "nodeType": "YulAssignment",
                      "src": "6619:27:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "6631:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "6631:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "6642:3:33",
                            "nodeType": "YulLiteral",
                            "src": "6642:3:33",
                            "type": "",
                            "value": "256"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "6627:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "6627:3:33"
                        },
                        "nativeSrc": "6627:19:33",
                        "nodeType": "YulFunctionCall",
                        "src": "6627:19:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "6619:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "6619:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "6662:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "6662:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "6677:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "6677:6:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "6693:3:33",
                                        "nodeType": "YulLiteral",
                                        "src": "6693:3:33",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "6698:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "6698:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "6689:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "6689:3:33"
                                    },
                                    "nativeSrc": "6689:11:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "6689:11:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "6702:1:33",
                                    "nodeType": "YulLiteral",
                                    "src": "6702:1:33",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "6685:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "6685:3:33"
                                },
                                "nativeSrc": "6685:19:33",
                                "nodeType": "YulFunctionCall",
                                "src": "6685:19:33"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "6673:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "6673:3:33"
                            },
                            "nativeSrc": "6673:32:33",
                            "nodeType": "YulFunctionCall",
                            "src": "6673:32:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "6655:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "6655:6:33"
                        },
                        "nativeSrc": "6655:51:33",
                        "nodeType": "YulFunctionCall",
                        "src": "6655:51:33"
                      },
                      "nativeSrc": "6655:51:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "6655:51:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "6726:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "6726:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "6737:2:33",
                                "nodeType": "YulLiteral",
                                "src": "6737:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "6722:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "6722:3:33"
                            },
                            "nativeSrc": "6722:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "6722:18:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value1",
                                "nativeSrc": "6746:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "6746:6:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "6762:3:33",
                                        "nodeType": "YulLiteral",
                                        "src": "6762:3:33",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "6767:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "6767:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "6758:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "6758:3:33"
                                    },
                                    "nativeSrc": "6758:11:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "6758:11:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "6771:1:33",
                                    "nodeType": "YulLiteral",
                                    "src": "6771:1:33",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "6754:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "6754:3:33"
                                },
                                "nativeSrc": "6754:19:33",
                                "nodeType": "YulFunctionCall",
                                "src": "6754:19:33"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "6742:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "6742:3:33"
                            },
                            "nativeSrc": "6742:32:33",
                            "nodeType": "YulFunctionCall",
                            "src": "6742:32:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "6715:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "6715:6:33"
                        },
                        "nativeSrc": "6715:60:33",
                        "nodeType": "YulFunctionCall",
                        "src": "6715:60:33"
                      },
                      "nativeSrc": "6715:60:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "6715:60:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "6795:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "6795:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "6806:2:33",
                                "nodeType": "YulLiteral",
                                "src": "6806:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "6791:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "6791:3:33"
                            },
                            "nativeSrc": "6791:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "6791:18:33"
                          },
                          {
                            "name": "value2",
                            "nativeSrc": "6811:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "6811:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "6784:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "6784:6:33"
                        },
                        "nativeSrc": "6784:34:33",
                        "nodeType": "YulFunctionCall",
                        "src": "6784:34:33"
                      },
                      "nativeSrc": "6784:34:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "6784:34:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "6838:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "6838:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "6849:2:33",
                                "nodeType": "YulLiteral",
                                "src": "6849:2:33",
                                "type": "",
                                "value": "96"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "6834:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "6834:3:33"
                            },
                            "nativeSrc": "6834:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "6834:18:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value3",
                                "nativeSrc": "6858:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "6858:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "6866:4:33",
                                "nodeType": "YulLiteral",
                                "src": "6866:4:33",
                                "type": "",
                                "value": "0xff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "6854:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "6854:3:33"
                            },
                            "nativeSrc": "6854:17:33",
                            "nodeType": "YulFunctionCall",
                            "src": "6854:17:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "6827:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "6827:6:33"
                        },
                        "nativeSrc": "6827:45:33",
                        "nodeType": "YulFunctionCall",
                        "src": "6827:45:33"
                      },
                      "nativeSrc": "6827:45:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "6827:45:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "6892:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "6892:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "6903:3:33",
                                "nodeType": "YulLiteral",
                                "src": "6903:3:33",
                                "type": "",
                                "value": "128"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "6888:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "6888:3:33"
                            },
                            "nativeSrc": "6888:19:33",
                            "nodeType": "YulFunctionCall",
                            "src": "6888:19:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value4",
                                "nativeSrc": "6913:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "6913:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "6921:4:33",
                                "nodeType": "YulLiteral",
                                "src": "6921:4:33",
                                "type": "",
                                "value": "0xff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "6909:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "6909:3:33"
                            },
                            "nativeSrc": "6909:17:33",
                            "nodeType": "YulFunctionCall",
                            "src": "6909:17:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "6881:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "6881:6:33"
                        },
                        "nativeSrc": "6881:46:33",
                        "nodeType": "YulFunctionCall",
                        "src": "6881:46:33"
                      },
                      "nativeSrc": "6881:46:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "6881:46:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "value5",
                            "nativeSrc": "6963:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "6963:6:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "6975:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "6975:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "6986:3:33",
                                "nodeType": "YulLiteral",
                                "src": "6986:3:33",
                                "type": "",
                                "value": "160"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "6971:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "6971:3:33"
                            },
                            "nativeSrc": "6971:19:33",
                            "nodeType": "YulFunctionCall",
                            "src": "6971:19:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_encode_enum_DuelStatus",
                          "nativeSrc": "6936:26:33",
                          "nodeType": "YulIdentifier",
                          "src": "6936:26:33"
                        },
                        "nativeSrc": "6936:55:33",
                        "nodeType": "YulFunctionCall",
                        "src": "6936:55:33"
                      },
                      "nativeSrc": "6936:55:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "6936:55:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "7011:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "7011:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "7022:3:33",
                                "nodeType": "YulLiteral",
                                "src": "7022:3:33",
                                "type": "",
                                "value": "192"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "7007:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "7007:3:33"
                            },
                            "nativeSrc": "7007:19:33",
                            "nodeType": "YulFunctionCall",
                            "src": "7007:19:33"
                          },
                          {
                            "name": "value6",
                            "nativeSrc": "7028:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "7028:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "7000:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "7000:6:33"
                        },
                        "nativeSrc": "7000:35:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7000:35:33"
                      },
                      "nativeSrc": "7000:35:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "7000:35:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "7055:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "7055:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "7066:3:33",
                                "nodeType": "YulLiteral",
                                "src": "7066:3:33",
                                "type": "",
                                "value": "224"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "7051:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "7051:3:33"
                            },
                            "nativeSrc": "7051:19:33",
                            "nodeType": "YulFunctionCall",
                            "src": "7051:19:33"
                          },
                          {
                            "name": "value7",
                            "nativeSrc": "7072:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "7072:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "7044:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "7044:6:33"
                        },
                        "nativeSrc": "7044:35:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7044:35:33"
                      },
                      "nativeSrc": "7044:35:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "7044:35:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_address_t_address_t_uint256_t_uint8_t_uint8_t_enum$_DuelStatus_$3670_t_uint256_t_bytes32__to_t_address_t_address_t_uint256_t_uint8_t_uint8_t_uint8_t_uint256_t_bytes32__fromStack_reversed",
                "nativeSrc": "6307:778:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "6522:9:33",
                    "nodeType": "YulTypedName",
                    "src": "6522:9:33",
                    "type": ""
                  },
                  {
                    "name": "value7",
                    "nativeSrc": "6533:6:33",
                    "nodeType": "YulTypedName",
                    "src": "6533:6:33",
                    "type": ""
                  },
                  {
                    "name": "value6",
                    "nativeSrc": "6541:6:33",
                    "nodeType": "YulTypedName",
                    "src": "6541:6:33",
                    "type": ""
                  },
                  {
                    "name": "value5",
                    "nativeSrc": "6549:6:33",
                    "nodeType": "YulTypedName",
                    "src": "6549:6:33",
                    "type": ""
                  },
                  {
                    "name": "value4",
                    "nativeSrc": "6557:6:33",
                    "nodeType": "YulTypedName",
                    "src": "6557:6:33",
                    "type": ""
                  },
                  {
                    "name": "value3",
                    "nativeSrc": "6565:6:33",
                    "nodeType": "YulTypedName",
                    "src": "6565:6:33",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "6573:6:33",
                    "nodeType": "YulTypedName",
                    "src": "6573:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "6581:6:33",
                    "nodeType": "YulTypedName",
                    "src": "6581:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "6589:6:33",
                    "nodeType": "YulTypedName",
                    "src": "6589:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "6600:4:33",
                    "nodeType": "YulTypedName",
                    "src": "6600:4:33",
                    "type": ""
                  }
                ],
                "src": "6307:778:33"
              },
              {
                "body": {
                  "nativeSrc": "7211:297:33",
                  "nodeType": "YulBlock",
                  "src": "7211:297:33",
                  "statements": [
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "7228:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "7228:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "7239:2:33",
                            "nodeType": "YulLiteral",
                            "src": "7239:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "7221:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "7221:6:33"
                        },
                        "nativeSrc": "7221:21:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7221:21:33"
                      },
                      "nativeSrc": "7221:21:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "7221:21:33"
                    },
                    {
                      "nativeSrc": "7251:27:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "7251:27:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "value0",
                            "nativeSrc": "7271:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "7271:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "7265:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "7265:5:33"
                        },
                        "nativeSrc": "7265:13:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7265:13:33"
                      },
                      "variables": [
                        {
                          "name": "length",
                          "nativeSrc": "7255:6:33",
                          "nodeType": "YulTypedName",
                          "src": "7255:6:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "7298:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "7298:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "7309:2:33",
                                "nodeType": "YulLiteral",
                                "src": "7309:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "7294:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "7294:3:33"
                            },
                            "nativeSrc": "7294:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "7294:18:33"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "7314:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "7314:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "7287:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "7287:6:33"
                        },
                        "nativeSrc": "7287:34:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7287:34:33"
                      },
                      "nativeSrc": "7287:34:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "7287:34:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "7340:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "7340:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "7351:2:33",
                                "nodeType": "YulLiteral",
                                "src": "7351:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "7336:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "7336:3:33"
                            },
                            "nativeSrc": "7336:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "7336:18:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "7360:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "7360:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "7368:2:33",
                                "nodeType": "YulLiteral",
                                "src": "7368:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "7356:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "7356:3:33"
                            },
                            "nativeSrc": "7356:15:33",
                            "nodeType": "YulFunctionCall",
                            "src": "7356:15:33"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "7373:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "7373:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mcopy",
                          "nativeSrc": "7330:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "7330:5:33"
                        },
                        "nativeSrc": "7330:50:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7330:50:33"
                      },
                      "nativeSrc": "7330:50:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "7330:50:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "name": "headStart",
                                    "nativeSrc": "7404:9:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "7404:9:33"
                                  },
                                  {
                                    "name": "length",
                                    "nativeSrc": "7415:6:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "7415:6:33"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "7400:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "7400:3:33"
                                },
                                "nativeSrc": "7400:22:33",
                                "nodeType": "YulFunctionCall",
                                "src": "7400:22:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "7424:2:33",
                                "nodeType": "YulLiteral",
                                "src": "7424:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "7396:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "7396:3:33"
                            },
                            "nativeSrc": "7396:31:33",
                            "nodeType": "YulFunctionCall",
                            "src": "7396:31:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "7429:1:33",
                            "nodeType": "YulLiteral",
                            "src": "7429:1:33",
                            "type": "",
                            "value": "0"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "7389:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "7389:6:33"
                        },
                        "nativeSrc": "7389:42:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7389:42:33"
                      },
                      "nativeSrc": "7389:42:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "7389:42:33"
                    },
                    {
                      "nativeSrc": "7440:62:33",
                      "nodeType": "YulAssignment",
                      "src": "7440:62:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "7456:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "7456:9:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "name": "length",
                                        "nativeSrc": "7475:6:33",
                                        "nodeType": "YulIdentifier",
                                        "src": "7475:6:33"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "7483:2:33",
                                        "nodeType": "YulLiteral",
                                        "src": "7483:2:33",
                                        "type": "",
                                        "value": "31"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "add",
                                      "nativeSrc": "7471:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "7471:3:33"
                                    },
                                    "nativeSrc": "7471:15:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "7471:15:33"
                                  },
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "7492:2:33",
                                        "nodeType": "YulLiteral",
                                        "src": "7492:2:33",
                                        "type": "",
                                        "value": "31"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "not",
                                      "nativeSrc": "7488:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "7488:3:33"
                                    },
                                    "nativeSrc": "7488:7:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "7488:7:33"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "7467:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "7467:3:33"
                                },
                                "nativeSrc": "7467:29:33",
                                "nodeType": "YulFunctionCall",
                                "src": "7467:29:33"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "7452:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "7452:3:33"
                            },
                            "nativeSrc": "7452:45:33",
                            "nodeType": "YulFunctionCall",
                            "src": "7452:45:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "7499:2:33",
                            "nodeType": "YulLiteral",
                            "src": "7499:2:33",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "7448:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "7448:3:33"
                        },
                        "nativeSrc": "7448:54:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7448:54:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "7440:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "7440:4:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_string_memory_ptr__to_t_string_memory_ptr__fromStack_reversed",
                "nativeSrc": "7090:418:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "7180:9:33",
                    "nodeType": "YulTypedName",
                    "src": "7180:9:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "7191:6:33",
                    "nodeType": "YulTypedName",
                    "src": "7191:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "7202:4:33",
                    "nodeType": "YulTypedName",
                    "src": "7202:4:33",
                    "type": ""
                  }
                ],
                "src": "7090:418:33"
              },
              {
                "body": {
                  "nativeSrc": "7581:175:33",
                  "nodeType": "YulBlock",
                  "src": "7581:175:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "7627:16:33",
                        "nodeType": "YulBlock",
                        "src": "7627:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "7636:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "7636:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "7639:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "7639:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "7629:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "7629:6:33"
                              },
                              "nativeSrc": "7629:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "7629:12:33"
                            },
                            "nativeSrc": "7629:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "7629:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "7602:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "7602:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "7611:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "7611:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "7598:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "7598:3:33"
                            },
                            "nativeSrc": "7598:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "7598:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "7623:2:33",
                            "nodeType": "YulLiteral",
                            "src": "7623:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "7594:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "7594:3:33"
                        },
                        "nativeSrc": "7594:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7594:32:33"
                      },
                      "nativeSrc": "7591:52:33",
                      "nodeType": "YulIf",
                      "src": "7591:52:33"
                    },
                    {
                      "nativeSrc": "7652:36:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "7652:36:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "7678:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "7678:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "7665:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "7665:12:33"
                        },
                        "nativeSrc": "7665:23:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7665:23:33"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "7656:5:33",
                          "nodeType": "YulTypedName",
                          "src": "7656:5:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "value",
                            "nativeSrc": "7720:5:33",
                            "nodeType": "YulIdentifier",
                            "src": "7720:5:33"
                          }
                        ],
                        "functionName": {
                          "name": "validator_revert_uint8",
                          "nativeSrc": "7697:22:33",
                          "nodeType": "YulIdentifier",
                          "src": "7697:22:33"
                        },
                        "nativeSrc": "7697:29:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7697:29:33"
                      },
                      "nativeSrc": "7697:29:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "7697:29:33"
                    },
                    {
                      "nativeSrc": "7735:15:33",
                      "nodeType": "YulAssignment",
                      "src": "7735:15:33",
                      "value": {
                        "name": "value",
                        "nativeSrc": "7745:5:33",
                        "nodeType": "YulIdentifier",
                        "src": "7745:5:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "7735:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "7735:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_uint8",
                "nativeSrc": "7513:243:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "7547:9:33",
                    "nodeType": "YulTypedName",
                    "src": "7547:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "7558:7:33",
                    "nodeType": "YulTypedName",
                    "src": "7558:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "7570:6:33",
                    "nodeType": "YulTypedName",
                    "src": "7570:6:33",
                    "type": ""
                  }
                ],
                "src": "7513:243:33"
              },
              {
                "body": {
                  "nativeSrc": "7910:191:33",
                  "nodeType": "YulBlock",
                  "src": "7910:191:33",
                  "statements": [
                    {
                      "nativeSrc": "7920:26:33",
                      "nodeType": "YulAssignment",
                      "src": "7920:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "7932:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "7932:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "7943:2:33",
                            "nodeType": "YulLiteral",
                            "src": "7943:2:33",
                            "type": "",
                            "value": "96"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "7928:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "7928:3:33"
                        },
                        "nativeSrc": "7928:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7928:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "7920:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "7920:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "7962:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "7962:9:33"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "7973:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "7973:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "7955:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "7955:6:33"
                        },
                        "nativeSrc": "7955:25:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7955:25:33"
                      },
                      "nativeSrc": "7955:25:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "7955:25:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "8000:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "8000:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "8011:2:33",
                                "nodeType": "YulLiteral",
                                "src": "8011:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "7996:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "7996:3:33"
                            },
                            "nativeSrc": "7996:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "7996:18:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value1",
                                "nativeSrc": "8020:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "8020:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "8028:6:33",
                                "nodeType": "YulLiteral",
                                "src": "8028:6:33",
                                "type": "",
                                "value": "0xffff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "8016:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "8016:3:33"
                            },
                            "nativeSrc": "8016:19:33",
                            "nodeType": "YulFunctionCall",
                            "src": "8016:19:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "7989:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "7989:6:33"
                        },
                        "nativeSrc": "7989:47:33",
                        "nodeType": "YulFunctionCall",
                        "src": "7989:47:33"
                      },
                      "nativeSrc": "7989:47:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "7989:47:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "8056:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "8056:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "8067:2:33",
                                "nodeType": "YulLiteral",
                                "src": "8067:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "8052:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "8052:3:33"
                            },
                            "nativeSrc": "8052:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "8052:18:33"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "name": "value2",
                                    "nativeSrc": "8086:6:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "8086:6:33"
                                  }
                                ],
                                "functionName": {
                                  "name": "iszero",
                                  "nativeSrc": "8079:6:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "8079:6:33"
                                },
                                "nativeSrc": "8079:14:33",
                                "nodeType": "YulFunctionCall",
                                "src": "8079:14:33"
                              }
                            ],
                            "functionName": {
                              "name": "iszero",
                              "nativeSrc": "8072:6:33",
                              "nodeType": "YulIdentifier",
                              "src": "8072:6:33"
                            },
                            "nativeSrc": "8072:22:33",
                            "nodeType": "YulFunctionCall",
                            "src": "8072:22:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "8045:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "8045:6:33"
                        },
                        "nativeSrc": "8045:50:33",
                        "nodeType": "YulFunctionCall",
                        "src": "8045:50:33"
                      },
                      "nativeSrc": "8045:50:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "8045:50:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint256_t_uint16_t_bool__to_t_uint256_t_uint16_t_bool__fromStack_reversed",
                "nativeSrc": "7761:340:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "7863:9:33",
                    "nodeType": "YulTypedName",
                    "src": "7863:9:33",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "7874:6:33",
                    "nodeType": "YulTypedName",
                    "src": "7874:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "7882:6:33",
                    "nodeType": "YulTypedName",
                    "src": "7882:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "7890:6:33",
                    "nodeType": "YulTypedName",
                    "src": "7890:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "7901:4:33",
                    "nodeType": "YulTypedName",
                    "src": "7901:4:33",
                    "type": ""
                  }
                ],
                "src": "7761:340:33"
              },
              {
                "body": {
                  "nativeSrc": "8205:89:33",
                  "nodeType": "YulBlock",
                  "src": "8205:89:33",
                  "statements": [
                    {
                      "nativeSrc": "8215:26:33",
                      "nodeType": "YulAssignment",
                      "src": "8215:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "8227:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "8227:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "8238:2:33",
                            "nodeType": "YulLiteral",
                            "src": "8238:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "8223:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "8223:3:33"
                        },
                        "nativeSrc": "8223:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "8223:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "8215:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "8215:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "8257:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "8257:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "8272:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "8272:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "8280:6:33",
                                "nodeType": "YulLiteral",
                                "src": "8280:6:33",
                                "type": "",
                                "value": "0xffff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "8268:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "8268:3:33"
                            },
                            "nativeSrc": "8268:19:33",
                            "nodeType": "YulFunctionCall",
                            "src": "8268:19:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "8250:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "8250:6:33"
                        },
                        "nativeSrc": "8250:38:33",
                        "nodeType": "YulFunctionCall",
                        "src": "8250:38:33"
                      },
                      "nativeSrc": "8250:38:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "8250:38:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint16__to_t_uint16__fromStack_reversed",
                "nativeSrc": "8106:188:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "8174:9:33",
                    "nodeType": "YulTypedName",
                    "src": "8174:9:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "8185:6:33",
                    "nodeType": "YulTypedName",
                    "src": "8185:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "8196:4:33",
                    "nodeType": "YulTypedName",
                    "src": "8196:4:33",
                    "type": ""
                  }
                ],
                "src": "8106:188:33"
              },
              {
                "body": {
                  "nativeSrc": "8456:188:33",
                  "nodeType": "YulBlock",
                  "src": "8456:188:33",
                  "statements": [
                    {
                      "nativeSrc": "8466:26:33",
                      "nodeType": "YulAssignment",
                      "src": "8466:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "8478:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "8478:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "8489:2:33",
                            "nodeType": "YulLiteral",
                            "src": "8489:2:33",
                            "type": "",
                            "value": "96"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "8474:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "8474:3:33"
                        },
                        "nativeSrc": "8474:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "8474:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "8466:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "8466:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "8508:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "8508:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "8523:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "8523:6:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "8539:3:33",
                                        "nodeType": "YulLiteral",
                                        "src": "8539:3:33",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "8544:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "8544:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "8535:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "8535:3:33"
                                    },
                                    "nativeSrc": "8535:11:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "8535:11:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "8548:1:33",
                                    "nodeType": "YulLiteral",
                                    "src": "8548:1:33",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "8531:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "8531:3:33"
                                },
                                "nativeSrc": "8531:19:33",
                                "nodeType": "YulFunctionCall",
                                "src": "8531:19:33"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "8519:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "8519:3:33"
                            },
                            "nativeSrc": "8519:32:33",
                            "nodeType": "YulFunctionCall",
                            "src": "8519:32:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "8501:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "8501:6:33"
                        },
                        "nativeSrc": "8501:51:33",
                        "nodeType": "YulFunctionCall",
                        "src": "8501:51:33"
                      },
                      "nativeSrc": "8501:51:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "8501:51:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "8572:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "8572:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "8583:2:33",
                                "nodeType": "YulLiteral",
                                "src": "8583:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "8568:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "8568:3:33"
                            },
                            "nativeSrc": "8568:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "8568:18:33"
                          },
                          {
                            "name": "value1",
                            "nativeSrc": "8588:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "8588:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "8561:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "8561:6:33"
                        },
                        "nativeSrc": "8561:34:33",
                        "nodeType": "YulFunctionCall",
                        "src": "8561:34:33"
                      },
                      "nativeSrc": "8561:34:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "8561:34:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "8615:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "8615:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "8626:2:33",
                                "nodeType": "YulLiteral",
                                "src": "8626:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "8611:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "8611:3:33"
                            },
                            "nativeSrc": "8611:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "8611:18:33"
                          },
                          {
                            "name": "value2",
                            "nativeSrc": "8631:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "8631:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "8604:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "8604:6:33"
                        },
                        "nativeSrc": "8604:34:33",
                        "nodeType": "YulFunctionCall",
                        "src": "8604:34:33"
                      },
                      "nativeSrc": "8604:34:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "8604:34:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_address_t_uint256_t_uint256__to_t_address_t_uint256_t_uint256__fromStack_reversed",
                "nativeSrc": "8299:345:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "8409:9:33",
                    "nodeType": "YulTypedName",
                    "src": "8409:9:33",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "8420:6:33",
                    "nodeType": "YulTypedName",
                    "src": "8420:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "8428:6:33",
                    "nodeType": "YulTypedName",
                    "src": "8428:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "8436:6:33",
                    "nodeType": "YulTypedName",
                    "src": "8436:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "8447:4:33",
                    "nodeType": "YulTypedName",
                    "src": "8447:4:33",
                    "type": ""
                  }
                ],
                "src": "8299:345:33"
              },
              {
                "body": {
                  "nativeSrc": "8681:95:33",
                  "nodeType": "YulBlock",
                  "src": "8681:95:33",
                  "statements": [
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "8698:1:33",
                            "nodeType": "YulLiteral",
                            "src": "8698:1:33",
                            "type": "",
                            "value": "0"
                          },
                          {
                            "arguments": [
                              {
                                "kind": "number",
                                "nativeSrc": "8705:3:33",
                                "nodeType": "YulLiteral",
                                "src": "8705:3:33",
                                "type": "",
                                "value": "224"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "8710:10:33",
                                "nodeType": "YulLiteral",
                                "src": "8710:10:33",
                                "type": "",
                                "value": "0x4e487b71"
                              }
                            ],
                            "functionName": {
                              "name": "shl",
                              "nativeSrc": "8701:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "8701:3:33"
                            },
                            "nativeSrc": "8701:20:33",
                            "nodeType": "YulFunctionCall",
                            "src": "8701:20:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "8691:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "8691:6:33"
                        },
                        "nativeSrc": "8691:31:33",
                        "nodeType": "YulFunctionCall",
                        "src": "8691:31:33"
                      },
                      "nativeSrc": "8691:31:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "8691:31:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "8738:1:33",
                            "nodeType": "YulLiteral",
                            "src": "8738:1:33",
                            "type": "",
                            "value": "4"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "8741:4:33",
                            "nodeType": "YulLiteral",
                            "src": "8741:4:33",
                            "type": "",
                            "value": "0x11"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "8731:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "8731:6:33"
                        },
                        "nativeSrc": "8731:15:33",
                        "nodeType": "YulFunctionCall",
                        "src": "8731:15:33"
                      },
                      "nativeSrc": "8731:15:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "8731:15:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "8762:1:33",
                            "nodeType": "YulLiteral",
                            "src": "8762:1:33",
                            "type": "",
                            "value": "0"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "8765:4:33",
                            "nodeType": "YulLiteral",
                            "src": "8765:4:33",
                            "type": "",
                            "value": "0x24"
                          }
                        ],
                        "functionName": {
                          "name": "revert",
                          "nativeSrc": "8755:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "8755:6:33"
                        },
                        "nativeSrc": "8755:15:33",
                        "nodeType": "YulFunctionCall",
                        "src": "8755:15:33"
                      },
                      "nativeSrc": "8755:15:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "8755:15:33"
                    }
                  ]
                },
                "name": "panic_error_0x11",
                "nativeSrc": "8649:127:33",
                "nodeType": "YulFunctionDefinition",
                "src": "8649:127:33"
              },
              {
                "body": {
                  "nativeSrc": "8830:79:33",
                  "nodeType": "YulBlock",
                  "src": "8830:79:33",
                  "statements": [
                    {
                      "nativeSrc": "8840:17:33",
                      "nodeType": "YulAssignment",
                      "src": "8840:17:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "8852:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "8852:1:33"
                          },
                          {
                            "name": "y",
                            "nativeSrc": "8855:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "8855:1:33"
                          }
                        ],
                        "functionName": {
                          "name": "sub",
                          "nativeSrc": "8848:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "8848:3:33"
                        },
                        "nativeSrc": "8848:9:33",
                        "nodeType": "YulFunctionCall",
                        "src": "8848:9:33"
                      },
                      "variableNames": [
                        {
                          "name": "diff",
                          "nativeSrc": "8840:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "8840:4:33"
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "8881:22:33",
                        "nodeType": "YulBlock",
                        "src": "8881:22:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [],
                              "functionName": {
                                "name": "panic_error_0x11",
                                "nativeSrc": "8883:16:33",
                                "nodeType": "YulIdentifier",
                                "src": "8883:16:33"
                              },
                              "nativeSrc": "8883:18:33",
                              "nodeType": "YulFunctionCall",
                              "src": "8883:18:33"
                            },
                            "nativeSrc": "8883:18:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "8883:18:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "diff",
                            "nativeSrc": "8872:4:33",
                            "nodeType": "YulIdentifier",
                            "src": "8872:4:33"
                          },
                          {
                            "name": "x",
                            "nativeSrc": "8878:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "8878:1:33"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "8869:2:33",
                          "nodeType": "YulIdentifier",
                          "src": "8869:2:33"
                        },
                        "nativeSrc": "8869:11:33",
                        "nodeType": "YulFunctionCall",
                        "src": "8869:11:33"
                      },
                      "nativeSrc": "8866:37:33",
                      "nodeType": "YulIf",
                      "src": "8866:37:33"
                    }
                  ]
                },
                "name": "checked_sub_t_uint256",
                "nativeSrc": "8781:128:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "x",
                    "nativeSrc": "8812:1:33",
                    "nodeType": "YulTypedName",
                    "src": "8812:1:33",
                    "type": ""
                  },
                  {
                    "name": "y",
                    "nativeSrc": "8815:1:33",
                    "nodeType": "YulTypedName",
                    "src": "8815:1:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "diff",
                    "nativeSrc": "8821:4:33",
                    "nodeType": "YulTypedName",
                    "src": "8821:4:33",
                    "type": ""
                  }
                ],
                "src": "8781:128:33"
              },
              {
                "body": {
                  "nativeSrc": "9022:101:33",
                  "nodeType": "YulBlock",
                  "src": "9022:101:33",
                  "statements": [
                    {
                      "nativeSrc": "9032:26:33",
                      "nodeType": "YulAssignment",
                      "src": "9032:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "9044:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "9044:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "9055:2:33",
                            "nodeType": "YulLiteral",
                            "src": "9055:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "9040:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "9040:3:33"
                        },
                        "nativeSrc": "9040:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "9040:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "9032:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "9032:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "9074:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "9074:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "9089:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "9089:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "9097:18:33",
                                "nodeType": "YulLiteral",
                                "src": "9097:18:33",
                                "type": "",
                                "value": "0xffffffffffffffff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "9085:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "9085:3:33"
                            },
                            "nativeSrc": "9085:31:33",
                            "nodeType": "YulFunctionCall",
                            "src": "9085:31:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "9067:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "9067:6:33"
                        },
                        "nativeSrc": "9067:50:33",
                        "nodeType": "YulFunctionCall",
                        "src": "9067:50:33"
                      },
                      "nativeSrc": "9067:50:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "9067:50:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_rational_1_by_1__to_t_uint64__fromStack_reversed",
                "nativeSrc": "8914:209:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "8991:9:33",
                    "nodeType": "YulTypedName",
                    "src": "8991:9:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "9002:6:33",
                    "nodeType": "YulTypedName",
                    "src": "9002:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "9013:4:33",
                    "nodeType": "YulTypedName",
                    "src": "9013:4:33",
                    "type": ""
                  }
                ],
                "src": "8914:209:33"
              },
              {
                "body": {
                  "nativeSrc": "9225:87:33",
                  "nodeType": "YulBlock",
                  "src": "9225:87:33",
                  "statements": [
                    {
                      "nativeSrc": "9235:26:33",
                      "nodeType": "YulAssignment",
                      "src": "9235:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "9247:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "9247:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "9258:2:33",
                            "nodeType": "YulLiteral",
                            "src": "9258:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "9243:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "9243:3:33"
                        },
                        "nativeSrc": "9243:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "9243:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "9235:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "9235:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "9277:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "9277:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "9292:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "9292:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "9300:4:33",
                                "nodeType": "YulLiteral",
                                "src": "9300:4:33",
                                "type": "",
                                "value": "0xff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "9288:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "9288:3:33"
                            },
                            "nativeSrc": "9288:17:33",
                            "nodeType": "YulFunctionCall",
                            "src": "9288:17:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "9270:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "9270:6:33"
                        },
                        "nativeSrc": "9270:36:33",
                        "nodeType": "YulFunctionCall",
                        "src": "9270:36:33"
                      },
                      "nativeSrc": "9270:36:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "9270:36:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint8__to_t_uint8__fromStack_reversed",
                "nativeSrc": "9128:184:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "9194:9:33",
                    "nodeType": "YulTypedName",
                    "src": "9194:9:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "9205:6:33",
                    "nodeType": "YulTypedName",
                    "src": "9205:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "9216:4:33",
                    "nodeType": "YulTypedName",
                    "src": "9216:4:33",
                    "type": ""
                  }
                ],
                "src": "9128:184:33"
              },
              {
                "body": {
                  "nativeSrc": "9369:116:33",
                  "nodeType": "YulBlock",
                  "src": "9369:116:33",
                  "statements": [
                    {
                      "nativeSrc": "9379:20:33",
                      "nodeType": "YulAssignment",
                      "src": "9379:20:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "9394:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "9394:1:33"
                          },
                          {
                            "name": "y",
                            "nativeSrc": "9397:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "9397:1:33"
                          }
                        ],
                        "functionName": {
                          "name": "mul",
                          "nativeSrc": "9390:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "9390:3:33"
                        },
                        "nativeSrc": "9390:9:33",
                        "nodeType": "YulFunctionCall",
                        "src": "9390:9:33"
                      },
                      "variableNames": [
                        {
                          "name": "product",
                          "nativeSrc": "9379:7:33",
                          "nodeType": "YulIdentifier",
                          "src": "9379:7:33"
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "9457:22:33",
                        "nodeType": "YulBlock",
                        "src": "9457:22:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [],
                              "functionName": {
                                "name": "panic_error_0x11",
                                "nativeSrc": "9459:16:33",
                                "nodeType": "YulIdentifier",
                                "src": "9459:16:33"
                              },
                              "nativeSrc": "9459:18:33",
                              "nodeType": "YulFunctionCall",
                              "src": "9459:18:33"
                            },
                            "nativeSrc": "9459:18:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "9459:18:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "name": "x",
                                    "nativeSrc": "9428:1:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "9428:1:33"
                                  }
                                ],
                                "functionName": {
                                  "name": "iszero",
                                  "nativeSrc": "9421:6:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "9421:6:33"
                                },
                                "nativeSrc": "9421:9:33",
                                "nodeType": "YulFunctionCall",
                                "src": "9421:9:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "y",
                                    "nativeSrc": "9435:1:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "9435:1:33"
                                  },
                                  {
                                    "arguments": [
                                      {
                                        "name": "product",
                                        "nativeSrc": "9442:7:33",
                                        "nodeType": "YulIdentifier",
                                        "src": "9442:7:33"
                                      },
                                      {
                                        "name": "x",
                                        "nativeSrc": "9451:1:33",
                                        "nodeType": "YulIdentifier",
                                        "src": "9451:1:33"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "div",
                                      "nativeSrc": "9438:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "9438:3:33"
                                    },
                                    "nativeSrc": "9438:15:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "9438:15:33"
                                  }
                                ],
                                "functionName": {
                                  "name": "eq",
                                  "nativeSrc": "9432:2:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "9432:2:33"
                                },
                                "nativeSrc": "9432:22:33",
                                "nodeType": "YulFunctionCall",
                                "src": "9432:22:33"
                              }
                            ],
                            "functionName": {
                              "name": "or",
                              "nativeSrc": "9418:2:33",
                              "nodeType": "YulIdentifier",
                              "src": "9418:2:33"
                            },
                            "nativeSrc": "9418:37:33",
                            "nodeType": "YulFunctionCall",
                            "src": "9418:37:33"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "9411:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "9411:6:33"
                        },
                        "nativeSrc": "9411:45:33",
                        "nodeType": "YulFunctionCall",
                        "src": "9411:45:33"
                      },
                      "nativeSrc": "9408:71:33",
                      "nodeType": "YulIf",
                      "src": "9408:71:33"
                    }
                  ]
                },
                "name": "checked_mul_t_uint256",
                "nativeSrc": "9317:168:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "x",
                    "nativeSrc": "9348:1:33",
                    "nodeType": "YulTypedName",
                    "src": "9348:1:33",
                    "type": ""
                  },
                  {
                    "name": "y",
                    "nativeSrc": "9351:1:33",
                    "nodeType": "YulTypedName",
                    "src": "9351:1:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "product",
                    "nativeSrc": "9357:7:33",
                    "nodeType": "YulTypedName",
                    "src": "9357:7:33",
                    "type": ""
                  }
                ],
                "src": "9317:168:33"
              },
              {
                "body": {
                  "nativeSrc": "9538:77:33",
                  "nodeType": "YulBlock",
                  "src": "9538:77:33",
                  "statements": [
                    {
                      "nativeSrc": "9548:16:33",
                      "nodeType": "YulAssignment",
                      "src": "9548:16:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "9559:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "9559:1:33"
                          },
                          {
                            "name": "y",
                            "nativeSrc": "9562:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "9562:1:33"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "9555:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "9555:3:33"
                        },
                        "nativeSrc": "9555:9:33",
                        "nodeType": "YulFunctionCall",
                        "src": "9555:9:33"
                      },
                      "variableNames": [
                        {
                          "name": "sum",
                          "nativeSrc": "9548:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "9548:3:33"
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "9587:22:33",
                        "nodeType": "YulBlock",
                        "src": "9587:22:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [],
                              "functionName": {
                                "name": "panic_error_0x11",
                                "nativeSrc": "9589:16:33",
                                "nodeType": "YulIdentifier",
                                "src": "9589:16:33"
                              },
                              "nativeSrc": "9589:18:33",
                              "nodeType": "YulFunctionCall",
                              "src": "9589:18:33"
                            },
                            "nativeSrc": "9589:18:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "9589:18:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "9579:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "9579:1:33"
                          },
                          {
                            "name": "sum",
                            "nativeSrc": "9582:3:33",
                            "nodeType": "YulIdentifier",
                            "src": "9582:3:33"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "9576:2:33",
                          "nodeType": "YulIdentifier",
                          "src": "9576:2:33"
                        },
                        "nativeSrc": "9576:10:33",
                        "nodeType": "YulFunctionCall",
                        "src": "9576:10:33"
                      },
                      "nativeSrc": "9573:36:33",
                      "nodeType": "YulIf",
                      "src": "9573:36:33"
                    }
                  ]
                },
                "name": "checked_add_t_uint256",
                "nativeSrc": "9490:125:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "x",
                    "nativeSrc": "9521:1:33",
                    "nodeType": "YulTypedName",
                    "src": "9521:1:33",
                    "type": ""
                  },
                  {
                    "name": "y",
                    "nativeSrc": "9524:1:33",
                    "nodeType": "YulTypedName",
                    "src": "9524:1:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "sum",
                    "nativeSrc": "9530:3:33",
                    "nodeType": "YulTypedName",
                    "src": "9530:3:33",
                    "type": ""
                  }
                ],
                "src": "9490:125:33"
              },
              {
                "body": {
                  "nativeSrc": "9769:184:33",
                  "nodeType": "YulBlock",
                  "src": "9769:184:33",
                  "statements": [
                    {
                      "nativeSrc": "9779:26:33",
                      "nodeType": "YulAssignment",
                      "src": "9779:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "9791:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "9791:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "9802:2:33",
                            "nodeType": "YulLiteral",
                            "src": "9802:2:33",
                            "type": "",
                            "value": "96"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "9787:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "9787:3:33"
                        },
                        "nativeSrc": "9787:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "9787:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "9779:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "9779:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "9821:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "9821:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "9836:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "9836:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "9844:4:33",
                                "nodeType": "YulLiteral",
                                "src": "9844:4:33",
                                "type": "",
                                "value": "0xff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "9832:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "9832:3:33"
                            },
                            "nativeSrc": "9832:17:33",
                            "nodeType": "YulFunctionCall",
                            "src": "9832:17:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "9814:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "9814:6:33"
                        },
                        "nativeSrc": "9814:36:33",
                        "nodeType": "YulFunctionCall",
                        "src": "9814:36:33"
                      },
                      "nativeSrc": "9814:36:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "9814:36:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "9870:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "9870:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "9881:2:33",
                                "nodeType": "YulLiteral",
                                "src": "9881:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "9866:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "9866:3:33"
                            },
                            "nativeSrc": "9866:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "9866:18:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value1",
                                "nativeSrc": "9890:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "9890:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "9898:4:33",
                                "nodeType": "YulLiteral",
                                "src": "9898:4:33",
                                "type": "",
                                "value": "0xff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "9886:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "9886:3:33"
                            },
                            "nativeSrc": "9886:17:33",
                            "nodeType": "YulFunctionCall",
                            "src": "9886:17:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "9859:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "9859:6:33"
                        },
                        "nativeSrc": "9859:45:33",
                        "nodeType": "YulFunctionCall",
                        "src": "9859:45:33"
                      },
                      "nativeSrc": "9859:45:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "9859:45:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "9924:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "9924:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "9935:2:33",
                                "nodeType": "YulLiteral",
                                "src": "9935:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "9920:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "9920:3:33"
                            },
                            "nativeSrc": "9920:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "9920:18:33"
                          },
                          {
                            "name": "value2",
                            "nativeSrc": "9940:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "9940:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "9913:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "9913:6:33"
                        },
                        "nativeSrc": "9913:34:33",
                        "nodeType": "YulFunctionCall",
                        "src": "9913:34:33"
                      },
                      "nativeSrc": "9913:34:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "9913:34:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint8_t_uint8_t_uint256__to_t_uint8_t_uint8_t_uint256__fromStack_reversed",
                "nativeSrc": "9620:333:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "9722:9:33",
                    "nodeType": "YulTypedName",
                    "src": "9722:9:33",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "9733:6:33",
                    "nodeType": "YulTypedName",
                    "src": "9733:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "9741:6:33",
                    "nodeType": "YulTypedName",
                    "src": "9741:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "9749:6:33",
                    "nodeType": "YulTypedName",
                    "src": "9749:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "9760:4:33",
                    "nodeType": "YulTypedName",
                    "src": "9760:4:33",
                    "type": ""
                  }
                ],
                "src": "9620:333:33"
              },
              {
                "body": {
                  "nativeSrc": "10087:171:33",
                  "nodeType": "YulBlock",
                  "src": "10087:171:33",
                  "statements": [
                    {
                      "nativeSrc": "10097:26:33",
                      "nodeType": "YulAssignment",
                      "src": "10097:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "10109:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "10109:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "10120:2:33",
                            "nodeType": "YulLiteral",
                            "src": "10120:2:33",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "10105:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "10105:3:33"
                        },
                        "nativeSrc": "10105:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "10105:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "10097:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "10097:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "10139:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "10139:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "10154:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "10154:6:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "10170:3:33",
                                        "nodeType": "YulLiteral",
                                        "src": "10170:3:33",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "10175:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "10175:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "10166:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "10166:3:33"
                                    },
                                    "nativeSrc": "10166:11:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "10166:11:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "10179:1:33",
                                    "nodeType": "YulLiteral",
                                    "src": "10179:1:33",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "10162:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "10162:3:33"
                                },
                                "nativeSrc": "10162:19:33",
                                "nodeType": "YulFunctionCall",
                                "src": "10162:19:33"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "10150:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "10150:3:33"
                            },
                            "nativeSrc": "10150:32:33",
                            "nodeType": "YulFunctionCall",
                            "src": "10150:32:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "10132:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "10132:6:33"
                        },
                        "nativeSrc": "10132:51:33",
                        "nodeType": "YulFunctionCall",
                        "src": "10132:51:33"
                      },
                      "nativeSrc": "10132:51:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "10132:51:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "10203:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "10203:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "10214:2:33",
                                "nodeType": "YulLiteral",
                                "src": "10214:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "10199:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "10199:3:33"
                            },
                            "nativeSrc": "10199:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "10199:18:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value1",
                                "nativeSrc": "10223:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "10223:6:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "10239:3:33",
                                        "nodeType": "YulLiteral",
                                        "src": "10239:3:33",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "10244:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "10244:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "10235:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "10235:3:33"
                                    },
                                    "nativeSrc": "10235:11:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "10235:11:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "10248:1:33",
                                    "nodeType": "YulLiteral",
                                    "src": "10248:1:33",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "10231:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "10231:3:33"
                                },
                                "nativeSrc": "10231:19:33",
                                "nodeType": "YulFunctionCall",
                                "src": "10231:19:33"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "10219:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "10219:3:33"
                            },
                            "nativeSrc": "10219:32:33",
                            "nodeType": "YulFunctionCall",
                            "src": "10219:32:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "10192:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "10192:6:33"
                        },
                        "nativeSrc": "10192:60:33",
                        "nodeType": "YulFunctionCall",
                        "src": "10192:60:33"
                      },
                      "nativeSrc": "10192:60:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "10192:60:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_address_t_address__to_t_address_t_address__fromStack_reversed",
                "nativeSrc": "9958:300:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "10048:9:33",
                    "nodeType": "YulTypedName",
                    "src": "10048:9:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "10059:6:33",
                    "nodeType": "YulTypedName",
                    "src": "10059:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "10067:6:33",
                    "nodeType": "YulTypedName",
                    "src": "10067:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "10078:4:33",
                    "nodeType": "YulTypedName",
                    "src": "10078:4:33",
                    "type": ""
                  }
                ],
                "src": "9958:300:33"
              },
              {
                "body": {
                  "nativeSrc": "10388:145:33",
                  "nodeType": "YulBlock",
                  "src": "10388:145:33",
                  "statements": [
                    {
                      "nativeSrc": "10398:26:33",
                      "nodeType": "YulAssignment",
                      "src": "10398:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "10410:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "10410:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "10421:2:33",
                            "nodeType": "YulLiteral",
                            "src": "10421:2:33",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "10406:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "10406:3:33"
                        },
                        "nativeSrc": "10406:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "10406:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "10398:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "10398:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "10440:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "10440:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "10455:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "10455:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "10463:6:33",
                                "nodeType": "YulLiteral",
                                "src": "10463:6:33",
                                "type": "",
                                "value": "0xffff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "10451:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "10451:3:33"
                            },
                            "nativeSrc": "10451:19:33",
                            "nodeType": "YulFunctionCall",
                            "src": "10451:19:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "10433:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "10433:6:33"
                        },
                        "nativeSrc": "10433:38:33",
                        "nodeType": "YulFunctionCall",
                        "src": "10433:38:33"
                      },
                      "nativeSrc": "10433:38:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "10433:38:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "10491:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "10491:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "10502:2:33",
                                "nodeType": "YulLiteral",
                                "src": "10502:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "10487:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "10487:3:33"
                            },
                            "nativeSrc": "10487:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "10487:18:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value1",
                                "nativeSrc": "10511:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "10511:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "10519:6:33",
                                "nodeType": "YulLiteral",
                                "src": "10519:6:33",
                                "type": "",
                                "value": "0xffff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "10507:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "10507:3:33"
                            },
                            "nativeSrc": "10507:19:33",
                            "nodeType": "YulFunctionCall",
                            "src": "10507:19:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "10480:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "10480:6:33"
                        },
                        "nativeSrc": "10480:47:33",
                        "nodeType": "YulFunctionCall",
                        "src": "10480:47:33"
                      },
                      "nativeSrc": "10480:47:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "10480:47:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint16_t_uint16__to_t_uint16_t_uint16__fromStack_reversed",
                "nativeSrc": "10263:270:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "10349:9:33",
                    "nodeType": "YulTypedName",
                    "src": "10349:9:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "10360:6:33",
                    "nodeType": "YulTypedName",
                    "src": "10360:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "10368:6:33",
                    "nodeType": "YulTypedName",
                    "src": "10368:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "10379:4:33",
                    "nodeType": "YulTypedName",
                    "src": "10379:4:33",
                    "type": ""
                  }
                ],
                "src": "10263:270:33"
              },
              {
                "body": {
                  "nativeSrc": "10680:139:33",
                  "nodeType": "YulBlock",
                  "src": "10680:139:33",
                  "statements": [
                    {
                      "nativeSrc": "10690:26:33",
                      "nodeType": "YulAssignment",
                      "src": "10690:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "10702:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "10702:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "10713:2:33",
                            "nodeType": "YulLiteral",
                            "src": "10713:2:33",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "10698:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "10698:3:33"
                        },
                        "nativeSrc": "10698:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "10698:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "10690:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "10690:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "10732:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "10732:9:33"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "10743:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "10743:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "10725:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "10725:6:33"
                        },
                        "nativeSrc": "10725:25:33",
                        "nodeType": "YulFunctionCall",
                        "src": "10725:25:33"
                      },
                      "nativeSrc": "10725:25:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "10725:25:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "value1",
                            "nativeSrc": "10786:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "10786:6:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "10798:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "10798:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "10809:2:33",
                                "nodeType": "YulLiteral",
                                "src": "10809:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "10794:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "10794:3:33"
                            },
                            "nativeSrc": "10794:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "10794:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "abi_encode_enum_DuelStatus",
                          "nativeSrc": "10759:26:33",
                          "nodeType": "YulIdentifier",
                          "src": "10759:26:33"
                        },
                        "nativeSrc": "10759:54:33",
                        "nodeType": "YulFunctionCall",
                        "src": "10759:54:33"
                      },
                      "nativeSrc": "10759:54:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "10759:54:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint256_t_enum$_DuelStatus_$3670__to_t_uint256_t_uint8__fromStack_reversed",
                "nativeSrc": "10538:281:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "10641:9:33",
                    "nodeType": "YulTypedName",
                    "src": "10641:9:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "10652:6:33",
                    "nodeType": "YulTypedName",
                    "src": "10652:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "10660:6:33",
                    "nodeType": "YulTypedName",
                    "src": "10660:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "10671:4:33",
                    "nodeType": "YulTypedName",
                    "src": "10671:4:33",
                    "type": ""
                  }
                ],
                "src": "10538:281:33"
              },
              {
                "body": {
                  "nativeSrc": "10953:145:33",
                  "nodeType": "YulBlock",
                  "src": "10953:145:33",
                  "statements": [
                    {
                      "nativeSrc": "10963:26:33",
                      "nodeType": "YulAssignment",
                      "src": "10963:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "10975:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "10975:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "10986:2:33",
                            "nodeType": "YulLiteral",
                            "src": "10986:2:33",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "10971:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "10971:3:33"
                        },
                        "nativeSrc": "10971:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "10971:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "10963:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "10963:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "11005:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "11005:9:33"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "11016:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "11016:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "10998:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "10998:6:33"
                        },
                        "nativeSrc": "10998:25:33",
                        "nodeType": "YulFunctionCall",
                        "src": "10998:25:33"
                      },
                      "nativeSrc": "10998:25:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "10998:25:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "11043:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "11043:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "11054:2:33",
                                "nodeType": "YulLiteral",
                                "src": "11054:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "11039:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "11039:3:33"
                            },
                            "nativeSrc": "11039:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "11039:18:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value1",
                                "nativeSrc": "11063:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "11063:6:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "11079:3:33",
                                        "nodeType": "YulLiteral",
                                        "src": "11079:3:33",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "11084:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "11084:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "11075:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "11075:3:33"
                                    },
                                    "nativeSrc": "11075:11:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "11075:11:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "11088:1:33",
                                    "nodeType": "YulLiteral",
                                    "src": "11088:1:33",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "11071:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "11071:3:33"
                                },
                                "nativeSrc": "11071:19:33",
                                "nodeType": "YulFunctionCall",
                                "src": "11071:19:33"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "11059:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "11059:3:33"
                            },
                            "nativeSrc": "11059:32:33",
                            "nodeType": "YulFunctionCall",
                            "src": "11059:32:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "11032:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "11032:6:33"
                        },
                        "nativeSrc": "11032:60:33",
                        "nodeType": "YulFunctionCall",
                        "src": "11032:60:33"
                      },
                      "nativeSrc": "11032:60:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "11032:60:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint256_t_address__to_t_uint256_t_address__fromStack_reversed",
                "nativeSrc": "10824:274:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "10914:9:33",
                    "nodeType": "YulTypedName",
                    "src": "10914:9:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "10925:6:33",
                    "nodeType": "YulTypedName",
                    "src": "10925:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "10933:6:33",
                    "nodeType": "YulTypedName",
                    "src": "10933:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "10944:4:33",
                    "nodeType": "YulTypedName",
                    "src": "10944:4:33",
                    "type": ""
                  }
                ],
                "src": "10824:274:33"
              },
              {
                "body": {
                  "nativeSrc": "11260:162:33",
                  "nodeType": "YulBlock",
                  "src": "11260:162:33",
                  "statements": [
                    {
                      "nativeSrc": "11270:26:33",
                      "nodeType": "YulAssignment",
                      "src": "11270:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "11282:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "11282:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "11293:2:33",
                            "nodeType": "YulLiteral",
                            "src": "11293:2:33",
                            "type": "",
                            "value": "96"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "11278:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "11278:3:33"
                        },
                        "nativeSrc": "11278:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "11278:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "11270:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "11270:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "11312:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "11312:9:33"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "11323:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "11323:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "11305:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "11305:6:33"
                        },
                        "nativeSrc": "11305:25:33",
                        "nodeType": "YulFunctionCall",
                        "src": "11305:25:33"
                      },
                      "nativeSrc": "11305:25:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "11305:25:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "11350:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "11350:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "11361:2:33",
                                "nodeType": "YulLiteral",
                                "src": "11361:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "11346:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "11346:3:33"
                            },
                            "nativeSrc": "11346:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "11346:18:33"
                          },
                          {
                            "name": "value1",
                            "nativeSrc": "11366:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "11366:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "11339:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "11339:6:33"
                        },
                        "nativeSrc": "11339:34:33",
                        "nodeType": "YulFunctionCall",
                        "src": "11339:34:33"
                      },
                      "nativeSrc": "11339:34:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "11339:34:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "11393:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "11393:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "11404:2:33",
                                "nodeType": "YulLiteral",
                                "src": "11404:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "11389:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "11389:3:33"
                            },
                            "nativeSrc": "11389:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "11389:18:33"
                          },
                          {
                            "name": "value2",
                            "nativeSrc": "11409:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "11409:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "11382:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "11382:6:33"
                        },
                        "nativeSrc": "11382:34:33",
                        "nodeType": "YulFunctionCall",
                        "src": "11382:34:33"
                      },
                      "nativeSrc": "11382:34:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "11382:34:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint256_t_uint256_t_uint256__to_t_uint256_t_uint256_t_uint256__fromStack_reversed",
                "nativeSrc": "11103:319:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "11213:9:33",
                    "nodeType": "YulTypedName",
                    "src": "11213:9:33",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "11224:6:33",
                    "nodeType": "YulTypedName",
                    "src": "11224:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "11232:6:33",
                    "nodeType": "YulTypedName",
                    "src": "11232:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "11240:6:33",
                    "nodeType": "YulTypedName",
                    "src": "11240:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "11251:4:33",
                    "nodeType": "YulTypedName",
                    "src": "11251:4:33",
                    "type": ""
                  }
                ],
                "src": "11103:319:33"
              },
              {
                "body": {
                  "nativeSrc": "11584:188:33",
                  "nodeType": "YulBlock",
                  "src": "11584:188:33",
                  "statements": [
                    {
                      "nativeSrc": "11594:26:33",
                      "nodeType": "YulAssignment",
                      "src": "11594:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "11606:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "11606:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "11617:2:33",
                            "nodeType": "YulLiteral",
                            "src": "11617:2:33",
                            "type": "",
                            "value": "96"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "11602:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "11602:3:33"
                        },
                        "nativeSrc": "11602:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "11602:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "11594:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "11594:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "11636:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "11636:9:33"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "11647:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "11647:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "11629:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "11629:6:33"
                        },
                        "nativeSrc": "11629:25:33",
                        "nodeType": "YulFunctionCall",
                        "src": "11629:25:33"
                      },
                      "nativeSrc": "11629:25:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "11629:25:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "11674:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "11674:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "11685:2:33",
                                "nodeType": "YulLiteral",
                                "src": "11685:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "11670:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "11670:3:33"
                            },
                            "nativeSrc": "11670:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "11670:18:33"
                          },
                          {
                            "name": "value1",
                            "nativeSrc": "11690:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "11690:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "11663:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "11663:6:33"
                        },
                        "nativeSrc": "11663:34:33",
                        "nodeType": "YulFunctionCall",
                        "src": "11663:34:33"
                      },
                      "nativeSrc": "11663:34:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "11663:34:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "11717:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "11717:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "11728:2:33",
                                "nodeType": "YulLiteral",
                                "src": "11728:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "11713:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "11713:3:33"
                            },
                            "nativeSrc": "11713:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "11713:18:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value2",
                                "nativeSrc": "11737:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "11737:6:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "11753:3:33",
                                        "nodeType": "YulLiteral",
                                        "src": "11753:3:33",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "11758:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "11758:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "11749:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "11749:3:33"
                                    },
                                    "nativeSrc": "11749:11:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "11749:11:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "11762:1:33",
                                    "nodeType": "YulLiteral",
                                    "src": "11762:1:33",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "11745:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "11745:3:33"
                                },
                                "nativeSrc": "11745:19:33",
                                "nodeType": "YulFunctionCall",
                                "src": "11745:19:33"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "11733:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "11733:3:33"
                            },
                            "nativeSrc": "11733:32:33",
                            "nodeType": "YulFunctionCall",
                            "src": "11733:32:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "11706:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "11706:6:33"
                        },
                        "nativeSrc": "11706:60:33",
                        "nodeType": "YulFunctionCall",
                        "src": "11706:60:33"
                      },
                      "nativeSrc": "11706:60:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "11706:60:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint256_t_uint256_t_address__to_t_uint256_t_uint256_t_address__fromStack_reversed",
                "nativeSrc": "11427:345:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "11537:9:33",
                    "nodeType": "YulTypedName",
                    "src": "11537:9:33",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "11548:6:33",
                    "nodeType": "YulTypedName",
                    "src": "11548:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "11556:6:33",
                    "nodeType": "YulTypedName",
                    "src": "11556:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "11564:6:33",
                    "nodeType": "YulTypedName",
                    "src": "11564:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "11575:4:33",
                    "nodeType": "YulTypedName",
                    "src": "11575:4:33",
                    "type": ""
                  }
                ],
                "src": "11427:345:33"
              },
              {
                "body": {
                  "nativeSrc": "11914:164:33",
                  "nodeType": "YulBlock",
                  "src": "11914:164:33",
                  "statements": [
                    {
                      "nativeSrc": "11924:27:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "11924:27:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "value0",
                            "nativeSrc": "11944:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "11944:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "11938:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "11938:5:33"
                        },
                        "nativeSrc": "11938:13:33",
                        "nodeType": "YulFunctionCall",
                        "src": "11938:13:33"
                      },
                      "variables": [
                        {
                          "name": "length",
                          "nativeSrc": "11928:6:33",
                          "nodeType": "YulTypedName",
                          "src": "11928:6:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "pos",
                            "nativeSrc": "11966:3:33",
                            "nodeType": "YulIdentifier",
                            "src": "11966:3:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "11975:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "11975:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "11983:4:33",
                                "nodeType": "YulLiteral",
                                "src": "11983:4:33",
                                "type": "",
                                "value": "0x20"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "11971:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "11971:3:33"
                            },
                            "nativeSrc": "11971:17:33",
                            "nodeType": "YulFunctionCall",
                            "src": "11971:17:33"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "11990:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "11990:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mcopy",
                          "nativeSrc": "11960:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "11960:5:33"
                        },
                        "nativeSrc": "11960:37:33",
                        "nodeType": "YulFunctionCall",
                        "src": "11960:37:33"
                      },
                      "nativeSrc": "11960:37:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "11960:37:33"
                    },
                    {
                      "nativeSrc": "12006:26:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "12006:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "pos",
                            "nativeSrc": "12020:3:33",
                            "nodeType": "YulIdentifier",
                            "src": "12020:3:33"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "12025:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "12025:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "12016:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "12016:3:33"
                        },
                        "nativeSrc": "12016:16:33",
                        "nodeType": "YulFunctionCall",
                        "src": "12016:16:33"
                      },
                      "variables": [
                        {
                          "name": "_1",
                          "nativeSrc": "12010:2:33",
                          "nodeType": "YulTypedName",
                          "src": "12010:2:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "_1",
                            "nativeSrc": "12048:2:33",
                            "nodeType": "YulIdentifier",
                            "src": "12048:2:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "12052:1:33",
                            "nodeType": "YulLiteral",
                            "src": "12052:1:33",
                            "type": "",
                            "value": "0"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "12041:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "12041:6:33"
                        },
                        "nativeSrc": "12041:13:33",
                        "nodeType": "YulFunctionCall",
                        "src": "12041:13:33"
                      },
                      "nativeSrc": "12041:13:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "12041:13:33"
                    },
                    {
                      "nativeSrc": "12063:9:33",
                      "nodeType": "YulAssignment",
                      "src": "12063:9:33",
                      "value": {
                        "name": "_1",
                        "nativeSrc": "12070:2:33",
                        "nodeType": "YulIdentifier",
                        "src": "12070:2:33"
                      },
                      "variableNames": [
                        {
                          "name": "end",
                          "nativeSrc": "12063:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "12063:3:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_encode_tuple_packed_t_bytes_memory_ptr__to_t_bytes_memory_ptr__nonPadded_inplace_fromStack_reversed",
                "nativeSrc": "11777:301:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "pos",
                    "nativeSrc": "11890:3:33",
                    "nodeType": "YulTypedName",
                    "src": "11890:3:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "11895:6:33",
                    "nodeType": "YulTypedName",
                    "src": "11895:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "end",
                    "nativeSrc": "11906:3:33",
                    "nodeType": "YulTypedName",
                    "src": "11906:3:33",
                    "type": ""
                  }
                ],
                "src": "11777:301:33"
              },
              {
                "body": {
                  "nativeSrc": "12257:168:33",
                  "nodeType": "YulBlock",
                  "src": "12257:168:33",
                  "statements": [
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "12274:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "12274:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "12285:2:33",
                            "nodeType": "YulLiteral",
                            "src": "12285:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "12267:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "12267:6:33"
                        },
                        "nativeSrc": "12267:21:33",
                        "nodeType": "YulFunctionCall",
                        "src": "12267:21:33"
                      },
                      "nativeSrc": "12267:21:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "12267:21:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "12308:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "12308:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "12319:2:33",
                                "nodeType": "YulLiteral",
                                "src": "12319:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "12304:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "12304:3:33"
                            },
                            "nativeSrc": "12304:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "12304:18:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "12324:2:33",
                            "nodeType": "YulLiteral",
                            "src": "12324:2:33",
                            "type": "",
                            "value": "18"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "12297:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "12297:6:33"
                        },
                        "nativeSrc": "12297:30:33",
                        "nodeType": "YulFunctionCall",
                        "src": "12297:30:33"
                      },
                      "nativeSrc": "12297:30:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "12297:30:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "12347:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "12347:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "12358:2:33",
                                "nodeType": "YulLiteral",
                                "src": "12358:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "12343:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "12343:3:33"
                            },
                            "nativeSrc": "12343:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "12343:18:33"
                          },
                          {
                            "hexValue": "5652462072657175657374206661696c6564",
                            "kind": "string",
                            "nativeSrc": "12363:20:33",
                            "nodeType": "YulLiteral",
                            "src": "12363:20:33",
                            "type": "",
                            "value": "VRF request failed"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "12336:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "12336:6:33"
                        },
                        "nativeSrc": "12336:48:33",
                        "nodeType": "YulFunctionCall",
                        "src": "12336:48:33"
                      },
                      "nativeSrc": "12336:48:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "12336:48:33"
                    },
                    {
                      "nativeSrc": "12393:26:33",
                      "nodeType": "YulAssignment",
                      "src": "12393:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "12405:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "12405:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "12416:2:33",
                            "nodeType": "YulLiteral",
                            "src": "12416:2:33",
                            "type": "",
                            "value": "96"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "12401:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "12401:3:33"
                        },
                        "nativeSrc": "12401:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "12401:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "12393:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "12393:4:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_stringliteral_531c9bb003a78c03b07a4a334c4346046e83d36e577853685efff7df5675b131__to_t_string_memory_ptr__fromStack_reversed",
                "nativeSrc": "12083:342:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "12234:9:33",
                    "nodeType": "YulTypedName",
                    "src": "12234:9:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "12248:4:33",
                    "nodeType": "YulTypedName",
                    "src": "12248:4:33",
                    "type": ""
                  }
                ],
                "src": "12083:342:33"
              },
              {
                "body": {
                  "nativeSrc": "12511:103:33",
                  "nodeType": "YulBlock",
                  "src": "12511:103:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "12557:16:33",
                        "nodeType": "YulBlock",
                        "src": "12557:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "12566:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "12566:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "12569:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "12569:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "12559:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "12559:6:33"
                              },
                              "nativeSrc": "12559:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "12559:12:33"
                            },
                            "nativeSrc": "12559:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "12559:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "12532:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "12532:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "12541:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "12541:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "12528:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "12528:3:33"
                            },
                            "nativeSrc": "12528:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "12528:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "12553:2:33",
                            "nodeType": "YulLiteral",
                            "src": "12553:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "12524:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "12524:3:33"
                        },
                        "nativeSrc": "12524:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "12524:32:33"
                      },
                      "nativeSrc": "12521:52:33",
                      "nodeType": "YulIf",
                      "src": "12521:52:33"
                    },
                    {
                      "nativeSrc": "12582:26:33",
                      "nodeType": "YulAssignment",
                      "src": "12582:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "12598:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "12598:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "12592:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "12592:5:33"
                        },
                        "nativeSrc": "12592:16:33",
                        "nodeType": "YulFunctionCall",
                        "src": "12592:16:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "12582:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "12582:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_bytes32_fromMemory",
                "nativeSrc": "12430:184:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "12477:9:33",
                    "nodeType": "YulTypedName",
                    "src": "12477:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "12488:7:33",
                    "nodeType": "YulTypedName",
                    "src": "12488:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "12500:6:33",
                    "nodeType": "YulTypedName",
                    "src": "12500:6:33",
                    "type": ""
                  }
                ],
                "src": "12430:184:33"
              },
              {
                "body": {
                  "nativeSrc": "12744:130:33",
                  "nodeType": "YulBlock",
                  "src": "12744:130:33",
                  "statements": [
                    {
                      "nativeSrc": "12754:26:33",
                      "nodeType": "YulAssignment",
                      "src": "12754:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "12766:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "12766:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "12777:2:33",
                            "nodeType": "YulLiteral",
                            "src": "12777:2:33",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "12762:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "12762:3:33"
                        },
                        "nativeSrc": "12762:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "12762:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "12754:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "12754:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "12796:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "12796:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "12811:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "12811:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "12819:4:33",
                                "nodeType": "YulLiteral",
                                "src": "12819:4:33",
                                "type": "",
                                "value": "0xff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "12807:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "12807:3:33"
                            },
                            "nativeSrc": "12807:17:33",
                            "nodeType": "YulFunctionCall",
                            "src": "12807:17:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "12789:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "12789:6:33"
                        },
                        "nativeSrc": "12789:36:33",
                        "nodeType": "YulFunctionCall",
                        "src": "12789:36:33"
                      },
                      "nativeSrc": "12789:36:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "12789:36:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "12845:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "12845:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "12856:2:33",
                                "nodeType": "YulLiteral",
                                "src": "12856:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "12841:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "12841:3:33"
                            },
                            "nativeSrc": "12841:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "12841:18:33"
                          },
                          {
                            "name": "value1",
                            "nativeSrc": "12861:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "12861:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "12834:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "12834:6:33"
                        },
                        "nativeSrc": "12834:34:33",
                        "nodeType": "YulFunctionCall",
                        "src": "12834:34:33"
                      },
                      "nativeSrc": "12834:34:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "12834:34:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint8_t_uint256__to_t_uint8_t_uint256__fromStack_reversed",
                "nativeSrc": "12619:255:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "12705:9:33",
                    "nodeType": "YulTypedName",
                    "src": "12705:9:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "12716:6:33",
                    "nodeType": "YulTypedName",
                    "src": "12716:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "12724:6:33",
                    "nodeType": "YulTypedName",
                    "src": "12724:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "12735:4:33",
                    "nodeType": "YulTypedName",
                    "src": "12735:4:33",
                    "type": ""
                  }
                ],
                "src": "12619:255:33"
              },
              {
                "body": {
                  "nativeSrc": "12958:168:33",
                  "nodeType": "YulBlock",
                  "src": "12958:168:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "13004:16:33",
                        "nodeType": "YulBlock",
                        "src": "13004:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "13013:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "13013:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "13016:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "13016:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "13006:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "13006:6:33"
                              },
                              "nativeSrc": "13006:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "13006:12:33"
                            },
                            "nativeSrc": "13006:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "13006:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "12979:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "12979:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "12988:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "12988:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "12975:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "12975:3:33"
                            },
                            "nativeSrc": "12975:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "12975:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "13000:2:33",
                            "nodeType": "YulLiteral",
                            "src": "13000:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "12971:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "12971:3:33"
                        },
                        "nativeSrc": "12971:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "12971:32:33"
                      },
                      "nativeSrc": "12968:52:33",
                      "nodeType": "YulIf",
                      "src": "12968:52:33"
                    },
                    {
                      "nativeSrc": "13029:29:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "13029:29:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "13048:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "13048:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "13042:5:33",
                          "nodeType": "YulIdentifier",
                          "src": "13042:5:33"
                        },
                        "nativeSrc": "13042:16:33",
                        "nodeType": "YulFunctionCall",
                        "src": "13042:16:33"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "13033:5:33",
                          "nodeType": "YulTypedName",
                          "src": "13033:5:33",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "value",
                            "nativeSrc": "13090:5:33",
                            "nodeType": "YulIdentifier",
                            "src": "13090:5:33"
                          }
                        ],
                        "functionName": {
                          "name": "validator_revert_uint8",
                          "nativeSrc": "13067:22:33",
                          "nodeType": "YulIdentifier",
                          "src": "13067:22:33"
                        },
                        "nativeSrc": "13067:29:33",
                        "nodeType": "YulFunctionCall",
                        "src": "13067:29:33"
                      },
                      "nativeSrc": "13067:29:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "13067:29:33"
                    },
                    {
                      "nativeSrc": "13105:15:33",
                      "nodeType": "YulAssignment",
                      "src": "13105:15:33",
                      "value": {
                        "name": "value",
                        "nativeSrc": "13115:5:33",
                        "nodeType": "YulIdentifier",
                        "src": "13115:5:33"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "13105:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "13105:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_uint8_fromMemory",
                "nativeSrc": "12879:247:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "12924:9:33",
                    "nodeType": "YulTypedName",
                    "src": "12924:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "12935:7:33",
                    "nodeType": "YulTypedName",
                    "src": "12935:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "12947:6:33",
                    "nodeType": "YulTypedName",
                    "src": "12947:6:33",
                    "type": ""
                  }
                ],
                "src": "12879:247:33"
              },
              {
                "body": {
                  "nativeSrc": "13177:171:33",
                  "nodeType": "YulBlock",
                  "src": "13177:171:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "13208:111:33",
                        "nodeType": "YulBlock",
                        "src": "13208:111:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "13229:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "13229:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "arguments": [
                                    {
                                      "kind": "number",
                                      "nativeSrc": "13236:3:33",
                                      "nodeType": "YulLiteral",
                                      "src": "13236:3:33",
                                      "type": "",
                                      "value": "224"
                                    },
                                    {
                                      "kind": "number",
                                      "nativeSrc": "13241:10:33",
                                      "nodeType": "YulLiteral",
                                      "src": "13241:10:33",
                                      "type": "",
                                      "value": "0x4e487b71"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "shl",
                                    "nativeSrc": "13232:3:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "13232:3:33"
                                  },
                                  "nativeSrc": "13232:20:33",
                                  "nodeType": "YulFunctionCall",
                                  "src": "13232:20:33"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "13222:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "13222:6:33"
                              },
                              "nativeSrc": "13222:31:33",
                              "nodeType": "YulFunctionCall",
                              "src": "13222:31:33"
                            },
                            "nativeSrc": "13222:31:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "13222:31:33"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "13273:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "13273:1:33",
                                  "type": "",
                                  "value": "4"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "13276:4:33",
                                  "nodeType": "YulLiteral",
                                  "src": "13276:4:33",
                                  "type": "",
                                  "value": "0x12"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "13266:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "13266:6:33"
                              },
                              "nativeSrc": "13266:15:33",
                              "nodeType": "YulFunctionCall",
                              "src": "13266:15:33"
                            },
                            "nativeSrc": "13266:15:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "13266:15:33"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "13301:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "13301:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "13304:4:33",
                                  "nodeType": "YulLiteral",
                                  "src": "13304:4:33",
                                  "type": "",
                                  "value": "0x24"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "13294:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "13294:6:33"
                              },
                              "nativeSrc": "13294:15:33",
                              "nodeType": "YulFunctionCall",
                              "src": "13294:15:33"
                            },
                            "nativeSrc": "13294:15:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "13294:15:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "y",
                            "nativeSrc": "13197:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "13197:1:33"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "13190:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "13190:6:33"
                        },
                        "nativeSrc": "13190:9:33",
                        "nodeType": "YulFunctionCall",
                        "src": "13190:9:33"
                      },
                      "nativeSrc": "13187:132:33",
                      "nodeType": "YulIf",
                      "src": "13187:132:33"
                    },
                    {
                      "nativeSrc": "13328:14:33",
                      "nodeType": "YulAssignment",
                      "src": "13328:14:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "13337:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "13337:1:33"
                          },
                          {
                            "name": "y",
                            "nativeSrc": "13340:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "13340:1:33"
                          }
                        ],
                        "functionName": {
                          "name": "div",
                          "nativeSrc": "13333:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "13333:3:33"
                        },
                        "nativeSrc": "13333:9:33",
                        "nodeType": "YulFunctionCall",
                        "src": "13333:9:33"
                      },
                      "variableNames": [
                        {
                          "name": "r",
                          "nativeSrc": "13328:1:33",
                          "nodeType": "YulIdentifier",
                          "src": "13328:1:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "checked_div_t_uint256",
                "nativeSrc": "13131:217:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "x",
                    "nativeSrc": "13162:1:33",
                    "nodeType": "YulTypedName",
                    "src": "13162:1:33",
                    "type": ""
                  },
                  {
                    "name": "y",
                    "nativeSrc": "13165:1:33",
                    "nodeType": "YulTypedName",
                    "src": "13165:1:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "r",
                    "nativeSrc": "13171:1:33",
                    "nodeType": "YulTypedName",
                    "src": "13171:1:33",
                    "type": ""
                  }
                ],
                "src": "13131:217:33"
              },
              {
                "body": {
                  "nativeSrc": "13534:217:33",
                  "nodeType": "YulBlock",
                  "src": "13534:217:33",
                  "statements": [
                    {
                      "nativeSrc": "13544:27:33",
                      "nodeType": "YulAssignment",
                      "src": "13544:27:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "13556:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "13556:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "13567:3:33",
                            "nodeType": "YulLiteral",
                            "src": "13567:3:33",
                            "type": "",
                            "value": "128"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "13552:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "13552:3:33"
                        },
                        "nativeSrc": "13552:19:33",
                        "nodeType": "YulFunctionCall",
                        "src": "13552:19:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "13544:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "13544:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "13587:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "13587:9:33"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "13598:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "13598:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "13580:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "13580:6:33"
                        },
                        "nativeSrc": "13580:25:33",
                        "nodeType": "YulFunctionCall",
                        "src": "13580:25:33"
                      },
                      "nativeSrc": "13580:25:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "13580:25:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "13625:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "13625:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "13636:2:33",
                                "nodeType": "YulLiteral",
                                "src": "13636:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "13621:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "13621:3:33"
                            },
                            "nativeSrc": "13621:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "13621:18:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value1",
                                "nativeSrc": "13645:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "13645:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "13653:4:33",
                                "nodeType": "YulLiteral",
                                "src": "13653:4:33",
                                "type": "",
                                "value": "0xff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "13641:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "13641:3:33"
                            },
                            "nativeSrc": "13641:17:33",
                            "nodeType": "YulFunctionCall",
                            "src": "13641:17:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "13614:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "13614:6:33"
                        },
                        "nativeSrc": "13614:45:33",
                        "nodeType": "YulFunctionCall",
                        "src": "13614:45:33"
                      },
                      "nativeSrc": "13614:45:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "13614:45:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "13679:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "13679:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "13690:2:33",
                                "nodeType": "YulLiteral",
                                "src": "13690:2:33",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "13675:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "13675:3:33"
                            },
                            "nativeSrc": "13675:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "13675:18:33"
                          },
                          {
                            "name": "value2",
                            "nativeSrc": "13695:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "13695:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "13668:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "13668:6:33"
                        },
                        "nativeSrc": "13668:34:33",
                        "nodeType": "YulFunctionCall",
                        "src": "13668:34:33"
                      },
                      "nativeSrc": "13668:34:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "13668:34:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "13722:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "13722:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "13733:2:33",
                                "nodeType": "YulLiteral",
                                "src": "13733:2:33",
                                "type": "",
                                "value": "96"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "13718:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "13718:3:33"
                            },
                            "nativeSrc": "13718:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "13718:18:33"
                          },
                          {
                            "name": "value3",
                            "nativeSrc": "13738:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "13738:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "13711:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "13711:6:33"
                        },
                        "nativeSrc": "13711:34:33",
                        "nodeType": "YulFunctionCall",
                        "src": "13711:34:33"
                      },
                      "nativeSrc": "13711:34:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "13711:34:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint256_t_uint8_t_uint256_t_uint256__to_t_uint256_t_uint8_t_uint256_t_uint256__fromStack_reversed",
                "nativeSrc": "13353:398:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "13479:9:33",
                    "nodeType": "YulTypedName",
                    "src": "13479:9:33",
                    "type": ""
                  },
                  {
                    "name": "value3",
                    "nativeSrc": "13490:6:33",
                    "nodeType": "YulTypedName",
                    "src": "13490:6:33",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "13498:6:33",
                    "nodeType": "YulTypedName",
                    "src": "13498:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "13506:6:33",
                    "nodeType": "YulTypedName",
                    "src": "13506:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "13514:6:33",
                    "nodeType": "YulTypedName",
                    "src": "13514:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "13525:4:33",
                    "nodeType": "YulTypedName",
                    "src": "13525:4:33",
                    "type": ""
                  }
                ],
                "src": "13353:398:33"
              },
              {
                "body": {
                  "nativeSrc": "13885:145:33",
                  "nodeType": "YulBlock",
                  "src": "13885:145:33",
                  "statements": [
                    {
                      "nativeSrc": "13895:26:33",
                      "nodeType": "YulAssignment",
                      "src": "13895:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "13907:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "13907:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "13918:2:33",
                            "nodeType": "YulLiteral",
                            "src": "13918:2:33",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "13903:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "13903:3:33"
                        },
                        "nativeSrc": "13903:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "13903:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "13895:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "13895:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "13937:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "13937:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "13952:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "13952:6:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "13968:3:33",
                                        "nodeType": "YulLiteral",
                                        "src": "13968:3:33",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "13973:1:33",
                                        "nodeType": "YulLiteral",
                                        "src": "13973:1:33",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "13964:3:33",
                                      "nodeType": "YulIdentifier",
                                      "src": "13964:3:33"
                                    },
                                    "nativeSrc": "13964:11:33",
                                    "nodeType": "YulFunctionCall",
                                    "src": "13964:11:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "13977:1:33",
                                    "nodeType": "YulLiteral",
                                    "src": "13977:1:33",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "13960:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "13960:3:33"
                                },
                                "nativeSrc": "13960:19:33",
                                "nodeType": "YulFunctionCall",
                                "src": "13960:19:33"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "13948:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "13948:3:33"
                            },
                            "nativeSrc": "13948:32:33",
                            "nodeType": "YulFunctionCall",
                            "src": "13948:32:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "13930:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "13930:6:33"
                        },
                        "nativeSrc": "13930:51:33",
                        "nodeType": "YulFunctionCall",
                        "src": "13930:51:33"
                      },
                      "nativeSrc": "13930:51:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "13930:51:33"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "14001:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "14001:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "14012:2:33",
                                "nodeType": "YulLiteral",
                                "src": "14012:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "13997:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "13997:3:33"
                            },
                            "nativeSrc": "13997:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "13997:18:33"
                          },
                          {
                            "name": "value1",
                            "nativeSrc": "14017:6:33",
                            "nodeType": "YulIdentifier",
                            "src": "14017:6:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "13990:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "13990:6:33"
                        },
                        "nativeSrc": "13990:34:33",
                        "nodeType": "YulFunctionCall",
                        "src": "13990:34:33"
                      },
                      "nativeSrc": "13990:34:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "13990:34:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_address_t_bytes32__to_t_address_t_bytes32__fromStack_reversed",
                "nativeSrc": "13756:274:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "13846:9:33",
                    "nodeType": "YulTypedName",
                    "src": "13846:9:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "13857:6:33",
                    "nodeType": "YulTypedName",
                    "src": "13857:6:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "13865:6:33",
                    "nodeType": "YulTypedName",
                    "src": "13865:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "13876:4:33",
                    "nodeType": "YulTypedName",
                    "src": "13876:4:33",
                    "type": ""
                  }
                ],
                "src": "13756:274:33"
              }
            ]
          },
          "contents": "{\n    { }\n    function abi_decode_tuple_t_bytes4(headStart, dataEnd) -> value0\n    {\n        if slt(sub(dataEnd, headStart), 32) { revert(0, 0) }\n        let value := calldataload(headStart)\n        if iszero(eq(value, and(value, shl(224, 0xffffffff)))) { revert(0, 0) }\n        value0 := value\n    }\n    function abi_encode_tuple_t_bool__to_t_bool__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, iszero(iszero(value0)))\n    }\n    function abi_encode_tuple_t_address__to_t_address__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n    }\n    function abi_encode_tuple_t_uint256__to_t_uint256__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, value0)\n    }\n    function abi_decode_tuple_t_bytes32(headStart, dataEnd) -> value0\n    {\n        if slt(sub(dataEnd, headStart), 32) { revert(0, 0) }\n        let value := 0\n        value := calldataload(headStart)\n        value0 := value\n    }\n    function abi_encode_tuple_t_bytes32__to_t_bytes32__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, value0)\n    }\n    function abi_decode_address(offset) -> value\n    {\n        value := calldataload(offset)\n        if iszero(eq(value, and(value, sub(shl(160, 1), 1)))) { revert(0, 0) }\n    }\n    function abi_decode_tuple_t_address(headStart, dataEnd) -> value0\n    {\n        if slt(sub(dataEnd, headStart), 32) { revert(0, 0) }\n        value0 := abi_decode_address(headStart)\n    }\n    function abi_decode_tuple_t_uint256(headStart, dataEnd) -> value0\n    {\n        if slt(sub(dataEnd, headStart), 32) { revert(0, 0) }\n        let value := 0\n        value := calldataload(headStart)\n        value0 := value\n    }\n    function abi_decode_tuple_t_bytes32t_address(headStart, dataEnd) -> value0, value1\n    {\n        if slt(sub(dataEnd, headStart), 64) { revert(0, 0) }\n        let value := 0\n        value := calldataload(headStart)\n        value0 := value\n        value1 := abi_decode_address(add(headStart, 32))\n    }\n    function abi_decode_tuple_t_addresst_addresst_addresst_addresst_addresst_addresst_address(headStart, dataEnd) -> value0, value1, value2, value3, value4, value5, value6\n    {\n        if slt(sub(dataEnd, headStart), 224) { revert(0, 0) }\n        value0 := abi_decode_address(headStart)\n        value1 := abi_decode_address(add(headStart, 32))\n        value2 := abi_decode_address(add(headStart, 64))\n        value3 := abi_decode_address(add(headStart, 96))\n        value4 := abi_decode_address(add(headStart, 128))\n        value5 := abi_decode_address(add(headStart, 160))\n        value6 := abi_decode_address(add(headStart, 192))\n    }\n    function abi_encode_tuple_t_contract$_IERC20_$2284__to_t_address__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n    }\n    function validator_revert_uint8(value)\n    {\n        if iszero(eq(value, and(value, 0xff))) { revert(0, 0) }\n    }\n    function abi_decode_tuple_t_addresst_addresst_uint8t_uint8(headStart, dataEnd) -> value0, value1, value2, value3\n    {\n        if slt(sub(dataEnd, headStart), 128) { revert(0, 0) }\n        value0 := abi_decode_address(headStart)\n        value1 := abi_decode_address(add(headStart, 32))\n        let value := calldataload(add(headStart, 64))\n        validator_revert_uint8(value)\n        value2 := value\n        let value_1 := calldataload(add(headStart, 96))\n        validator_revert_uint8(value_1)\n        value3 := value_1\n    }\n    function panic_error_0x41()\n    {\n        mstore(0, shl(224, 0x4e487b71))\n        mstore(4, 0x41)\n        revert(0, 0x24)\n    }\n    function abi_decode_tuple_t_addresst_bytes_memory_ptr(headStart, dataEnd) -> value0, value1\n    {\n        if slt(sub(dataEnd, headStart), 64) { revert(0, 0) }\n        value0 := abi_decode_address(headStart)\n        let offset := calldataload(add(headStart, 32))\n        if gt(offset, 0xffffffffffffffff) { revert(0, 0) }\n        let _1 := add(headStart, offset)\n        if iszero(slt(add(_1, 0x1f), dataEnd)) { revert(0, 0) }\n        let length := calldataload(_1)\n        if gt(length, 0xffffffffffffffff) { panic_error_0x41() }\n        let memPtr := mload(64)\n        let newFreePtr := add(memPtr, and(add(and(add(length, 0x1f), not(31)), 63), not(31)))\n        if or(gt(newFreePtr, 0xffffffffffffffff), lt(newFreePtr, memPtr)) { panic_error_0x41() }\n        mstore(64, newFreePtr)\n        mstore(memPtr, length)\n        if gt(add(add(_1, length), 32), dataEnd) { revert(0, 0) }\n        calldatacopy(add(memPtr, 32), add(_1, 32), length)\n        mstore(add(add(memPtr, length), 32), 0)\n        value1 := memPtr\n    }\n    function abi_decode_tuple_t_bytes32t_uint256(headStart, dataEnd) -> value0, value1\n    {\n        if slt(sub(dataEnd, headStart), 64) { revert(0, 0) }\n        let value := 0\n        value := calldataload(headStart)\n        value0 := value\n        let value_1 := 0\n        value_1 := calldataload(add(headStart, 32))\n        value1 := value_1\n    }\n    function abi_decode_tuple_t_uint8t_uint256t_uint16t_bool(headStart, dataEnd) -> value0, value1, value2, value3\n    {\n        if slt(sub(dataEnd, headStart), 128) { revert(0, 0) }\n        let value := calldataload(headStart)\n        validator_revert_uint8(value)\n        value0 := value\n        let value_1 := 0\n        value_1 := calldataload(add(headStart, 32))\n        value1 := value_1\n        let value_2 := calldataload(add(headStart, 64))\n        if iszero(eq(value_2, and(value_2, 0xffff))) { revert(0, 0) }\n        value2 := value_2\n        let value_3 := calldataload(add(headStart, 96))\n        if iszero(eq(value_3, iszero(iszero(value_3)))) { revert(0, 0) }\n        value3 := value_3\n    }\n    function panic_error_0x21()\n    {\n        mstore(0, shl(224, 0x4e487b71))\n        mstore(4, 0x21)\n        revert(0, 0x24)\n    }\n    function abi_encode_enum_DuelStatus(value, pos)\n    {\n        if iszero(lt(value, 4))\n        {\n            mstore(0, shl(224, 0x4e487b71))\n            mstore(4, 0x21)\n            revert(0, 0x24)\n        }\n        mstore(pos, value)\n    }\n    function abi_encode_tuple_t_address_t_address_t_uint256_t_uint8_t_uint8_t_enum$_DuelStatus_$3670_t_uint256_t_bytes32__to_t_address_t_address_t_uint256_t_uint8_t_uint8_t_uint8_t_uint256_t_bytes32__fromStack_reversed(headStart, value7, value6, value5, value4, value3, value2, value1, value0) -> tail\n    {\n        tail := add(headStart, 256)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n        mstore(add(headStart, 32), and(value1, sub(shl(160, 1), 1)))\n        mstore(add(headStart, 64), value2)\n        mstore(add(headStart, 96), and(value3, 0xff))\n        mstore(add(headStart, 128), and(value4, 0xff))\n        abi_encode_enum_DuelStatus(value5, add(headStart, 160))\n        mstore(add(headStart, 192), value6)\n        mstore(add(headStart, 224), value7)\n    }\n    function abi_encode_tuple_t_string_memory_ptr__to_t_string_memory_ptr__fromStack_reversed(headStart, value0) -> tail\n    {\n        mstore(headStart, 32)\n        let length := mload(value0)\n        mstore(add(headStart, 32), length)\n        mcopy(add(headStart, 64), add(value0, 32), length)\n        mstore(add(add(headStart, length), 64), 0)\n        tail := add(add(headStart, and(add(length, 31), not(31))), 64)\n    }\n    function abi_decode_tuple_t_uint8(headStart, dataEnd) -> value0\n    {\n        if slt(sub(dataEnd, headStart), 32) { revert(0, 0) }\n        let value := calldataload(headStart)\n        validator_revert_uint8(value)\n        value0 := value\n    }\n    function abi_encode_tuple_t_uint256_t_uint16_t_bool__to_t_uint256_t_uint16_t_bool__fromStack_reversed(headStart, value2, value1, value0) -> tail\n    {\n        tail := add(headStart, 96)\n        mstore(headStart, value0)\n        mstore(add(headStart, 32), and(value1, 0xffff))\n        mstore(add(headStart, 64), iszero(iszero(value2)))\n    }\n    function abi_encode_tuple_t_uint16__to_t_uint16__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, 0xffff))\n    }\n    function abi_encode_tuple_t_address_t_uint256_t_uint256__to_t_address_t_uint256_t_uint256__fromStack_reversed(headStart, value2, value1, value0) -> tail\n    {\n        tail := add(headStart, 96)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n        mstore(add(headStart, 32), value1)\n        mstore(add(headStart, 64), value2)\n    }\n    function panic_error_0x11()\n    {\n        mstore(0, shl(224, 0x4e487b71))\n        mstore(4, 0x11)\n        revert(0, 0x24)\n    }\n    function checked_sub_t_uint256(x, y) -> diff\n    {\n        diff := sub(x, y)\n        if gt(diff, x) { panic_error_0x11() }\n    }\n    function abi_encode_tuple_t_rational_1_by_1__to_t_uint64__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, 0xffffffffffffffff))\n    }\n    function abi_encode_tuple_t_uint8__to_t_uint8__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, 0xff))\n    }\n    function checked_mul_t_uint256(x, y) -> product\n    {\n        product := mul(x, y)\n        if iszero(or(iszero(x), eq(y, div(product, x)))) { panic_error_0x11() }\n    }\n    function checked_add_t_uint256(x, y) -> sum\n    {\n        sum := add(x, y)\n        if gt(x, sum) { panic_error_0x11() }\n    }\n    function abi_encode_tuple_t_uint8_t_uint8_t_uint256__to_t_uint8_t_uint8_t_uint256__fromStack_reversed(headStart, value2, value1, value0) -> tail\n    {\n        tail := add(headStart, 96)\n        mstore(headStart, and(value0, 0xff))\n        mstore(add(headStart, 32), and(value1, 0xff))\n        mstore(add(headStart, 64), value2)\n    }\n    function abi_encode_tuple_t_address_t_address__to_t_address_t_address__fromStack_reversed(headStart, value1, value0) -> tail\n    {\n        tail := add(headStart, 64)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n        mstore(add(headStart, 32), and(value1, sub(shl(160, 1), 1)))\n    }\n    function abi_encode_tuple_t_uint16_t_uint16__to_t_uint16_t_uint16__fromStack_reversed(headStart, value1, value0) -> tail\n    {\n        tail := add(headStart, 64)\n        mstore(headStart, and(value0, 0xffff))\n        mstore(add(headStart, 32), and(value1, 0xffff))\n    }\n    function abi_encode_tuple_t_uint256_t_enum$_DuelStatus_$3670__to_t_uint256_t_uint8__fromStack_reversed(headStart, value1, value0) -> tail\n    {\n        tail := add(headStart, 64)\n        mstore(headStart, value0)\n        abi_encode_enum_DuelStatus(value1, add(headStart, 32))\n    }\n    function abi_encode_tuple_t_uint256_t_address__to_t_uint256_t_address__fromStack_reversed(headStart, value1, value0) -> tail\n    {\n        tail := add(headStart, 64)\n        mstore(headStart, value0)\n        mstore(add(headStart, 32), and(value1, sub(shl(160, 1), 1)))\n    }\n    function abi_encode_tuple_t_uint256_t_uint256_t_uint256__to_t_uint256_t_uint256_t_uint256__fromStack_reversed(headStart, value2, value1, value0) -> tail\n    {\n        tail := add(headStart, 96)\n        mstore(headStart, value0)\n        mstore(add(headStart, 32), value1)\n        mstore(add(headStart, 64), value2)\n    }\n    function abi_encode_tuple_t_uint256_t_uint256_t_address__to_t_uint256_t_uint256_t_address__fromStack_reversed(headStart, value2, value1, value0) -> tail\n    {\n        tail := add(headStart, 96)\n        mstore(headStart, value0)\n        mstore(add(headStart, 32), value1)\n        mstore(add(headStart, 64), and(value2, sub(shl(160, 1), 1)))\n    }\n    function abi_encode_tuple_packed_t_bytes_memory_ptr__to_t_bytes_memory_ptr__nonPadded_inplace_fromStack_reversed(pos, value0) -> end\n    {\n        let length := mload(value0)\n        mcopy(pos, add(value0, 0x20), length)\n        let _1 := add(pos, length)\n        mstore(_1, 0)\n        end := _1\n    }\n    function abi_encode_tuple_t_stringliteral_531c9bb003a78c03b07a4a334c4346046e83d36e577853685efff7df5675b131__to_t_string_memory_ptr__fromStack_reversed(headStart) -> tail\n    {\n        mstore(headStart, 32)\n        mstore(add(headStart, 32), 18)\n        mstore(add(headStart, 64), \"VRF request failed\")\n        tail := add(headStart, 96)\n    }\n    function abi_decode_tuple_t_bytes32_fromMemory(headStart, dataEnd) -> value0\n    {\n        if slt(sub(dataEnd, headStart), 32) { revert(0, 0) }\n        value0 := mload(headStart)\n    }\n    function abi_encode_tuple_t_uint8_t_uint256__to_t_uint8_t_uint256__fromStack_reversed(headStart, value1, value0) -> tail\n    {\n        tail := add(headStart, 64)\n        mstore(headStart, and(value0, 0xff))\n        mstore(add(headStart, 32), value1)\n    }\n    function abi_decode_tuple_t_uint8_fromMemory(headStart, dataEnd) -> value0\n    {\n        if slt(sub(dataEnd, headStart), 32) { revert(0, 0) }\n        let value := mload(headStart)\n        validator_revert_uint8(value)\n        value0 := value\n    }\n    function checked_div_t_uint256(x, y) -> r\n    {\n        if iszero(y)\n        {\n            mstore(0, shl(224, 0x4e487b71))\n            mstore(4, 0x12)\n            revert(0, 0x24)\n        }\n        r := div(x, y)\n    }\n    function abi_encode_tuple_t_uint256_t_uint8_t_uint256_t_uint256__to_t_uint256_t_uint8_t_uint256_t_uint256__fromStack_reversed(headStart, value3, value2, value1, value0) -> tail\n    {\n        tail := add(headStart, 128)\n        mstore(headStart, value0)\n        mstore(add(headStart, 32), and(value1, 0xff))\n        mstore(add(headStart, 64), value2)\n        mstore(add(headStart, 96), value3)\n    }\n    function abi_encode_tuple_t_address_t_bytes32__to_t_address_t_bytes32__fromStack_reversed(headStart, value1, value0) -> tail\n    {\n        tail := add(headStart, 64)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n        mstore(add(headStart, 32), value1)\n    }\n}",
          "id": 33,
          "language": "Yul",
          "name": "#utility.yul"
        }
      ],
      "immutableReferences": {
        "1541": [
          {
            "length": 32,
            "start": 6725
          },
          {
            "length": 32,
            "start": 6766
          },
          {
            "length": 32,
            "start": 7087
          }
        ],
        "5093": [
          {
            "length": 32,
            "start": 1437
          },
          {
            "length": 32,
            "start": 4391
          },
          {
            "length": 32,
            "start": 4457
          },
          {
            "length": 32,
            "start": 6408
          }
        ]
      },
      "linkReferences": {},
      "object": "608060405260043610610220575f3560e01c806379bfa2e81161011e578063c2e4a97b116100a8578063d55be8c61161006d578063d55be8c614610706578063d9c312f41461072e578063e4557f7e1461074d578063f273b15d1461076c578063f5b541a61461078b575f5ffd5b8063c2e4a97b1461061d578063c83bf4f61461063c578063d1d799741461065b578063d1ebdb0d146106bc578063d547741f146106e7575f5ffd5b8063a217fddf116100ee578063a217fddf14610567578063a3d898441461057a578063a3e56fa81461058f578063ad3cb1cc146105c1578063b6b55f25146105fe575f5ffd5b806379bfa2e8146104905780638456cb59146104af578063859a62d0146104c357806391d1485414610548575f5ffd5b80633736bec3116101aa5780634f1ef2861161016f5780634f1ef2861461041357806352d1902d14610426578063542dc2a61461043a5780635c975abb146104595780637496c5a61461047c575f5ffd5b80633736bec3146103815780633e413bee146103af5780633f4ba83a146103cd5780634135f69a146103e15780634df6a34c146103f4575f5ffd5b806327e235e3116101f057806327e235e3146102d85780632e1a7d4d146103035780632f2ff15d14610324578063358764761461034357806336568abe14610362575f5ffd5b806301ffc9a71461022b578063030758cd1461025f5780631570376e14610296578063248a9ca3146102b9575f5ffd5b3661022757005b5f5ffd5b348015610236575f5ffd5b5061024a6102453660046122f2565b6107be565b60405190151581526020015b60405180910390f35b34801561026a575f5ffd5b5060045461027e906001600160a01b031681565b6040516001600160a01b039091168152602001610256565b3480156102a1575f5ffd5b506102ab60055481565b604051908152602001610256565b3480156102c4575f5ffd5b506102ab6102d3366004612320565b6107f4565b3480156102e3575f5ffd5b506102ab6102f2366004612352565b60066020525f908152604090205481565b34801561030e575f5ffd5b5061032261031d366004612320565b610814565b005b34801561032f575f5ffd5b5061032261033e36600461236b565b610904565b34801561034e575f5ffd5b5061032261035d366004612395565b610926565b34801561036d575f5ffd5b5061032261037c36600461236b565b610bc8565b34801561038c575f5ffd5b5061024a61039b366004612352565b600a6020525f908152604090205460ff1681565b3480156103ba575f5ffd5b505f5461027e906001600160a01b031681565b3480156103d8575f5ffd5b50610322610c00565b6103226103ef366004612424565b610c12565b3480156103ff575f5ffd5b5060025461027e906001600160a01b031681565b61032261042136600461248d565b6110e2565b348015610431575f5ffd5b506102ab611101565b348015610445575f5ffd5b50610322610454366004612551565b61111c565b348015610464575f5ffd5b505f5160206127a55f395f51905f525460ff1661024a565b348015610487575f5ffd5b506102ab606481565b34801561049b575f5ffd5b506103226104aa366004612571565b6111a0565b3480156104ba575f5ffd5b506103226112ae565b3480156104ce575f5ffd5b506105346104dd366004612320565b60076020525f90815260409020805460018201546002830154600384015460048501546005909501546001600160a01b03948516959490931693919260ff8083169361010084048216936201000090049091169188565b6040516102569897969594939291906125f4565b348015610553575f5ffd5b5061024a61056236600461236b565b6112c0565b348015610572575f5ffd5b506102ab5f81565b348015610585575f5ffd5b506102ab600b5481565b34801561059a575f5ffd5b507f000000000000000000000000000000000000000000000000000000000000000061027e565b3480156105cc575f5ffd5b506105f1604051806040016040528060058152602001640352e302e360dc1b81525081565b6040516102569190612648565b348015610609575f5ffd5b50610322610618366004612320565b6112f6565b348015610628575f5ffd5b50610322610637366004612352565b6113ab565b348015610647575f5ffd5b5060035461027e906001600160a01b031681565b348015610666575f5ffd5b5061069c61067536600461267d565b60096020525f90815260409020805460019091015461ffff81169062010000900460ff1683565b6040805193845261ffff9092166020840152151590820152606001610256565b3480156106c7575f5ffd5b506102ab6106d6366004612320565b60086020525f908152604090205481565b3480156106f2575f5ffd5b5061032261070136600461236b565b61142e565b348015610711575f5ffd5b5061071b6103e881565b60405161ffff9091168152602001610256565b348015610739575f5ffd5b50610322610748366004612320565b61144a565b348015610758575f5ffd5b50610322610767366004612352565b611644565b348015610777575f5ffd5b5060015461027e906001600160a01b031681565b348015610796575f5ffd5b506102ab7f97667070c54ef182b0f5858b034beac1b6f3089aa2d3188bb1e8929f4fa9b92981565b5f6001600160e01b03198216637965db0b60e01b14806107ee57506301ffc9a760e01b6001600160e01b03198316145b92915050565b5f9081525f5160206127855f395f51905f52602052604090206001015490565b61081c6116c7565b805f0361083c57604051631f2a200560e01b815260040160405180910390fd5b335f90815260066020526040902054818110156108815760405163db42144d60e01b815233600482015260248101839052604481018290526064015b60405180910390fd5b61088b82826126ac565b335f8181526006602052604081209290925590546108b5916001600160a01b0390911690846116e2565b60405182815233907f7084f5476618d8e60b11ef0d7d3f06914655adb8793e28ff7f018d4c76d505d59060200160405180910390a25061090160015f5160206127c55f395f51905f5255565b50565b61090d826107f4565b61091681611717565b6109208383611721565b50505050565b5f61092f6117c9565b805490915060ff600160401b820416159067ffffffffffffffff165f811580156109565750825b90505f8267ffffffffffffffff1660011480156109725750303b155b905081158015610980575080155b1561099e5760405163f92ee8a960e01b815260040160405180910390fd5b845467ffffffffffffffff1916600117855583156109c857845460ff60401b1916600160401b1785555b6001600160a01b038c166109ef5760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038b16610a165760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038a16610a3d5760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038916610a645760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038816610a8b5760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038716610ab25760405163d92e233d60e01b815260040160405180910390fd5b6001600160a01b038616610ad95760405163d92e233d60e01b815260040160405180910390fd5b610ae16117f1565b610ae96117f1565b610af35f8d611721565b50610b1e7f97667070c54ef182b0f5858b034beac1b6f3089aa2d3188bb1e8929f4fa9b9298c611721565b50600280546001600160a01b03199081166001600160a01b038d8116919091179092556003805482168c84161790556004805482168b84161790556001805482168a84161790555f80549091169188169190911790558315610bba57845460ff60401b19168555604051600181527fc7f505b2f371ae2175ee4913f4499e1f2633a7b5936321eed1cdaeb6115181d29060200160405180910390a15b505050505050505050505050565b6001600160a01b0381163314610bf15760405163334bd91960e11b815260040160405180910390fd5b610bfb82826117fb565b505050565b5f610c0a81611717565b610901611874565b7f97667070c54ef182b0f5858b034beac1b6f3089aa2d3188bb1e8929f4fa9b929610c3c81611717565b610c446118d3565b610c4c6116c7565b60ff8083165f9081526009602090815260408083208151606081018352815480825260019092015461ffff81169482019490945262010000909304909416151590820152919003610cb557604051635e50d4ab60e11b815260ff84166004820152602401610878565b8060400151610cdc57604051639ed9310d60e01b815260ff84166004820152602401610878565b6001600160a01b0386161580610cf957506001600160a01b038516155b15610d175760405163d92e233d60e01b815260040160405180910390fd5b80516001600160a01b0387165f90815260066020526040902054811115610d7a576001600160a01b0387165f818152600660205260409081902054905163db42144d60e01b81526004810192909252602482018390526044820152606401610878565b6001600160a01b0386165f90815260066020526040902054811115610ddb576001600160a01b0386165f818152600660205260409081902054905163db42144d60e01b81526004810192909252602482018390526044820152606401610878565b6001600160a01b0387165f908152600a602052604090205460ff1615610e1f576040516306a0938160e41b81526001600160a01b0388166004820152602401610878565b6001600160a01b0386165f908152600a602052604090205460ff1615610e63576040516306a0938160e41b81526001600160a01b0387166004820152602401610878565b6001600160a01b0387165f9081526006602052604081208054839290610e8a9084906126ac565b90915550506001600160a01b0386165f9081526006602052604081208054839290610eb69084906126ac565b90915550506001600160a01b038781165f908152600a60205260408082208054600160ff199182168117909255938a16835291208054909216179055610efd8160026126bf565b600b5f828254610f0d91906126d6565b909155505060058054600101908190555f610f294860026126bf565b610f38906404a817c8006126d6565b90505f610f4a346207a1208433611903565b60408051610100810182526001600160a01b03808e1682528c16602082015290810186905260ff808b1660608301528916608082015290915060a08101600181524360208083019190915260409182018490525f86815260078252829020835181546001600160a01b039182166001600160a01b03199182161783559285015160018301805491909216931692909217909155908201516002820155606082015160038083018054608086015160ff9081166101000261ffff199092169416939093179290921780835560a0850151929162ff000019909116906201000090849081111561103a5761103a6125c0565b021790555060c0820151600482015560e0909101516005909101555f81815260086020908152604091829020859055815160ff808c1682528a16918101919091529081018590526001600160a01b038a811691908c169085907fb77f6d0d7fe2cd0b82a1a75bab951d2c13baf062f0e24be650ce2e602326827a9060600160405180910390a450505050506110db60015f5160206127c55f395f51905f5255565b5050505050565b6110ea611a3a565b6110f382611ade565b6110fd8282611ae8565b5050565b5f61110a611ba4565b505f5160206127655f395f51905f5290565b336001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146111965760405163073e64fd60e21b81523360048201526001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000166024820152604401610878565b6110fd8282611bed565b5f6111aa81611717565b8460ff165f036111d257604051635e50d4ab60e11b815260ff86166004820152602401610878565b6103e861ffff84161115611207576040516384c6b9b560e01b815261ffff841660048201526103e86024820152604401610878565b604080516060808201835286825261ffff868116602080850182815288151586880181815260ff8e165f818152600986528a90209851895592516001909801805491511515620100000262ffffff1990921698909616979097179690961790935585518a8152908101919091529384019290925290917e1a3607561fdd1e2a8ff98ad38bf5b3138a008224bb47f46726d3e8c1f32176910160405180910390a25050505050565b5f6112b881611717565b610901611e84565b5f9182525f5160206127855f395f51905f52602090815260408084206001600160a01b0393909316845291905290205460ff1690565b6112fe6116c7565b6113066118d3565b805f0361132657604051631f2a200560e01b815260040160405180910390fd5b335f90815260066020526040812080548392906113449084906126d6565b90915550505f54611360906001600160a01b0316333084611ecc565b60405181815233907f2da466a7b24304f47e87fa2e1e5a81b9831ce54fec19055ce277ca2f39ba42c49060200160405180910390a261090160015f5160206127c55f395f51905f5255565b5f6113b581611717565b6001600160a01b0382166113dc5760405163d92e233d60e01b815260040160405180910390fd5b600180546001600160a01b038481166001600160a01b0319831681179093556040519116919082907f7e522393628591555dfdbb9c20565ccab1b36f2ad4eb5d0a77a51e1628bb1a5a905f90a3505050565b611437826107f4565b61144081611717565b61092083836117fb565b6114526116c7565b5f818152600760205260409020600160038281015462010000900460ff1690811115611480576114806125c0565b146114b357818160030160029054906101000a900460ff16604051636c89bb0760e01b81526004016108789291906126e9565b80546001600160a01b031633148015906114da575060018101546001600160a01b03163314155b1561150157604051631cbbd2c360e31b815260048101839052336024820152604401610878565b5f6064826004015461151391906126d6565b905080431161154557604051635ec4cb4b60e01b81526004810184905243602482015260448101829052606401610878565b60038201805462ff000019166203000017905581546001600160a01b039081165f908152600a60209081526040808320805460ff19908116909155600187015485168452818420805490911690556002860154865490941683526006909152812080549091906115b69084906126d6565b9091555050600282015460018301546001600160a01b03165f90815260066020526040812080549091906115eb9084906126d6565b9091555050600280830154600b8054919092029003905560405183907fe6869595d58c61aa991d00acb41ac260a2d3b5a40d58255f6aad94a14c2804a7905f90a2505061090160015f5160206127c55f395f51905f5255565b5f61164e81611717565b6001600160a01b0382166116755760405163d92e233d60e01b815260040160405180910390fd5b600480546001600160a01b038481166001600160a01b0319831681179093556040519116919082907f3d849f555610c4afdf70e6909aa52e03e92b62a343c68ce954f9e8b3a28e5a71905f90a3505050565b6116cf611f02565b60025f5160206127c55f395f51905f5255565b6116ef8383836001611f31565b610bfb57604051635274afe760e01b81526001600160a01b0384166004820152602401610878565b6109018133611f93565b5f5f5160206127855f395f51905f5261173a84846112c0565b6117b9575f848152602082815260408083206001600160a01b03871684529091529020805460ff1916600117905561176f3390565b6001600160a01b0316836001600160a01b0316857f2f8788117e7eff1d82e926ec794901d17c78024a50270940304540a733656f0d60405160405180910390a460019150506107ee565b5f9150506107ee565b5092915050565b5f807ff0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a006107ee565b6117f9611fcc565b565b5f5f5160206127855f395f51905f5261181484846112c0565b156117b9575f848152602082815260408083206001600160a01b0387168085529252808320805460ff1916905551339287917ff6391f5c32d9c69d2a47ea670b442974b53935d1edc7fd64eb21e047a839171b9190a460019150506107ee565b61187c611ff1565b5f5160206127a55f395f51905f52805460ff191681557f5db9ee0a495bf2e6ff9c91a7834c1ba4fdd244a5e8aa4e537bd38aeae4b073aa335b6040516001600160a01b03909116815260200160405180910390a150565b5f5160206127a55f395f51905f525460ff16156117f95760405163d93c066560e01b815260040160405180910390fd5b5f5f5f7f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316878787876040516024016119609392919092835260208301919091526001600160a01b0316604082015260600190565b60408051601f198184030181529181526020820180516001600160e01b03166330ac5e0b60e21b1790525161199591906126fd565b5f6040518083038185875af1925050503d805f81146119cf576040519150601f19603f3d011682016040523d82523d5f602084013e6119d4565b606091505b509150915081611a1b5760405162461bcd60e51b8152602060048201526012602482015271159491881c995c5d595cdd0819985a5b195960721b6044820152606401610878565b80806020019051810190611a2f9190612713565b979650505050505050565b306001600160a01b037f0000000000000000000000000000000000000000000000000000000000000000161480611ac057507f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316611ab45f5160206127655f395f51905f52546001600160a01b031690565b6001600160a01b031614155b156117f95760405163703e46dd60e11b815260040160405180910390fd5b5f6110fd81611717565b816001600160a01b03166352d1902d6040518163ffffffff1660e01b8152600401602060405180830381865afa925050508015611b42575060408051601f3d908101601f19168201909252611b3f91810190612713565b60015b611b6a57604051634c9c8ce360e01b81526001600160a01b0383166004820152602401610878565b5f5160206127655f395f51905f528114611b9a57604051632a87526960e21b815260048101829052602401610878565b610bfb8383612020565b306001600160a01b037f000000000000000000000000000000000000000000000000000000000000000016146117f95760405163703e46dd60e11b815260040160405180910390fd5b611bf56116c7565b5f828152600860209081526040808320548084526007909252909120600160038281015462010000900460ff1690811115611c3257611c326125c0565b14611c3e575050611e6e565b6001546003820154604051632c76ae6b60e01b815260ff9091166004820152602481018590525f916001600160a01b031690632c76ae6b90604401602060405180830381865afa158015611c94573d5f5f3e3d5ffd5b505050506040513d601f19601f82011682018060405250810190611cb8919061272a565b6003830154610100900460ff9081165f90815260096020908152604080832081516060810183528154815260019091015461ffff8116938201939093526201000090920490931615159281019290925260028086015493945091929091611d1f91906126bf565b90505f612710836020015161ffff1683611d3991906126bf565b611d439190612745565b90505f611d5082846126ac565b90505f8560ff16600114611d715760018701546001600160a01b0316611d7d565b86546001600160a01b03165b60038801805462ff000019166202000017905587546001600160a01b039081165f908152600a60209081526040808320805460ff1990811690915560018d0154851684528184208054909116905592841682526006905290812080549293508492909190611dec9084906126d6565b9091555050600b805485900390558215611e0957611e0983612075565b6003870154604080518b815260ff90921660208301528101839052606081018490526001600160a01b0382169089907f14e1b533622198e7af6b13f7f6b172286c3df836c569643f342379b691c815c19060800160405180910390a350505050505050505b6110fd60015f5160206127c55f395f51905f5255565b611e8c6118d3565b5f5160206127a55f395f51905f52805460ff191660011781557f62e78cea01bee320cd4e420270b5ea74000d11b0c9f74754ebdbfc544b05a258336118b5565b611eda84848484600161211a565b61092057604051635274afe760e01b81526001600160a01b0385166004820152602401610878565b5f5160206127c55f395f51905f52546002036117f957604051633ee5aeb560e01b815260040160405180910390fd5b60405163a9059cbb60e01b5f8181526001600160a01b038616600452602485905291602083604481808b5af1925060015f51148316611f87578383151615611f7b573d5f823e3d81fd5b5f873b113d1516831692505b60405250949350505050565b611f9d82826112c0565b6110fd5760405163e2517d3f60e01b81526001600160a01b038216600482015260248101839052604401610878565b611fd4612187565b6117f957604051631afcd79f60e31b815260040160405180910390fd5b5f5160206127a55f395f51905f525460ff166117f957604051638dfc202b60e01b815260040160405180910390fd5b612029826121a0565b6040516001600160a01b038316907fbc7cd75a20ee27fd9adebab32041f755214dbc6bffa90cc0225b39da2e5c2d3b905f90a280511561206d57610bfb8282612203565b6110fd61229c565b5f612710612085836107d06126bf565b61208f9190612745565b90505f6127106120a1846107d06126bf565b6120ab9190612745565b90505f816120b984866126ac565b6120c391906126ac565b6002545f549192506120e2916001600160a01b039081169116856116e2565b6003545f546120fe916001600160a01b039182169116846116e2565b6004545f54610920916001600160a01b039182169116836116e2565b6040516323b872dd60e01b5f8181526001600160a01b038781166004528616602452604485905291602083606481808c5af1925060015f5114831661217657838315161561216a573d5f823e3d81fd5b5f883b113d1516831692505b604052505f60605295945050505050565b5f6121906117c9565b54600160401b900460ff16919050565b806001600160a01b03163b5f036121d557604051634c9c8ce360e01b81526001600160a01b0382166004820152602401610878565b5f5160206127655f395f51905f5280546001600160a01b0319166001600160a01b0392909216919091179055565b60605f61221084846122bb565b905080801561223157505f3d118061223157505f846001600160a01b03163b115b156122465761223e6122ce565b9150506107ee565b801561227057604051639996b31560e01b81526001600160a01b0385166004820152602401610878565b3d156122835761227e6122e7565b6117c2565b60405163d6bda27560e01b815260040160405180910390fd5b34156117f95760405163b398979f60e01b815260040160405180910390fd5b5f5f5f835160208501865af49392505050565b6040513d81523d5f602083013e3d602001810160405290565b6040513d5f823e3d81fd5b5f60208284031215612302575f5ffd5b81356001600160e01b031981168114612319575f5ffd5b9392505050565b5f60208284031215612330575f5ffd5b5035919050565b80356001600160a01b038116811461234d575f5ffd5b919050565b5f60208284031215612362575f5ffd5b61231982612337565b5f5f6040838503121561237c575f5ffd5b8235915061238c60208401612337565b90509250929050565b5f5f5f5f5f5f5f60e0888a0312156123ab575f5ffd5b6123b488612337565b96506123c260208901612337565b95506123d060408901612337565b94506123de60608901612337565b93506123ec60808901612337565b92506123fa60a08901612337565b915061240860c08901612337565b905092959891949750929550565b60ff81168114610901575f5ffd5b5f5f5f5f60808587031215612437575f5ffd5b61244085612337565b935061244e60208601612337565b9250604085013561245e81612416565b9150606085013561246e81612416565b939692955090935050565b634e487b7160e01b5f52604160045260245ffd5b5f5f6040838503121561249e575f5ffd5b6124a783612337565b9150602083013567ffffffffffffffff8111156124c2575f5ffd5b8301601f810185136124d2575f5ffd5b803567ffffffffffffffff8111156124ec576124ec612479565b604051601f8201601f19908116603f0116810167ffffffffffffffff8111828210171561251b5761251b612479565b604052818152828201602001871015612532575f5ffd5b816020840160208301375f602083830101528093505050509250929050565b5f5f60408385031215612562575f5ffd5b50508035926020909101359150565b5f5f5f5f60808587031215612584575f5ffd5b843561258f81612416565b935060208501359250604085013561ffff811681146125ac575f5ffd5b91506060850135801515811461246e575f5ffd5b634e487b7160e01b5f52602160045260245ffd5b600481106125f057634e487b7160e01b5f52602160045260245ffd5b9052565b6001600160a01b038981168252881660208201526040810187905260ff868116606083015285166080820152610100810161263260a08301866125d4565b60c082019390935260e001529695505050505050565b602081525f82518060208401528060208501604085015e5f604082850101526040601f19601f83011684010191505092915050565b5f6020828403121561268d575f5ffd5b813561231981612416565b634e487b7160e01b5f52601160045260245ffd5b818103818111156107ee576107ee612698565b80820281158282048414176107ee576107ee612698565b808201808211156107ee576107ee612698565b8281526040810161231960208301846125d4565b5f82518060208501845e5f920191825250919050565b5f60208284031215612723575f5ffd5b5051919050565b5f6020828403121561273a575f5ffd5b815161231981612416565b5f8261275f57634e487b7160e01b5f52601260045260245ffd5b50049056fe360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc02dd7bc7dec4dceedda775e58dd541e08a116c6c53815c0bd028192f7b626800cd5ed15c6e187e77e9aee88184c21f4f2182ab5827cb3b7e07fbedcd63f033009b779b17422d0df92223018b32b4d1fa46e071723d6817e2486d003becc55f00a2646970667358221220a4c5dfb951d741a81ff4294f11439599a8a022dc284fd38e767b67679fd7549b64736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE PUSH1 0x4 CALLDATASIZE LT PUSH2 0x220 JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0x79BFA2E8 GT PUSH2 0x11E JUMPI DUP1 PUSH4 0xC2E4A97B GT PUSH2 0xA8 JUMPI DUP1 PUSH4 0xD55BE8C6 GT PUSH2 0x6D JUMPI DUP1 PUSH4 0xD55BE8C6 EQ PUSH2 0x706 JUMPI DUP1 PUSH4 0xD9C312F4 EQ PUSH2 0x72E JUMPI DUP1 PUSH4 0xE4557F7E EQ PUSH2 0x74D JUMPI DUP1 PUSH4 0xF273B15D EQ PUSH2 0x76C JUMPI DUP1 PUSH4 0xF5B541A6 EQ PUSH2 0x78B JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0xC2E4A97B EQ PUSH2 0x61D JUMPI DUP1 PUSH4 0xC83BF4F6 EQ PUSH2 0x63C JUMPI DUP1 PUSH4 0xD1D79974 EQ PUSH2 0x65B JUMPI DUP1 PUSH4 0xD1EBDB0D EQ PUSH2 0x6BC JUMPI DUP1 PUSH4 0xD547741F EQ PUSH2 0x6E7 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0xA217FDDF GT PUSH2 0xEE JUMPI DUP1 PUSH4 0xA217FDDF EQ PUSH2 0x567 JUMPI DUP1 PUSH4 0xA3D89844 EQ PUSH2 0x57A JUMPI DUP1 PUSH4 0xA3E56FA8 EQ PUSH2 0x58F JUMPI DUP1 PUSH4 0xAD3CB1CC EQ PUSH2 0x5C1 JUMPI DUP1 PUSH4 0xB6B55F25 EQ PUSH2 0x5FE JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0x79BFA2E8 EQ PUSH2 0x490 JUMPI DUP1 PUSH4 0x8456CB59 EQ PUSH2 0x4AF JUMPI DUP1 PUSH4 0x859A62D0 EQ PUSH2 0x4C3 JUMPI DUP1 PUSH4 0x91D14854 EQ PUSH2 0x548 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0x3736BEC3 GT PUSH2 0x1AA JUMPI DUP1 PUSH4 0x4F1EF286 GT PUSH2 0x16F JUMPI DUP1 PUSH4 0x4F1EF286 EQ PUSH2 0x413 JUMPI DUP1 PUSH4 0x52D1902D EQ PUSH2 0x426 JUMPI DUP1 PUSH4 0x542DC2A6 EQ PUSH2 0x43A JUMPI DUP1 PUSH4 0x5C975ABB EQ PUSH2 0x459 JUMPI DUP1 PUSH4 0x7496C5A6 EQ PUSH2 0x47C JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0x3736BEC3 EQ PUSH2 0x381 JUMPI DUP1 PUSH4 0x3E413BEE EQ PUSH2 0x3AF JUMPI DUP1 PUSH4 0x3F4BA83A EQ PUSH2 0x3CD JUMPI DUP1 PUSH4 0x4135F69A EQ PUSH2 0x3E1 JUMPI DUP1 PUSH4 0x4DF6A34C EQ PUSH2 0x3F4 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0x27E235E3 GT PUSH2 0x1F0 JUMPI DUP1 PUSH4 0x27E235E3 EQ PUSH2 0x2D8 JUMPI DUP1 PUSH4 0x2E1A7D4D EQ PUSH2 0x303 JUMPI DUP1 PUSH4 0x2F2FF15D EQ PUSH2 0x324 JUMPI DUP1 PUSH4 0x35876476 EQ PUSH2 0x343 JUMPI DUP1 PUSH4 0x36568ABE EQ PUSH2 0x362 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0x1FFC9A7 EQ PUSH2 0x22B JUMPI DUP1 PUSH4 0x30758CD EQ PUSH2 0x25F JUMPI DUP1 PUSH4 0x1570376E EQ PUSH2 0x296 JUMPI DUP1 PUSH4 0x248A9CA3 EQ PUSH2 0x2B9 JUMPI PUSH0 PUSH0 REVERT JUMPDEST CALLDATASIZE PUSH2 0x227 JUMPI STOP JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x236 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x24A PUSH2 0x245 CALLDATASIZE PUSH1 0x4 PUSH2 0x22F2 JUMP JUMPDEST PUSH2 0x7BE JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 ISZERO ISZERO DUP2 MSTORE PUSH1 0x20 ADD JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x26A JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x4 SLOAD PUSH2 0x27E SWAP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 SWAP2 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0x256 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x2A1 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH1 0x5 SLOAD DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0x256 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x2C4 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH2 0x2D3 CALLDATASIZE PUSH1 0x4 PUSH2 0x2320 JUMP JUMPDEST PUSH2 0x7F4 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x2E3 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH2 0x2F2 CALLDATASIZE PUSH1 0x4 PUSH2 0x2352 JUMP JUMPDEST PUSH1 0x6 PUSH1 0x20 MSTORE PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x30E JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x31D CALLDATASIZE PUSH1 0x4 PUSH2 0x2320 JUMP JUMPDEST PUSH2 0x814 JUMP JUMPDEST STOP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x32F JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x33E CALLDATASIZE PUSH1 0x4 PUSH2 0x236B JUMP JUMPDEST PUSH2 0x904 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x34E JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x35D CALLDATASIZE PUSH1 0x4 PUSH2 0x2395 JUMP JUMPDEST PUSH2 0x926 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x36D JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x37C CALLDATASIZE PUSH1 0x4 PUSH2 0x236B JUMP JUMPDEST PUSH2 0xBC8 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x38C JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x24A PUSH2 0x39B CALLDATASIZE PUSH1 0x4 PUSH2 0x2352 JUMP JUMPDEST PUSH1 0xA PUSH1 0x20 MSTORE PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD PUSH1 0xFF AND DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x3BA JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH0 SLOAD PUSH2 0x27E SWAP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x3D8 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0xC00 JUMP JUMPDEST PUSH2 0x322 PUSH2 0x3EF CALLDATASIZE PUSH1 0x4 PUSH2 0x2424 JUMP JUMPDEST PUSH2 0xC12 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x3FF JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x2 SLOAD PUSH2 0x27E SWAP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP2 JUMP JUMPDEST PUSH2 0x322 PUSH2 0x421 CALLDATASIZE PUSH1 0x4 PUSH2 0x248D JUMP JUMPDEST PUSH2 0x10E2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x431 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH2 0x1101 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x445 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x454 CALLDATASIZE PUSH1 0x4 PUSH2 0x2551 JUMP JUMPDEST PUSH2 0x111C JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x464 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27A5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SLOAD PUSH1 0xFF AND PUSH2 0x24A JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x487 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH1 0x64 DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x49B JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x4AA CALLDATASIZE PUSH1 0x4 PUSH2 0x2571 JUMP JUMPDEST PUSH2 0x11A0 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x4BA JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x12AE JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x4CE JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x534 PUSH2 0x4DD CALLDATASIZE PUSH1 0x4 PUSH2 0x2320 JUMP JUMPDEST PUSH1 0x7 PUSH1 0x20 MSTORE PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x40 SWAP1 KECCAK256 DUP1 SLOAD PUSH1 0x1 DUP3 ADD SLOAD PUSH1 0x2 DUP4 ADD SLOAD PUSH1 0x3 DUP5 ADD SLOAD PUSH1 0x4 DUP6 ADD SLOAD PUSH1 0x5 SWAP1 SWAP6 ADD SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP5 DUP6 AND SWAP6 SWAP5 SWAP1 SWAP4 AND SWAP4 SWAP2 SWAP3 PUSH1 0xFF DUP1 DUP4 AND SWAP4 PUSH2 0x100 DUP5 DIV DUP3 AND SWAP4 PUSH3 0x10000 SWAP1 DIV SWAP1 SWAP2 AND SWAP2 DUP9 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH2 0x256 SWAP9 SWAP8 SWAP7 SWAP6 SWAP5 SWAP4 SWAP3 SWAP2 SWAP1 PUSH2 0x25F4 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x553 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x24A PUSH2 0x562 CALLDATASIZE PUSH1 0x4 PUSH2 0x236B JUMP JUMPDEST PUSH2 0x12C0 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x572 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH0 DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x585 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH1 0xB SLOAD DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x59A JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH32 0x0 PUSH2 0x27E JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x5CC JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x5F1 PUSH1 0x40 MLOAD DUP1 PUSH1 0x40 ADD PUSH1 0x40 MSTORE DUP1 PUSH1 0x5 DUP2 MSTORE PUSH1 0x20 ADD PUSH5 0x352E302E3 PUSH1 0xDC SHL DUP2 MSTORE POP DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH2 0x256 SWAP2 SWAP1 PUSH2 0x2648 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x609 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x618 CALLDATASIZE PUSH1 0x4 PUSH2 0x2320 JUMP JUMPDEST PUSH2 0x12F6 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x628 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x637 CALLDATASIZE PUSH1 0x4 PUSH2 0x2352 JUMP JUMPDEST PUSH2 0x13AB JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x647 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x3 SLOAD PUSH2 0x27E SWAP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x666 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x69C PUSH2 0x675 CALLDATASIZE PUSH1 0x4 PUSH2 0x267D JUMP JUMPDEST PUSH1 0x9 PUSH1 0x20 MSTORE PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x40 SWAP1 KECCAK256 DUP1 SLOAD PUSH1 0x1 SWAP1 SWAP2 ADD SLOAD PUSH2 0xFFFF DUP2 AND SWAP1 PUSH3 0x10000 SWAP1 DIV PUSH1 0xFF AND DUP4 JUMP JUMPDEST PUSH1 0x40 DUP1 MLOAD SWAP4 DUP5 MSTORE PUSH2 0xFFFF SWAP1 SWAP3 AND PUSH1 0x20 DUP5 ADD MSTORE ISZERO ISZERO SWAP1 DUP3 ADD MSTORE PUSH1 0x60 ADD PUSH2 0x256 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x6C7 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH2 0x6D6 CALLDATASIZE PUSH1 0x4 PUSH2 0x2320 JUMP JUMPDEST PUSH1 0x8 PUSH1 0x20 MSTORE PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x6F2 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x701 CALLDATASIZE PUSH1 0x4 PUSH2 0x236B JUMP JUMPDEST PUSH2 0x142E JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x711 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x71B PUSH2 0x3E8 DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH2 0xFFFF SWAP1 SWAP2 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0x256 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x739 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x748 CALLDATASIZE PUSH1 0x4 PUSH2 0x2320 JUMP JUMPDEST PUSH2 0x144A JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x758 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x322 PUSH2 0x767 CALLDATASIZE PUSH1 0x4 PUSH2 0x2352 JUMP JUMPDEST PUSH2 0x1644 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x777 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x1 SLOAD PUSH2 0x27E SWAP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP2 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x796 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x2AB PUSH32 0x97667070C54EF182B0F5858B034BEAC1B6F3089AA2D3188BB1E8929F4FA9B929 DUP2 JUMP JUMPDEST PUSH0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xE0 SHL SUB NOT DUP3 AND PUSH4 0x7965DB0B PUSH1 0xE0 SHL EQ DUP1 PUSH2 0x7EE JUMPI POP PUSH4 0x1FFC9A7 PUSH1 0xE0 SHL PUSH1 0x1 PUSH1 0x1 PUSH1 0xE0 SHL SUB NOT DUP4 AND EQ JUMPDEST SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 SWAP1 DUP2 MSTORE PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2785 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 PUSH1 0x1 ADD SLOAD SWAP1 JUMP JUMPDEST PUSH2 0x81C PUSH2 0x16C7 JUMP JUMPDEST DUP1 PUSH0 SUB PUSH2 0x83C JUMPI PUSH1 0x40 MLOAD PUSH4 0x1F2A2005 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST CALLER PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD DUP2 DUP2 LT ISZERO PUSH2 0x881 JUMPI PUSH1 0x40 MLOAD PUSH4 0xDB42144D PUSH1 0xE0 SHL DUP2 MSTORE CALLER PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 DUP2 ADD DUP4 SWAP1 MSTORE PUSH1 0x44 DUP2 ADD DUP3 SWAP1 MSTORE PUSH1 0x64 ADD JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0x88B DUP3 DUP3 PUSH2 0x26AC JUMP JUMPDEST CALLER PUSH0 DUP2 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 DUP2 KECCAK256 SWAP3 SWAP1 SWAP3 SSTORE SWAP1 SLOAD PUSH2 0x8B5 SWAP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 SWAP2 AND SWAP1 DUP5 PUSH2 0x16E2 JUMP JUMPDEST PUSH1 0x40 MLOAD DUP3 DUP2 MSTORE CALLER SWAP1 PUSH32 0x7084F5476618D8E60B11EF0D7D3F06914655ADB8793E28FF7F018D4C76D505D5 SWAP1 PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG2 POP PUSH2 0x901 PUSH1 0x1 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SSTORE JUMP JUMPDEST POP JUMP JUMPDEST PUSH2 0x90D DUP3 PUSH2 0x7F4 JUMP JUMPDEST PUSH2 0x916 DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH2 0x920 DUP4 DUP4 PUSH2 0x1721 JUMP JUMPDEST POP POP POP POP JUMP JUMPDEST PUSH0 PUSH2 0x92F PUSH2 0x17C9 JUMP JUMPDEST DUP1 SLOAD SWAP1 SWAP2 POP PUSH1 0xFF PUSH1 0x1 PUSH1 0x40 SHL DUP3 DIV AND ISZERO SWAP1 PUSH8 0xFFFFFFFFFFFFFFFF AND PUSH0 DUP2 ISZERO DUP1 ISZERO PUSH2 0x956 JUMPI POP DUP3 JUMPDEST SWAP1 POP PUSH0 DUP3 PUSH8 0xFFFFFFFFFFFFFFFF AND PUSH1 0x1 EQ DUP1 ISZERO PUSH2 0x972 JUMPI POP ADDRESS EXTCODESIZE ISZERO JUMPDEST SWAP1 POP DUP2 ISZERO DUP1 ISZERO PUSH2 0x980 JUMPI POP DUP1 ISZERO JUMPDEST ISZERO PUSH2 0x99E JUMPI PUSH1 0x40 MLOAD PUSH4 0xF92EE8A9 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST DUP5 SLOAD PUSH8 0xFFFFFFFFFFFFFFFF NOT AND PUSH1 0x1 OR DUP6 SSTORE DUP4 ISZERO PUSH2 0x9C8 JUMPI DUP5 SLOAD PUSH1 0xFF PUSH1 0x40 SHL NOT AND PUSH1 0x1 PUSH1 0x40 SHL OR DUP6 SSTORE JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP13 AND PUSH2 0x9EF JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP12 AND PUSH2 0xA16 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP11 AND PUSH2 0xA3D JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP10 AND PUSH2 0xA64 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP9 AND PUSH2 0xA8B JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND PUSH2 0xAB2 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND PUSH2 0xAD9 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0xAE1 PUSH2 0x17F1 JUMP JUMPDEST PUSH2 0xAE9 PUSH2 0x17F1 JUMP JUMPDEST PUSH2 0xAF3 PUSH0 DUP14 PUSH2 0x1721 JUMP JUMPDEST POP PUSH2 0xB1E PUSH32 0x97667070C54EF182B0F5858B034BEAC1B6F3089AA2D3188BB1E8929F4FA9B929 DUP13 PUSH2 0x1721 JUMP JUMPDEST POP PUSH1 0x2 DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB NOT SWAP1 DUP2 AND PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP14 DUP2 AND SWAP2 SWAP1 SWAP2 OR SWAP1 SWAP3 SSTORE PUSH1 0x3 DUP1 SLOAD DUP3 AND DUP13 DUP5 AND OR SWAP1 SSTORE PUSH1 0x4 DUP1 SLOAD DUP3 AND DUP12 DUP5 AND OR SWAP1 SSTORE PUSH1 0x1 DUP1 SLOAD DUP3 AND DUP11 DUP5 AND OR SWAP1 SSTORE PUSH0 DUP1 SLOAD SWAP1 SWAP2 AND SWAP2 DUP9 AND SWAP2 SWAP1 SWAP2 OR SWAP1 SSTORE DUP4 ISZERO PUSH2 0xBBA JUMPI DUP5 SLOAD PUSH1 0xFF PUSH1 0x40 SHL NOT AND DUP6 SSTORE PUSH1 0x40 MLOAD PUSH1 0x1 DUP2 MSTORE PUSH32 0xC7F505B2F371AE2175EE4913F4499E1F2633A7B5936321EED1CDAEB6115181D2 SWAP1 PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG1 JUMPDEST POP POP POP POP POP POP POP POP POP POP POP POP JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND CALLER EQ PUSH2 0xBF1 JUMPI PUSH1 0x40 MLOAD PUSH4 0x334BD919 PUSH1 0xE1 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0xBFB DUP3 DUP3 PUSH2 0x17FB JUMP JUMPDEST POP POP POP JUMP JUMPDEST PUSH0 PUSH2 0xC0A DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH2 0x901 PUSH2 0x1874 JUMP JUMPDEST PUSH32 0x97667070C54EF182B0F5858B034BEAC1B6F3089AA2D3188BB1E8929F4FA9B929 PUSH2 0xC3C DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH2 0xC44 PUSH2 0x18D3 JUMP JUMPDEST PUSH2 0xC4C PUSH2 0x16C7 JUMP JUMPDEST PUSH1 0xFF DUP1 DUP4 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x9 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 DUP2 MLOAD PUSH1 0x60 DUP2 ADD DUP4 MSTORE DUP2 SLOAD DUP1 DUP3 MSTORE PUSH1 0x1 SWAP1 SWAP3 ADD SLOAD PUSH2 0xFFFF DUP2 AND SWAP5 DUP3 ADD SWAP5 SWAP1 SWAP5 MSTORE PUSH3 0x10000 SWAP1 SWAP4 DIV SWAP1 SWAP5 AND ISZERO ISZERO SWAP1 DUP3 ADD MSTORE SWAP2 SWAP1 SUB PUSH2 0xCB5 JUMPI PUSH1 0x40 MLOAD PUSH4 0x5E50D4AB PUSH1 0xE1 SHL DUP2 MSTORE PUSH1 0xFF DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST DUP1 PUSH1 0x40 ADD MLOAD PUSH2 0xCDC JUMPI PUSH1 0x40 MLOAD PUSH4 0x9ED9310D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0xFF DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND ISZERO DUP1 PUSH2 0xCF9 JUMPI POP PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP6 AND ISZERO JUMPDEST ISZERO PUSH2 0xD17 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST DUP1 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD DUP2 GT ISZERO PUSH2 0xD7A JUMPI PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND PUSH0 DUP2 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 DUP2 SWAP1 KECCAK256 SLOAD SWAP1 MLOAD PUSH4 0xDB42144D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD SWAP3 SWAP1 SWAP3 MSTORE PUSH1 0x24 DUP3 ADD DUP4 SWAP1 MSTORE PUSH1 0x44 DUP3 ADD MSTORE PUSH1 0x64 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD DUP2 GT ISZERO PUSH2 0xDDB JUMPI PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND PUSH0 DUP2 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 DUP2 SWAP1 KECCAK256 SLOAD SWAP1 MLOAD PUSH4 0xDB42144D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD SWAP3 SWAP1 SWAP3 MSTORE PUSH1 0x24 DUP3 ADD DUP4 SWAP1 MSTORE PUSH1 0x44 DUP3 ADD MSTORE PUSH1 0x64 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0xA PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD PUSH1 0xFF AND ISZERO PUSH2 0xE1F JUMPI PUSH1 0x40 MLOAD PUSH4 0x6A09381 PUSH1 0xE4 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP9 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0xA PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD PUSH1 0xFF AND ISZERO PUSH2 0xE63 JUMPI PUSH1 0x40 MLOAD PUSH4 0x6A09381 PUSH1 0xE4 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 DUP2 KECCAK256 DUP1 SLOAD DUP4 SWAP3 SWAP1 PUSH2 0xE8A SWAP1 DUP5 SWAP1 PUSH2 0x26AC JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 DUP2 KECCAK256 DUP1 SLOAD DUP4 SWAP3 SWAP1 PUSH2 0xEB6 SWAP1 DUP5 SWAP1 PUSH2 0x26AC JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 DUP2 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0xA PUSH1 0x20 MSTORE PUSH1 0x40 DUP1 DUP3 KECCAK256 DUP1 SLOAD PUSH1 0x1 PUSH1 0xFF NOT SWAP2 DUP3 AND DUP2 OR SWAP1 SWAP3 SSTORE SWAP4 DUP11 AND DUP4 MSTORE SWAP2 KECCAK256 DUP1 SLOAD SWAP1 SWAP3 AND OR SWAP1 SSTORE PUSH2 0xEFD DUP2 PUSH1 0x2 PUSH2 0x26BF JUMP JUMPDEST PUSH1 0xB PUSH0 DUP3 DUP3 SLOAD PUSH2 0xF0D SWAP2 SWAP1 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0x5 DUP1 SLOAD PUSH1 0x1 ADD SWAP1 DUP2 SWAP1 SSTORE PUSH0 PUSH2 0xF29 BASEFEE PUSH1 0x2 PUSH2 0x26BF JUMP JUMPDEST PUSH2 0xF38 SWAP1 PUSH5 0x4A817C800 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0xF4A CALLVALUE PUSH3 0x7A120 DUP5 CALLER PUSH2 0x1903 JUMP JUMPDEST PUSH1 0x40 DUP1 MLOAD PUSH2 0x100 DUP2 ADD DUP3 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP1 DUP15 AND DUP3 MSTORE DUP13 AND PUSH1 0x20 DUP3 ADD MSTORE SWAP1 DUP2 ADD DUP7 SWAP1 MSTORE PUSH1 0xFF DUP1 DUP12 AND PUSH1 0x60 DUP4 ADD MSTORE DUP10 AND PUSH1 0x80 DUP3 ADD MSTORE SWAP1 SWAP2 POP PUSH1 0xA0 DUP2 ADD PUSH1 0x1 DUP2 MSTORE NUMBER PUSH1 0x20 DUP1 DUP4 ADD SWAP2 SWAP1 SWAP2 MSTORE PUSH1 0x40 SWAP2 DUP3 ADD DUP5 SWAP1 MSTORE PUSH0 DUP7 DUP2 MSTORE PUSH1 0x7 DUP3 MSTORE DUP3 SWAP1 KECCAK256 DUP4 MLOAD DUP2 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP2 DUP3 AND PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB NOT SWAP2 DUP3 AND OR DUP4 SSTORE SWAP3 DUP6 ADD MLOAD PUSH1 0x1 DUP4 ADD DUP1 SLOAD SWAP2 SWAP1 SWAP3 AND SWAP4 AND SWAP3 SWAP1 SWAP3 OR SWAP1 SWAP2 SSTORE SWAP1 DUP3 ADD MLOAD PUSH1 0x2 DUP3 ADD SSTORE PUSH1 0x60 DUP3 ADD MLOAD PUSH1 0x3 DUP1 DUP4 ADD DUP1 SLOAD PUSH1 0x80 DUP7 ADD MLOAD PUSH1 0xFF SWAP1 DUP2 AND PUSH2 0x100 MUL PUSH2 0xFFFF NOT SWAP1 SWAP3 AND SWAP5 AND SWAP4 SWAP1 SWAP4 OR SWAP3 SWAP1 SWAP3 OR DUP1 DUP4 SSTORE PUSH1 0xA0 DUP6 ADD MLOAD SWAP3 SWAP2 PUSH3 0xFF0000 NOT SWAP1 SWAP2 AND SWAP1 PUSH3 0x10000 SWAP1 DUP5 SWAP1 DUP2 GT ISZERO PUSH2 0x103A JUMPI PUSH2 0x103A PUSH2 0x25C0 JUMP JUMPDEST MUL OR SWAP1 SSTORE POP PUSH1 0xC0 DUP3 ADD MLOAD PUSH1 0x4 DUP3 ADD SSTORE PUSH1 0xE0 SWAP1 SWAP2 ADD MLOAD PUSH1 0x5 SWAP1 SWAP2 ADD SSTORE PUSH0 DUP2 DUP2 MSTORE PUSH1 0x8 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 SWAP2 DUP3 SWAP1 KECCAK256 DUP6 SWAP1 SSTORE DUP2 MLOAD PUSH1 0xFF DUP1 DUP13 AND DUP3 MSTORE DUP11 AND SWAP2 DUP2 ADD SWAP2 SWAP1 SWAP2 MSTORE SWAP1 DUP2 ADD DUP6 SWAP1 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP11 DUP2 AND SWAP2 SWAP1 DUP13 AND SWAP1 DUP6 SWAP1 PUSH32 0xB77F6D0D7FE2CD0B82A1A75BAB951D2C13BAF062F0E24BE650CE2E602326827A SWAP1 PUSH1 0x60 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG4 POP POP POP POP POP PUSH2 0x10DB PUSH1 0x1 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SSTORE JUMP JUMPDEST POP POP POP POP POP JUMP JUMPDEST PUSH2 0x10EA PUSH2 0x1A3A JUMP JUMPDEST PUSH2 0x10F3 DUP3 PUSH2 0x1ADE JUMP JUMPDEST PUSH2 0x10FD DUP3 DUP3 PUSH2 0x1AE8 JUMP JUMPDEST POP POP JUMP JUMPDEST PUSH0 PUSH2 0x110A PUSH2 0x1BA4 JUMP JUMPDEST POP PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2765 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SWAP1 JUMP JUMPDEST CALLER PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB PUSH32 0x0 AND EQ PUSH2 0x1196 JUMPI PUSH1 0x40 MLOAD PUSH4 0x73E64FD PUSH1 0xE2 SHL DUP2 MSTORE CALLER PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB PUSH32 0x0 AND PUSH1 0x24 DUP3 ADD MSTORE PUSH1 0x44 ADD PUSH2 0x878 JUMP JUMPDEST PUSH2 0x10FD DUP3 DUP3 PUSH2 0x1BED JUMP JUMPDEST PUSH0 PUSH2 0x11AA DUP2 PUSH2 0x1717 JUMP JUMPDEST DUP5 PUSH1 0xFF AND PUSH0 SUB PUSH2 0x11D2 JUMPI PUSH1 0x40 MLOAD PUSH4 0x5E50D4AB PUSH1 0xE1 SHL DUP2 MSTORE PUSH1 0xFF DUP7 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH2 0x3E8 PUSH2 0xFFFF DUP5 AND GT ISZERO PUSH2 0x1207 JUMPI PUSH1 0x40 MLOAD PUSH4 0x84C6B9B5 PUSH1 0xE0 SHL DUP2 MSTORE PUSH2 0xFFFF DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH2 0x3E8 PUSH1 0x24 DUP3 ADD MSTORE PUSH1 0x44 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x40 DUP1 MLOAD PUSH1 0x60 DUP1 DUP3 ADD DUP4 MSTORE DUP7 DUP3 MSTORE PUSH2 0xFFFF DUP7 DUP2 AND PUSH1 0x20 DUP1 DUP6 ADD DUP3 DUP2 MSTORE DUP9 ISZERO ISZERO DUP7 DUP9 ADD DUP2 DUP2 MSTORE PUSH1 0xFF DUP15 AND PUSH0 DUP2 DUP2 MSTORE PUSH1 0x9 DUP7 MSTORE DUP11 SWAP1 KECCAK256 SWAP9 MLOAD DUP10 SSTORE SWAP3 MLOAD PUSH1 0x1 SWAP1 SWAP9 ADD DUP1 SLOAD SWAP2 MLOAD ISZERO ISZERO PUSH3 0x10000 MUL PUSH3 0xFFFFFF NOT SWAP1 SWAP3 AND SWAP9 SWAP1 SWAP7 AND SWAP8 SWAP1 SWAP8 OR SWAP7 SWAP1 SWAP7 OR SWAP1 SWAP4 SSTORE DUP6 MLOAD DUP11 DUP2 MSTORE SWAP1 DUP2 ADD SWAP2 SWAP1 SWAP2 MSTORE SWAP4 DUP5 ADD SWAP3 SWAP1 SWAP3 MSTORE SWAP1 SWAP2 PUSH31 0x1A3607561FDD1E2A8FF98AD38BF5B3138A008224BB47F46726D3E8C1F32176 SWAP2 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG2 POP POP POP POP POP JUMP JUMPDEST PUSH0 PUSH2 0x12B8 DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH2 0x901 PUSH2 0x1E84 JUMP JUMPDEST PUSH0 SWAP2 DUP3 MSTORE PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2785 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP5 KECCAK256 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP4 SWAP1 SWAP4 AND DUP5 MSTORE SWAP2 SWAP1 MSTORE SWAP1 KECCAK256 SLOAD PUSH1 0xFF AND SWAP1 JUMP JUMPDEST PUSH2 0x12FE PUSH2 0x16C7 JUMP JUMPDEST PUSH2 0x1306 PUSH2 0x18D3 JUMP JUMPDEST DUP1 PUSH0 SUB PUSH2 0x1326 JUMPI PUSH1 0x40 MLOAD PUSH4 0x1F2A2005 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST CALLER PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 DUP2 KECCAK256 DUP1 SLOAD DUP4 SWAP3 SWAP1 PUSH2 0x1344 SWAP1 DUP5 SWAP1 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH0 SLOAD PUSH2 0x1360 SWAP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND CALLER ADDRESS DUP5 PUSH2 0x1ECC JUMP JUMPDEST PUSH1 0x40 MLOAD DUP2 DUP2 MSTORE CALLER SWAP1 PUSH32 0x2DA466A7B24304F47E87FA2E1E5A81B9831CE54FEC19055CE277CA2F39BA42C4 SWAP1 PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG2 PUSH2 0x901 PUSH1 0x1 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SSTORE JUMP JUMPDEST PUSH0 PUSH2 0x13B5 DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH2 0x13DC JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x1 DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP5 DUP2 AND PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB NOT DUP4 AND DUP2 OR SWAP1 SWAP4 SSTORE PUSH1 0x40 MLOAD SWAP2 AND SWAP2 SWAP1 DUP3 SWAP1 PUSH32 0x7E522393628591555DFDBB9C20565CCAB1B36F2AD4EB5D0A77A51E1628BB1A5A SWAP1 PUSH0 SWAP1 LOG3 POP POP POP JUMP JUMPDEST PUSH2 0x1437 DUP3 PUSH2 0x7F4 JUMP JUMPDEST PUSH2 0x1440 DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH2 0x920 DUP4 DUP4 PUSH2 0x17FB JUMP JUMPDEST PUSH2 0x1452 PUSH2 0x16C7 JUMP JUMPDEST PUSH0 DUP2 DUP2 MSTORE PUSH1 0x7 PUSH1 0x20 MSTORE PUSH1 0x40 SWAP1 KECCAK256 PUSH1 0x1 PUSH1 0x3 DUP3 DUP2 ADD SLOAD PUSH3 0x10000 SWAP1 DIV PUSH1 0xFF AND SWAP1 DUP2 GT ISZERO PUSH2 0x1480 JUMPI PUSH2 0x1480 PUSH2 0x25C0 JUMP JUMPDEST EQ PUSH2 0x14B3 JUMPI DUP2 DUP2 PUSH1 0x3 ADD PUSH1 0x2 SWAP1 SLOAD SWAP1 PUSH2 0x100 EXP SWAP1 DIV PUSH1 0xFF AND PUSH1 0x40 MLOAD PUSH4 0x6C89BB07 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH2 0x878 SWAP3 SWAP2 SWAP1 PUSH2 0x26E9 JUMP JUMPDEST DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND CALLER EQ DUP1 ISZERO SWAP1 PUSH2 0x14DA JUMPI POP PUSH1 0x1 DUP2 ADD SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND CALLER EQ ISZERO JUMPDEST ISZERO PUSH2 0x1501 JUMPI PUSH1 0x40 MLOAD PUSH4 0x1CBBD2C3 PUSH1 0xE3 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD DUP4 SWAP1 MSTORE CALLER PUSH1 0x24 DUP3 ADD MSTORE PUSH1 0x44 ADD PUSH2 0x878 JUMP JUMPDEST PUSH0 PUSH1 0x64 DUP3 PUSH1 0x4 ADD SLOAD PUSH2 0x1513 SWAP2 SWAP1 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 POP DUP1 NUMBER GT PUSH2 0x1545 JUMPI PUSH1 0x40 MLOAD PUSH4 0x5EC4CB4B PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD DUP5 SWAP1 MSTORE NUMBER PUSH1 0x24 DUP3 ADD MSTORE PUSH1 0x44 DUP2 ADD DUP3 SWAP1 MSTORE PUSH1 0x64 ADD PUSH2 0x878 JUMP JUMPDEST PUSH1 0x3 DUP3 ADD DUP1 SLOAD PUSH3 0xFF0000 NOT AND PUSH3 0x30000 OR SWAP1 SSTORE DUP2 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 DUP2 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0xA PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 DUP1 SLOAD PUSH1 0xFF NOT SWAP1 DUP2 AND SWAP1 SWAP2 SSTORE PUSH1 0x1 DUP8 ADD SLOAD DUP6 AND DUP5 MSTORE DUP2 DUP5 KECCAK256 DUP1 SLOAD SWAP1 SWAP2 AND SWAP1 SSTORE PUSH1 0x2 DUP7 ADD SLOAD DUP7 SLOAD SWAP1 SWAP5 AND DUP4 MSTORE PUSH1 0x6 SWAP1 SWAP2 MSTORE DUP2 KECCAK256 DUP1 SLOAD SWAP1 SWAP2 SWAP1 PUSH2 0x15B6 SWAP1 DUP5 SWAP1 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0x2 DUP3 ADD SLOAD PUSH1 0x1 DUP4 ADD SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x6 PUSH1 0x20 MSTORE PUSH1 0x40 DUP2 KECCAK256 DUP1 SLOAD SWAP1 SWAP2 SWAP1 PUSH2 0x15EB SWAP1 DUP5 SWAP1 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0x2 DUP1 DUP4 ADD SLOAD PUSH1 0xB DUP1 SLOAD SWAP2 SWAP1 SWAP3 MUL SWAP1 SUB SWAP1 SSTORE PUSH1 0x40 MLOAD DUP4 SWAP1 PUSH32 0xE6869595D58C61AA991D00ACB41AC260A2D3B5A40D58255F6AAD94A14C2804A7 SWAP1 PUSH0 SWAP1 LOG2 POP POP PUSH2 0x901 PUSH1 0x1 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SSTORE JUMP JUMPDEST PUSH0 PUSH2 0x164E DUP2 PUSH2 0x1717 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH2 0x1675 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD92E233D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x4 DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP5 DUP2 AND PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB NOT DUP4 AND DUP2 OR SWAP1 SWAP4 SSTORE PUSH1 0x40 MLOAD SWAP2 AND SWAP2 SWAP1 DUP3 SWAP1 PUSH32 0x3D849F555610C4AFDF70E6909AA52E03E92B62A343C68CE954F9E8B3A28E5A71 SWAP1 PUSH0 SWAP1 LOG3 POP POP POP JUMP JUMPDEST PUSH2 0x16CF PUSH2 0x1F02 JUMP JUMPDEST PUSH1 0x2 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SSTORE JUMP JUMPDEST PUSH2 0x16EF DUP4 DUP4 DUP4 PUSH1 0x1 PUSH2 0x1F31 JUMP JUMPDEST PUSH2 0xBFB JUMPI PUSH1 0x40 MLOAD PUSH4 0x5274AFE7 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH2 0x901 DUP2 CALLER PUSH2 0x1F93 JUMP JUMPDEST PUSH0 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2785 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE PUSH2 0x173A DUP5 DUP5 PUSH2 0x12C0 JUMP JUMPDEST PUSH2 0x17B9 JUMPI PUSH0 DUP5 DUP2 MSTORE PUSH1 0x20 DUP3 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND DUP5 MSTORE SWAP1 SWAP2 MSTORE SWAP1 KECCAK256 DUP1 SLOAD PUSH1 0xFF NOT AND PUSH1 0x1 OR SWAP1 SSTORE PUSH2 0x176F CALLER SWAP1 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP4 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP6 PUSH32 0x2F8788117E7EFF1D82E926EC794901D17C78024A50270940304540A733656F0D PUSH1 0x40 MLOAD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG4 PUSH1 0x1 SWAP2 POP POP PUSH2 0x7EE JUMP JUMPDEST PUSH0 SWAP2 POP POP PUSH2 0x7EE JUMP JUMPDEST POP SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 DUP1 PUSH32 0xF0C57E16840DF040F15088DC2F81FE391C3923BEC73E23A9662EFC9C229C6A00 PUSH2 0x7EE JUMP JUMPDEST PUSH2 0x17F9 PUSH2 0x1FCC JUMP JUMPDEST JUMP JUMPDEST PUSH0 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2785 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE PUSH2 0x1814 DUP5 DUP5 PUSH2 0x12C0 JUMP JUMPDEST ISZERO PUSH2 0x17B9 JUMPI PUSH0 DUP5 DUP2 MSTORE PUSH1 0x20 DUP3 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 AND DUP1 DUP6 MSTORE SWAP3 MSTORE DUP1 DUP4 KECCAK256 DUP1 SLOAD PUSH1 0xFF NOT AND SWAP1 SSTORE MLOAD CALLER SWAP3 DUP8 SWAP2 PUSH32 0xF6391F5C32D9C69D2A47EA670B442974B53935D1EDC7FD64EB21E047A839171B SWAP2 SWAP1 LOG4 PUSH1 0x1 SWAP2 POP POP PUSH2 0x7EE JUMP JUMPDEST PUSH2 0x187C PUSH2 0x1FF1 JUMP JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27A5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE DUP1 SLOAD PUSH1 0xFF NOT AND DUP2 SSTORE PUSH32 0x5DB9EE0A495BF2E6FF9C91A7834C1BA4FDD244A5E8AA4E537BD38AEAE4B073AA CALLER JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 SWAP2 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG1 POP JUMP JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27A5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SLOAD PUSH1 0xFF AND ISZERO PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0xD93C0665 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH0 PUSH0 PUSH0 PUSH32 0x0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP8 DUP8 DUP8 DUP8 PUSH1 0x40 MLOAD PUSH1 0x24 ADD PUSH2 0x1960 SWAP4 SWAP3 SWAP2 SWAP1 SWAP3 DUP4 MSTORE PUSH1 0x20 DUP4 ADD SWAP2 SWAP1 SWAP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH1 0x40 DUP3 ADD MSTORE PUSH1 0x60 ADD SWAP1 JUMP JUMPDEST PUSH1 0x40 DUP1 MLOAD PUSH1 0x1F NOT DUP2 DUP5 SUB ADD DUP2 MSTORE SWAP2 DUP2 MSTORE PUSH1 0x20 DUP3 ADD DUP1 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xE0 SHL SUB AND PUSH4 0x30AC5E0B PUSH1 0xE2 SHL OR SWAP1 MSTORE MLOAD PUSH2 0x1995 SWAP2 SWAP1 PUSH2 0x26FD JUMP JUMPDEST PUSH0 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 DUP6 DUP8 GAS CALL SWAP3 POP POP POP RETURNDATASIZE DUP1 PUSH0 DUP2 EQ PUSH2 0x19CF JUMPI PUSH1 0x40 MLOAD SWAP2 POP PUSH1 0x1F NOT PUSH1 0x3F RETURNDATASIZE ADD AND DUP3 ADD PUSH1 0x40 MSTORE RETURNDATASIZE DUP3 MSTORE RETURNDATASIZE PUSH0 PUSH1 0x20 DUP5 ADD RETURNDATACOPY PUSH2 0x19D4 JUMP JUMPDEST PUSH1 0x60 SWAP2 POP JUMPDEST POP SWAP2 POP SWAP2 POP DUP2 PUSH2 0x1A1B JUMPI PUSH1 0x40 MLOAD PUSH3 0x461BCD PUSH1 0xE5 SHL DUP2 MSTORE PUSH1 0x20 PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x12 PUSH1 0x24 DUP3 ADD MSTORE PUSH18 0x159491881C995C5D595CDD0819985A5B1959 PUSH1 0x72 SHL PUSH1 0x44 DUP3 ADD MSTORE PUSH1 0x64 ADD PUSH2 0x878 JUMP JUMPDEST DUP1 DUP1 PUSH1 0x20 ADD SWAP1 MLOAD DUP2 ADD SWAP1 PUSH2 0x1A2F SWAP2 SWAP1 PUSH2 0x2713 JUMP JUMPDEST SWAP8 SWAP7 POP POP POP POP POP POP POP JUMP JUMPDEST ADDRESS PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB PUSH32 0x0 AND EQ DUP1 PUSH2 0x1AC0 JUMPI POP PUSH32 0x0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH2 0x1AB4 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2765 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND EQ ISZERO JUMPDEST ISZERO PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0x703E46DD PUSH1 0xE1 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH0 PUSH2 0x10FD DUP2 PUSH2 0x1717 JUMP JUMPDEST DUP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH4 0x52D1902D PUSH1 0x40 MLOAD DUP2 PUSH4 0xFFFFFFFF AND PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x20 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 DUP7 GAS STATICCALL SWAP3 POP POP POP DUP1 ISZERO PUSH2 0x1B42 JUMPI POP PUSH1 0x40 DUP1 MLOAD PUSH1 0x1F RETURNDATASIZE SWAP1 DUP2 ADD PUSH1 0x1F NOT AND DUP3 ADD SWAP1 SWAP3 MSTORE PUSH2 0x1B3F SWAP2 DUP2 ADD SWAP1 PUSH2 0x2713 JUMP JUMPDEST PUSH1 0x1 JUMPDEST PUSH2 0x1B6A JUMPI PUSH1 0x40 MLOAD PUSH4 0x4C9C8CE3 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2765 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE DUP2 EQ PUSH2 0x1B9A JUMPI PUSH1 0x40 MLOAD PUSH4 0x2A875269 PUSH1 0xE2 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD DUP3 SWAP1 MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH2 0xBFB DUP4 DUP4 PUSH2 0x2020 JUMP JUMPDEST ADDRESS PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB PUSH32 0x0 AND EQ PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0x703E46DD PUSH1 0xE1 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0x1BF5 PUSH2 0x16C7 JUMP JUMPDEST PUSH0 DUP3 DUP2 MSTORE PUSH1 0x8 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 SLOAD DUP1 DUP5 MSTORE PUSH1 0x7 SWAP1 SWAP3 MSTORE SWAP1 SWAP2 KECCAK256 PUSH1 0x1 PUSH1 0x3 DUP3 DUP2 ADD SLOAD PUSH3 0x10000 SWAP1 DIV PUSH1 0xFF AND SWAP1 DUP2 GT ISZERO PUSH2 0x1C32 JUMPI PUSH2 0x1C32 PUSH2 0x25C0 JUMP JUMPDEST EQ PUSH2 0x1C3E JUMPI POP POP PUSH2 0x1E6E JUMP JUMPDEST PUSH1 0x1 SLOAD PUSH1 0x3 DUP3 ADD SLOAD PUSH1 0x40 MLOAD PUSH4 0x2C76AE6B PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0xFF SWAP1 SWAP2 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 DUP2 ADD DUP6 SWAP1 MSTORE PUSH0 SWAP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 PUSH4 0x2C76AE6B SWAP1 PUSH1 0x44 ADD PUSH1 0x20 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 DUP7 GAS STATICCALL ISZERO DUP1 ISZERO PUSH2 0x1C94 JUMPI RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY RETURNDATASIZE PUSH0 REVERT JUMPDEST POP POP POP POP PUSH1 0x40 MLOAD RETURNDATASIZE PUSH1 0x1F NOT PUSH1 0x1F DUP3 ADD AND DUP3 ADD DUP1 PUSH1 0x40 MSTORE POP DUP2 ADD SWAP1 PUSH2 0x1CB8 SWAP2 SWAP1 PUSH2 0x272A JUMP JUMPDEST PUSH1 0x3 DUP4 ADD SLOAD PUSH2 0x100 SWAP1 DIV PUSH1 0xFF SWAP1 DUP2 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x9 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 DUP2 MLOAD PUSH1 0x60 DUP2 ADD DUP4 MSTORE DUP2 SLOAD DUP2 MSTORE PUSH1 0x1 SWAP1 SWAP2 ADD SLOAD PUSH2 0xFFFF DUP2 AND SWAP4 DUP3 ADD SWAP4 SWAP1 SWAP4 MSTORE PUSH3 0x10000 SWAP1 SWAP3 DIV SWAP1 SWAP4 AND ISZERO ISZERO SWAP3 DUP2 ADD SWAP3 SWAP1 SWAP3 MSTORE PUSH1 0x2 DUP1 DUP7 ADD SLOAD SWAP4 SWAP5 POP SWAP2 SWAP3 SWAP1 SWAP2 PUSH2 0x1D1F SWAP2 SWAP1 PUSH2 0x26BF JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x2710 DUP4 PUSH1 0x20 ADD MLOAD PUSH2 0xFFFF AND DUP4 PUSH2 0x1D39 SWAP2 SWAP1 PUSH2 0x26BF JUMP JUMPDEST PUSH2 0x1D43 SWAP2 SWAP1 PUSH2 0x2745 JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x1D50 DUP3 DUP5 PUSH2 0x26AC JUMP JUMPDEST SWAP1 POP PUSH0 DUP6 PUSH1 0xFF AND PUSH1 0x1 EQ PUSH2 0x1D71 JUMPI PUSH1 0x1 DUP8 ADD SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH2 0x1D7D JUMP JUMPDEST DUP7 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND JUMPDEST PUSH1 0x3 DUP9 ADD DUP1 SLOAD PUSH3 0xFF0000 NOT AND PUSH3 0x20000 OR SWAP1 SSTORE DUP8 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 DUP2 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0xA PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 DUP1 SLOAD PUSH1 0xFF NOT SWAP1 DUP2 AND SWAP1 SWAP2 SSTORE PUSH1 0x1 DUP14 ADD SLOAD DUP6 AND DUP5 MSTORE DUP2 DUP5 KECCAK256 DUP1 SLOAD SWAP1 SWAP2 AND SWAP1 SSTORE SWAP3 DUP5 AND DUP3 MSTORE PUSH1 0x6 SWAP1 MSTORE SWAP1 DUP2 KECCAK256 DUP1 SLOAD SWAP3 SWAP4 POP DUP5 SWAP3 SWAP1 SWAP2 SWAP1 PUSH2 0x1DEC SWAP1 DUP5 SWAP1 PUSH2 0x26D6 JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0xB DUP1 SLOAD DUP6 SWAP1 SUB SWAP1 SSTORE DUP3 ISZERO PUSH2 0x1E09 JUMPI PUSH2 0x1E09 DUP4 PUSH2 0x2075 JUMP JUMPDEST PUSH1 0x3 DUP8 ADD SLOAD PUSH1 0x40 DUP1 MLOAD DUP12 DUP2 MSTORE PUSH1 0xFF SWAP1 SWAP3 AND PUSH1 0x20 DUP4 ADD MSTORE DUP2 ADD DUP4 SWAP1 MSTORE PUSH1 0x60 DUP2 ADD DUP5 SWAP1 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND SWAP1 DUP10 SWAP1 PUSH32 0x14E1B533622198E7AF6B13F7F6B172286C3DF836C569643F342379B691C815C1 SWAP1 PUSH1 0x80 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG3 POP POP POP POP POP POP POP POP JUMPDEST PUSH2 0x10FD PUSH1 0x1 PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SSTORE JUMP JUMPDEST PUSH2 0x1E8C PUSH2 0x18D3 JUMP JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27A5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE DUP1 SLOAD PUSH1 0xFF NOT AND PUSH1 0x1 OR DUP2 SSTORE PUSH32 0x62E78CEA01BEE320CD4E420270B5EA74000D11B0C9F74754EBDBFC544B05A258 CALLER PUSH2 0x18B5 JUMP JUMPDEST PUSH2 0x1EDA DUP5 DUP5 DUP5 DUP5 PUSH1 0x1 PUSH2 0x211A JUMP JUMPDEST PUSH2 0x920 JUMPI PUSH1 0x40 MLOAD PUSH4 0x5274AFE7 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP6 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27C5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SLOAD PUSH1 0x2 SUB PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0x3EE5AEB5 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH1 0x40 MLOAD PUSH4 0xA9059CBB PUSH1 0xE0 SHL PUSH0 DUP2 DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP7 AND PUSH1 0x4 MSTORE PUSH1 0x24 DUP6 SWAP1 MSTORE SWAP2 PUSH1 0x20 DUP4 PUSH1 0x44 DUP2 DUP1 DUP12 GAS CALL SWAP3 POP PUSH1 0x1 PUSH0 MLOAD EQ DUP4 AND PUSH2 0x1F87 JUMPI DUP4 DUP4 ISZERO AND ISZERO PUSH2 0x1F7B JUMPI RETURNDATASIZE PUSH0 DUP3 RETURNDATACOPY RETURNDATASIZE DUP2 REVERT JUMPDEST PUSH0 DUP8 EXTCODESIZE GT RETURNDATASIZE ISZERO AND DUP4 AND SWAP3 POP JUMPDEST PUSH1 0x40 MSTORE POP SWAP5 SWAP4 POP POP POP POP JUMP JUMPDEST PUSH2 0x1F9D DUP3 DUP3 PUSH2 0x12C0 JUMP JUMPDEST PUSH2 0x10FD JUMPI PUSH1 0x40 MLOAD PUSH4 0xE2517D3F PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 DUP2 ADD DUP4 SWAP1 MSTORE PUSH1 0x44 ADD PUSH2 0x878 JUMP JUMPDEST PUSH2 0x1FD4 PUSH2 0x2187 JUMP JUMPDEST PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0x1AFCD79F PUSH1 0xE3 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x27A5 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE SLOAD PUSH1 0xFF AND PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0x8DFC202B PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0x2029 DUP3 PUSH2 0x21A0 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND SWAP1 PUSH32 0xBC7CD75A20EE27FD9ADEBAB32041F755214DBC6BFFA90CC0225B39DA2E5C2D3B SWAP1 PUSH0 SWAP1 LOG2 DUP1 MLOAD ISZERO PUSH2 0x206D JUMPI PUSH2 0xBFB DUP3 DUP3 PUSH2 0x2203 JUMP JUMPDEST PUSH2 0x10FD PUSH2 0x229C JUMP JUMPDEST PUSH0 PUSH2 0x2710 PUSH2 0x2085 DUP4 PUSH2 0x7D0 PUSH2 0x26BF JUMP JUMPDEST PUSH2 0x208F SWAP2 SWAP1 PUSH2 0x2745 JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x2710 PUSH2 0x20A1 DUP5 PUSH2 0x7D0 PUSH2 0x26BF JUMP JUMPDEST PUSH2 0x20AB SWAP2 SWAP1 PUSH2 0x2745 JUMP JUMPDEST SWAP1 POP PUSH0 DUP2 PUSH2 0x20B9 DUP5 DUP7 PUSH2 0x26AC JUMP JUMPDEST PUSH2 0x20C3 SWAP2 SWAP1 PUSH2 0x26AC JUMP JUMPDEST PUSH1 0x2 SLOAD PUSH0 SLOAD SWAP2 SWAP3 POP PUSH2 0x20E2 SWAP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 DUP2 AND SWAP2 AND DUP6 PUSH2 0x16E2 JUMP JUMPDEST PUSH1 0x3 SLOAD PUSH0 SLOAD PUSH2 0x20FE SWAP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP2 DUP3 AND SWAP2 AND DUP5 PUSH2 0x16E2 JUMP JUMPDEST PUSH1 0x4 SLOAD PUSH0 SLOAD PUSH2 0x920 SWAP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP2 DUP3 AND SWAP2 AND DUP4 PUSH2 0x16E2 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH4 0x23B872DD PUSH1 0xE0 SHL PUSH0 DUP2 DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP8 DUP2 AND PUSH1 0x4 MSTORE DUP7 AND PUSH1 0x24 MSTORE PUSH1 0x44 DUP6 SWAP1 MSTORE SWAP2 PUSH1 0x20 DUP4 PUSH1 0x64 DUP2 DUP1 DUP13 GAS CALL SWAP3 POP PUSH1 0x1 PUSH0 MLOAD EQ DUP4 AND PUSH2 0x2176 JUMPI DUP4 DUP4 ISZERO AND ISZERO PUSH2 0x216A JUMPI RETURNDATASIZE PUSH0 DUP3 RETURNDATACOPY RETURNDATASIZE DUP2 REVERT JUMPDEST PUSH0 DUP9 EXTCODESIZE GT RETURNDATASIZE ISZERO AND DUP4 AND SWAP3 POP JUMPDEST PUSH1 0x40 MSTORE POP PUSH0 PUSH1 0x60 MSTORE SWAP6 SWAP5 POP POP POP POP POP JUMP JUMPDEST PUSH0 PUSH2 0x2190 PUSH2 0x17C9 JUMP JUMPDEST SLOAD PUSH1 0x1 PUSH1 0x40 SHL SWAP1 DIV PUSH1 0xFF AND SWAP2 SWAP1 POP JUMP JUMPDEST DUP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND EXTCODESIZE PUSH0 SUB PUSH2 0x21D5 JUMPI PUSH1 0x40 MLOAD PUSH4 0x4C9C8CE3 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST PUSH0 MLOAD PUSH1 0x20 PUSH2 0x2765 PUSH0 CODECOPY PUSH0 MLOAD SWAP1 PUSH0 MSTORE DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB NOT AND PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP3 SWAP1 SWAP3 AND SWAP2 SWAP1 SWAP2 OR SWAP1 SSTORE JUMP JUMPDEST PUSH1 0x60 PUSH0 PUSH2 0x2210 DUP5 DUP5 PUSH2 0x22BB JUMP JUMPDEST SWAP1 POP DUP1 DUP1 ISZERO PUSH2 0x2231 JUMPI POP PUSH0 RETURNDATASIZE GT DUP1 PUSH2 0x2231 JUMPI POP PUSH0 DUP5 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND EXTCODESIZE GT JUMPDEST ISZERO PUSH2 0x2246 JUMPI PUSH2 0x223E PUSH2 0x22CE JUMP JUMPDEST SWAP2 POP POP PUSH2 0x7EE JUMP JUMPDEST DUP1 ISZERO PUSH2 0x2270 JUMPI PUSH1 0x40 MLOAD PUSH4 0x9996B315 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP6 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x878 JUMP JUMPDEST RETURNDATASIZE ISZERO PUSH2 0x2283 JUMPI PUSH2 0x227E PUSH2 0x22E7 JUMP JUMPDEST PUSH2 0x17C2 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH4 0xD6BDA275 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST CALLVALUE ISZERO PUSH2 0x17F9 JUMPI PUSH1 0x40 MLOAD PUSH4 0xB398979F PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH0 PUSH0 PUSH0 DUP4 MLOAD PUSH1 0x20 DUP6 ADD DUP7 GAS DELEGATECALL SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH1 0x40 MLOAD RETURNDATASIZE DUP2 MSTORE RETURNDATASIZE PUSH0 PUSH1 0x20 DUP4 ADD RETURNDATACOPY RETURNDATASIZE PUSH1 0x20 ADD DUP2 ADD PUSH1 0x40 MSTORE SWAP1 JUMP JUMPDEST PUSH1 0x40 MLOAD RETURNDATASIZE PUSH0 DUP3 RETURNDATACOPY RETURNDATASIZE DUP2 REVERT JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x2302 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 CALLDATALOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xE0 SHL SUB NOT DUP2 AND DUP2 EQ PUSH2 0x2319 JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x2330 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP CALLDATALOAD SWAP2 SWAP1 POP JUMP JUMPDEST DUP1 CALLDATALOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND DUP2 EQ PUSH2 0x234D JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x2362 JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x2319 DUP3 PUSH2 0x2337 JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x237C JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP3 CALLDATALOAD SWAP2 POP PUSH2 0x238C PUSH1 0x20 DUP5 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP1 POP SWAP3 POP SWAP3 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH0 PUSH0 PUSH0 PUSH0 PUSH1 0xE0 DUP9 DUP11 SUB SLT ISZERO PUSH2 0x23AB JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x23B4 DUP9 PUSH2 0x2337 JUMP JUMPDEST SWAP7 POP PUSH2 0x23C2 PUSH1 0x20 DUP10 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP6 POP PUSH2 0x23D0 PUSH1 0x40 DUP10 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP5 POP PUSH2 0x23DE PUSH1 0x60 DUP10 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP4 POP PUSH2 0x23EC PUSH1 0x80 DUP10 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP3 POP PUSH2 0x23FA PUSH1 0xA0 DUP10 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP2 POP PUSH2 0x2408 PUSH1 0xC0 DUP10 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP1 POP SWAP3 SWAP6 SWAP9 SWAP2 SWAP5 SWAP8 POP SWAP3 SWAP6 POP JUMP JUMPDEST PUSH1 0xFF DUP2 AND DUP2 EQ PUSH2 0x901 JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH0 PUSH0 PUSH0 PUSH0 PUSH1 0x80 DUP6 DUP8 SUB SLT ISZERO PUSH2 0x2437 JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x2440 DUP6 PUSH2 0x2337 JUMP JUMPDEST SWAP4 POP PUSH2 0x244E PUSH1 0x20 DUP7 ADD PUSH2 0x2337 JUMP JUMPDEST SWAP3 POP PUSH1 0x40 DUP6 ADD CALLDATALOAD PUSH2 0x245E DUP2 PUSH2 0x2416 JUMP JUMPDEST SWAP2 POP PUSH1 0x60 DUP6 ADD CALLDATALOAD PUSH2 0x246E DUP2 PUSH2 0x2416 JUMP JUMPDEST SWAP4 SWAP7 SWAP3 SWAP6 POP SWAP1 SWAP4 POP POP JUMP JUMPDEST PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x41 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x249E JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x24A7 DUP4 PUSH2 0x2337 JUMP JUMPDEST SWAP2 POP PUSH1 0x20 DUP4 ADD CALLDATALOAD PUSH8 0xFFFFFFFFFFFFFFFF DUP2 GT ISZERO PUSH2 0x24C2 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP4 ADD PUSH1 0x1F DUP2 ADD DUP6 SGT PUSH2 0x24D2 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 CALLDATALOAD PUSH8 0xFFFFFFFFFFFFFFFF DUP2 GT ISZERO PUSH2 0x24EC JUMPI PUSH2 0x24EC PUSH2 0x2479 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1F DUP3 ADD PUSH1 0x1F NOT SWAP1 DUP2 AND PUSH1 0x3F ADD AND DUP2 ADD PUSH8 0xFFFFFFFFFFFFFFFF DUP2 GT DUP3 DUP3 LT OR ISZERO PUSH2 0x251B JUMPI PUSH2 0x251B PUSH2 0x2479 JUMP JUMPDEST PUSH1 0x40 MSTORE DUP2 DUP2 MSTORE DUP3 DUP3 ADD PUSH1 0x20 ADD DUP8 LT ISZERO PUSH2 0x2532 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 PUSH1 0x20 DUP5 ADD PUSH1 0x20 DUP4 ADD CALLDATACOPY PUSH0 PUSH1 0x20 DUP4 DUP4 ADD ADD MSTORE DUP1 SWAP4 POP POP POP POP SWAP3 POP SWAP3 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x2562 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP POP DUP1 CALLDATALOAD SWAP3 PUSH1 0x20 SWAP1 SWAP2 ADD CALLDATALOAD SWAP2 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH0 PUSH1 0x80 DUP6 DUP8 SUB SLT ISZERO PUSH2 0x2584 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP5 CALLDATALOAD PUSH2 0x258F DUP2 PUSH2 0x2416 JUMP JUMPDEST SWAP4 POP PUSH1 0x20 DUP6 ADD CALLDATALOAD SWAP3 POP PUSH1 0x40 DUP6 ADD CALLDATALOAD PUSH2 0xFFFF DUP2 AND DUP2 EQ PUSH2 0x25AC JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP2 POP PUSH1 0x60 DUP6 ADD CALLDATALOAD DUP1 ISZERO ISZERO DUP2 EQ PUSH2 0x246E JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x21 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST PUSH1 0x4 DUP2 LT PUSH2 0x25F0 JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x21 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST SWAP1 MSTORE JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP10 DUP2 AND DUP3 MSTORE DUP9 AND PUSH1 0x20 DUP3 ADD MSTORE PUSH1 0x40 DUP2 ADD DUP8 SWAP1 MSTORE PUSH1 0xFF DUP7 DUP2 AND PUSH1 0x60 DUP4 ADD MSTORE DUP6 AND PUSH1 0x80 DUP3 ADD MSTORE PUSH2 0x100 DUP2 ADD PUSH2 0x2632 PUSH1 0xA0 DUP4 ADD DUP7 PUSH2 0x25D4 JUMP JUMPDEST PUSH1 0xC0 DUP3 ADD SWAP4 SWAP1 SWAP4 MSTORE PUSH1 0xE0 ADD MSTORE SWAP7 SWAP6 POP POP POP POP POP POP JUMP JUMPDEST PUSH1 0x20 DUP2 MSTORE PUSH0 DUP3 MLOAD DUP1 PUSH1 0x20 DUP5 ADD MSTORE DUP1 PUSH1 0x20 DUP6 ADD PUSH1 0x40 DUP6 ADD MCOPY PUSH0 PUSH1 0x40 DUP3 DUP6 ADD ADD MSTORE PUSH1 0x40 PUSH1 0x1F NOT PUSH1 0x1F DUP4 ADD AND DUP5 ADD ADD SWAP2 POP POP SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x268D JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 CALLDATALOAD PUSH2 0x2319 DUP2 PUSH2 0x2416 JUMP JUMPDEST PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x11 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST DUP2 DUP2 SUB DUP2 DUP2 GT ISZERO PUSH2 0x7EE JUMPI PUSH2 0x7EE PUSH2 0x2698 JUMP JUMPDEST DUP1 DUP3 MUL DUP2 ISZERO DUP3 DUP3 DIV DUP5 EQ OR PUSH2 0x7EE JUMPI PUSH2 0x7EE PUSH2 0x2698 JUMP JUMPDEST DUP1 DUP3 ADD DUP1 DUP3 GT ISZERO PUSH2 0x7EE JUMPI PUSH2 0x7EE PUSH2 0x2698 JUMP JUMPDEST DUP3 DUP2 MSTORE PUSH1 0x40 DUP2 ADD PUSH2 0x2319 PUSH1 0x20 DUP4 ADD DUP5 PUSH2 0x25D4 JUMP JUMPDEST PUSH0 DUP3 MLOAD DUP1 PUSH1 0x20 DUP6 ADD DUP5 MCOPY PUSH0 SWAP3 ADD SWAP2 DUP3 MSTORE POP SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x2723 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP MLOAD SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x273A JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 MLOAD PUSH2 0x2319 DUP2 PUSH2 0x2416 JUMP JUMPDEST PUSH0 DUP3 PUSH2 0x275F JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x12 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST POP DIV SWAP1 JUMP INVALID CALLDATASIZE ADDMOD SWAP5 LOG1 EXTCODESIZE LOG1 LOG3 0x21 MOD PUSH8 0xC828492DB98DCA3E KECCAK256 PUSH23 0xCC3735A920A3CA505D382BBC02DD7BC7DEC4DCEEDDA775 0xE5 DUP14 0xD5 COINBASE 0xE0 DUP11 GT PUSH13 0x6C53815C0BD028192F7B626800 0xCD MCOPY 0xD1 TLOAD PUSH15 0x187E77E9AEE88184C21F4F2182AB58 0x27 0xCB EXTCODESIZE PUSH31 0x7FBEDCD63F033009B779B17422D0DF92223018B32B4D1FA46E071723D6817 0xE2 BASEFEE PUSH14 0x3BECC55F00A264697066735822 SLT KECCAK256 LOG4 0xC5 0xDF 0xB9 MLOAD 0xD7 COINBASE 0xA8 0x1F DELEGATECALL 0x29 0x4F GT NUMBER SWAP6 SWAP10 0xA8 LOG0 0x22 0xDC 0x28 0x4F 0xD3 DUP15 PUSH23 0x7B67679FD7549B64736F6C634300081C00330000000000 ",
      "sourceMap": "1504:15946:27:-:0;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;3441:202:0;;;;;;;;;;-1:-1:-1;3441:202:0;;;;;:::i;:::-;;:::i;:::-;;;470:14:33;;463:22;445:41;;433:2;418:18;3441:202:0;;;;;;;;3514:29:27;;;;;;;;;;-1:-1:-1;3514:29:27;;;;-1:-1:-1;;;;;3514:29:27;;;;;;-1:-1:-1;;;;;661:32:33;;;643:51;;631:2;616:18;3514:29:27;497:203:33;3550:26:27;;;;;;;;;;;;;;;;;;;851:25:33;;;839:2;824:18;3550:26:27;705:177:33;4757:191:0;;;;;;;;;;-1:-1:-1;4757:191:0;;;;;:::i;:::-;;:::i;3583:43:27:-;;;;;;;;;;-1:-1:-1;3583:43:27;;;;;:::i;:::-;;;;;;;;;;;;;;8663:439;;;;;;;;;;-1:-1:-1;8663:439:27;;;;;:::i;:::-;;:::i;:::-;;5244:136:0;;;;;;;;;;-1:-1:-1;5244:136:0;;;;;:::i;:::-;;:::i;6787:984:27:-;;;;;;;;;;-1:-1:-1;6787:984:27;;;;;:::i;:::-;;:::i;6346:245:0:-;;;;;;;;;;-1:-1:-1;6346:245:0;;;;;:::i;:::-;;:::i;3781:38:27:-;;;;;;;;;;-1:-1:-1;3781:38:27;;;;;:::i;:::-;;;;;;;;;;;;;;;;3207:18;;;;;;;;;;-1:-1:-1;3207:18:27;;;;-1:-1:-1;;;;;3207:18:27;;;16345:84;;;;;;;;;;;;;:::i;10910:1805::-;;;;;;:::i;:::-;;:::i;3327:29::-;;;;;;;;;;-1:-1:-1;3327:29:27;;;;-1:-1:-1;;;;;3327:29:27;;;3911:214:15;;;;;;:::i;:::-;;:::i;3466:126::-;;;;;;;;;;;;;:::i;926:262:32:-;;;;;;;;;;-1:-1:-1;926:262:32;;;;;:::i;:::-;;:::i;2517:145:3:-;;;;;;;;;;-1:-1:-1;;;;;;;;;;;;2646:9:3;;;2517:145;;2229:42:27;;;;;;;;;;;;2268:3;2229:42;;14849:434;;;;;;;;;;-1:-1:-1;14849:434:27;;;;;:::i;:::-;;:::i;16211:80::-;;;;;;;;;;;;;:::i;3632:37::-;;;;;;;;;;-1:-1:-1;3632:37:27;;;;;:::i;:::-;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;-1:-1:-1;;;;;3632:37:27;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;:::i;3730:207:0:-;;;;;;;;;;-1:-1:-1;3730:207:0;;;;;:::i;:::-;;:::i;2338:49::-;;;;;;;;;;-1:-1:-1;2338:49:0;2383:4;2338:49;;3882:26:27;;;;;;;;;;;;;;;;2576:95:32;;;;;;;;;;-1:-1:-1;2649:15:32;2576:95;;1732:58:15;;;;;;;;;;;;;;;;;;;;;;;;;-1:-1:-1;;;1732:58:15;;;;;;;;;;;;:::i;8174:274:27:-;;;;;;;;;;-1:-1:-1;8174:274:27;;;;;:::i;:::-;;:::i;15441:268::-;;;;;;;;;;-1:-1:-1;15441:268:27;;;;;:::i;:::-;;:::i;3418:34::-;;;;;;;;;;-1:-1:-1;3418:34:27;;;;-1:-1:-1;;;;;3418:34:27;;;3734:41;;;;;;;;;;-1:-1:-1;3734:41:27;;;;;:::i;:::-;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;7955:25:33;;;8028:6;8016:19;;;8011:2;7996:18;;7989:47;8079:14;8072:22;8052:18;;;8045:50;7943:2;7928:18;3734:41:27;7761:340:33;3675:53:27;;;;;;;;;;-1:-1:-1;3675:53:27;;;;;:::i;:::-;;;;;;;;;;;;;;5660:138:0;;;;;;;;;;-1:-1:-1;5660:138:0;;;;;:::i;:::-;;:::i;2338:41:27:-;;;;;;;;;;;;2375:4;2338:41;;;;;8280:6:33;8268:19;;;8250:38;;8238:2;8223:18;2338:41:27;8106:188:33;9379:903:27;;;;;;;;;;-1:-1:-1;9379:903:27;;;;;:::i;:::-;;:::i;15852:268::-;;;;;;;;;;-1:-1:-1;15852:268:27;;;;;:::i;:::-;;:::i;3231:27::-;;;;;;;;;;-1:-1:-1;3231:27:27;;;;-1:-1:-1;;;;;3231:27:27;;;1884:66;;;;;;;;;;;;1924:26;1884:66;;3441:202:0;3526:4;-1:-1:-1;;;;;;3549:47:0;;-1:-1:-1;;;3549:47:0;;:87;;-1:-1:-1;;;;;;;;;;1119:40:4;;;3600:36:0;3542:94;3441:202;-1:-1:-1;;3441:202:0:o;4757:191::-;4822:7;4917:14;;;-1:-1:-1;;;;;;;;;;;4917:14:0;;;;;:24;;;;4757:191::o;8663:439:27:-;3023:21:24;:19;:21::i;:::-;8733:6:27::1;8743:1;8733:11:::0;8729:36:::1;;8753:12;;-1:-1:-1::0;;;8753:12:27::1;;;;;;;;;;;8729:36;8798:10;8775:11;8789:20:::0;;;:8:::1;:20;::::0;;;;;8823:12;;::::1;8819:69;;;8844:44;::::0;-1:-1:-1;;;8844:44:27;;8864:10:::1;8844:44;::::0;::::1;8501:51:33::0;8568:18;;;8561:34;;;8611:18;;;8604:34;;;8474:18;;8844:44:27::1;;;;;;;;8819:69;8967:12;8973:6:::0;8967:3;:12:::1;:::i;:::-;8953:10;8944:20;::::0;;;:8:::1;:20;::::0;;;;:35;;;;9013:4;;:37:::1;::::0;-1:-1:-1;;;;;9013:4:27;;::::1;::::0;9043:6;9013:17:::1;:37::i;:::-;9066:29;::::0;851:25:33;;;9076:10:27::1;::::0;9066:29:::1;::::0;839:2:33;824:18;9066:29:27::1;;;;;;;8719:383;3065:20:24::0;2365:1;-1:-1:-1;;;;;;;;;;;3972:62:24;3749:292;3065:20;8663:439:27;:::o;5244:136:0:-;5318:18;5331:4;5318:12;:18::i;:::-;3212:16;3223:4;3212:10;:16::i;:::-;5348:25:::1;5359:4;5365:7;5348:10;:25::i;:::-;;5244:136:::0;;;:::o;6787:984:27:-;4158:30:14;4191:26;:24;:26::i;:::-;4302:15;;4158:59;;-1:-1:-1;4302:15:14;-1:-1:-1;;;4302:15:14;;;4301:16;;4348:14;;4279:19;4724:16;;:34;;;;;4744:14;4724:34;4704:54;;4768:17;4788:11;:16;;4803:1;4788:16;:50;;;;-1:-1:-1;4816:4:14;4808:25;:30;4788:50;4768:70;;4854:12;4853:13;:30;;;;;4871:12;4870:13;4853:30;4849:91;;;4906:23;;-1:-1:-1;;;4906:23:14;;;;;;;;;;;4849:91;4949:18;;-1:-1:-1;;4949:18:14;4966:1;4949:18;;;4977:67;;;;5011:22;;-1:-1:-1;;;;5011:22:14;-1:-1:-1;;;5011:22:14;;;4977:67;-1:-1:-1;;;;;7033:20:27;::::1;7029:46;;7062:13;;-1:-1:-1::0;;;7062:13:27::1;;;;;;;;;;;7029:46;-1:-1:-1::0;;;;;7089:23:27;::::1;7085:49;;7121:13;;-1:-1:-1::0;;;7121:13:27::1;;;;;;;;;;;7085:49;-1:-1:-1::0;;;;;7148:21:27;::::1;7144:47;;7178:13;;-1:-1:-1::0;;;7178:13:27::1;;;;;;;;;;;7144:47;-1:-1:-1::0;;;;;7205:26:27;::::1;7201:52;;7240:13;;-1:-1:-1::0;;;7240:13:27::1;;;;;;;;;;;7201:52;-1:-1:-1::0;;;;;7267:21:27;::::1;7263:47;;7297:13;;-1:-1:-1::0;;;7297:13:27::1;;;;;;;;;;;7263:47;-1:-1:-1::0;;;;;7324:27:27;::::1;7320:53;;7360:13;;-1:-1:-1::0;;;7360:13:27::1;;;;;;;;;;;7320:53;-1:-1:-1::0;;;;;7387:19:27;::::1;7383:45;;7415:13;;-1:-1:-1::0;;;7415:13:27::1;;;;;;;;;;;7383:45;7439:17;:15;:17::i;:::-;7466:22;:20;:22::i;:::-;7499:38;2383:4:0;7530:6:27::0;7499:10:::1;:38::i;:::-;;7547:36;1924:26;7573:9;7547:10;:36::i;:::-;-1:-1:-1::0;7594:14:27::1;:24:::0;;-1:-1:-1;;;;;;7594:24:27;;::::1;-1:-1:-1::0;;;;;7594:24:27;;::::1;::::0;;;::::1;::::0;;;7628:19:::1;:34:::0;;;::::1;::::0;;::::1;;::::0;;7672:14:::1;:24:::0;;;::::1;::::0;;::::1;;::::0;;-1:-1:-1;7706:28:27;;;::::1;::::0;;::::1;;::::0;;-1:-1:-1;7744:20:27;;;;::::1;::::0;;::::1;::::0;;;::::1;::::0;;5064:101:14;;;;5098:23;;-1:-1:-1;;;;5098:23:14;;;5140:14;;-1:-1:-1;9067:50:33;;5140:14:14;;9055:2:33;9040:18;5140:14:14;;;;;;;5064:101;4092:1079;;;;;6787:984:27;;;;;;;:::o;6346:245:0:-;-1:-1:-1;;;;;6439:34:0;;987:10:2;6439:34:0;6435:102;;6496:30;;-1:-1:-1;;;6496:30:0;;;;;;;;;;;6435:102;6547:37;6559:4;6565:18;6547:11;:37::i;:::-;;6346:245;;:::o;16345:84:27:-;2383:4:0;3212:16;2383:4;3212:10;:16::i;:::-;16412:10:27::1;:8;:10::i;10910:1805::-:0;1924:26;3212:16:0;3223:4;3212:10;:16::i;:::-;2000:19:3::1;:17;:19::i;:::-;3023:21:24::2;:19;:21::i;:::-;11125:13:27::3;::::0;;::::3;11100:22;11125:13:::0;;;:5:::3;:13;::::0;;;;;;;11100:38;;::::3;::::0;::::3;::::0;;;;;;;::::3;::::0;;::::3;::::0;::::3;::::0;::::3;::::0;;::::3;::::0;;;;;;;::::3;::::0;;::::3;;;::::0;;;;;11152:16;;11148:48:::3;;11177:19;::::0;-1:-1:-1;;;11177:19:27;;9300:4:33;9288:17;;11177:19:27::3;::::0;::::3;9270:36:33::0;9243:18;;11177:19:27::3;9128:184:33::0;11148:48:27::3;11211:4;:11;;;11206:46;;11231:21;::::0;-1:-1:-1;;;11231:21:27;;9300:4:33;9288:17;;11231:21:27::3;::::0;::::3;9270:36:33::0;9243:18;;11231:21:27::3;9128:184:33::0;11206:46:27::3;-1:-1:-1::0;;;;;11266:16:27;::::3;::::0;;:36:::3;;-1:-1:-1::0;;;;;;11286:16:27;::::3;::::0;11266:36:::3;11262:62;;;11311:13;;-1:-1:-1::0;;;11311:13:27::3;;;;;;;;;;;11262:62;11391:11:::0;;-1:-1:-1;;;;;11416:12:27;::::3;11374:14;11416:12:::0;;;:8:::3;:12;::::0;;;;;:21;-1:-1:-1;11412:79:27::3;;;-1:-1:-1::0;;;;;11478:12:27;::::3;;::::0;;;:8:::3;:12;::::0;;;;;;;11446:45;;-1:-1:-1;;;11446:45:27;;::::3;::::0;::::3;8501:51:33::0;;;;8568:18;;;8561:34;;;8611:18;;;8604:34;8474:18;;11446:45:27::3;8299:345:33::0;11412:79:27::3;-1:-1:-1::0;;;;;11505:12:27;::::3;;::::0;;;:8:::3;:12;::::0;;;;;:21;-1:-1:-1;11501:79:27::3;;;-1:-1:-1::0;;;;;11567:12:27;::::3;;::::0;;;:8:::3;:12;::::0;;;;;;;11535:45;;-1:-1:-1;;;11535:45:27;;::::3;::::0;::::3;8501:51:33::0;;;;8568:18;;;8561:34;;;8611:18;;;8604:34;8474:18;;11535:45:27::3;8299:345:33::0;11501:79:27::3;-1:-1:-1::0;;;;;11647:10:27;::::3;;::::0;;;:6:::3;:10;::::0;;;;;::::3;;11643:39;;;11666:16;::::0;-1:-1:-1;;;11666:16:27;;-1:-1:-1;;;;;661:32:33;;11666:16:27::3;::::0;::::3;643:51:33::0;616:18;;11666:16:27::3;497:203:33::0;11643:39:27::3;-1:-1:-1::0;;;;;11696:10:27;::::3;;::::0;;;:6:::3;:10;::::0;;;;;::::3;;11692:39;;;11715:16;::::0;-1:-1:-1;;;11715:16:27;;-1:-1:-1;;;;;661:32:33;;11715:16:27::3;::::0;::::3;643:51:33::0;616:18;;11715:16:27::3;497:203:33::0;11692:39:27::3;-1:-1:-1::0;;;;;11783:12:27;::::3;;::::0;;;:8:::3;:12;::::0;;;;:22;;11799:6;;11783:12;:22:::3;::::0;11799:6;;11783:22:::3;:::i;:::-;::::0;;;-1:-1:-1;;;;;;;11815:12:27;::::3;;::::0;;;:8:::3;:12;::::0;;;;:22;;11831:6;;11815:12;:22:::3;::::0;11831:6;;11815:22:::3;:::i;:::-;::::0;;;-1:-1:-1;;;;;;;11847:10:27;;::::3;;::::0;;;:6:::3;:10;::::0;;;;;:17;;11860:4:::3;-1:-1:-1::0;;11847:17:27;;::::3;::::0;::::3;::::0;;;11874:10;;::::3;::::0;;;;:17;;;;::::3;;::::0;;11916:10:::3;:6:::0;11925:1:::3;11916:10;:::i;:::-;11901:11;;:25;;;;;;;:::i;:::-;::::0;;;-1:-1:-1;;11996:11:27::3;11994:13:::0;;::::3;;::::0;;;;11937:14:::3;12079:17;:13;12095:1;12079:17;:::i;:::-;:27;::::0;12099:7:::3;12079:27;:::i;:::-;12051:55;;12116:15;12134:142;12166:9;2477:7;12225:17;12256:10;12134:18;:142::i;:::-;12325:268;::::0;;::::3;::::0;::::3;::::0;;-1:-1:-1;;;;;12325:268:27;;::::3;::::0;;;::::3;;::::0;::::3;::::0;;;;;;;::::3;::::0;;::::3;::::0;;;;;::::3;::::0;;;;12116:160;;-1:-1:-1;12325:268:27;;;12488:17:::3;12325:268:::0;;12533:12:::3;12325:268;::::0;;::::3;::::0;;;;;;;;;;;-1:-1:-1;12309:13:27;;;:5:::3;:13:::0;;;;;:284;;;;-1:-1:-1;;;;;12309:284:27;;::::3;-1:-1:-1::0;;;;;;12309:284:27;;::::3;;::::0;;;;::::3;::::0;;;::::3;::::0;;;;;::::3;::::0;::::3;::::0;;;::::3;::::0;;;;;::::3;::::0;::::3;::::0;::::3;::::0;::::3;::::0;::::3;::::0;::::3;::::0;;::::3;::::0;;::::3;::::0;::::3;::::0;::::3;::::0;;::::3;;;-1:-1:-1::0;;12309:284:27;;;;::::3;::::0;;;;;;;::::3;::::0;;;::::3;::::0;::::3;::::0;;;-1:-1:-1;;12309:284:27;;::::3;::::0;;;;;;::::3;;;;;;:::i;:::-;;;::::0;;-1:-1:-1;12309:284:27::3;::::0;::::3;::::0;::::3;::::0;::::3;::::0;::::3;::::0;;::::3;::::0;::::3;::::0;;::::3;::::0;-1:-1:-1;12603:27:27;;;:18:::3;:27;::::0;;;;;;;;:36;;;12655:53;;9844:4:33;9832:17;;;9814:36;;9886:17;;9866:18;;;9859:45;;;;9920:18;;;9913:34;;;-1:-1:-1;;;;;12655:53:27;;::::3;::::0;;;::::3;::::0;12603:36;;12655:53:::3;::::0;9802:2:33;9787:18;12655:53:27::3;;;;;;;11090:1625;;;;;3065:20:24::2;2365:1:::0;-1:-1:-1;;;;;;;;;;;3972:62:24;3749:292;3065:20:::2;10910:1805:27::0;;;;;:::o;3911:214:15:-;2568:13;:11;:13::i;:::-;4026:36:::1;4044:17;4026;:36::i;:::-;4072:46;4094:17;4113:4;4072:21;:46::i;:::-;3911:214:::0;;:::o;3466:126::-;3527:7;2839:20;:18;:20::i;:::-;-1:-1:-1;;;;;;;;;;;;3466:126:15;:::o;926:262:32:-;1016:10;-1:-1:-1;;;;;1030:15:32;1016:29;;1012:121;;1068:54;;-1:-1:-1;;;1068:54:32;;1094:10;1068:54;;;10132:51:33;-1:-1:-1;;;;;1106:15:32;10219:32:33;10199:18;;;10192:60;10105:18;;1068:54:32;9958:300:33;1012:121:32;1142:39;1161:7;1170:10;1142:18;:39::i;14849:434:27:-;2383:4:0;3212:16;2383:4;3212:10;:16::i;:::-;15014:6:27::1;:11;;15024:1;15014:11:::0;15010:43:::1;;15034:19;::::0;-1:-1:-1;;;15034:19:27;;9300:4:33;9288:17;;15034:19:27::1;::::0;::::1;9270:36:33::0;9243:18;;15034:19:27::1;9128:184:33::0;15010:43:27::1;2375:4;15067:20;::::0;::::1;;15063:67;;;15096:34;::::0;-1:-1:-1;;;15096:34:27;;10463:6:33;10451:19;;15096:34:27::1;::::0;::::1;10433:38:33::0;2375:4:27::1;10487:18:33::0;;;10480:47;10406:18;;15096:34:27::1;10263:270:33::0;15063:67:27::1;15157:60;::::0;;::::1;::::0;;::::1;::::0;;;;;::::1;::::0;;::::1;;::::0;;::::1;::::0;;;;::::1;;::::0;;;;;;15141:13:::1;::::0;::::1;-1:-1:-1::0;15141:13:27;;;:5:::1;:13:::0;;;;;:76;;;;;;::::1;::::0;;::::1;::::0;;;;::::1;;::::0;::::1;-1:-1:-1::0;;15141:76:27;;;;;;::::1;::::0;;;;;;;::::1;::::0;;;15233:43;;7955:25:33;;;7996:18;;;7989:47;;;;8052:18;;;8045:50;;;;15141:13:27;;15233:43:::1;::::0;7928:18:33;15233:43:27::1;;;;;;;14849:434:::0;;;;;:::o;16211:80::-;2383:4:0;3212:16;2383:4;3212:10;:16::i;:::-;16276:8:27::1;:6;:8::i;3730:207:0:-:0;3807:4;3899:14;;;-1:-1:-1;;;;;;;;;;;3899:14:0;;;;;;;;-1:-1:-1;;;;;3899:31:0;;;;;;;;;;;;;;;3730:207::o;8174:274:27:-;3023:21:24;:19;:21::i;:::-;2000:19:3::1;:17;:19::i;:::-;8257:6:27::2;8267:1;8257:11:::0;8253:36:::2;;8277:12;;-1:-1:-1::0;;;8277:12:27::2;;;;;;;;;;;8253:36;8309:10;8300:20;::::0;;;:8:::2;:20;::::0;;;;:30;;8324:6;;8300:20;:30:::2;::::0;8324:6;;8300:30:::2;:::i;:::-;::::0;;;-1:-1:-1;;8340:4:27::2;::::0;:56:::2;::::0;-1:-1:-1;;;;;8340:4:27::2;8362:10;8382:4;8389:6:::0;8340:21:::2;:56::i;:::-;8412:29;::::0;851:25:33;;;8422:10:27::2;::::0;8412:29:::2;::::0;839:2:33;824:18;8412:29:27::2;;;;;;;3065:20:24::0;2365:1;-1:-1:-1;;;;;;;;;;;3972:62:24;3749:292;15441:268:27;2383:4:0;3212:16;2383:4;3212:10;:16::i;:::-;-1:-1:-1;;;;;15537:23:27;::::1;15533:49;;15569:13;;-1:-1:-1::0;;;15569:13:27::1;;;;;;;;;;;15533:49;15606:12;::::0;;-1:-1:-1;;;;;15628:24:27;;::::1;-1:-1:-1::0;;;;;;15628:24:27;::::1;::::0;::::1;::::0;;;15667:35:::1;::::0;15606:12;::::1;::::0;15628:24;15606:12;;15667:35:::1;::::0;15592:11:::1;::::0;15667:35:::1;15523:186;15441:268:::0;;:::o;5660:138:0:-;5735:18;5748:4;5735:12;:18::i;:::-;3212:16;3223:4;3212:10;:16::i;:::-;5765:26:::1;5777:4;5783:7;5765:11;:26::i;9379:903:27:-:0;3023:21:24;:19;:21::i;:::-;9447:17:27::1;9467:13:::0;;;:5:::1;:13;::::0;;;;9510:17:::1;9495:11;::::0;;::::1;::::0;;;::::1;;;::::0;:32;::::1;;;;;;:::i;:::-;;9491:104;;9564:6;9572:4;:11;;;;;;;;;;;;9550:34;;-1:-1:-1::0;;;9550:34:27::1;;;;;;;;;:::i;9491:104::-;9622:12:::0;;-1:-1:-1;;;;;9622:12:27::1;9608:10;:26;::::0;::::1;::::0;:56:::1;;-1:-1:-1::0;9652:12:27::1;::::0;::::1;::::0;-1:-1:-1;;;;;9652:12:27::1;9638:10;:26;;9608:56;9604:132;;;9687:38;::::0;-1:-1:-1;;;9687:38:27;;::::1;::::0;::::1;10998:25:33::0;;;9714:10:27::1;11039:18:33::0;;;11032:60;10971:18;;9687:38:27::1;10824:274:33::0;9604:132:27::1;9746:21;2268:3;9770:4;:17;;;:32;;;;:::i;:::-;9746:56;;9832:13;9816:12;:29;9812:118;;9868:51;::::0;-1:-1:-1;;;9868:51:27;;::::1;::::0;::::1;11305:25:33::0;;;9891:12:27::1;11346:18:33::0;;;11339:34;11389:18;;;11382:34;;;11278:18;;9868:51:27::1;11103:319:33::0;9812:118:27::1;9973:20;9959:11:::0;::::1;:34:::0;;-1:-1:-1;;9959:34:27::1;::::0;::::1;::::0;;10010:12;;-1:-1:-1;;;;;10010:12:27;;::::1;-1:-1:-1::0;10003:20:27;;;:6:::1;:20;::::0;;;;;;;:28;;-1:-1:-1;;10003:28:27;;::::1;::::0;;;-1:-1:-1;10048:12:27;::::1;::::0;;::::1;10041:20:::0;;;;;:28;;;;::::1;::::0;;10105:11:::1;::::0;::::1;::::0;10088:12;;;;::::1;10079:22:::0;;:8:::1;:22:::0;;;;;:37;;:22;;-1:-1:-1;10079:37:27::1;::::0;10105:11;;10079:37:::1;:::i;:::-;::::0;;;-1:-1:-1;;10152:11:27::1;::::0;::::1;::::0;10135:12:::1;::::0;::::1;::::0;-1:-1:-1;;;;;10135:12:27::1;10126:22;::::0;;;:8:::1;:22;::::0;;;;:37;;:22;;;:37:::1;::::0;10152:11;;10126:37:::1;:::i;:::-;::::0;;;-1:-1:-1;;10213:11:27::1;::::0;;::::1;::::0;10198::::1;:30:::0;;10213:15;;;::::1;10198:30:::0;::::1;::::0;;10254:21:::1;::::0;10268:6;;10254:21:::1;::::0;10198:11:::1;::::0;10254:21:::1;9437:845;;3065:20:24::0;2365:1;-1:-1:-1;;;;;;;;;;;3972:62:24;3749:292;15852:268:27;2383:4:0;3212:16;2383:4;3212:10;:16::i;:::-;-1:-1:-1;;;;;15948:21:27;::::1;15944:47;;15978:13;;-1:-1:-1::0;;;15978:13:27::1;;;;;;;;;;;15944:47;16015:14;::::0;;-1:-1:-1;;;;;16039:24:27;;::::1;-1:-1:-1::0;;;;;;16039:24:27;::::1;::::0;::::1;::::0;;;16078:35:::1;::::0;16015:14;::::1;::::0;16039:24;16015:14;;16078:35:::1;::::0;16001:11:::1;::::0;16078:35:::1;15934:186;15852:268:::0;;:::o;3749:292:24:-;3872:25;:23;:25::i;:::-;2407:1;-1:-1:-1;;;;;;;;;;;3972:62:24;3749:292::o;1219:204:19:-;1306:37;1320:5;1327:2;1331:5;1338:4;1306:13;:37::i;:::-;1301:116;;1366:40;;-1:-1:-1;;;1366:40:19;;-1:-1:-1;;;;;661:32:33;;1366:40:19;;;643:51:33;616:18;;1366:40:19;497:203:33;4146:103:0;4212:30;4223:4;987:10:2;4212::0;:30::i;7268:387::-;7345:4;-1:-1:-1;;;;;;;;;;;7435:22:0;7443:4;7449:7;7435;:22::i;:::-;7430:219;;7473:8;:14;;;;;;;;;;;-1:-1:-1;;;;;7473:31:0;;;;;;;;;:38;;-1:-1:-1;;7473:38:0;7507:4;7473:38;;;7557:12;987:10:2;;908:96;7557:12:0;-1:-1:-1;;;;;7530:40:0;7548:7;-1:-1:-1;;;;;7530:40:0;7542:4;7530:40;;;;;;;;;;7591:4;7584:11;;;;;7430:219;7633:5;7626:12;;;;;7430:219;7351:304;7268:387;;;;:::o;9071:205:14:-;9129:30;;3147:66;9186:27;8819:122;2287:60:3;6929:20:14;:18;:20::i;:::-;2287:60:3:o;7892:388:0:-;7970:4;-1:-1:-1;;;;;;;;;;;8059:22:0;8067:4;8073:7;8059;:22::i;:::-;8055:219;;;8131:5;8097:14;;;;;;;;;;;-1:-1:-1;;;;;8097:31:0;;;;;;;;;;:39;;-1:-1:-1;;8097:39:0;;;8155:40;987:10:2;;8097:14:0;;8155:40;;8131:5;8155:40;8216:4;8209:11;;;;;3499:178:3;2247:16;:14;:16::i;:::-;-1:-1:-1;;;;;;;;;;;3616:17:3;;-1:-1:-1;;3616:17:3::1;::::0;;3648:22:::1;987:10:2::0;3657:12:3::1;3648:22;::::0;-1:-1:-1;;;;;661:32:33;;;643:51;;631:2;616:18;3648:22:3::1;;;;;;;3547:130;3499:178::o:0;2730:128::-;-1:-1:-1;;;;;;;;;;;2646:9:3;;;2791:61;;;2826:15;;-1:-1:-1;;;2826:15:3;;;;;;;;;;;1566:642:32;1732:15;1819:12;1833:19;1856:15;-1:-1:-1;;;;;1856:20:32;1884:3;2005:16;2039:17;2074:6;1902:192;;;;;;;;;11629:25:33;;;11685:2;11670:18;;11663:34;;;;-1:-1:-1;;;;;11733:32:33;11728:2;11713:18;;11706:60;11617:2;11602:18;;11427:345;1902:192:32;;;;-1:-1:-1;;1902:192:32;;;;;;;;;;;;;;-1:-1:-1;;;;;1902:192:32;-1:-1:-1;;;1902:192:32;;;1856:248;;;1902:192;1856:248;:::i;:::-;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;1818:286;;;;2122:7;2114:38;;;;-1:-1:-1;;;2114:38:32;;12285:2:33;2114:38:32;;;12267:21:33;12324:2;12304:18;;;12297:30;-1:-1:-1;;;12343:18:33;;;12336:48;12401:18;;2114:38:32;12083:342:33;2114:38:32;2183:6;2172:29;;;;;;;;;;;;:::i;:::-;2162:39;1566:642;-1:-1:-1;;;;;;;1566:642:32:o;4328:312:15:-;4408:4;-1:-1:-1;;;;;4417:6:15;4400:23;;;:120;;;4514:6;-1:-1:-1;;;;;4478:42:15;:32;-1:-1:-1;;;;;;;;;;;1519:53:12;-1:-1:-1;;;;;1519:53:12;;1441:138;4478:32:15;-1:-1:-1;;;;;4478:42:15;;;4400:120;4383:251;;;4594:29;;-1:-1:-1;;;4594:29:15;;;;;;;;;;;17256:85:27;2383:4:0;3212:16;2383:4;3212:10;:16::i;5782:538:15:-;5899:17;-1:-1:-1;;;;;5881:50:15;;:52;;;;;;;;;;;;;;;;;;;;;;;;;;;;;-1:-1:-1;5881:52:15;;;;;;;;-1:-1:-1;;5881:52:15;;;;;;;;;;;;:::i;:::-;;;5877:437;;6243:60;;-1:-1:-1;;;6243:60:15;;-1:-1:-1;;;;;661:32:33;;6243:60:15;;;643:51:33;616:18;;6243:60:15;497:203:33;5877:437:15;-1:-1:-1;;;;;;;;;;;5975:40:15;;5971:120;;6042:34;;-1:-1:-1;;;6042:34:15;;;;;851:25:33;;;824:18;;6042:34:15;705:177:33;5971:120:15;6104:54;6134:17;6153:4;6104:29;:54::i;4757:213::-;4831:4;-1:-1:-1;;;;;4840:6:15;4823:23;;4819:145;;4924:29;;-1:-1:-1;;;4924:29:15;;;;;;;;;;;13130:1227:27;3023:21:24;:19;:21::i;:::-;13258:14:27::1;13275:27:::0;;;:18:::1;:27;::::0;;;;;;;;13332:13;;;:5:::1;:13:::0;;;;;;13437:17:::1;13422:11;::::0;;::::1;::::0;;;::::1;;;::::0;:32;::::1;;;;;;:::i;:::-;;13418:45;;13456:7;;;;13418:45;13526:12;::::0;13548:13:::1;::::0;::::1;::::0;13512:62:::1;::::0;-1:-1:-1;;;13512:62:27;;13548:13:::1;::::0;;::::1;13512:62;::::0;::::1;12789:36:33::0;12841:18;;;12834:34;;;13497:12:27::1;::::0;-1:-1:-1;;;;;13526:12:27::1;::::0;13512:35:::1;::::0;12762:18:33;;13512:62:27::1;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;:::i;:::-;13651:9;::::0;::::1;::::0;::::1;::::0;::::1;;::::0;;::::1;13620:22;13645:16:::0;;;:5:::1;:16;::::0;;;;;;;13620:41;;::::1;::::0;::::1;::::0;;;;;;13651:9:::1;13620:41:::0;;::::1;::::0;::::1;::::0;::::1;::::0;;::::1;::::0;;;;;;;::::1;::::0;;::::1;;;::::0;;;;;;;::::1;13685:11:::0;;::::1;::::0;13497:77;;-1:-1:-1;13620:41:27;;:22;;13685:15:::1;::::0;:11;:15:::1;:::i;:::-;13671:29;;13710:11;13746:6;13731:4;:11;;;13725:17;;:3;:17;;;;:::i;:::-;13724:28;;;;:::i;:::-;13710:42:::0;-1:-1:-1;13762:13:27::1;13778:9;13710:42:::0;13778:3;:9:::1;:::i;:::-;13762:25;;13859:18;13880:6;:11;;13890:1;13880:11;:41;;13909:12;::::0;::::1;::::0;-1:-1:-1;;;;;13909:12:27::1;13880:41;;;13894:12:::0;;-1:-1:-1;;;;;13894:12:27::1;13880:41;13931:11;::::0;::::1;:33:::0;;-1:-1:-1;;13931:33:27::1;::::0;::::1;::::0;;13981:12;;-1:-1:-1;;;;;13981:12:27;;::::1;-1:-1:-1::0;13974:20:27;;;:6:::1;:20;::::0;;;;;;;:28;;-1:-1:-1;;13974:28:27;;::::1;::::0;;;-1:-1:-1;14019:12:27;::::1;::::0;;::::1;14012:20:::0;;;;;:28;;;;::::1;::::0;;14050:20;;::::1;::::0;;:8:::1;:20:::0;;;;;:29;;:20;;-1:-1:-1;14074:5:27;;14050:20;;-1:-1:-1;14050:29:27::1;::::0;14074:5;;14050:29:::1;:::i;:::-;::::0;;;-1:-1:-1;;14114:11:27::1;:18:::0;;;;::::1;::::0;;14211:7;;14207:57:::1;;14234:19;14249:3;14234:14;:19::i;:::-;14324:13;::::0;::::1;::::0;14279:71:::1;::::0;;13580:25:33;;;14324:13:27::1;::::0;;::::1;13636:2:33::0;13621:18;;13614:45;13675:18;;13668:34;;;13733:2;13718:18;;13711:34;;;-1:-1:-1;;;;;14279:71:27;::::1;::::0;14292:6;;14279:71:::1;::::0;13567:3:33;13552:19;14279:71:27::1;;;;;;;13248:1109;;;;;;;;3054:1:24;3065:20:::0;2365:1;-1:-1:-1;;;;;;;;;;;3972:62:24;3749:292;3191:176:3;2000:19;:17;:19::i;:::-;-1:-1:-1;;;;;;;;;;;3309:16:3;;-1:-1:-1;;3309:16:3::1;3321:4;3309:16;::::0;;3340:20:::1;987:10:2::0;3347:12:3::1;908:96:2::0;1662:232:19;1767:47;1785:5;1792:4;1798:2;1802:5;1809:4;1767:17;:47::i;:::-;1762:126;;1837:40;;-1:-1:-1;;;1837:40:19;;-1:-1:-1;;;;;661:32:33;;1837:40:19;;;643:51:33;616:18;;1837:40:19;497:203:33;3586:157:24;-1:-1:-1;;;;;;;;;;;4560:52:24;2407:1;4560:63;3644:93;;3696:30;;-1:-1:-1;;;3696:30:24;;;;;;;;;;;8373:1244:19;8600:4;8594:11;-1:-1:-1;;;8467:12:19;8618:22;;;-1:-1:-1;;;;;8666:24:19;;8660:4;8653:38;8711:4;8704:19;;;8467:12;8787:4;8467:12;8775:4;8467:12;;8759:5;8752;8747:45;8736:56;;9004:1;8997:4;8991:11;8988:18;8979:7;8975:32;8965:606;;9136:6;9126:7;9119:15;9115:28;9112:165;;;9192:16;9186:4;9181:3;9166:43;9242:16;9237:3;9230:29;9112:165;9553:1;9545:5;9533:18;9530:25;9511:16;9504:24;9500:56;9491:7;9487:70;9476:81;;8965:606;9591:4;9584:17;-1:-1:-1;8373:1244:19;;-1:-1:-1;;;;8373:1244:19:o;4379:197:0:-;4467:22;4475:4;4481:7;4467;:22::i;:::-;4462:108;;4512:47;;-1:-1:-1;;;4512:47:0;;-1:-1:-1;;;;;13948:32:33;;4512:47:0;;;13930:51:33;13997:18;;;13990:34;;;13903:18;;4512:47:0;13756:274:33;7082:141:14;7149:17;:15;:17::i;:::-;7144:73;;7189:17;;-1:-1:-1;;;7189:17:14;;;;;;;;;;;2930:126:3;-1:-1:-1;;;;;;;;;;;2646:9:3;;;2988:62;;3024:15;;-1:-1:-1;;;3024:15:3;;;;;;;;;;;2264:344:12;2355:37;2374:17;2355:18;:37::i;:::-;2407:36;;-1:-1:-1;;;;;2407:36:12;;;;;;;;2458:11;;:15;2454:148;;2489:53;2518:17;2537:4;2489:28;:53::i;2454:148::-;2573:18;:16;:18::i;16779:392:27:-;16835:14;16868:6;16853:11;:3;16859:5;16853:11;:::i;:::-;16852:22;;;;:::i;:::-;16835:39;-1:-1:-1;16884:19:27;16922:6;16907:11;:3;16913:5;16907:11;:::i;:::-;16906:22;;;;:::i;:::-;16884:44;-1:-1:-1;16938:14:27;16884:44;16955:12;16961:6;16955:3;:12;:::i;:::-;:26;;;;:::i;:::-;17029:14;;;17011:4;16938:43;;-1:-1:-1;17011:41:27;;-1:-1:-1;;;;;17011:4:27;;;;17029:14;17045:6;17011:17;:41::i;:::-;17080:19;;;17062:4;:51;;-1:-1:-1;;;;;17062:4:27;;;;17080:19;17101:11;17062:17;:51::i;:::-;17141:14;;;17123:4;:41;;-1:-1:-1;;;;;17123:4:27;;;;17141:14;17157:6;17123:17;:41::i;10165:1393:19:-;10460:4;10454:11;-1:-1:-1;;;10323:12:19;10478:22;;;-1:-1:-1;;;;;10526:26:19;;;10520:4;10513:40;10579:24;;10573:4;10566:38;10624:4;10617:19;;;10323:12;10700:4;10323:12;10688:4;10323:12;;10672:5;10665;10660:45;10649:56;;10917:1;10910:4;10904:11;10901:18;10892:7;10888:32;10878:606;;11049:6;11039:7;11032:15;11028:28;11025:165;;;11105:16;11099:4;11094:3;11079:43;11155:16;11150:3;11143:29;11025:165;11466:1;11458:5;11446:18;11443:25;11424:16;11417:24;11413:56;11404:7;11400:70;11389:81;;10878:606;11504:4;11497:17;-1:-1:-1;11540:1:19;11534:4;11527:15;10165:1393;;-1:-1:-1;;;;;10165:1393:19:o;8485:120:14:-;8535:4;8558:26;:24;:26::i;:::-;:40;-1:-1:-1;;;8558:40:14;;;;;;-1:-1:-1;8485:120:14:o;1671:281:12:-;1748:17;-1:-1:-1;;;;;1748:29:12;;1781:1;1748:34;1744:119;;1805:47;;-1:-1:-1;;;1805:47:12;;-1:-1:-1;;;;;661:32:33;;1805:47:12;;;643:51:33;616:18;;1805:47:12;497:203:33;1744:119:12;-1:-1:-1;;;;;;;;;;;1872:73:12;;-1:-1:-1;;;;;;1872:73:12;-1:-1:-1;;;;;1872:73:12;;;;;;;;;;1671:281::o;4691:549:20:-;4774:12;4798;4813:47;4847:6;4855:4;4813:33;:47::i;:::-;4798:62;;4874:7;:72;;;;-1:-1:-1;4918:1:20;4625:16:23;4886:33:20;:59;;;;4944:1;4923:6;-1:-1:-1;;;;;4923:18:20;;:22;4886:59;4870:364;;;4969:25;:23;:25::i;:::-;4962:32;;;;;4870:364;5015:7;5011:223;;;5045:24;;-1:-1:-1;;;5045:24:20;;-1:-1:-1;;;;;661:32:33;;5045:24:20;;;643:51:33;616:18;;5045:24:20;497:203:33;5011:223:20;4625:16:23;5090:33:20;5086:148;;5139:27;:25;:27::i;:::-;5086:148;;;5204:19;;-1:-1:-1;;;5204:19:20;;;;;;;;;;;6135:122:12;6185:9;:13;6181:70;;6221:19;;-1:-1:-1;;;6221:19:12;;;;;;;;;;;3419:242:23;3502:12;3640:4;3634;3627;3621:11;3614:4;3608;3604:15;3596:6;3589:5;3576:69;3565:80;3419:242;-1:-1:-1;;;3419:242:23:o;4740:334::-;4871:4;4865:11;4904:16;4889:32;;4974:16;4968:4;4961;4949:17;;4934:57;5039:16;5033:4;5029:27;5021:6;5017:40;5011:4;5004:54;4740:334;:::o;5141:223::-;5245:4;5239:11;5289:16;5283:4;5278:3;5263:43;5331:16;5326:3;5319:29;14:286:33;72:6;125:2;113:9;104:7;100:23;96:32;93:52;;;141:1;138;131:12;93:52;167:23;;-1:-1:-1;;;;;;219:32:33;;209:43;;199:71;;266:1;263;256:12;199:71;289:5;14:286;-1:-1:-1;;;14:286:33:o;887:226::-;946:6;999:2;987:9;978:7;974:23;970:32;967:52;;;1015:1;1012;1005:12;967:52;-1:-1:-1;1060:23:33;;887:226;-1:-1:-1;887:226:33:o;1300:173::-;1368:20;;-1:-1:-1;;;;;1417:31:33;;1407:42;;1397:70;;1463:1;1460;1453:12;1397:70;1300:173;;;:::o;1478:186::-;1537:6;1590:2;1578:9;1569:7;1565:23;1561:32;1558:52;;;1606:1;1603;1596:12;1558:52;1629:29;1648:9;1629:29;:::i;1900:300::-;1968:6;1976;2029:2;2017:9;2008:7;2004:23;2000:32;1997:52;;;2045:1;2042;2035:12;1997:52;2090:23;;;-1:-1:-1;2156:38:33;2190:2;2175:18;;2156:38;:::i;:::-;2146:48;;1900:300;;;;;:::o;2205:634::-;2318:6;2326;2334;2342;2350;2358;2366;2419:3;2407:9;2398:7;2394:23;2390:33;2387:53;;;2436:1;2433;2426:12;2387:53;2459:29;2478:9;2459:29;:::i;:::-;2449:39;;2507:38;2541:2;2530:9;2526:18;2507:38;:::i;:::-;2497:48;;2564:38;2598:2;2587:9;2583:18;2564:38;:::i;:::-;2554:48;;2621:38;2655:2;2644:9;2640:18;2621:38;:::i;:::-;2611:48;;2678:39;2712:3;2701:9;2697:19;2678:39;:::i;:::-;2668:49;;2736:39;2770:3;2759:9;2755:19;2736:39;:::i;:::-;2726:49;;2794:39;2828:3;2817:9;2813:19;2794:39;:::i;:::-;2784:49;;2205:634;;;;;;;;;;:::o;3067:114::-;3151:4;3144:5;3140:16;3133:5;3130:27;3120:55;;3171:1;3168;3161:12;3186:529;3268:6;3276;3284;3292;3345:3;3333:9;3324:7;3320:23;3316:33;3313:53;;;3362:1;3359;3352:12;3313:53;3385:29;3404:9;3385:29;:::i;:::-;3375:39;;3433:38;3467:2;3456:9;3452:18;3433:38;:::i;:::-;3423:48;;3521:2;3510:9;3506:18;3493:32;3534:29;3557:5;3534:29;:::i;:::-;3582:5;-1:-1:-1;3639:2:33;3624:18;;3611:32;3652:31;3611:32;3652:31;:::i;:::-;3186:529;;;;-1:-1:-1;3186:529:33;;-1:-1:-1;;3186:529:33:o;3720:127::-;3781:10;3776:3;3772:20;3769:1;3762:31;3812:4;3809:1;3802:15;3836:4;3833:1;3826:15;3852:1018;3929:6;3937;3990:2;3978:9;3969:7;3965:23;3961:32;3958:52;;;4006:1;4003;3996:12;3958:52;4029:29;4048:9;4029:29;:::i;:::-;4019:39;;4109:2;4098:9;4094:18;4081:32;4136:18;4128:6;4125:30;4122:50;;;4168:1;4165;4158:12;4122:50;4191:22;;4244:4;4236:13;;4232:27;-1:-1:-1;4222:55:33;;4273:1;4270;4263:12;4222:55;4313:2;4300:16;4339:18;4331:6;4328:30;4325:56;;;4361:18;;:::i;:::-;4410:2;4404:9;4502:2;4464:17;;-1:-1:-1;;4460:31:33;;;4493:2;4456:40;4452:54;4440:67;;4537:18;4522:34;;4558:22;;;4519:62;4516:88;;;4584:18;;:::i;:::-;4620:2;4613:22;4644;;;4685:15;;;4702:2;4681:24;4678:37;-1:-1:-1;4675:57:33;;;4728:1;4725;4718:12;4675:57;4784:6;4779:2;4775;4771:11;4766:2;4758:6;4754:15;4741:50;4837:1;4832:2;4823:6;4815;4811:19;4807:28;4800:39;4858:6;4848:16;;;;;3852:1018;;;;;:::o;4875:346::-;4943:6;4951;5004:2;4992:9;4983:7;4979:23;4975:32;4972:52;;;5020:1;5017;5010:12;4972:52;-1:-1:-1;;5065:23:33;;;5185:2;5170:18;;;5157:32;;-1:-1:-1;4875:346:33:o;5226:701::-;5306:6;5314;5322;5330;5383:3;5371:9;5362:7;5358:23;5354:33;5351:53;;;5400:1;5397;5390:12;5351:53;5439:9;5426:23;5458:29;5481:5;5458:29;:::i;:::-;5506:5;-1:-1:-1;5584:2:33;5569:18;;5556:32;;-1:-1:-1;5666:2:33;5651:18;;5638:32;5714:6;5701:20;;5689:33;;5679:61;;5736:1;5733;5726:12;5679:61;5759:7;-1:-1:-1;5818:2:33;5803:18;;5790:32;5860:15;;5853:23;5841:36;;5831:64;;5891:1;5888;5881:12;5932:127;5993:10;5988:3;5984:20;5981:1;5974:31;6024:4;6021:1;6014:15;6048:4;6045:1;6038:15;6064:238;6146:1;6139:5;6136:12;6126:143;;6191:10;6186:3;6182:20;6179:1;6172:31;6226:4;6223:1;6216:15;6254:4;6251:1;6244:15;6126:143;6278:18;;6064:238::o;6307:778::-;-1:-1:-1;;;;;6673:32:33;;;6655:51;;6742:32;;6737:2;6722:18;;6715:60;6806:2;6791:18;;6784:34;;;6866:4;6854:17;;;6849:2;6834:18;;6827:45;6909:17;;6903:3;6888:19;;6881:46;6642:3;6627:19;;6936:55;6693:3;6971:19;;6963:6;6936:55;:::i;:::-;7022:3;7007:19;;7000:35;;;;7066:3;7051:19;7044:35;6307:778;;-1:-1:-1;;;;;;6307:778:33:o;7090:418::-;7239:2;7228:9;7221:21;7202:4;7271:6;7265:13;7314:6;7309:2;7298:9;7294:18;7287:34;7373:6;7368:2;7360:6;7356:15;7351:2;7340:9;7336:18;7330:50;7429:1;7424:2;7415:6;7404:9;7400:22;7396:31;7389:42;7499:2;7492;7488:7;7483:2;7475:6;7471:15;7467:29;7456:9;7452:45;7448:54;7440:62;;;7090:418;;;;:::o;7513:243::-;7570:6;7623:2;7611:9;7602:7;7598:23;7594:32;7591:52;;;7639:1;7636;7629:12;7591:52;7678:9;7665:23;7697:29;7720:5;7697:29;:::i;8649:127::-;8710:10;8705:3;8701:20;8698:1;8691:31;8741:4;8738:1;8731:15;8765:4;8762:1;8755:15;8781:128;8848:9;;;8869:11;;;8866:37;;;8883:18;;:::i;9317:168::-;9390:9;;;9421;;9438:15;;;9432:22;;9418:37;9408:71;;9459:18;;:::i;9490:125::-;9555:9;;;9576:10;;;9573:36;;;9589:18;;:::i;10538:281::-;10725:25;;;10713:2;10698:18;;10759:54;10809:2;10794:18;;10786:6;10759:54;:::i;11777:301::-;11906:3;11944:6;11938:13;11990:6;11983:4;11975:6;11971:17;11966:3;11960:37;12052:1;12016:16;;12041:13;;;-1:-1:-1;12016:16:33;11777:301;-1:-1:-1;11777:301:33:o;12430:184::-;12500:6;12553:2;12541:9;12532:7;12528:23;12524:32;12521:52;;;12569:1;12566;12559:12;12521:52;-1:-1:-1;12592:16:33;;12430:184;-1:-1:-1;12430:184:33:o;12879:247::-;12947:6;13000:2;12988:9;12979:7;12975:23;12971:32;12968:52;;;13016:1;13013;13006:12;12968:52;13048:9;13042:16;13067:29;13090:5;13067:29;:::i;13131:217::-;13171:1;13197;13187:132;;13241:10;13236:3;13232:20;13229:1;13222:31;13276:4;13273:1;13266:15;13304:4;13301:1;13294:15;13187:132;-1:-1:-1;13333:9:33;;13131:217::o"
    },
    "gasEstimates": {
      "creation": {
        "codeDepositCost": "2053200",
        "executionCost": "infinite",
        "totalCost": "infinite"
      },
      "external": {
        "CANCEL_DELAY()": "327",
        "DEFAULT_ADMIN_ROLE()": "238",
        "MAX_FEE_BPS()": "247",
        "OPERATOR_ROLE()": "326",
        "UPGRADE_INTERFACE_VERSION()": "infinite",
        "balances(address)": "2562",
        "cancelDuel(uint256)": "infinite",
        "createDuel(address,address,uint8,uint8)": "infinite",
        "deposit(uint256)": "infinite",
        "duelCounter()": "2385",
        "duels(uint256)": "13457",
        "feeReceiverOps()": "2405",
        "feeReceiverRON()": "2470",
        "feeReceiverTreasury()": "2403",
        "gameResolver()": "2446",
        "getRoleAdmin(bytes32)": "infinite",
        "grantRole(bytes32,address)": "infinite",
        "hasRole(bytes32,address)": "infinite",
        "inDuel(address)": "2563",
        "initialize(address,address,address,address,address,address,address)": "infinite",
        "pause()": "infinite",
        "paused()": "infinite",
        "proxiableUUID()": "infinite",
        "rawFulfillRandomSeed(bytes32,uint256)": "infinite",
        "renounceRole(bytes32,address)": "29220",
        "revokeRole(bytes32,address)": "infinite",
        "setFeeReceiverOps(address)": "infinite",
        "setGameResolver(address)": "infinite",
        "setTier(uint8,uint256,uint16,bool)": "infinite",
        "supportsInterface(bytes4)": "470",
        "tiers(uint8)": "4782",
        "totalEscrow()": "2361",
        "unpause()": "infinite",
        "upgradeToAndCall(address,bytes)": "infinite",
        "usdc()": "2403",
        "vrfCoordinator()": "infinite",
        "vrfRequestToDuelId(bytes32)": "2546",
        "withdraw(uint256)": "infinite"
      },
      "internal": {
        "_authorizeUpgrade(address)": "infinite",
        "_distributeFee(uint256)": "infinite",
        "_fulfillRandomSeed(bytes32,uint256)": "infinite"
      }
    },
    "methodIdentifiers": {
      "CANCEL_DELAY()": "7496c5a6",
      "DEFAULT_ADMIN_ROLE()": "a217fddf",
      "MAX_FEE_BPS()": "d55be8c6",
      "OPERATOR_ROLE()": "f5b541a6",
      "UPGRADE_INTERFACE_VERSION()": "ad3cb1cc",
      "balances(address)": "27e235e3",
      "cancelDuel(uint256)": "d9c312f4",
      "createDuel(address,address,uint8,uint8)": "4135f69a",
      "deposit(uint256)": "b6b55f25",
      "duelCounter()": "1570376e",
      "duels(uint256)": "859a62d0",
      "feeReceiverOps()": "030758cd",
      "feeReceiverRON()": "4df6a34c",
      "feeReceiverTreasury()": "c83bf4f6",
      "gameResolver()": "f273b15d",
      "getRoleAdmin(bytes32)": "248a9ca3",
      "grantRole(bytes32,address)": "2f2ff15d",
      "hasRole(bytes32,address)": "91d14854",
      "inDuel(address)": "3736bec3",
      "initialize(address,address,address,address,address,address,address)": "35876476",
      "pause()": "8456cb59",
      "paused()": "5c975abb",
      "proxiableUUID()": "52d1902d",
      "rawFulfillRandomSeed(bytes32,uint256)": "542dc2a6",
      "renounceRole(bytes32,address)": "36568abe",
      "revokeRole(bytes32,address)": "d547741f",
      "setFeeReceiverOps(address)": "e4557f7e",
      "setGameResolver(address)": "c2e4a97b",
      "setTier(uint8,uint256,uint16,bool)": "79bfa2e8",
      "supportsInterface(bytes4)": "01ffc9a7",
      "tiers(uint8)": "d1d79974",
      "totalEscrow()": "a3d89844",
      "unpause()": "3f4ba83a",
      "upgradeToAndCall(address,bytes)": "4f1ef286",
      "usdc()": "3e413bee",
      "vrfCoordinator()": "a3e56fa8",
      "vrfRequestToDuelId(bytes32)": "d1ebdb0d",
      "withdraw(uint256)": "2e1a7d4d"
    }
  },
  "metadata": "{\"compiler\":{\"version\":\"0.8.28+commit.7893614a\"},\"language\":\"Solidity\",\"output\":{\"abi\":[{\"inputs\":[{\"internalType\":\"address\",\"name\":\"_vrfCoordinator\",\"type\":\"address\"}],\"stateMutability\":\"nonpayable\",\"type\":\"constructor\"},{\"inputs\":[],\"name\":\"AccessControlBadConfirmation\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"account\",\"type\":\"address\"},{\"internalType\":\"bytes32\",\"name\":\"neededRole\",\"type\":\"bytes32\"}],\"name\":\"AccessControlUnauthorizedAccount\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"target\",\"type\":\"address\"}],\"name\":\"AddressEmptyCode\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"uint256\",\"name\":\"duelId\",\"type\":\"uint256\"},{\"internalType\":\"uint256\",\"name\":\"currentBlock\",\"type\":\"uint256\"},{\"internalType\":\"uint256\",\"name\":\"requiredBlock\",\"type\":\"uint256\"}],\"name\":\"CancelTooEarly\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"uint256\",\"name\":\"duelId\",\"type\":\"uint256\"},{\"internalType\":\"enum CryptoDuelsVault.DuelStatus\",\"name\":\"currentStatus\",\"type\":\"uint8\"}],\"name\":\"DuelNotActive\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"implementation\",\"type\":\"address\"}],\"name\":\"ERC1967InvalidImplementation\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"ERC1967NonPayable\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"EnforcedPause\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"ExpectedPause\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"FailedCall\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"uint16\",\"name\":\"feeBps\",\"type\":\"uint16\"},{\"internalType\":\"uint16\",\"name\":\"maxFeeBps\",\"type\":\"uint16\"}],\"name\":\"FeeBpsTooHigh\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"FeeReceiverImmutable\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"player\",\"type\":\"address\"},{\"internalType\":\"uint256\",\"name\":\"required\",\"type\":\"uint256\"},{\"internalType\":\"uint256\",\"name\":\"available\",\"type\":\"uint256\"}],\"name\":\"InsufficientBalance\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"InvalidInitialization\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"uint8\",\"name\":\"tier\",\"type\":\"uint8\"}],\"name\":\"InvalidTier\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"uint256\",\"name\":\"duelId\",\"type\":\"uint256\"},{\"internalType\":\"address\",\"name\":\"caller\",\"type\":\"address\"}],\"name\":\"NotDuelParticipant\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"NotInitializing\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"have\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"want\",\"type\":\"address\"}],\"name\":\"OnlyCoordinatorCanFulfill\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"player\",\"type\":\"address\"}],\"name\":\"PlayerInDuel\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"ReentrancyGuardReentrantCall\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"token\",\"type\":\"address\"}],\"name\":\"SafeERC20FailedOperation\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"uint8\",\"name\":\"tier\",\"type\":\"uint8\"}],\"name\":\"TierNotActive\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"UUPSUnauthorizedCallContext\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"bytes32\",\"name\":\"slot\",\"type\":\"bytes32\"}],\"name\":\"UUPSUnsupportedProxiableUUID\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"ZeroAddress\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"ZeroAmount\",\"type\":\"error\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"address\",\"name\":\"player\",\"type\":\"address\"},{\"indexed\":false,\"internalType\":\"uint256\",\"name\":\"amount\",\"type\":\"uint256\"}],\"name\":\"Deposited\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"uint256\",\"name\":\"duelId\",\"type\":\"uint256\"}],\"name\":\"DuelCancelled\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"uint256\",\"name\":\"duelId\",\"type\":\"uint256\"},{\"indexed\":true,\"internalType\":\"address\",\"name\":\"player1\",\"type\":\"address\"},{\"indexed\":true,\"internalType\":\"address\",\"name\":\"player2\",\"type\":\"address\"},{\"indexed\":false,\"internalType\":\"uint8\",\"name\":\"gameType\",\"type\":\"uint8\"},{\"indexed\":false,\"internalType\":\"uint8\",\"name\":\"tier\",\"type\":\"uint8\"},{\"indexed\":false,\"internalType\":\"uint256\",\"name\":\"amount\",\"type\":\"uint256\"}],\"name\":\"DuelCreated\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"uint256\",\"name\":\"duelId\",\"type\":\"uint256\"},{\"indexed\":true,\"internalType\":\"address\",\"name\":\"winner\",\"type\":\"address\"},{\"indexed\":false,\"internalType\":\"uint256\",\"name\":\"seed\",\"type\":\"uint256\"},{\"indexed\":false,\"internalType\":\"uint8\",\"name\":\"gameType\",\"type\":\"uint8\"},{\"indexed\":false,\"internalType\":\"uint256\",\"name\":\"prize\",\"type\":\"uint256\"},{\"indexed\":false,\"internalType\":\"uint256\",\"name\":\"fee\",\"type\":\"uint256\"}],\"name\":\"DuelResolved\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"address\",\"name\":\"oldReceiver\",\"type\":\"address\"},{\"indexed\":true,\"internalType\":\"address\",\"name\":\"newReceiver\",\"type\":\"address\"}],\"name\":\"FeeReceiverOpsUpdated\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"address\",\"name\":\"oldResolver\",\"type\":\"address\"},{\"indexed\":true,\"internalType\":\"address\",\"name\":\"newResolver\",\"type\":\"address\"}],\"name\":\"GameResolverUpdated\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":false,\"internalType\":\"uint64\",\"name\":\"version\",\"type\":\"uint64\"}],\"name\":\"Initialized\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":false,\"internalType\":\"address\",\"name\":\"account\",\"type\":\"address\"}],\"name\":\"Paused\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"bytes32\",\"name\":\"role\",\"type\":\"bytes32\"},{\"indexed\":true,\"internalType\":\"bytes32\",\"name\":\"previousAdminRole\",\"type\":\"bytes32\"},{\"indexed\":true,\"internalType\":\"bytes32\",\"name\":\"newAdminRole\",\"type\":\"bytes32\"}],\"name\":\"RoleAdminChanged\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"bytes32\",\"name\":\"role\",\"type\":\"bytes32\"},{\"indexed\":true,\"internalType\":\"address\",\"name\":\"account\",\"type\":\"address\"},{\"indexed\":true,\"internalType\":\"address\",\"name\":\"sender\",\"type\":\"address\"}],\"name\":\"RoleGranted\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"bytes32\",\"name\":\"role\",\"type\":\"bytes32\"},{\"indexed\":true,\"internalType\":\"address\",\"name\":\"account\",\"type\":\"address\"},{\"indexed\":true,\"internalType\":\"address\",\"name\":\"sender\",\"type\":\"address\"}],\"name\":\"RoleRevoked\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"uint8\",\"name\":\"tierId\",\"type\":\"uint8\"},{\"indexed\":false,\"internalType\":\"uint256\",\"name\":\"amount\",\"type\":\"uint256\"},{\"indexed\":false,\"internalType\":\"uint16\",\"name\":\"feeBps\",\"type\":\"uint16\"},{\"indexed\":false,\"internalType\":\"bool\",\"name\":\"active\",\"type\":\"bool\"}],\"name\":\"TierUpdated\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":false,\"internalType\":\"address\",\"name\":\"account\",\"type\":\"address\"}],\"name\":\"Unpaused\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"address\",\"name\":\"implementation\",\"type\":\"address\"}],\"name\":\"Upgraded\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"address\",\"name\":\"player\",\"type\":\"address\"},{\"indexed\":false,\"internalType\":\"uint256\",\"name\":\"amount\",\"type\":\"uint256\"}],\"name\":\"Withdrawn\",\"type\":\"event\"},{\"inputs\":[],\"name\":\"CANCEL_DELAY\",\"outputs\":[{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"DEFAULT_ADMIN_ROLE\",\"outputs\":[{\"internalType\":\"bytes32\",\"name\":\"\",\"type\":\"bytes32\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"MAX_FEE_BPS\",\"outputs\":[{\"internalType\":\"uint16\",\"name\":\"\",\"type\":\"uint16\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"OPERATOR_ROLE\",\"outputs\":[{\"internalType\":\"bytes32\",\"name\":\"\",\"type\":\"bytes32\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"UPGRADE_INTERFACE_VERSION\",\"outputs\":[{\"internalType\":\"string\",\"name\":\"\",\"type\":\"string\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"\",\"type\":\"address\"}],\"name\":\"balances\",\"outputs\":[{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"uint256\",\"name\":\"duelId\",\"type\":\"uint256\"}],\"name\":\"cancelDuel\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"p1\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"p2\",\"type\":\"address\"},{\"internalType\":\"uint8\",\"name\":\"gameType\",\"type\":\"uint8\"},{\"internalType\":\"uint8\",\"name\":\"tierId\",\"type\":\"uint8\"}],\"name\":\"createDuel\",\"outputs\":[],\"stateMutability\":\"payable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"uint256\",\"name\":\"amount\",\"type\":\"uint256\"}],\"name\":\"deposit\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"duelCounter\",\"outputs\":[{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"}],\"name\":\"duels\",\"outputs\":[{\"internalType\":\"address\",\"name\":\"player1\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"player2\",\"type\":\"address\"},{\"internalType\":\"uint256\",\"name\":\"amount\",\"type\":\"uint256\"},{\"internalType\":\"uint8\",\"name\":\"gameType\",\"type\":\"uint8\"},{\"internalType\":\"uint8\",\"name\":\"tier\",\"type\":\"uint8\"},{\"internalType\":\"enum CryptoDuelsVault.DuelStatus\",\"name\":\"status\",\"type\":\"uint8\"},{\"internalType\":\"uint256\",\"name\":\"createdBlock\",\"type\":\"uint256\"},{\"internalType\":\"bytes32\",\"name\":\"vrfRequestHash\",\"type\":\"bytes32\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"feeReceiverOps\",\"outputs\":[{\"internalType\":\"address\",\"name\":\"\",\"type\":\"address\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"feeReceiverRON\",\"outputs\":[{\"internalType\":\"address\",\"name\":\"\",\"type\":\"address\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"feeReceiverTreasury\",\"outputs\":[{\"internalType\":\"address\",\"name\":\"\",\"type\":\"address\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"gameResolver\",\"outputs\":[{\"internalType\":\"address\",\"name\":\"\",\"type\":\"address\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"bytes32\",\"name\":\"role\",\"type\":\"bytes32\"}],\"name\":\"getRoleAdmin\",\"outputs\":[{\"internalType\":\"bytes32\",\"name\":\"\",\"type\":\"bytes32\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"bytes32\",\"name\":\"role\",\"type\":\"bytes32\"},{\"internalType\":\"address\",\"name\":\"account\",\"type\":\"address\"}],\"name\":\"grantRole\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"bytes32\",\"name\":\"role\",\"type\":\"bytes32\"},{\"internalType\":\"address\",\"name\":\"account\",\"type\":\"address\"}],\"name\":\"hasRole\",\"outputs\":[{\"internalType\":\"bool\",\"name\":\"\",\"type\":\"bool\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"\",\"type\":\"address\"}],\"name\":\"inDuel\",\"outputs\":[{\"internalType\":\"bool\",\"name\":\"\",\"type\":\"bool\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"_owner\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"_operator\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"_feeRON\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"_feeTreasury\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"_feeOps\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"_gameResolver\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"_usdc\",\"type\":\"address\"}],\"name\":\"initialize\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"pause\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"paused\",\"outputs\":[{\"internalType\":\"bool\",\"name\":\"\",\"type\":\"bool\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"proxiableUUID\",\"outputs\":[{\"internalType\":\"bytes32\",\"name\":\"\",\"type\":\"bytes32\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"bytes32\",\"name\":\"reqHash\",\"type\":\"bytes32\"},{\"internalType\":\"uint256\",\"name\":\"randomSeed\",\"type\":\"uint256\"}],\"name\":\"rawFulfillRandomSeed\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"bytes32\",\"name\":\"role\",\"type\":\"bytes32\"},{\"internalType\":\"address\",\"name\":\"callerConfirmation\",\"type\":\"address\"}],\"name\":\"renounceRole\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"bytes32\",\"name\":\"role\",\"type\":\"bytes32\"},{\"internalType\":\"address\",\"name\":\"account\",\"type\":\"address\"}],\"name\":\"revokeRole\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"_feeOps\",\"type\":\"address\"}],\"name\":\"setFeeReceiverOps\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"_resolver\",\"type\":\"address\"}],\"name\":\"setGameResolver\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"uint8\",\"name\":\"tierId\",\"type\":\"uint8\"},{\"internalType\":\"uint256\",\"name\":\"amount\",\"type\":\"uint256\"},{\"internalType\":\"uint16\",\"name\":\"feeBps\",\"type\":\"uint16\"},{\"internalType\":\"bool\",\"name\":\"active\",\"type\":\"bool\"}],\"name\":\"setTier\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"bytes4\",\"name\":\"interfaceId\",\"type\":\"bytes4\"}],\"name\":\"supportsInterface\",\"outputs\":[{\"internalType\":\"bool\",\"name\":\"\",\"type\":\"bool\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"uint8\",\"name\":\"\",\"type\":\"uint8\"}],\"name\":\"tiers\",\"outputs\":[{\"internalType\":\"uint256\",\"name\":\"amount\",\"type\":\"uint256\"},{\"internalType\":\"uint16\",\"name\":\"feeBps\",\"type\":\"uint16\"},{\"internalType\":\"bool\",\"name\":\"active\",\"type\":\"bool\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"totalEscrow\",\"outputs\":[{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"unpause\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"newImplementation\",\"type\":\"address\"},{\"internalType\":\"bytes\",\"name\":\"data\",\"type\":\"bytes\"}],\"name\":\"upgradeToAndCall\",\"outputs\":[],\"stateMutability\":\"payable\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"usdc\",\"outputs\":[{\"internalType\":\"contract IERC20\",\"name\":\"\",\"type\":\"address\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"vrfCoordinator\",\"outputs\":[{\"internalType\":\"address\",\"name\":\"\",\"type\":\"address\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"bytes32\",\"name\":\"\",\"type\":\"bytes32\"}],\"name\":\"vrfRequestToDuelId\",\"outputs\":[{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"uint256\",\"name\":\"amount\",\"type\":\"uint256\"}],\"name\":\"withdraw\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"stateMutability\":\"payable\",\"type\":\"receive\"}],\"devdoc\":{\"author\":\"CryptoDuels\",\"details\":\"UUPS upgradeable via hardhat-deploy. VRF coordinator is immutable      (set in constructor). Fee wallets for RON and Treasury are immutable      (set in initialize). Only feeReceiverOps is mutable.      Security invariants (must ALWAYS hold):        1. sum(balances[]) + sum(activeEscrows[]) == USDC.balanceOf(this)        2. A player cannot be in two duels simultaneously (inDuel mapping)        3. Only VRF coordinator can resolve duels        4. Fee never exceeds configured bps        5. withdraw() and cancelDuel() MUST work during pause\",\"errors\":{\"AccessControlBadConfirmation()\":[{\"details\":\"The caller of a function is not the expected one. NOTE: Don't confuse with {AccessControlUnauthorizedAccount}.\"}],\"AccessControlUnauthorizedAccount(address,bytes32)\":[{\"details\":\"The `account` is missing a role.\"}],\"AddressEmptyCode(address)\":[{\"details\":\"There's no code at `target` (it is not a contract).\"}],\"ERC1967InvalidImplementation(address)\":[{\"details\":\"The `implementation` of the proxy is invalid.\"}],\"ERC1967NonPayable()\":[{\"details\":\"An upgrade function sees `msg.value > 0` that may be lost.\"}],\"EnforcedPause()\":[{\"details\":\"The operation failed because the contract is paused.\"}],\"ExpectedPause()\":[{\"details\":\"The operation failed because the contract is not paused.\"}],\"FailedCall()\":[{\"details\":\"A call to an address target failed. The target may have reverted.\"}],\"InvalidInitialization()\":[{\"details\":\"The contract is already initialized.\"}],\"NotInitializing()\":[{\"details\":\"The contract is not initializing.\"}],\"ReentrancyGuardReentrantCall()\":[{\"details\":\"Unauthorized reentrant call.\"}],\"SafeERC20FailedOperation(address)\":[{\"details\":\"An operation with an ERC-20 token failed.\"}],\"UUPSUnauthorizedCallContext()\":[{\"details\":\"The call is from an unauthorized context.\"}],\"UUPSUnsupportedProxiableUUID(bytes32)\":[{\"details\":\"The storage `slot` is unsupported as a UUID.\"}]},\"events\":{\"Initialized(uint64)\":{\"details\":\"Triggered when the contract has been initialized or reinitialized.\"},\"Paused(address)\":{\"details\":\"Emitted when the pause is triggered by `account`.\"},\"RoleAdminChanged(bytes32,bytes32,bytes32)\":{\"details\":\"Emitted when `newAdminRole` is set as ``role``'s admin role, replacing `previousAdminRole` `DEFAULT_ADMIN_ROLE` is the starting admin for all roles, despite {RoleAdminChanged} not being emitted to signal this.\"},\"RoleGranted(bytes32,address,address)\":{\"details\":\"Emitted when `account` is granted `role`. `sender` is the account that originated the contract call. This account bears the admin role (for the granted role). Expected in cases where the role was granted using the internal {AccessControl-_grantRole}.\"},\"RoleRevoked(bytes32,address,address)\":{\"details\":\"Emitted when `account` is revoked `role`. `sender` is the account that originated the contract call:   - if using `revokeRole`, it is the admin role bearer   - if using `renounceRole`, it is the role bearer (i.e. `account`)\"},\"Unpaused(address)\":{\"details\":\"Emitted when the pause is lifted by `account`.\"},\"Upgraded(address)\":{\"details\":\"Emitted when the implementation is upgraded.\"}},\"kind\":\"dev\",\"methods\":{\"cancelDuel(uint256)\":{\"details\":\"NEVER paused \\u2014 players must always recover their funds.      Only callable by duel participants. Returns escrow to both players.\",\"params\":{\"duelId\":\"The duel to cancel.\"}},\"constructor\":{\"custom:oz-upgrades-unsafe-allow\":\"constructor\"},\"createDuel(address,address,uint8,uint8)\":{\"details\":\"Only callable by OPERATOR_ROLE. Atomically re-verifies balances on-chain.      msg.value is forwarded to the VRF coordinator as payment.\",\"params\":{\"gameType\":\"Game type ID (0=CoinFlip, 1=Dice, 2=HigherLower).\",\"p1\":\"Player 1 address.\",\"p2\":\"Player 2 address.\",\"tierId\":\"Tier ID for entry amount and fee.\"}},\"deposit(uint256)\":{\"details\":\"Uses SafeERC20. Caller must approve this contract first.\",\"params\":{\"amount\":\"Amount of USDC (6 decimals) to deposit.\"}},\"getRoleAdmin(bytes32)\":{\"details\":\"Returns the admin role that controls `role`. See {grantRole} and {revokeRole}. To change a role's admin, use {_setRoleAdmin}.\"},\"grantRole(bytes32,address)\":{\"details\":\"Grants `role` to `account`. If `account` had not been already granted `role`, emits a {RoleGranted} event. Requirements: - the caller must have ``role``'s admin role. May emit a {RoleGranted} event.\"},\"hasRole(bytes32,address)\":{\"details\":\"Returns `true` if `account` has been granted `role`.\"},\"initialize(address,address,address,address,address,address,address)\":{\"params\":{\"_feeOps\":\"60% fee wallet (mutable by admin).\",\"_feeRON\":\"20% fee wallet (IMMUTABLE after init).\",\"_feeTreasury\":\"20% fee wallet (IMMUTABLE after init).\",\"_gameResolver\":\"Address of the GameResolver contract.\",\"_operator\":\"Backend wallet that calls createDuel.\",\"_owner\":\"Admin (DEFAULT_ADMIN_ROLE). Should be a Gnosis Safe.\",\"_usdc\":\"Address of the USDC token on Ronin.\"}},\"paused()\":{\"details\":\"Returns true if the contract is paused, and false otherwise.\"},\"proxiableUUID()\":{\"details\":\"Implementation of the ERC-1822 {proxiableUUID} function. This returns the storage slot used by the implementation. It is used to validate the implementation's compatibility when performing an upgrade. IMPORTANT: A proxy pointing at a proxiable contract should not be considered proxiable itself, because this risks bricking a proxy that upgrades to it, by delegating to itself until out of gas. Thus it is critical that this function revert if invoked through a proxy. This is guaranteed by the `notDelegated` modifier.\"},\"rawFulfillRandomSeed(bytes32,uint256)\":{\"details\":\"MUST NOT be overridden. Override `_fulfillRandomSeed` instead.\"},\"renounceRole(bytes32,address)\":{\"details\":\"Revokes `role` from the calling account. Roles are often managed via {grantRole} and {revokeRole}: this function's purpose is to provide a mechanism for accounts to lose their privileges if they are compromised (such as when a trusted device is misplaced). If the calling account had been revoked `role`, emits a {RoleRevoked} event. Requirements: - the caller must be `callerConfirmation`. May emit a {RoleRevoked} event.\"},\"revokeRole(bytes32,address)\":{\"details\":\"Revokes `role` from `account`. If `account` had been granted `role`, emits a {RoleRevoked} event. Requirements: - the caller must have ``role``'s admin role. May emit a {RoleRevoked} event.\"},\"setFeeReceiverOps(address)\":{\"details\":\"feeReceiverRON and feeReceiverTreasury are IMMUTABLE.\"},\"setGameResolver(address)\":{\"details\":\"Only call when no ACTIVE duels exist. New resolver applies to future duels.\"},\"setTier(uint8,uint256,uint16,bool)\":{\"params\":{\"active\":\"Whether the tier accepts new duels.\",\"amount\":\"Entry amount in USDC (6 decimals).\",\"feeBps\":\"Fee in basis points (max MAX_FEE_BPS).\",\"tierId\":\"Tier identifier (1-255).\"}},\"supportsInterface(bytes4)\":{\"details\":\"Returns true if this contract implements the interface defined by `interfaceId`. See the corresponding https://eips.ethereum.org/EIPS/eip-165#how-interfaces-are-identified[ERC section] to learn more about how these ids are created. This function call must use less than 30 000 gas.\"},\"upgradeToAndCall(address,bytes)\":{\"custom:oz-upgrades-unsafe-allow-reachable\":\"delegatecall\",\"details\":\"Upgrade the implementation of the proxy to `newImplementation`, and subsequently execute the function call encoded in `data`. Calls {_authorizeUpgrade}. Emits an {Upgraded} event.\"},\"withdraw(uint256)\":{\"details\":\"NEVER paused \\u2014 users must always access their funds.\",\"params\":{\"amount\":\"Amount of USDC (6 decimals) to withdraw.\"}}},\"stateVariables\":{\"__gap\":{\"details\":\"Reserved storage for future upgrades.\"}},\"title\":\"CryptoDuelsVault\",\"version\":1},\"userdoc\":{\"kind\":\"user\",\"methods\":{\"CANCEL_DELAY()\":{\"notice\":\"Blocks to wait before a duel can be cancelled (~5 min on Ronin).\"},\"MAX_FEE_BPS()\":{\"notice\":\"Maximum fee in basis points (10% hard cap).\"},\"cancelDuel(uint256)\":{\"notice\":\"Cancel an active duel after CANCEL_DELAY blocks.\"},\"createDuel(address,address,uint8,uint8)\":{\"notice\":\"Create a duel between two players. Requests VRF for resolution.\"},\"deposit(uint256)\":{\"notice\":\"Deposit USDC into the vault. Caller's balance is credited.\"},\"feeReceiverOps()\":{\"notice\":\"Mutable fee wallet: 60% for operations.\"},\"feeReceiverRON()\":{\"notice\":\"Immutable fee wallet: 20% for RON governance.\"},\"feeReceiverTreasury()\":{\"notice\":\"Immutable fee wallet: 20% for treasury.\"},\"initialize(address,address,address,address,address,address,address)\":{\"notice\":\"Initialize the vault proxy. Called once after deploy.\"},\"pause()\":{\"notice\":\"Pause deposit and createDuel. withdraw and cancelDuel remain active.\"},\"rawFulfillRandomSeed(bytes32,uint256)\":{\"notice\":\"Called by the VRF Coordinator to deliver randomness.\"},\"setFeeReceiverOps(address)\":{\"notice\":\"Update the operations fee wallet (60%).\"},\"setGameResolver(address)\":{\"notice\":\"Update the GameResolver address.\"},\"setTier(uint8,uint256,uint16,bool)\":{\"notice\":\"Configure a tier's entry amount, fee, and active status.\"},\"totalEscrow()\":{\"notice\":\"Total USDC held in active duel escrows.\"},\"unpause()\":{\"notice\":\"Unpause deposit and createDuel.\"},\"vrfCoordinator()\":{\"notice\":\"Returns the VRF Coordinator address.\"},\"withdraw(uint256)\":{\"notice\":\"Withdraw USDC from the vault to caller's wallet.\"}},\"notice\":\"Custodial vault for P2P duels on Ronin. Manages deposits, escrows,         VRF-based game resolution, and fee distribution.\",\"version\":1}},\"settings\":{\"compilationTarget\":{\"project/contracts/CryptoDuelsVault.sol\":\"CryptoDuelsVault\"},\"evmVersion\":\"cancun\",\"libraries\":{},\"metadata\":{\"bytecodeHash\":\"ipfs\",\"useLiteralContent\":true},\"optimizer\":{\"enabled\":true,\"runs\":200},\"remappings\":[\"npm/@openzeppelin/contracts-upgradeable@5.6.1/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\",\"project/:@openzeppelin/contracts-upgradeable/=npm/@openzeppelin/contracts-upgradeable@5.6.1/\",\"project/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\"]},\"sources\":{\"npm/@openzeppelin/contracts-upgradeable@5.6.1/access/AccessControlUpgradeable.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.6.0) (access/AccessControl.sol)\\n\\npragma solidity ^0.8.20;\\n\\nimport {IAccessControl} from \\\"@openzeppelin/contracts/access/IAccessControl.sol\\\";\\nimport {ContextUpgradeable} from \\\"../utils/ContextUpgradeable.sol\\\";\\nimport {ERC165Upgradeable} from \\\"../utils/introspection/ERC165Upgradeable.sol\\\";\\nimport {Initializable} from \\\"@openzeppelin/contracts/proxy/utils/Initializable.sol\\\";\\n\\n/**\\n * @dev Contract module that allows children to implement role-based access\\n * control mechanisms. This is a lightweight version that doesn't allow enumerating role\\n * members except through off-chain means by accessing the contract event logs. Some\\n * applications may benefit from on-chain enumerability, for those cases see\\n * {AccessControlEnumerable}.\\n *\\n * Roles are referred to by their `bytes32` identifier. These should be exposed\\n * in the external API and be unique. The best way to achieve this is by\\n * using `public constant` hash digests:\\n *\\n * ```solidity\\n * bytes32 public constant MY_ROLE = keccak256(\\\"MY_ROLE\\\");\\n * ```\\n *\\n * Roles can be used to represent a set of permissions. To restrict access to a\\n * function call, use {hasRole}:\\n *\\n * ```solidity\\n * function foo() public {\\n *     require(hasRole(MY_ROLE, msg.sender));\\n *     ...\\n * }\\n * ```\\n *\\n * Roles can be granted and revoked dynamically via the {grantRole} and\\n * {revokeRole} functions. Each role has an associated admin role, and only\\n * accounts that have a role's admin role can call {grantRole} and {revokeRole}.\\n *\\n * By default, the admin role for all roles is `DEFAULT_ADMIN_ROLE`, which means\\n * that only accounts with this role will be able to grant or revoke other\\n * roles. More complex role relationships can be created by using\\n * {_setRoleAdmin}.\\n *\\n * WARNING: The `DEFAULT_ADMIN_ROLE` is also its own admin: it has permission to\\n * grant and revoke this role. Extra precautions should be taken to secure\\n * accounts that have been granted it. We recommend using {AccessControlDefaultAdminRules}\\n * to enforce additional security measures for this role.\\n */\\nabstract contract AccessControlUpgradeable is Initializable, ContextUpgradeable, IAccessControl, ERC165Upgradeable {\\n    struct RoleData {\\n        mapping(address account => bool) hasRole;\\n        bytes32 adminRole;\\n    }\\n\\n    bytes32 public constant DEFAULT_ADMIN_ROLE = 0x00;\\n\\n\\n    /// @custom:storage-location erc7201:openzeppelin.storage.AccessControl\\n    struct AccessControlStorage {\\n        mapping(bytes32 role => RoleData) _roles;\\n    }\\n\\n    // keccak256(abi.encode(uint256(keccak256(\\\"openzeppelin.storage.AccessControl\\\")) - 1)) & ~bytes32(uint256(0xff))\\n    bytes32 private constant AccessControlStorageLocation = 0x02dd7bc7dec4dceedda775e58dd541e08a116c6c53815c0bd028192f7b626800;\\n\\n    function _getAccessControlStorage() private pure returns (AccessControlStorage storage $) {\\n        assembly {\\n            $.slot := AccessControlStorageLocation\\n        }\\n    }\\n\\n    /**\\n     * @dev Modifier that checks that an account has a specific role. Reverts\\n     * with an {AccessControlUnauthorizedAccount} error including the required role.\\n     */\\n    modifier onlyRole(bytes32 role) {\\n        _checkRole(role);\\n        _;\\n    }\\n\\n    function __AccessControl_init() internal onlyInitializing {\\n    }\\n\\n    function __AccessControl_init_unchained() internal onlyInitializing {\\n    }\\n    /// @inheritdoc ERC165Upgradeable\\n    function supportsInterface(bytes4 interfaceId) public view virtual override returns (bool) {\\n        return interfaceId == type(IAccessControl).interfaceId || super.supportsInterface(interfaceId);\\n    }\\n\\n    /**\\n     * @dev Returns `true` if `account` has been granted `role`.\\n     */\\n    function hasRole(bytes32 role, address account) public view virtual returns (bool) {\\n        AccessControlStorage storage $ = _getAccessControlStorage();\\n        return $._roles[role].hasRole[account];\\n    }\\n\\n    /**\\n     * @dev Reverts with an {AccessControlUnauthorizedAccount} error if `_msgSender()`\\n     * is missing `role`. Overriding this function changes the behavior of the {onlyRole} modifier.\\n     */\\n    function _checkRole(bytes32 role) internal view virtual {\\n        _checkRole(role, _msgSender());\\n    }\\n\\n    /**\\n     * @dev Reverts with an {AccessControlUnauthorizedAccount} error if `account`\\n     * is missing `role`.\\n     */\\n    function _checkRole(bytes32 role, address account) internal view virtual {\\n        if (!hasRole(role, account)) {\\n            revert AccessControlUnauthorizedAccount(account, role);\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns the admin role that controls `role`. See {grantRole} and\\n     * {revokeRole}.\\n     *\\n     * To change a role's admin, use {_setRoleAdmin}.\\n     */\\n    function getRoleAdmin(bytes32 role) public view virtual returns (bytes32) {\\n        AccessControlStorage storage $ = _getAccessControlStorage();\\n        return $._roles[role].adminRole;\\n    }\\n\\n    /**\\n     * @dev Grants `role` to `account`.\\n     *\\n     * If `account` had not been already granted `role`, emits a {RoleGranted}\\n     * event.\\n     *\\n     * Requirements:\\n     *\\n     * - the caller must have ``role``'s admin role.\\n     *\\n     * May emit a {RoleGranted} event.\\n     */\\n    function grantRole(bytes32 role, address account) public virtual onlyRole(getRoleAdmin(role)) {\\n        _grantRole(role, account);\\n    }\\n\\n    /**\\n     * @dev Revokes `role` from `account`.\\n     *\\n     * If `account` had been granted `role`, emits a {RoleRevoked} event.\\n     *\\n     * Requirements:\\n     *\\n     * - the caller must have ``role``'s admin role.\\n     *\\n     * May emit a {RoleRevoked} event.\\n     */\\n    function revokeRole(bytes32 role, address account) public virtual onlyRole(getRoleAdmin(role)) {\\n        _revokeRole(role, account);\\n    }\\n\\n    /**\\n     * @dev Revokes `role` from the calling account.\\n     *\\n     * Roles are often managed via {grantRole} and {revokeRole}: this function's\\n     * purpose is to provide a mechanism for accounts to lose their privileges\\n     * if they are compromised (such as when a trusted device is misplaced).\\n     *\\n     * If the calling account had been revoked `role`, emits a {RoleRevoked}\\n     * event.\\n     *\\n     * Requirements:\\n     *\\n     * - the caller must be `callerConfirmation`.\\n     *\\n     * May emit a {RoleRevoked} event.\\n     */\\n    function renounceRole(bytes32 role, address callerConfirmation) public virtual {\\n        if (callerConfirmation != _msgSender()) {\\n            revert AccessControlBadConfirmation();\\n        }\\n\\n        _revokeRole(role, callerConfirmation);\\n    }\\n\\n    /**\\n     * @dev Sets `adminRole` as ``role``'s admin role.\\n     *\\n     * Emits a {RoleAdminChanged} event.\\n     */\\n    function _setRoleAdmin(bytes32 role, bytes32 adminRole) internal virtual {\\n        AccessControlStorage storage $ = _getAccessControlStorage();\\n        bytes32 previousAdminRole = getRoleAdmin(role);\\n        $._roles[role].adminRole = adminRole;\\n        emit RoleAdminChanged(role, previousAdminRole, adminRole);\\n    }\\n\\n    /**\\n     * @dev Attempts to grant `role` to `account` and returns a boolean indicating if `role` was granted.\\n     *\\n     * Internal function without access restriction.\\n     *\\n     * May emit a {RoleGranted} event.\\n     */\\n    function _grantRole(bytes32 role, address account) internal virtual returns (bool) {\\n        AccessControlStorage storage $ = _getAccessControlStorage();\\n        if (!hasRole(role, account)) {\\n            $._roles[role].hasRole[account] = true;\\n            emit RoleGranted(role, account, _msgSender());\\n            return true;\\n        } else {\\n            return false;\\n        }\\n    }\\n\\n    /**\\n     * @dev Attempts to revoke `role` from `account` and returns a boolean indicating if `role` was revoked.\\n     *\\n     * Internal function without access restriction.\\n     *\\n     * May emit a {RoleRevoked} event.\\n     */\\n    function _revokeRole(bytes32 role, address account) internal virtual returns (bool) {\\n        AccessControlStorage storage $ = _getAccessControlStorage();\\n        if (hasRole(role, account)) {\\n            $._roles[role].hasRole[account] = false;\\n            emit RoleRevoked(role, account, _msgSender());\\n            return true;\\n        } else {\\n            return false;\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0xe3a2cff969716ebedd6f9fc7f4cbc499449e9bd0377afa49dab9e9c21212a50e\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts-upgradeable@5.6.1/proxy/utils/UUPSUpgradeable.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n\\npragma solidity ^0.8.22;\\n\\nimport {UUPSUpgradeable} from \\\"@openzeppelin/contracts/proxy/utils/UUPSUpgradeable.sol\\\";\\n\",\"keccak256\":\"0x4918e374e9ce84e9b196486bafbd46851d5e72ab315e31f0b1d7c443dcfea5bf\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts-upgradeable@5.6.1/utils/ContextUpgradeable.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.0.1) (utils/Context.sol)\\n\\npragma solidity ^0.8.20;\\nimport {Initializable} from \\\"@openzeppelin/contracts/proxy/utils/Initializable.sol\\\";\\n\\n/**\\n * @dev Provides information about the current execution context, including the\\n * sender of the transaction and its data. While these are generally available\\n * via msg.sender and msg.data, they should not be accessed in such a direct\\n * manner, since when dealing with meta-transactions the account sending and\\n * paying for execution may not be the actual sender (as far as an application\\n * is concerned).\\n *\\n * This contract is only required for intermediate, library-like contracts.\\n */\\nabstract contract ContextUpgradeable is Initializable {\\n    function __Context_init() internal onlyInitializing {\\n    }\\n\\n    function __Context_init_unchained() internal onlyInitializing {\\n    }\\n    function _msgSender() internal view virtual returns (address) {\\n        return msg.sender;\\n    }\\n\\n    function _msgData() internal view virtual returns (bytes calldata) {\\n        return msg.data;\\n    }\\n\\n    function _contextSuffixLength() internal view virtual returns (uint256) {\\n        return 0;\\n    }\\n}\\n\",\"keccak256\":\"0xad316bdc3ee64a0e29773256245045dc57b92660799ff14f668f7c0da9456a9d\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts-upgradeable@5.6.1/utils/PausableUpgradeable.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.3.0) (utils/Pausable.sol)\\n\\npragma solidity ^0.8.20;\\n\\nimport {ContextUpgradeable} from \\\"../utils/ContextUpgradeable.sol\\\";\\nimport {Initializable} from \\\"@openzeppelin/contracts/proxy/utils/Initializable.sol\\\";\\n\\n/**\\n * @dev Contract module which allows children to implement an emergency stop\\n * mechanism that can be triggered by an authorized account.\\n *\\n * This module is used through inheritance. It will make available the\\n * modifiers `whenNotPaused` and `whenPaused`, which can be applied to\\n * the functions of your contract. Note that they will not be pausable by\\n * simply including this module, only once the modifiers are put in place.\\n */\\nabstract contract PausableUpgradeable is Initializable, ContextUpgradeable {\\n    /// @custom:storage-location erc7201:openzeppelin.storage.Pausable\\n    struct PausableStorage {\\n        bool _paused;\\n    }\\n\\n    // keccak256(abi.encode(uint256(keccak256(\\\"openzeppelin.storage.Pausable\\\")) - 1)) & ~bytes32(uint256(0xff))\\n    bytes32 private constant PausableStorageLocation = 0xcd5ed15c6e187e77e9aee88184c21f4f2182ab5827cb3b7e07fbedcd63f03300;\\n\\n    function _getPausableStorage() private pure returns (PausableStorage storage $) {\\n        assembly {\\n            $.slot := PausableStorageLocation\\n        }\\n    }\\n\\n    /**\\n     * @dev Emitted when the pause is triggered by `account`.\\n     */\\n    event Paused(address account);\\n\\n    /**\\n     * @dev Emitted when the pause is lifted by `account`.\\n     */\\n    event Unpaused(address account);\\n\\n    /**\\n     * @dev The operation failed because the contract is paused.\\n     */\\n    error EnforcedPause();\\n\\n    /**\\n     * @dev The operation failed because the contract is not paused.\\n     */\\n    error ExpectedPause();\\n\\n    /**\\n     * @dev Modifier to make a function callable only when the contract is not paused.\\n     *\\n     * Requirements:\\n     *\\n     * - The contract must not be paused.\\n     */\\n    modifier whenNotPaused() {\\n        _requireNotPaused();\\n        _;\\n    }\\n\\n    /**\\n     * @dev Modifier to make a function callable only when the contract is paused.\\n     *\\n     * Requirements:\\n     *\\n     * - The contract must be paused.\\n     */\\n    modifier whenPaused() {\\n        _requirePaused();\\n        _;\\n    }\\n\\n    function __Pausable_init() internal onlyInitializing {\\n    }\\n\\n    function __Pausable_init_unchained() internal onlyInitializing {\\n    }\\n    /**\\n     * @dev Returns true if the contract is paused, and false otherwise.\\n     */\\n    function paused() public view virtual returns (bool) {\\n        PausableStorage storage $ = _getPausableStorage();\\n        return $._paused;\\n    }\\n\\n    /**\\n     * @dev Throws if the contract is paused.\\n     */\\n    function _requireNotPaused() internal view virtual {\\n        if (paused()) {\\n            revert EnforcedPause();\\n        }\\n    }\\n\\n    /**\\n     * @dev Throws if the contract is not paused.\\n     */\\n    function _requirePaused() internal view virtual {\\n        if (!paused()) {\\n            revert ExpectedPause();\\n        }\\n    }\\n\\n    /**\\n     * @dev Triggers stopped state.\\n     *\\n     * Requirements:\\n     *\\n     * - The contract must not be paused.\\n     */\\n    function _pause() internal virtual whenNotPaused {\\n        PausableStorage storage $ = _getPausableStorage();\\n        $._paused = true;\\n        emit Paused(_msgSender());\\n    }\\n\\n    /**\\n     * @dev Returns to normal state.\\n     *\\n     * Requirements:\\n     *\\n     * - The contract must be paused.\\n     */\\n    function _unpause() internal virtual whenPaused {\\n        PausableStorage storage $ = _getPausableStorage();\\n        $._paused = false;\\n        emit Unpaused(_msgSender());\\n    }\\n}\\n\",\"keccak256\":\"0x1149f6c3445a564f5b9cd27c2dc85c6bcaed254c67cb57a416bc7ca1f667ad1f\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts-upgradeable@5.6.1/utils/introspection/ERC165Upgradeable.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (utils/introspection/ERC165.sol)\\n\\npragma solidity ^0.8.20;\\n\\nimport {IERC165} from \\\"@openzeppelin/contracts/utils/introspection/IERC165.sol\\\";\\nimport {Initializable} from \\\"@openzeppelin/contracts/proxy/utils/Initializable.sol\\\";\\n\\n/**\\n * @dev Implementation of the {IERC165} interface.\\n *\\n * Contracts that want to implement ERC-165 should inherit from this contract and override {supportsInterface} to check\\n * for the additional interface id that will be supported. For example:\\n *\\n * ```solidity\\n * function supportsInterface(bytes4 interfaceId) public view virtual override returns (bool) {\\n *     return interfaceId == type(MyInterface).interfaceId || super.supportsInterface(interfaceId);\\n * }\\n * ```\\n */\\nabstract contract ERC165Upgradeable is Initializable, IERC165 {\\n    function __ERC165_init() internal onlyInitializing {\\n    }\\n\\n    function __ERC165_init_unchained() internal onlyInitializing {\\n    }\\n    /// @inheritdoc IERC165\\n    function supportsInterface(bytes4 interfaceId) public view virtual returns (bool) {\\n        return interfaceId == type(IERC165).interfaceId;\\n    }\\n}\\n\",\"keccak256\":\"0x16b88aca1f1c3aa38783416d86207ce6fe574fcd1993dfe54403b5c8b6c74224\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/access/IAccessControl.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (access/IAccessControl.sol)\\n\\npragma solidity >=0.8.4;\\n\\n/**\\n * @dev External interface of AccessControl declared to support ERC-165 detection.\\n */\\ninterface IAccessControl {\\n    /**\\n     * @dev The `account` is missing a role.\\n     */\\n    error AccessControlUnauthorizedAccount(address account, bytes32 neededRole);\\n\\n    /**\\n     * @dev The caller of a function is not the expected one.\\n     *\\n     * NOTE: Don't confuse with {AccessControlUnauthorizedAccount}.\\n     */\\n    error AccessControlBadConfirmation();\\n\\n    /**\\n     * @dev Emitted when `newAdminRole` is set as ``role``'s admin role, replacing `previousAdminRole`\\n     *\\n     * `DEFAULT_ADMIN_ROLE` is the starting admin for all roles, despite\\n     * {RoleAdminChanged} not being emitted to signal this.\\n     */\\n    event RoleAdminChanged(bytes32 indexed role, bytes32 indexed previousAdminRole, bytes32 indexed newAdminRole);\\n\\n    /**\\n     * @dev Emitted when `account` is granted `role`.\\n     *\\n     * `sender` is the account that originated the contract call. This account bears the admin role (for the granted role).\\n     * Expected in cases where the role was granted using the internal {AccessControl-_grantRole}.\\n     */\\n    event RoleGranted(bytes32 indexed role, address indexed account, address indexed sender);\\n\\n    /**\\n     * @dev Emitted when `account` is revoked `role`.\\n     *\\n     * `sender` is the account that originated the contract call:\\n     *   - if using `revokeRole`, it is the admin role bearer\\n     *   - if using `renounceRole`, it is the role bearer (i.e. `account`)\\n     */\\n    event RoleRevoked(bytes32 indexed role, address indexed account, address indexed sender);\\n\\n    /**\\n     * @dev Returns `true` if `account` has been granted `role`.\\n     */\\n    function hasRole(bytes32 role, address account) external view returns (bool);\\n\\n    /**\\n     * @dev Returns the admin role that controls `role`. See {grantRole} and\\n     * {revokeRole}.\\n     *\\n     * To change a role's admin, use {AccessControl-_setRoleAdmin}.\\n     */\\n    function getRoleAdmin(bytes32 role) external view returns (bytes32);\\n\\n    /**\\n     * @dev Grants `role` to `account`.\\n     *\\n     * If `account` had not been already granted `role`, emits a {RoleGranted}\\n     * event.\\n     *\\n     * Requirements:\\n     *\\n     * - the caller must have ``role``'s admin role.\\n     */\\n    function grantRole(bytes32 role, address account) external;\\n\\n    /**\\n     * @dev Revokes `role` from `account`.\\n     *\\n     * If `account` had been granted `role`, emits a {RoleRevoked} event.\\n     *\\n     * Requirements:\\n     *\\n     * - the caller must have ``role``'s admin role.\\n     */\\n    function revokeRole(bytes32 role, address account) external;\\n\\n    /**\\n     * @dev Revokes `role` from the calling account.\\n     *\\n     * Roles are often managed via {grantRole} and {revokeRole}: this function's\\n     * purpose is to provide a mechanism for accounts to lose their privileges\\n     * if they are compromised (such as when a trusted device is misplaced).\\n     *\\n     * If the calling account had been granted `role`, emits a {RoleRevoked}\\n     * event.\\n     *\\n     * Requirements:\\n     *\\n     * - the caller must be `callerConfirmation`.\\n     */\\n    function renounceRole(bytes32 role, address callerConfirmation) external;\\n}\\n\",\"keccak256\":\"0xbff9f59c84e5337689161ce7641c0ef8e872d6a7536fbc1f5133f128887aba3c\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/interfaces/IERC1363.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (interfaces/IERC1363.sol)\\n\\npragma solidity >=0.6.2;\\n\\nimport {IERC20} from \\\"./IERC20.sol\\\";\\nimport {IERC165} from \\\"./IERC165.sol\\\";\\n\\n/**\\n * @title IERC1363\\n * @dev Interface of the ERC-1363 standard as defined in the https://eips.ethereum.org/EIPS/eip-1363[ERC-1363].\\n *\\n * Defines an extension interface for ERC-20 tokens that supports executing code on a recipient contract\\n * after `transfer` or `transferFrom`, or code on a spender contract after `approve`, in a single transaction.\\n */\\ninterface IERC1363 is IERC20, IERC165 {\\n    /*\\n     * Note: the ERC-165 identifier for this interface is 0xb0202a11.\\n     * 0xb0202a11 ===\\n     *   bytes4(keccak256('transferAndCall(address,uint256)')) ^\\n     *   bytes4(keccak256('transferAndCall(address,uint256,bytes)')) ^\\n     *   bytes4(keccak256('transferFromAndCall(address,address,uint256)')) ^\\n     *   bytes4(keccak256('transferFromAndCall(address,address,uint256,bytes)')) ^\\n     *   bytes4(keccak256('approveAndCall(address,uint256)')) ^\\n     *   bytes4(keccak256('approveAndCall(address,uint256,bytes)'))\\n     */\\n\\n    /**\\n     * @dev Moves a `value` amount of tokens from the caller's account to `to`\\n     * and then calls {IERC1363Receiver-onTransferReceived} on `to`.\\n     * @param to The address which you want to transfer to.\\n     * @param value The amount of tokens to be transferred.\\n     * @return A boolean value indicating whether the operation succeeded unless throwing.\\n     */\\n    function transferAndCall(address to, uint256 value) external returns (bool);\\n\\n    /**\\n     * @dev Moves a `value` amount of tokens from the caller's account to `to`\\n     * and then calls {IERC1363Receiver-onTransferReceived} on `to`.\\n     * @param to The address which you want to transfer to.\\n     * @param value The amount of tokens to be transferred.\\n     * @param data Additional data with no specified format, sent in call to `to`.\\n     * @return A boolean value indicating whether the operation succeeded unless throwing.\\n     */\\n    function transferAndCall(address to, uint256 value, bytes calldata data) external returns (bool);\\n\\n    /**\\n     * @dev Moves a `value` amount of tokens from `from` to `to` using the allowance mechanism\\n     * and then calls {IERC1363Receiver-onTransferReceived} on `to`.\\n     * @param from The address which you want to send tokens from.\\n     * @param to The address which you want to transfer to.\\n     * @param value The amount of tokens to be transferred.\\n     * @return A boolean value indicating whether the operation succeeded unless throwing.\\n     */\\n    function transferFromAndCall(address from, address to, uint256 value) external returns (bool);\\n\\n    /**\\n     * @dev Moves a `value` amount of tokens from `from` to `to` using the allowance mechanism\\n     * and then calls {IERC1363Receiver-onTransferReceived} on `to`.\\n     * @param from The address which you want to send tokens from.\\n     * @param to The address which you want to transfer to.\\n     * @param value The amount of tokens to be transferred.\\n     * @param data Additional data with no specified format, sent in call to `to`.\\n     * @return A boolean value indicating whether the operation succeeded unless throwing.\\n     */\\n    function transferFromAndCall(address from, address to, uint256 value, bytes calldata data) external returns (bool);\\n\\n    /**\\n     * @dev Sets a `value` amount of tokens as the allowance of `spender` over the\\n     * caller's tokens and then calls {IERC1363Spender-onApprovalReceived} on `spender`.\\n     * @param spender The address which will spend the funds.\\n     * @param value The amount of tokens to be spent.\\n     * @return A boolean value indicating whether the operation succeeded unless throwing.\\n     */\\n    function approveAndCall(address spender, uint256 value) external returns (bool);\\n\\n    /**\\n     * @dev Sets a `value` amount of tokens as the allowance of `spender` over the\\n     * caller's tokens and then calls {IERC1363Spender-onApprovalReceived} on `spender`.\\n     * @param spender The address which will spend the funds.\\n     * @param value The amount of tokens to be spent.\\n     * @param data Additional data with no specified format, sent in call to `spender`.\\n     * @return A boolean value indicating whether the operation succeeded unless throwing.\\n     */\\n    function approveAndCall(address spender, uint256 value, bytes calldata data) external returns (bool);\\n}\\n\",\"keccak256\":\"0xd5ea07362ab630a6a3dee4285a74cf2377044ca2e4be472755ad64d7c5d4b69d\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/interfaces/IERC165.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (interfaces/IERC165.sol)\\n\\npragma solidity >=0.4.16;\\n\\nimport {IERC165} from \\\"../utils/introspection/IERC165.sol\\\";\\n\",\"keccak256\":\"0x0afcb7e740d1537b252cb2676f600465ce6938398569f09ba1b9ca240dde2dfc\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/interfaces/IERC1967.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (interfaces/IERC1967.sol)\\n\\npragma solidity >=0.4.11;\\n\\n/**\\n * @dev ERC-1967: Proxy Storage Slots. This interface contains the events defined in the ERC.\\n */\\ninterface IERC1967 {\\n    /**\\n     * @dev Emitted when the implementation is upgraded.\\n     */\\n    event Upgraded(address indexed implementation);\\n\\n    /**\\n     * @dev Emitted when the admin account has changed.\\n     */\\n    event AdminChanged(address previousAdmin, address newAdmin);\\n\\n    /**\\n     * @dev Emitted when the beacon is changed.\\n     */\\n    event BeaconUpgraded(address indexed beacon);\\n}\\n\",\"keccak256\":\"0xbf2aefe54b76d7f7bcd4f6da1080b7b1662611937d870b880db584d09cea56b5\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/interfaces/IERC20.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (interfaces/IERC20.sol)\\n\\npragma solidity >=0.4.16;\\n\\nimport {IERC20} from \\\"../token/ERC20/IERC20.sol\\\";\\n\",\"keccak256\":\"0x1a6221315ce0307746c2c4827c125d821ee796c74a676787762f4778671d4f44\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/interfaces/draft-IERC1822.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (interfaces/draft-IERC1822.sol)\\n\\npragma solidity >=0.4.16;\\n\\n/**\\n * @dev ERC-1822: Universal Upgradeable Proxy Standard (UUPS) documents a method for upgradeability through a simplified\\n * proxy whose upgrades are fully controlled by the current implementation.\\n */\\ninterface IERC1822Proxiable {\\n    /**\\n     * @dev Returns the storage slot that the proxiable contract assumes is being used to store the implementation\\n     * address.\\n     *\\n     * IMPORTANT: A proxy pointing at a proxiable contract should not be considered proxiable itself, because this risks\\n     * bricking a proxy that upgrades to it, by delegating to itself until out of gas. Thus it is critical that this\\n     * function revert if invoked through a proxy.\\n     */\\n    function proxiableUUID() external view returns (bytes32);\\n}\\n\",\"keccak256\":\"0x82f757819bf2429a0d4db141b99a4bbe5039e4ef86dfb94e2e6d40577ed5b28b\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/proxy/ERC1967/ERC1967Utils.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.6.0) (proxy/ERC1967/ERC1967Utils.sol)\\n\\npragma solidity ^0.8.21;\\n\\nimport {IBeacon} from \\\"../beacon/IBeacon.sol\\\";\\nimport {IERC1967} from \\\"../../interfaces/IERC1967.sol\\\";\\nimport {Address} from \\\"../../utils/Address.sol\\\";\\nimport {StorageSlot} from \\\"../../utils/StorageSlot.sol\\\";\\n\\n/**\\n * @dev This library provides getters and event emitting update functions for\\n * https://eips.ethereum.org/EIPS/eip-1967[ERC-1967] slots.\\n */\\nlibrary ERC1967Utils {\\n    /**\\n     * @dev Storage slot with the address of the current implementation.\\n     * This is the keccak-256 hash of \\\"eip1967.proxy.implementation\\\" subtracted by 1.\\n     */\\n    // solhint-disable-next-line private-vars-leading-underscore\\n    bytes32 internal constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;\\n\\n    /**\\n     * @dev The `implementation` of the proxy is invalid.\\n     */\\n    error ERC1967InvalidImplementation(address implementation);\\n\\n    /**\\n     * @dev The `admin` of the proxy is invalid.\\n     */\\n    error ERC1967InvalidAdmin(address admin);\\n\\n    /**\\n     * @dev The `beacon` of the proxy is invalid.\\n     */\\n    error ERC1967InvalidBeacon(address beacon);\\n\\n    /**\\n     * @dev An upgrade function sees `msg.value > 0` that may be lost.\\n     */\\n    error ERC1967NonPayable();\\n\\n    /**\\n     * @dev Returns the current implementation address.\\n     */\\n    function getImplementation() internal view returns (address) {\\n        return StorageSlot.getAddressSlot(IMPLEMENTATION_SLOT).value;\\n    }\\n\\n    /**\\n     * @dev Stores a new address in the ERC-1967 implementation slot.\\n     */\\n    function _setImplementation(address newImplementation) private {\\n        if (newImplementation.code.length == 0) {\\n            revert ERC1967InvalidImplementation(newImplementation);\\n        }\\n        StorageSlot.getAddressSlot(IMPLEMENTATION_SLOT).value = newImplementation;\\n    }\\n\\n    /**\\n     * @dev Performs implementation upgrade with additional setup call if data is nonempty.\\n     * This function is payable only if the setup call is performed, otherwise `msg.value` is rejected\\n     * to avoid stuck value in the contract.\\n     *\\n     * Emits an {IERC1967-Upgraded} event.\\n     */\\n    function upgradeToAndCall(address newImplementation, bytes memory data) internal {\\n        _setImplementation(newImplementation);\\n        emit IERC1967.Upgraded(newImplementation);\\n\\n        if (data.length > 0) {\\n            Address.functionDelegateCall(newImplementation, data);\\n        } else {\\n            _checkNonPayable();\\n        }\\n    }\\n\\n    /**\\n     * @dev Storage slot with the admin of the contract.\\n     * This is the keccak-256 hash of \\\"eip1967.proxy.admin\\\" subtracted by 1.\\n     */\\n    // solhint-disable-next-line private-vars-leading-underscore\\n    bytes32 internal constant ADMIN_SLOT = 0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103;\\n\\n    /**\\n     * @dev Returns the current admin.\\n     *\\n     * TIP: To get this value clients can read directly from the storage slot shown below (specified by ERC-1967) using\\n     * the https://ethereum.org/developers/docs/apis/json-rpc/#eth_getstorageat[`eth_getStorageAt`] RPC call.\\n     * `0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103`\\n     */\\n    function getAdmin() internal view returns (address) {\\n        return StorageSlot.getAddressSlot(ADMIN_SLOT).value;\\n    }\\n\\n    /**\\n     * @dev Stores a new address in the ERC-1967 admin slot.\\n     */\\n    function _setAdmin(address newAdmin) private {\\n        if (newAdmin == address(0)) {\\n            revert ERC1967InvalidAdmin(address(0));\\n        }\\n        StorageSlot.getAddressSlot(ADMIN_SLOT).value = newAdmin;\\n    }\\n\\n    /**\\n     * @dev Changes the admin of the proxy.\\n     *\\n     * Emits an {IERC1967-AdminChanged} event.\\n     */\\n    function changeAdmin(address newAdmin) internal {\\n        emit IERC1967.AdminChanged(getAdmin(), newAdmin);\\n        _setAdmin(newAdmin);\\n    }\\n\\n    /**\\n     * @dev The storage slot of the UpgradeableBeacon contract which defines the implementation for this proxy.\\n     * This is the keccak-256 hash of \\\"eip1967.proxy.beacon\\\" subtracted by 1.\\n     */\\n    // solhint-disable-next-line private-vars-leading-underscore\\n    bytes32 internal constant BEACON_SLOT = 0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50;\\n\\n    /**\\n     * @dev Returns the current beacon.\\n     */\\n    function getBeacon() internal view returns (address) {\\n        return StorageSlot.getAddressSlot(BEACON_SLOT).value;\\n    }\\n\\n    /**\\n     * @dev Stores a new beacon in the ERC-1967 beacon slot.\\n     */\\n    function _setBeacon(address newBeacon) private {\\n        if (newBeacon.code.length == 0) {\\n            revert ERC1967InvalidBeacon(newBeacon);\\n        }\\n\\n        StorageSlot.getAddressSlot(BEACON_SLOT).value = newBeacon;\\n\\n        address beaconImplementation = IBeacon(newBeacon).implementation();\\n        if (beaconImplementation.code.length == 0) {\\n            revert ERC1967InvalidImplementation(beaconImplementation);\\n        }\\n    }\\n\\n    /**\\n     * @dev Change the beacon and trigger a setup call if data is nonempty.\\n     * This function is payable only if the setup call is performed, otherwise `msg.value` is rejected\\n     * to avoid stuck value in the contract.\\n     *\\n     * Emits an {IERC1967-BeaconUpgraded} event.\\n     *\\n     * CAUTION: Invoking this function has no effect on an instance of {BeaconProxy} since v5, since\\n     * it uses an immutable beacon without looking at the value of the ERC-1967 beacon slot for\\n     * efficiency.\\n     */\\n    function upgradeBeaconToAndCall(address newBeacon, bytes memory data) internal {\\n        _setBeacon(newBeacon);\\n        emit IERC1967.BeaconUpgraded(newBeacon);\\n\\n        if (data.length > 0) {\\n            Address.functionDelegateCall(IBeacon(newBeacon).implementation(), data);\\n        } else {\\n            _checkNonPayable();\\n        }\\n    }\\n\\n    /**\\n     * @dev Reverts if `msg.value` is not zero. It can be used to avoid `msg.value` stuck in the contract\\n     * if an upgrade doesn't perform an initialization call.\\n     */\\n    function _checkNonPayable() private {\\n        if (msg.value > 0) {\\n            revert ERC1967NonPayable();\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0x3d8b816f00b4cabe9a9fb7e84908ef785d6e5b0ef988bcd3c52fe811b4559686\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/proxy/beacon/IBeacon.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (proxy/beacon/IBeacon.sol)\\n\\npragma solidity >=0.4.16;\\n\\n/**\\n * @dev This is the interface that {BeaconProxy} expects of its beacon.\\n */\\ninterface IBeacon {\\n    /**\\n     * @dev Must return an address that can be used as a delegate call target.\\n     *\\n     * {UpgradeableBeacon} will check that this address is a contract.\\n     */\\n    function implementation() external view returns (address);\\n}\\n\",\"keccak256\":\"0x20462ddb2665e9521372c76b001d0ce196e59dbbd989de9af5576cad0bd5628b\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/proxy/utils/Initializable.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.3.0) (proxy/utils/Initializable.sol)\\n\\npragma solidity ^0.8.20;\\n\\n/**\\n * @dev This is a base contract to aid in writing upgradeable contracts, or any kind of contract that will be deployed\\n * behind a proxy. Since proxied contracts do not make use of a constructor, it's common to move constructor logic to an\\n * external initializer function, usually called `initialize`. It then becomes necessary to protect this initializer\\n * function so it can only be called once. The {initializer} modifier provided by this contract will have this effect.\\n *\\n * The initialization functions use a version number. Once a version number is used, it is consumed and cannot be\\n * reused. This mechanism prevents re-execution of each \\\"step\\\" but allows the creation of new initialization steps in\\n * case an upgrade adds a module that needs to be initialized.\\n *\\n * For example:\\n *\\n * [.hljs-theme-light.nopadding]\\n * ```solidity\\n * contract MyToken is ERC20Upgradeable {\\n *     function initialize() initializer public {\\n *         __ERC20_init(\\\"MyToken\\\", \\\"MTK\\\");\\n *     }\\n * }\\n *\\n * contract MyTokenV2 is MyToken, ERC20PermitUpgradeable {\\n *     function initializeV2() reinitializer(2) public {\\n *         __ERC20Permit_init(\\\"MyToken\\\");\\n *     }\\n * }\\n * ```\\n *\\n * TIP: To avoid leaving the proxy in an uninitialized state, the initializer function should be called as early as\\n * possible by providing the encoded function call as the `_data` argument to {ERC1967Proxy-constructor}.\\n *\\n * CAUTION: When used with inheritance, manual care must be taken to not invoke a parent initializer twice, or to ensure\\n * that all initializers are idempotent. This is not verified automatically as constructors are by Solidity.\\n *\\n * [CAUTION]\\n * ====\\n * Avoid leaving a contract uninitialized.\\n *\\n * An uninitialized contract can be taken over by an attacker. This applies to both a proxy and its implementation\\n * contract, which may impact the proxy. To prevent the implementation contract from being used, you should invoke\\n * the {_disableInitializers} function in the constructor to automatically lock it when it is deployed:\\n *\\n * [.hljs-theme-light.nopadding]\\n * ```\\n * /// @custom:oz-upgrades-unsafe-allow constructor\\n * constructor() {\\n *     _disableInitializers();\\n * }\\n * ```\\n * ====\\n */\\nabstract contract Initializable {\\n    /**\\n     * @dev Storage of the initializable contract.\\n     *\\n     * It's implemented on a custom ERC-7201 namespace to reduce the risk of storage collisions\\n     * when using with upgradeable contracts.\\n     *\\n     * @custom:storage-location erc7201:openzeppelin.storage.Initializable\\n     */\\n    struct InitializableStorage {\\n        /**\\n         * @dev Indicates that the contract has been initialized.\\n         */\\n        uint64 _initialized;\\n        /**\\n         * @dev Indicates that the contract is in the process of being initialized.\\n         */\\n        bool _initializing;\\n    }\\n\\n    // keccak256(abi.encode(uint256(keccak256(\\\"openzeppelin.storage.Initializable\\\")) - 1)) & ~bytes32(uint256(0xff))\\n    bytes32 private constant INITIALIZABLE_STORAGE = 0xf0c57e16840df040f15088dc2f81fe391c3923bec73e23a9662efc9c229c6a00;\\n\\n    /**\\n     * @dev The contract is already initialized.\\n     */\\n    error InvalidInitialization();\\n\\n    /**\\n     * @dev The contract is not initializing.\\n     */\\n    error NotInitializing();\\n\\n    /**\\n     * @dev Triggered when the contract has been initialized or reinitialized.\\n     */\\n    event Initialized(uint64 version);\\n\\n    /**\\n     * @dev A modifier that defines a protected initializer function that can be invoked at most once. In its scope,\\n     * `onlyInitializing` functions can be used to initialize parent contracts.\\n     *\\n     * Similar to `reinitializer(1)`, except that in the context of a constructor an `initializer` may be invoked any\\n     * number of times. This behavior in the constructor can be useful during testing and is not expected to be used in\\n     * production.\\n     *\\n     * Emits an {Initialized} event.\\n     */\\n    modifier initializer() {\\n        // solhint-disable-next-line var-name-mixedcase\\n        InitializableStorage storage $ = _getInitializableStorage();\\n\\n        // Cache values to avoid duplicated sloads\\n        bool isTopLevelCall = !$._initializing;\\n        uint64 initialized = $._initialized;\\n\\n        // Allowed calls:\\n        // - initialSetup: the contract is not in the initializing state and no previous version was\\n        //                 initialized\\n        // - construction: the contract is initialized at version 1 (no reinitialization) and the\\n        //                 current contract is just being deployed\\n        bool initialSetup = initialized == 0 && isTopLevelCall;\\n        bool construction = initialized == 1 && address(this).code.length == 0;\\n\\n        if (!initialSetup && !construction) {\\n            revert InvalidInitialization();\\n        }\\n        $._initialized = 1;\\n        if (isTopLevelCall) {\\n            $._initializing = true;\\n        }\\n        _;\\n        if (isTopLevelCall) {\\n            $._initializing = false;\\n            emit Initialized(1);\\n        }\\n    }\\n\\n    /**\\n     * @dev A modifier that defines a protected reinitializer function that can be invoked at most once, and only if the\\n     * contract hasn't been initialized to a greater version before. In its scope, `onlyInitializing` functions can be\\n     * used to initialize parent contracts.\\n     *\\n     * A reinitializer may be used after the original initialization step. This is essential to configure modules that\\n     * are added through upgrades and that require initialization.\\n     *\\n     * When `version` is 1, this modifier is similar to `initializer`, except that functions marked with `reinitializer`\\n     * cannot be nested. If one is invoked in the context of another, execution will revert.\\n     *\\n     * Note that versions can jump in increments greater than 1; this implies that if multiple reinitializers coexist in\\n     * a contract, executing them in the right order is up to the developer or operator.\\n     *\\n     * WARNING: Setting the version to 2**64 - 1 will prevent any future reinitialization.\\n     *\\n     * Emits an {Initialized} event.\\n     */\\n    modifier reinitializer(uint64 version) {\\n        // solhint-disable-next-line var-name-mixedcase\\n        InitializableStorage storage $ = _getInitializableStorage();\\n\\n        if ($._initializing || $._initialized >= version) {\\n            revert InvalidInitialization();\\n        }\\n        $._initialized = version;\\n        $._initializing = true;\\n        _;\\n        $._initializing = false;\\n        emit Initialized(version);\\n    }\\n\\n    /**\\n     * @dev Modifier to protect an initialization function so that it can only be invoked by functions with the\\n     * {initializer} and {reinitializer} modifiers, directly or indirectly.\\n     */\\n    modifier onlyInitializing() {\\n        _checkInitializing();\\n        _;\\n    }\\n\\n    /**\\n     * @dev Reverts if the contract is not in an initializing state. See {onlyInitializing}.\\n     */\\n    function _checkInitializing() internal view virtual {\\n        if (!_isInitializing()) {\\n            revert NotInitializing();\\n        }\\n    }\\n\\n    /**\\n     * @dev Locks the contract, preventing any future reinitialization. This cannot be part of an initializer call.\\n     * Calling this in the constructor of a contract will prevent that contract from being initialized or reinitialized\\n     * to any version. It is recommended to use this to lock implementation contracts that are designed to be called\\n     * through proxies.\\n     *\\n     * Emits an {Initialized} event the first time it is successfully executed.\\n     */\\n    function _disableInitializers() internal virtual {\\n        // solhint-disable-next-line var-name-mixedcase\\n        InitializableStorage storage $ = _getInitializableStorage();\\n\\n        if ($._initializing) {\\n            revert InvalidInitialization();\\n        }\\n        if ($._initialized != type(uint64).max) {\\n            $._initialized = type(uint64).max;\\n            emit Initialized(type(uint64).max);\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns the highest version that has been initialized. See {reinitializer}.\\n     */\\n    function _getInitializedVersion() internal view returns (uint64) {\\n        return _getInitializableStorage()._initialized;\\n    }\\n\\n    /**\\n     * @dev Returns `true` if the contract is currently initializing. See {onlyInitializing}.\\n     */\\n    function _isInitializing() internal view returns (bool) {\\n        return _getInitializableStorage()._initializing;\\n    }\\n\\n    /**\\n     * @dev Pointer to storage slot. Allows integrators to override it with a custom storage location.\\n     *\\n     * NOTE: Consider following the ERC-7201 formula to derive storage locations.\\n     */\\n    function _initializableStorageSlot() internal pure virtual returns (bytes32) {\\n        return INITIALIZABLE_STORAGE;\\n    }\\n\\n    /**\\n     * @dev Returns a pointer to the storage namespace.\\n     */\\n    // solhint-disable-next-line var-name-mixedcase\\n    function _getInitializableStorage() private pure returns (InitializableStorage storage $) {\\n        bytes32 slot = _initializableStorageSlot();\\n        assembly {\\n            $.slot := slot\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0xdb4d24ee2c087c391d587cd17adfe5b3f9d93b3110b1388c2ab6c7c0ad1dcd05\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/proxy/utils/UUPSUpgradeable.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.5.0) (proxy/utils/UUPSUpgradeable.sol)\\n\\npragma solidity ^0.8.22;\\n\\nimport {IERC1822Proxiable} from \\\"../../interfaces/draft-IERC1822.sol\\\";\\nimport {ERC1967Utils} from \\\"../ERC1967/ERC1967Utils.sol\\\";\\n\\n/**\\n * @dev An upgradeability mechanism designed for UUPS proxies. The functions included here can perform an upgrade of an\\n * {ERC1967Proxy}, when this contract is set as the implementation behind such a proxy.\\n *\\n * A security mechanism ensures that an upgrade does not turn off upgradeability accidentally, although this risk is\\n * reinstated if the upgrade retains upgradeability but removes the security mechanism, e.g. by replacing\\n * `UUPSUpgradeable` with a custom implementation of upgrades.\\n *\\n * The {_authorizeUpgrade} function must be overridden to include access restriction to the upgrade mechanism.\\n *\\n * @custom:stateless\\n */\\nabstract contract UUPSUpgradeable is IERC1822Proxiable {\\n    /// @custom:oz-upgrades-unsafe-allow state-variable-immutable\\n    address private immutable __self = address(this);\\n\\n    /**\\n     * @dev The version of the upgrade interface of the contract. If this getter is missing, both `upgradeTo(address)`\\n     * and `upgradeToAndCall(address,bytes)` are present, and `upgradeTo` must be used if no function should be called,\\n     * while `upgradeToAndCall` will invoke the `receive` function if the second argument is the empty byte string.\\n     * If the getter returns `\\\"5.0.0\\\"`, only `upgradeToAndCall(address,bytes)` is present, and the second argument must\\n     * be the empty byte string if no function should be called, making it impossible to invoke the `receive` function\\n     * during an upgrade.\\n     */\\n    string public constant UPGRADE_INTERFACE_VERSION = \\\"5.0.0\\\";\\n\\n    /**\\n     * @dev The call is from an unauthorized context.\\n     */\\n    error UUPSUnauthorizedCallContext();\\n\\n    /**\\n     * @dev The storage `slot` is unsupported as a UUID.\\n     */\\n    error UUPSUnsupportedProxiableUUID(bytes32 slot);\\n\\n    /**\\n     * @dev Check that the execution is being performed through a delegatecall call and that the execution context is\\n     * a proxy contract with an implementation (as defined in ERC-1967) pointing to self. This should only be the case\\n     * for UUPS and transparent proxies that are using the current contract as their implementation. Execution of a\\n     * function through ERC-1167 minimal proxies (clones) would not normally pass this test, but is not guaranteed to\\n     * fail.\\n     */\\n    modifier onlyProxy() {\\n        _checkProxy();\\n        _;\\n    }\\n\\n    /**\\n     * @dev Check that the execution is not being performed through a delegate call. This allows a function to be\\n     * callable on the implementing contract but not through proxies.\\n     */\\n    modifier notDelegated() {\\n        _checkNotDelegated();\\n        _;\\n    }\\n\\n    /**\\n     * @dev Implementation of the ERC-1822 {proxiableUUID} function. This returns the storage slot used by the\\n     * implementation. It is used to validate the implementation's compatibility when performing an upgrade.\\n     *\\n     * IMPORTANT: A proxy pointing at a proxiable contract should not be considered proxiable itself, because this risks\\n     * bricking a proxy that upgrades to it, by delegating to itself until out of gas. Thus it is critical that this\\n     * function revert if invoked through a proxy. This is guaranteed by the `notDelegated` modifier.\\n     */\\n    function proxiableUUID() external view notDelegated returns (bytes32) {\\n        return ERC1967Utils.IMPLEMENTATION_SLOT;\\n    }\\n\\n    /**\\n     * @dev Upgrade the implementation of the proxy to `newImplementation`, and subsequently execute the function call\\n     * encoded in `data`.\\n     *\\n     * Calls {_authorizeUpgrade}.\\n     *\\n     * Emits an {Upgraded} event.\\n     *\\n     * @custom:oz-upgrades-unsafe-allow-reachable delegatecall\\n     */\\n    function upgradeToAndCall(address newImplementation, bytes memory data) public payable virtual onlyProxy {\\n        _authorizeUpgrade(newImplementation);\\n        _upgradeToAndCallUUPS(newImplementation, data);\\n    }\\n\\n    /**\\n     * @dev Reverts if the execution is not performed via delegatecall or the execution\\n     * context is not of a proxy with an ERC-1967 compliant implementation pointing to self.\\n     */\\n    function _checkProxy() internal view virtual {\\n        if (\\n            address(this) == __self || // Must be called through delegatecall\\n            ERC1967Utils.getImplementation() != __self // Must be called through an active proxy\\n        ) {\\n            revert UUPSUnauthorizedCallContext();\\n        }\\n    }\\n\\n    /**\\n     * @dev Reverts if the execution is performed via delegatecall.\\n     * See {notDelegated}.\\n     */\\n    function _checkNotDelegated() internal view virtual {\\n        if (address(this) != __self) {\\n            // Must not be called through delegatecall\\n            revert UUPSUnauthorizedCallContext();\\n        }\\n    }\\n\\n    /**\\n     * @dev Function that should revert when `msg.sender` is not authorized to upgrade the contract. Called by\\n     * {upgradeToAndCall}.\\n     *\\n     * Normally, this function will use an xref:access.adoc[access control] modifier such as {Ownable-onlyOwner}.\\n     *\\n     * ```solidity\\n     * function _authorizeUpgrade(address) internal onlyOwner {}\\n     * ```\\n     */\\n    function _authorizeUpgrade(address newImplementation) internal virtual;\\n\\n    /**\\n     * @dev Performs an implementation upgrade with a security check for UUPS proxies, and additional setup call.\\n     *\\n     * As a security check, {proxiableUUID} is invoked in the new implementation, and the return value\\n     * is expected to be the implementation slot in ERC-1967.\\n     *\\n     * Emits an {IERC1967-Upgraded} event.\\n     */\\n    function _upgradeToAndCallUUPS(address newImplementation, bytes memory data) private {\\n        try IERC1822Proxiable(newImplementation).proxiableUUID() returns (bytes32 slot) {\\n            if (slot != ERC1967Utils.IMPLEMENTATION_SLOT) {\\n                revert UUPSUnsupportedProxiableUUID(slot);\\n            }\\n            ERC1967Utils.upgradeToAndCall(newImplementation, data);\\n        } catch {\\n            // The implementation is not UUPS\\n            revert ERC1967Utils.ERC1967InvalidImplementation(newImplementation);\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0x1a26353563a2c63b4120ea0b94727253eeff84fe2241d42c1452308b9080e66a\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/token/ERC20/IERC20.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (token/ERC20/IERC20.sol)\\n\\npragma solidity >=0.4.16;\\n\\n/**\\n * @dev Interface of the ERC-20 standard as defined in the ERC.\\n */\\ninterface IERC20 {\\n    /**\\n     * @dev Emitted when `value` tokens are moved from one account (`from`) to\\n     * another (`to`).\\n     *\\n     * Note that `value` may be zero.\\n     */\\n    event Transfer(address indexed from, address indexed to, uint256 value);\\n\\n    /**\\n     * @dev Emitted when the allowance of a `spender` for an `owner` is set by\\n     * a call to {approve}. `value` is the new allowance.\\n     */\\n    event Approval(address indexed owner, address indexed spender, uint256 value);\\n\\n    /**\\n     * @dev Returns the value of tokens in existence.\\n     */\\n    function totalSupply() external view returns (uint256);\\n\\n    /**\\n     * @dev Returns the value of tokens owned by `account`.\\n     */\\n    function balanceOf(address account) external view returns (uint256);\\n\\n    /**\\n     * @dev Moves a `value` amount of tokens from the caller's account to `to`.\\n     *\\n     * Returns a boolean value indicating whether the operation succeeded.\\n     *\\n     * Emits a {Transfer} event.\\n     */\\n    function transfer(address to, uint256 value) external returns (bool);\\n\\n    /**\\n     * @dev Returns the remaining number of tokens that `spender` will be\\n     * allowed to spend on behalf of `owner` through {transferFrom}. This is\\n     * zero by default.\\n     *\\n     * This value changes when {approve} or {transferFrom} are called.\\n     */\\n    function allowance(address owner, address spender) external view returns (uint256);\\n\\n    /**\\n     * @dev Sets a `value` amount of tokens as the allowance of `spender` over the\\n     * caller's tokens.\\n     *\\n     * Returns a boolean value indicating whether the operation succeeded.\\n     *\\n     * IMPORTANT: Beware that changing an allowance with this method brings the risk\\n     * that someone may use both the old and the new allowance by unfortunate\\n     * transaction ordering. One possible solution to mitigate this race\\n     * condition is to first reduce the spender's allowance to 0 and set the\\n     * desired value afterwards:\\n     * https://github.com/ethereum/EIPs/issues/20#issuecomment-263524729\\n     *\\n     * Emits an {Approval} event.\\n     */\\n    function approve(address spender, uint256 value) external returns (bool);\\n\\n    /**\\n     * @dev Moves a `value` amount of tokens from `from` to `to` using the\\n     * allowance mechanism. `value` is then deducted from the caller's\\n     * allowance.\\n     *\\n     * Returns a boolean value indicating whether the operation succeeded.\\n     *\\n     * Emits a {Transfer} event.\\n     */\\n    function transferFrom(address from, address to, uint256 value) external returns (bool);\\n}\\n\",\"keccak256\":\"0x74ed01eb66b923d0d0cfe3be84604ac04b76482a55f9dd655e1ef4d367f95bc2\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/token/ERC20/utils/SafeERC20.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.5.0) (token/ERC20/utils/SafeERC20.sol)\\n\\npragma solidity ^0.8.20;\\n\\nimport {IERC20} from \\\"../IERC20.sol\\\";\\nimport {IERC1363} from \\\"../../../interfaces/IERC1363.sol\\\";\\n\\n/**\\n * @title SafeERC20\\n * @dev Wrappers around ERC-20 operations that throw on failure (when the token\\n * contract returns false). Tokens that return no value (and instead revert or\\n * throw on failure) are also supported, non-reverting calls are assumed to be\\n * successful.\\n * To use this library you can add a `using SafeERC20 for IERC20;` statement to your contract,\\n * which allows you to call the safe operations as `token.safeTransfer(...)`, etc.\\n */\\nlibrary SafeERC20 {\\n    /**\\n     * @dev An operation with an ERC-20 token failed.\\n     */\\n    error SafeERC20FailedOperation(address token);\\n\\n    /**\\n     * @dev Indicates a failed `decreaseAllowance` request.\\n     */\\n    error SafeERC20FailedDecreaseAllowance(address spender, uint256 currentAllowance, uint256 requestedDecrease);\\n\\n    /**\\n     * @dev Transfer `value` amount of `token` from the calling contract to `to`. If `token` returns no value,\\n     * non-reverting calls are assumed to be successful.\\n     */\\n    function safeTransfer(IERC20 token, address to, uint256 value) internal {\\n        if (!_safeTransfer(token, to, value, true)) {\\n            revert SafeERC20FailedOperation(address(token));\\n        }\\n    }\\n\\n    /**\\n     * @dev Transfer `value` amount of `token` from `from` to `to`, spending the approval given by `from` to the\\n     * calling contract. If `token` returns no value, non-reverting calls are assumed to be successful.\\n     */\\n    function safeTransferFrom(IERC20 token, address from, address to, uint256 value) internal {\\n        if (!_safeTransferFrom(token, from, to, value, true)) {\\n            revert SafeERC20FailedOperation(address(token));\\n        }\\n    }\\n\\n    /**\\n     * @dev Variant of {safeTransfer} that returns a bool instead of reverting if the operation is not successful.\\n     */\\n    function trySafeTransfer(IERC20 token, address to, uint256 value) internal returns (bool) {\\n        return _safeTransfer(token, to, value, false);\\n    }\\n\\n    /**\\n     * @dev Variant of {safeTransferFrom} that returns a bool instead of reverting if the operation is not successful.\\n     */\\n    function trySafeTransferFrom(IERC20 token, address from, address to, uint256 value) internal returns (bool) {\\n        return _safeTransferFrom(token, from, to, value, false);\\n    }\\n\\n    /**\\n     * @dev Increase the calling contract's allowance toward `spender` by `value`. If `token` returns no value,\\n     * non-reverting calls are assumed to be successful.\\n     *\\n     * IMPORTANT: If the token implements ERC-7674 (ERC-20 with temporary allowance), and if the \\\"client\\\"\\n     * smart contract uses ERC-7674 to set temporary allowances, then the \\\"client\\\" smart contract should avoid using\\n     * this function. Performing a {safeIncreaseAllowance} or {safeDecreaseAllowance} operation on a token contract\\n     * that has a non-zero temporary allowance (for that particular owner-spender) will result in unexpected behavior.\\n     */\\n    function safeIncreaseAllowance(IERC20 token, address spender, uint256 value) internal {\\n        uint256 oldAllowance = token.allowance(address(this), spender);\\n        forceApprove(token, spender, oldAllowance + value);\\n    }\\n\\n    /**\\n     * @dev Decrease the calling contract's allowance toward `spender` by `requestedDecrease`. If `token` returns no\\n     * value, non-reverting calls are assumed to be successful.\\n     *\\n     * IMPORTANT: If the token implements ERC-7674 (ERC-20 with temporary allowance), and if the \\\"client\\\"\\n     * smart contract uses ERC-7674 to set temporary allowances, then the \\\"client\\\" smart contract should avoid using\\n     * this function. Performing a {safeIncreaseAllowance} or {safeDecreaseAllowance} operation on a token contract\\n     * that has a non-zero temporary allowance (for that particular owner-spender) will result in unexpected behavior.\\n     */\\n    function safeDecreaseAllowance(IERC20 token, address spender, uint256 requestedDecrease) internal {\\n        unchecked {\\n            uint256 currentAllowance = token.allowance(address(this), spender);\\n            if (currentAllowance < requestedDecrease) {\\n                revert SafeERC20FailedDecreaseAllowance(spender, currentAllowance, requestedDecrease);\\n            }\\n            forceApprove(token, spender, currentAllowance - requestedDecrease);\\n        }\\n    }\\n\\n    /**\\n     * @dev Set the calling contract's allowance toward `spender` to `value`. If `token` returns no value,\\n     * non-reverting calls are assumed to be successful. Meant to be used with tokens that require the approval\\n     * to be set to zero before setting it to a non-zero value, such as USDT.\\n     *\\n     * NOTE: If the token implements ERC-7674, this function will not modify any temporary allowance. This function\\n     * only sets the \\\"standard\\\" allowance. Any temporary allowance will remain active, in addition to the value being\\n     * set here.\\n     */\\n    function forceApprove(IERC20 token, address spender, uint256 value) internal {\\n        if (!_safeApprove(token, spender, value, false)) {\\n            if (!_safeApprove(token, spender, 0, true)) revert SafeERC20FailedOperation(address(token));\\n            if (!_safeApprove(token, spender, value, true)) revert SafeERC20FailedOperation(address(token));\\n        }\\n    }\\n\\n    /**\\n     * @dev Performs an {ERC1363} transferAndCall, with a fallback to the simple {ERC20} transfer if the target has no\\n     * code. This can be used to implement an {ERC721}-like safe transfer that relies on {ERC1363} checks when\\n     * targeting contracts.\\n     *\\n     * Reverts if the returned value is other than `true`.\\n     */\\n    function transferAndCallRelaxed(IERC1363 token, address to, uint256 value, bytes memory data) internal {\\n        if (to.code.length == 0) {\\n            safeTransfer(token, to, value);\\n        } else if (!token.transferAndCall(to, value, data)) {\\n            revert SafeERC20FailedOperation(address(token));\\n        }\\n    }\\n\\n    /**\\n     * @dev Performs an {ERC1363} transferFromAndCall, with a fallback to the simple {ERC20} transferFrom if the target\\n     * has no code. This can be used to implement an {ERC721}-like safe transfer that relies on {ERC1363} checks when\\n     * targeting contracts.\\n     *\\n     * Reverts if the returned value is other than `true`.\\n     */\\n    function transferFromAndCallRelaxed(\\n        IERC1363 token,\\n        address from,\\n        address to,\\n        uint256 value,\\n        bytes memory data\\n    ) internal {\\n        if (to.code.length == 0) {\\n            safeTransferFrom(token, from, to, value);\\n        } else if (!token.transferFromAndCall(from, to, value, data)) {\\n            revert SafeERC20FailedOperation(address(token));\\n        }\\n    }\\n\\n    /**\\n     * @dev Performs an {ERC1363} approveAndCall, with a fallback to the simple {ERC20} approve if the target has no\\n     * code. This can be used to implement an {ERC721}-like safe transfer that rely on {ERC1363} checks when\\n     * targeting contracts.\\n     *\\n     * NOTE: When the recipient address (`to`) has no code (i.e. is an EOA), this function behaves as {forceApprove}.\\n     * Oppositely, when the recipient address (`to`) has code, this function only attempts to call {ERC1363-approveAndCall}\\n     * once without retrying, and relies on the returned value to be true.\\n     *\\n     * Reverts if the returned value is other than `true`.\\n     */\\n    function approveAndCallRelaxed(IERC1363 token, address to, uint256 value, bytes memory data) internal {\\n        if (to.code.length == 0) {\\n            forceApprove(token, to, value);\\n        } else if (!token.approveAndCall(to, value, data)) {\\n            revert SafeERC20FailedOperation(address(token));\\n        }\\n    }\\n\\n    /**\\n     * @dev Imitates a Solidity `token.transfer(to, value)` call, relaxing the requirement on the return value: the\\n     * return value is optional (but if data is returned, it must not be false).\\n     *\\n     * @param token The token targeted by the call.\\n     * @param to The recipient of the tokens\\n     * @param value The amount of token to transfer\\n     * @param bubble Behavior switch if the transfer call reverts: bubble the revert reason or return a false boolean.\\n     */\\n    function _safeTransfer(IERC20 token, address to, uint256 value, bool bubble) private returns (bool success) {\\n        bytes4 selector = IERC20.transfer.selector;\\n\\n        assembly (\\\"memory-safe\\\") {\\n            let fmp := mload(0x40)\\n            mstore(0x00, selector)\\n            mstore(0x04, and(to, shr(96, not(0))))\\n            mstore(0x24, value)\\n            success := call(gas(), token, 0, 0x00, 0x44, 0x00, 0x20)\\n            // if call success and return is true, all is good.\\n            // otherwise (not success or return is not true), we need to perform further checks\\n            if iszero(and(success, eq(mload(0x00), 1))) {\\n                // if the call was a failure and bubble is enabled, bubble the error\\n                if and(iszero(success), bubble) {\\n                    returndatacopy(fmp, 0x00, returndatasize())\\n                    revert(fmp, returndatasize())\\n                }\\n                // if the return value is not true, then the call is only successful if:\\n                // - the token address has code\\n                // - the returndata is empty\\n                success := and(success, and(iszero(returndatasize()), gt(extcodesize(token), 0)))\\n            }\\n            mstore(0x40, fmp)\\n        }\\n    }\\n\\n    /**\\n     * @dev Imitates a Solidity `token.transferFrom(from, to, value)` call, relaxing the requirement on the return\\n     * value: the return value is optional (but if data is returned, it must not be false).\\n     *\\n     * @param token The token targeted by the call.\\n     * @param from The sender of the tokens\\n     * @param to The recipient of the tokens\\n     * @param value The amount of token to transfer\\n     * @param bubble Behavior switch if the transfer call reverts: bubble the revert reason or return a false boolean.\\n     */\\n    function _safeTransferFrom(\\n        IERC20 token,\\n        address from,\\n        address to,\\n        uint256 value,\\n        bool bubble\\n    ) private returns (bool success) {\\n        bytes4 selector = IERC20.transferFrom.selector;\\n\\n        assembly (\\\"memory-safe\\\") {\\n            let fmp := mload(0x40)\\n            mstore(0x00, selector)\\n            mstore(0x04, and(from, shr(96, not(0))))\\n            mstore(0x24, and(to, shr(96, not(0))))\\n            mstore(0x44, value)\\n            success := call(gas(), token, 0, 0x00, 0x64, 0x00, 0x20)\\n            // if call success and return is true, all is good.\\n            // otherwise (not success or return is not true), we need to perform further checks\\n            if iszero(and(success, eq(mload(0x00), 1))) {\\n                // if the call was a failure and bubble is enabled, bubble the error\\n                if and(iszero(success), bubble) {\\n                    returndatacopy(fmp, 0x00, returndatasize())\\n                    revert(fmp, returndatasize())\\n                }\\n                // if the return value is not true, then the call is only successful if:\\n                // - the token address has code\\n                // - the returndata is empty\\n                success := and(success, and(iszero(returndatasize()), gt(extcodesize(token), 0)))\\n            }\\n            mstore(0x40, fmp)\\n            mstore(0x60, 0)\\n        }\\n    }\\n\\n    /**\\n     * @dev Imitates a Solidity `token.approve(spender, value)` call, relaxing the requirement on the return value:\\n     * the return value is optional (but if data is returned, it must not be false).\\n     *\\n     * @param token The token targeted by the call.\\n     * @param spender The spender of the tokens\\n     * @param value The amount of token to transfer\\n     * @param bubble Behavior switch if the transfer call reverts: bubble the revert reason or return a false boolean.\\n     */\\n    function _safeApprove(IERC20 token, address spender, uint256 value, bool bubble) private returns (bool success) {\\n        bytes4 selector = IERC20.approve.selector;\\n\\n        assembly (\\\"memory-safe\\\") {\\n            let fmp := mload(0x40)\\n            mstore(0x00, selector)\\n            mstore(0x04, and(spender, shr(96, not(0))))\\n            mstore(0x24, value)\\n            success := call(gas(), token, 0, 0x00, 0x44, 0x00, 0x20)\\n            // if call success and return is true, all is good.\\n            // otherwise (not success or return is not true), we need to perform further checks\\n            if iszero(and(success, eq(mload(0x00), 1))) {\\n                // if the call was a failure and bubble is enabled, bubble the error\\n                if and(iszero(success), bubble) {\\n                    returndatacopy(fmp, 0x00, returndatasize())\\n                    revert(fmp, returndatasize())\\n                }\\n                // if the return value is not true, then the call is only successful if:\\n                // - the token address has code\\n                // - the returndata is empty\\n                success := and(success, and(iszero(returndatasize()), gt(extcodesize(token), 0)))\\n            }\\n            mstore(0x40, fmp)\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0x304d732678032a9781ae85c8f204c8fba3d3a5e31c02616964e75cfdc5049098\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/utils/Address.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.5.0) (utils/Address.sol)\\n\\npragma solidity ^0.8.20;\\n\\nimport {Errors} from \\\"./Errors.sol\\\";\\nimport {LowLevelCall} from \\\"./LowLevelCall.sol\\\";\\n\\n/**\\n * @dev Collection of functions related to the address type\\n */\\nlibrary Address {\\n    /**\\n     * @dev There's no code at `target` (it is not a contract).\\n     */\\n    error AddressEmptyCode(address target);\\n\\n    /**\\n     * @dev Replacement for Solidity's `transfer`: sends `amount` wei to\\n     * `recipient`, forwarding all available gas and reverting on errors.\\n     *\\n     * https://eips.ethereum.org/EIPS/eip-1884[EIP1884] increases the gas cost\\n     * of certain opcodes, possibly making contracts go over the 2300 gas limit\\n     * imposed by `transfer`, making them unable to receive funds via\\n     * `transfer`. {sendValue} removes this limitation.\\n     *\\n     * https://consensys.net/diligence/blog/2019/09/stop-using-soliditys-transfer-now/[Learn more].\\n     *\\n     * IMPORTANT: because control is transferred to `recipient`, care must be\\n     * taken to not create reentrancy vulnerabilities. Consider using\\n     * {ReentrancyGuard} or the\\n     * https://solidity.readthedocs.io/en/v0.8.20/security-considerations.html#use-the-checks-effects-interactions-pattern[checks-effects-interactions pattern].\\n     */\\n    function sendValue(address payable recipient, uint256 amount) internal {\\n        if (address(this).balance < amount) {\\n            revert Errors.InsufficientBalance(address(this).balance, amount);\\n        }\\n        if (LowLevelCall.callNoReturn(recipient, amount, \\\"\\\")) {\\n            // call successful, nothing to do\\n            return;\\n        } else if (LowLevelCall.returnDataSize() > 0) {\\n            LowLevelCall.bubbleRevert();\\n        } else {\\n            revert Errors.FailedCall();\\n        }\\n    }\\n\\n    /**\\n     * @dev Performs a Solidity function call using a low level `call`. A\\n     * plain `call` is an unsafe replacement for a function call: use this\\n     * function instead.\\n     *\\n     * If `target` reverts with a revert reason or custom error, it is bubbled\\n     * up by this function (like regular Solidity function calls). However, if\\n     * the call reverted with no returned reason, this function reverts with a\\n     * {Errors.FailedCall} error.\\n     *\\n     * Returns the raw returned data. To convert to the expected return value,\\n     * use https://solidity.readthedocs.io/en/latest/units-and-global-variables.html?highlight=abi.decode#abi-encoding-and-decoding-functions[`abi.decode`].\\n     *\\n     * Requirements:\\n     *\\n     * - `target` must be a contract.\\n     * - calling `target` with `data` must not revert.\\n     */\\n    function functionCall(address target, bytes memory data) internal returns (bytes memory) {\\n        return functionCallWithValue(target, data, 0);\\n    }\\n\\n    /**\\n     * @dev Same as {xref-Address-functionCall-address-bytes-}[`functionCall`],\\n     * but also transferring `value` wei to `target`.\\n     *\\n     * Requirements:\\n     *\\n     * - the calling contract must have an ETH balance of at least `value`.\\n     * - the called Solidity function must be `payable`.\\n     */\\n    function functionCallWithValue(address target, bytes memory data, uint256 value) internal returns (bytes memory) {\\n        if (address(this).balance < value) {\\n            revert Errors.InsufficientBalance(address(this).balance, value);\\n        }\\n        bool success = LowLevelCall.callNoReturn(target, value, data);\\n        if (success && (LowLevelCall.returnDataSize() > 0 || target.code.length > 0)) {\\n            return LowLevelCall.returnData();\\n        } else if (success) {\\n            revert AddressEmptyCode(target);\\n        } else if (LowLevelCall.returnDataSize() > 0) {\\n            LowLevelCall.bubbleRevert();\\n        } else {\\n            revert Errors.FailedCall();\\n        }\\n    }\\n\\n    /**\\n     * @dev Same as {xref-Address-functionCall-address-bytes-}[`functionCall`],\\n     * but performing a static call.\\n     */\\n    function functionStaticCall(address target, bytes memory data) internal view returns (bytes memory) {\\n        bool success = LowLevelCall.staticcallNoReturn(target, data);\\n        if (success && (LowLevelCall.returnDataSize() > 0 || target.code.length > 0)) {\\n            return LowLevelCall.returnData();\\n        } else if (success) {\\n            revert AddressEmptyCode(target);\\n        } else if (LowLevelCall.returnDataSize() > 0) {\\n            LowLevelCall.bubbleRevert();\\n        } else {\\n            revert Errors.FailedCall();\\n        }\\n    }\\n\\n    /**\\n     * @dev Same as {xref-Address-functionCall-address-bytes-}[`functionCall`],\\n     * but performing a delegate call.\\n     */\\n    function functionDelegateCall(address target, bytes memory data) internal returns (bytes memory) {\\n        bool success = LowLevelCall.delegatecallNoReturn(target, data);\\n        if (success && (LowLevelCall.returnDataSize() > 0 || target.code.length > 0)) {\\n            return LowLevelCall.returnData();\\n        } else if (success) {\\n            revert AddressEmptyCode(target);\\n        } else if (LowLevelCall.returnDataSize() > 0) {\\n            LowLevelCall.bubbleRevert();\\n        } else {\\n            revert Errors.FailedCall();\\n        }\\n    }\\n\\n    /**\\n     * @dev Tool to verify that a low level call to smart-contract was successful, and reverts if the target\\n     * was not a contract or bubbling up the revert reason (falling back to {Errors.FailedCall}) in case\\n     * of an unsuccessful call.\\n     *\\n     * NOTE: This function is DEPRECATED and may be removed in the next major release.\\n     */\\n    function verifyCallResultFromTarget(\\n        address target,\\n        bool success,\\n        bytes memory returndata\\n    ) internal view returns (bytes memory) {\\n        // only check if target is a contract if the call was successful and the return data is empty\\n        // otherwise we already know that it was a contract\\n        if (success && (returndata.length > 0 || target.code.length > 0)) {\\n            return returndata;\\n        } else if (success) {\\n            revert AddressEmptyCode(target);\\n        } else if (returndata.length > 0) {\\n            LowLevelCall.bubbleRevert(returndata);\\n        } else {\\n            revert Errors.FailedCall();\\n        }\\n    }\\n\\n    /**\\n     * @dev Tool to verify that a low level call was successful, and reverts if it wasn't, either by bubbling the\\n     * revert reason or with a default {Errors.FailedCall} error.\\n     */\\n    function verifyCallResult(bool success, bytes memory returndata) internal pure returns (bytes memory) {\\n        if (success) {\\n            return returndata;\\n        } else if (returndata.length > 0) {\\n            LowLevelCall.bubbleRevert(returndata);\\n        } else {\\n            revert Errors.FailedCall();\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0x0fa9e0d3a859900b5a46f70a03c73adf259603d5e05027a37fe0b45529d85346\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/utils/Errors.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.1.0) (utils/Errors.sol)\\n\\npragma solidity ^0.8.20;\\n\\n/**\\n * @dev Collection of common custom errors used in multiple contracts\\n *\\n * IMPORTANT: Backwards compatibility is not guaranteed in future versions of the library.\\n * It is recommended to avoid relying on the error API for critical functionality.\\n *\\n * _Available since v5.1._\\n */\\nlibrary Errors {\\n    /**\\n     * @dev The ETH balance of the account is not enough to perform the operation.\\n     */\\n    error InsufficientBalance(uint256 balance, uint256 needed);\\n\\n    /**\\n     * @dev A call to an address target failed. The target may have reverted.\\n     */\\n    error FailedCall();\\n\\n    /**\\n     * @dev The deployment failed.\\n     */\\n    error FailedDeployment();\\n\\n    /**\\n     * @dev A necessary precompile is missing.\\n     */\\n    error MissingPrecompile(address);\\n}\\n\",\"keccak256\":\"0x6afa713bfd42cf0f7656efa91201007ac465e42049d7de1d50753a373648c123\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/utils/LowLevelCall.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.6.0) (utils/LowLevelCall.sol)\\n\\npragma solidity ^0.8.20;\\n\\n/**\\n * @dev Library of low level call functions that implement different calling strategies to deal with the return data.\\n *\\n * WARNING: Using this library requires an advanced understanding of Solidity and how the EVM works. It is recommended\\n * to use the {Address} library instead.\\n */\\nlibrary LowLevelCall {\\n    /// @dev Performs a Solidity function call using a low level `call` and ignoring the return data.\\n    function callNoReturn(address target, bytes memory data) internal returns (bool success) {\\n        return callNoReturn(target, 0, data);\\n    }\\n\\n    /// @dev Same as {callNoReturn-address-bytes}, but allows specifying the value to be sent in the call.\\n    function callNoReturn(address target, uint256 value, bytes memory data) internal returns (bool success) {\\n        assembly (\\\"memory-safe\\\") {\\n            success := call(gas(), target, value, add(data, 0x20), mload(data), 0x00, 0x00)\\n        }\\n    }\\n\\n    /// @dev Performs a Solidity function call using a low level `call` and returns the first 64 bytes of the result\\n    /// in the scratch space of memory. Useful for functions that return a tuple with two single-word values.\\n    ///\\n    /// WARNING: Do not assume that the results are zero if `success` is false. Memory can be already allocated\\n    /// and this function doesn't zero it out.\\n    function callReturn64Bytes(\\n        address target,\\n        bytes memory data\\n    ) internal returns (bool success, bytes32 result1, bytes32 result2) {\\n        return callReturn64Bytes(target, 0, data);\\n    }\\n\\n    /// @dev Same as {callReturn64Bytes-address-bytes}, but allows specifying the value to be sent in the call.\\n    function callReturn64Bytes(\\n        address target,\\n        uint256 value,\\n        bytes memory data\\n    ) internal returns (bool success, bytes32 result1, bytes32 result2) {\\n        assembly (\\\"memory-safe\\\") {\\n            success := call(gas(), target, value, add(data, 0x20), mload(data), 0x00, 0x40)\\n            result1 := mload(0x00)\\n            result2 := mload(0x20)\\n        }\\n    }\\n\\n    /// @dev Performs a Solidity function call using a low level `staticcall` and ignoring the return data.\\n    function staticcallNoReturn(address target, bytes memory data) internal view returns (bool success) {\\n        assembly (\\\"memory-safe\\\") {\\n            success := staticcall(gas(), target, add(data, 0x20), mload(data), 0x00, 0x00)\\n        }\\n    }\\n\\n    /// @dev Performs a Solidity function call using a low level `staticcall` and returns the first 64 bytes of the result\\n    /// in the scratch space of memory. Useful for functions that return a tuple with two single-word values.\\n    ///\\n    /// WARNING: Do not assume that the results are zero if `success` is false. Memory can be already allocated\\n    /// and this function doesn't zero it out.\\n    function staticcallReturn64Bytes(\\n        address target,\\n        bytes memory data\\n    ) internal view returns (bool success, bytes32 result1, bytes32 result2) {\\n        assembly (\\\"memory-safe\\\") {\\n            success := staticcall(gas(), target, add(data, 0x20), mload(data), 0x00, 0x40)\\n            result1 := mload(0x00)\\n            result2 := mload(0x20)\\n        }\\n    }\\n\\n    /// @dev Performs a Solidity function call using a low level `delegatecall` and ignoring the return data.\\n    function delegatecallNoReturn(address target, bytes memory data) internal returns (bool success) {\\n        assembly (\\\"memory-safe\\\") {\\n            success := delegatecall(gas(), target, add(data, 0x20), mload(data), 0x00, 0x00)\\n        }\\n    }\\n\\n    /// @dev Performs a Solidity function call using a low level `delegatecall` and returns the first 64 bytes of the result\\n    /// in the scratch space of memory. Useful for functions that return a tuple with two single-word values.\\n    ///\\n    /// WARNING: Do not assume that the results are zero if `success` is false. Memory can be already allocated\\n    /// and this function doesn't zero it out.\\n    function delegatecallReturn64Bytes(\\n        address target,\\n        bytes memory data\\n    ) internal returns (bool success, bytes32 result1, bytes32 result2) {\\n        assembly (\\\"memory-safe\\\") {\\n            success := delegatecall(gas(), target, add(data, 0x20), mload(data), 0x00, 0x40)\\n            result1 := mload(0x00)\\n            result2 := mload(0x20)\\n        }\\n    }\\n\\n    /// @dev Returns the size of the return data buffer.\\n    function returnDataSize() internal pure returns (uint256 size) {\\n        assembly (\\\"memory-safe\\\") {\\n            size := returndatasize()\\n        }\\n    }\\n\\n    /// @dev Returns a buffer containing the return data from the last call.\\n    function returnData() internal pure returns (bytes memory result) {\\n        assembly (\\\"memory-safe\\\") {\\n            result := mload(0x40)\\n            mstore(result, returndatasize())\\n            returndatacopy(add(result, 0x20), 0x00, returndatasize())\\n            mstore(0x40, add(result, add(0x20, returndatasize())))\\n        }\\n    }\\n\\n    /// @dev Revert with the return data from the last call.\\n    function bubbleRevert() internal pure {\\n        assembly (\\\"memory-safe\\\") {\\n            let fmp := mload(0x40)\\n            returndatacopy(fmp, 0x00, returndatasize())\\n            revert(fmp, returndatasize())\\n        }\\n    }\\n\\n    function bubbleRevert(bytes memory returndata) internal pure {\\n        assembly (\\\"memory-safe\\\") {\\n            revert(add(returndata, 0x20), mload(returndata))\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0x6ba3db1346fc75a832aa6cd075e12f6f1fa172fa2122a020f324c319fe5be75e\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/utils/ReentrancyGuard.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.5.0) (utils/ReentrancyGuard.sol)\\n\\npragma solidity ^0.8.20;\\n\\nimport {StorageSlot} from \\\"./StorageSlot.sol\\\";\\n\\n/**\\n * @dev Contract module that helps prevent reentrant calls to a function.\\n *\\n * Inheriting from `ReentrancyGuard` will make the {nonReentrant} modifier\\n * available, which can be applied to functions to make sure there are no nested\\n * (reentrant) calls to them.\\n *\\n * Note that because there is a single `nonReentrant` guard, functions marked as\\n * `nonReentrant` may not call one another. This can be worked around by making\\n * those functions `private`, and then adding `external` `nonReentrant` entry\\n * points to them.\\n *\\n * TIP: If EIP-1153 (transient storage) is available on the chain you're deploying at,\\n * consider using {ReentrancyGuardTransient} instead.\\n *\\n * TIP: If you would like to learn more about reentrancy and alternative ways\\n * to protect against it, check out our blog post\\n * https://blog.openzeppelin.com/reentrancy-after-istanbul/[Reentrancy After Istanbul].\\n *\\n * IMPORTANT: Deprecated. This storage-based reentrancy guard will be removed and replaced\\n * by the {ReentrancyGuardTransient} variant in v6.0.\\n *\\n * @custom:stateless\\n */\\nabstract contract ReentrancyGuard {\\n    using StorageSlot for bytes32;\\n\\n    // keccak256(abi.encode(uint256(keccak256(\\\"openzeppelin.storage.ReentrancyGuard\\\")) - 1)) & ~bytes32(uint256(0xff))\\n    bytes32 private constant REENTRANCY_GUARD_STORAGE =\\n        0x9b779b17422d0df92223018b32b4d1fa46e071723d6817e2486d003becc55f00;\\n\\n    // Booleans are more expensive than uint256 or any type that takes up a full\\n    // word because each write operation emits an extra SLOAD to first read the\\n    // slot's contents, replace the bits taken up by the boolean, and then write\\n    // back. This is the compiler's defense against contract upgrades and\\n    // pointer aliasing, and it cannot be disabled.\\n\\n    // The values being non-zero value makes deployment a bit more expensive,\\n    // but in exchange the refund on every call to nonReentrant will be lower in\\n    // amount. Since refunds are capped to a percentage of the total\\n    // transaction's gas, it is best to keep them low in cases like this one, to\\n    // increase the likelihood of the full refund coming into effect.\\n    uint256 private constant NOT_ENTERED = 1;\\n    uint256 private constant ENTERED = 2;\\n\\n    /**\\n     * @dev Unauthorized reentrant call.\\n     */\\n    error ReentrancyGuardReentrantCall();\\n\\n    constructor() {\\n        _reentrancyGuardStorageSlot().getUint256Slot().value = NOT_ENTERED;\\n    }\\n\\n    /**\\n     * @dev Prevents a contract from calling itself, directly or indirectly.\\n     * Calling a `nonReentrant` function from another `nonReentrant`\\n     * function is not supported. It is possible to prevent this from happening\\n     * by making the `nonReentrant` function external, and making it call a\\n     * `private` function that does the actual work.\\n     */\\n    modifier nonReentrant() {\\n        _nonReentrantBefore();\\n        _;\\n        _nonReentrantAfter();\\n    }\\n\\n    /**\\n     * @dev A `view` only version of {nonReentrant}. Use to block view functions\\n     * from being called, preventing reading from inconsistent contract state.\\n     *\\n     * CAUTION: This is a \\\"view\\\" modifier and does not change the reentrancy\\n     * status. Use it only on view functions. For payable or non-payable functions,\\n     * use the standard {nonReentrant} modifier instead.\\n     */\\n    modifier nonReentrantView() {\\n        _nonReentrantBeforeView();\\n        _;\\n    }\\n\\n    function _nonReentrantBeforeView() private view {\\n        if (_reentrancyGuardEntered()) {\\n            revert ReentrancyGuardReentrantCall();\\n        }\\n    }\\n\\n    function _nonReentrantBefore() private {\\n        // On the first call to nonReentrant, _status will be NOT_ENTERED\\n        _nonReentrantBeforeView();\\n\\n        // Any calls to nonReentrant after this point will fail\\n        _reentrancyGuardStorageSlot().getUint256Slot().value = ENTERED;\\n    }\\n\\n    function _nonReentrantAfter() private {\\n        // By storing the original value once again, a refund is triggered (see\\n        // https://eips.ethereum.org/EIPS/eip-2200)\\n        _reentrancyGuardStorageSlot().getUint256Slot().value = NOT_ENTERED;\\n    }\\n\\n    /**\\n     * @dev Returns true if the reentrancy guard is currently set to \\\"entered\\\", which indicates there is a\\n     * `nonReentrant` function in the call stack.\\n     */\\n    function _reentrancyGuardEntered() internal view returns (bool) {\\n        return _reentrancyGuardStorageSlot().getUint256Slot().value == ENTERED;\\n    }\\n\\n    function _reentrancyGuardStorageSlot() internal pure virtual returns (bytes32) {\\n        return REENTRANCY_GUARD_STORAGE;\\n    }\\n}\\n\",\"keccak256\":\"0xa516cbf1c7d15d3517c2d668601ce016c54395bf5171918a14e2686977465f53\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/utils/StorageSlot.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.1.0) (utils/StorageSlot.sol)\\n// This file was procedurally generated from scripts/generate/templates/StorageSlot.js.\\n\\npragma solidity ^0.8.20;\\n\\n/**\\n * @dev Library for reading and writing primitive types to specific storage slots.\\n *\\n * Storage slots are often used to avoid storage conflict when dealing with upgradeable contracts.\\n * This library helps with reading and writing to such slots without the need for inline assembly.\\n *\\n * The functions in this library return Slot structs that contain a `value` member that can be used to read or write.\\n *\\n * Example usage to set ERC-1967 implementation slot:\\n * ```solidity\\n * contract ERC1967 {\\n *     // Define the slot. Alternatively, use the SlotDerivation library to derive the slot.\\n *     bytes32 internal constant _IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;\\n *\\n *     function _getImplementation() internal view returns (address) {\\n *         return StorageSlot.getAddressSlot(_IMPLEMENTATION_SLOT).value;\\n *     }\\n *\\n *     function _setImplementation(address newImplementation) internal {\\n *         require(newImplementation.code.length > 0);\\n *         StorageSlot.getAddressSlot(_IMPLEMENTATION_SLOT).value = newImplementation;\\n *     }\\n * }\\n * ```\\n *\\n * TIP: Consider using this library along with {SlotDerivation}.\\n */\\nlibrary StorageSlot {\\n    struct AddressSlot {\\n        address value;\\n    }\\n\\n    struct BooleanSlot {\\n        bool value;\\n    }\\n\\n    struct Bytes32Slot {\\n        bytes32 value;\\n    }\\n\\n    struct Uint256Slot {\\n        uint256 value;\\n    }\\n\\n    struct Int256Slot {\\n        int256 value;\\n    }\\n\\n    struct StringSlot {\\n        string value;\\n    }\\n\\n    struct BytesSlot {\\n        bytes value;\\n    }\\n\\n    /**\\n     * @dev Returns an `AddressSlot` with member `value` located at `slot`.\\n     */\\n    function getAddressSlot(bytes32 slot) internal pure returns (AddressSlot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns a `BooleanSlot` with member `value` located at `slot`.\\n     */\\n    function getBooleanSlot(bytes32 slot) internal pure returns (BooleanSlot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns a `Bytes32Slot` with member `value` located at `slot`.\\n     */\\n    function getBytes32Slot(bytes32 slot) internal pure returns (Bytes32Slot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns a `Uint256Slot` with member `value` located at `slot`.\\n     */\\n    function getUint256Slot(bytes32 slot) internal pure returns (Uint256Slot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns a `Int256Slot` with member `value` located at `slot`.\\n     */\\n    function getInt256Slot(bytes32 slot) internal pure returns (Int256Slot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns a `StringSlot` with member `value` located at `slot`.\\n     */\\n    function getStringSlot(bytes32 slot) internal pure returns (StringSlot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns an `StringSlot` representation of the string storage pointer `store`.\\n     */\\n    function getStringSlot(string storage store) internal pure returns (StringSlot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := store.slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns a `BytesSlot` with member `value` located at `slot`.\\n     */\\n    function getBytesSlot(bytes32 slot) internal pure returns (BytesSlot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns an `BytesSlot` representation of the bytes storage pointer `store`.\\n     */\\n    function getBytesSlot(bytes storage store) internal pure returns (BytesSlot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := store.slot\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0xcf74f855663ce2ae00ed8352666b7935f6cddea2932fdf2c3ecd30a9b1cd0e97\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/utils/introspection/IERC165.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (utils/introspection/IERC165.sol)\\n\\npragma solidity >=0.4.16;\\n\\n/**\\n * @dev Interface of the ERC-165 standard, as defined in the\\n * https://eips.ethereum.org/EIPS/eip-165[ERC].\\n *\\n * Implementers can declare support of contract interfaces, which can then be\\n * queried by others ({ERC165Checker}).\\n *\\n * For an implementation, see {ERC165}.\\n */\\ninterface IERC165 {\\n    /**\\n     * @dev Returns true if this contract implements the interface defined by\\n     * `interfaceId`. See the corresponding\\n     * https://eips.ethereum.org/EIPS/eip-165#how-interfaces-are-identified[ERC section]\\n     * to learn more about how these ids are created.\\n     *\\n     * This function call must use less than 30 000 gas.\\n     */\\n    function supportsInterface(bytes4 interfaceId) external view returns (bool);\\n}\\n\",\"keccak256\":\"0x8891738ffe910f0cf2da09566928589bf5d63f4524dd734fd9cedbac3274dd5c\",\"license\":\"MIT\"},\"project/contracts/CryptoDuelsVault.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\npragma solidity 0.8.28;\\n\\nimport {UUPSUpgradeable} from \\\"@openzeppelin/contracts-upgradeable/proxy/utils/UUPSUpgradeable.sol\\\";\\nimport {PausableUpgradeable} from \\\"@openzeppelin/contracts-upgradeable/utils/PausableUpgradeable.sol\\\";\\nimport {ReentrancyGuard} from \\\"@openzeppelin/contracts/utils/ReentrancyGuard.sol\\\";\\nimport {AccessControlUpgradeable} from \\\"@openzeppelin/contracts-upgradeable/access/AccessControlUpgradeable.sol\\\";\\nimport {SafeERC20} from \\\"@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol\\\";\\nimport {IERC20} from \\\"@openzeppelin/contracts/token/ERC20/IERC20.sol\\\";\\n\\nimport {VRFConsumer} from \\\"./vendor/VRFConsumer.sol\\\";\\nimport {IGameResolver} from \\\"./interfaces/IGameResolver.sol\\\";\\n\\n/**\\n * @title CryptoDuelsVault\\n * @author CryptoDuels\\n * @notice Custodial vault for P2P duels on Ronin. Manages deposits, escrows,\\n *         VRF-based game resolution, and fee distribution.\\n * @dev UUPS upgradeable via hardhat-deploy. VRF coordinator is immutable\\n *      (set in constructor). Fee wallets for RON and Treasury are immutable\\n *      (set in initialize). Only feeReceiverOps is mutable.\\n *\\n *      Security invariants (must ALWAYS hold):\\n *        1. sum(balances[]) + sum(activeEscrows[]) == USDC.balanceOf(this)\\n *        2. A player cannot be in two duels simultaneously (inDuel mapping)\\n *        3. Only VRF coordinator can resolve duels\\n *        4. Fee never exceeds configured bps\\n *        5. withdraw() and cancelDuel() MUST work during pause\\n */\\ncontract CryptoDuelsVault is\\n    UUPSUpgradeable,\\n    PausableUpgradeable,\\n    ReentrancyGuard,\\n    AccessControlUpgradeable,\\n    VRFConsumer\\n{\\n    using SafeERC20 for IERC20;\\n\\n    // \\u2500\\u2500\\u2500 Roles \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    bytes32 public constant OPERATOR_ROLE = keccak256(\\\"OPERATOR_ROLE\\\");\\n\\n    // \\u2500\\u2500\\u2500 Constants \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    /// @notice Blocks to wait before a duel can be cancelled (~5 min on Ronin).\\n    uint256 public constant CANCEL_DELAY = 100;\\n\\n    /// @notice Maximum fee in basis points (10% hard cap).\\n    uint16 public constant MAX_FEE_BPS = 1000;\\n\\n    /// @notice VRF callback gas budget.\\n    uint256 private constant VRF_CALLBACK_GAS_LIMIT = 500_000;\\n\\n    // \\u2500\\u2500\\u2500 Enums & Structs \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    enum DuelStatus {\\n        NONE,\\n        ACTIVE,\\n        RESOLVED,\\n        CANCELLED\\n    }\\n\\n    struct TierConfig {\\n        uint256 amount;\\n        uint16 feeBps;\\n        bool active;\\n    }\\n\\n    struct Duel {\\n        address player1;\\n        address player2;\\n        uint256 amount;\\n        uint8 gameType;\\n        uint8 tier;\\n        DuelStatus status;\\n        uint256 createdBlock;\\n        bytes32 vrfRequestHash;\\n    }\\n\\n    // \\u2500\\u2500\\u2500 Storage (append-only, order matters for upgrades) \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    IERC20 public usdc;\\n    address public gameResolver;\\n\\n    /// @notice Immutable fee wallet: 20% for RON governance.\\n    address public feeReceiverRON;\\n    /// @notice Immutable fee wallet: 20% for treasury.\\n    address public feeReceiverTreasury;\\n    /// @notice Mutable fee wallet: 60% for operations.\\n    address public feeReceiverOps;\\n\\n    uint256 public duelCounter;\\n\\n    mapping(address => uint256) public balances;\\n    mapping(uint256 => Duel) public duels;\\n    mapping(bytes32 => uint256) public vrfRequestToDuelId;\\n    mapping(uint8 => TierConfig) public tiers;\\n    mapping(address => bool) public inDuel;\\n\\n    /// @notice Total USDC held in active duel escrows.\\n    uint256 public totalEscrow;\\n\\n    /// @dev Reserved storage for future upgrades.\\n    uint256[40] private __gap;\\n\\n    // \\u2500\\u2500\\u2500 Events \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    event Deposited(address indexed player, uint256 amount);\\n    event Withdrawn(address indexed player, uint256 amount);\\n    event DuelCreated(\\n        uint256 indexed duelId,\\n        address indexed player1,\\n        address indexed player2,\\n        uint8 gameType,\\n        uint8 tier,\\n        uint256 amount\\n    );\\n    event DuelResolved(\\n        uint256 indexed duelId,\\n        address indexed winner,\\n        uint256 seed,\\n        uint8 gameType,\\n        uint256 prize,\\n        uint256 fee\\n    );\\n    event DuelCancelled(uint256 indexed duelId);\\n    event GameResolverUpdated(address indexed oldResolver, address indexed newResolver);\\n    event FeeReceiverOpsUpdated(address indexed oldReceiver, address indexed newReceiver);\\n    event TierUpdated(uint8 indexed tierId, uint256 amount, uint16 feeBps, bool active);\\n\\n    // \\u2500\\u2500\\u2500 Errors \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    error ZeroAddress();\\n    error ZeroAmount();\\n    error InsufficientBalance(address player, uint256 required, uint256 available);\\n    error PlayerInDuel(address player);\\n    error InvalidTier(uint8 tier);\\n    error TierNotActive(uint8 tier);\\n    error DuelNotActive(uint256 duelId, DuelStatus currentStatus);\\n    error CancelTooEarly(uint256 duelId, uint256 currentBlock, uint256 requiredBlock);\\n    error NotDuelParticipant(uint256 duelId, address caller);\\n    error FeeBpsTooHigh(uint16 feeBps, uint16 maxFeeBps);\\n    error FeeReceiverImmutable();\\n\\n    // \\u2500\\u2500\\u2500 Constructor (implementation only) \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    /// @custom:oz-upgrades-unsafe-allow constructor\\n    constructor(address _vrfCoordinator) VRFConsumer(_vrfCoordinator) {\\n        _disableInitializers();\\n    }\\n\\n    // \\u2500\\u2500\\u2500 Initializer \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    /**\\n     * @notice Initialize the vault proxy. Called once after deploy.\\n     * @param _owner Admin (DEFAULT_ADMIN_ROLE). Should be a Gnosis Safe.\\n     * @param _operator Backend wallet that calls createDuel.\\n     * @param _feeRON 20% fee wallet (IMMUTABLE after init).\\n     * @param _feeTreasury 20% fee wallet (IMMUTABLE after init).\\n     * @param _feeOps 60% fee wallet (mutable by admin).\\n     * @param _gameResolver Address of the GameResolver contract.\\n     * @param _usdc Address of the USDC token on Ronin.\\n     */\\n    function initialize(\\n        address _owner,\\n        address _operator,\\n        address _feeRON,\\n        address _feeTreasury,\\n        address _feeOps,\\n        address _gameResolver,\\n        address _usdc\\n    ) external initializer {\\n        if (_owner == address(0)) revert ZeroAddress();\\n        if (_operator == address(0)) revert ZeroAddress();\\n        if (_feeRON == address(0)) revert ZeroAddress();\\n        if (_feeTreasury == address(0)) revert ZeroAddress();\\n        if (_feeOps == address(0)) revert ZeroAddress();\\n        if (_gameResolver == address(0)) revert ZeroAddress();\\n        if (_usdc == address(0)) revert ZeroAddress();\\n\\n        __Pausable_init();\\n        __AccessControl_init();\\n\\n        _grantRole(DEFAULT_ADMIN_ROLE, _owner);\\n        _grantRole(OPERATOR_ROLE, _operator);\\n\\n        feeReceiverRON = _feeRON;\\n        feeReceiverTreasury = _feeTreasury;\\n        feeReceiverOps = _feeOps;\\n        gameResolver = _gameResolver;\\n        usdc = IERC20(_usdc);\\n    }\\n\\n    // \\u2500\\u2500\\u2500 Player Functions \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    /**\\n     * @notice Deposit USDC into the vault. Caller's balance is credited.\\n     * @dev Uses SafeERC20. Caller must approve this contract first.\\n     * @param amount Amount of USDC (6 decimals) to deposit.\\n     */\\n    function deposit(uint256 amount) external nonReentrant whenNotPaused {\\n        if (amount == 0) revert ZeroAmount();\\n\\n        balances[msg.sender] += amount;\\n        usdc.safeTransferFrom(msg.sender, address(this), amount);\\n\\n        emit Deposited(msg.sender, amount);\\n    }\\n\\n    /**\\n     * @notice Withdraw USDC from the vault to caller's wallet.\\n     * @dev NEVER paused \\u2014 users must always access their funds.\\n     * @param amount Amount of USDC (6 decimals) to withdraw.\\n     */\\n    function withdraw(uint256 amount) external nonReentrant {\\n        if (amount == 0) revert ZeroAmount();\\n        uint256 bal = balances[msg.sender];\\n        if (bal < amount) revert InsufficientBalance(msg.sender, amount, bal);\\n\\n        // Effects before interactions (CEI)\\n        balances[msg.sender] = bal - amount;\\n\\n        // Interaction\\n        usdc.safeTransfer(msg.sender, amount);\\n\\n        emit Withdrawn(msg.sender, amount);\\n    }\\n\\n    /**\\n     * @notice Cancel an active duel after CANCEL_DELAY blocks.\\n     * @dev NEVER paused \\u2014 players must always recover their funds.\\n     *      Only callable by duel participants. Returns escrow to both players.\\n     * @param duelId The duel to cancel.\\n     */\\n    function cancelDuel(uint256 duelId) external nonReentrant {\\n        Duel storage duel = duels[duelId];\\n\\n        if (duel.status != DuelStatus.ACTIVE) {\\n            revert DuelNotActive(duelId, duel.status);\\n        }\\n        if (msg.sender != duel.player1 && msg.sender != duel.player2) {\\n            revert NotDuelParticipant(duelId, msg.sender);\\n        }\\n\\n        uint256 requiredBlock = duel.createdBlock + CANCEL_DELAY;\\n        if (block.number <= requiredBlock) {\\n            revert CancelTooEarly(duelId, block.number, requiredBlock);\\n        }\\n\\n        // Effects\\n        duel.status = DuelStatus.CANCELLED;\\n        inDuel[duel.player1] = false;\\n        inDuel[duel.player2] = false;\\n        balances[duel.player1] += duel.amount;\\n        balances[duel.player2] += duel.amount;\\n\\n        unchecked {\\n            totalEscrow -= duel.amount * 2;\\n        }\\n\\n        emit DuelCancelled(duelId);\\n    }\\n\\n    // \\u2500\\u2500\\u2500 Operator Functions \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    /**\\n     * @notice Create a duel between two players. Requests VRF for resolution.\\n     * @dev Only callable by OPERATOR_ROLE. Atomically re-verifies balances on-chain.\\n     *      msg.value is forwarded to the VRF coordinator as payment.\\n     * @param p1 Player 1 address.\\n     * @param p2 Player 2 address.\\n     * @param gameType Game type ID (0=CoinFlip, 1=Dice, 2=HigherLower).\\n     * @param tierId Tier ID for entry amount and fee.\\n     */\\n    function createDuel(\\n        address p1,\\n        address p2,\\n        uint8 gameType,\\n        uint8 tierId\\n    ) external payable onlyRole(OPERATOR_ROLE) whenNotPaused nonReentrant {\\n        TierConfig memory tier = tiers[tierId];\\n        if (tier.amount == 0) revert InvalidTier(tierId);\\n        if (!tier.active) revert TierNotActive(tierId);\\n        if (p1 == address(0) || p2 == address(0)) revert ZeroAddress();\\n\\n        // Atomic balance verification\\n        uint256 amount = tier.amount;\\n        if (balances[p1] < amount) revert InsufficientBalance(p1, amount, balances[p1]);\\n        if (balances[p2] < amount) revert InsufficientBalance(p2, amount, balances[p2]);\\n\\n        // inDuel guard: prevent simultaneous duels\\n        if (inDuel[p1]) revert PlayerInDuel(p1);\\n        if (inDuel[p2]) revert PlayerInDuel(p2);\\n\\n        // Effects: move funds to escrow\\n        balances[p1] -= amount;\\n        balances[p2] -= amount;\\n        inDuel[p1] = true;\\n        inDuel[p2] = true;\\n        totalEscrow += amount * 2;\\n\\n        uint256 duelId;\\n        unchecked {\\n            duelId = ++duelCounter;\\n        }\\n\\n        // Request VRF\\n        uint256 gasPriceToFulfill = block.basefee * 2 + 20 gwei;\\n        bytes32 reqHash = _requestRandomness(\\n            msg.value,\\n            VRF_CALLBACK_GAS_LIMIT,\\n            gasPriceToFulfill,\\n            msg.sender\\n        );\\n\\n        // Store duel\\n        duels[duelId] = Duel({\\n            player1: p1,\\n            player2: p2,\\n            amount: amount,\\n            gameType: gameType,\\n            tier: tierId,\\n            status: DuelStatus.ACTIVE,\\n            createdBlock: block.number,\\n            vrfRequestHash: reqHash\\n        });\\n        vrfRequestToDuelId[reqHash] = duelId;\\n\\n        emit DuelCreated(duelId, p1, p2, gameType, tierId, amount);\\n    }\\n\\n    // \\u2500\\u2500\\u2500 VRF Callback \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    /**\\n     * @notice Called by VRF coordinator via rawFulfillRandomSeed.\\n     * @dev Resolves the duel, distributes prize and fees.\\n     *      If duel was already cancelled, silently returns (late callback safe).\\n     */\\n    function _fulfillRandomSeed(\\n        bytes32 reqHash,\\n        uint256 randomSeed\\n    ) internal override nonReentrant {\\n        uint256 duelId = vrfRequestToDuelId[reqHash];\\n        Duel storage duel = duels[duelId];\\n\\n        // Late callback protection: if cancelled, do nothing\\n        if (duel.status != DuelStatus.ACTIVE) return;\\n\\n        // Resolve game\\n        uint8 winner = IGameResolver(gameResolver).resolve(duel.gameType, randomSeed);\\n\\n        // Calculate fee and prize\\n        TierConfig memory tier = tiers[duel.tier];\\n        uint256 pot = duel.amount * 2;\\n        uint256 fee = (pot * tier.feeBps) / 10_000;\\n        uint256 prize = pot - fee;\\n\\n        // Effects: update state BEFORE external calls (CEI)\\n        address winnerAddr = winner == 1 ? duel.player1 : duel.player2;\\n        duel.status = DuelStatus.RESOLVED;\\n        inDuel[duel.player1] = false;\\n        inDuel[duel.player2] = false;\\n        balances[winnerAddr] += prize;\\n\\n        unchecked {\\n            totalEscrow -= pot;\\n        }\\n\\n        // Interactions: distribute fees to 3 wallets\\n        if (fee > 0) {\\n            _distributeFee(fee);\\n        }\\n\\n        emit DuelResolved(duelId, winnerAddr, randomSeed, duel.gameType, prize, fee);\\n    }\\n\\n    // \\u2500\\u2500\\u2500 Admin Functions \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    /**\\n     * @notice Configure a tier's entry amount, fee, and active status.\\n     * @param tierId Tier identifier (1-255).\\n     * @param amount Entry amount in USDC (6 decimals).\\n     * @param feeBps Fee in basis points (max MAX_FEE_BPS).\\n     * @param active Whether the tier accepts new duels.\\n     */\\n    function setTier(\\n        uint8 tierId,\\n        uint256 amount,\\n        uint16 feeBps,\\n        bool active\\n    ) external onlyRole(DEFAULT_ADMIN_ROLE) {\\n        if (tierId == 0) revert InvalidTier(tierId);\\n        if (feeBps > MAX_FEE_BPS) revert FeeBpsTooHigh(feeBps, MAX_FEE_BPS);\\n\\n        tiers[tierId] = TierConfig({amount: amount, feeBps: feeBps, active: active});\\n\\n        emit TierUpdated(tierId, amount, feeBps, active);\\n    }\\n\\n    /**\\n     * @notice Update the GameResolver address.\\n     * @dev Only call when no ACTIVE duels exist. New resolver applies to future duels.\\n     */\\n    function setGameResolver(address _resolver) external onlyRole(DEFAULT_ADMIN_ROLE) {\\n        if (_resolver == address(0)) revert ZeroAddress();\\n        address old = gameResolver;\\n        gameResolver = _resolver;\\n        emit GameResolverUpdated(old, _resolver);\\n    }\\n\\n    /**\\n     * @notice Update the operations fee wallet (60%).\\n     * @dev feeReceiverRON and feeReceiverTreasury are IMMUTABLE.\\n     */\\n    function setFeeReceiverOps(address _feeOps) external onlyRole(DEFAULT_ADMIN_ROLE) {\\n        if (_feeOps == address(0)) revert ZeroAddress();\\n        address old = feeReceiverOps;\\n        feeReceiverOps = _feeOps;\\n        emit FeeReceiverOpsUpdated(old, _feeOps);\\n    }\\n\\n    /// @notice Pause deposit and createDuel. withdraw and cancelDuel remain active.\\n    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {\\n        _pause();\\n    }\\n\\n    /// @notice Unpause deposit and createDuel.\\n    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {\\n        _unpause();\\n    }\\n\\n    // \\u2500\\u2500\\u2500 Internal \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    /**\\n     * @notice Distribute fee to 3 wallets: 20% RON, 20% Treasury, 60% Ops.\\n     * @dev Uses remainder for Ops to avoid rounding loss.\\n     */\\n    function _distributeFee(uint256 fee) internal {\\n        uint256 feeRON = (fee * 2_000) / 10_000;\\n        uint256 feeTreasury = (fee * 2_000) / 10_000;\\n        uint256 feeOps = fee - feeRON - feeTreasury; // remainder = 60%\\n\\n        usdc.safeTransfer(feeReceiverRON, feeRON);\\n        usdc.safeTransfer(feeReceiverTreasury, feeTreasury);\\n        usdc.safeTransfer(feeReceiverOps, feeOps);\\n    }\\n\\n    /// @dev UUPS upgrade authorization. Only admin (Gnosis Safe) can upgrade.\\n    function _authorizeUpgrade(address) internal override onlyRole(DEFAULT_ADMIN_ROLE) {}\\n\\n    /// @notice Accept RON deposits (for VRF refunds from coordinator).\\n    receive() external payable {}\\n}\\n\",\"keccak256\":\"0x9f27752a5dac357f448c36294ce5bf2d3a14b7b86b1667685fc00057ae631693\",\"license\":\"MIT\"},\"project/contracts/interfaces/IGameResolver.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\npragma solidity 0.8.28;\\n\\n/**\\n * @title IGameResolver\\n * @notice Interface for the stateless game resolution contract.\\n * @dev Each game type maps a VRF seed to a winner (1 = player1, 2 = player2).\\n *      The resolver is pure \\u2014 no storage, no side effects.\\n */\\ninterface IGameResolver {\\n    /**\\n     * @notice Resolve a game given a type and VRF seed.\\n     * @param gameType The game identifier (0=CoinFlip, 1=Dice, 2=HigherLower).\\n     * @param seed The VRF random seed (uint256, uniform over 2^256).\\n     * @return winner 1 if player1 wins, 2 if player2 wins. NEVER returns 0.\\n     */\\n    function resolve(uint8 gameType, uint256 seed) external pure returns (uint8 winner);\\n}\\n\",\"keccak256\":\"0xa90164b7cd52abba10c561e964b337ab94b9033f05f31b6be21ba1987f4347a7\",\"license\":\"MIT\"},\"project/contracts/vendor/VRFConsumer.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\npragma solidity 0.8.28;\\n\\n/**\\n * @title VRFConsumer\\n * @notice Base contract for consuming Ronin VRF randomness.\\n * @dev Ported from https://github.com/ronin-chain/ronin-random-beacon\\n *      The coordinator calls `rawFulfillRandomSeed` externally, which\\n *      verifies the caller and routes to the internal `_fulfillRandomSeed`\\n *      override in the consuming contract.\\n */\\nabstract contract VRFConsumer {\\n    /// @notice Address of the Ronin VRF Coordinator.\\n    address private immutable _vrfCoordinator;\\n\\n    error OnlyCoordinatorCanFulfill(address have, address want);\\n\\n    /// @param coordinator Address of the VRF Coordinator contract.\\n    constructor(address coordinator) {\\n        _vrfCoordinator = coordinator;\\n    }\\n\\n    /**\\n     * @notice Called by the VRF Coordinator to deliver randomness.\\n     * @dev MUST NOT be overridden. Override `_fulfillRandomSeed` instead.\\n     */\\n    function rawFulfillRandomSeed(bytes32 reqHash, uint256 randomSeed) external {\\n        if (msg.sender != _vrfCoordinator) {\\n            revert OnlyCoordinatorCanFulfill(msg.sender, _vrfCoordinator);\\n        }\\n        _fulfillRandomSeed(reqHash, randomSeed);\\n    }\\n\\n    /**\\n     * @notice Request randomness from the VRF Coordinator.\\n     * @param fee RON to send as payment (msg.value from createDuel).\\n     * @param callbackGasLimit Gas budget for the callback.\\n     * @param gasPriceToFulfill Gas price the oracle should use.\\n     * @param sender Address context for the request.\\n     * @return reqHash The request identifier.\\n     */\\n    function _requestRandomness(\\n        uint256 fee,\\n        uint256 callbackGasLimit,\\n        uint256 gasPriceToFulfill,\\n        address sender\\n    ) internal returns (bytes32 reqHash) {\\n        // solhint-disable-next-line avoid-low-level-calls\\n        (bool success, bytes memory result) = _vrfCoordinator.call{value: fee}(\\n            abi.encodeWithSignature(\\n                \\\"requestRandomness(uint256,uint256,address)\\\",\\n                callbackGasLimit,\\n                gasPriceToFulfill,\\n                sender\\n            )\\n        );\\n        require(success, \\\"VRF request failed\\\");\\n        reqHash = abi.decode(result, (bytes32));\\n    }\\n\\n    /**\\n     * @notice Override this to handle the VRF callback.\\n     * @param reqHash The request hash from `_requestRandomness`.\\n     * @param randomSeed The random value delivered by the oracle.\\n     */\\n    function _fulfillRandomSeed(bytes32 reqHash, uint256 randomSeed) internal virtual;\\n\\n    /**\\n     * @notice Returns the VRF Coordinator address.\\n     */\\n    function vrfCoordinator() public view returns (address) {\\n        return _vrfCoordinator;\\n    }\\n}\\n\",\"keccak256\":\"0x2ece1a2769c5a511c4af32b2389d94b34fe1770243a7b6a30951916a453fc60b\",\"license\":\"MIT\"}},\"version\":1}",
  "storageLayout": {
    "storage": [
      {
        "astId": 3698,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "usdc",
        "offset": 0,
        "slot": "0",
        "type": "t_contract(IERC20)2284"
      },
      {
        "astId": 3700,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "gameResolver",
        "offset": 0,
        "slot": "1",
        "type": "t_address"
      },
      {
        "astId": 3703,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "feeReceiverRON",
        "offset": 0,
        "slot": "2",
        "type": "t_address"
      },
      {
        "astId": 3706,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "feeReceiverTreasury",
        "offset": 0,
        "slot": "3",
        "type": "t_address"
      },
      {
        "astId": 3709,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "feeReceiverOps",
        "offset": 0,
        "slot": "4",
        "type": "t_address"
      },
      {
        "astId": 3711,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "duelCounter",
        "offset": 0,
        "slot": "5",
        "type": "t_uint256"
      },
      {
        "astId": 3715,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "balances",
        "offset": 0,
        "slot": "6",
        "type": "t_mapping(t_address,t_uint256)"
      },
      {
        "astId": 3720,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "duels",
        "offset": 0,
        "slot": "7",
        "type": "t_mapping(t_uint256,t_struct(Duel)3695_storage)"
      },
      {
        "astId": 3724,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "vrfRequestToDuelId",
        "offset": 0,
        "slot": "8",
        "type": "t_mapping(t_bytes32,t_uint256)"
      },
      {
        "astId": 3729,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "tiers",
        "offset": 0,
        "slot": "9",
        "type": "t_mapping(t_uint8,t_struct(TierConfig)3677_storage)"
      },
      {
        "astId": 3733,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "inDuel",
        "offset": 0,
        "slot": "10",
        "type": "t_mapping(t_address,t_bool)"
      },
      {
        "astId": 3736,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "totalEscrow",
        "offset": 0,
        "slot": "11",
        "type": "t_uint256"
      },
      {
        "astId": 3741,
        "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
        "label": "__gap",
        "offset": 0,
        "slot": "12",
        "type": "t_array(t_uint256)40_storage"
      }
    ],
    "types": {
      "t_address": {
        "encoding": "inplace",
        "label": "address",
        "numberOfBytes": "20"
      },
      "t_array(t_uint256)40_storage": {
        "base": "t_uint256",
        "encoding": "inplace",
        "label": "uint256[40]",
        "numberOfBytes": "1280"
      },
      "t_bool": {
        "encoding": "inplace",
        "label": "bool",
        "numberOfBytes": "1"
      },
      "t_bytes32": {
        "encoding": "inplace",
        "label": "bytes32",
        "numberOfBytes": "32"
      },
      "t_contract(IERC20)2284": {
        "encoding": "inplace",
        "label": "contract IERC20",
        "numberOfBytes": "20"
      },
      "t_enum(DuelStatus)3670": {
        "encoding": "inplace",
        "label": "enum CryptoDuelsVault.DuelStatus",
        "numberOfBytes": "1"
      },
      "t_mapping(t_address,t_bool)": {
        "encoding": "mapping",
        "key": "t_address",
        "label": "mapping(address => bool)",
        "numberOfBytes": "32",
        "value": "t_bool"
      },
      "t_mapping(t_address,t_uint256)": {
        "encoding": "mapping",
        "key": "t_address",
        "label": "mapping(address => uint256)",
        "numberOfBytes": "32",
        "value": "t_uint256"
      },
      "t_mapping(t_bytes32,t_uint256)": {
        "encoding": "mapping",
        "key": "t_bytes32",
        "label": "mapping(bytes32 => uint256)",
        "numberOfBytes": "32",
        "value": "t_uint256"
      },
      "t_mapping(t_uint256,t_struct(Duel)3695_storage)": {
        "encoding": "mapping",
        "key": "t_uint256",
        "label": "mapping(uint256 => struct CryptoDuelsVault.Duel)",
        "numberOfBytes": "32",
        "value": "t_struct(Duel)3695_storage"
      },
      "t_mapping(t_uint8,t_struct(TierConfig)3677_storage)": {
        "encoding": "mapping",
        "key": "t_uint8",
        "label": "mapping(uint8 => struct CryptoDuelsVault.TierConfig)",
        "numberOfBytes": "32",
        "value": "t_struct(TierConfig)3677_storage"
      },
      "t_struct(Duel)3695_storage": {
        "encoding": "inplace",
        "label": "struct CryptoDuelsVault.Duel",
        "members": [
          {
            "astId": 3679,
            "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
            "label": "player1",
            "offset": 0,
            "slot": "0",
            "type": "t_address"
          },
          {
            "astId": 3681,
            "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
            "label": "player2",
            "offset": 0,
            "slot": "1",
            "type": "t_address"
          },
          {
            "astId": 3683,
            "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
            "label": "amount",
            "offset": 0,
            "slot": "2",
            "type": "t_uint256"
          },
          {
            "astId": 3685,
            "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
            "label": "gameType",
            "offset": 0,
            "slot": "3",
            "type": "t_uint8"
          },
          {
            "astId": 3687,
            "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
            "label": "tier",
            "offset": 1,
            "slot": "3",
            "type": "t_uint8"
          },
          {
            "astId": 3690,
            "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
            "label": "status",
            "offset": 2,
            "slot": "3",
            "type": "t_enum(DuelStatus)3670"
          },
          {
            "astId": 3692,
            "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
            "label": "createdBlock",
            "offset": 0,
            "slot": "4",
            "type": "t_uint256"
          },
          {
            "astId": 3694,
            "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
            "label": "vrfRequestHash",
            "offset": 0,
            "slot": "5",
            "type": "t_bytes32"
          }
        ],
        "numberOfBytes": "192"
      },
      "t_struct(TierConfig)3677_storage": {
        "encoding": "inplace",
        "label": "struct CryptoDuelsVault.TierConfig",
        "members": [
          {
            "astId": 3672,
            "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
            "label": "amount",
            "offset": 0,
            "slot": "0",
            "type": "t_uint256"
          },
          {
            "astId": 3674,
            "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
            "label": "feeBps",
            "offset": 0,
            "slot": "1",
            "type": "t_uint16"
          },
          {
            "astId": 3676,
            "contract": "project/contracts/CryptoDuelsVault.sol:CryptoDuelsVault",
            "label": "active",
            "offset": 2,
            "slot": "1",
            "type": "t_bool"
          }
        ],
        "numberOfBytes": "64"
      },
      "t_uint16": {
        "encoding": "inplace",
        "label": "uint16",
        "numberOfBytes": "2"
      },
      "t_uint256": {
        "encoding": "inplace",
        "label": "uint256",
        "numberOfBytes": "32"
      },
      "t_uint8": {
        "encoding": "inplace",
        "label": "uint8",
        "numberOfBytes": "1"
      }
    }
  },
  "userdoc": {
    "kind": "user",
    "methods": {
      "CANCEL_DELAY()": {
        "notice": "Blocks to wait before a duel can be cancelled (~5 min on Ronin)."
      },
      "MAX_FEE_BPS()": {
        "notice": "Maximum fee in basis points (10% hard cap)."
      },
      "cancelDuel(uint256)": {
        "notice": "Cancel an active duel after CANCEL_DELAY blocks."
      },
      "createDuel(address,address,uint8,uint8)": {
        "notice": "Create a duel between two players. Requests VRF for resolution."
      },
      "deposit(uint256)": {
        "notice": "Deposit USDC into the vault. Caller's balance is credited."
      },
      "feeReceiverOps()": {
        "notice": "Mutable fee wallet: 60% for operations."
      },
      "feeReceiverRON()": {
        "notice": "Immutable fee wallet: 20% for RON governance."
      },
      "feeReceiverTreasury()": {
        "notice": "Immutable fee wallet: 20% for treasury."
      },
      "initialize(address,address,address,address,address,address,address)": {
        "notice": "Initialize the vault proxy. Called once after deploy."
      },
      "pause()": {
        "notice": "Pause deposit and createDuel. withdraw and cancelDuel remain active."
      },
      "rawFulfillRandomSeed(bytes32,uint256)": {
        "notice": "Called by the VRF Coordinator to deliver randomness."
      },
      "setFeeReceiverOps(address)": {
        "notice": "Update the operations fee wallet (60%)."
      },
      "setGameResolver(address)": {
        "notice": "Update the GameResolver address."
      },
      "setTier(uint8,uint256,uint16,bool)": {
        "notice": "Configure a tier's entry amount, fee, and active status."
      },
      "totalEscrow()": {
        "notice": "Total USDC held in active duel escrows."
      },
      "unpause()": {
        "notice": "Unpause deposit and createDuel."
      },
      "vrfCoordinator()": {
        "notice": "Returns the VRF Coordinator address."
      },
      "withdraw(uint256)": {
        "notice": "Withdraw USDC from the vault to caller's wallet."
      }
    },
    "notice": "Custodial vault for P2P duels on Ronin. Manages deposits, escrows,         VRF-based game resolution, and fee distribution.",
    "version": 1
  }
});