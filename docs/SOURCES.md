# Sources and provenance

## CREATE2

Foundry's deterministic deployment guide documents the EIP-1014 address formula:

`keccak256(0xff ++ deployer ++ salt ++ keccak256(init_code))[12:]`

Source:
https://www.getfoundry.sh/guides/deterministic-deployments-using-create2

NOWNodes independently describes the same formula and emphasizes that constructor arguments are part of `init_code`:

https://nownodes.io/blog/create2-in-solidity-how-to-predict-contract-addresses-across-networks/

## Safe v1.3.0

Safe's deployment changelog records v1.3.0 with Solidity 0.7.6 and the canonical Proxy Factory address:

`0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2`

Source:
https://github.com/safe-fndn/safe-smart-account/blob/main/CHANGELOG.md

The Proxy Factory source shows that `createProxyWithNonce` derives the salt from the initializer hash and `saltNonce`, then calls `deployProxy`; `deployProxy` uses CREATE2 and constructs the deployment data from `SafeProxy.creationCode` plus the singleton constructor argument:

https://github.com/safe-fndn/safe-smart-account/blob/main/contracts/proxies/SafeProxyFactory.sol

## Address verification

The v1.3.0 factory address is also independently listed by the deployed contract metadata:

https://etherscan.io/address/0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2
