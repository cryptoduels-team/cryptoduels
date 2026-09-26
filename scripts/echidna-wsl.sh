#!/usr/bin/env bash
# Echidna property-testing gate for CryptoDuels (Linux userland: WSL or native).
#
# Usage: echidna-wsl.sh <prepare|run> <repo-root-linux-path>
#
# Exit codes (fail closed):
#   0  prepare: the pinned binary is installed and verified
#      run:     the campaign completed and found no counterexample
#   1  run:     the campaign completed and found a counterexample
#   2  the gate did not happen: bad usage, download failed, hash mismatch, no
#      binary, or no config. A gate that did not run never reports success.
#
# WHY a checked-in script and not an inline multi-line payload:
#   A multi-line script written by the Windows runner reaches bash carrying
#   carriage returns ("bash: line N: $'\r': command not found"), and the
#   PowerShell here-string meant to strip them is itself invalid once indented
#   (a here-string terminator must sit at column zero). A file in git has LF
#   endings, so the failure cannot occur at all. This mirrors
#   scripts/security-slither-wsl.sh, the working precedent in this repository.
#
# WHY the binary is installed inside the WSL filesystem, not in the repository:
#   /mnt/<drive> is a Windows filesystem reached through drvfs, where the Unix
#   execute bit is not a real permission. A binary extracted there and executed
#   by path can fail for reasons unrelated to the analysis. $HOME is a real
#   Linux filesystem, so the binary is installed once and reused afterwards.
#
# WHY the artifact hash is pinned here:
#   The release publishes a sigstore bundle per asset, but cosign is not
#   installed in this distro, and a verification step that cannot run is worse
#   than none. The SHA-256 below is that of the published asset, recorded when
#   this script was written. Verify it again if the version is ever bumped.

set -euo pipefail

readonly VERSION="2.3.3"
readonly ASSET="echidna-${VERSION}-x86_64-linux.tar.gz"
readonly URL="https://github.com/crytic/echidna/releases/download/v${VERSION}/${ASSET}"
readonly SHA256="436d26cb5af34c6c525812b857ac53f218c7f6ad07d69495ef88bc4cdc85c764"
readonly TOOLS_DIR="${HOME}/.ci-echidna"
readonly BIN="${TOOLS_DIR}/echidna"
# crytic-compile is what echidna uses to compile the contract, and here it lives
# only inside the security venv that also provides Slither. It is not on the
# global PATH, which is why the first version of this script could not compile
# anything and yet reported a failure as if a campaign had run.
readonly SECURITY_VENV_BIN="${HOME}/venvs/sec/bin"

# The gate runs a bounded smoke test rather than the full campaign echidna.yaml
# asks for (testLimit 100000), because a 20-minute job cannot finish that. These
# values win over the config's; the divergence is deliberate and written down so
# it cannot pass for an accident. ECHIDNA_TEST_LIMIT and ECHIDNA_SEQ_LEN shorten
# it further for local iteration and review.
readonly TEST_LIMIT="${ECHIDNA_TEST_LIMIT:-10000}"
readonly SEQ_LEN="${ECHIDNA_SEQ_LEN:-50}"
readonly CONTRACT="VaultEchidnaProperties"

die() {
  echo "$1" >&2
  exit 2
}

mode="${1:-}"
repo_root="${2:-}"

if [ -z "$mode" ] || [ -z "$repo_root" ]; then
  die "usage: $(basename "$0") <prepare|run> <repo-root-linux-path>"
fi

case "$mode" in
  prepare | run) ;;
  *) die "unknown mode: $mode (expected prepare or run)" ;;
esac

[ -d "$repo_root" ] || die "not a directory inside this distro: $repo_root
hint: WSL needs the /mnt/<drive>/... form, not a Windows path"

install_echidna() {
  mkdir -p "$TOOLS_DIR"
  local installed=""
  if [ -x "$BIN" ] && [ -f "${TOOLS_DIR}/.version" ]; then
    installed="$(cat "${TOOLS_DIR}/.version")"
  fi
  if [ "$installed" = "$VERSION" ]; then
    echo "echidna ${VERSION} already installed at ${BIN} -- reusing"
  else
    rm -f "${TOOLS_DIR}/${ASSET}"
    echo "downloading ${ASSET}"
    curl -fsSL -o "${TOOLS_DIR}/${ASSET}" "$URL" \
      || die "the download failed: $URL"
    echo "${SHA256}  ${TOOLS_DIR}/${ASSET}" | sha256sum -c - \
      || die "the downloaded archive does not match the pinned hash"
    tar -xzf "${TOOLS_DIR}/${ASSET}" -C "$TOOLS_DIR" \
      || die "the archive could not be extracted"
    rm -f "${TOOLS_DIR}/${ASSET}"
    [ -f "$BIN" ] || die "the archive did not contain an 'echidna' binary"
    chmod +x "$BIN"
    printf '%s' "$VERSION" > "${TOOLS_DIR}/.version"
  fi
  echo "installed version:"
  "$BIN" --version
}

run_echidna() {
  [ -x "$BIN" ] || die "echidna is not installed at ${BIN} -- the prepare step did not run"
  cd "$repo_root" || die "could not enter $repo_root"
  [ -f echidna.yaml ] || die "no echidna.yaml at $repo_root -- the campaign would analyse nothing"
  [ -d contracts ] || die "no contracts/ at $repo_root -- the campaign would analyse nothing"

  if [ -x "${SECURITY_VENV_BIN}/crytic-compile" ]; then
    PATH="${SECURITY_VENV_BIN}:${PATH}"
    export PATH
  fi
  command -v crytic-compile >/dev/null 2>&1 \
    || die "crytic-compile is not on the PATH, so echidna cannot compile the contract (see docs/runbooks/wsl-setup.md)"

  # Target the property contract's file, not the contracts/ directory. With the
  # directory, crytic-compile selects a framework whose source paths do not
  # include test/echidna/, and echidna stops with 'Given contract
  # "VaultEchidnaProperties" not found in given file'. The file target compiles
  # the contract together with its imports.
  local target="contracts/test/echidna/VaultEchidnaProperties.t.sol"

  # Echidna's own status is not the whole verdict here, for the same reason the
  # Slither gate derives its verdict from the report: a status returned when the
  # analysis did not happen reads exactly like one returned when it passed.
  # Measured 2026-09-26 against this repository's property contract: when the
  # contract cannot be deployed, echidna prints
  #   "Deploying the contract 0x... failed (revert, out-of-gas, ...)"
  # and then still exits 0. A gate that trusted that status would report green
  # while no property had been checked. The check below is the deployment
  # evidence that was observed; it is not a proof that the campaign fuzzed.
  set +e
  "$BIN" "$target" --config echidna.yaml --contract "$CONTRACT" \
    --test-limit "$TEST_LIMIT" --seq-len "$SEQ_LEN" 2>&1 | tee echidna-results.txt
  local status="${PIPESTATUS[0]}"
  set -e

  if [ ! -s echidna-results.txt ]; then
    die "echidna produced no output -- the campaign did not run"
  fi
  if grep -q 'Deploying the contract .* failed' echidna-results.txt; then
    die "the contract could not be deployed, so no property was checked -- see echidna-results.txt"
  fi

  case "$status" in
    0)
      echo "verdict: pass -- echidna reported no counterexample, and its output contains no deployment failure"
      exit 0
      ;;
    1)
      echo "verdict: fail -- echidna reported a failure. It returns this status both for a failing property and for an error it hit while running, so read echidna-results.txt to tell which one it was." >&2
      exit 1
      ;;
    *)
      die "echidna exited with status ${status}: it errored rather than analysing (see echidna-results.txt)"
      ;;
  esac
}

case "$mode" in
  prepare) install_echidna ;;
  run) run_echidna ;;
esac