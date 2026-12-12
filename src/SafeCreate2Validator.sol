// SPDX-License-Identifier: MIT
pragma solidity 0.7.6;

/**
 * Forensic validator for Safe/Gnosis Safe Proxy Factory v1.3.0.
 *
 * Source: Safe Proxy Factory:
 * https://github.com/safe-fndn/safe-smart-account/blob/main/contracts/proxies/SafeProxyFactory.sol
 *
 * Source: Foundry CREATE2 formula:
 * https://www.getfoundry.sh/guides/deterministic-deployments-using-create2
 *
 * Source: NOWNodes CREATE2 explanation:
 * https://nownodes.io/blog/create2-in-solidity-how-to-predict-contract-addresses-across-networks/
 */
interface ISafeProxyFactory130 {
    function proxyCreationCode() external pure returns (bytes memory);
}

contract SafeCreate2Validator {
    address public constant SAFE_PROXY_FACTORY_V1_3_0 =
        0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2;

    /**
     * Safe v1.3.0 derives:
     *
     * keccak256(abi.encodePacked(keccak256(initializer), saltNonce))
     *
     * Source:
     * https://github.com/safe-fndn/safe-smart-account/blob/main/contracts/proxies/SafeProxyFactory.sol
     */
    function safeSalt(bytes memory initializer, uint256 saltNonce)
        public
        pure
        returns (bytes32)
    {
        return keccak256(abi.encodePacked(keccak256(initializer), saltNonce));
    }

    /**
     * EIP-1014 / CREATE2:
     *
     * keccak256(0xff ++ deployer ++ salt ++ keccak256(init_code))[12:]
     *
     * Source:
     * https://www.getfoundry.sh/guides/deterministic-deployments-using-create2
     */
    function computeCreate2Address(
        address deployer,
        bytes32 salt,
        bytes memory initCode
    ) public pure returns (address) {
        return address(uint160(uint256(keccak256(
            abi.encodePacked(
                bytes1(0xff),
                deployer,
                salt,
                keccak256(initCode)
            )
        ))));
    }

    /**
     * Mirrors Safe v1.3.0's deploymentData:
     *
     * abi.encodePacked(type(SafeProxy).creationCode, uint256(uint160(_singleton)))
     *
     * The creation code is supplied by the deployed factory itself, avoiding
     * accidental differences caused by rebuilding the proxy source locally.
     *
     * Source:
     * https://github.com/safe-fndn/safe-smart-account/blob/main/contracts/proxies/SafeProxyFactory.sol
     */
    function buildInitCode(
        bytes memory proxyCreationCode,
        address singleton
    ) public pure returns (bytes memory) {
        return abi.encodePacked(
            proxyCreationCode,
            uint256(uint160(singleton))
        );
    }

    /**
     * Full Safe v1.3.0 CREATE2 prediction.
     *
     * IMPORTANT: the CREATE2 deployer is the Safe Proxy Factory, not the
     * EOA that submitted the outer transaction.
     */
    function predictSafeProxy(
        bytes memory proxyCreationCode,
        address singleton,
        bytes memory initializer,
        uint256 saltNonce
    ) public pure returns (
        address predicted,
        bytes32 salt,
        bytes32 initCodeHash
    ) {
        salt = safeSalt(initializer, saltNonce);

        bytes memory initCode = buildInitCode(
            proxyCreationCode,
            singleton
        );

        initCodeHash = keccak256(initCode);

        predicted = computeCreate2Address(
            SAFE_PROXY_FACTORY_V1_3_0,
            salt,
            initCode
        );
    }
}
