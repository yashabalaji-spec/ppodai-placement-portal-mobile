export type DriveEligibilityInput = {
  profileVerified: boolean;
  profileLocked: boolean;
  departmentEligible: boolean;
  cgpa: number;
  minCgpa: number;
  activeBacklogs: number;
  maxActiveBacklogs: number;
  tenthPercentage: number | null;
  minTenthPercentage: number | null;
  twelfthPercentage: number | null;
  minTwelfthPercentage: number | null;
};

export function evaluateDriveEligibility(input: DriveEligibilityInput) {
  const checks = {
    profile: input.profileVerified && !input.profileLocked,
    department: input.departmentEligible,
    cgpa: input.cgpa >= input.minCgpa,
    backlogs: input.activeBacklogs <= input.maxActiveBacklogs,
    tenth: input.minTenthPercentage === null
      || (input.tenthPercentage !== null && input.tenthPercentage >= input.minTenthPercentage),
    twelfth: input.minTwelfthPercentage === null
      || (input.twelfthPercentage !== null && input.twelfthPercentage >= input.minTwelfthPercentage),
  };
  const reasons: string[] = [];
  if (!checks.profile) reasons.push('Your student profile must be verified before applying.');
  if (!checks.department) reasons.push('Your department is not included in this drive.');
  if (!checks.cgpa) reasons.push(`Minimum CGPA required: ${input.minCgpa.toFixed(2)}.`);
  if (!checks.backlogs) reasons.push(`Maximum active backlogs allowed: ${input.maxActiveBacklogs}.`);
  if (!checks.tenth) reasons.push(`Minimum 10th percentage required: ${input.minTenthPercentage}%.`);
  if (!checks.twelfth) reasons.push(`Minimum 12th percentage required: ${input.minTwelfthPercentage}%.`);
  return {
    eligible: Object.values(checks).every(Boolean),
    checks,
    reasons,
  };
}

export function canTransitionDriveStatus(
  current: string,
  next: 'open' | 'closed' | 'cancelled',
  registrationDeadline: Date,
  now: Date,
): boolean {
  const allowed = (current === 'draft' && (next === 'open' || next === 'cancelled'))
    || (current === 'open' && (next === 'closed' || next === 'cancelled'))
    || (current === 'closed' && (next === 'open' || next === 'cancelled'));
  return allowed && !(next === 'open' && registrationDeadline.getTime() <= now.getTime());
}
