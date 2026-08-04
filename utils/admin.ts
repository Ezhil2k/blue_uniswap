import { ethers } from "hardhat";

import { deploymentStore, type DeploymentRecord } from "./deploymentStore";
import { error, info, success } from "./logger";
import { validateAddress, validateDeployment } from "./validators";

export function deployment(name: string): DeploymentRecord {
  const record = deploymentStore.load(name);
  if (!record) throw new Error(`Missing deployment: ${name}`);
  validateDeployment(record, name);
  return record;
}

export function pairDeployments(): Record<string, DeploymentRecord> {
  const all = deploymentStore.loadAll();
  return Object.fromEntries(Object.entries(all).filter(([name]) => name.startsWith("Pair_")));
}

export function argument(name: string, fallback?: string): string | undefined {
  const prefix = `--${name}=`;
  const inline = process.argv.find((value) => value.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] ?? fallback : fallback;
}

export function requiredArgument(name: string): string {
  const value = argument(name);
  if (!value) throw new Error(`Missing required argument --${name}`);
  return value;
}

export function address(name: string): string {
  return validateAddress(deployment(name).address, name);
}

export async function receipt(label: string, transaction: { hash: string; wait(confirmations?: number): Promise<any> }): Promise<any> {
  info(`${label} transaction: ${transaction.hash}`);
  const result = await transaction.wait(1);
  if (!result) throw new Error(`${label} returned no receipt`);
  success(`${label} confirmed; gas used ${result.gasUsed}`);
  return result;
}

export function reportError(cause: unknown): void {
  error(cause instanceof Error ? cause.message : String(cause));
}

export async function codeExists(name: string): Promise<void> {
  const value = await ethers.provider.getCode(address(name));
  if (value === "0x") throw new Error(`${name} has no deployed bytecode`);
}

