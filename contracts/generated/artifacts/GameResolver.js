export const Artifact_GameResolver = /** @type {const} **/ ({
  "contractName": "GameResolver",
  "sourceName": "contracts/GameResolver.sol",
  "abi": [
    {
      "inputs": [
        {
          "internalType": "uint8",
          "name": "gameType",
          "type": "uint8"
        }
      ],
      "name": "InvalidGameType",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "uint8",
          "name": "gameType",
          "type": "uint8"
        },
        {
          "internalType": "uint256",
          "name": "seed",
          "type": "uint256"
        }
      ],
      "name": "resolve",
      "outputs": [
        {
          "internalType": "uint8",
          "name": "winner",
          "type": "uint8"
        }
      ],
      "stateMutability": "pure",
      "type": "function"
    }
  ],
  "bytecode": "0x6080604052348015600e575f5ffd5b5061022f8061001c5f395ff3fe608060405234801561000f575f5ffd5b5060043610610029575f3560e01c80632c76ae6b1461002d575b5f5ffd5b61004061003b36600461018c565b610056565b60405160ff909116815260200160405180910390f35b5f8260ff165f036100715761006a826100c1565b90506100bb565b8260ff166001036100855761006a826100e1565b8260ff166002036100995761006a82610162565b604051635acdd5c160e01b815260ff8416600482015260240160405180910390fd5b92915050565b5f6100cd6002836101bb565b156100d95760026100bb565b600192915050565b5f806100ee6006846101bb565b6100f99060016101da565b90505f61010b6006600886901c6101bb565b6101169060016101da565b90508082111561012a575060019392505050565b8181111561013c575060029392505050565b61014b6002601086901c6101bb565b1561015757600261015a565b60015b949350505050565b5f8061016f6064846101bb565b61017a9060016101da565b90505f61010b6064600886901c6101bb565b5f5f6040838503121561019d575f5ffd5b823560ff811681146101ad575f5ffd5b946020939093013593505050565b5f826101d557634e487b7160e01b5f52601260045260245ffd5b500690565b808201808211156100bb57634e487b7160e01b5f52601160045260245ffdfea264697066735822122038a6f85a951c2dffde004615238d1bb5ec6d1520a9ecc716eae5e86357e80de364736f6c634300081c0033",
  "deployedBytecode": "0x608060405234801561000f575f5ffd5b5060043610610029575f3560e01c80632c76ae6b1461002d575b5f5ffd5b61004061003b36600461018c565b610056565b60405160ff909116815260200160405180910390f35b5f8260ff165f036100715761006a826100c1565b90506100bb565b8260ff166001036100855761006a826100e1565b8260ff166002036100995761006a82610162565b604051635acdd5c160e01b815260ff8416600482015260240160405180910390fd5b92915050565b5f6100cd6002836101bb565b156100d95760026100bb565b600192915050565b5f806100ee6006846101bb565b6100f99060016101da565b90505f61010b6006600886901c6101bb565b6101169060016101da565b90508082111561012a575060019392505050565b8181111561013c575060029392505050565b61014b6002601086901c6101bb565b1561015757600261015a565b60015b949350505050565b5f8061016f6064846101bb565b61017a9060016101da565b90505f61010b6064600886901c6101bb565b5f5f6040838503121561019d575f5ffd5b823560ff811681146101ad575f5ffd5b946020939093013593505050565b5f826101d557634e487b7160e01b5f52601260045260245ffd5b500690565b808201808211156100bb57634e487b7160e01b5f52601160045260245ffdfea264697066735822122038a6f85a951c2dffde004615238d1bb5ec6d1520a9ecc716eae5e86357e80de364736f6c634300081c0033",
  "linkReferences": {},
  "deployedLinkReferences": {},
  "immutableReferences": {},
  "inputSourceName": "project/contracts/GameResolver.sol",
  "devdoc": {
    "author": "CryptoDuels",
    "details": "All functions are pure. No storage, no gas for SSTORE.      Deploy new GameResolver and call vault.setGameResolver() to add games.      Bit allocation per game (non-overlapping ranges from uint256 seed):        - Player 1 value: bits 0-7   (seed % N)        - Player 2 value: bits 8-15  ((seed >> 8) % N)        - Tiebreaker:     bit 16     ((seed >> 16) % 2)      Modulo bias analysis for uint256 seed:        - seed % 2:   zero bias (2 divides 2^256 exactly)        - seed % 6:   bias ~ 6/2^256 ~ 5.2e-77 (negligible)        - seed % 100: bias ~ 100/2^256 ~ 8.6e-76 (negligible)",
    "errors": {
      "InvalidGameType(uint8)": [
        {
          "details": "Thrown when an unsupported game type is passed."
        }
      ]
    },
    "kind": "dev",
    "methods": {
      "resolve(uint8,uint256)": {
        "params": {
          "gameType": "The game identifier (0=CoinFlip, 1=Dice, 2=HigherLower).",
          "seed": "The VRF random seed (uint256, uniform over 2^256)."
        },
        "returns": {
          "winner": "1 if player1 wins, 2 if player2 wins. NEVER returns 0."
        }
      }
    },
    "title": "GameResolver",
    "version": 1
  },
  "evm": {
    "bytecode": {
      "functionDebugData": {},
      "generatedSources": [],
      "linkReferences": {},
      "object": "6080604052348015600e575f5ffd5b5061022f8061001c5f395ff3fe608060405234801561000f575f5ffd5b5060043610610029575f3560e01c80632c76ae6b1461002d575b5f5ffd5b61004061003b36600461018c565b610056565b60405160ff909116815260200160405180910390f35b5f8260ff165f036100715761006a826100c1565b90506100bb565b8260ff166001036100855761006a826100e1565b8260ff166002036100995761006a82610162565b604051635acdd5c160e01b815260ff8416600482015260240160405180910390fd5b92915050565b5f6100cd6002836101bb565b156100d95760026100bb565b600192915050565b5f806100ee6006846101bb565b6100f99060016101da565b90505f61010b6006600886901c6101bb565b6101169060016101da565b90508082111561012a575060019392505050565b8181111561013c575060029392505050565b61014b6002601086901c6101bb565b1561015757600261015a565b60015b949350505050565b5f8061016f6064846101bb565b61017a9060016101da565b90505f61010b6064600886901c6101bb565b5f5f6040838503121561019d575f5ffd5b823560ff811681146101ad575f5ffd5b946020939093013593505050565b5f826101d557634e487b7160e01b5f52601260045260245ffd5b500690565b808201808211156100bb57634e487b7160e01b5f52601160045260245ffdfea264697066735822122038a6f85a951c2dffde004615238d1bb5ec6d1520a9ecc716eae5e86357e80de364736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH1 0xE JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x22F DUP1 PUSH2 0x1C PUSH0 CODECOPY PUSH0 RETURN INVALID PUSH1 0x80 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH2 0xF JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x4 CALLDATASIZE LT PUSH2 0x29 JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0x2C76AE6B EQ PUSH2 0x2D JUMPI JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x40 PUSH2 0x3B CALLDATASIZE PUSH1 0x4 PUSH2 0x18C JUMP JUMPDEST PUSH2 0x56 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0xFF SWAP1 SWAP2 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST PUSH0 DUP3 PUSH1 0xFF AND PUSH0 SUB PUSH2 0x71 JUMPI PUSH2 0x6A DUP3 PUSH2 0xC1 JUMP JUMPDEST SWAP1 POP PUSH2 0xBB JUMP JUMPDEST DUP3 PUSH1 0xFF AND PUSH1 0x1 SUB PUSH2 0x85 JUMPI PUSH2 0x6A DUP3 PUSH2 0xE1 JUMP JUMPDEST DUP3 PUSH1 0xFF AND PUSH1 0x2 SUB PUSH2 0x99 JUMPI PUSH2 0x6A DUP3 PUSH2 0x162 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH4 0x5ACDD5C1 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0xFF DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 PUSH2 0xCD PUSH1 0x2 DUP4 PUSH2 0x1BB JUMP JUMPDEST ISZERO PUSH2 0xD9 JUMPI PUSH1 0x2 PUSH2 0xBB JUMP JUMPDEST PUSH1 0x1 SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 DUP1 PUSH2 0xEE PUSH1 0x6 DUP5 PUSH2 0x1BB JUMP JUMPDEST PUSH2 0xF9 SWAP1 PUSH1 0x1 PUSH2 0x1DA JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x10B PUSH1 0x6 PUSH1 0x8 DUP7 SWAP1 SHR PUSH2 0x1BB JUMP JUMPDEST PUSH2 0x116 SWAP1 PUSH1 0x1 PUSH2 0x1DA JUMP JUMPDEST SWAP1 POP DUP1 DUP3 GT ISZERO PUSH2 0x12A JUMPI POP PUSH1 0x1 SWAP4 SWAP3 POP POP POP JUMP JUMPDEST DUP2 DUP2 GT ISZERO PUSH2 0x13C JUMPI POP PUSH1 0x2 SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH2 0x14B PUSH1 0x2 PUSH1 0x10 DUP7 SWAP1 SHR PUSH2 0x1BB JUMP JUMPDEST ISZERO PUSH2 0x157 JUMPI PUSH1 0x2 PUSH2 0x15A JUMP JUMPDEST PUSH1 0x1 JUMPDEST SWAP5 SWAP4 POP POP POP POP JUMP JUMPDEST PUSH0 DUP1 PUSH2 0x16F PUSH1 0x64 DUP5 PUSH2 0x1BB JUMP JUMPDEST PUSH2 0x17A SWAP1 PUSH1 0x1 PUSH2 0x1DA JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x10B PUSH1 0x64 PUSH1 0x8 DUP7 SWAP1 SHR PUSH2 0x1BB JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x19D JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP3 CALLDATALOAD PUSH1 0xFF DUP2 AND DUP2 EQ PUSH2 0x1AD JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP5 PUSH1 0x20 SWAP4 SWAP1 SWAP4 ADD CALLDATALOAD SWAP4 POP POP POP JUMP JUMPDEST PUSH0 DUP3 PUSH2 0x1D5 JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x12 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST POP MOD SWAP1 JUMP JUMPDEST DUP1 DUP3 ADD DUP1 DUP3 GT ISZERO PUSH2 0xBB JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x11 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 CODESIZE 0xA6 0xF8 GAS SWAP6 SHR 0x2D SELFDESTRUCT 0xDE STOP CHAINID ISZERO 0x23 DUP14 SHL 0xB5 0xEC PUSH14 0x1520A9ECC716EAE5E86357E80DE3 PUSH5 0x736F6C6343 STOP ADDMOD SHR STOP CALLER ",
      "sourceMap": "907:2092:30:-:0;;;;;;;;;;;;;;;;;;;"
    },
    "deployedBytecode": {
      "functionDebugData": {
        "@_resolveCoinFlip_5382": {
          "entryPoint": 193,
          "id": 5382,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@_resolveDice_5436": {
          "entryPoint": 225,
          "id": 5436,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@_resolveHigherLower_5490": {
          "entryPoint": 354,
          "id": 5490,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@resolve_5364": {
          "entryPoint": 86,
          "id": 5364,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_uint8t_uint256": {
          "entryPoint": 396,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 2
        },
        "abi_encode_tuple_t_uint8__to_t_uint8__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "checked_add_t_uint256": {
          "entryPoint": 474,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "mod_t_uint256": {
          "entryPoint": 443,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        }
      },
      "generatedSources": [
        {
          "ast": {
            "nativeSrc": "0:983:37",
            "nodeType": "YulBlock",
            "src": "0:983:37",
            "statements": [
              {
                "nativeSrc": "6:3:37",
                "nodeType": "YulBlock",
                "src": "6:3:37",
                "statements": []
              },
              {
                "body": {
                  "nativeSrc": "99:252:37",
                  "nodeType": "YulBlock",
                  "src": "99:252:37",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "145:16:37",
                        "nodeType": "YulBlock",
                        "src": "145:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "154:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "154:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "157:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "157:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "147:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "147:6:37"
                              },
                              "nativeSrc": "147:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "147:12:37"
                            },
                            "nativeSrc": "147:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "147:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "120:7:37",
                                "nodeType": "YulIdentifier",
                                "src": "120:7:37"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "129:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "129:9:37"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "116:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "116:3:37"
                            },
                            "nativeSrc": "116:23:37",
                            "nodeType": "YulFunctionCall",
                            "src": "116:23:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "141:2:37",
                            "nodeType": "YulLiteral",
                            "src": "141:2:37",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "112:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "112:3:37"
                        },
                        "nativeSrc": "112:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "112:32:37"
                      },
                      "nativeSrc": "109:52:37",
                      "nodeType": "YulIf",
                      "src": "109:52:37"
                    },
                    {
                      "nativeSrc": "170:36:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "170:36:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "196:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "196:9:37"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "183:12:37",
                          "nodeType": "YulIdentifier",
                          "src": "183:12:37"
                        },
                        "nativeSrc": "183:23:37",
                        "nodeType": "YulFunctionCall",
                        "src": "183:23:37"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "174:5:37",
                          "nodeType": "YulTypedName",
                          "src": "174:5:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "254:16:37",
                        "nodeType": "YulBlock",
                        "src": "254:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "263:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "263:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "266:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "266:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "256:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "256:6:37"
                              },
                              "nativeSrc": "256:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "256:12:37"
                            },
                            "nativeSrc": "256:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "256:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "228:5:37",
                                "nodeType": "YulIdentifier",
                                "src": "228:5:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "239:5:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "239:5:37"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "246:4:37",
                                    "nodeType": "YulLiteral",
                                    "src": "246:4:37",
                                    "type": "",
                                    "value": "0xff"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "235:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "235:3:37"
                                },
                                "nativeSrc": "235:16:37",
                                "nodeType": "YulFunctionCall",
                                "src": "235:16:37"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "225:2:37",
                              "nodeType": "YulIdentifier",
                              "src": "225:2:37"
                            },
                            "nativeSrc": "225:27:37",
                            "nodeType": "YulFunctionCall",
                            "src": "225:27:37"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "218:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "218:6:37"
                        },
                        "nativeSrc": "218:35:37",
                        "nodeType": "YulFunctionCall",
                        "src": "218:35:37"
                      },
                      "nativeSrc": "215:55:37",
                      "nodeType": "YulIf",
                      "src": "215:55:37"
                    },
                    {
                      "nativeSrc": "279:15:37",
                      "nodeType": "YulAssignment",
                      "src": "279:15:37",
                      "value": {
                        "name": "value",
                        "nativeSrc": "289:5:37",
                        "nodeType": "YulIdentifier",
                        "src": "289:5:37"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "279:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "279:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "303:42:37",
                      "nodeType": "YulAssignment",
                      "src": "303:42:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "330:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "330:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "341:2:37",
                                "nodeType": "YulLiteral",
                                "src": "341:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "326:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "326:3:37"
                            },
                            "nativeSrc": "326:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "326:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "313:12:37",
                          "nodeType": "YulIdentifier",
                          "src": "313:12:37"
                        },
                        "nativeSrc": "313:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "313:32:37"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "303:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "303:6:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_uint8t_uint256",
                "nativeSrc": "14:337:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "57:9:37",
                    "nodeType": "YulTypedName",
                    "src": "57:9:37",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "68:7:37",
                    "nodeType": "YulTypedName",
                    "src": "68:7:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "80:6:37",
                    "nodeType": "YulTypedName",
                    "src": "80:6:37",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "88:6:37",
                    "nodeType": "YulTypedName",
                    "src": "88:6:37",
                    "type": ""
                  }
                ],
                "src": "14:337:37"
              },
              {
                "body": {
                  "nativeSrc": "453:87:37",
                  "nodeType": "YulBlock",
                  "src": "453:87:37",
                  "statements": [
                    {
                      "nativeSrc": "463:26:37",
                      "nodeType": "YulAssignment",
                      "src": "463:26:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "475:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "475:9:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "486:2:37",
                            "nodeType": "YulLiteral",
                            "src": "486:2:37",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "471:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "471:3:37"
                        },
                        "nativeSrc": "471:18:37",
                        "nodeType": "YulFunctionCall",
                        "src": "471:18:37"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "463:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "463:4:37"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "505:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "505:9:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "520:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "520:6:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "528:4:37",
                                "nodeType": "YulLiteral",
                                "src": "528:4:37",
                                "type": "",
                                "value": "0xff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "516:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "516:3:37"
                            },
                            "nativeSrc": "516:17:37",
                            "nodeType": "YulFunctionCall",
                            "src": "516:17:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "498:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "498:6:37"
                        },
                        "nativeSrc": "498:36:37",
                        "nodeType": "YulFunctionCall",
                        "src": "498:36:37"
                      },
                      "nativeSrc": "498:36:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "498:36:37"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint8__to_t_uint8__fromStack_reversed",
                "nativeSrc": "356:184:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "422:9:37",
                    "nodeType": "YulTypedName",
                    "src": "422:9:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "433:6:37",
                    "nodeType": "YulTypedName",
                    "src": "433:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "444:4:37",
                    "nodeType": "YulTypedName",
                    "src": "444:4:37",
                    "type": ""
                  }
                ],
                "src": "356:184:37"
              },
              {
                "body": {
                  "nativeSrc": "583:171:37",
                  "nodeType": "YulBlock",
                  "src": "583:171:37",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "614:111:37",
                        "nodeType": "YulBlock",
                        "src": "614:111:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "635:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "635:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "arguments": [
                                    {
                                      "kind": "number",
                                      "nativeSrc": "642:3:37",
                                      "nodeType": "YulLiteral",
                                      "src": "642:3:37",
                                      "type": "",
                                      "value": "224"
                                    },
                                    {
                                      "kind": "number",
                                      "nativeSrc": "647:10:37",
                                      "nodeType": "YulLiteral",
                                      "src": "647:10:37",
                                      "type": "",
                                      "value": "0x4e487b71"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "shl",
                                    "nativeSrc": "638:3:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "638:3:37"
                                  },
                                  "nativeSrc": "638:20:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "638:20:37"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "628:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "628:6:37"
                              },
                              "nativeSrc": "628:31:37",
                              "nodeType": "YulFunctionCall",
                              "src": "628:31:37"
                            },
                            "nativeSrc": "628:31:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "628:31:37"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "679:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "679:1:37",
                                  "type": "",
                                  "value": "4"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "682:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "682:4:37",
                                  "type": "",
                                  "value": "0x12"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "672:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "672:6:37"
                              },
                              "nativeSrc": "672:15:37",
                              "nodeType": "YulFunctionCall",
                              "src": "672:15:37"
                            },
                            "nativeSrc": "672:15:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "672:15:37"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "707:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "707:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "710:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "710:4:37",
                                  "type": "",
                                  "value": "0x24"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "700:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "700:6:37"
                              },
                              "nativeSrc": "700:15:37",
                              "nodeType": "YulFunctionCall",
                              "src": "700:15:37"
                            },
                            "nativeSrc": "700:15:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "700:15:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "y",
                            "nativeSrc": "603:1:37",
                            "nodeType": "YulIdentifier",
                            "src": "603:1:37"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "596:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "596:6:37"
                        },
                        "nativeSrc": "596:9:37",
                        "nodeType": "YulFunctionCall",
                        "src": "596:9:37"
                      },
                      "nativeSrc": "593:132:37",
                      "nodeType": "YulIf",
                      "src": "593:132:37"
                    },
                    {
                      "nativeSrc": "734:14:37",
                      "nodeType": "YulAssignment",
                      "src": "734:14:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "743:1:37",
                            "nodeType": "YulIdentifier",
                            "src": "743:1:37"
                          },
                          {
                            "name": "y",
                            "nativeSrc": "746:1:37",
                            "nodeType": "YulIdentifier",
                            "src": "746:1:37"
                          }
                        ],
                        "functionName": {
                          "name": "mod",
                          "nativeSrc": "739:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "739:3:37"
                        },
                        "nativeSrc": "739:9:37",
                        "nodeType": "YulFunctionCall",
                        "src": "739:9:37"
                      },
                      "variableNames": [
                        {
                          "name": "r",
                          "nativeSrc": "734:1:37",
                          "nodeType": "YulIdentifier",
                          "src": "734:1:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "mod_t_uint256",
                "nativeSrc": "545:209:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "x",
                    "nativeSrc": "568:1:37",
                    "nodeType": "YulTypedName",
                    "src": "568:1:37",
                    "type": ""
                  },
                  {
                    "name": "y",
                    "nativeSrc": "571:1:37",
                    "nodeType": "YulTypedName",
                    "src": "571:1:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "r",
                    "nativeSrc": "577:1:37",
                    "nodeType": "YulTypedName",
                    "src": "577:1:37",
                    "type": ""
                  }
                ],
                "src": "545:209:37"
              },
              {
                "body": {
                  "nativeSrc": "807:174:37",
                  "nodeType": "YulBlock",
                  "src": "807:174:37",
                  "statements": [
                    {
                      "nativeSrc": "817:16:37",
                      "nodeType": "YulAssignment",
                      "src": "817:16:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "828:1:37",
                            "nodeType": "YulIdentifier",
                            "src": "828:1:37"
                          },
                          {
                            "name": "y",
                            "nativeSrc": "831:1:37",
                            "nodeType": "YulIdentifier",
                            "src": "831:1:37"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "824:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "824:3:37"
                        },
                        "nativeSrc": "824:9:37",
                        "nodeType": "YulFunctionCall",
                        "src": "824:9:37"
                      },
                      "variableNames": [
                        {
                          "name": "sum",
                          "nativeSrc": "817:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "817:3:37"
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "864:111:37",
                        "nodeType": "YulBlock",
                        "src": "864:111:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "885:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "885:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "arguments": [
                                    {
                                      "kind": "number",
                                      "nativeSrc": "892:3:37",
                                      "nodeType": "YulLiteral",
                                      "src": "892:3:37",
                                      "type": "",
                                      "value": "224"
                                    },
                                    {
                                      "kind": "number",
                                      "nativeSrc": "897:10:37",
                                      "nodeType": "YulLiteral",
                                      "src": "897:10:37",
                                      "type": "",
                                      "value": "0x4e487b71"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "shl",
                                    "nativeSrc": "888:3:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "888:3:37"
                                  },
                                  "nativeSrc": "888:20:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "888:20:37"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "878:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "878:6:37"
                              },
                              "nativeSrc": "878:31:37",
                              "nodeType": "YulFunctionCall",
                              "src": "878:31:37"
                            },
                            "nativeSrc": "878:31:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "878:31:37"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "929:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "929:1:37",
                                  "type": "",
                                  "value": "4"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "932:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "932:4:37",
                                  "type": "",
                                  "value": "0x11"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "922:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "922:6:37"
                              },
                              "nativeSrc": "922:15:37",
                              "nodeType": "YulFunctionCall",
                              "src": "922:15:37"
                            },
                            "nativeSrc": "922:15:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "922:15:37"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "957:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "957:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "960:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "960:4:37",
                                  "type": "",
                                  "value": "0x24"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "950:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "950:6:37"
                              },
                              "nativeSrc": "950:15:37",
                              "nodeType": "YulFunctionCall",
                              "src": "950:15:37"
                            },
                            "nativeSrc": "950:15:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "950:15:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "848:1:37",
                            "nodeType": "YulIdentifier",
                            "src": "848:1:37"
                          },
                          {
                            "name": "sum",
                            "nativeSrc": "851:3:37",
                            "nodeType": "YulIdentifier",
                            "src": "851:3:37"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "845:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "845:2:37"
                        },
                        "nativeSrc": "845:10:37",
                        "nodeType": "YulFunctionCall",
                        "src": "845:10:37"
                      },
                      "nativeSrc": "842:133:37",
                      "nodeType": "YulIf",
                      "src": "842:133:37"
                    }
                  ]
                },
                "name": "checked_add_t_uint256",
                "nativeSrc": "759:222:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "x",
                    "nativeSrc": "790:1:37",
                    "nodeType": "YulTypedName",
                    "src": "790:1:37",
                    "type": ""
                  },
                  {
                    "name": "y",
                    "nativeSrc": "793:1:37",
                    "nodeType": "YulTypedName",
                    "src": "793:1:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "sum",
                    "nativeSrc": "799:3:37",
                    "nodeType": "YulTypedName",
                    "src": "799:3:37",
                    "type": ""
                  }
                ],
                "src": "759:222:37"
              }
            ]
          },
          "contents": "{\n    { }\n    function abi_decode_tuple_t_uint8t_uint256(headStart, dataEnd) -> value0, value1\n    {\n        if slt(sub(dataEnd, headStart), 64) { revert(0, 0) }\n        let value := calldataload(headStart)\n        if iszero(eq(value, and(value, 0xff))) { revert(0, 0) }\n        value0 := value\n        value1 := calldataload(add(headStart, 32))\n    }\n    function abi_encode_tuple_t_uint8__to_t_uint8__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, 0xff))\n    }\n    function mod_t_uint256(x, y) -> r\n    {\n        if iszero(y)\n        {\n            mstore(0, shl(224, 0x4e487b71))\n            mstore(4, 0x12)\n            revert(0, 0x24)\n        }\n        r := mod(x, y)\n    }\n    function checked_add_t_uint256(x, y) -> sum\n    {\n        sum := add(x, y)\n        if gt(x, sum)\n        {\n            mstore(0, shl(224, 0x4e487b71))\n            mstore(4, 0x11)\n            revert(0, 0x24)\n        }\n    }\n}",
          "id": 37,
          "language": "Yul",
          "name": "#utility.yul"
        }
      ],
      "immutableReferences": {},
      "linkReferences": {},
      "object": "608060405234801561000f575f5ffd5b5060043610610029575f3560e01c80632c76ae6b1461002d575b5f5ffd5b61004061003b36600461018c565b610056565b60405160ff909116815260200160405180910390f35b5f8260ff165f036100715761006a826100c1565b90506100bb565b8260ff166001036100855761006a826100e1565b8260ff166002036100995761006a82610162565b604051635acdd5c160e01b815260ff8416600482015260240160405180910390fd5b92915050565b5f6100cd6002836101bb565b156100d95760026100bb565b600192915050565b5f806100ee6006846101bb565b6100f99060016101da565b90505f61010b6006600886901c6101bb565b6101169060016101da565b90508082111561012a575060019392505050565b8181111561013c575060029392505050565b61014b6002601086901c6101bb565b1561015757600261015a565b60015b949350505050565b5f8061016f6064846101bb565b61017a9060016101da565b90505f61010b6064600886901c6101bb565b5f5f6040838503121561019d575f5ffd5b823560ff811681146101ad575f5ffd5b946020939093013593505050565b5f826101d557634e487b7160e01b5f52601260045260245ffd5b500690565b808201808211156100bb57634e487b7160e01b5f52601160045260245ffdfea264697066735822122038a6f85a951c2dffde004615238d1bb5ec6d1520a9ecc716eae5e86357e80de364736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH2 0xF JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x4 CALLDATASIZE LT PUSH2 0x29 JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0x2C76AE6B EQ PUSH2 0x2D JUMPI JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x40 PUSH2 0x3B CALLDATASIZE PUSH1 0x4 PUSH2 0x18C JUMP JUMPDEST PUSH2 0x56 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0xFF SWAP1 SWAP2 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST PUSH0 DUP3 PUSH1 0xFF AND PUSH0 SUB PUSH2 0x71 JUMPI PUSH2 0x6A DUP3 PUSH2 0xC1 JUMP JUMPDEST SWAP1 POP PUSH2 0xBB JUMP JUMPDEST DUP3 PUSH1 0xFF AND PUSH1 0x1 SUB PUSH2 0x85 JUMPI PUSH2 0x6A DUP3 PUSH2 0xE1 JUMP JUMPDEST DUP3 PUSH1 0xFF AND PUSH1 0x2 SUB PUSH2 0x99 JUMPI PUSH2 0x6A DUP3 PUSH2 0x162 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH4 0x5ACDD5C1 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0xFF DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 PUSH2 0xCD PUSH1 0x2 DUP4 PUSH2 0x1BB JUMP JUMPDEST ISZERO PUSH2 0xD9 JUMPI PUSH1 0x2 PUSH2 0xBB JUMP JUMPDEST PUSH1 0x1 SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 DUP1 PUSH2 0xEE PUSH1 0x6 DUP5 PUSH2 0x1BB JUMP JUMPDEST PUSH2 0xF9 SWAP1 PUSH1 0x1 PUSH2 0x1DA JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x10B PUSH1 0x6 PUSH1 0x8 DUP7 SWAP1 SHR PUSH2 0x1BB JUMP JUMPDEST PUSH2 0x116 SWAP1 PUSH1 0x1 PUSH2 0x1DA JUMP JUMPDEST SWAP1 POP DUP1 DUP3 GT ISZERO PUSH2 0x12A JUMPI POP PUSH1 0x1 SWAP4 SWAP3 POP POP POP JUMP JUMPDEST DUP2 DUP2 GT ISZERO PUSH2 0x13C JUMPI POP PUSH1 0x2 SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH2 0x14B PUSH1 0x2 PUSH1 0x10 DUP7 SWAP1 SHR PUSH2 0x1BB JUMP JUMPDEST ISZERO PUSH2 0x157 JUMPI PUSH1 0x2 PUSH2 0x15A JUMP JUMPDEST PUSH1 0x1 JUMPDEST SWAP5 SWAP4 POP POP POP POP JUMP JUMPDEST PUSH0 DUP1 PUSH2 0x16F PUSH1 0x64 DUP5 PUSH2 0x1BB JUMP JUMPDEST PUSH2 0x17A SWAP1 PUSH1 0x1 PUSH2 0x1DA JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x10B PUSH1 0x64 PUSH1 0x8 DUP7 SWAP1 SHR PUSH2 0x1BB JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x19D JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP3 CALLDATALOAD PUSH1 0xFF DUP2 AND DUP2 EQ PUSH2 0x1AD JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP5 PUSH1 0x20 SWAP4 SWAP1 SWAP4 ADD CALLDATALOAD SWAP4 POP POP POP JUMP JUMPDEST PUSH0 DUP3 PUSH2 0x1D5 JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x12 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST POP MOD SWAP1 JUMP JUMPDEST DUP1 DUP3 ADD DUP1 DUP3 GT ISZERO PUSH2 0xBB JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x11 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 CODESIZE 0xA6 0xF8 GAS SWAP6 SHR 0x2D SELFDESTRUCT 0xDE STOP CHAINID ISZERO 0x23 DUP14 SHL 0xB5 0xEC PUSH14 0x1520A9ECC716EAE5E86357E80DE3 PUSH5 0x736F6C6343 STOP ADDMOD SHR STOP CALLER ",
      "sourceMap": "907:2092:30:-:0;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;1096:412;;;;;;:::i;:::-;;:::i;:::-;;;528:4:37;516:17;;;498:36;;486:2;471:18;1096:412:30;;;;;;;;1175:12;1204:8;:13;;1216:1;1204:13;1200:301;;1241:22;1258:4;1241:16;:22::i;:::-;1234:29;;;;1200:301;1285:8;:13;;1297:1;1285:13;1281:220;;1322:18;1335:4;1322:12;:18::i;1281:220::-;1362:8;:13;;1374:1;1362:13;1358:143;;1399:25;1419:4;1399:19;:25::i;1358:143::-;1464:25;;-1:-1:-1;;;1464:25:30;;528:4:37;516:17;;1464:25:30;;;498:36:37;471:18;;1464:25:30;;;;;;;1358:143;1096:412;;;;:::o;1823:117::-;1886:5;1911:8;1918:1;1911:4;:8;:::i;:::-;:13;:21;;1931:1;1911:21;;;1927:1;1904:28;1823:117;-1:-1:-1;;1823:117:30:o;2159:296::-;2218:5;;2250:8;2257:1;2250:4;:8;:::i;:::-;2249:14;;2262:1;2249:14;:::i;:::-;2236:27;-1:-1:-1;2274:10:30;2288:15;2302:1;2297;2289:9;;;2288:15;:::i;:::-;2287:21;;2307:1;2287:21;:::i;:::-;2274:34;;2328:2;2323;:7;2319:21;;;-1:-1:-1;2339:1:30;;2159:296;-1:-1:-1;;;2159:296:30:o;2319:21::-;2360:2;2355;:7;2351:21;;;-1:-1:-1;2371:1:30;;2159:296;-1:-1:-1;;;2159:296:30:o;2351:21::-;2418:16;2433:1;2427:2;2419:10;;;2418:16;:::i;:::-;:21;:29;;2446:1;2418:29;;;2442:1;2418:29;2411:36;2159:296;-1:-1:-1;;;;2159:296:30:o;2689:307::-;2755:5;;2787:10;2794:3;2787:4;:10;:::i;:::-;2786:16;;2801:1;2786:16;:::i;:::-;2773:29;-1:-1:-1;2813:10:30;2827:17;2841:3;2836:1;2828:9;;;2827:17;:::i;14:337:37:-;80:6;88;141:2;129:9;120:7;116:23;112:32;109:52;;;157:1;154;147:12;109:52;196:9;183:23;246:4;239:5;235:16;228:5;225:27;215:55;;266:1;263;256:12;215:55;289:5;341:2;326:18;;;;313:32;;-1:-1:-1;;;14:337:37:o;545:209::-;577:1;603;593:132;;647:10;642:3;638:20;635:1;628:31;682:4;679:1;672:15;710:4;707:1;700:15;593:132;-1:-1:-1;739:9:37;;545:209::o;759:222::-;824:9;;;845:10;;;842:133;;;897:10;892:3;888:20;885:1;878:31;932:4;929:1;922:15;960:4;957:1;950:15"
    },
    "gasEstimates": {
      "creation": {
        "codeDepositCost": "111800",
        "executionCost": "157",
        "totalCost": "111957"
      },
      "external": {
        "resolve(uint8,uint256)": "infinite"
      },
      "internal": {
        "_resolveCoinFlip(uint256)": "111",
        "_resolveDice(uint256)": "infinite",
        "_resolveHigherLower(uint256)": "infinite"
      }
    },
    "methodIdentifiers": {
      "resolve(uint8,uint256)": "2c76ae6b"
    }
  },
  "metadata": "{\"compiler\":{\"version\":\"0.8.28+commit.7893614a\"},\"language\":\"Solidity\",\"output\":{\"abi\":[{\"inputs\":[{\"internalType\":\"uint8\",\"name\":\"gameType\",\"type\":\"uint8\"}],\"name\":\"InvalidGameType\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"uint8\",\"name\":\"gameType\",\"type\":\"uint8\"},{\"internalType\":\"uint256\",\"name\":\"seed\",\"type\":\"uint256\"}],\"name\":\"resolve\",\"outputs\":[{\"internalType\":\"uint8\",\"name\":\"winner\",\"type\":\"uint8\"}],\"stateMutability\":\"pure\",\"type\":\"function\"}],\"devdoc\":{\"author\":\"CryptoDuels\",\"details\":\"All functions are pure. No storage, no gas for SSTORE.      Deploy new GameResolver and call vault.setGameResolver() to add games.      Bit allocation per game (non-overlapping ranges from uint256 seed):        - Player 1 value: bits 0-7   (seed % N)        - Player 2 value: bits 8-15  ((seed >> 8) % N)        - Tiebreaker:     bit 16     ((seed >> 16) % 2)      Modulo bias analysis for uint256 seed:        - seed % 2:   zero bias (2 divides 2^256 exactly)        - seed % 6:   bias ~ 6/2^256 ~ 5.2e-77 (negligible)        - seed % 100: bias ~ 100/2^256 ~ 8.6e-76 (negligible)\",\"errors\":{\"InvalidGameType(uint8)\":[{\"details\":\"Thrown when an unsupported game type is passed.\"}]},\"kind\":\"dev\",\"methods\":{\"resolve(uint8,uint256)\":{\"params\":{\"gameType\":\"The game identifier (0=CoinFlip, 1=Dice, 2=HigherLower).\",\"seed\":\"The VRF random seed (uint256, uniform over 2^256).\"},\"returns\":{\"winner\":\"1 if player1 wins, 2 if player2 wins. NEVER returns 0.\"}}},\"title\":\"GameResolver\",\"version\":1},\"userdoc\":{\"kind\":\"user\",\"methods\":{\"resolve(uint8,uint256)\":{\"notice\":\"Resolve a game given a type and VRF seed.\"}},\"notice\":\"Stateless game resolution \\u2014 maps a VRF seed to a winner for each game type.\",\"version\":1}},\"settings\":{\"compilationTarget\":{\"project/contracts/GameResolver.sol\":\"GameResolver\"},\"evmVersion\":\"cancun\",\"libraries\":{},\"metadata\":{\"bytecodeHash\":\"ipfs\",\"useLiteralContent\":true},\"optimizer\":{\"enabled\":true,\"runs\":200},\"remappings\":[\"npm/@openzeppelin/contracts-upgradeable@5.6.1/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\",\"project/:@openzeppelin/contracts-upgradeable/=npm/@openzeppelin/contracts-upgradeable@5.6.1/\",\"project/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\"]},\"sources\":{\"project/contracts/GameResolver.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\r\\npragma solidity 0.8.28;\\r\\n\\r\\nimport {IGameResolver} from \\\"./interfaces/IGameResolver.sol\\\";\\r\\n\\r\\n/**\\r\\n * @title GameResolver\\r\\n * @author CryptoDuels\\r\\n * @notice Stateless game resolution \\u2014 maps a VRF seed to a winner for each game type.\\r\\n * @dev All functions are pure. No storage, no gas for SSTORE.\\r\\n *      Deploy new GameResolver and call vault.setGameResolver() to add games.\\r\\n *\\r\\n *      Bit allocation per game (non-overlapping ranges from uint256 seed):\\r\\n *        - Player 1 value: bits 0-7   (seed % N)\\r\\n *        - Player 2 value: bits 8-15  ((seed >> 8) % N)\\r\\n *        - Tiebreaker:     bit 16     ((seed >> 16) % 2)\\r\\n *\\r\\n *      Modulo bias analysis for uint256 seed:\\r\\n *        - seed % 2:   zero bias (2 divides 2^256 exactly)\\r\\n *        - seed % 6:   bias ~ 6/2^256 ~ 5.2e-77 (negligible)\\r\\n *        - seed % 100: bias ~ 100/2^256 ~ 8.6e-76 (negligible)\\r\\n */\\r\\ncontract GameResolver is IGameResolver {\\r\\n    /// @dev Thrown when an unsupported game type is passed.\\r\\n    error InvalidGameType(uint8 gameType);\\r\\n\\r\\n    /// @inheritdoc IGameResolver\\r\\n    function resolve(uint8 gameType, uint256 seed) external pure override returns (uint8 winner) {\\r\\n        if (gameType == 0) {\\r\\n            return _resolveCoinFlip(seed);\\r\\n        } else if (gameType == 1) {\\r\\n            return _resolveDice(seed);\\r\\n        } else if (gameType == 2) {\\r\\n            return _resolveHigherLower(seed);\\r\\n        } else {\\r\\n            revert InvalidGameType(gameType);\\r\\n        }\\r\\n    }\\r\\n\\r\\n    // \\u2500\\u2500\\u2500 Game Implementations \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\r\\n\\r\\n    /**\\r\\n     * @notice Coin Flip: seed % 2 -> 0 = Player1, 1 = Player2.\\r\\n     * @dev Zero modulo bias. No tiebreaker needed.\\r\\n     */\\r\\n    function _resolveCoinFlip(uint256 seed) internal pure returns (uint8) {\\r\\n        return seed % 2 == 0 ? 1 : 2;\\r\\n    }\\r\\n\\r\\n    /**\\r\\n     * @notice Dice: each player rolls 1-6. Higher roll wins. Tiebreaker on equal.\\r\\n     * @dev P1 = (seed % 6) + 1, P2 = ((seed >> 8) % 6) + 1.\\r\\n     *      Tie resolved by (seed >> 16) % 2.\\r\\n     */\\r\\n    function _resolveDice(uint256 seed) internal pure returns (uint8) {\\r\\n        uint256 p1 = (seed % 6) + 1;\\r\\n        uint256 p2 = ((seed >> 8) % 6) + 1;\\r\\n        if (p1 > p2) return 1;\\r\\n        if (p2 > p1) return 2;\\r\\n        // Tie: use bit 16\\r\\n        return (seed >> 16) % 2 == 0 ? 1 : 2;\\r\\n    }\\r\\n\\r\\n    /**\\r\\n     * @notice Higher/Lower: each player draws 1-100. Higher value wins. Tiebreaker on equal.\\r\\n     * @dev P1 = (seed % 100) + 1, P2 = ((seed >> 8) % 100) + 1.\\r\\n     *      Tie resolved by (seed >> 16) % 2.\\r\\n     */\\r\\n    function _resolveHigherLower(uint256 seed) internal pure returns (uint8) {\\r\\n        uint256 p1 = (seed % 100) + 1;\\r\\n        uint256 p2 = ((seed >> 8) % 100) + 1;\\r\\n        if (p1 > p2) return 1;\\r\\n        if (p2 > p1) return 2;\\r\\n        // Tie: use bit 16\\r\\n        return (seed >> 16) % 2 == 0 ? 1 : 2;\\r\\n    }\\r\\n}\\r\\n\",\"keccak256\":\"0xc90b9e5541f518dbff4ef8f2447b0fcfe8c0f561c16ad7f104bfb8cedcf0fcd1\",\"license\":\"MIT\"},\"project/contracts/interfaces/IGameResolver.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\r\\npragma solidity 0.8.28;\\r\\n\\r\\n/**\\r\\n * @title IGameResolver\\r\\n * @notice Interface for the stateless game resolution contract.\\r\\n * @dev Each game type maps a VRF seed to a winner (1 = player1, 2 = player2).\\r\\n *      The resolver is pure \\u2014 no storage, no side effects.\\r\\n */\\r\\ninterface IGameResolver {\\r\\n    /**\\r\\n     * @notice Resolve a game given a type and VRF seed.\\r\\n     * @param gameType The game identifier (0=CoinFlip, 1=Dice, 2=HigherLower).\\r\\n     * @param seed The VRF random seed (uint256, uniform over 2^256).\\r\\n     * @return winner 1 if player1 wins, 2 if player2 wins. NEVER returns 0.\\r\\n     */\\r\\n    function resolve(uint8 gameType, uint256 seed) external pure returns (uint8 winner);\\r\\n}\\r\\n\",\"keccak256\":\"0x574cc8efaa0580559e59bcb1164dd9837b82b9bf5c9a80b3417c71ce3b6f0c32\",\"license\":\"MIT\"}},\"version\":1}",
  "storageLayout": {
    "storage": [],
    "types": null
  },
  "userdoc": {
    "kind": "user",
    "methods": {
      "resolve(uint8,uint256)": {
        "notice": "Resolve a game given a type and VRF seed."
      }
    },
    "notice": "Stateless game resolution — maps a VRF seed to a winner for each game type.",
    "version": 1
  }
});