// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "forge-std/console2.sol";
import {PrepareRecovery} from "../../../core/use-cases/PrepareRecovery.sol";

/**
 * Driving adapter (CLI entrypoint). PREPARE step for the real BSC
 * recovery flow.
 *
 * Read-only (NO broadcast). Env access and operator guidance live here;
 * the preparation logic (balance + calldata + EIP-712 safeTxHash) lives
 * in the PrepareRecovery use-case.
 *
 * Safety model:
 *   - The *deploy* of the Safe proxy is permissionless (anyone can do it).
 *   - The *execTransaction* MUST be signed by OWNER_EOA (threshold 1).
 *   - This script never touches a private key. It only prepares + prints.
 *
 * Usage (against a BSC fork or mainnet RPC, read-only):
 *   set -a; source evidence/tx-<case>.env; set +a
 *   forge script adapters/driving/cli/PrepareBscRecovery.s.sol \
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

    function run() external view {
        address expectedProxy = vm.envAddress("EXPECTED_PROXY");
        address owner = vm.envAddress("OWNER_EOA");
        address destination = vm.envOr("RECOVERY_DESTINATION", DEFAULT_SIM_DEST);

        (uint256 balance, bytes memory transferCalldata, bytes32 txHash) =
            PrepareRecovery.prepare(expectedProxy, BSC_USDC, destination);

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
}
