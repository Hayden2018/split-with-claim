# App Specifications: Business Trip Expense & Claim Splitter

---

## 1. Data Structure & Schema Definitions

### 1.1. Entity: `Person`

Represents a participant in the trip. A person can act as a Payer, Consumer, or Claimer.

- **`id`** _(String, UUID)_: Unique identifier.
- **`name`** _(String)_: Display name (must be unique).
- **`limits`** _(Object)_: Per-person corporate claim limit configuration.
  - **`limitMode`** _(Enum: `"daily" | "trip"`)_: Mutually exclusive scope at which category limits apply. `"daily"` resets category budgets each calendar day; `"trip"` applies category budgets across the entire trip. A person picks exactly one mode — there is no combined daily + trip enforcement.
  - **`categoryLimits`** _(Map<Enum: Category, Float>)_: Per-category claim cap, denominated in `limitCurrency`. **Default is `0` for every category** — a category with limit `0` allows no claims. There is no unbounded category; every category always has a limit (0 if unset). The `Miscellaneous` category serves as the fallback for uncategorizable items (there is no separate "All" bucket).
  - **`limitCurrency`** _(Enum: Currency)_: The currency this person's limits are denominated in. **Per-person** — each participant may have limits in a different currency. Limits are converted to the settlement currency at comparison time by the optimizer and budget tracker.

### 1.2. Entity: `Bill` (Expense Transaction)

Represents a single logged receipt/expense.

- **`id`** _(String, UUID)_: Unique identifier.
- **`name`** _(String)_: Name of the expense (must be unique; e.g., "Team Dinner - Hans im Glück").
- **`date`** _(String, ISO 8601 date-only)_: Date of the transaction (e.g., `"2026-06-23"`). Required.
- **`category`** _(Enum)_: Fixed categorization for limit calculations. Required.
  - _Options:_ `Meals`, `Transport`, `Accommodation`, `Entertainment`, `Miscellaneous`
- **`amount`** _(Float)_: The total cost of the bill. Required. Must be > 0.
- **`currency`** _(Enum)_: Transaction currency. Required.
  - _Options:_ `EUR`, `USD`, `GBP`, `CHF`, `JPY`
- **`receiptImage`** _(String/URI, optional)_: OPFS path to the uploaded receipt image (e.g., `/receipts/{bill_id}.jpg`).
- **`payerId`** _(String, UUID)_: Relational link to the `Person` who paid the bill. Required.
- **`consumers`** _(Array of Objects)_: Who consumed the bill and their share. Required (must contain at least 1 person).
  - `personId` _(String, UUID)_
  - `share` _(Float)_: **Absolute** share of the bill amount (not a ratio). Sum of all consumers' shares must equal `Bill.amount`. Defaults to equal split (`amount / consumerCount`) via the "Equal Split" button in the UI.
- **`claimerId`** _(String, UUID)_: Relational link to the `Person` who will submit this to the company. Required.
- **`isNamedReceipt`** _(Boolean)_: Indicates if the receipt is explicitly billed to the payer. Required. Default: `false`.
  - _Constraint:_ If `true`, `claimerId` MUST strictly equal `payerId`. The UI disables the claimer selector and force-syncs it to the payer when this is checked. (There is no separate "named person" field — the named person is always the payer.)
- **`claimStatus`** _(Boolean)_: Tracks if the claim has been officially submitted/locked. Required. Default: `false`. When `true`, `claimerId` and `claimedAmount` are immutable by the optimizer.
- **`claimedAmount`** _(Float, optional)_: The planned or actual amount reimbursed by the company. Mutable when `claimStatus` is `false`; locked when `true`. May be less than or equal to `Bill.amount` (partial claims allowed).
- **`claimedCurrency`** _(Enum: Currency)_: Currency of the reimbursement. Required. Default: settlement currency.

### 1.3. Supporting Types

- **`ExchangeRates`**: `{ base: Currency, rates: Record<Currency, number> }` — rates are stored as "units per 1 base currency" (base-currency model). `rates[base]` is always `1`. Default base is `EUR` with reasonable initial values (USD 1.08, GBP 0.85, CHF 0.95, JPY 160).
- **`TripSettings`**: `{ settlementCurrency: Currency }` — the universal calculation and display currency.
- **`SettlementTransfer`**: `{ fromId, toId, amount }` — a single peer-to-peer payout instruction.
- **`Recommendation`**: `{ billId, claimerId, claimedAmount }` — an optimizer suggestion for a mutable bill.

### 1.4. Global Constraints & Assumptions

- **Precision:** All currency floats are rounded to 2 decimal places via `round2()` (uses `Number.EPSILON` to avoid floating-point noise).
- **Validation:** Sum of `consumers[].share` must equal `Bill.amount` (tolerance < 0.01).
- **Currency conversion:** All internal calculations (ledger, optimizer, budget, dashboard) convert bill amounts and per-person limits into the **settlement currency** before comparison or accumulation. Conversion uses the base-currency exchange rate table: `amount_in_to = (amount / rates[from]) * rates[to]`.

---

## 2. User Interface & Core Features

The application is a Single Page Application (SPA) built with Next.js static export. Styling is functional and minimalist, using shadcn/ui components.

Navigation is state-based (no dynamic routes — incompatible with static export). Five views are accessible via a sidebar: Dashboard, Bills, Participants, Claims, Settings.

### 2.1. View: Dashboard (Analytics & Settlement)

A high-level overview of the trip's financial state. All amounts displayed in the settlement currency.

- **Visualizations (Recharts):**
  - **Total Payments (Pie Chart):** Breakdown of total money spent out-of-pocket by each `Person` (sum of bill amounts per payer, converted to settlement currency).
  - **Total Consumption (Pie Chart):** Breakdown of total monetary value consumed by each `Person` (sum of consumer shares, converted to settlement currency).
  - **Daily Consumption (Stacked Bar Chart):** X-axis is `Date`, Y-axis is `Amount`. Each bar is stacked by person (consumer).
  - **Daily Payments (Stacked Bar Chart):** X-axis is `Date`, Y-axis is `Amount`. Each bar is stacked by payer.
- **Settlement Board:**
  - A computed list displaying the final reconciled debts.
  - Format: `"[Person A] owes [Person B] [Amount] [Settlement Currency]"`.
  - Shows "All settled up" when no debts are outstanding.

### 2.2. View: Bill Management

The primary interface for adding and reviewing transactions.

- **Action Header:** A prominent "Add New Expense" button.
- **Bill Table (Data Grid):**
  - **Pagination & Filters:** Global search (by expense name), Date Range picker (from/to), Category multiselect.
  - **Visible Columns:** `Date`, `Expense Name`, `Category`, `Payer`, `Amount` (original currency + settlement equivalent if different), `Claim Status` (Open/Locked toggle), `Actions` (edit, delete).
- **Bill Form (Dialog):**
  - Fields: name, date, category, amount, currency, payer, consumers (dynamic list with per-person share inputs + "Equal Split" helper), claimer, isNamedReceipt (switch), claimedAmount (optional), claimedCurrency, receipt image upload.
  - Validation (zod): name required, amount > 0, at least 1 consumer, consumer shares sum to amount, named receipt ⇒ claimer = payer, unique name across bills.
  - Receipt images are uploaded to OPFS and previewed in the form.

### 2.3. View: Participant Configuration & Budget Tracking

A settings page dedicated to user profiles and corporate limit tracking.

- **Participant List:** Table showing name, limit mode, limit currency, with edit/delete actions.
- **Configuration Form (Per Person):** Inputs for name, `limitMode` (daily/trip toggle), `limitCurrency` (select), and `categoryLimits` (dynamic numeric inputs per category, default 0, with live settlement-currency equivalent display).
- **Budget Tracking Table:** A grid showing each person's Consumed vs. Limit per category and total, all in settlement currency.
  - **Calculation Toggle:** A switch that dictates how "Consumed Budget" is calculated:
    - _State A ("Confirmed claims only"):_ Counts only bills where `claimStatus == true`.
    - _State B ("All planned claims"):_ Counts bills where `claimedAmount` is populated (includes both confirmed and optimizer-planned claims).

### 2.4. View: Currency & Settlement Settings

- **Settlement Currency Selector:** Master currency for all dashboard calculations and display.
- **Exchange Rate Table:** Base currency selector + editable rate inputs for each non-base currency (base-currency model: "1 {base} equals {rate} {currency}"). Reasonable initial defaults provided. Saved to the store on demand.
- **Danger Zone:** "Reset All Data" button that clears all persons, bills, and settings from localStorage.

### 2.5. View: Claim Optimization & Recommendation

A dedicated workspace for handling corporate reimbursements.

- **Current Claim Assignments Table:** Shows all bills with their category, amount (settlement currency), current claimer, claimed amount, and lock status.
- **Optimization Engine Trigger:** A "Generate Claim Strategy" button that runs the greedy optimizer.
- **Recommendation Table:** Displays the system's suggested `claimerId` and `claimedAmount` assignments for mutable (unlocked) bills.
- **One-Click Execution:** An "Apply Recommendations" button that batch-updates the `claimerId` and `claimedAmount` of the relevant `Bill` entities. **CRITICAL: This action MUST NOT alter `claimStatus`.** Status remains `false` until the user manually locks the bill via the Bills view toggle.

---

## 3. Core Logic & Algorithms

All algorithms are implemented as pure functions in `src/lib/` and operate in the settlement currency.

### 3.1. Claim Recommendation Engine (Optimization Logic)

**Goal:** Assign `claimerId` and calculate `claimedAmount` for planned bills to maximize corporate reimbursement, minimize administrative overhead, and respect per-category limits, while ignoring already-locked claims.

**Rules & Constraints:**

1. **Single Claimer:** A single bill can only have one `claimerId`.
2. **Partial Claims Allowed:** The `claimedAmount` can be less than or equal to the `Bill.amount`.
3. **Limit Bounds:** The `claimedAmount` cannot exceed the assigned claimer's remaining per-category limit (converted to settlement currency). Default category limit is 0, meaning no claim is possible for that category unless a positive limit is set.
4. **Named Receipts:** If `Bill.isNamedReceipt` is `true`, the `claimerId` is strictly locked to the `payerId`.
5. **Locked Claims (Confirmed):** If `Bill.claimStatus` is `true`, its `claimerId` and `claimedAmount` are finalized and immutable. The optimizer cannot change them, but must deduct their values from the respective claimer's available category limits before optimizing remaining bills.

**Limit Bucket Model:**

- Each person has a per-category limit bucket, initialized from `categoryLimits` (converted to settlement currency).
- For `limitMode === "daily"` persons, buckets are **reset per calendar day** (a fresh set of buckets for each date).
- For `limitMode === "trip"` persons, a **single persistent bucket** spans all dates.
- (Both modes can coexist across different persons in the same trip.)

**Algorithm Execution:**

1. **Sort by Date:** Bills are processed in ascending date order so daily resets occur correctly.
2. **Phase 1a — Lock Confirmed Claims:** For bills where `claimStatus == true`, deduct their existing `claimedAmount` (in settlement currency) from the claimer's category bucket for that bill's category. Do not reassign or modify these bills. No recommendation is generated for them.
3. **Phase 1b — Lock Named Receipts:** For remaining bills where `isNamedReceipt == true`, assign `claimerId = payerId`. `claimedAmount = min(billAmount, payer.remainingCategoryLimit)`. Deduct from the payer's bucket. Generate a recommendation.
4. **Phase 2 — Sort Unassigned:** Take the remaining unoptimized bills (`claimStatus == false` and `isNamedReceipt == false`) and sort them **descending by `amount`**.
5. **Phase 3 — Greedy Assignment Loop:** Iterate through the sorted bills. For each bill:
   - **Step A (Payer-First Heuristic):** Check the `payerId`'s remaining category limit for this bill's category.
     - If remaining > 0: Assign `claimerId = payerId`. `claimedAmount = min(billAmount, payer.remainingLimit)`. Deduct from the payer's bucket.
     - If the payer's remaining limit is 0 or exhausted, proceed to Step B.
   - **Step B (Delegated Claiming):** Iterate through all _other_ persons. Find the person with the highest remaining category limit for this bill's category. Assign them as `claimerId`. `claimedAmount = min(billAmount, delegate.remainingLimit)`. Deduct from the delegate's bucket.
   - If no person has remaining limit, recommend `claimedAmount = 0` and keep the existing `claimerId`.

### 3.2. The Ledger Math (Net Balance Calculation)

**Goal:** Calculate a single `netBalance` float for every person, in settlement currency. (Positive = owed money; Negative = owes money.)

All bill amounts, claimed amounts, and consumer shares are converted to the settlement currency before accumulation.

**Per-Bill Transaction Flow:**
For every individual `Bill`:

1. **Calculate the Personal Burden** (the un-reimbursed portion):
   `personalBurden = billAmount_settlement - claimedAmount_settlement`
2. **Update Payer Balance** (payer fronted the full amount):
   `balance[payerId] += billAmount_settlement`
3. **Update Claimer Balance** (company reimburses the claimer, reducing their net):
   `balance[claimerId] -= claimedAmount_settlement`
4. **Update Consumer Balances** (each consumer owes their proportional share of the burden):
   `burdenRatio = personalBurden / billAmount_settlement`
   `balance[consumerId] -= consumerShare_settlement * burdenRatio`

> **Note (correction from original spec):** The original spec formula `balance[consumerId] -= Consumer.share * personalBurden` was dimensionally incorrect (multiplying an absolute share by an absolute burden). The implemented formula uses `consumerShare * (personalBurden / billAmount)`, which correctly computes each consumer's proportional share of the un-reimbursed burden.

**Goal:** Translate final net balances into the minimum number of peer-to-peer payout instructions.

**Greedy Settlement Execution:**

1. Divide participants into **Debtors** (`netBalance < 0`) and **Creditors** (`netBalance > 0`), sorted descending by absolute value.
2. **Match & Settle:**
   - Take the first Debtor and first Creditor.
   - `transferAmount = min(abs(debtor.balance), creditor.balance)`
   - Generate instruction: `"{Debtor.name} owes {Creditor.name} {transferAmount} {settlementCurrency}"`.
   - Update their temporary balances. If a balance hits 0 (within 0.005 tolerance), advance to the next.
   - Repeat until both lists are exhausted.

---

## 4. Technical Architecture & Data Persistence

### 4.1. Core Tech Stack

- **Framework:** Next.js 16 (App Router, Static Export Mode — `output: 'export'`)
- **Language:** TypeScript (`.ts`, `.tsx`)
- **Styling:** Tailwind CSS v4 (CSS-first config via `@theme` in `globals.css`)
- **Component Library:** shadcn/ui + Radix UI primitives
- **Charts:** Recharts
- **State Management:** Zustand (with `persist` middleware)
- **Forms & Validation:** React Hook Form + Zod
- **Icons:** lucide-react
- **Toasts:** sonner

### 4.2. Storage Architecture (Local & Offline-First)

1. **Structured Data Store (`localStorage`):**
   - The complete application state (`persons`, `bills`, `exchangeRates`, `settings`) is serialized to a single JSON object under the key `trip_splitter_state` via Zustand's `persist` middleware.
   - State auto-saves on every mutation.
2. **Binary Media Store (Origin Private File System — OPFS):**
   - Uploaded receipt images are streamed into OPFS at `/receipts/{bill_id}.{ext}` via `navigator.storage.getDirectory()`.
   - `Bill.receiptImage` stores the OPFS path string.
   - When rendering a receipt, the image blob is fetched asynchronously from OPFS and converted to a displayable URL via `URL.createObjectURL(blob)`.
   - All OPFS operations are guarded for browser availability (safe during SSR/prerender).

### 4.2.1. Optional Backing Services (Feature Flags)

The app runs as a pure local SPA by default. Two `NEXT_PUBLIC_` env flags
(default `false`) enable optional backing services; all four combinations
(DB on/off × blob on/off) are supported and degrade gracefully.

- **`NEXT_PUBLIC_DB_ENABLED`** — enables Postgres-backed shared trips + real-time
  sync (see §4.5). When off, the "Create Sharable Link" button is hidden and
  the `/[uuid]` route redirects to `/`.
- **`NEXT_PUBLIC_BLOB_ENABLED`** — enables AWS S3 receipt image storage. When
  on, `Bill.receiptImage` holds a public S3 URL instead of an OPFS path; the
  `/api/uploads` Route Handler accepts multipart uploads and writes public-read
  objects. When off, OPFS is used (receipts are browser-local).

See `README.md` → Configuration for the full env var table and mode matrix.

### 4.3. Initialization & Hydration Flow

1. The root `page.tsx` is a Client Component that dynamically imports `AppShell` with `ssr: false` to avoid SSR mismatches with browser-only APIs (localStorage, OPFS).
2. On app mount, Zustand's `persist` middleware automatically rehydrates state from `localStorage` key `trip_splitter_state`.
3. The root `layout.tsx` remains a Server Component (for metadata) and renders the `AppToaster` (sonner) alongside page content.
4. Static export produces a fully client-side SPA in the `out/` directory — no server runtime required.

### 4.4. Project Structure

```
src/
├── app/
│   ├── globals.css          # Tailwind v4 theme tokens
│   ├── layout.tsx           # Root layout (Server Component, metadata, Toaster)
│   └── page.tsx             # Client Component, dynamic-imports AppShell (ssr: false)
├── components/
│   ├── layout/
│   │   ├── app-shell.tsx    # Sidebar nav + view switching
│   │   └── app-toaster.tsx  # sonner Toaster wrapper
│   ├── shared/
│   │   ├── empty-state.tsx  # Reusable empty-state component
│   │   └── selects.tsx      # CategorySelect, CurrencySelect
│   ├── bills/
│   │   ├── bills-view.tsx   # Bill table + filters + pagination
│   │   └── bill-form.tsx    # Add/edit bill dialog (react-hook-form + zod)
│   ├── participants/
│   │   └── participants-view.tsx  # Person CRUD + budget tracking table
│   ├── settings/
│   │   └── settings-view.tsx      # Settlement currency + exchange rates + reset
│   ├── dashboard/
│   │   └── dashboard-view.tsx     # 4 charts + settlement board
│   ├── claims/
│   │   └── claims-view.tsx        # Optimizer trigger + recommendations
│   └── ui/                   # shadcn/ui primitives
└── lib/
    ├── types.ts             # Domain types (Person, Bill, etc.)
    ├── store.ts             # Zustand store + persist
    ├── currency.ts          # Exchange rate conversion, round2
    ├── opfs.ts              # OPFS receipt image storage
    ├── ledger.ts            # calculateNetBalances
    ├── settlement.ts        # simplifyDebts, formatTransfer
    ├── optimizer.ts         # generateRecommendations
    ├── budget.ts            # calculateBudgetUsage
    └── utils.ts             # cn(), formatCurrency, formatDate, generateUUID
```
