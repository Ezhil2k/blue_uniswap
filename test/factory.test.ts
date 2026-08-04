import { expect } from "chai";
import { deploySystem } from "./helpers";

describe("UniswapV2Factory", function () {
  it("creates and indexes a pair", async function () {
    const system = await deploySystem();
    await system.factory.createPair(await system.tok1.getAddress(), await system.tok2.getAddress());
    const pair = await system.factory.getPair(await system.tok1.getAddress(), await system.tok2.getAddress());
    expect(pair).to.not.equal("0x0000000000000000000000000000000000000000");
    expect(await system.factory.allPairs(0)).to.equal(pair);
    expect(await system.factory.allPairsLength()).to.equal(1n);
  });

  it("rejects duplicate pairs", async function () {
    const system = await deploySystem();
    await system.factory.createPair(await system.tok1.getAddress(), await system.tok2.getAddress());
    await expect(system.factory.createPair(await system.tok2.getAddress(), await system.tok1.getAddress()))
      .to.be.revertedWith("UniswapV2: PAIR_EXISTS");
  });
});
