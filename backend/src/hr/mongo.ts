import { MongoClient, type Db } from 'mongodb';
import { HttpError } from '../errors.js';

export type HrMongoContext = {
  client: MongoClient;
  database: Db;
};

export type HrMongoConfig = {
  uri: string;
  database: string;
};

export function createHrMongoConnection(config: HrMongoConfig): {
  getContext(): Promise<HrMongoContext>;
  close(): Promise<void>;
} {
  const client = new MongoClient(config.uri, {
    maxPoolSize: 10,
    retryWrites: true,
    serverSelectionTimeoutMS: 5000,
  });
  let connection: Promise<MongoClient> | undefined;

  return {
    async getContext() {
      try {
        connection ??= client.connect().catch((error: unknown) => {
          connection = undefined;
          throw error;
        });
        await connection;
        return { client, database: client.db(config.database) };
      } catch {
        throw new HttpError(
          503,
          'hr_database_unavailable',
          'HR data is temporarily unavailable.',
        );
      }
    },
    async close() {
      connection = undefined;
      await client.close();
    },
  };
}
