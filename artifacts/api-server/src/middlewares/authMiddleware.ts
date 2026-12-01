import type { Request, Response, NextFunction } from "express";
import { db, fightersTable, usersTable, userRolesTable, type Fighter } from "@workspace/db";
import { eq } from "drizzle-orm";
import { verifyToken, isSessionRevoked } from "../routes/auth";
import { ensureFighter } from "../lib/ensureFighter";

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId?: string;
      isJunior?: boolean;
      /** AI-consent columns read by requireAuth in the same query as the user row (saves a round trip). */
      aiConsentSnapshot?: { version: string | null; acceptedAt: Date | null };
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    req.log.warn({ url: req.url }, "requireAuth: no Bearer token");
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  const token = header.slice(7);
  verifyToken(token)
    .then(async (payload) => {
      if (!payload) {
        req.log.warn({ url: req.url }, "requireAuth: invalid token");
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      // Verify the user still exists in the DB.  A valid JWT for a deleted
      // account must not grant access — this is the global revocation check
      // since JWTs are otherwise not revocable.
      const [user] = await db
        .select({ id: usersTable.id, passwordChangedAt: usersTable.passwordChangedAt, isJunior: usersTable.isJunior,
          aiConsentVersion: usersTable.aiAnalysisConsentVersion,
          aiConsentAt: usersTable.aiAnalysisConsentAt,
        })
        .from(usersTable)
        .where(eq(usersTable.id, payload.userId))
        .limit(1);
      if (!user) {
        req.log.warn({ url: req.url, userId: payload.userId }, "requireAuth: user not found");
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      // A password reset revokes every session issued before it.
      if (isSessionRevoked(payload.iat, user.passwordChangedAt)) {
        req.log.warn({ url: req.url, userId: payload.userId }, "requireAuth: session predates password change");
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      req.userId = payload.userId;
      req.isJunior = user.isJunior;
      req.aiConsentSnapshot = { version: user.aiConsentVersion, acceptedAt: user.aiConsentAt };
      next();
    })
    .catch((err) => {
      req.log.error({ err }, "requireAuth: token verification threw");
      res.status(500).json({ error: "Internal error" });
    });
}

/**
 * The signed-in user's fighter. Every account has one (sign-up creates a blank stub), but accounts
 * made by older builds, or stalled before their first save, may not: the stub is created here on
 * first read, so callers never see null for a real user.
 */
export async function getUserFighter(req: Request): Promise<Fighter | null> {
  const uid = req.userId;
  if (!uid) return null;
  const [fighter] = await db
    .select()
    .from(fightersTable)
    .where(eq(fightersTable.userId, uid))
    .limit(1);
  if (fighter) return fighter;
  // Junior Portal: an account whose only roles are parent/coach (no athlete role, no fighter row) is
  // not an athlete and must never get a stub fighter. Accounts with NO role rows are existing
  // athletes and behave exactly as before.
  const roles = await db.select({ role: userRolesTable.role }).from(userRolesTable).where(eq(userRolesTable.userId, uid));
  if (roles.length > 0 && !roles.some((r) => r.role === "athlete")) return null;
  try {
    return await ensureFighter(uid);
  } catch (err) {
    req.log?.warn({ err }, "ensureFighter failed");
    return null;
  }
}
