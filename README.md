# Meridian

## Local setup (Phase 1)

```bash
npm install
cp .env.example .env     # SQLite file at prisma/dev.db
npm run db:push          # create tables
npm run db:seed          # 120 days of demo data (re-runnable)
npm run dev              # http://localhost:3000
npm test                 # unit tests (vitest)
```

Switching to PostgreSQL later: change the datasource `provider`/`DATABASE_URL` in `prisma/schema.prisma` and `.env`.
All insights shown are observational and non-diagnostic.
