// Chain port: what the UI consumes without knowing ethers.
//
// Driving UI adapters and core use-cases depend only on these types and
// on the configured ChainPort instance. The composition root (main.tsx)
// wires the driven implementation (adapters/driven/chain/ethersChain);
// frameworks (ethers) stay outside the hexagon.

export const BSC_PUBLIC_RPC = 'https://bsc-dataseed.binance.org';
export const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000';

export interface OnChainState {
  proxyCodeSize: number;
  usdcBalanceWei: bigint;
  usdcDecimals: number;
  proxyCreated: boolean;
}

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

export interface Create2Result {
  salt: string;
  initCodeHash: string;
  predicted: string;
  proxyCreationCode: string;
}

export type WalletStatus = 'unknown' | 'none' | 'disconnected' | 'connected' | 'error';

export interface WalletReadResult {
  status: Exclude<WalletStatus, 'unknown'>;
  account?: string;
  chainId?: number;
  error?: string;
  /** Opaque provider handle owned by the driven adapter; the UI only passes it back. */
  providerHandle: unknown | null;
}

export interface ChainPort {
  /** Reads the injected wallet (read-only). Handle is set only when connected on BSC. */
  readWallet(requestAccounts: boolean): Promise<WalletReadResult>;
  /** Subscribes to wallet account/chain changes; returns the unsubscribe function. */
  subscribeWalletChanges(handler: () => void): () => void;
  fetchProxyCreationCode(factory: string): Promise<string>;
  fetchOnChainState(expectedProxy: string, usdcToken: string): Promise<OnChainState>;
  fetchSafeOnChainState(
    walletProviderHandle: unknown | null,
    expectedProxy: string,
    usdcToken: string,
    destination?: string,
  ): Promise<SafeOnChainState>;
  formatUnits(wei: bigint, decimals: number): string;
  /** EIP-55 checksummed form of an address; throws on invalid input (as ethers.getAddress did). */
  checksumAddress(address: string): string;
  deriveCreate2(
    proxyCreationCode: string,
    singleton: string,
    initializer: string,
    saltNonce: number,
    deployer: string,
  ): Create2Result;
}

let configuredPort: ChainPort | null = null;

export function configureChainPort(port: ChainPort): void {
  configuredPort = port;
}

export function chainPort(): ChainPort {
  if (!configuredPort) {
    throw new Error('ChainPort not configured (composition root must wire it in main.tsx)');
  }
  return configuredPort;
}
