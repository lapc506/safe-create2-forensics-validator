// Recovery flow use-case: pure logic extracted from the former
// RecoveryPanel.tsx / chain.ts without changing any user-facing text.
//
// No ethers, no React, no framework imports: the EIP-55 checksum step is
// injected by the caller (the driving UI passes the chain port's
// checksumAddress), so this module only orchestrates the flow rules.

import type { SafeOnChainState } from '../../ports/chain';
import { ZERO_ADDRESS } from '../../ports/chain';

export interface RecoveryBaseline {
  nonce: bigint | null;
  proxyBalanceWei: bigint;
  destBalanceWei: bigint | null;
  dest: string | null;
}

export interface DestinationCheck {
  checksummed: string | null;
  error: string | null;
}

export function validateDestination(
  dest: string,
  checksumAddress: (address: string) => string,
): DestinationCheck {
  const t = dest.trim();
  if (!t) return { checksummed: null, error: null };
  try {
    const checksummed = checksumAddress(t);
    if (checksummed === ZERO_ADDRESS) {
      return { checksummed: null, error: 'La dirección destino no puede ser la dirección cero.' };
    }
    return { checksummed, error: null };
  } catch {
    return {
      checksummed: null,
      error: 'Dirección inválida o checksum incorrecto (getAddress de ethers). Copiala completa, con 0x + 40 hex.',
    };
  }
}

export function normalizeSafeTxHash(raw: string): string | null {
  const t = raw.trim().replace(/^0x/i, '');
  if (!/^[0-9a-fA-F]{64}$/.test(t)) return null;
  return `0x${t.toLowerCase()}`;
}

export type ParsedSignature = { r: string; s: string; v: number };

export function parseSignature(raw: string): ParsedSignature | { error: string } | null {
  const t = raw.trim();
  if (!t) return null;
  if (!/^0x[0-9a-fA-F]{130}$/.test(t)) {
    return { error: 'La firma debe ser 0x + 130 caracteres hex (65 bytes: r + s + v). No pegues aquí tu clave privada.' };
  }
  const hex = t.slice(2).toLowerCase();
  const v = parseInt(hex.slice(128, 130), 16);
  if (v !== 27 && v !== 28) {
    return { error: `El último byte (v) es ${v}; una firma ECDSA de cast termina en 27 o 28. Revisá la salida de cast.` };
  }
  return { r: `0x${hex.slice(0, 64)}`, s: `0x${hex.slice(64, 128)}`, v };
}

export interface RecoveryCommands {
  prepareCommand: string;
  castCommand: string;
  castInteractiveCommand: string;
  signMakeCommand: string;
  executeCommand: string;
}

export function buildRecoveryCommands(input: {
  checksummedDestination: string | null;
  safeTxHashNorm: string | null;
  sigParts: ParsedSignature | null;
}): RecoveryCommands {
  const { checksummedDestination, safeTxHashNorm, sigParts } = input;
  return {
    prepareCommand: `make podman-prepare-recovery RECOVERY_DESTINATION=${checksummedDestination ?? '<DIRECCION_DESTINO_0x_VALIDADA>'}`,
    castCommand: `cast wallet sign --no-hash ${safeTxHashNorm ?? '<SAFE_TX_HASH>'} --private-key <TU_CLAVE_QUE_TECLEAS_SOLO_EN_TU_TERMINAL>`,
    castInteractiveCommand: `cast wallet sign --no-hash --interactive ${safeTxHashNorm ?? '<SAFE_TX_HASH>'}`,
    signMakeCommand: `make podman-sign-recovery SAFE_TX_HASH=${safeTxHashNorm ? safeTxHashNorm.slice(2) : '<SAFE_TX_HASH_64_HEX_SIN_0x>'} PRIVATE_KEY=<TU_CLAVE_DEL_OWNER_QUE_TECLEAS_SOLO_EN_TU_TERMINAL>`,
    executeCommand: `make podman-execute-recovery RECOVERY_DESTINATION=${checksummedDestination ?? '<DIRECCION_DESTINO>'} R=${sigParts?.r ?? '<R>'} S=${sigParts?.s ?? '<S>'} V=${sigParts ? String(sigParts.v) : '<V>'} BROADCASTER_PRIVATE_KEY=<TU_LLAVE_DE_DIFUSION_QUE_TECLEAS_SOLO_EN_TU_TERMINAL>`,
  };
}

export interface Step5Checks {
  nonceOk: boolean | null;
  proxyZero: boolean | null;
  destReceived: boolean | null;
}

export function evaluateStep5Checks(
  baseline: RecoveryBaseline | null,
  chainState: SafeOnChainState | null,
): Step5Checks {
  const nonceOk = baseline && chainState && baseline.nonce !== null && chainState.nonce !== null
    ? chainState.nonce === baseline.nonce + 1n
    : null;
  const proxyZero = chainState ? chainState.usdcBalanceWei === 0n : null;
  const destReceived = baseline && chainState && baseline.destBalanceWei !== null && chainState.destBalanceWei !== null
    ? chainState.destBalanceWei >= baseline.destBalanceWei + baseline.proxyBalanceWei
    : null;
  return { nonceOk, proxyZero, destReceived };
}
