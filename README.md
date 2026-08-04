# blue_uniswap

`blue_uniswap` is a TypeScript Hardhat project prepared for deploying Uniswap V2 to a custom EVM blockchain. This phase only configures the development environment; Uniswap contracts and deployment logic will be added later.

## Folder structure

- `contracts/` — Solidity contracts (currently empty)
- `scripts/` — Hardhat scripts (currently empty)
- `test/` — tests
- `deployments/` — deployment artifacts and addresses
- `config/` — project configuration helpers
- `utils/` — reusable TypeScript utilities
- `hardhat.config.ts` — Hardhat and network configuration

## Installation

```bash
npm install
```

## Environment setup

Copy `.env.example` to `.env` and fill in the custom chain values:

```bash
RPC_URL=https://your-rpc-endpoint
PRIVATE_KEY=your-deployer-private-key
CHAIN_ID=your-chain-id
```

Never commit `.env` or expose the private key. The `custom` network reads these values from the environment.

## Compile

```bash
npm run compile
```

The project is configured for Solidity `0.5.16`, `0.6.6`, and `0.8.28`, with the optimizer enabled for each compiler.
