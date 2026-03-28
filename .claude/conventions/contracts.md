UUPS proxy only (no TransparentProxy). initialize() not constructor.
Custom errors (no require strings). Checks-effects-interactions.
withdraw() and cancelDuel() NEVER pausable.
inDuel mapping required — no simultaneous duels.
Verify duel.status == ACTIVE in VRF callback.
Emit events for ALL fund movements.
Fee formula: fee = (2 × entryAmount × feeBps) / 10000.
