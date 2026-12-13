// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "forge-std/Script.sol";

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
 * Local Anvil BSC fork simulation script.
 * NEVER run with --broadcast against BSC Mainnet.
 *
 * Simulates:
 * 1. Pre-deployment state check on BSC fork (0 bytes at proxy, 471.05467258 USDC balance).
 * 2. Permissionless deployment of SafeProxy v1.3.0 via SafeProxyFactory.createProxyWithNonce.
 * 3. Safe owner & threshold verification (owner == 0x6Cc5...0056, threshold == 1).
 * 4. Impersonated execTransaction by owner (pre-validated v=1 signature) transferring all USDC to RECOVERY_DESTINATION.
 */
contract SimulateBscRecovery is Script {
    // CASE-SENSITIVE (EIP-55 checksum): Solidity >=0.8 requires exact mixed-case checksum on address literals.
    address constant BSC_USDC = 0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d;
    address constant DEFAULT_SIM_DEST = 0x000000000000000000000000000000000000dEaD;

    function run() external {
        require(block.chainid == 56, "Expected BNB Smart Chain fork (chainid 56)");

        // CASE-SENSITIVE: env var names are uppercase; mixed-case address values must use valid EIP-55 checksum (or all lowercase).
        address factory = vm.envAddress("SAFE_PROXY_FACTORY");
        address singleton = vm.envAddress("SAFE_SINGLETON");
        address expectedProxy = vm.envAddress("EXPECTED_PROXY");
        address owner = vm.envAddress("OWNER_EOA");
        uint256 saltNonce = vm.envUint("SALT_NONCE");
        bytes memory initializer = vm.envBytes("INITIALIZER");
        address destination = vm.envOr("RECOVERY_DESTINATION", DEFAULT_SIM_DEST);

        require(destination != address(0), "Invalid destination");
        require(expectedProxy.code.length == 0, "Proxy already deployed on fork");

        uint256 preProxyUsdc = IERC20(BSC_USDC).balanceOf(expectedProxy);
        uint256 preDestUsdc = IERC20(BSC_USDC).balanceOf(destination);

        console2.log("=== PRE-DEPLOYMENT BSC FORK STATE ===");
        console2.log("Chain ID:", block.chainid);
        console2.log("Block number:", block.number);
        console2.log("Expected proxy:", expectedProxy);
        console2.log("Proxy USDC balance (wei):", preProxyUsdc);
        console2.log("Destination:", destination);
        require(preProxyUsdc > 0, "No USDC balance found at proxy on BSC");

        // Any funded account can deploy deterministically via SafeProxyFactory.
        vm.deal(owner, 0.05 ether);
        vm.startPrank(owner);

        address deployed = ISafeProxyFactory(factory).createProxyWithNonce(singleton, initializer, saltNonce);
        require(deployed == expectedProxy, "Deployed address mismatch");
        require(deployed.code.length > 0, "Proxy has no runtime code");

        address[] memory owners = IGnosisSafe(deployed).getOwners();
        require(owners.length == 1 && owners[0] == owner, "Unexpected Safe owner");
        require(IGnosisSafe(deployed).getThreshold() == 1, "Unexpected Safe threshold");

        // Pre-validated Safe v1.3.0 signature for msg.sender == owner: r = owner, s = 0, v = 1
        bytes memory preValidatedSig = abi.encodePacked(uint256(uint160(owner)), uint256(0), uint8(1));
        bytes memory transferCalldata = abi.encodeWithSelector(IERC20.transfer.selector, destination, preProxyUsdc);

        bool ok = IGnosisSafe(deployed)
            .execTransaction(
                BSC_USDC,
                0,
                transferCalldata,
                0, // Call
                0,
                0,
                0,
                address(0),
                payable(address(0)),
                preValidatedSig
            );
        vm.stopPrank();

        require(ok, "Safe execTransaction failed");

        uint256 postProxyUsdc = IERC20(BSC_USDC).balanceOf(deployed);
        uint256 postDestUsdc = IERC20(BSC_USDC).balanceOf(destination);

        console2.log("=== POST-RECOVERY BSC FORK STATE ===");
        console2.log("Deployed proxy:", deployed);
        console2.log("Safe VERSION:", IGnosisSafe(deployed).VERSION());
        console2.log("Safe nonce:", IGnosisSafe(deployed).nonce());
        console2.log("Proxy USDC balance after (wei):", postProxyUsdc);
        console2.log("Destination USDC delta (wei):", postDestUsdc - preDestUsdc);

        require(postProxyUsdc == 0, "Proxy USDC not fully swept");
        require(postDestUsdc == preDestUsdc + preProxyUsdc, "Destination balance delta mismatch");
    }
}
