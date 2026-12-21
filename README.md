# Shared Table Ledger — Modern Mess Management System

[![Frontend: React](https://img.shields.io/badge/Frontend-React%2018%20%7C%20TypeScript-blue.svg)](https://react.dev)
[![Backend: TypeScript](https://img.shields.io/badge/Backend-TypeScript%20%7C%20Nitro-3178C6.svg)](https://nitro.build)
[![Deployment: Vercel](https://img.shields.io/badge/Deploy-Vercel-000000.svg)](https://vercel.com)
[![Database: PostgreSQL](https://img.shields.io/badge/Database-PostgreSQL%2014+-336791.svg)](https://www.postgresql.org)

> A transparent mess accounting and hostel management system featuring a **React + TypeScript offline-first PWA frontend** powered by a **unified full-stack TypeScript REST backend** built into TanStack Start + Nitro for zero-config deployment on **Vercel** with optional **PostgreSQL** persistence.

---

## 1. Project Overview

In student dormitories, bachelor messes, and shared flats, tracking shared meal consumption, daily food bazaar expenditures, and monthly utility bills on paper ledgers often leads to calculation discrepancies, lost receipts, and friction.

**Shared Table Ledger** digitizes and automates this entire lifecycle:
- **Transparent Daily Accounting:** Automated calculation of weighted meal rates, individual shares, deposits, and real-time net balances.
- **Unified Full-Stack TypeScript Architecture:** Frontend and `/api/*` REST backend deploy together as a single Vercel / Node.js application without separate hosting providers.
- **Offline-First PWA:** View cached mess workspaces, add/edit/delete records offline via IndexedDB, and automatically sync pending changes when connectivity returns.
- **Role-Based Security:** Scrypt password hashing, HMAC-SHA256 JWT + revocable sessions, 6-digit member invite codes, and CSV formula-injection defense.

---

## 2. System Architecture

```mermaid
flowchart LR
    subgraph Client["React + PWA Client"]
        UI["React 18 + TypeScript UI"]
        TQ["TanStack Query (Month Cache)"]
        Offline["IndexedDB Queue & LocalStore"]
        APIClient["src/lib/api-client.ts"]
    end

    subgraph Backend["TypeScript / Nitro API (/api/*)"]
        Router["src/server/api-router.ts"]
        Auth["Auth & CORS Validation"]
        Engine["Accounting & Validation"]
        DBMgr["src/server/db.ts"]
    end

    subgraph DB["Persistence"]
        Postgres[(PostgreSQL via DATABASE_URL)]
        JsonStore[("Local / Serverless JSON Store")]
    end

    UI --> TQ --> APIClient
    TQ -.-> Offline
    APIClient -- "Same-Origin REST / JSON" --> Router
    Router --> Auth --> Engine --> DBMgr
    DBMgr --> Postgres
    DBMgr -.-> JsonStore
```

---

## 3. Key Features

1. **Dashboard & Notice Board:** Live cards showing meal rate, total meals, deposits collected, household bills, daily spending chart, and private/broadcast notices.
2. **Member Management:** Add/verify/reject/remove housemates, track active status, and share 6-digit invite links.
3. **Daily Meal Tracking:** Record breakfast, lunch, and dinner counts per member with instant ledger recalculation.
4. **Expense Categorization:** Separate food/bazar expenses (driving the meal rate) from shared household bills.
5. **Deposits & Payments:** Track advance payments and deposits by payment method and reference.
6. **Monthly Accounts & Statements:** Per-member cost breakdowns and RFC-4180 CSV export with formula-injection protection.
7. **Offline Mode & Auto-Sync:** Service Worker shell caching + IndexedDB workspace cache and operation queue with background sync.

---

## 4. Getting Started & Deployment

### Local Development
```bash
npm install
npm run dev
```
The unified app + `/api/*` server runs on `http://localhost:3000`.

### Testing
```bash
npm test
```

### Vercel Deployment
1. Push the repository to GitHub and import into Vercel (uses `NITRO_PRESET=vercel` when `VERCEL=1`).
2. Set `DATABASE_URL` (recommended for persistent multi-user data across serverless invocations) and `JWT_SECRET` in Vercel Environment Variables.

---

## 5. Google Sign-In Setup

The auth page has a **Continue with Google** button (sign-in and create-account).
It uses the OpenID Connect authorization-code flow against the built-in
`/api/*` backend and issues the same session as email sign-in. A new Google
user gets a new mess (using the mess name/currency typed on the create-account
form, if provided); an existing account with the same Google-verified email is
signed in to that account — no duplicate is created.

To activate it (one-time, free):

1. Go to [Google Cloud Console](https://console.cloud.google.com/) → create or
   select a project → **APIs & Services → OAuth consent screen**: choose
   **External**, fill in the app name and your support email, and publish it.
2. **APIs & Services → Credentials → Create credentials → OAuth client ID** →
   application type **Web application**.
3. Under **Authorized JavaScript origins** add your site origins, e.g.
   `http://localhost:3000` and `https://your-production-domain`.
4. Under **Authorized redirect URIs** add exactly:
   - `http://localhost:3000/api/auth/google/callback` (local development)
   - `https://your-production-domain/api/auth/google/callback` (production)
5. Copy the **Client ID** and **Client secret** into your environment
   (Vercel → Project → Settings → Environment Variables, and `.env` locally):

   ```bash
   GOOGLE_CLIENT_ID=<your client id>
   GOOGLE_CLIENT_SECRET=<your client secret>
   # GOOGLE_REDIRECT_URI=  # optional; only if the callback differs from your domain
   ```

6. Redeploy. Until these variables are set, the Google button shows a clear
   "not set up yet" message and email sign-in keeps working.
