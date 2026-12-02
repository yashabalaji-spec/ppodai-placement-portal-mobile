import {
  validateStudentRegistration,
  type StudentRegistrationInput,
  type StudentVerificationChannel,
} from '../domain/studentRegistration';

export {
  validateStudentRegistration,
  type StudentRegistrationInput,
  type StudentVerificationChannel,
} from '../domain/studentRegistration';

export type StudentRegistrationProfile = {
  id: string;
  fullName: string;
  usn: string;
  personalEmail: string;
  collegeEmail: string;
  phone: string;
  department: string;
  degree: string;
  batch: number;
  semester: number;
  verification: Record<StudentVerificationChannel, boolean>;
  status: 'pending_backend_provisioning';
  submittedAt: string;
};

type PendingRegistration = {
  profile: Omit<StudentRegistrationProfile, 'id' | 'status' | 'submittedAt'>;
  challenges: Partial<Record<StudentVerificationChannel, {
    code: string;
    expiresAt: number;
    attempts: number;
    resends: number;
  }>>;
};

const OTP_LIFETIME_MS = 5 * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const MAX_OTP_RESENDS = 3;
export class MockStudentOnboardingService {
  private readonly pending = new Map<string, PendingRegistration>();
  private readonly completed: StudentRegistrationProfile[] = [];

  constructor(
    private readonly now: () => number = Date.now,
    private readonly makeCode: () => string = () =>
      String(Math.floor(Math.random() * 1_000_000)).padStart(6, '0'),
  ) {}

  begin(input: StudentRegistrationInput): {
    requestId: string;
    channels: StudentVerificationChannel[];
    mockCodes: Partial<Record<StudentVerificationChannel, string>>;
  } {
    const errors = validateStudentRegistration(input);
    if (Object.keys(errors).length) {
      throw new Error('Correct the student registration fields before continuing.');
    }

    const usn = input.usn.trim().toUpperCase();
    const personalEmail = input.personalEmail.trim().toLowerCase();
    const collegeEmail = input.collegeEmail.trim().toLowerCase();
    const duplicates = this.completed.some((record) =>
      record.usn === usn ||
      record.personalEmail === personalEmail ||
      record.collegeEmail === collegeEmail,
    ) || [...this.pending.values()].some(({ profile }) =>
      profile.usn === usn ||
      profile.personalEmail === personalEmail ||
      profile.collegeEmail === collegeEmail,
    );
    if (duplicates) {
      throw new Error('A registration request already exists for this USN or email.');
    }

    const channels: StudentVerificationChannel[] = ['phone', 'college_email'];
    const profile = {
      fullName: input.fullName.trim(),
      usn,
      personalEmail,
      collegeEmail,
      phone: input.phone.trim(),
      department: input.department,
      degree: input.degree.trim(),
      batch: Number(input.batch),
      semester: Number(input.semester),
      verification: {
        phone: false,
        college_email: false,
      },
    };
    const requestId = `mock-${this.makeCode()}-${this.now()}`;
    const challenges: PendingRegistration['challenges'] = {};
    const mockCodes: Partial<Record<StudentVerificationChannel, string>> = {};
    channels.forEach((channel) => {
      const code = this.makeCode();
      challenges[channel] = {
        code,
        expiresAt: this.now() + OTP_LIFETIME_MS,
        attempts: 0,
        resends: 0,
      };
      mockCodes[channel] = code;
    });
    this.pending.set(requestId, { profile, challenges });
    return { requestId, channels, mockCodes };
  }

  verify(
    requestId: string,
    channel: StudentVerificationChannel,
    suppliedCode: string,
  ): void {
    const registration = this.pending.get(requestId);
    const challenge = registration?.challenges[channel];
    if (!registration || !challenge) {
      throw new Error('This verification request is no longer available.');
    }
    if (registration.profile.verification[channel]) return;
    if (challenge.expiresAt <= this.now()) {
      throw new Error('This OTP has expired. Request a new mock OTP.');
    }
    if (challenge.attempts >= MAX_OTP_ATTEMPTS) {
      throw new Error('Too many incorrect attempts. Request a new mock OTP.');
    }
    challenge.attempts += 1;
    if (challenge.code !== suppliedCode.trim()) {
      throw new Error('The OTP is incorrect.');
    }
    registration.profile.verification[channel] = true;
  }

  resend(
    requestId: string,
    channel: StudentVerificationChannel,
  ): string {
    const challenge = this.pending.get(requestId)?.challenges[channel];
    if (!challenge) throw new Error('This verification request is no longer available.');
    if (challenge.resends >= MAX_OTP_RESENDS) {
      throw new Error('The resend limit has been reached for this verification channel.');
    }
    challenge.code = this.makeCode();
    challenge.expiresAt = this.now() + OTP_LIFETIME_MS;
    challenge.attempts = 0;
    challenge.resends += 1;
    return challenge.code;
  }

  complete(requestId: string): StudentRegistrationProfile {
    const registration = this.pending.get(requestId);
    if (!registration) throw new Error('This registration request is no longer available.');
    const verified = Object.keys(registration.challenges).every((channel) =>
      registration.profile.verification[channel as StudentVerificationChannel],
    );
    if (!verified) throw new Error('Verify each available contact channel before submitting.');

    const profile: StudentRegistrationProfile = {
      ...registration.profile,
      id: requestId,
      status: 'pending_backend_provisioning',
      submittedAt: new Date(this.now()).toISOString(),
    };
    this.completed.push(profile);
    this.pending.delete(requestId);
    return { ...profile, verification: { ...profile.verification } };
  }

  listDevelopmentSubmissions(): StudentRegistrationProfile[] {
    return this.completed.map((profile) => ({
      ...profile,
      verification: { ...profile.verification },
    }));
  }
}

export const mockStudentOnboarding = new MockStudentOnboardingService();
