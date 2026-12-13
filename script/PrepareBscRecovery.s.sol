// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "forge-std/console2.sol";

interface IERC20 {
    function balanceOf(address account) external view returns (uint256);
    function decimals() external view returns (uint8);
    function transfer(address to, uint256 amount) external returns (bool);
}

/**
 * PREPARE step for the real BSC recovery flow.
 *
 * Read-only (NO broadcast). This script builds the Safe `execTransaction`
 * parameters for sweeping the trapped USDC to a destination, computes the
 * EIP-712 transaction hash (`safeTxHash`) that OWNER_EOA must sign, and prints
 * everything a human needs to sign offline.
 *
 * Safety model:
 *   - The *deploy* of the Safe proxy is permissionless (anyone can do it).
 *   - The *execTransaction* MUST be signed by OWNER_EOA (threshold 1).
 *   - This script never touches a private key. It only prepares + prints.
 *
 * Usage (against a BSC fork or mainnet RPC, read-only):
 *   set -a; source evidence/tx-<case>.env; set +a
 *   forge script script/PrepareBscRecovery.s.sol \
 *     --rpc-url $BSC_RPC_URL -vvv
 *
 * Then sign the printed safeTxHash (locally; this script never touches a key):
 *   cast wallet sign --no-hash $SAFE_TX_HASH --private-key ...
 * The signature is 0x + 130 hex chars: r = first 64 hex after the 0x,
 * s = next 64 hex, v = last byte (27/28). Split it manually into R, S, V.
 */
contract PrepareBscRecovery is Script {
    // CASE-SENSITIVE (EIP-55 checksum).
    address constant BSC_USDC = 0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d;
    address constant DEFAULT_SIM_DEST = 0x000000000000000000000000000000000000dEaD;

    // Safe v1.3.0 EIP-712 domain (verifyingContract = the Safe proxy address).
    bytes32 constant DOMAIN_SEPARATOR_TYPEHASH = keccak256("EIP712Domain(uint256 chainId,address verifyingContract)");
    // SafeTx typehash (Safe v1.3.0).
    bytes32 constant SAFE_TX_TYPEHASH = keccak256(
        "SafeTx(address to,uint256 value,bytes data,uint8 operation,uint256 safeTxGas,"
        "uint256 baseGas,uint256 gasPrice,address gasToken,address refundReceiver,uint256 nonce)"
    );

    function run() external view {
        address expectedProxy = vm.envAddress("EXPECTED_PROXY");
        address owner = vm.envAddress("OWNER_EOA");
        address destination = vm.envOr("RECOVERY_DESTINATION", DEFAULT_SIM_DEST);
        require(destination != address(0), "Invalid destination");

        uint256 balance = IERC20(BSC_USDC).balanceOf(expectedProxy);
        require(balance > 0, "No USDC balance at proxy on BSC");

        bytes memory transferCalldata = abi.encodeWithSelector(IERC20.transfer.selector, destination, balance);
        // to = token, value = 0, data = transfer, operation = 0 (Call)
        bytes32 txHash = safeTxHash(
            expectedProxy,
            BSC_USDC,
            0,
            transferCalldata,
            0, // safeTxGas
            0, // baseGas
            0, // gasPrice
            address(0), // gasToken
            payable(address(0)), // refundReceiver
            0 // nonce (Safe freshly deployed)
        );

        console2.log("=== PREPARE REAL BSC RECOVERY (READ-ONLY) ===");
        console2.log("Safe proxy:", expectedProxy);
        console2.log("Owner (must sign):", owner);
        console2.log("Destination:", destination);
        console2.log("USDC balance (wei):", balance);
        console2.log("transfer calldata:", vm.toString(transferCalldata));
        console2.log("");
        console2.log("=== EIP-712 safeTxHash to sign (64 hex bytes, no 0x) ===");
        console2.logBytes32(txHash);
        console2.log("");
        console2.log(
            "Sign with: cast wallet sign --no-hash <hash> --private-key ... (signature 0x + 130 hex: r = first 64 hex, s = next 64, v = last byte)"
        );
    }

    function safeTxHash(
        address safe,
        address to,
        uint256 value,
        bytes memory data,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address payable refundReceiver,
        uint256 nonce
    ) internal view returns (bytes32) {
        bytes32 domainSeparator = keccak256(abi.encode(DOMAIN_SEPARATOR_TYPEHASH, block.chainid, safe));
        bytes32 structHash = keccak256(
            abi.encode(
                SAFE_TX_TYPEHASH,
                to,
                value,
                keccak256(data),
                uint8(0), // operation: Call
                safeTxGas,
                baseGas,
                gasPrice,
                gasToken,
                refundReceiver,
                nonce
            )
        );
        return keccak256(abi.encodePacked(bytes1(0x19), bytes1(0x01), domainSeparator, structHash));
    }
}
