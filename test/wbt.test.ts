import { expect } from "chai";
import { ethers } from "hardhat";
import { deploySystem } from "./helpers";

describe("WBT", function () {
  it("supports deposit and withdraw", async function () {
    const { wbt, deployer } = await deploySystem();
    await wbt.deposit({ value: ethers.parseEther("1") });
    expect(await wbt.balanceOf(deployer.address)).to.equal(ethers.parseEther("1"));
    await wbt.withdraw(ethers.parseEther("1"));
    expect(await wbt.balanceOf(deployer.address)).to.equal(0n);
  });

  it("supports transfer, approve, and transferFrom", async function () {
    const { wbt, deployer, user } = await deploySystem();
    await wbt.deposit({ value: ethers.parseEther("3") });
    await wbt.transfer(user.address, ethers.parseEther("1"));
    expect(await wbt.balanceOf(user.address)).to.equal(ethers.parseEther("1"));
    await wbt.approve(user.address, ethers.parseEther("1"));
    await wbt.connect(user).transferFrom(deployer.address, user.address, ethers.parseEther("1"));
    expect(await wbt.balanceOf(deployer.address)).to.equal(ethers.parseEther("1"));
    expect(await wbt.balanceOf(user.address)).to.equal(ethers.parseEther("2"));
  });
});
