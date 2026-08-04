import { ethers } from "hardhat";
import type { Contract, TransactionReceipt } from "ethers";

import { liquidityConfig } from "../config/liquidity";
import networkConfig from "../config/network";
import { deploymentStore, type DeploymentRecord } from "../utils/deploymentStore";
import { formatToken, parseEther, parseToken } from "../utils/token";
import { error, info, section, success, warning } from "../utils/logger";
import { validateAddress, validateDeployment, validateNetwork } from "../utils/validators";

interface TokenContract extends Contract {
  decimals(): Promise<bigint>;
  balanceOf(account: string): Promise<bigint>;
  allowance(owner: string, spender: string): Promise<bigint>;
  approve(spender: string, amount: bigint): Promise<{ hash: string; wait(confirmations?: number): Promise<TransactionReceipt | null> }>;
}

interface FactoryContract extends Contract {
  getPair(tokenA: string, tokenB: string): Promise<string>;
}

interface RouterContract extends Contract {
  factory(): Promise<string>;
  WETH(): Promise<string>;
  addLiquidityETH(
    token: string,
    amountTokenDesired: bigint,
    amountTokenMin: bigint,
    amountETHMin: bigint,
    to: string,
    deadline: bigint,
    overrides: { value: bigint }
  ): Promise<{ hash: string; wait(confirmations?: number): Promise<TransactionReceipt | null> }>;
  addLiquidity(
    tokenA: string,
    tokenB: string,
    amountADesired: bigint,
    amountBDesired: bigint,
    amountAMin: bigint,
    amountBMin: bigint,
    to: string,
    deadline: bigint
  ): Promise<{ hash: string; wait(confirmations?: number): Promise<TransactionReceipt | null> }>;
}

interface PairContract extends Contract {
  token0(): Promise<string>;
  token1(): Promise<string>;
  factory(): Promise<string>;
  getReserves(): Promise<[bigint, bigint, bigint]>;
  totalSupply(): Promise<bigint>;
  balanceOf(account: string): Promise<bigint>;
}

interface LiquiditySnapshot extends DeploymentRecord {
  reserve0: string;
  reserve1: string;
  totalSupply: string;
  lpBalance: string;
}

function sameAddress(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function requireDeployment(name: string): DeploymentRecord {
  const deployment = deploymentStore.load(name);
  if (!deployment) throw new Error(`Missing deployment: ${name}`);
  validateDeployment(deployment, name);
  return deployment;
}

function requirePositive(value: bigint, name: string): void {
  if (value <= 0n) throw new Error(`${name} must be greater than zero`);
}

async function ensureApproval(
  tokenName: string,
  token: TokenContract,
  owner: string,
  spender: string,
  amount: bigint
): Promise<void> {
  if (amount === 0n) {
    info(`${tokenName}: no approval required`);
    return;
  }
  const allowance = await token.allowance(owner, spender);
  info(`${tokenName} allowance: ${allowance}`);
  if (allowance >= amount) {
    info(`${tokenName}: sufficient allowance, skipping approval`);
    return;
  }

  info(`Approving ${tokenName} for ${amount}`);
  const transaction = await token.approve(spender, amount);
  info(`${tokenName} approval tx: ${transaction.hash}`);
  const receipt = await transaction.wait(networkConfig.deployment.confirmations);
  if (!receipt) throw new Error(`${tokenName} approval returned no receipt`);
  success(`${tokenName} approval confirmed; gas used ${receipt.gasUsed}`);
}

async function readSnapshot(pair: PairContract, account: string, pairAddress: string): Promise<LiquiditySnapshot> {
  const [reserve0, reserve1] = await pair.getReserves();
  const totalSupply = await pair.totalSupply();
  const lpBalance = await pair.balanceOf(account);
  return {
    address: pairAddress,
    reserve0: reserve0.toString(),
    reserve1: reserve1.toString(),
    totalSupply: totalSupply.toString(),
    lpBalance: lpBalance.toString(),
    deployedAt: new Date().toISOString()
  };
}

function saveLiquidity(name: string, snapshot: LiquiditySnapshot): void {
  const existing = deploymentStore.load(name);
  if (existing) deploymentStore.update(name, snapshot);
  else deploymentStore.save(name, snapshot);
}

function reportEthersFailure(
  label: string,
  contract: any,
  functionName: string,
  calldata: string,
  value: bigint,
  cause: unknown
): void {
  const failure = cause as any;
  const nested = failure?.error ?? failure?.info?.error ?? failure?.cause;
  const data = failure?.data ?? nested?.data ?? failure?.error?.data ?? failure?.info?.error?.data;
  let decoded = "No revert data";
  if (data && data !== "0x") {
    try {
      const parsed = contract.interface.parseError(data);
      decoded = parsed ? parsed.name + "(" + parsed.args.map((item: unknown) => String(item)).join(", ") + ")" : data;
    } catch {
      decoded = String(data);
    }
  }
  console.error("Liquidity call failed");
  console.error("  contract:", contract.target ?? "unknown");
  console.error("  function:", functionName);
  console.error("  calldata:", calldata);
  console.error("  transaction value:", value.toString());
  console.error("  revert reason:", failure?.reason ?? failure?.shortMessage ?? failure?.message ?? "unknown");
  console.error("  decoded error:", decoded);
  console.error("  nested error:", nested?.message ?? nested?.reason ?? String(nested ?? "none"));
  console.error("  stack trace:", failure?.stack ?? "unavailable");
}
async function seedNativePool(
  key: "TOK1_WBT" | "TOK2_WBT",
  tokenName: "TOK1" | "TOK2",
  token: TokenContract,
  tokenAddress: string,
  wbtAddress: string,
  pairAddress: string,
  router: RouterContract,
  account: string
): Promise<void> {
  const config = liquidityConfig[key];
  const decimals = Number(await token.decimals());
  const amountToken = parseToken(config.tokenAmountA, decimals);
  const minToken = parseToken(config.tokenMinA, decimals);
  const amountNative = parseEther(config.nativeAmount ?? "0");
  const minNative = parseEther(config.nativeMin ?? "0");
  requirePositive(amountToken, `${key} token amount`);
  requirePositive(amountNative, `${key} native amount`);

  const tokenBalance = await token.balanceOf(account);
  if (tokenBalance < amountToken) throw new Error(`${tokenName} balance is insufficient`);
  const nativeBalance = await ethers.provider.getBalance(account);
  if (nativeBalance < amountNative) throw new Error("Native BT balance is insufficient");
  await ensureApproval(tokenName, token, account, await router.getAddress(), amountToken);

  const pair = (await ethers.getContractAt("UniswapV2Pair", pairAddress)) as PairContract;
  const [, reserve1] = await pair.getReserves();
  if (reserve1 > 0n) {
    warning(`${key}: Already Seeded`);
    saveLiquidity(`Liquidity_${key}`, await readSnapshot(pair, account, pairAddress));
    return;
  }

  const deadline = BigInt(Math.floor(Date.now() / 1000) + liquidityConfig.deadlineSeconds);
  info(key + ": calling Router.addLiquidityETH()");
  const nativeMethod = (router as any).addLiquidityETH;
  const nativeCalldata = router.interface.encodeFunctionData("addLiquidityETH", [
    tokenAddress, amountToken, minToken, minNative, account, deadline
  ]);
  let transaction: any;
  try {
    await nativeMethod.staticCall(tokenAddress, amountToken, minToken, minNative, account, deadline, { value: amountNative });
    transaction = await nativeMethod(tokenAddress, amountToken, minToken, minNative, account, deadline, { value: amountNative });
  } catch (cause) {
    reportEthersFailure(key, router, "addLiquidityETH", nativeCalldata, amountNative, cause);
    throw cause;
  }  info(`${key} tx: ${transaction.hash}`);
  const receipt = await transaction.wait(networkConfig.deployment.confirmations);
  if (!receipt) throw new Error(`${key}: addLiquidityETH returned no receipt`);
  info(`${key} gas used: ${receipt.gasUsed}`);

  const snapshot = await readSnapshot(pair, account, pairAddress);
  if (BigInt(snapshot.lpBalance) === 0n || BigInt(snapshot.totalSupply) === 0n) {
    throw new Error(`${key}: LP balance or totalSupply is zero after seeding`);
  }
  if (BigInt(snapshot.reserve0) === 0n || BigInt(snapshot.reserve1) === 0n) {
    throw new Error(`${key}: reserves are zero after seeding`);
  }
  saveLiquidity(`Liquidity_${key}`, snapshot);
  success(`${key}: liquidity seeded; LP ${snapshot.lpBalance}`);
}

async function seedTokenPool(
  token: TokenContract,
  tokenAddress: string,
  other: TokenContract,
  otherAddress: string,
  pairAddress: string,
  router: RouterContract,
  account: string
): Promise<void> {
  const config = liquidityConfig.TOK1_TOK2;
  const decimalsA = Number(await token.decimals());
  const decimalsB = Number(await other.decimals());
  const amountA = parseToken(config.tokenAmountA, decimalsA);
  const amountB = parseToken(config.tokenAmountB, decimalsB);
  const minA = parseToken(config.tokenMinA, decimalsA);
  const minB = parseToken(config.tokenMinB, decimalsB);
  requirePositive(amountA, "TOK1/TOK2 amount A");
  requirePositive(amountB, "TOK1/TOK2 amount B");
  if ((await token.balanceOf(account)) < amountA) throw new Error("TOK1 balance is insufficient");
  if ((await other.balanceOf(account)) < amountB) throw new Error("TOK2 balance is insufficient");
  await ensureApproval("TOK1", token, account, await router.getAddress(), amountA);
  await ensureApproval("TOK2", other, account, await router.getAddress(), amountB);

  const pair = (await ethers.getContractAt("UniswapV2Pair", pairAddress)) as PairContract;
  const [reserve0, reserve1] = await pair.getReserves();
  if (reserve0 > 0n || reserve1 > 0n) {
    warning("TOK1_TOK2: Already Seeded");
    saveLiquidity("Liquidity_TOK1_TOK2", await readSnapshot(pair, account, pairAddress));
    return;
  }

  const deadline = BigInt(Math.floor(Date.now() / 1000) + liquidityConfig.deadlineSeconds);
  info("TOK1/TOK2: calling Router.addLiquidity()");
  const tokenMethod = (router as any).addLiquidity;
  const tokenCalldata = router.interface.encodeFunctionData("addLiquidity", [
    tokenAddress, otherAddress, amountA, amountB, minA, minB, account, deadline
  ]);
  let transaction: any;
  try {
    await tokenMethod.staticCall(tokenAddress, otherAddress, amountA, amountB, minA, minB, account, deadline);
    transaction = await tokenMethod(tokenAddress, otherAddress, amountA, amountB, minA, minB, account, deadline);
  } catch (cause) {
    reportEthersFailure("TOK1/TOK2", router, "addLiquidity", tokenCalldata, 0n, cause);
    throw cause;
  }  info(`TOK1/TOK2 tx: ${transaction.hash}`);
  const receipt = await transaction.wait(networkConfig.deployment.confirmations);
  if (!receipt) throw new Error("TOK1/TOK2: addLiquidity returned no receipt");
  info(`TOK1/TOK2 gas used: ${receipt.gasUsed}`);

  const snapshot = await readSnapshot(pair, account, pairAddress);
  if (BigInt(snapshot.lpBalance) === 0n || BigInt(snapshot.totalSupply) === 0n) {
    throw new Error("TOK1/TOK2: LP balance or totalSupply is zero after seeding");
  }
  if (BigInt(snapshot.reserve0) === 0n || BigInt(snapshot.reserve1) === 0n) {
    throw new Error("TOK1/TOK2: reserves are zero after seeding");
  }
  saveLiquidity("Liquidity_TOK1_TOK2", snapshot);
  success(`TOK1_TOK2: liquidity seeded; LP ${snapshot.lpBalance}`);
}

async function main(): Promise<void> {
  validateNetwork(networkConfig);
  const factoryDeployment = requireDeployment("Factory");
  const routerDeployment = requireDeployment("Router");
  const tok1Deployment = requireDeployment("TOK1");
  const tok2Deployment = requireDeployment("TOK2");
  const wbtDeployment = requireDeployment("WBT");
  const pair1 = requireDeployment("Pair_TOK1_WBT");
  const pair2 = requireDeployment("Pair_TOK2_WBT");
  const pair3 = requireDeployment("Pair_TOK1_TOK2");

  const [signer] = await ethers.getSigners();
  const account = await signer.getAddress();
  const factoryAddress = validateAddress(factoryDeployment.address, "Factory");
  const routerAddress = validateAddress(routerDeployment.address, "Router");
  const tok1Address = validateAddress(tok1Deployment.address, "TOK1");
  const tok2Address = validateAddress(tok2Deployment.address, "TOK2");
  const wbtAddress = validateAddress(wbtDeployment.address, "WBT");
  const factory = (await ethers.getContractAt("UniswapV2Factory", factoryAddress, signer)) as FactoryContract;
  const router = (await ethers.getContractAt("UniswapV2Router02", routerAddress, signer)) as RouterContract;
  const tok1 = (await ethers.getContractAt("TOK1", tok1Address, signer)) as TokenContract;
  const tok2 = (await ethers.getContractAt("TOK2", tok2Address, signer)) as TokenContract;
  const wbt = (await ethers.getContractAt("WBT", wbtAddress, signer)) as TokenContract;

  if (!sameAddress(await router.factory(), factoryAddress)) throw new Error("Router.factory() mismatch");
  if (!sameAddress(await router.WETH(), wbtAddress)) throw new Error("Router.WETH() mismatch");
  if (!sameAddress(await factory.getPair(tok1Address, wbtAddress), pair1.address)) throw new Error("TOK1/WBT pair mismatch");
  if (!sameAddress(await factory.getPair(tok2Address, wbtAddress), pair2.address)) throw new Error("TOK2/WBT pair mismatch");
  if (!sameAddress(await factory.getPair(tok1Address, tok2Address), pair3.address)) throw new Error("TOK1/TOK2 pair mismatch");

  section("Liquidity");
  await seedNativePool("TOK1_WBT", "TOK1", tok1, tok1Address, wbtAddress, pair1.address, router, account);
  await seedNativePool("TOK2_WBT", "TOK2", tok2, tok2Address, wbtAddress, pair2.address, router, account);
  await seedTokenPool(tok1, tok1Address, tok2, tok2Address, pair3.address, router, account);
  info(`WBT balance available: ${formatToken(await wbt.balanceOf(account), Number(await wbt.decimals()))}`);
  success("Liquidity seeding completed");
}

main().catch((cause: unknown) => {
  error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
});


