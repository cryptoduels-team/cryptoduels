#!/usr/bin/env bash
# Generate SBOM (Software Bill of Materials) for CryptoDuels
# Run: bash scripts/security-sbom.sh
# Requires: syft (install: choco install syft, or download from github.com/anchore/syft/releases)

set -euo pipefail

SYFT="${SYFT_PATH:-syft}"
OUTPUT_DIR="sbom"
TIMESTAMP=$(date +%Y%m%d-%H%M%S)

echo "=== CryptoDuels SBOM Generator ==="
echo ""

# Check syft is available
if ! command -v "$SYFT" &>/dev/null; then
  # Try local tools dir
  if [ -f "Z:/DEV/tools/syft.exe" ]; then
    SYFT="Z:/DEV/tools/syft.exe"
  else
    echo "ERROR: syft not found."
    echo ""
    echo "Install options:"
    echo "  Windows: choco install syft"
    echo "  macOS:   brew install syft"
    echo "  Binary:  https://github.com/anchore/syft/releases"
    echo ""
    echo "Or set SYFT_PATH environment variable."
    exit 1
  fi
fi

echo "Using syft: $("$SYFT" --version)"
echo ""

# Create output directory
mkdir -p "$OUTPUT_DIR"

# Generate SBOM in CycloneDX JSON format (industry standard)
echo "Generating SBOM (CycloneDX JSON)..."
"$SYFT" dir:. \
  --output cyclonedx-json="$OUTPUT_DIR/cryptoduels-sbom-$TIMESTAMP.json" \
  --output spdx-json="$OUTPUT_DIR/cryptoduels-sbom-$TIMESTAMP.spdx.json" \
  --exclude-path node_modules \
  --exclude-path .next \
  --exclude-path dist \
  --exclude-path temp-ponytail-clone

echo ""
echo "SBOM files generated:"
echo "  CycloneDX: $OUTPUT_DIR/cryptoduels-sbom-$TIMESTAMP.json"
echo "  SPDX:      $OUTPUT_DIR/cryptoduels-sbom-$TIMESTAMP.spdx.json"
echo ""
echo "To inspect: cat $OUTPUT_DIR/cryptoduels-sbom-$TIMESTAMP.json | head -50"
