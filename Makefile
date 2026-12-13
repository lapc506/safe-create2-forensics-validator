SHELL := /bin/bash
.DEFAULT_GOAL := ci
FORGE ?= forge
CAST ?= cast
ANVIL ?= anvil
PODMAN ?= podman
FOUNDRY_IMAGE ?= ghcr.io/foundry-rs/foundry:latest
SVM_CACHE_VOL ?= foundry-svm-cache
RPC_URL ?=
BSC_RPC_URL ?= https://bsc-dataseed.binance.org
WLD_RPC_URL ?= https://worldchain-mainnet.g.alchemy.com/public
FORK_BLOCK ?=
CASE ?= evidence/tx-e2fbeba669bbf2eccf097f562989f30418d341dd56ea9ed38e22cb0f0840a801.env

PODMAN_RUN := $(PODMAN) run --rm --userns=keep-id -v "$$(pwd):/workspace" -v "$(SVM_CACHE_VOL):/home/foundry/.svm:U" -w /workspace $(FOUNDRY_IMAGE)

.PHONY: install fmt fmt-check build test test-v snapshot coverage clean ci \
	docker-build docker-test podman-cache podman-install podman-build podman-test \
	podman-validate-case podman-simulate-bsc-fork anvil anvil-fork validate-case

install:
	$(FORGE) soldeer install
fmt:
	$(FORGE) fmt
fmt-check:
	$(FORGE) fmt --check
build:
	$(FORGE) build --sizes
test:
	$(FORGE) test
test-v:
	$(FORGE) test -vvv
snapshot:
	$(FORGE) snapshot
coverage:
	$(FORGE) coverage
clean:
	$(FORGE) clean
anvil:
	$(ANVIL) --host 127.0.0.1 --port 8545
anvil-fork:
	@test -n "$(RPC_URL)" || (echo "RPC_URL is required"; exit 1)
	@if [ -n "$(FORK_BLOCK)" ]; then $(ANVIL) --host 127.0.0.1 --port 8545 --fork-url "$(RPC_URL)" --fork-block-number "$(FORK_BLOCK)"; else $(ANVIL) --host 127.0.0.1 --port 8545 --fork-url "$(RPC_URL)"; fi
validate-case:
	@test -f "$(CASE)" || (echo "Missing $(CASE)"; exit 1)
	@test -n "$(RPC_URL)" || (echo "RPC_URL is required"; exit 1)
	set -a; source "$(CASE)"; set +a; \
	$(FORGE) script script/ValidateSafeProxy.s.sol --rpc-url "$(RPC_URL)"
podman-cache:
	@$(PODMAN) volume exists $(SVM_CACHE_VOL) || $(PODMAN) volume create $(SVM_CACHE_VOL) >/dev/null
podman-install: podman-cache
	$(PODMAN_RUN) "forge soldeer install"
podman-build:
	$(PODMAN) build -t safe-create2-forensics-validator:foundry .
podman-test: podman-cache
	$(PODMAN_RUN) "forge fmt --check && forge build --sizes && forge test -vvv"
podman-validate-case: podman-cache
	@test -f "$(CASE)" || (echo "Missing $(CASE)"; exit 1)
	$(PODMAN_RUN) "set -a; . './$(CASE)'; set +a; forge script script/ValidateSafeProxy.s.sol --rpc-url '$(or $(RPC_URL),$(WLD_RPC_URL))'"
podman-simulate-bsc-fork: podman-cache
	@test -f "$(CASE)" || (echo "Missing $(CASE)"; exit 1)
	$(PODMAN_RUN) "set -a; . './$(CASE)'; set +a; anvil --host 127.0.0.1 --port 8545 --fork-url '$(BSC_RPC_URL)' >/tmp/anvil.log 2>&1 & ANVIL_PID=\$$!; trap 'kill \$$ANVIL_PID 2>/dev/null || true' EXIT; for i in \$$(seq 1 30); do cast block-number --rpc-url http://127.0.0.1:8545 >/dev/null 2>&1 && break; sleep 1; done; forge script script/SimulateBscRecovery.s.sol --rpc-url http://127.0.0.1:8545 -vvv"
docker-build:
	docker build -t safe-create2-forensics-validator:foundry .
docker-test:
	docker run --rm -v "$$(pwd):/workspace" -w /workspace $(FOUNDRY_IMAGE) "forge test -vvv"
ci: fmt-check build test
