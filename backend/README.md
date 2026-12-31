# Independent PPODAI mobile API

This service is separate from the PPODAI website and its backend. It uses its own PostgreSQL database and never calls the website API or database. No user accounts or credentials are seeded by the migrations.

## API contract

Base path: `/api/v1`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Process health check |
| `POST` | `/auth/login` | Authenticate identifier/password and create a server session |
| `POST` | `/auth/refresh` | Rotate the one-time refresh token |
| `POST` | `/auth/logout` | Revoke the session associated with the submitted refresh token |
| `GET` | `/me` | Return the active account and server-assigned role/department |
| `GET` | `/departments/{departmentCode}` | Read a department only when allowed by the server-assigned role |
| `POST` | `/auth/password-reset/requests` | Send a password-reset token by email using a generic account response |
| `POST` | `/auth/password-reset/completions` | Verify a reset token, replace the password, and revoke all sessions |
| `GET/POST` | `/admin/staff` | Admin-only staff listing and invitations through existing role assignments |
| `POST` | `/auth/student-registrations` | Create a pending student registration and send college-email and phone OTPs |
| `GET` | `/auth/student-registrations/{registrationId}` | Read verification progress for a pending registration |
| `POST` | `/auth/student-registrations/{registrationId}/verify-email` | Verify the college-email OTP |
| `POST` | `/auth/student-registrations/{registrationId}/verify-phone` | Verify the phone OTP with MSG91 |
| `POST` | `/auth/student-registrations/{registrationId}/resend` | Resend an OTP to the email or phone channel |
| `GET/PUT/PATCH` | `/student/profile` | Read, submit, or edit the authenticated student's profile and portfolio |
| `POST` | `/student/resumes` | Validate a resume draft for a verified student |
| `POST` | `/student/resumes/pdf` | Generate a resume PDF for a verified student |
| `GET` | `/student/resume/preview` | Build a resume preview from the student's PostgreSQL profile |
| `POST` | `/student/resume/download-link` | Create a two-minute, single-use PDF download link |
| `GET` | `/downloads/resume/{token}` | Consume a hashed single-use token and download the PDF |
| `GET` | `/student/drives` | List drives with department, CGPA, backlog, and school-mark eligibility |
| `POST` | `/student/drives/{driveId}/registrations` | Apply with validated custom answers and required bond acceptance |
| `POST` | `/student/drives/{driveId}/withdrawal` | Withdraw an unlocked application while registration is open |
| `GET/POST/PUT/PATCH` | `/pcc/drives` and `/pcc/drives/{driveId}` | Create, edit, publish, close, reopen, or cancel scoped drives |
| `GET` | `/drives` | List placement drives |
| `POST` | `/drives/registrations` | Register an eligible, FPC-approved student before the server deadline |
| `POST` | `/fpc/students/{userId}/verification` | Approve or reject a student profile within the assigned department |
| `POST` | `/student/profile-corrections` | Submit a profile correction request |
| `PUT` | `/student/notification-preferences` | Update notification preferences |
| `PUT/POST` | `/pcc/drives/{driveId}/reminder-policy`, `/pcc/drives/{driveId}/reminders` | Configure or queue development-only drive reminders |
| `GET` | `/pcc/analytics` | Development placement analytics for authorized oversight roles |
| `GET` | `/pcc/notification-audit` | Read the current notification audit response |
| `POST` | `/pcc/exports/registrations` | Produce an OOXML registration workbook from the supplied authorized data |
| `POST` | `/hr/exports/candidates` | Produce an OOXML candidate workbook for authorized HR/placement roles |
| `GET` | `/hr/candidate-sources` | HR-only read-only search of verified student snapshots sourced from PostgreSQL |
| `POST` | `/hr/candidates` | HR-only creation of a MongoDB ATS record from a student snapshot |
| `GET` | `/hr/candidates` | HR-only list of MongoDB ATS candidates and their screening history |
| `GET/POST/PATCH` | `/hr/jobs` and `/hr/jobs/{jobId}/status` | HR-only list/create and activate/close MongoDB job descriptions |
| `POST` | `/hr/candidates/{candidateId}/evaluations` | HR-only deterministic screening evaluation stored in MongoDB |
| `PATCH` | `/hr/candidates/{candidateId}/stage` | HR-only transactional ATS stage transition and history |
| `GET/POST` | `/hr/screening-reports` | HR-only list/create persisted screening report snapshots |
| `GET` | `/hr/exports/evaluations.xlsx` | HR-only evaluation workbook generated from MongoDB |
| `POST` | `/hr/exports/evaluations.xlsx/link` | Create a two-minute, single-use HR workbook download link |
| `GET` | `/hr/exports/evaluations.xlsx/download/{token}` | Consume the one-time link and download the workbook |
| `POST` | `/pcc/exports/notification-audit` | Produce an OOXML notification audit workbook |
| `POST` | `/drives/{driveId}/registration-window/check` | Check a drive registration window |

Login request:

```json
{
  "identifier": "account ID or USN",
  "password": "account password",
  "rememberMe": false
}
```

The API derives role and department scope from the provisioned account; the client cannot select or override them.

Access tokens are signed HS256 JWTs with a 10-minute lifetime. Refresh tokens are opaque, stored only as SHA-256 digests, rotated on every refresh, and revoked on password reset/logout. “Remember me” selects a bounded 30-day server session; the default is 1 day. The client must store refresh tokens in the OS secure credential store and keep access tokens in memory.

## Database

The current migration runner discovers numbered files under `src/db/migrations`; this implementation includes migrations `001` through `006`. Migration `006_notification_email_queue.sql` adds recipient-level email deliveries, claim/retry fields and a unique key to prevent duplicate queued email deliveries. It is additive and follows migration `005`. `npm run migrate` applies pending migrations; it is not run automatically at server startup. The older `backend/migrations` files are not used by this runner. Check migration status and target the isolated `ppodai-development` branch before applying pending migrations. No database connection or migration was run for this email integration.

The authentication migration seeds exactly ten role codes and twelve department codes; the domain migration creates the mobile placement records, notification ledger and reminder claims. Neither migration creates accounts or student profiles. The app uses the twelve-code mobile department list; it has not been reconciled with the website's differing branch taxonomy. Do not seed production data until the institution confirms the canonical mapping.

## Demo-account seeding

The demo roster is kept outside tracked source at `backend/.demo-users.local.json`; it contains plaintext passwords and is ignored by Git. Protect the file and remove it after the approved seed run. The seeder does not print passwords or password hashes.

Set `DEMO_SEED_BRANCH=ppodai-development`, `DEMO_SEED_ALLOWED_DATABASE_HOST` to the exact development Neon hostname, and `DEMO_SEED_ALLOWED_DATABASE_NAME=neondb` in the local backend environment. The development hostname fingerprint and database name are also pinned in source, so environment allowlist values cannot override the target. The command refuses production mode, non-Neon targets, any hostname other than the pinned development endpoint, production-like target names, and any branch label other than `ppodai-development`. It also checks the connected database name before proceeding.

`npm run seed:demo` runs a read-only preview. Writes require the explicit `--execute` flag: `npm run seed:demo -- --execute`. The run uses the existing auth tables and `hashPassword` helper, writes each account and its assignments/profile atomically within a transaction, and verifies every expected role and department assignment. Existing account data is never updated; an existing Admin is preserved.

The roster's student USN prefixes map to existing department codes as follows: `AD`→`AIDS`, `AE`→`AE`, `AI`→`AIML`, `CI`→`CS-AIML`, `CS`→`CSE`, `CV`→`CV`, `EC`→`ECE`, `EE`→`EEE`, `IS`→`ISE`, `MB`→`MBA`, and `ME`→`ME`. HOD identifiers map to their matching existing code; `CSE(AIML)` maps to `CS-AIML`. These mappings are checked against the live `departments` table, and any matching existing student-profile mappings must agree. Student profiles store only the supplied USN/name and the department; `batch` and `admission_year` are derived from the USN year segment. PCC is scoped to CSE as explicitly approved for this roster. Any unresolved or contradictory mapping stops the run before writes.

## Configuration

Set these variables in the backend deployment secret manager or an untracked local environment file. Do not commit credentials:

| Variable | Requirement |
|---|---|
| `DATABASE_URL` | URL for the new mobile-auth PostgreSQL database |
| `DATABASE_SSL` | `true` for verified TLS; `false` only for isolated local/test databases |
| `JWT_ACCESS_SECRET` | At least 32 bytes of unpredictable secret material |
| `TOKEN_HASH_SECRET` | Separate secret of at least 32 characters for token and rate-limit hashes |
| `STUDENT_REGISTRATION_OTP_HMAC_KEY` | Separate base64 encoding of a randomly generated 32-byte key for registration OTPs and destination rate-limit identifiers |
| `STUDENT_COLLEGE_EMAIL_DOMAINS` | Comma-separated exact allowlist of institution-approved college email domains |
| `SMTP_HOST` | Required to enable SMTP delivery; provider hostname |
| `SMTP_USER`, `SMTP_PASSWORD` | Required with `SMTP_HOST`; provider credentials, stored only in backend environment/secret storage |
| `SMTP_FROM` | Required with `SMTP_HOST`; valid sender email address |
| `SMTP_PORT` | Optional; defaults to `587` (commonly STARTTLS) |
| `SMTP_SECURE` | Optional; defaults to `false` for STARTTLS; use `true` for implicit TLS, commonly port `465` |
| `SMTP_REQUIRE_TLS` | Optional; defaults to `true`. Must remain `true` in production. Set `SMTP_SECURE=false` with `SMTP_REQUIRE_TLS=true` for enforced STARTTLS. |
| `SMS_OTP_PROVIDER` | `msg91` for live SMS; `mock` is only for local/test environments |
| `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID` | Required by the backend when `SMS_OTP_PROVIDER=msg91`; keep them in the deployment secret manager |
| `API_PORT` | Optional HTTP listen port (defaults to `4000`) |
| `AUTH_LOGIN_RATE_LIMIT`, `AUTH_RESET_RATE_LIMIT` | Per-window authentication and password-reset limits |
| `CORS_ORIGINS`, `TRUST_PROXY` | CORS allowlist and explicit proxy-trust setting |
| `HR_MONGODB_URI`, `HR_MONGODB_DATABASE` | Optional paired HR-only Atlas settings; URI must use TLS-enabled `mongodb+srv`. Missing settings disable HR persistence and return an explicit `503`, never mock data. |
| `NODE_ENV` | Set to `production` in production; this enforces TLS and real provider configuration |

The API refuses to start when required settings are missing or invalid. Configure the approved institution email domains explicitly; registration rejects addresses outside that exact allowlist. Production requires `SMS_OTP_PROVIDER=msg91`; the development mock provider accepts `000000` and must never be enabled in production. Student registration sends its six-digit college-email OTP using Nodemailer/SMTP and sends the phone OTP through MSG91. The email OTP HMAC, expiry, attempt count, resend limits and destination rate limits remain PostgreSQL-backed. Both contact channels must verify before account activation. If SMTP is not configured in development, registration reports `emailSent: false`; resend returns a generic `503 email_provider_unavailable`. The backend cleanup worker removes expired pending requests and old destination-rate-limit hashes. Contact verification is not institutional identity proof; the FPC profile review remains a separate authorization gate.

The MSG91 adapter targets the OTP v5 send, retry, and verify APIs. Confirm the current request parameters and response schema against the institution's MSG91 account/API documentation, and complete an approved provider sandbox test before enabling live registration; the public docs page did not expose its rendered endpoint details during this implementation. Configure the MSG91 account, approved OTP template, India DLT registration, sender ID/template bindings, and transactional SMS permissions before release. Never place MSG91 credentials in the mobile client or source control.

Password reset uses the active authentication service's cryptographically random token, HMAC storage, 15-minute expiry and one-time PostgreSQL completion. Nodemailer sends the reset token directly; sender failures are audited with a safe reason and the token is invalidated. The endpoint keeps the generic accepted response for missing accounts and SMTP send failures. Admin staff invitations use this same reset flow for password setup; there is no second active reset implementation.

Placement notifications and due drive reminders enqueue recipient-specific email deliveries inside PostgreSQL transactions. The worker claims queue records with `FOR UPDATE SKIP LOCKED`, sends through the configured SMTP transport, retries with bounded exponential backoff (up to five attempts), and records `sent` only after SMTP accepts the message. An SMTP `sent` status is not a provider-confirmed inbox delivery. A unique database index prevents duplicate email jobs per notification recipient. The worker runs only when SMTP is configured, is stopped on server shutdown, and does not log email bodies, OTPs, tokens, SMTP credentials or raw provider errors. WhatsApp and push are not configured.

Admin staff invitations use the existing authentication tables and password-hashing helper. The server creates a random password that is never returned or logged, assigns the requested role and department scope transactionally, and sends password setup through the existing reset-email flow when configured. Admin and Student cannot be invited through this endpoint; duplicates return a conflict, and existing accounts are never updated.

## Current implementation boundaries

- Student self-registration now uses the independent mobile API, email delivery, and the configured SMS OTP provider. Account creation requires both contact checks; pending registration state is database-backed but the native form currently keeps its registration ID in memory only, so app restart recovery is not implemented. Live signup requires configured providers and an isolated backend deployment.
- Contact checks do not prove that the applicant is the rightful owner of an institutional identity. The profile remains locked and placement workflows require separate FPC verification.
- Students can edit their unlocked PostgreSQL profile, multiple portfolio entries, school marks, and career summary. Verified profile data builds a readable resume preview and PDF. Download links store only a hash, expire after two minutes, and can be consumed once; the PDF is streamed without persisting a file.
- Placement drives, shared companies, registrations, answers, and bond acceptance remain PostgreSQL-owned. Drive updates and question changes are blocked after any application exists; PCC updates are restricted to assigned departments. Eligibility is checked in listings and transactional registration, and withdrawal/re-application follows registration-window and application-lock rules.
- PCC has both the existing formula-safe CSV export and a real OOXML `.xlsx` registration export. The current schema has no attendance records or private downloadable resume files; the workbook marks these as not recorded/unavailable rather than inventing links. Other requested report variants remain outstanding.
- HR ATS code uses the official MongoDB Node.js driver and the `hr_job_descriptions`, `hr_candidates`, `hr_screening_evaluations`, `hr_candidate_stage_history`, `hr_screening_reports`, and `hr_export_download_tokens` collections. The HR service uses the existing auth system and rejects non-HR roles. Candidate snapshots are selected from verified, active PostgreSQL student profiles; PostgreSQL accounts and profiles are not copied or modified. Shared company records remain PostgreSQL-owned. Atlas connectivity and persistence across backend restarts have not been verified; configure the paired `HR_MONGODB_URI` and `HR_MONGODB_DATABASE` settings before exercising HR APIs. No mock fallback is used when MongoDB is unavailable.
- An opt-in non-production attendance mock uses synthetic barcode identifiers, prevents duplicate check-ins, preserves correction history, restricts HOD views/edits to their assigned department, and generates a mock attendance XLSX. It is manual keyboard-entry only (no camera scanner), volatile, and not connected to actual drive registrations.
- Notification delivery currently supports in-app and SMTP email. WhatsApp, FCM/APNs push, provider callbacks, and delivery-confirmation updates require approved providers and configuration.
- Role workspaces remain available for all ten roles. Admin staff listing/invitation is active and uses the existing auth system.
- The mobile app requires the configured backend and any pending reviewed migrations. Student self-registration creates a student account only after both contacts verify; staff can be invited by Admin and set a password through the existing reset flow.

## Run locally

1. Provision an isolated local PostgreSQL database and an SMTP test account. Do not use production credentials or data.
2. Configure the variables above outside source control (`DATABASE_SSL=false` and `SMTP_REQUIRE_TLS=false` are allowed only for isolated local/test SMTP services). For normal provider submission use port 587 with `SMTP_SECURE=false` and `SMTP_REQUIRE_TLS=true`, or port 465 with `SMTP_SECURE=true`. Keep `SMS_OTP_PROVIDER=mock` for local tests; automated tests do not contact MSG91 or SMTP. To exercise HR APIs, supply the approved TLS-enabled Atlas URI and HR database name; do not use credentials in source control.
3. After reviewing the migrations, run `npm run migrate` only against that isolated database.
4. Run `npm install`, `npm test`, `npm run test:legacy`, `npm run typecheck`, and `npm run build` from this directory. `npm test` runs Vitest suites; `npm run test:legacy` runs the additional Node test-runner suites in `src/tests`.

For a production deployment, replace the in-process IP rate limiter with a shared distributed limiter, configure monitoring/alerting for failed outbox rows, run the API behind HTTPS, and provision a managed secret store and tested database backups. No migration or production database connection has been run as part of this implementation.
