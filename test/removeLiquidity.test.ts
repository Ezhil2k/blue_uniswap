import { expect } from "chai";
import { ethers } from "hardhat";
import { deploySystem, seedTokenPair, seedWbtPair, deadline } from "./helpers";

describe("Remove liquidity", function () {
  it("burns token/token LP and returns both tokens", async function () {
    const system = await deploySystem();
    const pair = await seedTokenPair(system);
    const liquidity = await pair.balanceOf(system.deployer.address);
    await pair.approve(await system.router.getAddress(), liquidity);
    const beforeA = await system.tok1.balanceOf(system.deployer.address);
    await system.router.removeLiquidity(await system.tok1.getAddress(), await system.tok2.getAddress(), liquidity, 0, 0, system.deployer.address, await deadline());
    expect(await pair.balanceOf(system.deployer.address)).to.equal(0n);
    expect(await system.tok1.balanceOf(system.deployer.address)).to.be.greaterThan(beforeA);
    expect(await pair.totalSupply()).to.equal(0n);
  });

  it("burns token/WBT LP and returns native BT", async function () {
    const system = await deploySystem();
    const pair = await seedWbtPair(system);
    const liquidity = await pair.balanceOf(system.deployer.address);
    await pair.approve(await system.router.getAddress(), liquidity);
    const beforeNative = await ethers.provider.getBalance(system.deployer.address);
    const tx = await system.router.removeLiquidityETH(await system.tok1.getAddress(), liquidity, 0, 0, system.deployer.address, await deadline());
    await tx.wait();
    expect(await pair.balanceOf(system.deployer.address)).to.equal(0n);
    expect(await pair.totalSupply()).to.equal(0n);
    expect(await ethers.provider.getBalance(system.deployer.address)).to.be.greaterThan(beforeNative);
  });
});
