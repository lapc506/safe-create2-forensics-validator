# Safe CREATE2 Forensics Validator

A reproducible Foundry project for validating the deterministic deployment formula used by Safe/Gnosis Safe Proxy Factory v1.3.0.

It separates:

1. EIP-1014 CREATE2 address math.
2. Safe Proxy Factory v1.3.0 salt derivation.
3. Exact SafeProxy creation bytecode retrieved from the deployed factory.
4. The singleton constructor argument appended to that creation bytecode.
5. Optional comparison with an expected proxy address.

This project is intended for forensic/technical validation. It does not broadcast transactions or move funds.

## Sources

- Foundry deterministic deployments guide:
  https://www.getfoundry.sh/guides/deterministic-deployments-using-create2
- NOWNodes CREATE2 guide:
  https://nownodes.io/blog/create2-in-solidity-how-to-predict-contract-addresses-across-networks/
- Safe v1.3.0 deployment documentation/changelog:
  https://github.com/safe-fndn/safe-smart-account/blob/main/CHANGELOG.md
- Safe Proxy Factory source:
  https://github.com/safe-fndn/safe-smart-account/blob/main/contracts/proxies/SafeProxyFactory.sol
- Safe Proxy Factory v1.3.0 address:
  https://etherscan.io/address/0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2

## Important distinction

For a Safe Proxy Factory v1.3.0 deployment, the CREATE2 deployer is the factory contract itself.

The factory derives:

`proxySalt = keccak256(abi.encodePacked(keccak256(initializer), saltNonce))`

and constructs the CREATE2 init code as:

`abi.encodePacked(type(SafeProxy).creationCode, uint256(uint160(singleton)))`

The validator therefore uses the factory's own `proxyCreationCode()` result. This avoids accidentally changing the init-code hash by recompiling a locally reconstructed proxy with different metadata, compiler settings, or source layout.

## Run

Install Foundry and dependencies, then:

```bash
forge install
forge test -vvv
```

For a configured RPC:

```bash
export RPC_URL="https://..."
export SAFE_PROXY_FACTORY="0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2"
export SAFE_SINGLETON="0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552"
export EXPECTED_PROXY="0x..."
export SALT_NONCE="0"
export INITIALIZER="0x..."

forge script script/ValidateSafeProxy.s.sol --rpc-url "$RPC_URL"
```

No private key is required by the validation script.

## Evidence discipline

For an actual forensic case, preserve the exact:

- transaction hash;
- chain/network;
- factory address;
- singleton address;
- initializer calldata bytes;
- `saltNonce`;
- expected proxy address;
- `proxyCreationCode()` bytes or its hash;
- RPC endpoint/provider used for the read;
- block number at which the evidence was observed.

Do not substitute decoded/re-encoded initializer data for the original calldata when doing the final comparison.
