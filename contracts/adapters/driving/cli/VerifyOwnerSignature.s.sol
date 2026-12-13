// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";

/**
 * Read-only EIP-191 personal_sign verification script.
 * Confirms control of OWNER_EOA without exposing private keys.
 *
 * Usage:
 *   OWNER_EOA=0x6Cc524d11d1B7A3BBC60b3c2B59621a155e50056 \
 *   MESSAGE="Confirm ownership of 0x6Cc524d11d1B7A3BBC60b3c2B59621a155e50056 for BSC recovery of 0xf7D4B9e81a83Ba8b117e30d7A3128A527aC926a2" \
 *   SIGNATURE=0x... \
 *   forge script adapters/driving/cli/VerifyOwnerSignature.s.sol
 *
 * No use-case is extracted: the recovery step needs the Script vm helper
 * (vm.toString) to build the EIP-191 hash, so it stays a thin driving
 * adapter moved as-is; extracting it would change the hash construction.
 */
contract VerifyOwnerSignature is Script {
    function run() external view {
        // CASE-SENSITIVE: environment variable names ("OWNER_EOA", "MESSAGE", "SIGNATURE") must match exact uppercase.
        address expectedOwner = vm.envAddress("OWNER_EOA");
        // CASE-SENSITIVE: EIP-191 personal_sign hashes exact UTF-8 bytes; changing a single letter's case breaks ecrecover.
        string memory message = vm.envString("MESSAGE");
        bytes memory sig = vm.envBytes("SIGNATURE");

        require(sig.length == 65, "Invalid signature length (expected 65 bytes)");

        bytes memory msgBytes = bytes(message);
        bytes32 ethSignedHash =
            keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n", vm.toString(msgBytes.length), msgBytes));

        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := mload(add(sig, 32))
            s := mload(add(sig, 64))
            v := byte(0, mload(add(sig, 96)))
        }
        if (v < 27) {
            v += 27;
        }
        require(v == 27 || v == 28, "Invalid v value");

        address recovered = ecrecover(ethSignedHash, v, r, s);
        console2.log("Expected owner:", expectedOwner);
        console2.log("Recovered signer:", recovered);
        require(recovered == expectedOwner, "Owner signature mismatch");
    }
}
