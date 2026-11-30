import type { AuthContext } from '../auth/types.js';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      authContext?: AuthContext;
    }
  }
}

export {};
