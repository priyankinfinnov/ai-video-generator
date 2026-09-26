export interface AuthenticatedUser {
  id: number;
  email: string;
  name: string;
  phoneNumber: string | null;
  isVerified: boolean;
  isEnabled: boolean;
  teamId: number;
}

export interface JwtAuthPayload {
  userId: number;
  email: string;
  teamId: number;
  type: "auth";
  iat?: number;
  exp?: number;
}

export interface JwtVerificationPayload {
  userId: number;
  email: string;
  type: "verification";
  iat?: number;
  exp?: number;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      teamId?: number;
    }
  }
}
