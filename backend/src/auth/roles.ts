export const ROLE_CODES = [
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

export type RoleCode = (typeof ROLE_CODES)[number];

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

export type DepartmentCode = (typeof DEPARTMENTS)[number];

export const DEPARTMENT_SCOPED_ROLES = new Set<RoleCode>([
  'hod',
  'pcc',
  'fpc',
  'spc',
  'student',
]);

export type Permission =
  | 'auth:read:self'
  | 'auth:logout:self'
  | 'departments:read:assigned'
  | 'departments:read:any';

export function permissionsForRole(role: RoleCode): Permission[] {
  const permissions: Permission[] = ['auth:read:self', 'auth:logout:self'];

  if (role === 'admin') {
    permissions.push('departments:read:any');
  } else if (DEPARTMENT_SCOPED_ROLES.has(role)) {
    permissions.push('departments:read:assigned');
  }

  return permissions;
}

export function normalizeDepartmentCode(value: string): DepartmentCode | undefined {
  return DEPARTMENTS.find(code => code.toLowerCase() === value.trim().toLowerCase());
}
