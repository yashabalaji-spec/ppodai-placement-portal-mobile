import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  assertDemoSeedTarget,
  assertExistingStudentMappingsAgree,
  existingAccountMatches,
  parseDemoRoster,
  resolveDemoAccounts,
} from '../src/scripts/demoUserSeeder.js';
import type { ExistingDemoAccount } from '../src/scripts/demoUserSeeder.js';

const departments = [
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
];

function record(
  role: string,
  loginId: string,
  password = 'a sufficiently long test password',
): { role: string; name: string; loginId: string; password: string } {
  return { role, name: `Test ${loginId}`, loginId, password };
}

describe('demo account roster parsing', () => {
  it('requires all 85 roster rows by default', () => {
    const roster = Array.from({ length: 85 }, (_, index) =>
      record('hr', `hr-demo-${index + 1}`),
    );

    expect(parseDemoRoster(JSON.stringify(roster))).toHaveLength(85);
    expect(() => parseDemoRoster(JSON.stringify(roster.slice(1)))).toThrow(
      /exactly 85 accounts/,
    );
  });

  it('accepts exactly the requested count and preserves quoted field values', () => {
    const roster = [
      {
        role: 'student',
        name: "Student O'Neil",
        loginId: '1GA21CS001',
        password: "a valid password's exact text",
      },
    ];

    expect(parseDemoRoster(JSON.stringify(roster), 1)).toEqual(roster);
  });

  it('rejects wrong counts, duplicate identifiers, unsupported roles, and invalid passwords', () => {
    expect(() => parseDemoRoster('[]', 1)).toThrow(/exactly 1 accounts/);
    expect(() =>
      parseDemoRoster(
        JSON.stringify([record('student', '1GA21CS001'), record('student', '1ga21cs001')]),
        2,
      ),
    ).toThrow(/duplicate LoginIDs/);
    expect(() =>
      parseDemoRoster(JSON.stringify([record('unknown', 'user-1')]), 1),
    ).toThrow(/invalid fields/);
    expect(() =>
      parseDemoRoster(
        JSON.stringify([record('student', '1GA21CS001', 'short')]),
        1,
      ),
    ).toThrow(/invalid password length/);
  });
});

describe('demo account department mapping', () => {
  it('maps HOD, FPC, PCC, SPC, and student scopes only to existing departments', () => {
    const roster = parseDemoRoster(
      JSON.stringify([
        record('hod', 'HOD-CSE(AIML)-01'),
        record('fpc', 'FPC-CSE-01'),
        record('pcc', 'PCC-OFFICER-01'),
        record('spc', 'SPC-1GA22CS001'),
        record('student', '1GA21CI001'),
      ]),
      5,
    );

    const resolved = resolveDemoAccounts(roster, departments);
    expect(resolved.map(account => account.departmentCodes)).toEqual([
      ['CS-AIML'],
      ['CSE'],
      ['CSE'],
      ['CSE'],
      ['CS-AIML'],
    ]);
    expect(resolved[4]?.studentProfile).toEqual({
      usn: '1GA21CI001',
      departmentCode: 'CS-AIML',
      batch: '2021',
      admissionYear: 2021,
    });
  });

  it('maps every roster USN branch prefix to an existing department code', () => {
    const prefixes = [
      ['AD', 'AIDS'],
      ['AE', 'AE'],
      ['AI', 'AIML'],
      ['CI', 'CS-AIML'],
      ['CS', 'CSE'],
      ['CV', 'CV'],
      ['EC', 'ECE'],
      ['EE', 'EEE'],
      ['IS', 'ISE'],
      ['MB', 'MBA'],
      ['ME', 'ME'],
    ] as const;
    const roster = parseDemoRoster(
      JSON.stringify(
        prefixes.map(([prefix]) => record('student', `1GA21${prefix}001`)),
      ),
      prefixes.length,
    );

    expect(
      resolveDemoAccounts(roster, departments).map(
        account => account.studentProfile?.departmentCode,
      ),
    ).toEqual(prefixes.map(([, departmentCode]) => departmentCode));
  });

  it('rejects unmapped identifiers and departments absent from the database', () => {
    const roster = parseDemoRoster(
      JSON.stringify([record('student', '1GA21ZZ001')]),
      1,
    );
    expect(() => resolveDemoAccounts(roster, departments)).toThrow(
      /Cannot derive a department/,
    );

    const hodRoster = parseDemoRoster(
      JSON.stringify([record('hod', 'HOD-CSE-01')]),
      1,
    );
    expect(() => resolveDemoAccounts(hodRoster, ['ISE'])).toThrow(
      /not present in the database/,
    );
  });

  it('rejects a USN mapping that conflicts with existing student profiles', () => {
    const roster = parseDemoRoster(
      JSON.stringify([record('student', '1GA21CS001')]),
      1,
    );
    const account = resolveDemoAccounts(roster, departments)[0]!;

    expect(() =>
      assertExistingStudentMappingsAgree([account], [
        { usn: '1GA20CS123', departmentCode: 'CS-AIML' },
      ]),
    ).toThrow(/conflict with the roster/);
    expect(() =>
      assertExistingStudentMappingsAgree([account], [
        { usn: '1GA20CS123', departmentCode: 'CSE' },
      ]),
    ).not.toThrow();
  });

  it('marks an existing account as matching only when all supplied information and assignments match', () => {
    const expected = resolveDemoAccounts(
      parseDemoRoster(JSON.stringify([record('student', '1GA21CS001')]), 1),
      departments,
    )[0]!;
    const existing: ExistingDemoAccount = {
      displayName: expected.name,
      accountStatus: 'active',
      hasCredential: true,
      roleCode: 'student',
      departmentCodes: ['CSE'],
      studentProfile: {
        usn: '1GA21CS001',
        fullName: expected.name,
        departmentCode: 'CSE',
        batch: '2021',
        admissionYear: 2021,
      },
    };

    expect(existingAccountMatches(expected, existing)).toBe(true);
    expect(
      existingAccountMatches(expected, {
        ...existing,
        departmentCodes: ['ISE'],
      }),
    ).toBe(false);
  });
});

describe('demo seed target guard', () => {
  const developmentTarget = {
    databaseUrl:
      'postgresql://user:password@ep-demo.neon.tech/neondb?sslmode=require&channel_binding=require',
    nodeEnv: 'development',
    databaseSsl: true,
    branch: 'ppodai-development',
    allowedHost: 'ep-demo.neon.tech',
    allowedDatabase: 'neondb',
  };
  const testTargetPin = {
    hostSha256: createHash('sha256').update('ep-demo.neon.tech').digest('hex'),
    databaseName: 'neondb',
  };

  it('accepts only the explicitly pinned development Neon target', () => {
    expect(() => assertDemoSeedTarget(developmentTarget, testTargetPin)).not.toThrow();
  });

  it('rejects production mode and any host or database mismatch', () => {
    expect(() =>
      assertDemoSeedTarget(
        { ...developmentTarget, nodeEnv: 'production' },
        testTargetPin,
      ),
    ).toThrow(/explicitly configured development environment/);
    expect(() =>
      assertDemoSeedTarget({
        ...developmentTarget,
        databaseUrl:
          'postgresql://user:password@ep-production.neon.tech/neondb?sslmode=require',
        allowedHost: 'ep-production.neon.tech',
      }, testTargetPin),
    ).toThrow(/does not match the allowlisted development target/);
    expect(() =>
      assertDemoSeedTarget({
        ...developmentTarget,
        databaseUrl:
          'postgresql://user:password@ep-other.neon.tech/neondb?sslmode=require',
      }, testTargetPin),
    ).toThrow(/does not match the allowlisted development target/);
    expect(() =>
      assertDemoSeedTarget({
        ...developmentTarget,
        databaseUrl:
          'postgresql://user:password@ep-demo.neon.tech/otherdb?sslmode=require',
      }, testTargetPin),
    ).toThrow(/does not match the allowlisted development target/);
    expect(() =>
      assertDemoSeedTarget({
        ...developmentTarget,
        databaseUrl:
          'postgresql://user:password@ep-demo.neon.tech/neondb?sslmode=require&host=ep-other.neon.tech',
      }, testTargetPin),
    ).toThrow(/unsupported connection overrides/);
    expect(() =>
      assertDemoSeedTarget({
        ...developmentTarget,
        databaseUrl:
          'postgresql://user:password@ep-demo.neon.tech:5433/neondb?sslmode=require',
      }, testTargetPin),
    ).toThrow(/unsupported connection overrides/);
    expect(() =>
      assertDemoSeedTarget({
        ...developmentTarget,
        databaseUrl:
          'postgresql://user:password@ep-demo.neon.tech/neondb?sslmode=disable',
      }, testTargetPin),
    ).toThrow(/unsupported connection overrides/);
    expect(() =>
      assertDemoSeedTarget(
        { ...developmentTarget, branch: 'production' },
        testTargetPin,
      ),
    ).toThrow(/explicitly configured development environment/);
    expect(() =>
      assertDemoSeedTarget(
        {
          ...developmentTarget,
          databaseUrl:
            'postgresql://user:password@ep-other.neon.tech/neondb?sslmode=require',
          allowedHost: 'ep-other.neon.tech',
        },
        testTargetPin,
      ),
    ).toThrow(/does not match the allowlisted development target/);
  });

  it('does not let environment allowlists override the source-pinned host', () => {
    expect(() =>
      assertDemoSeedTarget({
        ...developmentTarget,
        databaseUrl:
          'postgresql://user:password@ep-other.neon.tech/neondb?sslmode=require',
        allowedHost: 'ep-other.neon.tech',
      }),
    ).toThrow(/does not match the allowlisted development target/);
  });
});
