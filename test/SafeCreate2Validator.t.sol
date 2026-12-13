// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";

interface ISafeCreate2Validator {
    function SAFE_PROXY_FACTORY_V1_3_0() external view returns (address);

    function safeSalt(bytes memory initializer, uint256 saltNonce) external pure returns (bytes32);

    function computeCreate2Address(address deployer, bytes32 salt, bytes memory initCode)
        external
        pure
        returns (address);

    function buildInitCode(bytes memory proxyCreationCode, address singleton) external pure returns (bytes memory);

    function predictSafeProxy(
        bytes memory proxyCreationCode,
        address singleton,
        bytes memory initializer,
        uint256 saltNonce
    ) external pure returns (address predicted, bytes32 salt, bytes32 initCodeHash);
}

contract SafeCreate2ValidatorTest is Test {
    ISafeCreate2Validator validator;

    // Exact 486-byte SafeProxy v1.3.0 creation code returned by
    // 0xa6B71E26C5e0845f74c812102Ca7114b6a896AB2.proxyCreationCode() on World Chain & BSC.
    bytes constant SAFE_V130_PROXY_CREATION_CODE =
        hex"608060405234801561001057600080fd5b506040516101e63803806101e68339818101604052602081101561003357600080fd5b8101908080519060200190929190505050600073ffffffffffffffffffffffffffffffffffffffff168173ffffffffffffffffffffffffffffffffffffffff1614156100ca576040517f08c379a00000000000000000000000000000000000000000000000000000000081526004018080602001828103825260228152602001806101c46022913960400191505060405180910390fd5b806000806101000a81548173ffffffffffffffffffffffffffffffffffffffff021916908373ffffffffffffffffffffffffffffffffffffffff1602179055505060ab806101196000396000f3fe608060405273ffffffffffffffffffffffffffffffffffffffff600054167fa619486e0000000000000000000000000000000000000000000000000000000060003514156050578060005260206000f35b3660008037600080366000845af43d6000803e60008114156070573d6000fd5b3d6000f3fea2646970667358221220d1429297349653a4918076d650332de1a1068c5f3e07c5c82360c277770b955264736f6c63430007060033496e76616c69642073696e676c65746f6e20616464726573732070726f7669646564";

    function setUp() public {
        validator = ISafeCreate2Validator(deployCode("SafeCreate2Validator.sol:SafeCreate2Validator"));
    }

    function testSafeSaltIsDeterministic() public view {
        bytes memory initializer = hex"12345678";
        assertEq(validator.safeSalt(initializer, 1), validator.safeSalt(initializer, 1));
    }

    function testSafeSaltChangesWithNonce() public view {
        bytes memory initializer = hex"12345678";
        assertTrue(validator.safeSalt(initializer, 1) != validator.safeSalt(initializer, 2));
    }

    function testInitCodeAppendsSingletonAs32ByteWord() public view {
        bytes memory creationCode = hex"6000";
        address singleton = address(0x1234567890123456789012345678901234567890);

        bytes memory initCode = validator.buildInitCode(creationCode, singleton);

        assertEq(initCode.length, 2 + 32);
    }

    function testCreate2FormulaIsDeterministic() public view {
        bytes memory initCode = hex"60006000";
        bytes32 salt = bytes32(uint256(1));

        address a = validator.computeCreate2Address(validator.SAFE_PROXY_FACTORY_V1_3_0(), salt, initCode);
        address b = validator.computeCreate2Address(validator.SAFE_PROXY_FACTORY_V1_3_0(), salt, initCode);

        assertEq(a, b);
    }

    function testPredictsJuanCarlosWorldAppSafeProxy() public view {
        // CASE-SENSITIVE (EIP-55 checksum): Solidity >=0.8 rejects mixed-case literals with wrong casing.
        address singleton = 0xd9Db270c1B5E3Bd161E8c8503c55cEABeE709552;
        address owner = 0x6Cc524d11d1B7A3BBC60b3c2B59621a155e50056;
        address expectedProxy = 0xf7D4B9e81a83Ba8b117e30d7A3128A527aC926a2;
        uint256 saltNonce = 2337204; // 0x23a9b4 from deployBatch index 55

        address[] memory owners = new address[](1);
        owners[0] = owner;
        bytes memory initializer = abi.encodeWithSignature(
            // CASE-SENSITIVE: exact ABI signature string; any casing change alters the 4-byte selector & salt.
            "setup(address[],uint256,address,bytes,address,address,uint256,address)",
            owners,
            uint256(1),
            address(0),
            bytes(""),
            address(0),
            address(0),
            uint256(0),
            address(0)
        );

        (address predicted, bytes32 salt, bytes32 initCodeHash) =
            validator.predictSafeProxy(SAFE_V130_PROXY_CREATION_CODE, singleton, initializer, saltNonce);

        assertEq(salt, 0x67dc7b4d28509868b250a5a25711852d5e773ddcb23a27da2bf7436ab3311bf5);
        assertEq(initCodeHash, 0x56e3081a3d1bb38ed4eed1a39f7729c3cc77c7825794c15bbf326f3047fd779c);
        assertEq(predicted, expectedProxy);
    }
}
