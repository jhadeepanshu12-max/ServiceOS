import jwt, { type JwtPayload, type SignOptions } from "jsonwebtoken";
import { randomUUID } from "node:crypto";

const JWT_ISSUER = "serviceos";
const JWT_AUDIENCE = "serviceos-web";
const ACCESS_TOKEN_EXPIRY: SignOptions["expiresIn"] = "15m";

export interface AccessTokenPayload extends JwtPayload {
  sub: string;
  tokenUse: "access";
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("JWT_SECRET is missing or insecure.");
  }

  return secret;
}

export function assertJwtSecretConfigured(): void {
  getJwtSecret();
}

export function createAccessToken(userId: string): string {
  if (!userId || !userId.trim()) {
    throw new Error("A valid user ID is required.");
  }

  return jwt.sign(
    { tokenUse: "access" },
    getJwtSecret(),
    {
      algorithm: "HS256",
      subject: userId,
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
      expiresIn: ACCESS_TOKEN_EXPIRY,
      jwtid: randomUUID(),
    },
  );
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  if (!token || typeof token !== "string") {
    throw new Error("Invalid access token.");
  }

  const decoded = jwt.verify(token, getJwtSecret(), {
    algorithms: ["HS256"],
    issuer: JWT_ISSUER,
    audience: JWT_AUDIENCE,
  });

  if (
    typeof decoded === "string" ||
    !decoded.sub ||
    decoded.tokenUse !== "access"
  ) {
    throw new Error("Invalid access token payload.");
  }

  return decoded as AccessTokenPayload;
}
