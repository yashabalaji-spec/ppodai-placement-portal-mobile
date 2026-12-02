import Config from 'react-native-config';

const configuredBaseUrl = Config.API_BASE_URL?.trim().replace(/\/+$/, '');

if (!configuredBaseUrl) {
  throw new Error('API_BASE_URL is not configured for this application build.');
}

export const API_BASE_URL = `${configuredBaseUrl}/`;

export function getApiBaseUrl(): string {
  return API_BASE_URL.replace(/\/$/, '');
}
