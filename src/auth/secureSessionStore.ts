import * as Keychain from 'react-native-keychain';

const SESSION_SERVICE = 'com.gatppodaimobile.refresh-session';

export const secureSessionStore = {
  async readRefreshToken(): Promise<string | null> {
    const stored = await Keychain.getGenericPassword({ service: SESSION_SERVICE });
    return stored ? stored.password : null;
  },

  async writeRefreshToken(refreshToken: string): Promise<void> {
    await Keychain.setGenericPassword('refresh-token', refreshToken, {
      service: SESSION_SERVICE,
      accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  },

  async clear(): Promise<void> {
    await Keychain.resetGenericPassword({ service: SESSION_SERVICE });
  },
};
