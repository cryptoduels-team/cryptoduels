---
name: rns-integration
description: Ronin Name Service (RNS) integration — display .ron names instead of truncated addresses in lobby and duel screens. useRnsName/useRnsAddress hooks from tanto-widget with chainId, graceful fallback on resolution failure, RNS contract addresses, batch resolution via useReadContracts, caching strategy (staleTime largo), input field resolution with debounce, duel screen pattern (alice.ron vs 0xdef...123), identity anti-pattern, .ron.id ENS cross-chain bridge, OP Stack post-L2 status, project wrapper hooks (useRnsNameForAddress, useBatchRnsNames, formatRnsDisplay). Triggers on RNS, .ron, name resolution, useRnsName, useRnsAddress, display name, address display, Ronin Name Service, batch resolution, PlayerName, player address, chainId, RNS_RESOLVER_ADDRESSES. Trigger: cuando se muestra un address de jugador en la UI
disable_model_invocation: false
allowed_tools:
  - Read Edit Write Glob Grep Bash
---

