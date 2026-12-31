import { HttpError } from '../errors.js';
import type {
  AtsStage,
  CandidateSnapshot,
  HrEvaluation,
  HrJob,
} from './types.js';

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

export function isAtsStage(value: string): value is AtsStage {
  return ([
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
  ] as string[]).includes(value);
}

export function validateAtsTransition(
  current: AtsStage,
  next: AtsStage,
  latestEvaluationEligible: boolean,
): void {
  if (!NEXT_STAGES[current]?.includes(next)) {
    throw new HttpError(
      409,
      'invalid_ats_transition',
      `Cannot move a candidate from ${current} to ${next}.`,
    );
  }
  if (['eligible', 'shortlisted'].includes(next) && !latestEvaluationEligible) {
    throw new HttpError(
      409,
      'evaluation_required',
      'A passing evaluation is required before marking a candidate eligible or shortlisted.',
    );
  }
}

export function evaluateCandidate(
  candidate: CandidateSnapshot,
  job: HrJob,
  actorId: string,
): Omit<HrEvaluation, 'id'> {
  const candidateSkills = new Set(candidate.skills.map(skill => skill.toLocaleLowerCase()));
  const matchedSkills = job.requiredSkills.filter(skill =>
    candidateSkills.has(skill.toLocaleLowerCase()),
  );
  const missingSkills = job.requiredSkills.filter(skill =>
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
    jobDescriptionId: job.id,
    evaluatedAt: new Date().toISOString(),
    evaluatedBy: actorId,
    method: 'deterministic_rules',
    aiGenerated: false,
    eligible: candidate.cgpa >= job.minimumCgpa,
    totalScore,
    categoryScores: { skillMatch, academics, internships, projects, certifications },
    matchedSkills,
    missingSkills,
  };
}
