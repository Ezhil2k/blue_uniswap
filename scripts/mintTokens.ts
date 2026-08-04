import { ethers } from "hardhat";
import { address, requiredArgument, reportError } from "../utils/admin";
import { error } from "../utils/logger";

async function main(): Promise<void> {
  requiredArgument("wallet");
  requiredArgument("token");
  requiredArgument("amount");
  address("TOK1");
  address("TOK2");
  throw new Error("TOK1 and TOK2 expose no public mint function; mintTokens cannot mint without modifying protocol contracts");
}

main().catch((cause) => { error(cause instanceof Error ? cause.message : String(cause)); process.exitCode = 1; });

