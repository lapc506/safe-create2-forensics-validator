SHELL := /bin/bash
.DEFAULT_GOAL := ci
FORGE ?= forge
CAST ?= cast
ANVIL ?= anvil
RPC_URL ?=
FORK_BLOCK ?=
CASE ?= evidence/tx-e2fbeba669bbf2eccf097f562989f30418d341dd56ea9ed38e22cb0f0840a801.env

.PHONY: install fmt fmt-check build test test-v snapshot coverage clean ci docker-build docker-test anvil anvil-fork validate-case
install:
	$(FORGE) install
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
	set -a; source "$(CASE)"; set +a; \
	$(FORGE) script script/ValidateSafeProxy.s.sol --rpc-url "$\{RPC_URL\}"
docker-build:
	docker build -t safe-create2-forensics-validator:foundry .
docker-test:
	docker run --rm -v "$\(pwd\):/workspace" -w /workspace ghcr.io/foundry-rs/foundry:latest forge test -vvv
ci: fmt-check build test
