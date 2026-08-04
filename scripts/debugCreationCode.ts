import { ethers, artifacts } from "hardhat";

import { error, section, success } from "../utils/logger";

function byteLength(bytecode: string): number {
  return Math.max(0, (bytecode.length - 2) / 2);
}

async function main(): Promise<void> {
  const pairFactory = await ethers.getContractFactory("UniswapV2Pair");
  const pairArtifact = await artifacts.readArtifact("UniswapV2Pair");
  const factoryArtifact = await artifacts.readArtifact("UniswapV2Factory");

  const compiledFactoryBytecode = pairFactory.bytecode;
  const artifactBytecode = pairArtifact.bytecode;
  const compiledFactoryHash = ethers.keccak256(compiledFactoryBytecode);
  const artifactHash = ethers.keccak256(artifactBytecode);

  section("UniswapV2Pair Creation Code Diagnostics");
  console.log("Pair artifact source:", pairArtifact.sourceName);
  console.log("Factory artifact source:", factoryArtifact.sourceName);
  console.log("keccak256(type(UniswapV2Pair).creationCode):", compiledFactoryHash);
  console.log("keccak256(artifact.bytecode):", artifactHash);
  console.log("creationCode byte length:", byteLength(compiledFactoryBytecode));
  console.log("artifact byte length:", byteLength(artifactBytecode));
  console.log("Hashes identical:", compiledFactoryHash.toLowerCase() === artifactHash.toLowerCase());
  console.log(
    "Note: this compares the standalone compiled Pair artifact. " +
    "The Factory embeds type(UniswapV2Pair).creationCode when the Factory itself is compiled."
  );
  success("Creation-code diagnostics completed");
}

main().catch((cause) => {
  error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
});

