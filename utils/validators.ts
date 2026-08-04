import { isAddress } from "ethers";

import type { NetworkConfig } from "../config/network";
import type { DeploymentRecord } from "./deploymentStore";

export function validateAddress(address: string, field = "address"): string {
  if (!isAddress(address)) {
    throw new Error(`Invalid ${field}: ${address}`);
  }
  return address;
}

export function validateDeployment(deployment: DeploymentRecord, name = "deployment"): void {
  validateAddress(deployment.address, `${name}.address`);
  if (deployment.txHash !== undefined && deployment.txHash.length === 0) {
    throw new Error(`${name}.txHash cannot be empty`);
  }
}

export function validateNetwork(config: NetworkConfig): void {
  if (!config.rpc.url) throw new Error("RPC_URL is required");
  if (!Number.isInteger(config.rpc.chainId) || config.rpc.chainId < 0) {
    throw new Error("CHAIN_ID must be a non-negative integer");
  }
  if (!config.rpc.name) throw new Error("NETWORK_NAME is required");
}

export function validateEnvironment(names: readonly string[]): void {
  const missing = names.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    throw new Error(`Missing environment variables: ${missing.join(", ")}`);
  }
}

