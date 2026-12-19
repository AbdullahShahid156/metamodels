<div align="center">

<img src="./assets/banner.svg" alt="MetaModels — P2P AI Model Marketplace" width="1000">

<br>

<img src="./assets/typing.svg" alt="Discover, rent & deploy AI models in one marketplace" width="672">

<br><br>

![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-PostgreSQL%20%2B%20Auth-3FCF8E?style=for-the-badge&logo=supabase&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-4-38B2AC?style=for-the-badge&logo=tailwindcss&logoColor=white)
![IPFS](https://img.shields.io/badge/IPFS-Pinata-65C2CB?style=for-the-badge&logo=ipfs&logoColor=white)

<br>

![ethers](https://img.shields.io/badge/ethers.js-v6-627EEA?style=for-the-badge&logo=ethereum&logoColor=white)
![MetaMask](https://img.shields.io/badge/MetaMask-Sepolia%20testnet-F6851B?style=for-the-badge&logo=metamask&logoColor=white)
![Ollama](https://img.shields.io/badge/Ollama-local%20inference-FFFFFF?style=for-the-badge&logo=ollama&logoColor=black)
![Node](https://img.shields.io/badge/Node.js-%E2%89%A518-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)

<br>

![Stars](https://img.shields.io/github/stars/AbdullahShahid156/metamodels?style=for-the-badge&logo=github&label=Stars&color=E2B340)
![Forks](https://img.shields.io/github/forks/AbdullahShahid156/metamodels?style=for-the-badge&logo=github&label=Forks&color=8B8CF8)
![Issues](https://img.shields.io/github/issues/AbdullahShahid156/metamodels?style=for-the-badge&label=Issues&color=F43F5E)
![Last Commit](https://img.shields.io/github/last-commit/AbdullahShahid156/metamodels?style=for-the-badge&label=Last%20Commit&color=38B2AC)
![Contributors](https://img.shields.io/github/contributors/AbdullahShahid156/metamodels?style=for-the-badge&label=Contributors&color=FEBC2E)
![License](https://img.shields.io/github/license/AbdullahShahid156/metamodels?style=for-the-badge&label=License&color=10B981)

<br>

<img src="https://github-readme-stats.vercel.app/api/pin/?username=AbdullahShahid156&repo=metamodels&title_color=E2B340&icon_color=8B8CF8&text_color=94A3B8&bg_color=0C0F1A&border_color=E2B340&ring_color=E2B340&hide_border=false" alt="MetaModels repo stats">

</div>

---

## 📑 Table of Contents

- [Overview](#-overview)
- [Key Features](#-key-features)
- [Payments and Verification](#-payments-and-verification)
- [Security Evaluation](#-security-evaluation)
- [Tech Stack](#-tech-stack)
- [Architecture](#-architecture)
- [Project Structure](#-project-structure)
- [Getting Started](#-getting-started)
- [Environment Variables](#-environment-variables)
- [Database Schema](#-database-schema)
- [API Reference](#-api-reference)
- [Utility Scripts](#-utility-scripts)
- [Development Phases](#-development-phases)
- [Roadmap and Known Limitations](#-roadmap-and-known-limitations)

<img src="./assets/divider.svg" alt="" width="100%">

## 🌟 Overview

MetaModels is a full-stack, peer-to-peer marketplace where:

- **Sellers** upload AI models / agents (model cards, weights, docs) to **IPFS via Pinata**, set rent & buy pricing, and publish listings after **admin approval**.
- **Buyers** browse the marketplace and pay with **MetaMask on the Sepolia testnet** — the server prices the order, signs an **HMAC quote**, and only mints the one-time API key after **verifying the on-chain transaction itself** (chain, recipient, amount, signer, receipt status, replay).
- **Rented or owned models run live** through a local **[Ollama](https://ollama.com)** instance: the server checks the entitlement (rental window / ownership) before every generation, and model file CIDs are never exposed to renters.
- **Admins** moderate the catalog and receive platform commission automatically (**15 % on rentals, 5 % on purchases**), baked into the signed quote.

Authentication is handled by **Supabase Auth** (email + OTP), the API is a stateless **Express** service using the Supabase service-role client, and the UI is a **React 19** single-page app with a dark "Obsidian Gold" design language.

> [!NOTE]
> 💳 **Testnet only:** payments run on **Sepolia** (`CHAIN_ID=11155111`) — real transactions, play-money ETH. Grab gas from any [Sepolia faucet](https://sepoliafaucet.com). See [Payments and Verification](#-payments-and-verification).

<img src="./assets/status.svg" alt="Project status bars" width="800">

<img src="./assets/divider.svg" alt="" width="100%">

## ✨ Key Features

<table>
  <tr>
    <td width="33%">

### 👤 Buyers
- 🔍 Search + category & type filters
- 🖼️ Detail pages: tabs, gallery, reviews
- ⏱️ Rent 1–30 days with live pricing
- 💎 **Pay with MetaMask** (Sepolia)
- 🔑 One-time **secret API key** reveal
- ⏳ Rental countdown + IPFS downloads
- 🧠 **Run rented models live** (Ollama)
- ⭐ Rate & review purchased assets

</td>
    <td width="33%">

### 🛍️ Sellers
- 📦 List models / agents with capability tags
- ☁️ Direct **IPFS uploads** via Pinata
- 📈 Revenue chart, rentals & transactions
- 🎛️ Edit / pause / delete listings
- ⚡ Preview own listing in the playground
- ♻️ Re-rent purchased assets as reseller

</td>
    <td width="33%">

### 🛡️ Admins
- 💰 Commission on every sale (15 % / 5 %)
- 📊 Platform KPIs (revenue, listings, users)
- 📋 Moderation queue with detail modal
- ✅ Approve / reject listings in one click
- 🚪 Hidden admin portal on landing page

</td>
  </tr>
  <tr>
    <td colspan="3">

### ⚙️ Platform
`email + OTP verification` · `role-based access (buyer / seller / both / admin)` · `JWT-protected API with ownership checks` · `HMAC-SHA256 payment quotes with 15-min TTL` · `7-step server-side transaction verification` · `unique tx_hash replay guard` · `DB triggers block self-promotion & self-approval` · `SHA-256 hashed keys` · `hourly expiry jobs` · `18-scenario adversarial test harness` · `animated routes & toasts`

</td>
  </tr>
</table>

<img src="./assets/divider.svg" alt="" width="100%">

## 💳 Payments and Verification

<img src="./assets/payments.svg" alt="Quote → MetaMask → Sepolia tx → 7 server checks → API key" width="100%">

The browser is never trusted with the price or the decision. The full flow:

1. **`GET /api/crypto/quote`** — the server prices the order itself (USD → ETH via CoinGecko with Coinbase/Binance fallbacks), adds the platform commission, and returns a **base64 quote token = payload.HMAC-SHA256** with a **15-minute TTL**.
2. **MetaMask** — the buyer pays *exactly* `amountWei` to the platform wallet on Sepolia and signs the authorization message.
3. **`POST /api/crypto/verify-crypto`** — the server reads the transaction **from its own RPC connection** and runs seven independent checks before anything is written:

| # | Check | Attack it blocks |
|---|---|---|
| 1 | Quote HMAC re-computes and TTL not expired | tampered amount / attacker-signed quote / replayed old quote |
| 2 | `chainId == 11155111` | payment on the wrong chain |
| 3 | Recipient == `ADMIN_WALLET_ADDRESS` | redirecting funds to an attacker wallet |
| 4 | `tx.value >= quote.amountWei` | underpayment by 1 wei |
| 5 | Wallet signature valid **and** signer == `tx.from` | signature from a different wallet |
| 6 | `receipt.status == 1` | failed / reverted transaction |
| 7 | `tx_hash` never seen before (`UNIQUE` index) | double-spend replay |

Plus business rules on top: own-listing purchase blocked, listing must be active, rental window and duration must match the quote, no duplicate active rental.

4. **Mint** — only then the `purchases` row is created (`tx_hash UNIQUE`, commission recorded) and the **API key is shown exactly once** (only its SHA-256 hash is stored).

```bash
curl "http://localhost:5000/api/crypto/quote?listing_id=<id>&type=rent&duration_days=1" \
  -H "Authorization: Bearer <supabase-jwt>"
# → { amountWei, usd, ethUsdRate, expiresAt, quote_token, ... }

curl -X POST http://localhost:5000/api/crypto/verify-crypto \
  -H "Authorization: Bearer <supabase-jwt>" \
  -H "Content-Type: application/json" \
  -d '{"listing_id":"<id>","type":"rent","tx_hash":"0x...","quote_token":"<token>","duration_days":1}'
# → { purchase, rawApiKey }   ← rawApiKey displayed once
```

<img src="./assets/divider.svg" alt="" width="100%">

## 🛡️ Security Evaluation

<img src="./assets/security.svg" alt="18 attack scenarios across 6 tiers" width="100%">

The repo ships with a **live adversarial harness** — real HTTP attacks against the running API, plus a **fault-injecting mock Sepolia RPC** so impossible-on-mainnet cases (wrong amount, wrong signer, reverted receipt) become reproducible:

| Tier | Scenarios | What an attacker tries |
|---|---|---|
| **A — Quote integrity** | A1–A3 | tamper the amount inside a signed quote, sign with an own secret, replay after TTL |
| **B — Malformed probes** | B1–B3 | garbage tx hash, well-formed but non-existent hash, *real* Sepolia tx to an unrelated address |
| **C — Wrong payment** | C1–C4 | pay the wrong amount, sign from a different wallet, submit a reverted tx, pay on the wrong chain |
| **D — Replay & abuse** | D1–D2 | submit the same `tx_hash` twice, rent one's own listing |
| **E — Data-layer guards** | E1–E3 | self-grant `is_admin`, insert a listing as `active`, flip own listing status (DB triggers + RLS) |
| **F — Keys & auth** | F1–F3 | pass a leaked DB hash as `x-api-key`, control run with a genuine key, rapid auth probing |

```bash
cd server
node eval/mock-rpc.js                                            # terminal 1 — mock chain :8545
node server.js                                                   # terminal 2 — API vs real Sepolia :5000
PORT=5001 SEPOLIA_RPC_URL=http://127.0.0.1:8545 node server.js   # terminal 3 — API vs mock chain :5001
node eval/attack-tests.js                                        # terminal 4 — run all 18 scenarios
```

Results land in [`server/eval/results.json`](./server/eval/results.json). Tier **E** additionally requires the [`database/migrations/001_security_and_listing_metadata.sql`](./database/migrations/001_security_and_listing_metadata.sql) migration (guard triggers + hardened RLS) to be applied.

<img src="./assets/divider.svg" alt="" width="100%">

## 🧰 Tech Stack

| Layer | Technology |
|---|---|
| 🎨 Frontend | React 19, Vite 8, React Router 7, Tailwind CSS 4, Framer Motion, Recharts |
| ⚙️ Backend | Node.js, Express 5 (CommonJS), Multer (uploads) |
| 💳 Payments | **ethers v6**, MetaMask, Sepolia testnet, server-signed HMAC quotes |
| 🧠 Inference | **Ollama** (local GGUF runtime), entitlement-gated proxy |
| 🗄️ Database & Auth | Supabase (PostgreSQL + RLS + GoTrue auth) via `@supabase/supabase-js` |
| ☁️ Storage | IPFS pinning through **Pinata** API, served via Pinata gateway |
| 🛡️ Security eval | Custom attack harness + fault-injected mock Ethereum JSON-RPC |
| 🛠️ Tooling | ESLint, npm, concurrent dev servers |

<img src="./assets/divider.svg" alt="" width="100%">

## 🏗️ Architecture

```mermaid
flowchart LR
    subgraph Client["React SPA - Vite :5173"]
        UI[Pages / Components]
        AC[AuthContext - Supabase JS]
        W3[web3Service - ethers + MetaMask]
    end

    subgraph Server["Express API - :5000"]
        MW[Auth Middleware<br/>JWT - role guards]
        R[Routers<br/>listings - purchases - reviews<br/>admin - ipfs - users - apikeys]
        CR[crypto router<br/>quote + verify-crypto]
        INF[inference router<br/>entitlement + Ollama proxy]
        JOB[Hourly expiry job]
    end

    subgraph External["External Services"]
        SB[(Supabase<br/>PostgreSQL + Auth)]
        PIN[(Pinata / IPFS)]
        SEP[(Sepolia<br/>JSON-RPC)]
        OLL[(Ollama<br/>local GGUF)]
    end

    UI -- "REST + Bearer JWT" --> MW
    AC -- "signUp / OTP / session" --> SB
    MW --> R
    R -- "service-role client" --> SB
    R -- "pinFileToIPFS" --> PIN
    UI -- "download / preview" --> PIN
    W3 -- "send exact amountWei" --> SEP
    CR -- "receipt + chainId from own RPC" --> SEP
    CR -- "tx_hash UNIQUE + HMAC quote" --> SB
    INF -- "generate" --> OLL
    INF -- "entitlement check" --> SB
    JOB --> SB

    classDef clientNode fill:#1C2035,stroke:#E2B340,color:#F5F5F0
    classDef serverNode fill:#151B33,stroke:#8B8CF8,color:#F5F5F0
    classDef extNode fill:#0E2620,stroke:#3FCF8E,color:#F5F5F0
    class UI,AC,W3 clientNode
    class MW,R,CR,INF,JOB serverNode
    class SB,PIN,SEP,OLL extNode
```

**Request flow:** browser authenticates directly with Supabase → receives a JWT → every API call sends `Authorization: Bearer <token>` → middleware resolves the user + profile → routers perform ownership/role checks → the crypto router additionally re-reads chain state from its own RPC → responses are JSON. **The browser can choose nothing that matters** — prices, chain facts and entitlements are all attested server-side.

<img src="./assets/divider.svg" alt="" width="100%">

## 📁 Project Structure

```
metamodels/
├── assets/                   # README visuals (animated SVGs)
├── client/                   # React SPA
│   ├── src/
│   │   ├── pages/            # 13 screens (Landing, Marketplace, Checkout, …)
│   │   ├── components/
│   │   │   ├── auth/         # ProtectedRoute
│   │   │   ├── layout/       # Navbar, Footer, ErrorBoundary, ScrollToTop
│   │   │   ├── marketplace/  # InferencePlayground (live Ollama runs)
│   │   │   └── ui/           # Button, Input, Card, Badge, Avatar, Modal, Spinner
│   │   ├── context/          # AuthContext (session + profile + idle logout)
│   │   ├── lib/              # supabaseClient, web3Service (ethers + MetaMask)
│   │   └── assets/
│   └── vite.config.js / tailwind.config.js
│
├── server/                   # Express API
│   ├── server.js             # App entry, CORS, routers, expiry job
│   ├── routes/               # listings, purchases, reviews, admin, ipfs, users,
│   │                         # apikeys, auth, crypto (quotes + verification),
│   │                         # inference (entitlement-gated Ollama proxy)
│   ├── middleware/           # requireAuth / requireSeller / requireBuyer / requireAdmin
│   ├── lib/                  # supabaseAdmin, pricing (HMAC quotes), ollama,
│   │                         # entitlements, apiKey, schema
│   ├── models/               # GGUF cache (fetched from IPFS on demand, git-ignored)
│   ├── eval/                 # adversarial harness: attack-tests, mock-rpc, diag
│   └── *.js                  # DB utility & migration scripts
│
├── database/migrations/      # 001_security_and_listing_metadata.sql (idempotent)
├── schema.sql                # Full Supabase DDL + RLS policies
├── setup_admin.sql           # Promote an account to admin
├── add_crypto_payment_columns.sql / add_commission_columns.sql
├── SUPABASE_EMAIL_TEMPLATE.md# Branded OTP email template
├── design-system/            # Generated UI/UX design specs (reference)
└── .agent/                   # UI/UX skill datasets used to generate specs
```

<img src="./assets/divider.svg" alt="" width="100%">

## 🚀 Getting Started

> [!TIP]
> Fastest path: clone → run the two SQL files in Supabase → fill `.env` → start both dev servers.

### Prerequisites
- **Node.js** ≥ 18 (npm ≥ 9)
- A free **[Supabase](https://supabase.com)** project
- A free **[Pinata](https://app.pinata.cloud)** account (IPFS pinning)
- **MetaMask** + a little **Sepolia ETH** from a [faucet](https://sepoliafaucet.com) (for crypto checkout)
- **[Ollama](https://ollama.com)** installed (optional — only needed for live inference)

### 1. Clone the repository

```bash
git clone https://github.com/AbdullahShahid156/metamodels.git
cd metamodels
```

### 2. Set up Supabase

1. Create a new Supabase project.
2. Open **SQL Editor** and run, in order:
   - [`schema.sql`](./schema.sql) — tables, triggers, RLS policies
   - [`setup_admin.sql`](./setup_admin.sql) — adds `is_admin` and promotes your admin email
   - *Upgrading an older database?* run [`database/migrations/001_security_and_listing_metadata.sql`](./database/migrations/001_security_and_listing_metadata.sql) — idempotent; adds newer listing/purchase columns (incl. `tx_hash`), **guard triggers** (no self-promotion / self-approval) and hardened RLS. ([`migrations/0001_upgrade_existing_db.sql`](./migrations/0001_upgrade_existing_db.sql) is the legacy upgrade script.)
3. Copy your project credentials from **Project Settings → API**.
4. (Optional) Install the branded OTP email using [`SUPABASE_EMAIL_TEMPLATE.md`](./SUPABASE_EMAIL_TEMPLATE.md)
   — enable **“Use OTP instead of link”** under Auth → Email Templates.

### 3. Configure environment variables

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

Fill both files with your Supabase + Pinata credentials, plus `ADMIN_WALLET_ADDRESS` and `SEPOLIA_RPC_URL` for crypto checkout ([details below](#-environment-variables)).

### 4. Install dependencies

```bash
npm install --prefix server
npm install --prefix client
```

### 5. (Optional) Seed demo data

```bash
node server/seed_db.js     # 4 sample listings
node server/verify_db.js   # schema smoke test
```

### 6. Run in development mode

Open **two terminals**:

```bash
# Terminal 1 — API (http://localhost:5000)
node server/server.js

# Terminal 2 — Web app (http://localhost:5173)
npm run dev --prefix client
```

Optional live inference:

```bash
ollama serve               # Terminal 3 — local inference runtime
```

On first run of a listing the server downloads its GGUF from IPFS (if not cached in `server/models/`) and registers it with Ollama as `mm_<listingId>`.

### 7. Production build

```bash
npm run build --prefix client   # outputs client/dist/
```

<img src="./assets/divider.svg" alt="" width="100%">

## 🔐 Environment Variables

> [!WARNING]
> `.env` files are **git-ignored** — never commit real keys. Only the `.env.example` templates live in the repo.

### `server/.env`

| Variable | Description |
|---|---|
| `PORT` | API port (default `5000`) |
| `CLIENT_URL` / `CORS_ORIGINS` | CORS origins (default `http://localhost:5173`) |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Public anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | **Server-only** key that bypasses RLS — never expose |
| `PINATA_API_KEY` / `PINATA_SECRET_KEY` | Pinata credentials for IPFS pinning |
| `IPFS_GATEWAY` | Gateway prefix for downloads |
| `CHAIN_ID` | `11155111` (Sepolia) |
| `ADMIN_WALLET_ADDRESS` | Platform receiving wallet for crypto checkout |
| `SEPOLIA_RPC_URL` | Ethereum JSON-RPC endpoint (Infura/Alchemy/own node) |
| `ETH_USD_RATE` | *Optional* fixed ETH/USD price; else CoinGecko → Coinbase → Binance |
| `QUOTE_SECRET` | *Optional* HMAC key for payment quotes; defaults to the service-role key |
| `OLLAMA_URL` | Ollama endpoint (default `http://127.0.0.1:11434`) |
| `OLLAMA_MAX_TOKENS` / `OLLAMA_TIMEOUT_MS` / `OLLAMA_CREATE_TIMEOUT_MS` | Inference limits |
| `MODELS_DIR` / `MAX_MODEL_BYTES` | GGUF cache directory and size cap |
| `MAX_UPLOAD_MB` | Upload size cap (default `5120`) |

### `client/.env`

| Variable | Description |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Browser-safe anon key |
| `VITE_API_URL` | API base (default `http://localhost:5000/api`) |
| `VITE_CHAIN_ID` | `11155111` — MetaMask network guard in the wallet flow |

<img src="./assets/divider.svg" alt="" width="100%">

## 🗄️ Database Schema

| Table | Purpose | Key columns |
|---|---|---|
| `profiles` | User accounts | `id` → `auth.users`, `display_name`, `role` (`buyer/seller/both`), `is_admin`, `bio`, `avatar_url` |
| `listings` | Marketplace assets | `seller_id`, `name`, `slug`, `category`, `type` (`model/agent`), `capabilities[]`, `rent_price`, `buy_price`, `status` (`pending/active/paused/rejected`), `showcase_images[]`, `model_card_url`, `rating`, `total_sales` |
| `purchases` | Buyer transactions | `buyer_id`, `listing_id`, `type` (`rent/buy`), `price_paid`, `expires_at`, `api_key` *(SHA-256 hash)*, `key_preview`, `is_active`, **`tx_hash` *(UNIQUE)*, `payment_status`, `payment_method`, `amount_wei`** |
| `api_keys` | Seller-issued keys | `seller_id`, `listing_id`, `key_hash`, `expiry_date`, `usage_limit`, `is_active` |
| `reviews` | Asset reviews | `buyer_id`, `listing_id`, `purchase_id`, `rating` (1–5), `body` |

Row-Level Security is **enabled on all tables**; the API writes through the service-role client after enforcing auth, roles and ownership in code. On top of that, the security migration installs **guard triggers**: a profile cannot change its own `role`/`is_admin`, and a seller cannot insert or flip a listing straight to `active`.

<img src="./assets/divider.svg" alt="" width="100%">

## 📡 API Reference

Base URL: `http://localhost:5000/api` — all protected routes require `Authorization: Bearer <supabase-jwt>`.

### Listings
| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/listings` | Public | Active listings (`category`, `type`, `search` filters) |
| GET | `/listings/mine` | Seller | Current seller's listings |
| GET | `/listings/:slug` | Public | Listing detail with seller profile |
| POST | `/listings` | Seller | Create listing (→ `pending` approval) |
| PATCH | `/listings/:id` | Owner | Update listing / toggle status |
| DELETE | `/listings/:id` | Owner | Delete listing + cascade |

### Crypto Payments (MetaMask checkout)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/crypto/quote` | Buyer | Server-priced, HMAC-signed quote — USD→ETH, commission, 15-min TTL |
| POST | `/crypto/verify-crypto` | Buyer | 7-step on-chain verification → purchase row + one-time API key |

### Purchases & Checkout
| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/purchases/mine` | Buyer | Purchase history with listings + own review |
| GET | `/purchases/check/:listingId` | Buyer | Ownership / active-rental state for a listing |
| GET | `/purchases/:id/download` · `/docs` | Buyer | IPFS-backed model files (entitlement checked) |
| POST | `/purchases/:id/regenerate-key` | Buyer | Rotate key → new `rawApiKey` returned once (old key dies) |
| GET | `/purchases/seller-stats` | Seller | Revenue, rentals, 30-day chart data |

### Live Inference (Ollama)
| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/inference/health` | Public | Ollama reachability |
| GET | `/inference/status` | JWT **or** `x-api-key` | Entitlement for a listing (owned / rental window) |
| POST | `/inference/run` | JWT **or** `x-api-key` | Server-side entitlement check → Ollama generation; rentals stop at `expires_at`, CIDs never exposed |

```bash
curl -X POST http://localhost:5000/api/inference/run \
  -H "Content-Type: application/json" \
  -H "x-api-key: mm_xxxxxxxx..." \
  -d '{"listing_id": "<id>", "prompt": "hello"}'
```

### API Key Verification & Invocation
Authenticate with the purchased key — no browser session required.

| Method | Endpoint | Auth | Description |
|---|---|---|---|
| POST | `/keys/verify` | `x-api-key` header (or body `api_key`) | Validate a key → returns `{ valid, listing, purchase }` |
| POST | `/keys/invoke` | `x-api-key` header | Verifies the key, then proxies `body.input` to the listing's `api_endpoint` |

### Reviews
| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/reviews` | Buyer | Review a purchased listing (recomputes avg rating) |
| GET | `/reviews/:listing_id` | Public | Reviews for a listing |

### Admin
| Method | Endpoint | Access | Description |
|---|---|---|---|
| GET | `/admin/stats` | Admin | Platform KPIs |
| GET | `/admin/pending-listings` | Admin | Moderation queue |
| PATCH | `/admin/listings/:id/approve` | Admin | Approve listing |
| PATCH | `/admin/listings/:id/reject` | Admin | Reject listing |

### IPFS / Users / Keys / Auth
| Method | Endpoint | Access | Description |
|---|---|---|---|
| POST | `/ipfs/upload` | Seller | Pin file to IPFS (100 MB limit) → `IpfsHash` |
| GET/PUT | `/users/profile` | Auth | Read / update profile |
| POST | `/users/upgrade-seller` | Auth | Upgrade `buyer → seller` |
| GET/POST/DELETE | `/apikeys/*` | Seller | List / generate / revoke seller keys |
| POST | `/auth/register` · `/auth/resend-otp` · `/auth/verify-otp` | Public | Server-side OTP helpers (alt. to client SDK) |
| GET | `/health` | Public | Liveness check (includes `ollama` reachability) |

<img src="./assets/divider.svg" alt="" width="100%">

## 🛠️ Utility Scripts

Run from the `server/` directory (`node <script>.js`):

| Script | Purpose |
|---|---|
| `eval/attack-tests.js` | **18-scenario adversarial harness** → `eval/results.json` |
| `eval/mock-rpc.js` | Fault-injecting mock Sepolia JSON-RPC (`/__set` control plane) |
| `eval/diag.js` | Quick environment / endpoint diagnostics |
| `seed_db.js` | Insert 4 sample listings (idempotent) |
| `verify_db.js` | Smoke-test every table (✅/❌ report) |
| `check_schema.js` | Inspect live `listings` columns |
| `clear_all_listings.js` | ⚠️ Wipe reviews → keys → purchases → listings |
| `add_column.js` · `add_showcase_images.js` · `add_key_preview.js` | One-off column migrations |

> [!IMPORTANT]
> `clear_all_listings.js` is **destructive** — it deletes marketplace data. Run only on dev/demo databases.

<img src="./assets/divider.svg" alt="" width="100%">

## 📆 Development Phases

The repository is delivered in reviewable, single-responsibility commits:

| Phase | Commit scope |
|---|---|
| 1️⃣ | Repository scaffolding — `.gitignore`, env templates, README |
| 2️⃣ | Database foundation — `schema.sql`, admin bootstrap, OTP email template |
| 3️⃣ | Express API — middleware + all routers (listings, purchases, reviews, admin, IPFS) |
| 4️⃣ | React frontend — full SPA (auth, marketplace, checkout, seller & admin dashboards) |
| 5️⃣ | DB utility & migration scripts |
| 6️⃣ | Design system specs & UI/UX agent assets |
| 7️⃣ | README visual identity — animated banner, typing tagline, status bars, dividers |
| 8️⃣ | P0 hardening — key verify/invoke, key rotation, listing metadata, category filters |
| 9️⃣ | Ignore hardening — secrets, model weights, backup archives |
| 🔟 | Crypto schema — payment columns, commission split, security migration |
| 1️⃣1️⃣ | **MetaMask checkout** — HMAC quotes + 7-step server-side verification |
| 1️⃣2️⃣ | **Live inference** — Ollama proxy, API-key auth, entitlement checks |
| 1️⃣3️⃣ | Endpoint hardening — admin guards + refreshed DB utilities |
| 1️⃣4️⃣ | Wallet UX — web3 checkout flow in the React client |
| 1️⃣5️⃣ | **Attack harness** — 18 scenarios + fault-injected mock Sepolia RPC |
| 1️⃣6️⃣ | README refresh — animated payments & security visuals |

<img src="./assets/divider.svg" alt="" width="100%">

## 🗺️ Roadmap and Known Limitations

Honest status of the current build:

- [x] Auth (OTP), roles, admin moderation, reviews, seller/admin dashboards
- [x] IPFS uploads (Pinata) + gateway downloads
- [x] **MetaMask checkout on Sepolia** — HMAC quotes, 7-step verification, unique `tx_hash`
- [x] **Platform commission** — 15 % rentals / 5 % purchases, recorded per quote
- [x] **Live inference** — entitlement-gated Ollama proxy with API-key or JWT auth
- [x] **API-key verification & invocation** — `POST /api/keys/verify` + `/api/keys/invoke`
- [x] **Key recovery** — *Reveal Key* rotates the purchase key and shows it once
- [x] **Guard triggers + hardened RLS** via idempotent security migration
- [x] **Adversarial evaluation** — 18-scenario harness + mock Sepolia RPC
- [ ] API Key Manager UI (`/seller/keys` is a placeholder — backend routes exist)
- [ ] Profile editing UI (API exists, UI is read-only)
- [ ] Pagination + price-range filtering on marketplace
- [ ] Automated tests in CI (harness exists, pipeline doesn't)
- [ ] Mainnet / L2 production payments (design ports cleanly — chain checks are config-driven)

<img src="./assets/divider.svg" alt="" width="100%">

## 📄 License

MIT — feel free to use, fork, and build upon this project.

<div align="center">

<br>

![Made with Love](https://img.shields.io/badge/Made%20with-%E2%9D%A4%20-F43F5E?style=for-the-badge)
![Final Year Project](https://img.shields.io/badge/Final-Year%20Project-2026-E2B340?style=for-the-badge&logo=graduationcap&logoColor=black)

<sub>Built as a Final Year Project · MetaModels © 2026</sub>

</div>
