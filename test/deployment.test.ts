import { expect } from "chai";
import { deploySystem, INITIAL_SUPPLY } from "./helpers";

describe("Deployment", function () {
  it("deploys all required contracts with correct constructor state", async function () {
    const { deployer, tok1, tok2, wbt, factory, router } = await deploySystem();
    expect(await tok1.name()).to.equal("TOK1");
    expect(await tok1.symbol()).to.equal("TOK1");
    expect(await tok1.totalSupply()).to.equal(INITIAL_SUPPLY * 10n ** 18n);
    expect(await tok2.name()).to.equal("TOK2");
    expect(await tok2.symbol()).to.equal("TOK2");
    expect(await wbt.name()).to.equal("Wrapped BT");
    expect(await wbt.symbol()).to.equal("WBT");
    expect(await factory.feeToSetter()).to.equal(deployer.address);
    expect(await router.factory()).to.equal(await factory.getAddress());
    expect(await router.WETH()).to.equal(await wbt.getAddress());
  });
});
