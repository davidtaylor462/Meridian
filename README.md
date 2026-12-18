# Meridian

**A midlife women's health intelligence app.** Meridian puts lab results, wearable data, symptom check-ins, medical
history and interventions (such as HRT) on one longitudinal timeline, then surfaces patterns in that data and turns them
into a one-page brief to take to a clinician.

> **Meridian is observational and non-diagnostic.** It describes patterns in what you record. It never diagnoses,
> never gives medical advice, and never recommends starting, stopping or changing a medication, hormone therapy,
> supplement or dose. It is **not HIPAA compliant yet**; see [HIPAA_READINESS.md](HIPAA_READINESS.md).

## What it does

| Area | What you get |
| --- | --- |
| **Unified timeline** (`/`) | Four tracks on one shared axis: biometrics (HRV, resting heart rate, sleep, deep sleep, temperature deviation), symptoms, labs and interventions. Range presets, metric toggles, hover detail, day history. |
| **Data ingestion** | Daily symptom check-in; lab report upload (PDF/image read by Claude into reviewable rows, or a built-in sample); wearable CSV import with a validated preview; add, end and change-dose for interventions. |
| **Intelligence cards** | Computed patterns over 30/90/120-day windows (wearable shifts, symptom frequency and triggers, lab trajectories, before/after an intervention). Each card cites the exact numbers behind it and offers **Inspect on Timeline**. Written by Claude when a key is set, otherwise by deterministic pattern cards. |
| **Clinician visit brief** (`/brief`) | Choose a timeframe and visit focus, get a one-page summary (context, HRT timeline, top symptoms, wearable baseline vs recent, key labs, 3-5 data-backed questions) and **Print / Save as PDF**. |
| **Privacy & data control** (`/settings`) | Download everything as JSON or per-stream CSV, delete one stream or everything (typed confirmation), delete the account, turn external AI processing off at any time. |

## Architecture

```mermaid
flowchart TB
  subgraph Browser
    UI["Next.js pages and client components<br/>Timeline, Insights, Brief, Settings, Consent gate"]
  end

  subgraph Edge["Next.js server"]
    Proxy["proxy.ts<br/>session check + cross-origin write block on /api/*"]
    Pages["Server components<br/>load data for the signed-in user"]
    API["Route handlers /api/*<br/>Zod validation, requireUser, userId scoping"]
    Actions["Server action<br/>updateProfile"]
  end

  subgraph Core["Domain logic (pure, unit-tested)"]
    Analytics["analytics.ts<br/>windows, shifts, correlations -> facts"]
    Insights["insights.ts<br/>grounding guard, deterministic cards"]
    Brief["brief.ts<br/>one-page brief builder"]
    Privacy["privacy.ts<br/>de-identification, safe error text"]
    Crypto["crypto.ts<br/>AES-256-GCM field encryption"]
  end

  DB[("SQLite via Prisma<br/>every row has a userId")]
  AI["Anthropic API<br/>insights, brief questions, lab extraction"]

  UI --> Proxy --> API
  UI --> Pages
  UI --> Actions
  Pages --> Core
  API --> Core
  Actions --> Crypto
  Core --> DB
  API --> DB
  Insights -. "only cited fact ids, de-identified" .-> AI
  Privacy -. "runs before every call" .-> AI
```

### How an AI-written insight stays honest

```mermaid
sequenceDiagram
  participant U as User
  participant R as /api/intelligence/analyze
  participant A as analytics.ts
  participant P as privacy.ts
  participant C as Claude
  participant G as Grounding guard
  participant D as Database

  U->>R: Refresh (window 30/90/120)
  R->>R: requireUser(consent) and read aiEnabled
  R->>A: computeAnalytics(timeline of this user)
  A-->>R: flat list of facts (id, label, value, unit, dates)
  alt AI is on and a key is set
    R->>P: de-identify profile context and strings
    P->>C: facts + rules, structured output (Zod schema)
    C-->>G: insights that cite fact ids
    G-->>R: keep only insights whose numbers, dates and ids match the cited facts and contain no diagnostic or treatment wording
  else AI is off, no key, refused, or nothing passed the guard
    R->>R: deterministic cards built from the same facts
  end
  R->>D: replace this user's insights for the window
  R-->>U: cards with citations and Inspect on Timeline
```

Claude never sees raw records. It receives a list of **facts** computed in code and may only cite them by id. The server
resolves the ids and drops any insight that cites an unknown id, writes a number or date that is not in its cited facts,
or uses diagnostic, causal or treatment-change language. With no API key, or with AI switched off, the deterministic cards
and questions are used, so the product works end to end without any AI.

### Data model

```mermaid
erDiagram
  User ||--o| MedicalProfile : has
  User ||--o{ Intervention : has
  User ||--o{ LabResult : has
  User ||--o{ WearableDailyMetric : has
  User ||--o{ SymptomLog : has
  User ||--o{ IntelligenceInsight : has
  User ||--o{ ConsentRecord : has

  User {
    string id PK
    boolean aiEnabled
  }
  MedicalProfile {
    string reproductiveStage
    int birthYear
    string surgicalHistory "encrypted"
    string familyRisks "encrypted"
    string notes "encrypted"
  }
  Intervention {
    string name
    string category
    string dose
    date startDate
    date endDate
    string notes "encrypted"
  }
  LabResult {
    date testDate
    string biomarker
    float value
    string flag
  }
  WearableDailyMetric {
    date date
    string source
    int hrv
    int rhr
  }
  SymptomLog {
    date date
    string symptomType
    int severity
    string notes "encrypted"
  }
  IntelligenceInsight {
    int windowDays
    string category
    string source "ai or deterministic"
  }
  ConsentRecord {
    string notice "notice version"
    date acceptedAt
  }
```

Every table cascades from `User`, so deleting an account leaves nothing behind.

## Tech stack

- **Framework:** Next.js 16 (App Router, `cacheComponents`, `proxy.ts`), React 19, TypeScript
- **UI:** Tailwind CSS v4, shadcn/ui (Base UI primitives), Recharts 3
- **Data:** Prisma 6 with SQLite (PostgreSQL is the intended production target)
- **Validation:** Zod 4 on every request body; CSV parsing with papaparse
- **AI:** Anthropic SDK, structured outputs validated with Zod (default model `claude-sonnet-5-5`)
- **Tests:** Vitest (unit, route and a real-SQLite integration suite)

## Getting started

```bash
npm install
cp .env.example .env        # then edit it, see below
npm run db:push             # create the tables
npm run db:seed             # demo user with 120 days of synthetic data (re-runnable)
npm run dev                 # http://localhost:3000
```

In development you are signed in automatically as the seeded demo user, and the first visit shows the
Non-Diagnostic Health Notice. Set `MERIDIAN_DEMO_USER=off` to test the signed-out state.

### Environment variables

| Variable | Required | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | yes | SQLite file, for example `file:./dev.db` |
| `ENCRYPTION_KEY` | production | 32 bytes as base64 or 64 hex (`openssl rand -base64 32`). Encrypts notes, surgical history and family risks. In development, unset means plaintext plus a warning. Keep it: losing it makes encrypted text unreadable. |
| `SESSION_SECRET` | production | 32+ characters (`openssl rand -base64 48`). Signs the session cookie. |
| `MERIDIAN_DEMO_USER` | no | Development only. `off` disables the automatic demo user. |
| `ANTHROPIC_API_KEY` | no | Enables written insights, brief questions and lab-report reading. Without it everything falls back to built-in pattern cards, and lab upload shows "Load sample report". |
| `MERIDIAN_INSIGHT_MODEL`, `MERIDIAN_EXTRACT_MODEL` | no | Override the default Claude model for insights and lab extraction. |

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server (needs `SESSION_SECRET` and `ENCRYPTION_KEY`; no demo user, so sign-in must be provided) |
| `npm test` | Run the whole test suite |
| `npm run lint` | ESLint |
| `npx tsc --noEmit` | Type-check |
| `npm run db:push` | Apply `prisma/schema.prisma` to the database |
| `npm run db:seed` | Reset the demo user's data to synthetic demo data |

## Project layout

```
prisma/               schema.prisma, seed.ts (demo user + synthetic story)
src/proxy.ts          session gate and cross-origin write block for /api/*
src/app/              pages (/, /brief, /settings) and route handlers (/api/*)
src/components/       timeline, insights, brief, ingest dialogs, settings, consent, ui (shadcn)
src/lib/              pure domain logic: analytics, insights guard, brief, privacy, crypto,
                      session/auth, schemas (Zod), CSV import, security headers
src/server/           server-only modules: Anthropic wrappers, export/delete, insight loading
docs/superpowers/     design specs and implementation plans for each phase
HIPAA_READINESS.md    what is still required before onboarding real patients
```

### API

All routes return `{ ok: true, data }` or `{ ok: false, code?, errors }`, require a signed-in user, and scope every
query by that user. Routes marked AI also need accepted consent and AI switched on.

| Route | Purpose |
| --- | --- |
| `POST /api/symptoms` | Save a day's check-in (replaces that date) |
| `POST /api/interventions` | Create, end or change the dose of an intervention |
| `POST /api/ingest/labs` | Save reviewed lab results |
| `POST /api/ingest/labs/extract` | Read a PDF/image lab report (AI) |
| `POST /api/ingest/wearables` | Import validated wearable rows |
| `POST /api/intelligence/analyze` | Refresh insights for a window (AI, with fallback) |
| `POST /api/brief` | Build the clinician brief (AI questions, with fallback) |
| `GET /api/privacy/export` | JSON export, or `?format=csv&stream=labs` and similar |
| `POST /api/privacy/delete` | Delete a stream, all health records, or the account |
| `POST /api/privacy/settings` | Turn AI processing on or off |
| `POST /api/privacy/consent` | Record acceptance of the current health notice |

## Privacy and security

- **Isolation:** every record has a `userId`; every query and write is scoped to the signed-in user, and a user id sent by the client is never read.
- **Sessions:** signed, httpOnly cookie. Meridian has **no login provider yet**: whatever signs a person in only has to set that cookie.
- **Encryption at rest:** AES-256-GCM for free-text fields; production refuses to store them unencrypted.
- **De-identification:** names, emails, phones, record numbers, addresses and birth dates are removed before any text goes to the AI; birth year becomes a five-year age band. Uploaded lab PDFs/images are sent as the document itself, which the consent notice states.
- **Logging:** errors are logged by type, status and code only, never with health data.
- **Headers:** CSP with no third-party origins, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, HSTS in production.
- **Control:** export, per-stream and full delete, account delete (cascade, no orphans), AI opt-out, timestamped consent.

## Testing

```bash
npm test
```

Covers the analytics maths, the grounding guard, de-identification and encryption, every API route (including 401s,
ownership and AI opt-out), and a real temporary SQLite database for isolation, export and cascade deletes.

## Project history

Built in phases, each with a design doc in `docs/superpowers/specs/` and a plan in `docs/superpowers/plans/`:

1. **Timeline dashboard** with seeded perimenopause data
2. **Unified four-track interactive timeline**
3. **Data ingestion:** lab extractor, wearable CSV, check-ins, interventions
4. **Health intelligence engine** and printable clinician brief
5. **Privacy, security and compliance hardening**

## Limitations

Meridian is a prototype, not a medical device and not a HIPAA-compliant service. SQLite, the single environment-variable
encryption key, the absence of a login provider and audit logs, and best-effort de-identification all need to change
before real patients use it. The full list is in [HIPAA_READINESS.md](HIPAA_READINESS.md).
