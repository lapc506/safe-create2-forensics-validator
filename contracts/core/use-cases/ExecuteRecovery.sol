// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IERC20, IGnosisSafe, ISafeProxyFactory} from "../../ports/driven/chain/ISafeChain.sol";

/**
 * Use-case: execute the BSC recovery through the chain port.
 *
 * Stateless internal library invoked by the driving CLI adapter *inside*
 * its broadcast block (vm.startBroadcast stays in the adapter), so the
 * conditional deploy and the execTransaction are registered as broadcast
 * transactions exactly as when this logic lived inline in the script.
 * Logic extracted verbatim: conditional permissionless deploy, balance
 * read, transfer calldata, signature packing and execTransaction.
 * Env access, the broadcast block, final requires and logging stay in
 * the driving adapter.
 *
 * Parameters travel as a single memory struct: passing the ten values
 * as individual arguments (plus the adapter locals that must survive
 * the call for its final requires) exceeds the stack depth of the
 * non-IR compiler. This internal encapsulation changes no external
 * behavior, selector or port call.
 */
library ExecuteRecovery {
    struct Params {
        address factory;
        address singleton;
        address expectedProxy;
        bytes initializer;
        uint256 saltNonce;
        address token;
        address destination;
        bytes32 r;
        bytes32 s;
        uint8 v;
    }

    function execute(Params memory p) internal returns (bool ok, uint256 balance) {
        // If proxy not deployed yet, deploy it (permissionless).
        if (p.expectedProxy.code.length == 0) {
            ISafeProxyFactory(p.factory).createProxyWithNonce(p.singleton, p.initializer, p.saltNonce);
        }

        balance = IERC20(p.token).balanceOf(p.expectedProxy);

        bytes memory transferCalldata = abi.encodeWithSelector(IERC20.transfer.selector, p.destination, balance);
        bytes memory sig = abi.encodePacked(p.r, p.s, p.v);

        ok = IGnosisSafe(p.expectedProxy)
            .execTransaction(
                p.token,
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
    }
}
