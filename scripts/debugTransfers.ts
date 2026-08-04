import { ethers } from "hardhat";

import { deploymentStore } from "../utils/deploymentStore";
import { formatToken } from "../utils/token";
import { error, info, section, success } from "../utils/logger";
import { validateAddress, validateDeployment, validateNetwork } from "../utils/validators";
import networkConfig from "../config/network";

function deployment(name: string): string {
  const record = deploymentStore.load(name);
  if (!record) throw new Error(`Missing deployment: ${name}`);
  validateDeployment(record, name);
  return validateAddress(record.address, name);
}

function decodeError(token: any, functionName: string, cause: unknown): void {
  const failure = cause as any;
  const nested = failure?.error ?? failure?.info?.error ?? failure?.cause;
  const data = failure?.data ?? nested?.data ?? failure?.error?.data ?? failure?.info?.error?.data;
  let decoded = "No revert data";
  if (data && data !== "0x") {
    try {
      const parsed = token.interface.parseError(data);
      decoded = parsed ? parsed.name + "(" + parsed.args.map((item: unknown) => String(item)).join(", ") + ")" : data;
    } catch {
      decoded = String(data);
    }
  }
  console.error("ERC20 call failed");
  console.error("  contract:", token.target);
  console.error("  function:", functionName);
  console.error("  revert reason:", failure?.reason ?? failure?.shortMessage ?? failure?.message ?? "unknown");
  console.error("  decoded error:", decoded);
  console.error("  nested error:", nested?.message ?? nested?.reason ?? String(nested ?? "none"));
  console.error("  stack trace:", failure?.stack ?? "unavailable");
}

async function checkToken(tokenName: "TOK1" | "TOK2", tokenAddress: string, routerAddress: string, deployer: any, temporaryWallet: string): Promise<void> {
  const token: any = await ethers.getContractAt(tokenName, tokenAddress, deployer);
  const decimals = Number(await token.decimals());
  const amount = ethers.parseEther("1");
  const approvalAmount = ethers.parseEther("1000");
  const before = async () => ({
    deployer: await token.balanceOf(deployer.address),
    temporary: await token.balanceOf(temporaryWallet),
    allowance: await token.allowance(deployer.address, routerAddress)
  });

  section(`${tokenName} transfer compliance`);
  console.log("Initial balance:", formatToken((await before()).deployer, decimals));
  console.log("Initial allowance:", (await before()).allowance.toString());

  try {
    const approveResult = await token.approve.staticCall(routerAddress, approvalAmount);
    console.log("approve() raw return:", approveResult);
    if (approveResult !== true) throw new Error("approve() returned false");
    const approveTx = await token.approve(routerAddress, approvalAmount);
    info(`approve() transaction: ${approveTx.hash}`);
    const approveReceipt = await approveTx.wait(networkConfig.deployment.confirmations);
    console.log("approve() gas used:", approveReceipt?.gasUsed.toString());
    console.log("After approve:", (await before()).allowance.toString());

    const transferResult = await token.transfer.staticCall(temporaryWallet, amount);
    console.log("transfer() raw return:", transferResult);
    if (transferResult !== true) throw new Error("transfer() returned false");
    const transferTx = await token.transfer(temporaryWallet, amount);
    info(`transfer() transaction: ${transferTx.hash}`);
    const transferReceipt = await transferTx.wait(networkConfig.deployment.confirmations);
    console.log("transfer() gas used:", transferReceipt?.gasUsed.toString());
    console.log("After transfer:", await before());

    const transferFromResult = await token.transferFrom.staticCall(deployer.address, temporaryWallet, amount);
    console.log("transferFrom() raw return:", transferFromResult);
    if (transferFromResult !== true) throw new Error("transferFrom() returned false");
    const transferFromTx = await token.transferFrom(deployer.address, temporaryWallet, amount);
    info(`transferFrom() transaction: ${transferFromTx.hash}`);
    const transferFromReceipt = await transferFromTx.wait(networkConfig.deployment.confirmations);
    console.log("transferFrom() gas used:", transferFromReceipt?.gasUsed.toString());
    console.log("After transferFrom:", await before());
    success(`${tokenName} ERC20 transfer compliance passed`);
  } catch (cause) {
    decodeError(token, "approve/transfer/transferFrom", cause);
    throw cause;
  }
}

async function main(): Promise<void> {
  validateNetwork(networkConfig);
  const [deployer] = await ethers.getSigners();
  const routerAddress = deployment("Router");
  const temporaryWallet = ethers.Wallet.createRandom().address;
  console.log("Temporary wallet:", temporaryWallet);
  await checkToken("TOK1", deployment("TOK1"), routerAddress, deployer, temporaryWallet);
  await checkToken("TOK2", deployment("TOK2"), routerAddress, deployer, temporaryWallet);
}

main().catch((cause) => {
  error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
});

