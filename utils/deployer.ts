import type { Contract, ContractFactory, Signer, TransactionResponse } from "ethers";

import { DEFAULT_CONFIRMATIONS } from "../config/constants";
import { info, success } from "./logger";
import type { DeploymentRecord, DeploymentStore } from "./deploymentStore";

export interface DeployOptions {
  confirmations?: number;
  constructorArgs?: readonly unknown[];
  store?: DeploymentStore;
  name?: string;
}

export interface DeploymentResult<T extends Contract = Contract> {
  contract: T;
  record: DeploymentRecord;
}

export async function waitForConfirmations(
  transaction: TransactionResponse,
  confirmations = DEFAULT_CONFIRMATIONS
): Promise<void> {
  await transaction.wait(confirmations);
}

export async function deployContract<T extends Contract = Contract>(
  factory: ContractFactory,
  constructorArgs: readonly unknown[] = [],
  options: DeployOptions = {}
): Promise<DeploymentResult<T>> {
  const name = options.name ?? "Contract";
  info(`Deploying ${name}`);

  const contract = (await factory.deploy(...constructorArgs)) as T;
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  const transaction = contract.deploymentTransaction();
  if (transaction) {
    await waitForConfirmations(transaction, options.confirmations);
  }

  const receipt = transaction ? await transaction.wait(options.confirmations) : null;
  const record: DeploymentRecord = {
    address,
    txHash: transaction?.hash,
    blockNumber: receipt?.blockNumber,
    deployedAt: new Date().toISOString(),
    constructorArgs
  };

  if (options.store && options.name) {
    if (options.store.has(options.name)) options.store.update(options.name, record);
    else options.store.save(options.name, record);
  }

  success(`${name} deployed at ${address}`);
  return { contract, record };
}

export function detectDeployment(
  store: DeploymentStore,
  name: string
): DeploymentRecord | undefined {
  return store.load(name);
}

export function printDeploymentSummary(deployments: Record<string, DeploymentRecord>): void {
  for (const [name, deployment] of Object.entries(deployments)) {
    console.log(`${name}: ${deployment.address}`);
  }
}

