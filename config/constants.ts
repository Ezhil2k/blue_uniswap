export const DEFAULT_CONFIRMATIONS = 1;
export const DEFAULT_DEADLINE_SECONDS = 20 * 60;

export const DEFAULT_GAS_LIMITS = {
  deployment: 6_000_000n,
  tokenApproval: 100_000n,
  addLiquidity: 500_000n
} as const;

export const DEFAULT_LIQUIDITY = {
  tokenA: "0",
  tokenB: "0",
  amountA: "0",
  amountB: "0"
} as const;

