import type { DepartmentCode, Permission, RoleCode } from './roles.js';

export type AuthUserRecord = {
  id: string;
  identifier: string;
  email: string | null;
  displayName: string;
  passwordHash: string;
  accountStatus: 'active' | 'disabled';
  role: RoleCode;
  departmentCodes: DepartmentCode[];
};

export type AuthContext = {
  id: string;
  identifier: string;
  email: string | null;
  displayName: string;
  role: RoleCode;
  departmentCodes: DepartmentCode[];
  permissions: Permission[];
  sessionId: string;
};

export type PublicUser = Omit<AuthContext, 'sessionId'>;

export type StaffRole = Exclude<RoleCode, 'admin' | 'student'>;

export type StaffRecord = {
  id: string;
  identifier: string;
  email: string | null;
  displayName: string;
  role: StaffRole | 'admin';
  departmentCodes: DepartmentCode[];
  accountStatus: 'active' | 'disabled';
};

export type SessionRotationResult =
  | { status: 'rotated'; userId: string }
  | { status: 'replay' | 'expired' | 'revoked' | 'disabled' | 'invalid' };

export type AuthAuditEvent = {
  userId: string | null;
  eventType: string;
  requestId: string;
  metadata?: Record<string, string | number | boolean | null>;
};

export interface AuthRepository {
  ping(): Promise<void>;
  consumeRateLimit(
    bucketHash: string,
    maxRequests: number,
    windowMs: number,
    now: Date,
  ): Promise<{ allowed: boolean; retryAfterSeconds: number }>;
  pruneRateLimits(olderThan: Date): Promise<void>;
  findUserByIdentifier(identifier: string): Promise<AuthUserRecord | null>;
  createSession(input: {
    sessionId: string;
    userId: string;
    refreshTokenHash: string;
    rememberMe: boolean;
    expiresAt: Date;
  }): Promise<void>;
  getAuthContext(userId: string, sessionId: string): Promise<AuthContext | null>;
  rotateRefreshToken(input: {
    sessionId: string;
    currentTokenHash: string;
    nextTokenHash: string;
    now: Date;
  }): Promise<SessionRotationResult>;
  revokeByRefreshToken(sessionId: string, tokenHash: string): Promise<string | null>;
  createPasswordReset(input: {
    requestId: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  invalidatePasswordReset(tokenHash: string): Promise<void>;
  completePasswordReset(input: {
    tokenHash: string;
    passwordHash: string;
    now: Date;
  }): Promise<string | null>;
  getDepartment(code: DepartmentCode): Promise<{ code: DepartmentCode; name: string } | null>;
  listStaff(): Promise<StaffRecord[]>;
  inviteStaff(input: {
    userId: string;
    email: string;
    displayName: string;
    role: StaffRole;
    departmentCodes: DepartmentCode[];
    passwordHash: string;
    actorUserId: string;
    requestId: string;
  }): Promise<StaffRecord>;
  recordAudit(event: AuthAuditEvent): Promise<void>;
}

export interface ResetEmailSender {
  sendPasswordReset(input: {
    to: string;
    displayName: string;
    token: string;
    expiresAt: Date;
  }): Promise<void>;
}

export type LoginResult = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: PublicUser;
};
