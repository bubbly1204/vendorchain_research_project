#!/usr/bin/env bash
#
# VendorChain — Full Fabric Network Reset + Chaincode (Re)Deploy
#
# Usage (from WSL — the fabric network runs inside WSL; repo is mounted at /mnt/c/...):
#   bash scripts/fabric-reset.sh
#
# What it does:
#   1. ./network.sh down                          — stop + remove all Fabric containers
#   2. docker system prune -af --volumes          — wipe volumes (corrupted ledger), images, orphans
#   3. ./network.sh up createChannel -c mychannel -ca
#   4. network.sh deployCC                        — package -> install on org1+org2
#                                                 -> approve for org1+org2 -> commit
#   5. Verify the two chaincode containers are running (not Exited(0))
#
# Env overrides:
#   CHANNEL_NAME=mychannel  CC_NAME=vendorchain  CC_VERSION=1.0  CC_SEQUENCE=1
set -euo pipefail

FABRIC_SAMPLES="${FABRIC_SAMPLES:-${HOME}/fabric-samples}"
TEST_NETWORK="${FABRIC_SAMPLES}/test-network"
CHANNEL_NAME="${CHANNEL_NAME:-mychannel}"
CC_NAME="${CC_NAME:-vendorchain}"
CC_VERSION="${CC_VERSION:-1.0}"
CC_SEQUENCE="${CC_SEQUENCE:-1}"
CC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../chaincode" && pwd)"

echo "=================================================="
echo "  VendorChain Fabric Network Reset"
echo "=================================================="
echo "Test network : ${TEST_NETWORK}"
echo "Chaincode    : ${CC_NAME} v${CC_VERSION} (seq ${CC_SEQUENCE})"
echo "Source dir   : ${CC_DIR}"
echo

if [ ! -d "${TEST_NETWORK}" ]; then
  echo "ERROR: test network not found at ${TEST_NETWORK}"
  echo "Clone it with: git clone https://github.com/hyperledger/fabric-samples"
  exit 1
fi

echo "==> [1/5] Tearing down the Fabric network"
(cd "${TEST_NETWORK}" && ./network.sh down)

echo "==> [2/5] Pruning Docker — containers, images, VOLUMES (wipes the corrupted ledger), networks"
docker system prune -af --volumes

echo "==> [3/5] Bringing the network back up with CA"
(cd "${TEST_NETWORK}" && ./network.sh up createChannel -c "${CHANNEL_NAME}" -ca)

echo "==> [4/5] Deploying chaincode (install on both orgs -> approve -> commit)"
# deployCC = package + installPeerDependencies -> install on Org1 & Org2 ->
#            approveformyorg (Org1 & Org2) -> commit on mychannel
# CertifyVendor becomes callable immediately after this step.
(cd "${TEST_NETWORK}" && ./network.sh deployCC \
  -ccn "${CC_NAME}" \
  -ccp "${CC_DIR}" \
  -ccl go \
  -ccv "${CC_VERSION}" \
  -ccs "${CC_SEQUENCE}" \
  -c "${CHANNEL_NAME}")

echo "==> [5/5] Verifying chaincode containers"
docker ps --format '{{.Names}}\t{{.Status}}\t{{.Image}}' | grep "dev-peer" || true

echo
echo "=================================================="
echo "  DONE — network up, chaincode committed."
echo "  If the dev-peer containers show 'Exited' below,"
echo "  run: docker logs <dev-peer-container-name>"
echo "  (ENHANCE_YOUR_CALM / too_many_pings => keepalive fix:"
echo "   set CORE_PEER_KEEPALIVE_MININTERVAL=20s in the"
echo "   peer service of test-network/docker/docker-compose*.yaml)"
echo "=================================================="