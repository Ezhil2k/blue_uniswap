import { expect } from "chai";
import { ethers } from "hardhat";
import { deploySystem, seedTokenPair, seedWbtPair, deadline } from "./helpers";

describe("Liquidity", function () {
  it("adds token/token liquidity and mints LP tokens", async function () {
    const system = await deploySystem();
    const pair = await seedTokenPair(system);
    const [reserve0, reserve1] = await pair.getReserves();
    expect(reserve0).to.be.greaterThan(0n);
    expect(reserve1).to.be.greaterThan(0n);
    expect(await pair.totalSupply()).to.be.greaterThan(0n);
    expect(await pair.balanceOf(system.deployer.address)).to.be.greaterThan(0n);
  });

  it("adds ETH liquidity and updates reserves", async function () {
    const system = await deploySystem();
    const pair = await seedWbtPair(system);
    const [reserve0, reserve1] = await pair.getReserves();
    expect(reserve0).to.be.greaterThan(0n);
    expect(reserve1).to.be.greaterThan(0n);
    expect(await pair.totalSupply()).to.be.greaterThan(0n);
    expect(await pair.balanceOf(system.deployer.address)).to.be.greaterThan(0n);
    expect(await system.wbt.balanceOf(system.deployer.address)).to.equal(0n);
    expect(await deadline()).to.be.greaterThan(0n);
    expect(ethers.ZeroAddress).to.be.a("string");
  });
});
