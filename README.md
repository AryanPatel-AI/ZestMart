# ZestMart — Full-Stack Quick-Commerce Grocery Delivery Platform

A production-oriented, full-stack quick-commerce grocery delivery platform built with **Next.js (App Router)**, **NestJS**, **PostgreSQL + Prisma**, **Redis + BullMQ**, and **Socket.IO**.

## Architecture

- `apps/web` — Customer storefront, cart drawer, checkout, live order tracking, account portal, `/admin` console, and `/delivery` partner portal.
- `apps/api` — NestJS REST API, Socket.IO real-time gateway, BullMQ notification workers, Prisma ORM, and PostgreSQL transactions.
- `packages/shared` — Shared TypeScript types, Zod validation schemas, order state machine, and currency/distance helpers.

## Local Setup

1. **Start PostgreSQL & Redis** (or use Docker):
   ```sh
   docker compose up -d
   ```
2. **Configure Environment**:
   ```sh
   cp .env.example .env
   ```
3. **Install Dependencies**:
   ```sh
   npm install
   ```
4. **Run Migrations & Development Seed**:
   ```sh
   set -a && source .env && set +a
   cd apps/api && npx prisma migrate dev && npx tsx prisma/seed.ts
   ```
5. **Start Both API & Web**:
   ```sh
   npm run dev
   ```
   - Storefront: `http://localhost:3000`
   - API: `http://localhost:4000`

## Development Test Accounts (Seeded in Dev Mode Only)

- **Admin**: `+919999999999`
- **Delivery Partner**: `+918888888888`
- **Customer**: `+916006892151`
- **Dev OTP**: `123456` (via `DEV_OTP_FIXED_CODE`, automatically disabled when `NODE_ENV=production`)

## Testing

```sh
npm test
npm run build
npm run typecheck --workspace=apps/web
```

See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for production deployment and third-party credential setup.
