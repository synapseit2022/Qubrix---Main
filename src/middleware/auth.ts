import { NextFunction, Request, Response } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import {
  classifyFirebaseVerificationError,
  verifyFirebaseIdToken,
} from '../lib/firebase-admin.ts';
import { getCachedUserByUid, getOrCreateUser, isBootstrapAdminEmail } from '../db/users.ts';
import {
  DbUserRow,
  getPlatformSettings,
  previewCouponCode,
  previewInviteCode,
  resolveUserPermissions,
} from '../../server/services/accessControlService.ts';
import { previewAgencyLicenseKey } from '../../server/services/agencyService.ts';
import { recordAndCheckUserSession } from '../../server/services/managementService.ts';
import {
  extractPersonalSecurityTokenFromRequest,
  verifyPersonalSecurityToken,
} from '../../server/services/personalPasswordService.ts';
import { FeatureKey } from '../types/access.ts';
import type { RbacPermissionKey } from '../types/rbac.ts';
import { hasUserRbacPermission } from '../../server/services/rbacService.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: DbUserRow;
  isNewUser?: boolean;
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  if (!token || token === 'null' || token === 'undefined') return null;
  return token;
}

async function authenticateFirebaseRequest(req: AuthRequest): Promise<{
  ok: boolean;
  statusCode?: number;
  code?: string;
  error?: string;
}> {
  const token = extractBearerToken(req);
  if (!token) {
    return {
      ok: false,
      statusCode: 401,
      code: 'AUTH_HEADER_MISSING',
      error: 'Authentication required. Please sign in with your Firebase account.',
    };
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await verifyFirebaseIdToken(token);
  } catch (error) {
    const classified = classifyFirebaseVerificationError(error);
    console.error('Firebase token verification error:', classified.code, error);
    return {
      ok: false,
      statusCode: 401,
      code: classified.code,
      error: classified.message,
    };
  }

  req.user = decoded;
  const email = decoded.email || `${decoded.uid}@user.local`;
  const isRootAdmin = isBootstrapAdminEmail(email);

  try {
    const existing = await getCachedUserByUid(decoded.uid);

    if (!existing && !isRootAdmin) {
      const plat = await getPlatformSettings();
      if (!plat.allowNewRegistrations) {
        return {
          ok: false,
          statusCode: 403,
          code: 'REGISTRATIONS_CLOSED',
          error: 'New member registrations are currently paused by the Administrator.',
        };
      }
      if (plat.requireInviteToJoin) {
        const candidateInvite =
          typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim() : '';
        const candidateCoupon =
          typeof req.body?.couponCode === 'string' ? req.body.couponCode.trim() : '';
        const candidateLicense =
          typeof req.body?.licenseKey === 'string' ? req.body.licenseKey.trim() : '';
        const [invitePrev, couponPrev, licensePrev] = await Promise.all([
          candidateInvite ? previewInviteCode(candidateInvite) : Promise.resolve(null),
          candidateCoupon ? previewCouponCode(candidateCoupon) : Promise.resolve(null),
          candidateLicense ? previewAgencyLicenseKey(candidateLicense) : Promise.resolve(null),
        ]);
        if (!invitePrev?.valid && !couponPrev?.valid && !licensePrev?.valid) {
          return {
            ok: false,
            statusCode: 403,
            code: 'INVITE_REQUIRED',
            error:
              invitePrev?.reason ||
              couponPrev?.reason ||
              licensePrev?.reason ||
              'An active Admin invite link (?invite=CODE), license key, or valid coupon code is required to register.',
          };
        }
      }
    }

    req.isNewUser = !existing;
    req.dbUser = (await getOrCreateUser(decoded.uid, email, decoded.name)) as DbUserRow;

    // Record active session metadata & enforce admin-revoked session sign-out
    const forwardedIp = String(req.headers['x-forwarded-for'] || req.ip || '')
      .split(',')[0]
      .trim();
    const sessionCheck = await recordAndCheckUserSession({
      userId: req.dbUser.id,
      uid: decoded.uid,
      authTimeSec: Number(decoded.auth_time || 0),
      ipAddress: forwardedIp,
      userAgent: String(req.headers['user-agent'] || ''),
    }).catch(() => ({ revoked: false, sessionKey: '' }));

    if (sessionCheck.revoked) {
      return {
        ok: false,
        statusCode: 401,
        code: 'SESSION_REVOKED',
        error: 'This session was signed out by an administrator. Please sign in again.',
      };
    }

    return { ok: true };
  } catch (dbErr) {
    const errObj = dbErr as { code?: string; message?: string; cause?: { code?: string; message?: string } } | null;
    const sqlCode = String(errObj?.cause?.code || errObj?.code || '');
    const sqlMsg = String(errObj?.cause?.message || errObj?.message || '');
    console.error('Auth workspace DB synchronization error:', { sqlCode, dbErr });

    const isTransientConn =
      ['ECONNRESET', 'ECONNREFUSED', 'ECONNABORTED', 'ENOENT', 'ETIMEDOUT', '57P01', '57P02', '57P03', '08001', '08003', '08004', '08006'].includes(sqlCode) ||
      /Connection terminated|timeout exceeded|ECONNRESET|ECONNREFUSED|ENOENT|socket hang up/i.test(sqlMsg);

    if (isTransientConn) {
      return {
        ok: false,
        statusCode: 503,
        code: 'DATABASE_UNAVAILABLE',
        error:
          'Workspace database is temporarily unavailable or waking up. Please click Retry Sync in a moment.',
      };
    }

    return {
      ok: false,
      statusCode: 500,
      code: 'DATABASE_SYNC_ERROR',
      error: 'Unable to synchronize your workspace profile with the database. Please try again.',
    };
  }
}

function enforcePersonalSecurityUnlock(req: AuthRequest): {
  ok: boolean;
  statusCode?: number;
  code?: string;
  error?: string;
} {
  const dbUser = req.dbUser;
  if (!dbUser) {
    return {
      ok: false,
      statusCode: 401,
      error: 'Authentication required.',
    };
  }
  if (!dbUser.personalPasswordHash) {
    return {
      ok: false,
      statusCode: 401,
      code: 'PERSONAL_PASSWORD_SETUP_REQUIRED',
      error: 'Mandatory personal security password setup is required before accessing the terminal.',
    };
  }
  const token = extractPersonalSecurityTokenFromRequest(req);
  const valid = verifyPersonalSecurityToken(token, {
    userId: dbUser.id,
    uid: dbUser.uid,
    passwordHash: dbUser.personalPasswordHash,
  });
  if (!valid) {
    return {
      ok: false,
      statusCode: 401,
      code: 'PERSONAL_PASSWORD_REQUIRED',
      error: 'Enter your personal security password to unlock workspace access.',
    };
  }
  return { ok: true };
}

export const requireFirebaseIdentity = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const result = await authenticateFirebaseRequest(req);
  if (!result.ok) {
    return res.status(result.statusCode || 401).json({ error: result.error, code: result.code });
  }
  next();
};

async function enforceMaintenanceGuard(req: AuthRequest): Promise<{
  ok: boolean;
  statusCode?: number;
  code?: string;
  error?: string;
  details?: Record<string, string>;
}> {
  if (!req.dbUser || req.dbUser.role === 'admin') {
    return { ok: true };
  }
  const plat = await getPlatformSettings().catch(() => null);
  if (plat?.siteClosed) {
    return {
      ok: false,
      statusCode: 503,
      code: 'SITE_CLOSED',
      error:
        plat.siteClosedMessage ||
        'Qubrix is temporarily closed by administration. All trading signals and alerts are paused.',
      details: {
        title: plat.siteClosedTitle || 'Platform Temporarily Closed',
        eta: plat.siteClosedEta || '',
      },
    };
  }
  if (plat?.maintenanceMode) {
    return {
      ok: false,
      statusCode: 503,
      code: 'MAINTENANCE_MODE',
      error:
        'System upgrade and scheduled maintenance in progress. Please retry in a few moments.',
    };
  }
  return { ok: true };
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const result = await authenticateFirebaseRequest(req);
  if (!result.ok || !req.dbUser) {
    return res.status(result.statusCode || 401).json({ error: result.error, code: result.code });
  }
  if (req.dbUser.isSuspended && req.dbUser.role !== 'admin') {
    return res.status(403).json({
      error: 'Your account has been temporarily suspended by an administrator.',
      code: 'ACCOUNT_SUSPENDED',
    });
  }
  const maintCheck = await enforceMaintenanceGuard(req);
  if (!maintCheck.ok) {
    return res.status(maintCheck.statusCode || 503).json({
      error: maintCheck.error,
      code: maintCheck.code,
      ...(maintCheck.details || {}),
    });
  }
  const personalCheck = enforcePersonalSecurityUnlock(req);
  if (!personalCheck.ok) {
    return res
      .status(personalCheck.statusCode || 401)
      .json({ error: personalCheck.error, code: personalCheck.code });
  }
  next();
};

export const requireAdmin = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.dbUser) {
    const result = await authenticateFirebaseRequest(req);
    if (!result.ok || !req.dbUser) {
      return res.status(result.statusCode || 401).json({ error: result.error, code: result.code });
    }
    const personalCheck = enforcePersonalSecurityUnlock(req);
    if (!personalCheck.ok) {
      return res
        .status(personalCheck.statusCode || 401)
        .json({ error: personalCheck.error, code: personalCheck.code });
    }
  }
  if (req.dbUser.role !== 'admin') {
    return res.status(403).json({
      error: 'Administrator privileges are required for this action.',
      code: 'ADMIN_REQUIRED',
    });
  }
  next();
};

export const requireSupportOrAdmin = async (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.dbUser) {
    const result = await authenticateFirebaseRequest(req);
    if (!result.ok || !req.dbUser) {
      return res.status(result.statusCode || 401).json({ error: result.error, code: result.code });
    }
    const personalCheck = enforcePersonalSecurityUnlock(req);
    if (!personalCheck.ok) {
      return res
        .status(personalCheck.statusCode || 401)
        .json({ error: personalCheck.error, code: personalCheck.code });
    }
  }
  if (req.dbUser.role !== 'admin' && req.dbUser.role !== 'support') {
    return res.status(403).json({
      error: 'Support or Administrator privileges are required for this resource.',
      code: 'SUPPORT_REQUIRED',
    });
  }
  next();
};

export function requireRbacPermission(permKey: RbacPermissionKey) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      const result = await authenticateFirebaseRequest(req);
      if (!result.ok || !req.dbUser) {
        return res.status(result.statusCode || 401).json({ error: result.error, code: result.code });
      }
      const personalCheck = enforcePersonalSecurityUnlock(req);
      if (!personalCheck.ok) {
        return res
          .status(personalCheck.statusCode || 401)
          .json({ error: personalCheck.error, code: personalCheck.code });
      }
    }
    if (req.dbUser.isSuspended && req.dbUser.role !== 'admin') {
      return res.status(403).json({
        error: 'Your account has been suspended by an administrator.',
        code: 'ACCOUNT_SUSPENDED',
      });
    }
    const allowed = await hasUserRbacPermission(req.dbUser, permKey);
    if (!allowed) {
      return res.status(403).json({
        error: `RBAC permission "${permKey}" is required for this resource.`,
        code: 'RBAC_PERMISSION_DENIED',
        permission: permKey,
      });
    }
    next();
  };
}

export function requireAnyRbacPermission(permKeys: RbacPermissionKey[]) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      const result = await authenticateFirebaseRequest(req);
      if (!result.ok || !req.dbUser) {
        return res.status(result.statusCode || 401).json({ error: result.error, code: result.code });
      }
      const personalCheck = enforcePersonalSecurityUnlock(req);
      if (!personalCheck.ok) {
        return res
          .status(personalCheck.statusCode || 401)
          .json({ error: personalCheck.error, code: personalCheck.code });
      }
    }
    if (req.dbUser.isSuspended && req.dbUser.role !== 'admin') {
      return res.status(403).json({
        error: 'Your account has been suspended by an administrator.',
        code: 'ACCOUNT_SUSPENDED',
      });
    }
    for (const key of permKeys) {
      if (await hasUserRbacPermission(req.dbUser, key)) {
        return next();
      }
    }
    return res.status(403).json({
      error: `Missing required RBAC permission (${permKeys.join(' or ')}).`,
      code: 'RBAC_PERMISSION_DENIED',
    });
  };
}

export function requireFeature(featureKey: FeatureKey) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      const result = await authenticateFirebaseRequest(req);
      if (!result.ok || !req.dbUser) {
        return res.status(result.statusCode || 401).json({ error: result.error, code: result.code });
      }
    }

    if (req.dbUser.isSuspended && req.dbUser.role !== 'admin') {
      return res.status(403).json({
        error: 'Your account has been suspended by an administrator.',
        code: 'ACCOUNT_SUSPENDED',
      });
    }

    const maintCheck = await enforceMaintenanceGuard(req);
    if (!maintCheck.ok) {
      return res
        .status(maintCheck.statusCode || 503)
        .json({ error: maintCheck.error, code: maintCheck.code });
    }

    const personalCheck = enforcePersonalSecurityUnlock(req);
    if (!personalCheck.ok) {
      return res
        .status(personalCheck.statusCode || 401)
        .json({ error: personalCheck.error, code: personalCheck.code });
    }

    const resolved = await resolveUserPermissions(req.dbUser);
    const perm = resolved.features[featureKey];
    if (!perm || !perm.enabled) {
      return res.status(403).json({
        error: `Access to ${perm?.label || featureKey} is currently restricted for your package or disabled by Admin.`,
        code: 'FEATURE_LOCKED',
        featureKey,
        source: perm?.source || 'package',
      });
    }
    next();
  };
}

export function requireAnyFeature(featureKeys: FeatureKey[]) {
  return async (req: AuthRequest, res: Response, next: NextFunction) => {
    if (!req.dbUser) {
      const result = await authenticateFirebaseRequest(req);
      if (!result.ok || !req.dbUser) {
        return res.status(result.statusCode || 401).json({ error: result.error, code: result.code });
      }
    }

    if (req.dbUser.isSuspended && req.dbUser.role !== 'admin') {
      return res.status(403).json({
        error: 'Your account has been suspended by an administrator.',
        code: 'ACCOUNT_SUSPENDED',
      });
    }

    const maintCheck = await enforceMaintenanceGuard(req);
    if (!maintCheck.ok) {
      return res
        .status(maintCheck.statusCode || 503)
        .json({ error: maintCheck.error, code: maintCheck.code });
    }

    const personalCheck = enforcePersonalSecurityUnlock(req);
    if (!personalCheck.ok) {
      return res
        .status(personalCheck.statusCode || 401)
        .json({ error: personalCheck.error, code: personalCheck.code });
    }

    const resolved = await resolveUserPermissions(req.dbUser);
    const anyAllowed = featureKeys.some((k) => Boolean(resolved.features[k]?.enabled));
    if (!anyAllowed) {
      const primary = featureKeys[0];
      const perm = resolved.features[primary];
      return res.status(403).json({
        error: `Access to ${perm?.label || primary} is currently restricted for your package or disabled by Admin.`,
        code: 'FEATURE_LOCKED',
        featureKey: primary,
        source: perm?.source || 'package',
      });
    }
    next();
  };
}

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const token = extractBearerToken(req);
  if (token) {
    try {
      const decoded = await verifyFirebaseIdToken(token);
      req.user = decoded;
      req.dbUser = (await getOrCreateUser(
        decoded.uid,
        decoded.email || `${decoded.uid}@user.local`,
        decoded.name
      )) as DbUserRow;
    } catch {
      // Proceed unauthenticated for optional endpoints
    }
  }
  next();
};
