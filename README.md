# USDC Bridge — Sepolia → Arbitrum Sepolia

This project implements a simple USDC bridge using **Stargate V2**, built as a **pnpm monorepo** with a **Next.js frontend** and a **NestJS backend** for transaction logging.

---

## Tech Stack

### Frontend
- Next.js (App Router)
- Wagmi + Viem
- MetaMask
- Stargate V2

### Backend
- NestJS
- Prisma
- SQLite (local development)

---

## Features

- Connect wallet (MetaMask)
- View USDC balance
- Mint mock USDC via faucet (Sepolia)
- Approve USDC spending cap
- Bridge USDC from Sepolia to Arbitrum Sepolia
- View recent bridge transactions logged via backend API

---

## Prerequisites

- Node.js 18 or higher  
- pnpm  
- MetaMask browser wallet  
- Sepolia ETH for gas fees  

---

## Setup & Run (Monorepo)

All commands are run from the **repository root**.

### 1. Install dependencies

`pnpm install`

---

### 2. Run database migrations

`pnpm -C backend prisma migrate deploy`

---

### 3. Start the application

`pnpm start:dev`

This command starts **both services concurrently**:

- Frontend: http://localhost:3000  
- Backend API: http://localhost:3001  

---

## Optional: Run Services Independently

`pnpm -C backend start:dev`  
`pnpm -C frontend dev`

---

## Notes & Assumptions

- The project uses a **mock USDC faucet contract on Sepolia** for testing.
- The local SQLite database file (`backend/prisma/dev.db`) is intentionally excluded from version control.
- Environment variables are not committed and must be provided locally.
- Only **Sepolia → Arbitrum Sepolia** bridging is implemented.
- Reverse bridging was considered but intentionally left out of scope to keep the case study focused.

---

## Future Improvements

- Bidirectional bridging  
- Production-ready database (PostgreSQL)  
- Faucet rate limiting  
- Enhanced UX around fee estimation and transaction states
