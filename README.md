USDC Bridge — Sepolia → Arbitrum Sepolia

This project implements a simple USDC bridge using Stargate V2 with a Next.js frontend and a NestJS backend for transaction logging.

TECH STACK

Frontend

Next.js (App Router)

Wagmi + Viem

MetaMask

Stargate V2

Backend

NestJS

Prisma

SQLite (local development)

FEATURES

Connect wallet (MetaMask)

View USDC balance

Mint mock USDC via faucet (Sepolia)

Approve USDC spending cap

Bridge USDC from Sepolia to Arbitrum Sepolia

View recent bridge transactions logged via backend API

PREREQUISITES

Node.js 18 or higher

pnpm

MetaMask browser wallet

Sepolia ETH for gas fees

SETUP AND RUN

Backend

Install dependencies
pnpm -C backend install

Run database migrations
pnpm -C backend prisma migrate deploy

Start the backend server
pnpm -C backend start:dev

Backend runs at:
http://localhost:3001

Frontend

Install dependencies
pnpm -C frontend install

Start the frontend development server
pnpm -C frontend dev

Frontend runs at:
http://localhost:3000

NOTES AND ASSUMPTIONS

The project uses a mock USDC faucet contract on Sepolia for testing.

The local SQLite database file (dev.db) is intentionally excluded from version control.

Environment variables are not committed and must be provided locally.

Only Sepolia → Arbitrum Sepolia bridging is implemented.

Reverse bridging was considered but intentionally left out of scope to keep the case study focused.

FUTURE IMPROVEMENTS

Bidirectional bridging

Production-ready database (PostgreSQL)

Faucet rate limiting

Enhanced UX around fee estimation and transaction states