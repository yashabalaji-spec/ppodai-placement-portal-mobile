import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import test from 'node:test';
import { ZodError } from 'zod';
import type { AuthContext } from '../auth/types.js';
import { HttpError } from '../errors.js';
import { HR_INDEXES } from '../hr/mongoRepository.js';
import { validateAtsTransition } from '../hr/policy.js';
import { createHrRouter } from '../hr/routes.js';
import { HrService } from '../hr/service.js';
import type {
  CandidateSnapshot,
  CandidateSnapshotRepository,
  HrCandidate,
  HrEvaluation,
  HrJob,
  HrReport,
  HrRepository,
} from '../hr/types.js';

const SOURCE_USER_ID = '00000000-0000-4000-8000-000000000001';
const CANDIDATE_ID = '507f1f77bcf86cd799439011';
const JOB_ID = '507f1f77bcf86cd799439012';

const HR_USER: AuthContext = {
  id: '00000000-0000-4000-8000-000000000101',
  identifier: 'hr-test',
  email: null,
  displayName: 'HR Test',
  role: 'hr',
  departmentCodes: [],
  permissions: ['auth:read:self', 'auth:logout:self'],
  sessionId: 'test-session',
};

const STUDENT_USER: AuthContext = {
  ...HR_USER,
  id: '00000000-0000-4000-8000-000000000102',
  identifier: 'student-test',
  role: 'student',
};

const SOURCE: CandidateSnapshot = {
  sourceStudentUserId: SOURCE_USER_ID,
  displayName: 'Candidate One',
  studentNumber: '1GA23CS001',
  department: 'CSE',
  degree: 'BE',
  semester: 7,
  cgpa: 8.4,
  skills: ['TypeScript', 'PostgreSQL'],
  internships: 1,
  projects: [{ name: 'Portal', description: 'Placement portal', proofUrl: '' }],
  certifications: ['Secure API Design'],
  resumeSnapshot: {
    filename: 'Resume',
    status: 'profile_snapshot',
    content: ['Software engineering student'],
  },
  snapshotAt: '2026-01-01T00:00:00.000Z',
};

class InMemoryHrRepository implements HrRepository {
  private candidates = new Map<string, HrCandidate>();
  private jobs = new Map<string, HrJob>();
  private reports = new Map<string, HrReport>();
  private exportTokens = new Set<string>();
  private nextEvaluationId = 0;

  async listCandidateIds(): Promise<Set<string>> {
    return new Set([...this.candidates.values()].map(item => item.sourceStudentUserId));
  }

  async listCandidates(): Promise<HrCandidate[]> {
    return structuredClone([...this.candidates.values()]);
  }

  async getCandidate(id: string): Promise<HrCandidate | null> {
    const candidate = this.candidates.get(id);
    return candidate ? structuredClone(candidate) : null;
  }

  async createCandidate(snapshot: CandidateSnapshot, actorId: string): Promise<HrCandidate> {
    const now = new Date().toISOString();
    const candidate: HrCandidate = {
      ...structuredClone(snapshot),
      id: CANDIDATE_ID,
      stage: 'application_received',
      createdAt: now,
      updatedAt: now,
      stageHistory: [{
        id: '507f1f77bcf86cd799439013',
        fromStage: null,
        stage: 'application_received',
        changedAt: now,
        changedBy: actorId,
      }],
      evaluations: [],
    };
    this.candidates.set(candidate.id, candidate);
    return structuredClone(candidate);
  }

  async listJobs(): Promise<HrJob[]> {
    return structuredClone([...this.jobs.values()]);
  }

  async getJob(id: string): Promise<HrJob | null> {
    const job = this.jobs.get(id);
    return job ? structuredClone(job) : null;
  }

  async createJob(
    input: Omit<HrJob, 'id' | 'status' | 'createdAt' | 'createdBy'>,
    actorId: string,
  ): Promise<HrJob> {
    const job: HrJob = {
      ...input,
      id: JOB_ID,
      status: 'active',
      createdAt: new Date().toISOString(),
      createdBy: actorId,
    };
    this.jobs.set(job.id, job);
    return structuredClone(job);
  }

  async updateJobStatus(id: string, status: HrJob['status']): Promise<HrJob | null> {
    const job = this.jobs.get(id);
    if (!job) return null;
    job.status = status;
    return structuredClone(job);
  }

  async createExportToken(
    tokenHash: string,
    _expiresAt: Date,
    _actorId: string,
  ): Promise<void> {
    this.exportTokens.add(tokenHash);
  }

  async consumeExportToken(tokenHash: string, _now: Date): Promise<boolean> {
    if (!this.exportTokens.has(tokenHash)) return false;
    this.exportTokens.delete(tokenHash);
    return true;
  }

  async createEvaluation(
    candidateId: string,
    input: Omit<HrEvaluation, 'id'>,
  ): Promise<HrEvaluation> {
    const candidate = this.candidates.get(candidateId);
    if (!candidate) throw new HttpError(404, 'candidate_not_found', 'Candidate was not found.');
    const evaluation = { ...input, id: `evaluation-${++this.nextEvaluationId}` };
    candidate.evaluations.unshift(evaluation);
    return structuredClone(evaluation);
  }

  async transitionCandidate(
    id: string,
    stage: HrCandidate['stage'],
    actorId: string,
  ): Promise<HrCandidate> {
    const candidate = this.candidates.get(id);
    if (!candidate) throw new HttpError(404, 'candidate_not_found', 'Candidate was not found.');
    validateAtsTransition(
      candidate.stage,
      stage,
      candidate.evaluations[0]?.eligible === true,
    );
    const now = new Date().toISOString();
    candidate.stageHistory.push({
      id: `history-${candidate.stageHistory.length}`,
      fromStage: candidate.stage,
      stage,
      changedAt: now,
      changedBy: actorId,
    });
    candidate.stage = stage;
    candidate.updatedAt = now;
    return structuredClone(candidate);
  }

  async listReports(): Promise<HrReport[]> {
    return structuredClone([...this.reports.values()]);
  }

  async createReport(
    input: Omit<HrReport, 'id' | 'created_at' | 'created_by'>,
    actorId: string,
  ): Promise<HrReport> {
    const report: HrReport = {
      ...input,
      id: '507f1f77bcf86cd799439014',
      created_at: new Date().toISOString(),
      created_by: actorId,
    };
    this.reports.set(report.id, report);
    return structuredClone(report);
  }
}

class InMemoryCandidateSources implements CandidateSnapshotRepository {
  async listCandidateSources(): Promise<CandidateSnapshot[]> {
    return [structuredClone(SOURCE)];
  }

  async getCandidateSnapshot(userId: string): Promise<CandidateSnapshot | null> {
    return userId === SOURCE_USER_ID ? structuredClone(SOURCE) : null;
  }
}

function createTestApp(service?: HrService): express.Express {
  const app = express();
  app.use(express.json());
  app.use('/api/v1/hr', createHrRouter({
    async authenticate(token) {
      if (token === 'hr') return HR_USER;
      if (token === 'student') return STUDENT_USER;
      throw new HttpError(401, 'session_invalid', 'Session is invalid.');
    },
  }, service));
  app.use((
    error: unknown,
    _request: express.Request,
    response: express.Response,
    _next: express.NextFunction,
  ) => {
    const status = error instanceof HttpError ? error.status
      : error instanceof ZodError ? 400
        : 500;
    response.status(status).json({ code: error instanceof HttpError ? error.code : 'test_error' });
  });
  return app;
}

async function withServer<T>(app: express.Express, callback: (baseUrl: string) => Promise<T>): Promise<T> {
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  try {
    return await callback(`http://127.0.0.1:${address.port}/api/v1/hr`);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
    });
  }
}

test('HR APIs enforce role authorization and persist the ATS workflow through service contracts', async () => {
  const repository = new InMemoryHrRepository();
  const service = new HrService(repository, new InMemoryCandidateSources());
  const app = createTestApp(service);

  await withServer(app, async baseUrl => {
    const forbidden = await fetch(`${baseUrl}/candidates`, {
      headers: { Authorization: 'Bearer student' },
    });
    assert.equal(forbidden.status, 403);

    const sourcesResponse = await fetch(`${baseUrl}/candidate-sources`, {
      headers: { Authorization: 'Bearer hr' },
    });
    assert.equal(sourcesResponse.status, 200);
    const sources = await sourcesResponse.json() as { students: CandidateSnapshot[]; source: string };
    assert.equal(sources.source, 'postgresql');
    assert.equal(sources.students[0]?.sourceStudentUserId, SOURCE_USER_ID);

    const addResponse = await fetch(`${baseUrl}/candidates`, {
      method: 'POST',
      headers: { Authorization: 'Bearer hr', 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentUserId: SOURCE_USER_ID }),
    });
    assert.equal(addResponse.status, 201);
    const added = await addResponse.json() as { candidate: HrCandidate; source: string };
    assert.equal(added.source, 'mongodb');
    assert.equal(added.candidate.stage, 'application_received');

    const duplicate = await fetch(`${baseUrl}/candidates`, {
      method: 'POST',
      headers: { Authorization: 'Bearer hr', 'Content-Type': 'application/json' },
      body: JSON.stringify({ studentUserId: SOURCE_USER_ID }),
    });
    assert.equal(duplicate.status, 409);

    const jobResponse = await fetch(`${baseUrl}/jobs`, {
      method: 'POST',
      headers: { Authorization: 'Bearer hr', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Mobile Developer',
        description: 'Build mobile applications.',
        requiredSkills: ['typescript', 'postgresql', 'typescript'],
        minimumCgpa: 7.5,
      }),
    });
    assert.equal(jobResponse.status, 201);
    const { job } = await jobResponse.json() as { job: HrJob };
    assert.equal(job.requiredSkills.length, 2);

    const closedJobResponse = await fetch(`${baseUrl}/jobs/${job.id}/status`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer hr', 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'closed' }),
    });
    assert.equal(closedJobResponse.status, 200);
    const closedJob = await closedJobResponse.json() as { job: HrJob };
    assert.equal(closedJob.job.status, 'closed');

    const reopenedJobResponse = await fetch(`${baseUrl}/jobs/${job.id}/status`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer hr', 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'active' }),
    });
    assert.equal(reopenedJobResponse.status, 200);

    const evaluationResponse = await fetch(
      `${baseUrl}/candidates/${CANDIDATE_ID}/evaluations`,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer hr', 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobDescriptionId: job.id }),
      },
    );
    assert.equal(evaluationResponse.status, 201);
    const evaluated = await evaluationResponse.json() as { evaluation: HrEvaluation };
    assert.equal(evaluated.evaluation.method, 'deterministic_rules');
    assert.equal(evaluated.evaluation.aiGenerated, false);
    assert.equal(evaluated.evaluation.eligible, true);

    for (const stage of ['profile_verified', 'resume_reviewed', 'eligible', 'shortlisted']) {
      const response = await fetch(`${baseUrl}/candidates/${CANDIDATE_ID}/stage`, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer hr', 'Content-Type': 'application/json' },
        body: JSON.stringify({ stage }),
      });
      assert.equal(response.status, 200);
    }

    const reportResponse = await fetch(`${baseUrl}/screening-reports`, {
      method: 'POST',
      headers: { Authorization: 'Bearer hr', 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Spring screening' }),
    });
    assert.equal(reportResponse.status, 201);
    const { report } = await reportResponse.json() as { report: HrReport };
    assert.equal(report.input_summary.evaluationCount, 1);

    const reportsResponse = await fetch(`${baseUrl}/screening-reports`, {
      headers: { Authorization: 'Bearer hr' },
    });
    assert.equal(reportsResponse.status, 200);

    const exportResponse = await fetch(`${baseUrl}/exports/evaluations.xlsx`, {
      headers: { Authorization: 'Bearer hr' },
    });
    assert.equal(exportResponse.status, 200);
    assert.equal(
      Buffer.from(await exportResponse.arrayBuffer()).subarray(0, 2).toString('hex'),
      '504b',
    );

    const linkResponse = await fetch(`${baseUrl}/exports/evaluations.xlsx/link`, {
      method: 'POST',
      headers: { Authorization: 'Bearer hr' },
    });
    assert.equal(linkResponse.status, 201);
    const link = await linkResponse.json() as { path: string; expiresAt: string };
    assert.match(link.path, /^hr\/exports\/evaluations\.xlsx\/download\/[A-Za-z0-9_-]{43}$/);
    assert.ok(Date.parse(link.expiresAt) > Date.now());
    const downloadResponse = await fetch(new URL(`../${link.path}`, `${baseUrl}/`));
    assert.equal(downloadResponse.status, 200);
    assert.equal(
      Buffer.from(await downloadResponse.arrayBuffer()).subarray(0, 2).toString('hex'),
      '504b',
    );
    const replayResponse = await fetch(new URL(`../${link.path}`, `${baseUrl}/`));
    assert.equal(replayResponse.status, 410);
  });
});

test('HR endpoints return explicit service-unavailable when Mongo is not configured', async () => {
  await withServer(createTestApp(), async baseUrl => {
    const response = await fetch(`${baseUrl}/jobs`, {
      headers: { Authorization: 'Bearer hr' },
    });
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { code: 'hr_database_not_configured' });
  });
});

test('HR collection indexes cover uniqueness and time-ordered workflows', () => {
  assert.equal(HR_INDEXES.length, 8);
  assert.ok(HR_INDEXES.some(index => (
    index.collection === 'hr_candidates' &&
    index.index.unique === true &&
    index.index.name === 'hr_candidate_source_unique'
  )));
  assert.ok(HR_INDEXES.some(index => index.collection === 'hr_screening_evaluations'));
  assert.ok(HR_INDEXES.some(index => index.collection === 'hr_candidate_stage_history'));
  assert.ok(HR_INDEXES.some(index => index.collection === 'hr_screening_reports'));
  assert.ok(HR_INDEXES.some(index => (
    index.collection === 'hr_export_download_tokens' &&
    index.index.expireAfterSeconds === 0
  )));
});

test('ATS policy rejects skipped stages and eligibility without a passing evaluation', () => {
  assert.throws(
    () => validateAtsTransition('application_received', 'eligible', false),
    (error: unknown) => error instanceof HttpError && error.code === 'invalid_ats_transition',
  );
  assert.throws(
    () => validateAtsTransition('resume_reviewed', 'eligible', false),
    (error: unknown) => error instanceof HttpError && error.code === 'evaluation_required',
  );
});
