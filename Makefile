SHELL := /bin/bash
.DEFAULT_GOAL := ci
FORGE ?= forge
CAST ?= cast
ANVIL ?= anvil
PODMAN ?= podman
FOUNDRY_IMAGE ?= ghcr.io/foundry-rs/foundry:v1.10.1
SVM_CACHE_VOL ?= foundry-svm-cache
RPC_URL ?=
BSC_RPC_URL ?= https://bsc-dataseed.binance.org
WLD_RPC_URL ?= https://worldchain-mainnet.g.alchemy.com/public
FORK_BLOCK ?=
CASE ?= evidence/tx-e2fbeba669bbf2eccf097f562989f30418d341dd56ea9ed38e22cb0f0840a801.env

PODMAN_RUN := $(PODMAN) run --rm --userns=keep-id -v "$$(pwd):/workspace" -v "$(SVM_CACHE_VOL):/home/foundry/.svm:U" -w /workspace $(FOUNDRY_IMAGE)

.PHONY: install fmt fmt-check build test test-v snapshot coverage clean ci \
	docker-build docker-test podman-cache podman-install podman-build podman-test \
	podman-test-replay podman-test-all \
	podman-validate-case podman-simulate-bsc-fork anvil anvil-fork validate-case \
	podman-prepare-recovery podman-sign-recovery podman-execute-recovery \
	security-audit

install:
	cd contracts && $(FORGE) soldeer install
fmt:
	cd contracts && $(FORGE) fmt
fmt-check:
	cd contracts && $(FORGE) fmt --check
build:
	cd contracts && $(FORGE) build --sizes
test:
	cd contracts && $(FORGE) test
test-v:
	cd contracts && $(FORGE) test -vvv
snapshot:
	cd contracts && $(FORGE) snapshot
coverage:
	cd contracts && $(FORGE) coverage
clean:
	cd contracts && $(FORGE) clean
anvil:
	$(ANVIL) --host 127.0.0.1 --port 8545
anvil-fork:
	@test -n "$(RPC_URL)" || (echo "RPC_URL is required"; exit 1)
	@if [ -n "$(FORK_BLOCK)" ]; then $(ANVIL) --host 127.0.0.1 --port 8545 --fork-url "$(RPC_URL)" --fork-block-number "$(FORK_BLOCK)"; else $(ANVIL) --host 127.0.0.1 --port 8545 --fork-url "$(RPC_URL)"; fi
validate-case:
	@test -f "$(CASE)" || (echo "Missing $(CASE)"; exit 1)
	@test -n "$(RPC_URL)" || (echo "RPC_URL is required"; exit 1)
	set -a; source "$(CASE)"; set +a; \
	cd contracts && $(FORGE) script adapters/driving/cli/ValidateSafeProxy.s.sol --rpc-url "$(RPC_URL)"
podman-cache:
	@$(PODMAN) volume exists $(SVM_CACHE_VOL) || $(PODMAN) volume create $(SVM_CACHE_VOL) >/dev/null
podman-install: podman-cache
	$(PODMAN_RUN) "forge soldeer install"
podman-build:
	$(PODMAN) build -t safe-create2-forensics-validator:foundry .
podman-test: podman-cache
	$(PODMAN_RUN) "cd contracts && forge fmt --check && forge build --sizes && forge test --no-match-path 'test/RecoveryReplay.t.sol' -vvv"
podman-test-replay: podman-cache
	@test -f "$(CASE)" || (echo "Missing $(CASE)"; exit 1)
	$(PODMAN_RUN) "set -a; . './$(CASE)'; set +a; cd contracts && BSC_RPC_URL='$(BSC_RPC_URL)' forge test --match-path 'test/RecoveryReplay.t.sol' -vvv"
podman-test-all: podman-cache
	@test -f "$(CASE)" || (echo "Missing $(CASE)"; exit 1)
	$(PODMAN_RUN) "set -a; . './$(CASE)'; set +a; cd contracts && forge fmt --check && forge build --sizes && forge test -vvv"
podman-validate-case: podman-cache
	@test -f "$(CASE)" || (echo "Missing $(CASE)"; exit 1)
	$(PODMAN_RUN) "set -a; . './$(CASE)'; set +a; cd contracts && forge script adapters/driving/cli/ValidateSafeProxy.s.sol --rpc-url '$(or $(RPC_URL),$(WLD_RPC_URL))'"
podman-simulate-bsc-fork: podman-cache
	@test -f "$(CASE)" || (echo "Missing $(CASE)"; exit 1)
	$(PODMAN_RUN) "set -a; . './$(CASE)'; set +a; anvil --host 127.0.0.1 --port 8545 --fork-url '$(BSC_RPC_URL)' >/tmp/anvil.log 2>&1 & ANVIL_PID=\$$!; trap 'kill \$$ANVIL_PID 2>/dev/null || true' EXIT; for i in \$$(seq 1 30); do cast block-number --rpc-url http://127.0.0.1:8545 >/dev/null 2>&1 && break; sleep 1; done; cd contracts && forge script adapters/driving/cli/SimulateBscRecovery.s.sol --rpc-url http://127.0.0.1:8545 -vvv"
podman-prepare-recovery: podman-cache
	@test -f "$(CASE)" || (echo "Missing $(CASE)"; exit 1)
	@test -n "$(RECOVERY_DESTINATION)" || (echo "RECOVERY_DESTINATION is required"; exit 1)
	$(PODMAN_RUN) "set -a; . './$(CASE)'; set +a; cd contracts && RECOVERY_DESTINATION='$(RECOVERY_DESTINATION)' forge script adapters/driving/cli/PrepareBscRecovery.s.sol --rpc-url '$(BSC_RPC_URL)' -vvv"
podman-sign-recovery:
	@test -n "$(SAFE_TX_HASH)" || (echo "SAFE_TX_HASH (64 hex bytes, no 0x) is required"; exit 1)
	@test -n "$(PRIVATE_KEY)" || (echo "PRIVATE_KEY is required to sign (Owner EOA)"; exit 1)
	@echo "Signing Safe EIP-712 tx hash locally (never leaves this machine)..."
	# Preferred alternative without shell history: cast wallet sign --no-hash --interactive "$(SAFE_TX_HASH)"
	cast wallet sign --no-hash "$(SAFE_TX_HASH)" --private-key "$(PRIVATE_KEY)"
podman-execute-recovery: podman-cache
	@test -f "$(CASE)" || (echo "Missing $(CASE)"; exit 1)
	@test -n "$(RECOVERY_DESTINATION)" || (echo "RECOVERY_DESTINATION is required"; exit 1)
	@test -n "$(R)" -a -n "$(S)" -a -n "$(V)" || (echo "R, S and V (signature) are required"; exit 1)
	@test -n "$(BROADCASTER_PRIVATE_KEY)" || (echo "BROADCASTER_PRIVATE_KEY is required to broadcast (any funded account that only pays gas; it need not be the owner)"; exit 1)
	$(PODMAN_RUN) "set -a; . './$(CASE)'; set +a; cd contracts && RECOVERY_DESTINATION='$(RECOVERY_DESTINATION)' forge script adapters/driving/cli/ExecuteBscRecovery.s.sol --sig 'run(bytes32,bytes32,uint8)' $(R) $(S) $(V) --rpc-url '$(BSC_RPC_URL)' --broadcast --private-key '$(BROADCASTER_PRIVATE_KEY)' -vvv"
docker-build:
	docker build -t safe-create2-forensics-validator:foundry .
docker-test:
	docker run --rm -v "$$(pwd):/workspace" -w /workspace/contracts $(FOUNDRY_IMAGE) "forge test -vvv"
ci: fmt-check build test
security-audit:
	@test -n "$$(command -v slither)" || (echo "slither not found. Run: pipx install slither-analyzer==0.11.6"; exit 1)
	@test -n "$$(command -v forge)" || (echo "forge not found. Run: foundryup --install v1.10.1"; exit 1)
	set -o pipefail; (cd contracts && $(FORGE) soldeer install) 2>&1 | tee security-audit.log
	# solc-version is excluded: contracts/core/entities/ deliberately pins 0.7.6 for bytecode
	# equivalence with the on-chain Safe v1.3.0 (see docs/journal/findings/2026-12-12/security-audit-slither-solc076.md).
	set -o pipefail; slither contracts --config slither.config.json --exclude solc-version 2>&1 | tee -a security-audit.log
