export type Abi_GameResolver = [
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
];
export declare const Abi_GameResolver: Abi_GameResolver;
