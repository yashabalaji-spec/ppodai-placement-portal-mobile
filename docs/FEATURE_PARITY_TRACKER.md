# PPODAI Mobile Feature-Parity Tracker

> **Historical audit:** The status rows below describe an earlier source-parity review and are not the current implementation status. The active PostgreSQL/MongoDB architecture and implemented endpoints are documented in the root and backend READMEs.

This tracker reconciles the website source inventory with the separate native mobile application. Status applies only to this repository's implementation and is not evidence that the feature exists in production. A row may be marked **TESTED** only after its listed behavior has passed the relevant test. “Not applicable” means the web-only mechanism is intentionally replaced, not that its user-facing purpose has been silently omitted.

Status values for this implementation pass: **COMPLETE**, **IN PROGRESS**, **MOCK IMPLEMENTED**, **NOT STARTED**, **BLOCKED**.
Separate evidence fields describe native UI, mock workflow, business logic, backend API, database persistence, external provider integration, and tests.

## Authentication, roles, and access

| ID | Website feature / requirement | Roles | Mobile equivalent and API | Data | Status | Test evidence |
|---|---|---|---|---|---|---|
| AUTH-01 | Common login entry points; role-aware user sign-in | All 10 | Native common login; `POST /auth/login` | users, user_credentials, roles, assignments | IMPLEMENTED | Login API and native signed-out rendering pass; role variants beyond Admin/HOD need integration coverage; confirm the four audited website entry modes do not represent distinct required flows |
| AUTH-02 | Role dashboards and role selection after sign-in | All 10 | Server-derived role and conditional protected navigation; `GET /me` | roles, assignments, sessions | IMPLEMENTED | Admin/HOD role derivation and role-selection rejection pass; all-role navigation matrix still needs tests |
| AUTH-03 | Password visibility, validation, invalid/disabled-account states | All 10 | Native validated login and explicit feedback | users, user_credentials | TESTED | Invalid body, wrong password, disabled account, no-role-selector, and password-visibility toggle tests pass |
| AUTH-04 | Remember-me and durable login session | All 10 | Bounded server session; OS-secure refresh-token storage and rotation | sessions, refresh history | TESTED | 30-day remembered TTL and native session-restoration/rotation tests pass |
| AUTH-05 | Forgot/reset password | All 10 | One-time expiring email token; `POST /auth/password-reset/requests` and `/completions` | reset requests, user_credentials | IMPLEMENTED | Expiry, single-use, session invalidation, and generic provider-failure response tests pass; live SMTP and response-time equalization are unverified |
| AUTH-06 | Logout and session/token revocation | All 10 | Native logout; `POST /auth/logout` | sessions, token history | TESTED | Logout revocation and protected-request denial pass |
| AUTH-07 | Backend role/permission enforcement | All 10 | Role and permission derived from PostgreSQL; protected API middleware | roles, assignments, audit | TESTED | Client role escalation rejected; unauthenticated/expired access denied; Admin/HOD API role checks pass |
| AUTH-08 | Department-bound access for HOD/PCC/FPC/SPC/Student | HOD, PCC, FPC, SPC, Student | Server-side department scope; department API denies out-of-scope requests | departments, user scopes | IMPLEMENTED | HOD own/other department and missing-scope login tests pass; other scoped roles need integration coverage |
| AUTH-09 | Self-service student registration and email/phone verification | Student | Backend registration, validation, verification challenge schemas and provider interfaces | users, verification challenges | IN PROGRESS | Valid/invalid registration route tests pass; OTP delivery and PostgreSQL persistence remain unconfigured |
| AUTH-10 | First secure Admin account | Admin | One-time CLI bootstrap; no client-settable role | users, roles, assignments, audit | IMPLEMENTED | Bootstrap uses hashed password, transaction, advisory lock, and audit; PostgreSQL execution not run |
| AUTH-11 | Website cookie, website JWT, and role-preview mechanisms | All 10; Admin preview | Separate mobile token/session system; no website cookie or role switching | mobile sessions only | NOT APPLICABLE | Website mechanisms are not imported |
| AUTH-12 | Safe request/error logging and auth audit events | All 10 | Request IDs, redacted structured logs, auth audit rows | audit events | IMPLEMENTED | Test request logs contain event/id/method/status/duration only; no dedicated automated log-scrub test |

## Role dashboards and actions

| ID | Website feature / requirement | Roles | Mobile equivalent and API | Data | Status | Test evidence |
|---|---|---|---|---|---|---|
| ROLE-01 | Admin dashboard, user/role administration, approved analytics | Admin | Protected role-specific dashboard and mock module/navigation actions | users, roles, audit, reports | MOCK IMPLEMENTED | Native UI/module coverage and role navigation tests run; database administration and API persistence remain pending |
| ROLE-02 | Faculty Management dashboard and institution-wide oversight | Faculty Management | Protected role-specific dashboard and mock faculty/assignment modules | students, departments, reports | MOCK IMPLEMENTED | Native UI/module coverage runs; database-backed faculty operations remain pending |
| ROLE-03 | Principal dashboard, approvals, and reports | Principal | Protected role-specific dashboard and mock overview/approval/report modules | approvals, reports, audit | MOCK IMPLEMENTED | Native UI/module coverage runs; real approvals and reports remain pending |
| ROLE-04 | Placement Dean drive governance and reports | Placement Dean | Protected role-specific dashboard and mock company/drive/statistics modules | companies, drives, audit | MOCK IMPLEMENTED | Native UI/module coverage runs; real drive governance remains pending |
| ROLE-05 | HOD dashboard, scoped student views, correction decisions | HOD | Protected role-specific dashboard and mock department/correction modules | profiles, scopes, corrections | MOCK IMPLEMENTED | Native coverage and HOD department API tests run; database persistence remains pending |
| ROLE-06 | PCC dashboard, drive operations, reports, reminder controls | PCC | Protected role-specific dashboard and mock drive/reminder/export/analytics modules | drives, reminders, reports | MOCK IMPLEMENTED | Native coverage and mock eligibility rules tested; database persistence remains pending |
| ROLE-07 | FPC dashboard and department-restricted student workflow | FPC | Protected role-specific dashboard and mock verification/correction modules | profiles, scopes | MOCK IMPLEMENTED | Native coverage runs; department database workflows remain pending |
| ROLE-08 | SPC dashboard and department-scoped notices | SPC | Protected role-specific dashboard and mock notice/communication modules | notices, scopes | MOCK IMPLEMENTED | Native coverage runs; notice audience persistence remains pending |
| ROLE-09 | Student portal, profile, placements, notices, and account actions | Student | Protected role-specific dashboard and mock profile/resume/drive/offer/opt-out/notification modules | profile, drives, registrations, notices | MOCK IMPLEMENTED | Profile, resume, offer, eligibility, duplicate, and session UI tests run; database persistence remains pending |
| ROLE-10 | HR dashboard, candidate screening, evaluation, and exports | HR | Protected role-specific dashboard and mock JD/candidate/screening/report modules | companies, candidates, evaluations, exports | MOCK IMPLEMENTED | Native coverage runs; real screening and provider integration remain pending |

## Website workflow parity

| ID | Website feature / requirement | Roles | Mobile equivalent and API | Data | Status | Test evidence |
|---|---|---|---|---|---|---|
| FLOW-01 | Student profile view/update | Student; authorized reviewers | Mock native profile draft and validation; server field allowlist not connected | student profiles, degrees, links | MOCK IMPLEMENTED | Profile validation unit tests pass; database persistence pending |
| FLOW-02 | Profile lock and correction request/review | Student, HOD | Mock correction visibility/approval and profile-lock status | lock events, correction requests | MOCK IMPLEMENTED | Mock review actions run; audited database workflow pending |
| FLOW-03 | Student placement-drive list/detail and eligibility | Student, PCC, Placement Dean, Admin | Mock native catalog and department/CGPA/backlog/deadline eligibility | drives, eligibility rules | MOCK IMPLEMENTED | Mobile/backend eligibility tests pass; live deadline persistence pending |
| FLOW-04 | Drive creation/update and publication | PCC, Placement Dean, Admin | Mock editor action and typed drive model | companies, drives, departments | MOCK IMPLEMENTED | Mock module action runs; real form/API/audit pending |
| FLOW-05 | Student registration, custom questions, withdrawal, and lock | Student | Mock registration and duplicate prevention; custom question and lock persistence pending | registrations, answers, events | IN PROGRESS | Duplicate and deadline unit tests pass; full registration pending |
| FLOW-06 | Student opt-out, off-campus offers, and bond acceptance | Student; approved reviewers | Mock opt-out confirmation, offer submission validation, offer list, and bond status placeholder | opt-outs, offers, bonds | MOCK IMPLEMENTED | Mock offer/profile validation tests pass; persistence and proof verification pending |
| FLOW-07 | SPC notices and student-targeted visibility | SPC, Student | Native notice composer/inbox with server-side audience filtering | notices, audiences, delivery | NOT STARTED | — |
| FLOW-08 | Resume creation, preview, download, and sharing | Student | Native resume flow; private file storage and short-lived downloads | resumes, private objects | NOT STARTED | — |
| FLOW-09 | HR screening reports and job-description evaluation | HR, PCC | Scoped API, explainable server-side evaluation | screening, evaluation jobs/results | NOT STARTED | — |
| FLOW-10 | HR/PCC spreadsheet/PDF reports and exports | HR, PCC; authorized management | Permission-filtered server export, audited and expiring | export jobs, audit | NOT STARTED | — |
| FLOW-11 | PCC analytics and role reports/charts | PCC, Principal, Placement Dean, Admin as approved | Native charts backed by scoped aggregate APIs | report views/materializations | NOT STARTED | — |
| FLOW-12 | Drive registration deadlines and server enforcement | Student, PCC | Mock deadline display and independent backend rule helper | drives, registrations | MOCK IMPLEMENTED | Mobile/backend deadline and duplicate tests pass; database transaction enforcement pending |
| FLOW-13 | 24h/6h/2h reminders and PCC 0–3 reminder policy | PCC, Student | Mock reminder policy, 24h/6h/2h labels, 0–3 selector, mock delivery ledger | policies, jobs, deliveries | MOCK IMPLEMENTED | Mock policy UI runs; actual scheduler/provider pending |
| FLOW-14 | Email/WhatsApp/push notifications and preferences | All roles | Mock preference toggles and notification delivery history; provider interfaces not production-integrated | preferences, devices, deliveries | MOCK IMPLEMENTED | Native preference/session actions run; email, WhatsApp, and push delivery remain blocked |
| FLOW-15 | Company, applicant, drive-round/result, and offer workflows | HR, PCC, Placement Dean, Student | Role- and drive-scoped native equivalents | companies, applications, rounds, offers | NOT STARTED | — |
| FLOW-16 | Web-only browser layout, CSS, Vite, cookie UI, local-storage demo | All roles | Rebuilt with native UI; browser components/state are not copied | N/A | NOT APPLICABLE | Native replacement is the target |
| FLOW-17 | Website test-student/data and live website DB-health endpoints | Admin/dev only | No test-data endpoint; private `/health` is the only mobile diagnostic | mobile API only | NOT APPLICABLE | Website resources remain untouched |

## Department reference model

| ID | Requirement | Values | Status | Test evidence |
|---|---|---|---|---|
| DEPT-01 | Preserve the twelve explicitly approved mobile departments | CSE, ISE, AIML, AIDS, ECE, EEE, ME, CV, CS-AIML, AE, MBA, M.Tech | IMPLEMENTED | Versioned migration and typed department allowlist; migration not applied or database-integrated |
| DEPT-02 | Resolve legacy website 15-branch to mobile 12-department mapping | No mapping assumed or copied | BLOCKED | Requires owner-approved authoritative mapping before student/department data workflows |

## Current authentication phase exit checklist

- [x] One common login for all ten roles; no role selector or role-preview path.
- [x] Short-lived access token, rotating/revocable refresh token, logout, and restart restoration.
- [x] Secure password hashing, generic reset response, expiring single-use reset, and account-status checks.
- [x] Backend authorization and department scoping; UI hiding alone does not count.
- [ ] Secure first-Admin bootstrap and fresh mobile-only PostgreSQL migration (implemented; not applied or tested against PostgreSQL).
- [x] Backend process startup, health failure against an unreachable local test database, request validation, and auth/security tests pass; live PostgreSQL integration remains unverified.
- [x] Mobile API error handling, startup render, session restoration, lint/type-check pass.
- [x] Local setup and secure environment instructions are documented.

## Approval and production-readiness gates

| Topic | Current implementation | Required follow-up |
|---|---|---|
| Website login modes | One common native login for all ten roles | Confirm whether the four website login entry modes are only separate entry points or distinct workflows that need native equivalents. |
| Identity provider | Standalone mobile password credentials; no website auth reuse | Approve this model for production or select an institutional OIDC/SSO flow before production. |
| Multiple roles | Database enforces one role per user | Confirm that one-role-per-user matches the approved permission model before implementing role administration. |
| Password-reset privacy | Uniform response body/status for unknown users and email-provider failures | Configure SMTP and test in a safe staging environment; reset delivery is synchronous and response-time differences have not been equalized. |
| Fresh database | Migration and bootstrap scripts implemented, not executed | Create and verify a dedicated mobile PostgreSQL database before applying migrations or creating the first Admin. |
| Department mapping | Exactly the twelve approved department codes; no legacy mapping | Resolve legacy 15-branch mapping before migrating or linking any website student/department data. |

Only check an item and change its tracker rows to **TESTED** after the corresponding command/test succeeds. See [migration inventory](./MIGRATION_INVENTORY.md) for website source evidence and [architecture plan](./INDEPENDENT_ARCHITECTURE.md) for unresolved policy decisions.

## Placement Portal Changes ZIP requirements

| ZIP requirement | Native UI | Backend/API | Business logic | PostgreSQL | External provider | Status |
|---|---|---|---|---|---|---|
| PCC drive registration Excel | Mock registration/export module | `POST /api/v1/pcc/exports/registrations` generates real XLSX | Validates drive ID and 5,000-row export limit | Delivery is non-persistent until repository integration | None | MOCK IMPLEMENTED |
| HR candidate and screening Excel | Mock report/module | `POST /api/v1/hr/exports/candidates` generates real XLSX | Role check and row validation | Database persistence pending | None | MOCK IMPLEMENTED |
| Notification audit Excel | Mock audit ledger | `POST /api/v1/pcc/exports/notification-audit` generates real XLSX | Channel/status validation | Audit tables prepared; provider persistence pending | Provider response IDs require providers | MOCK IMPLEMENTED |
| Registration opening/closing dates | Drive cards show opening and closing times labelled IST | Mock registration-window and drive records | Asia/Kolkata conversion and boundary checks | Migration stores local text and UTC timestamps; not applied | None | MOCK IMPLEMENTED |
| Server-side deadline enforcement | Student registration control | Registration route rejects before/after windows | Opening/closing and eligibility rules | Transaction/persistent repository pending | None | IN PROGRESS |
| 24h/6h/2h reminder policy | Mock policy controls | `PUT /api/v1/pcc/drives/:driveId/reminder-policy` | Validates allowed hours and 0–3 limit | Reminder tables and unique delivery constraint prepared | Scheduler/provider pending | MOCK IMPLEMENTED |
| Duplicate reminder prevention | Mock delivery ledger | Reminder delivery schema and unique migration constraint | Duplicate function tested through delivery uniqueness | Reminder deliveries table not applied | Provider confirmation pending | IN PROGRESS |
| Student-only drive registration | Student workspace and registration control | Backend role check and student-only route logic | Profile, department, CGPA, backlog, window checks | Registration table/constraint prepared | None | IN PROGRESS |
| PCC analytics API | Mock analytics report module | `GET /api/v1/pcc/analytics` with date/batch filters | PCC/Dean/Admin authorization | Uses mock data until PostgreSQL repository exists | None | MOCK IMPLEMENTED |
| Notification audit | Mock audit ledger | Audit endpoint and export route | PCC authorization and delivery status schema | Migration prepared; provider logs pending | Email/WhatsApp/push providers required | MOCK IMPLEMENTED |

### ZIP inventory

The located ZIP contains `CHANGES.md`, the deadline migration, website-side Excel helper, reminder policy, placement-drive service, PCC analytics panel, PCC dispatcher console, HR export action, and student-drive schedule changes. These are website references only and were not copied into React Native or connected to website APIs. The ZIP's browser local-storage and browser registration behavior are not persisted and are known gaps.
