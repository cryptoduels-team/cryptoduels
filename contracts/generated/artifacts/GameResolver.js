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
  "bytecode": "0x6080604052348015600e575f5ffd5b5061022f8061001c5f395ff3fe608060405234801561000f575f5ffd5b5060043610610029575f3560e01c80632c76ae6b1461002d575b5f5ffd5b61004061003b36600461018c565b610056565b60405160ff909116815260200160405180910390f35b5f8260ff165f036100715761006a826100c1565b90506100bb565b8260ff166001036100855761006a826100e1565b8260ff166002036100995761006a82610162565b604051635acdd5c160e01b815260ff8416600482015260240160405180910390fd5b92915050565b5f6100cd6002836101bb565b156100d95760026100bb565b600192915050565b5f806100ee6006846101bb565b6100f99060016101da565b90505f61010b6006600886901c6101bb565b6101169060016101da565b90508082111561012a575060019392505050565b8181111561013c575060029392505050565b61014b6002601086901c6101bb565b1561015757600261015a565b60015b949350505050565b5f8061016f6064846101bb565b61017a9060016101da565b90505f61010b6064600886901c6101bb565b5f5f6040838503121561019d575f5ffd5b823560ff811681146101ad575f5ffd5b946020939093013593505050565b5f826101d557634e487b7160e01b5f52601260045260245ffd5b500690565b808201808211156100bb57634e487b7160e01b5f52601160045260245ffdfea26469706673582212202e6c13f7fcfbda63fe5bdd9cc2337ec693506b420062ffcde7127e3bbc98b17664736f6c634300081c0033",
  "deployedBytecode": "0x608060405234801561000f575f5ffd5b5060043610610029575f3560e01c80632c76ae6b1461002d575b5f5ffd5b61004061003b36600461018c565b610056565b60405160ff909116815260200160405180910390f35b5f8260ff165f036100715761006a826100c1565b90506100bb565b8260ff166001036100855761006a826100e1565b8260ff166002036100995761006a82610162565b604051635acdd5c160e01b815260ff8416600482015260240160405180910390fd5b92915050565b5f6100cd6002836101bb565b156100d95760026100bb565b600192915050565b5f806100ee6006846101bb565b6100f99060016101da565b90505f61010b6006600886901c6101bb565b6101169060016101da565b90508082111561012a575060019392505050565b8181111561013c575060029392505050565b61014b6002601086901c6101bb565b1561015757600261015a565b60015b949350505050565b5f8061016f6064846101bb565b61017a9060016101da565b90505f61010b6064600886901c6101bb565b5f5f6040838503121561019d575f5ffd5b823560ff811681146101ad575f5ffd5b946020939093013593505050565b5f826101d557634e487b7160e01b5f52601260045260245ffd5b500690565b808201808211156100bb57634e487b7160e01b5f52601160045260245ffdfea26469706673582212202e6c13f7fcfbda63fe5bdd9cc2337ec693506b420062ffcde7127e3bbc98b17664736f6c634300081c0033",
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
      "object": "6080604052348015600e575f5ffd5b5061022f8061001c5f395ff3fe608060405234801561000f575f5ffd5b5060043610610029575f3560e01c80632c76ae6b1461002d575b5f5ffd5b61004061003b36600461018c565b610056565b60405160ff909116815260200160405180910390f35b5f8260ff165f036100715761006a826100c1565b90506100bb565b8260ff166001036100855761006a826100e1565b8260ff166002036100995761006a82610162565b604051635acdd5c160e01b815260ff8416600482015260240160405180910390fd5b92915050565b5f6100cd6002836101bb565b156100d95760026100bb565b600192915050565b5f806100ee6006846101bb565b6100f99060016101da565b90505f61010b6006600886901c6101bb565b6101169060016101da565b90508082111561012a575060019392505050565b8181111561013c575060029392505050565b61014b6002601086901c6101bb565b1561015757600261015a565b60015b949350505050565b5f8061016f6064846101bb565b61017a9060016101da565b90505f61010b6064600886901c6101bb565b5f5f6040838503121561019d575f5ffd5b823560ff811681146101ad575f5ffd5b946020939093013593505050565b5f826101d557634e487b7160e01b5f52601260045260245ffd5b500690565b808201808211156100bb57634e487b7160e01b5f52601160045260245ffdfea26469706673582212202e6c13f7fcfbda63fe5bdd9cc2337ec693506b420062ffcde7127e3bbc98b17664736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH1 0xE JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x22F DUP1 PUSH2 0x1C PUSH0 CODECOPY PUSH0 RETURN INVALID PUSH1 0x80 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH2 0xF JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x4 CALLDATASIZE LT PUSH2 0x29 JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0x2C76AE6B EQ PUSH2 0x2D JUMPI JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x40 PUSH2 0x3B CALLDATASIZE PUSH1 0x4 PUSH2 0x18C JUMP JUMPDEST PUSH2 0x56 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0xFF SWAP1 SWAP2 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST PUSH0 DUP3 PUSH1 0xFF AND PUSH0 SUB PUSH2 0x71 JUMPI PUSH2 0x6A DUP3 PUSH2 0xC1 JUMP JUMPDEST SWAP1 POP PUSH2 0xBB JUMP JUMPDEST DUP3 PUSH1 0xFF AND PUSH1 0x1 SUB PUSH2 0x85 JUMPI PUSH2 0x6A DUP3 PUSH2 0xE1 JUMP JUMPDEST DUP3 PUSH1 0xFF AND PUSH1 0x2 SUB PUSH2 0x99 JUMPI PUSH2 0x6A DUP3 PUSH2 0x162 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH4 0x5ACDD5C1 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0xFF DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 PUSH2 0xCD PUSH1 0x2 DUP4 PUSH2 0x1BB JUMP JUMPDEST ISZERO PUSH2 0xD9 JUMPI PUSH1 0x2 PUSH2 0xBB JUMP JUMPDEST PUSH1 0x1 SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 DUP1 PUSH2 0xEE PUSH1 0x6 DUP5 PUSH2 0x1BB JUMP JUMPDEST PUSH2 0xF9 SWAP1 PUSH1 0x1 PUSH2 0x1DA JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x10B PUSH1 0x6 PUSH1 0x8 DUP7 SWAP1 SHR PUSH2 0x1BB JUMP JUMPDEST PUSH2 0x116 SWAP1 PUSH1 0x1 PUSH2 0x1DA JUMP JUMPDEST SWAP1 POP DUP1 DUP3 GT ISZERO PUSH2 0x12A JUMPI POP PUSH1 0x1 SWAP4 SWAP3 POP POP POP JUMP JUMPDEST DUP2 DUP2 GT ISZERO PUSH2 0x13C JUMPI POP PUSH1 0x2 SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH2 0x14B PUSH1 0x2 PUSH1 0x10 DUP7 SWAP1 SHR PUSH2 0x1BB JUMP JUMPDEST ISZERO PUSH2 0x157 JUMPI PUSH1 0x2 PUSH2 0x15A JUMP JUMPDEST PUSH1 0x1 JUMPDEST SWAP5 SWAP4 POP POP POP POP JUMP JUMPDEST PUSH0 DUP1 PUSH2 0x16F PUSH1 0x64 DUP5 PUSH2 0x1BB JUMP JUMPDEST PUSH2 0x17A SWAP1 PUSH1 0x1 PUSH2 0x1DA JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x10B PUSH1 0x64 PUSH1 0x8 DUP7 SWAP1 SHR PUSH2 0x1BB JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x19D JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP3 CALLDATALOAD PUSH1 0xFF DUP2 AND DUP2 EQ PUSH2 0x1AD JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP5 PUSH1 0x20 SWAP4 SWAP1 SWAP4 ADD CALLDATALOAD SWAP4 POP POP POP JUMP JUMPDEST PUSH0 DUP3 PUSH2 0x1D5 JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x12 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST POP MOD SWAP1 JUMP JUMPDEST DUP1 DUP3 ADD DUP1 DUP3 GT ISZERO PUSH2 0xBB JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x11 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 0x2E PUSH13 0x13F7FCFBDA63FE5BDD9CC2337E 0xC6 SWAP4 POP PUSH12 0x420062FFCDE7127E3BBC98B1 PUSH23 0x64736F6C634300081C0033000000000000000000000000 ",
      "sourceMap": "885:2038:28:-:0;;;;;;;;;;;;;;;;;;;"
    },
    "deployedBytecode": {
      "functionDebugData": {
        "@_resolveCoinFlip_4839": {
          "entryPoint": 193,
          "id": 4839,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@_resolveDice_4893": {
          "entryPoint": 225,
          "id": 4893,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@_resolveHigherLower_4947": {
          "entryPoint": 354,
          "id": 4947,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@resolve_4821": {
          "entryPoint": 86,
          "id": 4821,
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
            "nativeSrc": "0:983:33",
            "nodeType": "YulBlock",
            "src": "0:983:33",
            "statements": [
              {
                "nativeSrc": "6:3:33",
                "nodeType": "YulBlock",
                "src": "6:3:33",
                "statements": []
              },
              {
                "body": {
                  "nativeSrc": "99:252:33",
                  "nodeType": "YulBlock",
                  "src": "99:252:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "145:16:33",
                        "nodeType": "YulBlock",
                        "src": "145:16:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "154:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "154:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "157:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "157:1:33",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "147:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "147:6:33"
                              },
                              "nativeSrc": "147:12:33",
                              "nodeType": "YulFunctionCall",
                              "src": "147:12:33"
                            },
                            "nativeSrc": "147:12:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "147:12:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "120:7:33",
                                "nodeType": "YulIdentifier",
                                "src": "120:7:33"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "129:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "129:9:33"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "116:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "116:3:33"
                            },
                            "nativeSrc": "116:23:33",
                            "nodeType": "YulFunctionCall",
                            "src": "116:23:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "141:2:33",
                            "nodeType": "YulLiteral",
                            "src": "141:2:33",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "112:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "112:3:33"
                        },
                        "nativeSrc": "112:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "112:32:33"
                      },
                      "nativeSrc": "109:52:33",
                      "nodeType": "YulIf",
                      "src": "109:52:33"
                    },
                    {
                      "nativeSrc": "170:36:33",
                      "nodeType": "YulVariableDeclaration",
                      "src": "170:36:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "196:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "196:9:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "183:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "183:12:33"
                        },
                        "nativeSrc": "183:23:33",
                        "nodeType": "YulFunctionCall",
                        "src": "183:23:33"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "174:5:33",
                          "nodeType": "YulTypedName",
                          "src": "174:5:33",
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
                                "nativeSrc": "228:5:33",
                                "nodeType": "YulIdentifier",
                                "src": "228:5:33"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "239:5:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "239:5:33"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "246:4:33",
                                    "nodeType": "YulLiteral",
                                    "src": "246:4:33",
                                    "type": "",
                                    "value": "0xff"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "235:3:33",
                                  "nodeType": "YulIdentifier",
                                  "src": "235:3:33"
                                },
                                "nativeSrc": "235:16:33",
                                "nodeType": "YulFunctionCall",
                                "src": "235:16:33"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "225:2:33",
                              "nodeType": "YulIdentifier",
                              "src": "225:2:33"
                            },
                            "nativeSrc": "225:27:33",
                            "nodeType": "YulFunctionCall",
                            "src": "225:27:33"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "218:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "218:6:33"
                        },
                        "nativeSrc": "218:35:33",
                        "nodeType": "YulFunctionCall",
                        "src": "218:35:33"
                      },
                      "nativeSrc": "215:55:33",
                      "nodeType": "YulIf",
                      "src": "215:55:33"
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
                    },
                    {
                      "nativeSrc": "303:42:33",
                      "nodeType": "YulAssignment",
                      "src": "303:42:33",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "330:9:33",
                                "nodeType": "YulIdentifier",
                                "src": "330:9:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "341:2:33",
                                "nodeType": "YulLiteral",
                                "src": "341:2:33",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "326:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "326:3:33"
                            },
                            "nativeSrc": "326:18:33",
                            "nodeType": "YulFunctionCall",
                            "src": "326:18:33"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "313:12:33",
                          "nodeType": "YulIdentifier",
                          "src": "313:12:33"
                        },
                        "nativeSrc": "313:32:33",
                        "nodeType": "YulFunctionCall",
                        "src": "313:32:33"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "303:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "303:6:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_uint8t_uint256",
                "nativeSrc": "14:337:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "57:9:33",
                    "nodeType": "YulTypedName",
                    "src": "57:9:33",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "68:7:33",
                    "nodeType": "YulTypedName",
                    "src": "68:7:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "80:6:33",
                    "nodeType": "YulTypedName",
                    "src": "80:6:33",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "88:6:33",
                    "nodeType": "YulTypedName",
                    "src": "88:6:33",
                    "type": ""
                  }
                ],
                "src": "14:337:33"
              },
              {
                "body": {
                  "nativeSrc": "453:87:33",
                  "nodeType": "YulBlock",
                  "src": "453:87:33",
                  "statements": [
                    {
                      "nativeSrc": "463:26:33",
                      "nodeType": "YulAssignment",
                      "src": "463:26:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "475:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "475:9:33"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "486:2:33",
                            "nodeType": "YulLiteral",
                            "src": "486:2:33",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "471:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "471:3:33"
                        },
                        "nativeSrc": "471:18:33",
                        "nodeType": "YulFunctionCall",
                        "src": "471:18:33"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "463:4:33",
                          "nodeType": "YulIdentifier",
                          "src": "463:4:33"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "505:9:33",
                            "nodeType": "YulIdentifier",
                            "src": "505:9:33"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "520:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "520:6:33"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "528:4:33",
                                "nodeType": "YulLiteral",
                                "src": "528:4:33",
                                "type": "",
                                "value": "0xff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "516:3:33",
                              "nodeType": "YulIdentifier",
                              "src": "516:3:33"
                            },
                            "nativeSrc": "516:17:33",
                            "nodeType": "YulFunctionCall",
                            "src": "516:17:33"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "498:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "498:6:33"
                        },
                        "nativeSrc": "498:36:33",
                        "nodeType": "YulFunctionCall",
                        "src": "498:36:33"
                      },
                      "nativeSrc": "498:36:33",
                      "nodeType": "YulExpressionStatement",
                      "src": "498:36:33"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint8__to_t_uint8__fromStack_reversed",
                "nativeSrc": "356:184:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "422:9:33",
                    "nodeType": "YulTypedName",
                    "src": "422:9:33",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "433:6:33",
                    "nodeType": "YulTypedName",
                    "src": "433:6:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "444:4:33",
                    "nodeType": "YulTypedName",
                    "src": "444:4:33",
                    "type": ""
                  }
                ],
                "src": "356:184:33"
              },
              {
                "body": {
                  "nativeSrc": "583:171:33",
                  "nodeType": "YulBlock",
                  "src": "583:171:33",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "614:111:33",
                        "nodeType": "YulBlock",
                        "src": "614:111:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "635:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "635:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "arguments": [
                                    {
                                      "kind": "number",
                                      "nativeSrc": "642:3:33",
                                      "nodeType": "YulLiteral",
                                      "src": "642:3:33",
                                      "type": "",
                                      "value": "224"
                                    },
                                    {
                                      "kind": "number",
                                      "nativeSrc": "647:10:33",
                                      "nodeType": "YulLiteral",
                                      "src": "647:10:33",
                                      "type": "",
                                      "value": "0x4e487b71"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "shl",
                                    "nativeSrc": "638:3:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "638:3:33"
                                  },
                                  "nativeSrc": "638:20:33",
                                  "nodeType": "YulFunctionCall",
                                  "src": "638:20:33"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "628:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "628:6:33"
                              },
                              "nativeSrc": "628:31:33",
                              "nodeType": "YulFunctionCall",
                              "src": "628:31:33"
                            },
                            "nativeSrc": "628:31:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "628:31:33"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "679:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "679:1:33",
                                  "type": "",
                                  "value": "4"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "682:4:33",
                                  "nodeType": "YulLiteral",
                                  "src": "682:4:33",
                                  "type": "",
                                  "value": "0x12"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "672:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "672:6:33"
                              },
                              "nativeSrc": "672:15:33",
                              "nodeType": "YulFunctionCall",
                              "src": "672:15:33"
                            },
                            "nativeSrc": "672:15:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "672:15:33"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "707:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "707:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "710:4:33",
                                  "nodeType": "YulLiteral",
                                  "src": "710:4:33",
                                  "type": "",
                                  "value": "0x24"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "700:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "700:6:33"
                              },
                              "nativeSrc": "700:15:33",
                              "nodeType": "YulFunctionCall",
                              "src": "700:15:33"
                            },
                            "nativeSrc": "700:15:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "700:15:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "y",
                            "nativeSrc": "603:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "603:1:33"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "596:6:33",
                          "nodeType": "YulIdentifier",
                          "src": "596:6:33"
                        },
                        "nativeSrc": "596:9:33",
                        "nodeType": "YulFunctionCall",
                        "src": "596:9:33"
                      },
                      "nativeSrc": "593:132:33",
                      "nodeType": "YulIf",
                      "src": "593:132:33"
                    },
                    {
                      "nativeSrc": "734:14:33",
                      "nodeType": "YulAssignment",
                      "src": "734:14:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "743:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "743:1:33"
                          },
                          {
                            "name": "y",
                            "nativeSrc": "746:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "746:1:33"
                          }
                        ],
                        "functionName": {
                          "name": "mod",
                          "nativeSrc": "739:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "739:3:33"
                        },
                        "nativeSrc": "739:9:33",
                        "nodeType": "YulFunctionCall",
                        "src": "739:9:33"
                      },
                      "variableNames": [
                        {
                          "name": "r",
                          "nativeSrc": "734:1:33",
                          "nodeType": "YulIdentifier",
                          "src": "734:1:33"
                        }
                      ]
                    }
                  ]
                },
                "name": "mod_t_uint256",
                "nativeSrc": "545:209:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "x",
                    "nativeSrc": "568:1:33",
                    "nodeType": "YulTypedName",
                    "src": "568:1:33",
                    "type": ""
                  },
                  {
                    "name": "y",
                    "nativeSrc": "571:1:33",
                    "nodeType": "YulTypedName",
                    "src": "571:1:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "r",
                    "nativeSrc": "577:1:33",
                    "nodeType": "YulTypedName",
                    "src": "577:1:33",
                    "type": ""
                  }
                ],
                "src": "545:209:33"
              },
              {
                "body": {
                  "nativeSrc": "807:174:33",
                  "nodeType": "YulBlock",
                  "src": "807:174:33",
                  "statements": [
                    {
                      "nativeSrc": "817:16:33",
                      "nodeType": "YulAssignment",
                      "src": "817:16:33",
                      "value": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "828:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "828:1:33"
                          },
                          {
                            "name": "y",
                            "nativeSrc": "831:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "831:1:33"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "824:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "824:3:33"
                        },
                        "nativeSrc": "824:9:33",
                        "nodeType": "YulFunctionCall",
                        "src": "824:9:33"
                      },
                      "variableNames": [
                        {
                          "name": "sum",
                          "nativeSrc": "817:3:33",
                          "nodeType": "YulIdentifier",
                          "src": "817:3:33"
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "864:111:33",
                        "nodeType": "YulBlock",
                        "src": "864:111:33",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "885:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "885:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "arguments": [
                                    {
                                      "kind": "number",
                                      "nativeSrc": "892:3:33",
                                      "nodeType": "YulLiteral",
                                      "src": "892:3:33",
                                      "type": "",
                                      "value": "224"
                                    },
                                    {
                                      "kind": "number",
                                      "nativeSrc": "897:10:33",
                                      "nodeType": "YulLiteral",
                                      "src": "897:10:33",
                                      "type": "",
                                      "value": "0x4e487b71"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "shl",
                                    "nativeSrc": "888:3:33",
                                    "nodeType": "YulIdentifier",
                                    "src": "888:3:33"
                                  },
                                  "nativeSrc": "888:20:33",
                                  "nodeType": "YulFunctionCall",
                                  "src": "888:20:33"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "878:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "878:6:33"
                              },
                              "nativeSrc": "878:31:33",
                              "nodeType": "YulFunctionCall",
                              "src": "878:31:33"
                            },
                            "nativeSrc": "878:31:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "878:31:33"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "929:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "929:1:33",
                                  "type": "",
                                  "value": "4"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "932:4:33",
                                  "nodeType": "YulLiteral",
                                  "src": "932:4:33",
                                  "type": "",
                                  "value": "0x11"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "922:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "922:6:33"
                              },
                              "nativeSrc": "922:15:33",
                              "nodeType": "YulFunctionCall",
                              "src": "922:15:33"
                            },
                            "nativeSrc": "922:15:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "922:15:33"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "957:1:33",
                                  "nodeType": "YulLiteral",
                                  "src": "957:1:33",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "960:4:33",
                                  "nodeType": "YulLiteral",
                                  "src": "960:4:33",
                                  "type": "",
                                  "value": "0x24"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "950:6:33",
                                "nodeType": "YulIdentifier",
                                "src": "950:6:33"
                              },
                              "nativeSrc": "950:15:33",
                              "nodeType": "YulFunctionCall",
                              "src": "950:15:33"
                            },
                            "nativeSrc": "950:15:33",
                            "nodeType": "YulExpressionStatement",
                            "src": "950:15:33"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "848:1:33",
                            "nodeType": "YulIdentifier",
                            "src": "848:1:33"
                          },
                          {
                            "name": "sum",
                            "nativeSrc": "851:3:33",
                            "nodeType": "YulIdentifier",
                            "src": "851:3:33"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "845:2:33",
                          "nodeType": "YulIdentifier",
                          "src": "845:2:33"
                        },
                        "nativeSrc": "845:10:33",
                        "nodeType": "YulFunctionCall",
                        "src": "845:10:33"
                      },
                      "nativeSrc": "842:133:33",
                      "nodeType": "YulIf",
                      "src": "842:133:33"
                    }
                  ]
                },
                "name": "checked_add_t_uint256",
                "nativeSrc": "759:222:33",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "x",
                    "nativeSrc": "790:1:33",
                    "nodeType": "YulTypedName",
                    "src": "790:1:33",
                    "type": ""
                  },
                  {
                    "name": "y",
                    "nativeSrc": "793:1:33",
                    "nodeType": "YulTypedName",
                    "src": "793:1:33",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "sum",
                    "nativeSrc": "799:3:33",
                    "nodeType": "YulTypedName",
                    "src": "799:3:33",
                    "type": ""
                  }
                ],
                "src": "759:222:33"
              }
            ]
          },
          "contents": "{\n    { }\n    function abi_decode_tuple_t_uint8t_uint256(headStart, dataEnd) -> value0, value1\n    {\n        if slt(sub(dataEnd, headStart), 64) { revert(0, 0) }\n        let value := calldataload(headStart)\n        if iszero(eq(value, and(value, 0xff))) { revert(0, 0) }\n        value0 := value\n        value1 := calldataload(add(headStart, 32))\n    }\n    function abi_encode_tuple_t_uint8__to_t_uint8__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, 0xff))\n    }\n    function mod_t_uint256(x, y) -> r\n    {\n        if iszero(y)\n        {\n            mstore(0, shl(224, 0x4e487b71))\n            mstore(4, 0x12)\n            revert(0, 0x24)\n        }\n        r := mod(x, y)\n    }\n    function checked_add_t_uint256(x, y) -> sum\n    {\n        sum := add(x, y)\n        if gt(x, sum)\n        {\n            mstore(0, shl(224, 0x4e487b71))\n            mstore(4, 0x11)\n            revert(0, 0x24)\n        }\n    }\n}",
          "id": 33,
          "language": "Yul",
          "name": "#utility.yul"
        }
      ],
      "immutableReferences": {},
      "linkReferences": {},
      "object": "608060405234801561000f575f5ffd5b5060043610610029575f3560e01c80632c76ae6b1461002d575b5f5ffd5b61004061003b36600461018c565b610056565b60405160ff909116815260200160405180910390f35b5f8260ff165f036100715761006a826100c1565b90506100bb565b8260ff166001036100855761006a826100e1565b8260ff166002036100995761006a82610162565b604051635acdd5c160e01b815260ff8416600482015260240160405180910390fd5b92915050565b5f6100cd6002836101bb565b156100d95760026100bb565b600192915050565b5f806100ee6006846101bb565b6100f99060016101da565b90505f61010b6006600886901c6101bb565b6101169060016101da565b90508082111561012a575060019392505050565b8181111561013c575060029392505050565b61014b6002601086901c6101bb565b1561015757600261015a565b60015b949350505050565b5f8061016f6064846101bb565b61017a9060016101da565b90505f61010b6064600886901c6101bb565b5f5f6040838503121561019d575f5ffd5b823560ff811681146101ad575f5ffd5b946020939093013593505050565b5f826101d557634e487b7160e01b5f52601260045260245ffd5b500690565b808201808211156100bb57634e487b7160e01b5f52601160045260245ffdfea26469706673582212202e6c13f7fcfbda63fe5bdd9cc2337ec693506b420062ffcde7127e3bbc98b17664736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH2 0xF JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x4 CALLDATASIZE LT PUSH2 0x29 JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0x2C76AE6B EQ PUSH2 0x2D JUMPI JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x40 PUSH2 0x3B CALLDATASIZE PUSH1 0x4 PUSH2 0x18C JUMP JUMPDEST PUSH2 0x56 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0xFF SWAP1 SWAP2 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST PUSH0 DUP3 PUSH1 0xFF AND PUSH0 SUB PUSH2 0x71 JUMPI PUSH2 0x6A DUP3 PUSH2 0xC1 JUMP JUMPDEST SWAP1 POP PUSH2 0xBB JUMP JUMPDEST DUP3 PUSH1 0xFF AND PUSH1 0x1 SUB PUSH2 0x85 JUMPI PUSH2 0x6A DUP3 PUSH2 0xE1 JUMP JUMPDEST DUP3 PUSH1 0xFF AND PUSH1 0x2 SUB PUSH2 0x99 JUMPI PUSH2 0x6A DUP3 PUSH2 0x162 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH4 0x5ACDD5C1 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0xFF DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 PUSH2 0xCD PUSH1 0x2 DUP4 PUSH2 0x1BB JUMP JUMPDEST ISZERO PUSH2 0xD9 JUMPI PUSH1 0x2 PUSH2 0xBB JUMP JUMPDEST PUSH1 0x1 SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 DUP1 PUSH2 0xEE PUSH1 0x6 DUP5 PUSH2 0x1BB JUMP JUMPDEST PUSH2 0xF9 SWAP1 PUSH1 0x1 PUSH2 0x1DA JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x10B PUSH1 0x6 PUSH1 0x8 DUP7 SWAP1 SHR PUSH2 0x1BB JUMP JUMPDEST PUSH2 0x116 SWAP1 PUSH1 0x1 PUSH2 0x1DA JUMP JUMPDEST SWAP1 POP DUP1 DUP3 GT ISZERO PUSH2 0x12A JUMPI POP PUSH1 0x1 SWAP4 SWAP3 POP POP POP JUMP JUMPDEST DUP2 DUP2 GT ISZERO PUSH2 0x13C JUMPI POP PUSH1 0x2 SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH2 0x14B PUSH1 0x2 PUSH1 0x10 DUP7 SWAP1 SHR PUSH2 0x1BB JUMP JUMPDEST ISZERO PUSH2 0x157 JUMPI PUSH1 0x2 PUSH2 0x15A JUMP JUMPDEST PUSH1 0x1 JUMPDEST SWAP5 SWAP4 POP POP POP POP JUMP JUMPDEST PUSH0 DUP1 PUSH2 0x16F PUSH1 0x64 DUP5 PUSH2 0x1BB JUMP JUMPDEST PUSH2 0x17A SWAP1 PUSH1 0x1 PUSH2 0x1DA JUMP JUMPDEST SWAP1 POP PUSH0 PUSH2 0x10B PUSH1 0x64 PUSH1 0x8 DUP7 SWAP1 SHR PUSH2 0x1BB JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x19D JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP3 CALLDATALOAD PUSH1 0xFF DUP2 AND DUP2 EQ PUSH2 0x1AD JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP5 PUSH1 0x20 SWAP4 SWAP1 SWAP4 ADD CALLDATALOAD SWAP4 POP POP POP JUMP JUMPDEST PUSH0 DUP3 PUSH2 0x1D5 JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x12 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST POP MOD SWAP1 JUMP JUMPDEST DUP1 DUP3 ADD DUP1 DUP3 GT ISZERO PUSH2 0xBB JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x11 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 0x2E PUSH13 0x13F7FCFBDA63FE5BDD9CC2337E 0xC6 SWAP4 POP PUSH12 0x420062FFCDE7127E3BBC98B1 PUSH23 0x64736F6C634300081C0033000000000000000000000000 ",
      "sourceMap": "885:2038:28:-:0;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;1069:402;;;;;;:::i;:::-;;:::i;:::-;;;528:4:33;516:17;;;498:36;;486:2;471:18;1069:402:28;;;;;;;;1148:12;1176:8;:13;;1188:1;1176:13;1172:293;;1212:22;1229:4;1212:16;:22::i;:::-;1205:29;;;;1172:293;1255:8;:13;;1267:1;1255:13;1251:214;;1291:18;1304:4;1291:12;:18::i;1251:214::-;1330:8;:13;;1342:1;1330:13;1326:139;;1366:25;1386:4;1366:19;:25::i;1326:139::-;1429:25;;-1:-1:-1;;;1429:25:28;;528:4:33;516:17;;1429:25:28;;;498:36:33;471:18;;1429:25:28;;;;;;;1326:139;1069:402;;;;:::o;1778:115::-;1841:5;1865:8;1872:1;1865:4;:8;:::i;:::-;:13;:21;;1885:1;1865:21;;;1881:1;1858:28;1778:115;-1:-1:-1;;1778:115:28:o;2105:289::-;2164:5;;2195:8;2202:1;2195:4;:8;:::i;:::-;2194:14;;2207:1;2194:14;:::i;:::-;2181:27;-1:-1:-1;2218:10:28;2232:15;2246:1;2241;2233:9;;;2232:15;:::i;:::-;2231:21;;2251:1;2231:21;:::i;:::-;2218:34;;2271:2;2266;:7;2262:21;;;-1:-1:-1;2282:1:28;;2105:289;-1:-1:-1;;;2105:289:28:o;2262:21::-;2302:2;2297;:7;2293:21;;;-1:-1:-1;2313:1:28;;2105:289;-1:-1:-1;;;2105:289:28:o;2293:21::-;2358:16;2373:1;2367:2;2359:10;;;2358:16;:::i;:::-;:21;:29;;2386:1;2358:29;;;2382:1;2358:29;2351:36;2105:289;-1:-1:-1;;;;2105:289:28:o;2621:300::-;2687:5;;2718:10;2725:3;2718:4;:10;:::i;:::-;2717:16;;2732:1;2717:16;:::i;:::-;2704:29;-1:-1:-1;2743:10:28;2757:17;2771:3;2766:1;2758:9;;;2757:17;:::i;14:337:33:-;80:6;88;141:2;129:9;120:7;116:23;112:32;109:52;;;157:1;154;147:12;109:52;196:9;183:23;246:4;239:5;235:16;228:5;225:27;215:55;;266:1;263;256:12;215:55;289:5;341:2;326:18;;;;313:32;;-1:-1:-1;;;14:337:33:o;545:209::-;577:1;603;593:132;;647:10;642:3;638:20;635:1;628:31;682:4;679:1;672:15;710:4;707:1;700:15;593:132;-1:-1:-1;739:9:33;;545:209::o;759:222::-;824:9;;;845:10;;;842:133;;;897:10;892:3;888:20;885:1;878:31;932:4;929:1;922:15;960:4;957:1;950:15"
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
  "metadata": "{\"compiler\":{\"version\":\"0.8.28+commit.7893614a\"},\"language\":\"Solidity\",\"output\":{\"abi\":[{\"inputs\":[{\"internalType\":\"uint8\",\"name\":\"gameType\",\"type\":\"uint8\"}],\"name\":\"InvalidGameType\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"uint8\",\"name\":\"gameType\",\"type\":\"uint8\"},{\"internalType\":\"uint256\",\"name\":\"seed\",\"type\":\"uint256\"}],\"name\":\"resolve\",\"outputs\":[{\"internalType\":\"uint8\",\"name\":\"winner\",\"type\":\"uint8\"}],\"stateMutability\":\"pure\",\"type\":\"function\"}],\"devdoc\":{\"author\":\"CryptoDuels\",\"details\":\"All functions are pure. No storage, no gas for SSTORE.      Deploy new GameResolver and call vault.setGameResolver() to add games.      Bit allocation per game (non-overlapping ranges from uint256 seed):        - Player 1 value: bits 0-7   (seed % N)        - Player 2 value: bits 8-15  ((seed >> 8) % N)        - Tiebreaker:     bit 16     ((seed >> 16) % 2)      Modulo bias analysis for uint256 seed:        - seed % 2:   zero bias (2 divides 2^256 exactly)        - seed % 6:   bias ~ 6/2^256 ~ 5.2e-77 (negligible)        - seed % 100: bias ~ 100/2^256 ~ 8.6e-76 (negligible)\",\"errors\":{\"InvalidGameType(uint8)\":[{\"details\":\"Thrown when an unsupported game type is passed.\"}]},\"kind\":\"dev\",\"methods\":{\"resolve(uint8,uint256)\":{\"params\":{\"gameType\":\"The game identifier (0=CoinFlip, 1=Dice, 2=HigherLower).\",\"seed\":\"The VRF random seed (uint256, uniform over 2^256).\"},\"returns\":{\"winner\":\"1 if player1 wins, 2 if player2 wins. NEVER returns 0.\"}}},\"title\":\"GameResolver\",\"version\":1},\"userdoc\":{\"kind\":\"user\",\"methods\":{\"resolve(uint8,uint256)\":{\"notice\":\"Resolve a game given a type and VRF seed.\"}},\"notice\":\"Stateless game resolution \\u2014 maps a VRF seed to a winner for each game type.\",\"version\":1}},\"settings\":{\"compilationTarget\":{\"project/contracts/GameResolver.sol\":\"GameResolver\"},\"evmVersion\":\"cancun\",\"libraries\":{},\"metadata\":{\"bytecodeHash\":\"ipfs\",\"useLiteralContent\":true},\"optimizer\":{\"enabled\":true,\"runs\":200},\"remappings\":[\"npm/@openzeppelin/contracts-upgradeable@5.6.1/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\",\"project/:@openzeppelin/contracts-upgradeable/=npm/@openzeppelin/contracts-upgradeable@5.6.1/\",\"project/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\"]},\"sources\":{\"project/contracts/GameResolver.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\npragma solidity 0.8.28;\\n\\nimport {IGameResolver} from \\\"./interfaces/IGameResolver.sol\\\";\\n\\n/**\\n * @title GameResolver\\n * @author CryptoDuels\\n * @notice Stateless game resolution \\u2014 maps a VRF seed to a winner for each game type.\\n * @dev All functions are pure. No storage, no gas for SSTORE.\\n *      Deploy new GameResolver and call vault.setGameResolver() to add games.\\n *\\n *      Bit allocation per game (non-overlapping ranges from uint256 seed):\\n *        - Player 1 value: bits 0-7   (seed % N)\\n *        - Player 2 value: bits 8-15  ((seed >> 8) % N)\\n *        - Tiebreaker:     bit 16     ((seed >> 16) % 2)\\n *\\n *      Modulo bias analysis for uint256 seed:\\n *        - seed % 2:   zero bias (2 divides 2^256 exactly)\\n *        - seed % 6:   bias ~ 6/2^256 ~ 5.2e-77 (negligible)\\n *        - seed % 100: bias ~ 100/2^256 ~ 8.6e-76 (negligible)\\n */\\ncontract GameResolver is IGameResolver {\\n    /// @dev Thrown when an unsupported game type is passed.\\n    error InvalidGameType(uint8 gameType);\\n\\n    /// @inheritdoc IGameResolver\\n    function resolve(uint8 gameType, uint256 seed) external pure override returns (uint8 winner) {\\n        if (gameType == 0) {\\n            return _resolveCoinFlip(seed);\\n        } else if (gameType == 1) {\\n            return _resolveDice(seed);\\n        } else if (gameType == 2) {\\n            return _resolveHigherLower(seed);\\n        } else {\\n            revert InvalidGameType(gameType);\\n        }\\n    }\\n\\n    // \\u2500\\u2500\\u2500 Game Implementations \\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\u2500\\n\\n    /**\\n     * @notice Coin Flip: seed % 2 -> 0 = Player1, 1 = Player2.\\n     * @dev Zero modulo bias. No tiebreaker needed.\\n     */\\n    function _resolveCoinFlip(uint256 seed) internal pure returns (uint8) {\\n        return seed % 2 == 0 ? 1 : 2;\\n    }\\n\\n    /**\\n     * @notice Dice: each player rolls 1-6. Higher roll wins. Tiebreaker on equal.\\n     * @dev P1 = (seed % 6) + 1, P2 = ((seed >> 8) % 6) + 1.\\n     *      Tie resolved by (seed >> 16) % 2.\\n     */\\n    function _resolveDice(uint256 seed) internal pure returns (uint8) {\\n        uint256 p1 = (seed % 6) + 1;\\n        uint256 p2 = ((seed >> 8) % 6) + 1;\\n        if (p1 > p2) return 1;\\n        if (p2 > p1) return 2;\\n        // Tie: use bit 16\\n        return (seed >> 16) % 2 == 0 ? 1 : 2;\\n    }\\n\\n    /**\\n     * @notice Higher/Lower: each player draws 1-100. Higher value wins. Tiebreaker on equal.\\n     * @dev P1 = (seed % 100) + 1, P2 = ((seed >> 8) % 100) + 1.\\n     *      Tie resolved by (seed >> 16) % 2.\\n     */\\n    function _resolveHigherLower(uint256 seed) internal pure returns (uint8) {\\n        uint256 p1 = (seed % 100) + 1;\\n        uint256 p2 = ((seed >> 8) % 100) + 1;\\n        if (p1 > p2) return 1;\\n        if (p2 > p1) return 2;\\n        // Tie: use bit 16\\n        return (seed >> 16) % 2 == 0 ? 1 : 2;\\n    }\\n}\\n\",\"keccak256\":\"0x734aa2be49ee0e67d413520e359fb6f820b4c0f988d42fd3bfe56e2118bd5bd7\",\"license\":\"MIT\"},\"project/contracts/interfaces/IGameResolver.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\npragma solidity 0.8.28;\\n\\n/**\\n * @title IGameResolver\\n * @notice Interface for the stateless game resolution contract.\\n * @dev Each game type maps a VRF seed to a winner (1 = player1, 2 = player2).\\n *      The resolver is pure \\u2014 no storage, no side effects.\\n */\\ninterface IGameResolver {\\n    /**\\n     * @notice Resolve a game given a type and VRF seed.\\n     * @param gameType The game identifier (0=CoinFlip, 1=Dice, 2=HigherLower).\\n     * @param seed The VRF random seed (uint256, uniform over 2^256).\\n     * @return winner 1 if player1 wins, 2 if player2 wins. NEVER returns 0.\\n     */\\n    function resolve(uint8 gameType, uint256 seed) external pure returns (uint8 winner);\\n}\\n\",\"keccak256\":\"0xa90164b7cd52abba10c561e964b337ab94b9033f05f31b6be21ba1987f4347a7\",\"license\":\"MIT\"}},\"version\":1}",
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