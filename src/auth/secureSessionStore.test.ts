import * as Keychain from 'react-native-keychain';
import { secureSessionStore } from './secureSessionStore';

jest.mock('react-native-keychain', () => ({
  ACCESSIBLE: { WHEN_UNLOCKED_THIS_DEVICE_ONLY: 'device-only' },
  getGenericPassword: jest.fn(),
  setGenericPassword: jest.fn(),
  resetGenericPassword: jest.fn(),
}));

describe('secure refresh-token storage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('fails when the platform secure store refuses to persist the token', async () => {
    jest.mocked(Keychain.setGenericPassword).mockResolvedValue(false);

    await expect(
      secureSessionStore.writeRefreshToken('refresh-token'),
    ).rejects.toThrow('The secure credential store refused the session token.');
  });
});
