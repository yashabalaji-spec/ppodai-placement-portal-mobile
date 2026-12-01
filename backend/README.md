# Independent PPODAI mobile API

This service is separate from the PPODAI website and its backend. It uses its own PostgreSQL database and never calls the website API or database. No user accounts or credentials are seeded by the migrations.

## API contract

Base path: `/v1`

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/health` | Process health check |
| `POST` | `/auth/sessions` | Authenticate identifier/password and create a server session |
| `POST` | `/auth/sessions/refresh` | Rotate the one-time refresh token |
| `DELETE` | `/auth/sessions/current` | Revoke the session associated with the submitted refresh token |
| `GET` | `/auth/me` | Return the active account and server-assigned role/department |
| `POST` | `/auth/password-resets` | Queue a reset code email using a generic response |
| `POST` | `/auth/password-resets/complete` | Verify a reset code, replace the password, and revoke all sessions |
| `GET/PATCH` | `/student/profile` | Read or update the authenticated student's unlocked profile |
| `GET/POST` | `/student/profile-corrections` | Read current correction request or submit one |
| `GET/POST` | `/student/resumes` | List or generate a server-stored resume draft |
| `GET` | `/student/drives` | List published drives and server-calculated eligibility/deadline state |
| `POST` | `/student/drives/{driveId}/registrations` | Register an eligible student before the server deadline |
| `GET` | `/student/registrations` | List the authenticated student's placement applications |
| `GET/POST` | `/student/opt-outs` | Submit or review the student's opt-out records |
| `GET/POST` | `/student/off-campus-offers` | Submit or review the student's off-campus offers |
| `GET/POST` | `/student/bonds` | Read assigned bond terms or accept them |
| `GET/PATCH/PUT` | `/student/notifications*` | Read inbox, mark in-app notices read, and update preferences |
| `GET/PATCH` | `/hod/profile-corrections*` | Review requests for the HOD's assigned department |
| `GET/PATCH` | `/fpc/students*` | Review and lock profiles in the FPC's assigned department |
| `GET/POST` | `/spc/notices` | Send and review notices limited to the SPC's department |
| `GET/POST` | `/companies`, `/pcc/companies` | List or add company records |
| `GET/POST` | `/pcc/drives` | List or create drives with server-side deadline and department rules |
| `GET/PUT` | `/pcc/drives/{driveId}/reminder-policy` | Configure 0–3 backend reminder offsets |
| `GET/PATCH` | `/pcc/drives/{driveId}/registrations*` | Review and lock drive applications |
| `GET` | `/pcc/analytics` | Department and drive-level analytics for oversight roles |
| `GET` | `/pcc/notification-deliveries` | Review in-app/email delivery records |
| `GET` | `/pcc/exports/registrations.csv` | Produce a formula-safe Excel-compatible CSV registration export |
| `GET` | `/pcc/exports/registrations.xlsx?driveId=...` | Produce a real OOXML workbook; unavailable attendance/resume-file data is identified in a notes sheet |
| `GET` | `/hr/screening-reports` | List screening reports owned by the HR account |
| `GET/POST` | `/mock/hr/candidates`, `/mock/hr/jobs` | Non-production synthetic candidate fixtures and in-memory job descriptions |
| `POST/PATCH` | `/mock/hr/candidates/{candidateId}/evaluations`, `/mock/hr/candidates/{candidateId}/stage` | HR-only deterministic mock scoring and validated ATS stage history |
| `GET` | `/mock/hr/exports/evaluations.xlsx` | HR-only workbook export of in-memory mock evaluations |
| `GET` | `/mock/attendance/drives`, `/mock/attendance/drives/{driveId}/attendance` | Synthetic drive/attendance fixtures; HOD reads are department-scoped |
| `POST/PATCH` | `/mock/attendance/drives/{driveId}/attendance/scans`, `/mock/attendance/attendance/{recordId}` | PCC/leadership barcode-entry check-in with duplicate prevention and authorized corrections |
| `GET` | `/mock/attendance/drives/{driveId}/attendance/export.xlsx` | Role-scoped synthetic attendance workbook |

Login request:

```json
{
  "identifier": "account ID or USN",
  "password": "account password",
  "portalMode": "placement_cell",
  "selectedRole": "pcc",
  "departmentCode": "CSE",
  "rememberMe": false
}
```

`selectedRole` and `departmentCode` are untrusted login hints. The API authenticates the account and returns only its provisioned role and department. For HOD, the selected department must match the provisioned account. The website's “Management” option is represented as the existing `faculty_mgmt` role. The four portal modes and their role constraints are validated on the server.

Access tokens are signed HS256 JWTs with a 10-minute lifetime. Refresh tokens are opaque, stored only as SHA-256 digests, rotated on every refresh, and revoked on password reset/logout. “Remember me” selects a bounded 30-day server session; the default is 1 day. The client must store refresh tokens in the OS secure credential store and keep access tokens in memory.

## Database

Apply `migrations/001_mobile_auth.sql` and then `migrations/002_mobile_placement_domain.sql` manually to a **new, isolated development/test database** before starting the API. This repository does not run migrations automatically. Do not point either migration at the website database. A controlled migration process and a separate production database must be provisioned before release.

The authentication migration seeds exactly ten role codes and twelve department codes; the domain migration creates the mobile placement records, notification ledger and reminder claims. Neither migration creates accounts or student profiles. The app uses the twelve-code mobile department list; it has not been reconciled with the website's differing branch taxonomy. Do not seed production data until the institution confirms the canonical mapping.

## Configuration

Set these variables in the backend deployment secret manager or an untracked local environment file. Do not commit credentials:

| Variable | Requirement |
|---|---|
| `DATABASE_URL` | URL for the new mobile-auth PostgreSQL database |
| `DATABASE_SSL` | `true` for verified TLS; `false` only for isolated local/test databases |
| `ACCESS_TOKEN_SECRET` | At least 32 bytes of unpredictable secret material |
| `RESET_OTP_HMAC_KEY` | Base64 encoding of a randomly generated 32-byte key |
| `RESET_OTP_ENCRYPTION_KEY` | Separate base64 encoding of a randomly generated 32-byte key |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Institution-approved email delivery account; TLS is required in production |
| `PORT` | Optional HTTP listen port (defaults to `4000`) |
| `NODE_ENV` | Set to `production` in production; this enforces database and SMTP TLS |
| `ENABLE_MOCK_HR_WORKFLOWS` | Optional; set to `true` only for non-production to mount synthetic HR/ATS routes |
| `ENABLE_MOCK_ATTENDANCE_WORKFLOWS` | Optional; set to `true` only for non-production to mount synthetic attendance routes |

The API refuses to start when required settings are missing or invalid. Reset codes are generated server-side, stored as HMACs for verification, encrypted in the email outbox until delivery, expire after 10 minutes, allow at most five attempts, and are never returned by the API or logged. The outbox retries delivery and records delivered/failed status. The background notification worker schedules eligible-drive reminders and retries email deliveries even when the mobile app is closed. SMTP acceptance is recorded as `sent`, not as provider-confirmed delivery. WhatsApp and push are not configured; enabling either currently returns an explicit unavailable error.

## Current implementation boundaries

- Student self-registration, phone verification, identity proofing, and account/profile provisioning are not implemented. Accounts and student profiles must be provisioned through a separately approved process.
- The native registration form has an explicitly labelled in-process development mock for contact OTP UX and validation. It does not send SMS/email, persist registration across app restarts, create credentials, or allow sign-in. Its generated codes are intentionally visible only because this is a mock; never use this adapter in production.
- Resume generation currently stores a profile-derived JSON draft. PDF generation, file upload, download, and private object storage are not implemented.
- PCC has both the existing formula-safe CSV export and a real OOXML `.xlsx` registration export. The current schema has no attendance records or private downloadable resume files; the workbook marks these as not recorded/unavailable rather than inventing links. Other requested report variants remain outstanding.
- An opt-in non-production HR mock workflow provides synthetic candidate fixtures, in-memory job descriptions, deterministic rule scoring, guarded ATS stage transitions/history, and an evaluation XLSX. It is not connected to real student records, does not persist across backend restarts, and is not Gemini evaluation. Production HR candidate assignment and persisted evaluation workflows remain unimplemented.
- An opt-in non-production attendance mock uses synthetic barcode identifiers, prevents duplicate check-ins, preserves correction history, restricts HOD views/edits to their assigned department, and generates a mock attendance XLSX. It is manual keyboard-entry only (no camera scanner), volatile, and not connected to actual drive registrations.
- Notification delivery currently supports in-app and email only. WhatsApp, FCM/APNs push, provider callbacks, and delivery-confirmation updates require approved providers and configuration.
- Role workspaces exist for all ten roles, but Admin user management and several staff workflows remain incomplete.
- The mobile app cannot authenticate against a live database until the two migrations are applied to a separate database and approved accounts are provisioned.

## Run locally

1. Provision an isolated local PostgreSQL database and an SMTP test account. Do not use production credentials or data.
2. Apply both migrations in order to that local database.
3. Configure the variables above outside source control (`DATABASE_SSL=false` and `SMTP_SECURE=false` are allowed only for isolated local services). Set `ENABLE_MOCK_HR_WORKFLOWS=true` only when intentionally testing synthetic HR fixtures.
4. Run `npm install`, `npm test`, `npm run build`, and `npm start` from this directory.

For a production deployment, replace the in-process IP rate limiter with a shared distributed limiter, configure monitoring/alerting for failed outbox rows, run the API behind HTTPS, and provision a managed secret store and tested database backups. No migration or production database connection has been run as part of this implementation.
