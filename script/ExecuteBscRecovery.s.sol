// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";
import "forge-std/console2.sol";

interface ISafeProxyFactory {
    function createProxyWithNonce(address _singleton, bytes memory initializer, uint256 saltNonce)
        external
        returns (address proxy);
}

interface IGnosisSafe {
    function getOwners() external view returns (address[] memory);
    function getThreshold() external view returns (uint256);
    function nonce() external view returns (uint256);
    function VERSION() external view returns (string memory);
    function execTransaction(
        address to,
        uint256 value,
        bytes calldata data,
        uint8 operation,
        uint256 safeTxGas,
        uint256 baseGas,
        uint256 gasPrice,
        address gasToken,
        address payable refundReceiver,
        bytes memory signatures
    ) external payable returns (bool success);
}

interface IERC20 {
    function balanceOf(address account) external view returns (uint256);
    function transfer(address to, uint256 amount) external returns (bool);
}

/**
 * EXECUTE step for the real BSC recovery flow.
 *
 * Broadcastable against BSC mainnet. Assumes:
 *   - The Safe proxy already exists at EXPECTED_PROXY (deployed via
 *     createProxyWithNonce, permissionless) OR is deployed here first.
 *   - The user supplies the OWNER_EOA signature (r,s,v) over the EIP-712
 *     safeTxHash computed by script/PrepareBscRecovery.s.sol.
 *
 * WARNING: This is a REAL transaction. Confirm destination + signature before
 * running with --broadcast. Never sign with a key you do not control.
 *
 * Usage:
 *   set -a; source evidence/tx-<case>.env; set +a
 *   forge script script/ExecuteBscRecovery.s.sol \
 *     --sig "run(bytes32,bytes32,uint8)" $R $S $V \
 *     --rpc-url $BSC_RPC_URL --broadcast --private-key $BROADCASTER_PRIVATE_KEY
 * ($BROADCASTER_PRIVATE_KEY only pays gas; it need not be OWNER_EOA. In the
 * Makefile it is required by the podman-execute-recovery target.)
 *
 * The script opens the broadcast block itself (vm.startBroadcast() /
 * vm.stopBroadcast(), no arguments): only the calls inside that block are
 * transmitted. The broadcaster key never enters the script; it comes from
 * the CLI (--private-key $BROADCASTER_PRIVATE_KEY, see Makefile).
 */
contract ExecuteBscRecovery is Script {
    address constant BSC_USDC = 0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d;

    function run(bytes32 r, bytes32 s, uint8 v) external {
        address factory = vm.envAddress("SAFE_PROXY_FACTORY");
        address singleton = vm.envAddress("SAFE_SINGLETON");
        address expectedProxy = vm.envAddress("EXPECTED_PROXY");
        uint256 saltNonce = vm.envUint("SALT_NONCE");
        bytes memory initializer = vm.envBytes("INITIALIZER");
        address destination = vm.envAddress("RECOVERY_DESTINATION");

        // One broadcast block covers both state-changing calls (conditional
        // deploy + execTransaction); the broadcaster account comes from the
        // CLI (--private-key), never from this script. Sanity requires and the
        // final log run after stopBroadcast, outside the block.
        vm.startBroadcast();

        // If proxy not deployed yet, deploy it (permissionless).
        if (expectedProxy.code.length == 0) {
            ISafeProxyFactory(factory).createProxyWithNonce(singleton, initializer, saltNonce);
        }

        uint256 balance = IERC20(BSC_USDC).balanceOf(expectedProxy);

        bytes memory transferCalldata = abi.encodeWithSelector(IERC20.transfer.selector, destination, balance);
        bytes memory sig = abi.encodePacked(r, s, v);

        bool ok = IGnosisSafe(expectedProxy)
            .execTransaction(
                BSC_USDC,
                0,
                transferCalldata,
                0, // operation: Call
                0,
                0,
                0,
                address(0),
                payable(address(0)),
                sig
            );

        vm.stopBroadcast();

        require(expectedProxy.code.length > 0, "Deploy failed");
        require(balance > 0, "No USDC balance");
        require(ok, "Safe execTransaction failed");
        require(IERC20(BSC_USDC).balanceOf(expectedProxy) == 0, "Proxy not swept");

        console2.log("Recovery executed. Destination received USDC. Safe nonce:", IGnosisSafe(expectedProxy).nonce());
    }
}
