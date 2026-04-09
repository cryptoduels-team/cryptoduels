export const Artifact_ReentrancyAttacker = /** @type {const} **/ ({
  "contractName": "ReentrancyAttacker",
  "sourceName": "contracts/test/ReentrancyAttacker.sol",
  "abi": [
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "_vault",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "_usdc",
          "type": "address"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "constructor"
    },
    {
      "inputs": [],
      "name": "attackCount",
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
      "name": "attackWithdraw",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "attacking",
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
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "depositToVault",
      "outputs": [],
      "stateMutability": "nonpayable",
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
      "name": "vault",
      "outputs": [
        {
          "internalType": "contract IVault",
          "name": "",
          "type": "address"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "stateMutability": "payable",
      "type": "receive"
    }
  ],
  "bytecode": "0x60c060405234801561000f575f5ffd5b506040516105e43803806105e483398101604081905261002e91610060565b6001600160a01b039182166080521660a052610091565b80516001600160a01b038116811461005b575f5ffd5b919050565b5f5f60408385031215610071575f5ffd5b61007a83610045565b915061008860208401610045565b90509250929050565b60805160a0516105096100db5f395f81816101d4015261037801525f8181609e0152818161012d0152818161027f015281816102c60152818161034901526103f901526105095ff3fe608060405260043610610057575f3560e01c80633c0bbcd9146101955780633e413bee146101c3578063407c28211461020e5780637d64781714610230578063b04622961461024f578063fbfa77cf1461026e575f5ffd5b366101915760015460ff16801561006f575060025f54105b1561018f575f805490806100828361045b565b90915550506040516327e235e360e01b81523060048201525f907f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316906327e235e390602401602060405180830381865afa1580156100eb573d5f5f3e3d5ffd5b505050506040513d601f19601f8201168201806040525081019061010f919061047f565b9050801561018d57604051632e1a7d4d60e01b8152600481018290527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b031690632e1a7d4d906024015f604051808303815f87803b158015610176575f5ffd5b505af1158015610188573d5f5f3e3d5ffd5b505050505b505b005b5f5ffd5b3480156101a0575f5ffd5b506001546101ae9060ff1681565b60405190151581526020015b60405180910390f35b3480156101ce575f5ffd5b506101f67f000000000000000000000000000000000000000000000000000000000000000081565b6040516001600160a01b0390911681526020016101ba565b348015610219575f5ffd5b506102225f5481565b6040519081526020016101ba565b34801561023b575f5ffd5b5061018f61024a366004610496565b6102a1565b34801561025a575f5ffd5b5061018f610269366004610496565b610332565b348015610279575f5ffd5b506101f67f000000000000000000000000000000000000000000000000000000000000000081565b6001805460ff1916811790555f8055604051632e1a7d4d60e01b8152600481018290527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b031690632e1a7d4d906024015f604051808303815f87803b15801561030f575f5ffd5b505af1158015610321573d5f5f3e3d5ffd5b50506001805460ff19169055505050565b60405163095ea7b360e01b81526001600160a01b037f000000000000000000000000000000000000000000000000000000000000000081166004830152602482018390527f0000000000000000000000000000000000000000000000000000000000000000169063095ea7b3906044016020604051808303815f875af11580156103be573d5f5f3e3d5ffd5b505050506040513d601f19601f820116820180604052508101906103e291906104ad565b5060405163b6b55f2560e01b8152600481018290527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b03169063b6b55f25906024015f604051808303815f87803b158015610442575f5ffd5b505af1158015610454573d5f5f3e3d5ffd5b5050505050565b5f6001820161047857634e487b7160e01b5f52601160045260245ffd5b5060010190565b5f6020828403121561048f575f5ffd5b5051919050565b5f602082840312156104a6575f5ffd5b5035919050565b5f602082840312156104bd575f5ffd5b815180151581146104cc575f5ffd5b939250505056fea26469706673582212203454535c7c56695d50f0ebcffdd1dcf2751c7691a61f8970b7822dc18c1fe0c364736f6c634300081c0033",
  "deployedBytecode": "0x608060405260043610610057575f3560e01c80633c0bbcd9146101955780633e413bee146101c3578063407c28211461020e5780637d64781714610230578063b04622961461024f578063fbfa77cf1461026e575f5ffd5b366101915760015460ff16801561006f575060025f54105b1561018f575f805490806100828361045b565b90915550506040516327e235e360e01b81523060048201525f907f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316906327e235e390602401602060405180830381865afa1580156100eb573d5f5f3e3d5ffd5b505050506040513d601f19601f8201168201806040525081019061010f919061047f565b9050801561018d57604051632e1a7d4d60e01b8152600481018290527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b031690632e1a7d4d906024015f604051808303815f87803b158015610176575f5ffd5b505af1158015610188573d5f5f3e3d5ffd5b505050505b505b005b5f5ffd5b3480156101a0575f5ffd5b506001546101ae9060ff1681565b60405190151581526020015b60405180910390f35b3480156101ce575f5ffd5b506101f67f000000000000000000000000000000000000000000000000000000000000000081565b6040516001600160a01b0390911681526020016101ba565b348015610219575f5ffd5b506102225f5481565b6040519081526020016101ba565b34801561023b575f5ffd5b5061018f61024a366004610496565b6102a1565b34801561025a575f5ffd5b5061018f610269366004610496565b610332565b348015610279575f5ffd5b506101f67f000000000000000000000000000000000000000000000000000000000000000081565b6001805460ff1916811790555f8055604051632e1a7d4d60e01b8152600481018290527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b031690632e1a7d4d906024015f604051808303815f87803b15801561030f575f5ffd5b505af1158015610321573d5f5f3e3d5ffd5b50506001805460ff19169055505050565b60405163095ea7b360e01b81526001600160a01b037f000000000000000000000000000000000000000000000000000000000000000081166004830152602482018390527f0000000000000000000000000000000000000000000000000000000000000000169063095ea7b3906044016020604051808303815f875af11580156103be573d5f5f3e3d5ffd5b505050506040513d601f19601f820116820180604052508101906103e291906104ad565b5060405163b6b55f2560e01b8152600481018290527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b03169063b6b55f25906024015f604051808303815f87803b158015610442575f5ffd5b505af1158015610454573d5f5f3e3d5ffd5b5050505050565b5f6001820161047857634e487b7160e01b5f52601160045260245ffd5b5060010190565b5f6020828403121561048f575f5ffd5b5051919050565b5f602082840312156104a6575f5ffd5b5035919050565b5f602082840312156104bd575f5ffd5b815180151581146104cc575f5ffd5b939250505056fea26469706673582212203454535c7c56695d50f0ebcffdd1dcf2751c7691a61f8970b7822dc18c1fe0c364736f6c634300081c0033",
  "linkReferences": {},
  "deployedLinkReferences": {},
  "immutableReferences": {
    "103": [
      {
        "length": 32,
        "start": 158
      },
      {
        "length": 32,
        "start": 301
      },
      {
        "length": 32,
        "start": 639
      },
      {
        "length": 32,
        "start": 710
      },
      {
        "length": 32,
        "start": 841
      },
      {
        "length": 32,
        "start": 1017
      }
    ],
    "106": [
      {
        "length": 32,
        "start": 468
      },
      {
        "length": 32,
        "start": 888
      }
    ]
  },
  "inputSourceName": "project/contracts/test/ReentrancyAttacker.sol",
  "devdoc": {
    "kind": "dev",
    "methods": {},
    "version": 1
  },
  "evm": {
    "bytecode": {
      "functionDebugData": {
        "@_130": {
          "entryPoint": null,
          "id": 130,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "abi_decode_address_fromMemory": {
          "entryPoint": 69,
          "id": null,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_addresst_address_fromMemory": {
          "entryPoint": 96,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 2
        }
      },
      "generatedSources": [
        {
          "ast": {
            "nativeSrc": "0:491:2",
            "nodeType": "YulBlock",
            "src": "0:491:2",
            "statements": [
              {
                "nativeSrc": "6:3:2",
                "nodeType": "YulBlock",
                "src": "6:3:2",
                "statements": []
              },
              {
                "body": {
                  "nativeSrc": "74:117:2",
                  "nodeType": "YulBlock",
                  "src": "74:117:2",
                  "statements": [
                    {
                      "nativeSrc": "84:22:2",
                      "nodeType": "YulAssignment",
                      "src": "84:22:2",
                      "value": {
                        "arguments": [
                          {
                            "name": "offset",
                            "nativeSrc": "99:6:2",
                            "nodeType": "YulIdentifier",
                            "src": "99:6:2"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "93:5:2",
                          "nodeType": "YulIdentifier",
                          "src": "93:5:2"
                        },
                        "nativeSrc": "93:13:2",
                        "nodeType": "YulFunctionCall",
                        "src": "93:13:2"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "84:5:2",
                          "nodeType": "YulIdentifier",
                          "src": "84:5:2"
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "169:16:2",
                        "nodeType": "YulBlock",
                        "src": "169:16:2",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "178:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "178:1:2",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "181:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "181:1:2",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "171:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "171:6:2"
                              },
                              "nativeSrc": "171:12:2",
                              "nodeType": "YulFunctionCall",
                              "src": "171:12:2"
                            },
                            "nativeSrc": "171:12:2",
                            "nodeType": "YulExpressionStatement",
                            "src": "171:12:2"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "128:5:2",
                                "nodeType": "YulIdentifier",
                                "src": "128:5:2"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "139:5:2",
                                    "nodeType": "YulIdentifier",
                                    "src": "139:5:2"
                                  },
                                  {
                                    "arguments": [
                                      {
                                        "arguments": [
                                          {
                                            "kind": "number",
                                            "nativeSrc": "154:3:2",
                                            "nodeType": "YulLiteral",
                                            "src": "154:3:2",
                                            "type": "",
                                            "value": "160"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "159:1:2",
                                            "nodeType": "YulLiteral",
                                            "src": "159:1:2",
                                            "type": "",
                                            "value": "1"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "shl",
                                          "nativeSrc": "150:3:2",
                                          "nodeType": "YulIdentifier",
                                          "src": "150:3:2"
                                        },
                                        "nativeSrc": "150:11:2",
                                        "nodeType": "YulFunctionCall",
                                        "src": "150:11:2"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "163:1:2",
                                        "nodeType": "YulLiteral",
                                        "src": "163:1:2",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "sub",
                                      "nativeSrc": "146:3:2",
                                      "nodeType": "YulIdentifier",
                                      "src": "146:3:2"
                                    },
                                    "nativeSrc": "146:19:2",
                                    "nodeType": "YulFunctionCall",
                                    "src": "146:19:2"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "135:3:2",
                                  "nodeType": "YulIdentifier",
                                  "src": "135:3:2"
                                },
                                "nativeSrc": "135:31:2",
                                "nodeType": "YulFunctionCall",
                                "src": "135:31:2"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "125:2:2",
                              "nodeType": "YulIdentifier",
                              "src": "125:2:2"
                            },
                            "nativeSrc": "125:42:2",
                            "nodeType": "YulFunctionCall",
                            "src": "125:42:2"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "118:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "118:6:2"
                        },
                        "nativeSrc": "118:50:2",
                        "nodeType": "YulFunctionCall",
                        "src": "118:50:2"
                      },
                      "nativeSrc": "115:70:2",
                      "nodeType": "YulIf",
                      "src": "115:70:2"
                    }
                  ]
                },
                "name": "abi_decode_address_fromMemory",
                "nativeSrc": "14:177:2",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "offset",
                    "nativeSrc": "53:6:2",
                    "nodeType": "YulTypedName",
                    "src": "53:6:2",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value",
                    "nativeSrc": "64:5:2",
                    "nodeType": "YulTypedName",
                    "src": "64:5:2",
                    "type": ""
                  }
                ],
                "src": "14:177:2"
              },
              {
                "body": {
                  "nativeSrc": "294:195:2",
                  "nodeType": "YulBlock",
                  "src": "294:195:2",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "340:16:2",
                        "nodeType": "YulBlock",
                        "src": "340:16:2",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "349:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "349:1:2",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "352:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "352:1:2",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "342:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "342:6:2"
                              },
                              "nativeSrc": "342:12:2",
                              "nodeType": "YulFunctionCall",
                              "src": "342:12:2"
                            },
                            "nativeSrc": "342:12:2",
                            "nodeType": "YulExpressionStatement",
                            "src": "342:12:2"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "315:7:2",
                                "nodeType": "YulIdentifier",
                                "src": "315:7:2"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "324:9:2",
                                "nodeType": "YulIdentifier",
                                "src": "324:9:2"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "311:3:2",
                              "nodeType": "YulIdentifier",
                              "src": "311:3:2"
                            },
                            "nativeSrc": "311:23:2",
                            "nodeType": "YulFunctionCall",
                            "src": "311:23:2"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "336:2:2",
                            "nodeType": "YulLiteral",
                            "src": "336:2:2",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "307:3:2",
                          "nodeType": "YulIdentifier",
                          "src": "307:3:2"
                        },
                        "nativeSrc": "307:32:2",
                        "nodeType": "YulFunctionCall",
                        "src": "307:32:2"
                      },
                      "nativeSrc": "304:52:2",
                      "nodeType": "YulIf",
                      "src": "304:52:2"
                    },
                    {
                      "nativeSrc": "365:50:2",
                      "nodeType": "YulAssignment",
                      "src": "365:50:2",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "405:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "405:9:2"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address_fromMemory",
                          "nativeSrc": "375:29:2",
                          "nodeType": "YulIdentifier",
                          "src": "375:29:2"
                        },
                        "nativeSrc": "375:40:2",
                        "nodeType": "YulFunctionCall",
                        "src": "375:40:2"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "365:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "365:6:2"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "424:59:2",
                      "nodeType": "YulAssignment",
                      "src": "424:59:2",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "468:9:2",
                                "nodeType": "YulIdentifier",
                                "src": "468:9:2"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "479:2:2",
                                "nodeType": "YulLiteral",
                                "src": "479:2:2",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "464:3:2",
                              "nodeType": "YulIdentifier",
                              "src": "464:3:2"
                            },
                            "nativeSrc": "464:18:2",
                            "nodeType": "YulFunctionCall",
                            "src": "464:18:2"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address_fromMemory",
                          "nativeSrc": "434:29:2",
                          "nodeType": "YulIdentifier",
                          "src": "434:29:2"
                        },
                        "nativeSrc": "434:49:2",
                        "nodeType": "YulFunctionCall",
                        "src": "434:49:2"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "424:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "424:6:2"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_addresst_address_fromMemory",
                "nativeSrc": "196:293:2",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "252:9:2",
                    "nodeType": "YulTypedName",
                    "src": "252:9:2",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "263:7:2",
                    "nodeType": "YulTypedName",
                    "src": "263:7:2",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "275:6:2",
                    "nodeType": "YulTypedName",
                    "src": "275:6:2",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "283:6:2",
                    "nodeType": "YulTypedName",
                    "src": "283:6:2",
                    "type": ""
                  }
                ],
                "src": "196:293:2"
              }
            ]
          },
          "contents": "{\n    { }\n    function abi_decode_address_fromMemory(offset) -> value\n    {\n        value := mload(offset)\n        if iszero(eq(value, and(value, sub(shl(160, 1), 1)))) { revert(0, 0) }\n    }\n    function abi_decode_tuple_t_addresst_address_fromMemory(headStart, dataEnd) -> value0, value1\n    {\n        if slt(sub(dataEnd, headStart), 64) { revert(0, 0) }\n        value0 := abi_decode_address_fromMemory(headStart)\n        value1 := abi_decode_address_fromMemory(add(headStart, 32))\n    }\n}",
          "id": 2,
          "language": "Yul",
          "name": "#utility.yul"
        }
      ],
      "linkReferences": {},
      "object": "60c060405234801561000f575f5ffd5b506040516105e43803806105e483398101604081905261002e91610060565b6001600160a01b039182166080521660a052610091565b80516001600160a01b038116811461005b575f5ffd5b919050565b5f5f60408385031215610071575f5ffd5b61007a83610045565b915061008860208401610045565b90509250929050565b60805160a0516105096100db5f395f81816101d4015261037801525f8181609e0152818161012d0152818161027f015281816102c60152818161034901526103f901526105095ff3fe608060405260043610610057575f3560e01c80633c0bbcd9146101955780633e413bee146101c3578063407c28211461020e5780637d64781714610230578063b04622961461024f578063fbfa77cf1461026e575f5ffd5b366101915760015460ff16801561006f575060025f54105b1561018f575f805490806100828361045b565b90915550506040516327e235e360e01b81523060048201525f907f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316906327e235e390602401602060405180830381865afa1580156100eb573d5f5f3e3d5ffd5b505050506040513d601f19601f8201168201806040525081019061010f919061047f565b9050801561018d57604051632e1a7d4d60e01b8152600481018290527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b031690632e1a7d4d906024015f604051808303815f87803b158015610176575f5ffd5b505af1158015610188573d5f5f3e3d5ffd5b505050505b505b005b5f5ffd5b3480156101a0575f5ffd5b506001546101ae9060ff1681565b60405190151581526020015b60405180910390f35b3480156101ce575f5ffd5b506101f67f000000000000000000000000000000000000000000000000000000000000000081565b6040516001600160a01b0390911681526020016101ba565b348015610219575f5ffd5b506102225f5481565b6040519081526020016101ba565b34801561023b575f5ffd5b5061018f61024a366004610496565b6102a1565b34801561025a575f5ffd5b5061018f610269366004610496565b610332565b348015610279575f5ffd5b506101f67f000000000000000000000000000000000000000000000000000000000000000081565b6001805460ff1916811790555f8055604051632e1a7d4d60e01b8152600481018290527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b031690632e1a7d4d906024015f604051808303815f87803b15801561030f575f5ffd5b505af1158015610321573d5f5f3e3d5ffd5b50506001805460ff19169055505050565b60405163095ea7b360e01b81526001600160a01b037f000000000000000000000000000000000000000000000000000000000000000081166004830152602482018390527f0000000000000000000000000000000000000000000000000000000000000000169063095ea7b3906044016020604051808303815f875af11580156103be573d5f5f3e3d5ffd5b505050506040513d601f19601f820116820180604052508101906103e291906104ad565b5060405163b6b55f2560e01b8152600481018290527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b03169063b6b55f25906024015f604051808303815f87803b158015610442575f5ffd5b505af1158015610454573d5f5f3e3d5ffd5b5050505050565b5f6001820161047857634e487b7160e01b5f52601160045260245ffd5b5060010190565b5f6020828403121561048f575f5ffd5b5051919050565b5f602082840312156104a6575f5ffd5b5035919050565b5f602082840312156104bd575f5ffd5b815180151581146104cc575f5ffd5b939250505056fea26469706673582212203454535c7c56695d50f0ebcffdd1dcf2751c7691a61f8970b7822dc18c1fe0c364736f6c634300081c0033",
      "opcodes": "PUSH1 0xC0 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH2 0xF JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x40 MLOAD PUSH2 0x5E4 CODESIZE SUB DUP1 PUSH2 0x5E4 DUP4 CODECOPY DUP2 ADD PUSH1 0x40 DUP2 SWAP1 MSTORE PUSH2 0x2E SWAP2 PUSH2 0x60 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP2 DUP3 AND PUSH1 0x80 MSTORE AND PUSH1 0xA0 MSTORE PUSH2 0x91 JUMP JUMPDEST DUP1 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND DUP2 EQ PUSH2 0x5B JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x71 JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x7A DUP4 PUSH2 0x45 JUMP JUMPDEST SWAP2 POP PUSH2 0x88 PUSH1 0x20 DUP5 ADD PUSH2 0x45 JUMP JUMPDEST SWAP1 POP SWAP3 POP SWAP3 SWAP1 POP JUMP JUMPDEST PUSH1 0x80 MLOAD PUSH1 0xA0 MLOAD PUSH2 0x509 PUSH2 0xDB PUSH0 CODECOPY PUSH0 DUP2 DUP2 PUSH2 0x1D4 ADD MSTORE PUSH2 0x378 ADD MSTORE PUSH0 DUP2 DUP2 PUSH1 0x9E ADD MSTORE DUP2 DUP2 PUSH2 0x12D ADD MSTORE DUP2 DUP2 PUSH2 0x27F ADD MSTORE DUP2 DUP2 PUSH2 0x2C6 ADD MSTORE DUP2 DUP2 PUSH2 0x349 ADD MSTORE PUSH2 0x3F9 ADD MSTORE PUSH2 0x509 PUSH0 RETURN INVALID PUSH1 0x80 PUSH1 0x40 MSTORE PUSH1 0x4 CALLDATASIZE LT PUSH2 0x57 JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0x3C0BBCD9 EQ PUSH2 0x195 JUMPI DUP1 PUSH4 0x3E413BEE EQ PUSH2 0x1C3 JUMPI DUP1 PUSH4 0x407C2821 EQ PUSH2 0x20E JUMPI DUP1 PUSH4 0x7D647817 EQ PUSH2 0x230 JUMPI DUP1 PUSH4 0xB0462296 EQ PUSH2 0x24F JUMPI DUP1 PUSH4 0xFBFA77CF EQ PUSH2 0x26E JUMPI PUSH0 PUSH0 REVERT JUMPDEST CALLDATASIZE PUSH2 0x191 JUMPI PUSH1 0x1 SLOAD PUSH1 0xFF AND DUP1 ISZERO PUSH2 0x6F JUMPI POP PUSH1 0x2 PUSH0 SLOAD LT JUMPDEST ISZERO PUSH2 0x18F JUMPI PUSH0 DUP1 SLOAD SWAP1 DUP1 PUSH2 0x82 DUP4 PUSH2 0x45B JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0x40 MLOAD PUSH4 0x27E235E3 PUSH1 0xE0 SHL DUP2 MSTORE ADDRESS PUSH1 0x4 DUP3 ADD MSTORE PUSH0 SWAP1 PUSH32 0x0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 PUSH4 0x27E235E3 SWAP1 PUSH1 0x24 ADD PUSH1 0x20 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 DUP7 GAS STATICCALL ISZERO DUP1 ISZERO PUSH2 0xEB JUMPI RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY RETURNDATASIZE PUSH0 REVERT JUMPDEST POP POP POP POP PUSH1 0x40 MLOAD RETURNDATASIZE PUSH1 0x1F NOT PUSH1 0x1F DUP3 ADD AND DUP3 ADD DUP1 PUSH1 0x40 MSTORE POP DUP2 ADD SWAP1 PUSH2 0x10F SWAP2 SWAP1 PUSH2 0x47F JUMP JUMPDEST SWAP1 POP DUP1 ISZERO PUSH2 0x18D JUMPI PUSH1 0x40 MLOAD PUSH4 0x2E1A7D4D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD DUP3 SWAP1 MSTORE PUSH32 0x0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 PUSH4 0x2E1A7D4D SWAP1 PUSH1 0x24 ADD PUSH0 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 PUSH0 DUP8 DUP1 EXTCODESIZE ISZERO DUP1 ISZERO PUSH2 0x176 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP GAS CALL ISZERO DUP1 ISZERO PUSH2 0x188 JUMPI RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY RETURNDATASIZE PUSH0 REVERT JUMPDEST POP POP POP POP JUMPDEST POP JUMPDEST STOP JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x1A0 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x1 SLOAD PUSH2 0x1AE SWAP1 PUSH1 0xFF AND DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 ISZERO ISZERO DUP2 MSTORE PUSH1 0x20 ADD JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x1CE JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x1F6 PUSH32 0x0 DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 SWAP2 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0x1BA JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x219 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x222 PUSH0 SLOAD DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0x1BA JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x23B JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x18F PUSH2 0x24A CALLDATASIZE PUSH1 0x4 PUSH2 0x496 JUMP JUMPDEST PUSH2 0x2A1 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x25A JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x18F PUSH2 0x269 CALLDATASIZE PUSH1 0x4 PUSH2 0x496 JUMP JUMPDEST PUSH2 0x332 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x279 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x1F6 PUSH32 0x0 DUP2 JUMP JUMPDEST PUSH1 0x1 DUP1 SLOAD PUSH1 0xFF NOT AND DUP2 OR SWAP1 SSTORE PUSH0 DUP1 SSTORE PUSH1 0x40 MLOAD PUSH4 0x2E1A7D4D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD DUP3 SWAP1 MSTORE PUSH32 0x0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 PUSH4 0x2E1A7D4D SWAP1 PUSH1 0x24 ADD PUSH0 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 PUSH0 DUP8 DUP1 EXTCODESIZE ISZERO DUP1 ISZERO PUSH2 0x30F JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP GAS CALL ISZERO DUP1 ISZERO PUSH2 0x321 JUMPI RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY RETURNDATASIZE PUSH0 REVERT JUMPDEST POP POP PUSH1 0x1 DUP1 SLOAD PUSH1 0xFF NOT AND SWAP1 SSTORE POP POP POP JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH4 0x95EA7B3 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB PUSH32 0x0 DUP2 AND PUSH1 0x4 DUP4 ADD MSTORE PUSH1 0x24 DUP3 ADD DUP4 SWAP1 MSTORE PUSH32 0x0 AND SWAP1 PUSH4 0x95EA7B3 SWAP1 PUSH1 0x44 ADD PUSH1 0x20 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 PUSH0 DUP8 GAS CALL ISZERO DUP1 ISZERO PUSH2 0x3BE JUMPI RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY RETURNDATASIZE PUSH0 REVERT JUMPDEST POP POP POP POP PUSH1 0x40 MLOAD RETURNDATASIZE PUSH1 0x1F NOT PUSH1 0x1F DUP3 ADD AND DUP3 ADD DUP1 PUSH1 0x40 MSTORE POP DUP2 ADD SWAP1 PUSH2 0x3E2 SWAP2 SWAP1 PUSH2 0x4AD JUMP JUMPDEST POP PUSH1 0x40 MLOAD PUSH4 0xB6B55F25 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD DUP3 SWAP1 MSTORE PUSH32 0x0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 PUSH4 0xB6B55F25 SWAP1 PUSH1 0x24 ADD PUSH0 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 PUSH0 DUP8 DUP1 EXTCODESIZE ISZERO DUP1 ISZERO PUSH2 0x442 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP GAS CALL ISZERO DUP1 ISZERO PUSH2 0x454 JUMPI RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY RETURNDATASIZE PUSH0 REVERT JUMPDEST POP POP POP POP POP JUMP JUMPDEST PUSH0 PUSH1 0x1 DUP3 ADD PUSH2 0x478 JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x11 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST POP PUSH1 0x1 ADD SWAP1 JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x48F JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP MLOAD SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x4A6 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP CALLDATALOAD SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x4BD JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 MLOAD DUP1 ISZERO ISZERO DUP2 EQ PUSH2 0x4CC JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP4 SWAP3 POP POP POP JUMP INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 CALLVALUE SLOAD MSTORE8 TLOAD PUSH29 0x56695D50F0EBCFFDD1DCF2751C7691A61F8970B7822DC18C1FE0C36473 PUSH16 0x6C634300081C00330000000000000000 ",
      "sourceMap": "1013:1116:1:-:0;;;1182:115;;;;;;;;;;;;;;;;;;;;;;;;;;;;:::i;:::-;-1:-1:-1;;;;;1236:22:1;;;;;1269:20;;;1013:1116;;14:177:2;93:13;;-1:-1:-1;;;;;135:31:2;;125:42;;115:70;;181:1;178;171:12;115:70;14:177;;;:::o;196:293::-;275:6;283;336:2;324:9;315:7;311:23;307:32;304:52;;;352:1;349;342:12;304:52;375:40;405:9;375:40;:::i;:::-;365:50;;434:49;479:2;468:9;464:18;434:49;:::i;:::-;424:59;;196:293;;;;;:::o;:::-;1013:1116:1;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;"
    },
    "deployedBytecode": {
      "functionDebugData": {
        "@_214": {
          "entryPoint": null,
          "id": 214,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@attackCount_108": {
          "entryPoint": null,
          "id": 108,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@attackWithdraw_178": {
          "entryPoint": 673,
          "id": 178,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@attacking_110": {
          "entryPoint": null,
          "id": 110,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@depositToVault_153": {
          "entryPoint": 818,
          "id": 153,
          "parameterSlots": 1,
          "returnSlots": 0
        },
        "@usdc_106": {
          "entryPoint": null,
          "id": 106,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "@vault_103": {
          "entryPoint": null,
          "id": 103,
          "parameterSlots": 0,
          "returnSlots": 0
        },
        "abi_decode_tuple_t_bool_fromMemory": {
          "entryPoint": 1197,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_uint256": {
          "entryPoint": 1174,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_uint256_fromMemory": {
          "entryPoint": 1151,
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
        "abi_encode_tuple_t_address_t_uint256__to_t_address_t_uint256__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 3,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_bool__to_t_bool__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_contract$_IERC20_$77__to_t_address__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_contract$_IVault_$100__to_t_address__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_uint256__to_t_uint256__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "increment_t_uint256": {
          "entryPoint": 1115,
          "id": null,
          "parameterSlots": 1,
          "returnSlots": 1
        }
      },
      "generatedSources": [
        {
          "ast": {
            "nativeSrc": "0:2208:2",
            "nodeType": "YulBlock",
            "src": "0:2208:2",
            "statements": [
              {
                "nativeSrc": "6:3:2",
                "nodeType": "YulBlock",
                "src": "6:3:2",
                "statements": []
              },
              {
                "body": {
                  "nativeSrc": "61:185:2",
                  "nodeType": "YulBlock",
                  "src": "61:185:2",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "100:111:2",
                        "nodeType": "YulBlock",
                        "src": "100:111:2",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "121:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "121:1:2",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "arguments": [
                                    {
                                      "kind": "number",
                                      "nativeSrc": "128:3:2",
                                      "nodeType": "YulLiteral",
                                      "src": "128:3:2",
                                      "type": "",
                                      "value": "224"
                                    },
                                    {
                                      "kind": "number",
                                      "nativeSrc": "133:10:2",
                                      "nodeType": "YulLiteral",
                                      "src": "133:10:2",
                                      "type": "",
                                      "value": "0x4e487b71"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "shl",
                                    "nativeSrc": "124:3:2",
                                    "nodeType": "YulIdentifier",
                                    "src": "124:3:2"
                                  },
                                  "nativeSrc": "124:20:2",
                                  "nodeType": "YulFunctionCall",
                                  "src": "124:20:2"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "114:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "114:6:2"
                              },
                              "nativeSrc": "114:31:2",
                              "nodeType": "YulFunctionCall",
                              "src": "114:31:2"
                            },
                            "nativeSrc": "114:31:2",
                            "nodeType": "YulExpressionStatement",
                            "src": "114:31:2"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "165:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "165:1:2",
                                  "type": "",
                                  "value": "4"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "168:4:2",
                                  "nodeType": "YulLiteral",
                                  "src": "168:4:2",
                                  "type": "",
                                  "value": "0x11"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "158:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "158:6:2"
                              },
                              "nativeSrc": "158:15:2",
                              "nodeType": "YulFunctionCall",
                              "src": "158:15:2"
                            },
                            "nativeSrc": "158:15:2",
                            "nodeType": "YulExpressionStatement",
                            "src": "158:15:2"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "193:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "193:1:2",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "196:4:2",
                                  "nodeType": "YulLiteral",
                                  "src": "196:4:2",
                                  "type": "",
                                  "value": "0x24"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "186:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "186:6:2"
                              },
                              "nativeSrc": "186:15:2",
                              "nodeType": "YulFunctionCall",
                              "src": "186:15:2"
                            },
                            "nativeSrc": "186:15:2",
                            "nodeType": "YulExpressionStatement",
                            "src": "186:15:2"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "value",
                            "nativeSrc": "77:5:2",
                            "nodeType": "YulIdentifier",
                            "src": "77:5:2"
                          },
                          {
                            "arguments": [
                              {
                                "kind": "number",
                                "nativeSrc": "88:1:2",
                                "nodeType": "YulLiteral",
                                "src": "88:1:2",
                                "type": "",
                                "value": "0"
                              }
                            ],
                            "functionName": {
                              "name": "not",
                              "nativeSrc": "84:3:2",
                              "nodeType": "YulIdentifier",
                              "src": "84:3:2"
                            },
                            "nativeSrc": "84:6:2",
                            "nodeType": "YulFunctionCall",
                            "src": "84:6:2"
                          }
                        ],
                        "functionName": {
                          "name": "eq",
                          "nativeSrc": "74:2:2",
                          "nodeType": "YulIdentifier",
                          "src": "74:2:2"
                        },
                        "nativeSrc": "74:17:2",
                        "nodeType": "YulFunctionCall",
                        "src": "74:17:2"
                      },
                      "nativeSrc": "71:140:2",
                      "nodeType": "YulIf",
                      "src": "71:140:2"
                    },
                    {
                      "nativeSrc": "220:20:2",
                      "nodeType": "YulAssignment",
                      "src": "220:20:2",
                      "value": {
                        "arguments": [
                          {
                            "name": "value",
                            "nativeSrc": "231:5:2",
                            "nodeType": "YulIdentifier",
                            "src": "231:5:2"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "238:1:2",
                            "nodeType": "YulLiteral",
                            "src": "238:1:2",
                            "type": "",
                            "value": "1"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "227:3:2",
                          "nodeType": "YulIdentifier",
                          "src": "227:3:2"
                        },
                        "nativeSrc": "227:13:2",
                        "nodeType": "YulFunctionCall",
                        "src": "227:13:2"
                      },
                      "variableNames": [
                        {
                          "name": "ret",
                          "nativeSrc": "220:3:2",
                          "nodeType": "YulIdentifier",
                          "src": "220:3:2"
                        }
                      ]
                    }
                  ]
                },
                "name": "increment_t_uint256",
                "nativeSrc": "14:232:2",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "value",
                    "nativeSrc": "43:5:2",
                    "nodeType": "YulTypedName",
                    "src": "43:5:2",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "ret",
                    "nativeSrc": "53:3:2",
                    "nodeType": "YulTypedName",
                    "src": "53:3:2",
                    "type": ""
                  }
                ],
                "src": "14:232:2"
              },
              {
                "body": {
                  "nativeSrc": "352:102:2",
                  "nodeType": "YulBlock",
                  "src": "352:102:2",
                  "statements": [
                    {
                      "nativeSrc": "362:26:2",
                      "nodeType": "YulAssignment",
                      "src": "362:26:2",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "374:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "374:9:2"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "385:2:2",
                            "nodeType": "YulLiteral",
                            "src": "385:2:2",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "370:3:2",
                          "nodeType": "YulIdentifier",
                          "src": "370:3:2"
                        },
                        "nativeSrc": "370:18:2",
                        "nodeType": "YulFunctionCall",
                        "src": "370:18:2"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "362:4:2",
                          "nodeType": "YulIdentifier",
                          "src": "362:4:2"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "404:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "404:9:2"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "419:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "419:6:2"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "435:3:2",
                                        "nodeType": "YulLiteral",
                                        "src": "435:3:2",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "440:1:2",
                                        "nodeType": "YulLiteral",
                                        "src": "440:1:2",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "431:3:2",
                                      "nodeType": "YulIdentifier",
                                      "src": "431:3:2"
                                    },
                                    "nativeSrc": "431:11:2",
                                    "nodeType": "YulFunctionCall",
                                    "src": "431:11:2"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "444:1:2",
                                    "nodeType": "YulLiteral",
                                    "src": "444:1:2",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "427:3:2",
                                  "nodeType": "YulIdentifier",
                                  "src": "427:3:2"
                                },
                                "nativeSrc": "427:19:2",
                                "nodeType": "YulFunctionCall",
                                "src": "427:19:2"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "415:3:2",
                              "nodeType": "YulIdentifier",
                              "src": "415:3:2"
                            },
                            "nativeSrc": "415:32:2",
                            "nodeType": "YulFunctionCall",
                            "src": "415:32:2"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "397:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "397:6:2"
                        },
                        "nativeSrc": "397:51:2",
                        "nodeType": "YulFunctionCall",
                        "src": "397:51:2"
                      },
                      "nativeSrc": "397:51:2",
                      "nodeType": "YulExpressionStatement",
                      "src": "397:51:2"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_address__to_t_address__fromStack_reversed",
                "nativeSrc": "251:203:2",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "321:9:2",
                    "nodeType": "YulTypedName",
                    "src": "321:9:2",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "332:6:2",
                    "nodeType": "YulTypedName",
                    "src": "332:6:2",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "343:4:2",
                    "nodeType": "YulTypedName",
                    "src": "343:4:2",
                    "type": ""
                  }
                ],
                "src": "251:203:2"
              },
              {
                "body": {
                  "nativeSrc": "540:103:2",
                  "nodeType": "YulBlock",
                  "src": "540:103:2",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "586:16:2",
                        "nodeType": "YulBlock",
                        "src": "586:16:2",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "595:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "595:1:2",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "598:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "598:1:2",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "588:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "588:6:2"
                              },
                              "nativeSrc": "588:12:2",
                              "nodeType": "YulFunctionCall",
                              "src": "588:12:2"
                            },
                            "nativeSrc": "588:12:2",
                            "nodeType": "YulExpressionStatement",
                            "src": "588:12:2"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "561:7:2",
                                "nodeType": "YulIdentifier",
                                "src": "561:7:2"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "570:9:2",
                                "nodeType": "YulIdentifier",
                                "src": "570:9:2"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "557:3:2",
                              "nodeType": "YulIdentifier",
                              "src": "557:3:2"
                            },
                            "nativeSrc": "557:23:2",
                            "nodeType": "YulFunctionCall",
                            "src": "557:23:2"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "582:2:2",
                            "nodeType": "YulLiteral",
                            "src": "582:2:2",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "553:3:2",
                          "nodeType": "YulIdentifier",
                          "src": "553:3:2"
                        },
                        "nativeSrc": "553:32:2",
                        "nodeType": "YulFunctionCall",
                        "src": "553:32:2"
                      },
                      "nativeSrc": "550:52:2",
                      "nodeType": "YulIf",
                      "src": "550:52:2"
                    },
                    {
                      "nativeSrc": "611:26:2",
                      "nodeType": "YulAssignment",
                      "src": "611:26:2",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "627:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "627:9:2"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "621:5:2",
                          "nodeType": "YulIdentifier",
                          "src": "621:5:2"
                        },
                        "nativeSrc": "621:16:2",
                        "nodeType": "YulFunctionCall",
                        "src": "621:16:2"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "611:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "611:6:2"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_uint256_fromMemory",
                "nativeSrc": "459:184:2",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "506:9:2",
                    "nodeType": "YulTypedName",
                    "src": "506:9:2",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "517:7:2",
                    "nodeType": "YulTypedName",
                    "src": "517:7:2",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "529:6:2",
                    "nodeType": "YulTypedName",
                    "src": "529:6:2",
                    "type": ""
                  }
                ],
                "src": "459:184:2"
              },
              {
                "body": {
                  "nativeSrc": "749:76:2",
                  "nodeType": "YulBlock",
                  "src": "749:76:2",
                  "statements": [
                    {
                      "nativeSrc": "759:26:2",
                      "nodeType": "YulAssignment",
                      "src": "759:26:2",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "771:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "771:9:2"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "782:2:2",
                            "nodeType": "YulLiteral",
                            "src": "782:2:2",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "767:3:2",
                          "nodeType": "YulIdentifier",
                          "src": "767:3:2"
                        },
                        "nativeSrc": "767:18:2",
                        "nodeType": "YulFunctionCall",
                        "src": "767:18:2"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "759:4:2",
                          "nodeType": "YulIdentifier",
                          "src": "759:4:2"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "801:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "801:9:2"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "812:6:2",
                            "nodeType": "YulIdentifier",
                            "src": "812:6:2"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "794:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "794:6:2"
                        },
                        "nativeSrc": "794:25:2",
                        "nodeType": "YulFunctionCall",
                        "src": "794:25:2"
                      },
                      "nativeSrc": "794:25:2",
                      "nodeType": "YulExpressionStatement",
                      "src": "794:25:2"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint256__to_t_uint256__fromStack_reversed",
                "nativeSrc": "648:177:2",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "718:9:2",
                    "nodeType": "YulTypedName",
                    "src": "718:9:2",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "729:6:2",
                    "nodeType": "YulTypedName",
                    "src": "729:6:2",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "740:4:2",
                    "nodeType": "YulTypedName",
                    "src": "740:4:2",
                    "type": ""
                  }
                ],
                "src": "648:177:2"
              },
              {
                "body": {
                  "nativeSrc": "925:92:2",
                  "nodeType": "YulBlock",
                  "src": "925:92:2",
                  "statements": [
                    {
                      "nativeSrc": "935:26:2",
                      "nodeType": "YulAssignment",
                      "src": "935:26:2",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "947:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "947:9:2"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "958:2:2",
                            "nodeType": "YulLiteral",
                            "src": "958:2:2",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "943:3:2",
                          "nodeType": "YulIdentifier",
                          "src": "943:3:2"
                        },
                        "nativeSrc": "943:18:2",
                        "nodeType": "YulFunctionCall",
                        "src": "943:18:2"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "935:4:2",
                          "nodeType": "YulIdentifier",
                          "src": "935:4:2"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "977:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "977:9:2"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "name": "value0",
                                    "nativeSrc": "1002:6:2",
                                    "nodeType": "YulIdentifier",
                                    "src": "1002:6:2"
                                  }
                                ],
                                "functionName": {
                                  "name": "iszero",
                                  "nativeSrc": "995:6:2",
                                  "nodeType": "YulIdentifier",
                                  "src": "995:6:2"
                                },
                                "nativeSrc": "995:14:2",
                                "nodeType": "YulFunctionCall",
                                "src": "995:14:2"
                              }
                            ],
                            "functionName": {
                              "name": "iszero",
                              "nativeSrc": "988:6:2",
                              "nodeType": "YulIdentifier",
                              "src": "988:6:2"
                            },
                            "nativeSrc": "988:22:2",
                            "nodeType": "YulFunctionCall",
                            "src": "988:22:2"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "970:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "970:6:2"
                        },
                        "nativeSrc": "970:41:2",
                        "nodeType": "YulFunctionCall",
                        "src": "970:41:2"
                      },
                      "nativeSrc": "970:41:2",
                      "nodeType": "YulExpressionStatement",
                      "src": "970:41:2"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_bool__to_t_bool__fromStack_reversed",
                "nativeSrc": "830:187:2",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "894:9:2",
                    "nodeType": "YulTypedName",
                    "src": "894:9:2",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "905:6:2",
                    "nodeType": "YulTypedName",
                    "src": "905:6:2",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "916:4:2",
                    "nodeType": "YulTypedName",
                    "src": "916:4:2",
                    "type": ""
                  }
                ],
                "src": "830:187:2"
              },
              {
                "body": {
                  "nativeSrc": "1136:102:2",
                  "nodeType": "YulBlock",
                  "src": "1136:102:2",
                  "statements": [
                    {
                      "nativeSrc": "1146:26:2",
                      "nodeType": "YulAssignment",
                      "src": "1146:26:2",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1158:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "1158:9:2"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1169:2:2",
                            "nodeType": "YulLiteral",
                            "src": "1169:2:2",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1154:3:2",
                          "nodeType": "YulIdentifier",
                          "src": "1154:3:2"
                        },
                        "nativeSrc": "1154:18:2",
                        "nodeType": "YulFunctionCall",
                        "src": "1154:18:2"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "1146:4:2",
                          "nodeType": "YulIdentifier",
                          "src": "1146:4:2"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1188:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "1188:9:2"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "1203:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "1203:6:2"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1219:3:2",
                                        "nodeType": "YulLiteral",
                                        "src": "1219:3:2",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1224:1:2",
                                        "nodeType": "YulLiteral",
                                        "src": "1224:1:2",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "1215:3:2",
                                      "nodeType": "YulIdentifier",
                                      "src": "1215:3:2"
                                    },
                                    "nativeSrc": "1215:11:2",
                                    "nodeType": "YulFunctionCall",
                                    "src": "1215:11:2"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1228:1:2",
                                    "nodeType": "YulLiteral",
                                    "src": "1228:1:2",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "1211:3:2",
                                  "nodeType": "YulIdentifier",
                                  "src": "1211:3:2"
                                },
                                "nativeSrc": "1211:19:2",
                                "nodeType": "YulFunctionCall",
                                "src": "1211:19:2"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "1199:3:2",
                              "nodeType": "YulIdentifier",
                              "src": "1199:3:2"
                            },
                            "nativeSrc": "1199:32:2",
                            "nodeType": "YulFunctionCall",
                            "src": "1199:32:2"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1181:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "1181:6:2"
                        },
                        "nativeSrc": "1181:51:2",
                        "nodeType": "YulFunctionCall",
                        "src": "1181:51:2"
                      },
                      "nativeSrc": "1181:51:2",
                      "nodeType": "YulExpressionStatement",
                      "src": "1181:51:2"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_contract$_IERC20_$77__to_t_address__fromStack_reversed",
                "nativeSrc": "1022:216:2",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1105:9:2",
                    "nodeType": "YulTypedName",
                    "src": "1105:9:2",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1116:6:2",
                    "nodeType": "YulTypedName",
                    "src": "1116:6:2",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "1127:4:2",
                    "nodeType": "YulTypedName",
                    "src": "1127:4:2",
                    "type": ""
                  }
                ],
                "src": "1022:216:2"
              },
              {
                "body": {
                  "nativeSrc": "1313:110:2",
                  "nodeType": "YulBlock",
                  "src": "1313:110:2",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "1359:16:2",
                        "nodeType": "YulBlock",
                        "src": "1359:16:2",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1368:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "1368:1:2",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1371:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "1371:1:2",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1361:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "1361:6:2"
                              },
                              "nativeSrc": "1361:12:2",
                              "nodeType": "YulFunctionCall",
                              "src": "1361:12:2"
                            },
                            "nativeSrc": "1361:12:2",
                            "nodeType": "YulExpressionStatement",
                            "src": "1361:12:2"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "1334:7:2",
                                "nodeType": "YulIdentifier",
                                "src": "1334:7:2"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "1343:9:2",
                                "nodeType": "YulIdentifier",
                                "src": "1343:9:2"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "1330:3:2",
                              "nodeType": "YulIdentifier",
                              "src": "1330:3:2"
                            },
                            "nativeSrc": "1330:23:2",
                            "nodeType": "YulFunctionCall",
                            "src": "1330:23:2"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1355:2:2",
                            "nodeType": "YulLiteral",
                            "src": "1355:2:2",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "1326:3:2",
                          "nodeType": "YulIdentifier",
                          "src": "1326:3:2"
                        },
                        "nativeSrc": "1326:32:2",
                        "nodeType": "YulFunctionCall",
                        "src": "1326:32:2"
                      },
                      "nativeSrc": "1323:52:2",
                      "nodeType": "YulIf",
                      "src": "1323:52:2"
                    },
                    {
                      "nativeSrc": "1384:33:2",
                      "nodeType": "YulAssignment",
                      "src": "1384:33:2",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1407:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "1407:9:2"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "1394:12:2",
                          "nodeType": "YulIdentifier",
                          "src": "1394:12:2"
                        },
                        "nativeSrc": "1394:23:2",
                        "nodeType": "YulFunctionCall",
                        "src": "1394:23:2"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "1384:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "1384:6:2"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_uint256",
                "nativeSrc": "1243:180:2",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1279:9:2",
                    "nodeType": "YulTypedName",
                    "src": "1279:9:2",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "1290:7:2",
                    "nodeType": "YulTypedName",
                    "src": "1290:7:2",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "1302:6:2",
                    "nodeType": "YulTypedName",
                    "src": "1302:6:2",
                    "type": ""
                  }
                ],
                "src": "1243:180:2"
              },
              {
                "body": {
                  "nativeSrc": "1543:102:2",
                  "nodeType": "YulBlock",
                  "src": "1543:102:2",
                  "statements": [
                    {
                      "nativeSrc": "1553:26:2",
                      "nodeType": "YulAssignment",
                      "src": "1553:26:2",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1565:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "1565:9:2"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1576:2:2",
                            "nodeType": "YulLiteral",
                            "src": "1576:2:2",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1561:3:2",
                          "nodeType": "YulIdentifier",
                          "src": "1561:3:2"
                        },
                        "nativeSrc": "1561:18:2",
                        "nodeType": "YulFunctionCall",
                        "src": "1561:18:2"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "1553:4:2",
                          "nodeType": "YulIdentifier",
                          "src": "1553:4:2"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1595:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "1595:9:2"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "1610:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "1610:6:2"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1626:3:2",
                                        "nodeType": "YulLiteral",
                                        "src": "1626:3:2",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1631:1:2",
                                        "nodeType": "YulLiteral",
                                        "src": "1631:1:2",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "1622:3:2",
                                      "nodeType": "YulIdentifier",
                                      "src": "1622:3:2"
                                    },
                                    "nativeSrc": "1622:11:2",
                                    "nodeType": "YulFunctionCall",
                                    "src": "1622:11:2"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1635:1:2",
                                    "nodeType": "YulLiteral",
                                    "src": "1635:1:2",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "1618:3:2",
                                  "nodeType": "YulIdentifier",
                                  "src": "1618:3:2"
                                },
                                "nativeSrc": "1618:19:2",
                                "nodeType": "YulFunctionCall",
                                "src": "1618:19:2"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "1606:3:2",
                              "nodeType": "YulIdentifier",
                              "src": "1606:3:2"
                            },
                            "nativeSrc": "1606:32:2",
                            "nodeType": "YulFunctionCall",
                            "src": "1606:32:2"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1588:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "1588:6:2"
                        },
                        "nativeSrc": "1588:51:2",
                        "nodeType": "YulFunctionCall",
                        "src": "1588:51:2"
                      },
                      "nativeSrc": "1588:51:2",
                      "nodeType": "YulExpressionStatement",
                      "src": "1588:51:2"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_contract$_IVault_$100__to_t_address__fromStack_reversed",
                "nativeSrc": "1428:217:2",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1512:9:2",
                    "nodeType": "YulTypedName",
                    "src": "1512:9:2",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1523:6:2",
                    "nodeType": "YulTypedName",
                    "src": "1523:6:2",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "1534:4:2",
                    "nodeType": "YulTypedName",
                    "src": "1534:4:2",
                    "type": ""
                  }
                ],
                "src": "1428:217:2"
              },
              {
                "body": {
                  "nativeSrc": "1779:145:2",
                  "nodeType": "YulBlock",
                  "src": "1779:145:2",
                  "statements": [
                    {
                      "nativeSrc": "1789:26:2",
                      "nodeType": "YulAssignment",
                      "src": "1789:26:2",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1801:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "1801:9:2"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1812:2:2",
                            "nodeType": "YulLiteral",
                            "src": "1812:2:2",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1797:3:2",
                          "nodeType": "YulIdentifier",
                          "src": "1797:3:2"
                        },
                        "nativeSrc": "1797:18:2",
                        "nodeType": "YulFunctionCall",
                        "src": "1797:18:2"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "1789:4:2",
                          "nodeType": "YulIdentifier",
                          "src": "1789:4:2"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1831:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "1831:9:2"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "1846:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "1846:6:2"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1862:3:2",
                                        "nodeType": "YulLiteral",
                                        "src": "1862:3:2",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1867:1:2",
                                        "nodeType": "YulLiteral",
                                        "src": "1867:1:2",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "1858:3:2",
                                      "nodeType": "YulIdentifier",
                                      "src": "1858:3:2"
                                    },
                                    "nativeSrc": "1858:11:2",
                                    "nodeType": "YulFunctionCall",
                                    "src": "1858:11:2"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1871:1:2",
                                    "nodeType": "YulLiteral",
                                    "src": "1871:1:2",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "1854:3:2",
                                  "nodeType": "YulIdentifier",
                                  "src": "1854:3:2"
                                },
                                "nativeSrc": "1854:19:2",
                                "nodeType": "YulFunctionCall",
                                "src": "1854:19:2"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "1842:3:2",
                              "nodeType": "YulIdentifier",
                              "src": "1842:3:2"
                            },
                            "nativeSrc": "1842:32:2",
                            "nodeType": "YulFunctionCall",
                            "src": "1842:32:2"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1824:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "1824:6:2"
                        },
                        "nativeSrc": "1824:51:2",
                        "nodeType": "YulFunctionCall",
                        "src": "1824:51:2"
                      },
                      "nativeSrc": "1824:51:2",
                      "nodeType": "YulExpressionStatement",
                      "src": "1824:51:2"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1895:9:2",
                                "nodeType": "YulIdentifier",
                                "src": "1895:9:2"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1906:2:2",
                                "nodeType": "YulLiteral",
                                "src": "1906:2:2",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1891:3:2",
                              "nodeType": "YulIdentifier",
                              "src": "1891:3:2"
                            },
                            "nativeSrc": "1891:18:2",
                            "nodeType": "YulFunctionCall",
                            "src": "1891:18:2"
                          },
                          {
                            "name": "value1",
                            "nativeSrc": "1911:6:2",
                            "nodeType": "YulIdentifier",
                            "src": "1911:6:2"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1884:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "1884:6:2"
                        },
                        "nativeSrc": "1884:34:2",
                        "nodeType": "YulFunctionCall",
                        "src": "1884:34:2"
                      },
                      "nativeSrc": "1884:34:2",
                      "nodeType": "YulExpressionStatement",
                      "src": "1884:34:2"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_address_t_uint256__to_t_address_t_uint256__fromStack_reversed",
                "nativeSrc": "1650:274:2",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1740:9:2",
                    "nodeType": "YulTypedName",
                    "src": "1740:9:2",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "1751:6:2",
                    "nodeType": "YulTypedName",
                    "src": "1751:6:2",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1759:6:2",
                    "nodeType": "YulTypedName",
                    "src": "1759:6:2",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "1770:4:2",
                    "nodeType": "YulTypedName",
                    "src": "1770:4:2",
                    "type": ""
                  }
                ],
                "src": "1650:274:2"
              },
              {
                "body": {
                  "nativeSrc": "2007:199:2",
                  "nodeType": "YulBlock",
                  "src": "2007:199:2",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "2053:16:2",
                        "nodeType": "YulBlock",
                        "src": "2053:16:2",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "2062:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "2062:1:2",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "2065:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "2065:1:2",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "2055:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "2055:6:2"
                              },
                              "nativeSrc": "2055:12:2",
                              "nodeType": "YulFunctionCall",
                              "src": "2055:12:2"
                            },
                            "nativeSrc": "2055:12:2",
                            "nodeType": "YulExpressionStatement",
                            "src": "2055:12:2"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "2028:7:2",
                                "nodeType": "YulIdentifier",
                                "src": "2028:7:2"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "2037:9:2",
                                "nodeType": "YulIdentifier",
                                "src": "2037:9:2"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "2024:3:2",
                              "nodeType": "YulIdentifier",
                              "src": "2024:3:2"
                            },
                            "nativeSrc": "2024:23:2",
                            "nodeType": "YulFunctionCall",
                            "src": "2024:23:2"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "2049:2:2",
                            "nodeType": "YulLiteral",
                            "src": "2049:2:2",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "2020:3:2",
                          "nodeType": "YulIdentifier",
                          "src": "2020:3:2"
                        },
                        "nativeSrc": "2020:32:2",
                        "nodeType": "YulFunctionCall",
                        "src": "2020:32:2"
                      },
                      "nativeSrc": "2017:52:2",
                      "nodeType": "YulIf",
                      "src": "2017:52:2"
                    },
                    {
                      "nativeSrc": "2078:29:2",
                      "nodeType": "YulVariableDeclaration",
                      "src": "2078:29:2",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "2097:9:2",
                            "nodeType": "YulIdentifier",
                            "src": "2097:9:2"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "2091:5:2",
                          "nodeType": "YulIdentifier",
                          "src": "2091:5:2"
                        },
                        "nativeSrc": "2091:16:2",
                        "nodeType": "YulFunctionCall",
                        "src": "2091:16:2"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "2082:5:2",
                          "nodeType": "YulTypedName",
                          "src": "2082:5:2",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "2160:16:2",
                        "nodeType": "YulBlock",
                        "src": "2160:16:2",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "2169:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "2169:1:2",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "2172:1:2",
                                  "nodeType": "YulLiteral",
                                  "src": "2172:1:2",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "2162:6:2",
                                "nodeType": "YulIdentifier",
                                "src": "2162:6:2"
                              },
                              "nativeSrc": "2162:12:2",
                              "nodeType": "YulFunctionCall",
                              "src": "2162:12:2"
                            },
                            "nativeSrc": "2162:12:2",
                            "nodeType": "YulExpressionStatement",
                            "src": "2162:12:2"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "2129:5:2",
                                "nodeType": "YulIdentifier",
                                "src": "2129:5:2"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "name": "value",
                                        "nativeSrc": "2150:5:2",
                                        "nodeType": "YulIdentifier",
                                        "src": "2150:5:2"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "iszero",
                                      "nativeSrc": "2143:6:2",
                                      "nodeType": "YulIdentifier",
                                      "src": "2143:6:2"
                                    },
                                    "nativeSrc": "2143:13:2",
                                    "nodeType": "YulFunctionCall",
                                    "src": "2143:13:2"
                                  }
                                ],
                                "functionName": {
                                  "name": "iszero",
                                  "nativeSrc": "2136:6:2",
                                  "nodeType": "YulIdentifier",
                                  "src": "2136:6:2"
                                },
                                "nativeSrc": "2136:21:2",
                                "nodeType": "YulFunctionCall",
                                "src": "2136:21:2"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "2126:2:2",
                              "nodeType": "YulIdentifier",
                              "src": "2126:2:2"
                            },
                            "nativeSrc": "2126:32:2",
                            "nodeType": "YulFunctionCall",
                            "src": "2126:32:2"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "2119:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "2119:6:2"
                        },
                        "nativeSrc": "2119:40:2",
                        "nodeType": "YulFunctionCall",
                        "src": "2119:40:2"
                      },
                      "nativeSrc": "2116:60:2",
                      "nodeType": "YulIf",
                      "src": "2116:60:2"
                    },
                    {
                      "nativeSrc": "2185:15:2",
                      "nodeType": "YulAssignment",
                      "src": "2185:15:2",
                      "value": {
                        "name": "value",
                        "nativeSrc": "2195:5:2",
                        "nodeType": "YulIdentifier",
                        "src": "2195:5:2"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "2185:6:2",
                          "nodeType": "YulIdentifier",
                          "src": "2185:6:2"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_bool_fromMemory",
                "nativeSrc": "1929:277:2",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1973:9:2",
                    "nodeType": "YulTypedName",
                    "src": "1973:9:2",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "1984:7:2",
                    "nodeType": "YulTypedName",
                    "src": "1984:7:2",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "1996:6:2",
                    "nodeType": "YulTypedName",
                    "src": "1996:6:2",
                    "type": ""
                  }
                ],
                "src": "1929:277:2"
              }
            ]
          },
          "contents": "{\n    { }\n    function increment_t_uint256(value) -> ret\n    {\n        if eq(value, not(0))\n        {\n            mstore(0, shl(224, 0x4e487b71))\n            mstore(4, 0x11)\n            revert(0, 0x24)\n        }\n        ret := add(value, 1)\n    }\n    function abi_encode_tuple_t_address__to_t_address__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n    }\n    function abi_decode_tuple_t_uint256_fromMemory(headStart, dataEnd) -> value0\n    {\n        if slt(sub(dataEnd, headStart), 32) { revert(0, 0) }\n        value0 := mload(headStart)\n    }\n    function abi_encode_tuple_t_uint256__to_t_uint256__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, value0)\n    }\n    function abi_encode_tuple_t_bool__to_t_bool__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, iszero(iszero(value0)))\n    }\n    function abi_encode_tuple_t_contract$_IERC20_$77__to_t_address__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n    }\n    function abi_decode_tuple_t_uint256(headStart, dataEnd) -> value0\n    {\n        if slt(sub(dataEnd, headStart), 32) { revert(0, 0) }\n        value0 := calldataload(headStart)\n    }\n    function abi_encode_tuple_t_contract$_IVault_$100__to_t_address__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n    }\n    function abi_encode_tuple_t_address_t_uint256__to_t_address_t_uint256__fromStack_reversed(headStart, value1, value0) -> tail\n    {\n        tail := add(headStart, 64)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n        mstore(add(headStart, 32), value1)\n    }\n    function abi_decode_tuple_t_bool_fromMemory(headStart, dataEnd) -> value0\n    {\n        if slt(sub(dataEnd, headStart), 32) { revert(0, 0) }\n        let value := mload(headStart)\n        if iszero(eq(value, iszero(iszero(value)))) { revert(0, 0) }\n        value0 := value\n    }\n}",
          "id": 2,
          "language": "Yul",
          "name": "#utility.yul"
        }
      ],
      "immutableReferences": {
        "103": [
          {
            "length": 32,
            "start": 158
          },
          {
            "length": 32,
            "start": 301
          },
          {
            "length": 32,
            "start": 639
          },
          {
            "length": 32,
            "start": 710
          },
          {
            "length": 32,
            "start": 841
          },
          {
            "length": 32,
            "start": 1017
          }
        ],
        "106": [
          {
            "length": 32,
            "start": 468
          },
          {
            "length": 32,
            "start": 888
          }
        ]
      },
      "linkReferences": {},
      "object": "608060405260043610610057575f3560e01c80633c0bbcd9146101955780633e413bee146101c3578063407c28211461020e5780637d64781714610230578063b04622961461024f578063fbfa77cf1461026e575f5ffd5b366101915760015460ff16801561006f575060025f54105b1561018f575f805490806100828361045b565b90915550506040516327e235e360e01b81523060048201525f907f00000000000000000000000000000000000000000000000000000000000000006001600160a01b0316906327e235e390602401602060405180830381865afa1580156100eb573d5f5f3e3d5ffd5b505050506040513d601f19601f8201168201806040525081019061010f919061047f565b9050801561018d57604051632e1a7d4d60e01b8152600481018290527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b031690632e1a7d4d906024015f604051808303815f87803b158015610176575f5ffd5b505af1158015610188573d5f5f3e3d5ffd5b505050505b505b005b5f5ffd5b3480156101a0575f5ffd5b506001546101ae9060ff1681565b60405190151581526020015b60405180910390f35b3480156101ce575f5ffd5b506101f67f000000000000000000000000000000000000000000000000000000000000000081565b6040516001600160a01b0390911681526020016101ba565b348015610219575f5ffd5b506102225f5481565b6040519081526020016101ba565b34801561023b575f5ffd5b5061018f61024a366004610496565b6102a1565b34801561025a575f5ffd5b5061018f610269366004610496565b610332565b348015610279575f5ffd5b506101f67f000000000000000000000000000000000000000000000000000000000000000081565b6001805460ff1916811790555f8055604051632e1a7d4d60e01b8152600481018290527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b031690632e1a7d4d906024015f604051808303815f87803b15801561030f575f5ffd5b505af1158015610321573d5f5f3e3d5ffd5b50506001805460ff19169055505050565b60405163095ea7b360e01b81526001600160a01b037f000000000000000000000000000000000000000000000000000000000000000081166004830152602482018390527f0000000000000000000000000000000000000000000000000000000000000000169063095ea7b3906044016020604051808303815f875af11580156103be573d5f5f3e3d5ffd5b505050506040513d601f19601f820116820180604052508101906103e291906104ad565b5060405163b6b55f2560e01b8152600481018290527f00000000000000000000000000000000000000000000000000000000000000006001600160a01b03169063b6b55f25906024015f604051808303815f87803b158015610442575f5ffd5b505af1158015610454573d5f5f3e3d5ffd5b5050505050565b5f6001820161047857634e487b7160e01b5f52601160045260245ffd5b5060010190565b5f6020828403121561048f575f5ffd5b5051919050565b5f602082840312156104a6575f5ffd5b5035919050565b5f602082840312156104bd575f5ffd5b815180151581146104cc575f5ffd5b939250505056fea26469706673582212203454535c7c56695d50f0ebcffdd1dcf2751c7691a61f8970b7822dc18c1fe0c364736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE PUSH1 0x4 CALLDATASIZE LT PUSH2 0x57 JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0x3C0BBCD9 EQ PUSH2 0x195 JUMPI DUP1 PUSH4 0x3E413BEE EQ PUSH2 0x1C3 JUMPI DUP1 PUSH4 0x407C2821 EQ PUSH2 0x20E JUMPI DUP1 PUSH4 0x7D647817 EQ PUSH2 0x230 JUMPI DUP1 PUSH4 0xB0462296 EQ PUSH2 0x24F JUMPI DUP1 PUSH4 0xFBFA77CF EQ PUSH2 0x26E JUMPI PUSH0 PUSH0 REVERT JUMPDEST CALLDATASIZE PUSH2 0x191 JUMPI PUSH1 0x1 SLOAD PUSH1 0xFF AND DUP1 ISZERO PUSH2 0x6F JUMPI POP PUSH1 0x2 PUSH0 SLOAD LT JUMPDEST ISZERO PUSH2 0x18F JUMPI PUSH0 DUP1 SLOAD SWAP1 DUP1 PUSH2 0x82 DUP4 PUSH2 0x45B JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP POP PUSH1 0x40 MLOAD PUSH4 0x27E235E3 PUSH1 0xE0 SHL DUP2 MSTORE ADDRESS PUSH1 0x4 DUP3 ADD MSTORE PUSH0 SWAP1 PUSH32 0x0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 PUSH4 0x27E235E3 SWAP1 PUSH1 0x24 ADD PUSH1 0x20 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 DUP7 GAS STATICCALL ISZERO DUP1 ISZERO PUSH2 0xEB JUMPI RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY RETURNDATASIZE PUSH0 REVERT JUMPDEST POP POP POP POP PUSH1 0x40 MLOAD RETURNDATASIZE PUSH1 0x1F NOT PUSH1 0x1F DUP3 ADD AND DUP3 ADD DUP1 PUSH1 0x40 MSTORE POP DUP2 ADD SWAP1 PUSH2 0x10F SWAP2 SWAP1 PUSH2 0x47F JUMP JUMPDEST SWAP1 POP DUP1 ISZERO PUSH2 0x18D JUMPI PUSH1 0x40 MLOAD PUSH4 0x2E1A7D4D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD DUP3 SWAP1 MSTORE PUSH32 0x0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 PUSH4 0x2E1A7D4D SWAP1 PUSH1 0x24 ADD PUSH0 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 PUSH0 DUP8 DUP1 EXTCODESIZE ISZERO DUP1 ISZERO PUSH2 0x176 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP GAS CALL ISZERO DUP1 ISZERO PUSH2 0x188 JUMPI RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY RETURNDATASIZE PUSH0 REVERT JUMPDEST POP POP POP POP JUMPDEST POP JUMPDEST STOP JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x1A0 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x1 SLOAD PUSH2 0x1AE SWAP1 PUSH1 0xFF AND DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 ISZERO ISZERO DUP2 MSTORE PUSH1 0x20 ADD JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x1CE JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x1F6 PUSH32 0x0 DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP1 SWAP2 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0x1BA JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x219 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x222 PUSH0 SLOAD DUP2 JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0x1BA JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x23B JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x18F PUSH2 0x24A CALLDATASIZE PUSH1 0x4 PUSH2 0x496 JUMP JUMPDEST PUSH2 0x2A1 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x25A JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x18F PUSH2 0x269 CALLDATASIZE PUSH1 0x4 PUSH2 0x496 JUMP JUMPDEST PUSH2 0x332 JUMP JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x279 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x1F6 PUSH32 0x0 DUP2 JUMP JUMPDEST PUSH1 0x1 DUP1 SLOAD PUSH1 0xFF NOT AND DUP2 OR SWAP1 SSTORE PUSH0 DUP1 SSTORE PUSH1 0x40 MLOAD PUSH4 0x2E1A7D4D PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD DUP3 SWAP1 MSTORE PUSH32 0x0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 PUSH4 0x2E1A7D4D SWAP1 PUSH1 0x24 ADD PUSH0 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 PUSH0 DUP8 DUP1 EXTCODESIZE ISZERO DUP1 ISZERO PUSH2 0x30F JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP GAS CALL ISZERO DUP1 ISZERO PUSH2 0x321 JUMPI RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY RETURNDATASIZE PUSH0 REVERT JUMPDEST POP POP PUSH1 0x1 DUP1 SLOAD PUSH1 0xFF NOT AND SWAP1 SSTORE POP POP POP JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH4 0x95EA7B3 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB PUSH32 0x0 DUP2 AND PUSH1 0x4 DUP4 ADD MSTORE PUSH1 0x24 DUP3 ADD DUP4 SWAP1 MSTORE PUSH32 0x0 AND SWAP1 PUSH4 0x95EA7B3 SWAP1 PUSH1 0x44 ADD PUSH1 0x20 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 PUSH0 DUP8 GAS CALL ISZERO DUP1 ISZERO PUSH2 0x3BE JUMPI RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY RETURNDATASIZE PUSH0 REVERT JUMPDEST POP POP POP POP PUSH1 0x40 MLOAD RETURNDATASIZE PUSH1 0x1F NOT PUSH1 0x1F DUP3 ADD AND DUP3 ADD DUP1 PUSH1 0x40 MSTORE POP DUP2 ADD SWAP1 PUSH2 0x3E2 SWAP2 SWAP1 PUSH2 0x4AD JUMP JUMPDEST POP PUSH1 0x40 MLOAD PUSH4 0xB6B55F25 PUSH1 0xE0 SHL DUP2 MSTORE PUSH1 0x4 DUP2 ADD DUP3 SWAP1 MSTORE PUSH32 0x0 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND SWAP1 PUSH4 0xB6B55F25 SWAP1 PUSH1 0x24 ADD PUSH0 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 PUSH0 DUP8 DUP1 EXTCODESIZE ISZERO DUP1 ISZERO PUSH2 0x442 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP GAS CALL ISZERO DUP1 ISZERO PUSH2 0x454 JUMPI RETURNDATASIZE PUSH0 PUSH0 RETURNDATACOPY RETURNDATASIZE PUSH0 REVERT JUMPDEST POP POP POP POP POP JUMP JUMPDEST PUSH0 PUSH1 0x1 DUP3 ADD PUSH2 0x478 JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x11 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST POP PUSH1 0x1 ADD SWAP1 JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x48F JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP MLOAD SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x4A6 JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP CALLDATALOAD SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x4BD JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 MLOAD DUP1 ISZERO ISZERO DUP2 EQ PUSH2 0x4CC JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP4 SWAP3 POP POP POP JUMP INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 CALLVALUE SLOAD MSTORE8 TLOAD PUSH29 0x56695D50F0EBCFFDD1DCF2751C7691A61F8970B7822DC18C1FE0C36473 PUSH16 0x6C634300081C00330000000000000000 ",
      "sourceMap": "1013:1116:1:-:0;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;1910:9;;;;:28;;;;;1937:1;1923:11;;:15;1910:28;1906:213;;;1955:11;:13;;;:11;:13;;;:::i;:::-;;;;-1:-1:-1;;1997:29:1;;-1:-1:-1;;;1997:29:1;;2020:4;1997:29;;;397:51:2;1983:11:1;;1997:5;-1:-1:-1;;;;;1997:14:1;;;;370:18:2;;1997:29:1;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;:::i;:::-;1983:43;-1:-1:-1;2045:7:1;;2041:67;;2073:19;;-1:-1:-1;;;2073:19:1;;;;;794:25:2;;;2073:5:1;-1:-1:-1;;;;;2073:14:1;;;;767:18:2;;2073:19:1;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;2041:67;1940:179;1906:213;1013:1116;;;;;1152:21;;;;;;;;;;-1:-1:-1;1152:21:1;;;;;;;;;;;995:14:2;;988:22;970:41;;958:2;943:18;1152:21:1;;;;;;;;1084:28;;;;;;;;;;;;;;;;;;-1:-1:-1;;;;;415:32:2;;;397:51;;385:2;370:18;1084:28:1;251:203:2;1119:26:1;;;;;;;;;;;;;;;;;;;794:25:2;;;782:2;767:18;1119:26:1;648:177:2;1582:171:1;;;;;;;;;;-1:-1:-1;1582:171:1;;;;;:::i;:::-;;:::i;1383:136::-;;;;;;;;;;-1:-1:-1;1383:136:1;;;;;:::i;:::-;;:::i;1048:29::-;;;;;;;;;;;;;;;1582:171;1654:4;1642:16;;-1:-1:-1;;1642:16:1;;;;;-1:-1:-1;1669:15:1;;1695:22;;-1:-1:-1;;;1695:22:1;;;;;794:25:2;;;1695:5:1;-1:-1:-1;;;;;1695:14:1;;;;767:18:2;;1695:22:1;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;-1:-1:-1;;1728:9:1;:17;;-1:-1:-1;;1728:17:1;;;-1:-1:-1;;;1582:171:1:o;1383:136::-;1443:36;;-1:-1:-1;;;1443:36:1;;-1:-1:-1;;;;;1464:5:1;1842:32:2;;1443:36:1;;;1824:51:2;1891:18;;;1884:34;;;1443:4:1;:12;;;;1797:18:2;;1443:36:1;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;:::i;:::-;-1:-1:-1;1490:21:1;;-1:-1:-1;;;1490:21:1;;;;;794:25:2;;;1490:5:1;-1:-1:-1;;;;;1490:13:1;;;;767:18:2;;1490:21:1;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;1383:136;:::o;14:232:2:-;53:3;74:17;;;71:140;;133:10;128:3;124:20;121:1;114:31;168:4;165:1;158:15;196:4;193:1;186:15;71:140;-1:-1:-1;238:1:2;227:13;;14:232::o;459:184::-;529:6;582:2;570:9;561:7;557:23;553:32;550:52;;;598:1;595;588:12;550:52;-1:-1:-1;621:16:2;;459:184;-1:-1:-1;459:184:2:o;1243:180::-;1302:6;1355:2;1343:9;1334:7;1330:23;1326:32;1323:52;;;1371:1;1368;1361:12;1323:52;-1:-1:-1;1394:23:2;;1243:180;-1:-1:-1;1243:180:2:o;1929:277::-;1996:6;2049:2;2037:9;2028:7;2024:23;2020:32;2017:52;;;2065:1;2062;2055:12;2017:52;2097:9;2091:16;2150:5;2143:13;2136:21;2129:5;2126:32;2116:60;;2172:1;2169;2162:12;2116:60;2195:5;1929:277;-1:-1:-1;;;1929:277:2:o"
    },
    "gasEstimates": {
      "creation": {
        "codeDepositCost": "257800",
        "executionCost": "infinite",
        "totalCost": "infinite"
      },
      "external": {
        "attackCount()": "2315",
        "attackWithdraw(uint256)": "infinite",
        "attacking()": "2276",
        "depositToVault(uint256)": "infinite",
        "usdc()": "infinite",
        "vault()": "infinite"
      }
    },
    "methodIdentifiers": {
      "attackCount()": "407c2821",
      "attackWithdraw(uint256)": "7d647817",
      "attacking()": "3c0bbcd9",
      "depositToVault(uint256)": "b0462296",
      "usdc()": "3e413bee",
      "vault()": "fbfa77cf"
    }
  },
  "metadata": "{\"compiler\":{\"version\":\"0.8.28+commit.7893614a\"},\"language\":\"Solidity\",\"output\":{\"abi\":[{\"inputs\":[{\"internalType\":\"address\",\"name\":\"_vault\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"_usdc\",\"type\":\"address\"}],\"stateMutability\":\"nonpayable\",\"type\":\"constructor\"},{\"inputs\":[],\"name\":\"attackCount\",\"outputs\":[{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"uint256\",\"name\":\"amount\",\"type\":\"uint256\"}],\"name\":\"attackWithdraw\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"attacking\",\"outputs\":[{\"internalType\":\"bool\",\"name\":\"\",\"type\":\"bool\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"uint256\",\"name\":\"amount\",\"type\":\"uint256\"}],\"name\":\"depositToVault\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"usdc\",\"outputs\":[{\"internalType\":\"contract IERC20\",\"name\":\"\",\"type\":\"address\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"vault\",\"outputs\":[{\"internalType\":\"contract IVault\",\"name\":\"\",\"type\":\"address\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"stateMutability\":\"payable\",\"type\":\"receive\"}],\"devdoc\":{\"kind\":\"dev\",\"methods\":{},\"version\":1},\"userdoc\":{\"kind\":\"user\",\"methods\":{\"attackWithdraw(uint256)\":{\"notice\":\"Attempt reentrancy attack on withdraw\"},\"depositToVault(uint256)\":{\"notice\":\"Deposit USDC into the vault (legitimate operation for setup)\"}},\"version\":1}},\"settings\":{\"compilationTarget\":{\"project/contracts/test/ReentrancyAttacker.sol\":\"ReentrancyAttacker\"},\"evmVersion\":\"cancun\",\"libraries\":{},\"metadata\":{\"bytecodeHash\":\"ipfs\",\"useLiteralContent\":true},\"optimizer\":{\"enabled\":true,\"runs\":200},\"remappings\":[\"project/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\"]},\"sources\":{\"npm/@openzeppelin/contracts@5.6.1/token/ERC20/IERC20.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (token/ERC20/IERC20.sol)\\n\\npragma solidity >=0.4.16;\\n\\n/**\\n * @dev Interface of the ERC-20 standard as defined in the ERC.\\n */\\ninterface IERC20 {\\n    /**\\n     * @dev Emitted when `value` tokens are moved from one account (`from`) to\\n     * another (`to`).\\n     *\\n     * Note that `value` may be zero.\\n     */\\n    event Transfer(address indexed from, address indexed to, uint256 value);\\n\\n    /**\\n     * @dev Emitted when the allowance of a `spender` for an `owner` is set by\\n     * a call to {approve}. `value` is the new allowance.\\n     */\\n    event Approval(address indexed owner, address indexed spender, uint256 value);\\n\\n    /**\\n     * @dev Returns the value of tokens in existence.\\n     */\\n    function totalSupply() external view returns (uint256);\\n\\n    /**\\n     * @dev Returns the value of tokens owned by `account`.\\n     */\\n    function balanceOf(address account) external view returns (uint256);\\n\\n    /**\\n     * @dev Moves a `value` amount of tokens from the caller's account to `to`.\\n     *\\n     * Returns a boolean value indicating whether the operation succeeded.\\n     *\\n     * Emits a {Transfer} event.\\n     */\\n    function transfer(address to, uint256 value) external returns (bool);\\n\\n    /**\\n     * @dev Returns the remaining number of tokens that `spender` will be\\n     * allowed to spend on behalf of `owner` through {transferFrom}. This is\\n     * zero by default.\\n     *\\n     * This value changes when {approve} or {transferFrom} are called.\\n     */\\n    function allowance(address owner, address spender) external view returns (uint256);\\n\\n    /**\\n     * @dev Sets a `value` amount of tokens as the allowance of `spender` over the\\n     * caller's tokens.\\n     *\\n     * Returns a boolean value indicating whether the operation succeeded.\\n     *\\n     * IMPORTANT: Beware that changing an allowance with this method brings the risk\\n     * that someone may use both the old and the new allowance by unfortunate\\n     * transaction ordering. One possible solution to mitigate this race\\n     * condition is to first reduce the spender's allowance to 0 and set the\\n     * desired value afterwards:\\n     * https://github.com/ethereum/EIPs/issues/20#issuecomment-263524729\\n     *\\n     * Emits an {Approval} event.\\n     */\\n    function approve(address spender, uint256 value) external returns (bool);\\n\\n    /**\\n     * @dev Moves a `value` amount of tokens from `from` to `to` using the\\n     * allowance mechanism. `value` is then deducted from the caller's\\n     * allowance.\\n     *\\n     * Returns a boolean value indicating whether the operation succeeded.\\n     *\\n     * Emits a {Transfer} event.\\n     */\\n    function transferFrom(address from, address to, uint256 value) external returns (bool);\\n}\\n\",\"keccak256\":\"0x74ed01eb66b923d0d0cfe3be84604ac04b76482a55f9dd655e1ef4d367f95bc2\",\"license\":\"MIT\"},\"project/contracts/test/ReentrancyAttacker.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\r\\npragma solidity 0.8.28;\\r\\n\\r\\nimport {IERC20} from \\\"@openzeppelin/contracts/token/ERC20/IERC20.sol\\\";\\r\\n\\r\\n/**\\r\\n * @title ReentrancyAttacker\\r\\n * @notice Test contract that attempts reentrancy on CryptoDuelsVault.withdraw().\\r\\n * @dev Since the vault uses ERC20 (USDC) with SafeERC20, there is no native\\r\\n *      reentrancy vector via receive()/fallback(). This contract is used to\\r\\n *      VERIFY that the CEI pattern + ReentrancyGuard are in place, serving\\r\\n *      as a guardrail against future changes that might introduce a vector.\\r\\n *\\r\\n *      The attack surface is limited because:\\r\\n *      1. USDC is a standard ERC20 \\u2014 no transfer callbacks\\r\\n *      2. Vault uses OpenZeppelin ReentrancyGuard (nonReentrant modifier)\\r\\n *      3. Vault follows CEI: balance updated BEFORE safeTransfer\\r\\n */\\r\\ninterface IVault {\\r\\n    function deposit(uint256 amount) external;\\r\\n    function withdraw(uint256 amount) external;\\r\\n    function balances(address) external view returns (uint256);\\r\\n}\\r\\n\\r\\ncontract ReentrancyAttacker {\\r\\n    IVault public immutable vault;\\r\\n    IERC20 public immutable usdc;\\r\\n    uint256 public attackCount;\\r\\n    bool public attacking;\\r\\n\\r\\n    constructor(address _vault, address _usdc) {\\r\\n        vault = IVault(_vault);\\r\\n        usdc = IERC20(_usdc);\\r\\n    }\\r\\n\\r\\n    /// @notice Deposit USDC into the vault (legitimate operation for setup)\\r\\n    function depositToVault(uint256 amount) external {\\r\\n        usdc.approve(address(vault), amount);\\r\\n        vault.deposit(amount);\\r\\n    }\\r\\n\\r\\n    /// @notice Attempt reentrancy attack on withdraw\\r\\n    function attackWithdraw(uint256 amount) external {\\r\\n        attacking = true;\\r\\n        attackCount = 0;\\r\\n        vault.withdraw(amount);\\r\\n        attacking = false;\\r\\n    }\\r\\n\\r\\n    /// @notice Callback that tries to re-enter withdraw (would only trigger with ETH or malicious ERC20)\\r\\n    receive() external payable {\\r\\n        if (attacking && attackCount < 2) {\\r\\n            attackCount++;\\r\\n            uint256 bal = vault.balances(address(this));\\r\\n            if (bal > 0) {\\r\\n                vault.withdraw(bal);\\r\\n            }\\r\\n        }\\r\\n    }\\r\\n}\\r\\n\",\"keccak256\":\"0x4f3e5707af0b11a6222d06ee38ee14939bc5bba2bc68ed918f62a7fec1df2e16\",\"license\":\"MIT\"}},\"version\":1}",
  "storageLayout": {
    "storage": [
      {
        "astId": 108,
        "contract": "project/contracts/test/ReentrancyAttacker.sol:ReentrancyAttacker",
        "label": "attackCount",
        "offset": 0,
        "slot": "0",
        "type": "t_uint256"
      },
      {
        "astId": 110,
        "contract": "project/contracts/test/ReentrancyAttacker.sol:ReentrancyAttacker",
        "label": "attacking",
        "offset": 0,
        "slot": "1",
        "type": "t_bool"
      }
    ],
    "types": {
      "t_bool": {
        "encoding": "inplace",
        "label": "bool",
        "numberOfBytes": "1"
      },
      "t_uint256": {
        "encoding": "inplace",
        "label": "uint256",
        "numberOfBytes": "32"
      }
    }
  },
  "userdoc": {
    "kind": "user",
    "methods": {
      "attackWithdraw(uint256)": {
        "notice": "Attempt reentrancy attack on withdraw"
      },
      "depositToVault(uint256)": {
        "notice": "Deposit USDC into the vault (legitimate operation for setup)"
      }
    },
    "version": 1
  }
});