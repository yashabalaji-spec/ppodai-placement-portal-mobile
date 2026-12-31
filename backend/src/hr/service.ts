import { createHash, randomBytes } from 'node:crypto';
import { createXlsxWorkbook } from '../domain/xlsx.js';
import { HttpError } from '../errors.js';
import { evaluateCandidate } from './policy.js';
import type {
  CandidateSnapshotRepository,
  CandidateSource,
  HrCandidate,
  HrEvaluation,
  HrJob,
  HrReport,
  HrRepository,
} from './types.js';

export type CreateHrReportInput = {
  title: string;
};

export interface HrServicePort {
  listCandidateSources(search: string): Promise<CandidateSource[]>;
  createCandidate(studentUserId: string, actorId: string): Promise<HrCandidate>;
  listCandidates(): Promise<HrCandidate[]>;
  listJobs(): Promise<HrJob[]>;
  updateJobStatus(id: string, status: HrJob['status']): Promise<HrJob>;
  createEvaluationExportLink(actorId: string): Promise<{ path: string; expiresAt: string }>;
  consumeEvaluationExportLink(token: string): Promise<boolean>;
  createJob(
    input: {
      title: string;
      description: string;
      requiredSkills: string[];
      minimumCgpa: number;
    },
    actorId: string,
  ): Promise<HrJob>;
  evaluateCandidate(candidateId: string, jobId: string, actorId: string): Promise<HrEvaluation>;
  transitionCandidate(candidateId: string, stage: HrCandidate['stage'], actorId: string): Promise<HrCandidate>;
  listReports(): Promise<HrReport[]>;
  createReport(input: CreateHrReportInput, actorId: string): Promise<HrReport>;
  exportEvaluations(): Promise<Buffer>;
}

export class HrService implements HrServicePort {
  constructor(
    private readonly repository: HrRepository,
    private readonly candidateSnapshots: CandidateSnapshotRepository,
  ) {}

  async listCandidateSources(search: string): Promise<CandidateSource[]> {
    const [sources, existingIds] = await Promise.all([
      this.candidateSnapshots.listCandidateSources(search),
      this.repository.listCandidateIds(),
    ]);
    return sources.filter(source => !existingIds.has(source.sourceStudentUserId));
  }

  async createCandidate(studentUserId: string, actorId: string): Promise<HrCandidate> {
    const existingIds = await this.repository.listCandidateIds();
    if (existingIds.has(studentUserId)) {
      throw new HttpError(
        409,
        'candidate_already_added',
        'This student already has an HR candidate record.',
      );
    }
    const snapshot = await this.candidateSnapshots.getCandidateSnapshot(studentUserId);
    if (!snapshot) {
      throw new HttpError(
        404,
        'student_source_not_found',
        'A verified active student profile was not found.',
      );
    }
    return this.repository.createCandidate(snapshot, actorId);
  }

  listCandidates(): Promise<HrCandidate[]> {
    return this.repository.listCandidates();
  }

  listJobs(): Promise<HrJob[]> {
    return this.repository.listJobs();
  }

  async updateJobStatus(id: string, status: HrJob['status']): Promise<HrJob> {
    const job = await this.repository.updateJobStatus(id, status);
    if (!job) {
      throw new HttpError(404, 'job_not_found', 'Job description was not found.');
    }
    return job;
  }

  async createEvaluationExportLink(
    actorId: string,
  ): Promise<{ path: string; expiresAt: string }> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 2 * 60 * 1000);
    await this.repository.createExportToken(
      createHash('sha256').update(token).digest('hex'),
      expiresAt,
      actorId,
    );
    return {
      path: `hr/exports/evaluations.xlsx/download/${token}`,
      expiresAt: expiresAt.toISOString(),
    };
  }

  consumeEvaluationExportLink(token: string): Promise<boolean> {
    return this.repository.consumeExportToken(
      createHash('sha256').update(token).digest('hex'),
      new Date(),
    );
  }

  async createJob(
    input: {
      title: string;
      description: string;
      requiredSkills: string[];
      minimumCgpa: number;
    },
    actorId: string,
  ): Promise<HrJob> {
    const requiredSkills = [...new Set(
      input.requiredSkills.map(skill => skill.trim()).filter(Boolean),
    )];
    return this.repository.createJob({
      ...input,
      title: input.title.trim(),
      description: input.description.trim(),
      requiredSkills,
    }, actorId);
  }

  async evaluateCandidate(
    candidateId: string,
    jobId: string,
    actorId: string,
  ): Promise<HrEvaluation> {
    const [candidate, job] = await Promise.all([
      this.repository.getCandidate(candidateId),
      this.repository.getJob(jobId),
    ]);
    if (!candidate) {
      throw new HttpError(404, 'candidate_not_found', 'Candidate was not found.');
    }
    if (!job || job.status !== 'active') {
      throw new HttpError(404, 'job_not_found', 'Active job description was not found.');
    }
    return this.repository.createEvaluation(
      candidateId,
      evaluateCandidate(candidate, job, actorId),
    );
  }

  transitionCandidate(
    candidateId: string,
    stage: HrCandidate['stage'],
    actorId: string,
  ): Promise<HrCandidate> {
    return this.repository.transitionCandidate(candidateId, stage, actorId);
  }

  listReports(): Promise<HrReport[]> {
    return this.repository.listReports();
  }

  async createReport(input: CreateHrReportInput, actorId: string): Promise<HrReport> {
    const [candidates, jobs] = await Promise.all([
      this.repository.listCandidates(),
      this.repository.listJobs(),
    ]);
    const jobsById = new Map(jobs.map(job => [job.id, job]));
    const results = candidates.flatMap(candidate => candidate.evaluations.map(evaluation => ({
      candidateId: candidate.id,
      candidateName: candidate.displayName,
      studentNumber: candidate.studentNumber,
      department: candidate.department,
      stage: candidate.stage,
      jobTitle: jobsById.get(evaluation.jobDescriptionId)?.title ?? 'Unavailable job',
      eligible: evaluation.eligible,
      totalScore: evaluation.totalScore,
    })));
    return this.repository.createReport({
      title: input.title.trim(),
      input_summary: {
        candidateCount: candidates.length,
        evaluationCount: results.length,
      },
      results,
    }, actorId);
  }

  async exportEvaluations(): Promise<Buffer> {
    const [candidates, jobs] = await Promise.all([
      this.repository.listCandidates(),
      this.repository.listJobs(),
    ]);
    const jobsById = new Map(jobs.map(job => [job.id, job]));
    const rows: Array<Array<string | number | boolean>> = [[
      'Candidate',
      'USN',
      'Department',
      'Degree',
      'Semester',
      'CGPA',
      'ATS stage',
      'Job description',
      'Eligible',
      'Score / 100',
      'Skill match / 5',
      'Academic / 5',
      'Internships / 5',
      'Projects / 5',
      'Certifications / 5',
      'Evaluation method',
    ]];
    for (const candidate of candidates) {
      for (const evaluation of candidate.evaluations) {
        rows.push([
          candidate.displayName,
          candidate.studentNumber,
          candidate.department,
          candidate.degree,
          candidate.semester ?? '',
          candidate.cgpa,
          candidate.stage,
          jobsById.get(evaluation.jobDescriptionId)?.title ?? '',
          evaluation.eligible,
          evaluation.totalScore,
          evaluation.categoryScores.skillMatch,
          evaluation.categoryScores.academics,
          evaluation.categoryScores.internships,
          evaluation.categoryScores.projects,
          evaluation.categoryScores.certifications,
          evaluation.method,
        ]);
      }
    }
    return createXlsxWorkbook([{
      name: 'HR evaluations',
      rows,
      widths: [26, 18, 14, 14, 10, 10, 24, 30, 12, 14, 18, 16, 18, 14, 20, 32],
    }]);
  }
}
