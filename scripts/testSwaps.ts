import { ethers } from "hardhat";
import type { Contract, TransactionReceipt } from "ethers";

import networkConfig from "../config/network";
import { swapConfig } from "../config/swaps";
import { deploymentStore, type DeploymentRecord } from "../utils/deploymentStore";
import { formatEther, formatToken, parseEther, parseToken } from "../utils/token";
import { error, info, section, success, warning } from "../utils/logger";
import { validateAddress, validateDeployment, validateNetwork } from "../utils/validators";

interface TokenContract extends Contract {
  decimals(): Promise<bigint>;
  balanceOf(account: string): Promise<bigint>;
  allowance(owner: string, spender: string): Promise<bigint>;
  approve(spender: string, amount: bigint): Promise<SwapTransaction>;
}

interface PairContract extends Contract {
  getReserves(): Promise<[bigint, bigint, bigint]>;
}

interface FactoryContract extends Contract {
  getPair(tokenA: string, tokenB: string): Promise<string>;
}

interface RouterContract extends Contract {
  factory(): Promise<string>;
  WETH(): Promise<string>;
  getAmountsOut(amountIn: bigint, path: string[]): Promise<bigint[]>;
  swapExactETHForTokens(
    amountOutMin: bigint,
    path: string[],
    to: string,
    deadline: bigint,
    overrides: { value: bigint }
  ): Promise<SwapTransaction>;
  swapExactTokensForETH(
    amountIn: bigint,
    amountOutMin: bigint,
    path: string[],
    to: string,
    deadline: bigint
  ): Promise<SwapTransaction>;
  swapExactTokensForTokens(
    amountIn: bigint,
    amountOutMin: bigint,
    path: string[],
    to: string,
    deadline: bigint
  ): Promise<SwapTransaction>;
}

interface SwapTransaction {
  hash: string;
  wait(confirmations?: number): Promise<TransactionReceipt | null>;
}

interface Balances {
  native: bigint;
  input: bigint;
  output: bigint;
}

interface Reserves {
  reserve0: bigint;
  reserve1: bigint;
}

interface SwapDefinition {
  label: string;
  routerFunction: string;
  input: string;
  output: string;
  path: string[];
  inputToken?: TokenContract;
  outputToken?: TokenContract;
  amountIn: bigint;
  formatInput: (value: bigint) => string;
  formatOutput: (value: bigint) => string;
  send: (amountOutMin: bigint, deadline: bigint) => Promise<SwapTransaction>;
}

function sameAddress(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function deployment(name: string): DeploymentRecord {
  const record = deploymentStore.load(name);
  if (!record) throw new Error(`Missing deployment: ${name}`);
  validateDeployment(record, name);
  return record;
}

function revertReason(cause: unknown): string {
  if (cause && typeof cause === "object") {
    const value = cause as Record<string, unknown>;
    return String(value.reason ?? value.shortMessage ?? value.message ?? value.data ?? cause);
  }
  return String(cause);
}

function minimumOutput(quoted: bigint): bigint {
  if (!Number.isInteger(swapConfig.slippageBps) || swapConfig.slippageBps < 0 || swapConfig.slippageBps >= 10_000) {
    throw new Error("SWAP_SLIPPAGE_BPS must be between 0 and 9999");
  }
  return quoted * BigInt(10_000 - swapConfig.slippageBps) / 10_000n;
}

async function bytecode(address: string, name: string): Promise<void> {
  const code = await ethers.provider.getCode(validateAddress(address, name));
  if (code === "0x") throw new Error(`${name} has no deployed bytecode`);
}

async function pairReserves(pair: PairContract): Promise<Reserves> {
  const [reserve0, reserve1] = await pair.getReserves();
  return { reserve0, reserve1 };
}

async function approveIfRequired(
  name: string,
  token: TokenContract,
  owner: string,
  routerAddress: string,
  amount: bigint
): Promise<void> {
  const allowance = await token.allowance(owner, routerAddress);
  info(`${name} allowance: ${allowance}`);
  if (allowance >= amount) {
    info(`${name}: approval sufficient`);
    return;
  }
  const transaction = await token.approve(routerAddress, amount);
  info(`${name} approval tx: ${transaction.hash}`);
  const receipt = await transaction.wait(networkConfig.deployment.confirmations);
  if (!receipt) throw new Error(`${name} approval returned no receipt`);
  success(`${name} approval confirmed; gas used ${receipt.gasUsed}`);
}

async function balances(
  definition: SwapDefinition,
  account: string
): Promise<Balances> {
  return {
    native: await ethers.provider.getBalance(account),
    input: definition.inputToken ? await definition.inputToken.balanceOf(account) : await ethers.provider.getBalance(account),
    output: definition.outputToken ? await definition.outputToken.balanceOf(account) : await ethers.provider.getBalance(account)
  };
}

function gasCost(receipt: TransactionReceipt): bigint {
  if (receipt.gasPrice === null) throw new Error("Swap receipt has no gas price");
  return receipt.gasUsed * receipt.gasPrice;
}

async function runSwap(definition: SwapDefinition, pair: PairContract, account: string): Promise<void> {
  let before: Balances | undefined;
  let beforeReserves: Reserves | undefined;
  let transaction: SwapTransaction | undefined;
  try {
    before = await balances(definition, account);
    beforeReserves = await pairReserves(pair);
    const quoted = (await routerFor(definition).getAmountsOut(definition.amountIn, definition.path)).at(-1);
    if (quoted === undefined || quoted === 0n) throw new Error(`${definition.label}: quoted output is zero`);
    const amountOutMin = minimumOutput(quoted);
    const deadline = BigInt(Math.floor(Date.now() / 1000) + swapConfig.deadlineSeconds);
    info(`${definition.label}: input ${definition.formatInput(definition.amountIn)}`);
    info(`${definition.label}: quoted output ${definition.formatOutput(quoted)}, minimum ${definition.formatOutput(amountOutMin)}`);
    info(`${definition.label}: path ${definition.path.join(" -> ")}`);
    transaction = await definition.send(amountOutMin, deadline);
    info(`${definition.label}: tx ${transaction.hash}`);
    const receipt = await transaction.wait(networkConfig.deployment.confirmations);
    if (!receipt) throw new Error(`${definition.label}: no transaction receipt`);
    const after = await balances(definition, account);
    const afterReserves = await pairReserves(pair);
    const gas = gasCost(receipt);
    const outputDelta = after.output - before.output;
    const inputDelta = before.input - after.input;
    const nativeDelta = after.native - before.native;
    const actualReceived = definition.outputToken ? outputDelta : outputDelta + gas;
    if (actualReceived < amountOutMin) throw new Error(definition.label + ": minimum output validation failed");
    if (inputDelta < definition.amountIn) throw new Error(definition.label + ": input balance did not decrease correctly");
    if (actualReceived <= 0n) throw new Error(definition.label + ": output balance did not increase correctly");
    if (afterReserves.reserve0 === beforeReserves.reserve0 || afterReserves.reserve1 === beforeReserves.reserve1) {
      throw new Error(definition.label + ": both pair reserves must change");
    }
    info(definition.label + ": balanceBefore input=" + before.input + " output=" + before.output);
    info(definition.label + ": balanceAfter input=" + after.input + " output=" + after.output);
    info(definition.label + ": reservesBefore " + beforeReserves.reserve0 + "/" + beforeReserves.reserve1);
    info(definition.label + ": reservesAfter " + afterReserves.reserve0 + "/" + afterReserves.reserve1);
    info(definition.label + ": quoted output " + definition.formatOutput(quoted));
    info(definition.label + ": minimum output " + definition.formatOutput(amountOutMin));
    info(definition.label + ": actual output " + definition.formatOutput(actualReceived));
    info(definition.label + ": gasCost " + gas);
    info(definition.label + ": gas used " + receipt.gasUsed);
    info(definition.label + ": amount out " + definition.formatOutput(actualReceived));
    info(definition.label + ": native delta " + formatEther(nativeDelta) + "; gas " + formatEther(gas));
    success(definition.label);
  } catch (cause) {
    error(`${definition.label} failed`);
    error(`Router function: ${definition.routerFunction}`);
    if (transaction) error(`Transaction hash: ${transaction.hash}`);
    error(`Revert reason: ${revertReason(cause)}`);
    if (before) error(`Balances before: native=${before.native} input=${before.input} output=${before.output}`);
    if (beforeReserves) error(`Reserves before: ${beforeReserves.reserve0}/${beforeReserves.reserve1}`);
    throw cause;
  }
}

let router: RouterContract;

function routerFor(_definition: SwapDefinition): RouterContract {
  return router;
}

async function main(): Promise<void> {
  validateNetwork(networkConfig);
  const factoryDeployment = deployment("Factory");
  const routerDeployment = deployment("Router");
  const tok1Deployment = deployment("TOK1");
  const tok2Deployment = deployment("TOK2");
  const wbtDeployment = deployment("WBT");
  const pairTok1Wbt = deployment("Pair_TOK1_WBT");
  const pairTok2Wbt = deployment("Pair_TOK2_WBT");
  const pairTok1Tok2 = deployment("Pair_TOK1_TOK2");
  for (const [name, record] of Object.entries({ Factory: factoryDeployment, Router: routerDeployment, TOK1: tok1Deployment, TOK2: tok2Deployment, WBT: wbtDeployment, Pair_TOK1_WBT: pairTok1Wbt, Pair_TOK2_WBT: pairTok2Wbt, Pair_TOK1_TOK2: pairTok1Tok2 })) {
    await bytecode(record.address, name);
  }

  const [signer] = await ethers.getSigners();
  const account = await signer.getAddress();
  const factory = (await ethers.getContractAt("UniswapV2Factory", factoryDeployment.address, signer)) as FactoryContract;
  router = (await ethers.getContractAt("UniswapV2Router02", routerDeployment.address, signer)) as RouterContract;
  const tok1 = (await ethers.getContractAt("TOK1", tok1Deployment.address, signer)) as TokenContract;
  const tok2 = (await ethers.getContractAt("TOK2", tok2Deployment.address, signer)) as TokenContract;
  const wbt = (await ethers.getContractAt("WBT", wbtDeployment.address, signer)) as TokenContract;
  if (!sameAddress(await router.factory(), factoryDeployment.address)) throw new Error("Router.factory() mismatch");
  if (!sameAddress(await router.WETH(), wbtDeployment.address)) throw new Error("Router.WETH() mismatch");
  const pairs = [
    [tok1Deployment.address, wbtDeployment.address, pairTok1Wbt.address],
    [tok2Deployment.address, wbtDeployment.address, pairTok2Wbt.address],
    [tok1Deployment.address, tok2Deployment.address, pairTok1Tok2.address]
  ];
  for (const [tokenA, tokenB, pairAddress] of pairs) {
    if (!sameAddress(await factory.getPair(tokenA, tokenB), pairAddress)) throw new Error(`Pair mismatch: ${tokenA}/${tokenB}`);
    const pair = (await ethers.getContractAt("UniswapV2Pair", pairAddress)) as PairContract;
    const reserves = await pairReserves(pair);
    if (reserves.reserve0 === 0n || reserves.reserve1 === 0n) throw new Error(`Liquidity missing for pair ${pairAddress}`);
  }

  const tok1Decimals = Number(await tok1.decimals());
  const tok2Decimals = Number(await tok2.decimals());
  const ethAmount = parseEther(swapConfig.ethAmount);
  const tokenAmount1 = parseToken(swapConfig.tokenAmount, tok1Decimals);
  const tokenAmount2 = parseToken(swapConfig.tokenAmount, tok2Decimals);
  await approveIfRequired("TOK1", tok1, account, routerDeployment.address, tokenAmount1);
  await approveIfRequired("TOK2", tok2, account, routerDeployment.address, tokenAmount2);
  info(`WBT connected at ${wbtDeployment.address}`);

  section("Swap Tests");
  const pair1 = (await ethers.getContractAt("UniswapV2Pair", pairTok1Wbt.address)) as PairContract;
  const pair2 = (await ethers.getContractAt("UniswapV2Pair", pairTok2Wbt.address)) as PairContract;
  const pair3 = (await ethers.getContractAt("UniswapV2Pair", pairTok1Tok2.address)) as PairContract;
  const deadline = () => BigInt(Math.floor(Date.now() / 1000) + swapConfig.deadlineSeconds);
  await runSwap({ label: "BT → TOK1", routerFunction: "swapExactETHForTokens", input: wbtDeployment.address, output: tok1Deployment.address, path: [wbtDeployment.address, tok1Deployment.address], outputToken: tok1, amountIn: ethAmount, formatInput: formatEther, formatOutput: (value) => formatToken(value, tok1Decimals), send: (min, dl) => router.swapExactETHForTokens(min, [wbtDeployment.address, tok1Deployment.address], account, dl, { value: ethAmount }) }, pair1, account);
  await runSwap({ label: "TOK1 → BT", routerFunction: "swapExactTokensForETH", input: tok1Deployment.address, output: wbtDeployment.address, path: [tok1Deployment.address, wbtDeployment.address], inputToken: tok1, amountIn: tokenAmount1, formatInput: (value) => formatToken(value, tok1Decimals), formatOutput: formatEther, send: (min, dl) => router.swapExactTokensForETH(tokenAmount1, min, [tok1Deployment.address, wbtDeployment.address], account, dl) }, pair1, account);
  await runSwap({ label: "BT → TOK2", routerFunction: "swapExactETHForTokens", input: wbtDeployment.address, output: tok2Deployment.address, path: [wbtDeployment.address, tok2Deployment.address], outputToken: tok2, amountIn: ethAmount, formatInput: formatEther, formatOutput: (value) => formatToken(value, tok2Decimals), send: (min, dl) => router.swapExactETHForTokens(min, [wbtDeployment.address, tok2Deployment.address], account, dl, { value: ethAmount }) }, pair2, account);
  await runSwap({ label: "TOK2 → BT", routerFunction: "swapExactTokensForETH", input: tok2Deployment.address, output: wbtDeployment.address, path: [tok2Deployment.address, wbtDeployment.address], inputToken: tok2, amountIn: tokenAmount2, formatInput: (value) => formatToken(value, tok2Decimals), formatOutput: formatEther, send: (min, dl) => router.swapExactTokensForETH(tokenAmount2, min, [tok2Deployment.address, wbtDeployment.address], account, dl) }, pair2, account);
  await runSwap({ label: "TOK1 → TOK2", routerFunction: "swapExactTokensForTokens", input: tok1Deployment.address, output: tok2Deployment.address, path: [tok1Deployment.address, tok2Deployment.address], inputToken: tok1, outputToken: tok2, amountIn: tokenAmount1, formatInput: (value) => formatToken(value, tok1Decimals), formatOutput: (value) => formatToken(value, tok2Decimals), send: (min, dl) => router.swapExactTokensForTokens(tokenAmount1, min, [tok1Deployment.address, tok2Deployment.address], account, dl) }, pair3, account);
  await runSwap({ label: "TOK2 → TOK1", routerFunction: "swapExactTokensForTokens", input: tok2Deployment.address, output: tok1Deployment.address, path: [tok2Deployment.address, tok1Deployment.address], inputToken: tok2, outputToken: tok1, amountIn: tokenAmount2, formatInput: (value) => formatToken(value, tok2Decimals), formatOutput: (value) => formatToken(value, tok1Decimals), send: (min, dl) => router.swapExactTokensForTokens(tokenAmount2, min, [tok2Deployment.address, tok1Deployment.address], account, dl) }, pair3, account);
  success("All six swap paths completed successfully");
}

main().catch((cause: unknown) => {
  error(revertReason(cause));
  process.exitCode = 1;
});



