import { formatUnits, parseEther as ethersParseEther, parseUnits } from "ethers";

export function parseToken(value: string, decimals: number): bigint {
  return parseUnits(value, decimals);
}

export function parseEther(value: string): bigint {
  return ethersParseEther(value);
}

export function formatToken(value: bigint | string, decimals: number): string {
  return formatUnits(value, decimals);
}

export function formatEther(value: bigint | string): string {
  return formatUnits(value, 18);
}

