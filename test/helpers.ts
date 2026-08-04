import { ethers } from "hardhat";

export const INITIAL_SUPPLY = 1_000_000n;

export async function deadline(): Promise<bigint> {
  const block = await ethers.provider.getBlock("latest");
  return BigInt((block?.timestamp ?? Math.floor(Date.now() / 1000)) + 3_600);
}

export async function deploySystem() {
  const [deployer, user, other] = await ethers.getSigners();
  const tok1 = await (await ethers.getContractFactory("TOK1", deployer)).deploy(INITIAL_SUPPLY);
  const tok2 = await (await ethers.getContractFactory("TOK2", deployer)).deploy(INITIAL_SUPPLY);
  const wbt = await (await ethers.getContractFactory("WBT", deployer)).deploy();
  await Promise.all([tok1.waitForDeployment(), tok2.waitForDeployment(), wbt.waitForDeployment()]);

  const factory = await (await ethers.getContractFactory("UniswapV2Factory", deployer)).deploy(deployer.address);
  await factory.waitForDeployment();
  const router = await (await ethers.getContractFactory("UniswapV2Router02", deployer)).deploy(
    await factory.getAddress(),
    await wbt.getAddress()
  );
  await router.waitForDeployment();

  return { deployer, user, other, tok1, tok2, wbt, factory, router };
}

export async function createPair(system: Awaited<ReturnType<typeof deploySystem>>, tokenA: string, tokenB: string) {
  await system.factory.createPair(tokenA, tokenB);
  return ethers.getContractAt("UniswapV2Pair", await system.factory.getPair(tokenA, tokenB));
}

export async function seedTokenPair(system: Awaited<ReturnType<typeof deploySystem>>) {
  const pair = await createPair(system, await system.tok1.getAddress(), await system.tok2.getAddress());
  await system.tok1.approve(await system.router.getAddress(), ethers.parseEther("1000"));
  await system.tok2.approve(await system.router.getAddress(), ethers.parseEther("1000"));
  await system.router.addLiquidity(
    await system.tok1.getAddress(),
    await system.tok2.getAddress(),
    ethers.parseEther("1000"),
    ethers.parseEther("1000"),
    0,
    0,
    system.deployer.address,
    await deadline()
  );
  return pair;
}

export async function seedWbtPair(system: Awaited<ReturnType<typeof deploySystem>>, token: "tok1" | "tok2" = "tok1") {
  const tokenContract = system[token];
  const pair = await createPair(system, await tokenContract.getAddress(), await system.wbt.getAddress());
  await tokenContract.approve(await system.router.getAddress(), ethers.parseEther("1000"));
  await system.router.addLiquidityETH(
    await tokenContract.getAddress(),
    ethers.parseEther("1000"),
    0,
    0,
    system.deployer.address,
    await deadline(),
    { value: ethers.parseEther("100") }
  );
  return pair;
}
