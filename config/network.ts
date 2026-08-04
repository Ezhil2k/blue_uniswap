import "dotenv/config";

import {
  DEFAULT_CONFIRMATIONS,
  DEFAULT_DEADLINE_SECONDS,
  DEFAULT_GAS_LIMITS,
  DEFAULT_LIQUIDITY
} from "./constants";

export interface RpcConfig {
  url: string;
  chainId: number;
  name: string;
}

export interface DeploymentConfig {
  confirmations: number;
  gasLimits: typeof DEFAULT_GAS_LIMITS;
}

export interface InitialTokenSupplies {
  TOK1: string;
  TOK2: string;
}

export interface InitialLiquidityConfig {
  tokenA: string;
  tokenB: string;
  amountA: string;
  amountB: string;
  deadlineSeconds: number;
}

export interface NetworkConfig {
  rpc: RpcConfig;
  deployment: DeploymentConfig;
  initialTokenSupplies: InitialTokenSupplies;
  initialLiquidity: InitialLiquidityConfig;
}

function env(name: string, fallback = ""): string {
  return process.env[name] ?? fallback;
}

function positiveInteger(name: string, fallback: number): number {
  const value = Number(env(name, String(fallback)));
  return Number.isInteger(value) && value >= 0 ? value : fallback;
}

export const networkConfig: NetworkConfig = {
  rpc: {
    url: env("RPC_URL"),
    chainId: positiveInteger("CHAIN_ID", 0),
    name: env("NETWORK_NAME", "custom")
  },
  deployment: {
    confirmations: positiveInteger("DEPLOYMENT_CONFIRMATIONS", DEFAULT_CONFIRMATIONS),
    gasLimits: DEFAULT_GAS_LIMITS
  },
  initialTokenSupplies: {
    TOK1: env("TOK1_INITIAL_SUPPLY", "1000000"),
    TOK2: env("TOK2_INITIAL_SUPPLY", "1000000")
  },
  initialLiquidity: {
    tokenA: env("LIQUIDITY_TOKEN_A", DEFAULT_LIQUIDITY.tokenA),
    tokenB: env("LIQUIDITY_TOKEN_B", DEFAULT_LIQUIDITY.tokenB),
    amountA: env("LIQUIDITY_AMOUNT_A", DEFAULT_LIQUIDITY.amountA),
    amountB: env("LIQUIDITY_AMOUNT_B", DEFAULT_LIQUIDITY.amountB),
    deadlineSeconds: positiveInteger("LIQUIDITY_DEADLINE_SECONDS", DEFAULT_DEADLINE_SECONDS)
  }
};

export default networkConfig;

