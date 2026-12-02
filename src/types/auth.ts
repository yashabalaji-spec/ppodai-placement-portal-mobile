import type { RootStackParamList } from './navigation';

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

export const ROLE_LABELS: Record<Role, string> = {
  admin: 'Admin',
  faculty_mgmt: 'Management',
  principal: 'Principal',
  placement_dean: 'Placement Dean',
  hod: 'HOD',
  pcc: 'PCC (PO)',
  fpc: 'FPC (Faculty)',
  spc: 'SPC (Student)',
  student: 'Student',
  hr: 'HR Recruiter',
};

export const PLACEMENT_CELL_ROLES: readonly Role[] = [
  'pcc',
  'fpc',
  'spc',
  'hod',
  'placement_dean',
  'principal',
  'faculty_mgmt',
];

export const DEPARTMENTS = [
  { code: 'CSE', name: 'Computer Science & Engineering' },
  { code: 'ISE', name: 'Information Science & Engineering' },
  { code: 'AIML', name: 'Artificial Intelligence & Machine Learning' },
  { code: 'AIDS', name: 'Artificial Intelligence & Data Science' },
  { code: 'ECE', name: 'Electronics & Communication Engineering' },
  { code: 'EEE', name: 'Electrical & Electronics Engineering' },
  { code: 'ME', name: 'Mechanical Engineering' },
  { code: 'CV', name: 'Civil Engineering' },
  { code: 'CS-AIML', name: 'Computer Science and AI & ML' },
  { code: 'AE', name: 'Aeronautical Engineering' },
  { code: 'MBA', name: 'Master of Business Administration' },
  { code: 'M.Tech', name: 'Master of Technology' },
] as const;

export const ROLE_DESTINATIONS: Record<Role, keyof RootStackParamList> = {
  admin: 'AdminWorkspace',
  faculty_mgmt: 'FacultyManagementWorkspace',
  principal: 'PrincipalWorkspace',
  placement_dean: 'PlacementDeanWorkspace',
  hod: 'HODWorkspace',
  pcc: 'PCCWorkspace',
  fpc: 'FPCWorkspace',
  spc: 'SPCWorkspace',
  student: 'StudentWorkspace',
  hr: 'HRWorkspace',
};

export const PORTAL_TITLES: Record<PortalMode, string> = {
  student: 'Student Login',
  placement_cell: 'Placement Cell Login',
  hr_staff: 'HR Recruiter Login',
  admin: 'Admin Login',
};

export type AuthUser = {
  id: string;
  identifier: string;
  displayName: string;
  role: Role;
  departmentCode: string | null;
};

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthUser;
};

export type LoginInput = {
  identifier: string;
  password: string;
  portalMode: PortalMode;
  selectedRole: Role;
  departmentCode?: string;
  rememberMe: boolean;
};

export function defaultRoleForPortalMode(
  mode: PortalMode,
  placementRole: Role,
): Role {
  if (mode === 'student') {
    return 'student';
  }
  if (mode === 'placement_cell') {
    return placementRole;
  }
  return mode === 'hr_staff' ? 'hr' : 'admin';
}
