import assert from 'node:assert/strict';
import test from 'node:test';
import { loadConfig } from '../config/env.js';

function validEnvironment(overrides: NodeJS.ProcessEnv = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://test:test@localhost:5432/mobile_test',
    DATABASE_SSL: 'false',
    JWT_ACCESS_SECRET: 'a-test-jwt-secret-with-at-least-32-characters',
    TOKEN_HASH_SECRET: 'a-test-token-hash-secret-with-32-characters',
    ...overrides,
  };
}

test('HR Mongo configuration is disabled unless both settings are supplied', () => {
  assert.equal(loadConfig(validEnvironment()).hrMongo, undefined);
  assert.throws(
    () => loadConfig(validEnvironment({ HR_MONGODB_URI: 'mongodb+srv://cluster.example.net' })),
    /HR_MONGODB_URI and HR_MONGODB_DATABASE/,
  );
});

test('HR Mongo config requires TLS-enabled Atlas URI and a valid database name', () => {
  assert.throws(
    () => loadConfig(validEnvironment({
      HR_MONGODB_URI: 'mongodb+srv://cluster.example.net/?tls=false',
      HR_MONGODB_DATABASE: 'portal_hr',
    })),
    /TLS-enabled mongodb\+srv/,
  );
  assert.throws(
    () => loadConfig(validEnvironment({
      HR_MONGODB_URI: 'mongodb+srv://cluster.example.net',
      HR_MONGODB_DATABASE: 'invalid/database',
    })),
    /valid database name/,
  );
  const config = loadConfig(validEnvironment({
    HR_MONGODB_URI: 'mongodb+srv://cluster.example.net',
    HR_MONGODB_DATABASE: 'portal_hr',
  }));
  assert.deepEqual(config.hrMongo, {
    uri: 'mongodb+srv://cluster.example.net',
    database: 'portal_hr',
  });
});
