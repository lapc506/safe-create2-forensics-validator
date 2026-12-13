// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import {ISafeCreate2Validator, ValidateCase} from "../../../core/use-cases/ValidateCase.sol";

/**
 * Driving adapter (CLI entrypoint). Read-only validation script. It does
 * not broadcast transactions.
 *
 * Deploys the Solidity 0.7.6 SafeCreate2Validator bytecode via deployCode
 * so contracts/core/entities/SafeCreate2Validator.sol keeps its exact
 * 0.7.6 compiler settings while forge-std 1.17.0 compiles under 0.8.x.
 * Env access, logging and final requires live here; the verification
 * itself is delegated to the ValidateCase use-case.
 */
contract ValidateSafeProxy is Script {
    function run() external {
        ISafeCreate2Validator validator =
            ISafeCreate2Validator(deployCode("SafeCreate2Validator.sol:SafeCreate2Validator"));

        address factory = vm.envAddress("SAFE_PROXY_FACTORY");
        address singleton = vm.envAddress("SAFE_SINGLETON");
        address expectedProxy = vm.envAddress("EXPECTED_PROXY");
        uint256 saltNonce = vm.envUint("SALT_NONCE");
        bytes memory initializer = vm.envBytes("INITIALIZER");

        (address predicted, bytes32 salt, bytes32 initCodeHash) =
            ValidateCase.verify(validator, factory, singleton, initializer, saltNonce);

        console2.log("Factory:", factory);
        console2.log("Singleton:", singleton);
        console2.log("Expected proxy:", expectedProxy);
        console2.log("Predicted proxy:", predicted);
        console2.logBytes32(salt);
        console2.logBytes32(initCodeHash);

        require(factory == validator.SAFE_PROXY_FACTORY_V1_3_0(), "Unexpected Safe v1.3.0 factory");
        require(predicted == expectedProxy, "CREATE2 address mismatch");
    }
}
