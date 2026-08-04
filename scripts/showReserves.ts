import { ethers } from "hardhat";
import { pairDeployments, reportError } from "../utils/admin";
import { formatToken } from "../utils/token";
import { section, success } from "../utils/logger";

async function main(): Promise<void> {
  section("Pair Reserves");
  for (const [name, record] of Object.entries(pairDeployments())) {
    const pair: any = await ethers.getContractAt("UniswapV2Pair", record.address);
    const token0 = await pair.token0();
    const token1 = await pair.token1();
    const [reserve0, reserve1] = await pair.getReserves();
    const totalSupply = await pair.totalSupply();
    console.log(`${name.replace("Pair_", "")}`);
    console.log(`  token0: ${token0}`);
    console.log(`  reserve0: ${formatToken(reserve0, 18)}`);
    console.log(`  token1: ${token1}`);
    console.log(`  reserve1: ${formatToken(reserve1, 18)}`);
    console.log(`  price (token1/token0): ${reserve0 === 0n ? "0" : formatToken(reserve1 * 10n ** 18n / reserve0, 18)}`);
    console.log(`  total LP supply: ${formatToken(totalSupply, 18)}`);
  }
  success("Reserves displayed");
}

main().catch((cause) => { reportError(cause); process.exitCode = 1; });

