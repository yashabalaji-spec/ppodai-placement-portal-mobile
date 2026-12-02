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
| `POST` | `/auth/password-reset/requests` | Queue a reset code email using a generic response |
| `POST` | `/auth/password-reset/completions` | Verify a reset token, replace the password, and revoke all sessions |
| `POST` | `/auth/student-registrations` | Create a pending student registration and send college-email and phone OTPs |
| `GET` | `/auth/student-registrations/{registrationId}` | Read verification progress for a pending registration |
| `POST` | `/auth/student-registrations/{registrationId}/verify-email` | Verify the college-email OTP |
| `POST` | `/auth/student-registrations/{registrationId}/verify-phone` | Verify the phone OTP with MSG91 |
| `POST` | `/auth/student-registrations/{registrationId}/resend` | Resend an OTP to the email or phone channel |
| `GET/PUT` | `/student/profile` | Read or update the authenticated student's profile |
| `POST` | `/student/resumes` | Validate a resume draft for a verified student |
| `POST` | `/student/resumes/pdf` | Generate a resume PDF for a verified student |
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

The current migration runner loads `src/db/migrations/001_auth_foundation.sql`, `src/db/migrations/002_student_placement_foundation.sql`, and `src/db/migrations/003_student_self_registration.sql`. Run it only against a **new, isolated development/test database** after review. `npm run migrate` applies pending migrations; it is not run automatically at server startup. The older `backend/migrations` files are not used by this runner. Do not connect any migration command to the website database. Migration `003` adds temporary registration/verification state and destination-based delivery limits; no migration has been applied as part of this work.

The authentication migration seeds exactly ten role codes and twelve department codes; the domain migration creates the mobile placement records, notification ledger and reminder claims. Neither migration creates accounts or student profiles. The app uses the twelve-code mobile department list; it has not been reconciled with the website's differing branch taxonomy. Do not seed production data until the institution confirms the canonical mapping.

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
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Institution-approved email delivery account; TLS is required in production |
| `SMS_OTP_PROVIDER` | `msg91` for live SMS; `mock` is only for local/test environments |
| `MSG91_AUTH_KEY`, `MSG91_OTP_TEMPLATE_ID` | Required by the backend when `SMS_OTP_PROVIDER=msg91`; keep them in the deployment secret manager |
| `API_PORT` | Optional HTTP listen port (defaults to `4000`) |
| `AUTH_LOGIN_RATE_LIMIT`, `AUTH_RESET_RATE_LIMIT` | Per-window authentication and password-reset limits |
| `CORS_ORIGINS`, `TRUST_PROXY` | CORS allowlist and explicit proxy-trust setting |
| `NODE_ENV` | Set to `production` in production; this enforces TLS and real provider configuration |

The API refuses to start when required settings are missing or invalid. Configure the approved institution email domains explicitly; registration rejects addresses outside that exact allowlist. Production requires `SMS_OTP_PROVIDER=msg91`; the development mock provider accepts `000000` and must never be enabled in production. Student registration creates no account until both the college-email OTP and MSG91 phone OTP are verified by the backend. OTPs expire after 10 minutes, verification is attempt-limited, resends are rate-limited, and account creation starts with an FPC-pending profile. The backend cleanup worker removes expired pending requests and old destination-rate-limit hashes. Contact verification is not institutional identity proof; the FPC profile review remains a separate authorization gate.

The MSG91 adapter targets the OTP v5 send, retry, and verify APIs. Confirm the current request parameters and response schema against the institution's MSG91 account/API documentation, and complete an approved provider sandbox test before enabling live registration; the public docs page did not expose its rendered endpoint details during this implementation. Configure the MSG91 account, approved OTP template, India DLT registration, sender ID/template bindings, and transactional SMS permissions before release. Never place MSG91 credentials in the mobile client or source control.

Reset codes are generated server-side, stored as HMACs for verification, encrypted in the email outbox until delivery, expire after 10 minutes, allow at most five attempts, and are never returned by the API or logged. The outbox retries delivery and records delivered/failed status. The background notification worker schedules eligible-drive reminders and retries email deliveries even when the mobile app is closed. SMTP acceptance is recorded as `sent`, not as provider-confirmed delivery. WhatsApp and push are not configured; enabling either currently returns an explicit unavailable error.

## Current implementation boundaries

- Student self-registration now uses the independent mobile API, email delivery, and the configured SMS OTP provider. Account creation requires both contact checks; pending registration state is database-backed but the native form currently keeps its registration ID in memory only, so app restart recovery is not implemented. Live signup requires the unapplied `003` migration, configured providers, and an isolated backend deployment.
- Contact checks do not prove that the applicant is the rightful owner of an institutional identity. The profile remains locked and placement workflows require separate FPC verification.
- Resume generation currently stores a profile-derived JSON draft. PDF generation, file upload, download, and private object storage are not implemented.
- PCC has both the existing formula-safe CSV export and a real OOXML `.xlsx` registration export. The current schema has no attendance records or private downloadable resume files; the workbook marks these as not recorded/unavailable rather than inventing links. Other requested report variants remain outstanding.
- An opt-in non-production HR mock workflow provides synthetic candidate fixtures, in-memory job descriptions, deterministic rule scoring, guarded ATS stage transitions/history, and an evaluation XLSX. It is not connected to real student records, does not persist across backend restarts, and is not Gemini evaluation. Production HR candidate assignment and persisted evaluation workflows remain unimplemented.
- An opt-in non-production attendance mock uses synthetic barcode identifiers, prevents duplicate check-ins, preserves correction history, restricts HOD views/edits to their assigned department, and generates a mock attendance XLSX. It is manual keyboard-entry only (no camera scanner), volatile, and not connected to actual drive registrations.
- Notification delivery currently supports in-app and email only. WhatsApp, FCM/APNs push, provider callbacks, and delivery-confirmation updates require approved providers and configuration.
- Role workspaces exist for all ten roles, but Admin user management and several staff workflows remain incomplete.
- The mobile app cannot authenticate against a live database until all three migrations are applied to a separate database and the API/email/SMS providers are configured. Student self-registration creates a student account only after both contacts verify; staff accounts still require an approved provisioning process.

## Run locally

1. Provision an isolated local PostgreSQL database and an SMTP test account. Do not use production credentials or data.
2. Configure the variables above outside source control (`DATABASE_SSL=false` and `SMTP_SECURE=false` are allowed only for isolated local services). Keep `SMS_OTP_PROVIDER=mock` for local tests; tests do not contact MSG91.
3. After reviewing the migrations, run `npm run migrate` only against that isolated database.
4. Run `npm install`, `npm test`, `npm run test:legacy`, `npm run typecheck`, and `npm run build` from this directory.

For a production deployment, replace the in-process IP rate limiter with a shared distributed limiter, configure monitoring/alerting for failed outbox rows, run the API behind HTTPS, and provision a managed secret store and tested database backups. No migration or production database connection has been run as part of this implementation.
