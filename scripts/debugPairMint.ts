import { ethers } from "hardhat";

import networkConfig from "../config/network";
import { deploymentStore } from "../utils/deploymentStore";
import { formatToken, parseToken } from "../utils/token";
import { error, info, section, success } from "../utils/logger";
import { validateAddress, validateDeployment, validateNetwork } from "../utils/validators";

function deployment(name: string): string {
  const record = deploymentStore.load(name);
  if (!record) throw new Error(`Missing deployment: ${name}`);
  validateDeployment(record, name);
  return validateAddress(record.address, name);
}

function decodeFailure(contract: any, functionName: string, calldata: string, cause: unknown): void {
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
  console.error("Pair mint failed");
  console.error("  contract:", contract.target);
  console.error("  function:", functionName);
  console.error("  calldata:", calldata);
  console.error("  revert reason:", failure?.reason ?? failure?.shortMessage ?? failure?.message ?? "unknown");
  console.error("  decoded error:", decoded);
  console.error("  nested error:", nested?.message ?? nested?.reason ?? String(nested ?? "none"));
  console.error("  stack trace:", failure?.stack ?? "unavailable");
}

async function main(): Promise<void> {
  validateNetwork(networkConfig);
  const [signer] = await ethers.getSigners();
  const account = signer.address;
  const factoryAddress = deployment("Factory");
  const routerAddress = deployment("Router");
  const tok1Address = deployment("TOK1");
  const tok2Address = deployment("TOK2");
  const factory: any = await ethers.getContractAt("UniswapV2Factory", factoryAddress, signer);
  const router: any = await ethers.getContractAt("UniswapV2Router02", routerAddress, signer);
  const tok1: any = await ethers.getContractAt("TOK1", tok1Address, signer);
  const tok2: any = await ethers.getContractAt("TOK2", tok2Address, signer);

  const pairAddress = validateAddress(await factory.getPair(tok1Address, tok2Address), "TOK1/TOK2 pair");
  if (pairAddress === ethers.ZeroAddress) throw new Error("TOK1/TOK2 pair does not exist");
  const pair: any = await ethers.getContractAt("UniswapV2Pair", pairAddress, signer);

  section("Pair Wiring");
  console.log("Factory:", factoryAddress);
  console.log("Router:", routerAddress);
  console.log("Pair:", pairAddress);
  console.log("token0:", await pair.token0());
  console.log("token1:", await pair.token1());
  console.log("factory:", await pair.factory());
  if ((await pair.factory()).toLowerCase() !== factoryAddress.toLowerCase()) throw new Error("Pair.factory() mismatch");

  const decimals1 = Number(await tok1.decimals());
  const decimals2 = Number(await tok2.decimals());
  const amount1 = parseToken("100", decimals1);
  const amount2 = parseToken("100", decimals2);
  section("Direct Pair Funding");
  console.log("TOK1 deployer balance:", formatToken(await tok1.balanceOf(account), decimals1));
  console.log("TOK2 deployer balance:", formatToken(await tok2.balanceOf(account), decimals2));
  console.log("TOK1 pair balance before:", formatToken(await tok1.balanceOf(pairAddress), decimals1));
  console.log("TOK2 pair balance before:", formatToken(await tok2.balanceOf(pairAddress), decimals2));
  if ((await tok1.balanceOf(account)) < amount1 || (await tok2.balanceOf(account)) < amount2) throw new Error("Insufficient token balance");
  const transfer1 = await tok1.transfer(pairAddress, amount1);
  info(`TOK1 direct transfer: ${transfer1.hash}`);
  await transfer1.wait(networkConfig.deployment.confirmations);
  const transfer2 = await tok2.transfer(pairAddress, amount2);
  info(`TOK2 direct transfer: ${transfer2.hash}`);
  await transfer2.wait(networkConfig.deployment.confirmations);
  console.log("TOK1 pair balance after:", formatToken(await tok1.balanceOf(pairAddress), decimals1));
  console.log("TOK2 pair balance after:", formatToken(await tok2.balanceOf(pairAddress), decimals2));

  const [reserve0, reserve1] = await pair.getReserves();
  console.log("Reserves before mint:", reserve0.toString(), reserve1.toString());
  console.log("Total supply before mint:", (await pair.totalSupply()).toString());
  const calldata = pair.interface.encodeFunctionData("mint", [account]);
  const mintMethod = pair.mint;
  try {
    const returnData = await mintMethod.staticCall(account);
    console.log("mint() static return:", returnData.toString());
    const gasEstimate = await mintMethod.estimateGas(account);
    console.log("mint() gas estimate:", gasEstimate.toString());
    const transaction = await mintMethod(account);
    console.log("mint() transaction hash:", transaction.hash);
    const receipt = await transaction.wait(networkConfig.deployment.confirmations);
    if (!receipt) throw new Error("mint() returned no receipt");
    console.log("mint() gas used:", receipt.gasUsed.toString());
    console.log("LP tokens received:", (await pair.balanceOf(account)).toString());
    const [after0, after1] = await pair.getReserves();
    console.log("Reserves after mint:", after0.toString(), after1.toString());
    console.log("Total supply after mint:", (await pair.totalSupply()).toString());
    success("Direct pair mint succeeded");
  } catch (cause) {
    decodeFailure(pair, "mint", calldata, cause);
    throw cause;
  }
  void router;
}

main().catch((cause) => {
  error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
});

