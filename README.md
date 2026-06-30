# split-with-claim

A [Next.js](https://nextjs.org) application built with TypeScript, Tailwind CSS, and Prettier.

## Tech Stack

- **Framework:** [Next.js](https://nextjs.org) (App Router)
- **Language:** [TypeScript](https://www.typescriptlang.org)
- **Styling:** [Tailwind CSS](https://tailwindcss.com)
- **Formatting:** [Prettier](https://prettier.io) with [prettier-plugin-tailwindcss](https://github.com/tailwindlabs/prettier-plugin-tailwindcss)

## Getting Started

Install dependencies:

```bash
npm install
```

Run the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `src/app/page.tsx`. The page auto-updates as you edit the file.

## Available Scripts

- `npm run dev` — Start the development server
- `npm run build` — Build for production
- `npm run start` — Start the production server
- `npm run lint` — Run ESLint
- `npm run format` — Format code with Prettier
- `npm run format:check` — Check formatting without writing

## Project Structure

```
src/
  app/
    layout.tsx     # Root layout
    page.tsx       # Home page
    globals.css    # Global styles (Tailwind)
```

## Learn More

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

## Configuration

The app runs as a pure local SPA out of the box (localStorage + OPFS). Two
`NEXT_PUBLIC_` env flags enable optional backing services; both default to
`false` when unset, so no configuration is required to run locally.

| Env var | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_DB_ENABLED` | `false` | Enable Postgres-backed shared trips + real-time sync. |
| `NEXT_PUBLIC_BLOB_ENABLED` | `false` | Enable AWS S3 receipt image storage (public-read). |
| `DATABASE_URL` | — | Postgres connection string (required when DB enabled). |
| `AWS_REGION` | — | S3 bucket region (required when blob enabled). |
| `S3_BUCKET` | — | S3 bucket name (required when blob enabled). |
| `AWS_ACCESS_KEY_ID` | — | AWS access key (required when blob enabled). |
| `AWS_SECRET_ACCESS_KEY` | — | AWS secret key (required when blob enabled). |

### Operating modes

| DB | Blob | Behavior |
| --- | --- | --- |
| off | off | Pure local SPA. No share button; receipts in OPFS; `/[uuid]` redirects to `/`. |
| on | off | Shared trips + sync. Receipts stay browser-local (OPFS); blank on other devices. |
| off | on | Local-only trips. Receipts upload to S3 and render via public URL. |
| on | on | Full mode: shared trips + sync + cross-device S3 receipts. |

> **S3 bucket setup**: when blob storage is enabled, the bucket must have
> Block Public Access **off** and a bucket policy granting `s3:GetObject` to
> `*` so uploaded receipts are publicly readable.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
