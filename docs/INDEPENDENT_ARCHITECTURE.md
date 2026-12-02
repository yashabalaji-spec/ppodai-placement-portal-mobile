# Independent PPODAI Mobile Architecture and Implementation Plan

## Non-negotiable independence

- Keep the existing website and its backend as a separate, unchanged project. No mobile runtime dependency, shared deployment, shared database, or required website availability.
- The mobile client calls only the new mobile API. No WebView, website cookie scraping, or direct database/provider access.
- Use a separate production database, credentials, migrations, file bucket, API origin, and deployment pipeline. Business rules may be reimplemented after review; website data and migrations are not copied.
- Keep deadlines, eligibility, registrations, locks, permissions, reminder schedules, notification state, and audit records server-authoritative. The device may cache non-critical display data, but cache is never an authorization or deadline source.

## Proposed system

```text
React Native Community CLI app
  ├─ navigation and role-specific screens
  ├─ typed API client + OpenAPI-generated/validated DTOs
  ├─ secure OS credential store for refresh credentials
  └─ short-lived presentation cache (no authoritative placement state)
                 │ HTTPS, versioned REST API
                 ▼
Independent TypeScript API service ───── PostgreSQL (new database)
  ├─ authentication and authorization       ├─ domain records
  ├─ validation and transactional workflows ├─ role/dept constraints
  ├─ exports and report endpoints            └─ audit/delivery ledger
  ├─ private file upload/download grants
  └─ outbox enqueue
                 │
                 ├── Redis-backed durable queue/scheduler + worker
                 ├── private object storage for resumes/attachments
                 ├── email provider
                 ├── WhatsApp Business provider
                 └── APNs/FCM push delivery
```

Recommended implementation baseline: React Native Community CLI with TypeScript (existing scaffold); a separately deployed Node.js/TypeScript API using a typed REST/OpenAPI contract; PostgreSQL as the system of record; a durable queue and independent worker for reminders/retries; and private object storage for documents. Provider and hosting choices require owner approval. Do not connect the new service to the existing website database or MongoDB.

## Mobile app modules

1. **Authentication and onboarding:** create student account; verified email and phone challenges; login, reset, logout, remember-me/session controls; role bootstrap from server.
2. **Student profile:** personal/academic details, bachelor's/master's information, skills/projects/internships/achievements, GitHub/LinkedIn, profile lock and correction requests.
3. **Resume:** build from server-validated profile data, preview/download/share a generated document; keep the authoritative version and metadata server-side.
4. **Placement drives:** published drive list/detail, server-calculated eligibility, registration deadline/countdown, custom questions, submit/update/withdraw per policy, confirmation and lock state.
5. **Offers and consent:** opt-out, off-campus offer submission, bond review/acceptance, evidence/status, and privacy notices.
6. **Notifications:** in-app inbox, push registration, email/WhatsApp preference and delivery status, unread state, retry/support state.
7. **Role workspaces:** Admin, Faculty Management, Principal, Placement Dean, HOD, PCC, FPC, SPC, Student, HR; menu visibility improves UX only and does not authorize requests.
8. **Operational screens:** PCC analytics, reminder controls, notification audit, and authorized HR/PCC Excel exports.

Use secure device storage (iOS Keychain / Android Keystore-backed storage) for refresh credentials, never AsyncStorage or browser localStorage for tokens or critical placement records. Clear sensitive cached views on logout/account switch. Keep API base URLs environment-configured, with production HTTPS and certificate/transport policy reviewed before release.

## Authentication and authorization

- Prefer the institution's approved OIDC provider with Authorization Code + PKCE if available. If not available, implement a distinct mobile session API with server-side credential verification and verified contact challenges; do not reuse the website's cookie-only login endpoint.
- Issue short-lived access credentials and rotating, revocable refresh credentials. Store only refresh credentials in OS-protected storage; keep access credentials in memory where practical. Bind refresh rotation to a session/device record, detect reuse, and revoke on logout, password reset, account disablement, or suspected compromise.
- “Remember me” selects an explicitly bounded session policy on the server; it is not an unlimited device token.
- Use generic password-reset responses, short-lived one-time challenges, attempt limits, resend cooldowns, expiry, replay prevention, and out-of-band delivery. Never return OTPs or recovery secrets in API responses or logs.
- Enforce role, department, object ownership, and field-level permissions on every API operation and export. Derive student identity and department from authenticated records, not client-supplied USN/role/department. Recheck authorization inside database transactions for writes.
- Maintain append-only security/audit events for privilege changes, profile corrections, drive changes, deadline changes, registrations, opt-out/offer/bond decisions, exports, and notification-policy changes.

### Proposed authorization principles

| Role | Minimum proposed scope |
|---|---|
| Admin | Explicitly assigned system administration; elevated actions require audit and, where appropriate, re-authentication. |
| Faculty Management | Approved institution-wide oversight only; no implicit authority to alter student records. |
| Principal | Approved institution-wide reports/approvals; sensitive candidate data minimized. |
| Placement Dean | Placement governance and approved cross-department drive workflows. |
| HOD | Own department students and profile-correction decisions only. |
| PCC | Placement drives, reminder policy, placement analytics and approved exports. |
| FPC | Assigned department and approved faculty-coordinator workflows only. |
| SPC | Assigned department and constrained student notice audiences only. |
| Student | Own account, profile, registrations, offers, consent and notifications only. |
| HR | Candidates/fields explicitly authorized for the HR's assigned drive/company; no unrestricted student directory. |

The authentication foundation implements only the ten-role allowlist, one assigned role per user, basic auth permissions, and department-bound access to department metadata. Approve the full role-capability matrix before adding workflow permissions or role administration. The website's 15-branch convention must not be silently mapped to the requested 12 departments.

## Proposed API contract inventory

The implemented backend currently prefixes routes with `/api/v1`; the table below remains a broader design target. Exact fields, error codes, pagination, idempotency behavior, and response schemas belong in an OpenAPI document before expanding the contract. All write routes validate input server-side and return stable error codes; IDs are opaque and ownership is checked on every read/write.

| API group | Proposed endpoints | Server behavior |
|---|---|---|
| Auth | `POST /auth/student-registrations`; `POST /auth/verification/email/start`; `POST /auth/verification/email/confirm`; `POST /auth/verification/phone/start`; `POST /auth/verification/phone/confirm`; `POST /auth/sessions`; `POST /auth/sessions/refresh`; `DELETE /auth/sessions/current`; `POST /auth/password-resets`; `POST /auth/password-resets/complete`; `GET /me` | Rate limits, verification state, refresh rotation/revocation, session audit, generic recovery response. No registration role supplied by the client. |
| Student profile | `GET /me/profile`; `PATCH /me/profile`; `POST /me/profile-correction-requests`; `GET /me/profile-correction-requests/current`; `GET /hod/profile-correction-requests`; `PATCH /hod/profile-correction-requests/{requestId}` | Own-profile field allowlist, lock checks, department-bound HOD decisions, history and audit. |
| Resume | `POST /me/resumes`; `GET /me/resumes`; `GET /me/resumes/{resumeId}/download` | Validate required profile data; render/store privately; authorize owner; use short-lived download grants. |
| Drives | `GET /drives`; `GET /drives/{driveId}`; `POST /drives`; `PATCH /drives/{driveId}`; `GET /drives/{driveId}/eligibility`; `GET /drives/{driveId}/questions` | Role-filtered publication, deadline and timezone, eligibility based on server records, department scoping, write audit. PCC/Dean/Admin drive operations subject to approved matrix. |
| Registration | `POST /drives/{driveId}/registrations`; `GET /me/registrations`; `PATCH /me/registrations/{registrationId}/answers`; `POST /me/registrations/{registrationId}/withdrawals`; `POST /me/registrations/{registrationId}/lock` | Student-only, own-record checks; transaction locks/rechecks deadline and eligibility at commit; idempotency key; immutable transition/audit history. Registration and application locking must be defined separately. |
| Opt-out, offer, bond | `POST /me/placement-opt-outs`; `POST /me/off-campus-offers`; `GET /me/off-campus-offers`; `GET /me/bonds/{bondId}`; `POST /me/bonds/{bondId}/acceptances` | Explicit consent, validation, status history, secure attachment handling and server-generated timestamps. |
| Notifications | `GET /me/notifications`; `PATCH /me/notifications/{notificationId}/read`; `PUT /me/notification-preferences`; `POST /me/push-devices`; `DELETE /me/push-devices/{deviceId}`; `GET /me/notification-deliveries` | User-scoped inbox/device records; preferences; channel/provider delivery status; no sensitive content in lock-screen payloads. |
| Reminder controls | `GET /pcc/drives/{driveId}/reminder-policy`; `PUT /pcc/drives/{driveId}/reminder-policy` | PCC-only scoped policy; reminder count clamped/validated 0–3; only approved 24h/6h/2h offsets; update and enqueue are auditable/idempotent. |
| Analytics and exports | `GET /pcc/analytics`; `POST /exports/hr`; `POST /exports/pcc`; `GET /exports/{exportId}`; `GET /notification-audits` | Authorize dataset and fields before query/export; async large exports; expiring private download; audit requester, filters, rows, result, and download. |
| Role workspaces | Narrow role-specific list/detail/action routes under `/admin`, `/faculty-management`, `/principal`, `/placement-dean`, `/hod`, `/pcc`, `/fpc`, `/spc`, and `/hr` as approved | Avoid generic unrestricted “all students” endpoints. All reads and writes apply role, department, object, purpose, and field scope. |

### Reusable versus changed routes

- **Potentially reusable as business concepts, not as mobile endpoints:** drive list/create, own student profile read/update, correction request/review, notice audience behavior, companies, screening reports, and JD evaluation.
- **Must change or be replaced:** cookie/JWT website login/logout/reset, inconsistent response/error envelopes, profile/student directories lacking uniform department boundaries, drive create/list without operational registration deadlines, and demo notification/reminder behavior.
- **New required APIs:** student account enrollment and contact verification; refresh/session lifecycle; resume generation; registration/withdrawal/custom answers; opt-out; off-campus offers; bond acceptance; reminder policies and scheduler administration; delivery ledger/inbox/preferences; notification audit; role/department-scoped analytics; HR/PCC exports.
- **Never reuse as a mobile contract:** health/database diagnostics and test-student routes.

## Proposed independent data model

Use new, versioned migrations and foreign keys. All timestamps are `timestamptz`; store the IANA timezone used to interpret registration deadlines. Store audit and delivery history as append-only records where practical.

| Entity group | Proposed records and key relationships |
|---|---|
| Organization/access | `departments` (stable code and effective dates); `users`; separate `user_credentials`; `user_role_assignments`; `user_role_departments`; `auth_sessions`/hashed rotating refresh tokens; `verification_challenges`; `audit_events`. The current auth foundation permits one explicitly assigned role per user; client role claims are never authoritative. |
| Student | `student_profiles` keyed to user; `student_degrees` (degree level, institution, dates, result); `student_skills`; `student_projects`; `student_internships`; `student_achievements`; `student_links`; `profile_correction_requests`; optional `profile_lock_events`. |
| Documents | `resumes` and `attachments` store object key, owner, checksum, MIME/size, scan status and lifecycle metadata; file bytes stay in a private bucket, not public URLs. |
| Placement | `companies`; `drives`; `drive_departments`; `drive_eligibility_rules`; `drive_questions`/options; `registrations`; `registration_answers`; `registration_events`; `placement_opt_outs`; `off_campus_offers`; `bonds`/`bond_acceptances`; round/result records where approved. Unique constraints prevent duplicate active registration and conflicting decisions. |
| Notifications | `notification_templates`; `notification_preferences`; `push_devices`; `notifications`; `notification_deliveries` (channel, provider reference, attempt, status, timestamps, safe error category); `notification_outbox`; `reminder_policies`; `scheduled_jobs`. Delivery attempts are retained for audit without storing provider secrets or unnecessary message content. |
| HR/PCC operations | Scoped screening/evaluation jobs and results, export jobs with requester/filters/status/expiry, and analytics views/materializations. Every dataset is keyed to authorized drive/company/departments. |

### Database and deadline invariants

- Canonical role and department codes are controlled reference records; resolve the 12-vs-15 mapping before seeding.
- A drive's registration deadline is stored as a UTC instant plus the originating IANA timezone for display/audit. Reject ambiguous/invalid local date-time inputs; do not derive it from a phone clock.
- Every registration attempt is checked against current server time, drive status, student role, eligibility and department policy inside one transaction. Recheck immediately before commit and use an idempotency key to handle retries.
- The scheduler creates jobs from committed drive/policy state and uses a unique key such as `(drive_id, reminder_offset, recipient_id, channel)` to avoid duplicates. Worker delivery is at-least-once with provider idempotency where supported; record every attempt and terminal status.
- A 0–3 PCC setting determines the approved number of reminder events, drawn only from the allowed 24h/6h/2h offsets. Define behavior for deadlines created/changed inside an offset window and for already delivered reminders.
- Registration close is enforced by API/database transaction logic even if the worker, app, or notification provider is unavailable. The scheduler reminds; it never grants registration.

## Development phases

| Phase | Deliverables and exit criteria |
|---|---|
| 0. Governance and decisions | Confirm the 12-department list/mapping, role-capability matrix, auth provider, student verification sources, notification vendors/consent, file retention, Excel fields, timezone, exports, and acceptance owners. Keep website unchanged. |
| 1. Contracts and threat model | OpenAPI v1; error/pagination/idempotency conventions; data classification/retention; abuse model; architecture decisions; security review; test fixtures. No production data. |
| 2. Independent backend foundation | New service/repository deployment, separate database/credentials, migrations, health/observability, role/dept policy helpers, audit/outbox, secret management and CI. |
| 3. Authentication and student core | Verified student onboarding, sessions/remember-me, reset/logout, profile/degrees/links, correction requests, secure documents and resume generation. |
| 4. Drives and registration | Drive CRUD/deadlines/questions/eligibility; atomic registration, answers, opt-out, withdrawal and locking; concurrency and deadline enforcement proven before UI launch. |
| 5. Notifications and automation | Inbox/push devices, email/WhatsApp adapters, durable worker, 24/6/2 reminder policies, PCC 0–3 controls, retries, callbacks and delivery audit. |
| 6. Role workspaces and reporting | Workflows for all ten roles, HOD/FPC/SPC department scopes, PCC analytics, HR/PCC exports, export audit and privacy review. |
| 7. Mobile integration and release | Native navigation/forms/accessibility; API integration; device tests; store/security review; staged rollout, monitoring, recovery and support runbooks. Website continues independently throughout. |

## Testing and release plan

- **Unit:** validators, eligibility, department scope, state transitions, deadline/timezone conversion, notification offset/count rules, report field allowlists, and role policy.
- **API/database integration:** every endpoint's auth/role/department/object scope; own-vs-other student access; transaction rollback; duplicate/idempotent registration; correction approval; migration upgrade/rollback on an isolated test database.
- **Deadline/concurrency:** requests before/at/after deadline, simultaneous final-slot registrations, server clock boundaries, timezone/DST cases, drive deadline changes, retries, worker outage, duplicate job delivery, and provider timeout callbacks.
- **Notification:** email/WhatsApp/push provider sandbox, consent and preference suppression, attempt histories, delivery/failure/unknown status, retry caps, duplicate suppression, safe content, and admin audit visibility.
- **Mobile:** Android/iOS builds; role-based navigation does not substitute for API guards; token rotation/logout/reset; app kill/restart; offline cache behavior; expired sessions; deep links; accessibility; upload/download; no secret/PII leakage in logs or analytics.
- **Exports/analytics:** role/department restrictions, field minimization, injection-safe spreadsheet cells, large export lifecycle, expiring links, audit and data retention.
- **Security/release:** dependency and static scans, secret scan plus full Git history scan, TLS verification, rate limiting, abuse testing, backup/restore drill, permission matrix, privacy review, and signed release artifact checks. Do not publish while sensitive keys or machine-specific paths remain in repository history.

## Current repository/release status

The current implementation phase adds the native common login/session flow, protected placeholders for all ten roles, and the independent authentication API/schema. The mobile app uses OS-secure refresh-token storage; backend roles, department scopes, and session status are reloaded from PostgreSQL. Remaining website workflows and dashboards are tracked in [FEATURE_PARITY_TRACKER.md](./FEATURE_PARITY_TRACKER.md) and are not implemented in this phase.

The authentication foundation uses a standalone mobile password credential store because no institutional identity provider was approved in this phase. Confirm this choice before production launch; an approved OIDC/SSO requirement would need its own flow. It assigns one role per account pending policy approval for multi-role users.

The mobile API requires a separately created PostgreSQL database and dedicated credentials. Do not apply migrations until the operator has created and verified that mobile-only database; no website database, migration, API, or data is used. SMTP reset delivery must be configured before password recovery is available. The Android release build no longer falls back to the debug signing key: it remains unsigned unless all release-signing values are supplied through the local environment.

The requested GitHub repository was not found by exact-name repository search; this environment has no configured Git remote and no GitHub CLI command. Therefore no repository was created and no push was attempted. Before public publication, sanitize the full Git history: the current base history tracks `android/app/debug.keystore`, and an earlier README contained a machine-specific absolute path. The path has been replaced in the working tree and ignore rules exclude environment files and common private key/certificate formats, but ignore rules do not remove tracked files or erase prior history. No commit or push is authorized as part of this phase.

Do not push the existing history as-is. After the owner chooses a safe history strategy and provides GitHub authentication/tool access, create the exact repository name `ppodai-placement-portal-mobile` and publish only after reviewing the sanitized commit set and the existing uncommitted scaffold changes.
