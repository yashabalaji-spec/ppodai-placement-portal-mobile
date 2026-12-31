import { describe, expect, it } from 'vitest';
import { inviteStaffSchema } from '../src/auth/adminRoutes.js';

describe('admin staff invitation policy', () => {
  it('normalizes email and requires departments for scoped roles', () => {
    expect(inviteStaffSchema.parse({
      displayName: 'Department Lead',
      email: 'HOD@example.invalid',
      role: 'hod',
      departmentCodes: ['CSE'],
    })).toMatchObject({
      email: 'hod@example.invalid',
      role: 'hod',
      departmentCodes: ['CSE'],
    });

    expect(inviteStaffSchema.safeParse({
      displayName: 'Department Lead',
      email: 'hod@example.invalid',
      role: 'hod',
      departmentCodes: [],
    }).success).toBe(false);
  });

  it('rejects Admin invitations and department assignments for unscoped roles', () => {
    expect(inviteStaffSchema.safeParse({
      displayName: 'Admin',
      email: 'admin@example.invalid',
      role: 'admin',
      departmentCodes: [],
    }).success).toBe(false);
    expect(inviteStaffSchema.safeParse({
      displayName: 'Placement Dean',
      email: 'dean@example.invalid',
      role: 'placement_dean',
      departmentCodes: ['CSE'],
    }).success).toBe(false);
  });
});
