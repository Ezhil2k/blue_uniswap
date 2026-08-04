import { mkdirSync, readFileSync, renameSync, writeFileSync } from "fs";
import { dirname, resolve } from "path";

import { validateAddress, validateDeployment } from "./validators";

export interface DeploymentRecord {
  address: string;
  txHash?: string;
  blockNumber?: number;
  deployedAt?: string;
  constructorArgs?: readonly unknown[];
}

export type DeploymentMap = Record<string, DeploymentRecord>;

export class DeploymentStore {
  public readonly filePath: string;

  public constructor(filePath = resolve(process.cwd(), "deployments/custom.json")) {
    this.filePath = filePath;
  }

  public loadAll(): DeploymentMap {
    try {
      const raw = readFileSync(this.filePath, "utf8");
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("deployment store must contain a JSON object");
      }
      const deployments = parsed as DeploymentMap;
      for (const [name, deployment] of Object.entries(deployments)) {
        validateDeployment(deployment, name);
      }
      return deployments;
    } catch (cause) {
      const error = cause as NodeJS.ErrnoException;
      if (error.code === "ENOENT") return {};
      throw new Error(`Unable to read deployment store ${this.filePath}: ${String(cause)}`);
    }
  }

  public load(name: string): DeploymentRecord | undefined {
    return this.loadAll()[name];
  }

  public has(name: string): boolean {
    return this.load(name) !== undefined;
  }

  public save(name: string, deployment: DeploymentRecord): void {
    const deployments = this.loadAll();
    if (deployments[name]) throw new Error(`Deployment already exists: ${name}`);
    validateDeployment(deployment, name);
    deployments[name] = deployment;
    this.write(deployments);
  }

  public update(name: string, deployment: DeploymentRecord): void {
    const deployments = this.loadAll();
    if (!deployments[name]) throw new Error(`Deployment does not exist: ${name}`);
    validateDeployment(deployment, name);
    deployments[name] = deployment;
    this.write(deployments);
  }

  private write(deployments: DeploymentMap): void {
    mkdirSync(dirname(this.filePath), { recursive: true });
    const temporaryPath = `${this.filePath}.tmp`;
    writeFileSync(temporaryPath, `${JSON.stringify(deployments, (_key, value) => typeof value === "bigint" ? value.toString() : value, 2)}\n`, "utf8");
    renameSync(temporaryPath, this.filePath);
  }
}

export const deploymentStore = new DeploymentStore();


