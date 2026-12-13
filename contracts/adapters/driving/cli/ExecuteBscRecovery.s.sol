// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "forge-std/console2.sol";
import {IGnosisSafe, IERC20} from "../../../ports/driven/chain/ISafeChain.sol";
import {ExecuteRecovery} from "../../../core/use-cases/ExecuteRecovery.sol";

/**
 * Driving adapter (CLI entrypoint). EXECUTE step for the real BSC
 * recovery flow.
 *
 * Broadcastable against BSC mainnet. Assumes:
 *   - The Safe proxy already exists at EXPECTED_PROXY (deployed via
 *     createProxyWithNonce, permissionless) OR is deployed here first.
 *   - The user supplies the OWNER_EOA signature (r,s,v) over the EIP-712
 *     safeTxHash computed by the prepare adapter.
 *
 * WARNING: This is a REAL transaction. Confirm destination + signature before
 * running with --broadcast. Never sign with a key you do not control.
 *
 * Usage:
 *   set -a; source evidence/tx-<case>.env; set +a
 *   forge script adapters/driving/cli/ExecuteBscRecovery.s.sol \
 *     --sig "run(bytes32,bytes32,uint8)" $R $S $V \
 *     --rpc-url $BSC_RPC_URL --broadcast --private-key $BROADCASTER_PRIVATE_KEY
 * ($BROADCASTER_PRIVATE_KEY only pays gas; it need not be OWNER_EOA. In the
 * Makefile it is required by the podman-execute-recovery target.)
 *
 * This adapter opens the broadcast block itself (vm.startBroadcast() /
 * vm.stopBroadcast(), no arguments) and delegates the deploy + exec to
 * the ExecuteRecovery use-case inside that block: only the calls inside
 * the block are transmitted. The broadcaster key never enters the
 * script; it comes from the CLI (--private-key $BROADCASTER_PRIVATE_KEY,
 * see Makefile).
 */
contract ExecuteBscRecovery is Script {
    address constant BSC_USDC = 0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d;

    function run(bytes32 r, bytes32 s, uint8 v) external {
        ExecuteRecovery.Params memory p;
        p.factory = vm.envAddress("SAFE_PROXY_FACTORY");
        p.singleton = vm.envAddress("SAFE_SINGLETON");
        p.expectedProxy = vm.envAddress("EXPECTED_PROXY");
        p.saltNonce = vm.envUint("SALT_NONCE");
        p.initializer = vm.envBytes("INITIALIZER");
        p.token = BSC_USDC;
        p.destination = vm.envAddress("RECOVERY_DESTINATION");
        p.r = r;
        p.s = s;
        p.v = v;

        // One broadcast block covers both state-changing calls (conditional
        // deploy + execTransaction); the broadcaster account comes from the
        // CLI (--private-key), never from this script. Sanity requires and the
        // final log run after stopBroadcast, outside the block.
        vm.startBroadcast();

        (bool ok, uint256 balance) = ExecuteRecovery.execute(p);

        vm.stopBroadcast();

        require(p.expectedProxy.code.length > 0, "Deploy failed");
        require(balance > 0, "No USDC balance");
        require(ok, "Safe execTransaction failed");
        require(IERC20(BSC_USDC).balanceOf(p.expectedProxy) == 0, "Proxy not swept");

        console2.log("Recovery executed. Destination received USDC. Safe nonce:", IGnosisSafe(p.expectedProxy).nonce());
    }
}
