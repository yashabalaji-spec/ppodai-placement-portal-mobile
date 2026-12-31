# PPODAI Mobile Migration Inventory

## Scope and preservation boundary

This is a static-source migration plan, not a production database inspection. The website source is a read-only reference and remains a separate project. Do not copy its runtime, environment files, deployment configuration, database, migrations, secrets, or user/demo data into the mobile repository. The mobile app must continue to work when the website is stopped.

The website's schema and migrations describe the provided source tree only; they do not prove that the live database has the same schema. Reconcile any future migration plan with the database owner before implementation. Never apply the website migrations to a new mobile database.

## Independent mobile migration sequence

These are mobile-backend migration files, not website migrations. The current backend migration runner reads `backend/src/db/migrations`; the older `backend/migrations` tree is not used by that runner. Apply these only in order and only to an approved development database after review. Migration state is environment-specific; check the migration ledger before applying anything. This patch integration did not connect to a database or apply migrations.

| Mobile migration | Responsibility |
|---|---|
| `backend/src/db/migrations/001_auth_foundation.sql` | Independent mobile accounts, roles, departments, password/session records and auth foundations. |
| `backend/src/db/migrations/002_student_placement_foundation.sql` | Mobile placement entities, profile verification state, applications, drives, notifications, delivery ledger and reminder claims. |
| `backend/src/db/migrations/003_student_self_registration.sql` | Pending student signup, email/phone verification state and keyed per-destination delivery limits; no account is created until both contact checks pass. |
| `backend/src/db/migrations/004_mobile_workflow_contract.sql` | Additive mobile workflow schema required by the active PostgreSQL-backed placement and profile API. |
| `backend/src/db/migrations/005_profile_resume_drive_completion.sql` | Career-summary and 10th/12th marks, optional drive eligibility/bond terms, bond acceptance timestamp, and hashed single-use resume-download tokens. Added during patch integration; not applied in this work. |
| `backend/src/db/migrations/006_notification_email_queue.sql` | Recipient-level email queue, retries and duplicate-delivery prevention. |
| `backend/src/db/migrations/007_profile_completion_fields.sql` | Diploma and career-experience JSON fields plus personal/academic profile JSON storage. |

## Existing source inventory and migration disposition

Paths in the first column are relative to the existing website root; destination paths are proposed relative to this mobile repository.

| Website source or area | Observed responsibility/status | Mobile/backend disposition |
|---|---|---|
| `server.ts` | Express API, cookie/JWT authentication, role gates, PostgreSQL operations, HR/Mongo reports, Vite hosting | Do not transplant the monolithic server. Use the route inventory below as a compatibility reference and implement a separately deployed, versioned mobile API with independent auth, database credentials, storage, and worker. |
| `src/types/index.ts` | Shared frontend role and placement domain types | Translate reviewed domain concepts into typed mobile DTOs and backend models. Do not use client types as authorization rules. Proposed mobile location: `src/types/`; backend contract is authoritative. |
| `database/schema.sql` | PostgreSQL tables for users, branches, students and their related records, companies, drives, applications, rounds/results, offers, profile-edit requests, SPC notices, and token revocations | Treat as a read-only legacy model. Design new migrations for the independent service; do not copy schema blindly. Add missing registration, verification, notification, deadline, consent, role-scope, audit, and delivery data. |
| `database/migrations/20261109_auth_token_revocations.sql` | Adds revocation records for website JWTs | Do not reuse tokens or table. Use revocable refresh-token/session records for the mobile API. |
| `database/migrations/20261109_spc_notices.sql` | Adds server-backed SPC notices | Reuse the audience behavior only after tests; create a new notice/audience schema with department scoping and delivery/audit records. |
| `src/services/noticeAudience.ts` | Normalizes SPC notice audiences and checks student visibility by branch/semester/USN | Candidate for a small, reviewed, independently tested domain-rule port. Enforce the same constraints on the backend; client filtering is not authorization. |
| `src/services/placementDriveService.ts` | Website-side drive service/validation | Reuse only independently verified business rules. Add server-owned registration cutoff and transactional eligibility/registration enforcement. |
| `src/services/jdMatcher.ts` | Heuristic JD skill extraction and student matching | Do not treat its score as an authoritative decision. Re-specify and test the scoring policy with placement/HR owners, document explainability and fairness limits, and run evaluation on the backend. |
| `src/services/pdfService.ts` | Generates an HR candidate shortlist PDF, not a student resume | Rebuild native resume creation and HR/PCC exports against server-owned, permission-filtered data. Generate files on the server or through an approved document pipeline. |
| `src/components/dashboards/*` | Role-specific website dashboards | Use as workflow references only. Rebuild screens with React Native navigation, accessibility, mobile layouts, loading/error/empty states, and server-enforced permissions. |
| Student portal, drive schedule, registration, and mailbox components | Mix of website UI and browser-held/demo state; registration and notification demos do not establish server persistence | Rebuild as native screens backed by the new API. Do not migrate browser-local registrations, deadlines, reminders, or notification state as if they were durable records. |
| `PCCEmailDispatcherConsole` and email/reminder UI | Demonstration/control UI; no durable backend scheduler or delivery ledger was found | Replace with PCC reminder-policy controls and server-side scheduled jobs, durable attempts, provider callbacks, and audit views. |
| HR portal / screening-report UI | Some screening/report operations are backed by API routes and MongoDB; dashboard presentation is partly demo-oriented | Keep approved HR workflows, but reimplement them over the independent backend and least-privilege endpoints. Do not connect the mobile app directly to MongoDB. |
| `src/data/*`, mock/backup/student data, database seed files | Mock or sample records; may contain personal or test-account data | Do not copy. Create synthetic fixtures with non-real identities and no production credentials. |
| Website styles, Vite configuration, and web-only assets | Browser UI implementation | Do not port CSS or Vite setup. Recreate design tokens in `src/theme/`. Verify ownership/permission before copying institutional logos or marks into `src/assets/`. |
| Website `package.json`, deployment files, `.env*`, local data files | Website-specific runtime/configuration; secret-bearing files may exist locally | Do not copy or expose. This repository's ignore rules now cover environment files and common private key/certificate formats; a history scan is still required before public publication. |
| Website tests for notice-audience behavior | Existing focused rule tests | Port behavior tests only after policy review; add mobile API contract, authorization, deadline-race, scheduler, and notification delivery tests. |

## Existing API inventory

The website API is not the mobile backend. Existing routes may be useful for requirement discovery, but mobile integration should target a new API origin and contract. The website uses cookie-based sessions; mobile must not scrape its UI or assume website cookies are a safe mobile credential.

| Existing website route | Current function | Mobile disposition |
|---|---|---|
| `POST /api/auth/login` | Website sign-in; sets a browser session cookie | Do not call from mobile. Implement a separate native auth/session contract. |
| `POST /api/auth/forgot-password` | Starts website password recovery | Do not call from mobile. Rebuild with generic anti-enumeration response, server-side challenge, throttling, and abuse controls. |
| `POST /api/auth/reset-password` | Resets the website account password | Do not call from mobile; define a new secure recovery flow. |
| `GET /api/auth/me` | Returns the authenticated website user | Replace with `GET /api/v1/me` on the independent API. |
| `POST /api/auth/logout` | Clears/revokes the website cookie/JWT | Replace with refresh-token revocation on `POST /api/v1/auth/logout`. |
| `POST /api/auth/role-preview` | Website role-preview functionality | Admin-only feature; do not expose as mobile role switching or treat preview as authorization. |
| `GET /api/companies` | Returns companies to selected website roles | New API may expose a filtered company list where a mobile workflow requires it. |
| `GET /api/spc/notices`, `POST /api/spc/notices` | SPC-authored notice list/create | Rebuild with department-constrained audience validation and immutable audit records. |
| `GET /api/student/notices` | Returns notices visible to the signed-in student | Rebuild; visibility must be calculated server-side from authenticated student identity. |
| `GET /api/drives` | Lists drives; some roles see published/department-filtered results | Rebuild and extend with eligibility, registration-open state, and deadline metadata. |
| `POST /api/drives` | PCC, Placement Dean, and Admin drive creation; current body has date/time but not a usable registration deadline | Rebuild as a new role-gated drive API with deadline timezone, registration policy, idempotency, and audit. |
| `GET /api/students` | Institutional student list for selected roles | Do not expose as a general mobile endpoint. Create narrow, paginated role/department-scoped views with field-level minimization. |
| `GET /api/student/profile`, `PUT /api/student/profile` | Student reads/updates own profile | Rebuild as authenticated `/v1/me/profile`; enforce field allowlists, profile-lock rules, and server validation. |
| `GET /api/student/profile-edit-request`, `POST /api/student/profile-edit-requests` | Student views/submits a correction request | Rebuild with immutable request history, duplicate/submission rules, and status notification. |
| `GET /api/hod/profile-edit-requests`, `PATCH /api/hod/profile-edit-requests/:requestId` | HOD reviews correction requests | Rebuild with a database-enforced department scope and audit every decision. |
| `GET /api/screening-reports` | Reads screening reports for authorized website roles | Rebuild as scoped HR/PCC report endpoints; never return unfiltered candidate data to other roles. |
| `POST /api/evaluate-jd` | Website JD/student evaluation | Rebuild as a server-side job with validated inputs, scoped candidate set, explainable result, and audit. |
| `GET /api/health`, `GET /api/db-health`, `GET /api/mongo-health` | Website health/diagnostic endpoints | Keep operational diagnostics private to the new service; never expose database diagnostics in the student app. |
| `GET /api/test-students` | Test-data-related website route | Do not implement in production mobile API. |

Existing response envelopes are inconsistent (`success`, entity collections, and message-only error bodies). Define a consistent, documented mobile response/error schema rather than carrying these inconsistencies forward. Existing route request/response details must be rechecked against source at implementation time.

## Supplementary ZIP audit

Treat `placement-portal-changes.zip` as a list of requested changes, not implementation evidence. Its registration/reminder behavior is described through browser-local state and does not establish server-side deadline enforcement, durable scheduled jobs, or notification delivery records. These requirements remain backend work in the independent service; do not migrate browser storage as authoritative data.

## Role and feature status at audit time

Status definitions: **server-backed** means a website API/database path was found; **browser-local/demo** means state is held or simulated in the website client; **partial** means only part of the end-to-end workflow exists; **UI only/missing** means no complete server workflow was found. These statuses describe source evidence, not production deployment.

| Role / feature | Website evidence and status | Mobile requirement |
|---|---|---|
| Admin | Role-aware API access and role preview exist; management/analytics/export coverage is incomplete. **Partial, partly server-backed.** | Mobile admin console only for explicitly approved administration, with strong auth, audit, and least privilege. |
| Faculty Management | Role-specific dashboards and broad read access exist; complete user/department management workflow is not evidenced. **Partial.** | Rebuild approved views and actions as explicit API permissions. |
| Principal | Role-specific dashboard/read access exists; full approvals/analytics are incomplete. **Partial.** | Read/action scope must be approved and auditable. |
| Placement Dean | Drive listing and drive creation are server-backed; broader workflow is incomplete. **Partial, server-backed for drives.** | Rebuild drive governance and authorized reports. |
| HOD | Department-specific correction-request review is server-backed; student/profile dashboards are partly supported, but `/api/students` needs strict HOD department scoping. **Partial with a security gap.** | Enforce row-level department scope in each query and test cross-department denial. |
| PCC | Drive creation, screening-report, and JD-evaluation routes exist; scheduling controls, reminder worker, delivery audit, exports, and analytics are incomplete. **Partial.** | Add PCC-owned policy controls, exports, analytics, and audited server-side reminders. |
| FPC | Role-gated dashboard/student access exists; complete department-restricted workflow is not evidenced. **Partial; scope requires tightening.** | Restrict every list/detail/export to assigned department and purpose. |
| SPC | Notice creation/list and student notice retrieval are server-backed; browser UI contains additional demonstration behavior. **Partial, notices server-backed.** | Preserve department-bound notice audience rules and add notification delivery status. |
| Student | Login, profile read/update, drive/notice reads, and profile-correction requests have server paths. Account self-creation, verified phone/email onboarding, placement registration, opt-out, off-campus offers, bond acceptance, custom questions, student resume generation, and registration/application lock are missing or browser-local. **Partial.** | All listed features become authenticated, server-persisted workflows; do not trust device state for deadlines or eligibility. |
| HR | Screening reports and JD evaluation have server paths; applicant exports, full offer workflow, and complete role-scoped dashboards are not evidenced. **Partial.** | Provide minimum-necessary candidate access, approved export fields, and audited report generation. |

Cross-cutting status:

| Requirement | Website status |
|---|---|
| Remember me / durable native session | Website cookie behavior exists; no mobile token/session API. **Missing for mobile.** |
| Email and phone verification | No complete self-service verification flow was found. **Missing.** |
| Email notifications | UI/demo behavior exists; durable delivery evidence is incomplete. **Partial/demo.** |
| WhatsApp notifications | No complete backend provider and delivery-ledger path found. **Missing.** |
| In-app notifications and delivery status | No unified durable notification/delivery model found. **Missing.** |
| Deadline enforcement and 24h/6h/2h reminders | Registration deadline column exists in the website schema, but drive creation does not persist/use it and no reliable server scheduler was found. **Partial schema only.** |
| PCC reminder control 0–3 | No complete persisted, authorized control found. **Missing.** |
| HR/PCC Excel export | No complete export API/workflow found. **Missing or UI-only.** |
| Student-only drive registration enforcement | No authoritative registration API was found; UI/local state is not enforceable. **Missing.** |
| PCC analytics dashboard | Some reports/evaluation data exist, but no complete PCC analytics API/export/dashboard data contract was found. **Partial/UI.** |
| Profile lock | A student `is_locked` field and correction-request logic exist; this is not equivalent to a complete application-lock workflow. **Partial.** |
| Resume generation | Existing PDF helper creates an HR candidate shortlist, not a student resume. **Missing.** |
| Master’s degree, GitHub/LinkedIn, bonds, custom application questions, off-campus offers | No complete end-to-end mobile-ready server workflow found. **Missing or partial fields only.** |

## Department model conflict to resolve

The mobile requirements specify 12 departments, while the website source has a 15-branch convention. Do not silently map or discard branch records. Before schema implementation, obtain an authoritative, versioned department/branch list and a reviewed old-to-new mapping, including treatment of historical students, aliases, and inactive branches. Keep departments as stable IDs/codes rather than UI labels.
