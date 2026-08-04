import { ethers } from "hardhat";
import type { Contract, Signer } from "ethers";

import networkConfig from "../config/network";
import { deployContract, detectDeployment, printDeploymentSummary } from "../utils/deployer";
import { deploymentStore, type DeploymentRecord } from "../utils/deploymentStore";
import { error, info, section, success, warning } from "../utils/logger";
import { validateAddress, validateNetwork } from "../utils/validators";

type DeploymentName = "TOK1" | "TOK2" | "WBT" | "Factory" | "Router";

type FactoryContract = Contract & {
  feeToSetter(): Promise<string>;
};

type RouterContract = Contract & {
  factory(): Promise<string>;
  WETH(): Promise<string>;
};

interface DeploymentSet {
  TOK1: DeploymentRecord;
  TOK2: DeploymentRecord;
  WBT: DeploymentRecord;
  Factory: DeploymentRecord;
  Router: DeploymentRecord;
}

type DeploymentMode = "reuse" | "redeploy";

const REQUIRED_ARTIFACTS = [
  "TOK1",
  "TOK2",
  "WBT",
  "UniswapV2Factory",
  "UniswapV2Router02"
] as const;

async function validateArtifacts(): Promise<void> {
  const missing: string[] = [];
  for (const name of REQUIRED_ARTIFACTS) {
    try {
      await ethers.getContractFactory(name);
    } catch {
      missing.push(name);
    }
  }
  if (missing.length > 0) {
    throw new Error(
      `Missing Hardhat artifacts: ${missing.join(", ")}. Run npx hardhat compile and verify that contracts/ and vendor/ are included in Hardhat source discovery.`
    );
  }
}

function deploymentMode(): DeploymentMode {
  const mode = process.env.DEPLOYMENT_MODE ?? "reuse";
  if (mode !== "reuse" && mode !== "redeploy") {
    throw new Error("DEPLOYMENT_MODE must be either reuse or redeploy");
  }
  return mode;
}

function initialSupply(value: string, tokenName: string): bigint {
  if (!/^\d+$/.test(value)) {
    throw new Error(`${tokenName}_INITIAL_SUPPLY must be a non-negative integer`);
  }
  return BigInt(value);
}

async function deployOrReuse<T extends Contract>(
  name: DeploymentName,
  factoryName: string,
  signer: Signer,
  constructorArgs: readonly unknown[],
  mode: DeploymentMode,
  confirmations: number
): Promise<{ contract: T; record: DeploymentRecord }> {
  const existing = detectDeployment(deploymentStore, name);

  if (existing) {
    warning(`${name} already exists at ${existing.address}`);
    if (mode === "reuse") {
      info(`Reusing ${name} because DEPLOYMENT_MODE=reuse`);
      const contract = (await ethers.getContractAt(factoryName, existing.address, signer)) as T;
      return { contract, record: existing };
    }
    warning(`Redeploying ${name} because DEPLOYMENT_MODE=redeploy`);
  }

  const factory = await ethers.getContractFactory(factoryName, signer);
  return deployContract<T>(factory, constructorArgs, {
    confirmations,
    name,
    store: deploymentStore
  });
}

async function validateDeploymentSet(
  factory: FactoryContract,
  router: RouterContract,
  deployerAddress: string,
  wbtAddress: string,
  factoryAddress: string
): Promise<void> {
  const expectedDeployer = validateAddress(deployerAddress, "deployer").toLowerCase();
  const expectedWbt = validateAddress(wbtAddress, "WBT").toLowerCase();
  const expectedFactory = validateAddress(factoryAddress, "Factory").toLowerCase();

  const routerFactory = (await router.factory()).toLowerCase();
  const routerWbt = (await router.WETH()).toLowerCase();
  const feeToSetter = (await factory.feeToSetter()).toLowerCase();

  if (routerFactory !== expectedFactory) {
    throw new Error(`Router.factory() mismatch: expected ${factoryAddress}, got ${routerFactory}`);
  }
  if (routerWbt !== expectedWbt) {
    throw new Error(`Router.WETH() mismatch: expected ${wbtAddress}, got ${routerWbt}`);
  }
  if (feeToSetter !== expectedDeployer) {
    throw new Error(`Factory.feeToSetter() mismatch: expected ${deployerAddress}, got ${feeToSetter}`);
  }
}

async function main(): Promise<void> {
  await validateArtifacts();
  validateNetwork(networkConfig);
  const mode = deploymentMode();
  const [deployer] = await ethers.getSigners();
  const deployerAddress = await deployer.getAddress();
  const confirmations = networkConfig.deployment.confirmations;

  section(`Deploying to ${networkConfig.rpc.name}`);
  info(`Deployer: ${deployerAddress}`);
  info(`Deployment mode: ${mode}`);

  const deployments = {} as Partial<DeploymentSet>;

  const tok1 = await deployOrReuse<Contract>(
    "TOK1",
    "TOK1",
    deployer,
    [initialSupply(networkConfig.initialTokenSupplies.TOK1, "TOK1")],
    mode,
    confirmations
  );
  deployments.TOK1 = tok1.record;

  const tok2 = await deployOrReuse<Contract>(
    "TOK2",
    "TOK2",
    deployer,
    [initialSupply(networkConfig.initialTokenSupplies.TOK2, "TOK2")],
    mode,
    confirmations
  );
  deployments.TOK2 = tok2.record;

  const wbt = await deployOrReuse<Contract>("WBT", "WBT", deployer, [], mode, confirmations);
  deployments.WBT = wbt.record;

  const factoryDeployment = await deployOrReuse<FactoryContract>(
    "Factory",
    "UniswapV2Factory",
    deployer,
    [deployerAddress],
    mode,
    confirmations
  );
  deployments.Factory = factoryDeployment.record;

  const routerDeployment = await deployOrReuse<RouterContract>(
    "Router",
    "UniswapV2Router02",
    deployer,
    [factoryDeployment.record.address, wbt.record.address],
    mode,
    confirmations
  );
  deployments.Router = routerDeployment.record;

  await validateDeploymentSet(
    factoryDeployment.contract,
    routerDeployment.contract,
    deployerAddress,
    wbt.record.address,
    factoryDeployment.record.address
  );

  section("Deployment Summary");
  printDeploymentSummary(deployments as DeploymentSet);
  success("Deployment completed and validated");
}

main().catch((cause: unknown) => {
  error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
});



