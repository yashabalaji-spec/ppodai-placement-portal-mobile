# GAT PPODAI Mobile

Independent React Native Community CLI app with a separate Express/TypeScript API. PostgreSQL owns authentication and all non-HR placement workflows; MongoDB Atlas owns HR recruitment records. The mobile app does not use the PPODAI website's API, database, authentication, sessions, or source code. No website data is included.

## Requirements

- Node.js 22.11 or newer and npm
- PostgreSQL 14 or newer
- Android Studio/Android SDK for Android; Xcode and CocoaPods for iOS

## Backend and fresh local database

Create a dedicated database and login in a local PostgreSQL installation. Do not point `DATABASE_URL` at the website database:

```powershell
psql -U postgres
```

In the `psql` prompt, create a role, set its password using PostgreSQL's hidden password prompt, and create the new database:

```sql
CREATE ROLE ppodai_mobile LOGIN;
\password ppodai_mobile
CREATE DATABASE ppodai_mobile OWNER ppodai_mobile;
\q
```

Configure and run the independent backend:

```powershell
Set-Location .\backend
Copy-Item .env.example .env
```

Edit `backend\.env` locally. Set `DATABASE_URL` to the new `ppodai_mobile` database and replace both secret placeholders with different, independently generated random values of at least 32 characters. Keep `.env` private and untracked. If the database password has URL-special characters, URL-encode it in `DATABASE_URL`.

```powershell
npm install
npm run migrate
npm run dev
```

The API listens on `http://localhost:4000` by default. `GET /api/v1/health` checks both the API and database connection. `npm run migrate:status` reports migration state without applying migrations.

### Create the first Admin account

After migrations have completed, create the first Admin using the one-time bootstrap script. It accepts no role parameter and refuses to run once an Admin role assignment exists. In a separate PowerShell terminal:

```powershell
Set-Location .\backend
$env:BOOTSTRAP_ADMIN_IDENTIFIER = Read-Host "Admin login ID"
$env:BOOTSTRAP_ADMIN_EMAIL = Read-Host "Admin email"
$env:BOOTSTRAP_ADMIN_NAME = Read-Host "Admin display name"
$securePassword = Read-Host "New Admin password" -AsSecureString
$env:BOOTSTRAP_ADMIN_PASSWORD = [System.Net.NetworkCredential]::new("", $securePassword).Password
try {
  npm run admin:create
} finally {
  Remove-Item Env:BOOTSTRAP_ADMIN_IDENTIFIER, Env:BOOTSTRAP_ADMIN_EMAIL, Env:BOOTSTRAP_ADMIN_NAME, Env:BOOTSTRAP_ADMIN_PASSWORD -ErrorAction SilentlyContinue
  Remove-Variable securePassword -ErrorAction SilentlyContinue
}
```

Use an institution-approved, unique password and deliver it to the Admin through an approved secure channel. Do not add these values to `.env`, source control, or logs.

## Mobile app

Set up the Android emulator or physical device, then from the repository root:

```powershell
Copy-Item .env.example .env
npm install
npm run android
```

The sample Android emulator URL (`10.0.2.2`) points to the host machine. For a physical device, change `API_BASE_URL` in the local `.env` to the development machine's LAN address. Start the backend separately. The signed-out app's **Backend diagnostics** screen displays the health endpoint connection status only in development builds.

The Android debug build requires a local development signing key. If `android\app\debug.keystore` is absent, create one with the Android development-only defaults below; `.keystore` files are ignored by Git:

```powershell
keytool -genkeypair -v -storetype JKS -keystore android\app\debug.keystore -storepass android -alias androiddebugkey -keypass android -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Android Debug,O=Android,C=US" -noprompt
```

For iOS, configure the local API address, install CocoaPods dependencies with `bundle exec pod install` from `ios`, then run `npm run ios` from the repository root.

Android release builds are unsigned by default. To sign locally or in a protected CI environment, provide all of `ANDROID_RELEASE_STORE_FILE`, `ANDROID_RELEASE_STORE_PASSWORD`, `ANDROID_RELEASE_KEY_ALIAS`, and `ANDROID_RELEASE_KEY_PASSWORD` through environment variables and keep the keystore outside source control. The release build never uses the debug signing key.

## Environment variables

Backend variables are documented with placeholders in [backend/.env.example](./backend/.env.example):

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Connection string for the new mobile-only PostgreSQL database |
| `DATABASE_SSL` | Enable TLS for PostgreSQL; required in production |
| `JWT_ACCESS_SECRET` | Private signing secret for short-lived access tokens |
| `TOKEN_HASH_SECRET` | Separate private HMAC key for refresh/reset token hashes |
| `API_PORT` | API listen port (default `4000`) |
| `CORS_ORIGINS` | Allowed development origins; native clients normally send no browser origin |
| `TRUST_PROXY` | Enable only when deployed behind a configured trusted proxy |
| `AUTH_LOGIN_RATE_LIMIT` | Login attempts per IP per 15-minute window |
| `AUTH_RESET_RATE_LIMIT` | Reset requests per IP per hour |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Required together to enable real SMTP delivery; configure in backend environment/secret storage, never the mobile app |
| `SMTP_PORT` | Optional SMTP port; defaults to `587` |
| `SMTP_SECURE` | Optional implicit TLS setting; `false` for STARTTLS, `true` for implicit TLS |
| `SMTP_REQUIRE_TLS` | Optional; defaults to `true` and is mandatory in production |
| `HR_MONGODB_URI`, `HR_MONGODB_DATABASE` | Optional paired, TLS-enabled MongoDB Atlas settings for HR-only recruitment records; never place these in the mobile app |

Mobile configuration is only `API_BASE_URL` in the root `.env.example`. The mobile binary contains no backend signing/database secrets; refresh tokens are stored using the OS secure credential store.

## Authentication API

All endpoints are under `/api/v1`:

| Endpoint | Purpose |
|---|---|
| `POST /auth/login` | Sign in with assigned identifier and password; role is derived server-side |
| `POST /auth/refresh` | Rotate the session refresh token |
| `POST /auth/logout` | Revoke the refresh-token session |
| `POST /auth/password-reset/requests` | Request a one-time email reset token (generic accepted response when SMTP is configured) |
| `POST /auth/password-reset/completions` | Set a new password with an unexpired, single-use token |
| `GET /me` | Return the authenticated user's server-derived role and permissions |
| `GET /departments/:departmentCode` | Return department metadata only when authorized by role and department scope |
| `GET /health` | Development/operations check of API and database connectivity |

The current permission model assigns exactly one role per user. HOD, PCC, FPC, SPC, and Student accounts require an explicit assignment to one or more of the twelve approved departments. No legacy website branch mapping is applied. Role workspaces use the active authenticated API; PostgreSQL manages student profiles, companies, drives, eligibility, applications, resumes, and staff invitations. HR recruitment data is isolated in MongoDB Atlas.

## Validation

```powershell
npm run typecheck
npm test -- --runInBand
npm run lint
Set-Location .\backend
npm run typecheck
npm test
```

See the [historical feature-parity audit](./docs/FEATURE_PARITY_TRACKER.md), [migration inventory](./docs/MIGRATION_INVENTORY.md), and [independent architecture plan](./docs/INDEPENDENT_ARCHITECTURE.md).

## Neon PostgreSQL development database

The non-HR backend uses PostgreSQL. The configured development database is the Neon project branch named `ppodai-development` (database `neondb`). Do not point local development at the production branch.

1. Copy `backend/.env.example` to `backend/.env`.
2. In the Neon console, open project `still-art-23153567`, select branch `ppodai-development`, and copy its connection string. Put that value in `DATABASE_URL`. Keep `DATABASE_SSL=true` for Neon.
3. Generate three different secrets for `JWT_ACCESS_SECRET`, `TOKEN_HASH_SECRET`, and `STUDENT_REGISTRATION_OTP_HMAC_KEY` (for example, use `openssl rand -base64 32` three times).
4. Install backend dependencies from the `backend` directory with `npm ci`.
5. Run `npm run migrate:status` to verify the migration ledger before applying reviewed pending migrations. Migration `005_profile_resume_drive_completion.sql` adds profile/resume-download fields and optional drive eligibility/bond fields; it has not been applied as part of the patch integration.
6. Start the API with `npm run dev`.
7. For the Android emulator, keep the mobile app's root `.env` `API_BASE_URL` set to `http://10.0.2.2:4000/api/v1`. For a physical phone, use the development computer's LAN IP address instead.

Never commit `backend/.env` or put a real Neon connection string in a shared ZIP or source repository. Email delivery and live database behavior require approved development configuration. Do not run migrations or seeders against production. HR remains outside this PostgreSQL integration.

## Development workflow walkthrough

This project does not create PGlite databases, demo accounts, or demo drives automatically. Use only the approved `ppodai-development` database branch and configured MongoDB Atlas development database.

1. Review migration status and confirm the development target before applying any pending migration. The patch integration added migration `005_profile_resume_drive_completion.sql`; it has not been applied here.
2. For the supplied demo roster, keep `backend/.demo-users.local.json` private and ignored. `npm run seed:demo` performs a read-only preview; writes require the explicit `npm run seed:demo -- --execute` command. The seeder has additional pinned development-target checks; do not run it against production.
3. Sign in as an existing Admin. Admin can invite staff through the authenticated workflow; invitees set their password using the existing reset flow.
4. An authorized PCC creates or selects a PostgreSQL-owned company, then creates a drive with its department scope, eligibility rules, registration window, and any custom questions or bond terms.
5. An FPC verifies eligible student profiles. Students complete their unlocked profile, review drive eligibility, accept any required bond terms, answer required questions, and apply. The backend rechecks eligibility and the registration window when saving the application.
6. HR accesses verified student snapshots and manages jobs, candidate stages, evaluations, and reports in MongoDB Atlas. Student accounts/profiles and shared companies remain PostgreSQL-owned; HR API failure does not switch to mock data.

No demo roster has been seeded and no database or migration was accessed during this patch integration.
