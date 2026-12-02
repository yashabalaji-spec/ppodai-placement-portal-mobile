import {
  DEPARTMENTS,
  PLACEMENT_CELL_ROLES,
  ROLE_DESTINATIONS,
  ROLES,
  defaultRoleForPortalMode,
} from '../src/types/auth';

describe('website-matched authentication options', () => {
  test('keeps the approved ten roles and a distinct destination for each', () => {
    expect(ROLES).toHaveLength(10);
    expect(new Set(Object.values(ROLE_DESTINATIONS)).size).toBe(10);
    expect(ROLE_DESTINATIONS.faculty_mgmt).toBe('FacultyManagementWorkspace');
  });

  test('maps the four portal modes to their server-authenticated role choices', () => {
    expect(defaultRoleForPortalMode('student', 'admin')).toBe('student');
    expect(defaultRoleForPortalMode('placement_cell', 'faculty_mgmt')).toBe(
      'faculty_mgmt',
    );
    expect(defaultRoleForPortalMode('hr_staff', 'student')).toBe('hr');
    expect(defaultRoleForPortalMode('admin', 'student')).toBe('admin');
    expect(PLACEMENT_CELL_ROLES).toHaveLength(7);
  });

  test('offers the approved twelve HOD departments', () => {
    expect(DEPARTMENTS.map(({ code }) => code)).toEqual([
      'CSE',
      'ISE',
      'AIML',
      'AIDS',
      'ECE',
      'EEE',
      'ME',
      'CV',
      'CS-AIML',
      'AE',
      'MBA',
      'M.Tech',
    ]);
  });
});
