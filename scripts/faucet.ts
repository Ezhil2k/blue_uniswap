import { ethers } from "hardhat";
import { address, argument, receipt, reportError } from "../utils/admin";
import { parseEther, parseToken } from "../utils/token";
import { section, success } from "../utils/logger";

async function main(): Promise<void> {
  const [signer] = await ethers.getSigners();
  const recipient = argument("wallet");
  const tokenName = argument("token");
  const amount = argument("amount");
  if (!recipient || !tokenName || !amount) throw new Error("Usage: --wallet <address> --token <BT|WBT|TOK1|TOK2> --amount <value>");
  if (!ethers.isAddress(recipient)) throw new Error(`Invalid wallet: ${recipient}`);
  section(`Faucet ${tokenName} → ${recipient}`);
  if (tokenName === "BT") {
    await receipt("BT transfer", await signer.sendTransaction({ to: recipient, value: parseEther(amount) }));
  } else {
    const token: any = await ethers.getContractAt(tokenName, address(tokenName), signer);
    const decimals = Number(await token.decimals());
    await receipt(`${tokenName} transfer`, await token.transfer(recipient, parseToken(amount, decimals)));
  }
  success("Faucet transfer completed");
}

main().catch((cause) => { reportError(cause); process.exitCode = 1; });

