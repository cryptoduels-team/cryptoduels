export const Artifact_TestProxy = /** @type {const} **/ ({
  "contractName": "TestProxy",
  "sourceName": "contracts/test/TestProxy.sol",
  "abi": [
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "implementation",
          "type": "address"
        },
        {
          "internalType": "bytes",
          "name": "data",
          "type": "bytes"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "constructor"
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
      "name": "ERC1967ProxyUninitialized",
      "type": "error"
    },
    {
      "inputs": [],
      "name": "FailedCall",
      "type": "error"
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
      "stateMutability": "payable",
      "type": "fallback"
    }
  ],
  "bytecode": "0x608060405234801561000f575f5ffd5b506040516103c63803806103c683398101604081905261002e91610248565b8181805161004f576040516330a289cf60e21b815260040160405180910390fd5b6100598282610062565b50505050610317565b61006b826100c0565b6040516001600160a01b038316907fbc7cd75a20ee27fd9adebab32041f755214dbc6bffa90cc0225b39da2e5c2d3b905f90a28051156100b4576100af828261013b565b505050565b6100bc6101dc565b5050565b806001600160a01b03163b5f036100fa57604051634c9c8ce360e01b81526001600160a01b03821660048201526024015b60405180910390fd5b7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc80546001600160a01b0319166001600160a01b0392909216919091179055565b60605f61014884846101fd565b905080801561016957505f3d118061016957505f846001600160a01b03163b115b1561017e57610176610210565b9150506101d6565b80156101a857604051639996b31560e01b81526001600160a01b03851660048201526024016100f1565b3d156101bb576101b6610229565b6101d4565b60405163d6bda27560e01b815260040160405180910390fd5b505b92915050565b34156101fb5760405163b398979f60e01b815260040160405180910390fd5b565b5f5f5f835160208501865af49392505050565b6040513d81523d5f602083013e3d602001810160405290565b6040513d5f823e3d81fd5b634e487b7160e01b5f52604160045260245ffd5b5f5f60408385031215610259575f5ffd5b82516001600160a01b038116811461026f575f5ffd5b60208401519092506001600160401b0381111561028a575f5ffd5b8301601f8101851361029a575f5ffd5b80516001600160401b038111156102b3576102b3610234565b604051601f8201601f19908116603f011681016001600160401b03811182821017156102e1576102e1610234565b6040528181528282016020018710156102f8575f5ffd5b8160208401602083015e5f602083830101528093505050509250929050565b60a3806103235f395ff3fe6080604052600a600c565b005b60186014601a565b6050565b565b5f604b7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc546001600160a01b031690565b905090565b365f5f375f5f365f845af43d5f5f3e8080156069573d5ff35b3d5ffdfea2646970667358221220ba19282aa4cda1f506d2c69d97622873b1e321d5846f11d8bb473f4fad4c817c64736f6c634300081c0033",
  "deployedBytecode": "0x6080604052600a600c565b005b60186014601a565b6050565b565b5f604b7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc546001600160a01b031690565b905090565b365f5f375f5f365f845af43d5f5f3e8080156069573d5ff35b3d5ffdfea2646970667358221220ba19282aa4cda1f506d2c69d97622873b1e321d5846f11d8bb473f4fad4c817c64736f6c634300081c0033",
  "linkReferences": {},
  "deployedLinkReferences": {},
  "immutableReferences": {},
  "inputSourceName": "project/contracts/test/TestProxy.sol",
  "devdoc": {
    "errors": {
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
      "ERC1967ProxyUninitialized()": [
        {
          "details": "The proxy is left uninitialized."
        }
      ],
      "FailedCall()": [
        {
          "details": "A call to an address target failed. The target may have reverted."
        }
      ]
    },
    "events": {
      "Upgraded(address)": {
        "details": "Emitted when the implementation is upgraded."
      }
    },
    "kind": "dev",
    "methods": {},
    "title": "TestProxy",
    "version": 1
  },
  "evm": {
    "bytecode": {
      "functionDebugData": {
        "@_5306": {
          "entryPoint": null,
          "id": 5306,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@_994": {
          "entryPoint": null,
          "id": 994,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@_checkNonPayable_1309": {
          "entryPoint": 476,
          "id": 1309,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_setImplementation_1089": {
          "entryPoint": 192,
          "id": 1089,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@_unsafeAllowUninitialized_1015": {
          "entryPoint": null,
          "id": 1015,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@bubbleRevert_3457": {
          "entryPoint": 553,
          "id": 3457,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@delegatecallNoReturn_3419": {
          "entryPoint": 509,
          "id": 3419,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "@functionDelegateCall_3164": {
          "entryPoint": 315,
          "id": 3164,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "@getAddressSlot_3613": {
          "entryPoint": null,
          "id": 3613,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@returnDataSize_3443": {
          "entryPoint": null,
          "id": 3443,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@returnData_3451": {
          "entryPoint": 528,
          "id": 3451,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@upgradeToAndCall_1125": {
          "entryPoint": 98,
          "id": 1125,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "abi_decode_tuple_t_addresst_bytes_memory_ptr_fromMemory": {
          "entryPoint": 584,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 2
        },
        "abi_encode_tuple_t_address__to_t_address__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "panic_error_0x41": {
          "entryPoint": 564,
          "id": null,
          "parameterSlots": 0,
          "returnSlots": 0
        }
      },
      "generatedSources": [
        {
          "ast": {
            "nativeSrc": "0:1457:37",
            "nodeType": "YulBlock",
            "src": "0:1457:37",
            "statements": [
              {
                "nativeSrc": "6:3:37",
                "nodeType": "YulBlock",
                "src": "6:3:37",
                "statements": []
              },
              {
                "body": {
                  "nativeSrc": "46:95:37",
                  "nodeType": "YulBlock",
                  "src": "46:95:37",
                  "statements": [
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "63:1:37",
                            "nodeType": "YulLiteral",
                            "src": "63:1:37",
                            "type": "",
                            "value": "0"
                          },
                          {
                            "arguments": [
                              {
                                "kind": "number",
                                "nativeSrc": "70:3:37",
                                "nodeType": "YulLiteral",
                                "src": "70:3:37",
                                "type": "",
                                "value": "224"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "75:10:37",
                                "nodeType": "YulLiteral",
                                "src": "75:10:37",
                                "type": "",
                                "value": "0x4e487b71"
                              }
                            ],
                            "functionName": {
                              "name": "shl",
                              "nativeSrc": "66:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "66:3:37"
                            },
                            "nativeSrc": "66:20:37",
                            "nodeType": "YulFunctionCall",
                            "src": "66:20:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "56:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "56:6:37"
                        },
                        "nativeSrc": "56:31:37",
                        "nodeType": "YulFunctionCall",
                        "src": "56:31:37"
                      },
                      "nativeSrc": "56:31:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "56:31:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "103:1:37",
                            "nodeType": "YulLiteral",
                            "src": "103:1:37",
                            "type": "",
                            "value": "4"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "106:4:37",
                            "nodeType": "YulLiteral",
                            "src": "106:4:37",
                            "type": "",
                            "value": "0x41"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "96:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "96:6:37"
                        },
                        "nativeSrc": "96:15:37",
                        "nodeType": "YulFunctionCall",
                        "src": "96:15:37"
                      },
                      "nativeSrc": "96:15:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "96:15:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "127:1:37",
                            "nodeType": "YulLiteral",
                            "src": "127:1:37",
                            "type": "",
                            "value": "0"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "130:4:37",
                            "nodeType": "YulLiteral",
                            "src": "130:4:37",
                            "type": "",
                            "value": "0x24"
                          }
                        ],
                        "functionName": {
                          "name": "revert",
                          "nativeSrc": "120:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "120:6:37"
                        },
                        "nativeSrc": "120:15:37",
                        "nodeType": "YulFunctionCall",
                        "src": "120:15:37"
                      },
                      "nativeSrc": "120:15:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "120:15:37"
                    }
                  ]
                },
                "name": "panic_error_0x41",
                "nativeSrc": "14:127:37",
                "nodeType": "YulFunctionDefinition",
                "src": "14:127:37"
              },
              {
                "body": {
                  "nativeSrc": "253:994:37",
                  "nodeType": "YulBlock",
                  "src": "253:994:37",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "299:16:37",
                        "nodeType": "YulBlock",
                        "src": "299:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "308:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "308:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "311:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "311:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "301:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "301:6:37"
                              },
                              "nativeSrc": "301:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "301:12:37"
                            },
                            "nativeSrc": "301:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "301:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "274:7:37",
                                "nodeType": "YulIdentifier",
                                "src": "274:7:37"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "283:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "283:9:37"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "270:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "270:3:37"
                            },
                            "nativeSrc": "270:23:37",
                            "nodeType": "YulFunctionCall",
                            "src": "270:23:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "295:2:37",
                            "nodeType": "YulLiteral",
                            "src": "295:2:37",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "266:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "266:3:37"
                        },
                        "nativeSrc": "266:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "266:32:37"
                      },
                      "nativeSrc": "263:52:37",
                      "nodeType": "YulIf",
                      "src": "263:52:37"
                    },
                    {
                      "nativeSrc": "324:29:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "324:29:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "343:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "343:9:37"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "337:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "337:5:37"
                        },
                        "nativeSrc": "337:16:37",
                        "nodeType": "YulFunctionCall",
                        "src": "337:16:37"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "328:5:37",
                          "nodeType": "YulTypedName",
                          "src": "328:5:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "416:16:37",
                        "nodeType": "YulBlock",
                        "src": "416:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "425:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "425:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "428:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "428:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "418:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "418:6:37"
                              },
                              "nativeSrc": "418:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "418:12:37"
                            },
                            "nativeSrc": "418:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "418:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "375:5:37",
                                "nodeType": "YulIdentifier",
                                "src": "375:5:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "386:5:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "386:5:37"
                                  },
                                  {
                                    "arguments": [
                                      {
                                        "arguments": [
                                          {
                                            "kind": "number",
                                            "nativeSrc": "401:3:37",
                                            "nodeType": "YulLiteral",
                                            "src": "401:3:37",
                                            "type": "",
                                            "value": "160"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "406:1:37",
                                            "nodeType": "YulLiteral",
                                            "src": "406:1:37",
                                            "type": "",
                                            "value": "1"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "shl",
                                          "nativeSrc": "397:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "397:3:37"
                                        },
                                        "nativeSrc": "397:11:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "397:11:37"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "410:1:37",
                                        "nodeType": "YulLiteral",
                                        "src": "410:1:37",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "sub",
                                      "nativeSrc": "393:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "393:3:37"
                                    },
                                    "nativeSrc": "393:19:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "393:19:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "382:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "382:3:37"
                                },
                                "nativeSrc": "382:31:37",
                                "nodeType": "YulFunctionCall",
                                "src": "382:31:37"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "372:2:37",
                              "nodeType": "YulIdentifier",
                              "src": "372:2:37"
                            },
                            "nativeSrc": "372:42:37",
                            "nodeType": "YulFunctionCall",
                            "src": "372:42:37"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "365:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "365:6:37"
                        },
                        "nativeSrc": "365:50:37",
                        "nodeType": "YulFunctionCall",
                        "src": "365:50:37"
                      },
                      "nativeSrc": "362:70:37",
                      "nodeType": "YulIf",
                      "src": "362:70:37"
                    },
                    {
                      "nativeSrc": "441:15:37",
                      "nodeType": "YulAssignment",
                      "src": "441:15:37",
                      "value": {
                        "name": "value",
                        "nativeSrc": "451:5:37",
                        "nodeType": "YulIdentifier",
                        "src": "451:5:37"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "441:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "441:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "465:39:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "465:39:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "489:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "489:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "500:2:37",
                                "nodeType": "YulLiteral",
                                "src": "500:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "485:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "485:3:37"
                            },
                            "nativeSrc": "485:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "485:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "479:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "479:5:37"
                        },
                        "nativeSrc": "479:25:37",
                        "nodeType": "YulFunctionCall",
                        "src": "479:25:37"
                      },
                      "variables": [
                        {
                          "name": "offset",
                          "nativeSrc": "469:6:37",
                          "nodeType": "YulTypedName",
                          "src": "469:6:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "547:16:37",
                        "nodeType": "YulBlock",
                        "src": "547:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "556:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "556:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "559:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "559:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "549:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "549:6:37"
                              },
                              "nativeSrc": "549:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "549:12:37"
                            },
                            "nativeSrc": "549:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "549:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "offset",
                            "nativeSrc": "519:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "519:6:37"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "535:2:37",
                                    "nodeType": "YulLiteral",
                                    "src": "535:2:37",
                                    "type": "",
                                    "value": "64"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "539:1:37",
                                    "nodeType": "YulLiteral",
                                    "src": "539:1:37",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "shl",
                                  "nativeSrc": "531:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "531:3:37"
                                },
                                "nativeSrc": "531:10:37",
                                "nodeType": "YulFunctionCall",
                                "src": "531:10:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "543:1:37",
                                "nodeType": "YulLiteral",
                                "src": "543:1:37",
                                "type": "",
                                "value": "1"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "527:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "527:3:37"
                            },
                            "nativeSrc": "527:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "527:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "516:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "516:2:37"
                        },
                        "nativeSrc": "516:30:37",
                        "nodeType": "YulFunctionCall",
                        "src": "516:30:37"
                      },
                      "nativeSrc": "513:50:37",
                      "nodeType": "YulIf",
                      "src": "513:50:37"
                    },
                    {
                      "nativeSrc": "572:32:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "572:32:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "586:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "586:9:37"
                          },
                          {
                            "name": "offset",
                            "nativeSrc": "597:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "597:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "582:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "582:3:37"
                        },
                        "nativeSrc": "582:22:37",
                        "nodeType": "YulFunctionCall",
                        "src": "582:22:37"
                      },
                      "variables": [
                        {
                          "name": "_1",
                          "nativeSrc": "576:2:37",
                          "nodeType": "YulTypedName",
                          "src": "576:2:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "652:16:37",
                        "nodeType": "YulBlock",
                        "src": "652:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "661:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "661:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "664:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "664:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "654:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "654:6:37"
                              },
                              "nativeSrc": "654:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "654:12:37"
                            },
                            "nativeSrc": "654:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "654:12:37"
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
                                    "nativeSrc": "631:2:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "631:2:37"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "635:4:37",
                                    "nodeType": "YulLiteral",
                                    "src": "635:4:37",
                                    "type": "",
                                    "value": "0x1f"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "627:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "627:3:37"
                                },
                                "nativeSrc": "627:13:37",
                                "nodeType": "YulFunctionCall",
                                "src": "627:13:37"
                              },
                              {
                                "name": "dataEnd",
                                "nativeSrc": "642:7:37",
                                "nodeType": "YulIdentifier",
                                "src": "642:7:37"
                              }
                            ],
                            "functionName": {
                              "name": "slt",
                              "nativeSrc": "623:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "623:3:37"
                            },
                            "nativeSrc": "623:27:37",
                            "nodeType": "YulFunctionCall",
                            "src": "623:27:37"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "616:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "616:6:37"
                        },
                        "nativeSrc": "616:35:37",
                        "nodeType": "YulFunctionCall",
                        "src": "616:35:37"
                      },
                      "nativeSrc": "613:55:37",
                      "nodeType": "YulIf",
                      "src": "613:55:37"
                    },
                    {
                      "nativeSrc": "677:23:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "677:23:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "_1",
                            "nativeSrc": "697:2:37",
                            "nodeType": "YulIdentifier",
                            "src": "697:2:37"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "691:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "691:5:37"
                        },
                        "nativeSrc": "691:9:37",
                        "nodeType": "YulFunctionCall",
                        "src": "691:9:37"
                      },
                      "variables": [
                        {
                          "name": "length",
                          "nativeSrc": "681:6:37",
                          "nodeType": "YulTypedName",
                          "src": "681:6:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "743:22:37",
                        "nodeType": "YulBlock",
                        "src": "743:22:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [],
                              "functionName": {
                                "name": "panic_error_0x41",
                                "nativeSrc": "745:16:37",
                                "nodeType": "YulIdentifier",
                                "src": "745:16:37"
                              },
                              "nativeSrc": "745:18:37",
                              "nodeType": "YulFunctionCall",
                              "src": "745:18:37"
                            },
                            "nativeSrc": "745:18:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "745:18:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "length",
                            "nativeSrc": "715:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "715:6:37"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "731:2:37",
                                    "nodeType": "YulLiteral",
                                    "src": "731:2:37",
                                    "type": "",
                                    "value": "64"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "735:1:37",
                                    "nodeType": "YulLiteral",
                                    "src": "735:1:37",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "shl",
                                  "nativeSrc": "727:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "727:3:37"
                                },
                                "nativeSrc": "727:10:37",
                                "nodeType": "YulFunctionCall",
                                "src": "727:10:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "739:1:37",
                                "nodeType": "YulLiteral",
                                "src": "739:1:37",
                                "type": "",
                                "value": "1"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "723:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "723:3:37"
                            },
                            "nativeSrc": "723:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "723:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "712:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "712:2:37"
                        },
                        "nativeSrc": "712:30:37",
                        "nodeType": "YulFunctionCall",
                        "src": "712:30:37"
                      },
                      "nativeSrc": "709:56:37",
                      "nodeType": "YulIf",
                      "src": "709:56:37"
                    },
                    {
                      "nativeSrc": "774:23:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "774:23:37",
                      "value": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "794:2:37",
                            "nodeType": "YulLiteral",
                            "src": "794:2:37",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "788:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "788:5:37"
                        },
                        "nativeSrc": "788:9:37",
                        "nodeType": "YulFunctionCall",
                        "src": "788:9:37"
                      },
                      "variables": [
                        {
                          "name": "memPtr",
                          "nativeSrc": "778:6:37",
                          "nodeType": "YulTypedName",
                          "src": "778:6:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "806:85:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "806:85:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "memPtr",
                            "nativeSrc": "828:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "828:6:37"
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
                                            "nativeSrc": "852:6:37",
                                            "nodeType": "YulIdentifier",
                                            "src": "852:6:37"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "860:4:37",
                                            "nodeType": "YulLiteral",
                                            "src": "860:4:37",
                                            "type": "",
                                            "value": "0x1f"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "add",
                                          "nativeSrc": "848:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "848:3:37"
                                        },
                                        "nativeSrc": "848:17:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "848:17:37"
                                      },
                                      {
                                        "arguments": [
                                          {
                                            "kind": "number",
                                            "nativeSrc": "871:2:37",
                                            "nodeType": "YulLiteral",
                                            "src": "871:2:37",
                                            "type": "",
                                            "value": "31"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "not",
                                          "nativeSrc": "867:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "867:3:37"
                                        },
                                        "nativeSrc": "867:7:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "867:7:37"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "and",
                                      "nativeSrc": "844:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "844:3:37"
                                    },
                                    "nativeSrc": "844:31:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "844:31:37"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "877:2:37",
                                    "nodeType": "YulLiteral",
                                    "src": "877:2:37",
                                    "type": "",
                                    "value": "63"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "840:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "840:3:37"
                                },
                                "nativeSrc": "840:40:37",
                                "nodeType": "YulFunctionCall",
                                "src": "840:40:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "886:2:37",
                                    "nodeType": "YulLiteral",
                                    "src": "886:2:37",
                                    "type": "",
                                    "value": "31"
                                  }
                                ],
                                "functionName": {
                                  "name": "not",
                                  "nativeSrc": "882:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "882:3:37"
                                },
                                "nativeSrc": "882:7:37",
                                "nodeType": "YulFunctionCall",
                                "src": "882:7:37"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "836:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "836:3:37"
                            },
                            "nativeSrc": "836:54:37",
                            "nodeType": "YulFunctionCall",
                            "src": "836:54:37"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "824:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "824:3:37"
                        },
                        "nativeSrc": "824:67:37",
                        "nodeType": "YulFunctionCall",
                        "src": "824:67:37"
                      },
                      "variables": [
                        {
                          "name": "newFreePtr",
                          "nativeSrc": "810:10:37",
                          "nodeType": "YulTypedName",
                          "src": "810:10:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "966:22:37",
                        "nodeType": "YulBlock",
                        "src": "966:22:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [],
                              "functionName": {
                                "name": "panic_error_0x41",
                                "nativeSrc": "968:16:37",
                                "nodeType": "YulIdentifier",
                                "src": "968:16:37"
                              },
                              "nativeSrc": "968:18:37",
                              "nodeType": "YulFunctionCall",
                              "src": "968:18:37"
                            },
                            "nativeSrc": "968:18:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "968:18:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "newFreePtr",
                                "nativeSrc": "909:10:37",
                                "nodeType": "YulIdentifier",
                                "src": "909:10:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "929:2:37",
                                        "nodeType": "YulLiteral",
                                        "src": "929:2:37",
                                        "type": "",
                                        "value": "64"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "933:1:37",
                                        "nodeType": "YulLiteral",
                                        "src": "933:1:37",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "925:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "925:3:37"
                                    },
                                    "nativeSrc": "925:10:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "925:10:37"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "937:1:37",
                                    "nodeType": "YulLiteral",
                                    "src": "937:1:37",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "921:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "921:3:37"
                                },
                                "nativeSrc": "921:18:37",
                                "nodeType": "YulFunctionCall",
                                "src": "921:18:37"
                              }
                            ],
                            "functionName": {
                              "name": "gt",
                              "nativeSrc": "906:2:37",
                              "nodeType": "YulIdentifier",
                              "src": "906:2:37"
                            },
                            "nativeSrc": "906:34:37",
                            "nodeType": "YulFunctionCall",
                            "src": "906:34:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "newFreePtr",
                                "nativeSrc": "945:10:37",
                                "nodeType": "YulIdentifier",
                                "src": "945:10:37"
                              },
                              {
                                "name": "memPtr",
                                "nativeSrc": "957:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "957:6:37"
                              }
                            ],
                            "functionName": {
                              "name": "lt",
                              "nativeSrc": "942:2:37",
                              "nodeType": "YulIdentifier",
                              "src": "942:2:37"
                            },
                            "nativeSrc": "942:22:37",
                            "nodeType": "YulFunctionCall",
                            "src": "942:22:37"
                          }
                        ],
                        "functionName": {
                          "name": "or",
                          "nativeSrc": "903:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "903:2:37"
                        },
                        "nativeSrc": "903:62:37",
                        "nodeType": "YulFunctionCall",
                        "src": "903:62:37"
                      },
                      "nativeSrc": "900:88:37",
                      "nodeType": "YulIf",
                      "src": "900:88:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "1004:2:37",
                            "nodeType": "YulLiteral",
                            "src": "1004:2:37",
                            "type": "",
                            "value": "64"
                          },
                          {
                            "name": "newFreePtr",
                            "nativeSrc": "1008:10:37",
                            "nodeType": "YulIdentifier",
                            "src": "1008:10:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "997:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "997:6:37"
                        },
                        "nativeSrc": "997:22:37",
                        "nodeType": "YulFunctionCall",
                        "src": "997:22:37"
                      },
                      "nativeSrc": "997:22:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "997:22:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "memPtr",
                            "nativeSrc": "1035:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "1035:6:37"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "1043:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "1043:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1028:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1028:6:37"
                        },
                        "nativeSrc": "1028:22:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1028:22:37"
                      },
                      "nativeSrc": "1028:22:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "1028:22:37"
                    },
                    {
                      "body": {
                        "nativeSrc": "1100:16:37",
                        "nodeType": "YulBlock",
                        "src": "1100:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1109:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1109:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1112:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1112:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1102:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1102:6:37"
                              },
                              "nativeSrc": "1102:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "1102:12:37"
                            },
                            "nativeSrc": "1102:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "1102:12:37"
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
                                    "nativeSrc": "1073:2:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "1073:2:37"
                                  },
                                  {
                                    "name": "length",
                                    "nativeSrc": "1077:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "1077:6:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "1069:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "1069:3:37"
                                },
                                "nativeSrc": "1069:15:37",
                                "nodeType": "YulFunctionCall",
                                "src": "1069:15:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1086:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1086:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1065:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1065:3:37"
                            },
                            "nativeSrc": "1065:24:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1065:24:37"
                          },
                          {
                            "name": "dataEnd",
                            "nativeSrc": "1091:7:37",
                            "nodeType": "YulIdentifier",
                            "src": "1091:7:37"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "1062:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "1062:2:37"
                        },
                        "nativeSrc": "1062:37:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1062:37:37"
                      },
                      "nativeSrc": "1059:57:37",
                      "nodeType": "YulIf",
                      "src": "1059:57:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "memPtr",
                                "nativeSrc": "1135:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1135:6:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1143:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1143:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1131:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1131:3:37"
                            },
                            "nativeSrc": "1131:15:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1131:15:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "_1",
                                "nativeSrc": "1152:2:37",
                                "nodeType": "YulIdentifier",
                                "src": "1152:2:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1156:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1156:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1148:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1148:3:37"
                            },
                            "nativeSrc": "1148:11:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1148:11:37"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "1161:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "1161:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mcopy",
                          "nativeSrc": "1125:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "1125:5:37"
                        },
                        "nativeSrc": "1125:43:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1125:43:37"
                      },
                      "nativeSrc": "1125:43:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "1125:43:37"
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
                                    "nativeSrc": "1192:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "1192:6:37"
                                  },
                                  {
                                    "name": "length",
                                    "nativeSrc": "1200:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "1200:6:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "1188:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "1188:3:37"
                                },
                                "nativeSrc": "1188:19:37",
                                "nodeType": "YulFunctionCall",
                                "src": "1188:19:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1209:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1209:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1184:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1184:3:37"
                            },
                            "nativeSrc": "1184:28:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1184:28:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1214:1:37",
                            "nodeType": "YulLiteral",
                            "src": "1214:1:37",
                            "type": "",
                            "value": "0"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1177:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1177:6:37"
                        },
                        "nativeSrc": "1177:39:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1177:39:37"
                      },
                      "nativeSrc": "1177:39:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "1177:39:37"
                    },
                    {
                      "nativeSrc": "1225:16:37",
                      "nodeType": "YulAssignment",
                      "src": "1225:16:37",
                      "value": {
                        "name": "memPtr",
                        "nativeSrc": "1235:6:37",
                        "nodeType": "YulIdentifier",
                        "src": "1235:6:37"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "1225:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1225:6:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_addresst_bytes_memory_ptr_fromMemory",
                "nativeSrc": "146:1101:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "211:9:37",
                    "nodeType": "YulTypedName",
                    "src": "211:9:37",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "222:7:37",
                    "nodeType": "YulTypedName",
                    "src": "222:7:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "234:6:37",
                    "nodeType": "YulTypedName",
                    "src": "234:6:37",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "242:6:37",
                    "nodeType": "YulTypedName",
                    "src": "242:6:37",
                    "type": ""
                  }
                ],
                "src": "146:1101:37"
              },
              {
                "body": {
                  "nativeSrc": "1353:102:37",
                  "nodeType": "YulBlock",
                  "src": "1353:102:37",
                  "statements": [
                    {
                      "nativeSrc": "1363:26:37",
                      "nodeType": "YulAssignment",
                      "src": "1363:26:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1375:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1375:9:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1386:2:37",
                            "nodeType": "YulLiteral",
                            "src": "1386:2:37",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1371:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1371:3:37"
                        },
                        "nativeSrc": "1371:18:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1371:18:37"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "1363:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "1363:4:37"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1405:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1405:9:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "1420:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1420:6:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1436:3:37",
                                        "nodeType": "YulLiteral",
                                        "src": "1436:3:37",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1441:1:37",
                                        "nodeType": "YulLiteral",
                                        "src": "1441:1:37",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "1432:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "1432:3:37"
                                    },
                                    "nativeSrc": "1432:11:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "1432:11:37"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1445:1:37",
                                    "nodeType": "YulLiteral",
                                    "src": "1445:1:37",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "1428:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "1428:3:37"
                                },
                                "nativeSrc": "1428:19:37",
                                "nodeType": "YulFunctionCall",
                                "src": "1428:19:37"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "1416:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1416:3:37"
                            },
                            "nativeSrc": "1416:32:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1416:32:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1398:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1398:6:37"
                        },
                        "nativeSrc": "1398:51:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1398:51:37"
                      },
                      "nativeSrc": "1398:51:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "1398:51:37"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_address__to_t_address__fromStack_reversed",
                "nativeSrc": "1252:203:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1322:9:37",
                    "nodeType": "YulTypedName",
                    "src": "1322:9:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1333:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1333:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "1344:4:37",
                    "nodeType": "YulTypedName",
                    "src": "1344:4:37",
                    "type": ""
                  }
                ],
                "src": "1252:203:37"
              }
            ]
          },
          "contents": "{\n    { }\n    function panic_error_0x41()\n    {\n        mstore(0, shl(224, 0x4e487b71))\n        mstore(4, 0x41)\n        revert(0, 0x24)\n    }\n    function abi_decode_tuple_t_addresst_bytes_memory_ptr_fromMemory(headStart, dataEnd) -> value0, value1\n    {\n        if slt(sub(dataEnd, headStart), 64) { revert(0, 0) }\n        let value := mload(headStart)\n        if iszero(eq(value, and(value, sub(shl(160, 1), 1)))) { revert(0, 0) }\n        value0 := value\n        let offset := mload(add(headStart, 32))\n        if gt(offset, sub(shl(64, 1), 1)) { revert(0, 0) }\n        let _1 := add(headStart, offset)\n        if iszero(slt(add(_1, 0x1f), dataEnd)) { revert(0, 0) }\n        let length := mload(_1)\n        if gt(length, sub(shl(64, 1), 1)) { panic_error_0x41() }\n        let memPtr := mload(64)\n        let newFreePtr := add(memPtr, and(add(and(add(length, 0x1f), not(31)), 63), not(31)))\n        if or(gt(newFreePtr, sub(shl(64, 1), 1)), lt(newFreePtr, memPtr)) { panic_error_0x41() }\n        mstore(64, newFreePtr)\n        mstore(memPtr, length)\n        if gt(add(add(_1, length), 32), dataEnd) { revert(0, 0) }\n        mcopy(add(memPtr, 32), add(_1, 32), length)\n        mstore(add(add(memPtr, length), 32), 0)\n        value1 := memPtr\n    }\n    function abi_encode_tuple_t_address__to_t_address__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n    }\n}",
          "id": 37,
          "language": "Yul",
          "name": "#utility.yul"
        }
      ],
      "linkReferences": {},
      "object": "608060405234801561000f575f5ffd5b506040516103c63803806103c683398101604081905261002e91610248565b8181805161004f576040516330a289cf60e21b815260040160405180910390fd5b6100598282610062565b50505050610317565b61006b826100c0565b6040516001600160a01b038316907fbc7cd75a20ee27fd9adebab32041f755214dbc6bffa90cc0225b39da2e5c2d3b905f90a28051156100b4576100af828261013b565b505050565b6100bc6101dc565b5050565b806001600160a01b03163b5f036100fa57604051634c9c8ce360e01b81526001600160a01b03821660048201526024015b60405180910390fd5b7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc80546001600160a01b0319166001600160a01b0392909216919091179055565b60605f61014884846101fd565b905080801561016957505f3d118061016957505f846001600160a01b03163b115b1561017e57610176610210565b9150506101d6565b80156101a857604051639996b31560e01b81526001600160a01b03851660048201526024016100f1565b3d156101bb576101b6610229565b6101d4565b60405163d6bda27560e01b815260040160405180910390fd5b505b92915050565b34156101fb5760405163b398979f60e01b815260040160405180910390fd5b565b5f5f5f835160208501865af49392505050565b6040513d81523d5f602083013e3d602001810160405290565b6040513d5f823e3d81fd5b634e487b7160e01b5f52604160045260245ffd5b5f5f60408385031215610259575f5ffd5b82516001600160a01b038116811461026f575f5ffd5b60208401519092506001600160401b0381111561028a575f5ffd5b8301601f8101851361029a575f5ffd5b80516001600160401b038111156102b3576102b3610234565b604051601f8201601f19908116603f011681016001600160401b03811182821017156102e1576102e1610234565b6040528181528282016020018710156102f8575f5ffd5b8160208401602083015e5f602083830101528093505050509250929050565b60a3806103235f395ff3fe6080604052600a600c565b005b60186014601a565b6050565b565b5f604b7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc546001600160a01b031690565b905090565b365f5f375f5f365f845af43d5f5f3e8080156069573d5ff35b3d5ffdfea2646970667358221220ba19282aa4cda1f506d2c69d97622873b1e321d5846f11d8bb473f4fad4c817c64736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH2 0xF JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x40 MLOAD PUSH2 0x3C6 CODESIZE SUB DUP1 PUSH2 0x3C6 DUP4 CODECOPY DUP2 ADD PUSH1 0x40 DUP2 SWAP1 MSTORE PUSH2 0x2E SWAP2 PUSH2 0x248 JUMP JUMPDEST DUP2 DUP2 DUP1 MLOAD PUSH2 0x4F JUMPI PUSH1 0x40 MLOAD PUSH4 0x30A289CF PUSH1 0xE2 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0x59 DUP3 DUP3 PUSH2 0x62 JUMP JUMPDEST POP POP POP POP PUSH2 0x317 JUMP JUMPDEST PUSH2 0x6B DUP3 PUSH2 0xC0 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND SWAP1 PUSH32 0xBC7CD75A20EE27FD9ADEBAB32041F755214DBC6BFFA90CC0225B39DA2E5C2D3B SWAP1 PUSH0 SWAP1 LOG2 DUP1 MLOAD ISZERO PUSH2 0xB4 JUMPI PUSH2 0xAF DUP3 DUP3 PUSH2 0x13B JUMP JUMPDEST POP POP POP JUMP JUMPDEST PUSH2 0xBC PUSH2 0x1DC JUMP JUMPDEST POP POP JUMP JUMPDEST DUP1 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND EXTCODESIZE PUSH0 SUB PUSH2 0xFA JUMPI PUSH1 0x40 MLOAD PUSH4 0x4C9C8CE3 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH32 0x360894A13BA1A3210667C828492DB98DCA3E2076CC3735A920A3CA505D382BBC DUP1 SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB NOT AND PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP3 SWAP1 SWAP3 AND SWAP2 SWAP1 SWAP2 OR SWAP1 SSTORE JUMP JUMPDEST PUSH1 0x60 PUSH0 PUSH2 0x148 DUP5 DUP5 PUSH2 0x1FD JUMP JUMPDEST SWAP1 POP DUP1 DUP1 ISZERO PUSH2 0x169 JUMPI POP PUSH0 RETURNDATASIZE GT DUP1 PUSH2 0x169 JUMPI POP PUSH0 DUP5 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND EXTCODESIZE GT JUMPDEST ISZERO PUSH2 0x17E JUMPI PUSH2 0x176 PUSH2 0x210 JUMP JUMPDEST SWAP2 POP POP PUSH2 0x1D6 JUMP JUMPDEST DUP1 ISZERO PUSH2 0x1A8 JUMPI PUSH1 0x40 MLOAD PUSH4 0x9996B315 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP6 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0xF1 JUMP JUMPDEST RETURNDATASIZE ISZERO PUSH2 0x1BB JUMPI PUSH2 0x1B6 PUSH2 0x229 JUMP JUMPDEST PUSH2 0x1D4 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH4 0xD6BDA275 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST POP JUMPDEST SWAP3 SWAP2 POP POP JUMP JUMPDEST CALLVALUE ISZERO PUSH2 0x1FB JUMPI PUSH1 0x40 MLOAD PUSH4 0xB398979F PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST JUMP JUMPDEST PUSH0 PUSH0 PUSH0 DUP4 MLOAD PUSH1 0x20 DUP6 ADD DUP7 GAS DELEGATECALL SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH1 0x40 MLOAD RETURNDATASIZE DUP2 MSTORE RETURNDATASIZE PUSH0 PUSH1 0x20 DUP4 ADD RETURNDATACOPY RETURNDATASIZE PUSH1 0x20 ADD DUP2 ADD PUSH1 0x40 MSTORE SWAP1 JUMP JUMPDEST PUSH1 0x40 MLOAD RETURNDATASIZE PUSH0 DUP3 RETURNDATACOPY RETURNDATASIZE DUP2 REVERT JUMPDEST PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x41 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x259 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP3 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND DUP2 EQ PUSH2 0x26F JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH1 0x20 DUP5 ADD MLOAD SWAP1 SWAP3 POP PUSH1 0x1 PUSH1 0x1 PUSH1 0x40 SHL SUB DUP2 GT ISZERO PUSH2 0x28A JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP4 ADD PUSH1 0x1F DUP2 ADD DUP6 SGT PUSH2 0x29A JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0x40 SHL SUB DUP2 GT ISZERO PUSH2 0x2B3 JUMPI PUSH2 0x2B3 PUSH2 0x234 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1F DUP3 ADD PUSH1 0x1F NOT SWAP1 DUP2 AND PUSH1 0x3F ADD AND DUP2 ADD PUSH1 0x1 PUSH1 0x1 PUSH1 0x40 SHL SUB DUP2 GT DUP3 DUP3 LT OR ISZERO PUSH2 0x2E1 JUMPI PUSH2 0x2E1 PUSH2 0x234 JUMP JUMPDEST PUSH1 0x40 MSTORE DUP2 DUP2 MSTORE DUP3 DUP3 ADD PUSH1 0x20 ADD DUP8 LT ISZERO PUSH2 0x2F8 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 PUSH1 0x20 DUP5 ADD PUSH1 0x20 DUP4 ADD MCOPY PUSH0 PUSH1 0x20 DUP4 DUP4 ADD ADD MSTORE DUP1 SWAP4 POP POP POP POP SWAP3 POP SWAP3 SWAP1 POP JUMP JUMPDEST PUSH1 0xA3 DUP1 PUSH2 0x323 PUSH0 CODECOPY PUSH0 RETURN INVALID PUSH1 0x80 PUSH1 0x40 MSTORE PUSH1 0xA PUSH1 0xC JUMP JUMPDEST STOP JUMPDEST PUSH1 0x18 PUSH1 0x14 PUSH1 0x1A JUMP JUMPDEST PUSH1 0x50 JUMP JUMPDEST JUMP JUMPDEST PUSH0 PUSH1 0x4B PUSH32 0x360894A13BA1A3210667C828492DB98DCA3E2076CC3735A920A3CA505D382BBC SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 JUMP JUMPDEST SWAP1 POP SWAP1 JUMP JUMPDEST CALLDATASIZE PUSH0 PUSH0 CALLDATACOPY PUSH0 PUSH0 CALLDATASIZE PUSH0 DUP5 GAS DELEGATECALL RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY DUP1 DUP1 ISZERO PUSH1 0x69 JUMPI RETURNDATASIZE PUSH0 RETURN JUMPDEST RETURNDATASIZE PUSH0 REVERT INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 0xBA NOT 0x28 0x2A LOG4 0xCD LOG1 CREATE2 MOD 0xD2 0xC6 SWAP14 SWAP8 PUSH3 0x2873B1 0xE3 0x21 0xD5 DUP5 PUSH16 0x11D8BB473F4FAD4C817C64736F6C6343 STOP ADDMOD SHR STOP CALLER ",
      "sourceMap": "258:151:34:-:0;;;300:106;;;;;;;;;;;;;;;;;;;;;;;;;;;;:::i;:::-;377:14;393:4;1563:12:12;;1527:114;;1603:27;;-1:-1:-1;;;1603:27:12;;;;;;;;;;;1527:114;1650:52;1680:14;1696:5;1650:29;:52::i;:::-;1453:256;;300:106:34;;258:151;;2264:344:13;2355:37;2374:17;2355:18;:37::i;:::-;2407:36;;-1:-1:-1;;;;;2407:36:13;;;;;;;;2458:11;;:15;2454:148;;2489:53;2518:17;2537:4;2489:28;:53::i;:::-;;2264:344;;:::o;2454:148::-;2573:18;:16;:18::i;:::-;2264:344;;:::o;1671:281::-;1748:17;-1:-1:-1;;;;;1748:29:13;;1781:1;1748:34;1744:119;;1805:47;;-1:-1:-1;;;1805:47:13;;-1:-1:-1;;;;;1416:32:37;;1805:47:13;;;1398:51:37;1371:18;;1805:47:13;;;;;;;;1744:119;811:66;1872:73;;-1:-1:-1;;;;;;1872:73:13;-1:-1:-1;;;;;1872:73:13;;;;;;;;;;1671:281::o;4691:549:22:-;4774:12;4798;4813:47;4847:6;4855:4;4813:33;:47::i;:::-;4798:62;;4874:7;:72;;;;-1:-1:-1;4918:1:22;4625:16:25;4886:33:22;:59;;;;4944:1;4923:6;-1:-1:-1;;;;;4923:18:22;;:22;4886:59;4870:364;;;4969:25;:23;:25::i;:::-;4962:32;;;;;4870:364;5015:7;5011:223;;;5045:24;;-1:-1:-1;;;5045:24:22;;-1:-1:-1;;;;;1416:32:37;;5045:24:22;;;1398:51:37;1371:18;;5045:24:22;1252:203:37;5011:223:22;4625:16:25;5090:33:22;5086:148;;5139:27;:25;:27::i;:::-;5086:148;;;5204:19;;-1:-1:-1;;;5204:19:22;;;;;;;;;;;5086:148;4788:452;4691:549;;;;;:::o;6135:122:13:-;6185:9;:13;6181:70;;6221:19;;-1:-1:-1;;;6221:19:13;;;;;;;;;;;6181:70;6135:122::o;3419:242:25:-;3502:12;3640:4;3634;3627;3621:11;3614:4;3608;3604:15;3596:6;3589:5;3576:69;3565:80;3419:242;-1:-1:-1;;;3419:242:25:o;4740:334::-;4871:4;4865:11;4904:16;4889:32;;4974:16;4968:4;4961;4949:17;;4934:57;5039:16;5033:4;5029:27;5021:6;5017:40;5011:4;5004:54;4740:334;:::o;5141:223::-;5245:4;5239:11;5289:16;5283:4;5278:3;5263:43;5331:16;5326:3;5319:29;14:127:37;75:10;70:3;66:20;63:1;56:31;106:4;103:1;96:15;130:4;127:1;120:15;146:1101;234:6;242;295:2;283:9;274:7;270:23;266:32;263:52;;;311:1;308;301:12;263:52;337:16;;-1:-1:-1;;;;;382:31:37;;372:42;;362:70;;428:1;425;418:12;362:70;500:2;485:18;;479:25;451:5;;-1:-1:-1;;;;;;516:30:37;;513:50;;;559:1;556;549:12;513:50;582:22;;635:4;627:13;;623:27;-1:-1:-1;613:55:37;;664:1;661;654:12;613:55;691:9;;-1:-1:-1;;;;;712:30:37;;709:56;;;745:18;;:::i;:::-;794:2;788:9;886:2;848:17;;-1:-1:-1;;844:31:37;;;877:2;840:40;836:54;824:67;;-1:-1:-1;;;;;906:34:37;;942:22;;;903:62;900:88;;;968:18;;:::i;:::-;1004:2;997:22;1028;;;1069:15;;;1086:2;1065:24;1062:37;-1:-1:-1;1059:57:37;;;1112:1;1109;1102:12;1059:57;1161:6;1156:2;1152;1148:11;1143:2;1135:6;1131:15;1125:43;1214:1;1209:2;1200:6;1192;1188:19;1184:28;1177:39;1235:6;1225:16;;;;;146:1101;;;;;:::o;1252:203::-;258:151:34;;;;;;"
    },
    "deployedBytecode": {
      "functionDebugData": {
        "@_1345": {
          "entryPoint": null,
          "id": 1345,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_delegate_1321": {
          "entryPoint": 80,
          "id": 1321,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@_fallback_1337": {
          "entryPoint": 12,
          "id": 1337,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@_implementation_1006": {
          "entryPoint": 26,
          "id": 1006,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@getAddressSlot_3613": {
          "entryPoint": null,
          "id": 3613,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@getImplementation_1062": {
          "entryPoint": null,
          "id": 1062,
          "parameterSlots": 0,
          "returnSlots": 1
        }
      },
      "generatedSources": [],
      "immutableReferences": {},
      "linkReferences": {},
      "object": "6080604052600a600c565b005b60186014601a565b6050565b565b5f604b7f360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc546001600160a01b031690565b905090565b365f5f375f5f365f845af43d5f5f3e8080156069573d5ff35b3d5ffdfea2646970667358221220ba19282aa4cda1f506d2c69d97622873b1e321d5846f11d8bb473f4fad4c817c64736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE PUSH1 0xA PUSH1 0xC JUMP JUMPDEST STOP JUMPDEST PUSH1 0x18 PUSH1 0x14 PUSH1 0x1A JUMP JUMPDEST PUSH1 0x50 JUMP JUMPDEST JUMP JUMPDEST PUSH0 PUSH1 0x4B PUSH32 0x360894A13BA1A3210667C828492DB98DCA3E2076CC3735A920A3CA505D382BBC SLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 JUMP JUMPDEST SWAP1 POP SWAP1 JUMP JUMPDEST CALLDATASIZE PUSH0 PUSH0 CALLDATACOPY PUSH0 PUSH0 CALLDATASIZE PUSH0 DUP5 GAS DELEGATECALL RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY DUP1 DUP1 ISZERO PUSH1 0x69 JUMPI RETURNDATASIZE PUSH0 RETURN JUMPDEST RETURNDATASIZE PUSH0 REVERT INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 0xBA NOT 0x28 0x2A LOG4 0xCD LOG1 CREATE2 MOD 0xD2 0xC6 SWAP14 SWAP8 PUSH3 0x2873B1 0xE3 0x21 0xD5 DUP5 PUSH16 0x11D8BB473F4FAD4C817C64736F6C6343 STOP ADDMOD SHR STOP CALLER ",
      "sourceMap": "258:151:34:-:0;;;2676:11:14;:9;:11::i;:::-;258:151:34;2350:83:14;2398:28;2408:17;:15;:17::i;:::-;2398:9;:28::i;:::-;2350:83::o;2078:132:12:-;2145:7;2171:32;811:66:13;1519:53;-1:-1:-1;;;;;1519:53:13;;1441:138;2171:32:12;2164:39;;2078:132;:::o;949:922:14:-;1293:14;1287:4;1281;1268:40;1513:4;1507;1491:14;1485:4;1469:14;1462:5;1449:69;1598:16;1592:4;1586;1571:44;1636:6;1703:69;;;;1824:16;1818:4;1811:30;1703:69;1741:16;1735:4;1728:30"
    },
    "gasEstimates": {
      "creation": {
        "codeDepositCost": "32600",
        "executionCost": "infinite",
        "totalCost": "infinite"
      },
      "external": {
        "": "infinite"
      }
    },
    "methodIdentifiers": {}
  },
  "metadata": "{\"compiler\":{\"version\":\"0.8.28+commit.7893614a\"},\"language\":\"Solidity\",\"output\":{\"abi\":[{\"inputs\":[{\"internalType\":\"address\",\"name\":\"implementation\",\"type\":\"address\"},{\"internalType\":\"bytes\",\"name\":\"data\",\"type\":\"bytes\"}],\"stateMutability\":\"nonpayable\",\"type\":\"constructor\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"target\",\"type\":\"address\"}],\"name\":\"AddressEmptyCode\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"implementation\",\"type\":\"address\"}],\"name\":\"ERC1967InvalidImplementation\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"ERC1967NonPayable\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"ERC1967ProxyUninitialized\",\"type\":\"error\"},{\"inputs\":[],\"name\":\"FailedCall\",\"type\":\"error\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"address\",\"name\":\"implementation\",\"type\":\"address\"}],\"name\":\"Upgraded\",\"type\":\"event\"},{\"stateMutability\":\"payable\",\"type\":\"fallback\"}],\"devdoc\":{\"errors\":{\"AddressEmptyCode(address)\":[{\"details\":\"There's no code at `target` (it is not a contract).\"}],\"ERC1967InvalidImplementation(address)\":[{\"details\":\"The `implementation` of the proxy is invalid.\"}],\"ERC1967NonPayable()\":[{\"details\":\"An upgrade function sees `msg.value > 0` that may be lost.\"}],\"ERC1967ProxyUninitialized()\":[{\"details\":\"The proxy is left uninitialized.\"}],\"FailedCall()\":[{\"details\":\"A call to an address target failed. The target may have reverted.\"}]},\"events\":{\"Upgraded(address)\":{\"details\":\"Emitted when the implementation is upgraded.\"}},\"kind\":\"dev\",\"methods\":{},\"title\":\"TestProxy\",\"version\":1},\"userdoc\":{\"kind\":\"user\",\"methods\":{},\"notice\":\"Re-export of ERC1967Proxy so Hardhat generates an artifact for it.\",\"version\":1}},\"settings\":{\"compilationTarget\":{\"project/contracts/test/TestProxy.sol\":\"TestProxy\"},\"evmVersion\":\"cancun\",\"libraries\":{},\"metadata\":{\"bytecodeHash\":\"ipfs\",\"useLiteralContent\":true},\"optimizer\":{\"enabled\":true,\"runs\":200},\"remappings\":[\"npm/@openzeppelin/contracts-upgradeable@5.6.1/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\",\"project/:@openzeppelin/contracts-upgradeable/=npm/@openzeppelin/contracts-upgradeable@5.6.1/\",\"project/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\"]},\"sources\":{\"npm/@openzeppelin/contracts@5.6.1/interfaces/IERC1967.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (interfaces/IERC1967.sol)\\n\\npragma solidity >=0.4.11;\\n\\n/**\\n * @dev ERC-1967: Proxy Storage Slots. This interface contains the events defined in the ERC.\\n */\\ninterface IERC1967 {\\n    /**\\n     * @dev Emitted when the implementation is upgraded.\\n     */\\n    event Upgraded(address indexed implementation);\\n\\n    /**\\n     * @dev Emitted when the admin account has changed.\\n     */\\n    event AdminChanged(address previousAdmin, address newAdmin);\\n\\n    /**\\n     * @dev Emitted when the beacon is changed.\\n     */\\n    event BeaconUpgraded(address indexed beacon);\\n}\\n\",\"keccak256\":\"0xbf2aefe54b76d7f7bcd4f6da1080b7b1662611937d870b880db584d09cea56b5\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/proxy/ERC1967/ERC1967Proxy.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.6.0) (proxy/ERC1967/ERC1967Proxy.sol)\\n\\npragma solidity ^0.8.22;\\n\\nimport {Proxy} from \\\"../Proxy.sol\\\";\\nimport {ERC1967Utils} from \\\"./ERC1967Utils.sol\\\";\\n\\n/**\\n * @dev This contract implements an upgradeable proxy. It is upgradeable because calls are delegated to an\\n * implementation address that can be changed. This address is stored in storage in the location specified by\\n * https://eips.ethereum.org/EIPS/eip-1967[ERC-1967], so that it doesn't conflict with the storage layout of the\\n * implementation behind the proxy.\\n */\\ncontract ERC1967Proxy is Proxy {\\n    /**\\n     * @dev The proxy is left uninitialized.\\n     */\\n    error ERC1967ProxyUninitialized();\\n\\n    /**\\n     * @dev Initializes the upgradeable proxy with an initial implementation specified by `implementation`.\\n     *\\n     * Provided `_data` is passed in a delegate call to `implementation`. This will typically be an encoded function\\n     * call, and allows initializing the storage of the proxy like a Solidity constructor. By default construction\\n     * will fail if `_data` is empty. This behavior can be overridden using a custom {_unsafeAllowUninitialized} that\\n     * returns true. In that case, empty `_data` is ignored and no delegate call to the implementation is performed\\n     * during construction.\\n     *\\n     * Requirements:\\n     *\\n     * - If `data` is empty, `msg.value` must be zero.\\n     */\\n    constructor(address implementation, bytes memory _data) payable {\\n        if (!_unsafeAllowUninitialized() && _data.length == 0) {\\n            revert ERC1967ProxyUninitialized();\\n        }\\n        ERC1967Utils.upgradeToAndCall(implementation, _data);\\n    }\\n\\n    /**\\n     * @dev Returns the current implementation address.\\n     *\\n     * TIP: To get this value clients can read directly from the storage slot shown below (specified by ERC-1967) using\\n     * the https://eth.wiki/json-rpc/API#eth_getstorageat[`eth_getStorageAt`] RPC call.\\n     * `0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc`\\n     */\\n    function _implementation() internal view virtual override returns (address) {\\n        return ERC1967Utils.getImplementation();\\n    }\\n\\n    /**\\n     * @dev Returns whether the proxy can be left uninitialized.\\n     *\\n     * NOTE: Override this function to allow the proxy to be left uninitialized.\\n     * Consider uninitialized proxies might be susceptible to man-in-the-middle threats\\n     * where the proxy is replaced with a malicious one.\\n     */\\n    function _unsafeAllowUninitialized() internal pure virtual returns (bool) {\\n        return false;\\n    }\\n}\\n\",\"keccak256\":\"0x0ba33f46520b83144086db1c93072c12228edc7cc70a9edd09b530f5a40ce440\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/proxy/ERC1967/ERC1967Utils.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.6.0) (proxy/ERC1967/ERC1967Utils.sol)\\n\\npragma solidity ^0.8.21;\\n\\nimport {IBeacon} from \\\"../beacon/IBeacon.sol\\\";\\nimport {IERC1967} from \\\"../../interfaces/IERC1967.sol\\\";\\nimport {Address} from \\\"../../utils/Address.sol\\\";\\nimport {StorageSlot} from \\\"../../utils/StorageSlot.sol\\\";\\n\\n/**\\n * @dev This library provides getters and event emitting update functions for\\n * https://eips.ethereum.org/EIPS/eip-1967[ERC-1967] slots.\\n */\\nlibrary ERC1967Utils {\\n    /**\\n     * @dev Storage slot with the address of the current implementation.\\n     * This is the keccak-256 hash of \\\"eip1967.proxy.implementation\\\" subtracted by 1.\\n     */\\n    // solhint-disable-next-line private-vars-leading-underscore\\n    bytes32 internal constant IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;\\n\\n    /**\\n     * @dev The `implementation` of the proxy is invalid.\\n     */\\n    error ERC1967InvalidImplementation(address implementation);\\n\\n    /**\\n     * @dev The `admin` of the proxy is invalid.\\n     */\\n    error ERC1967InvalidAdmin(address admin);\\n\\n    /**\\n     * @dev The `beacon` of the proxy is invalid.\\n     */\\n    error ERC1967InvalidBeacon(address beacon);\\n\\n    /**\\n     * @dev An upgrade function sees `msg.value > 0` that may be lost.\\n     */\\n    error ERC1967NonPayable();\\n\\n    /**\\n     * @dev Returns the current implementation address.\\n     */\\n    function getImplementation() internal view returns (address) {\\n        return StorageSlot.getAddressSlot(IMPLEMENTATION_SLOT).value;\\n    }\\n\\n    /**\\n     * @dev Stores a new address in the ERC-1967 implementation slot.\\n     */\\n    function _setImplementation(address newImplementation) private {\\n        if (newImplementation.code.length == 0) {\\n            revert ERC1967InvalidImplementation(newImplementation);\\n        }\\n        StorageSlot.getAddressSlot(IMPLEMENTATION_SLOT).value = newImplementation;\\n    }\\n\\n    /**\\n     * @dev Performs implementation upgrade with additional setup call if data is nonempty.\\n     * This function is payable only if the setup call is performed, otherwise `msg.value` is rejected\\n     * to avoid stuck value in the contract.\\n     *\\n     * Emits an {IERC1967-Upgraded} event.\\n     */\\n    function upgradeToAndCall(address newImplementation, bytes memory data) internal {\\n        _setImplementation(newImplementation);\\n        emit IERC1967.Upgraded(newImplementation);\\n\\n        if (data.length > 0) {\\n            Address.functionDelegateCall(newImplementation, data);\\n        } else {\\n            _checkNonPayable();\\n        }\\n    }\\n\\n    /**\\n     * @dev Storage slot with the admin of the contract.\\n     * This is the keccak-256 hash of \\\"eip1967.proxy.admin\\\" subtracted by 1.\\n     */\\n    // solhint-disable-next-line private-vars-leading-underscore\\n    bytes32 internal constant ADMIN_SLOT = 0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103;\\n\\n    /**\\n     * @dev Returns the current admin.\\n     *\\n     * TIP: To get this value clients can read directly from the storage slot shown below (specified by ERC-1967) using\\n     * the https://ethereum.org/developers/docs/apis/json-rpc/#eth_getstorageat[`eth_getStorageAt`] RPC call.\\n     * `0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103`\\n     */\\n    function getAdmin() internal view returns (address) {\\n        return StorageSlot.getAddressSlot(ADMIN_SLOT).value;\\n    }\\n\\n    /**\\n     * @dev Stores a new address in the ERC-1967 admin slot.\\n     */\\n    function _setAdmin(address newAdmin) private {\\n        if (newAdmin == address(0)) {\\n            revert ERC1967InvalidAdmin(address(0));\\n        }\\n        StorageSlot.getAddressSlot(ADMIN_SLOT).value = newAdmin;\\n    }\\n\\n    /**\\n     * @dev Changes the admin of the proxy.\\n     *\\n     * Emits an {IERC1967-AdminChanged} event.\\n     */\\n    function changeAdmin(address newAdmin) internal {\\n        emit IERC1967.AdminChanged(getAdmin(), newAdmin);\\n        _setAdmin(newAdmin);\\n    }\\n\\n    /**\\n     * @dev The storage slot of the UpgradeableBeacon contract which defines the implementation for this proxy.\\n     * This is the keccak-256 hash of \\\"eip1967.proxy.beacon\\\" subtracted by 1.\\n     */\\n    // solhint-disable-next-line private-vars-leading-underscore\\n    bytes32 internal constant BEACON_SLOT = 0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50;\\n\\n    /**\\n     * @dev Returns the current beacon.\\n     */\\n    function getBeacon() internal view returns (address) {\\n        return StorageSlot.getAddressSlot(BEACON_SLOT).value;\\n    }\\n\\n    /**\\n     * @dev Stores a new beacon in the ERC-1967 beacon slot.\\n     */\\n    function _setBeacon(address newBeacon) private {\\n        if (newBeacon.code.length == 0) {\\n            revert ERC1967InvalidBeacon(newBeacon);\\n        }\\n\\n        StorageSlot.getAddressSlot(BEACON_SLOT).value = newBeacon;\\n\\n        address beaconImplementation = IBeacon(newBeacon).implementation();\\n        if (beaconImplementation.code.length == 0) {\\n            revert ERC1967InvalidImplementation(beaconImplementation);\\n        }\\n    }\\n\\n    /**\\n     * @dev Change the beacon and trigger a setup call if data is nonempty.\\n     * This function is payable only if the setup call is performed, otherwise `msg.value` is rejected\\n     * to avoid stuck value in the contract.\\n     *\\n     * Emits an {IERC1967-BeaconUpgraded} event.\\n     *\\n     * CAUTION: Invoking this function has no effect on an instance of {BeaconProxy} since v5, since\\n     * it uses an immutable beacon without looking at the value of the ERC-1967 beacon slot for\\n     * efficiency.\\n     */\\n    function upgradeBeaconToAndCall(address newBeacon, bytes memory data) internal {\\n        _setBeacon(newBeacon);\\n        emit IERC1967.BeaconUpgraded(newBeacon);\\n\\n        if (data.length > 0) {\\n            Address.functionDelegateCall(IBeacon(newBeacon).implementation(), data);\\n        } else {\\n            _checkNonPayable();\\n        }\\n    }\\n\\n    /**\\n     * @dev Reverts if `msg.value` is not zero. It can be used to avoid `msg.value` stuck in the contract\\n     * if an upgrade doesn't perform an initialization call.\\n     */\\n    function _checkNonPayable() private {\\n        if (msg.value > 0) {\\n            revert ERC1967NonPayable();\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0x3d8b816f00b4cabe9a9fb7e84908ef785d6e5b0ef988bcd3c52fe811b4559686\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/proxy/Proxy.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.5.0) (proxy/Proxy.sol)\\n\\npragma solidity ^0.8.20;\\n\\n/**\\n * @dev This abstract contract provides a fallback function that delegates all calls to another contract using the EVM\\n * instruction `delegatecall`. We refer to the second contract as the _implementation_ behind the proxy, and it has to\\n * be specified by overriding the virtual {_implementation} function.\\n *\\n * Additionally, delegation to the implementation can be triggered manually through the {_fallback} function, or to a\\n * different contract through the {_delegate} function.\\n *\\n * The success and return data of the delegated call will be returned back to the caller of the proxy.\\n */\\nabstract contract Proxy {\\n    /**\\n     * @dev Delegates the current call to `implementation`.\\n     *\\n     * This function does not return to its internal call site, it will return directly to the external caller.\\n     */\\n    function _delegate(address implementation) internal virtual {\\n        assembly {\\n            // Copy msg.data. We take full control of memory in this inline assembly\\n            // block because it will not return to Solidity code. We overwrite the\\n            // Solidity scratch pad at memory position 0.\\n            calldatacopy(0x00, 0x00, calldatasize())\\n\\n            // Call the implementation.\\n            // out and outsize are 0 because we don't know the size yet.\\n            let result := delegatecall(gas(), implementation, 0x00, calldatasize(), 0x00, 0x00)\\n\\n            // Copy the returned data.\\n            returndatacopy(0x00, 0x00, returndatasize())\\n\\n            switch result\\n            // delegatecall returns 0 on error.\\n            case 0 {\\n                revert(0x00, returndatasize())\\n            }\\n            default {\\n                return(0x00, returndatasize())\\n            }\\n        }\\n    }\\n\\n    /**\\n     * @dev This is a virtual function that should be overridden so it returns the address to which the fallback\\n     * function and {_fallback} should delegate.\\n     */\\n    function _implementation() internal view virtual returns (address);\\n\\n    /**\\n     * @dev Delegates the current call to the address returned by `_implementation()`.\\n     *\\n     * This function does not return to its internal call site, it will return directly to the external caller.\\n     */\\n    function _fallback() internal virtual {\\n        _delegate(_implementation());\\n    }\\n\\n    /**\\n     * @dev Fallback function that delegates calls to the address returned by `_implementation()`. Will run if no other\\n     * function in the contract matches the call data.\\n     */\\n    fallback() external payable virtual {\\n        _fallback();\\n    }\\n}\\n\",\"keccak256\":\"0x80935e4fae2c414f4e7789e13a820d06901182a5733ab006f8d68b5b09db993f\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/proxy/beacon/IBeacon.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (proxy/beacon/IBeacon.sol)\\n\\npragma solidity >=0.4.16;\\n\\n/**\\n * @dev This is the interface that {BeaconProxy} expects of its beacon.\\n */\\ninterface IBeacon {\\n    /**\\n     * @dev Must return an address that can be used as a delegate call target.\\n     *\\n     * {UpgradeableBeacon} will check that this address is a contract.\\n     */\\n    function implementation() external view returns (address);\\n}\\n\",\"keccak256\":\"0x20462ddb2665e9521372c76b001d0ce196e59dbbd989de9af5576cad0bd5628b\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/utils/Address.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.5.0) (utils/Address.sol)\\n\\npragma solidity ^0.8.20;\\n\\nimport {Errors} from \\\"./Errors.sol\\\";\\nimport {LowLevelCall} from \\\"./LowLevelCall.sol\\\";\\n\\n/**\\n * @dev Collection of functions related to the address type\\n */\\nlibrary Address {\\n    /**\\n     * @dev There's no code at `target` (it is not a contract).\\n     */\\n    error AddressEmptyCode(address target);\\n\\n    /**\\n     * @dev Replacement for Solidity's `transfer`: sends `amount` wei to\\n     * `recipient`, forwarding all available gas and reverting on errors.\\n     *\\n     * https://eips.ethereum.org/EIPS/eip-1884[EIP1884] increases the gas cost\\n     * of certain opcodes, possibly making contracts go over the 2300 gas limit\\n     * imposed by `transfer`, making them unable to receive funds via\\n     * `transfer`. {sendValue} removes this limitation.\\n     *\\n     * https://consensys.net/diligence/blog/2019/09/stop-using-soliditys-transfer-now/[Learn more].\\n     *\\n     * IMPORTANT: because control is transferred to `recipient`, care must be\\n     * taken to not create reentrancy vulnerabilities. Consider using\\n     * {ReentrancyGuard} or the\\n     * https://solidity.readthedocs.io/en/v0.8.20/security-considerations.html#use-the-checks-effects-interactions-pattern[checks-effects-interactions pattern].\\n     */\\n    function sendValue(address payable recipient, uint256 amount) internal {\\n        if (address(this).balance < amount) {\\n            revert Errors.InsufficientBalance(address(this).balance, amount);\\n        }\\n        if (LowLevelCall.callNoReturn(recipient, amount, \\\"\\\")) {\\n            // call successful, nothing to do\\n            return;\\n        } else if (LowLevelCall.returnDataSize() > 0) {\\n            LowLevelCall.bubbleRevert();\\n        } else {\\n            revert Errors.FailedCall();\\n        }\\n    }\\n\\n    /**\\n     * @dev Performs a Solidity function call using a low level `call`. A\\n     * plain `call` is an unsafe replacement for a function call: use this\\n     * function instead.\\n     *\\n     * If `target` reverts with a revert reason or custom error, it is bubbled\\n     * up by this function (like regular Solidity function calls). However, if\\n     * the call reverted with no returned reason, this function reverts with a\\n     * {Errors.FailedCall} error.\\n     *\\n     * Returns the raw returned data. To convert to the expected return value,\\n     * use https://solidity.readthedocs.io/en/latest/units-and-global-variables.html?highlight=abi.decode#abi-encoding-and-decoding-functions[`abi.decode`].\\n     *\\n     * Requirements:\\n     *\\n     * - `target` must be a contract.\\n     * - calling `target` with `data` must not revert.\\n     */\\n    function functionCall(address target, bytes memory data) internal returns (bytes memory) {\\n        return functionCallWithValue(target, data, 0);\\n    }\\n\\n    /**\\n     * @dev Same as {xref-Address-functionCall-address-bytes-}[`functionCall`],\\n     * but also transferring `value` wei to `target`.\\n     *\\n     * Requirements:\\n     *\\n     * - the calling contract must have an ETH balance of at least `value`.\\n     * - the called Solidity function must be `payable`.\\n     */\\n    function functionCallWithValue(address target, bytes memory data, uint256 value) internal returns (bytes memory) {\\n        if (address(this).balance < value) {\\n            revert Errors.InsufficientBalance(address(this).balance, value);\\n        }\\n        bool success = LowLevelCall.callNoReturn(target, value, data);\\n        if (success && (LowLevelCall.returnDataSize() > 0 || target.code.length > 0)) {\\n            return LowLevelCall.returnData();\\n        } else if (success) {\\n            revert AddressEmptyCode(target);\\n        } else if (LowLevelCall.returnDataSize() > 0) {\\n            LowLevelCall.bubbleRevert();\\n        } else {\\n            revert Errors.FailedCall();\\n        }\\n    }\\n\\n    /**\\n     * @dev Same as {xref-Address-functionCall-address-bytes-}[`functionCall`],\\n     * but performing a static call.\\n     */\\n    function functionStaticCall(address target, bytes memory data) internal view returns (bytes memory) {\\n        bool success = LowLevelCall.staticcallNoReturn(target, data);\\n        if (success && (LowLevelCall.returnDataSize() > 0 || target.code.length > 0)) {\\n            return LowLevelCall.returnData();\\n        } else if (success) {\\n            revert AddressEmptyCode(target);\\n        } else if (LowLevelCall.returnDataSize() > 0) {\\n            LowLevelCall.bubbleRevert();\\n        } else {\\n            revert Errors.FailedCall();\\n        }\\n    }\\n\\n    /**\\n     * @dev Same as {xref-Address-functionCall-address-bytes-}[`functionCall`],\\n     * but performing a delegate call.\\n     */\\n    function functionDelegateCall(address target, bytes memory data) internal returns (bytes memory) {\\n        bool success = LowLevelCall.delegatecallNoReturn(target, data);\\n        if (success && (LowLevelCall.returnDataSize() > 0 || target.code.length > 0)) {\\n            return LowLevelCall.returnData();\\n        } else if (success) {\\n            revert AddressEmptyCode(target);\\n        } else if (LowLevelCall.returnDataSize() > 0) {\\n            LowLevelCall.bubbleRevert();\\n        } else {\\n            revert Errors.FailedCall();\\n        }\\n    }\\n\\n    /**\\n     * @dev Tool to verify that a low level call to smart-contract was successful, and reverts if the target\\n     * was not a contract or bubbling up the revert reason (falling back to {Errors.FailedCall}) in case\\n     * of an unsuccessful call.\\n     *\\n     * NOTE: This function is DEPRECATED and may be removed in the next major release.\\n     */\\n    function verifyCallResultFromTarget(\\n        address target,\\n        bool success,\\n        bytes memory returndata\\n    ) internal view returns (bytes memory) {\\n        // only check if target is a contract if the call was successful and the return data is empty\\n        // otherwise we already know that it was a contract\\n        if (success && (returndata.length > 0 || target.code.length > 0)) {\\n            return returndata;\\n        } else if (success) {\\n            revert AddressEmptyCode(target);\\n        } else if (returndata.length > 0) {\\n            LowLevelCall.bubbleRevert(returndata);\\n        } else {\\n            revert Errors.FailedCall();\\n        }\\n    }\\n\\n    /**\\n     * @dev Tool to verify that a low level call was successful, and reverts if it wasn't, either by bubbling the\\n     * revert reason or with a default {Errors.FailedCall} error.\\n     */\\n    function verifyCallResult(bool success, bytes memory returndata) internal pure returns (bytes memory) {\\n        if (success) {\\n            return returndata;\\n        } else if (returndata.length > 0) {\\n            LowLevelCall.bubbleRevert(returndata);\\n        } else {\\n            revert Errors.FailedCall();\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0x0fa9e0d3a859900b5a46f70a03c73adf259603d5e05027a37fe0b45529d85346\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/utils/Errors.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.1.0) (utils/Errors.sol)\\n\\npragma solidity ^0.8.20;\\n\\n/**\\n * @dev Collection of common custom errors used in multiple contracts\\n *\\n * IMPORTANT: Backwards compatibility is not guaranteed in future versions of the library.\\n * It is recommended to avoid relying on the error API for critical functionality.\\n *\\n * _Available since v5.1._\\n */\\nlibrary Errors {\\n    /**\\n     * @dev The ETH balance of the account is not enough to perform the operation.\\n     */\\n    error InsufficientBalance(uint256 balance, uint256 needed);\\n\\n    /**\\n     * @dev A call to an address target failed. The target may have reverted.\\n     */\\n    error FailedCall();\\n\\n    /**\\n     * @dev The deployment failed.\\n     */\\n    error FailedDeployment();\\n\\n    /**\\n     * @dev A necessary precompile is missing.\\n     */\\n    error MissingPrecompile(address);\\n}\\n\",\"keccak256\":\"0x6afa713bfd42cf0f7656efa91201007ac465e42049d7de1d50753a373648c123\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/utils/LowLevelCall.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.6.0) (utils/LowLevelCall.sol)\\n\\npragma solidity ^0.8.20;\\n\\n/**\\n * @dev Library of low level call functions that implement different calling strategies to deal with the return data.\\n *\\n * WARNING: Using this library requires an advanced understanding of Solidity and how the EVM works. It is recommended\\n * to use the {Address} library instead.\\n */\\nlibrary LowLevelCall {\\n    /// @dev Performs a Solidity function call using a low level `call` and ignoring the return data.\\n    function callNoReturn(address target, bytes memory data) internal returns (bool success) {\\n        return callNoReturn(target, 0, data);\\n    }\\n\\n    /// @dev Same as {callNoReturn-address-bytes}, but allows specifying the value to be sent in the call.\\n    function callNoReturn(address target, uint256 value, bytes memory data) internal returns (bool success) {\\n        assembly (\\\"memory-safe\\\") {\\n            success := call(gas(), target, value, add(data, 0x20), mload(data), 0x00, 0x00)\\n        }\\n    }\\n\\n    /// @dev Performs a Solidity function call using a low level `call` and returns the first 64 bytes of the result\\n    /// in the scratch space of memory. Useful for functions that return a tuple with two single-word values.\\n    ///\\n    /// WARNING: Do not assume that the results are zero if `success` is false. Memory can be already allocated\\n    /// and this function doesn't zero it out.\\n    function callReturn64Bytes(\\n        address target,\\n        bytes memory data\\n    ) internal returns (bool success, bytes32 result1, bytes32 result2) {\\n        return callReturn64Bytes(target, 0, data);\\n    }\\n\\n    /// @dev Same as {callReturn64Bytes-address-bytes}, but allows specifying the value to be sent in the call.\\n    function callReturn64Bytes(\\n        address target,\\n        uint256 value,\\n        bytes memory data\\n    ) internal returns (bool success, bytes32 result1, bytes32 result2) {\\n        assembly (\\\"memory-safe\\\") {\\n            success := call(gas(), target, value, add(data, 0x20), mload(data), 0x00, 0x40)\\n            result1 := mload(0x00)\\n            result2 := mload(0x20)\\n        }\\n    }\\n\\n    /// @dev Performs a Solidity function call using a low level `staticcall` and ignoring the return data.\\n    function staticcallNoReturn(address target, bytes memory data) internal view returns (bool success) {\\n        assembly (\\\"memory-safe\\\") {\\n            success := staticcall(gas(), target, add(data, 0x20), mload(data), 0x00, 0x00)\\n        }\\n    }\\n\\n    /// @dev Performs a Solidity function call using a low level `staticcall` and returns the first 64 bytes of the result\\n    /// in the scratch space of memory. Useful for functions that return a tuple with two single-word values.\\n    ///\\n    /// WARNING: Do not assume that the results are zero if `success` is false. Memory can be already allocated\\n    /// and this function doesn't zero it out.\\n    function staticcallReturn64Bytes(\\n        address target,\\n        bytes memory data\\n    ) internal view returns (bool success, bytes32 result1, bytes32 result2) {\\n        assembly (\\\"memory-safe\\\") {\\n            success := staticcall(gas(), target, add(data, 0x20), mload(data), 0x00, 0x40)\\n            result1 := mload(0x00)\\n            result2 := mload(0x20)\\n        }\\n    }\\n\\n    /// @dev Performs a Solidity function call using a low level `delegatecall` and ignoring the return data.\\n    function delegatecallNoReturn(address target, bytes memory data) internal returns (bool success) {\\n        assembly (\\\"memory-safe\\\") {\\n            success := delegatecall(gas(), target, add(data, 0x20), mload(data), 0x00, 0x00)\\n        }\\n    }\\n\\n    /// @dev Performs a Solidity function call using a low level `delegatecall` and returns the first 64 bytes of the result\\n    /// in the scratch space of memory. Useful for functions that return a tuple with two single-word values.\\n    ///\\n    /// WARNING: Do not assume that the results are zero if `success` is false. Memory can be already allocated\\n    /// and this function doesn't zero it out.\\n    function delegatecallReturn64Bytes(\\n        address target,\\n        bytes memory data\\n    ) internal returns (bool success, bytes32 result1, bytes32 result2) {\\n        assembly (\\\"memory-safe\\\") {\\n            success := delegatecall(gas(), target, add(data, 0x20), mload(data), 0x00, 0x40)\\n            result1 := mload(0x00)\\n            result2 := mload(0x20)\\n        }\\n    }\\n\\n    /// @dev Returns the size of the return data buffer.\\n    function returnDataSize() internal pure returns (uint256 size) {\\n        assembly (\\\"memory-safe\\\") {\\n            size := returndatasize()\\n        }\\n    }\\n\\n    /// @dev Returns a buffer containing the return data from the last call.\\n    function returnData() internal pure returns (bytes memory result) {\\n        assembly (\\\"memory-safe\\\") {\\n            result := mload(0x40)\\n            mstore(result, returndatasize())\\n            returndatacopy(add(result, 0x20), 0x00, returndatasize())\\n            mstore(0x40, add(result, add(0x20, returndatasize())))\\n        }\\n    }\\n\\n    /// @dev Revert with the return data from the last call.\\n    function bubbleRevert() internal pure {\\n        assembly (\\\"memory-safe\\\") {\\n            let fmp := mload(0x40)\\n            returndatacopy(fmp, 0x00, returndatasize())\\n            revert(fmp, returndatasize())\\n        }\\n    }\\n\\n    function bubbleRevert(bytes memory returndata) internal pure {\\n        assembly (\\\"memory-safe\\\") {\\n            revert(add(returndata, 0x20), mload(returndata))\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0x6ba3db1346fc75a832aa6cd075e12f6f1fa172fa2122a020f324c319fe5be75e\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/utils/StorageSlot.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.1.0) (utils/StorageSlot.sol)\\n// This file was procedurally generated from scripts/generate/templates/StorageSlot.js.\\n\\npragma solidity ^0.8.20;\\n\\n/**\\n * @dev Library for reading and writing primitive types to specific storage slots.\\n *\\n * Storage slots are often used to avoid storage conflict when dealing with upgradeable contracts.\\n * This library helps with reading and writing to such slots without the need for inline assembly.\\n *\\n * The functions in this library return Slot structs that contain a `value` member that can be used to read or write.\\n *\\n * Example usage to set ERC-1967 implementation slot:\\n * ```solidity\\n * contract ERC1967 {\\n *     // Define the slot. Alternatively, use the SlotDerivation library to derive the slot.\\n *     bytes32 internal constant _IMPLEMENTATION_SLOT = 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc;\\n *\\n *     function _getImplementation() internal view returns (address) {\\n *         return StorageSlot.getAddressSlot(_IMPLEMENTATION_SLOT).value;\\n *     }\\n *\\n *     function _setImplementation(address newImplementation) internal {\\n *         require(newImplementation.code.length > 0);\\n *         StorageSlot.getAddressSlot(_IMPLEMENTATION_SLOT).value = newImplementation;\\n *     }\\n * }\\n * ```\\n *\\n * TIP: Consider using this library along with {SlotDerivation}.\\n */\\nlibrary StorageSlot {\\n    struct AddressSlot {\\n        address value;\\n    }\\n\\n    struct BooleanSlot {\\n        bool value;\\n    }\\n\\n    struct Bytes32Slot {\\n        bytes32 value;\\n    }\\n\\n    struct Uint256Slot {\\n        uint256 value;\\n    }\\n\\n    struct Int256Slot {\\n        int256 value;\\n    }\\n\\n    struct StringSlot {\\n        string value;\\n    }\\n\\n    struct BytesSlot {\\n        bytes value;\\n    }\\n\\n    /**\\n     * @dev Returns an `AddressSlot` with member `value` located at `slot`.\\n     */\\n    function getAddressSlot(bytes32 slot) internal pure returns (AddressSlot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns a `BooleanSlot` with member `value` located at `slot`.\\n     */\\n    function getBooleanSlot(bytes32 slot) internal pure returns (BooleanSlot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns a `Bytes32Slot` with member `value` located at `slot`.\\n     */\\n    function getBytes32Slot(bytes32 slot) internal pure returns (Bytes32Slot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns a `Uint256Slot` with member `value` located at `slot`.\\n     */\\n    function getUint256Slot(bytes32 slot) internal pure returns (Uint256Slot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns a `Int256Slot` with member `value` located at `slot`.\\n     */\\n    function getInt256Slot(bytes32 slot) internal pure returns (Int256Slot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns a `StringSlot` with member `value` located at `slot`.\\n     */\\n    function getStringSlot(bytes32 slot) internal pure returns (StringSlot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns an `StringSlot` representation of the string storage pointer `store`.\\n     */\\n    function getStringSlot(string storage store) internal pure returns (StringSlot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := store.slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns a `BytesSlot` with member `value` located at `slot`.\\n     */\\n    function getBytesSlot(bytes32 slot) internal pure returns (BytesSlot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := slot\\n        }\\n    }\\n\\n    /**\\n     * @dev Returns an `BytesSlot` representation of the bytes storage pointer `store`.\\n     */\\n    function getBytesSlot(bytes storage store) internal pure returns (BytesSlot storage r) {\\n        assembly (\\\"memory-safe\\\") {\\n            r.slot := store.slot\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0xcf74f855663ce2ae00ed8352666b7935f6cddea2932fdf2c3ecd30a9b1cd0e97\",\"license\":\"MIT\"},\"project/contracts/test/TestProxy.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\r\\npragma solidity 0.8.28;\\r\\n\\r\\nimport {ERC1967Proxy} from \\\"@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol\\\";\\r\\n\\r\\n/**\\r\\n * @title TestProxy\\r\\n * @notice Re-export of ERC1967Proxy so Hardhat generates an artifact for it.\\r\\n */\\r\\ncontract TestProxy is ERC1967Proxy {\\r\\n    constructor(address implementation, bytes memory data)\\r\\n        ERC1967Proxy(implementation, data)\\r\\n    {}\\r\\n}\\r\\n\",\"keccak256\":\"0x9c5abc6d9f373164fddba3817c4949a4ba2363dd87b18f62e982ce814affa8c0\",\"license\":\"MIT\"}},\"version\":1}",
  "storageLayout": {
    "storage": [],
    "types": null
  },
  "userdoc": {
    "kind": "user",
    "methods": {},
    "notice": "Re-export of ERC1967Proxy so Hardhat generates an artifact for it.",
    "version": 1
  }
});