export const Artifact_MockVRFCoordinator = /** @type {const} **/ ({
  "contractName": "MockVRFCoordinator",
  "sourceName": "contracts/test/MockVRFCoordinator.sol",
  "abi": [
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": false,
          "internalType": "bytes32",
          "name": "reqHash",
          "type": "bytes32"
        },
        {
          "indexed": false,
          "internalType": "address",
          "name": "consumer",
          "type": "address"
        }
      ],
      "name": "RandomnessRequested",
      "type": "event"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "consumer",
          "type": "address"
        },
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
      "name": "fulfillRandomSeed",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "",
          "type": "uint256"
        },
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "name": "requestRandomness",
      "outputs": [
        {
          "internalType": "bytes32",
          "name": "reqHash",
          "type": "bytes32"
        }
      ],
      "stateMutability": "payable",
      "type": "function"
    }
  ],
  "bytecode": "0x6080604052348015600e575f5ffd5b506102758061001c5f395ff3fe608060405260043610610028575f3560e01c8063c2b1782c1461002c578063e9c75e6614610051575b5f5ffd5b61003f61003a3660046101c7565b610072565b60405190815260200160405180910390f35b34801561005c575f5ffd5b5061007061006b3660046101f9565b6100f8565b005b5f80546001018082556040516bffffffffffffffffffffffff193360601b166020820152603481019190915260540160408051601f198184030181528282528051602091820120808452339184019190915292507f24824956716588cf18c3cb557ee25fa952255246eb51235316882371d343c355910160405180910390a19392505050565b5f5f846001600160a01b03168484604051602401610120929190918252602082015260400190565b60408051601f198184030181529181526020820180516001600160e01b0316632a16e15360e11b179052516101559190610229565b5f604051808303815f865af19150503d805f811461018e576040519150601f19603f3d011682016040523d82523d5f602084013e610193565b606091505b5091509150816101a557805160208201fd5b5050505050565b80356001600160a01b03811681146101c2575f5ffd5b919050565b5f5f5f606084860312156101d9575f5ffd5b83359250602084013591506101f0604085016101ac565b90509250925092565b5f5f5f6060848603121561020b575f5ffd5b610214846101ac565b95602085013595506040909401359392505050565b5f82518060208501845e5f92019182525091905056fea26469706673582212205455e1cc4d7cdf9e541ff82e0a6c893dd6441cdc031fae2ef7d09dc9a22e77e364736f6c634300081c0033",
  "deployedBytecode": "0x608060405260043610610028575f3560e01c8063c2b1782c1461002c578063e9c75e6614610051575b5f5ffd5b61003f61003a3660046101c7565b610072565b60405190815260200160405180910390f35b34801561005c575f5ffd5b5061007061006b3660046101f9565b6100f8565b005b5f80546001018082556040516bffffffffffffffffffffffff193360601b166020820152603481019190915260540160408051601f198184030181528282528051602091820120808452339184019190915292507f24824956716588cf18c3cb557ee25fa952255246eb51235316882371d343c355910160405180910390a19392505050565b5f5f846001600160a01b03168484604051602401610120929190918252602082015260400190565b60408051601f198184030181529181526020820180516001600160e01b0316632a16e15360e11b179052516101559190610229565b5f604051808303815f865af19150503d805f811461018e576040519150601f19603f3d011682016040523d82523d5f602084013e610193565b606091505b5091509150816101a557805160208201fd5b5050505050565b80356001600160a01b03811681146101c2575f5ffd5b919050565b5f5f5f606084860312156101d9575f5ffd5b83359250602084013591506101f0604085016101ac565b90509250925092565b5f5f5f6060848603121561020b575f5ffd5b610214846101ac565b95602085013595506040909401359392505050565b5f82518060208501845e5f92019182525091905056fea26469706673582212205455e1cc4d7cdf9e541ff82e0a6c893dd6441cdc031fae2ef7d09dc9a22e77e364736f6c634300081c0033",
  "linkReferences": {},
  "deployedLinkReferences": {},
  "immutableReferences": {},
  "inputSourceName": "project/contracts/test/MockVRFCoordinator.sol",
  "devdoc": {
    "details": "Stores request hashes and provides a helper to trigger callbacks      with controlled seeds for deterministic testing.",
    "kind": "dev",
    "methods": {
      "fulfillRandomSeed(address,bytes32,uint256)": {
        "params": {
          "consumer": "The VRFConsumer contract to call.",
          "randomSeed": "The seed to deliver.",
          "reqHash": "The request hash to fulfill."
        }
      },
      "requestRandomness(uint256,uint256,address)": {
        "details": "Accepts RON payment via msg.value (mimics real coordinator)."
      }
    },
    "title": "MockVRFCoordinator",
    "version": 1
  },
  "evm": {
    "bytecode": {
      "functionDebugData": {},
      "generatedSources": [],
      "linkReferences": {},
      "object": "6080604052348015600e575f5ffd5b506102758061001c5f395ff3fe608060405260043610610028575f3560e01c8063c2b1782c1461002c578063e9c75e6614610051575b5f5ffd5b61003f61003a3660046101c7565b610072565b60405190815260200160405180910390f35b34801561005c575f5ffd5b5061007061006b3660046101f9565b6100f8565b005b5f80546001018082556040516bffffffffffffffffffffffff193360601b166020820152603481019190915260540160408051601f198184030181528282528051602091820120808452339184019190915292507f24824956716588cf18c3cb557ee25fa952255246eb51235316882371d343c355910160405180910390a19392505050565b5f5f846001600160a01b03168484604051602401610120929190918252602082015260400190565b60408051601f198184030181529181526020820180516001600160e01b0316632a16e15360e11b179052516101559190610229565b5f604051808303815f865af19150503d805f811461018e576040519150601f19603f3d011682016040523d82523d5f602084013e610193565b606091505b5091509150816101a557805160208201fd5b5050505050565b80356001600160a01b03811681146101c2575f5ffd5b919050565b5f5f5f606084860312156101d9575f5ffd5b83359250602084013591506101f0604085016101ac565b90509250925092565b5f5f5f6060848603121561020b575f5ffd5b610214846101ac565b95602085013595506040909401359392505050565b5f82518060208501845e5f92019182525091905056fea26469706673582212205455e1cc4d7cdf9e541ff82e0a6c893dd6441cdc031fae2ef7d09dc9a22e77e364736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH1 0xE JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x275 DUP1 PUSH2 0x1C PUSH0 CODECOPY PUSH0 RETURN INVALID PUSH1 0x80 PUSH1 0x40 MSTORE PUSH1 0x4 CALLDATASIZE LT PUSH2 0x28 JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0xC2B1782C EQ PUSH2 0x2C JUMPI DUP1 PUSH4 0xE9C75E66 EQ PUSH2 0x51 JUMPI JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x3F PUSH2 0x3A CALLDATASIZE PUSH1 0x4 PUSH2 0x1C7 JUMP JUMPDEST PUSH2 0x72 JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 DUP2 MSTORE PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x5C JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x70 PUSH2 0x6B CALLDATASIZE PUSH1 0x4 PUSH2 0x1F9 JUMP JUMPDEST PUSH2 0xF8 JUMP JUMPDEST STOP JUMPDEST PUSH0 DUP1 SLOAD PUSH1 0x1 ADD DUP1 DUP3 SSTORE PUSH1 0x40 MLOAD PUSH12 0xFFFFFFFFFFFFFFFFFFFFFFFF NOT CALLER PUSH1 0x60 SHL AND PUSH1 0x20 DUP3 ADD MSTORE PUSH1 0x34 DUP2 ADD SWAP2 SWAP1 SWAP2 MSTORE PUSH1 0x54 ADD PUSH1 0x40 DUP1 MLOAD PUSH1 0x1F NOT DUP2 DUP5 SUB ADD DUP2 MSTORE DUP3 DUP3 MSTORE DUP1 MLOAD PUSH1 0x20 SWAP2 DUP3 ADD KECCAK256 DUP1 DUP5 MSTORE CALLER SWAP2 DUP5 ADD SWAP2 SWAP1 SWAP2 MSTORE SWAP3 POP PUSH32 0x24824956716588CF18C3CB557EE25FA952255246EB51235316882371D343C355 SWAP2 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG1 SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH0 PUSH0 DUP5 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP5 DUP5 PUSH1 0x40 MLOAD PUSH1 0x24 ADD PUSH2 0x120 SWAP3 SWAP2 SWAP1 SWAP2 DUP3 MSTORE PUSH1 0x20 DUP3 ADD MSTORE PUSH1 0x40 ADD SWAP1 JUMP JUMPDEST PUSH1 0x40 DUP1 MLOAD PUSH1 0x1F NOT DUP2 DUP5 SUB ADD DUP2 MSTORE SWAP2 DUP2 MSTORE PUSH1 0x20 DUP3 ADD DUP1 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xE0 SHL SUB AND PUSH4 0x2A16E153 PUSH1 0xE1 SHL OR SWAP1 MSTORE MLOAD PUSH2 0x155 SWAP2 SWAP1 PUSH2 0x229 JUMP JUMPDEST PUSH0 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 PUSH0 DUP7 GAS CALL SWAP2 POP POP RETURNDATASIZE DUP1 PUSH0 DUP2 EQ PUSH2 0x18E JUMPI PUSH1 0x40 MLOAD SWAP2 POP PUSH1 0x1F NOT PUSH1 0x3F RETURNDATASIZE ADD AND DUP3 ADD PUSH1 0x40 MSTORE RETURNDATASIZE DUP3 MSTORE RETURNDATASIZE PUSH0 PUSH1 0x20 DUP5 ADD RETURNDATACOPY PUSH2 0x193 JUMP JUMPDEST PUSH1 0x60 SWAP2 POP JUMPDEST POP SWAP2 POP SWAP2 POP DUP2 PUSH2 0x1A5 JUMPI DUP1 MLOAD PUSH1 0x20 DUP3 ADD REVERT JUMPDEST POP POP POP POP POP JUMP JUMPDEST DUP1 CALLDATALOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND DUP2 EQ PUSH2 0x1C2 JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH1 0x60 DUP5 DUP7 SUB SLT ISZERO PUSH2 0x1D9 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP4 CALLDATALOAD SWAP3 POP PUSH1 0x20 DUP5 ADD CALLDATALOAD SWAP2 POP PUSH2 0x1F0 PUSH1 0x40 DUP6 ADD PUSH2 0x1AC JUMP JUMPDEST SWAP1 POP SWAP3 POP SWAP3 POP SWAP3 JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH1 0x60 DUP5 DUP7 SUB SLT ISZERO PUSH2 0x20B JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x214 DUP5 PUSH2 0x1AC JUMP JUMPDEST SWAP6 PUSH1 0x20 DUP6 ADD CALLDATALOAD SWAP6 POP PUSH1 0x40 SWAP1 SWAP5 ADD CALLDATALOAD SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH0 DUP3 MLOAD DUP1 PUSH1 0x20 DUP6 ADD DUP5 MCOPY PUSH0 SWAP3 ADD SWAP2 DUP3 MSTORE POP SWAP2 SWAP1 POP JUMP INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 SLOAD SSTORE 0xE1 0xCC 0x4D PUSH29 0xDF9E541FF82E0A6C893DD6441CDC031FAE2EF7D09DC9A22E77E364736F PUSH13 0x634300081C0033000000000000 ",
      "sourceMap": "295:1529:33:-:0;;;;;;;;;;;;;;;;;;;"
    },
    "deployedBytecode": {
      "functionDebugData": {
        "@fulfillRandomSeed_5280": {
          "entryPoint": 248,
          "id": 5280,
          "parameterSlots": 3,
          "returnSlots": 0
        },
        "@requestRandomness_5250": {
          "entryPoint": 114,
          "id": 5250,
          "parameterSlots": 3,
          "returnSlots": 1
        },
        "abi_decode_address": {
          "entryPoint": 428,
          "id": null,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_addresst_bytes32t_uint256": {
          "entryPoint": 505,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 3
        },
        "abi_decode_tuple_t_uint256t_uint256t_address": {
          "entryPoint": 455,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 3
        },
        "abi_encode_tuple_packed_t_address_t_uint256__to_t_address_t_uint256__nonPadded_inplace_fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 3,
          "returnSlots": 1
        },
        "abi_encode_tuple_packed_t_bytes_memory_ptr__to_t_bytes_memory_ptr__nonPadded_inplace_fromStack_reversed": {
          "entryPoint": 553,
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
        "abi_encode_tuple_t_bytes32_t_address__to_t_bytes32_t_address__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 3,
          "returnSlots": 1
        },
        "abi_encode_tuple_t_bytes32_t_uint256__to_t_bytes32_t_uint256__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 3,
          "returnSlots": 1
        }
      },
      "generatedSources": [
        {
          "ast": {
            "nativeSrc": "0:2306:36",
            "nodeType": "YulBlock",
            "src": "0:2306:36",
            "statements": [
              {
                "nativeSrc": "6:3:36",
                "nodeType": "YulBlock",
                "src": "6:3:36",
                "statements": []
              },
              {
                "body": {
                  "nativeSrc": "63:124:36",
                  "nodeType": "YulBlock",
                  "src": "63:124:36",
                  "statements": [
                    {
                      "nativeSrc": "73:29:36",
                      "nodeType": "YulAssignment",
                      "src": "73:29:36",
                      "value": {
                        "arguments": [
                          {
                            "name": "offset",
                            "nativeSrc": "95:6:36",
                            "nodeType": "YulIdentifier",
                            "src": "95:6:36"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "82:12:36",
                          "nodeType": "YulIdentifier",
                          "src": "82:12:36"
                        },
                        "nativeSrc": "82:20:36",
                        "nodeType": "YulFunctionCall",
                        "src": "82:20:36"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "73:5:36",
                          "nodeType": "YulIdentifier",
                          "src": "73:5:36"
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "165:16:36",
                        "nodeType": "YulBlock",
                        "src": "165:16:36",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "174:1:36",
                                  "nodeType": "YulLiteral",
                                  "src": "174:1:36",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "177:1:36",
                                  "nodeType": "YulLiteral",
                                  "src": "177:1:36",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "167:6:36",
                                "nodeType": "YulIdentifier",
                                "src": "167:6:36"
                              },
                              "nativeSrc": "167:12:36",
                              "nodeType": "YulFunctionCall",
                              "src": "167:12:36"
                            },
                            "nativeSrc": "167:12:36",
                            "nodeType": "YulExpressionStatement",
                            "src": "167:12:36"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "124:5:36",
                                "nodeType": "YulIdentifier",
                                "src": "124:5:36"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "135:5:36",
                                    "nodeType": "YulIdentifier",
                                    "src": "135:5:36"
                                  },
                                  {
                                    "arguments": [
                                      {
                                        "arguments": [
                                          {
                                            "kind": "number",
                                            "nativeSrc": "150:3:36",
                                            "nodeType": "YulLiteral",
                                            "src": "150:3:36",
                                            "type": "",
                                            "value": "160"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "155:1:36",
                                            "nodeType": "YulLiteral",
                                            "src": "155:1:36",
                                            "type": "",
                                            "value": "1"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "shl",
                                          "nativeSrc": "146:3:36",
                                          "nodeType": "YulIdentifier",
                                          "src": "146:3:36"
                                        },
                                        "nativeSrc": "146:11:36",
                                        "nodeType": "YulFunctionCall",
                                        "src": "146:11:36"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "159:1:36",
                                        "nodeType": "YulLiteral",
                                        "src": "159:1:36",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "sub",
                                      "nativeSrc": "142:3:36",
                                      "nodeType": "YulIdentifier",
                                      "src": "142:3:36"
                                    },
                                    "nativeSrc": "142:19:36",
                                    "nodeType": "YulFunctionCall",
                                    "src": "142:19:36"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "131:3:36",
                                  "nodeType": "YulIdentifier",
                                  "src": "131:3:36"
                                },
                                "nativeSrc": "131:31:36",
                                "nodeType": "YulFunctionCall",
                                "src": "131:31:36"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "121:2:36",
                              "nodeType": "YulIdentifier",
                              "src": "121:2:36"
                            },
                            "nativeSrc": "121:42:36",
                            "nodeType": "YulFunctionCall",
                            "src": "121:42:36"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "114:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "114:6:36"
                        },
                        "nativeSrc": "114:50:36",
                        "nodeType": "YulFunctionCall",
                        "src": "114:50:36"
                      },
                      "nativeSrc": "111:70:36",
                      "nodeType": "YulIf",
                      "src": "111:70:36"
                    }
                  ]
                },
                "name": "abi_decode_address",
                "nativeSrc": "14:173:36",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "offset",
                    "nativeSrc": "42:6:36",
                    "nodeType": "YulTypedName",
                    "src": "42:6:36",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value",
                    "nativeSrc": "53:5:36",
                    "nodeType": "YulTypedName",
                    "src": "53:5:36",
                    "type": ""
                  }
                ],
                "src": "14:173:36"
              },
              {
                "body": {
                  "nativeSrc": "296:316:36",
                  "nodeType": "YulBlock",
                  "src": "296:316:36",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "342:16:36",
                        "nodeType": "YulBlock",
                        "src": "342:16:36",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "351:1:36",
                                  "nodeType": "YulLiteral",
                                  "src": "351:1:36",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "354:1:36",
                                  "nodeType": "YulLiteral",
                                  "src": "354:1:36",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "344:6:36",
                                "nodeType": "YulIdentifier",
                                "src": "344:6:36"
                              },
                              "nativeSrc": "344:12:36",
                              "nodeType": "YulFunctionCall",
                              "src": "344:12:36"
                            },
                            "nativeSrc": "344:12:36",
                            "nodeType": "YulExpressionStatement",
                            "src": "344:12:36"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "317:7:36",
                                "nodeType": "YulIdentifier",
                                "src": "317:7:36"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "326:9:36",
                                "nodeType": "YulIdentifier",
                                "src": "326:9:36"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "313:3:36",
                              "nodeType": "YulIdentifier",
                              "src": "313:3:36"
                            },
                            "nativeSrc": "313:23:36",
                            "nodeType": "YulFunctionCall",
                            "src": "313:23:36"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "338:2:36",
                            "nodeType": "YulLiteral",
                            "src": "338:2:36",
                            "type": "",
                            "value": "96"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "309:3:36",
                          "nodeType": "YulIdentifier",
                          "src": "309:3:36"
                        },
                        "nativeSrc": "309:32:36",
                        "nodeType": "YulFunctionCall",
                        "src": "309:32:36"
                      },
                      "nativeSrc": "306:52:36",
                      "nodeType": "YulIf",
                      "src": "306:52:36"
                    },
                    {
                      "nativeSrc": "367:14:36",
                      "nodeType": "YulVariableDeclaration",
                      "src": "367:14:36",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "380:1:36",
                        "nodeType": "YulLiteral",
                        "src": "380:1:36",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "371:5:36",
                          "nodeType": "YulTypedName",
                          "src": "371:5:36",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "390:32:36",
                      "nodeType": "YulAssignment",
                      "src": "390:32:36",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "412:9:36",
                            "nodeType": "YulIdentifier",
                            "src": "412:9:36"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "399:12:36",
                          "nodeType": "YulIdentifier",
                          "src": "399:12:36"
                        },
                        "nativeSrc": "399:23:36",
                        "nodeType": "YulFunctionCall",
                        "src": "399:23:36"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "390:5:36",
                          "nodeType": "YulIdentifier",
                          "src": "390:5:36"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "431:15:36",
                      "nodeType": "YulAssignment",
                      "src": "431:15:36",
                      "value": {
                        "name": "value",
                        "nativeSrc": "441:5:36",
                        "nodeType": "YulIdentifier",
                        "src": "441:5:36"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "431:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "431:6:36"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "455:16:36",
                      "nodeType": "YulVariableDeclaration",
                      "src": "455:16:36",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "470:1:36",
                        "nodeType": "YulLiteral",
                        "src": "470:1:36",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value_1",
                          "nativeSrc": "459:7:36",
                          "nodeType": "YulTypedName",
                          "src": "459:7:36",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "480:43:36",
                      "nodeType": "YulAssignment",
                      "src": "480:43:36",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "508:9:36",
                                "nodeType": "YulIdentifier",
                                "src": "508:9:36"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "519:2:36",
                                "nodeType": "YulLiteral",
                                "src": "519:2:36",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "504:3:36",
                              "nodeType": "YulIdentifier",
                              "src": "504:3:36"
                            },
                            "nativeSrc": "504:18:36",
                            "nodeType": "YulFunctionCall",
                            "src": "504:18:36"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "491:12:36",
                          "nodeType": "YulIdentifier",
                          "src": "491:12:36"
                        },
                        "nativeSrc": "491:32:36",
                        "nodeType": "YulFunctionCall",
                        "src": "491:32:36"
                      },
                      "variableNames": [
                        {
                          "name": "value_1",
                          "nativeSrc": "480:7:36",
                          "nodeType": "YulIdentifier",
                          "src": "480:7:36"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "532:17:36",
                      "nodeType": "YulAssignment",
                      "src": "532:17:36",
                      "value": {
                        "name": "value_1",
                        "nativeSrc": "542:7:36",
                        "nodeType": "YulIdentifier",
                        "src": "542:7:36"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "532:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "532:6:36"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "558:48:36",
                      "nodeType": "YulAssignment",
                      "src": "558:48:36",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "591:9:36",
                                "nodeType": "YulIdentifier",
                                "src": "591:9:36"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "602:2:36",
                                "nodeType": "YulLiteral",
                                "src": "602:2:36",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "587:3:36",
                              "nodeType": "YulIdentifier",
                              "src": "587:3:36"
                            },
                            "nativeSrc": "587:18:36",
                            "nodeType": "YulFunctionCall",
                            "src": "587:18:36"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "568:18:36",
                          "nodeType": "YulIdentifier",
                          "src": "568:18:36"
                        },
                        "nativeSrc": "568:38:36",
                        "nodeType": "YulFunctionCall",
                        "src": "568:38:36"
                      },
                      "variableNames": [
                        {
                          "name": "value2",
                          "nativeSrc": "558:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "558:6:36"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_uint256t_uint256t_address",
                "nativeSrc": "192:420:36",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "246:9:36",
                    "nodeType": "YulTypedName",
                    "src": "246:9:36",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "257:7:36",
                    "nodeType": "YulTypedName",
                    "src": "257:7:36",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "269:6:36",
                    "nodeType": "YulTypedName",
                    "src": "269:6:36",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "277:6:36",
                    "nodeType": "YulTypedName",
                    "src": "277:6:36",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "285:6:36",
                    "nodeType": "YulTypedName",
                    "src": "285:6:36",
                    "type": ""
                  }
                ],
                "src": "192:420:36"
              },
              {
                "body": {
                  "nativeSrc": "718:76:36",
                  "nodeType": "YulBlock",
                  "src": "718:76:36",
                  "statements": [
                    {
                      "nativeSrc": "728:26:36",
                      "nodeType": "YulAssignment",
                      "src": "728:26:36",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "740:9:36",
                            "nodeType": "YulIdentifier",
                            "src": "740:9:36"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "751:2:36",
                            "nodeType": "YulLiteral",
                            "src": "751:2:36",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "736:3:36",
                          "nodeType": "YulIdentifier",
                          "src": "736:3:36"
                        },
                        "nativeSrc": "736:18:36",
                        "nodeType": "YulFunctionCall",
                        "src": "736:18:36"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "728:4:36",
                          "nodeType": "YulIdentifier",
                          "src": "728:4:36"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "770:9:36",
                            "nodeType": "YulIdentifier",
                            "src": "770:9:36"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "781:6:36",
                            "nodeType": "YulIdentifier",
                            "src": "781:6:36"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "763:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "763:6:36"
                        },
                        "nativeSrc": "763:25:36",
                        "nodeType": "YulFunctionCall",
                        "src": "763:25:36"
                      },
                      "nativeSrc": "763:25:36",
                      "nodeType": "YulExpressionStatement",
                      "src": "763:25:36"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_bytes32__to_t_bytes32__fromStack_reversed",
                "nativeSrc": "617:177:36",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "687:9:36",
                    "nodeType": "YulTypedName",
                    "src": "687:9:36",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "698:6:36",
                    "nodeType": "YulTypedName",
                    "src": "698:6:36",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "709:4:36",
                    "nodeType": "YulTypedName",
                    "src": "709:4:36",
                    "type": ""
                  }
                ],
                "src": "617:177:36"
              },
              {
                "body": {
                  "nativeSrc": "903:264:36",
                  "nodeType": "YulBlock",
                  "src": "903:264:36",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "949:16:36",
                        "nodeType": "YulBlock",
                        "src": "949:16:36",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "958:1:36",
                                  "nodeType": "YulLiteral",
                                  "src": "958:1:36",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "961:1:36",
                                  "nodeType": "YulLiteral",
                                  "src": "961:1:36",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "951:6:36",
                                "nodeType": "YulIdentifier",
                                "src": "951:6:36"
                              },
                              "nativeSrc": "951:12:36",
                              "nodeType": "YulFunctionCall",
                              "src": "951:12:36"
                            },
                            "nativeSrc": "951:12:36",
                            "nodeType": "YulExpressionStatement",
                            "src": "951:12:36"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "924:7:36",
                                "nodeType": "YulIdentifier",
                                "src": "924:7:36"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "933:9:36",
                                "nodeType": "YulIdentifier",
                                "src": "933:9:36"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "920:3:36",
                              "nodeType": "YulIdentifier",
                              "src": "920:3:36"
                            },
                            "nativeSrc": "920:23:36",
                            "nodeType": "YulFunctionCall",
                            "src": "920:23:36"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "945:2:36",
                            "nodeType": "YulLiteral",
                            "src": "945:2:36",
                            "type": "",
                            "value": "96"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "916:3:36",
                          "nodeType": "YulIdentifier",
                          "src": "916:3:36"
                        },
                        "nativeSrc": "916:32:36",
                        "nodeType": "YulFunctionCall",
                        "src": "916:32:36"
                      },
                      "nativeSrc": "913:52:36",
                      "nodeType": "YulIf",
                      "src": "913:52:36"
                    },
                    {
                      "nativeSrc": "974:39:36",
                      "nodeType": "YulAssignment",
                      "src": "974:39:36",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1003:9:36",
                            "nodeType": "YulIdentifier",
                            "src": "1003:9:36"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "984:18:36",
                          "nodeType": "YulIdentifier",
                          "src": "984:18:36"
                        },
                        "nativeSrc": "984:29:36",
                        "nodeType": "YulFunctionCall",
                        "src": "984:29:36"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "974:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "974:6:36"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1022:42:36",
                      "nodeType": "YulAssignment",
                      "src": "1022:42:36",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1049:9:36",
                                "nodeType": "YulIdentifier",
                                "src": "1049:9:36"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1060:2:36",
                                "nodeType": "YulLiteral",
                                "src": "1060:2:36",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1045:3:36",
                              "nodeType": "YulIdentifier",
                              "src": "1045:3:36"
                            },
                            "nativeSrc": "1045:18:36",
                            "nodeType": "YulFunctionCall",
                            "src": "1045:18:36"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "1032:12:36",
                          "nodeType": "YulIdentifier",
                          "src": "1032:12:36"
                        },
                        "nativeSrc": "1032:32:36",
                        "nodeType": "YulFunctionCall",
                        "src": "1032:32:36"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "1022:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "1022:6:36"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1073:14:36",
                      "nodeType": "YulVariableDeclaration",
                      "src": "1073:14:36",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "1086:1:36",
                        "nodeType": "YulLiteral",
                        "src": "1086:1:36",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "1077:5:36",
                          "nodeType": "YulTypedName",
                          "src": "1077:5:36",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1096:41:36",
                      "nodeType": "YulAssignment",
                      "src": "1096:41:36",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1122:9:36",
                                "nodeType": "YulIdentifier",
                                "src": "1122:9:36"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1133:2:36",
                                "nodeType": "YulLiteral",
                                "src": "1133:2:36",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1118:3:36",
                              "nodeType": "YulIdentifier",
                              "src": "1118:3:36"
                            },
                            "nativeSrc": "1118:18:36",
                            "nodeType": "YulFunctionCall",
                            "src": "1118:18:36"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "1105:12:36",
                          "nodeType": "YulIdentifier",
                          "src": "1105:12:36"
                        },
                        "nativeSrc": "1105:32:36",
                        "nodeType": "YulFunctionCall",
                        "src": "1105:32:36"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "1096:5:36",
                          "nodeType": "YulIdentifier",
                          "src": "1096:5:36"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1146:15:36",
                      "nodeType": "YulAssignment",
                      "src": "1146:15:36",
                      "value": {
                        "name": "value",
                        "nativeSrc": "1156:5:36",
                        "nodeType": "YulIdentifier",
                        "src": "1156:5:36"
                      },
                      "variableNames": [
                        {
                          "name": "value2",
                          "nativeSrc": "1146:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "1146:6:36"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_addresst_bytes32t_uint256",
                "nativeSrc": "799:368:36",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "853:9:36",
                    "nodeType": "YulTypedName",
                    "src": "853:9:36",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "864:7:36",
                    "nodeType": "YulTypedName",
                    "src": "864:7:36",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "876:6:36",
                    "nodeType": "YulTypedName",
                    "src": "876:6:36",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "884:6:36",
                    "nodeType": "YulTypedName",
                    "src": "884:6:36",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "892:6:36",
                    "nodeType": "YulTypedName",
                    "src": "892:6:36",
                    "type": ""
                  }
                ],
                "src": "799:368:36"
              },
              {
                "body": {
                  "nativeSrc": "1319:147:36",
                  "nodeType": "YulBlock",
                  "src": "1319:147:36",
                  "statements": [
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "pos",
                            "nativeSrc": "1336:3:36",
                            "nodeType": "YulIdentifier",
                            "src": "1336:3:36"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1349:2:36",
                                    "nodeType": "YulLiteral",
                                    "src": "1349:2:36",
                                    "type": "",
                                    "value": "96"
                                  },
                                  {
                                    "name": "value0",
                                    "nativeSrc": "1353:6:36",
                                    "nodeType": "YulIdentifier",
                                    "src": "1353:6:36"
                                  }
                                ],
                                "functionName": {
                                  "name": "shl",
                                  "nativeSrc": "1345:3:36",
                                  "nodeType": "YulIdentifier",
                                  "src": "1345:3:36"
                                },
                                "nativeSrc": "1345:15:36",
                                "nodeType": "YulFunctionCall",
                                "src": "1345:15:36"
                              },
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1366:26:36",
                                    "nodeType": "YulLiteral",
                                    "src": "1366:26:36",
                                    "type": "",
                                    "value": "0xffffffffffffffffffffffff"
                                  }
                                ],
                                "functionName": {
                                  "name": "not",
                                  "nativeSrc": "1362:3:36",
                                  "nodeType": "YulIdentifier",
                                  "src": "1362:3:36"
                                },
                                "nativeSrc": "1362:31:36",
                                "nodeType": "YulFunctionCall",
                                "src": "1362:31:36"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "1341:3:36",
                              "nodeType": "YulIdentifier",
                              "src": "1341:3:36"
                            },
                            "nativeSrc": "1341:53:36",
                            "nodeType": "YulFunctionCall",
                            "src": "1341:53:36"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1329:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "1329:6:36"
                        },
                        "nativeSrc": "1329:66:36",
                        "nodeType": "YulFunctionCall",
                        "src": "1329:66:36"
                      },
                      "nativeSrc": "1329:66:36",
                      "nodeType": "YulExpressionStatement",
                      "src": "1329:66:36"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "pos",
                                "nativeSrc": "1415:3:36",
                                "nodeType": "YulIdentifier",
                                "src": "1415:3:36"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1420:2:36",
                                "nodeType": "YulLiteral",
                                "src": "1420:2:36",
                                "type": "",
                                "value": "20"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1411:3:36",
                              "nodeType": "YulIdentifier",
                              "src": "1411:3:36"
                            },
                            "nativeSrc": "1411:12:36",
                            "nodeType": "YulFunctionCall",
                            "src": "1411:12:36"
                          },
                          {
                            "name": "value1",
                            "nativeSrc": "1425:6:36",
                            "nodeType": "YulIdentifier",
                            "src": "1425:6:36"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1404:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "1404:6:36"
                        },
                        "nativeSrc": "1404:28:36",
                        "nodeType": "YulFunctionCall",
                        "src": "1404:28:36"
                      },
                      "nativeSrc": "1404:28:36",
                      "nodeType": "YulExpressionStatement",
                      "src": "1404:28:36"
                    },
                    {
                      "nativeSrc": "1441:19:36",
                      "nodeType": "YulAssignment",
                      "src": "1441:19:36",
                      "value": {
                        "arguments": [
                          {
                            "name": "pos",
                            "nativeSrc": "1452:3:36",
                            "nodeType": "YulIdentifier",
                            "src": "1452:3:36"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1457:2:36",
                            "nodeType": "YulLiteral",
                            "src": "1457:2:36",
                            "type": "",
                            "value": "52"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1448:3:36",
                          "nodeType": "YulIdentifier",
                          "src": "1448:3:36"
                        },
                        "nativeSrc": "1448:12:36",
                        "nodeType": "YulFunctionCall",
                        "src": "1448:12:36"
                      },
                      "variableNames": [
                        {
                          "name": "end",
                          "nativeSrc": "1441:3:36",
                          "nodeType": "YulIdentifier",
                          "src": "1441:3:36"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_encode_tuple_packed_t_address_t_uint256__to_t_address_t_uint256__nonPadded_inplace_fromStack_reversed",
                "nativeSrc": "1172:294:36",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "pos",
                    "nativeSrc": "1287:3:36",
                    "nodeType": "YulTypedName",
                    "src": "1287:3:36",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "1292:6:36",
                    "nodeType": "YulTypedName",
                    "src": "1292:6:36",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1300:6:36",
                    "nodeType": "YulTypedName",
                    "src": "1300:6:36",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "end",
                    "nativeSrc": "1311:3:36",
                    "nodeType": "YulTypedName",
                    "src": "1311:3:36",
                    "type": ""
                  }
                ],
                "src": "1172:294:36"
              },
              {
                "body": {
                  "nativeSrc": "1600:145:36",
                  "nodeType": "YulBlock",
                  "src": "1600:145:36",
                  "statements": [
                    {
                      "nativeSrc": "1610:26:36",
                      "nodeType": "YulAssignment",
                      "src": "1610:26:36",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1622:9:36",
                            "nodeType": "YulIdentifier",
                            "src": "1622:9:36"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1633:2:36",
                            "nodeType": "YulLiteral",
                            "src": "1633:2:36",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1618:3:36",
                          "nodeType": "YulIdentifier",
                          "src": "1618:3:36"
                        },
                        "nativeSrc": "1618:18:36",
                        "nodeType": "YulFunctionCall",
                        "src": "1618:18:36"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "1610:4:36",
                          "nodeType": "YulIdentifier",
                          "src": "1610:4:36"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1652:9:36",
                            "nodeType": "YulIdentifier",
                            "src": "1652:9:36"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "1663:6:36",
                            "nodeType": "YulIdentifier",
                            "src": "1663:6:36"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1645:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "1645:6:36"
                        },
                        "nativeSrc": "1645:25:36",
                        "nodeType": "YulFunctionCall",
                        "src": "1645:25:36"
                      },
                      "nativeSrc": "1645:25:36",
                      "nodeType": "YulExpressionStatement",
                      "src": "1645:25:36"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1690:9:36",
                                "nodeType": "YulIdentifier",
                                "src": "1690:9:36"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1701:2:36",
                                "nodeType": "YulLiteral",
                                "src": "1701:2:36",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1686:3:36",
                              "nodeType": "YulIdentifier",
                              "src": "1686:3:36"
                            },
                            "nativeSrc": "1686:18:36",
                            "nodeType": "YulFunctionCall",
                            "src": "1686:18:36"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value1",
                                "nativeSrc": "1710:6:36",
                                "nodeType": "YulIdentifier",
                                "src": "1710:6:36"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1726:3:36",
                                        "nodeType": "YulLiteral",
                                        "src": "1726:3:36",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1731:1:36",
                                        "nodeType": "YulLiteral",
                                        "src": "1731:1:36",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "1722:3:36",
                                      "nodeType": "YulIdentifier",
                                      "src": "1722:3:36"
                                    },
                                    "nativeSrc": "1722:11:36",
                                    "nodeType": "YulFunctionCall",
                                    "src": "1722:11:36"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1735:1:36",
                                    "nodeType": "YulLiteral",
                                    "src": "1735:1:36",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "1718:3:36",
                                  "nodeType": "YulIdentifier",
                                  "src": "1718:3:36"
                                },
                                "nativeSrc": "1718:19:36",
                                "nodeType": "YulFunctionCall",
                                "src": "1718:19:36"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "1706:3:36",
                              "nodeType": "YulIdentifier",
                              "src": "1706:3:36"
                            },
                            "nativeSrc": "1706:32:36",
                            "nodeType": "YulFunctionCall",
                            "src": "1706:32:36"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1679:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "1679:6:36"
                        },
                        "nativeSrc": "1679:60:36",
                        "nodeType": "YulFunctionCall",
                        "src": "1679:60:36"
                      },
                      "nativeSrc": "1679:60:36",
                      "nodeType": "YulExpressionStatement",
                      "src": "1679:60:36"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_bytes32_t_address__to_t_bytes32_t_address__fromStack_reversed",
                "nativeSrc": "1471:274:36",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1561:9:36",
                    "nodeType": "YulTypedName",
                    "src": "1561:9:36",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "1572:6:36",
                    "nodeType": "YulTypedName",
                    "src": "1572:6:36",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1580:6:36",
                    "nodeType": "YulTypedName",
                    "src": "1580:6:36",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "1591:4:36",
                    "nodeType": "YulTypedName",
                    "src": "1591:4:36",
                    "type": ""
                  }
                ],
                "src": "1471:274:36"
              },
              {
                "body": {
                  "nativeSrc": "1879:119:36",
                  "nodeType": "YulBlock",
                  "src": "1879:119:36",
                  "statements": [
                    {
                      "nativeSrc": "1889:26:36",
                      "nodeType": "YulAssignment",
                      "src": "1889:26:36",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1901:9:36",
                            "nodeType": "YulIdentifier",
                            "src": "1901:9:36"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1912:2:36",
                            "nodeType": "YulLiteral",
                            "src": "1912:2:36",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1897:3:36",
                          "nodeType": "YulIdentifier",
                          "src": "1897:3:36"
                        },
                        "nativeSrc": "1897:18:36",
                        "nodeType": "YulFunctionCall",
                        "src": "1897:18:36"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "1889:4:36",
                          "nodeType": "YulIdentifier",
                          "src": "1889:4:36"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1931:9:36",
                            "nodeType": "YulIdentifier",
                            "src": "1931:9:36"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "1942:6:36",
                            "nodeType": "YulIdentifier",
                            "src": "1942:6:36"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1924:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "1924:6:36"
                        },
                        "nativeSrc": "1924:25:36",
                        "nodeType": "YulFunctionCall",
                        "src": "1924:25:36"
                      },
                      "nativeSrc": "1924:25:36",
                      "nodeType": "YulExpressionStatement",
                      "src": "1924:25:36"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1969:9:36",
                                "nodeType": "YulIdentifier",
                                "src": "1969:9:36"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1980:2:36",
                                "nodeType": "YulLiteral",
                                "src": "1980:2:36",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1965:3:36",
                              "nodeType": "YulIdentifier",
                              "src": "1965:3:36"
                            },
                            "nativeSrc": "1965:18:36",
                            "nodeType": "YulFunctionCall",
                            "src": "1965:18:36"
                          },
                          {
                            "name": "value1",
                            "nativeSrc": "1985:6:36",
                            "nodeType": "YulIdentifier",
                            "src": "1985:6:36"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1958:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "1958:6:36"
                        },
                        "nativeSrc": "1958:34:36",
                        "nodeType": "YulFunctionCall",
                        "src": "1958:34:36"
                      },
                      "nativeSrc": "1958:34:36",
                      "nodeType": "YulExpressionStatement",
                      "src": "1958:34:36"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_bytes32_t_uint256__to_t_bytes32_t_uint256__fromStack_reversed",
                "nativeSrc": "1750:248:36",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1840:9:36",
                    "nodeType": "YulTypedName",
                    "src": "1840:9:36",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "1851:6:36",
                    "nodeType": "YulTypedName",
                    "src": "1851:6:36",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1859:6:36",
                    "nodeType": "YulTypedName",
                    "src": "1859:6:36",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "1870:4:36",
                    "nodeType": "YulTypedName",
                    "src": "1870:4:36",
                    "type": ""
                  }
                ],
                "src": "1750:248:36"
              },
              {
                "body": {
                  "nativeSrc": "2140:164:36",
                  "nodeType": "YulBlock",
                  "src": "2140:164:36",
                  "statements": [
                    {
                      "nativeSrc": "2150:27:36",
                      "nodeType": "YulVariableDeclaration",
                      "src": "2150:27:36",
                      "value": {
                        "arguments": [
                          {
                            "name": "value0",
                            "nativeSrc": "2170:6:36",
                            "nodeType": "YulIdentifier",
                            "src": "2170:6:36"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "2164:5:36",
                          "nodeType": "YulIdentifier",
                          "src": "2164:5:36"
                        },
                        "nativeSrc": "2164:13:36",
                        "nodeType": "YulFunctionCall",
                        "src": "2164:13:36"
                      },
                      "variables": [
                        {
                          "name": "length",
                          "nativeSrc": "2154:6:36",
                          "nodeType": "YulTypedName",
                          "src": "2154:6:36",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "pos",
                            "nativeSrc": "2192:3:36",
                            "nodeType": "YulIdentifier",
                            "src": "2192:3:36"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "2201:6:36",
                                "nodeType": "YulIdentifier",
                                "src": "2201:6:36"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2209:4:36",
                                "nodeType": "YulLiteral",
                                "src": "2209:4:36",
                                "type": "",
                                "value": "0x20"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "2197:3:36",
                              "nodeType": "YulIdentifier",
                              "src": "2197:3:36"
                            },
                            "nativeSrc": "2197:17:36",
                            "nodeType": "YulFunctionCall",
                            "src": "2197:17:36"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "2216:6:36",
                            "nodeType": "YulIdentifier",
                            "src": "2216:6:36"
                          }
                        ],
                        "functionName": {
                          "name": "mcopy",
                          "nativeSrc": "2186:5:36",
                          "nodeType": "YulIdentifier",
                          "src": "2186:5:36"
                        },
                        "nativeSrc": "2186:37:36",
                        "nodeType": "YulFunctionCall",
                        "src": "2186:37:36"
                      },
                      "nativeSrc": "2186:37:36",
                      "nodeType": "YulExpressionStatement",
                      "src": "2186:37:36"
                    },
                    {
                      "nativeSrc": "2232:26:36",
                      "nodeType": "YulVariableDeclaration",
                      "src": "2232:26:36",
                      "value": {
                        "arguments": [
                          {
                            "name": "pos",
                            "nativeSrc": "2246:3:36",
                            "nodeType": "YulIdentifier",
                            "src": "2246:3:36"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "2251:6:36",
                            "nodeType": "YulIdentifier",
                            "src": "2251:6:36"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "2242:3:36",
                          "nodeType": "YulIdentifier",
                          "src": "2242:3:36"
                        },
                        "nativeSrc": "2242:16:36",
                        "nodeType": "YulFunctionCall",
                        "src": "2242:16:36"
                      },
                      "variables": [
                        {
                          "name": "_1",
                          "nativeSrc": "2236:2:36",
                          "nodeType": "YulTypedName",
                          "src": "2236:2:36",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "_1",
                            "nativeSrc": "2274:2:36",
                            "nodeType": "YulIdentifier",
                            "src": "2274:2:36"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "2278:1:36",
                            "nodeType": "YulLiteral",
                            "src": "2278:1:36",
                            "type": "",
                            "value": "0"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "2267:6:36",
                          "nodeType": "YulIdentifier",
                          "src": "2267:6:36"
                        },
                        "nativeSrc": "2267:13:36",
                        "nodeType": "YulFunctionCall",
                        "src": "2267:13:36"
                      },
                      "nativeSrc": "2267:13:36",
                      "nodeType": "YulExpressionStatement",
                      "src": "2267:13:36"
                    },
                    {
                      "nativeSrc": "2289:9:36",
                      "nodeType": "YulAssignment",
                      "src": "2289:9:36",
                      "value": {
                        "name": "_1",
                        "nativeSrc": "2296:2:36",
                        "nodeType": "YulIdentifier",
                        "src": "2296:2:36"
                      },
                      "variableNames": [
                        {
                          "name": "end",
                          "nativeSrc": "2289:3:36",
                          "nodeType": "YulIdentifier",
                          "src": "2289:3:36"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_encode_tuple_packed_t_bytes_memory_ptr__to_t_bytes_memory_ptr__nonPadded_inplace_fromStack_reversed",
                "nativeSrc": "2003:301:36",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "pos",
                    "nativeSrc": "2116:3:36",
                    "nodeType": "YulTypedName",
                    "src": "2116:3:36",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "2121:6:36",
                    "nodeType": "YulTypedName",
                    "src": "2121:6:36",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "end",
                    "nativeSrc": "2132:3:36",
                    "nodeType": "YulTypedName",
                    "src": "2132:3:36",
                    "type": ""
                  }
                ],
                "src": "2003:301:36"
              }
            ]
          },
          "contents": "{\n    { }\n    function abi_decode_address(offset) -> value\n    {\n        value := calldataload(offset)\n        if iszero(eq(value, and(value, sub(shl(160, 1), 1)))) { revert(0, 0) }\n    }\n    function abi_decode_tuple_t_uint256t_uint256t_address(headStart, dataEnd) -> value0, value1, value2\n    {\n        if slt(sub(dataEnd, headStart), 96) { revert(0, 0) }\n        let value := 0\n        value := calldataload(headStart)\n        value0 := value\n        let value_1 := 0\n        value_1 := calldataload(add(headStart, 32))\n        value1 := value_1\n        value2 := abi_decode_address(add(headStart, 64))\n    }\n    function abi_encode_tuple_t_bytes32__to_t_bytes32__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, value0)\n    }\n    function abi_decode_tuple_t_addresst_bytes32t_uint256(headStart, dataEnd) -> value0, value1, value2\n    {\n        if slt(sub(dataEnd, headStart), 96) { revert(0, 0) }\n        value0 := abi_decode_address(headStart)\n        value1 := calldataload(add(headStart, 32))\n        let value := 0\n        value := calldataload(add(headStart, 64))\n        value2 := value\n    }\n    function abi_encode_tuple_packed_t_address_t_uint256__to_t_address_t_uint256__nonPadded_inplace_fromStack_reversed(pos, value1, value0) -> end\n    {\n        mstore(pos, and(shl(96, value0), not(0xffffffffffffffffffffffff)))\n        mstore(add(pos, 20), value1)\n        end := add(pos, 52)\n    }\n    function abi_encode_tuple_t_bytes32_t_address__to_t_bytes32_t_address__fromStack_reversed(headStart, value1, value0) -> tail\n    {\n        tail := add(headStart, 64)\n        mstore(headStart, value0)\n        mstore(add(headStart, 32), and(value1, sub(shl(160, 1), 1)))\n    }\n    function abi_encode_tuple_t_bytes32_t_uint256__to_t_bytes32_t_uint256__fromStack_reversed(headStart, value1, value0) -> tail\n    {\n        tail := add(headStart, 64)\n        mstore(headStart, value0)\n        mstore(add(headStart, 32), value1)\n    }\n    function abi_encode_tuple_packed_t_bytes_memory_ptr__to_t_bytes_memory_ptr__nonPadded_inplace_fromStack_reversed(pos, value0) -> end\n    {\n        let length := mload(value0)\n        mcopy(pos, add(value0, 0x20), length)\n        let _1 := add(pos, length)\n        mstore(_1, 0)\n        end := _1\n    }\n}",
          "id": 36,
          "language": "Yul",
          "name": "#utility.yul"
        }
      ],
      "immutableReferences": {},
      "linkReferences": {},
      "object": "608060405260043610610028575f3560e01c8063c2b1782c1461002c578063e9c75e6614610051575b5f5ffd5b61003f61003a3660046101c7565b610072565b60405190815260200160405180910390f35b34801561005c575f5ffd5b5061007061006b3660046101f9565b6100f8565b005b5f80546001018082556040516bffffffffffffffffffffffff193360601b166020820152603481019190915260540160408051601f198184030181528282528051602091820120808452339184019190915292507f24824956716588cf18c3cb557ee25fa952255246eb51235316882371d343c355910160405180910390a19392505050565b5f5f846001600160a01b03168484604051602401610120929190918252602082015260400190565b60408051601f198184030181529181526020820180516001600160e01b0316632a16e15360e11b179052516101559190610229565b5f604051808303815f865af19150503d805f811461018e576040519150601f19603f3d011682016040523d82523d5f602084013e610193565b606091505b5091509150816101a557805160208201fd5b5050505050565b80356001600160a01b03811681146101c2575f5ffd5b919050565b5f5f5f606084860312156101d9575f5ffd5b83359250602084013591506101f0604085016101ac565b90509250925092565b5f5f5f6060848603121561020b575f5ffd5b610214846101ac565b95602085013595506040909401359392505050565b5f82518060208501845e5f92019182525091905056fea26469706673582212205455e1cc4d7cdf9e541ff82e0a6c893dd6441cdc031fae2ef7d09dc9a22e77e364736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE PUSH1 0x4 CALLDATASIZE LT PUSH2 0x28 JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0xC2B1782C EQ PUSH2 0x2C JUMPI DUP1 PUSH4 0xE9C75E66 EQ PUSH2 0x51 JUMPI JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x3F PUSH2 0x3A CALLDATASIZE PUSH1 0x4 PUSH2 0x1C7 JUMP JUMPDEST PUSH2 0x72 JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 DUP2 MSTORE PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x5C JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x70 PUSH2 0x6B CALLDATASIZE PUSH1 0x4 PUSH2 0x1F9 JUMP JUMPDEST PUSH2 0xF8 JUMP JUMPDEST STOP JUMPDEST PUSH0 DUP1 SLOAD PUSH1 0x1 ADD DUP1 DUP3 SSTORE PUSH1 0x40 MLOAD PUSH12 0xFFFFFFFFFFFFFFFFFFFFFFFF NOT CALLER PUSH1 0x60 SHL AND PUSH1 0x20 DUP3 ADD MSTORE PUSH1 0x34 DUP2 ADD SWAP2 SWAP1 SWAP2 MSTORE PUSH1 0x54 ADD PUSH1 0x40 DUP1 MLOAD PUSH1 0x1F NOT DUP2 DUP5 SUB ADD DUP2 MSTORE DUP3 DUP3 MSTORE DUP1 MLOAD PUSH1 0x20 SWAP2 DUP3 ADD KECCAK256 DUP1 DUP5 MSTORE CALLER SWAP2 DUP5 ADD SWAP2 SWAP1 SWAP2 MSTORE SWAP3 POP PUSH32 0x24824956716588CF18C3CB557EE25FA952255246EB51235316882371D343C355 SWAP2 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG1 SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH0 PUSH0 DUP5 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP5 DUP5 PUSH1 0x40 MLOAD PUSH1 0x24 ADD PUSH2 0x120 SWAP3 SWAP2 SWAP1 SWAP2 DUP3 MSTORE PUSH1 0x20 DUP3 ADD MSTORE PUSH1 0x40 ADD SWAP1 JUMP JUMPDEST PUSH1 0x40 DUP1 MLOAD PUSH1 0x1F NOT DUP2 DUP5 SUB ADD DUP2 MSTORE SWAP2 DUP2 MSTORE PUSH1 0x20 DUP3 ADD DUP1 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xE0 SHL SUB AND PUSH4 0x2A16E153 PUSH1 0xE1 SHL OR SWAP1 MSTORE MLOAD PUSH2 0x155 SWAP2 SWAP1 PUSH2 0x229 JUMP JUMPDEST PUSH0 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 PUSH0 DUP7 GAS CALL SWAP2 POP POP RETURNDATASIZE DUP1 PUSH0 DUP2 EQ PUSH2 0x18E JUMPI PUSH1 0x40 MLOAD SWAP2 POP PUSH1 0x1F NOT PUSH1 0x3F RETURNDATASIZE ADD AND DUP3 ADD PUSH1 0x40 MSTORE RETURNDATASIZE DUP3 MSTORE RETURNDATASIZE PUSH0 PUSH1 0x20 DUP5 ADD RETURNDATACOPY PUSH2 0x193 JUMP JUMPDEST PUSH1 0x60 SWAP2 POP JUMPDEST POP SWAP2 POP SWAP2 POP DUP2 PUSH2 0x1A5 JUMPI DUP1 MLOAD PUSH1 0x20 DUP3 ADD REVERT JUMPDEST POP POP POP POP POP JUMP JUMPDEST DUP1 CALLDATALOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND DUP2 EQ PUSH2 0x1C2 JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH1 0x60 DUP5 DUP7 SUB SLT ISZERO PUSH2 0x1D9 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP4 CALLDATALOAD SWAP3 POP PUSH1 0x20 DUP5 ADD CALLDATALOAD SWAP2 POP PUSH2 0x1F0 PUSH1 0x40 DUP6 ADD PUSH2 0x1AC JUMP JUMPDEST SWAP1 POP SWAP3 POP SWAP3 POP SWAP3 JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH1 0x60 DUP5 DUP7 SUB SLT ISZERO PUSH2 0x20B JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x214 DUP5 PUSH2 0x1AC JUMP JUMPDEST SWAP6 PUSH1 0x20 DUP6 ADD CALLDATALOAD SWAP6 POP PUSH1 0x40 SWAP1 SWAP5 ADD CALLDATALOAD SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH0 DUP3 MLOAD DUP1 PUSH1 0x20 DUP6 ADD DUP5 MCOPY PUSH0 SWAP3 ADD SWAP2 DUP3 MSTORE POP SWAP2 SWAP1 POP JUMP INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 SLOAD SSTORE 0xE1 0xCC 0x4D PUSH29 0xDF9E541FF82E0A6C893DD6441CDC031FAE2EF7D09DC9A22E77E364736F PUSH13 0x634300081C0033000000000000 ",
      "sourceMap": "295:1529:33:-:0;;;;;;;;;;;;;;;;;;;;;;;;;;607:361;;;;;;:::i;:::-;;:::i;:::-;;;763:25:36;;;751:2;736:18;607:361:33;;;;;;;1214:607;;;;;;;;;;-1:-1:-1;1214:607:33;;;;;:::i;:::-;;:::i;:::-;;607:361;781:15;883:8;;;;;;;854:38;;-1:-1:-1;;871:10:33;1349:2:36;1345:15;1341:53;854:38:33;;;1329:66:36;1411:12;;;1404:28;;;;1448:12;;854:38:33;;;-1:-1:-1;;854:38:33;;;;;;;;;844:49;;854:38;844:49;;;;1645:25:36;;;949:10:33;1686:18:36;;;1679:60;;;;844:49:33;-1:-1:-1;920:40:33;;1618:18:36;920:40:33;;;;;;;607:361;;;;;:::o;1214:607::-;1411:12;1425:19;1448:8;-1:-1:-1;;;;;1448:13:33;1576:7;1602:10;1476:151;;;;;;;;1924:25:36;;;1980:2;1965:18;;1958:34;1912:2;1897:18;;1750:248;1476:151:33;;;;-1:-1:-1;;1476:151:33;;;;;;;;;;;;;;-1:-1:-1;;;;;1476:151:33;-1:-1:-1;;;1476:151:33;;;1448:190;;;1476:151;1448:190;:::i;:::-;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;1410:228;;;;1654:7;1649:165;;1780:6;1774:13;1769:2;1761:6;1757:15;1750:38;1649:165;1339:482;;1214:607;;;:::o;14:173:36:-;82:20;;-1:-1:-1;;;;;131:31:36;;121:42;;111:70;;177:1;174;167:12;111:70;14:173;;;:::o;192:420::-;269:6;277;285;338:2;326:9;317:7;313:23;309:32;306:52;;;354:1;351;344:12;306:52;399:23;;;-1:-1:-1;519:2:36;504:18;;491:32;;-1:-1:-1;568:38:36;602:2;587:18;;568:38;:::i;:::-;558:48;;192:420;;;;;:::o;799:368::-;876:6;884;892;945:2;933:9;924:7;920:23;916:32;913:52;;;961:1;958;951:12;913:52;984:29;1003:9;984:29;:::i;:::-;974:39;1060:2;1045:18;;1032:32;;-1:-1:-1;1133:2:36;1118:18;;;1105:32;;799:368;-1:-1:-1;;;799:368:36:o;2003:301::-;2132:3;2170:6;2164:13;2216:6;2209:4;2201:6;2197:17;2192:3;2186:37;2278:1;2242:16;;2267:13;;;-1:-1:-1;2242:16:36;2003:301;-1:-1:-1;2003:301:36:o"
    },
    "gasEstimates": {
      "creation": {
        "codeDepositCost": "125800",
        "executionCost": "169",
        "totalCost": "125969"
      },
      "external": {
        "fulfillRandomSeed(address,bytes32,uint256)": "infinite",
        "requestRandomness(uint256,uint256,address)": "26074"
      }
    },
    "methodIdentifiers": {
      "fulfillRandomSeed(address,bytes32,uint256)": "e9c75e66",
      "requestRandomness(uint256,uint256,address)": "c2b1782c"
    }
  },
  "metadata": "{\"compiler\":{\"version\":\"0.8.28+commit.7893614a\"},\"language\":\"Solidity\",\"output\":{\"abi\":[{\"anonymous\":false,\"inputs\":[{\"indexed\":false,\"internalType\":\"bytes32\",\"name\":\"reqHash\",\"type\":\"bytes32\"},{\"indexed\":false,\"internalType\":\"address\",\"name\":\"consumer\",\"type\":\"address\"}],\"name\":\"RandomnessRequested\",\"type\":\"event\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"consumer\",\"type\":\"address\"},{\"internalType\":\"bytes32\",\"name\":\"reqHash\",\"type\":\"bytes32\"},{\"internalType\":\"uint256\",\"name\":\"randomSeed\",\"type\":\"uint256\"}],\"name\":\"fulfillRandomSeed\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"},{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"},{\"internalType\":\"address\",\"name\":\"\",\"type\":\"address\"}],\"name\":\"requestRandomness\",\"outputs\":[{\"internalType\":\"bytes32\",\"name\":\"reqHash\",\"type\":\"bytes32\"}],\"stateMutability\":\"payable\",\"type\":\"function\"}],\"devdoc\":{\"details\":\"Stores request hashes and provides a helper to trigger callbacks      with controlled seeds for deterministic testing.\",\"kind\":\"dev\",\"methods\":{\"fulfillRandomSeed(address,bytes32,uint256)\":{\"params\":{\"consumer\":\"The VRFConsumer contract to call.\",\"randomSeed\":\"The seed to deliver.\",\"reqHash\":\"The request hash to fulfill.\"}},\"requestRandomness(uint256,uint256,address)\":{\"details\":\"Accepts RON payment via msg.value (mimics real coordinator).\"}},\"title\":\"MockVRFCoordinator\",\"version\":1},\"userdoc\":{\"kind\":\"user\",\"methods\":{\"fulfillRandomSeed(address,bytes32,uint256)\":{\"notice\":\"Simulate oracle callback with a specific seed.\"},\"requestRandomness(uint256,uint256,address)\":{\"notice\":\"Simulates VRF randomness request. Generates a deterministic reqHash.\"}},\"notice\":\"Simulates Ronin VRF coordinator for Hardhat tests.\",\"version\":1}},\"settings\":{\"compilationTarget\":{\"project/contracts/test/MockVRFCoordinator.sol\":\"MockVRFCoordinator\"},\"evmVersion\":\"cancun\",\"libraries\":{},\"metadata\":{\"bytecodeHash\":\"ipfs\",\"useLiteralContent\":true},\"optimizer\":{\"enabled\":true,\"runs\":200},\"remappings\":[\"npm/@openzeppelin/contracts-upgradeable@5.6.1/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\",\"project/:@openzeppelin/contracts-upgradeable/=npm/@openzeppelin/contracts-upgradeable@5.6.1/\",\"project/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\"]},\"sources\":{\"project/contracts/test/MockVRFCoordinator.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\r\\npragma solidity 0.8.28;\\r\\n\\r\\n/**\\r\\n * @title MockVRFCoordinator\\r\\n * @notice Simulates Ronin VRF coordinator for Hardhat tests.\\r\\n * @dev Stores request hashes and provides a helper to trigger callbacks\\r\\n *      with controlled seeds for deterministic testing.\\r\\n */\\r\\ncontract MockVRFCoordinator {\\r\\n    uint256 private _nonce;\\r\\n\\r\\n    event RandomnessRequested(bytes32 reqHash, address consumer);\\r\\n\\r\\n    /**\\r\\n     * @notice Simulates VRF randomness request. Generates a deterministic reqHash.\\r\\n     * @dev Accepts RON payment via msg.value (mimics real coordinator).\\r\\n     */\\r\\n    function requestRandomness(\\r\\n        uint256, /* callbackGasLimit */\\r\\n        uint256, /* gasPriceToFulfill */\\r\\n        address /* sender */\\r\\n    ) external payable returns (bytes32 reqHash) {\\r\\n        unchecked {\\r\\n            reqHash = keccak256(abi.encodePacked(msg.sender, ++_nonce));\\r\\n        }\\r\\n        emit RandomnessRequested(reqHash, msg.sender);\\r\\n    }\\r\\n\\r\\n    /**\\r\\n     * @notice Simulate oracle callback with a specific seed.\\r\\n     * @param consumer The VRFConsumer contract to call.\\r\\n     * @param reqHash The request hash to fulfill.\\r\\n     * @param randomSeed The seed to deliver.\\r\\n     */\\r\\n    function fulfillRandomSeed(\\r\\n        address consumer,\\r\\n        bytes32 reqHash,\\r\\n        uint256 randomSeed\\r\\n    ) external {\\r\\n        // solhint-disable-next-line avoid-low-level-calls\\r\\n        (bool success, bytes memory reason) = consumer.call(\\r\\n            abi.encodeWithSignature(\\r\\n                \\\"rawFulfillRandomSeed(bytes32,uint256)\\\",\\r\\n                reqHash,\\r\\n                randomSeed\\r\\n            )\\r\\n        );\\r\\n        if (!success) {\\r\\n            // Bubble up the revert reason\\r\\n            assembly {\\r\\n                revert(add(reason, 32), mload(reason))\\r\\n            }\\r\\n        }\\r\\n    }\\r\\n}\\r\\n\",\"keccak256\":\"0x194e73ed08b3a88a268e692162028f1fa13cc35979d86145b209b9acd2c4e01e\",\"license\":\"MIT\"}},\"version\":1}",
  "storageLayout": {
    "storage": [
      {
        "astId": 5212,
        "contract": "project/contracts/test/MockVRFCoordinator.sol:MockVRFCoordinator",
        "label": "_nonce",
        "offset": 0,
        "slot": "0",
        "type": "t_uint256"
      }
    ],
    "types": {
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
      "fulfillRandomSeed(address,bytes32,uint256)": {
        "notice": "Simulate oracle callback with a specific seed."
      },
      "requestRandomness(uint256,uint256,address)": {
        "notice": "Simulates VRF randomness request. Generates a deterministic reqHash."
      }
    },
    "notice": "Simulates Ronin VRF coordinator for Hardhat tests.",
    "version": 1
  }
});