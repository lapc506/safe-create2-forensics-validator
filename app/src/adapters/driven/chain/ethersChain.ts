// Driven adapter: ethers v6 implementation of the chain port.
// BrowserProvider wallet + JsonRpcProvider public RPC. This is the only
// app module that imports ethers; the UI and core depend on the port.

import { ethers } from 'ethers';
import { CASE, RPC_URL } from '../../../core/entities/case';
import { BSC_PUBLIC_RPC } from '../../../ports/chain';
import type { ChainPort, Create2Result, OnChainState, SafeOnChainState, WalletReadResult } from '../../../ports/chain';

const factoryAbi = ['function proxyCreationCode() external view returns (bytes)'];
const erc20Abi = [
  'function balanceOf(address) external view returns (uint256)',
  'function decimals() external view returns (uint8)',
  'function symbol() external view returns (string)',
];
const safeAbi = [
  'function VERSION() external view returns (string)',
  'function getOwners() external view returns (address[])',
  'function getThreshold() external view returns (uint256)',
  'function nonce() external view returns (uint256)',
];

type Eip1193Like = {
  request: (args: { method: string; params?: unknown }) => Promise<unknown>;
  on?: (event: string, handler: () => void) => void;
  removeListener?: (event: string, handler: () => void) => void;
};

function injectedProvider(): Eip1193Like | undefined {
  return (window as unknown as { ethereum?: Eip1193Like }).ethereum;
}

function getProvider(): ethers.JsonRpcProvider {
  // RPC_URL may be the dev-server relative proxy path ('/rpc'); ethers v6
  // requires an absolute URL, so resolve relatives against the page origin.
  const url = RPC_URL.startsWith('/') ? `${window.location.origin}${RPC_URL}` : RPC_URL;
  return new ethers.JsonRpcProvider(url, 56, { staticNetwork: true });
}

async function fetchProxyCreationCodeWithProvider(provider: ethers.Provider, factory: string): Promise<string> {
  const f = new ethers.Contract(factory, factoryAbi, provider);
  return await f.proxyCreationCode();
}

async function fetchOnChainStateWithProvider(
  provider: ethers.Provider,
  expectedProxy: string,
  usdcToken: string,
): Promise<OnChainState> {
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

/**
 * Read-only inspection of the predicted Safe proxy on BSC.
 * When the proxy is not deployed yet (code == 0x) the Safe view calls are
 * skipped (they would revert) and reported as null.
 * Individual Safe reads use allSettled so one failing call does not hide
 * the others; failures are surfaced in readErrors.
 */
async function fetchSafeOnChainStateWithProvider(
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

// Safe v1.3.0 CREATE2 derivation — mirrors
// contracts/core/entities/SafeCreate2Validator.sol.

function safeSalt(initializer: string, saltNonce: number): string {
  const initHash = ethers.keccak256(initializer);
  return ethers.keccak256(
    ethers.concat([initHash, ethers.zeroPadValue(ethers.toBeHex(saltNonce), 32)]),
  );
}

function buildInitCode(proxyCreationCode: string, singleton: string): string {
  return ethers.concat([proxyCreationCode, ethers.zeroPadValue(singleton, 32)]);
}

function computeCreate2Address(deployer: string, salt: string, initCode: string): string {
  const initCodeHash = ethers.keccak256(initCode);
  const packed = ethers.concat(['0xff', deployer, salt, initCodeHash]);
  const hash = ethers.keccak256(packed);
  return ethers.getAddress('0x' + hash.slice(26));
}

function deriveCreate2(
  proxyCreationCode: string,
  singleton: string,
  initializer: string,
  saltNonce: number,
  deployer: string,
): Create2Result {
  const salt = safeSalt(initializer, saltNonce);
  const initCode = buildInitCode(proxyCreationCode, singleton);
  const initCodeHash = ethers.keccak256(initCode);
  const predicted = computeCreate2Address(deployer, salt, initCode);
  return { salt, initCodeHash, predicted, proxyCreationCode };
}

async function readWallet(requestAccounts: boolean): Promise<WalletReadResult> {
  const eth = injectedProvider();
  if (!eth) {
    return { status: 'none', providerHandle: null };
  }
  try {
    const provider = new ethers.BrowserProvider(eth as unknown as ethers.Eip1193Provider);
    const accounts = (await provider.send(
      requestAccounts ? 'eth_requestAccounts' : 'eth_accounts',
      [],
    )) as string[];
    const network = await provider.getNetwork();
    const chainId = Number(network.chainId);
    const account = accounts[0] ? ethers.getAddress(accounts[0]) : undefined;
    return account
      ? {
          status: 'connected',
          account,
          chainId,
          providerHandle: account && chainId === CASE.bscChainId ? provider : null,
        }
      : { status: 'disconnected', chainId, providerHandle: null };
  } catch (e) {
    return {
      status: 'error',
      error: e instanceof Error ? e.message : String(e),
      providerHandle: null,
    };
  }
}

function subscribeWalletChanges(handler: () => void): () => void {
  const eth = injectedProvider();
  eth?.on?.('accountsChanged', handler);
  eth?.on?.('chainChanged', handler);
  return () => {
    eth?.removeListener?.('accountsChanged', handler);
    eth?.removeListener?.('chainChanged', handler);
  };
}

export const ethersChainPort: ChainPort = {
  readWallet,
  subscribeWalletChanges,

  async fetchProxyCreationCode(factory: string): Promise<string> {
    const provider = getProvider();
    try {
      return await fetchProxyCreationCodeWithProvider(provider, factory);
    } finally {
      provider.destroy?.();
    }
  },

  async fetchOnChainState(expectedProxy: string, usdcToken: string): Promise<OnChainState> {
    const provider = getProvider();
    try {
      return await fetchOnChainStateWithProvider(provider, expectedProxy, usdcToken);
    } finally {
      provider.destroy?.();
    }
  },

  async fetchSafeOnChainState(
    walletProviderHandle: unknown | null,
    expectedProxy: string,
    usdcToken: string,
    destination?: string,
  ): Promise<SafeOnChainState> {
    const walletProvider = walletProviderHandle instanceof ethers.BrowserProvider
      ? walletProviderHandle
      : null;
    const disposable = walletProvider
      ? null
      : new ethers.JsonRpcProvider(BSC_PUBLIC_RPC, CASE.bscChainId, { staticNetwork: true });
    const provider: ethers.Provider = walletProvider ?? disposable!;
    try {
      return await fetchSafeOnChainStateWithProvider(provider, expectedProxy, usdcToken, destination);
    } finally {
      disposable?.destroy?.();
    }
  },

  formatUnits(wei: bigint, decimals: number): string {
    return ethers.formatUnits(wei, decimals);
  },

  checksumAddress(address: string): string {
    return ethers.getAddress(address);
  },

  deriveCreate2,
};
