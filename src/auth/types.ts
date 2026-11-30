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

export type Permission =
  | 'auth:read:self'
  | 'auth:logout:self'
  | 'departments:read:assigned'
  | 'departments:read:any';

export type AuthUser = {
  id: string;
  identifier: string;
  email: string | null;
  displayName: string;
  role: RoleCode;
  departmentCodes: string[];
  permissions: Permission[];
};

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: AuthUser;
};
