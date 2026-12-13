import { ethers } from 'ethers';
import { RPC_URL } from './case';

const factoryAbi = ['function proxyCreationCode() external view returns (bytes)'];
const erc20Abi = [
  'function balanceOf(address) external view returns (uint256)',
  'function decimals() external view returns (uint8)',
  'function symbol() external view returns (string)',
];

export interface OnChainState {
  proxyCodeSize: number;
  usdcBalanceWei: bigint;
  usdcDecimals: number;
  proxyCreated: boolean;
}

export function getProvider(): ethers.JsonRpcProvider {
  return new ethers.JsonRpcProvider(RPC_URL, 56, { staticNetwork: true });
}

export async function fetchProxyCreationCode(provider: ethers.Provider, factory: string): Promise<string> {
  const f = new ethers.Contract(factory, factoryAbi, provider);
  return await f.proxyCreationCode();
}

export async function fetchOnChainState(provider: ethers.Provider, expectedProxy: string, usdcToken: string): Promise<OnChainState> {
  const code = await provider.getCode(expectedProxy);
  const token = new ethers.Contract(usdcToken, erc20Abi, provider);
  const [balance, decimals] = await Promise.all([token.balanceOf(expectedProxy), token.decimals()]);
  return {
    proxyCodeSize: (code.length - 2) / 2,
    usdcBalanceWei: balance,
    usdcDecimals: decimals,
    proxyCreated: code !== '0x',
  };
}

export function formatUnits(wei: bigint, decimals: number): string {
  return ethers.formatUnits(wei, decimals);
}

const safeAbi = [
  'function VERSION() external view returns (string)',
  'function getOwners() external view returns (address[])',
  'function getThreshold() external view returns (uint256)',
  'function nonce() external view returns (uint256)',
];

export interface SafeOnChainState {
  proxyCodeSize: number;
  proxyCreated: boolean;
  version: string | null;
  owners: string[] | null;
  threshold: bigint | null;
  nonce: bigint | null;
  usdcBalanceWei: bigint;
  usdcDecimals: number;
  usdcSymbol: string | null;
  destBalanceWei: bigint | null;
  readErrors: string[];
}

/**
 * Read-only inspection of the predicted Safe proxy on BSC.
 * When the proxy is not deployed yet (code == 0x) the Safe view calls are
 * skipped (they would revert) and reported as null.
 * Individual Safe reads use allSettled so one failing call does not hide
 * the others; failures are surfaced in readErrors.
 */
export async function fetchSafeOnChainState(
  provider: ethers.Provider,
  expectedProxy: string,
  usdcToken: string,
  destination?: string,
): Promise<SafeOnChainState> {
  const code = await provider.getCode(expectedProxy);
  const proxyCreated = code !== '0x';
  const token = new ethers.Contract(usdcToken, erc20Abi, provider);
  const [balance, decimals] = await Promise.all([token.balanceOf(expectedProxy), token.decimals()]);

  const readErrors: string[] = [];
  let version: string | null = null;
  let owners: string[] | null = null;
  let threshold: bigint | null = null;
  let nonce: bigint | null = null;
  let usdcSymbol: string | null = null;

  const symbolP = token.symbol().then(
    (s: string) => { usdcSymbol = s; },
    (e: unknown) => { readErrors.push(`symbol(): ${e instanceof Error ? e.message : String(e)}`); },
  );

  if (proxyCreated) {
    const safe = new ethers.Contract(expectedProxy, safeAbi, provider);
    const [v, o, t, n] = await Promise.allSettled([
      safe.VERSION(),
      safe.getOwners(),
      safe.getThreshold(),
      safe.nonce(),
    ]);
    if (v.status === 'fulfilled') version = String(v.value);
    else readErrors.push(`VERSION(): ${v.reason instanceof Error ? v.reason.message : String(v.reason)}`);
    if (o.status === 'fulfilled') owners = (o.value as string[]).map((a) => ethers.getAddress(a));
    else readErrors.push(`getOwners(): ${o.reason instanceof Error ? o.reason.message : String(o.reason)}`);
    if (t.status === 'fulfilled') threshold = t.value as bigint;
    else readErrors.push(`getThreshold(): ${t.reason instanceof Error ? t.reason.message : String(t.reason)}`);
    if (n.status === 'fulfilled') nonce = n.value as bigint;
    else readErrors.push(`nonce(): ${n.reason instanceof Error ? n.reason.message : String(n.reason)}`);
  }

  let destBalanceWei: bigint | null = null;
  if (destination) {
    try {
      destBalanceWei = await token.balanceOf(destination);
    } catch (e) {
      readErrors.push(`balanceOf(destino): ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  await symbolP;

  return {
    proxyCodeSize: (code.length - 2) / 2,
    proxyCreated,
    version,
    owners,
    threshold,
    nonce,
    usdcBalanceWei: balance,
    usdcDecimals: Number(decimals),
    usdcSymbol,
    destBalanceWei,
    readErrors,
  };
}
