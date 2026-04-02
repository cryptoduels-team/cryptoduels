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
        },
        {
          "internalType": "address",
          "name": "",
          "type": "address"
        }
      ],
      "name": "requestRandomSeed",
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
  "bytecode": "0x6080604052348015600e575f5ffd5b506102878061001c5f395ff3fe608060405260043610610028575f3560e01c80639725d7681461002c578063e9c75e6614610051575b5f5ffd5b61003f61003a3660046101c8565b610072565b60405190815260200160405180910390f35b34801561005c575f5ffd5b5061007061006b36600461020b565b6100f9565b005b5f80546001018082556040516bffffffffffffffffffffffff193360601b166020820152603481019190915260540160408051601f198184030181528282528051602091820120808452339184019190915292507f24824956716588cf18c3cb557ee25fa952255246eb51235316882371d343c355910160405180910390a1949350505050565b5f5f846001600160a01b03168484604051602401610121929190918252602082015260400190565b60408051601f198184030181529181526020820180516001600160e01b0316632a16e15360e11b17905251610156919061023b565b5f604051808303815f865af19150503d805f811461018f576040519150601f19603f3d011682016040523d82523d5f602084013e610194565b606091505b5091509150816101a657805160208201fd5b5050505050565b80356001600160a01b03811681146101c3575f5ffd5b919050565b5f5f5f5f608085870312156101db575f5ffd5b84359350602085013592506101f2604086016101ad565b9150610200606086016101ad565b905092959194509250565b5f5f5f6060848603121561021d575f5ffd5b610226846101ad565b95602085013595506040909401359392505050565b5f82518060208501845e5f92019182525091905056fea2646970667358221220c44c5f5168c45c0bdb73d5c38800154df18a34da542d6e473b30d52776b3703664736f6c634300081c0033",
  "deployedBytecode": "0x608060405260043610610028575f3560e01c80639725d7681461002c578063e9c75e6614610051575b5f5ffd5b61003f61003a3660046101c8565b610072565b60405190815260200160405180910390f35b34801561005c575f5ffd5b5061007061006b36600461020b565b6100f9565b005b5f80546001018082556040516bffffffffffffffffffffffff193360601b166020820152603481019190915260540160408051601f198184030181528282528051602091820120808452339184019190915292507f24824956716588cf18c3cb557ee25fa952255246eb51235316882371d343c355910160405180910390a1949350505050565b5f5f846001600160a01b03168484604051602401610121929190918252602082015260400190565b60408051601f198184030181529181526020820180516001600160e01b0316632a16e15360e11b17905251610156919061023b565b5f604051808303815f865af19150503d805f811461018f576040519150601f19603f3d011682016040523d82523d5f602084013e610194565b606091505b5091509150816101a657805160208201fd5b5050505050565b80356001600160a01b03811681146101c3575f5ffd5b919050565b5f5f5f5f608085870312156101db575f5ffd5b84359350602085013592506101f2604086016101ad565b9150610200606086016101ad565b905092959194509250565b5f5f5f6060848603121561021d575f5ffd5b610226846101ad565b95602085013595506040909401359392505050565b5f82518060208501845e5f92019182525091905056fea2646970667358221220c44c5f5168c45c0bdb73d5c38800154df18a34da542d6e473b30d52776b3703664736f6c634300081c0033",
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
      "requestRandomSeed(uint256,uint256,address,address)": {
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
      "object": "6080604052348015600e575f5ffd5b506102878061001c5f395ff3fe608060405260043610610028575f3560e01c80639725d7681461002c578063e9c75e6614610051575b5f5ffd5b61003f61003a3660046101c8565b610072565b60405190815260200160405180910390f35b34801561005c575f5ffd5b5061007061006b36600461020b565b6100f9565b005b5f80546001018082556040516bffffffffffffffffffffffff193360601b166020820152603481019190915260540160408051601f198184030181528282528051602091820120808452339184019190915292507f24824956716588cf18c3cb557ee25fa952255246eb51235316882371d343c355910160405180910390a1949350505050565b5f5f846001600160a01b03168484604051602401610121929190918252602082015260400190565b60408051601f198184030181529181526020820180516001600160e01b0316632a16e15360e11b17905251610156919061023b565b5f604051808303815f865af19150503d805f811461018f576040519150601f19603f3d011682016040523d82523d5f602084013e610194565b606091505b5091509150816101a657805160208201fd5b5050505050565b80356001600160a01b03811681146101c3575f5ffd5b919050565b5f5f5f5f608085870312156101db575f5ffd5b84359350602085013592506101f2604086016101ad565b9150610200606086016101ad565b905092959194509250565b5f5f5f6060848603121561021d575f5ffd5b610226846101ad565b95602085013595506040909401359392505050565b5f82518060208501845e5f92019182525091905056fea2646970667358221220c44c5f5168c45c0bdb73d5c38800154df18a34da542d6e473b30d52776b3703664736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH1 0xE JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x287 DUP1 PUSH2 0x1C PUSH0 CODECOPY PUSH0 RETURN INVALID PUSH1 0x80 PUSH1 0x40 MSTORE PUSH1 0x4 CALLDATASIZE LT PUSH2 0x28 JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0x9725D768 EQ PUSH2 0x2C JUMPI DUP1 PUSH4 0xE9C75E66 EQ PUSH2 0x51 JUMPI JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x3F PUSH2 0x3A CALLDATASIZE PUSH1 0x4 PUSH2 0x1C8 JUMP JUMPDEST PUSH2 0x72 JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 DUP2 MSTORE PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x5C JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x70 PUSH2 0x6B CALLDATASIZE PUSH1 0x4 PUSH2 0x20B JUMP JUMPDEST PUSH2 0xF9 JUMP JUMPDEST STOP JUMPDEST PUSH0 DUP1 SLOAD PUSH1 0x1 ADD DUP1 DUP3 SSTORE PUSH1 0x40 MLOAD PUSH12 0xFFFFFFFFFFFFFFFFFFFFFFFF NOT CALLER PUSH1 0x60 SHL AND PUSH1 0x20 DUP3 ADD MSTORE PUSH1 0x34 DUP2 ADD SWAP2 SWAP1 SWAP2 MSTORE PUSH1 0x54 ADD PUSH1 0x40 DUP1 MLOAD PUSH1 0x1F NOT DUP2 DUP5 SUB ADD DUP2 MSTORE DUP3 DUP3 MSTORE DUP1 MLOAD PUSH1 0x20 SWAP2 DUP3 ADD KECCAK256 DUP1 DUP5 MSTORE CALLER SWAP2 DUP5 ADD SWAP2 SWAP1 SWAP2 MSTORE SWAP3 POP PUSH32 0x24824956716588CF18C3CB557EE25FA952255246EB51235316882371D343C355 SWAP2 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG1 SWAP5 SWAP4 POP POP POP POP JUMP JUMPDEST PUSH0 PUSH0 DUP5 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP5 DUP5 PUSH1 0x40 MLOAD PUSH1 0x24 ADD PUSH2 0x121 SWAP3 SWAP2 SWAP1 SWAP2 DUP3 MSTORE PUSH1 0x20 DUP3 ADD MSTORE PUSH1 0x40 ADD SWAP1 JUMP JUMPDEST PUSH1 0x40 DUP1 MLOAD PUSH1 0x1F NOT DUP2 DUP5 SUB ADD DUP2 MSTORE SWAP2 DUP2 MSTORE PUSH1 0x20 DUP3 ADD DUP1 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xE0 SHL SUB AND PUSH4 0x2A16E153 PUSH1 0xE1 SHL OR SWAP1 MSTORE MLOAD PUSH2 0x156 SWAP2 SWAP1 PUSH2 0x23B JUMP JUMPDEST PUSH0 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 PUSH0 DUP7 GAS CALL SWAP2 POP POP RETURNDATASIZE DUP1 PUSH0 DUP2 EQ PUSH2 0x18F JUMPI PUSH1 0x40 MLOAD SWAP2 POP PUSH1 0x1F NOT PUSH1 0x3F RETURNDATASIZE ADD AND DUP3 ADD PUSH1 0x40 MSTORE RETURNDATASIZE DUP3 MSTORE RETURNDATASIZE PUSH0 PUSH1 0x20 DUP5 ADD RETURNDATACOPY PUSH2 0x194 JUMP JUMPDEST PUSH1 0x60 SWAP2 POP JUMPDEST POP SWAP2 POP SWAP2 POP DUP2 PUSH2 0x1A6 JUMPI DUP1 MLOAD PUSH1 0x20 DUP3 ADD REVERT JUMPDEST POP POP POP POP POP JUMP JUMPDEST DUP1 CALLDATALOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND DUP2 EQ PUSH2 0x1C3 JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH0 PUSH1 0x80 DUP6 DUP8 SUB SLT ISZERO PUSH2 0x1DB JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP5 CALLDATALOAD SWAP4 POP PUSH1 0x20 DUP6 ADD CALLDATALOAD SWAP3 POP PUSH2 0x1F2 PUSH1 0x40 DUP7 ADD PUSH2 0x1AD JUMP JUMPDEST SWAP2 POP PUSH2 0x200 PUSH1 0x60 DUP7 ADD PUSH2 0x1AD JUMP JUMPDEST SWAP1 POP SWAP3 SWAP6 SWAP2 SWAP5 POP SWAP3 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH1 0x60 DUP5 DUP7 SUB SLT ISZERO PUSH2 0x21D JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x226 DUP5 PUSH2 0x1AD JUMP JUMPDEST SWAP6 PUSH1 0x20 DUP6 ADD CALLDATALOAD SWAP6 POP PUSH1 0x40 SWAP1 SWAP5 ADD CALLDATALOAD SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH0 DUP3 MLOAD DUP1 PUSH1 0x20 DUP6 ADD DUP5 MCOPY PUSH0 SWAP3 ADD SWAP2 DUP3 MSTORE POP SWAP2 SWAP1 POP JUMP INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 0xC4 0x4C PUSH0 MLOAD PUSH9 0xC45C0BDB73D5C38800 ISZERO 0x4D CALL DUP11 CALLVALUE 0xDA SLOAD 0x2D PUSH15 0x473B30D52776B3703664736F6C6343 STOP ADDMOD SHR STOP CALLER ",
      "sourceMap": "295:1566:33:-:0;;;;;;;;;;;;;;;;;;;"
    },
    "deployedBytecode": {
      "functionDebugData": {
        "@fulfillRandomSeed_5286": {
          "entryPoint": 249,
          "id": 5286,
          "parameterSlots": 3,
          "returnSlots": 0
        },
        "@requestRandomSeed_5256": {
          "entryPoint": 114,
          "id": 5256,
          "parameterSlots": 4,
          "returnSlots": 1
        },
        "abi_decode_address": {
          "entryPoint": 429,
          "id": null,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_addresst_bytes32t_uint256": {
          "entryPoint": 523,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 3
        },
        "abi_decode_tuple_t_uint256t_uint256t_addresst_address": {
          "entryPoint": 456,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 4
        },
        "abi_encode_tuple_packed_t_address_t_uint256__to_t_address_t_uint256__nonPadded_inplace_fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 3,
          "returnSlots": 1
        },
        "abi_encode_tuple_packed_t_bytes_memory_ptr__to_t_bytes_memory_ptr__nonPadded_inplace_fromStack_reversed": {
          "entryPoint": 571,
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
            "nativeSrc": "0:2381:37",
            "nodeType": "YulBlock",
            "src": "0:2381:37",
            "statements": [
              {
                "nativeSrc": "6:3:37",
                "nodeType": "YulBlock",
                "src": "6:3:37",
                "statements": []
              },
              {
                "body": {
                  "nativeSrc": "63:124:37",
                  "nodeType": "YulBlock",
                  "src": "63:124:37",
                  "statements": [
                    {
                      "nativeSrc": "73:29:37",
                      "nodeType": "YulAssignment",
                      "src": "73:29:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "offset",
                            "nativeSrc": "95:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "95:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "82:12:37",
                          "nodeType": "YulIdentifier",
                          "src": "82:12:37"
                        },
                        "nativeSrc": "82:20:37",
                        "nodeType": "YulFunctionCall",
                        "src": "82:20:37"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "73:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "73:5:37"
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "165:16:37",
                        "nodeType": "YulBlock",
                        "src": "165:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "174:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "174:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "177:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "177:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "167:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "167:6:37"
                              },
                              "nativeSrc": "167:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "167:12:37"
                            },
                            "nativeSrc": "167:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "167:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "124:5:37",
                                "nodeType": "YulIdentifier",
                                "src": "124:5:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "135:5:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "135:5:37"
                                  },
                                  {
                                    "arguments": [
                                      {
                                        "arguments": [
                                          {
                                            "kind": "number",
                                            "nativeSrc": "150:3:37",
                                            "nodeType": "YulLiteral",
                                            "src": "150:3:37",
                                            "type": "",
                                            "value": "160"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "155:1:37",
                                            "nodeType": "YulLiteral",
                                            "src": "155:1:37",
                                            "type": "",
                                            "value": "1"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "shl",
                                          "nativeSrc": "146:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "146:3:37"
                                        },
                                        "nativeSrc": "146:11:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "146:11:37"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "159:1:37",
                                        "nodeType": "YulLiteral",
                                        "src": "159:1:37",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "sub",
                                      "nativeSrc": "142:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "142:3:37"
                                    },
                                    "nativeSrc": "142:19:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "142:19:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "131:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "131:3:37"
                                },
                                "nativeSrc": "131:31:37",
                                "nodeType": "YulFunctionCall",
                                "src": "131:31:37"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "121:2:37",
                              "nodeType": "YulIdentifier",
                              "src": "121:2:37"
                            },
                            "nativeSrc": "121:42:37",
                            "nodeType": "YulFunctionCall",
                            "src": "121:42:37"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "114:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "114:6:37"
                        },
                        "nativeSrc": "114:50:37",
                        "nodeType": "YulFunctionCall",
                        "src": "114:50:37"
                      },
                      "nativeSrc": "111:70:37",
                      "nodeType": "YulIf",
                      "src": "111:70:37"
                    }
                  ]
                },
                "name": "abi_decode_address",
                "nativeSrc": "14:173:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "offset",
                    "nativeSrc": "42:6:37",
                    "nodeType": "YulTypedName",
                    "src": "42:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value",
                    "nativeSrc": "53:5:37",
                    "nodeType": "YulTypedName",
                    "src": "53:5:37",
                    "type": ""
                  }
                ],
                "src": "14:173:37"
              },
              {
                "body": {
                  "nativeSrc": "313:374:37",
                  "nodeType": "YulBlock",
                  "src": "313:374:37",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "360:16:37",
                        "nodeType": "YulBlock",
                        "src": "360:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "369:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "369:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "372:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "372:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "362:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "362:6:37"
                              },
                              "nativeSrc": "362:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "362:12:37"
                            },
                            "nativeSrc": "362:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "362:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "334:7:37",
                                "nodeType": "YulIdentifier",
                                "src": "334:7:37"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "343:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "343:9:37"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "330:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "330:3:37"
                            },
                            "nativeSrc": "330:23:37",
                            "nodeType": "YulFunctionCall",
                            "src": "330:23:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "355:3:37",
                            "nodeType": "YulLiteral",
                            "src": "355:3:37",
                            "type": "",
                            "value": "128"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "326:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "326:3:37"
                        },
                        "nativeSrc": "326:33:37",
                        "nodeType": "YulFunctionCall",
                        "src": "326:33:37"
                      },
                      "nativeSrc": "323:53:37",
                      "nodeType": "YulIf",
                      "src": "323:53:37"
                    },
                    {
                      "nativeSrc": "385:14:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "385:14:37",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "398:1:37",
                        "nodeType": "YulLiteral",
                        "src": "398:1:37",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "389:5:37",
                          "nodeType": "YulTypedName",
                          "src": "389:5:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "408:32:37",
                      "nodeType": "YulAssignment",
                      "src": "408:32:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "430:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "430:9:37"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "417:12:37",
                          "nodeType": "YulIdentifier",
                          "src": "417:12:37"
                        },
                        "nativeSrc": "417:23:37",
                        "nodeType": "YulFunctionCall",
                        "src": "417:23:37"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "408:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "408:5:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "449:15:37",
                      "nodeType": "YulAssignment",
                      "src": "449:15:37",
                      "value": {
                        "name": "value",
                        "nativeSrc": "459:5:37",
                        "nodeType": "YulIdentifier",
                        "src": "459:5:37"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "449:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "449:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "473:16:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "473:16:37",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "488:1:37",
                        "nodeType": "YulLiteral",
                        "src": "488:1:37",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value_1",
                          "nativeSrc": "477:7:37",
                          "nodeType": "YulTypedName",
                          "src": "477:7:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "498:43:37",
                      "nodeType": "YulAssignment",
                      "src": "498:43:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "526:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "526:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "537:2:37",
                                "nodeType": "YulLiteral",
                                "src": "537:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "522:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "522:3:37"
                            },
                            "nativeSrc": "522:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "522:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "509:12:37",
                          "nodeType": "YulIdentifier",
                          "src": "509:12:37"
                        },
                        "nativeSrc": "509:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "509:32:37"
                      },
                      "variableNames": [
                        {
                          "name": "value_1",
                          "nativeSrc": "498:7:37",
                          "nodeType": "YulIdentifier",
                          "src": "498:7:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "550:17:37",
                      "nodeType": "YulAssignment",
                      "src": "550:17:37",
                      "value": {
                        "name": "value_1",
                        "nativeSrc": "560:7:37",
                        "nodeType": "YulIdentifier",
                        "src": "560:7:37"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "550:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "550:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "576:48:37",
                      "nodeType": "YulAssignment",
                      "src": "576:48:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "609:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "609:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "620:2:37",
                                "nodeType": "YulLiteral",
                                "src": "620:2:37",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "605:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "605:3:37"
                            },
                            "nativeSrc": "605:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "605:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "586:18:37",
                          "nodeType": "YulIdentifier",
                          "src": "586:18:37"
                        },
                        "nativeSrc": "586:38:37",
                        "nodeType": "YulFunctionCall",
                        "src": "586:38:37"
                      },
                      "variableNames": [
                        {
                          "name": "value2",
                          "nativeSrc": "576:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "576:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "633:48:37",
                      "nodeType": "YulAssignment",
                      "src": "633:48:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "666:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "666:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "677:2:37",
                                "nodeType": "YulLiteral",
                                "src": "677:2:37",
                                "type": "",
                                "value": "96"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "662:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "662:3:37"
                            },
                            "nativeSrc": "662:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "662:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "643:18:37",
                          "nodeType": "YulIdentifier",
                          "src": "643:18:37"
                        },
                        "nativeSrc": "643:38:37",
                        "nodeType": "YulFunctionCall",
                        "src": "643:38:37"
                      },
                      "variableNames": [
                        {
                          "name": "value3",
                          "nativeSrc": "633:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "633:6:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_uint256t_uint256t_addresst_address",
                "nativeSrc": "192:495:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "255:9:37",
                    "nodeType": "YulTypedName",
                    "src": "255:9:37",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "266:7:37",
                    "nodeType": "YulTypedName",
                    "src": "266:7:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "278:6:37",
                    "nodeType": "YulTypedName",
                    "src": "278:6:37",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "286:6:37",
                    "nodeType": "YulTypedName",
                    "src": "286:6:37",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "294:6:37",
                    "nodeType": "YulTypedName",
                    "src": "294:6:37",
                    "type": ""
                  },
                  {
                    "name": "value3",
                    "nativeSrc": "302:6:37",
                    "nodeType": "YulTypedName",
                    "src": "302:6:37",
                    "type": ""
                  }
                ],
                "src": "192:495:37"
              },
              {
                "body": {
                  "nativeSrc": "793:76:37",
                  "nodeType": "YulBlock",
                  "src": "793:76:37",
                  "statements": [
                    {
                      "nativeSrc": "803:26:37",
                      "nodeType": "YulAssignment",
                      "src": "803:26:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "815:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "815:9:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "826:2:37",
                            "nodeType": "YulLiteral",
                            "src": "826:2:37",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "811:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "811:3:37"
                        },
                        "nativeSrc": "811:18:37",
                        "nodeType": "YulFunctionCall",
                        "src": "811:18:37"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "803:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "803:4:37"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "845:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "845:9:37"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "856:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "856:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "838:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "838:6:37"
                        },
                        "nativeSrc": "838:25:37",
                        "nodeType": "YulFunctionCall",
                        "src": "838:25:37"
                      },
                      "nativeSrc": "838:25:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "838:25:37"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_bytes32__to_t_bytes32__fromStack_reversed",
                "nativeSrc": "692:177:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "762:9:37",
                    "nodeType": "YulTypedName",
                    "src": "762:9:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "773:6:37",
                    "nodeType": "YulTypedName",
                    "src": "773:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "784:4:37",
                    "nodeType": "YulTypedName",
                    "src": "784:4:37",
                    "type": ""
                  }
                ],
                "src": "692:177:37"
              },
              {
                "body": {
                  "nativeSrc": "978:264:37",
                  "nodeType": "YulBlock",
                  "src": "978:264:37",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "1024:16:37",
                        "nodeType": "YulBlock",
                        "src": "1024:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1033:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1033:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1036:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1036:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1026:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1026:6:37"
                              },
                              "nativeSrc": "1026:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "1026:12:37"
                            },
                            "nativeSrc": "1026:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "1026:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "999:7:37",
                                "nodeType": "YulIdentifier",
                                "src": "999:7:37"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "1008:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1008:9:37"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "995:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "995:3:37"
                            },
                            "nativeSrc": "995:23:37",
                            "nodeType": "YulFunctionCall",
                            "src": "995:23:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1020:2:37",
                            "nodeType": "YulLiteral",
                            "src": "1020:2:37",
                            "type": "",
                            "value": "96"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "991:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "991:3:37"
                        },
                        "nativeSrc": "991:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "991:32:37"
                      },
                      "nativeSrc": "988:52:37",
                      "nodeType": "YulIf",
                      "src": "988:52:37"
                    },
                    {
                      "nativeSrc": "1049:39:37",
                      "nodeType": "YulAssignment",
                      "src": "1049:39:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1078:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1078:9:37"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "1059:18:37",
                          "nodeType": "YulIdentifier",
                          "src": "1059:18:37"
                        },
                        "nativeSrc": "1059:29:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1059:29:37"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "1049:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1049:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1097:42:37",
                      "nodeType": "YulAssignment",
                      "src": "1097:42:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1124:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1124:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1135:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1135:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1120:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1120:3:37"
                            },
                            "nativeSrc": "1120:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1120:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "1107:12:37",
                          "nodeType": "YulIdentifier",
                          "src": "1107:12:37"
                        },
                        "nativeSrc": "1107:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1107:32:37"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "1097:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1097:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1148:14:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "1148:14:37",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "1161:1:37",
                        "nodeType": "YulLiteral",
                        "src": "1161:1:37",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "1152:5:37",
                          "nodeType": "YulTypedName",
                          "src": "1152:5:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1171:41:37",
                      "nodeType": "YulAssignment",
                      "src": "1171:41:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1197:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1197:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1208:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1208:2:37",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1193:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1193:3:37"
                            },
                            "nativeSrc": "1193:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1193:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "1180:12:37",
                          "nodeType": "YulIdentifier",
                          "src": "1180:12:37"
                        },
                        "nativeSrc": "1180:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1180:32:37"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "1171:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "1171:5:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1221:15:37",
                      "nodeType": "YulAssignment",
                      "src": "1221:15:37",
                      "value": {
                        "name": "value",
                        "nativeSrc": "1231:5:37",
                        "nodeType": "YulIdentifier",
                        "src": "1231:5:37"
                      },
                      "variableNames": [
                        {
                          "name": "value2",
                          "nativeSrc": "1221:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1221:6:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_addresst_bytes32t_uint256",
                "nativeSrc": "874:368:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "928:9:37",
                    "nodeType": "YulTypedName",
                    "src": "928:9:37",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "939:7:37",
                    "nodeType": "YulTypedName",
                    "src": "939:7:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "951:6:37",
                    "nodeType": "YulTypedName",
                    "src": "951:6:37",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "959:6:37",
                    "nodeType": "YulTypedName",
                    "src": "959:6:37",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "967:6:37",
                    "nodeType": "YulTypedName",
                    "src": "967:6:37",
                    "type": ""
                  }
                ],
                "src": "874:368:37"
              },
              {
                "body": {
                  "nativeSrc": "1394:147:37",
                  "nodeType": "YulBlock",
                  "src": "1394:147:37",
                  "statements": [
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "pos",
                            "nativeSrc": "1411:3:37",
                            "nodeType": "YulIdentifier",
                            "src": "1411:3:37"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1424:2:37",
                                    "nodeType": "YulLiteral",
                                    "src": "1424:2:37",
                                    "type": "",
                                    "value": "96"
                                  },
                                  {
                                    "name": "value0",
                                    "nativeSrc": "1428:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "1428:6:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "shl",
                                  "nativeSrc": "1420:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "1420:3:37"
                                },
                                "nativeSrc": "1420:15:37",
                                "nodeType": "YulFunctionCall",
                                "src": "1420:15:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1441:26:37",
                                    "nodeType": "YulLiteral",
                                    "src": "1441:26:37",
                                    "type": "",
                                    "value": "0xffffffffffffffffffffffff"
                                  }
                                ],
                                "functionName": {
                                  "name": "not",
                                  "nativeSrc": "1437:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "1437:3:37"
                                },
                                "nativeSrc": "1437:31:37",
                                "nodeType": "YulFunctionCall",
                                "src": "1437:31:37"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "1416:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1416:3:37"
                            },
                            "nativeSrc": "1416:53:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1416:53:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1404:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1404:6:37"
                        },
                        "nativeSrc": "1404:66:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1404:66:37"
                      },
                      "nativeSrc": "1404:66:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "1404:66:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "pos",
                                "nativeSrc": "1490:3:37",
                                "nodeType": "YulIdentifier",
                                "src": "1490:3:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1495:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1495:2:37",
                                "type": "",
                                "value": "20"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1486:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1486:3:37"
                            },
                            "nativeSrc": "1486:12:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1486:12:37"
                          },
                          {
                            "name": "value1",
                            "nativeSrc": "1500:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "1500:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1479:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1479:6:37"
                        },
                        "nativeSrc": "1479:28:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1479:28:37"
                      },
                      "nativeSrc": "1479:28:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "1479:28:37"
                    },
                    {
                      "nativeSrc": "1516:19:37",
                      "nodeType": "YulAssignment",
                      "src": "1516:19:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "pos",
                            "nativeSrc": "1527:3:37",
                            "nodeType": "YulIdentifier",
                            "src": "1527:3:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1532:2:37",
                            "nodeType": "YulLiteral",
                            "src": "1532:2:37",
                            "type": "",
                            "value": "52"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1523:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1523:3:37"
                        },
                        "nativeSrc": "1523:12:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1523:12:37"
                      },
                      "variableNames": [
                        {
                          "name": "end",
                          "nativeSrc": "1516:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1516:3:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_encode_tuple_packed_t_address_t_uint256__to_t_address_t_uint256__nonPadded_inplace_fromStack_reversed",
                "nativeSrc": "1247:294:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "pos",
                    "nativeSrc": "1362:3:37",
                    "nodeType": "YulTypedName",
                    "src": "1362:3:37",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "1367:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1367:6:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1375:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1375:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "end",
                    "nativeSrc": "1386:3:37",
                    "nodeType": "YulTypedName",
                    "src": "1386:3:37",
                    "type": ""
                  }
                ],
                "src": "1247:294:37"
              },
              {
                "body": {
                  "nativeSrc": "1675:145:37",
                  "nodeType": "YulBlock",
                  "src": "1675:145:37",
                  "statements": [
                    {
                      "nativeSrc": "1685:26:37",
                      "nodeType": "YulAssignment",
                      "src": "1685:26:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1697:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1697:9:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1708:2:37",
                            "nodeType": "YulLiteral",
                            "src": "1708:2:37",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1693:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1693:3:37"
                        },
                        "nativeSrc": "1693:18:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1693:18:37"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "1685:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "1685:4:37"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1727:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1727:9:37"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "1738:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "1738:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1720:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1720:6:37"
                        },
                        "nativeSrc": "1720:25:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1720:25:37"
                      },
                      "nativeSrc": "1720:25:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "1720:25:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1765:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1765:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1776:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1776:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1761:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1761:3:37"
                            },
                            "nativeSrc": "1761:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1761:18:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value1",
                                "nativeSrc": "1785:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1785:6:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1801:3:37",
                                        "nodeType": "YulLiteral",
                                        "src": "1801:3:37",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "1806:1:37",
                                        "nodeType": "YulLiteral",
                                        "src": "1806:1:37",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "1797:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "1797:3:37"
                                    },
                                    "nativeSrc": "1797:11:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "1797:11:37"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1810:1:37",
                                    "nodeType": "YulLiteral",
                                    "src": "1810:1:37",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "1793:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "1793:3:37"
                                },
                                "nativeSrc": "1793:19:37",
                                "nodeType": "YulFunctionCall",
                                "src": "1793:19:37"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "1781:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1781:3:37"
                            },
                            "nativeSrc": "1781:32:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1781:32:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1754:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1754:6:37"
                        },
                        "nativeSrc": "1754:60:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1754:60:37"
                      },
                      "nativeSrc": "1754:60:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "1754:60:37"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_bytes32_t_address__to_t_bytes32_t_address__fromStack_reversed",
                "nativeSrc": "1546:274:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1636:9:37",
                    "nodeType": "YulTypedName",
                    "src": "1636:9:37",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "1647:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1647:6:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1655:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1655:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "1666:4:37",
                    "nodeType": "YulTypedName",
                    "src": "1666:4:37",
                    "type": ""
                  }
                ],
                "src": "1546:274:37"
              },
              {
                "body": {
                  "nativeSrc": "1954:119:37",
                  "nodeType": "YulBlock",
                  "src": "1954:119:37",
                  "statements": [
                    {
                      "nativeSrc": "1964:26:37",
                      "nodeType": "YulAssignment",
                      "src": "1964:26:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1976:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1976:9:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1987:2:37",
                            "nodeType": "YulLiteral",
                            "src": "1987:2:37",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1972:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1972:3:37"
                        },
                        "nativeSrc": "1972:18:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1972:18:37"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "1964:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "1964:4:37"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "2006:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "2006:9:37"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "2017:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "2017:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1999:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1999:6:37"
                        },
                        "nativeSrc": "1999:25:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1999:25:37"
                      },
                      "nativeSrc": "1999:25:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "1999:25:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "2044:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "2044:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2055:2:37",
                                "nodeType": "YulLiteral",
                                "src": "2055:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "2040:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "2040:3:37"
                            },
                            "nativeSrc": "2040:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "2040:18:37"
                          },
                          {
                            "name": "value1",
                            "nativeSrc": "2060:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "2060:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "2033:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "2033:6:37"
                        },
                        "nativeSrc": "2033:34:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2033:34:37"
                      },
                      "nativeSrc": "2033:34:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "2033:34:37"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_bytes32_t_uint256__to_t_bytes32_t_uint256__fromStack_reversed",
                "nativeSrc": "1825:248:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1915:9:37",
                    "nodeType": "YulTypedName",
                    "src": "1915:9:37",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "1926:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1926:6:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1934:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1934:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "1945:4:37",
                    "nodeType": "YulTypedName",
                    "src": "1945:4:37",
                    "type": ""
                  }
                ],
                "src": "1825:248:37"
              },
              {
                "body": {
                  "nativeSrc": "2215:164:37",
                  "nodeType": "YulBlock",
                  "src": "2215:164:37",
                  "statements": [
                    {
                      "nativeSrc": "2225:27:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "2225:27:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "value0",
                            "nativeSrc": "2245:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "2245:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "2239:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "2239:5:37"
                        },
                        "nativeSrc": "2239:13:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2239:13:37"
                      },
                      "variables": [
                        {
                          "name": "length",
                          "nativeSrc": "2229:6:37",
                          "nodeType": "YulTypedName",
                          "src": "2229:6:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "pos",
                            "nativeSrc": "2267:3:37",
                            "nodeType": "YulIdentifier",
                            "src": "2267:3:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "2276:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "2276:6:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2284:4:37",
                                "nodeType": "YulLiteral",
                                "src": "2284:4:37",
                                "type": "",
                                "value": "0x20"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "2272:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "2272:3:37"
                            },
                            "nativeSrc": "2272:17:37",
                            "nodeType": "YulFunctionCall",
                            "src": "2272:17:37"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "2291:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "2291:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mcopy",
                          "nativeSrc": "2261:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "2261:5:37"
                        },
                        "nativeSrc": "2261:37:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2261:37:37"
                      },
                      "nativeSrc": "2261:37:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "2261:37:37"
                    },
                    {
                      "nativeSrc": "2307:26:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "2307:26:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "pos",
                            "nativeSrc": "2321:3:37",
                            "nodeType": "YulIdentifier",
                            "src": "2321:3:37"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "2326:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "2326:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "2317:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "2317:3:37"
                        },
                        "nativeSrc": "2317:16:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2317:16:37"
                      },
                      "variables": [
                        {
                          "name": "_1",
                          "nativeSrc": "2311:2:37",
                          "nodeType": "YulTypedName",
                          "src": "2311:2:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "_1",
                            "nativeSrc": "2349:2:37",
                            "nodeType": "YulIdentifier",
                            "src": "2349:2:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "2353:1:37",
                            "nodeType": "YulLiteral",
                            "src": "2353:1:37",
                            "type": "",
                            "value": "0"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "2342:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "2342:6:37"
                        },
                        "nativeSrc": "2342:13:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2342:13:37"
                      },
                      "nativeSrc": "2342:13:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "2342:13:37"
                    },
                    {
                      "nativeSrc": "2364:9:37",
                      "nodeType": "YulAssignment",
                      "src": "2364:9:37",
                      "value": {
                        "name": "_1",
                        "nativeSrc": "2371:2:37",
                        "nodeType": "YulIdentifier",
                        "src": "2371:2:37"
                      },
                      "variableNames": [
                        {
                          "name": "end",
                          "nativeSrc": "2364:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "2364:3:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_encode_tuple_packed_t_bytes_memory_ptr__to_t_bytes_memory_ptr__nonPadded_inplace_fromStack_reversed",
                "nativeSrc": "2078:301:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "pos",
                    "nativeSrc": "2191:3:37",
                    "nodeType": "YulTypedName",
                    "src": "2191:3:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "2196:6:37",
                    "nodeType": "YulTypedName",
                    "src": "2196:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "end",
                    "nativeSrc": "2207:3:37",
                    "nodeType": "YulTypedName",
                    "src": "2207:3:37",
                    "type": ""
                  }
                ],
                "src": "2078:301:37"
              }
            ]
          },
          "contents": "{\n    { }\n    function abi_decode_address(offset) -> value\n    {\n        value := calldataload(offset)\n        if iszero(eq(value, and(value, sub(shl(160, 1), 1)))) { revert(0, 0) }\n    }\n    function abi_decode_tuple_t_uint256t_uint256t_addresst_address(headStart, dataEnd) -> value0, value1, value2, value3\n    {\n        if slt(sub(dataEnd, headStart), 128) { revert(0, 0) }\n        let value := 0\n        value := calldataload(headStart)\n        value0 := value\n        let value_1 := 0\n        value_1 := calldataload(add(headStart, 32))\n        value1 := value_1\n        value2 := abi_decode_address(add(headStart, 64))\n        value3 := abi_decode_address(add(headStart, 96))\n    }\n    function abi_encode_tuple_t_bytes32__to_t_bytes32__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, value0)\n    }\n    function abi_decode_tuple_t_addresst_bytes32t_uint256(headStart, dataEnd) -> value0, value1, value2\n    {\n        if slt(sub(dataEnd, headStart), 96) { revert(0, 0) }\n        value0 := abi_decode_address(headStart)\n        value1 := calldataload(add(headStart, 32))\n        let value := 0\n        value := calldataload(add(headStart, 64))\n        value2 := value\n    }\n    function abi_encode_tuple_packed_t_address_t_uint256__to_t_address_t_uint256__nonPadded_inplace_fromStack_reversed(pos, value1, value0) -> end\n    {\n        mstore(pos, and(shl(96, value0), not(0xffffffffffffffffffffffff)))\n        mstore(add(pos, 20), value1)\n        end := add(pos, 52)\n    }\n    function abi_encode_tuple_t_bytes32_t_address__to_t_bytes32_t_address__fromStack_reversed(headStart, value1, value0) -> tail\n    {\n        tail := add(headStart, 64)\n        mstore(headStart, value0)\n        mstore(add(headStart, 32), and(value1, sub(shl(160, 1), 1)))\n    }\n    function abi_encode_tuple_t_bytes32_t_uint256__to_t_bytes32_t_uint256__fromStack_reversed(headStart, value1, value0) -> tail\n    {\n        tail := add(headStart, 64)\n        mstore(headStart, value0)\n        mstore(add(headStart, 32), value1)\n    }\n    function abi_encode_tuple_packed_t_bytes_memory_ptr__to_t_bytes_memory_ptr__nonPadded_inplace_fromStack_reversed(pos, value0) -> end\n    {\n        let length := mload(value0)\n        mcopy(pos, add(value0, 0x20), length)\n        let _1 := add(pos, length)\n        mstore(_1, 0)\n        end := _1\n    }\n}",
          "id": 37,
          "language": "Yul",
          "name": "#utility.yul"
        }
      ],
      "immutableReferences": {},
      "linkReferences": {},
      "object": "608060405260043610610028575f3560e01c80639725d7681461002c578063e9c75e6614610051575b5f5ffd5b61003f61003a3660046101c8565b610072565b60405190815260200160405180910390f35b34801561005c575f5ffd5b5061007061006b36600461020b565b6100f9565b005b5f80546001018082556040516bffffffffffffffffffffffff193360601b166020820152603481019190915260540160408051601f198184030181528282528051602091820120808452339184019190915292507f24824956716588cf18c3cb557ee25fa952255246eb51235316882371d343c355910160405180910390a1949350505050565b5f5f846001600160a01b03168484604051602401610121929190918252602082015260400190565b60408051601f198184030181529181526020820180516001600160e01b0316632a16e15360e11b17905251610156919061023b565b5f604051808303815f865af19150503d805f811461018f576040519150601f19603f3d011682016040523d82523d5f602084013e610194565b606091505b5091509150816101a657805160208201fd5b5050505050565b80356001600160a01b03811681146101c3575f5ffd5b919050565b5f5f5f5f608085870312156101db575f5ffd5b84359350602085013592506101f2604086016101ad565b9150610200606086016101ad565b905092959194509250565b5f5f5f6060848603121561021d575f5ffd5b610226846101ad565b95602085013595506040909401359392505050565b5f82518060208501845e5f92019182525091905056fea2646970667358221220c44c5f5168c45c0bdb73d5c38800154df18a34da542d6e473b30d52776b3703664736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE PUSH1 0x4 CALLDATASIZE LT PUSH2 0x28 JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0x9725D768 EQ PUSH2 0x2C JUMPI DUP1 PUSH4 0xE9C75E66 EQ PUSH2 0x51 JUMPI JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x3F PUSH2 0x3A CALLDATASIZE PUSH1 0x4 PUSH2 0x1C8 JUMP JUMPDEST PUSH2 0x72 JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 DUP2 MSTORE PUSH1 0x20 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST CALLVALUE DUP1 ISZERO PUSH2 0x5C JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH2 0x70 PUSH2 0x6B CALLDATASIZE PUSH1 0x4 PUSH2 0x20B JUMP JUMPDEST PUSH2 0xF9 JUMP JUMPDEST STOP JUMPDEST PUSH0 DUP1 SLOAD PUSH1 0x1 ADD DUP1 DUP3 SSTORE PUSH1 0x40 MLOAD PUSH12 0xFFFFFFFFFFFFFFFFFFFFFFFF NOT CALLER PUSH1 0x60 SHL AND PUSH1 0x20 DUP3 ADD MSTORE PUSH1 0x34 DUP2 ADD SWAP2 SWAP1 SWAP2 MSTORE PUSH1 0x54 ADD PUSH1 0x40 DUP1 MLOAD PUSH1 0x1F NOT DUP2 DUP5 SUB ADD DUP2 MSTORE DUP3 DUP3 MSTORE DUP1 MLOAD PUSH1 0x20 SWAP2 DUP3 ADD KECCAK256 DUP1 DUP5 MSTORE CALLER SWAP2 DUP5 ADD SWAP2 SWAP1 SWAP2 MSTORE SWAP3 POP PUSH32 0x24824956716588CF18C3CB557EE25FA952255246EB51235316882371D343C355 SWAP2 ADD PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG1 SWAP5 SWAP4 POP POP POP POP JUMP JUMPDEST PUSH0 PUSH0 DUP5 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP5 DUP5 PUSH1 0x40 MLOAD PUSH1 0x24 ADD PUSH2 0x121 SWAP3 SWAP2 SWAP1 SWAP2 DUP3 MSTORE PUSH1 0x20 DUP3 ADD MSTORE PUSH1 0x40 ADD SWAP1 JUMP JUMPDEST PUSH1 0x40 DUP1 MLOAD PUSH1 0x1F NOT DUP2 DUP5 SUB ADD DUP2 MSTORE SWAP2 DUP2 MSTORE PUSH1 0x20 DUP3 ADD DUP1 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xE0 SHL SUB AND PUSH4 0x2A16E153 PUSH1 0xE1 SHL OR SWAP1 MSTORE MLOAD PUSH2 0x156 SWAP2 SWAP1 PUSH2 0x23B JUMP JUMPDEST PUSH0 PUSH1 0x40 MLOAD DUP1 DUP4 SUB DUP2 PUSH0 DUP7 GAS CALL SWAP2 POP POP RETURNDATASIZE DUP1 PUSH0 DUP2 EQ PUSH2 0x18F JUMPI PUSH1 0x40 MLOAD SWAP2 POP PUSH1 0x1F NOT PUSH1 0x3F RETURNDATASIZE ADD AND DUP3 ADD PUSH1 0x40 MSTORE RETURNDATASIZE DUP3 MSTORE RETURNDATASIZE PUSH0 PUSH1 0x20 DUP5 ADD RETURNDATACOPY PUSH2 0x194 JUMP JUMPDEST PUSH1 0x60 SWAP2 POP JUMPDEST POP SWAP2 POP SWAP2 POP DUP2 PUSH2 0x1A6 JUMPI DUP1 MLOAD PUSH1 0x20 DUP3 ADD REVERT JUMPDEST POP POP POP POP POP JUMP JUMPDEST DUP1 CALLDATALOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND DUP2 EQ PUSH2 0x1C3 JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH0 PUSH1 0x80 DUP6 DUP8 SUB SLT ISZERO PUSH2 0x1DB JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP5 CALLDATALOAD SWAP4 POP PUSH1 0x20 DUP6 ADD CALLDATALOAD SWAP3 POP PUSH2 0x1F2 PUSH1 0x40 DUP7 ADD PUSH2 0x1AD JUMP JUMPDEST SWAP2 POP PUSH2 0x200 PUSH1 0x60 DUP7 ADD PUSH2 0x1AD JUMP JUMPDEST SWAP1 POP SWAP3 SWAP6 SWAP2 SWAP5 POP SWAP3 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH1 0x60 DUP5 DUP7 SUB SLT ISZERO PUSH2 0x21D JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x226 DUP5 PUSH2 0x1AD JUMP JUMPDEST SWAP6 PUSH1 0x20 DUP6 ADD CALLDATALOAD SWAP6 POP PUSH1 0x40 SWAP1 SWAP5 ADD CALLDATALOAD SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH0 DUP3 MLOAD DUP1 PUSH1 0x20 DUP6 ADD DUP5 MCOPY PUSH0 SWAP3 ADD SWAP2 DUP3 MSTORE POP SWAP2 SWAP1 POP JUMP INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 0xC4 0x4C PUSH0 MLOAD PUSH9 0xC45C0BDB73D5C38800 ISZERO 0x4D CALL DUP11 CALLVALUE 0xDA SLOAD 0x2D PUSH15 0x473B30D52776B3703664736F6C6343 STOP ADDMOD SHR STOP CALLER ",
      "sourceMap": "295:1566:33:-:0;;;;;;;;;;;;;;;;;;;;;;;;;;608:397;;;;;;:::i;:::-;;:::i;:::-;;;838:25:37;;;826:2;811:18;608:397:33;;;;;;;1251:607;;;;;;;;;;-1:-1:-1;1251:607:33;;;;;:::i;:::-;;:::i;:::-;;608:397;818:15;920:8;;;;;;;891:38;;-1:-1:-1;;908:10:33;1424:2:37;1420:15;1416:53;891:38:33;;;1404:66:37;1486:12;;;1479:28;;;;1523:12;;891:38:33;;;-1:-1:-1;;891:38:33;;;;;;;;;881:49;;891:38;881:49;;;;1720:25:37;;;986:10:33;1761:18:37;;;1754:60;;;;881:49:33;-1:-1:-1;957:40:33;;1693:18:37;957:40:33;;;;;;;608:397;;;;;;:::o;1251:607::-;1448:12;1462:19;1485:8;-1:-1:-1;;;;;1485:13:33;1613:7;1639:10;1513:151;;;;;;;;1999:25:37;;;2055:2;2040:18;;2033:34;1987:2;1972:18;;1825:248;1513:151:33;;;;-1:-1:-1;;1513:151:33;;;;;;;;;;;;;;-1:-1:-1;;;;;1513:151:33;-1:-1:-1;;;1513:151:33;;;1485:190;;;1513:151;1485:190;:::i;:::-;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;1447:228;;;;1691:7;1686:165;;1817:6;1811:13;1806:2;1798:6;1794:15;1787:38;1686:165;1376:482;;1251:607;;;:::o;14:173:37:-;82:20;;-1:-1:-1;;;;;131:31:37;;121:42;;111:70;;177:1;174;167:12;111:70;14:173;;;:::o;192:495::-;278:6;286;294;302;355:3;343:9;334:7;330:23;326:33;323:53;;;372:1;369;362:12;323:53;417:23;;;-1:-1:-1;537:2:37;522:18;;509:32;;-1:-1:-1;586:38:37;620:2;605:18;;586:38;:::i;:::-;576:48;;643:38;677:2;666:9;662:18;643:38;:::i;:::-;633:48;;192:495;;;;;;;:::o;874:368::-;951:6;959;967;1020:2;1008:9;999:7;995:23;991:32;988:52;;;1036:1;1033;1026:12;988:52;1059:29;1078:9;1059:29;:::i;:::-;1049:39;1135:2;1120:18;;1107:32;;-1:-1:-1;1208:2:37;1193:18;;;1180:32;;874:368;-1:-1:-1;;;874:368:37:o;2078:301::-;2207:3;2245:6;2239:13;2291:6;2284:4;2276:6;2272:17;2267:3;2261:37;2353:1;2317:16;;2342:13;;;-1:-1:-1;2317:16:37;2078:301;-1:-1:-1;2078:301:37:o"
    },
    "gasEstimates": {
      "creation": {
        "codeDepositCost": "129400",
        "executionCost": "175",
        "totalCost": "129575"
      },
      "external": {
        "fulfillRandomSeed(address,bytes32,uint256)": "infinite",
        "requestRandomSeed(uint256,uint256,address,address)": "infinite"
      }
    },
    "methodIdentifiers": {
      "fulfillRandomSeed(address,bytes32,uint256)": "e9c75e66",
      "requestRandomSeed(uint256,uint256,address,address)": "9725d768"
    }
  },
  "metadata": "{\"compiler\":{\"version\":\"0.8.28+commit.7893614a\"},\"language\":\"Solidity\",\"output\":{\"abi\":[{\"anonymous\":false,\"inputs\":[{\"indexed\":false,\"internalType\":\"bytes32\",\"name\":\"reqHash\",\"type\":\"bytes32\"},{\"indexed\":false,\"internalType\":\"address\",\"name\":\"consumer\",\"type\":\"address\"}],\"name\":\"RandomnessRequested\",\"type\":\"event\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"consumer\",\"type\":\"address\"},{\"internalType\":\"bytes32\",\"name\":\"reqHash\",\"type\":\"bytes32\"},{\"internalType\":\"uint256\",\"name\":\"randomSeed\",\"type\":\"uint256\"}],\"name\":\"fulfillRandomSeed\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"},{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"},{\"internalType\":\"address\",\"name\":\"\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"\",\"type\":\"address\"}],\"name\":\"requestRandomSeed\",\"outputs\":[{\"internalType\":\"bytes32\",\"name\":\"reqHash\",\"type\":\"bytes32\"}],\"stateMutability\":\"payable\",\"type\":\"function\"}],\"devdoc\":{\"details\":\"Stores request hashes and provides a helper to trigger callbacks      with controlled seeds for deterministic testing.\",\"kind\":\"dev\",\"methods\":{\"fulfillRandomSeed(address,bytes32,uint256)\":{\"params\":{\"consumer\":\"The VRFConsumer contract to call.\",\"randomSeed\":\"The seed to deliver.\",\"reqHash\":\"The request hash to fulfill.\"}},\"requestRandomSeed(uint256,uint256,address,address)\":{\"details\":\"Accepts RON payment via msg.value (mimics real coordinator).\"}},\"title\":\"MockVRFCoordinator\",\"version\":1},\"userdoc\":{\"kind\":\"user\",\"methods\":{\"fulfillRandomSeed(address,bytes32,uint256)\":{\"notice\":\"Simulate oracle callback with a specific seed.\"},\"requestRandomSeed(uint256,uint256,address,address)\":{\"notice\":\"Simulates VRF randomness request (post OP-Stack migration signature).\"}},\"notice\":\"Simulates Ronin VRF coordinator for Hardhat tests.\",\"version\":1}},\"settings\":{\"compilationTarget\":{\"project/contracts/test/MockVRFCoordinator.sol\":\"MockVRFCoordinator\"},\"evmVersion\":\"cancun\",\"libraries\":{},\"metadata\":{\"bytecodeHash\":\"ipfs\",\"useLiteralContent\":true},\"optimizer\":{\"enabled\":true,\"runs\":200},\"remappings\":[\"npm/@openzeppelin/contracts-upgradeable@5.6.1/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\",\"project/:@openzeppelin/contracts-upgradeable/=npm/@openzeppelin/contracts-upgradeable@5.6.1/\",\"project/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\"]},\"sources\":{\"project/contracts/test/MockVRFCoordinator.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\r\\npragma solidity 0.8.28;\\r\\n\\r\\n/**\\r\\n * @title MockVRFCoordinator\\r\\n * @notice Simulates Ronin VRF coordinator for Hardhat tests.\\r\\n * @dev Stores request hashes and provides a helper to trigger callbacks\\r\\n *      with controlled seeds for deterministic testing.\\r\\n */\\r\\ncontract MockVRFCoordinator {\\r\\n    uint256 private _nonce;\\r\\n\\r\\n    event RandomnessRequested(bytes32 reqHash, address consumer);\\r\\n\\r\\n    /**\\r\\n     * @notice Simulates VRF randomness request (post OP-Stack migration signature).\\r\\n     * @dev Accepts RON payment via msg.value (mimics real coordinator).\\r\\n     */\\r\\n    function requestRandomSeed(\\r\\n        uint256, /* callbackGasLimit */\\r\\n        uint256, /* gasPriceToFulfill */\\r\\n        address, /* sender */\\r\\n        address  /* refundAddr */\\r\\n    ) external payable returns (bytes32 reqHash) {\\r\\n        unchecked {\\r\\n            reqHash = keccak256(abi.encodePacked(msg.sender, ++_nonce));\\r\\n        }\\r\\n        emit RandomnessRequested(reqHash, msg.sender);\\r\\n    }\\r\\n\\r\\n    /**\\r\\n     * @notice Simulate oracle callback with a specific seed.\\r\\n     * @param consumer The VRFConsumer contract to call.\\r\\n     * @param reqHash The request hash to fulfill.\\r\\n     * @param randomSeed The seed to deliver.\\r\\n     */\\r\\n    function fulfillRandomSeed(\\r\\n        address consumer,\\r\\n        bytes32 reqHash,\\r\\n        uint256 randomSeed\\r\\n    ) external {\\r\\n        // solhint-disable-next-line avoid-low-level-calls\\r\\n        (bool success, bytes memory reason) = consumer.call(\\r\\n            abi.encodeWithSignature(\\r\\n                \\\"rawFulfillRandomSeed(bytes32,uint256)\\\",\\r\\n                reqHash,\\r\\n                randomSeed\\r\\n            )\\r\\n        );\\r\\n        if (!success) {\\r\\n            // Bubble up the revert reason\\r\\n            assembly {\\r\\n                revert(add(reason, 32), mload(reason))\\r\\n            }\\r\\n        }\\r\\n    }\\r\\n}\\r\\n\",\"keccak256\":\"0x3c70d4f10b3d49e50c9c2f62f2aae446789d7fbe5d172690ae534bdaaf01d8f7\",\"license\":\"MIT\"}},\"version\":1}",
  "storageLayout": {
    "storage": [
      {
        "astId": 5216,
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
      "requestRandomSeed(uint256,uint256,address,address)": {
        "notice": "Simulates VRF randomness request (post OP-Stack migration signature)."
      }
    },
    "notice": "Simulates Ronin VRF coordinator for Hardhat tests.",
    "version": 1
  }
});