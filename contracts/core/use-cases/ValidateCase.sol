// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ISafeProxyFactory130} from "../../ports/driven/chain/ISafeChain.sol";

/**
 * Interface of the solc 0.7.6 entity binary (core/entities/
 * SafeCreate2Validator.sol), deployed by the driving adapter via
 * deployCode. It is declared here, in the use-case, because a 0.8.x
 * source cannot import the 0.7.6 entity source; the entity itself stays
 * import-free. Same interface the former Validate script and tests used.
 */
interface ISafeCreate2Validator {
    function SAFE_PROXY_FACTORY_V1_3_0() external view returns (address);

    function predictSafeProxy(
        bytes memory proxyCreationCode,
        address singleton,
        bytes memory initializer,
        uint256 saltNonce
    ) external pure returns (address predicted, bytes32 salt, bytes32 initCodeHash);
}

/**
 * Use-case: verify a case against the deployed Safe v1.3.0 factory.
 *
 * Stateless internal library: reads proxyCreationCode() through the
 * chain port and asks the validator entity for the CREATE2 prediction.
 * Env access, deployCode, logging and the final requires stay in the
 * driving CLI adapter, preserving the original call order.
 */
library ValidateCase {
    function verify(
        ISafeCreate2Validator validator,
        address factory,
        address singleton,
        bytes memory initializer,
        uint256 saltNonce
    ) internal view returns (address predicted, bytes32 salt, bytes32 initCodeHash) {
        bytes memory proxyCreationCode = ISafeProxyFactory130(factory).proxyCreationCode();
        return validator.predictSafeProxy(proxyCreationCode, singleton, initializer, saltNonce);
    }
}
