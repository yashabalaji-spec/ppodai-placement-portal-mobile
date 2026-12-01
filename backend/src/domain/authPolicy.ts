export const ROLES = [
  'admin',
  'faculty_mgmt',
  'principal',
  'placement_dean',
  'hod',
  'pcc',
  'fpc',
  'spc',
  'student',
  'hr',
] as const;

export type Role = (typeof ROLES)[number];
export type PortalMode = 'student' | 'placement_cell' | 'hr_staff' | 'admin';

export const DEPARTMENTS = [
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
] as const;

export const PLACEMENT_CELL_ROLES: readonly Role[] = [
  'pcc',
  'fpc',
  'spc',
  'hod',
  'placement_dean',
  'principal',
  'faculty_mgmt',
];

export function resolvePortalRole(
  mode: PortalMode,
  selectedRole?: Role,
): Role {
  if (mode === 'student') {
    return 'student';
  }
  if (mode === 'hr_staff') {
    return 'hr';
  }
  if (mode === 'admin') {
    return 'admin';
  }
  if (selectedRole && PLACEMENT_CELL_ROLES.includes(selectedRole)) {
    return selectedRole;
  }
  throw new Error('A valid Placement Cell role is required.');
}

export function isDepartmentCode(value: string): boolean {
  return DEPARTMENTS.includes(value as (typeof DEPARTMENTS)[number]);
}

export function matchesProvisionedRoleAndDepartment(
  provisionedRole: Role,
  provisionedDepartment: string | null,
  requestedRole: Role,
  selectedDepartment?: string,
): boolean {
  return (
    provisionedRole === requestedRole &&
    (requestedRole !== 'hod' ||
      (Boolean(selectedDepartment) &&
        provisionedDepartment === selectedDepartment))
  );
}

export function hasRequiredStudentContactVerification(
  role: Role,
  emailVerifiedAt: Date | null,
  phoneVerifiedAt: Date | null,
): boolean {
  return role !== 'student' || Boolean(emailVerifiedAt && phoneVerifiedAt);
}

export function isRole(value: string): value is Role {
  return ROLES.includes(value as Role);
}
