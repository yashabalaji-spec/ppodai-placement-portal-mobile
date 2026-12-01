import { randomUUID } from 'node:crypto';
import { createXlsxWorkbook } from './xlsx.js';

export const ATS_STAGES = [
  'application_received',
  'profile_verified',
  'resume_reviewed',
  'eligible',
  'shortlisted',
  'assessment_scheduled',
  'interview_scheduled',
  'selected',
  'rejected',
  'offer_released',
  'offer_accepted',
  'offer_declined',
] as const;

export type AtsStage = (typeof ATS_STAGES)[number];

export type MockCandidate = {
  id: string;
  displayName: string;
  studentNumber: string;
  department: string;
  degree: string;
  semester: number;
  cgpa: number;
  skills: string[];
  internships: number;
  projects: Array<{ name: string; description: string; proofUrl: string }>;
  certifications: string[];
  resumeSnapshot: {
    filename: string;
    status: 'mock_profile_snapshot';
    content: string[];
  };
  stage: AtsStage;
  stageHistory: Array<{ stage: AtsStage; changedAt: string; changedBy: string }>;
  evaluations: MockEvaluation[];
  mockData: true;
};

export type MockEvaluation = {
  id: string;
  jobDescriptionId: string;
  evaluatedAt: string;
  evaluatedBy: string;
  method: 'deterministic_mock_rules';
  aiGenerated: false;
  eligible: boolean;
  totalScore: number;
  categoryScores: {
    skillMatch: number;
    academics: number;
    internships: number;
    projects: number;
    certifications: number;
  };
  matchedSkills: string[];
  missingSkills: string[];
};

export type MockJobDescription = {
  id: string;
  title: string;
  description: string;
  requiredSkills: string[];
  minimumCgpa: number;
  createdAt: string;
  createdBy: string;
  mockData: true;
};

export type EvaluationMetrics = Pick<
  MockEvaluation,
  'eligible' | 'totalScore' | 'categoryScores' | 'matchedSkills' | 'missingSkills'
>;

export interface CandidateEvaluationAdapter {
  readonly method: MockEvaluation['method'];
  readonly aiGenerated: MockEvaluation['aiGenerated'];
  evaluate(candidate: MockCandidate, job: MockJobDescription): EvaluationMetrics;
}

export class DeterministicMockEvaluationAdapter implements CandidateEvaluationAdapter {
  readonly method = 'deterministic_mock_rules' as const;
  readonly aiGenerated = false as const;

  evaluate(candidate: MockCandidate, job: MockJobDescription): EvaluationMetrics {
    const candidateSkills = new Set(candidate.skills.map((skill) => skill.toLocaleLowerCase()));
    const matchedSkills = job.requiredSkills.filter((skill) =>
      candidateSkills.has(skill.toLocaleLowerCase()),
    );
    const missingSkills = job.requiredSkills.filter((skill) =>
      !candidateSkills.has(skill.toLocaleLowerCase()),
    );
    const skillMatch = job.requiredSkills.length
      ? Math.round((matchedSkills.length / job.requiredSkills.length) * 500) / 100
      : 5;
    const academics = Math.round(Math.min(candidate.cgpa / 2, 5) * 100) / 100;
    const internships = candidate.internships > 0 ? 5 : 0;
    const projects = candidate.projects.length > 0 ? 5 : 0;
    const certifications = candidate.certifications.length > 0 ? 5 : 0;
    const totalScore = Math.round((
      skillMatch * 8 +
      academics * 4 +
      internships * 3 +
      projects * 3 +
      certifications * 2
    ) * 100) / 100;
    return {
      eligible: candidate.cgpa >= job.minimumCgpa,
      totalScore,
      categoryScores: { skillMatch, academics, internships, projects, certifications },
      matchedSkills,
      missingSkills,
    };
  }
}

const NEXT_STAGES: Partial<Record<AtsStage, AtsStage[]>> = {
  application_received: ['profile_verified', 'rejected'],
  profile_verified: ['resume_reviewed', 'rejected'],
  resume_reviewed: ['eligible', 'rejected'],
  eligible: ['shortlisted', 'rejected'],
  shortlisted: ['assessment_scheduled', 'interview_scheduled', 'rejected'],
  assessment_scheduled: ['interview_scheduled', 'rejected'],
  interview_scheduled: ['selected', 'rejected'],
  selected: ['offer_released', 'rejected'],
  offer_released: ['offer_accepted', 'offer_declined'],
};

function demoCandidate(
  studentNumber: string,
  displayName: string,
  department: string,
  cgpa: number,
  skills: string[],
  internships: number,
  projectName: string,
  certifications: string[],
): MockCandidate {
  return {
    id: randomUUID(),
    displayName,
    studentNumber,
    department,
    degree: 'BE',
    semester: 7,
    cgpa,
    skills,
    internships,
    projects: [{
      name: projectName,
      description: 'Synthetic portfolio item used only to exercise the mock HR workflow.',
      proofUrl: '',
    }],
    certifications,
    resumeSnapshot: {
      filename: `${studentNumber}_DEMO.pdf`,
      status: 'mock_profile_snapshot',
      content: [
        displayName,
        department,
        `CGPA ${cgpa}`,
        `Skills: ${skills.join(', ')}`,
        `Project: ${projectName}`,
      ],
    },
    stage: 'application_received',
    stageHistory: [{
      stage: 'application_received',
      changedAt: new Date(0).toISOString(),
      changedBy: 'mock-seed',
    }],
    evaluations: [],
    mockData: true,
  };
}

function cloneCandidate(candidate: MockCandidate): MockCandidate {
  return structuredClone(candidate);
}

export class MockHrService {
  private readonly candidates = new Map<string, MockCandidate>();
  private readonly jobs = new Map<string, MockJobDescription>();

  constructor(
    private readonly evaluationAdapter: CandidateEvaluationAdapter = new DeterministicMockEvaluationAdapter(),
  ) {
    for (const candidate of [
      demoCandidate(
        'DEMO-CSE-001',
        'Demo Candidate One',
        'CSE',
        8.4,
        ['TypeScript', 'PostgreSQL', 'React Native'],
        1,
        'Campus Opportunity Tracker',
        ['Secure API Design'],
      ),
      demoCandidate(
        'DEMO-ISE-002',
        'Demo Candidate Two',
        'ISE',
        7.1,
        ['Java', 'SQL', 'Testing'],
        0,
        'Library Inventory',
        [],
      ),
    ]) {
      this.candidates.set(candidate.id, candidate);
    }
  }

  listCandidates(): MockCandidate[] {
    return [...this.candidates.values()].map(cloneCandidate);
  }

  listJobs(): MockJobDescription[] {
    return [...this.jobs.values()].map((job) => ({ ...job, requiredSkills: [...job.requiredSkills] }));
  }

  createJob(input: {
    title: string;
    description: string;
    requiredSkills: string[];
    minimumCgpa: number;
  }, actorId: string): MockJobDescription {
    const job: MockJobDescription = {
      id: randomUUID(),
      title: input.title.trim(),
      description: input.description.trim(),
      requiredSkills: [...new Set(input.requiredSkills.map((skill) => skill.trim()).filter(Boolean))],
      minimumCgpa: input.minimumCgpa,
      createdAt: new Date().toISOString(),
      createdBy: actorId,
      mockData: true,
    };
    this.jobs.set(job.id, job);
    return { ...job, requiredSkills: [...job.requiredSkills] };
  }

  evaluate(candidateId: string, jobId: string, actorId: string): MockEvaluation {
    const candidate = this.candidates.get(candidateId);
    const job = this.jobs.get(jobId);
    if (!candidate) throw new Error('Mock candidate not found.');
    if (!job) throw new Error('Mock job description not found.');

    const metrics = this.evaluationAdapter.evaluate(candidate, job);
    const evaluation: MockEvaluation = {
      id: randomUUID(),
      jobDescriptionId: job.id,
      evaluatedAt: new Date().toISOString(),
      evaluatedBy: actorId,
      method: this.evaluationAdapter.method,
      aiGenerated: this.evaluationAdapter.aiGenerated,
      ...metrics,
    };
    candidate.evaluations.push(evaluation);
    return structuredClone(evaluation);
  }

  transition(candidateId: string, stage: AtsStage, actorId: string): MockCandidate {
    const candidate = this.candidates.get(candidateId);
    if (!candidate) throw new Error('Mock candidate not found.');
    if (!NEXT_STAGES[candidate.stage]?.includes(stage)) {
      throw new Error(`Cannot move a candidate from ${candidate.stage} to ${stage}.`);
    }
    if (
      ['eligible', 'shortlisted'].includes(stage) &&
      candidate.evaluations[candidate.evaluations.length - 1]?.eligible !== true
    ) {
      throw new Error('Cannot mark this candidate eligible or shortlisted without a passing evaluation.');
    }
    candidate.stage = stage;
    candidate.stageHistory.push({
      stage,
      changedAt: new Date().toISOString(),
      changedBy: actorId,
    });
    return cloneCandidate(candidate);
  }

  exportEvaluations(): Buffer {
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
    for (const candidate of this.candidates.values()) {
      for (const evaluation of candidate.evaluations) {
        const job = this.jobs.get(evaluation.jobDescriptionId);
        rows.push([
          candidate.displayName,
          candidate.studentNumber,
          candidate.department,
          candidate.degree,
          candidate.semester,
          candidate.cgpa,
          candidate.stage,
          job?.title ?? '',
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

export function isValidAtsStage(value: string): value is AtsStage {
  return ATS_STAGES.includes(value as AtsStage);
}
