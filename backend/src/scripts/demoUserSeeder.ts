import { createHash } from 'node:crypto';
import { z } from 'zod';
import { validatePassword } from '../auth/password.js';
import { DEPARTMENT_SCOPED_ROLES, ROLE_CODES, normalizeDepartmentCode } from '../auth/roles.js';
import type { DepartmentCode, RoleCode } from '../auth/roles.js';

export const DEMO_ROSTER_COUNT = 85;

// This endpoint fingerprint is source-pinned so environment allowlists cannot redirect writes.
const DEVELOPMENT_TARGET_PIN = {
  hostSha256: 'edc1d7faccea9e1f3b02d6862f07efe1002f5abf957f97be72b4bc8ef393f41a',
  databaseName: 'neondb',
};

const rosterRecordSchema = z
  .object({
    role: z.enum(ROLE_CODES),
    name: z.string().min(1).max(120),
    loginId: z.string().min(2).max(254),
    password: z.string(),
  })
  .strict();

const USN_DEPARTMENT_CODES: Record<string, DepartmentCode> = {
  AD: 'AIDS',
  AE: 'AE',
  AI: 'AIML',
  CI: 'CS-AIML',
  CS: 'CSE',
  CV: 'CV',
  EC: 'ECE',
  EE: 'EEE',
  IS: 'ISE',
  MB: 'MBA',
  ME: 'ME',
};

const IDENTIFIER_DEPARTMENT_ALIASES: Record<string, DepartmentCode> = {
  'CSE-AIML': 'CS-AIML',
  'CSE(AIML)': 'CS-AIML',
};

export type DemoRosterRecord = {
  role: RoleCode;
  name: string;
  loginId: string;
  password: string;
};

export type StudentProfileSeed = {
  usn: string;
  departmentCode: DepartmentCode;
  batch: string;
  admissionYear: number;
};

export type ResolvedDemoAccount = DemoRosterRecord & {
  departmentCodes: DepartmentCode[];
  studentProfile?: StudentProfileSeed;
};

export type ExistingDemoAccount = {
  displayName: string;
  accountStatus: string;
  hasCredential: boolean;
  roleCode: string | null;
  departmentCodes: string[];
  studentProfile: {
    usn: string;
    fullName: string;
    departmentCode: string;
    batch: string;
    admissionYear: number;
  } | null;
};

export function parseDemoRoster(
  content: string,
  expectedCount = DEMO_ROSTER_COUNT,
): DemoRosterRecord[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content) as unknown;
  } catch {
    throw new Error('Demo roster is not valid JSON.');
  }

  if (!Array.isArray(parsed) || parsed.length !== expectedCount) {
    throw new Error(`Demo roster must contain exactly ${expectedCount} accounts.`);
  }

  const identifiers = new Set<string>();
  return parsed.map((entry: unknown, index: number) => {
    const result = rosterRecordSchema.safeParse(entry);
    if (!result.success) {
      throw new Error(`Demo roster entry ${index + 1} has invalid fields.`);
    }

    const record = result.data;
    if (
      !record.name.trim() ||
      !record.loginId.trim() ||
      record.loginId !== record.loginId.trim() ||
      /[\u0000-\u001f\u007f]/.test(record.name) ||
      /[\u0000-\u001f\u007f]/.test(record.loginId)
    ) {
      throw new Error(`Demo roster entry ${index + 1} has invalid fields.`);
    }

    try {
      validatePassword(record.password);
    } catch {
      throw new Error(`Demo roster entry ${index + 1} has an invalid password length.`);
    }

    const normalizedIdentifier = record.loginId.toLowerCase();
    if (identifiers.has(normalizedIdentifier)) {
      throw new Error(`Demo roster contains duplicate LoginIDs at entry ${index + 1}.`);
    }
    identifiers.add(normalizedIdentifier);
    return record;
  });
}

function studentUsnParts(value: string): {
  admissionYear: number;
  departmentPrefix: string;
} {
  const match = /^1GA(\d{2})([A-Z]{2,4})\d{3}$/i.exec(value);
  if (!match) {
    throw new Error(`Cannot derive a department from LoginID ${value}.`);
  }

  return {
    admissionYear: 2000 + Number(match[1]!),
    departmentPrefix: match[2]!.toUpperCase(),
  };
}

function databaseDepartment(
  candidate: string,
  existingDepartmentCodes: string[],
  loginId: string,
): DepartmentCode {
  const actualCode = existingDepartmentCodes.find(
    code => code.toLowerCase() === candidate.toLowerCase(),
  );
  const normalizedCode = actualCode ? normalizeDepartmentCode(actualCode) : undefined;
  if (!normalizedCode) {
    throw new Error(
      `Department mapping for LoginID ${loginId} is not present in the database.`,
    );
  }
  return normalizedCode;
}

function identifierDepartment(
  loginId: string,
  rolePrefix: 'HOD' | 'FPC',
  existingDepartmentCodes: string[],
): DepartmentCode {
  const match = new RegExp(
    `^${rolePrefix}-([A-Z]+(?:\\([A-Z]+\\))?(?:-[A-Z]+)*)-\\d+$`,
    'i',
  ).exec(loginId);
  if (!match) {
    throw new Error(`Cannot derive a department from LoginID ${loginId}.`);
  }
  const identifierCode = match[1]!.toUpperCase();
  const candidate =
    IDENTIFIER_DEPARTMENT_ALIASES[identifierCode] ?? identifierCode;
  return databaseDepartment(candidate, existingDepartmentCodes, loginId);
}

function usnDepartment(
  usn: string,
  existingDepartmentCodes: string[],
): { departmentCode: DepartmentCode; admissionYear: number } {
  const { admissionYear, departmentPrefix } = studentUsnParts(usn);
  const candidate = USN_DEPARTMENT_CODES[departmentPrefix];
  if (!candidate) {
    throw new Error(`Cannot derive a department from LoginID ${usn}.`);
  }
  return {
    departmentCode: databaseDepartment(candidate, existingDepartmentCodes, usn),
    admissionYear,
  };
}

export function resolveDemoAccounts(
  roster: DemoRosterRecord[],
  existingDepartmentCodes: string[],
): ResolvedDemoAccount[] {
  return roster.map(record => {
    let departmentCode: DepartmentCode | undefined;
    let studentProfile: StudentProfileSeed | undefined;

    if (record.role === 'hod') {
      departmentCode = identifierDepartment(
        record.loginId,
        'HOD',
        existingDepartmentCodes,
      );
    } else if (record.role === 'fpc') {
      departmentCode = identifierDepartment(
        record.loginId,
        'FPC',
        existingDepartmentCodes,
      );
    } else if (record.role === 'pcc') {
      departmentCode = databaseDepartment(
        'CSE',
        existingDepartmentCodes,
        record.loginId,
      );
    } else if (record.role === 'spc') {
      const usn = /^SPC-(.+)$/i.exec(record.loginId)?.[1];
      if (!usn) {
        throw new Error(`Cannot derive a department from LoginID ${record.loginId}.`);
      }
      departmentCode = usnDepartment(usn, existingDepartmentCodes).departmentCode;
    } else if (record.role === 'student') {
      const mapped = usnDepartment(record.loginId, existingDepartmentCodes);
      departmentCode = mapped.departmentCode;
      studentProfile = {
        usn: record.loginId,
        departmentCode: mapped.departmentCode,
        batch: String(mapped.admissionYear),
        admissionYear: mapped.admissionYear,
      };
    }

    if (
      DEPARTMENT_SCOPED_ROLES.has(record.role) &&
      departmentCode === undefined
    ) {
      throw new Error(`Department mapping is required for LoginID ${record.loginId}.`);
    }

    return {
      ...record,
      departmentCodes: departmentCode ? [departmentCode] : [],
      ...(studentProfile ? { studentProfile } : {}),
    };
  });
}

export function assertExistingStudentMappingsAgree(
  accounts: ResolvedDemoAccount[],
  existingMappings: Array<{ usn: string; departmentCode: string }>,
): void {
  const expectedByPrefix = new Map<string, DepartmentCode>();
  for (const account of accounts) {
    if (!account.studentProfile) continue;
    const { departmentPrefix } = studentUsnParts(account.studentProfile.usn);
    expectedByPrefix.set(departmentPrefix, account.studentProfile.departmentCode);
  }

  const observedByPrefix = new Map<string, Set<string>>();
  for (const mapping of existingMappings) {
    const match = /^1GA\d{2}([A-Z]{2,4})\d{3}$/i.exec(mapping.usn.trim());
    if (!match) continue;
    const prefix = match[1]!.toUpperCase();
    if (!expectedByPrefix.has(prefix)) continue;
    const departments = observedByPrefix.get(prefix) ?? new Set<string>();
    departments.add(mapping.departmentCode);
    observedByPrefix.set(prefix, departments);
  }

  for (const [prefix, observed] of observedByPrefix) {
    const expected = expectedByPrefix.get(prefix);
    if (observed.size !== 1 || (expected && !observed.has(expected))) {
      throw new Error(
        'Existing student records conflict with the roster USN department mapping.',
      );
    }
  }
}

export function existingAccountMatches(
  expected: ResolvedDemoAccount,
  existing: ExistingDemoAccount,
): boolean {
  if (
    existing.displayName !== expected.name ||
    existing.accountStatus !== 'active' ||
    !existing.hasCredential ||
    existing.roleCode !== expected.role
  ) {
    return false;
  }

  const expectedDepartments = [...expected.departmentCodes].sort();
  const existingDepartments = [...existing.departmentCodes].sort();
  if (
    expectedDepartments.length !== existingDepartments.length ||
    expectedDepartments.some((code, index) => code !== existingDepartments[index])
  ) {
    return false;
  }

  if (!expected.studentProfile) return existing.studentProfile === null;
  const profile = existing.studentProfile;
  return Boolean(
    profile &&
      profile.usn === expected.studentProfile.usn &&
      profile.fullName === expected.name &&
      profile.departmentCode === expected.studentProfile.departmentCode &&
      profile.batch === expected.studentProfile.batch &&
      profile.admissionYear === expected.studentProfile.admissionYear,
  );
}

export function assertDemoSeedTarget(
  input: {
    databaseUrl: string;
    nodeEnv: string | undefined;
    databaseSsl: boolean;
    branch: string | undefined;
    allowedHost: string | undefined;
    allowedDatabase: string | undefined;
  },
  targetPin = DEVELOPMENT_TARGET_PIN,
): void {
  if (
    input.nodeEnv !== 'development' ||
    input.branch !== 'ppodai-development' ||
    !input.databaseSsl
  ) {
    throw new Error('Demo seeding requires the explicitly configured development environment.');
  }
  if (!input.allowedHost || !input.allowedDatabase) {
    throw new Error('Demo seeding requires an explicit development database host and name allowlist.');
  }

  let target: URL;
  try {
    target = new URL(input.databaseUrl);
  } catch {
    throw new Error('Demo seeding database URL is invalid.');
  }

  if (target.protocol !== 'postgres:' && target.protocol !== 'postgresql:') {
    throw new Error('Demo seeding database URL is invalid.');
  }
  const queryParameters = [...target.searchParams.keys()];
  const sslModes = target.searchParams
    .getAll('sslmode')
    .map(value => value.toLowerCase());
  const channelBindings = target.searchParams
    .getAll('channel_binding')
    .map(value => value.toLowerCase());
  if (
    (target.port !== '' && target.port !== '5432') ||
    target.hash ||
    queryParameters.some(
      parameter =>
        !['sslmode', 'channel_binding'].includes(parameter.toLowerCase()),
    ) ||
    sslModes.length > 1 ||
    (sslModes.length === 1 &&
      !['require', 'verify-ca', 'verify-full'].includes(sslModes[0]!)) ||
    channelBindings.length > 1 ||
    (channelBindings.length === 1 &&
      !['require', 'prefer'].includes(channelBindings[0]!))
  ) {
    throw new Error('Demo seeding database URL contains unsupported connection overrides.');
  }

  const host = target.hostname.toLowerCase();
  let databaseName: string;
  try {
    databaseName = decodeURIComponent(target.pathname.replace(/^\/+/, ''));
  } catch {
    throw new Error('Demo seeding database URL is invalid.');
  }
  const hostSha256 = createHash('sha256').update(host).digest('hex');
  const productionLike = /prod|production|primary|main/i.test(
    `${host} ${databaseName}`,
  );
  if (
    !host.endsWith('.neon.tech') ||
    productionLike ||
    hostSha256 !== targetPin.hostSha256 ||
    databaseName !== targetPin.databaseName ||
    host !== input.allowedHost.toLowerCase() ||
    databaseName !== input.allowedDatabase ||
    input.allowedDatabase !== targetPin.databaseName
  ) {
    throw new Error('Demo seeding database target does not match the allowlisted development target.');
  }
}
