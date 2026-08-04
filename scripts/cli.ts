import { spawnSync } from "child_process";
import { basename, resolve } from "path";

import { error, info, section, success } from "../utils/logger";

const COMMANDS: Record<string, string> = {
  deploy: "scripts/deploy.ts",
  verify: "scripts/verify.ts",
  "create-pairs": "scripts/createPairs.ts",
  seed: "scripts/seedLiquidity.ts",
  "swap-tests": "scripts/testSwaps.ts",
  state: "scripts/showState.ts",
  balances: "scripts/showBalances.ts",
  pairs: "scripts/showPairs.ts",
  reserves: "scripts/showReserves.ts",
  mint: "scripts/mintTokens.ts",
  faucet: "scripts/faucet.ts",
  export: "scripts/exportAddresses.ts",
  "reset-liquidity": "scripts/resetLiquidity.ts",
  test: "test"
};

function help(): void {
  console.log(`DEX Deployment Toolkit

Commands

  deploy             verify             create-pairs
  seed               swap-tests        state
  balances           pairs              reserves
  mint               faucet             export
  reset-liquidity    test

Options

  --network <name>   Hardhat network, for example custom
  --wallet <address> Wallet for balances, minting, or faucet operations
  --token <name>     Token for minting or faucet operations
  --amount <value>   Token or native amount
  --output <path>    Export destination
  --help             Show this help
`);
}

function takeOption(args: string[], name: string): string | undefined {
  const index = args.indexOf(`--${name}`);
  if (index < 0) return undefined;
  const value = args[index + 1];
  if (!value || value.startsWith("--")) throw new Error(`Missing value for --${name}`);
  args.splice(index, 2);
  return value;
}

function parse(argv: string[]): { command: string; forwarded: string[]; network?: string } {
  const args = [...argv];
  if (args.includes("--help") || args.length === 0) {
    help();
    process.exit(0);
  }
  const command = args.shift() as string;
  const network = takeOption(args, "network");
  const output = takeOption(args, "output");
  if (!COMMANDS[command]) throw new Error(`Unknown command: ${command}`);
  if (output) args.push("--out", output);
  return { command, forwarded: args, network };
}

function run(command: string, script: string, forwarded: string[], network?: string): number {
  const hardhatCli = require.resolve("hardhat/internal/cli/cli");
  const args = script === "test"
    ? [hardhatCli, "test", ...forwarded]
    : [hardhatCli, "run", resolve(script), ...(network ? ["--network", network] : []), "--", ...forwarded];
  const result = spawnSync(process.execPath, args, { stdio: "inherit", env: process.env });
  if (result.error) throw result.error;
  return result.status ?? 1;
}

function main(): void {
  const started = Date.now();
  const parsed = parse(process.argv.slice(2));
  section(`DEX ${parsed.command}`);
  info(`Command: ${parsed.command}`);
  if (parsed.network) info(`Network: ${parsed.network}`);
  const code = run(parsed.command, COMMANDS[parsed.command], parsed.forwarded, parsed.network);
  info(`Execution time: ${Date.now() - started} ms`);
  if (code !== 0) {
    error(`${basename(COMMANDS[parsed.command])} failed with exit code ${code}`);
    process.exitCode = code;
    return;
  }
  success(`${parsed.command} completed successfully`);
}

try {
  main();
} catch (cause) {
  error(cause instanceof Error ? cause.message : String(cause));
  process.exitCode = 1;
}

