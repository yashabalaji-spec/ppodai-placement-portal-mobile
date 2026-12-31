# PostgreSQL integration status

> **Historical snapshot:** This file records an earlier integration pass. Its implementation gaps, pending-test statements, and database-target notes are not the current status. See the root and backend READMEs for the active PostgreSQL/MongoDB architecture. The current patch integration did not connect to a database or apply migrations.

## Scope and safety

- Target database: Neon project `still-art-23153567`, branch `br-morning-bread-bruxjs68` (`ppodai-development`), database `neondb`.
- Production branch is not a target and has not been modified.
- HR workflows remain outside this integration pass.
- SMTP/email provider settings are intentionally deferred. No credentials belong in this repository.

## Code changes in this pass

- Replaced the process-local profile cache and hard-coded sample drive implementation in `backend/src/server.ts` with `PgStudentWorkflowRepository`.
- Added PostgreSQL operations for student profile reads/submission, profile verification queue/review, drive and company reads/creation, drive registration with transactional eligibility and question validation, resume draft persistence, profile correction submission/review, off-campus offer submissions, opt-out requests, notification preferences, reminder policies, pending in-app reminder records, notification audit reads, registration exports, and PCC analytics.
- Applied department scoping to FPC/PCC queue, export, reminder, audit and analytics reads.
- Changed registration export to read authoritative rows from PostgreSQL rather than trusting client-supplied spreadsheet rows.
- Connected mobile drive listing/registration, company listing, FPC verification queue/review, off-campus offer submission, and student notification preference saving to the API.
- Corrected the active migration runner assumption: it reads `backend/src/db/migrations`. The separate `backend/migrations` directory is an older, unused schema tree.
- Removed the nested transaction wrapper from migration 003; the migration runner already wraps each migration in a transaction.

## Not yet complete

- The three active migrations have **not** been applied to Neon. The available Neon migration-preparation action targets the default branch and does not accept the development branch ID, so it is not safe to use here. The local migration files are ready for application through a branch-targeted connection.
- SMTP/email delivery is deferred pending provider configuration. Reminder requests are persisted as pending records; no delivery worker is claimed to be running.
- Several mobile role modules are still development previews: broad Admin/Faculty Management/Principal/HOD/SPC workspaces, correction-request review, off-campus offer review, opt-out UI, full resume section editing, drive create/edit UI, announcements, and attendance. HR remains untouched.
- Dependency installation timed out in this environment. Full TypeScript type-check, Vitest/Jest suites, and runtime database integration tests have not been run. Modified TypeScript files passed a syntax/transpilation check only; that is not equivalent to a successful build.

Do not treat this code as production-ready until migrations are applied to the development branch, dependencies are installed, type-check/build/tests pass, and the remaining workflows are implemented and verified.
