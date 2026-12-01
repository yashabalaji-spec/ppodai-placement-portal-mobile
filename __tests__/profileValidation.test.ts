import { validateProfileLinks } from '../src/domain/profileValidation';

describe('student profile link validation', () => {
  test('allows empty links and valid HTTP(S) links', () => {
    expect(validateProfileLinks({
      github: '',
      linkedin: 'https://linkedin.com/in/student',
      projectProof: 'http://example.edu/project',
    })).toBeNull();
  });

  test('rejects malformed links and non-web protocols', () => {
    expect(validateProfileLinks({
      github: 'ftp://example.com/profile',
      linkedin: '',
      projectProof: '',
    })).toMatch(/GitHub URL/);
    expect(validateProfileLinks({
      github: '',
      linkedin: 'linkedin.com/in/student',
      projectProof: '',
    })).toMatch(/LinkedIn URL/);
  });
});
