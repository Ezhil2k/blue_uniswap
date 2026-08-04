import { expect } from "chai";
import { ethers } from "hardhat";
import { deploySystem, seedTokenPair, seedWbtPair, deadline } from "./helpers";

describe("Router swaps", function () {
  async function seeded() {
    const system = await deploySystem();
    await seedTokenPair(system);
    await seedWbtPair(system, "tok1");
    await seedWbtPair(system, "tok2");
    return system;
  }

  it("executes token/token exact-input and exact-output swaps", async function () {
    const system = await seeded();
    const path = [await system.tok1.getAddress(), await system.tok2.getAddress()];
    await system.tok1.approve(await system.router.getAddress(), ethers.parseEther("10"));
    const before = await system.tok2.balanceOf(system.deployer.address);
    await system.router.swapExactTokensForTokens(ethers.parseEther("1"), 0, path, system.deployer.address, await deadline());
    expect(await system.tok2.balanceOf(system.deployer.address)).to.be.greaterThan(before);

    const amountsIn = await system.router.getAmountsIn(ethers.parseEther("0.5"), [path[1], path[0]]);
    await system.tok2.approve(await system.router.getAddress(), amountsIn[0]);
    const beforeTok1 = await system.tok1.balanceOf(system.deployer.address);
    await system.router.swapTokensForExactTokens(ethers.parseEther("0.5"), amountsIn[0], [path[1], path[0]], system.deployer.address, await deadline());
    expect(await system.tok1.balanceOf(system.deployer.address)).to.be.greaterThan(beforeTok1);
  });

  it("executes ETH/token swaps in both directions", async function () {
    const system = await seeded();
    const wbt = await system.wbt.getAddress();
    const tok1 = await system.tok1.getAddress();
    const beforeToken = await system.tok1.balanceOf(system.deployer.address);
    await system.router.swapExactETHForTokens(0, [wbt, tok1], system.deployer.address, await deadline(), { value: ethers.parseEther("1") });
    expect(await system.tok1.balanceOf(system.deployer.address)).to.be.greaterThan(beforeToken);
    await system.tok1.approve(await system.router.getAddress(), ethers.parseEther("1"));
    const beforeNative = await ethers.provider.getBalance(system.deployer.address);
    const tx = await system.router.swapExactTokensForETH(ethers.parseEther("1"), 0, [tok1, wbt], system.deployer.address, await deadline());
    await tx.wait();
    expect(await ethers.provider.getBalance(system.deployer.address)).to.be.greaterThan(beforeNative);
  });
});
