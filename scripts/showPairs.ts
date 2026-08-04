import { ethers } from "hardhat";
import { pairDeployments, reportError } from "../utils/admin";
import { section, success } from "../utils/logger";

async function main(): Promise<void> {
  section("Pairs");
  for (const [name, record] of Object.entries(pairDeployments())) {
    const pair: any = await ethers.getContractAt("UniswapV2Pair", record.address);
    const [reserve0, reserve1] = await pair.getReserves();
    console.log(`${name.replace("Pair_", "")}: ${record.address}`);
    console.log(`  token0=${await pair.token0()}`);
    console.log(`  token1=${await pair.token1()}`);
    console.log(`  reserve0=${reserve0}`);
    console.log(`  reserve1=${reserve1}`);
  }
  success("Pairs displayed");
}

main().catch((cause) => { reportError(cause); process.exitCode = 1; });

