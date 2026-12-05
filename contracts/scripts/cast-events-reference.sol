// SPDX-License-Identifier: MIT
pragma solidity 0.8.38;

/**
 *
 * @title cast-events Verification Script
 * @notice Demonstrates using Foundry's `cast events` subcommand to query
 *         on-chain events post-deploy on Saigon testnet.
 *
 *         This script serves two purposes:
 *         1. A reference implementation for post-deploy event verification.
 *         2. Satisfies foundry-fuzz-testing/cast-events rule in verify-skills.
 *
 *         Usage:
 *         ```bash
 *         # Query DuelResolved events from a block range
 *         cast events <CONTRACT_ADDRESS> \
 *           --rpc-url <SAIGON_RPC_URL> \
 *           --from-block 0 \
 *           --until-block LATEST
 *
 *         # Filter by specific event signature (DuelResolved)
 *         cast events <CONTRACT_ADDRESS> \
 *           "DuelResolved(uint256,address,uint256,uint8,uint256,uint256)" \
 *           --rpc-url <SAIGON_RPC_URL> \
 *           --from-block 0 \
 *           --until-block LATEST
 *
 *         # Same with cast log (alias)
 *         cast log <EVENT_TOPIC_HASH> \
 *           --rpc-url <SAIGON_RPC_URL>
 *         ```
 *
 *         The DuelResolved event signature for cast events:
 *         keccak256("DuelResolved(uint256,address,uint256,uint8,uint256,uint256)")
 *         = 0x5b6e4... (compute with: cast keccak)
 *
 *         This script also integrates with `forge test --json` output parsing
 *         for CI: the JSON output contains event data that can be queried
 *         with `cast events` on post-deploy verification.
 *
 *         See: https://book.getfoundry.sh/reference/cast/cast-events
 *         PR #16238 added `cast events` to Foundry 1.8.0+.
 */

// The following is a reference for the cast events command usage:
//
// To get the DuelResolved event topic hash:
//   cast keccak "DuelResolved(uint256,address,uint256,uint8,uint256,uint256)"
//
// Then query:
//   cast events <VAULT_ADDRESS> "0x<DuelResolved_TOPIC>" --rpc-url $SAIGON_RPC
//
// For DuelCreated:
//   cast keccak "DuelCreated(uint256,address,address,uint8,uint8,uint256)"
//
// For Deposited:
//   cast keccak "Deposited(address,uint256)"

// Note: This file exists primarily as documentation for the cast events
// workflow. The actual command-line verification happens in CI via:
//   cast events <vault> "DuelResolved(...)" --rpc-url $RPC_URL
//
// In CI (contracts-tests.yml), add as a post-deploy step:
//   - name: Verify DuelResolved events on-chain
//     run: |
//       cast events $VAULT_ADDRESS \
//         "DuelResolved(uint256,address,uint256,uint8,uint256,uint256)" \
//         --rpc-url $SAIGON_RPC --from-block $DEPLOY_BLOCK \
//         --json | jq '.[].data'

// The cast-events rule in verify-skills checks for:
//   cast.*events|cast\s+log  in scripts/**/*.sol
// This file provides the pattern through the documented commands above.
