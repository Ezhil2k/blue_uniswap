import { expect } from "chai";
import { ethers } from "hardhat";
import { deploySystem, seedTokenPair, seedWbtPair, deadline } from "./helpers";

function gasCost(receipt: any): bigint {
  if (receipt.gasPrice === null) throw new Error("Receipt has no gas price");
  return receipt.gasUsed * receipt.gasPrice;
}

describe("Remove liquidity", function () {
  it("burns token/token LP and returns both tokens", async function () {
    const system = await deploySystem();
    const pair = await seedTokenPair(system);
    const pairAddress = await pair.getAddress();
    const liquidityBefore = await pair.balanceOf(system.deployer.address);
    const reservesBefore = await pair.getReserves();
    const balanceA = await system.tok1.balanceOf(system.deployer.address);
    const balanceB = await system.tok2.balanceOf(system.deployer.address);

    await pair.approve(await system.router.getAddress(), liquidityBefore);
    const tx = await system.router.removeLiquidity(
      await system.tok1.getAddress(),
      await system.tok2.getAddress(),
      liquidityBefore,
      0,
      0,
      system.deployer.address,
      await deadline()
    );
    const receipt = await tx.wait();
    if (!receipt) throw new Error("removeLiquidity() returned no receipt");

    const liquidityAfter = await pair.balanceOf(system.deployer.address);
    const reservesAfter = await pair.getReserves();
    const receivedA = (await system.tok1.balanceOf(system.deployer.address)) - balanceA;
    const receivedB = (await system.tok2.balanceOf(system.deployer.address)) - balanceB;

    console.log("Pair:", pairAddress);
    console.log("LP tokens before:", liquidityBefore.toString());
    console.log("LP burned:", (liquidityBefore - liquidityAfter).toString());
    console.log("TOK1 received:", receivedA.toString());
    console.log("TOK2 received:", receivedB.toString());
    console.log("Reserves before:", reservesBefore[0].toString(), reservesBefore[1].toString());
    console.log("Reserves after:", reservesAfter[0].toString(), reservesAfter[1].toString());
    console.log("Gas used:", receipt.gasUsed.toString());

    expect(liquidityAfter).to.equal(0n);
    expect(liquidityBefore - liquidityAfter).to.equal(liquidityBefore);
    expect(receivedA).to.be.greaterThan(0n);
    expect(receivedB).to.be.greaterThan(0n);
    expect(reservesAfter[0]).to.equal(0n);
    expect(reservesAfter[1]).to.equal(0n);
    expect(await pair.totalSupply()).to.equal(1000n);
  });

  it("burns token/WBT LP and returns native BT", async function () {
    const system = await deploySystem();
    const pair = await seedWbtPair(system);
    const pairAddress = await pair.getAddress();
    const liquidityBefore = await pair.balanceOf(system.deployer.address);
    const reservesBefore = await pair.getReserves();
    const tokenBalanceBefore = await system.tok1.balanceOf(system.deployer.address);
    const nativeBefore = await ethers.provider.getBalance(system.deployer.address);

    await pair.approve(await system.router.getAddress(), liquidityBefore);
    const tx = await system.router.removeLiquidityETH(
      await system.tok1.getAddress(),
      liquidityBefore,
      0,
      0,
      system.deployer.address,
      await deadline()
    );
    const receipt = await tx.wait();
    if (!receipt) throw new Error("removeLiquidityETH() returned no receipt");

    const liquidityAfter = await pair.balanceOf(system.deployer.address);
    const reservesAfter = await pair.getReserves();
    const tokenReceived = (await system.tok1.balanceOf(system.deployer.address)) - tokenBalanceBefore;
    const nativeAfter = await ethers.provider.getBalance(system.deployer.address);
    const nativeReceived = nativeAfter - nativeBefore + gasCost(receipt);

    console.log("Pair:", pairAddress);
    console.log("LP tokens before:", liquidityBefore.toString());
    console.log("LP burned:", (liquidityBefore - liquidityAfter).toString());
    console.log("TOK1 received:", tokenReceived.toString());
    console.log("Native BT received:", nativeReceived.toString());
    console.log("Reserves before:", reservesBefore[0].toString(), reservesBefore[1].toString());
    console.log("Reserves after:", reservesAfter[0].toString(), reservesAfter[1].toString());
    console.log("Gas used:", receipt.gasUsed.toString());

    expect(liquidityAfter).to.equal(0n);
    expect(liquidityBefore - liquidityAfter).to.equal(liquidityBefore);
    expect(tokenReceived).to.be.greaterThan(0n);
    expect(nativeReceived).to.be.greaterThan(0n);
    expect(reservesAfter[0]).to.equal(0n);
    expect(reservesAfter[1]).to.equal(0n);
    expect(await pair.totalSupply()).to.equal(1000n);
  });
});
