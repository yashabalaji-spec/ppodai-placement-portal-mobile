import {
  MockStudentOnboardingService,
  validateStudentRegistration,
  type StudentRegistrationInput,
} from '../src/services/studentOnboardingMock';

const validInput: StudentRegistrationInput = {
  fullName: 'Test Student',
  usn: '1GA23CS001',
  personalEmail: 'student@example.com',
  collegeEmail: 'student@college.edu',
  phone: '+919876543210',
  department: 'CSE',
  degree: 'BE',
  batch: '2027',
  semester: '5',
  password: 'strongpassword123',
  confirmPassword: 'strongpassword123',
};

describe('mock student onboarding', () => {
  test('validates student details and requires college email from semester five', () => {
    expect(validateStudentRegistration(validInput)).toEqual({});
    expect(validateStudentRegistration({
      ...validInput,
      semester: '4',
      collegeEmail: '',
    }).collegeEmail).toBeUndefined();
    expect(validateStudentRegistration({
      ...validInput,
      semester: '5',
      collegeEmail: '',
    }).collegeEmail).toMatch(/required from semester five/);
  });

  test('submits only after the configured contact channels are verified and stores no password', () => {
    let code = 100000;
    const service = new MockStudentOnboardingService(
      () => 1_800_000_000_000,
      () => String(code++),
    );
    const started = service.begin(validInput);

    started.channels.forEach((channel) => {
      service.verify(started.requestId, channel, started.mockCodes[channel] ?? '');
    });

    const profile = service.complete(started.requestId);
    expect(profile.status).toBe('pending_backend_provisioning');
    expect(profile.verification).toEqual({
      phone: true,
      personal_email: true,
      college_email: true,
    });
    expect(profile).not.toHaveProperty('password');
    expect(service.listDevelopmentSubmissions()).toHaveLength(1);
    expect(() => service.complete(started.requestId)).toThrow(/no longer available/);
  });

  test('rejects duplicate identity details and expired mock OTPs', () => {
    let now = 1_800_000_000_000;
    let code = 100000;
    const service = new MockStudentOnboardingService(
      () => now,
      () => String(code++),
    );
    const started = service.begin(validInput);
    expect(() => service.begin({ ...validInput, usn: '1ga23cs001' })).toThrow(/already exists/);

    now += 5 * 60 * 1000;
    expect(() => service.verify(
      started.requestId,
      'phone',
      started.mockCodes.phone ?? '',
    )).toThrow(/expired/);
    expect(service.resend(started.requestId, 'phone')).toMatch(/^\d{6}$/);
  });

  test('limits incorrect OTP attempts and resends', () => {
    let code = 100000;
    const service = new MockStudentOnboardingService(
      () => 1_800_000_000_000,
      () => String(code++),
    );
    const started = service.begin(validInput);
    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect(() => service.verify(started.requestId, 'phone', '999999')).toThrow(/incorrect/);
    }
    expect(() => service.verify(started.requestId, 'phone', '999999')).toThrow(/Too many/);
    for (let resend = 0; resend < 3; resend += 1) {
      service.resend(started.requestId, 'phone');
    }
    expect(() => service.resend(started.requestId, 'phone')).toThrow(/resend limit/);
  });
});
