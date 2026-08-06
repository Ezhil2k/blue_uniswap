# blue_uniswap

`blue_uniswap` is a TypeScript + Hardhat deployment and testing toolkit for running a Uniswap V2-style DEX on the Blue custom EVM chain. It deploys two example ERC-20 tokens, a native-token wrapper, the Uniswap V2 core contracts, and the Router02 periphery. It also creates pools, seeds liquidity, runs swaps, prints on-chain state, and verifies that the deployed contracts are wired together correctly.

There is currently no web UI or wallet-connect frontend in this repository. The wallet is the Hardhat signer loaded from `.env`; the CLI scripts use that signer to send transactions.

## Quick facts

| Item | Value |
|---|---|
| Project type | Hardhat TypeScript CLI / Solidity contracts |
| Target network | Blue custom EVM chain |
| RPC | `http://140.245.194.155:8545` (configured locally in `.env`) |
| Chain ID | `3768` |
| Native gas token | BT |
| Wrapped native token | WBT (`Wrapped BT`) |
| Solidity | 0.5.16 and 0.6.6 compilers; optimizer enabled |
| Default deployment mode | `reuse` |
| Default confirmations | `1` |
| Main package | Uniswap V2 core/periphery source vendored under `vendor/` |

The addresses below are the deployment snapshot recorded in `deployments/custom.json` on 2026-08-04. Re-check that file after redeploying; addresses on a new chain or after `DEPLOYMENT_MODE=redeploy` will be different.

## Deployed contracts

| Name | Address | Purpose |
|---|---|---|
| TOK1 | `0x2E0a7B724E25B3e9Ec994aC549f815706D1296Cc` | OpenZeppelin ERC-20, symbol TOK1 |
| TOK2 | `0x79701A275e9e333bBe9BE2F35762B0cbc5FC779a` | OpenZeppelin ERC-20, symbol TOK2 |
| WBT | `0xdcDcFaf81f2d34d66d3DF5e5D5F665cFAa9e214E` | Wrapped BT, 1:1 with native BT |
| Factory | `0xe68fE6385d883a22aD29E2faF09D0bA4599A2cC0` | Creates and indexes Uniswap V2 pairs |
| Router | `0x83c57fEbA778e6dACDc72bcC665f0b730f92e0a8` | Adds/removes liquidity and executes swaps |

Pools created by this deployment:

| Pool | Pair / LP-token address | Seeded reserves |
|---|---|---|
| TOK1/WBT | `0x1dC36E6B5a238dEFEb2a511442D7E256C0625e17` | 1,000 TOK1 + 20 WBT |
| TOK2/WBT | `0x6d6260174E30A8d23622eA515ac872B3E70F9Ca9` | 1,000 TOK2 + 20 WBT |
| TOK1/TOK2 | `0x8b799476Afb96d4cC60894020aFBb436e8cD73eC` | 1,000 TOK1 + 1,000 TOK2 |

The deployed initial supply is 1,000,000 units of each token, with 18 decimals. The constructor mints the entire supply to the deployer wallet.

## Wallet used

The deployer wallet is the first Hardhat signer derived from `PRIVATE_KEY` in `.env`:

`0x45550a964135B427a35D32799c37D630f8386701`

This same address is the original recipient of all TOK1 and TOK2 supply, the `feeToSetter` configured in the Factory, and the account used by deployment, liquidity, swap, verification, and state scripts unless a script explicitly accepts `--wallet` for read-only display/faucet operations.

Never commit or print `PRIVATE_KEY`. Keep `.env` local and use `.env.example` as the shape of the required configuration.

## Contract architecture and flow

```text
native BT --deposit()/withdraw()--> WBT --approval--> Router02 --> Pair contracts
TOK1 -----------------------------------approval------^             |
TOK2 -----------------------------------approval------^             +-- reserves + LP ERC-20
                                                                  Factory indexes pairs
```

Project-owned contracts:

- `contracts/TOK1.sol` and `contracts/TOK2.sol`: OpenZeppelin 3.4.2 ERC-20s. They have no public mint function; supply is minted once in the constructor.
- `contracts/WBT.sol`: minimal WETH-compatible wrapper for BT. Native BT sent to the contract or passed to `deposit()` credits WBT 1:1. `withdraw()` burns WBT and sends native BT back. It implements `approve`, `transfer`, and `transferFrom` for Uniswap.

Vendored Uniswap contracts:

- `vendor/v2-core/contracts/UniswapV2Factory.sol`: creates pairs with CREATE2 and stores the pair registry; its `feeToSetter` is the deployer wallet.
- `vendor/v2-core/contracts/UniswapV2Pair.sol`: pool and LP-token contract; holds reserves, mints/burns LP tokens, and performs constant-product swaps.
- `vendor/v2-periphery/contracts/UniswapV2Router02.sol`: user-facing entry point for token/token and token/native liquidity and swaps.
- `vendor/v2-periphery/contracts/libraries/UniswapV2Library.sol`: pair lookup, reserve ordering, and amount calculations. `debugPairFor.ts` checks its INIT_CODE_PAIR_HASH against Factory-created addresses.

Hardhat compiles both `contracts/**/*.sol` and `vendor/**/*.sol`; the custom source-discovery subtask in `hardhat.config.ts` is important because `paths.sources` points at `vendor`.

## End-to-end lifecycle

1. Configure `RPC_URL`, `CHAIN_ID`, and `PRIVATE_KEY` in `.env`.
2. Run `npm run compile` to generate artifacts for TOK1, TOK2, WBT, Factory, Pair, and Router02.
3. Run `npm run deploy`. The order is TOK1, TOK2, WBT, Factory(deployer as fee setter), Router02(Factory + WBT). Default `DEPLOYMENT_MODE=reuse` reuses addresses from `deployments/custom.json`; `redeploy` creates a fresh set.
4. Run `npm run dex -- verify` to check bytecode, Router → Factory, Router → WBT, Factory → fee setter, token metadata/supply, and a real WBT deposit/withdraw round trip.
5. Run `npm run dex -- create-pairs` to create TOK1/WBT, TOK2/WBT, and TOK1/TOK2 pairs.
6. Run `npm run dex -- seed`. Token inputs are approved to Router, then Router adds liquidity. Native BT follows `addLiquidityETH`, wrapping BT to WBT internally.
7. Run `npm run dex -- swap-tests`. Token-input swaps require Router allowance. Router transfers input to Pair; Pair updates reserves and sends output; Router unwraps WBT when the requested output is native BT.
8. Inspect with `state`, `balances`, `pairs`, `reserves`, or `export`.

## Installation and commands

```bash
npm install
npm run compile
npm test
npm run deploy
npm run dex -- verify
npm run dex -- create-pairs
npm run dex -- seed
npm run dex -- swap-tests
npm run dex -- state
npm run dex -- balances --wallet 0x...
npm run dex -- pairs
npm run dex -- reserves
npm run dex -- export
```

The CLI also exposes `reset-liquidity`, `faucet`, `mint`, and `test`. `mint` intentionally fails because TOK1/TOK2 expose no mint function. Live seeding, swaps, and reset operations send transactions.

Useful diagnostics include `debugPairFor.ts`, `debugPairCreation.ts`, `debugPairMint.ts`, `debugTransferHelper.ts`, `debugAddLiquidity.ts`, and `showState.ts`.

## Environment variables

Required:

```dotenv
RPC_URL=https://your-rpc-endpoint
PRIVATE_KEY=your-deployer-private-key
CHAIN_ID=your-chain-id
```

Common optional values:

```dotenv
NETWORK_NAME=custom
DEPLOYMENT_MODE=reuse
DEPLOYMENT_CONFIRMATIONS=1
TOK1_INITIAL_SUPPLY=1000000
TOK2_INITIAL_SUPPLY=1000000
LIQUIDITY_DEADLINE_SECONDS=1200
SWAP_ETH_AMOUNT=0.000001
SWAP_TOKEN_AMOUNT=0.000001
SWAP_SLIPPAGE_BPS=100
SWAP_DEADLINE_SECONDS=600
```

Per-pool liquidity overrides use the `LIQUIDITY_TOK1_WBT_*`, `LIQUIDITY_TOK2_WBT_*`, and `LIQUIDITY_TOK1_TOK2_*` prefixes. See `config/network.ts`, `config/liquidity.ts`, and `config/swaps.ts` for all names and defaults.

## Testing

Local tests deploy an isolated system and cover deployment relationships, Factory pair creation and duplicate rejection, WBT wrapping/transfers, token/token and token/native liquidity, liquidity removal, and exact-input/exact-output swaps.

```bash
npm test
npx hardhat test
npm run dex -- verify --network custom
npm run dex -- swap-tests --network custom
```

## Important operational notes

- `.env` contains the signing key and must never be committed.
- `deployments/custom.json` is the source of truth for addresses used by scripts. Check it after every redeploy.
- Configuration amounts are human units and are converted using 18 decimals; on-chain values are integer base units.
- Pair `token0`/`token1` is address-sorted, so reserve index 0 is not necessarily the token named first in a command.
- Native BT routes use WBT internally; token/BT is token/WBT at the Pair and is unwrapped at Router02.
- There is no unrestricted token faucet or mint path in TOK1/TOK2.
- Confirm RPC, signer, amounts, deadlines, and deployment mode before running transaction-sending commands.

## Repository layout

```text
contracts/       TOK1, TOK2, WBT
vendor/          Vendored Uniswap V2 core and periphery
config/          Network, liquidity, swap, and defaults
scripts/         Deployment, pool, swap, state, export, diagnostics
test/            Local Hardhat integration tests
deployments/     Per-network addresses and state snapshots
utils/           Stores, validation, formatting, logging, admin helpers
artifacts/       Generated Hardhat artifacts
cache/           Generated compiler cache
typechain-types/ Generated TypeScript contract types
```

## Reconstructing the project later

Start with `deployments/custom.json`, then run `npm run dex -- state`, `balances`, `pairs`, and `reserves` against the intended network. If wiring is uncertain, run `verify`, then use the `debug*` scripts. Read `config/network.ts`, `config/liquidity.ts`, and `config/swaps.ts` to see which environment overrides were active.
