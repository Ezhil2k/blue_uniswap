import { readFileSync } from "fs";
import { resolve } from "path";
import { ethers } from "hardhat";

import networkConfig from "../config/network";
import { deploymentStore } from "../utils/deploymentStore";
import { error, section, success } from "../utils/logger";
import { validateAddress, validateDeployment, validateNetwork } from "../utils/validators";

function deployment(name: string): string {
  const record = deploymentStore.load(name);
  if (!record) throw new Error(`Missing deployment: ${name}`);
  validateDeployment(record, name);
  return validateAddress(record.address, name);
}

function libraryInitCodeHash(): string {
  const sourcePath = resolve("vendor/v2-periphery/contracts/libraries/UniswapV2Library.sol");
  const source = readFileSync(sourcePath, "utf8");
  const match = source.match(/hex'([0-9a-fA-F]{64})'/);
  if (!match) throw new Error(`INIT_CODE_PAIR_HASH was not found in ${sourcePath}`);
  return `0x${match[1]}`;
}

function pairCreationCodeHash(): string {
  const artifactPath = resolve("artifacts/vendor/v2-core/contracts/UniswapV2Pair.sol/UniswapV2Pair.json");
  const artifact = JSON.parse(readFileSync(artifactPath, "utf8")) as { bytecode?: string };
  if (!artifact.bytecode || artifact.bytecode === "0x") throw new Error(`Pair creation bytecode missing in ${artifactPath}`);
  return ethers.keccak256(artifact.bytecode);
}

async function main(): Promise<void> {
  validateNetwork(networkConfig);
  const [signer] = await ethers.getSigners();
  const factoryAddress = deployment("Factory");
  const tokenA = deployment("TOK1");
  const tokenB = deployment("TOK2");
  const factory: any = await ethers.getContractAt("UniswapV2Factory", factoryAddress, signer);
  const factoryPair = await factory.getPair(tokenA, tokenB);
  const [token0, token1] = tokenA.toLowerCase() < tokenB.toLowerCase() ? [tokenA, tokenB] : [tokenB, tokenA];
  const salt = ethers.keccak256(ethers.AbiCoder.defaultAbiCoder().encode(["address", "address"], [token0, token1]));
  const initCodeHash = libraryInitCodeHash();
  const libraryPair = ethers.getCreate2Address(factoryAddress, salt, initCodeHash);

  section("UniswapV2Library.pairFor Diagnostics");
  console.log("Factory.getPair():", factoryPair);
  console.log("UniswapV2Library.pairFor():", libraryPair);
  console.log("INIT_CODE_PAIR_HASH used by library:", initCodeHash);
  console.log("Pair creation code hash from artifact:", pairCreationCodeHash());
  console.log("Identical:", factoryPair.toLowerCase() === libraryPair.toLowerCase());

  if (factoryPair.toLowerCase() !== libraryPair.toLowerCase()) {
    console.error("Pair address mismatch");
    console.error("  Factory.getPair:", factoryPair);
    console.error("  Library.pairFor:", libraryPair);
    process.exitCode = 1;
    return;
  }
  success("Factory.getPair() matches UniswapV2Library.pairFor()");
}

main().catch((cause) => {
  error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
});

