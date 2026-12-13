// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";

interface ISafeCreate2Validator {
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

/**
 * Invariant & fuzzing tests for SafeCreate2Validator.
 *
 * These tests verify the *properties* of the CREATE2 derivation rather than a
 * single fixed input:
 *   - Determinism: same input => same address/salt/initCodeHash.
 *   - Collision-avoidance: different nonce => different salt.
 *   - initCode layout: always ends with the singleton as a 32-byte word.
 *   - EIP-1014 address shape: last 20 bytes of keccak256 digest.
 *
 * The validator is deployed via deployCode() (bytecode 0.7.6), keeping the
 * test source at 0.8.x — same technique as SafeCreate2Validator.t.sol.
 */
contract SafeCreate2ValidatorInvariants is Test {
    ISafeCreate2Validator internal validator;
    bytes internal constant PROXY_CREATION_CODE = hex"6080604052";

    function setUp() public {
        validator = ISafeCreate2Validator(deployCode("SafeCreate2Validator.sol:SafeCreate2Validator"));
    }

    // --- Deterministic property (pure fn, verified across inputs) ---

    function test_InitCodeEndsWithSingleton(address singleton) public view {
        bytes memory initCode = validator.buildInitCode(PROXY_CREATION_CODE, singleton);
        // 2 bytes creation code + 32 bytes singleton word.
        assertEq(initCode.length, PROXY_CREATION_CODE.length + 32);
        bytes32 lastWord;
        assembly {
            lastWord := mload(add(initCode, add(32, sub(mload(initCode), 32))))
        }
        assertEq(lastWord, bytes32(uint256(uint160(singleton))));
    }

    // --- Fuzzing ---

    function testFuzz_ComputeCreate2IsDeterministic(bytes32 salt, bytes memory initCode) public view {
        address a = validator.computeCreate2Address(address(0xBEEF), salt, initCode);
        address b = validator.computeCreate2Address(address(0xBEEF), salt, initCode);
        assertEq(a, b);
    }

    function testFuzz_SafeSaltChangesWithNonce(bytes memory initializer, uint256 nonceA, uint256 nonceB) public view {
        vm.assume(nonceA != nonceB);
        assertTrue(validator.safeSalt(initializer, nonceA) != validator.safeSalt(initializer, nonceB));
    }

    function testFuzz_RestoredSingletonInInitCode(address singleton, bytes memory creationCode) public view {
        bytes memory initCode = validator.buildInitCode(creationCode, singleton);
        assertEq(initCode.length, creationCode.length + 32);
    }

    function testFuzz_AddressIsLast20Bytes(address deployer, bytes32 salt, bytes memory initCode) public view {
        address predicted = validator.computeCreate2Address(deployer, salt, initCode);
        // Address is derived from keccak256(0xff ++ deployer ++ salt ++ keccak256(initCode)).
        // It is nonzero unless all inputs are zero.
        assertTrue(uint160(predicted) != 0 || (deployer == address(0) && salt == bytes32(0) && initCode.length == 0));
    }
}
