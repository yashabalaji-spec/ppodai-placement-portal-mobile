# GAT PPODAI Mobile

Independent React Native Community CLI app with a separate Express/TypeScript API and PostgreSQL database. The mobile app does not use the PPODAI website's API, database, authentication, sessions, or source code. No website data is included.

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

### Local UI demonstration (development builds only)

The login screen provides a **Local demo accounts** picker only in development builds. Each account uses the shared demo-only password shown in the picker. These sessions are memory-only and use fictional `.invalid` data through an in-process mock API; they do not call the backend, use the website, persist tokens, or send email/SMS/WhatsApp. Registration has a separate local simulation code (`000000`) and does not create an account. Restarting Metro resets demo data.

The automated UI walkthrough uses Appium with its Android UIAutomator2 driver. Install Appium once:

```powershell
npm install --global appium
appium driver install uiautomator2
```

Start an Android 35+ emulator and run the following in separate PowerShell terminals from the repository root:

```powershell
# Terminal 1
npm start

# Terminal 2
appium --address 127.0.0.1 --port 4723

# Terminal 3, after the emulator has booted
npm run typecheck
Set-Location .\android
.\gradlew.bat assembleDebug
Set-Location ..
adb install -r .\android\app\build\outputs\apk\debug\app-debug.apk
npm run android

# Terminal 4, once the app is on the login screen
node .\scripts\demo-walkthrough.mjs
```

The walkthrough writes its execution report, screenshots, and supported video segments to `demo-output\`. It exercises the available role workspaces and explicitly records workflows that are not implemented in the local demo. It uses only fictional local demo accounts and does not require a database or communication-provider credentials.

To skip video recording on a memory-constrained emulator, run `$env:DEMO_RECORD_VIDEO='0'; node .\scripts\demo-walkthrough.mjs` in Terminal 4. Restart Metro before a repeat run to reset the in-memory demo fixtures.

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
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Optional mail delivery settings; password reset returns unavailable until all required SMTP settings are configured |

Mobile configuration is only `API_BASE_URL` in the root `.env.example`. The mobile binary contains no backend signing/database secrets; refresh tokens are stored using the OS secure credential store.

## Authentication API

All endpoints are under `/api/v1`:

| Endpoint | Purpose |
|---|---|
| `POST /auth/login` | Sign in with an assigned student USN, staff login ID, or registered account email and password; role is derived server-side |
| `POST /auth/refresh` | Rotate the session refresh token; the mobile client renews short-lived access tokens before expiry |
| `POST /auth/logout` | Revoke the refresh-token session |
| `POST /auth/password-reset/requests` | Request a one-time email reset token (generic accepted response when SMTP is configured) |
| `POST /auth/password-reset/completions` | Set a new password with an unexpired, single-use token |
| `GET /me` | Return the authenticated user's server-derived role and permissions |
| `GET /departments/:departmentCode` | Return department metadata only when authorized by role and department scope |
| `GET /health` | Development/operations check of API and database connectivity |

The current permission model assigns exactly one role per user. HOD, PCC, FPC, SPC, and Student accounts require an explicit assignment to one or more of the twelve approved departments. No legacy website branch mapping is applied. The production role screens remain development previews; the deeper legacy workflows are reachable only through the explicitly labeled local demo mode described above.

## Validation

```powershell
npm run typecheck
npm test -- --runInBand
npm run lint
Set-Location .\backend
npm run typecheck
npm test
```

See the [master feature-parity tracker](./docs/FEATURE_PARITY_TRACKER.md), [migration inventory](./docs/MIGRATION_INVENTORY.md), and [independent architecture plan](./docs/INDEPENDENT_ARCHITECTURE.md).
