// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Test.sol";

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
 * On-chain replay test (fork of BNB Smart Chain).
 *
 * Follows the multi-dimensional validation idea of SolContractEval
 * (arXiv:2509.23824): replay the real recovery flow on a fork and assert
 * final storage state consistency (balances swept, nonce incremented) and the
 * execution status of every step.
 *
 * Requires `BSC_RPC_URL` env (or uses the public BSC RPC).
 * Run via: `make podman-test-replay`.
 */
contract RecoveryReplayTest is Test {
    // CASE-SENSITIVE (EIP-55 checksum).
    address constant BSC_USDC = 0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d;
    address constant DEFAULT_DEST = 0x000000000000000000000000000000000000dEaD;

    address factory;
    address singleton;
    address expectedProxy;
    address owner;
    uint256 saltNonce;
    bytes initializer;
    address destination;

    function setUp() public {
        factory = vm.envAddress("SAFE_PROXY_FACTORY");
        singleton = vm.envAddress("SAFE_SINGLETON");
        expectedProxy = vm.envAddress("EXPECTED_PROXY");
        owner = vm.envAddress("OWNER_EOA");
        saltNonce = vm.envUint("SALT_NONCE");
        initializer = vm.envBytes("INITIALIZER");
        destination = vm.envOr("RECOVERY_DESTINATION", DEFAULT_DEST);
    }

    function test_ReplayBscRecovery() public {
        string memory rpc = vm.envString("BSC_RPC_URL");
        uint256 fork = vm.createFork(rpc);
        vm.selectFork(fork);

        // --- Pre-deployment state (as observed on-chain) ---
        assertEq(IERC20(BSC_USDC).balanceOf(expectedProxy), 471054672580000000000, "pre USDC balance");
        assertEq(expectedProxy.code.length, 0, "proxy must not be deployed yet");

        // --- Step 1: permissionless deterministic deploy ---
        vm.prank(owner);
        address deployed = ISafeProxyFactory(factory).createProxyWithNonce(singleton, initializer, saltNonce);
        assertEq(deployed, expectedProxy, "deployed != predicted proxy");
        assertTrue(deployed.code.length > 0, "proxy has no runtime code");

        // --- Step 2: Safe state consistency ---
        address[] memory owners = IGnosisSafe(deployed).getOwners();
        assertEq(owners.length, 1, "owner count");
        assertEq(owners[0], owner, "owner mismatch");
        assertEq(IGnosisSafe(deployed).getThreshold(), 1, "threshold");
        assertEq(IGnosisSafe(deployed).VERSION(), "1.3.0", "version");

        uint256 preDest = IERC20(BSC_USDC).balanceOf(destination);

        // --- Step 3: execute recovery via execTransaction ---
        // Pre-validated signature (v=1) for msg.sender == owner; valid only on fork.
        bytes memory sig = abi.encodePacked(uint256(uint160(owner)), uint256(0), uint8(1));
        uint256 balance = IERC20(BSC_USDC).balanceOf(deployed);
        bytes memory calldata_ = abi.encodeWithSelector(IERC20.transfer.selector, destination, balance);

        // startPrank persists for the execTransaction call. (prank would only apply
        // to the next call and be consumed before execTransaction.)
        vm.startPrank(owner);
        bool ok = IGnosisSafe(deployed)
            .execTransaction(BSC_USDC, 0, calldata_, 0, 0, 0, 0, address(0), payable(address(0)), sig);
        vm.stopPrank();
        assertTrue(ok, "execTransaction failed");

        // --- Step 4: final storage state consistency ---
        assertEq(IERC20(BSC_USDC).balanceOf(deployed), 0, "proxy not fully swept");
        assertEq(IERC20(BSC_USDC).balanceOf(destination), preDest + balance, "destination delta mismatch");
        assertEq(IGnosisSafe(deployed).nonce(), 1, "safe nonce not incremented");
    }
}
