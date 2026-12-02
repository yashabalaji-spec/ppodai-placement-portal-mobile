import type { AuthUser, Permission, RoleCode } from '../auth/types';
import type { Role } from '../types/auth';

export const DEMO_ACCOUNT_PASSWORD = 'DemoPass-2026';
export const LOCAL_DEMO_ACCESS_TOKEN_PREFIX = 'local-demo:';

export type LocalDemoAccount = {
  label: string;
  user: AuthUser;
};

export const DEMO_ROLE_LABELS: Record<Role, string> = {
  admin: 'Admin',
  principal: 'Principal',
  faculty_mgmt: 'Faculty Management',
  placement_dean: 'Placement Dean',
  hod: 'HOD',
  pcc: 'PCC',
  fpc: 'FPC',
  spc: 'SPC',
  student: 'Student',
  hr: 'HR',
};

const accountSpecs: Array<{
  identifier: string;
  displayName: string;
  role: Role;
  departmentCodes: string[];
}> = [
  { identifier: 'DEMO-ADMIN', displayName: 'Demo Administrator', role: 'admin', departmentCodes: [] },
  { identifier: 'DEMO-PRINCIPAL', displayName: 'Demo Principal', role: 'principal', departmentCodes: [] },
  { identifier: 'DEMO-FACULTY', displayName: 'Demo Faculty Management', role: 'faculty_mgmt', departmentCodes: [] },
  { identifier: 'DEMO-DEAN', displayName: 'Demo Placement Dean', role: 'placement_dean', departmentCodes: [] },
  { identifier: 'DEMO-HOD-CSE', displayName: 'Demo CSE HOD', role: 'hod', departmentCodes: ['CSE'] },
  { identifier: 'DEMO-PCC-CSE', displayName: 'Demo CSE PCC', role: 'pcc', departmentCodes: ['CSE'] },
  { identifier: 'DEMO-FPC-CSE', displayName: 'Demo CSE FPC', role: 'fpc', departmentCodes: ['CSE'] },
  { identifier: 'DEMO-SPC-CSE', displayName: 'Demo CSE SPC', role: 'spc', departmentCodes: ['CSE'] },
  { identifier: '1GA99CS001', displayName: 'Demo Student Aarav', role: 'student', departmentCodes: ['CSE'] },
  { identifier: 'DEMO-HR', displayName: 'Demo HR Recruiter', role: 'hr', departmentCodes: [] },
];

export const LOCAL_DEMO_ACCOUNTS: readonly LocalDemoAccount[] = accountSpecs.map(
  ({ identifier, displayName, role, departmentCodes }) => {
    const roleCode: RoleCode = role;
    const permissions: Permission[] = ['auth:read:self', 'auth:logout:self'];
    if (departmentCodes.length > 0) permissions.push('departments:read:assigned');
    if (role === 'admin') permissions.push('departments:read:any');
    return {
      label: DEMO_ROLE_LABELS[role],
      user: {
        id: `demo-${role}`,
        identifier,
        email: `${role.replace(/_/g, '-')}-demo@example.invalid`,
        displayName,
        role: roleCode,
        departmentCodes,
        permissions,
      },
    };
  },
);

export function findLocalDemoAccount(identifier: string): LocalDemoAccount | undefined {
  const normalized = identifier.trim().toLowerCase();
  return LOCAL_DEMO_ACCOUNTS.find(
    account =>
      account.user.identifier.toLowerCase() === normalized ||
      account.user.email?.toLowerCase() === normalized,
  );
}

export function findLocalDemoAccountById(id: string): LocalDemoAccount | undefined {
  return LOCAL_DEMO_ACCOUNTS.find(account => account.user.id === id);
}

export function createLocalDemoAccessToken(userId: string): string {
  return `${LOCAL_DEMO_ACCESS_TOKEN_PREFIX}${userId}`;
}

export function isLocalDemoAccessToken(value: string): boolean {
  return (
    __DEV__ &&
    value.startsWith(LOCAL_DEMO_ACCESS_TOKEN_PREFIX) &&
    findLocalDemoAccountById(value.slice(LOCAL_DEMO_ACCESS_TOKEN_PREFIX.length)) !== undefined
  );
}
