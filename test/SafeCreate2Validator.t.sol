// SPDX-License-Identifier: MIT
pragma solidity 0.7.6;

import "forge-std/Test.sol";
import "../src/SafeCreate2Validator.sol";

contract SafeCreate2ValidatorTest is Test {
    SafeCreate2Validator validator;

    function setUp() public {
        validator = new SafeCreate2Validator();
    }

    function testSafeSaltIsDeterministic() public {
        bytes memory initializer = hex"12345678";
        assertEq(
            validator.safeSalt(initializer, 1),
            validator.safeSalt(initializer, 1)
        );
    }

    function testSafeSaltChangesWithNonce() public {
        bytes memory initializer = hex"12345678";
        assertTrue(
            validator.safeSalt(initializer, 1) !=
            validator.safeSalt(initializer, 2)
        );
    }

    function testInitCodeAppendsSingletonAs32ByteWord() public {
        bytes memory creationCode = hex"6000";
        address singleton = address(0x1234567890123456789012345678901234567890);

        bytes memory initCode =
            validator.buildInitCode(creationCode, singleton);

        assertEq(initCode.length, 2 + 32);
    }

    function testCreate2FormulaIsDeterministic() public {
        bytes memory initCode = hex"60006000";
        bytes32 salt = bytes32(uint256(1));

        address a = validator.computeCreate2Address(
            validator.SAFE_PROXY_FACTORY_V1_3_0(),
            salt,
            initCode
        );

        address b = validator.computeCreate2Address(
            validator.SAFE_PROXY_FACTORY_V1_3_0(),
            salt,
            initCode
        );

        assertEq(a, b);
    }
}
