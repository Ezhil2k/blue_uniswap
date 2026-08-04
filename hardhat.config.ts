import "dotenv/config";
import type { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";

const rpcUrl = process.env.RPC_URL ?? "";
const privateKey = process.env.PRIVATE_KEY ?? "";
const chainId = Number(process.env.CHAIN_ID ?? "0");

const config: HardhatUserConfig = {
  paths: {
    // Compile both manually placed official repositories from one source tree.
    sources: "./vendor"
  },
  solidity: {
    compilers: [
      { version: "0.5.16", settings: { optimizer: { enabled: true, runs: 200 } } },
      { version: "0.6.6", settings: { optimizer: { enabled: true, runs: 200 } } },

    ]
  },
  networks: {
    custom: {
      url: rpcUrl,
      chainId,
      accounts: privateKey ? [privateKey] : []
    }
  }
};

export default config;







