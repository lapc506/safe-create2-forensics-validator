// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20} from "../../ports/driven/chain/ISafeChain.sol";

/**
 * Use-case: prepare the BSC recovery transfer.
 *
 * Stateless internal library invoked by the driving CLI adapter in the
 * adapter's own (script) context, so port calls behave exactly as before.
 * Contains only the preparation logic extracted verbatim from the former
 * PrepareBscRecovery script: balance read via the chain port, transfer
 * calldata construction and the Safe v1.3.0 EIP-712 safeTxHash. Env access,
 * logging and operator guidance stay in the driving adapter.
 */
library PrepareRecovery {
    // Safe v1.3.0 EIP-712 domain (verifyingContract = the Safe proxy address).
    bytes32 internal constant DOMAIN_SEPARATOR_TYPEHASH =
        keccak256("EIP712Domain(uint256 chainId,address verifyingContract)");
    // SafeTx typehash (Safe v1.3.0).
    bytes32 internal constant SAFE_TX_TYPEHASH = keccak256(
        "SafeTx(address to,uint256 value,bytes data,uint8 operation,uint256 safeTxGas,"
        "uint256 baseGas,uint256 gasPrice,address gasToken,address refundReceiver,uint256 nonce)"
    );

    function prepare(address safe, address token, address destination)
        internal
        view
        returns (uint256 balance, bytes memory transferCalldata, bytes32 txHash)
    {
        require(destination != address(0), "Invalid destination");

        balance = IERC20(token).balanceOf(safe);
        require(balance > 0, "No USDC balance at proxy on BSC");

        transferCalldata = abi.encodeWithSelector(IERC20.transfer.selector, destination, balance);
        // to = token, value = 0, data = transfer, operation = 0 (Call)
        txHash = safeTxHash(
            safe,
            token,
            0,
            transferCalldata,
            0, // safeTxGas
            0, // baseGas
            0, // gasPrice
            address(0), // gasToken
            payable(address(0)), // refundReceiver
            0 // nonce (Safe freshly deployed)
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
