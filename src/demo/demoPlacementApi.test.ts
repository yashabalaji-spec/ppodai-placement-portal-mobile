import { ROLE_CODES } from '../auth/types';
import {
  createLocalDemoAccessToken,
  LOCAL_DEMO_ACCOUNTS,
} from './demoAccounts';
import { demoPlacementApi } from './demoPlacementApi';
import { placementApi } from '../services/placementApi';

describe('isolated local demo service', () => {
  it('provides one synthetic account for each supported role', () => {
    expect(new Set(LOCAL_DEMO_ACCOUNTS.map(account => account.user.role))).toEqual(
      new Set(ROLE_CODES),
    );
    expect(LOCAL_DEMO_ACCOUNTS.every(account =>
      account.user.email?.endsWith('@example.invalid'),
    )).toBe(true);
  });

  it('keeps HOD correction reviews and changes within the assigned department', async () => {
    const token = createLocalDemoAccessToken('demo-hod');
    await demoPlacementApi.request(
      createLocalDemoAccessToken('demo-student'),
      '/student/profile-corrections',
      {
        method: 'POST',
        body: JSON.stringify({ reason: 'Please review my fictional sample profile.' }),
      },
    );
    const result = await demoPlacementApi.request<{
      requests: Array<{ id: string; department_code: string }>;
    }>(token, '/hod/profile-corrections');

    expect(result.requests).toHaveLength(1);
    expect(result.requests[0].department_code).toBe('CSE');
    await expect(
      demoPlacementApi.request(token, '/hod/profile-corrections/demo-correction-ise', {
        method: 'PATCH',
        body: JSON.stringify({ status: 'approved', remarks: '' }),
      }),
    ).rejects.toThrow('outside this HOD demo account department');
  });

  it('marks HR evaluations as deterministic and not AI-generated', async () => {
    const token = createLocalDemoAccessToken('demo-hr');
    const result = await demoPlacementApi.request<{
      evaluation: { method: string; aiGenerated: boolean; totalScore: number };
    }>(token, '/mock/hr/candidates/demo-candidate-1/evaluations', {
      method: 'POST',
      body: JSON.stringify({ jobDescriptionId: 'demo-job-1' }),
    });

    expect(result.evaluation.method).toBe('deterministic_mock_rules');
    expect(result.evaluation.aiGenerated).toBe(false);
    expect(result.evaluation.totalScore).toBeGreaterThanOrEqual(0);
    expect(result.evaluation.totalScore).toBeLessThanOrEqual(100);
  });

  it('rejects unknown demo routes and non-demo credentials', async () => {
    await expect(
      demoPlacementApi.request('production-token', '/student/profile'),
    ).rejects.toThrow('only active development demo sessions');
    await expect(
      demoPlacementApi.request(
        createLocalDemoAccessToken('demo-student'),
        '/student/production-database',
      ),
    ).rejects.toThrow('does not implement GET /student/production-database');
  });

  it('routes local demo requests without calling fetch', async () => {
    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Network access is disabled.'));
    try {
      const result = await placementApi.getStudentProfile(
        createLocalDemoAccessToken('demo-student'),
      );
      expect(result.profile.student_number).toBe('1GA99CS001');
      expect(fetchSpy).not.toHaveBeenCalled();
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
