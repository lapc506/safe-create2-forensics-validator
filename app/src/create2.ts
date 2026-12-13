import { ethers } from 'ethers';

// Safe v1.3.0 CREATE2 derivation — mirrors src/SafeCreate2Validator.sol.

export interface Create2Result {
  salt: string;
  initCodeHash: string;
  predicted: string;
  proxyCreationCode: string;
}

export function safeSalt(initializer: string, saltNonce: number): string {
  const initHash = ethers.keccak256(initializer);
  return ethers.keccak256(
    ethers.concat([initHash, ethers.zeroPadValue(ethers.toBeHex(saltNonce), 32)]),
  );
}

export function buildInitCode(proxyCreationCode: string, singleton: string): string {
  return ethers.concat([proxyCreationCode, ethers.zeroPadValue(singleton, 32)]);
}

export function computeCreate2Address(deployer: string, salt: string, initCode: string): string {
  const initCodeHash = ethers.keccak256(initCode);
  const packed = ethers.concat(['0xff', deployer, salt, initCodeHash]);
  const hash = ethers.keccak256(packed);
  return ethers.getAddress('0x' + hash.slice(26));
}

export function deriveCreate2(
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
