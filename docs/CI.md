# CI and reproducible build policy

This repository uses Foundry/Forge and Solidity 0.7.6 for the validator. Safe v1.3.0 specifies Solidity 0.7.6 with optimizer disabled.

Official Foundry container:
https://github.com/foundry-rs/foundry/pkgs/container/foundry

Required CI checks:
1. forge fmt --check
2. forge build --sizes
3. forge test
4. Optional forge coverage
5. Read-only historical RPC validation for the case

No private key is required and CI must never broadcast transactions.

## Historical fork

A permanent public testnet is not required. Anvil supports forking an EVM-compatible chain at a specific block.

Example:
RPC_URL="https://..." FORK_BLOCK="<block>" make anvil-fork

Record the RPC provider and fork block for forensic reproducibility.

## Docker
make docker-build
make docker-test

Do not put private keys, recovery phrases, exchange credentials, API secrets, or support credentials in this repository.
