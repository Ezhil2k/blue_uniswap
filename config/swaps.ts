import "dotenv/config";

export interface SwapConfig {
  ethAmount: string;
  tokenAmount: string;
  slippageBps: number;
  deadlineSeconds: number;
}

export const swapConfig: SwapConfig = {
  ethAmount: process.env.SWAP_ETH_AMOUNT ?? "0.000001",
  tokenAmount: process.env.SWAP_TOKEN_AMOUNT ?? "0.000001",
  slippageBps: Number(process.env.SWAP_SLIPPAGE_BPS ?? "100"),
  deadlineSeconds: Number(process.env.SWAP_DEADLINE_SECONDS ?? "600")
};

