import { ethers } from "hardhat";
import { address, argument, pairDeployments, reportError } from "../utils/admin";
import { formatEther, formatToken } from "../utils/token";
import { section, success } from "../utils/logger";

async function main(): Promise<void> {
  const [signer] = await ethers.getSigners();
  const wallet = argument("wallet", signer.address) as string;
  const provider = ethers.provider;
  const token = async (name: string) => ethers.getContractAt(name, address(name));
  section(`Balances for ${wallet}`);
  console.log(`Native BT: ${formatEther(await provider.getBalance(wallet))}`);
  for (const name of ["WBT", "TOK1", "TOK2"]) {
    const contract: any = await token(name);
    console.log(`${name}: ${formatToken(await contract.balanceOf(wallet), Number(await contract.decimals()))}`);
  }
  for (const [name, record] of Object.entries(pairDeployments())) {
    const pair: any = await ethers.getContractAt("UniswapV2Pair", record.address);
    console.log(`${name.replace("Pair_", "")} LP: ${formatToken(await pair.balanceOf(wallet), 18)}`);
  }
  success("Balances displayed");
}

main().catch((cause) => { reportError(cause); process.exitCode = 1; });

