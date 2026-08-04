import "dotenv/config";

export interface PoolLiquidityConfig {
  tokenAmountA: string;
  tokenAmountB: string;
  tokenMinA: string;
  tokenMinB: string;
  nativeAmount?: string;
  nativeMin?: string;
}

function env(name: string, fallback = "0"): string {
  return process.env[name] ?? fallback;
}

function pool(prefix: string, tokenAmountA: string, tokenAmountB: string, native = false): PoolLiquidityConfig {
  return {
    tokenAmountA: env(`${prefix}_AMOUNT_A`, tokenAmountA),
    tokenAmountB: env(`${prefix}_AMOUNT_B`, tokenAmountB),
    tokenMinA: env(`${prefix}_MIN_A`, tokenAmountA),
    tokenMinB: env(`${prefix}_MIN_B`, tokenAmountB),
    ...(native
      ? {
          nativeAmount: env(`${prefix}_NATIVE_AMOUNT`, tokenAmountB),
          nativeMin: env(`${prefix}_NATIVE_MIN`, tokenAmountB)
        }
      : {})
  };
}

export const liquidityConfig = {
  deadlineSeconds: Number(process.env.LIQUIDITY_DEADLINE_SECONDS ?? "1200"),
  TOK1_WBT: pool("LIQUIDITY_TOK1_WBT", "1000", "20", true),
  TOK2_WBT: pool("LIQUIDITY_TOK2_WBT", "1000", "20", true),
  TOK1_TOK2: pool("LIQUIDITY_TOK1_TOK2", "1000", "1000")
} as const;

console.log("Resolved liquidity configuration:", JSON.stringify(liquidityConfig, null, 2));

