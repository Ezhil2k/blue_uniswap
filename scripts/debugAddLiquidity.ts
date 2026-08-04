import { ethers } from "hardhat";

import { liquidityConfig } from "../config/liquidity";
import networkConfig from "../config/network";
import { deploymentStore } from "../utils/deploymentStore";
import { formatToken, parseToken } from "../utils/token";
import { error, info, section, success } from "../utils/logger";
import { validateAddress, validateDeployment, validateNetwork } from "../utils/validators";

function reportFailure(contract: any, functionName: string, calldata: string, cause: unknown): void {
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
  console.error("addLiquidity() failed");
  console.error("  contract:", contract.target ?? "unknown");
  console.error("  function:", functionName);
  console.error("  calldata:", calldata);
  console.error("  transaction value: 0");
  console.error("  revert reason:", failure?.reason ?? failure?.shortMessage ?? failure?.message ?? "unknown");
  console.error("  decoded error:", decoded);
  console.error("  nested error:", nested?.message ?? nested?.reason ?? String(nested ?? "none"));
  console.error("  stack trace:", failure?.stack ?? "unavailable");
}

function deployment(name: string): string {
  const record = deploymentStore.load(name);
  if (!record) throw new Error(`Missing deployment: ${name}`);
  validateDeployment(record, name);
  return validateAddress(record.address, name);
}

async function main(): Promise<void> {
  validateNetwork(networkConfig);
  const [signer] = await ethers.getSigners();
  const account = signer.address;
  const tok1Address = deployment("TOK1");
  const tok2Address = deployment("TOK2");
  const routerAddress = deployment("Router");
  const factoryAddress = deployment("Factory");
  const pairAddress = deployment("Pair_TOK1_TOK2");

  const tok1: any = await ethers.getContractAt("TOK1", tok1Address, signer);
  const tok2: any = await ethers.getContractAt("TOK2", tok2Address, signer);
  const router: any = await ethers.getContractAt("UniswapV2Router02", routerAddress, signer);
  const factory: any = await ethers.getContractAt("UniswapV2Factory", factoryAddress, signer);
  const pair: any = await ethers.getContractAt("UniswapV2Pair", pairAddress, signer);

  const registeredPair = await factory.getPair(tok1Address, tok2Address);
  if (registeredPair.toLowerCase() !== pairAddress.toLowerCase()) {
    throw new Error(`TOK1/TOK2 pair mismatch: ${registeredPair} != ${pairAddress}`);
  }
  if ((await router.factory()).toLowerCase() !== factoryAddress.toLowerCase()) throw new Error("Router.factory() mismatch");

  const decimals1 = Number(await tok1.decimals());
  const decimals2 = Number(await tok2.decimals());
  const config = liquidityConfig.TOK1_TOK2;
  const amountA = parseToken(config.tokenAmountA, decimals1);
  const amountB = parseToken(config.tokenAmountB, decimals2);
  const minA = parseToken(config.tokenMinA, decimals1);
  const minB = parseToken(config.tokenMinB, decimals2);
  const deadline = BigInt(Math.floor(Date.now() / 1000) + liquidityConfig.deadlineSeconds);

  section("Debug addLiquidity TOK1/TOK2");
  console.log("TOK1 balance:", formatToken(await tok1.balanceOf(account), decimals1));
  console.log("TOK2 balance:", formatToken(await tok2.balanceOf(account), decimals2));
  console.log("TOK1 allowance:", await tok1.allowance(account, routerAddress));
  console.log("TOK2 allowance:", await tok2.allowance(account, routerAddress));
  console.log("Pair:", pairAddress);
  console.log("Amounts:", amountA.toString(), amountB.toString());

  if ((await tok1.balanceOf(account)) < amountA) throw new Error("Insufficient TOK1 balance");
  if ((await tok2.balanceOf(account)) < amountB) throw new Error("Insufficient TOK2 balance");
  if ((await tok1.allowance(account, routerAddress)) < amountA) {
    const tx = await tok1.approve(routerAddress, amountA);
    info(`TOK1 approval tx: ${tx.hash}`);
    await tx.wait(networkConfig.deployment.confirmations);
  }
  if ((await tok2.allowance(account, routerAddress)) < amountB) {
    const tx = await tok2.approve(routerAddress, amountB);
    info(`TOK2 approval tx: ${tx.hash}`);
    await tx.wait(networkConfig.deployment.confirmations);
  }

  const args = [tok1Address, tok2Address, amountA, amountB, minA, minB, account, deadline] as const;
  const calldata = router.interface.encodeFunctionData("addLiquidity", [...args]);
  console.log("Calldata:", calldata);
  const lpBefore = await pair.balanceOf(account);

  try {
    const transaction = await signer.sendTransaction({
      to: routerAddress,
      data: calldata,
      value: 0n,
      gasLimit: 5000000n
    });
    console.log("Transaction hash:", transaction.hash);
    const receipt = await transaction.wait(networkConfig.deployment.confirmations);
    if (!receipt) throw new Error("No transaction receipt");
    console.log("Receipt:", receipt);
    console.log("Status:", receipt.status);
    console.log("Gas used:", receipt.gasUsed.toString());
    const lpAfter = await pair.balanceOf(account);
    const [reserve0, reserve1] = await pair.getReserves();
    console.log("LP received:", (lpAfter - lpBefore).toString());
    console.log("Reserves:", reserve0.toString(), reserve1.toString());
    success("addLiquidity() raw transaction succeeded");
  } catch (cause) {
    const failure = cause as any;
    console.error("Receipt:", failure?.receipt ?? "unavailable");
    console.error("Revert data:", failure?.data ?? failure?.error?.data ?? "unavailable");
    reportFailure(router, "addLiquidity", calldata, cause);
    throw cause;
  }
}

main().catch((cause) => {
  error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
});



