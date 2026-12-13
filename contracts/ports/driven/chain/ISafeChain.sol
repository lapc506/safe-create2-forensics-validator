// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// Driven chain port: the only chain-facing interfaces the use-cases and
// driving CLI adapters depend on. Previously these interfaces were
// duplicated inline in each script; they now live in a single port file
// (IERC20 is the union of the per-script subsets: balanceOf/decimals/
// transfer; calling any member keeps the original selector).

interface ISafeProxyFactory {
    function createProxyWithNonce(address _singleton, bytes memory initializer, uint256 saltNonce)
        external
        returns (address proxy);
}

interface ISafeProxyFactory130 {
    function proxyCreationCode() external pure returns (bytes memory);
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
    function decimals() external view returns (uint8);
    function transfer(address to, uint256 amount) external returns (bool);
}
