import { ethers } from "hardhat";
import { address, pairDeployments, receipt, reportError } from "../utils/admin";
import { section, success, warning } from "../utils/logger";

async function main(): Promise<void> {
  const [signer] = await ethers.getSigners();
  const routerAddress = address("Router");
  const wbtAddress = address("WBT");
  const router: any = await ethers.getContractAt("UniswapV2Router02", routerAddress, signer);
  section("Reset Liquidity");
  for (const [name, record] of Object.entries(pairDeployments())) {
    const pair: any = await ethers.getContractAt("UniswapV2Pair", record.address, signer);
    const lpBalance = await pair.balanceOf(signer.address);
    if (lpBalance === 0n) { warning(`${name}: no deployer LP balance`); continue; }
    await receipt(`${name} LP approval`, await pair.approve(routerAddress, lpBalance));
    const token0 = await pair.token0();
    const token1 = await pair.token1();
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 1_200);
    const tx = same(token0, wbtAddress)
      ? await router.removeLiquidityETH(token1, lpBalance, 0, 0, signer.address, deadline)
      : same(token1, wbtAddress)
        ? await router.removeLiquidityETH(token0, lpBalance, 0, 0, signer.address, deadline)
        : await router.removeLiquidity(token0, token1, lpBalance, 0, 0, signer.address, deadline);
    await receipt(`${name} liquidity removal`, tx);
    const [reserve0, reserve1] = await pair.getReserves();
    if (reserve0 !== 0n || reserve1 !== 0n) throw new Error(`${name}: reserves remain ${reserve0}/${reserve1}`);
    success(`${name}: reserves reset`);
  }
  success("Liquidity reset completed");
}

function same(left: string, right: string): boolean { return left.toLowerCase() === right.toLowerCase(); }
main().catch((cause) => { reportError(cause); process.exitCode = 1; });

