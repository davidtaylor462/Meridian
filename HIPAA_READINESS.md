# HIPAA readiness: what is still required before real patients

Meridian is **not HIPAA compliant today**, and nothing in this repository makes it so. Phase 5 adds application-level
safeguards (below). Compliance also depends on infrastructure, contracts and organisational process that code cannot
provide. This list is the gap between "hardened prototype" and "safe to onboard real patients". Have counsel and a
qualified security reviewer confirm it; this is an engineering checklist, not legal advice.

## What the application already does (Phase 5)
- Per-user isolation: every record carries a `userId`, every query and write is scoped by the session user, and a
  client-supplied user id is ignored. Verified against a real database in `src/server/user-data.int.test.ts`.
- Signed, httpOnly session cookie, `proxy.ts` rejects anonymous API calls, state-changing privacy routes check `Origin`.
- AES-256-GCM encryption of free text (`notes`, `surgicalHistory`, `familyRisks`); production refuses to store it unencrypted.
- De-identification of everything sent to the AI service (names, contact details, record numbers, birth date -> age band).
- No raw health data in server logs (errors are logged by type, status and code only).
- Export, per-stream delete, full delete, account delete (cascade, no orphans), AI opt-out, timestamped consent.
- Security headers including a CSP with no third-party origins.

## Required before onboarding real patients

### 1. Database: SQLite -> managed PostgreSQL under a signed BAA
- SQLite is a local file with no access control, no encryption at rest, no point-in-time recovery.
- Move to managed PostgreSQL (e.g. a cloud provider's HIPAA-eligible service) **after signing the provider's BAA**.
- Enable storage encryption (KMS-managed keys), TLS-only connections, automated backups (encrypted, tested restore),
  private networking, least-privilege roles (the app role cannot drop tables), and row-level security as a second layer
  behind the existing `userId` scoping.
- Replace `prisma db push` with reviewed migrations. Plan the data migration and secure disposal of the SQLite file.

### 2. AI vendor: zero-data-retention or enterprise BAA
- Do not send PHI to any AI vendor without a BAA. Confirm the Anthropic arrangement that covers your use
  (zero data retention and/or an enterprise agreement with a BAA) and that the models and features in use are within scope.
- De-identification here is best-effort pattern matching. It does **not** catch every identifier (for example a clinician's
  name or a name in free narrative), and it cannot de-identify an uploaded PDF or image, which is sent as-is for lab
  extraction. Treat that upload path as PHI disclosure: it needs the BAA, or disable it (users can already turn AI off).
- Keep the "AI processing" opt-in default decision reviewed with counsel (opt-in vs opt-out).

### 3. Encrypted object storage for documents
- Uploaded lab PDFs/images are currently processed in memory and not stored. If originals are ever retained, use encrypted
  object storage under a BAA (per-object KMS keys, private buckets, short-lived signed URLs, virus scanning, retention rules).

### 4. Immutable audit logs
- Add an append-only audit trail: who (user/service), what (view, export, delete, consent, settings change, AI send),
  when, from where. **No health values in the log itself.** Ship to write-once storage (object lock / WORM) with
  alerting on anomalies (bulk export, repeated failed access). Retain per policy (HIPAA documentation: six years).

### 5. Real authentication and session management
- There is no login. Add a vetted provider (passwordless/OIDC) with MFA, account recovery, rate limiting and lockout,
  and mint the existing `meridian_session` cookie from it. Keep `MERIDIAN_DEMO_USER` unset outside development.
- Set `SESSION_SECRET` (32+ chars) and rotate it with a plan. Consider server-side session storage so sessions can be revoked.

### 6. Key management
- `ENCRYPTION_KEY` is a single environment variable. Move to a KMS/HSM, add key IDs to the `enc:v1:` envelope, and build
  rotation (re-encrypt on read/write). Back up keys separately from data; losing the key loses the data.
- Consider encrypting more than free text (lab names, dose, symptom triggers) or the whole database/volume.

### 7. Hosting and network
- Host on HIPAA-eligible infrastructure under a BAA; TLS 1.2+ everywhere; WAF and rate limiting; secrets in a secret manager;
  no health data in analytics, error trackers or CDNs (check every third-party script and SDK).
- Revisit the CSP: it keeps `'unsafe-inline'` for scripts and styles because of the Next.js app shell. A nonce-based CSP
  requires dynamic rendering of every page.

### 8. Organisational requirements (not code)
- Risk analysis, security policies, workforce training, incident response and breach-notification plan (60-day rule),
  business associate agreements with every subprocessor, minimum-necessary access, data retention and disposal policy,
  patient rights processes (access, amendment, accounting of disclosures), penetration test, and a named privacy/security officer.
- Confirm whether Meridian is a covered entity, a business associate, or neither for your deployment; state-level laws
  (for example consumer health data statutes) may apply even where HIPAA does not.

### 9. Product and clinical safety
- The Non-Diagnostic Health Notice and observational-only copy are guardrails, not a regulatory determination. If Meridian
  is ever positioned as influencing diagnosis or treatment it may be a regulated medical device (software as a medical device).
  Get a regulatory opinion before marketing claims or clinical use.

## Known gaps in the current implementation
- Provider names and free-form narrative names are not redacted before AI calls; uploaded documents are not de-identified.
- Deleting data removes it from the live database only; backups and any copies a vendor holds are outside this app's control.
- No rate limiting, no audit log, no MFA, and a single process-wide encryption key.
- Existing rows written before `ENCRYPTION_KEY` was set remain plaintext until they are next saved (they still read correctly).
