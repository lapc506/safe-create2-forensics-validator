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
