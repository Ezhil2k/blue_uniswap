import { ethers } from "hardhat";
import { address, pairDeployments, receipt, reportError } from "../utils/admin";
import { section, success, warning } from "../utils/logger";

function same(left: string, right: string): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

function gasCost(txReceipt: any): bigint {
  const price = txReceipt.effectiveGasPrice ?? txReceipt.gasPrice;
  return txReceipt.gasUsed * (price ?? 0n);
}

async function main(): Promise<void> {
  const [signer] = await ethers.getSigners();
  const routerAddress = address("Router");
  const wbtAddress = address("WBT");
  const router: any = await ethers.getContractAt("UniswapV2Router02", routerAddress, signer);

  section("Reset Liquidity");

  for (const [name, record] of Object.entries(pairDeployments())) {
    const pair: any = await ethers.getContractAt("UniswapV2Pair", record.address, signer);
    const lpBefore = await pair.balanceOf(signer.address);

    if (lpBefore === 0n) {
      warning(`${name}: no deployer LP balance`);
      continue;
    }

    const token0 = await pair.token0();
    const token1 = await pair.token1();
    const reservesBefore = await pair.getReserves();
    const totalSupplyBefore = await pair.totalSupply();
    const token0Before = await ethers.getContractAt("IERC20", token0, signer).then((token: any) => token.balanceOf(signer.address));
    const token1Before = await ethers.getContractAt("IERC20", token1, signer).then((token: any) => token.balanceOf(signer.address));
    const nativeBefore = await ethers.provider.getBalance(signer.address);

    await receipt(`${name} LP approval`, await pair.approve(routerAddress, lpBefore));

    const deadline = BigInt(Math.floor(Date.now() / 1000) + 1_200);
    const tx = same(token0, wbtAddress)
      ? await router.removeLiquidityETH(token1, lpBefore, 0, 0, signer.address, deadline)
      : same(token1, wbtAddress)
        ? await router.removeLiquidityETH(token0, lpBefore, 0, 0, signer.address, deadline)
        : await router.removeLiquidity(token0, token1, lpBefore, 0, 0, signer.address, deadline);

    const removalReceipt: any = await receipt(`${name} liquidity removal`, tx);
    if (!removalReceipt || removalReceipt.status !== 1) {
      throw new Error(`${name}: liquidity removal transaction failed`);
    }

    const lpAfter = await pair.balanceOf(signer.address);
    const reservesAfter = await pair.getReserves();
    const totalSupplyAfter = await pair.totalSupply();
    const token0After = await ethers.getContractAt("IERC20", token0, signer).then((token: any) => token.balanceOf(signer.address));
    const token1After = await ethers.getContractAt("IERC20", token1, signer).then((token: any) => token.balanceOf(signer.address));
    const nativeAfter = await ethers.provider.getBalance(signer.address);
    const nativeReceived = nativeAfter - nativeBefore + gasCost(removalReceipt);
    const token0Received = token0After - token0Before;
    const token1Received = token1After - token1Before;
    const lpBurned = lpBefore - lpAfter;

    console.log(`${name} LP balance before:`, lpBefore.toString());
    console.log(`${name} LP balance after:`, lpAfter.toString());
    console.log(`${name} LP burned:`, lpBurned.toString());
    console.log(`${name} reserve0 before/after:`, reservesBefore[0].toString(), reservesAfter[0].toString());
    console.log(`${name} reserve1 before/after:`, reservesBefore[1].toString(), reservesAfter[1].toString());
    console.log(`${name} token0 received:`, token0Received.toString());
    console.log(`${name} token1 received:`, token1Received.toString());
    if (same(token0, wbtAddress) || same(token1, wbtAddress)) {
      console.log(`${name} native BT received:`, nativeReceived.toString());
    }
    console.log(`${name} totalSupply before/after:`, totalSupplyBefore.toString(), totalSupplyAfter.toString());

    if (lpAfter >= lpBefore) throw new Error(`${name}: deployer LP balance did not decrease`);
    if (reservesAfter[0] >= reservesBefore[0] || reservesAfter[1] >= reservesBefore[1]) {
      throw new Error(`${name}: pair reserves did not decrease`);
    }
    if (totalSupplyAfter >= totalSupplyBefore) throw new Error(`${name}: LP totalSupply did not decrease`);

    const wbtPair = same(token0, wbtAddress) || same(token1, wbtAddress);
    if (wbtPair) {
      const underlyingTokenReceived = same(token0, wbtAddress) ? token1Received : token0Received;
      if (underlyingTokenReceived <= 0n || nativeReceived <= 0n) {
        throw new Error(`${name}: underlying token or native BT balance did not increase`);
      }
    } else if (token0Received <= 0n || token1Received <= 0n) {
      throw new Error(`${name}: underlying token balances did not increase`);
    }

    success(`${name}: removal validated`);
  }

  success("Liquidity reset completed");
}

main().catch((cause) => {
  reportError(cause);
  process.exitCode = 1;
});

