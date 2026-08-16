---
name: uups-proxy-patterns
description: UUPS proxy deployment and upgrade patterns for CryptoDuels on Ronin. OpenZeppelin v5 UUPSUpgradeable with hardhat-deploy, initialize() pattern, storage gaps and layout compatibility, _authorizeUpgrade with onlyOwner, ERC1967 storage slots, upgrade execution flow, storage-safe migrations, OZ v5.6 initialize() mandate, stable Create3/ERC1967Clones/SimulateCall, EIP712 ShortString constraint, Ronin-specific constraint (TransparentProxy + OZ v5 BROKEN). Triggers on UUPS, proxy, upgrade, initialize, _authorizeUpgrade, UUPSUpgradeable, storage gap, ERC1967, hardhat-deploy proxy, upgradeToAndCall, implementation, initializer, Create3, SimulateCall, ERC1967Clones, deterministic deploy, EIP712, ShortString. Trigger: cuando se implementan contratos upgradeables o se ejecutan upgrades
disable_model_invocation: false
allowed_tools:
  - Read Edit Write Glob Grep Bash
---

