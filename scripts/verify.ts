import { ethers } from "hardhat";
import type { Contract, TransactionReceipt } from "ethers";

import networkConfig from "../config/network";
import { deploymentStore, type DeploymentRecord } from "../utils/deploymentStore";
import { formatEther, parseEther } from "../utils/token";
import { error, info, section, success } from "../utils/logger";
import { validateAddress, validateDeployment, validateNetwork } from "../utils/validators";

interface Erc20Contract extends Contract {
  name(): Promise<string>;
  symbol(): Promise<string>;
  decimals(): Promise<bigint>;
  totalSupply(): Promise<bigint>;
  balanceOf(account: string): Promise<bigint>;
}

interface FactoryContract extends Contract {
  feeToSetter(): Promise<string>;
}

interface RouterContract extends Contract {
  factory(): Promise<string>;
  WETH(): Promise<string>;
}

interface WbtContract extends Erc20Contract {
  deposit(overrides?: { value: bigint }): Promise<ContractTransaction>;
  withdraw(amount: bigint): Promise<ContractTransaction>;
}

interface ContractTransaction {
  wait(confirmations?: number): Promise<TransactionReceipt | null>;
}

type RequiredDeployment = Record<"TOK1" | "TOK2" | "WBT" | "Factory" | "Router", DeploymentRecord>;

function requireDeployments(): RequiredDeployment {
  const deployments = deploymentStore.loadAll();
  const names = ["TOK1", "TOK2", "WBT", "Factory", "Router"] as const;

  for (const name of names) {
    const deployment = deployments[name];
    if (!deployment) throw new Error(`Missing deployment: ${name}`);
    validateDeployment(deployment, name);
  }

  return deployments as RequiredDeployment;
}

async function requireBytecode(name: string, address: string): Promise<void> {
  const code = await ethers.provider.getCode(validateAddress(address, name));
  if (code === "0x") throw new Error(`${name} has no deployed bytecode; address is an EOA or undeployed`);
  success(`${name} bytecode`);
}

function requireEqual(name: string, actual: string, expected: string): void {
  if (actual.toLowerCase() !== expected.toLowerCase()) {
    throw new Error(`${name} mismatch: expected ${expected}, got ${actual}`);
  }
  success(name);
}

async function verifyToken(
  name: string,
  token: Erc20Contract,
  expectedName: string,
  expectedSymbol: string,
  expectedSupply: bigint
): Promise<void> {
  if ((await token.name()) !== expectedName) throw new Error(`${name}.name() mismatch`);
  if ((await token.symbol()) !== expectedSymbol) throw new Error(`${name}.symbol() mismatch`);
  if ((await token.decimals()) !== 18n) throw new Error(`${name}.decimals() must equal 18`);
  if ((await token.totalSupply()) !== expectedSupply) throw new Error(`${name}.totalSupply() mismatch`);
  success(`${name} metadata and totalSupply`);
}

function gasCost(receipt: TransactionReceipt | null): bigint {
  if (!receipt || receipt.gasPrice === null) throw new Error("Transaction receipt did not include gas price");
  return receipt.gasUsed * receipt.gasPrice;
}

async function verifyWbt(wbt: WbtContract, account: string): Promise<void> {
  if ((await wbt.name()) !== "Wrapped BT") throw new Error("WBT.name() mismatch");
  if ((await wbt.symbol()) !== "WBT") throw new Error("WBT.symbol() mismatch");
  if ((await wbt.decimals()) !== 18n) throw new Error("WBT.decimals() must equal 18");
  success("WBT metadata");

  const amount = parseEther(process.env.VERIFY_WBT_AMOUNT ?? "0.000001");
  const nativeBefore = await ethers.provider.getBalance(account);
  const wrappedBefore = await wbt.balanceOf(account);

  const depositReceipt = await (await wbt.deposit({ value: amount })).wait(networkConfig.deployment.confirmations);
  const wrappedAfterDeposit = await wbt.balanceOf(account);
  if (wrappedAfterDeposit !== wrappedBefore + amount) {
    throw new Error(`WBT deposit balance mismatch: expected ${formatEther(wrappedBefore + amount)}`);
  }
  success("WBT Deposit");

  const withdrawReceipt = await (await wbt.withdraw(amount)).wait(networkConfig.deployment.confirmations);
  const wrappedAfterWithdraw = await wbt.balanceOf(account);
  if (wrappedAfterWithdraw !== wrappedBefore) {
    throw new Error("WBT withdraw did not restore the original wrapped balance");
  }

  const nativeAfter = await ethers.provider.getBalance(account);
  const totalGas = gasCost(depositReceipt) + gasCost(withdrawReceipt);
  if (nativeAfter + totalGas !== nativeBefore) {
    throw new Error("WBT withdraw did not restore the native balance after accounting for gas");
  }
  success("WBT Withdraw");
}

async function main(): Promise<void> {
  validateNetwork(networkConfig);
  const deployments = requireDeployments();
  const [signer] = await ethers.getSigners();
  const account = await signer.getAddress();

  section("Deployment Verification");
  info(`Network: ${networkConfig.rpc.name}`);
  info(`Verifier: ${account}`);

  for (const [name, deployment] of Object.entries(deployments)) {
    await requireBytecode(name, deployment.address);
  }

  const tok1 = (await ethers.getContractAt("TOK1", deployments.TOK1.address, signer)) as Erc20Contract;
  const tok2 = (await ethers.getContractAt("TOK2", deployments.TOK2.address, signer)) as Erc20Contract;
  const wbt = (await ethers.getContractAt("WBT", deployments.WBT.address, signer)) as WbtContract;
  const factory = (await ethers.getContractAt("UniswapV2Factory", deployments.Factory.address, signer)) as FactoryContract;
  const router = (await ethers.getContractAt("UniswapV2Router02", deployments.Router.address, signer)) as RouterContract;

  requireEqual("Router → Factory", await router.factory(), deployments.Factory.address);
  requireEqual("Router → WBT", await router.WETH(), deployments.WBT.address);
  requireEqual("feeToSetter", await factory.feeToSetter(), account);

  const tok1Supply = BigInt(networkConfig.initialTokenSupplies.TOK1) * 10n ** 18n;
  const tok2Supply = BigInt(networkConfig.initialTokenSupplies.TOK2) * 10n ** 18n;
  await verifyToken("TOK1", tok1, "TOK1", "TOK1", tok1Supply);
  await verifyToken("TOK2", tok2, "TOK2", "TOK2", tok2Supply);
  await verifyWbt(wbt, account);

  section("Verification Complete");
  success("All deployed contracts and required relationships are valid");
}

main().catch((cause: unknown) => {
  error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
});

