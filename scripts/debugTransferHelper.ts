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

function decodeFailure(token: any, cause: unknown): void {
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
  console.error("TransferHelper-compatible call failed");
  console.error("  revert reason:", failure?.reason ?? failure?.shortMessage ?? failure?.message ?? "unknown");
  console.error("  decoded error:", decoded);
  console.error("  nested error:", nested?.message ?? nested?.reason ?? String(nested ?? "none"));
  console.error("  stack trace:", failure?.stack ?? "unavailable");
}

async function checkToken(tokenName: "TOK1" | "TOK2", tokenAddress: string, routerAddress: string, pairAddress: string, account: string): Promise<void> {
  const token: any = await ethers.getContractAt(tokenName, tokenAddress);
  const decimals = Number(await token.decimals());
  const amount = parseToken(process.env.DEBUG_TRANSFER_AMOUNT ?? "1", decimals);
  const allowance = await token.allowance(account, routerAddress);
  if (allowance < amount) throw new Error(`${tokenName} allowance is insufficient: ${allowance} < ${amount}`);

  const selector = token.interface.getFunction("transferFrom").selector;
  const encodedArguments = ethers.AbiCoder.defaultAbiCoder().encode(
    ["address", "address", "uint256"],
    [account, pairAddress, amount]
  );
  const calldata = selector + encodedArguments.slice(2);

  section(`${tokenName} TransferHelper call`);
  console.log("Token:", tokenAddress);
  console.log("From:", account);
  console.log("To:", pairAddress);
  console.log("Amount:", formatToken(amount, decimals));
  console.log("Allowance:", allowance.toString());
  console.log("Selector:", selector);
  console.log("Calldata:", calldata);

  try {
    const returndata = await ethers.provider.call({
      to: tokenAddress,
      from: routerAddress,
      data: calldata
    });
    const bytesLength = Math.max(0, (returndata.length - 2) / 2);
    let decodedBool = "empty returndata (accepted by TransferHelper)";
    if (bytesLength > 0) {
      if (bytesLength < 32) throw new Error(`Malformed ERC20 returndata length: ${bytesLength}`);
      decodedBool = String(ethers.AbiCoder.defaultAbiCoder().decode(["bool"], returndata)[0]);
      if (decodedBool !== "true") throw new Error("ERC20 returned false");
    }
    console.log("success: true");
    console.log("returndata length:", bytesLength);
    console.log("decoded bool:", decodedBool);
    console.log("returndata hex:", returndata);
    success(`${tokenName} exact low-level call succeeded`);
  } catch (cause) {
    decodeFailure(token, cause);
    throw cause;
  }
}

async function main(): Promise<void> {
  validateNetwork(networkConfig);
  const [signer] = await ethers.getSigners();
  const account = signer.address;
  const routerAddress = deployment("Router");
  const pairAddress = deployment("Pair_TOK1_TOK2");
  await checkToken("TOK1", deployment("TOK1"), routerAddress, pairAddress, account);
  await checkToken("TOK2", deployment("TOK2"), routerAddress, pairAddress, account);
  info("No token state was changed; provider.call was used for both checks");
}

main().catch((cause) => {
  error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
});

