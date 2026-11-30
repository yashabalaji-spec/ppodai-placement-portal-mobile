import type { RoleCode } from '../auth/types';

export const ROLE_MODULES: Record<RoleCode, string[]> = {
  admin: ['User management', 'Staff management', 'Roles', 'Departments', 'Academic years', 'Settings', 'Audit logs', 'Institution overview'],
  faculty_mgmt: ['Faculty directory', 'Staff assignments', 'Account management', 'Department coverage'],
  principal: ['Institution overview', 'Placement overview', 'Department performance', 'Approvals', 'Reports'],
  placement_dean: ['Placement overview', 'Companies', 'Drive monitoring', 'Department statistics', 'Approvals', 'Reports'],
  hod: ['Department students', 'Placement statistics', 'Profile corrections', 'Verification queue', 'Department reports'],
  pcc: ['Companies', 'Create/edit drives', 'Eligibility', 'Registrations', 'Deadlines', 'Reminders', 'Student lists', 'Exports', 'Analytics'],
  fpc: ['Verification queue', 'Student review', 'Correction requests', 'Verification history'],
  spc: ['Notices', 'Announcements', 'Communication', 'Student support'],
  student: ['Profile', 'Personal information', 'Academic information', 'Masters information', 'Resume', 'Skills', 'Drives', 'Registrations', 'Opt-out', 'Off-campus offers', 'Notifications'],
  hr: ['Company profile', 'Job descriptions', 'Candidates', 'Screening', 'Reports'],
};
