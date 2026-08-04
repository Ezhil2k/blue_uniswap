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

async function main(): Promise<void> {
  validateNetwork(networkConfig);
  const [signer] = await ethers.getSigners();
  const factoryAddress = deployment("Factory");
  const tokenA = deployment("TOK1");
  const tokenB = deployment("TOK2");
  const [token0, token1] = tokenA.toLowerCase() < tokenB.toLowerCase() ? [tokenA, tokenB] : [tokenB, tokenA];
  const factory: any = await ethers.getContractAt("UniswapV2Factory", factoryAddress, signer);
  const filter = factory.filters.PairCreated(token0, token1);
  const events = await factory.queryFilter(filter, 0, "latest");
  if (events.length === 0) throw new Error("No PairCreated event found for TOK1/TOK2");

  const event: any = events[events.length - 1];
  const pairAddress = event.args?.pair ?? event.args?.[2];
  const eventToken0 = event.args?.token0 ?? event.args?.[0] ?? token0;
  const eventToken1 = event.args?.token1 ?? event.args?.[1] ?? token1;
  const request = {
    jsonrpc: "2.0",
    id: 1,
    method: "debug_traceTransaction",
    params: [event.transactionHash, {}]
  };

  section("TOK1/TOK2 Pair Creation Diagnostics");
  console.log("Transaction hash:", event.transactionHash);
  console.log("Block number:", event.blockNumber);
  console.log("Pair address:", pairAddress);
  console.log("token0:", eventToken0);
  console.log("token1:", eventToken1);
  console.log("debug_traceTransaction request:");
  console.log(JSON.stringify(request, null, 2));
  success("PairCreated diagnostics completed");
}

main().catch((cause) => {
  error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
});

