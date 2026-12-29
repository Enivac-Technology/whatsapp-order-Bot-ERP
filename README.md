# Enivac Bot ERP — Custom ERP + WhatsApp Order Bot

Full-stack **Order-to-Cash ERP** built with **Next.js (App Router, TypeScript, Tailwind CSS)**, **Drizzle ORM**, and **PostgreSQL (Supabase / Neon / Local)**, featuring an official **Meta WhatsApp Cloud API** order bot and a built-in **Interactive WhatsApp Simulator**.

## Features

- **ERP Dashboard (`/`)**: Live revenue, active orders, WhatsApp orders, unpaid invoice totals, and low-stock alerts.
- **Products & Inventory (`/products`)**: Manage SKUs, pricing, low-stock thresholds, active visibility, and quick stock adjustments (`-1`, `+1`, `+10`).
- **Orders (`/orders`)**: Manage WhatsApp and manual orders, create manual orders, and advance statuses (`PENDING` -> `CONFIRMED` -> `PROCESSING` -> `SHIPPED` -> `DELIVERED` or `CANCELLED` with automatic stock restock & invoice voiding). Status updates automatically notify the customer on WhatsApp.
- **Customers (`/customers`)**: Auto-registered from incoming WhatsApp chats or added manually, with order counts and lifetime spend.
- **Invoices (`/invoices`)**: Auto-generated per order with one-click **Mark Paid** (sends WhatsApp payment receipt) and printable invoice view.
- **WhatsApp Order Bot (`/whatsapp` & `/api/whatsapp/webhook`)**:
  - Stateful conversational ordering: `hi`, `catalog`, `add <SKU> <qty>`, `cart`, `checkout`, `confirm`, `orders`, `status <ORD-XXXX>`.
  - Built-in interactive phone simulator for instant local testing.
  - Production-ready Meta WhatsApp Cloud API webhook (`GET` verification + `POST` inbound messages with optional `X-Hub-Signature-256` verification + outbound interactive quick-reply buttons).

## Setup with Supabase PostgreSQL

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. In your **Supabase Dashboard** -> **Project** -> **Connect** -> **ORMs / Transaction or Session Pooler**, copy the PostgreSQL URI and set `DATABASE_URL` in `.env`:
   ```env
   DATABASE_URL="postgresql://postgres.[PROJECT-REF]:[YOUR-PASSWORD]@aws-0-[REGION].pooler.supabase.com:6543/postgres"
   ```
3. Push the Drizzle schema to Supabase and seed sample data:
   ```bash
   pnpm db:push
   pnpm db:seed
   ```
4. Start the development server:
   ```bash
   pnpm dev
   ```
5. Open `http://localhost:3000` and try the live **WhatsApp Bot** simulator at `http://localhost:3000/whatsapp`.

## Connecting Official Meta WhatsApp Cloud API

1. In `.env`, set `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_VERIFY_TOKEN`, and optionally `WHATSAPP_APP_SECRET`.
2. Deploy or tunnel your app (`ngrok http 3000`) and configure Meta Developers -> WhatsApp -> Configuration:
   - **Callback URL**: `https://<your-domain>/api/whatsapp/webhook`
   - **Verify Token**: matches `WHATSAPP_VERIFY_TOKEN`
   - Subscribe to the **`messages`** webhook field.

## CI/CD Pipeline (GitHub Actions + Supabase + Vercel)

This repo includes `.github/workflows/ci-cd.yml` with three automated stages:

1. **CI (`ci`)** — Runs on every PR and push to `main`: installs dependencies, runs `tsc --noEmit`, and verifies `next build`.
2. **Supabase Schema Sync (`migrate-supabase`)** — Runs on push to `main`: automatically pushes Drizzle schema changes to Supabase PostgreSQL via `pnpm db:push --force`.
3. **Vercel Production Deploy (`deploy-vercel`)** — Runs on push to `main` after CI + Supabase migration succeed.

Add these Repository Secrets in **GitHub -> Settings -> Secrets and variables -> Actions**:

- `DATABASE_URL` — Your Supabase PostgreSQL Pooler URI
- `VERCEL_TOKEN` — Create in Vercel -> Account Settings -> Tokens
- `VERCEL_ORG_ID` — Found in Vercel Team/Account Settings (or `.vercel/project.json` after `vercel link`)
- `VERCEL_PROJECT_ID` — Found in Vercel Project -> Settings -> General

