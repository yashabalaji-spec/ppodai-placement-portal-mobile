import type { AuthContext } from './types.js';
import type { DepartmentCode } from './roles.js';

export function canAccessDepartment(
  context: AuthContext,
  departmentCode: DepartmentCode,
): boolean {
  if (context.role === 'admin') return true;
  return context.departmentCodes.includes(departmentCode);
}
