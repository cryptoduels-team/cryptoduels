# Custom Slither Detectors for CryptoDuels

Slither supports custom detectors via Python plugins. For CryptoDuels-specific patterns:

## When to Write a Custom Detector

- Enforcing `inDuel` check in every duel-entry function
- Verifying CEI pattern in all VRF callbacks
- Ensuring `nonReentrant` on every function that transfers USDC
- Checking that fee formula matches the spec

## Custom Detector Skeleton

```python
from slither.detectors.abstract_detector import AbstractDetector, DetectorClassification

class MissingInDuelCheck(AbstractDetector):
    ARGUMENT = "missing-induel-check"
    HELP = "Function creates duel without checking inDuel mapping"
    IMPACT = DetectorClassification.HIGH
    CONFIDENCE = DetectorClassification.HIGH

    WIKI = "https://github.com/cryptoduels/wiki/missing-induel-check"
    WIKI_TITLE = "Missing inDuel Check"
    WIKI_DESCRIPTION = "Detects duel creation without verifying player is not already in a duel"
    WIKI_RECOMMENDATION = "Add require(!inDuel[player]) before creating a duel"

    def _detect(self):
        results = []
        for contract in self.compilation_unit.contracts_derived:
            for function in contract.functions:
                if "createDuel" in function.name or "joinDuel" in function.name:
                    # Check if function reads inDuel mapping
                    has_induel_check = any(
                        "inDuel" in str(node) for node in function.nodes
                    )
                    if not has_induel_check:
                        info = [function, " does not check inDuel mapping\n"]
                        results.append(self.generate_result(info))
        return results
```

Run with: `slither . --detect missing-induel-check` (after registering the plugin).

## Registering Custom Detectors

1. Create a Python package with your detectors
2. Install it in the same environment as Slither
3. Use `--detect` to run specific custom detectors
4. Or use `slither . --plugin-dir ./custom_detectors/` to load from a directory
