import { writeFileSync } from "fs";
import { argument, deployment, pairDeployments, reportError } from "../utils/admin";
import { section, success } from "../utils/logger";

function records(): Record<string, string> {
  const result: Record<string, string> = {};
  for (const name of ["Router", "Factory", "WBT", "TOK1", "TOK2"]) result[name] = deployment(name).address;
  for (const [name, record] of Object.entries(pairDeployments())) result[name.replace("Pair_", "")] = record.address;
  return result;
}

async function main(): Promise<void> {
  const format = argument("format", "json");
  const output = argument("out", `deployments/addresses.${format === "markdown" ? "md" : format}`) as string;
  const values = records();
  let content: string;
  if (format === "csv") content = `name,address\n${Object.entries(values).map(([name, value]) => `${name},${value}`).join("\n")}\n`;
  else if (format === "markdown") content = `| Name | Address |\n|---|---|\n${Object.entries(values).map(([name, value]) => `| ${name} | ${value} |`).join("\n")}\n`;
  else if (format === "json") content = `${JSON.stringify(values, null, 2)}\n`;
  else throw new Error("--format must be json, markdown, or csv");
  section("Export Addresses");
  writeFileSync(output, content, "utf8");
  success(`Wrote ${output}`);
}

main().catch((cause) => { reportError(cause); process.exitCode = 1; });

