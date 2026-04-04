export const Artifact_MockERC20 = /** @type {const} **/ ({
  "contractName": "MockERC20",
  "sourceName": "contracts/test/MockERC20.sol",
  "abi": [
    {
      "inputs": [
        {
          "internalType": "string",
          "name": "name_",
          "type": "string"
        },
        {
          "internalType": "string",
          "name": "symbol_",
          "type": "string"
        },
        {
          "internalType": "uint8",
          "name": "decimals_",
          "type": "uint8"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "constructor"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "spender",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "allowance",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "needed",
          "type": "uint256"
        }
      ],
      "name": "ERC20InsufficientAllowance",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "sender",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "balance",
          "type": "uint256"
        },
        {
          "internalType": "uint256",
          "name": "needed",
          "type": "uint256"
        }
      ],
      "name": "ERC20InsufficientBalance",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "approver",
          "type": "address"
        }
      ],
      "name": "ERC20InvalidApprover",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "receiver",
          "type": "address"
        }
      ],
      "name": "ERC20InvalidReceiver",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "sender",
          "type": "address"
        }
      ],
      "name": "ERC20InvalidSender",
      "type": "error"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "spender",
          "type": "address"
        }
      ],
      "name": "ERC20InvalidSpender",
      "type": "error"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "owner",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "spender",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "value",
          "type": "uint256"
        }
      ],
      "name": "Approval",
      "type": "event"
    },
    {
      "anonymous": false,
      "inputs": [
        {
          "indexed": true,
          "internalType": "address",
          "name": "from",
          "type": "address"
        },
        {
          "indexed": true,
          "internalType": "address",
          "name": "to",
          "type": "address"
        },
        {
          "indexed": false,
          "internalType": "uint256",
          "name": "value",
          "type": "uint256"
        }
      ],
      "name": "Transfer",
      "type": "event"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "owner",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "spender",
          "type": "address"
        }
      ],
      "name": "allowance",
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
          "internalType": "address",
          "name": "spender",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "value",
          "type": "uint256"
        }
      ],
      "name": "approve",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "account",
          "type": "address"
        }
      ],
      "name": "balanceOf",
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
      "name": "decimals",
      "outputs": [
        {
          "internalType": "uint8",
          "name": "",
          "type": "uint8"
        }
      ],
      "stateMutability": "view",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "to",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "amount",
          "type": "uint256"
        }
      ],
      "name": "mint",
      "outputs": [],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [],
      "name": "name",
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
      "inputs": [],
      "name": "symbol",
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
      "inputs": [],
      "name": "totalSupply",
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
          "internalType": "address",
          "name": "to",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "value",
          "type": "uint256"
        }
      ],
      "name": "transfer",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    },
    {
      "inputs": [
        {
          "internalType": "address",
          "name": "from",
          "type": "address"
        },
        {
          "internalType": "address",
          "name": "to",
          "type": "address"
        },
        {
          "internalType": "uint256",
          "name": "value",
          "type": "uint256"
        }
      ],
      "name": "transferFrom",
      "outputs": [
        {
          "internalType": "bool",
          "name": "",
          "type": "bool"
        }
      ],
      "stateMutability": "nonpayable",
      "type": "function"
    }
  ],
  "bytecode": "0x60a060405234801561000f575f5ffd5b50604051610a32380380610a3283398101604081905261002e916100f7565b8282600361003c83826101f8565b50600461004982826101f8565b50505060ff16608052506102b29050565b634e487b7160e01b5f52604160045260245ffd5b5f82601f83011261007d575f5ffd5b81516001600160401b038111156100965761009661005a565b604051601f8201601f19908116603f011681016001600160401b03811182821017156100c4576100c461005a565b6040528181528382016020018510156100db575f5ffd5b8160208501602083015e5f918101602001919091529392505050565b5f5f5f60608486031215610109575f5ffd5b83516001600160401b0381111561011e575f5ffd5b61012a8682870161006e565b602086015190945090506001600160401b03811115610147575f5ffd5b6101538682870161006e565b925050604084015160ff81168114610169575f5ffd5b809150509250925092565b600181811c9082168061018857607f821691505b6020821081036101a657634e487b7160e01b5f52602260045260245ffd5b50919050565b601f8211156101f357805f5260205f20601f840160051c810160208510156101d15750805b601f840160051c820191505b818110156101f0575f81556001016101dd565b50505b505050565b81516001600160401b038111156102115761021161005a565b6102258161021f8454610174565b846101ac565b6020601f821160018114610257575f83156102405750848201515b5f19600385901b1c1916600184901b1784556101f0565b5f84815260208120601f198516915b828110156102865787850151825560209485019460019092019101610266565b50848210156102a357868401515f19600387901b60f8161c191681555b50505050600190811b01905550565b6080516107686102ca5f395f61010c01526107685ff3fe608060405234801561000f575f5ffd5b506004361061009b575f3560e01c806340c10f191161006357806340c10f191461013657806370a082311461014b57806395d89b4114610173578063a9059cbb1461017b578063dd62ed3e1461018e575f5ffd5b806306fdde031461009f578063095ea7b3146100bd57806318160ddd146100e057806323b872dd146100f2578063313ce56714610105575b5f5ffd5b6100a76101c6565b6040516100b491906105d8565b60405180910390f35b6100d06100cb366004610628565b610256565b60405190151581526020016100b4565b6002545b6040519081526020016100b4565b6100d0610100366004610650565b61026f565b60405160ff7f00000000000000000000000000000000000000000000000000000000000000001681526020016100b4565b610149610144366004610628565b610292565b005b6100e461015936600461068a565b6001600160a01b03165f9081526020819052604090205490565b6100a76102a0565b6100d0610189366004610628565b6102af565b6100e461019c3660046106aa565b6001600160a01b039182165f90815260016020908152604080832093909416825291909152205490565b6060600380546101d5906106db565b80601f0160208091040260200160405190810160405280929190818152602001828054610201906106db565b801561024c5780601f106102235761010080835404028352916020019161024c565b820191905f5260205f20905b81548152906001019060200180831161022f57829003601f168201915b5050505050905090565b5f336102638185856102bc565b60019150505b92915050565b5f3361027c8582856102ce565b61028785858561034f565b506001949350505050565b61029c82826103ac565b5050565b6060600480546101d5906106db565b5f3361026381858561034f565b6102c983838360016103e0565b505050565b6001600160a01b038381165f908152600160209081526040808320938616835292905220545f19811015610349578181101561033b57604051637dc7a0d960e11b81526001600160a01b038416600482015260248101829052604481018390526064015b60405180910390fd5b61034984848484035f6103e0565b50505050565b6001600160a01b03831661037857604051634b637e8f60e11b81525f6004820152602401610332565b6001600160a01b0382166103a15760405163ec442f0560e01b81525f6004820152602401610332565b6102c98383836104b2565b6001600160a01b0382166103d55760405163ec442f0560e01b81525f6004820152602401610332565b61029c5f83836104b2565b6001600160a01b0384166104095760405163e602df0560e01b81525f6004820152602401610332565b6001600160a01b03831661043257604051634a1406b160e11b81525f6004820152602401610332565b6001600160a01b038085165f908152600160209081526040808320938716835292905220829055801561034957826001600160a01b0316846001600160a01b03167f8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925846040516104a491815260200190565b60405180910390a350505050565b6001600160a01b0383166104dc578060025f8282546104d19190610713565b9091555061054c9050565b6001600160a01b0383165f908152602081905260409020548181101561052e5760405163391434e360e21b81526001600160a01b03851660048201526024810182905260448101839052606401610332565b6001600160a01b0384165f9081526020819052604090209082900390555b6001600160a01b03821661056857600280548290039055610586565b6001600160a01b0382165f9081526020819052604090208054820190555b816001600160a01b0316836001600160a01b03167fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef836040516105cb91815260200190565b60405180910390a3505050565b602081525f82518060208401528060208501604085015e5f604082850101526040601f19601f83011684010191505092915050565b80356001600160a01b0381168114610623575f5ffd5b919050565b5f5f60408385031215610639575f5ffd5b6106428361060d565b946020939093013593505050565b5f5f5f60608486031215610662575f5ffd5b61066b8461060d565b92506106796020850161060d565b929592945050506040919091013590565b5f6020828403121561069a575f5ffd5b6106a38261060d565b9392505050565b5f5f604083850312156106bb575f5ffd5b6106c48361060d565b91506106d26020840161060d565b90509250929050565b600181811c908216806106ef57607f821691505b60208210810361070d57634e487b7160e01b5f52602260045260245ffd5b50919050565b8082018082111561026957634e487b7160e01b5f52601160045260245ffdfea264697066735822122091f01648ade7494fcfaedf746e51d8b1d30b2417e7f17fee8b715ee743e6b06d64736f6c634300081c0033",
  "deployedBytecode": "0x608060405234801561000f575f5ffd5b506004361061009b575f3560e01c806340c10f191161006357806340c10f191461013657806370a082311461014b57806395d89b4114610173578063a9059cbb1461017b578063dd62ed3e1461018e575f5ffd5b806306fdde031461009f578063095ea7b3146100bd57806318160ddd146100e057806323b872dd146100f2578063313ce56714610105575b5f5ffd5b6100a76101c6565b6040516100b491906105d8565b60405180910390f35b6100d06100cb366004610628565b610256565b60405190151581526020016100b4565b6002545b6040519081526020016100b4565b6100d0610100366004610650565b61026f565b60405160ff7f00000000000000000000000000000000000000000000000000000000000000001681526020016100b4565b610149610144366004610628565b610292565b005b6100e461015936600461068a565b6001600160a01b03165f9081526020819052604090205490565b6100a76102a0565b6100d0610189366004610628565b6102af565b6100e461019c3660046106aa565b6001600160a01b039182165f90815260016020908152604080832093909416825291909152205490565b6060600380546101d5906106db565b80601f0160208091040260200160405190810160405280929190818152602001828054610201906106db565b801561024c5780601f106102235761010080835404028352916020019161024c565b820191905f5260205f20905b81548152906001019060200180831161022f57829003601f168201915b5050505050905090565b5f336102638185856102bc565b60019150505b92915050565b5f3361027c8582856102ce565b61028785858561034f565b506001949350505050565b61029c82826103ac565b5050565b6060600480546101d5906106db565b5f3361026381858561034f565b6102c983838360016103e0565b505050565b6001600160a01b038381165f908152600160209081526040808320938616835292905220545f19811015610349578181101561033b57604051637dc7a0d960e11b81526001600160a01b038416600482015260248101829052604481018390526064015b60405180910390fd5b61034984848484035f6103e0565b50505050565b6001600160a01b03831661037857604051634b637e8f60e11b81525f6004820152602401610332565b6001600160a01b0382166103a15760405163ec442f0560e01b81525f6004820152602401610332565b6102c98383836104b2565b6001600160a01b0382166103d55760405163ec442f0560e01b81525f6004820152602401610332565b61029c5f83836104b2565b6001600160a01b0384166104095760405163e602df0560e01b81525f6004820152602401610332565b6001600160a01b03831661043257604051634a1406b160e11b81525f6004820152602401610332565b6001600160a01b038085165f908152600160209081526040808320938716835292905220829055801561034957826001600160a01b0316846001600160a01b03167f8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925846040516104a491815260200190565b60405180910390a350505050565b6001600160a01b0383166104dc578060025f8282546104d19190610713565b9091555061054c9050565b6001600160a01b0383165f908152602081905260409020548181101561052e5760405163391434e360e21b81526001600160a01b03851660048201526024810182905260448101839052606401610332565b6001600160a01b0384165f9081526020819052604090209082900390555b6001600160a01b03821661056857600280548290039055610586565b6001600160a01b0382165f9081526020819052604090208054820190555b816001600160a01b0316836001600160a01b03167fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef836040516105cb91815260200190565b60405180910390a3505050565b602081525f82518060208401528060208501604085015e5f604082850101526040601f19601f83011684010191505092915050565b80356001600160a01b0381168114610623575f5ffd5b919050565b5f5f60408385031215610639575f5ffd5b6106428361060d565b946020939093013593505050565b5f5f5f60608486031215610662575f5ffd5b61066b8461060d565b92506106796020850161060d565b929592945050506040919091013590565b5f6020828403121561069a575f5ffd5b6106a38261060d565b9392505050565b5f5f604083850312156106bb575f5ffd5b6106c48361060d565b91506106d26020840161060d565b90509250929050565b600181811c908216806106ef57607f821691505b60208210810361070d57634e487b7160e01b5f52602260045260245ffd5b50919050565b8082018082111561026957634e487b7160e01b5f52601160045260245ffdfea264697066735822122091f01648ade7494fcfaedf746e51d8b1d30b2417e7f17fee8b715ee743e6b06d64736f6c634300081c0033",
  "linkReferences": {},
  "deployedLinkReferences": {},
  "immutableReferences": {
    "5514": [
      {
        "length": 32,
        "start": 268
      }
    ]
  },
  "inputSourceName": "project/contracts/test/MockERC20.sol",
  "devdoc": {
    "errors": {
      "ERC20InsufficientAllowance(address,uint256,uint256)": [
        {
          "details": "Indicates a failure with the `spender`’s `allowance`. Used in transfers.",
          "params": {
            "allowance": "Amount of tokens a `spender` is allowed to operate with.",
            "needed": "Minimum amount required to perform a transfer.",
            "spender": "Address that may be allowed to operate on tokens without being their owner."
          }
        }
      ],
      "ERC20InsufficientBalance(address,uint256,uint256)": [
        {
          "details": "Indicates an error related to the current `balance` of a `sender`. Used in transfers.",
          "params": {
            "balance": "Current balance for the interacting account.",
            "needed": "Minimum amount required to perform a transfer.",
            "sender": "Address whose tokens are being transferred."
          }
        }
      ],
      "ERC20InvalidApprover(address)": [
        {
          "details": "Indicates a failure with the `approver` of a token to be approved. Used in approvals.",
          "params": {
            "approver": "Address initiating an approval operation."
          }
        }
      ],
      "ERC20InvalidReceiver(address)": [
        {
          "details": "Indicates a failure with the token `receiver`. Used in transfers.",
          "params": {
            "receiver": "Address to which tokens are being transferred."
          }
        }
      ],
      "ERC20InvalidSender(address)": [
        {
          "details": "Indicates a failure with the token `sender`. Used in transfers.",
          "params": {
            "sender": "Address whose tokens are being transferred."
          }
        }
      ],
      "ERC20InvalidSpender(address)": [
        {
          "details": "Indicates a failure with the `spender` to be approved. Used in approvals.",
          "params": {
            "spender": "Address that may be allowed to operate on tokens without being their owner."
          }
        }
      ]
    },
    "events": {
      "Approval(address,address,uint256)": {
        "details": "Emitted when the allowance of a `spender` for an `owner` is set by a call to {approve}. `value` is the new allowance."
      },
      "Transfer(address,address,uint256)": {
        "details": "Emitted when `value` tokens are moved from one account (`from`) to another (`to`). Note that `value` may be zero."
      }
    },
    "kind": "dev",
    "methods": {
      "allowance(address,address)": {
        "details": "Returns the remaining number of tokens that `spender` will be allowed to spend on behalf of `owner` through {transferFrom}. This is zero by default. This value changes when {approve} or {transferFrom} are called."
      },
      "approve(address,uint256)": {
        "details": "See {IERC20-approve}. NOTE: If `value` is the maximum `uint256`, the allowance is not updated on `transferFrom`. This is semantically equivalent to an infinite approval. Requirements: - `spender` cannot be the zero address."
      },
      "balanceOf(address)": {
        "details": "Returns the value of tokens owned by `account`."
      },
      "decimals()": {
        "details": "Returns the number of decimals used to get its user representation. For example, if `decimals` equals `2`, a balance of `505` tokens should be displayed to a user as `5.05` (`505 / 10 ** 2`). Tokens usually opt for a value of 18, imitating the relationship between Ether and Wei. This is the default value returned by this function, unless it's overridden. NOTE: This information is only used for _display_ purposes: it in no way affects any of the arithmetic of the contract, including {IERC20-balanceOf} and {IERC20-transfer}."
      },
      "name()": {
        "details": "Returns the name of the token."
      },
      "symbol()": {
        "details": "Returns the symbol of the token, usually a shorter version of the name."
      },
      "totalSupply()": {
        "details": "Returns the value of tokens in existence."
      },
      "transfer(address,uint256)": {
        "details": "See {IERC20-transfer}. Requirements: - `to` cannot be the zero address. - the caller must have a balance of at least `value`."
      },
      "transferFrom(address,address,uint256)": {
        "details": "See {IERC20-transferFrom}. Skips emitting an {Approval} event indicating an allowance update. This is not required by the ERC. See {xref-ERC20-_approve-address-address-uint256-bool-}[_approve]. NOTE: Does not update the allowance if the current allowance is the maximum `uint256`. Requirements: - `from` and `to` cannot be the zero address. - `from` must have a balance of at least `value`. - the caller must have allowance for ``from``'s tokens of at least `value`."
      }
    },
    "title": "MockERC20",
    "version": 1
  },
  "evm": {
    "bytecode": {
      "functionDebugData": {
        "@_1842": {
          "entryPoint": null,
          "id": 1842,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@_5532": {
          "entryPoint": null,
          "id": 5532,
          "parameterSlots": 3,
          "returnSlots": 0
        },
        "abi_decode_string_fromMemory": {
          "entryPoint": 110,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_string_memory_ptrt_string_memory_ptrt_uint8_fromMemory": {
          "entryPoint": 247,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 3
        },
        "array_dataslot_string_storage": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "clean_up_bytearray_end_slots_string_storage": {
          "entryPoint": 428,
          "id": null,
          "parameterSlots": 3,
          "returnSlots": 0
        },
        "copy_byte_array_to_storage_from_t_string_memory_ptr_to_t_string_storage": {
          "entryPoint": 504,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "extract_byte_array_length": {
          "entryPoint": 372,
          "id": null,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "extract_used_part_and_set_length_of_short_byte_array": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "panic_error_0x41": {
          "entryPoint": 90,
          "id": null,
          "parameterSlots": 0,
          "returnSlots": 0
        }
      },
      "generatedSources": [
        {
          "ast": {
            "nativeSrc": "0:4092:37",
            "nodeType": "YulBlock",
            "src": "0:4092:37",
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
                  "nativeSrc": "210:659:37",
                  "nodeType": "YulBlock",
                  "src": "210:659:37",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "259:16:37",
                        "nodeType": "YulBlock",
                        "src": "259:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "268:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "268:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "271:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "271:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "261:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "261:6:37"
                              },
                              "nativeSrc": "261:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "261:12:37"
                            },
                            "nativeSrc": "261:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "261:12:37"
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
                                    "name": "offset",
                                    "nativeSrc": "238:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "238:6:37"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "246:4:37",
                                    "nodeType": "YulLiteral",
                                    "src": "246:4:37",
                                    "type": "",
                                    "value": "0x1f"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "234:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "234:3:37"
                                },
                                "nativeSrc": "234:17:37",
                                "nodeType": "YulFunctionCall",
                                "src": "234:17:37"
                              },
                              {
                                "name": "end",
                                "nativeSrc": "253:3:37",
                                "nodeType": "YulIdentifier",
                                "src": "253:3:37"
                              }
                            ],
                            "functionName": {
                              "name": "slt",
                              "nativeSrc": "230:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "230:3:37"
                            },
                            "nativeSrc": "230:27:37",
                            "nodeType": "YulFunctionCall",
                            "src": "230:27:37"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "223:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "223:6:37"
                        },
                        "nativeSrc": "223:35:37",
                        "nodeType": "YulFunctionCall",
                        "src": "223:35:37"
                      },
                      "nativeSrc": "220:55:37",
                      "nodeType": "YulIf",
                      "src": "220:55:37"
                    },
                    {
                      "nativeSrc": "284:27:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "284:27:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "offset",
                            "nativeSrc": "304:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "304:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "298:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "298:5:37"
                        },
                        "nativeSrc": "298:13:37",
                        "nodeType": "YulFunctionCall",
                        "src": "298:13:37"
                      },
                      "variables": [
                        {
                          "name": "length",
                          "nativeSrc": "288:6:37",
                          "nodeType": "YulTypedName",
                          "src": "288:6:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "354:22:37",
                        "nodeType": "YulBlock",
                        "src": "354:22:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [],
                              "functionName": {
                                "name": "panic_error_0x41",
                                "nativeSrc": "356:16:37",
                                "nodeType": "YulIdentifier",
                                "src": "356:16:37"
                              },
                              "nativeSrc": "356:18:37",
                              "nodeType": "YulFunctionCall",
                              "src": "356:18:37"
                            },
                            "nativeSrc": "356:18:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "356:18:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "length",
                            "nativeSrc": "326:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "326:6:37"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "342:2:37",
                                    "nodeType": "YulLiteral",
                                    "src": "342:2:37",
                                    "type": "",
                                    "value": "64"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "346:1:37",
                                    "nodeType": "YulLiteral",
                                    "src": "346:1:37",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "shl",
                                  "nativeSrc": "338:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "338:3:37"
                                },
                                "nativeSrc": "338:10:37",
                                "nodeType": "YulFunctionCall",
                                "src": "338:10:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "350:1:37",
                                "nodeType": "YulLiteral",
                                "src": "350:1:37",
                                "type": "",
                                "value": "1"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "334:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "334:3:37"
                            },
                            "nativeSrc": "334:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "334:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "323:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "323:2:37"
                        },
                        "nativeSrc": "323:30:37",
                        "nodeType": "YulFunctionCall",
                        "src": "323:30:37"
                      },
                      "nativeSrc": "320:56:37",
                      "nodeType": "YulIf",
                      "src": "320:56:37"
                    },
                    {
                      "nativeSrc": "385:23:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "385:23:37",
                      "value": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "405:2:37",
                            "nodeType": "YulLiteral",
                            "src": "405:2:37",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "399:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "399:5:37"
                        },
                        "nativeSrc": "399:9:37",
                        "nodeType": "YulFunctionCall",
                        "src": "399:9:37"
                      },
                      "variables": [
                        {
                          "name": "memPtr",
                          "nativeSrc": "389:6:37",
                          "nodeType": "YulTypedName",
                          "src": "389:6:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "417:85:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "417:85:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "memPtr",
                            "nativeSrc": "439:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "439:6:37"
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
                                            "nativeSrc": "463:6:37",
                                            "nodeType": "YulIdentifier",
                                            "src": "463:6:37"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "471:4:37",
                                            "nodeType": "YulLiteral",
                                            "src": "471:4:37",
                                            "type": "",
                                            "value": "0x1f"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "add",
                                          "nativeSrc": "459:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "459:3:37"
                                        },
                                        "nativeSrc": "459:17:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "459:17:37"
                                      },
                                      {
                                        "arguments": [
                                          {
                                            "kind": "number",
                                            "nativeSrc": "482:2:37",
                                            "nodeType": "YulLiteral",
                                            "src": "482:2:37",
                                            "type": "",
                                            "value": "31"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "not",
                                          "nativeSrc": "478:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "478:3:37"
                                        },
                                        "nativeSrc": "478:7:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "478:7:37"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "and",
                                      "nativeSrc": "455:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "455:3:37"
                                    },
                                    "nativeSrc": "455:31:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "455:31:37"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "488:2:37",
                                    "nodeType": "YulLiteral",
                                    "src": "488:2:37",
                                    "type": "",
                                    "value": "63"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "451:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "451:3:37"
                                },
                                "nativeSrc": "451:40:37",
                                "nodeType": "YulFunctionCall",
                                "src": "451:40:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "497:2:37",
                                    "nodeType": "YulLiteral",
                                    "src": "497:2:37",
                                    "type": "",
                                    "value": "31"
                                  }
                                ],
                                "functionName": {
                                  "name": "not",
                                  "nativeSrc": "493:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "493:3:37"
                                },
                                "nativeSrc": "493:7:37",
                                "nodeType": "YulFunctionCall",
                                "src": "493:7:37"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "447:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "447:3:37"
                            },
                            "nativeSrc": "447:54:37",
                            "nodeType": "YulFunctionCall",
                            "src": "447:54:37"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "435:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "435:3:37"
                        },
                        "nativeSrc": "435:67:37",
                        "nodeType": "YulFunctionCall",
                        "src": "435:67:37"
                      },
                      "variables": [
                        {
                          "name": "newFreePtr",
                          "nativeSrc": "421:10:37",
                          "nodeType": "YulTypedName",
                          "src": "421:10:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "577:22:37",
                        "nodeType": "YulBlock",
                        "src": "577:22:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [],
                              "functionName": {
                                "name": "panic_error_0x41",
                                "nativeSrc": "579:16:37",
                                "nodeType": "YulIdentifier",
                                "src": "579:16:37"
                              },
                              "nativeSrc": "579:18:37",
                              "nodeType": "YulFunctionCall",
                              "src": "579:18:37"
                            },
                            "nativeSrc": "579:18:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "579:18:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "newFreePtr",
                                "nativeSrc": "520:10:37",
                                "nodeType": "YulIdentifier",
                                "src": "520:10:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "540:2:37",
                                        "nodeType": "YulLiteral",
                                        "src": "540:2:37",
                                        "type": "",
                                        "value": "64"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "544:1:37",
                                        "nodeType": "YulLiteral",
                                        "src": "544:1:37",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "536:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "536:3:37"
                                    },
                                    "nativeSrc": "536:10:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "536:10:37"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "548:1:37",
                                    "nodeType": "YulLiteral",
                                    "src": "548:1:37",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "532:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "532:3:37"
                                },
                                "nativeSrc": "532:18:37",
                                "nodeType": "YulFunctionCall",
                                "src": "532:18:37"
                              }
                            ],
                            "functionName": {
                              "name": "gt",
                              "nativeSrc": "517:2:37",
                              "nodeType": "YulIdentifier",
                              "src": "517:2:37"
                            },
                            "nativeSrc": "517:34:37",
                            "nodeType": "YulFunctionCall",
                            "src": "517:34:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "newFreePtr",
                                "nativeSrc": "556:10:37",
                                "nodeType": "YulIdentifier",
                                "src": "556:10:37"
                              },
                              {
                                "name": "memPtr",
                                "nativeSrc": "568:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "568:6:37"
                              }
                            ],
                            "functionName": {
                              "name": "lt",
                              "nativeSrc": "553:2:37",
                              "nodeType": "YulIdentifier",
                              "src": "553:2:37"
                            },
                            "nativeSrc": "553:22:37",
                            "nodeType": "YulFunctionCall",
                            "src": "553:22:37"
                          }
                        ],
                        "functionName": {
                          "name": "or",
                          "nativeSrc": "514:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "514:2:37"
                        },
                        "nativeSrc": "514:62:37",
                        "nodeType": "YulFunctionCall",
                        "src": "514:62:37"
                      },
                      "nativeSrc": "511:88:37",
                      "nodeType": "YulIf",
                      "src": "511:88:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "615:2:37",
                            "nodeType": "YulLiteral",
                            "src": "615:2:37",
                            "type": "",
                            "value": "64"
                          },
                          {
                            "name": "newFreePtr",
                            "nativeSrc": "619:10:37",
                            "nodeType": "YulIdentifier",
                            "src": "619:10:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "608:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "608:6:37"
                        },
                        "nativeSrc": "608:22:37",
                        "nodeType": "YulFunctionCall",
                        "src": "608:22:37"
                      },
                      "nativeSrc": "608:22:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "608:22:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "memPtr",
                            "nativeSrc": "646:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "646:6:37"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "654:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "654:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "639:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "639:6:37"
                        },
                        "nativeSrc": "639:22:37",
                        "nodeType": "YulFunctionCall",
                        "src": "639:22:37"
                      },
                      "nativeSrc": "639:22:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "639:22:37"
                    },
                    {
                      "body": {
                        "nativeSrc": "713:16:37",
                        "nodeType": "YulBlock",
                        "src": "713:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "722:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "722:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "725:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "725:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "715:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "715:6:37"
                              },
                              "nativeSrc": "715:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "715:12:37"
                            },
                            "nativeSrc": "715:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "715:12:37"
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
                                    "name": "offset",
                                    "nativeSrc": "684:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "684:6:37"
                                  },
                                  {
                                    "name": "length",
                                    "nativeSrc": "692:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "692:6:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "680:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "680:3:37"
                                },
                                "nativeSrc": "680:19:37",
                                "nodeType": "YulFunctionCall",
                                "src": "680:19:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "701:4:37",
                                "nodeType": "YulLiteral",
                                "src": "701:4:37",
                                "type": "",
                                "value": "0x20"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "676:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "676:3:37"
                            },
                            "nativeSrc": "676:30:37",
                            "nodeType": "YulFunctionCall",
                            "src": "676:30:37"
                          },
                          {
                            "name": "end",
                            "nativeSrc": "708:3:37",
                            "nodeType": "YulIdentifier",
                            "src": "708:3:37"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "673:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "673:2:37"
                        },
                        "nativeSrc": "673:39:37",
                        "nodeType": "YulFunctionCall",
                        "src": "673:39:37"
                      },
                      "nativeSrc": "670:59:37",
                      "nodeType": "YulIf",
                      "src": "670:59:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "memPtr",
                                "nativeSrc": "748:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "748:6:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "756:4:37",
                                "nodeType": "YulLiteral",
                                "src": "756:4:37",
                                "type": "",
                                "value": "0x20"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "744:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "744:3:37"
                            },
                            "nativeSrc": "744:17:37",
                            "nodeType": "YulFunctionCall",
                            "src": "744:17:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "offset",
                                "nativeSrc": "767:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "767:6:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "775:4:37",
                                "nodeType": "YulLiteral",
                                "src": "775:4:37",
                                "type": "",
                                "value": "0x20"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "763:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "763:3:37"
                            },
                            "nativeSrc": "763:17:37",
                            "nodeType": "YulFunctionCall",
                            "src": "763:17:37"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "782:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "782:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mcopy",
                          "nativeSrc": "738:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "738:5:37"
                        },
                        "nativeSrc": "738:51:37",
                        "nodeType": "YulFunctionCall",
                        "src": "738:51:37"
                      },
                      "nativeSrc": "738:51:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "738:51:37"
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
                                    "nativeSrc": "813:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "813:6:37"
                                  },
                                  {
                                    "name": "length",
                                    "nativeSrc": "821:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "821:6:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "809:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "809:3:37"
                                },
                                "nativeSrc": "809:19:37",
                                "nodeType": "YulFunctionCall",
                                "src": "809:19:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "830:4:37",
                                "nodeType": "YulLiteral",
                                "src": "830:4:37",
                                "type": "",
                                "value": "0x20"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "805:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "805:3:37"
                            },
                            "nativeSrc": "805:30:37",
                            "nodeType": "YulFunctionCall",
                            "src": "805:30:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "837:1:37",
                            "nodeType": "YulLiteral",
                            "src": "837:1:37",
                            "type": "",
                            "value": "0"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "798:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "798:6:37"
                        },
                        "nativeSrc": "798:41:37",
                        "nodeType": "YulFunctionCall",
                        "src": "798:41:37"
                      },
                      "nativeSrc": "798:41:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "798:41:37"
                    },
                    {
                      "nativeSrc": "848:15:37",
                      "nodeType": "YulAssignment",
                      "src": "848:15:37",
                      "value": {
                        "name": "memPtr",
                        "nativeSrc": "857:6:37",
                        "nodeType": "YulIdentifier",
                        "src": "857:6:37"
                      },
                      "variableNames": [
                        {
                          "name": "array",
                          "nativeSrc": "848:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "848:5:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_string_fromMemory",
                "nativeSrc": "146:723:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "offset",
                    "nativeSrc": "184:6:37",
                    "nodeType": "YulTypedName",
                    "src": "184:6:37",
                    "type": ""
                  },
                  {
                    "name": "end",
                    "nativeSrc": "192:3:37",
                    "nodeType": "YulTypedName",
                    "src": "192:3:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "array",
                    "nativeSrc": "200:5:37",
                    "nodeType": "YulTypedName",
                    "src": "200:5:37",
                    "type": ""
                  }
                ],
                "src": "146:723:37"
              },
              {
                "body": {
                  "nativeSrc": "1007:574:37",
                  "nodeType": "YulBlock",
                  "src": "1007:574:37",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "1053:16:37",
                        "nodeType": "YulBlock",
                        "src": "1053:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1062:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1062:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1065:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1065:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1055:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1055:6:37"
                              },
                              "nativeSrc": "1055:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "1055:12:37"
                            },
                            "nativeSrc": "1055:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "1055:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "1028:7:37",
                                "nodeType": "YulIdentifier",
                                "src": "1028:7:37"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "1037:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1037:9:37"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "1024:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1024:3:37"
                            },
                            "nativeSrc": "1024:23:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1024:23:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1049:2:37",
                            "nodeType": "YulLiteral",
                            "src": "1049:2:37",
                            "type": "",
                            "value": "96"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "1020:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1020:3:37"
                        },
                        "nativeSrc": "1020:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1020:32:37"
                      },
                      "nativeSrc": "1017:52:37",
                      "nodeType": "YulIf",
                      "src": "1017:52:37"
                    },
                    {
                      "nativeSrc": "1078:30:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "1078:30:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1098:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1098:9:37"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "1092:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "1092:5:37"
                        },
                        "nativeSrc": "1092:16:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1092:16:37"
                      },
                      "variables": [
                        {
                          "name": "offset",
                          "nativeSrc": "1082:6:37",
                          "nodeType": "YulTypedName",
                          "src": "1082:6:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "1151:16:37",
                        "nodeType": "YulBlock",
                        "src": "1151:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1160:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1160:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1163:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1163:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1153:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1153:6:37"
                              },
                              "nativeSrc": "1153:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "1153:12:37"
                            },
                            "nativeSrc": "1153:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "1153:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "offset",
                            "nativeSrc": "1123:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "1123:6:37"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1139:2:37",
                                    "nodeType": "YulLiteral",
                                    "src": "1139:2:37",
                                    "type": "",
                                    "value": "64"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1143:1:37",
                                    "nodeType": "YulLiteral",
                                    "src": "1143:1:37",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "shl",
                                  "nativeSrc": "1135:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "1135:3:37"
                                },
                                "nativeSrc": "1135:10:37",
                                "nodeType": "YulFunctionCall",
                                "src": "1135:10:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1147:1:37",
                                "nodeType": "YulLiteral",
                                "src": "1147:1:37",
                                "type": "",
                                "value": "1"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "1131:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1131:3:37"
                            },
                            "nativeSrc": "1131:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1131:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "1120:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "1120:2:37"
                        },
                        "nativeSrc": "1120:30:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1120:30:37"
                      },
                      "nativeSrc": "1117:50:37",
                      "nodeType": "YulIf",
                      "src": "1117:50:37"
                    },
                    {
                      "nativeSrc": "1176:71:37",
                      "nodeType": "YulAssignment",
                      "src": "1176:71:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1219:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1219:9:37"
                              },
                              {
                                "name": "offset",
                                "nativeSrc": "1230:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1230:6:37"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1215:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1215:3:37"
                            },
                            "nativeSrc": "1215:22:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1215:22:37"
                          },
                          {
                            "name": "dataEnd",
                            "nativeSrc": "1239:7:37",
                            "nodeType": "YulIdentifier",
                            "src": "1239:7:37"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_string_fromMemory",
                          "nativeSrc": "1186:28:37",
                          "nodeType": "YulIdentifier",
                          "src": "1186:28:37"
                        },
                        "nativeSrc": "1186:61:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1186:61:37"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "1176:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1176:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1256:41:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "1256:41:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1282:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1282:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1293:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1293:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1278:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1278:3:37"
                            },
                            "nativeSrc": "1278:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1278:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "1272:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "1272:5:37"
                        },
                        "nativeSrc": "1272:25:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1272:25:37"
                      },
                      "variables": [
                        {
                          "name": "offset_1",
                          "nativeSrc": "1260:8:37",
                          "nodeType": "YulTypedName",
                          "src": "1260:8:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "1342:16:37",
                        "nodeType": "YulBlock",
                        "src": "1342:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1351:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1351:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1354:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1354:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1344:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1344:6:37"
                              },
                              "nativeSrc": "1344:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "1344:12:37"
                            },
                            "nativeSrc": "1344:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "1344:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "offset_1",
                            "nativeSrc": "1312:8:37",
                            "nodeType": "YulIdentifier",
                            "src": "1312:8:37"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1330:2:37",
                                    "nodeType": "YulLiteral",
                                    "src": "1330:2:37",
                                    "type": "",
                                    "value": "64"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1334:1:37",
                                    "nodeType": "YulLiteral",
                                    "src": "1334:1:37",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "shl",
                                  "nativeSrc": "1326:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "1326:3:37"
                                },
                                "nativeSrc": "1326:10:37",
                                "nodeType": "YulFunctionCall",
                                "src": "1326:10:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1338:1:37",
                                "nodeType": "YulLiteral",
                                "src": "1338:1:37",
                                "type": "",
                                "value": "1"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "1322:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1322:3:37"
                            },
                            "nativeSrc": "1322:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1322:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "1309:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "1309:2:37"
                        },
                        "nativeSrc": "1309:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1309:32:37"
                      },
                      "nativeSrc": "1306:52:37",
                      "nodeType": "YulIf",
                      "src": "1306:52:37"
                    },
                    {
                      "nativeSrc": "1367:73:37",
                      "nodeType": "YulAssignment",
                      "src": "1367:73:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1410:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1410:9:37"
                              },
                              {
                                "name": "offset_1",
                                "nativeSrc": "1421:8:37",
                                "nodeType": "YulIdentifier",
                                "src": "1421:8:37"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1406:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1406:3:37"
                            },
                            "nativeSrc": "1406:24:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1406:24:37"
                          },
                          {
                            "name": "dataEnd",
                            "nativeSrc": "1432:7:37",
                            "nodeType": "YulIdentifier",
                            "src": "1432:7:37"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_string_fromMemory",
                          "nativeSrc": "1377:28:37",
                          "nodeType": "YulIdentifier",
                          "src": "1377:28:37"
                        },
                        "nativeSrc": "1377:63:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1377:63:37"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "1367:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1367:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1449:38:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "1449:38:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1472:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1472:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1483:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1483:2:37",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1468:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1468:3:37"
                            },
                            "nativeSrc": "1468:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1468:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "1462:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "1462:5:37"
                        },
                        "nativeSrc": "1462:25:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1462:25:37"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "1453:5:37",
                          "nodeType": "YulTypedName",
                          "src": "1453:5:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "1535:16:37",
                        "nodeType": "YulBlock",
                        "src": "1535:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1544:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1544:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1547:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1547:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1537:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1537:6:37"
                              },
                              "nativeSrc": "1537:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "1537:12:37"
                            },
                            "nativeSrc": "1537:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "1537:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "1509:5:37",
                                "nodeType": "YulIdentifier",
                                "src": "1509:5:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "1520:5:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "1520:5:37"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "1527:4:37",
                                    "nodeType": "YulLiteral",
                                    "src": "1527:4:37",
                                    "type": "",
                                    "value": "0xff"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "1516:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "1516:3:37"
                                },
                                "nativeSrc": "1516:16:37",
                                "nodeType": "YulFunctionCall",
                                "src": "1516:16:37"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "1506:2:37",
                              "nodeType": "YulIdentifier",
                              "src": "1506:2:37"
                            },
                            "nativeSrc": "1506:27:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1506:27:37"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "1499:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1499:6:37"
                        },
                        "nativeSrc": "1499:35:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1499:35:37"
                      },
                      "nativeSrc": "1496:55:37",
                      "nodeType": "YulIf",
                      "src": "1496:55:37"
                    },
                    {
                      "nativeSrc": "1560:15:37",
                      "nodeType": "YulAssignment",
                      "src": "1560:15:37",
                      "value": {
                        "name": "value",
                        "nativeSrc": "1570:5:37",
                        "nodeType": "YulIdentifier",
                        "src": "1570:5:37"
                      },
                      "variableNames": [
                        {
                          "name": "value2",
                          "nativeSrc": "1560:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1560:6:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_string_memory_ptrt_string_memory_ptrt_uint8_fromMemory",
                "nativeSrc": "874:707:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "957:9:37",
                    "nodeType": "YulTypedName",
                    "src": "957:9:37",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "968:7:37",
                    "nodeType": "YulTypedName",
                    "src": "968:7:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "980:6:37",
                    "nodeType": "YulTypedName",
                    "src": "980:6:37",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "988:6:37",
                    "nodeType": "YulTypedName",
                    "src": "988:6:37",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "996:6:37",
                    "nodeType": "YulTypedName",
                    "src": "996:6:37",
                    "type": ""
                  }
                ],
                "src": "874:707:37"
              },
              {
                "body": {
                  "nativeSrc": "1641:325:37",
                  "nodeType": "YulBlock",
                  "src": "1641:325:37",
                  "statements": [
                    {
                      "nativeSrc": "1651:22:37",
                      "nodeType": "YulAssignment",
                      "src": "1651:22:37",
                      "value": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "1665:1:37",
                            "nodeType": "YulLiteral",
                            "src": "1665:1:37",
                            "type": "",
                            "value": "1"
                          },
                          {
                            "name": "data",
                            "nativeSrc": "1668:4:37",
                            "nodeType": "YulIdentifier",
                            "src": "1668:4:37"
                          }
                        ],
                        "functionName": {
                          "name": "shr",
                          "nativeSrc": "1661:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1661:3:37"
                        },
                        "nativeSrc": "1661:12:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1661:12:37"
                      },
                      "variableNames": [
                        {
                          "name": "length",
                          "nativeSrc": "1651:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1651:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1682:38:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "1682:38:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "data",
                            "nativeSrc": "1712:4:37",
                            "nodeType": "YulIdentifier",
                            "src": "1712:4:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1718:1:37",
                            "nodeType": "YulLiteral",
                            "src": "1718:1:37",
                            "type": "",
                            "value": "1"
                          }
                        ],
                        "functionName": {
                          "name": "and",
                          "nativeSrc": "1708:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1708:3:37"
                        },
                        "nativeSrc": "1708:12:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1708:12:37"
                      },
                      "variables": [
                        {
                          "name": "outOfPlaceEncoding",
                          "nativeSrc": "1686:18:37",
                          "nodeType": "YulTypedName",
                          "src": "1686:18:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "1759:31:37",
                        "nodeType": "YulBlock",
                        "src": "1759:31:37",
                        "statements": [
                          {
                            "nativeSrc": "1761:27:37",
                            "nodeType": "YulAssignment",
                            "src": "1761:27:37",
                            "value": {
                              "arguments": [
                                {
                                  "name": "length",
                                  "nativeSrc": "1775:6:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "1775:6:37"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1783:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1783:4:37",
                                  "type": "",
                                  "value": "0x7f"
                                }
                              ],
                              "functionName": {
                                "name": "and",
                                "nativeSrc": "1771:3:37",
                                "nodeType": "YulIdentifier",
                                "src": "1771:3:37"
                              },
                              "nativeSrc": "1771:17:37",
                              "nodeType": "YulFunctionCall",
                              "src": "1771:17:37"
                            },
                            "variableNames": [
                              {
                                "name": "length",
                                "nativeSrc": "1761:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1761:6:37"
                              }
                            ]
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "outOfPlaceEncoding",
                            "nativeSrc": "1739:18:37",
                            "nodeType": "YulIdentifier",
                            "src": "1739:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "1732:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1732:6:37"
                        },
                        "nativeSrc": "1732:26:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1732:26:37"
                      },
                      "nativeSrc": "1729:61:37",
                      "nodeType": "YulIf",
                      "src": "1729:61:37"
                    },
                    {
                      "body": {
                        "nativeSrc": "1849:111:37",
                        "nodeType": "YulBlock",
                        "src": "1849:111:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1870:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1870:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "arguments": [
                                    {
                                      "kind": "number",
                                      "nativeSrc": "1877:3:37",
                                      "nodeType": "YulLiteral",
                                      "src": "1877:3:37",
                                      "type": "",
                                      "value": "224"
                                    },
                                    {
                                      "kind": "number",
                                      "nativeSrc": "1882:10:37",
                                      "nodeType": "YulLiteral",
                                      "src": "1882:10:37",
                                      "type": "",
                                      "value": "0x4e487b71"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "shl",
                                    "nativeSrc": "1873:3:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "1873:3:37"
                                  },
                                  "nativeSrc": "1873:20:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "1873:20:37"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "1863:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1863:6:37"
                              },
                              "nativeSrc": "1863:31:37",
                              "nodeType": "YulFunctionCall",
                              "src": "1863:31:37"
                            },
                            "nativeSrc": "1863:31:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "1863:31:37"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1914:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1914:1:37",
                                  "type": "",
                                  "value": "4"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1917:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1917:4:37",
                                  "type": "",
                                  "value": "0x22"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "1907:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1907:6:37"
                              },
                              "nativeSrc": "1907:15:37",
                              "nodeType": "YulFunctionCall",
                              "src": "1907:15:37"
                            },
                            "nativeSrc": "1907:15:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "1907:15:37"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1942:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1942:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1945:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1945:4:37",
                                  "type": "",
                                  "value": "0x24"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1935:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1935:6:37"
                              },
                              "nativeSrc": "1935:15:37",
                              "nodeType": "YulFunctionCall",
                              "src": "1935:15:37"
                            },
                            "nativeSrc": "1935:15:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "1935:15:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "outOfPlaceEncoding",
                            "nativeSrc": "1805:18:37",
                            "nodeType": "YulIdentifier",
                            "src": "1805:18:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "length",
                                "nativeSrc": "1828:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1828:6:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1836:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1836:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "lt",
                              "nativeSrc": "1825:2:37",
                              "nodeType": "YulIdentifier",
                              "src": "1825:2:37"
                            },
                            "nativeSrc": "1825:14:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1825:14:37"
                          }
                        ],
                        "functionName": {
                          "name": "eq",
                          "nativeSrc": "1802:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "1802:2:37"
                        },
                        "nativeSrc": "1802:38:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1802:38:37"
                      },
                      "nativeSrc": "1799:161:37",
                      "nodeType": "YulIf",
                      "src": "1799:161:37"
                    }
                  ]
                },
                "name": "extract_byte_array_length",
                "nativeSrc": "1586:380:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "data",
                    "nativeSrc": "1621:4:37",
                    "nodeType": "YulTypedName",
                    "src": "1621:4:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "length",
                    "nativeSrc": "1630:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1630:6:37",
                    "type": ""
                  }
                ],
                "src": "1586:380:37"
              },
              {
                "body": {
                  "nativeSrc": "2027:65:37",
                  "nodeType": "YulBlock",
                  "src": "2027:65:37",
                  "statements": [
                    {
                      "expression": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "2044:1:37",
                            "nodeType": "YulLiteral",
                            "src": "2044:1:37",
                            "type": "",
                            "value": "0"
                          },
                          {
                            "name": "ptr",
                            "nativeSrc": "2047:3:37",
                            "nodeType": "YulIdentifier",
                            "src": "2047:3:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "2037:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "2037:6:37"
                        },
                        "nativeSrc": "2037:14:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2037:14:37"
                      },
                      "nativeSrc": "2037:14:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "2037:14:37"
                    },
                    {
                      "nativeSrc": "2060:26:37",
                      "nodeType": "YulAssignment",
                      "src": "2060:26:37",
                      "value": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "2078:1:37",
                            "nodeType": "YulLiteral",
                            "src": "2078:1:37",
                            "type": "",
                            "value": "0"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "2081:4:37",
                            "nodeType": "YulLiteral",
                            "src": "2081:4:37",
                            "type": "",
                            "value": "0x20"
                          }
                        ],
                        "functionName": {
                          "name": "keccak256",
                          "nativeSrc": "2068:9:37",
                          "nodeType": "YulIdentifier",
                          "src": "2068:9:37"
                        },
                        "nativeSrc": "2068:18:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2068:18:37"
                      },
                      "variableNames": [
                        {
                          "name": "data",
                          "nativeSrc": "2060:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "2060:4:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "array_dataslot_string_storage",
                "nativeSrc": "1971:121:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "ptr",
                    "nativeSrc": "2010:3:37",
                    "nodeType": "YulTypedName",
                    "src": "2010:3:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "data",
                    "nativeSrc": "2018:4:37",
                    "nodeType": "YulTypedName",
                    "src": "2018:4:37",
                    "type": ""
                  }
                ],
                "src": "1971:121:37"
              },
              {
                "body": {
                  "nativeSrc": "2178:437:37",
                  "nodeType": "YulBlock",
                  "src": "2178:437:37",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "2211:398:37",
                        "nodeType": "YulBlock",
                        "src": "2211:398:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "2232:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "2232:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "name": "array",
                                  "nativeSrc": "2235:5:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "2235:5:37"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "2225:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "2225:6:37"
                              },
                              "nativeSrc": "2225:16:37",
                              "nodeType": "YulFunctionCall",
                              "src": "2225:16:37"
                            },
                            "nativeSrc": "2225:16:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "2225:16:37"
                          },
                          {
                            "nativeSrc": "2254:30:37",
                            "nodeType": "YulVariableDeclaration",
                            "src": "2254:30:37",
                            "value": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "2276:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "2276:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "2279:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "2279:4:37",
                                  "type": "",
                                  "value": "0x20"
                                }
                              ],
                              "functionName": {
                                "name": "keccak256",
                                "nativeSrc": "2266:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "2266:9:37"
                              },
                              "nativeSrc": "2266:18:37",
                              "nodeType": "YulFunctionCall",
                              "src": "2266:18:37"
                            },
                            "variables": [
                              {
                                "name": "data",
                                "nativeSrc": "2258:4:37",
                                "nodeType": "YulTypedName",
                                "src": "2258:4:37",
                                "type": ""
                              }
                            ]
                          },
                          {
                            "nativeSrc": "2297:57:37",
                            "nodeType": "YulVariableDeclaration",
                            "src": "2297:57:37",
                            "value": {
                              "arguments": [
                                {
                                  "name": "data",
                                  "nativeSrc": "2320:4:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "2320:4:37"
                                },
                                {
                                  "arguments": [
                                    {
                                      "kind": "number",
                                      "nativeSrc": "2330:1:37",
                                      "nodeType": "YulLiteral",
                                      "src": "2330:1:37",
                                      "type": "",
                                      "value": "5"
                                    },
                                    {
                                      "arguments": [
                                        {
                                          "name": "startIndex",
                                          "nativeSrc": "2337:10:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "2337:10:37"
                                        },
                                        {
                                          "kind": "number",
                                          "nativeSrc": "2349:2:37",
                                          "nodeType": "YulLiteral",
                                          "src": "2349:2:37",
                                          "type": "",
                                          "value": "31"
                                        }
                                      ],
                                      "functionName": {
                                        "name": "add",
                                        "nativeSrc": "2333:3:37",
                                        "nodeType": "YulIdentifier",
                                        "src": "2333:3:37"
                                      },
                                      "nativeSrc": "2333:19:37",
                                      "nodeType": "YulFunctionCall",
                                      "src": "2333:19:37"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "shr",
                                    "nativeSrc": "2326:3:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "2326:3:37"
                                  },
                                  "nativeSrc": "2326:27:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "2326:27:37"
                                }
                              ],
                              "functionName": {
                                "name": "add",
                                "nativeSrc": "2316:3:37",
                                "nodeType": "YulIdentifier",
                                "src": "2316:3:37"
                              },
                              "nativeSrc": "2316:38:37",
                              "nodeType": "YulFunctionCall",
                              "src": "2316:38:37"
                            },
                            "variables": [
                              {
                                "name": "deleteStart",
                                "nativeSrc": "2301:11:37",
                                "nodeType": "YulTypedName",
                                "src": "2301:11:37",
                                "type": ""
                              }
                            ]
                          },
                          {
                            "body": {
                              "nativeSrc": "2391:23:37",
                              "nodeType": "YulBlock",
                              "src": "2391:23:37",
                              "statements": [
                                {
                                  "nativeSrc": "2393:19:37",
                                  "nodeType": "YulAssignment",
                                  "src": "2393:19:37",
                                  "value": {
                                    "name": "data",
                                    "nativeSrc": "2408:4:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "2408:4:37"
                                  },
                                  "variableNames": [
                                    {
                                      "name": "deleteStart",
                                      "nativeSrc": "2393:11:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "2393:11:37"
                                    }
                                  ]
                                }
                              ]
                            },
                            "condition": {
                              "arguments": [
                                {
                                  "name": "startIndex",
                                  "nativeSrc": "2373:10:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "2373:10:37"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "2385:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "2385:4:37",
                                  "type": "",
                                  "value": "0x20"
                                }
                              ],
                              "functionName": {
                                "name": "lt",
                                "nativeSrc": "2370:2:37",
                                "nodeType": "YulIdentifier",
                                "src": "2370:2:37"
                              },
                              "nativeSrc": "2370:20:37",
                              "nodeType": "YulFunctionCall",
                              "src": "2370:20:37"
                            },
                            "nativeSrc": "2367:47:37",
                            "nodeType": "YulIf",
                            "src": "2367:47:37"
                          },
                          {
                            "nativeSrc": "2427:41:37",
                            "nodeType": "YulVariableDeclaration",
                            "src": "2427:41:37",
                            "value": {
                              "arguments": [
                                {
                                  "name": "data",
                                  "nativeSrc": "2441:4:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "2441:4:37"
                                },
                                {
                                  "arguments": [
                                    {
                                      "kind": "number",
                                      "nativeSrc": "2451:1:37",
                                      "nodeType": "YulLiteral",
                                      "src": "2451:1:37",
                                      "type": "",
                                      "value": "5"
                                    },
                                    {
                                      "arguments": [
                                        {
                                          "name": "len",
                                          "nativeSrc": "2458:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "2458:3:37"
                                        },
                                        {
                                          "kind": "number",
                                          "nativeSrc": "2463:2:37",
                                          "nodeType": "YulLiteral",
                                          "src": "2463:2:37",
                                          "type": "",
                                          "value": "31"
                                        }
                                      ],
                                      "functionName": {
                                        "name": "add",
                                        "nativeSrc": "2454:3:37",
                                        "nodeType": "YulIdentifier",
                                        "src": "2454:3:37"
                                      },
                                      "nativeSrc": "2454:12:37",
                                      "nodeType": "YulFunctionCall",
                                      "src": "2454:12:37"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "shr",
                                    "nativeSrc": "2447:3:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "2447:3:37"
                                  },
                                  "nativeSrc": "2447:20:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "2447:20:37"
                                }
                              ],
                              "functionName": {
                                "name": "add",
                                "nativeSrc": "2437:3:37",
                                "nodeType": "YulIdentifier",
                                "src": "2437:3:37"
                              },
                              "nativeSrc": "2437:31:37",
                              "nodeType": "YulFunctionCall",
                              "src": "2437:31:37"
                            },
                            "variables": [
                              {
                                "name": "_1",
                                "nativeSrc": "2431:2:37",
                                "nodeType": "YulTypedName",
                                "src": "2431:2:37",
                                "type": ""
                              }
                            ]
                          },
                          {
                            "nativeSrc": "2481:24:37",
                            "nodeType": "YulVariableDeclaration",
                            "src": "2481:24:37",
                            "value": {
                              "name": "deleteStart",
                              "nativeSrc": "2494:11:37",
                              "nodeType": "YulIdentifier",
                              "src": "2494:11:37"
                            },
                            "variables": [
                              {
                                "name": "start",
                                "nativeSrc": "2485:5:37",
                                "nodeType": "YulTypedName",
                                "src": "2485:5:37",
                                "type": ""
                              }
                            ]
                          },
                          {
                            "body": {
                              "nativeSrc": "2579:20:37",
                              "nodeType": "YulBlock",
                              "src": "2579:20:37",
                              "statements": [
                                {
                                  "expression": {
                                    "arguments": [
                                      {
                                        "name": "start",
                                        "nativeSrc": "2588:5:37",
                                        "nodeType": "YulIdentifier",
                                        "src": "2588:5:37"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "2595:1:37",
                                        "nodeType": "YulLiteral",
                                        "src": "2595:1:37",
                                        "type": "",
                                        "value": "0"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "sstore",
                                      "nativeSrc": "2581:6:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "2581:6:37"
                                    },
                                    "nativeSrc": "2581:16:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "2581:16:37"
                                  },
                                  "nativeSrc": "2581:16:37",
                                  "nodeType": "YulExpressionStatement",
                                  "src": "2581:16:37"
                                }
                              ]
                            },
                            "condition": {
                              "arguments": [
                                {
                                  "name": "start",
                                  "nativeSrc": "2529:5:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "2529:5:37"
                                },
                                {
                                  "name": "_1",
                                  "nativeSrc": "2536:2:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "2536:2:37"
                                }
                              ],
                              "functionName": {
                                "name": "lt",
                                "nativeSrc": "2526:2:37",
                                "nodeType": "YulIdentifier",
                                "src": "2526:2:37"
                              },
                              "nativeSrc": "2526:13:37",
                              "nodeType": "YulFunctionCall",
                              "src": "2526:13:37"
                            },
                            "nativeSrc": "2518:81:37",
                            "nodeType": "YulForLoop",
                            "post": {
                              "nativeSrc": "2540:26:37",
                              "nodeType": "YulBlock",
                              "src": "2540:26:37",
                              "statements": [
                                {
                                  "nativeSrc": "2542:22:37",
                                  "nodeType": "YulAssignment",
                                  "src": "2542:22:37",
                                  "value": {
                                    "arguments": [
                                      {
                                        "name": "start",
                                        "nativeSrc": "2555:5:37",
                                        "nodeType": "YulIdentifier",
                                        "src": "2555:5:37"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "2562:1:37",
                                        "nodeType": "YulLiteral",
                                        "src": "2562:1:37",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "add",
                                      "nativeSrc": "2551:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "2551:3:37"
                                    },
                                    "nativeSrc": "2551:13:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "2551:13:37"
                                  },
                                  "variableNames": [
                                    {
                                      "name": "start",
                                      "nativeSrc": "2542:5:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "2542:5:37"
                                    }
                                  ]
                                }
                              ]
                            },
                            "pre": {
                              "nativeSrc": "2522:3:37",
                              "nodeType": "YulBlock",
                              "src": "2522:3:37",
                              "statements": []
                            },
                            "src": "2518:81:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "len",
                            "nativeSrc": "2194:3:37",
                            "nodeType": "YulIdentifier",
                            "src": "2194:3:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "2199:2:37",
                            "nodeType": "YulLiteral",
                            "src": "2199:2:37",
                            "type": "",
                            "value": "31"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "2191:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "2191:2:37"
                        },
                        "nativeSrc": "2191:11:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2191:11:37"
                      },
                      "nativeSrc": "2188:421:37",
                      "nodeType": "YulIf",
                      "src": "2188:421:37"
                    }
                  ]
                },
                "name": "clean_up_bytearray_end_slots_string_storage",
                "nativeSrc": "2097:518:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "array",
                    "nativeSrc": "2150:5:37",
                    "nodeType": "YulTypedName",
                    "src": "2150:5:37",
                    "type": ""
                  },
                  {
                    "name": "len",
                    "nativeSrc": "2157:3:37",
                    "nodeType": "YulTypedName",
                    "src": "2157:3:37",
                    "type": ""
                  },
                  {
                    "name": "startIndex",
                    "nativeSrc": "2162:10:37",
                    "nodeType": "YulTypedName",
                    "src": "2162:10:37",
                    "type": ""
                  }
                ],
                "src": "2097:518:37"
              },
              {
                "body": {
                  "nativeSrc": "2705:81:37",
                  "nodeType": "YulBlock",
                  "src": "2705:81:37",
                  "statements": [
                    {
                      "nativeSrc": "2715:65:37",
                      "nodeType": "YulAssignment",
                      "src": "2715:65:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "data",
                                "nativeSrc": "2730:4:37",
                                "nodeType": "YulIdentifier",
                                "src": "2730:4:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "arguments": [
                                          {
                                            "kind": "number",
                                            "nativeSrc": "2748:1:37",
                                            "nodeType": "YulLiteral",
                                            "src": "2748:1:37",
                                            "type": "",
                                            "value": "3"
                                          },
                                          {
                                            "name": "len",
                                            "nativeSrc": "2751:3:37",
                                            "nodeType": "YulIdentifier",
                                            "src": "2751:3:37"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "shl",
                                          "nativeSrc": "2744:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "2744:3:37"
                                        },
                                        "nativeSrc": "2744:11:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "2744:11:37"
                                      },
                                      {
                                        "arguments": [
                                          {
                                            "kind": "number",
                                            "nativeSrc": "2761:1:37",
                                            "nodeType": "YulLiteral",
                                            "src": "2761:1:37",
                                            "type": "",
                                            "value": "0"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "not",
                                          "nativeSrc": "2757:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "2757:3:37"
                                        },
                                        "nativeSrc": "2757:6:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "2757:6:37"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shr",
                                      "nativeSrc": "2740:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "2740:3:37"
                                    },
                                    "nativeSrc": "2740:24:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "2740:24:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "not",
                                  "nativeSrc": "2736:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "2736:3:37"
                                },
                                "nativeSrc": "2736:29:37",
                                "nodeType": "YulFunctionCall",
                                "src": "2736:29:37"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "2726:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "2726:3:37"
                            },
                            "nativeSrc": "2726:40:37",
                            "nodeType": "YulFunctionCall",
                            "src": "2726:40:37"
                          },
                          {
                            "arguments": [
                              {
                                "kind": "number",
                                "nativeSrc": "2772:1:37",
                                "nodeType": "YulLiteral",
                                "src": "2772:1:37",
                                "type": "",
                                "value": "1"
                              },
                              {
                                "name": "len",
                                "nativeSrc": "2775:3:37",
                                "nodeType": "YulIdentifier",
                                "src": "2775:3:37"
                              }
                            ],
                            "functionName": {
                              "name": "shl",
                              "nativeSrc": "2768:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "2768:3:37"
                            },
                            "nativeSrc": "2768:11:37",
                            "nodeType": "YulFunctionCall",
                            "src": "2768:11:37"
                          }
                        ],
                        "functionName": {
                          "name": "or",
                          "nativeSrc": "2723:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "2723:2:37"
                        },
                        "nativeSrc": "2723:57:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2723:57:37"
                      },
                      "variableNames": [
                        {
                          "name": "used",
                          "nativeSrc": "2715:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "2715:4:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "extract_used_part_and_set_length_of_short_byte_array",
                "nativeSrc": "2620:166:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "data",
                    "nativeSrc": "2682:4:37",
                    "nodeType": "YulTypedName",
                    "src": "2682:4:37",
                    "type": ""
                  },
                  {
                    "name": "len",
                    "nativeSrc": "2688:3:37",
                    "nodeType": "YulTypedName",
                    "src": "2688:3:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "used",
                    "nativeSrc": "2696:4:37",
                    "nodeType": "YulTypedName",
                    "src": "2696:4:37",
                    "type": ""
                  }
                ],
                "src": "2620:166:37"
              },
              {
                "body": {
                  "nativeSrc": "2887:1203:37",
                  "nodeType": "YulBlock",
                  "src": "2887:1203:37",
                  "statements": [
                    {
                      "nativeSrc": "2897:24:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "2897:24:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "src",
                            "nativeSrc": "2917:3:37",
                            "nodeType": "YulIdentifier",
                            "src": "2917:3:37"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "2911:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "2911:5:37"
                        },
                        "nativeSrc": "2911:10:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2911:10:37"
                      },
                      "variables": [
                        {
                          "name": "newLen",
                          "nativeSrc": "2901:6:37",
                          "nodeType": "YulTypedName",
                          "src": "2901:6:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "2964:22:37",
                        "nodeType": "YulBlock",
                        "src": "2964:22:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [],
                              "functionName": {
                                "name": "panic_error_0x41",
                                "nativeSrc": "2966:16:37",
                                "nodeType": "YulIdentifier",
                                "src": "2966:16:37"
                              },
                              "nativeSrc": "2966:18:37",
                              "nodeType": "YulFunctionCall",
                              "src": "2966:18:37"
                            },
                            "nativeSrc": "2966:18:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "2966:18:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "newLen",
                            "nativeSrc": "2936:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "2936:6:37"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "kind": "number",
                                    "nativeSrc": "2952:2:37",
                                    "nodeType": "YulLiteral",
                                    "src": "2952:2:37",
                                    "type": "",
                                    "value": "64"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "2956:1:37",
                                    "nodeType": "YulLiteral",
                                    "src": "2956:1:37",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "shl",
                                  "nativeSrc": "2948:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "2948:3:37"
                                },
                                "nativeSrc": "2948:10:37",
                                "nodeType": "YulFunctionCall",
                                "src": "2948:10:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2960:1:37",
                                "nodeType": "YulLiteral",
                                "src": "2960:1:37",
                                "type": "",
                                "value": "1"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "2944:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "2944:3:37"
                            },
                            "nativeSrc": "2944:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "2944:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "2933:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "2933:2:37"
                        },
                        "nativeSrc": "2933:30:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2933:30:37"
                      },
                      "nativeSrc": "2930:56:37",
                      "nodeType": "YulIf",
                      "src": "2930:56:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "slot",
                            "nativeSrc": "3039:4:37",
                            "nodeType": "YulIdentifier",
                            "src": "3039:4:37"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "name": "slot",
                                    "nativeSrc": "3077:4:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "3077:4:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "sload",
                                  "nativeSrc": "3071:5:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "3071:5:37"
                                },
                                "nativeSrc": "3071:11:37",
                                "nodeType": "YulFunctionCall",
                                "src": "3071:11:37"
                              }
                            ],
                            "functionName": {
                              "name": "extract_byte_array_length",
                              "nativeSrc": "3045:25:37",
                              "nodeType": "YulIdentifier",
                              "src": "3045:25:37"
                            },
                            "nativeSrc": "3045:38:37",
                            "nodeType": "YulFunctionCall",
                            "src": "3045:38:37"
                          },
                          {
                            "name": "newLen",
                            "nativeSrc": "3085:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "3085:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "clean_up_bytearray_end_slots_string_storage",
                          "nativeSrc": "2995:43:37",
                          "nodeType": "YulIdentifier",
                          "src": "2995:43:37"
                        },
                        "nativeSrc": "2995:97:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2995:97:37"
                      },
                      "nativeSrc": "2995:97:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "2995:97:37"
                    },
                    {
                      "nativeSrc": "3101:18:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "3101:18:37",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "3118:1:37",
                        "nodeType": "YulLiteral",
                        "src": "3118:1:37",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "srcOffset",
                          "nativeSrc": "3105:9:37",
                          "nodeType": "YulTypedName",
                          "src": "3105:9:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "3128:17:37",
                      "nodeType": "YulAssignment",
                      "src": "3128:17:37",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "3141:4:37",
                        "nodeType": "YulLiteral",
                        "src": "3141:4:37",
                        "type": "",
                        "value": "0x20"
                      },
                      "variableNames": [
                        {
                          "name": "srcOffset",
                          "nativeSrc": "3128:9:37",
                          "nodeType": "YulIdentifier",
                          "src": "3128:9:37"
                        }
                      ]
                    },
                    {
                      "cases": [
                        {
                          "body": {
                            "nativeSrc": "3191:642:37",
                            "nodeType": "YulBlock",
                            "src": "3191:642:37",
                            "statements": [
                              {
                                "nativeSrc": "3205:35:37",
                                "nodeType": "YulVariableDeclaration",
                                "src": "3205:35:37",
                                "value": {
                                  "arguments": [
                                    {
                                      "name": "newLen",
                                      "nativeSrc": "3224:6:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "3224:6:37"
                                    },
                                    {
                                      "arguments": [
                                        {
                                          "kind": "number",
                                          "nativeSrc": "3236:2:37",
                                          "nodeType": "YulLiteral",
                                          "src": "3236:2:37",
                                          "type": "",
                                          "value": "31"
                                        }
                                      ],
                                      "functionName": {
                                        "name": "not",
                                        "nativeSrc": "3232:3:37",
                                        "nodeType": "YulIdentifier",
                                        "src": "3232:3:37"
                                      },
                                      "nativeSrc": "3232:7:37",
                                      "nodeType": "YulFunctionCall",
                                      "src": "3232:7:37"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "and",
                                    "nativeSrc": "3220:3:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "3220:3:37"
                                  },
                                  "nativeSrc": "3220:20:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "3220:20:37"
                                },
                                "variables": [
                                  {
                                    "name": "loopEnd",
                                    "nativeSrc": "3209:7:37",
                                    "nodeType": "YulTypedName",
                                    "src": "3209:7:37",
                                    "type": ""
                                  }
                                ]
                              },
                              {
                                "nativeSrc": "3253:49:37",
                                "nodeType": "YulVariableDeclaration",
                                "src": "3253:49:37",
                                "value": {
                                  "arguments": [
                                    {
                                      "name": "slot",
                                      "nativeSrc": "3297:4:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "3297:4:37"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "array_dataslot_string_storage",
                                    "nativeSrc": "3267:29:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "3267:29:37"
                                  },
                                  "nativeSrc": "3267:35:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "3267:35:37"
                                },
                                "variables": [
                                  {
                                    "name": "dstPtr",
                                    "nativeSrc": "3257:6:37",
                                    "nodeType": "YulTypedName",
                                    "src": "3257:6:37",
                                    "type": ""
                                  }
                                ]
                              },
                              {
                                "nativeSrc": "3315:10:37",
                                "nodeType": "YulVariableDeclaration",
                                "src": "3315:10:37",
                                "value": {
                                  "kind": "number",
                                  "nativeSrc": "3324:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "3324:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                "variables": [
                                  {
                                    "name": "i",
                                    "nativeSrc": "3319:1:37",
                                    "nodeType": "YulTypedName",
                                    "src": "3319:1:37",
                                    "type": ""
                                  }
                                ]
                              },
                              {
                                "body": {
                                  "nativeSrc": "3395:165:37",
                                  "nodeType": "YulBlock",
                                  "src": "3395:165:37",
                                  "statements": [
                                    {
                                      "expression": {
                                        "arguments": [
                                          {
                                            "name": "dstPtr",
                                            "nativeSrc": "3420:6:37",
                                            "nodeType": "YulIdentifier",
                                            "src": "3420:6:37"
                                          },
                                          {
                                            "arguments": [
                                              {
                                                "arguments": [
                                                  {
                                                    "name": "src",
                                                    "nativeSrc": "3438:3:37",
                                                    "nodeType": "YulIdentifier",
                                                    "src": "3438:3:37"
                                                  },
                                                  {
                                                    "name": "srcOffset",
                                                    "nativeSrc": "3443:9:37",
                                                    "nodeType": "YulIdentifier",
                                                    "src": "3443:9:37"
                                                  }
                                                ],
                                                "functionName": {
                                                  "name": "add",
                                                  "nativeSrc": "3434:3:37",
                                                  "nodeType": "YulIdentifier",
                                                  "src": "3434:3:37"
                                                },
                                                "nativeSrc": "3434:19:37",
                                                "nodeType": "YulFunctionCall",
                                                "src": "3434:19:37"
                                              }
                                            ],
                                            "functionName": {
                                              "name": "mload",
                                              "nativeSrc": "3428:5:37",
                                              "nodeType": "YulIdentifier",
                                              "src": "3428:5:37"
                                            },
                                            "nativeSrc": "3428:26:37",
                                            "nodeType": "YulFunctionCall",
                                            "src": "3428:26:37"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "sstore",
                                          "nativeSrc": "3413:6:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "3413:6:37"
                                        },
                                        "nativeSrc": "3413:42:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "3413:42:37"
                                      },
                                      "nativeSrc": "3413:42:37",
                                      "nodeType": "YulExpressionStatement",
                                      "src": "3413:42:37"
                                    },
                                    {
                                      "nativeSrc": "3472:24:37",
                                      "nodeType": "YulAssignment",
                                      "src": "3472:24:37",
                                      "value": {
                                        "arguments": [
                                          {
                                            "name": "dstPtr",
                                            "nativeSrc": "3486:6:37",
                                            "nodeType": "YulIdentifier",
                                            "src": "3486:6:37"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "3494:1:37",
                                            "nodeType": "YulLiteral",
                                            "src": "3494:1:37",
                                            "type": "",
                                            "value": "1"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "add",
                                          "nativeSrc": "3482:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "3482:3:37"
                                        },
                                        "nativeSrc": "3482:14:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "3482:14:37"
                                      },
                                      "variableNames": [
                                        {
                                          "name": "dstPtr",
                                          "nativeSrc": "3472:6:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "3472:6:37"
                                        }
                                      ]
                                    },
                                    {
                                      "nativeSrc": "3513:33:37",
                                      "nodeType": "YulAssignment",
                                      "src": "3513:33:37",
                                      "value": {
                                        "arguments": [
                                          {
                                            "name": "srcOffset",
                                            "nativeSrc": "3530:9:37",
                                            "nodeType": "YulIdentifier",
                                            "src": "3530:9:37"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "3541:4:37",
                                            "nodeType": "YulLiteral",
                                            "src": "3541:4:37",
                                            "type": "",
                                            "value": "0x20"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "add",
                                          "nativeSrc": "3526:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "3526:3:37"
                                        },
                                        "nativeSrc": "3526:20:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "3526:20:37"
                                      },
                                      "variableNames": [
                                        {
                                          "name": "srcOffset",
                                          "nativeSrc": "3513:9:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "3513:9:37"
                                        }
                                      ]
                                    }
                                  ]
                                },
                                "condition": {
                                  "arguments": [
                                    {
                                      "name": "i",
                                      "nativeSrc": "3349:1:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "3349:1:37"
                                    },
                                    {
                                      "name": "loopEnd",
                                      "nativeSrc": "3352:7:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "3352:7:37"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "lt",
                                    "nativeSrc": "3346:2:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "3346:2:37"
                                  },
                                  "nativeSrc": "3346:14:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "3346:14:37"
                                },
                                "nativeSrc": "3338:222:37",
                                "nodeType": "YulForLoop",
                                "post": {
                                  "nativeSrc": "3361:21:37",
                                  "nodeType": "YulBlock",
                                  "src": "3361:21:37",
                                  "statements": [
                                    {
                                      "nativeSrc": "3363:17:37",
                                      "nodeType": "YulAssignment",
                                      "src": "3363:17:37",
                                      "value": {
                                        "arguments": [
                                          {
                                            "name": "i",
                                            "nativeSrc": "3372:1:37",
                                            "nodeType": "YulIdentifier",
                                            "src": "3372:1:37"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "3375:4:37",
                                            "nodeType": "YulLiteral",
                                            "src": "3375:4:37",
                                            "type": "",
                                            "value": "0x20"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "add",
                                          "nativeSrc": "3368:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "3368:3:37"
                                        },
                                        "nativeSrc": "3368:12:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "3368:12:37"
                                      },
                                      "variableNames": [
                                        {
                                          "name": "i",
                                          "nativeSrc": "3363:1:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "3363:1:37"
                                        }
                                      ]
                                    }
                                  ]
                                },
                                "pre": {
                                  "nativeSrc": "3342:3:37",
                                  "nodeType": "YulBlock",
                                  "src": "3342:3:37",
                                  "statements": []
                                },
                                "src": "3338:222:37"
                              },
                              {
                                "body": {
                                  "nativeSrc": "3608:166:37",
                                  "nodeType": "YulBlock",
                                  "src": "3608:166:37",
                                  "statements": [
                                    {
                                      "nativeSrc": "3626:43:37",
                                      "nodeType": "YulVariableDeclaration",
                                      "src": "3626:43:37",
                                      "value": {
                                        "arguments": [
                                          {
                                            "arguments": [
                                              {
                                                "name": "src",
                                                "nativeSrc": "3653:3:37",
                                                "nodeType": "YulIdentifier",
                                                "src": "3653:3:37"
                                              },
                                              {
                                                "name": "srcOffset",
                                                "nativeSrc": "3658:9:37",
                                                "nodeType": "YulIdentifier",
                                                "src": "3658:9:37"
                                              }
                                            ],
                                            "functionName": {
                                              "name": "add",
                                              "nativeSrc": "3649:3:37",
                                              "nodeType": "YulIdentifier",
                                              "src": "3649:3:37"
                                            },
                                            "nativeSrc": "3649:19:37",
                                            "nodeType": "YulFunctionCall",
                                            "src": "3649:19:37"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "mload",
                                          "nativeSrc": "3643:5:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "3643:5:37"
                                        },
                                        "nativeSrc": "3643:26:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "3643:26:37"
                                      },
                                      "variables": [
                                        {
                                          "name": "lastValue",
                                          "nativeSrc": "3630:9:37",
                                          "nodeType": "YulTypedName",
                                          "src": "3630:9:37",
                                          "type": ""
                                        }
                                      ]
                                    },
                                    {
                                      "expression": {
                                        "arguments": [
                                          {
                                            "name": "dstPtr",
                                            "nativeSrc": "3693:6:37",
                                            "nodeType": "YulIdentifier",
                                            "src": "3693:6:37"
                                          },
                                          {
                                            "arguments": [
                                              {
                                                "name": "lastValue",
                                                "nativeSrc": "3705:9:37",
                                                "nodeType": "YulIdentifier",
                                                "src": "3705:9:37"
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
                                                                "kind": "number",
                                                                "nativeSrc": "3732:1:37",
                                                                "nodeType": "YulLiteral",
                                                                "src": "3732:1:37",
                                                                "type": "",
                                                                "value": "3"
                                                              },
                                                              {
                                                                "name": "newLen",
                                                                "nativeSrc": "3735:6:37",
                                                                "nodeType": "YulIdentifier",
                                                                "src": "3735:6:37"
                                                              }
                                                            ],
                                                            "functionName": {
                                                              "name": "shl",
                                                              "nativeSrc": "3728:3:37",
                                                              "nodeType": "YulIdentifier",
                                                              "src": "3728:3:37"
                                                            },
                                                            "nativeSrc": "3728:14:37",
                                                            "nodeType": "YulFunctionCall",
                                                            "src": "3728:14:37"
                                                          },
                                                          {
                                                            "kind": "number",
                                                            "nativeSrc": "3744:3:37",
                                                            "nodeType": "YulLiteral",
                                                            "src": "3744:3:37",
                                                            "type": "",
                                                            "value": "248"
                                                          }
                                                        ],
                                                        "functionName": {
                                                          "name": "and",
                                                          "nativeSrc": "3724:3:37",
                                                          "nodeType": "YulIdentifier",
                                                          "src": "3724:3:37"
                                                        },
                                                        "nativeSrc": "3724:24:37",
                                                        "nodeType": "YulFunctionCall",
                                                        "src": "3724:24:37"
                                                      },
                                                      {
                                                        "arguments": [
                                                          {
                                                            "kind": "number",
                                                            "nativeSrc": "3754:1:37",
                                                            "nodeType": "YulLiteral",
                                                            "src": "3754:1:37",
                                                            "type": "",
                                                            "value": "0"
                                                          }
                                                        ],
                                                        "functionName": {
                                                          "name": "not",
                                                          "nativeSrc": "3750:3:37",
                                                          "nodeType": "YulIdentifier",
                                                          "src": "3750:3:37"
                                                        },
                                                        "nativeSrc": "3750:6:37",
                                                        "nodeType": "YulFunctionCall",
                                                        "src": "3750:6:37"
                                                      }
                                                    ],
                                                    "functionName": {
                                                      "name": "shr",
                                                      "nativeSrc": "3720:3:37",
                                                      "nodeType": "YulIdentifier",
                                                      "src": "3720:3:37"
                                                    },
                                                    "nativeSrc": "3720:37:37",
                                                    "nodeType": "YulFunctionCall",
                                                    "src": "3720:37:37"
                                                  }
                                                ],
                                                "functionName": {
                                                  "name": "not",
                                                  "nativeSrc": "3716:3:37",
                                                  "nodeType": "YulIdentifier",
                                                  "src": "3716:3:37"
                                                },
                                                "nativeSrc": "3716:42:37",
                                                "nodeType": "YulFunctionCall",
                                                "src": "3716:42:37"
                                              }
                                            ],
                                            "functionName": {
                                              "name": "and",
                                              "nativeSrc": "3701:3:37",
                                              "nodeType": "YulIdentifier",
                                              "src": "3701:3:37"
                                            },
                                            "nativeSrc": "3701:58:37",
                                            "nodeType": "YulFunctionCall",
                                            "src": "3701:58:37"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "sstore",
                                          "nativeSrc": "3686:6:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "3686:6:37"
                                        },
                                        "nativeSrc": "3686:74:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "3686:74:37"
                                      },
                                      "nativeSrc": "3686:74:37",
                                      "nodeType": "YulExpressionStatement",
                                      "src": "3686:74:37"
                                    }
                                  ]
                                },
                                "condition": {
                                  "arguments": [
                                    {
                                      "name": "loopEnd",
                                      "nativeSrc": "3579:7:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "3579:7:37"
                                    },
                                    {
                                      "name": "newLen",
                                      "nativeSrc": "3588:6:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "3588:6:37"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "lt",
                                    "nativeSrc": "3576:2:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "3576:2:37"
                                  },
                                  "nativeSrc": "3576:19:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "3576:19:37"
                                },
                                "nativeSrc": "3573:201:37",
                                "nodeType": "YulIf",
                                "src": "3573:201:37"
                              },
                              {
                                "expression": {
                                  "arguments": [
                                    {
                                      "name": "slot",
                                      "nativeSrc": "3794:4:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "3794:4:37"
                                    },
                                    {
                                      "arguments": [
                                        {
                                          "arguments": [
                                            {
                                              "kind": "number",
                                              "nativeSrc": "3808:1:37",
                                              "nodeType": "YulLiteral",
                                              "src": "3808:1:37",
                                              "type": "",
                                              "value": "1"
                                            },
                                            {
                                              "name": "newLen",
                                              "nativeSrc": "3811:6:37",
                                              "nodeType": "YulIdentifier",
                                              "src": "3811:6:37"
                                            }
                                          ],
                                          "functionName": {
                                            "name": "shl",
                                            "nativeSrc": "3804:3:37",
                                            "nodeType": "YulIdentifier",
                                            "src": "3804:3:37"
                                          },
                                          "nativeSrc": "3804:14:37",
                                          "nodeType": "YulFunctionCall",
                                          "src": "3804:14:37"
                                        },
                                        {
                                          "kind": "number",
                                          "nativeSrc": "3820:1:37",
                                          "nodeType": "YulLiteral",
                                          "src": "3820:1:37",
                                          "type": "",
                                          "value": "1"
                                        }
                                      ],
                                      "functionName": {
                                        "name": "add",
                                        "nativeSrc": "3800:3:37",
                                        "nodeType": "YulIdentifier",
                                        "src": "3800:3:37"
                                      },
                                      "nativeSrc": "3800:22:37",
                                      "nodeType": "YulFunctionCall",
                                      "src": "3800:22:37"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "sstore",
                                    "nativeSrc": "3787:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "3787:6:37"
                                  },
                                  "nativeSrc": "3787:36:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "3787:36:37"
                                },
                                "nativeSrc": "3787:36:37",
                                "nodeType": "YulExpressionStatement",
                                "src": "3787:36:37"
                              }
                            ]
                          },
                          "nativeSrc": "3184:649:37",
                          "nodeType": "YulCase",
                          "src": "3184:649:37",
                          "value": {
                            "kind": "number",
                            "nativeSrc": "3189:1:37",
                            "nodeType": "YulLiteral",
                            "src": "3189:1:37",
                            "type": "",
                            "value": "1"
                          }
                        },
                        {
                          "body": {
                            "nativeSrc": "3850:234:37",
                            "nodeType": "YulBlock",
                            "src": "3850:234:37",
                            "statements": [
                              {
                                "nativeSrc": "3864:14:37",
                                "nodeType": "YulVariableDeclaration",
                                "src": "3864:14:37",
                                "value": {
                                  "kind": "number",
                                  "nativeSrc": "3877:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "3877:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                "variables": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "3868:5:37",
                                    "nodeType": "YulTypedName",
                                    "src": "3868:5:37",
                                    "type": ""
                                  }
                                ]
                              },
                              {
                                "body": {
                                  "nativeSrc": "3913:67:37",
                                  "nodeType": "YulBlock",
                                  "src": "3913:67:37",
                                  "statements": [
                                    {
                                      "nativeSrc": "3931:35:37",
                                      "nodeType": "YulAssignment",
                                      "src": "3931:35:37",
                                      "value": {
                                        "arguments": [
                                          {
                                            "arguments": [
                                              {
                                                "name": "src",
                                                "nativeSrc": "3950:3:37",
                                                "nodeType": "YulIdentifier",
                                                "src": "3950:3:37"
                                              },
                                              {
                                                "name": "srcOffset",
                                                "nativeSrc": "3955:9:37",
                                                "nodeType": "YulIdentifier",
                                                "src": "3955:9:37"
                                              }
                                            ],
                                            "functionName": {
                                              "name": "add",
                                              "nativeSrc": "3946:3:37",
                                              "nodeType": "YulIdentifier",
                                              "src": "3946:3:37"
                                            },
                                            "nativeSrc": "3946:19:37",
                                            "nodeType": "YulFunctionCall",
                                            "src": "3946:19:37"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "mload",
                                          "nativeSrc": "3940:5:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "3940:5:37"
                                        },
                                        "nativeSrc": "3940:26:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "3940:26:37"
                                      },
                                      "variableNames": [
                                        {
                                          "name": "value",
                                          "nativeSrc": "3931:5:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "3931:5:37"
                                        }
                                      ]
                                    }
                                  ]
                                },
                                "condition": {
                                  "name": "newLen",
                                  "nativeSrc": "3894:6:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "3894:6:37"
                                },
                                "nativeSrc": "3891:89:37",
                                "nodeType": "YulIf",
                                "src": "3891:89:37"
                              },
                              {
                                "expression": {
                                  "arguments": [
                                    {
                                      "name": "slot",
                                      "nativeSrc": "4000:4:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "4000:4:37"
                                    },
                                    {
                                      "arguments": [
                                        {
                                          "name": "value",
                                          "nativeSrc": "4059:5:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "4059:5:37"
                                        },
                                        {
                                          "name": "newLen",
                                          "nativeSrc": "4066:6:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "4066:6:37"
                                        }
                                      ],
                                      "functionName": {
                                        "name": "extract_used_part_and_set_length_of_short_byte_array",
                                        "nativeSrc": "4006:52:37",
                                        "nodeType": "YulIdentifier",
                                        "src": "4006:52:37"
                                      },
                                      "nativeSrc": "4006:67:37",
                                      "nodeType": "YulFunctionCall",
                                      "src": "4006:67:37"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "sstore",
                                    "nativeSrc": "3993:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "3993:6:37"
                                  },
                                  "nativeSrc": "3993:81:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "3993:81:37"
                                },
                                "nativeSrc": "3993:81:37",
                                "nodeType": "YulExpressionStatement",
                                "src": "3993:81:37"
                              }
                            ]
                          },
                          "nativeSrc": "3842:242:37",
                          "nodeType": "YulCase",
                          "src": "3842:242:37",
                          "value": "default"
                        }
                      ],
                      "expression": {
                        "arguments": [
                          {
                            "name": "newLen",
                            "nativeSrc": "3164:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "3164:6:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "3172:2:37",
                            "nodeType": "YulLiteral",
                            "src": "3172:2:37",
                            "type": "",
                            "value": "31"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "3161:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "3161:2:37"
                        },
                        "nativeSrc": "3161:14:37",
                        "nodeType": "YulFunctionCall",
                        "src": "3161:14:37"
                      },
                      "nativeSrc": "3154:930:37",
                      "nodeType": "YulSwitch",
                      "src": "3154:930:37"
                    }
                  ]
                },
                "name": "copy_byte_array_to_storage_from_t_string_memory_ptr_to_t_string_storage",
                "nativeSrc": "2791:1299:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "slot",
                    "nativeSrc": "2872:4:37",
                    "nodeType": "YulTypedName",
                    "src": "2872:4:37",
                    "type": ""
                  },
                  {
                    "name": "src",
                    "nativeSrc": "2878:3:37",
                    "nodeType": "YulTypedName",
                    "src": "2878:3:37",
                    "type": ""
                  }
                ],
                "src": "2791:1299:37"
              }
            ]
          },
          "contents": "{\n    { }\n    function panic_error_0x41()\n    {\n        mstore(0, shl(224, 0x4e487b71))\n        mstore(4, 0x41)\n        revert(0, 0x24)\n    }\n    function abi_decode_string_fromMemory(offset, end) -> array\n    {\n        if iszero(slt(add(offset, 0x1f), end)) { revert(0, 0) }\n        let length := mload(offset)\n        if gt(length, sub(shl(64, 1), 1)) { panic_error_0x41() }\n        let memPtr := mload(64)\n        let newFreePtr := add(memPtr, and(add(and(add(length, 0x1f), not(31)), 63), not(31)))\n        if or(gt(newFreePtr, sub(shl(64, 1), 1)), lt(newFreePtr, memPtr)) { panic_error_0x41() }\n        mstore(64, newFreePtr)\n        mstore(memPtr, length)\n        if gt(add(add(offset, length), 0x20), end) { revert(0, 0) }\n        mcopy(add(memPtr, 0x20), add(offset, 0x20), length)\n        mstore(add(add(memPtr, length), 0x20), 0)\n        array := memPtr\n    }\n    function abi_decode_tuple_t_string_memory_ptrt_string_memory_ptrt_uint8_fromMemory(headStart, dataEnd) -> value0, value1, value2\n    {\n        if slt(sub(dataEnd, headStart), 96) { revert(0, 0) }\n        let offset := mload(headStart)\n        if gt(offset, sub(shl(64, 1), 1)) { revert(0, 0) }\n        value0 := abi_decode_string_fromMemory(add(headStart, offset), dataEnd)\n        let offset_1 := mload(add(headStart, 32))\n        if gt(offset_1, sub(shl(64, 1), 1)) { revert(0, 0) }\n        value1 := abi_decode_string_fromMemory(add(headStart, offset_1), dataEnd)\n        let value := mload(add(headStart, 64))\n        if iszero(eq(value, and(value, 0xff))) { revert(0, 0) }\n        value2 := value\n    }\n    function extract_byte_array_length(data) -> length\n    {\n        length := shr(1, data)\n        let outOfPlaceEncoding := and(data, 1)\n        if iszero(outOfPlaceEncoding) { length := and(length, 0x7f) }\n        if eq(outOfPlaceEncoding, lt(length, 32))\n        {\n            mstore(0, shl(224, 0x4e487b71))\n            mstore(4, 0x22)\n            revert(0, 0x24)\n        }\n    }\n    function array_dataslot_string_storage(ptr) -> data\n    {\n        mstore(0, ptr)\n        data := keccak256(0, 0x20)\n    }\n    function clean_up_bytearray_end_slots_string_storage(array, len, startIndex)\n    {\n        if gt(len, 31)\n        {\n            mstore(0, array)\n            let data := keccak256(0, 0x20)\n            let deleteStart := add(data, shr(5, add(startIndex, 31)))\n            if lt(startIndex, 0x20) { deleteStart := data }\n            let _1 := add(data, shr(5, add(len, 31)))\n            let start := deleteStart\n            for { } lt(start, _1) { start := add(start, 1) }\n            { sstore(start, 0) }\n        }\n    }\n    function extract_used_part_and_set_length_of_short_byte_array(data, len) -> used\n    {\n        used := or(and(data, not(shr(shl(3, len), not(0)))), shl(1, len))\n    }\n    function copy_byte_array_to_storage_from_t_string_memory_ptr_to_t_string_storage(slot, src)\n    {\n        let newLen := mload(src)\n        if gt(newLen, sub(shl(64, 1), 1)) { panic_error_0x41() }\n        clean_up_bytearray_end_slots_string_storage(slot, extract_byte_array_length(sload(slot)), newLen)\n        let srcOffset := 0\n        srcOffset := 0x20\n        switch gt(newLen, 31)\n        case 1 {\n            let loopEnd := and(newLen, not(31))\n            let dstPtr := array_dataslot_string_storage(slot)\n            let i := 0\n            for { } lt(i, loopEnd) { i := add(i, 0x20) }\n            {\n                sstore(dstPtr, mload(add(src, srcOffset)))\n                dstPtr := add(dstPtr, 1)\n                srcOffset := add(srcOffset, 0x20)\n            }\n            if lt(loopEnd, newLen)\n            {\n                let lastValue := mload(add(src, srcOffset))\n                sstore(dstPtr, and(lastValue, not(shr(and(shl(3, newLen), 248), not(0)))))\n            }\n            sstore(slot, add(shl(1, newLen), 1))\n        }\n        default {\n            let value := 0\n            if newLen\n            {\n                value := mload(add(src, srcOffset))\n            }\n            sstore(slot, extract_used_part_and_set_length_of_short_byte_array(value, newLen))\n        }\n    }\n}",
          "id": 37,
          "language": "Yul",
          "name": "#utility.yul"
        }
      ],
      "linkReferences": {},
      "object": "60a060405234801561000f575f5ffd5b50604051610a32380380610a3283398101604081905261002e916100f7565b8282600361003c83826101f8565b50600461004982826101f8565b50505060ff16608052506102b29050565b634e487b7160e01b5f52604160045260245ffd5b5f82601f83011261007d575f5ffd5b81516001600160401b038111156100965761009661005a565b604051601f8201601f19908116603f011681016001600160401b03811182821017156100c4576100c461005a565b6040528181528382016020018510156100db575f5ffd5b8160208501602083015e5f918101602001919091529392505050565b5f5f5f60608486031215610109575f5ffd5b83516001600160401b0381111561011e575f5ffd5b61012a8682870161006e565b602086015190945090506001600160401b03811115610147575f5ffd5b6101538682870161006e565b925050604084015160ff81168114610169575f5ffd5b809150509250925092565b600181811c9082168061018857607f821691505b6020821081036101a657634e487b7160e01b5f52602260045260245ffd5b50919050565b601f8211156101f357805f5260205f20601f840160051c810160208510156101d15750805b601f840160051c820191505b818110156101f0575f81556001016101dd565b50505b505050565b81516001600160401b038111156102115761021161005a565b6102258161021f8454610174565b846101ac565b6020601f821160018114610257575f83156102405750848201515b5f19600385901b1c1916600184901b1784556101f0565b5f84815260208120601f198516915b828110156102865787850151825560209485019460019092019101610266565b50848210156102a357868401515f19600387901b60f8161c191681555b50505050600190811b01905550565b6080516107686102ca5f395f61010c01526107685ff3fe608060405234801561000f575f5ffd5b506004361061009b575f3560e01c806340c10f191161006357806340c10f191461013657806370a082311461014b57806395d89b4114610173578063a9059cbb1461017b578063dd62ed3e1461018e575f5ffd5b806306fdde031461009f578063095ea7b3146100bd57806318160ddd146100e057806323b872dd146100f2578063313ce56714610105575b5f5ffd5b6100a76101c6565b6040516100b491906105d8565b60405180910390f35b6100d06100cb366004610628565b610256565b60405190151581526020016100b4565b6002545b6040519081526020016100b4565b6100d0610100366004610650565b61026f565b60405160ff7f00000000000000000000000000000000000000000000000000000000000000001681526020016100b4565b610149610144366004610628565b610292565b005b6100e461015936600461068a565b6001600160a01b03165f9081526020819052604090205490565b6100a76102a0565b6100d0610189366004610628565b6102af565b6100e461019c3660046106aa565b6001600160a01b039182165f90815260016020908152604080832093909416825291909152205490565b6060600380546101d5906106db565b80601f0160208091040260200160405190810160405280929190818152602001828054610201906106db565b801561024c5780601f106102235761010080835404028352916020019161024c565b820191905f5260205f20905b81548152906001019060200180831161022f57829003601f168201915b5050505050905090565b5f336102638185856102bc565b60019150505b92915050565b5f3361027c8582856102ce565b61028785858561034f565b506001949350505050565b61029c82826103ac565b5050565b6060600480546101d5906106db565b5f3361026381858561034f565b6102c983838360016103e0565b505050565b6001600160a01b038381165f908152600160209081526040808320938616835292905220545f19811015610349578181101561033b57604051637dc7a0d960e11b81526001600160a01b038416600482015260248101829052604481018390526064015b60405180910390fd5b61034984848484035f6103e0565b50505050565b6001600160a01b03831661037857604051634b637e8f60e11b81525f6004820152602401610332565b6001600160a01b0382166103a15760405163ec442f0560e01b81525f6004820152602401610332565b6102c98383836104b2565b6001600160a01b0382166103d55760405163ec442f0560e01b81525f6004820152602401610332565b61029c5f83836104b2565b6001600160a01b0384166104095760405163e602df0560e01b81525f6004820152602401610332565b6001600160a01b03831661043257604051634a1406b160e11b81525f6004820152602401610332565b6001600160a01b038085165f908152600160209081526040808320938716835292905220829055801561034957826001600160a01b0316846001600160a01b03167f8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925846040516104a491815260200190565b60405180910390a350505050565b6001600160a01b0383166104dc578060025f8282546104d19190610713565b9091555061054c9050565b6001600160a01b0383165f908152602081905260409020548181101561052e5760405163391434e360e21b81526001600160a01b03851660048201526024810182905260448101839052606401610332565b6001600160a01b0384165f9081526020819052604090209082900390555b6001600160a01b03821661056857600280548290039055610586565b6001600160a01b0382165f9081526020819052604090208054820190555b816001600160a01b0316836001600160a01b03167fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef836040516105cb91815260200190565b60405180910390a3505050565b602081525f82518060208401528060208501604085015e5f604082850101526040601f19601f83011684010191505092915050565b80356001600160a01b0381168114610623575f5ffd5b919050565b5f5f60408385031215610639575f5ffd5b6106428361060d565b946020939093013593505050565b5f5f5f60608486031215610662575f5ffd5b61066b8461060d565b92506106796020850161060d565b929592945050506040919091013590565b5f6020828403121561069a575f5ffd5b6106a38261060d565b9392505050565b5f5f604083850312156106bb575f5ffd5b6106c48361060d565b91506106d26020840161060d565b90509250929050565b600181811c908216806106ef57607f821691505b60208210810361070d57634e487b7160e01b5f52602260045260245ffd5b50919050565b8082018082111561026957634e487b7160e01b5f52601160045260245ffdfea264697066735822122091f01648ade7494fcfaedf746e51d8b1d30b2417e7f17fee8b715ee743e6b06d64736f6c634300081c0033",
      "opcodes": "PUSH1 0xA0 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH2 0xF JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x40 MLOAD PUSH2 0xA32 CODESIZE SUB DUP1 PUSH2 0xA32 DUP4 CODECOPY DUP2 ADD PUSH1 0x40 DUP2 SWAP1 MSTORE PUSH2 0x2E SWAP2 PUSH2 0xF7 JUMP JUMPDEST DUP3 DUP3 PUSH1 0x3 PUSH2 0x3C DUP4 DUP3 PUSH2 0x1F8 JUMP JUMPDEST POP PUSH1 0x4 PUSH2 0x49 DUP3 DUP3 PUSH2 0x1F8 JUMP JUMPDEST POP POP POP PUSH1 0xFF AND PUSH1 0x80 MSTORE POP PUSH2 0x2B2 SWAP1 POP JUMP JUMPDEST PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x41 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST PUSH0 DUP3 PUSH1 0x1F DUP4 ADD SLT PUSH2 0x7D JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0x40 SHL SUB DUP2 GT ISZERO PUSH2 0x96 JUMPI PUSH2 0x96 PUSH2 0x5A JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0x1F DUP3 ADD PUSH1 0x1F NOT SWAP1 DUP2 AND PUSH1 0x3F ADD AND DUP2 ADD PUSH1 0x1 PUSH1 0x1 PUSH1 0x40 SHL SUB DUP2 GT DUP3 DUP3 LT OR ISZERO PUSH2 0xC4 JUMPI PUSH2 0xC4 PUSH2 0x5A JUMP JUMPDEST PUSH1 0x40 MSTORE DUP2 DUP2 MSTORE DUP4 DUP3 ADD PUSH1 0x20 ADD DUP6 LT ISZERO PUSH2 0xDB JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP2 PUSH1 0x20 DUP6 ADD PUSH1 0x20 DUP4 ADD MCOPY PUSH0 SWAP2 DUP2 ADD PUSH1 0x20 ADD SWAP2 SWAP1 SWAP2 MSTORE SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH1 0x60 DUP5 DUP7 SUB SLT ISZERO PUSH2 0x109 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP4 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0x40 SHL SUB DUP2 GT ISZERO PUSH2 0x11E JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x12A DUP7 DUP3 DUP8 ADD PUSH2 0x6E JUMP JUMPDEST PUSH1 0x20 DUP7 ADD MLOAD SWAP1 SWAP5 POP SWAP1 POP PUSH1 0x1 PUSH1 0x1 PUSH1 0x40 SHL SUB DUP2 GT ISZERO PUSH2 0x147 JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x153 DUP7 DUP3 DUP8 ADD PUSH2 0x6E JUMP JUMPDEST SWAP3 POP POP PUSH1 0x40 DUP5 ADD MLOAD PUSH1 0xFF DUP2 AND DUP2 EQ PUSH2 0x169 JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 SWAP2 POP POP SWAP3 POP SWAP3 POP SWAP3 JUMP JUMPDEST PUSH1 0x1 DUP2 DUP2 SHR SWAP1 DUP3 AND DUP1 PUSH2 0x188 JUMPI PUSH1 0x7F DUP3 AND SWAP2 POP JUMPDEST PUSH1 0x20 DUP3 LT DUP2 SUB PUSH2 0x1A6 JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x22 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST POP SWAP2 SWAP1 POP JUMP JUMPDEST PUSH1 0x1F DUP3 GT ISZERO PUSH2 0x1F3 JUMPI DUP1 PUSH0 MSTORE PUSH1 0x20 PUSH0 KECCAK256 PUSH1 0x1F DUP5 ADD PUSH1 0x5 SHR DUP2 ADD PUSH1 0x20 DUP6 LT ISZERO PUSH2 0x1D1 JUMPI POP DUP1 JUMPDEST PUSH1 0x1F DUP5 ADD PUSH1 0x5 SHR DUP3 ADD SWAP2 POP JUMPDEST DUP2 DUP2 LT ISZERO PUSH2 0x1F0 JUMPI PUSH0 DUP2 SSTORE PUSH1 0x1 ADD PUSH2 0x1DD JUMP JUMPDEST POP POP JUMPDEST POP POP POP JUMP JUMPDEST DUP2 MLOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0x40 SHL SUB DUP2 GT ISZERO PUSH2 0x211 JUMPI PUSH2 0x211 PUSH2 0x5A JUMP JUMPDEST PUSH2 0x225 DUP2 PUSH2 0x21F DUP5 SLOAD PUSH2 0x174 JUMP JUMPDEST DUP5 PUSH2 0x1AC JUMP JUMPDEST PUSH1 0x20 PUSH1 0x1F DUP3 GT PUSH1 0x1 DUP2 EQ PUSH2 0x257 JUMPI PUSH0 DUP4 ISZERO PUSH2 0x240 JUMPI POP DUP5 DUP3 ADD MLOAD JUMPDEST PUSH0 NOT PUSH1 0x3 DUP6 SWAP1 SHL SHR NOT AND PUSH1 0x1 DUP5 SWAP1 SHL OR DUP5 SSTORE PUSH2 0x1F0 JUMP JUMPDEST PUSH0 DUP5 DUP2 MSTORE PUSH1 0x20 DUP2 KECCAK256 PUSH1 0x1F NOT DUP6 AND SWAP2 JUMPDEST DUP3 DUP2 LT ISZERO PUSH2 0x286 JUMPI DUP8 DUP6 ADD MLOAD DUP3 SSTORE PUSH1 0x20 SWAP5 DUP6 ADD SWAP5 PUSH1 0x1 SWAP1 SWAP3 ADD SWAP2 ADD PUSH2 0x266 JUMP JUMPDEST POP DUP5 DUP3 LT ISZERO PUSH2 0x2A3 JUMPI DUP7 DUP5 ADD MLOAD PUSH0 NOT PUSH1 0x3 DUP8 SWAP1 SHL PUSH1 0xF8 AND SHR NOT AND DUP2 SSTORE JUMPDEST POP POP POP POP PUSH1 0x1 SWAP1 DUP2 SHL ADD SWAP1 SSTORE POP JUMP JUMPDEST PUSH1 0x80 MLOAD PUSH2 0x768 PUSH2 0x2CA PUSH0 CODECOPY PUSH0 PUSH2 0x10C ADD MSTORE PUSH2 0x768 PUSH0 RETURN INVALID PUSH1 0x80 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH2 0xF JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x4 CALLDATASIZE LT PUSH2 0x9B JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0x40C10F19 GT PUSH2 0x63 JUMPI DUP1 PUSH4 0x40C10F19 EQ PUSH2 0x136 JUMPI DUP1 PUSH4 0x70A08231 EQ PUSH2 0x14B JUMPI DUP1 PUSH4 0x95D89B41 EQ PUSH2 0x173 JUMPI DUP1 PUSH4 0xA9059CBB EQ PUSH2 0x17B JUMPI DUP1 PUSH4 0xDD62ED3E EQ PUSH2 0x18E JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0x6FDDE03 EQ PUSH2 0x9F JUMPI DUP1 PUSH4 0x95EA7B3 EQ PUSH2 0xBD JUMPI DUP1 PUSH4 0x18160DDD EQ PUSH2 0xE0 JUMPI DUP1 PUSH4 0x23B872DD EQ PUSH2 0xF2 JUMPI DUP1 PUSH4 0x313CE567 EQ PUSH2 0x105 JUMPI JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0xA7 PUSH2 0x1C6 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH2 0xB4 SWAP2 SWAP1 PUSH2 0x5D8 JUMP JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST PUSH2 0xD0 PUSH2 0xCB CALLDATASIZE PUSH1 0x4 PUSH2 0x628 JUMP JUMPDEST PUSH2 0x256 JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 ISZERO ISZERO DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0xB4 JUMP JUMPDEST PUSH1 0x2 SLOAD JUMPDEST PUSH1 0x40 MLOAD SWAP1 DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0xB4 JUMP JUMPDEST PUSH2 0xD0 PUSH2 0x100 CALLDATASIZE PUSH1 0x4 PUSH2 0x650 JUMP JUMPDEST PUSH2 0x26F JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0xFF PUSH32 0x0 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0xB4 JUMP JUMPDEST PUSH2 0x149 PUSH2 0x144 CALLDATASIZE PUSH1 0x4 PUSH2 0x628 JUMP JUMPDEST PUSH2 0x292 JUMP JUMPDEST STOP JUMPDEST PUSH2 0xE4 PUSH2 0x159 CALLDATASIZE PUSH1 0x4 PUSH2 0x68A JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x20 DUP2 SWAP1 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD SWAP1 JUMP JUMPDEST PUSH2 0xA7 PUSH2 0x2A0 JUMP JUMPDEST PUSH2 0xD0 PUSH2 0x189 CALLDATASIZE PUSH1 0x4 PUSH2 0x628 JUMP JUMPDEST PUSH2 0x2AF JUMP JUMPDEST PUSH2 0xE4 PUSH2 0x19C CALLDATASIZE PUSH1 0x4 PUSH2 0x6AA JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP2 DUP3 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x1 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 SWAP4 SWAP1 SWAP5 AND DUP3 MSTORE SWAP2 SWAP1 SWAP2 MSTORE KECCAK256 SLOAD SWAP1 JUMP JUMPDEST PUSH1 0x60 PUSH1 0x3 DUP1 SLOAD PUSH2 0x1D5 SWAP1 PUSH2 0x6DB JUMP JUMPDEST DUP1 PUSH1 0x1F ADD PUSH1 0x20 DUP1 SWAP2 DIV MUL PUSH1 0x20 ADD PUSH1 0x40 MLOAD SWAP1 DUP2 ADD PUSH1 0x40 MSTORE DUP1 SWAP3 SWAP2 SWAP1 DUP2 DUP2 MSTORE PUSH1 0x20 ADD DUP3 DUP1 SLOAD PUSH2 0x201 SWAP1 PUSH2 0x6DB JUMP JUMPDEST DUP1 ISZERO PUSH2 0x24C JUMPI DUP1 PUSH1 0x1F LT PUSH2 0x223 JUMPI PUSH2 0x100 DUP1 DUP4 SLOAD DIV MUL DUP4 MSTORE SWAP2 PUSH1 0x20 ADD SWAP2 PUSH2 0x24C JUMP JUMPDEST DUP3 ADD SWAP2 SWAP1 PUSH0 MSTORE PUSH1 0x20 PUSH0 KECCAK256 SWAP1 JUMPDEST DUP2 SLOAD DUP2 MSTORE SWAP1 PUSH1 0x1 ADD SWAP1 PUSH1 0x20 ADD DUP1 DUP4 GT PUSH2 0x22F JUMPI DUP3 SWAP1 SUB PUSH1 0x1F AND DUP3 ADD SWAP2 JUMPDEST POP POP POP POP POP SWAP1 POP SWAP1 JUMP JUMPDEST PUSH0 CALLER PUSH2 0x263 DUP2 DUP6 DUP6 PUSH2 0x2BC JUMP JUMPDEST PUSH1 0x1 SWAP2 POP POP JUMPDEST SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 CALLER PUSH2 0x27C DUP6 DUP3 DUP6 PUSH2 0x2CE JUMP JUMPDEST PUSH2 0x287 DUP6 DUP6 DUP6 PUSH2 0x34F JUMP JUMPDEST POP PUSH1 0x1 SWAP5 SWAP4 POP POP POP POP JUMP JUMPDEST PUSH2 0x29C DUP3 DUP3 PUSH2 0x3AC JUMP JUMPDEST POP POP JUMP JUMPDEST PUSH1 0x60 PUSH1 0x4 DUP1 SLOAD PUSH2 0x1D5 SWAP1 PUSH2 0x6DB JUMP JUMPDEST PUSH0 CALLER PUSH2 0x263 DUP2 DUP6 DUP6 PUSH2 0x34F JUMP JUMPDEST PUSH2 0x2C9 DUP4 DUP4 DUP4 PUSH1 0x1 PUSH2 0x3E0 JUMP JUMPDEST POP POP POP JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 DUP2 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x1 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 SWAP4 DUP7 AND DUP4 MSTORE SWAP3 SWAP1 MSTORE KECCAK256 SLOAD PUSH0 NOT DUP2 LT ISZERO PUSH2 0x349 JUMPI DUP2 DUP2 LT ISZERO PUSH2 0x33B JUMPI PUSH1 0x40 MLOAD PUSH4 0x7DC7A0D9 PUSH1 0xE1 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 DUP2 ADD DUP3 SWAP1 MSTORE PUSH1 0x44 DUP2 ADD DUP4 SWAP1 MSTORE PUSH1 0x64 ADD JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0x349 DUP5 DUP5 DUP5 DUP5 SUB PUSH0 PUSH2 0x3E0 JUMP JUMPDEST POP POP POP POP JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND PUSH2 0x378 JUMPI PUSH1 0x40 MLOAD PUSH4 0x4B637E8F PUSH1 0xE1 SHL DUP2 MSTORE PUSH0 PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x332 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH2 0x3A1 JUMPI PUSH1 0x40 MLOAD PUSH4 0xEC442F05 PUSH1 0xE0 SHL DUP2 MSTORE PUSH0 PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x332 JUMP JUMPDEST PUSH2 0x2C9 DUP4 DUP4 DUP4 PUSH2 0x4B2 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH2 0x3D5 JUMPI PUSH1 0x40 MLOAD PUSH4 0xEC442F05 PUSH1 0xE0 SHL DUP2 MSTORE PUSH0 PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x332 JUMP JUMPDEST PUSH2 0x29C PUSH0 DUP4 DUP4 PUSH2 0x4B2 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP5 AND PUSH2 0x409 JUMPI PUSH1 0x40 MLOAD PUSH4 0xE602DF05 PUSH1 0xE0 SHL DUP2 MSTORE PUSH0 PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x332 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND PUSH2 0x432 JUMPI PUSH1 0x40 MLOAD PUSH4 0x4A1406B1 PUSH1 0xE1 SHL DUP2 MSTORE PUSH0 PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x332 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP1 DUP6 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x1 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 SWAP4 DUP8 AND DUP4 MSTORE SWAP3 SWAP1 MSTORE KECCAK256 DUP3 SWAP1 SSTORE DUP1 ISZERO PUSH2 0x349 JUMPI DUP3 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP5 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH32 0x8C5BE1E5EBEC7D5BD14F71427D1E84F3DD0314C0F7B2291E5B200AC8C7C3B925 DUP5 PUSH1 0x40 MLOAD PUSH2 0x4A4 SWAP2 DUP2 MSTORE PUSH1 0x20 ADD SWAP1 JUMP JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG3 POP POP POP POP JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND PUSH2 0x4DC JUMPI DUP1 PUSH1 0x2 PUSH0 DUP3 DUP3 SLOAD PUSH2 0x4D1 SWAP2 SWAP1 PUSH2 0x713 JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP PUSH2 0x54C SWAP1 POP JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x20 DUP2 SWAP1 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD DUP2 DUP2 LT ISZERO PUSH2 0x52E JUMPI PUSH1 0x40 MLOAD PUSH4 0x391434E3 PUSH1 0xE2 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP6 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 DUP2 ADD DUP3 SWAP1 MSTORE PUSH1 0x44 DUP2 ADD DUP4 SWAP1 MSTORE PUSH1 0x64 ADD PUSH2 0x332 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP5 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x20 DUP2 SWAP1 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SWAP1 DUP3 SWAP1 SUB SWAP1 SSTORE JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH2 0x568 JUMPI PUSH1 0x2 DUP1 SLOAD DUP3 SWAP1 SUB SWAP1 SSTORE PUSH2 0x586 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x20 DUP2 SWAP1 MSTORE PUSH1 0x40 SWAP1 KECCAK256 DUP1 SLOAD DUP3 ADD SWAP1 SSTORE JUMPDEST DUP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP4 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH32 0xDDF252AD1BE2C89B69C2B068FC378DAA952BA7F163C4A11628F55A4DF523B3EF DUP4 PUSH1 0x40 MLOAD PUSH2 0x5CB SWAP2 DUP2 MSTORE PUSH1 0x20 ADD SWAP1 JUMP JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG3 POP POP POP JUMP JUMPDEST PUSH1 0x20 DUP2 MSTORE PUSH0 DUP3 MLOAD DUP1 PUSH1 0x20 DUP5 ADD MSTORE DUP1 PUSH1 0x20 DUP6 ADD PUSH1 0x40 DUP6 ADD MCOPY PUSH0 PUSH1 0x40 DUP3 DUP6 ADD ADD MSTORE PUSH1 0x40 PUSH1 0x1F NOT PUSH1 0x1F DUP4 ADD AND DUP5 ADD ADD SWAP2 POP POP SWAP3 SWAP2 POP POP JUMP JUMPDEST DUP1 CALLDATALOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND DUP2 EQ PUSH2 0x623 JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x639 JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x642 DUP4 PUSH2 0x60D JUMP JUMPDEST SWAP5 PUSH1 0x20 SWAP4 SWAP1 SWAP4 ADD CALLDATALOAD SWAP4 POP POP POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH1 0x60 DUP5 DUP7 SUB SLT ISZERO PUSH2 0x662 JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x66B DUP5 PUSH2 0x60D JUMP JUMPDEST SWAP3 POP PUSH2 0x679 PUSH1 0x20 DUP6 ADD PUSH2 0x60D JUMP JUMPDEST SWAP3 SWAP6 SWAP3 SWAP5 POP POP POP PUSH1 0x40 SWAP2 SWAP1 SWAP2 ADD CALLDATALOAD SWAP1 JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x69A JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x6A3 DUP3 PUSH2 0x60D JUMP JUMPDEST SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x6BB JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x6C4 DUP4 PUSH2 0x60D JUMP JUMPDEST SWAP2 POP PUSH2 0x6D2 PUSH1 0x20 DUP5 ADD PUSH2 0x60D JUMP JUMPDEST SWAP1 POP SWAP3 POP SWAP3 SWAP1 POP JUMP JUMPDEST PUSH1 0x1 DUP2 DUP2 SHR SWAP1 DUP3 AND DUP1 PUSH2 0x6EF JUMPI PUSH1 0x7F DUP3 AND SWAP2 POP JUMPDEST PUSH1 0x20 DUP3 LT DUP2 SUB PUSH2 0x70D JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x22 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST POP SWAP2 SWAP1 POP JUMP JUMPDEST DUP1 DUP3 ADD DUP1 DUP3 GT ISZERO PUSH2 0x269 JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x11 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 SWAP2 CREATE AND BASEFEE 0xAD 0xE7 BLOBHASH 0x4F 0xCF 0xAE 0xDF PUSH21 0x6E51D8B1D30B2417E7F17FEE8B715EE743E6B06D64 PUSH20 0x6F6C634300081C00330000000000000000000000 ",
      "sourceMap": "246:488:32:-:0;;;323:135;;;;;;;;;;;;;;;;;;;;;;;;;;;;:::i;:::-;402:5;409:7;1648:5:18;:13;402:5:32;1648::18;:13;:::i;:::-;-1:-1:-1;1671:7:18;:17;1681:7;1671;:17;:::i;:::-;-1:-1:-1;;;429:21:32::1;;;::::0;-1:-1:-1;246:488:32;;-1:-1:-1;246:488:32;14:127:37;75:10;70:3;66:20;63:1;56:31;106:4;103:1;96:15;130:4;127:1;120:15;146:723;200:5;253:3;246:4;238:6;234:17;230:27;220:55;;271:1;268;261:12;220:55;298:13;;-1:-1:-1;;;;;323:30:37;;320:56;;;356:18;;:::i;:::-;405:2;399:9;497:2;459:17;;-1:-1:-1;;455:31:37;;;488:2;451:40;447:54;435:67;;-1:-1:-1;;;;;517:34:37;;553:22;;;514:62;511:88;;;579:18;;:::i;:::-;615:2;608:22;639;;;680:19;;;701:4;676:30;673:39;-1:-1:-1;670:59:37;;;725:1;722;715:12;670:59;782:6;775:4;767:6;763:17;756:4;748:6;744:17;738:51;837:1;809:19;;;830:4;805:30;798:41;;;;813:6;146:723;-1:-1:-1;;;146:723:37:o;874:707::-;980:6;988;996;1049:2;1037:9;1028:7;1024:23;1020:32;1017:52;;;1065:1;1062;1055:12;1017:52;1092:16;;-1:-1:-1;;;;;1120:30:37;;1117:50;;;1163:1;1160;1153:12;1117:50;1186:61;1239:7;1230:6;1219:9;1215:22;1186:61;:::i;:::-;1293:2;1278:18;;1272:25;1176:71;;-1:-1:-1;1272:25:37;-1:-1:-1;;;;;;1309:32:37;;1306:52;;;1354:1;1351;1344:12;1306:52;1377:63;1432:7;1421:8;1410:9;1406:24;1377:63;:::i;:::-;1367:73;;;1483:2;1472:9;1468:18;1462:25;1527:4;1520:5;1516:16;1509:5;1506:27;1496:55;;1547:1;1544;1537:12;1496:55;1570:5;1560:15;;;874:707;;;;;:::o;1586:380::-;1665:1;1661:12;;;;1708;;;1729:61;;1783:4;1775:6;1771:17;1761:27;;1729:61;1836:2;1828:6;1825:14;1805:18;1802:38;1799:161;;1882:10;1877:3;1873:20;1870:1;1863:31;1917:4;1914:1;1907:15;1945:4;1942:1;1935:15;1799:161;;1586:380;;;:::o;2097:518::-;2199:2;2194:3;2191:11;2188:421;;;2235:5;2232:1;2225:16;2279:4;2276:1;2266:18;2349:2;2337:10;2333:19;2330:1;2326:27;2320:4;2316:38;2385:4;2373:10;2370:20;2367:47;;;-1:-1:-1;2408:4:37;2367:47;2463:2;2458:3;2454:12;2451:1;2447:20;2441:4;2437:31;2427:41;;2518:81;2536:2;2529:5;2526:13;2518:81;;;2595:1;2581:16;;2562:1;2551:13;2518:81;;;2522:3;;2188:421;2097:518;;;:::o;2791:1299::-;2911:10;;-1:-1:-1;;;;;2933:30:37;;2930:56;;;2966:18;;:::i;:::-;2995:97;3085:6;3045:38;3077:4;3071:11;3045:38;:::i;:::-;3039:4;2995:97;:::i;:::-;3141:4;3172:2;3161:14;;3189:1;3184:649;;;;3877:1;3894:6;3891:89;;;-1:-1:-1;3946:19:37;;;3940:26;3891:89;-1:-1:-1;;2748:1:37;2744:11;;;2740:24;2736:29;2726:40;2772:1;2768:11;;;2723:57;3993:81;;3154:930;;3184:649;2044:1;2037:14;;;2081:4;2068:18;;-1:-1:-1;;3220:20:37;;;3338:222;3352:7;3349:1;3346:14;3338:222;;;3434:19;;;3428:26;3413:42;;3541:4;3526:20;;;;3494:1;3482:14;;;;3368:12;3338:222;;;3342:3;3588:6;3579:7;3576:19;3573:201;;;3649:19;;;3643:26;-1:-1:-1;;3732:1:37;3728:14;;;3744:3;3724:24;3720:37;3716:42;3701:58;3686:74;;3573:201;-1:-1:-1;;;;3820:1:37;3804:14;;;3800:22;3787:36;;-1:-1:-1;2791:1299:37:o;:::-;246:488:32;;;;;;;;;;;;"
    },
    "deployedBytecode": {
      "functionDebugData": {
        "@_approve_2196": {
          "entryPoint": 700,
          "id": 2196,
          "parameterSlots": 3,
          "returnSlots": 0
        },
        "@_approve_2256": {
          "entryPoint": 992,
          "id": 2256,
          "parameterSlots": 4,
          "returnSlots": 0
        },
        "@_mint_2145": {
          "entryPoint": 940,
          "id": 2145,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@_msgSender_3266": {
          "entryPoint": null,
          "id": 3266,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@_spendAllowance_2304": {
          "entryPoint": 718,
          "id": 2304,
          "parameterSlots": 3,
          "returnSlots": 0
        },
        "@_transfer_2035": {
          "entryPoint": 847,
          "id": 2035,
          "parameterSlots": 3,
          "returnSlots": 0
        },
        "@_update_2112": {
          "entryPoint": 1202,
          "id": 2112,
          "parameterSlots": 3,
          "returnSlots": 0
        },
        "@allowance_1932": {
          "entryPoint": null,
          "id": 1932,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "@approve_1956": {
          "entryPoint": 598,
          "id": 1956,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "@balanceOf_1891": {
          "entryPoint": null,
          "id": 1891,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "@decimals_5541": {
          "entryPoint": null,
          "id": 5541,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@mint_5555": {
          "entryPoint": 658,
          "id": 5555,
          "parameterSlots": 2,
          "returnSlots": 0
        },
        "@name_1851": {
          "entryPoint": 454,
          "id": 1851,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@symbol_1860": {
          "entryPoint": 672,
          "id": 1860,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@totalSupply_1878": {
          "entryPoint": null,
          "id": 1878,
          "parameterSlots": 0,
          "returnSlots": 1
        },
        "@transferFrom_1988": {
          "entryPoint": 623,
          "id": 1988,
          "parameterSlots": 3,
          "returnSlots": 1
        },
        "@transfer_1915": {
          "entryPoint": 687,
          "id": 1915,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_address": {
          "entryPoint": 1549,
          "id": null,
          "parameterSlots": 1,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_address": {
          "entryPoint": 1674,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "abi_decode_tuple_t_addresst_address": {
          "entryPoint": 1706,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 2
        },
        "abi_decode_tuple_t_addresst_addresst_uint256": {
          "entryPoint": 1616,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 3
        },
        "abi_decode_tuple_t_addresst_uint256": {
          "entryPoint": 1576,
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
        "abi_encode_tuple_t_string_memory_ptr__to_t_string_memory_ptr__fromStack_reversed": {
          "entryPoint": 1496,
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
        "abi_encode_tuple_t_uint8__to_t_uint8__fromStack_reversed": {
          "entryPoint": null,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "checked_add_t_uint256": {
          "entryPoint": 1811,
          "id": null,
          "parameterSlots": 2,
          "returnSlots": 1
        },
        "extract_byte_array_length": {
          "entryPoint": 1755,
          "id": null,
          "parameterSlots": 1,
          "returnSlots": 1
        }
      },
      "generatedSources": [
        {
          "ast": {
            "nativeSrc": "0:3485:37",
            "nodeType": "YulBlock",
            "src": "0:3485:37",
            "statements": [
              {
                "nativeSrc": "6:3:37",
                "nodeType": "YulBlock",
                "src": "6:3:37",
                "statements": []
              },
              {
                "body": {
                  "nativeSrc": "135:297:37",
                  "nodeType": "YulBlock",
                  "src": "135:297:37",
                  "statements": [
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "152:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "152:9:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "163:2:37",
                            "nodeType": "YulLiteral",
                            "src": "163:2:37",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "145:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "145:6:37"
                        },
                        "nativeSrc": "145:21:37",
                        "nodeType": "YulFunctionCall",
                        "src": "145:21:37"
                      },
                      "nativeSrc": "145:21:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "145:21:37"
                    },
                    {
                      "nativeSrc": "175:27:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "175:27:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "value0",
                            "nativeSrc": "195:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "195:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mload",
                          "nativeSrc": "189:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "189:5:37"
                        },
                        "nativeSrc": "189:13:37",
                        "nodeType": "YulFunctionCall",
                        "src": "189:13:37"
                      },
                      "variables": [
                        {
                          "name": "length",
                          "nativeSrc": "179:6:37",
                          "nodeType": "YulTypedName",
                          "src": "179:6:37",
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
                                "nativeSrc": "222:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "222:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "233:2:37",
                                "nodeType": "YulLiteral",
                                "src": "233:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "218:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "218:3:37"
                            },
                            "nativeSrc": "218:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "218:18:37"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "238:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "238:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "211:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "211:6:37"
                        },
                        "nativeSrc": "211:34:37",
                        "nodeType": "YulFunctionCall",
                        "src": "211:34:37"
                      },
                      "nativeSrc": "211:34:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "211:34:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "264:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "264:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "275:2:37",
                                "nodeType": "YulLiteral",
                                "src": "275:2:37",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "260:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "260:3:37"
                            },
                            "nativeSrc": "260:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "260:18:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "284:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "284:6:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "292:2:37",
                                "nodeType": "YulLiteral",
                                "src": "292:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "280:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "280:3:37"
                            },
                            "nativeSrc": "280:15:37",
                            "nodeType": "YulFunctionCall",
                            "src": "280:15:37"
                          },
                          {
                            "name": "length",
                            "nativeSrc": "297:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "297:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mcopy",
                          "nativeSrc": "254:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "254:5:37"
                        },
                        "nativeSrc": "254:50:37",
                        "nodeType": "YulFunctionCall",
                        "src": "254:50:37"
                      },
                      "nativeSrc": "254:50:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "254:50:37"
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
                                    "nativeSrc": "328:9:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "328:9:37"
                                  },
                                  {
                                    "name": "length",
                                    "nativeSrc": "339:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "339:6:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "add",
                                  "nativeSrc": "324:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "324:3:37"
                                },
                                "nativeSrc": "324:22:37",
                                "nodeType": "YulFunctionCall",
                                "src": "324:22:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "348:2:37",
                                "nodeType": "YulLiteral",
                                "src": "348:2:37",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "320:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "320:3:37"
                            },
                            "nativeSrc": "320:31:37",
                            "nodeType": "YulFunctionCall",
                            "src": "320:31:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "353:1:37",
                            "nodeType": "YulLiteral",
                            "src": "353:1:37",
                            "type": "",
                            "value": "0"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "313:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "313:6:37"
                        },
                        "nativeSrc": "313:42:37",
                        "nodeType": "YulFunctionCall",
                        "src": "313:42:37"
                      },
                      "nativeSrc": "313:42:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "313:42:37"
                    },
                    {
                      "nativeSrc": "364:62:37",
                      "nodeType": "YulAssignment",
                      "src": "364:62:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "380:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "380:9:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "name": "length",
                                        "nativeSrc": "399:6:37",
                                        "nodeType": "YulIdentifier",
                                        "src": "399:6:37"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "407:2:37",
                                        "nodeType": "YulLiteral",
                                        "src": "407:2:37",
                                        "type": "",
                                        "value": "31"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "add",
                                      "nativeSrc": "395:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "395:3:37"
                                    },
                                    "nativeSrc": "395:15:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "395:15:37"
                                  },
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "416:2:37",
                                        "nodeType": "YulLiteral",
                                        "src": "416:2:37",
                                        "type": "",
                                        "value": "31"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "not",
                                      "nativeSrc": "412:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "412:3:37"
                                    },
                                    "nativeSrc": "412:7:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "412:7:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "391:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "391:3:37"
                                },
                                "nativeSrc": "391:29:37",
                                "nodeType": "YulFunctionCall",
                                "src": "391:29:37"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "376:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "376:3:37"
                            },
                            "nativeSrc": "376:45:37",
                            "nodeType": "YulFunctionCall",
                            "src": "376:45:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "423:2:37",
                            "nodeType": "YulLiteral",
                            "src": "423:2:37",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "372:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "372:3:37"
                        },
                        "nativeSrc": "372:54:37",
                        "nodeType": "YulFunctionCall",
                        "src": "372:54:37"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "364:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "364:4:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_string_memory_ptr__to_t_string_memory_ptr__fromStack_reversed",
                "nativeSrc": "14:418:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "104:9:37",
                    "nodeType": "YulTypedName",
                    "src": "104:9:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "115:6:37",
                    "nodeType": "YulTypedName",
                    "src": "115:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "126:4:37",
                    "nodeType": "YulTypedName",
                    "src": "126:4:37",
                    "type": ""
                  }
                ],
                "src": "14:418:37"
              },
              {
                "body": {
                  "nativeSrc": "486:124:37",
                  "nodeType": "YulBlock",
                  "src": "486:124:37",
                  "statements": [
                    {
                      "nativeSrc": "496:29:37",
                      "nodeType": "YulAssignment",
                      "src": "496:29:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "offset",
                            "nativeSrc": "518:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "518:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "505:12:37",
                          "nodeType": "YulIdentifier",
                          "src": "505:12:37"
                        },
                        "nativeSrc": "505:20:37",
                        "nodeType": "YulFunctionCall",
                        "src": "505:20:37"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "496:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "496:5:37"
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "588:16:37",
                        "nodeType": "YulBlock",
                        "src": "588:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "597:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "597:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "600:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "600:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "590:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "590:6:37"
                              },
                              "nativeSrc": "590:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "590:12:37"
                            },
                            "nativeSrc": "590:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "590:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "value",
                                "nativeSrc": "547:5:37",
                                "nodeType": "YulIdentifier",
                                "src": "547:5:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "name": "value",
                                    "nativeSrc": "558:5:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "558:5:37"
                                  },
                                  {
                                    "arguments": [
                                      {
                                        "arguments": [
                                          {
                                            "kind": "number",
                                            "nativeSrc": "573:3:37",
                                            "nodeType": "YulLiteral",
                                            "src": "573:3:37",
                                            "type": "",
                                            "value": "160"
                                          },
                                          {
                                            "kind": "number",
                                            "nativeSrc": "578:1:37",
                                            "nodeType": "YulLiteral",
                                            "src": "578:1:37",
                                            "type": "",
                                            "value": "1"
                                          }
                                        ],
                                        "functionName": {
                                          "name": "shl",
                                          "nativeSrc": "569:3:37",
                                          "nodeType": "YulIdentifier",
                                          "src": "569:3:37"
                                        },
                                        "nativeSrc": "569:11:37",
                                        "nodeType": "YulFunctionCall",
                                        "src": "569:11:37"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "582:1:37",
                                        "nodeType": "YulLiteral",
                                        "src": "582:1:37",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "sub",
                                      "nativeSrc": "565:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "565:3:37"
                                    },
                                    "nativeSrc": "565:19:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "565:19:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "and",
                                  "nativeSrc": "554:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "554:3:37"
                                },
                                "nativeSrc": "554:31:37",
                                "nodeType": "YulFunctionCall",
                                "src": "554:31:37"
                              }
                            ],
                            "functionName": {
                              "name": "eq",
                              "nativeSrc": "544:2:37",
                              "nodeType": "YulIdentifier",
                              "src": "544:2:37"
                            },
                            "nativeSrc": "544:42:37",
                            "nodeType": "YulFunctionCall",
                            "src": "544:42:37"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "537:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "537:6:37"
                        },
                        "nativeSrc": "537:50:37",
                        "nodeType": "YulFunctionCall",
                        "src": "537:50:37"
                      },
                      "nativeSrc": "534:70:37",
                      "nodeType": "YulIf",
                      "src": "534:70:37"
                    }
                  ]
                },
                "name": "abi_decode_address",
                "nativeSrc": "437:173:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "offset",
                    "nativeSrc": "465:6:37",
                    "nodeType": "YulTypedName",
                    "src": "465:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value",
                    "nativeSrc": "476:5:37",
                    "nodeType": "YulTypedName",
                    "src": "476:5:37",
                    "type": ""
                  }
                ],
                "src": "437:173:37"
              },
              {
                "body": {
                  "nativeSrc": "702:213:37",
                  "nodeType": "YulBlock",
                  "src": "702:213:37",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "748:16:37",
                        "nodeType": "YulBlock",
                        "src": "748:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "757:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "757:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "760:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "760:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "750:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "750:6:37"
                              },
                              "nativeSrc": "750:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "750:12:37"
                            },
                            "nativeSrc": "750:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "750:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "723:7:37",
                                "nodeType": "YulIdentifier",
                                "src": "723:7:37"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "732:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "732:9:37"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "719:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "719:3:37"
                            },
                            "nativeSrc": "719:23:37",
                            "nodeType": "YulFunctionCall",
                            "src": "719:23:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "744:2:37",
                            "nodeType": "YulLiteral",
                            "src": "744:2:37",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "715:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "715:3:37"
                        },
                        "nativeSrc": "715:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "715:32:37"
                      },
                      "nativeSrc": "712:52:37",
                      "nodeType": "YulIf",
                      "src": "712:52:37"
                    },
                    {
                      "nativeSrc": "773:39:37",
                      "nodeType": "YulAssignment",
                      "src": "773:39:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "802:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "802:9:37"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "783:18:37",
                          "nodeType": "YulIdentifier",
                          "src": "783:18:37"
                        },
                        "nativeSrc": "783:29:37",
                        "nodeType": "YulFunctionCall",
                        "src": "783:29:37"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "773:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "773:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "821:14:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "821:14:37",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "834:1:37",
                        "nodeType": "YulLiteral",
                        "src": "834:1:37",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "825:5:37",
                          "nodeType": "YulTypedName",
                          "src": "825:5:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "844:41:37",
                      "nodeType": "YulAssignment",
                      "src": "844:41:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "870:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "870:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "881:2:37",
                                "nodeType": "YulLiteral",
                                "src": "881:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "866:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "866:3:37"
                            },
                            "nativeSrc": "866:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "866:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "853:12:37",
                          "nodeType": "YulIdentifier",
                          "src": "853:12:37"
                        },
                        "nativeSrc": "853:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "853:32:37"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "844:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "844:5:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "894:15:37",
                      "nodeType": "YulAssignment",
                      "src": "894:15:37",
                      "value": {
                        "name": "value",
                        "nativeSrc": "904:5:37",
                        "nodeType": "YulIdentifier",
                        "src": "904:5:37"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "894:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "894:6:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_addresst_uint256",
                "nativeSrc": "615:300:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "660:9:37",
                    "nodeType": "YulTypedName",
                    "src": "660:9:37",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "671:7:37",
                    "nodeType": "YulTypedName",
                    "src": "671:7:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "683:6:37",
                    "nodeType": "YulTypedName",
                    "src": "683:6:37",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "691:6:37",
                    "nodeType": "YulTypedName",
                    "src": "691:6:37",
                    "type": ""
                  }
                ],
                "src": "615:300:37"
              },
              {
                "body": {
                  "nativeSrc": "1015:92:37",
                  "nodeType": "YulBlock",
                  "src": "1015:92:37",
                  "statements": [
                    {
                      "nativeSrc": "1025:26:37",
                      "nodeType": "YulAssignment",
                      "src": "1025:26:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1037:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1037:9:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1048:2:37",
                            "nodeType": "YulLiteral",
                            "src": "1048:2:37",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1033:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1033:3:37"
                        },
                        "nativeSrc": "1033:18:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1033:18:37"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "1025:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "1025:4:37"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1067:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1067:9:37"
                          },
                          {
                            "arguments": [
                              {
                                "arguments": [
                                  {
                                    "name": "value0",
                                    "nativeSrc": "1092:6:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "1092:6:37"
                                  }
                                ],
                                "functionName": {
                                  "name": "iszero",
                                  "nativeSrc": "1085:6:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "1085:6:37"
                                },
                                "nativeSrc": "1085:14:37",
                                "nodeType": "YulFunctionCall",
                                "src": "1085:14:37"
                              }
                            ],
                            "functionName": {
                              "name": "iszero",
                              "nativeSrc": "1078:6:37",
                              "nodeType": "YulIdentifier",
                              "src": "1078:6:37"
                            },
                            "nativeSrc": "1078:22:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1078:22:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1060:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1060:6:37"
                        },
                        "nativeSrc": "1060:41:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1060:41:37"
                      },
                      "nativeSrc": "1060:41:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "1060:41:37"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_bool__to_t_bool__fromStack_reversed",
                "nativeSrc": "920:187:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "984:9:37",
                    "nodeType": "YulTypedName",
                    "src": "984:9:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "995:6:37",
                    "nodeType": "YulTypedName",
                    "src": "995:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "1006:4:37",
                    "nodeType": "YulTypedName",
                    "src": "1006:4:37",
                    "type": ""
                  }
                ],
                "src": "920:187:37"
              },
              {
                "body": {
                  "nativeSrc": "1213:76:37",
                  "nodeType": "YulBlock",
                  "src": "1213:76:37",
                  "statements": [
                    {
                      "nativeSrc": "1223:26:37",
                      "nodeType": "YulAssignment",
                      "src": "1223:26:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1235:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1235:9:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1246:2:37",
                            "nodeType": "YulLiteral",
                            "src": "1246:2:37",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1231:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1231:3:37"
                        },
                        "nativeSrc": "1231:18:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1231:18:37"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "1223:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "1223:4:37"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1265:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1265:9:37"
                          },
                          {
                            "name": "value0",
                            "nativeSrc": "1276:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "1276:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1258:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1258:6:37"
                        },
                        "nativeSrc": "1258:25:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1258:25:37"
                      },
                      "nativeSrc": "1258:25:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "1258:25:37"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint256__to_t_uint256__fromStack_reversed",
                "nativeSrc": "1112:177:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1182:9:37",
                    "nodeType": "YulTypedName",
                    "src": "1182:9:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1193:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1193:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "1204:4:37",
                    "nodeType": "YulTypedName",
                    "src": "1204:4:37",
                    "type": ""
                  }
                ],
                "src": "1112:177:37"
              },
              {
                "body": {
                  "nativeSrc": "1398:270:37",
                  "nodeType": "YulBlock",
                  "src": "1398:270:37",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "1444:16:37",
                        "nodeType": "YulBlock",
                        "src": "1444:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1453:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1453:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1456:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1456:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1446:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1446:6:37"
                              },
                              "nativeSrc": "1446:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "1446:12:37"
                            },
                            "nativeSrc": "1446:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "1446:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "1419:7:37",
                                "nodeType": "YulIdentifier",
                                "src": "1419:7:37"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "1428:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1428:9:37"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "1415:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1415:3:37"
                            },
                            "nativeSrc": "1415:23:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1415:23:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1440:2:37",
                            "nodeType": "YulLiteral",
                            "src": "1440:2:37",
                            "type": "",
                            "value": "96"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "1411:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1411:3:37"
                        },
                        "nativeSrc": "1411:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1411:32:37"
                      },
                      "nativeSrc": "1408:52:37",
                      "nodeType": "YulIf",
                      "src": "1408:52:37"
                    },
                    {
                      "nativeSrc": "1469:39:37",
                      "nodeType": "YulAssignment",
                      "src": "1469:39:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1498:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1498:9:37"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "1479:18:37",
                          "nodeType": "YulIdentifier",
                          "src": "1479:18:37"
                        },
                        "nativeSrc": "1479:29:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1479:29:37"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "1469:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1469:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1517:48:37",
                      "nodeType": "YulAssignment",
                      "src": "1517:48:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1550:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1550:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1561:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1561:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1546:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1546:3:37"
                            },
                            "nativeSrc": "1546:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1546:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "1527:18:37",
                          "nodeType": "YulIdentifier",
                          "src": "1527:18:37"
                        },
                        "nativeSrc": "1527:38:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1527:38:37"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "1517:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1517:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1574:14:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "1574:14:37",
                      "value": {
                        "kind": "number",
                        "nativeSrc": "1587:1:37",
                        "nodeType": "YulLiteral",
                        "src": "1587:1:37",
                        "type": "",
                        "value": "0"
                      },
                      "variables": [
                        {
                          "name": "value",
                          "nativeSrc": "1578:5:37",
                          "nodeType": "YulTypedName",
                          "src": "1578:5:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1597:41:37",
                      "nodeType": "YulAssignment",
                      "src": "1597:41:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "1623:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1623:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1634:2:37",
                                "nodeType": "YulLiteral",
                                "src": "1634:2:37",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "1619:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1619:3:37"
                            },
                            "nativeSrc": "1619:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1619:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "calldataload",
                          "nativeSrc": "1606:12:37",
                          "nodeType": "YulIdentifier",
                          "src": "1606:12:37"
                        },
                        "nativeSrc": "1606:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1606:32:37"
                      },
                      "variableNames": [
                        {
                          "name": "value",
                          "nativeSrc": "1597:5:37",
                          "nodeType": "YulIdentifier",
                          "src": "1597:5:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "1647:15:37",
                      "nodeType": "YulAssignment",
                      "src": "1647:15:37",
                      "value": {
                        "name": "value",
                        "nativeSrc": "1657:5:37",
                        "nodeType": "YulIdentifier",
                        "src": "1657:5:37"
                      },
                      "variableNames": [
                        {
                          "name": "value2",
                          "nativeSrc": "1647:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1647:6:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_addresst_addresst_uint256",
                "nativeSrc": "1294:374:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1348:9:37",
                    "nodeType": "YulTypedName",
                    "src": "1348:9:37",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "1359:7:37",
                    "nodeType": "YulTypedName",
                    "src": "1359:7:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "1371:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1371:6:37",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "1379:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1379:6:37",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "1387:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1387:6:37",
                    "type": ""
                  }
                ],
                "src": "1294:374:37"
              },
              {
                "body": {
                  "nativeSrc": "1770:87:37",
                  "nodeType": "YulBlock",
                  "src": "1770:87:37",
                  "statements": [
                    {
                      "nativeSrc": "1780:26:37",
                      "nodeType": "YulAssignment",
                      "src": "1780:26:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1792:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1792:9:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1803:2:37",
                            "nodeType": "YulLiteral",
                            "src": "1803:2:37",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "1788:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1788:3:37"
                        },
                        "nativeSrc": "1788:18:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1788:18:37"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "1780:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "1780:4:37"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "1822:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "1822:9:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "1837:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1837:6:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "1845:4:37",
                                "nodeType": "YulLiteral",
                                "src": "1845:4:37",
                                "type": "",
                                "value": "0xff"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "1833:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1833:3:37"
                            },
                            "nativeSrc": "1833:17:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1833:17:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "1815:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "1815:6:37"
                        },
                        "nativeSrc": "1815:36:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1815:36:37"
                      },
                      "nativeSrc": "1815:36:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "1815:36:37"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_uint8__to_t_uint8__fromStack_reversed",
                "nativeSrc": "1673:184:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1739:9:37",
                    "nodeType": "YulTypedName",
                    "src": "1739:9:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "1750:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1750:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "1761:4:37",
                    "nodeType": "YulTypedName",
                    "src": "1761:4:37",
                    "type": ""
                  }
                ],
                "src": "1673:184:37"
              },
              {
                "body": {
                  "nativeSrc": "1932:116:37",
                  "nodeType": "YulBlock",
                  "src": "1932:116:37",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "1978:16:37",
                        "nodeType": "YulBlock",
                        "src": "1978:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "1987:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1987:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "1990:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "1990:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "1980:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "1980:6:37"
                              },
                              "nativeSrc": "1980:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "1980:12:37"
                            },
                            "nativeSrc": "1980:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "1980:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "1953:7:37",
                                "nodeType": "YulIdentifier",
                                "src": "1953:7:37"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "1962:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "1962:9:37"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "1949:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "1949:3:37"
                            },
                            "nativeSrc": "1949:23:37",
                            "nodeType": "YulFunctionCall",
                            "src": "1949:23:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "1974:2:37",
                            "nodeType": "YulLiteral",
                            "src": "1974:2:37",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "1945:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "1945:3:37"
                        },
                        "nativeSrc": "1945:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "1945:32:37"
                      },
                      "nativeSrc": "1942:52:37",
                      "nodeType": "YulIf",
                      "src": "1942:52:37"
                    },
                    {
                      "nativeSrc": "2003:39:37",
                      "nodeType": "YulAssignment",
                      "src": "2003:39:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "2032:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "2032:9:37"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "2013:18:37",
                          "nodeType": "YulIdentifier",
                          "src": "2013:18:37"
                        },
                        "nativeSrc": "2013:29:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2013:29:37"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "2003:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "2003:6:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_address",
                "nativeSrc": "1862:186:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "1898:9:37",
                    "nodeType": "YulTypedName",
                    "src": "1898:9:37",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "1909:7:37",
                    "nodeType": "YulTypedName",
                    "src": "1909:7:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "1921:6:37",
                    "nodeType": "YulTypedName",
                    "src": "1921:6:37",
                    "type": ""
                  }
                ],
                "src": "1862:186:37"
              },
              {
                "body": {
                  "nativeSrc": "2140:173:37",
                  "nodeType": "YulBlock",
                  "src": "2140:173:37",
                  "statements": [
                    {
                      "body": {
                        "nativeSrc": "2186:16:37",
                        "nodeType": "YulBlock",
                        "src": "2186:16:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "2195:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "2195:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "2198:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "2198:1:37",
                                  "type": "",
                                  "value": "0"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "2188:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "2188:6:37"
                              },
                              "nativeSrc": "2188:12:37",
                              "nodeType": "YulFunctionCall",
                              "src": "2188:12:37"
                            },
                            "nativeSrc": "2188:12:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "2188:12:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "dataEnd",
                                "nativeSrc": "2161:7:37",
                                "nodeType": "YulIdentifier",
                                "src": "2161:7:37"
                              },
                              {
                                "name": "headStart",
                                "nativeSrc": "2170:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "2170:9:37"
                              }
                            ],
                            "functionName": {
                              "name": "sub",
                              "nativeSrc": "2157:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "2157:3:37"
                            },
                            "nativeSrc": "2157:23:37",
                            "nodeType": "YulFunctionCall",
                            "src": "2157:23:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "2182:2:37",
                            "nodeType": "YulLiteral",
                            "src": "2182:2:37",
                            "type": "",
                            "value": "64"
                          }
                        ],
                        "functionName": {
                          "name": "slt",
                          "nativeSrc": "2153:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "2153:3:37"
                        },
                        "nativeSrc": "2153:32:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2153:32:37"
                      },
                      "nativeSrc": "2150:52:37",
                      "nodeType": "YulIf",
                      "src": "2150:52:37"
                    },
                    {
                      "nativeSrc": "2211:39:37",
                      "nodeType": "YulAssignment",
                      "src": "2211:39:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "2240:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "2240:9:37"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "2221:18:37",
                          "nodeType": "YulIdentifier",
                          "src": "2221:18:37"
                        },
                        "nativeSrc": "2221:29:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2221:29:37"
                      },
                      "variableNames": [
                        {
                          "name": "value0",
                          "nativeSrc": "2211:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "2211:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "2259:48:37",
                      "nodeType": "YulAssignment",
                      "src": "2259:48:37",
                      "value": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "2292:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "2292:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2303:2:37",
                                "nodeType": "YulLiteral",
                                "src": "2303:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "2288:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "2288:3:37"
                            },
                            "nativeSrc": "2288:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "2288:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "abi_decode_address",
                          "nativeSrc": "2269:18:37",
                          "nodeType": "YulIdentifier",
                          "src": "2269:18:37"
                        },
                        "nativeSrc": "2269:38:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2269:38:37"
                      },
                      "variableNames": [
                        {
                          "name": "value1",
                          "nativeSrc": "2259:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "2259:6:37"
                        }
                      ]
                    }
                  ]
                },
                "name": "abi_decode_tuple_t_addresst_address",
                "nativeSrc": "2053:260:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "2098:9:37",
                    "nodeType": "YulTypedName",
                    "src": "2098:9:37",
                    "type": ""
                  },
                  {
                    "name": "dataEnd",
                    "nativeSrc": "2109:7:37",
                    "nodeType": "YulTypedName",
                    "src": "2109:7:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "value0",
                    "nativeSrc": "2121:6:37",
                    "nodeType": "YulTypedName",
                    "src": "2121:6:37",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "2129:6:37",
                    "nodeType": "YulTypedName",
                    "src": "2129:6:37",
                    "type": ""
                  }
                ],
                "src": "2053:260:37"
              },
              {
                "body": {
                  "nativeSrc": "2373:325:37",
                  "nodeType": "YulBlock",
                  "src": "2373:325:37",
                  "statements": [
                    {
                      "nativeSrc": "2383:22:37",
                      "nodeType": "YulAssignment",
                      "src": "2383:22:37",
                      "value": {
                        "arguments": [
                          {
                            "kind": "number",
                            "nativeSrc": "2397:1:37",
                            "nodeType": "YulLiteral",
                            "src": "2397:1:37",
                            "type": "",
                            "value": "1"
                          },
                          {
                            "name": "data",
                            "nativeSrc": "2400:4:37",
                            "nodeType": "YulIdentifier",
                            "src": "2400:4:37"
                          }
                        ],
                        "functionName": {
                          "name": "shr",
                          "nativeSrc": "2393:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "2393:3:37"
                        },
                        "nativeSrc": "2393:12:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2393:12:37"
                      },
                      "variableNames": [
                        {
                          "name": "length",
                          "nativeSrc": "2383:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "2383:6:37"
                        }
                      ]
                    },
                    {
                      "nativeSrc": "2414:38:37",
                      "nodeType": "YulVariableDeclaration",
                      "src": "2414:38:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "data",
                            "nativeSrc": "2444:4:37",
                            "nodeType": "YulIdentifier",
                            "src": "2444:4:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "2450:1:37",
                            "nodeType": "YulLiteral",
                            "src": "2450:1:37",
                            "type": "",
                            "value": "1"
                          }
                        ],
                        "functionName": {
                          "name": "and",
                          "nativeSrc": "2440:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "2440:3:37"
                        },
                        "nativeSrc": "2440:12:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2440:12:37"
                      },
                      "variables": [
                        {
                          "name": "outOfPlaceEncoding",
                          "nativeSrc": "2418:18:37",
                          "nodeType": "YulTypedName",
                          "src": "2418:18:37",
                          "type": ""
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "2491:31:37",
                        "nodeType": "YulBlock",
                        "src": "2491:31:37",
                        "statements": [
                          {
                            "nativeSrc": "2493:27:37",
                            "nodeType": "YulAssignment",
                            "src": "2493:27:37",
                            "value": {
                              "arguments": [
                                {
                                  "name": "length",
                                  "nativeSrc": "2507:6:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "2507:6:37"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "2515:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "2515:4:37",
                                  "type": "",
                                  "value": "0x7f"
                                }
                              ],
                              "functionName": {
                                "name": "and",
                                "nativeSrc": "2503:3:37",
                                "nodeType": "YulIdentifier",
                                "src": "2503:3:37"
                              },
                              "nativeSrc": "2503:17:37",
                              "nodeType": "YulFunctionCall",
                              "src": "2503:17:37"
                            },
                            "variableNames": [
                              {
                                "name": "length",
                                "nativeSrc": "2493:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "2493:6:37"
                              }
                            ]
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "outOfPlaceEncoding",
                            "nativeSrc": "2471:18:37",
                            "nodeType": "YulIdentifier",
                            "src": "2471:18:37"
                          }
                        ],
                        "functionName": {
                          "name": "iszero",
                          "nativeSrc": "2464:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "2464:6:37"
                        },
                        "nativeSrc": "2464:26:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2464:26:37"
                      },
                      "nativeSrc": "2461:61:37",
                      "nodeType": "YulIf",
                      "src": "2461:61:37"
                    },
                    {
                      "body": {
                        "nativeSrc": "2581:111:37",
                        "nodeType": "YulBlock",
                        "src": "2581:111:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "2602:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "2602:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "arguments": [
                                    {
                                      "kind": "number",
                                      "nativeSrc": "2609:3:37",
                                      "nodeType": "YulLiteral",
                                      "src": "2609:3:37",
                                      "type": "",
                                      "value": "224"
                                    },
                                    {
                                      "kind": "number",
                                      "nativeSrc": "2614:10:37",
                                      "nodeType": "YulLiteral",
                                      "src": "2614:10:37",
                                      "type": "",
                                      "value": "0x4e487b71"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "shl",
                                    "nativeSrc": "2605:3:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "2605:3:37"
                                  },
                                  "nativeSrc": "2605:20:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "2605:20:37"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "2595:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "2595:6:37"
                              },
                              "nativeSrc": "2595:31:37",
                              "nodeType": "YulFunctionCall",
                              "src": "2595:31:37"
                            },
                            "nativeSrc": "2595:31:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "2595:31:37"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "2646:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "2646:1:37",
                                  "type": "",
                                  "value": "4"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "2649:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "2649:4:37",
                                  "type": "",
                                  "value": "0x22"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "2639:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "2639:6:37"
                              },
                              "nativeSrc": "2639:15:37",
                              "nodeType": "YulFunctionCall",
                              "src": "2639:15:37"
                            },
                            "nativeSrc": "2639:15:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "2639:15:37"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "2674:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "2674:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "2677:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "2677:4:37",
                                  "type": "",
                                  "value": "0x24"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "2667:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "2667:6:37"
                              },
                              "nativeSrc": "2667:15:37",
                              "nodeType": "YulFunctionCall",
                              "src": "2667:15:37"
                            },
                            "nativeSrc": "2667:15:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "2667:15:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "outOfPlaceEncoding",
                            "nativeSrc": "2537:18:37",
                            "nodeType": "YulIdentifier",
                            "src": "2537:18:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "length",
                                "nativeSrc": "2560:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "2560:6:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2568:2:37",
                                "nodeType": "YulLiteral",
                                "src": "2568:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "lt",
                              "nativeSrc": "2557:2:37",
                              "nodeType": "YulIdentifier",
                              "src": "2557:2:37"
                            },
                            "nativeSrc": "2557:14:37",
                            "nodeType": "YulFunctionCall",
                            "src": "2557:14:37"
                          }
                        ],
                        "functionName": {
                          "name": "eq",
                          "nativeSrc": "2534:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "2534:2:37"
                        },
                        "nativeSrc": "2534:38:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2534:38:37"
                      },
                      "nativeSrc": "2531:161:37",
                      "nodeType": "YulIf",
                      "src": "2531:161:37"
                    }
                  ]
                },
                "name": "extract_byte_array_length",
                "nativeSrc": "2318:380:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "data",
                    "nativeSrc": "2353:4:37",
                    "nodeType": "YulTypedName",
                    "src": "2353:4:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "length",
                    "nativeSrc": "2362:6:37",
                    "nodeType": "YulTypedName",
                    "src": "2362:6:37",
                    "type": ""
                  }
                ],
                "src": "2318:380:37"
              },
              {
                "body": {
                  "nativeSrc": "2860:188:37",
                  "nodeType": "YulBlock",
                  "src": "2860:188:37",
                  "statements": [
                    {
                      "nativeSrc": "2870:26:37",
                      "nodeType": "YulAssignment",
                      "src": "2870:26:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "2882:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "2882:9:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "2893:2:37",
                            "nodeType": "YulLiteral",
                            "src": "2893:2:37",
                            "type": "",
                            "value": "96"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "2878:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "2878:3:37"
                        },
                        "nativeSrc": "2878:18:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2878:18:37"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "2870:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "2870:4:37"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "2912:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "2912:9:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "2927:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "2927:6:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "2943:3:37",
                                        "nodeType": "YulLiteral",
                                        "src": "2943:3:37",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "2948:1:37",
                                        "nodeType": "YulLiteral",
                                        "src": "2948:1:37",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "2939:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "2939:3:37"
                                    },
                                    "nativeSrc": "2939:11:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "2939:11:37"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "2952:1:37",
                                    "nodeType": "YulLiteral",
                                    "src": "2952:1:37",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "2935:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "2935:3:37"
                                },
                                "nativeSrc": "2935:19:37",
                                "nodeType": "YulFunctionCall",
                                "src": "2935:19:37"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "2923:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "2923:3:37"
                            },
                            "nativeSrc": "2923:32:37",
                            "nodeType": "YulFunctionCall",
                            "src": "2923:32:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "2905:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "2905:6:37"
                        },
                        "nativeSrc": "2905:51:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2905:51:37"
                      },
                      "nativeSrc": "2905:51:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "2905:51:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "2976:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "2976:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "2987:2:37",
                                "nodeType": "YulLiteral",
                                "src": "2987:2:37",
                                "type": "",
                                "value": "32"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "2972:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "2972:3:37"
                            },
                            "nativeSrc": "2972:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "2972:18:37"
                          },
                          {
                            "name": "value1",
                            "nativeSrc": "2992:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "2992:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "2965:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "2965:6:37"
                        },
                        "nativeSrc": "2965:34:37",
                        "nodeType": "YulFunctionCall",
                        "src": "2965:34:37"
                      },
                      "nativeSrc": "2965:34:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "2965:34:37"
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "arguments": [
                              {
                                "name": "headStart",
                                "nativeSrc": "3019:9:37",
                                "nodeType": "YulIdentifier",
                                "src": "3019:9:37"
                              },
                              {
                                "kind": "number",
                                "nativeSrc": "3030:2:37",
                                "nodeType": "YulLiteral",
                                "src": "3030:2:37",
                                "type": "",
                                "value": "64"
                              }
                            ],
                            "functionName": {
                              "name": "add",
                              "nativeSrc": "3015:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "3015:3:37"
                            },
                            "nativeSrc": "3015:18:37",
                            "nodeType": "YulFunctionCall",
                            "src": "3015:18:37"
                          },
                          {
                            "name": "value2",
                            "nativeSrc": "3035:6:37",
                            "nodeType": "YulIdentifier",
                            "src": "3035:6:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "3008:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "3008:6:37"
                        },
                        "nativeSrc": "3008:34:37",
                        "nodeType": "YulFunctionCall",
                        "src": "3008:34:37"
                      },
                      "nativeSrc": "3008:34:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "3008:34:37"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_address_t_uint256_t_uint256__to_t_address_t_uint256_t_uint256__fromStack_reversed",
                "nativeSrc": "2703:345:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "2813:9:37",
                    "nodeType": "YulTypedName",
                    "src": "2813:9:37",
                    "type": ""
                  },
                  {
                    "name": "value2",
                    "nativeSrc": "2824:6:37",
                    "nodeType": "YulTypedName",
                    "src": "2824:6:37",
                    "type": ""
                  },
                  {
                    "name": "value1",
                    "nativeSrc": "2832:6:37",
                    "nodeType": "YulTypedName",
                    "src": "2832:6:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "2840:6:37",
                    "nodeType": "YulTypedName",
                    "src": "2840:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "2851:4:37",
                    "nodeType": "YulTypedName",
                    "src": "2851:4:37",
                    "type": ""
                  }
                ],
                "src": "2703:345:37"
              },
              {
                "body": {
                  "nativeSrc": "3154:102:37",
                  "nodeType": "YulBlock",
                  "src": "3154:102:37",
                  "statements": [
                    {
                      "nativeSrc": "3164:26:37",
                      "nodeType": "YulAssignment",
                      "src": "3164:26:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "3176:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "3176:9:37"
                          },
                          {
                            "kind": "number",
                            "nativeSrc": "3187:2:37",
                            "nodeType": "YulLiteral",
                            "src": "3187:2:37",
                            "type": "",
                            "value": "32"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "3172:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "3172:3:37"
                        },
                        "nativeSrc": "3172:18:37",
                        "nodeType": "YulFunctionCall",
                        "src": "3172:18:37"
                      },
                      "variableNames": [
                        {
                          "name": "tail",
                          "nativeSrc": "3164:4:37",
                          "nodeType": "YulIdentifier",
                          "src": "3164:4:37"
                        }
                      ]
                    },
                    {
                      "expression": {
                        "arguments": [
                          {
                            "name": "headStart",
                            "nativeSrc": "3206:9:37",
                            "nodeType": "YulIdentifier",
                            "src": "3206:9:37"
                          },
                          {
                            "arguments": [
                              {
                                "name": "value0",
                                "nativeSrc": "3221:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "3221:6:37"
                              },
                              {
                                "arguments": [
                                  {
                                    "arguments": [
                                      {
                                        "kind": "number",
                                        "nativeSrc": "3237:3:37",
                                        "nodeType": "YulLiteral",
                                        "src": "3237:3:37",
                                        "type": "",
                                        "value": "160"
                                      },
                                      {
                                        "kind": "number",
                                        "nativeSrc": "3242:1:37",
                                        "nodeType": "YulLiteral",
                                        "src": "3242:1:37",
                                        "type": "",
                                        "value": "1"
                                      }
                                    ],
                                    "functionName": {
                                      "name": "shl",
                                      "nativeSrc": "3233:3:37",
                                      "nodeType": "YulIdentifier",
                                      "src": "3233:3:37"
                                    },
                                    "nativeSrc": "3233:11:37",
                                    "nodeType": "YulFunctionCall",
                                    "src": "3233:11:37"
                                  },
                                  {
                                    "kind": "number",
                                    "nativeSrc": "3246:1:37",
                                    "nodeType": "YulLiteral",
                                    "src": "3246:1:37",
                                    "type": "",
                                    "value": "1"
                                  }
                                ],
                                "functionName": {
                                  "name": "sub",
                                  "nativeSrc": "3229:3:37",
                                  "nodeType": "YulIdentifier",
                                  "src": "3229:3:37"
                                },
                                "nativeSrc": "3229:19:37",
                                "nodeType": "YulFunctionCall",
                                "src": "3229:19:37"
                              }
                            ],
                            "functionName": {
                              "name": "and",
                              "nativeSrc": "3217:3:37",
                              "nodeType": "YulIdentifier",
                              "src": "3217:3:37"
                            },
                            "nativeSrc": "3217:32:37",
                            "nodeType": "YulFunctionCall",
                            "src": "3217:32:37"
                          }
                        ],
                        "functionName": {
                          "name": "mstore",
                          "nativeSrc": "3199:6:37",
                          "nodeType": "YulIdentifier",
                          "src": "3199:6:37"
                        },
                        "nativeSrc": "3199:51:37",
                        "nodeType": "YulFunctionCall",
                        "src": "3199:51:37"
                      },
                      "nativeSrc": "3199:51:37",
                      "nodeType": "YulExpressionStatement",
                      "src": "3199:51:37"
                    }
                  ]
                },
                "name": "abi_encode_tuple_t_address__to_t_address__fromStack_reversed",
                "nativeSrc": "3053:203:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "headStart",
                    "nativeSrc": "3123:9:37",
                    "nodeType": "YulTypedName",
                    "src": "3123:9:37",
                    "type": ""
                  },
                  {
                    "name": "value0",
                    "nativeSrc": "3134:6:37",
                    "nodeType": "YulTypedName",
                    "src": "3134:6:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "tail",
                    "nativeSrc": "3145:4:37",
                    "nodeType": "YulTypedName",
                    "src": "3145:4:37",
                    "type": ""
                  }
                ],
                "src": "3053:203:37"
              },
              {
                "body": {
                  "nativeSrc": "3309:174:37",
                  "nodeType": "YulBlock",
                  "src": "3309:174:37",
                  "statements": [
                    {
                      "nativeSrc": "3319:16:37",
                      "nodeType": "YulAssignment",
                      "src": "3319:16:37",
                      "value": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "3330:1:37",
                            "nodeType": "YulIdentifier",
                            "src": "3330:1:37"
                          },
                          {
                            "name": "y",
                            "nativeSrc": "3333:1:37",
                            "nodeType": "YulIdentifier",
                            "src": "3333:1:37"
                          }
                        ],
                        "functionName": {
                          "name": "add",
                          "nativeSrc": "3326:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "3326:3:37"
                        },
                        "nativeSrc": "3326:9:37",
                        "nodeType": "YulFunctionCall",
                        "src": "3326:9:37"
                      },
                      "variableNames": [
                        {
                          "name": "sum",
                          "nativeSrc": "3319:3:37",
                          "nodeType": "YulIdentifier",
                          "src": "3319:3:37"
                        }
                      ]
                    },
                    {
                      "body": {
                        "nativeSrc": "3366:111:37",
                        "nodeType": "YulBlock",
                        "src": "3366:111:37",
                        "statements": [
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "3387:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "3387:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "arguments": [
                                    {
                                      "kind": "number",
                                      "nativeSrc": "3394:3:37",
                                      "nodeType": "YulLiteral",
                                      "src": "3394:3:37",
                                      "type": "",
                                      "value": "224"
                                    },
                                    {
                                      "kind": "number",
                                      "nativeSrc": "3399:10:37",
                                      "nodeType": "YulLiteral",
                                      "src": "3399:10:37",
                                      "type": "",
                                      "value": "0x4e487b71"
                                    }
                                  ],
                                  "functionName": {
                                    "name": "shl",
                                    "nativeSrc": "3390:3:37",
                                    "nodeType": "YulIdentifier",
                                    "src": "3390:3:37"
                                  },
                                  "nativeSrc": "3390:20:37",
                                  "nodeType": "YulFunctionCall",
                                  "src": "3390:20:37"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "3380:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "3380:6:37"
                              },
                              "nativeSrc": "3380:31:37",
                              "nodeType": "YulFunctionCall",
                              "src": "3380:31:37"
                            },
                            "nativeSrc": "3380:31:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "3380:31:37"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "3431:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "3431:1:37",
                                  "type": "",
                                  "value": "4"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "3434:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "3434:4:37",
                                  "type": "",
                                  "value": "0x11"
                                }
                              ],
                              "functionName": {
                                "name": "mstore",
                                "nativeSrc": "3424:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "3424:6:37"
                              },
                              "nativeSrc": "3424:15:37",
                              "nodeType": "YulFunctionCall",
                              "src": "3424:15:37"
                            },
                            "nativeSrc": "3424:15:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "3424:15:37"
                          },
                          {
                            "expression": {
                              "arguments": [
                                {
                                  "kind": "number",
                                  "nativeSrc": "3459:1:37",
                                  "nodeType": "YulLiteral",
                                  "src": "3459:1:37",
                                  "type": "",
                                  "value": "0"
                                },
                                {
                                  "kind": "number",
                                  "nativeSrc": "3462:4:37",
                                  "nodeType": "YulLiteral",
                                  "src": "3462:4:37",
                                  "type": "",
                                  "value": "0x24"
                                }
                              ],
                              "functionName": {
                                "name": "revert",
                                "nativeSrc": "3452:6:37",
                                "nodeType": "YulIdentifier",
                                "src": "3452:6:37"
                              },
                              "nativeSrc": "3452:15:37",
                              "nodeType": "YulFunctionCall",
                              "src": "3452:15:37"
                            },
                            "nativeSrc": "3452:15:37",
                            "nodeType": "YulExpressionStatement",
                            "src": "3452:15:37"
                          }
                        ]
                      },
                      "condition": {
                        "arguments": [
                          {
                            "name": "x",
                            "nativeSrc": "3350:1:37",
                            "nodeType": "YulIdentifier",
                            "src": "3350:1:37"
                          },
                          {
                            "name": "sum",
                            "nativeSrc": "3353:3:37",
                            "nodeType": "YulIdentifier",
                            "src": "3353:3:37"
                          }
                        ],
                        "functionName": {
                          "name": "gt",
                          "nativeSrc": "3347:2:37",
                          "nodeType": "YulIdentifier",
                          "src": "3347:2:37"
                        },
                        "nativeSrc": "3347:10:37",
                        "nodeType": "YulFunctionCall",
                        "src": "3347:10:37"
                      },
                      "nativeSrc": "3344:133:37",
                      "nodeType": "YulIf",
                      "src": "3344:133:37"
                    }
                  ]
                },
                "name": "checked_add_t_uint256",
                "nativeSrc": "3261:222:37",
                "nodeType": "YulFunctionDefinition",
                "parameters": [
                  {
                    "name": "x",
                    "nativeSrc": "3292:1:37",
                    "nodeType": "YulTypedName",
                    "src": "3292:1:37",
                    "type": ""
                  },
                  {
                    "name": "y",
                    "nativeSrc": "3295:1:37",
                    "nodeType": "YulTypedName",
                    "src": "3295:1:37",
                    "type": ""
                  }
                ],
                "returnVariables": [
                  {
                    "name": "sum",
                    "nativeSrc": "3301:3:37",
                    "nodeType": "YulTypedName",
                    "src": "3301:3:37",
                    "type": ""
                  }
                ],
                "src": "3261:222:37"
              }
            ]
          },
          "contents": "{\n    { }\n    function abi_encode_tuple_t_string_memory_ptr__to_t_string_memory_ptr__fromStack_reversed(headStart, value0) -> tail\n    {\n        mstore(headStart, 32)\n        let length := mload(value0)\n        mstore(add(headStart, 32), length)\n        mcopy(add(headStart, 64), add(value0, 32), length)\n        mstore(add(add(headStart, length), 64), 0)\n        tail := add(add(headStart, and(add(length, 31), not(31))), 64)\n    }\n    function abi_decode_address(offset) -> value\n    {\n        value := calldataload(offset)\n        if iszero(eq(value, and(value, sub(shl(160, 1), 1)))) { revert(0, 0) }\n    }\n    function abi_decode_tuple_t_addresst_uint256(headStart, dataEnd) -> value0, value1\n    {\n        if slt(sub(dataEnd, headStart), 64) { revert(0, 0) }\n        value0 := abi_decode_address(headStart)\n        let value := 0\n        value := calldataload(add(headStart, 32))\n        value1 := value\n    }\n    function abi_encode_tuple_t_bool__to_t_bool__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, iszero(iszero(value0)))\n    }\n    function abi_encode_tuple_t_uint256__to_t_uint256__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, value0)\n    }\n    function abi_decode_tuple_t_addresst_addresst_uint256(headStart, dataEnd) -> value0, value1, value2\n    {\n        if slt(sub(dataEnd, headStart), 96) { revert(0, 0) }\n        value0 := abi_decode_address(headStart)\n        value1 := abi_decode_address(add(headStart, 32))\n        let value := 0\n        value := calldataload(add(headStart, 64))\n        value2 := value\n    }\n    function abi_encode_tuple_t_uint8__to_t_uint8__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, 0xff))\n    }\n    function abi_decode_tuple_t_address(headStart, dataEnd) -> value0\n    {\n        if slt(sub(dataEnd, headStart), 32) { revert(0, 0) }\n        value0 := abi_decode_address(headStart)\n    }\n    function abi_decode_tuple_t_addresst_address(headStart, dataEnd) -> value0, value1\n    {\n        if slt(sub(dataEnd, headStart), 64) { revert(0, 0) }\n        value0 := abi_decode_address(headStart)\n        value1 := abi_decode_address(add(headStart, 32))\n    }\n    function extract_byte_array_length(data) -> length\n    {\n        length := shr(1, data)\n        let outOfPlaceEncoding := and(data, 1)\n        if iszero(outOfPlaceEncoding) { length := and(length, 0x7f) }\n        if eq(outOfPlaceEncoding, lt(length, 32))\n        {\n            mstore(0, shl(224, 0x4e487b71))\n            mstore(4, 0x22)\n            revert(0, 0x24)\n        }\n    }\n    function abi_encode_tuple_t_address_t_uint256_t_uint256__to_t_address_t_uint256_t_uint256__fromStack_reversed(headStart, value2, value1, value0) -> tail\n    {\n        tail := add(headStart, 96)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n        mstore(add(headStart, 32), value1)\n        mstore(add(headStart, 64), value2)\n    }\n    function abi_encode_tuple_t_address__to_t_address__fromStack_reversed(headStart, value0) -> tail\n    {\n        tail := add(headStart, 32)\n        mstore(headStart, and(value0, sub(shl(160, 1), 1)))\n    }\n    function checked_add_t_uint256(x, y) -> sum\n    {\n        sum := add(x, y)\n        if gt(x, sum)\n        {\n            mstore(0, shl(224, 0x4e487b71))\n            mstore(4, 0x11)\n            revert(0, 0x24)\n        }\n    }\n}",
          "id": 37,
          "language": "Yul",
          "name": "#utility.yul"
        }
      ],
      "immutableReferences": {
        "5514": [
          {
            "length": 32,
            "start": 268
          }
        ]
      },
      "linkReferences": {},
      "object": "608060405234801561000f575f5ffd5b506004361061009b575f3560e01c806340c10f191161006357806340c10f191461013657806370a082311461014b57806395d89b4114610173578063a9059cbb1461017b578063dd62ed3e1461018e575f5ffd5b806306fdde031461009f578063095ea7b3146100bd57806318160ddd146100e057806323b872dd146100f2578063313ce56714610105575b5f5ffd5b6100a76101c6565b6040516100b491906105d8565b60405180910390f35b6100d06100cb366004610628565b610256565b60405190151581526020016100b4565b6002545b6040519081526020016100b4565b6100d0610100366004610650565b61026f565b60405160ff7f00000000000000000000000000000000000000000000000000000000000000001681526020016100b4565b610149610144366004610628565b610292565b005b6100e461015936600461068a565b6001600160a01b03165f9081526020819052604090205490565b6100a76102a0565b6100d0610189366004610628565b6102af565b6100e461019c3660046106aa565b6001600160a01b039182165f90815260016020908152604080832093909416825291909152205490565b6060600380546101d5906106db565b80601f0160208091040260200160405190810160405280929190818152602001828054610201906106db565b801561024c5780601f106102235761010080835404028352916020019161024c565b820191905f5260205f20905b81548152906001019060200180831161022f57829003601f168201915b5050505050905090565b5f336102638185856102bc565b60019150505b92915050565b5f3361027c8582856102ce565b61028785858561034f565b506001949350505050565b61029c82826103ac565b5050565b6060600480546101d5906106db565b5f3361026381858561034f565b6102c983838360016103e0565b505050565b6001600160a01b038381165f908152600160209081526040808320938616835292905220545f19811015610349578181101561033b57604051637dc7a0d960e11b81526001600160a01b038416600482015260248101829052604481018390526064015b60405180910390fd5b61034984848484035f6103e0565b50505050565b6001600160a01b03831661037857604051634b637e8f60e11b81525f6004820152602401610332565b6001600160a01b0382166103a15760405163ec442f0560e01b81525f6004820152602401610332565b6102c98383836104b2565b6001600160a01b0382166103d55760405163ec442f0560e01b81525f6004820152602401610332565b61029c5f83836104b2565b6001600160a01b0384166104095760405163e602df0560e01b81525f6004820152602401610332565b6001600160a01b03831661043257604051634a1406b160e11b81525f6004820152602401610332565b6001600160a01b038085165f908152600160209081526040808320938716835292905220829055801561034957826001600160a01b0316846001600160a01b03167f8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925846040516104a491815260200190565b60405180910390a350505050565b6001600160a01b0383166104dc578060025f8282546104d19190610713565b9091555061054c9050565b6001600160a01b0383165f908152602081905260409020548181101561052e5760405163391434e360e21b81526001600160a01b03851660048201526024810182905260448101839052606401610332565b6001600160a01b0384165f9081526020819052604090209082900390555b6001600160a01b03821661056857600280548290039055610586565b6001600160a01b0382165f9081526020819052604090208054820190555b816001600160a01b0316836001600160a01b03167fddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef836040516105cb91815260200190565b60405180910390a3505050565b602081525f82518060208401528060208501604085015e5f604082850101526040601f19601f83011684010191505092915050565b80356001600160a01b0381168114610623575f5ffd5b919050565b5f5f60408385031215610639575f5ffd5b6106428361060d565b946020939093013593505050565b5f5f5f60608486031215610662575f5ffd5b61066b8461060d565b92506106796020850161060d565b929592945050506040919091013590565b5f6020828403121561069a575f5ffd5b6106a38261060d565b9392505050565b5f5f604083850312156106bb575f5ffd5b6106c48361060d565b91506106d26020840161060d565b90509250929050565b600181811c908216806106ef57607f821691505b60208210810361070d57634e487b7160e01b5f52602260045260245ffd5b50919050565b8082018082111561026957634e487b7160e01b5f52601160045260245ffdfea264697066735822122091f01648ade7494fcfaedf746e51d8b1d30b2417e7f17fee8b715ee743e6b06d64736f6c634300081c0033",
      "opcodes": "PUSH1 0x80 PUSH1 0x40 MSTORE CALLVALUE DUP1 ISZERO PUSH2 0xF JUMPI PUSH0 PUSH0 REVERT JUMPDEST POP PUSH1 0x4 CALLDATASIZE LT PUSH2 0x9B JUMPI PUSH0 CALLDATALOAD PUSH1 0xE0 SHR DUP1 PUSH4 0x40C10F19 GT PUSH2 0x63 JUMPI DUP1 PUSH4 0x40C10F19 EQ PUSH2 0x136 JUMPI DUP1 PUSH4 0x70A08231 EQ PUSH2 0x14B JUMPI DUP1 PUSH4 0x95D89B41 EQ PUSH2 0x173 JUMPI DUP1 PUSH4 0xA9059CBB EQ PUSH2 0x17B JUMPI DUP1 PUSH4 0xDD62ED3E EQ PUSH2 0x18E JUMPI PUSH0 PUSH0 REVERT JUMPDEST DUP1 PUSH4 0x6FDDE03 EQ PUSH2 0x9F JUMPI DUP1 PUSH4 0x95EA7B3 EQ PUSH2 0xBD JUMPI DUP1 PUSH4 0x18160DDD EQ PUSH2 0xE0 JUMPI DUP1 PUSH4 0x23B872DD EQ PUSH2 0xF2 JUMPI DUP1 PUSH4 0x313CE567 EQ PUSH2 0x105 JUMPI JUMPDEST PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0xA7 PUSH2 0x1C6 JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH2 0xB4 SWAP2 SWAP1 PUSH2 0x5D8 JUMP JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 RETURN JUMPDEST PUSH2 0xD0 PUSH2 0xCB CALLDATASIZE PUSH1 0x4 PUSH2 0x628 JUMP JUMPDEST PUSH2 0x256 JUMP JUMPDEST PUSH1 0x40 MLOAD SWAP1 ISZERO ISZERO DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0xB4 JUMP JUMPDEST PUSH1 0x2 SLOAD JUMPDEST PUSH1 0x40 MLOAD SWAP1 DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0xB4 JUMP JUMPDEST PUSH2 0xD0 PUSH2 0x100 CALLDATASIZE PUSH1 0x4 PUSH2 0x650 JUMP JUMPDEST PUSH2 0x26F JUMP JUMPDEST PUSH1 0x40 MLOAD PUSH1 0xFF PUSH32 0x0 AND DUP2 MSTORE PUSH1 0x20 ADD PUSH2 0xB4 JUMP JUMPDEST PUSH2 0x149 PUSH2 0x144 CALLDATASIZE PUSH1 0x4 PUSH2 0x628 JUMP JUMPDEST PUSH2 0x292 JUMP JUMPDEST STOP JUMPDEST PUSH2 0xE4 PUSH2 0x159 CALLDATASIZE PUSH1 0x4 PUSH2 0x68A JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x20 DUP2 SWAP1 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD SWAP1 JUMP JUMPDEST PUSH2 0xA7 PUSH2 0x2A0 JUMP JUMPDEST PUSH2 0xD0 PUSH2 0x189 CALLDATASIZE PUSH1 0x4 PUSH2 0x628 JUMP JUMPDEST PUSH2 0x2AF JUMP JUMPDEST PUSH2 0xE4 PUSH2 0x19C CALLDATASIZE PUSH1 0x4 PUSH2 0x6AA JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB SWAP2 DUP3 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x1 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 SWAP4 SWAP1 SWAP5 AND DUP3 MSTORE SWAP2 SWAP1 SWAP2 MSTORE KECCAK256 SLOAD SWAP1 JUMP JUMPDEST PUSH1 0x60 PUSH1 0x3 DUP1 SLOAD PUSH2 0x1D5 SWAP1 PUSH2 0x6DB JUMP JUMPDEST DUP1 PUSH1 0x1F ADD PUSH1 0x20 DUP1 SWAP2 DIV MUL PUSH1 0x20 ADD PUSH1 0x40 MLOAD SWAP1 DUP2 ADD PUSH1 0x40 MSTORE DUP1 SWAP3 SWAP2 SWAP1 DUP2 DUP2 MSTORE PUSH1 0x20 ADD DUP3 DUP1 SLOAD PUSH2 0x201 SWAP1 PUSH2 0x6DB JUMP JUMPDEST DUP1 ISZERO PUSH2 0x24C JUMPI DUP1 PUSH1 0x1F LT PUSH2 0x223 JUMPI PUSH2 0x100 DUP1 DUP4 SLOAD DIV MUL DUP4 MSTORE SWAP2 PUSH1 0x20 ADD SWAP2 PUSH2 0x24C JUMP JUMPDEST DUP3 ADD SWAP2 SWAP1 PUSH0 MSTORE PUSH1 0x20 PUSH0 KECCAK256 SWAP1 JUMPDEST DUP2 SLOAD DUP2 MSTORE SWAP1 PUSH1 0x1 ADD SWAP1 PUSH1 0x20 ADD DUP1 DUP4 GT PUSH2 0x22F JUMPI DUP3 SWAP1 SUB PUSH1 0x1F AND DUP3 ADD SWAP2 JUMPDEST POP POP POP POP POP SWAP1 POP SWAP1 JUMP JUMPDEST PUSH0 CALLER PUSH2 0x263 DUP2 DUP6 DUP6 PUSH2 0x2BC JUMP JUMPDEST PUSH1 0x1 SWAP2 POP POP JUMPDEST SWAP3 SWAP2 POP POP JUMP JUMPDEST PUSH0 CALLER PUSH2 0x27C DUP6 DUP3 DUP6 PUSH2 0x2CE JUMP JUMPDEST PUSH2 0x287 DUP6 DUP6 DUP6 PUSH2 0x34F JUMP JUMPDEST POP PUSH1 0x1 SWAP5 SWAP4 POP POP POP POP JUMP JUMPDEST PUSH2 0x29C DUP3 DUP3 PUSH2 0x3AC JUMP JUMPDEST POP POP JUMP JUMPDEST PUSH1 0x60 PUSH1 0x4 DUP1 SLOAD PUSH2 0x1D5 SWAP1 PUSH2 0x6DB JUMP JUMPDEST PUSH0 CALLER PUSH2 0x263 DUP2 DUP6 DUP6 PUSH2 0x34F JUMP JUMPDEST PUSH2 0x2C9 DUP4 DUP4 DUP4 PUSH1 0x1 PUSH2 0x3E0 JUMP JUMPDEST POP POP POP JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 DUP2 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x1 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 SWAP4 DUP7 AND DUP4 MSTORE SWAP3 SWAP1 MSTORE KECCAK256 SLOAD PUSH0 NOT DUP2 LT ISZERO PUSH2 0x349 JUMPI DUP2 DUP2 LT ISZERO PUSH2 0x33B JUMPI PUSH1 0x40 MLOAD PUSH4 0x7DC7A0D9 PUSH1 0xE1 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP5 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 DUP2 ADD DUP3 SWAP1 MSTORE PUSH1 0x44 DUP2 ADD DUP4 SWAP1 MSTORE PUSH1 0x64 ADD JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 REVERT JUMPDEST PUSH2 0x349 DUP5 DUP5 DUP5 DUP5 SUB PUSH0 PUSH2 0x3E0 JUMP JUMPDEST POP POP POP POP JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND PUSH2 0x378 JUMPI PUSH1 0x40 MLOAD PUSH4 0x4B637E8F PUSH1 0xE1 SHL DUP2 MSTORE PUSH0 PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x332 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH2 0x3A1 JUMPI PUSH1 0x40 MLOAD PUSH4 0xEC442F05 PUSH1 0xE0 SHL DUP2 MSTORE PUSH0 PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x332 JUMP JUMPDEST PUSH2 0x2C9 DUP4 DUP4 DUP4 PUSH2 0x4B2 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH2 0x3D5 JUMPI PUSH1 0x40 MLOAD PUSH4 0xEC442F05 PUSH1 0xE0 SHL DUP2 MSTORE PUSH0 PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x332 JUMP JUMPDEST PUSH2 0x29C PUSH0 DUP4 DUP4 PUSH2 0x4B2 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP5 AND PUSH2 0x409 JUMPI PUSH1 0x40 MLOAD PUSH4 0xE602DF05 PUSH1 0xE0 SHL DUP2 MSTORE PUSH0 PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x332 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND PUSH2 0x432 JUMPI PUSH1 0x40 MLOAD PUSH4 0x4A1406B1 PUSH1 0xE1 SHL DUP2 MSTORE PUSH0 PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 ADD PUSH2 0x332 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP1 DUP6 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x1 PUSH1 0x20 SWAP1 DUP2 MSTORE PUSH1 0x40 DUP1 DUP4 KECCAK256 SWAP4 DUP8 AND DUP4 MSTORE SWAP3 SWAP1 MSTORE KECCAK256 DUP3 SWAP1 SSTORE DUP1 ISZERO PUSH2 0x349 JUMPI DUP3 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP5 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH32 0x8C5BE1E5EBEC7D5BD14F71427D1E84F3DD0314C0F7B2291E5B200AC8C7C3B925 DUP5 PUSH1 0x40 MLOAD PUSH2 0x4A4 SWAP2 DUP2 MSTORE PUSH1 0x20 ADD SWAP1 JUMP JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG3 POP POP POP POP JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND PUSH2 0x4DC JUMPI DUP1 PUSH1 0x2 PUSH0 DUP3 DUP3 SLOAD PUSH2 0x4D1 SWAP2 SWAP1 PUSH2 0x713 JUMP JUMPDEST SWAP1 SWAP2 SSTORE POP PUSH2 0x54C SWAP1 POP JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP4 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x20 DUP2 SWAP1 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SLOAD DUP2 DUP2 LT ISZERO PUSH2 0x52E JUMPI PUSH1 0x40 MLOAD PUSH4 0x391434E3 PUSH1 0xE2 SHL DUP2 MSTORE PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP6 AND PUSH1 0x4 DUP3 ADD MSTORE PUSH1 0x24 DUP2 ADD DUP3 SWAP1 MSTORE PUSH1 0x44 DUP2 ADD DUP4 SWAP1 MSTORE PUSH1 0x64 ADD PUSH2 0x332 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP5 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x20 DUP2 SWAP1 MSTORE PUSH1 0x40 SWAP1 KECCAK256 SWAP1 DUP3 SWAP1 SUB SWAP1 SSTORE JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH2 0x568 JUMPI PUSH1 0x2 DUP1 SLOAD DUP3 SWAP1 SUB SWAP1 SSTORE PUSH2 0x586 JUMP JUMPDEST PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP3 AND PUSH0 SWAP1 DUP2 MSTORE PUSH1 0x20 DUP2 SWAP1 MSTORE PUSH1 0x40 SWAP1 KECCAK256 DUP1 SLOAD DUP3 ADD SWAP1 SSTORE JUMPDEST DUP2 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND DUP4 PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB AND PUSH32 0xDDF252AD1BE2C89B69C2B068FC378DAA952BA7F163C4A11628F55A4DF523B3EF DUP4 PUSH1 0x40 MLOAD PUSH2 0x5CB SWAP2 DUP2 MSTORE PUSH1 0x20 ADD SWAP1 JUMP JUMPDEST PUSH1 0x40 MLOAD DUP1 SWAP2 SUB SWAP1 LOG3 POP POP POP JUMP JUMPDEST PUSH1 0x20 DUP2 MSTORE PUSH0 DUP3 MLOAD DUP1 PUSH1 0x20 DUP5 ADD MSTORE DUP1 PUSH1 0x20 DUP6 ADD PUSH1 0x40 DUP6 ADD MCOPY PUSH0 PUSH1 0x40 DUP3 DUP6 ADD ADD MSTORE PUSH1 0x40 PUSH1 0x1F NOT PUSH1 0x1F DUP4 ADD AND DUP5 ADD ADD SWAP2 POP POP SWAP3 SWAP2 POP POP JUMP JUMPDEST DUP1 CALLDATALOAD PUSH1 0x1 PUSH1 0x1 PUSH1 0xA0 SHL SUB DUP2 AND DUP2 EQ PUSH2 0x623 JUMPI PUSH0 PUSH0 REVERT JUMPDEST SWAP2 SWAP1 POP JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x639 JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x642 DUP4 PUSH2 0x60D JUMP JUMPDEST SWAP5 PUSH1 0x20 SWAP4 SWAP1 SWAP4 ADD CALLDATALOAD SWAP4 POP POP POP JUMP JUMPDEST PUSH0 PUSH0 PUSH0 PUSH1 0x60 DUP5 DUP7 SUB SLT ISZERO PUSH2 0x662 JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x66B DUP5 PUSH2 0x60D JUMP JUMPDEST SWAP3 POP PUSH2 0x679 PUSH1 0x20 DUP6 ADD PUSH2 0x60D JUMP JUMPDEST SWAP3 SWAP6 SWAP3 SWAP5 POP POP POP PUSH1 0x40 SWAP2 SWAP1 SWAP2 ADD CALLDATALOAD SWAP1 JUMP JUMPDEST PUSH0 PUSH1 0x20 DUP3 DUP5 SUB SLT ISZERO PUSH2 0x69A JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x6A3 DUP3 PUSH2 0x60D JUMP JUMPDEST SWAP4 SWAP3 POP POP POP JUMP JUMPDEST PUSH0 PUSH0 PUSH1 0x40 DUP4 DUP6 SUB SLT ISZERO PUSH2 0x6BB JUMPI PUSH0 PUSH0 REVERT JUMPDEST PUSH2 0x6C4 DUP4 PUSH2 0x60D JUMP JUMPDEST SWAP2 POP PUSH2 0x6D2 PUSH1 0x20 DUP5 ADD PUSH2 0x60D JUMP JUMPDEST SWAP1 POP SWAP3 POP SWAP3 SWAP1 POP JUMP JUMPDEST PUSH1 0x1 DUP2 DUP2 SHR SWAP1 DUP3 AND DUP1 PUSH2 0x6EF JUMPI PUSH1 0x7F DUP3 AND SWAP2 POP JUMPDEST PUSH1 0x20 DUP3 LT DUP2 SUB PUSH2 0x70D JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x22 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT JUMPDEST POP SWAP2 SWAP1 POP JUMP JUMPDEST DUP1 DUP3 ADD DUP1 DUP3 GT ISZERO PUSH2 0x269 JUMPI PUSH4 0x4E487B71 PUSH1 0xE0 SHL PUSH0 MSTORE PUSH1 0x11 PUSH1 0x4 MSTORE PUSH1 0x24 PUSH0 REVERT INVALID LOG2 PUSH5 0x6970667358 0x22 SLT KECCAK256 SWAP2 CREATE AND BASEFEE 0xAD 0xE7 BLOBHASH 0x4F 0xCF 0xAE 0xDF PUSH21 0x6E51D8B1D30B2417E7F17FEE8B715EE743E6B06D64 PUSH20 0x6F6C634300081C00330000000000000000000000 ",
      "sourceMap": "246:488:32:-:0;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;1760:89:18;;;:::i;:::-;;;;;;;:::i;:::-;;;;;;;;3902:186;;;;;;:::i;:::-;;:::i;:::-;;;1085:14:37;;1078:22;1060:41;;1048:2;1033:18;3902:186:18;920:187:37;2803:97:18;2881:12;;2803:97;;;1258:25:37;;;1246:2;1231:18;2803:97:18;1112:177:37;4680:244:18;;;;;;:::i;:::-;;:::i;466:92:32:-;;;1845:4:37;541:9:32;1833:17:37;1815:36;;1803:2;1788:18;466:92:32;1673:184:37;644:87:32;;;;;;:::i;:::-;;:::i;:::-;;2933:116:18;;;;;;:::i;:::-;-1:-1:-1;;;;;3024:18:18;2998:7;3024:18;;;;;;;;;;;;2933:116;1962:93;;;:::i;3244:178::-;;;;;;:::i;:::-;;:::i;3455:140::-;;;;;;:::i;:::-;-1:-1:-1;;;;;3561:18:18;;;3535:7;3561:18;;;:11;:18;;;;;;;;:27;;;;;;;;;;;;;3455:140;1760:89;1805:13;1837:5;1830:12;;;;;:::i;:::-;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;:::i;:::-;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;;1760:89;:::o;3902:186::-;3975:4;735:10:23;4029:31:18;735:10:23;4045:7:18;4054:5;4029:8;:31::i;:::-;4077:4;4070:11;;;3902:186;;;;;:::o;4680:244::-;4767:4;735:10:23;4823:37:18;4839:4;735:10:23;4854:5:18;4823:15;:37::i;:::-;4870:26;4880:4;4886:2;4890:5;4870:9;:26::i;:::-;-1:-1:-1;4913:4:18;;4680:244;-1:-1:-1;;;;4680:244:18:o;644:87:32:-;706:17;712:2;716:6;706:5;:17::i;:::-;644:87;;:::o;1962:93:18:-;2009:13;2041:7;2034:14;;;;;:::i;3244:178::-;3313:4;735:10:23;3367:27:18;735:10:23;3384:2:18;3388:5;3367:9;:27::i;8630:128::-;8714:37;8723:5;8730:7;8739:5;8746:4;8714:8;:37::i;:::-;8630:128;;;:::o;10321:476::-;-1:-1:-1;;;;;3561:18:18;;;10420:24;3561:18;;;:11;:18;;;;;;;;:27;;;;;;;;;;-1:-1:-1;;10486:36:18;;10482:309;;;10561:5;10542:16;:24;10538:130;;;10593:60;;-1:-1:-1;;;10593:60:18;;-1:-1:-1;;;;;2923:32:37;;10593:60:18;;;2905:51:37;2972:18;;;2965:34;;;3015:18;;;3008:34;;;2878:18;;10593:60:18;;;;;;;;10538:130;10709:57;10718:5;10725:7;10753:5;10734:16;:24;10760:5;10709:8;:57::i;:::-;10410:387;10321:476;;;:::o;5297:300::-;-1:-1:-1;;;;;5380:18:18;;5376:86;;5421:30;;-1:-1:-1;;;5421:30:18;;5448:1;5421:30;;;3199:51:37;3172:18;;5421:30:18;3053:203:37;5376:86:18;-1:-1:-1;;;;;5475:16:18;;5471:86;;5514:32;;-1:-1:-1;;;5514:32:18;;5543:1;5514:32;;;3199:51:37;3172:18;;5514:32:18;3053:203:37;5471:86:18;5566:24;5574:4;5580:2;5584:5;5566:7;:24::i;7362:208::-;-1:-1:-1;;;;;7432:21:18;;7428:91;;7476:32;;-1:-1:-1;;;7476:32:18;;7505:1;7476:32;;;3199:51:37;3172:18;;7476:32:18;3053:203:37;7428:91:18;7528:35;7544:1;7548:7;7557:5;7528:7;:35::i;9607:432::-;-1:-1:-1;;;;;9719:19:18;;9715:89;;9761:32;;-1:-1:-1;;;9761:32:18;;9790:1;9761:32;;;3199:51:37;3172:18;;9761:32:18;3053:203:37;9715:89:18;-1:-1:-1;;;;;9817:21:18;;9813:90;;9861:31;;-1:-1:-1;;;9861:31:18;;9889:1;9861:31;;;3199:51:37;3172:18;;9861:31:18;3053:203:37;9813:90:18;-1:-1:-1;;;;;9912:18:18;;;;;;;:11;:18;;;;;;;;:27;;;;;;;;;:35;;;9957:76;;;;10007:7;-1:-1:-1;;;;;9991:31:18;10000:5;-1:-1:-1;;;;;9991:31:18;;10016:5;9991:31;;;;1258:25:37;;1246:2;1231:18;;1112:177;9991:31:18;;;;;;;;9607:432;;;;:::o;5912:1107::-;-1:-1:-1;;;;;6001:18:18;;5997:540;;6153:5;6137:12;;:21;;;;;;;:::i;:::-;;;;-1:-1:-1;5997:540:18;;-1:-1:-1;5997:540:18;;-1:-1:-1;;;;;6211:15:18;;6189:19;6211:15;;;;;;;;;;;6244:19;;;6240:115;;;6290:50;;-1:-1:-1;;;6290:50:18;;-1:-1:-1;;;;;2923:32:37;;6290:50:18;;;2905:51:37;2972:18;;;2965:34;;;3015:18;;;3008:34;;;2878:18;;6290:50:18;2703:345:37;6240:115:18;-1:-1:-1;;;;;6475:15:18;;:9;:15;;;;;;;;;;6493:19;;;;6475:37;;5997:540;-1:-1:-1;;;;;6551:16:18;;6547:425;;6714:12;:21;;;;;;;6547:425;;;-1:-1:-1;;;;;6925:13:18;;:9;:13;;;;;;;;;;:22;;;;;;6547:425;7002:2;-1:-1:-1;;;;;6987:25:18;6996:4;-1:-1:-1;;;;;6987:25:18;;7006:5;6987:25;;;;1258::37;;1246:2;1231:18;;1112:177;6987:25:18;;;;;;;;5912:1107;;;:::o;14:418:37:-;163:2;152:9;145:21;126:4;195:6;189:13;238:6;233:2;222:9;218:18;211:34;297:6;292:2;284:6;280:15;275:2;264:9;260:18;254:50;353:1;348:2;339:6;328:9;324:22;320:31;313:42;423:2;416;412:7;407:2;399:6;395:15;391:29;380:9;376:45;372:54;364:62;;;14:418;;;;:::o;437:173::-;505:20;;-1:-1:-1;;;;;554:31:37;;544:42;;534:70;;600:1;597;590:12;534:70;437:173;;;:::o;615:300::-;683:6;691;744:2;732:9;723:7;719:23;715:32;712:52;;;760:1;757;750:12;712:52;783:29;802:9;783:29;:::i;:::-;773:39;881:2;866:18;;;;853:32;;-1:-1:-1;;;615:300:37:o;1294:374::-;1371:6;1379;1387;1440:2;1428:9;1419:7;1415:23;1411:32;1408:52;;;1456:1;1453;1446:12;1408:52;1479:29;1498:9;1479:29;:::i;:::-;1469:39;;1527:38;1561:2;1550:9;1546:18;1527:38;:::i;:::-;1294:374;;1517:48;;-1:-1:-1;;;1634:2:37;1619:18;;;;1606:32;;1294:374::o;1862:186::-;1921:6;1974:2;1962:9;1953:7;1949:23;1945:32;1942:52;;;1990:1;1987;1980:12;1942:52;2013:29;2032:9;2013:29;:::i;:::-;2003:39;1862:186;-1:-1:-1;;;1862:186:37:o;2053:260::-;2121:6;2129;2182:2;2170:9;2161:7;2157:23;2153:32;2150:52;;;2198:1;2195;2188:12;2150:52;2221:29;2240:9;2221:29;:::i;:::-;2211:39;;2269:38;2303:2;2292:9;2288:18;2269:38;:::i;:::-;2259:48;;2053:260;;;;;:::o;2318:380::-;2397:1;2393:12;;;;2440;;;2461:61;;2515:4;2507:6;2503:17;2493:27;;2461:61;2568:2;2560:6;2557:14;2537:18;2534:38;2531:161;;2614:10;2609:3;2605:20;2602:1;2595:31;2649:4;2646:1;2639:15;2677:4;2674:1;2667:15;2531:161;;2318:380;;;:::o;3261:222::-;3326:9;;;3347:10;;;3344:133;;;3399:10;3394:3;3390:20;3387:1;3380:31;3434:4;3431:1;3424:15;3462:4;3459:1;3452:15"
    },
    "gasEstimates": {
      "creation": {
        "codeDepositCost": "379200",
        "executionCost": "infinite",
        "totalCost": "infinite"
      },
      "external": {
        "allowance(address,address)": "infinite",
        "approve(address,uint256)": "24734",
        "balanceOf(address)": "2559",
        "decimals()": "infinite",
        "mint(address,uint256)": "infinite",
        "name()": "infinite",
        "symbol()": "infinite",
        "totalSupply()": "2325",
        "transfer(address,uint256)": "51281",
        "transferFrom(address,address,uint256)": "infinite"
      }
    },
    "methodIdentifiers": {
      "allowance(address,address)": "dd62ed3e",
      "approve(address,uint256)": "095ea7b3",
      "balanceOf(address)": "70a08231",
      "decimals()": "313ce567",
      "mint(address,uint256)": "40c10f19",
      "name()": "06fdde03",
      "symbol()": "95d89b41",
      "totalSupply()": "18160ddd",
      "transfer(address,uint256)": "a9059cbb",
      "transferFrom(address,address,uint256)": "23b872dd"
    }
  },
  "metadata": "{\"compiler\":{\"version\":\"0.8.28+commit.7893614a\"},\"language\":\"Solidity\",\"output\":{\"abi\":[{\"inputs\":[{\"internalType\":\"string\",\"name\":\"name_\",\"type\":\"string\"},{\"internalType\":\"string\",\"name\":\"symbol_\",\"type\":\"string\"},{\"internalType\":\"uint8\",\"name\":\"decimals_\",\"type\":\"uint8\"}],\"stateMutability\":\"nonpayable\",\"type\":\"constructor\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"spender\",\"type\":\"address\"},{\"internalType\":\"uint256\",\"name\":\"allowance\",\"type\":\"uint256\"},{\"internalType\":\"uint256\",\"name\":\"needed\",\"type\":\"uint256\"}],\"name\":\"ERC20InsufficientAllowance\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"sender\",\"type\":\"address\"},{\"internalType\":\"uint256\",\"name\":\"balance\",\"type\":\"uint256\"},{\"internalType\":\"uint256\",\"name\":\"needed\",\"type\":\"uint256\"}],\"name\":\"ERC20InsufficientBalance\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"approver\",\"type\":\"address\"}],\"name\":\"ERC20InvalidApprover\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"receiver\",\"type\":\"address\"}],\"name\":\"ERC20InvalidReceiver\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"sender\",\"type\":\"address\"}],\"name\":\"ERC20InvalidSender\",\"type\":\"error\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"spender\",\"type\":\"address\"}],\"name\":\"ERC20InvalidSpender\",\"type\":\"error\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"address\",\"name\":\"owner\",\"type\":\"address\"},{\"indexed\":true,\"internalType\":\"address\",\"name\":\"spender\",\"type\":\"address\"},{\"indexed\":false,\"internalType\":\"uint256\",\"name\":\"value\",\"type\":\"uint256\"}],\"name\":\"Approval\",\"type\":\"event\"},{\"anonymous\":false,\"inputs\":[{\"indexed\":true,\"internalType\":\"address\",\"name\":\"from\",\"type\":\"address\"},{\"indexed\":true,\"internalType\":\"address\",\"name\":\"to\",\"type\":\"address\"},{\"indexed\":false,\"internalType\":\"uint256\",\"name\":\"value\",\"type\":\"uint256\"}],\"name\":\"Transfer\",\"type\":\"event\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"owner\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"spender\",\"type\":\"address\"}],\"name\":\"allowance\",\"outputs\":[{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"spender\",\"type\":\"address\"},{\"internalType\":\"uint256\",\"name\":\"value\",\"type\":\"uint256\"}],\"name\":\"approve\",\"outputs\":[{\"internalType\":\"bool\",\"name\":\"\",\"type\":\"bool\"}],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"account\",\"type\":\"address\"}],\"name\":\"balanceOf\",\"outputs\":[{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"decimals\",\"outputs\":[{\"internalType\":\"uint8\",\"name\":\"\",\"type\":\"uint8\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"to\",\"type\":\"address\"},{\"internalType\":\"uint256\",\"name\":\"amount\",\"type\":\"uint256\"}],\"name\":\"mint\",\"outputs\":[],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"name\",\"outputs\":[{\"internalType\":\"string\",\"name\":\"\",\"type\":\"string\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"symbol\",\"outputs\":[{\"internalType\":\"string\",\"name\":\"\",\"type\":\"string\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[],\"name\":\"totalSupply\",\"outputs\":[{\"internalType\":\"uint256\",\"name\":\"\",\"type\":\"uint256\"}],\"stateMutability\":\"view\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"to\",\"type\":\"address\"},{\"internalType\":\"uint256\",\"name\":\"value\",\"type\":\"uint256\"}],\"name\":\"transfer\",\"outputs\":[{\"internalType\":\"bool\",\"name\":\"\",\"type\":\"bool\"}],\"stateMutability\":\"nonpayable\",\"type\":\"function\"},{\"inputs\":[{\"internalType\":\"address\",\"name\":\"from\",\"type\":\"address\"},{\"internalType\":\"address\",\"name\":\"to\",\"type\":\"address\"},{\"internalType\":\"uint256\",\"name\":\"value\",\"type\":\"uint256\"}],\"name\":\"transferFrom\",\"outputs\":[{\"internalType\":\"bool\",\"name\":\"\",\"type\":\"bool\"}],\"stateMutability\":\"nonpayable\",\"type\":\"function\"}],\"devdoc\":{\"errors\":{\"ERC20InsufficientAllowance(address,uint256,uint256)\":[{\"details\":\"Indicates a failure with the `spender`\\u2019s `allowance`. Used in transfers.\",\"params\":{\"allowance\":\"Amount of tokens a `spender` is allowed to operate with.\",\"needed\":\"Minimum amount required to perform a transfer.\",\"spender\":\"Address that may be allowed to operate on tokens without being their owner.\"}}],\"ERC20InsufficientBalance(address,uint256,uint256)\":[{\"details\":\"Indicates an error related to the current `balance` of a `sender`. Used in transfers.\",\"params\":{\"balance\":\"Current balance for the interacting account.\",\"needed\":\"Minimum amount required to perform a transfer.\",\"sender\":\"Address whose tokens are being transferred.\"}}],\"ERC20InvalidApprover(address)\":[{\"details\":\"Indicates a failure with the `approver` of a token to be approved. Used in approvals.\",\"params\":{\"approver\":\"Address initiating an approval operation.\"}}],\"ERC20InvalidReceiver(address)\":[{\"details\":\"Indicates a failure with the token `receiver`. Used in transfers.\",\"params\":{\"receiver\":\"Address to which tokens are being transferred.\"}}],\"ERC20InvalidSender(address)\":[{\"details\":\"Indicates a failure with the token `sender`. Used in transfers.\",\"params\":{\"sender\":\"Address whose tokens are being transferred.\"}}],\"ERC20InvalidSpender(address)\":[{\"details\":\"Indicates a failure with the `spender` to be approved. Used in approvals.\",\"params\":{\"spender\":\"Address that may be allowed to operate on tokens without being their owner.\"}}]},\"events\":{\"Approval(address,address,uint256)\":{\"details\":\"Emitted when the allowance of a `spender` for an `owner` is set by a call to {approve}. `value` is the new allowance.\"},\"Transfer(address,address,uint256)\":{\"details\":\"Emitted when `value` tokens are moved from one account (`from`) to another (`to`). Note that `value` may be zero.\"}},\"kind\":\"dev\",\"methods\":{\"allowance(address,address)\":{\"details\":\"Returns the remaining number of tokens that `spender` will be allowed to spend on behalf of `owner` through {transferFrom}. This is zero by default. This value changes when {approve} or {transferFrom} are called.\"},\"approve(address,uint256)\":{\"details\":\"See {IERC20-approve}. NOTE: If `value` is the maximum `uint256`, the allowance is not updated on `transferFrom`. This is semantically equivalent to an infinite approval. Requirements: - `spender` cannot be the zero address.\"},\"balanceOf(address)\":{\"details\":\"Returns the value of tokens owned by `account`.\"},\"decimals()\":{\"details\":\"Returns the number of decimals used to get its user representation. For example, if `decimals` equals `2`, a balance of `505` tokens should be displayed to a user as `5.05` (`505 / 10 ** 2`). Tokens usually opt for a value of 18, imitating the relationship between Ether and Wei. This is the default value returned by this function, unless it's overridden. NOTE: This information is only used for _display_ purposes: it in no way affects any of the arithmetic of the contract, including {IERC20-balanceOf} and {IERC20-transfer}.\"},\"name()\":{\"details\":\"Returns the name of the token.\"},\"symbol()\":{\"details\":\"Returns the symbol of the token, usually a shorter version of the name.\"},\"totalSupply()\":{\"details\":\"Returns the value of tokens in existence.\"},\"transfer(address,uint256)\":{\"details\":\"See {IERC20-transfer}. Requirements: - `to` cannot be the zero address. - the caller must have a balance of at least `value`.\"},\"transferFrom(address,address,uint256)\":{\"details\":\"See {IERC20-transferFrom}. Skips emitting an {Approval} event indicating an allowance update. This is not required by the ERC. See {xref-ERC20-_approve-address-address-uint256-bool-}[_approve]. NOTE: Does not update the allowance if the current allowance is the maximum `uint256`. Requirements: - `from` and `to` cannot be the zero address. - `from` must have a balance of at least `value`. - the caller must have allowance for ``from``'s tokens of at least `value`.\"}},\"title\":\"MockERC20\",\"version\":1},\"userdoc\":{\"kind\":\"user\",\"methods\":{\"mint(address,uint256)\":{\"notice\":\"Mint tokens to any address. Test-only \\u2014 no access control.\"}},\"notice\":\"Mintable ERC20 for testing. Simulates USDC with configurable decimals.\",\"version\":1}},\"settings\":{\"compilationTarget\":{\"project/contracts/test/MockERC20.sol\":\"MockERC20\"},\"evmVersion\":\"cancun\",\"libraries\":{},\"metadata\":{\"bytecodeHash\":\"ipfs\",\"useLiteralContent\":true},\"optimizer\":{\"enabled\":true,\"runs\":200},\"remappings\":[\"npm/@openzeppelin/contracts-upgradeable@5.6.1/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\",\"project/:@openzeppelin/contracts-upgradeable/=npm/@openzeppelin/contracts-upgradeable@5.6.1/\",\"project/:@openzeppelin/contracts/=npm/@openzeppelin/contracts@5.6.1/\"]},\"sources\":{\"npm/@openzeppelin/contracts@5.6.1/interfaces/draft-IERC6093.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.5.0) (interfaces/draft-IERC6093.sol)\\n\\npragma solidity >=0.8.4;\\n\\n/**\\n * @dev Standard ERC-20 Errors\\n * Interface of the https://eips.ethereum.org/EIPS/eip-6093[ERC-6093] custom errors for ERC-20 tokens.\\n */\\ninterface IERC20Errors {\\n    /**\\n     * @dev Indicates an error related to the current `balance` of a `sender`. Used in transfers.\\n     * @param sender Address whose tokens are being transferred.\\n     * @param balance Current balance for the interacting account.\\n     * @param needed Minimum amount required to perform a transfer.\\n     */\\n    error ERC20InsufficientBalance(address sender, uint256 balance, uint256 needed);\\n\\n    /**\\n     * @dev Indicates a failure with the token `sender`. Used in transfers.\\n     * @param sender Address whose tokens are being transferred.\\n     */\\n    error ERC20InvalidSender(address sender);\\n\\n    /**\\n     * @dev Indicates a failure with the token `receiver`. Used in transfers.\\n     * @param receiver Address to which tokens are being transferred.\\n     */\\n    error ERC20InvalidReceiver(address receiver);\\n\\n    /**\\n     * @dev Indicates a failure with the `spender`\\u2019s `allowance`. Used in transfers.\\n     * @param spender Address that may be allowed to operate on tokens without being their owner.\\n     * @param allowance Amount of tokens a `spender` is allowed to operate with.\\n     * @param needed Minimum amount required to perform a transfer.\\n     */\\n    error ERC20InsufficientAllowance(address spender, uint256 allowance, uint256 needed);\\n\\n    /**\\n     * @dev Indicates a failure with the `approver` of a token to be approved. Used in approvals.\\n     * @param approver Address initiating an approval operation.\\n     */\\n    error ERC20InvalidApprover(address approver);\\n\\n    /**\\n     * @dev Indicates a failure with the `spender` to be approved. Used in approvals.\\n     * @param spender Address that may be allowed to operate on tokens without being their owner.\\n     */\\n    error ERC20InvalidSpender(address spender);\\n}\\n\\n/**\\n * @dev Standard ERC-721 Errors\\n * Interface of the https://eips.ethereum.org/EIPS/eip-6093[ERC-6093] custom errors for ERC-721 tokens.\\n */\\ninterface IERC721Errors {\\n    /**\\n     * @dev Indicates that an address can't be an owner. For example, `address(0)` is a forbidden owner in ERC-721.\\n     * Used in balance queries.\\n     * @param owner Address of the current owner of a token.\\n     */\\n    error ERC721InvalidOwner(address owner);\\n\\n    /**\\n     * @dev Indicates a `tokenId` whose `owner` is the zero address.\\n     * @param tokenId Identifier number of a token.\\n     */\\n    error ERC721NonexistentToken(uint256 tokenId);\\n\\n    /**\\n     * @dev Indicates an error related to the ownership over a particular token. Used in transfers.\\n     * @param sender Address whose tokens are being transferred.\\n     * @param tokenId Identifier number of a token.\\n     * @param owner Address of the current owner of a token.\\n     */\\n    error ERC721IncorrectOwner(address sender, uint256 tokenId, address owner);\\n\\n    /**\\n     * @dev Indicates a failure with the token `sender`. Used in transfers.\\n     * @param sender Address whose tokens are being transferred.\\n     */\\n    error ERC721InvalidSender(address sender);\\n\\n    /**\\n     * @dev Indicates a failure with the token `receiver`. Used in transfers.\\n     * @param receiver Address to which tokens are being transferred.\\n     */\\n    error ERC721InvalidReceiver(address receiver);\\n\\n    /**\\n     * @dev Indicates a failure with the `operator`\\u2019s approval. Used in transfers.\\n     * @param operator Address that may be allowed to operate on tokens without being their owner.\\n     * @param tokenId Identifier number of a token.\\n     */\\n    error ERC721InsufficientApproval(address operator, uint256 tokenId);\\n\\n    /**\\n     * @dev Indicates a failure with the `approver` of a token to be approved. Used in approvals.\\n     * @param approver Address initiating an approval operation.\\n     */\\n    error ERC721InvalidApprover(address approver);\\n\\n    /**\\n     * @dev Indicates a failure with the `operator` to be approved. Used in approvals.\\n     * @param operator Address that may be allowed to operate on tokens without being their owner.\\n     */\\n    error ERC721InvalidOperator(address operator);\\n}\\n\\n/**\\n * @dev Standard ERC-1155 Errors\\n * Interface of the https://eips.ethereum.org/EIPS/eip-6093[ERC-6093] custom errors for ERC-1155 tokens.\\n */\\ninterface IERC1155Errors {\\n    /**\\n     * @dev Indicates an error related to the current `balance` of a `sender`. Used in transfers.\\n     * @param sender Address whose tokens are being transferred.\\n     * @param balance Current balance for the interacting account.\\n     * @param needed Minimum amount required to perform a transfer.\\n     * @param tokenId Identifier number of a token.\\n     */\\n    error ERC1155InsufficientBalance(address sender, uint256 balance, uint256 needed, uint256 tokenId);\\n\\n    /**\\n     * @dev Indicates a failure with the token `sender`. Used in transfers.\\n     * @param sender Address whose tokens are being transferred.\\n     */\\n    error ERC1155InvalidSender(address sender);\\n\\n    /**\\n     * @dev Indicates a failure with the token `receiver`. Used in transfers.\\n     * @param receiver Address to which tokens are being transferred.\\n     */\\n    error ERC1155InvalidReceiver(address receiver);\\n\\n    /**\\n     * @dev Indicates a failure with the `operator`\\u2019s approval. Used in transfers.\\n     * @param operator Address that may be allowed to operate on tokens without being their owner.\\n     * @param owner Address of the current owner of a token.\\n     */\\n    error ERC1155MissingApprovalForAll(address operator, address owner);\\n\\n    /**\\n     * @dev Indicates a failure with the `approver` of a token to be approved. Used in approvals.\\n     * @param approver Address initiating an approval operation.\\n     */\\n    error ERC1155InvalidApprover(address approver);\\n\\n    /**\\n     * @dev Indicates a failure with the `operator` to be approved. Used in approvals.\\n     * @param operator Address that may be allowed to operate on tokens without being their owner.\\n     */\\n    error ERC1155InvalidOperator(address operator);\\n\\n    /**\\n     * @dev Indicates an array length mismatch between ids and values in a safeBatchTransferFrom operation.\\n     * Used in batch transfers.\\n     * @param idsLength Length of the array of token identifiers\\n     * @param valuesLength Length of the array of token amounts\\n     */\\n    error ERC1155InvalidArrayLength(uint256 idsLength, uint256 valuesLength);\\n}\\n\",\"keccak256\":\"0x1b88b3fb3d85ba5496d7d5f396f83ee1fddcdd6762059ff65992655b67920998\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/token/ERC20/ERC20.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.5.0) (token/ERC20/ERC20.sol)\\n\\npragma solidity ^0.8.20;\\n\\nimport {IERC20} from \\\"./IERC20.sol\\\";\\nimport {IERC20Metadata} from \\\"./extensions/IERC20Metadata.sol\\\";\\nimport {Context} from \\\"../../utils/Context.sol\\\";\\nimport {IERC20Errors} from \\\"../../interfaces/draft-IERC6093.sol\\\";\\n\\n/**\\n * @dev Implementation of the {IERC20} interface.\\n *\\n * This implementation is agnostic to the way tokens are created. This means\\n * that a supply mechanism has to be added in a derived contract using {_mint}.\\n *\\n * TIP: For a detailed writeup see our guide\\n * https://forum.openzeppelin.com/t/how-to-implement-erc20-supply-mechanisms/226[How\\n * to implement supply mechanisms].\\n *\\n * The default value of {decimals} is 18. To change this, you should override\\n * this function so it returns a different value.\\n *\\n * We have followed general OpenZeppelin Contracts guidelines: functions revert\\n * instead returning `false` on failure. This behavior is nonetheless\\n * conventional and does not conflict with the expectations of ERC-20\\n * applications.\\n */\\nabstract contract ERC20 is Context, IERC20, IERC20Metadata, IERC20Errors {\\n    mapping(address account => uint256) private _balances;\\n\\n    mapping(address account => mapping(address spender => uint256)) private _allowances;\\n\\n    uint256 private _totalSupply;\\n\\n    string private _name;\\n    string private _symbol;\\n\\n    /**\\n     * @dev Sets the values for {name} and {symbol}.\\n     *\\n     * Both values are immutable: they can only be set once during construction.\\n     */\\n    constructor(string memory name_, string memory symbol_) {\\n        _name = name_;\\n        _symbol = symbol_;\\n    }\\n\\n    /**\\n     * @dev Returns the name of the token.\\n     */\\n    function name() public view virtual returns (string memory) {\\n        return _name;\\n    }\\n\\n    /**\\n     * @dev Returns the symbol of the token, usually a shorter version of the\\n     * name.\\n     */\\n    function symbol() public view virtual returns (string memory) {\\n        return _symbol;\\n    }\\n\\n    /**\\n     * @dev Returns the number of decimals used to get its user representation.\\n     * For example, if `decimals` equals `2`, a balance of `505` tokens should\\n     * be displayed to a user as `5.05` (`505 / 10 ** 2`).\\n     *\\n     * Tokens usually opt for a value of 18, imitating the relationship between\\n     * Ether and Wei. This is the default value returned by this function, unless\\n     * it's overridden.\\n     *\\n     * NOTE: This information is only used for _display_ purposes: it in\\n     * no way affects any of the arithmetic of the contract, including\\n     * {IERC20-balanceOf} and {IERC20-transfer}.\\n     */\\n    function decimals() public view virtual returns (uint8) {\\n        return 18;\\n    }\\n\\n    /// @inheritdoc IERC20\\n    function totalSupply() public view virtual returns (uint256) {\\n        return _totalSupply;\\n    }\\n\\n    /// @inheritdoc IERC20\\n    function balanceOf(address account) public view virtual returns (uint256) {\\n        return _balances[account];\\n    }\\n\\n    /**\\n     * @dev See {IERC20-transfer}.\\n     *\\n     * Requirements:\\n     *\\n     * - `to` cannot be the zero address.\\n     * - the caller must have a balance of at least `value`.\\n     */\\n    function transfer(address to, uint256 value) public virtual returns (bool) {\\n        address owner = _msgSender();\\n        _transfer(owner, to, value);\\n        return true;\\n    }\\n\\n    /// @inheritdoc IERC20\\n    function allowance(address owner, address spender) public view virtual returns (uint256) {\\n        return _allowances[owner][spender];\\n    }\\n\\n    /**\\n     * @dev See {IERC20-approve}.\\n     *\\n     * NOTE: If `value` is the maximum `uint256`, the allowance is not updated on\\n     * `transferFrom`. This is semantically equivalent to an infinite approval.\\n     *\\n     * Requirements:\\n     *\\n     * - `spender` cannot be the zero address.\\n     */\\n    function approve(address spender, uint256 value) public virtual returns (bool) {\\n        address owner = _msgSender();\\n        _approve(owner, spender, value);\\n        return true;\\n    }\\n\\n    /**\\n     * @dev See {IERC20-transferFrom}.\\n     *\\n     * Skips emitting an {Approval} event indicating an allowance update. This is not\\n     * required by the ERC. See {xref-ERC20-_approve-address-address-uint256-bool-}[_approve].\\n     *\\n     * NOTE: Does not update the allowance if the current allowance\\n     * is the maximum `uint256`.\\n     *\\n     * Requirements:\\n     *\\n     * - `from` and `to` cannot be the zero address.\\n     * - `from` must have a balance of at least `value`.\\n     * - the caller must have allowance for ``from``'s tokens of at least\\n     * `value`.\\n     */\\n    function transferFrom(address from, address to, uint256 value) public virtual returns (bool) {\\n        address spender = _msgSender();\\n        _spendAllowance(from, spender, value);\\n        _transfer(from, to, value);\\n        return true;\\n    }\\n\\n    /**\\n     * @dev Moves a `value` amount of tokens from `from` to `to`.\\n     *\\n     * This internal function is equivalent to {transfer}, and can be used to\\n     * e.g. implement automatic token fees, slashing mechanisms, etc.\\n     *\\n     * Emits a {Transfer} event.\\n     *\\n     * NOTE: This function is not virtual, {_update} should be overridden instead.\\n     */\\n    function _transfer(address from, address to, uint256 value) internal {\\n        if (from == address(0)) {\\n            revert ERC20InvalidSender(address(0));\\n        }\\n        if (to == address(0)) {\\n            revert ERC20InvalidReceiver(address(0));\\n        }\\n        _update(from, to, value);\\n    }\\n\\n    /**\\n     * @dev Transfers a `value` amount of tokens from `from` to `to`, or alternatively mints (or burns) if `from`\\n     * (or `to`) is the zero address. All customizations to transfers, mints, and burns should be done by overriding\\n     * this function.\\n     *\\n     * Emits a {Transfer} event.\\n     */\\n    function _update(address from, address to, uint256 value) internal virtual {\\n        if (from == address(0)) {\\n            // Overflow check required: The rest of the code assumes that totalSupply never overflows\\n            _totalSupply += value;\\n        } else {\\n            uint256 fromBalance = _balances[from];\\n            if (fromBalance < value) {\\n                revert ERC20InsufficientBalance(from, fromBalance, value);\\n            }\\n            unchecked {\\n                // Overflow not possible: value <= fromBalance <= totalSupply.\\n                _balances[from] = fromBalance - value;\\n            }\\n        }\\n\\n        if (to == address(0)) {\\n            unchecked {\\n                // Overflow not possible: value <= totalSupply or value <= fromBalance <= totalSupply.\\n                _totalSupply -= value;\\n            }\\n        } else {\\n            unchecked {\\n                // Overflow not possible: balance + value is at most totalSupply, which we know fits into a uint256.\\n                _balances[to] += value;\\n            }\\n        }\\n\\n        emit Transfer(from, to, value);\\n    }\\n\\n    /**\\n     * @dev Creates a `value` amount of tokens and assigns them to `account`, by transferring it from address(0).\\n     * Relies on the `_update` mechanism\\n     *\\n     * Emits a {Transfer} event with `from` set to the zero address.\\n     *\\n     * NOTE: This function is not virtual, {_update} should be overridden instead.\\n     */\\n    function _mint(address account, uint256 value) internal {\\n        if (account == address(0)) {\\n            revert ERC20InvalidReceiver(address(0));\\n        }\\n        _update(address(0), account, value);\\n    }\\n\\n    /**\\n     * @dev Destroys a `value` amount of tokens from `account`, lowering the total supply.\\n     * Relies on the `_update` mechanism.\\n     *\\n     * Emits a {Transfer} event with `to` set to the zero address.\\n     *\\n     * NOTE: This function is not virtual, {_update} should be overridden instead\\n     */\\n    function _burn(address account, uint256 value) internal {\\n        if (account == address(0)) {\\n            revert ERC20InvalidSender(address(0));\\n        }\\n        _update(account, address(0), value);\\n    }\\n\\n    /**\\n     * @dev Sets `value` as the allowance of `spender` over the `owner`'s tokens.\\n     *\\n     * This internal function is equivalent to `approve`, and can be used to\\n     * e.g. set automatic allowances for certain subsystems, etc.\\n     *\\n     * Emits an {Approval} event.\\n     *\\n     * Requirements:\\n     *\\n     * - `owner` cannot be the zero address.\\n     * - `spender` cannot be the zero address.\\n     *\\n     * Overrides to this logic should be done to the variant with an additional `bool emitEvent` argument.\\n     */\\n    function _approve(address owner, address spender, uint256 value) internal {\\n        _approve(owner, spender, value, true);\\n    }\\n\\n    /**\\n     * @dev Variant of {_approve} with an optional flag to enable or disable the {Approval} event.\\n     *\\n     * By default (when calling {_approve}) the flag is set to true. On the other hand, approval changes made by\\n     * `_spendAllowance` during the `transferFrom` operation sets the flag to false. This saves gas by not emitting any\\n     * `Approval` event during `transferFrom` operations.\\n     *\\n     * Anyone who wishes to continue emitting `Approval` events on the `transferFrom` operation can force the flag to\\n     * true using the following override:\\n     *\\n     * ```solidity\\n     * function _approve(address owner, address spender, uint256 value, bool) internal virtual override {\\n     *     super._approve(owner, spender, value, true);\\n     * }\\n     * ```\\n     *\\n     * Requirements are the same as {_approve}.\\n     */\\n    function _approve(address owner, address spender, uint256 value, bool emitEvent) internal virtual {\\n        if (owner == address(0)) {\\n            revert ERC20InvalidApprover(address(0));\\n        }\\n        if (spender == address(0)) {\\n            revert ERC20InvalidSpender(address(0));\\n        }\\n        _allowances[owner][spender] = value;\\n        if (emitEvent) {\\n            emit Approval(owner, spender, value);\\n        }\\n    }\\n\\n    /**\\n     * @dev Updates `owner`'s allowance for `spender` based on spent `value`.\\n     *\\n     * Does not update the allowance value in case of infinite allowance.\\n     * Revert if not enough allowance is available.\\n     *\\n     * Does not emit an {Approval} event.\\n     */\\n    function _spendAllowance(address owner, address spender, uint256 value) internal virtual {\\n        uint256 currentAllowance = allowance(owner, spender);\\n        if (currentAllowance < type(uint256).max) {\\n            if (currentAllowance < value) {\\n                revert ERC20InsufficientAllowance(spender, currentAllowance, value);\\n            }\\n            unchecked {\\n                _approve(owner, spender, currentAllowance - value, false);\\n            }\\n        }\\n    }\\n}\\n\",\"keccak256\":\"0x669464167428061ee0f8618b73b3ee90aff8405683e7ddde8cd77dadaa1afe29\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/token/ERC20/IERC20.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (token/ERC20/IERC20.sol)\\n\\npragma solidity >=0.4.16;\\n\\n/**\\n * @dev Interface of the ERC-20 standard as defined in the ERC.\\n */\\ninterface IERC20 {\\n    /**\\n     * @dev Emitted when `value` tokens are moved from one account (`from`) to\\n     * another (`to`).\\n     *\\n     * Note that `value` may be zero.\\n     */\\n    event Transfer(address indexed from, address indexed to, uint256 value);\\n\\n    /**\\n     * @dev Emitted when the allowance of a `spender` for an `owner` is set by\\n     * a call to {approve}. `value` is the new allowance.\\n     */\\n    event Approval(address indexed owner, address indexed spender, uint256 value);\\n\\n    /**\\n     * @dev Returns the value of tokens in existence.\\n     */\\n    function totalSupply() external view returns (uint256);\\n\\n    /**\\n     * @dev Returns the value of tokens owned by `account`.\\n     */\\n    function balanceOf(address account) external view returns (uint256);\\n\\n    /**\\n     * @dev Moves a `value` amount of tokens from the caller's account to `to`.\\n     *\\n     * Returns a boolean value indicating whether the operation succeeded.\\n     *\\n     * Emits a {Transfer} event.\\n     */\\n    function transfer(address to, uint256 value) external returns (bool);\\n\\n    /**\\n     * @dev Returns the remaining number of tokens that `spender` will be\\n     * allowed to spend on behalf of `owner` through {transferFrom}. This is\\n     * zero by default.\\n     *\\n     * This value changes when {approve} or {transferFrom} are called.\\n     */\\n    function allowance(address owner, address spender) external view returns (uint256);\\n\\n    /**\\n     * @dev Sets a `value` amount of tokens as the allowance of `spender` over the\\n     * caller's tokens.\\n     *\\n     * Returns a boolean value indicating whether the operation succeeded.\\n     *\\n     * IMPORTANT: Beware that changing an allowance with this method brings the risk\\n     * that someone may use both the old and the new allowance by unfortunate\\n     * transaction ordering. One possible solution to mitigate this race\\n     * condition is to first reduce the spender's allowance to 0 and set the\\n     * desired value afterwards:\\n     * https://github.com/ethereum/EIPs/issues/20#issuecomment-263524729\\n     *\\n     * Emits an {Approval} event.\\n     */\\n    function approve(address spender, uint256 value) external returns (bool);\\n\\n    /**\\n     * @dev Moves a `value` amount of tokens from `from` to `to` using the\\n     * allowance mechanism. `value` is then deducted from the caller's\\n     * allowance.\\n     *\\n     * Returns a boolean value indicating whether the operation succeeded.\\n     *\\n     * Emits a {Transfer} event.\\n     */\\n    function transferFrom(address from, address to, uint256 value) external returns (bool);\\n}\\n\",\"keccak256\":\"0x74ed01eb66b923d0d0cfe3be84604ac04b76482a55f9dd655e1ef4d367f95bc2\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/token/ERC20/extensions/IERC20Metadata.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.4.0) (token/ERC20/extensions/IERC20Metadata.sol)\\n\\npragma solidity >=0.6.2;\\n\\nimport {IERC20} from \\\"../IERC20.sol\\\";\\n\\n/**\\n * @dev Interface for the optional metadata functions from the ERC-20 standard.\\n */\\ninterface IERC20Metadata is IERC20 {\\n    /**\\n     * @dev Returns the name of the token.\\n     */\\n    function name() external view returns (string memory);\\n\\n    /**\\n     * @dev Returns the symbol of the token.\\n     */\\n    function symbol() external view returns (string memory);\\n\\n    /**\\n     * @dev Returns the decimals places of the token.\\n     */\\n    function decimals() external view returns (uint8);\\n}\\n\",\"keccak256\":\"0xd6fa4088198f04eef10c5bce8a2f4d60554b7ec4b987f684393c01bf79b94d9f\",\"license\":\"MIT\"},\"npm/@openzeppelin/contracts@5.6.1/utils/Context.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\n// OpenZeppelin Contracts (last updated v5.0.1) (utils/Context.sol)\\n\\npragma solidity ^0.8.20;\\n\\n/**\\n * @dev Provides information about the current execution context, including the\\n * sender of the transaction and its data. While these are generally available\\n * via msg.sender and msg.data, they should not be accessed in such a direct\\n * manner, since when dealing with meta-transactions the account sending and\\n * paying for execution may not be the actual sender (as far as an application\\n * is concerned).\\n *\\n * This contract is only required for intermediate, library-like contracts.\\n */\\nabstract contract Context {\\n    function _msgSender() internal view virtual returns (address) {\\n        return msg.sender;\\n    }\\n\\n    function _msgData() internal view virtual returns (bytes calldata) {\\n        return msg.data;\\n    }\\n\\n    function _contextSuffixLength() internal view virtual returns (uint256) {\\n        return 0;\\n    }\\n}\\n\",\"keccak256\":\"0x493033a8d1b176a037b2cc6a04dad01a5c157722049bbecf632ca876224dd4b2\",\"license\":\"MIT\"},\"project/contracts/test/MockERC20.sol\":{\"content\":\"// SPDX-License-Identifier: MIT\\r\\npragma solidity 0.8.28;\\r\\n\\r\\nimport {ERC20} from \\\"@openzeppelin/contracts/token/ERC20/ERC20.sol\\\";\\r\\n\\r\\n/**\\r\\n * @title MockERC20\\r\\n * @notice Mintable ERC20 for testing. Simulates USDC with configurable decimals.\\r\\n */\\r\\ncontract MockERC20 is ERC20 {\\r\\n    uint8 private immutable _decimals;\\r\\n\\r\\n    constructor(string memory name_, string memory symbol_, uint8 decimals_) ERC20(name_, symbol_) {\\r\\n        _decimals = decimals_;\\r\\n    }\\r\\n\\r\\n    function decimals() public view override returns (uint8) {\\r\\n        return _decimals;\\r\\n    }\\r\\n\\r\\n    /// @notice Mint tokens to any address. Test-only \\u2014 no access control.\\r\\n    function mint(address to, uint256 amount) external {\\r\\n        _mint(to, amount);\\r\\n    }\\r\\n}\\r\\n\",\"keccak256\":\"0x2bf90aa19e80406f0e9926b8783e6ac40cfc8aed9b5ff1af23280c0bc086688f\",\"license\":\"MIT\"}},\"version\":1}",
  "storageLayout": {
    "storage": [
      {
        "astId": 1813,
        "contract": "project/contracts/test/MockERC20.sol:MockERC20",
        "label": "_balances",
        "offset": 0,
        "slot": "0",
        "type": "t_mapping(t_address,t_uint256)"
      },
      {
        "astId": 1819,
        "contract": "project/contracts/test/MockERC20.sol:MockERC20",
        "label": "_allowances",
        "offset": 0,
        "slot": "1",
        "type": "t_mapping(t_address,t_mapping(t_address,t_uint256))"
      },
      {
        "astId": 1821,
        "contract": "project/contracts/test/MockERC20.sol:MockERC20",
        "label": "_totalSupply",
        "offset": 0,
        "slot": "2",
        "type": "t_uint256"
      },
      {
        "astId": 1823,
        "contract": "project/contracts/test/MockERC20.sol:MockERC20",
        "label": "_name",
        "offset": 0,
        "slot": "3",
        "type": "t_string_storage"
      },
      {
        "astId": 1825,
        "contract": "project/contracts/test/MockERC20.sol:MockERC20",
        "label": "_symbol",
        "offset": 0,
        "slot": "4",
        "type": "t_string_storage"
      }
    ],
    "types": {
      "t_address": {
        "encoding": "inplace",
        "label": "address",
        "numberOfBytes": "20"
      },
      "t_mapping(t_address,t_mapping(t_address,t_uint256))": {
        "encoding": "mapping",
        "key": "t_address",
        "label": "mapping(address => mapping(address => uint256))",
        "numberOfBytes": "32",
        "value": "t_mapping(t_address,t_uint256)"
      },
      "t_mapping(t_address,t_uint256)": {
        "encoding": "mapping",
        "key": "t_address",
        "label": "mapping(address => uint256)",
        "numberOfBytes": "32",
        "value": "t_uint256"
      },
      "t_string_storage": {
        "encoding": "bytes",
        "label": "string",
        "numberOfBytes": "32"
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
      "mint(address,uint256)": {
        "notice": "Mint tokens to any address. Test-only — no access control."
      }
    },
    "notice": "Mintable ERC20 for testing. Simulates USDC with configurable decimals.",
    "version": 1
  }
});