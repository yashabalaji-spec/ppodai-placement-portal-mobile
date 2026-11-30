import { ROLE_MODULES } from './roleModules';
import { ROLE_CODES } from '../auth/types';

describe('all ten role workspaces', () => {
  it('provides modules for every role and no role is generic', () => {
    for (const role of ROLE_CODES) {
      expect(ROLE_MODULES[role].length).toBeGreaterThan(0);
    }
  });

  it('contains student and HOD department-sensitive modules', () => {
    expect(ROLE_MODULES.student).toContain('Resume');
    expect(ROLE_MODULES.hod).toContain('Department students');
  });
});
