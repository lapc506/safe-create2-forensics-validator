// SPDX-License-Identifier: MIT
pragma solidity 0.7.6;

import "forge-std/Script.sol";
import "../src/SafeCreate2Validator.sol";

/**
 * Read-only validation script. It does not broadcast transactions.
 *
 * Source: Foundry deterministic deployments:
 * https://www.getfoundry.sh/guides/deterministic-deployments-using-create2
 *
 * Source: Safe Proxy Factory:
 * https://github.com/safe-fndn/safe-smart-account/blob/main/contracts/proxies/SafeProxyFactory.sol
 */
contract ValidateSafeProxy is Script {
    function run() external view {
        SafeCreate2Validator validator = new SafeCreate2Validator();

        address factory = vm.envAddress("SAFE_PROXY_FACTORY");
        address singleton = vm.envAddress("SAFE_SINGLETON");
        address expectedProxy = vm.envAddress("EXPECTED_PROXY");
        uint256 saltNonce = vm.envUint("SALT_NONCE");
        bytes memory initializer = vm.envBytes("INITIALIZER");

        bytes memory proxyCreationCode =
            ISafeProxyFactory130(factory).proxyCreationCode();

        (
            address predicted,
            bytes32 salt,
            bytes32 initCodeHash
        ) = validator.predictSafeProxy(
            proxyCreationCode,
            singleton,
            initializer,
            saltNonce
        );

        console2.log("Factory:", factory);
        console2.log("Singleton:", singleton);
        console2.log("Expected proxy:", expectedProxy);
        console2.log("Predicted proxy:", predicted);
        console2.logBytes32(salt);
        console2.logBytes32(initCodeHash);

        require(
            factory == validator.SAFE_PROXY_FACTORY_V1_3_0(),
            "Unexpected Safe v1.3.0 factory"
        );
        require(
            predicted == expectedProxy,
            "CREATE2 address mismatch"
        );
    }
}
