import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import test from 'node:test';
import { AuthError, type AuthUser } from '../auth-service.js';
import { createMockHrRouter } from '../mock-hr-api.js';
import { MockHrService } from '../domain/mockHrService.js';

const HR_USER: AuthUser = {
  id: '00000000-0000-4000-8000-000000000001',
  identifier: 'hr-test',
  displayName: 'HR Test',
  role: 'hr',
  departmentCode: null,
};

const STUDENT_USER: AuthUser = {
  id: '00000000-0000-4000-8000-000000000002',
  identifier: 'student-test',
  displayName: 'Student Test',
  role: 'student',
  departmentCode: 'CSE',
};

test('mock HR workflow enforces roles and supports deterministic evaluation and ATS history', async () => {
  const service = new MockHrService();
  const app = express();
  app.use(express.json());
  app.use('/hr', createMockHrRouter({
    authenticate: async (token: string) => token === 'student' ? STUDENT_USER : HR_USER,
  }, service));
  app.use((
    _error: Error,
    _request: express.Request,
    response: express.Response,
    _next: express.NextFunction,
  ) => {
    response.status(_error instanceof AuthError ? _error.status : 500).json({ code: 'test_error' });
  });
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  const baseUrl = `http://127.0.0.1:${address.port}/hr`;

  try {
    const forbidden = await fetch(`${baseUrl}/candidates`, {
      headers: { Authorization: 'Bearer student' },
    });
    assert.equal(forbidden.status, 403);

    const listResponse = await fetch(`${baseUrl}/candidates`, {
      headers: { Authorization: 'Bearer hr' },
    });
    assert.equal(listResponse.status, 200);
    const list = await listResponse.json() as {
      candidates: Array<{ id: string; mockData: boolean }>;
      source: string;
    };
    assert.equal(list.source, 'mock_fixtures');
    assert.equal(list.candidates.length, 2);
    assert.ok(list.candidates.every((candidate) => candidate.mockData));

    const jobResponse = await fetch(`${baseUrl}/jobs`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer hr',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        title: 'Mobile Developer',
        description: 'Build mobile applications.',
        requiredSkills: ['typescript', 'postgresql'],
        minimumCgpa: 7.5,
      }),
    });
    assert.equal(jobResponse.status, 201);
    const job = await jobResponse.json() as { job: { id: string } };

    const candidate = list.candidates[0];
    assert.ok(candidate);
    const candidateId = candidate.id;
    const evaluationResponse = await fetch(`${baseUrl}/candidates/${candidateId}/evaluations`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer hr',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ jobDescriptionId: job.job.id }),
    });
    assert.equal(evaluationResponse.status, 201);
    const evaluation = await evaluationResponse.json() as {
      evaluation: { method: string; aiGenerated: boolean; eligible: boolean; totalScore: number };
      source: string;
    };
    assert.equal(evaluation.source, 'deterministic_mock_rules');
    assert.equal(evaluation.evaluation.aiGenerated, false);
    assert.equal(evaluation.evaluation.eligible, true);
    assert.ok(evaluation.evaluation.totalScore >= 0 && evaluation.evaluation.totalScore <= 100);

    const ineligibleCandidate = list.candidates[1];
    assert.ok(ineligibleCandidate);
    const ineligibleCandidateId = ineligibleCandidate.id;
    const ineligibleEvaluationResponse = await fetch(
      `${baseUrl}/candidates/${ineligibleCandidateId}/evaluations`,
      {
        method: 'POST',
        headers: {
          Authorization: 'Bearer hr',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ jobDescriptionId: job.job.id }),
      },
    );
    const ineligibleEvaluation = await ineligibleEvaluationResponse.json() as {
      evaluation: { eligible: boolean };
    };
    assert.equal(ineligibleEvaluation.evaluation.eligible, false);
    for (const stage of ['profile_verified', 'resume_reviewed']) {
      const stageResponse = await fetch(`${baseUrl}/candidates/${ineligibleCandidateId}/stage`, {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer hr',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ stage }),
      });
      assert.equal(stageResponse.status, 200);
    }
    const rejectedEligibility = await fetch(
      `${baseUrl}/candidates/${ineligibleCandidateId}/stage`,
      {
        method: 'PATCH',
        headers: {
          Authorization: 'Bearer hr',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ stage: 'eligible' }),
      },
    );
    assert.equal(rejectedEligibility.status, 409);

    const invalidTransition = await fetch(`${baseUrl}/candidates/${candidateId}/stage`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer hr',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ stage: 'shortlisted' }),
    });
    assert.equal(invalidTransition.status, 409);

    const transition = await fetch(`${baseUrl}/candidates/${candidateId}/stage`, {
      method: 'PATCH',
      headers: {
        Authorization: 'Bearer hr',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ stage: 'profile_verified' }),
    });
    assert.equal(transition.status, 200);
    const updated = await transition.json() as {
      candidate: { stage: string; stageHistory: Array<{ changedBy: string }> };
    };
    assert.equal(updated.candidate.stage, 'profile_verified');
    assert.equal(updated.candidate.stageHistory.at(-1)?.changedBy, HR_USER.id);

    const report = await fetch(`${baseUrl}/exports/evaluations.xlsx`, {
      headers: { Authorization: 'Bearer hr' },
    });
    assert.equal(report.status, 200);
    assert.equal(
      report.headers.get('content-type'),
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    assert.equal(Buffer.from(await report.arrayBuffer()).subarray(0, 2).toString('hex'), '504b');
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
});
