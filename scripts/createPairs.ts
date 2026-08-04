import { ethers } from "hardhat";
import type { Contract } from "ethers";

import networkConfig from "../config/network";
import { deploymentStore, type DeploymentRecord } from "../utils/deploymentStore";
import { error, info, section, success, warning } from "../utils/logger";
import { validateAddress, validateDeployment, validateNetwork } from "../utils/validators";

interface FactoryContract extends Contract {
  getPair(tokenA: string, tokenB: string): Promise<string>;
  createPair(tokenA: string, tokenB: string): Promise<{ wait(confirmations?: number): Promise<unknown> }>;
}

interface PairContract extends Contract {
  token0(): Promise<string>;
  token1(): Promise<string>;
  factory(): Promise<string>;
  getReserves(): Promise<[bigint, bigint, number]>;
}

interface PairDefinition {
  key: string;
  label: string;
  tokenA: string;
  tokenB: string;
}

function sameAddress(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

async function createOrLoadPair(
  factory: FactoryContract,
  definition: PairDefinition
): Promise<string> {
  let pairAddress = await factory.getPair(definition.tokenA, definition.tokenB);

  if (pairAddress === ethers.ZeroAddress) {
    info(`Creating ${definition.label}`);
    const transaction = await factory.createPair(definition.tokenA, definition.tokenB);
    await transaction.wait(networkConfig.deployment.confirmations);
    pairAddress = await factory.getPair(definition.tokenA, definition.tokenB);
    if (pairAddress === ethers.ZeroAddress) {
      throw new Error(`Factory did not return a pair address for ${definition.label}`);
    }
    success(`${definition.label} created at ${pairAddress}`);
  } else {
    warning(`${definition.label} already exists at ${pairAddress}; skipping createPair()`);
  }

  const existing = deploymentStore.load(`Pair_${definition.key}`);
  const record: DeploymentRecord = {
    address: validateAddress(pairAddress, `Pair_${definition.key}`),
    deployedAt: existing?.deployedAt ?? new Date().toISOString()
  };

  if (!existing) deploymentStore.save(`Pair_${definition.key}`, record);
  else if (!sameAddress(existing.address, record.address)) deploymentStore.update(`Pair_${definition.key}`, record);

  return pairAddress;
}

async function verifyPair(
  factory: FactoryContract,
  factoryAddress: string,
  definition: PairDefinition,
  pairAddress: string
): Promise<void> {
  const registeredPair = await factory.getPair(definition.tokenA, definition.tokenB);
  if (!sameAddress(registeredPair, pairAddress)) {
    throw new Error(`${definition.label}: Factory.getPair() returned ${registeredPair}, expected ${pairAddress}`);
  }
  success(`${definition.label} → Factory.getPair()`);

  const pair = (await ethers.getContractAt("UniswapV2Pair", pairAddress)) as PairContract;
  const token0 = await pair.token0();
  const token1 = await pair.token1();
  const pairFactory = await pair.factory();
  const [reserve0, reserve1] = await pair.getReserves();

  const expectedToken0 = definition.tokenA.toLowerCase() < definition.tokenB.toLowerCase()
    ? definition.tokenA
    : definition.tokenB;
  const expectedToken1 = definition.tokenA.toLowerCase() < definition.tokenB.toLowerCase()
    ? definition.tokenB
    : definition.tokenA;

  if (!sameAddress(token0, expectedToken0) || !sameAddress(token1, expectedToken1)) {
    throw new Error(`${definition.label}: token0()/token1() ordering mismatch`);
  }
  success(`${definition.label} → token0/token1`);

  if (!sameAddress(pairFactory, factoryAddress)) {
    throw new Error(`${definition.label}: factory() returned ${pairFactory}, expected ${factoryAddress}`);
  }
  success(`${definition.label} → factory()`);

  if (reserve0 !== 0n || reserve1 !== 0n) {
    throw new Error(`${definition.label}: expected empty reserves, got ${reserve0}/${reserve1}`);
  }
  success(`${definition.label} → empty reserves`);
}

async function main(): Promise<void> {
  validateNetwork(networkConfig);
  const deployments = deploymentStore.loadAll();
  const required = ["Factory", "TOK1", "TOK2", "WBT"] as const;
  for (const name of required) {
    if (!deployments[name]) throw new Error(`Missing deployment: ${name}`);
    validateDeployment(deployments[name], name);
  }

  const [signer] = await ethers.getSigners();
  const factoryAddress = deployments.Factory.address;
  const tok1Address = deployments.TOK1.address;
  const tok2Address = deployments.TOK2.address;
  const wbtAddress = deployments.WBT.address;

  const factory = (await ethers.getContractAt("UniswapV2Factory", factoryAddress, signer)) as FactoryContract;
  await ethers.getContractAt("TOK1", tok1Address, signer);
  await ethers.getContractAt("TOK2", tok2Address, signer);
  await ethers.getContractAt("WBT", wbtAddress, signer);

  const pairs: PairDefinition[] = [
    { key: "TOK1_WBT", label: "TOK1/WBT", tokenA: tok1Address, tokenB: wbtAddress },
    { key: "TOK2_WBT", label: "TOK2/WBT", tokenA: tok2Address, tokenB: wbtAddress },
    { key: "TOK1_TOK2", label: "TOK1/TOK2", tokenA: tok1Address, tokenB: tok2Address }
  ];

  section("Pair Creation");
  const pairAddresses = new Map<string, string>();
  for (const definition of pairs) {
    pairAddresses.set(definition.key, await createOrLoadPair(factory, definition));
  }

  section("Pair Verification");
  for (const definition of pairs) {
    await verifyPair(factory, factoryAddress, definition, pairAddresses.get(definition.key) as string);
  }
  success("All required pairs are created, verified, and stored");
}

main().catch((cause: unknown) => {
  error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
});

