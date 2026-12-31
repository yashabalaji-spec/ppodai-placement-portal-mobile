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

export type CandidateSnapshot = {
  sourceStudentUserId: string;
  displayName: string;
  studentNumber: string;
  department: string;
  degree: string;
  semester: number | null;
  cgpa: number;
  skills: string[];
  internships: number;
  projects: Array<{ name: string; description: string; proofUrl: string }>;
  certifications: string[];
  resumeSnapshot: {
    filename: string;
    status: 'profile_snapshot' | 'not_provided';
    content: string[];
  };
  snapshotAt: string;
};

export type CandidateSource = CandidateSnapshot;

export type HrEvaluation = {
  id: string;
  jobDescriptionId: string;
  evaluatedAt: string;
  evaluatedBy: string;
  method: 'deterministic_rules';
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

export type CandidateStageHistory = {
  id: string;
  fromStage: AtsStage | null;
  stage: AtsStage;
  changedAt: string;
  changedBy: string;
};

export type HrCandidate = CandidateSnapshot & {
  id: string;
  stage: AtsStage;
  createdAt: string;
  updatedAt: string;
  stageHistory: CandidateStageHistory[];
  evaluations: HrEvaluation[];
};

export type HrJob = {
  id: string;
  title: string;
  description: string;
  requiredSkills: string[];
  minimumCgpa: number;
  status: 'active' | 'closed';
  createdAt: string;
  createdBy: string;
};

export type HrReport = {
  id: string;
  title: string;
  created_at: string;
  created_by: string;
  input_summary: Record<string, number | string>;
  results: Array<{
    candidateId: string;
    candidateName: string;
    studentNumber: string;
    department: string;
    stage: AtsStage;
    jobTitle: string;
    eligible: boolean;
    totalScore: number;
  }>;
};

export type HrRepository = {
  listCandidateIds(): Promise<Set<string>>;
  listCandidates(): Promise<HrCandidate[]>;
  getCandidate(id: string): Promise<HrCandidate | null>;
  createCandidate(snapshot: CandidateSnapshot, actorId: string): Promise<HrCandidate>;
  listJobs(): Promise<HrJob[]>;
  getJob(id: string): Promise<HrJob | null>;
  createJob(input: Omit<HrJob, 'id' | 'status' | 'createdAt' | 'createdBy'>, actorId: string): Promise<HrJob>;
  updateJobStatus(id: string, status: HrJob['status']): Promise<HrJob | null>;
  createExportToken(tokenHash: string, expiresAt: Date, actorId: string): Promise<void>;
  consumeExportToken(tokenHash: string, now: Date): Promise<boolean>;
  createEvaluation(candidateId: string, evaluation: Omit<HrEvaluation, 'id'>): Promise<HrEvaluation>;
  transitionCandidate(id: string, stage: AtsStage, actorId: string): Promise<HrCandidate>;
  listReports(): Promise<HrReport[]>;
  createReport(input: Omit<HrReport, 'id' | 'created_at' | 'created_by'>, actorId: string): Promise<HrReport>;
};

export type CandidateSnapshotRepository = {
  listCandidateSources(search: string): Promise<CandidateSource[]>;
  getCandidateSnapshot(userId: string): Promise<CandidateSnapshot | null>;
};
