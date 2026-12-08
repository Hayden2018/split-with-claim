# Split with Claim

A business-trip expense splitter and corporate reimbursement optimizer built with **Next.js (App Router)**, **TypeScript**, and **Tailwind CSS**. Track shared multi-currency bills, optimize who claims which receipts under per-person daily or trip-wide category caps, and settle remaining net balances transparently.

## Key Features

- **Multi-Currency Bill Splitting:** Record bills across 7 currencies (`EUR`, `USD`, `GBP`, `CHF`, `JPY`, `CNY`, `HKD`) with customizable exchange rates and flexible per-consumer shares.
- **Claim Limit Optimizer:** Configure daily or trip-wide reimbursement caps per participant and expense category (`Meals`, `Transport`, `Accommodation`, `Entertainment`, `Miscellaneous`). Automatically generates optimal claim assignments while locking confirmed claims and respecting named receipts.
- **Transparent Settlement Board & Analytics:** Exact per-bill rounding-remainder absorption guarantees books balance to zero. Includes interactive settlement breakdown tables and Recharts visualizations (payments, consumption, and daily stacked bars).
- **Receipt Storage:** Browser-local storage via OPFS out of the box, with optional direct-to-S3 presigned uploads for cross-device sharing.
- **Local-First with Optional Shared Sync:** Runs as a zero-config local SPA (`localStorage` + OPFS), or enables shareable `/[uuid]` trip links backed by Neon serverless Postgres with atomic per-record JSONB sync.

## Tech Stack

- **Framework:** Next.js 16 (App Router) & React 19
- **Language:** TypeScript + Zod validation
- **UI & Charts:** Tailwind CSS v4, shadcn/ui (`@base-ui/react`), Lucide icons, Recharts, Sonner
- **State:** Zustand (with `localStorage` persistence)
- **Optional Backing Services:** Neon Serverless Postgres (`@neondatabase/serverless`) & AWS S3 (`@aws-sdk/client-s3`)

## Getting Started

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser. No environment variables are required to run in local-only mode.

### Available Scripts

- `npm run dev` — Start the development server
- `npm run build` — Build for production
- `npm run start` — Start the production server
- `npm run lint` — Run ESLint
- `npm run format` / `npm run format:check` — Format or check code with Prettier
- `npm run db:migrate` — Run SQL migrations in `db/migrations/` against `DATABASE_URL`

## Configuration (Optional)

Two `NEXT_PUBLIC_` flags toggle optional cloud services; both default to `false` when unset.

| Env var | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_DB_ENABLED` | `false` | Enable Postgres-backed shared trips (`/uuid`) + polling sync. |
| `NEXT_PUBLIC_BLOB_ENABLED` | `false` | Enable AWS S3 receipt image storage via presigned PUT URLs. |
| `DATABASE_URL` | — | Postgres connection string (required when DB is enabled). |
| `AWS_REGION` | — | S3 bucket region (required when blob storage is enabled). |
| `S3_BUCKET` | — | S3 bucket name (required when blob storage is enabled). |
| `AWS_ACCESS_KEY_ID` | — | AWS access key (required when blob storage is enabled). |
| `AWS_SECRET_ACCESS_KEY` | — | AWS secret key (required when blob storage is enabled). |

### Operating Modes

| DB | Blob | Behavior |
| --- | --- | --- |
| off | off | Pure local SPA. Receipts stored in browser OPFS; `/[uuid]` redirects to `/`. |
| on | off | Shared trips + sync. Receipts stay browser-local (OPFS). |
| off | on | Local-only trips with S3-hosted receipt images. |
| on | on | Full mode: shared trips + sync + cross-device S3 receipts. |

> **S3 bucket note:** When blob storage is enabled, configure the bucket with public `s3:GetObject` read access on `receipts/*` and CORS allowing `PUT` from your app origin.

## Project Structure

```text
split-with-claim/
├── db/
│   ├── migrate.ts           # Lightweight SQL migration runner
│   └── migrations/          # Postgres schema (swc.trips)
└── src/
    ├── app/
    │   ├── page.tsx         # Local SPA entry
    │   ├── [uuid]/page.tsx  # Shared trip SSR + sync entry
    │   └── api/             # /api/trips, /api/trips/[uuid]/ops, /api/uploads
    ├── components/          # Bills, Claims, Dashboard, Participants, Settings, UI
    └── lib/                 # Settlement, optimizer, budget, currency, schemas, DB, sync
```

## Deployment

Standard Next.js Node server (`npm run build && npm run start`), or deploy directly to [Vercel](https://vercel.com). If using shared Postgres mode, run `npm run db:migrate` once against your database before serving traffic.
