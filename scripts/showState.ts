import { ethers, network } from "hardhat";
import { address, pairDeployments, reportError } from "../utils/admin";
import { section, success } from "../utils/logger";

async function main(): Promise<void> {
  section("DEX State");
  console.log(`Network: ${network.name}`);
  console.log(`Chain ID: ${(await ethers.provider.getNetwork()).chainId}`);
  for (const name of ["Router", "Factory", "WBT", "TOK1", "TOK2"]) console.log(`${name}: ${address(name)}`);
  console.log("Pairs / LP tokens:");
  for (const [name, record] of Object.entries(pairDeployments())) console.log(`${name.replace("Pair_", "")}: ${record.address}`);
  success("State displayed");
}

main().catch((cause) => { reportError(cause); process.exitCode = 1; });

