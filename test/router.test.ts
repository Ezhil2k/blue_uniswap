import { expect } from "chai";
import { deploySystem } from "./helpers";

describe("UniswapV2Router02", function () {
  it("stores the factory and WBT constructor addresses", async function () {
    const { factory, router, wbt } = await deploySystem();
    expect(await router.factory()).to.equal(await factory.getAddress());
    expect(await router.WETH()).to.equal(await wbt.getAddress());
  });
});
