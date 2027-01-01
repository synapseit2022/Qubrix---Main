import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminAuditLogs,
  alerts,
  aiReports,
  apiUsageLogs,
  couponCodes,
  couponRedemptions,
  featureControls,
  forecastSnapshots,
  inviteLinks,
  notifications,
  packageFeatureRules,
  platformSettings,
  subscriptionPackages,
  upgradeRequests,
  userFeatureOverrides,
  userSettings,
  users,
  watchlistItems,
  watchlists,
} from './schema.ts';

const ROOT_ADMIN_EMAIL = 'sashadab06@gmail.com';
const USER_CACHE_TTL_MS = 15_000;
const ACTIVITY_TOUCH_INTERVAL_MS = 60_000;

type DbUserEntity = typeof users.$inferSelect;

const userByUidCache = new Map<string, { row: DbUserEntity; expiresAt: number }>();
const lastActivityWriteMap = new Map<string, number>();
const defaultWatchlistSeededUserIds = new Set<number>();

export function invalidateUserByUidCache(uid?: string): void {
  if (!uid) {
    userByUidCache.clear();
    return;
  }
  userByUidCache.delete(uid);
}

export function invalidateUserByIdCache(userId?: number): void {
  if (typeof userId !== 'number') {
    userByUidCache.clear();
    return;
  }
  for (const [uid, entry] of userByUidCache.entries()) {
    if (entry.row.id === userId) {
      userByUidCache.delete(uid);
    }
  }
}

export async function getCachedUserByUid(uid: string): Promise<DbUserEntity | null> {
  const now = Date.now();
  const cached = userByUidCache.get(uid);
  if (cached && cached.expiresAt > now) {
    return cached.row;
  }
  const [row] = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
  if (row) {
    userByUidCache.set(uid, { row, expiresAt: now + USER_CACHE_TTL_MS });
    return row;
  }
  userByUidCache.delete(uid);
  return null;
}

export function isBootstrapAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (normalized === ROOT_ADMIN_EMAIL) return true;
  const envList = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return envList.includes(normalized);
}

export async function getOrCreateUser(uid: string, email: string, displayName?: string) {
  try {
    const now = Date.now();
    const cleanEmail = email.trim();
    const bootstrapAdmin = isBootstrapAdminEmail(cleanEmail);

    const existing = await getCachedUserByUid(uid);

    let user: DbUserEntity;
    if (existing) {
      const nextRole = bootstrapAdmin ? 'admin' : existing.role;
      const nextPackage = bootstrapAdmin ? 'vip' : existing.packageSlug;
      const nextSuspended = bootstrapAdmin ? false : existing.isSuspended;
      const lastTouchAt = Math.max(
        lastActivityWriteMap.get(uid) || 0,
        existing.lastActiveAt ? new Date(existing.lastActiveAt).getTime() : 0
      );
      const needsProfileWrite =
        existing.email !== cleanEmail ||
        (Boolean(displayName) && existing.displayName !== displayName) ||
        existing.role !== nextRole ||
        existing.packageSlug !== nextPackage ||
        existing.isSuspended !== nextSuspended ||
        now - lastTouchAt >= ACTIVITY_TOUCH_INTERVAL_MS;

      if (needsProfileWrite) {
        const [updated] = await db
          .update(users)
          .set({
            email: cleanEmail,
            ...(displayName ? { displayName } : {}),
            role: nextRole,
            packageSlug: nextPackage,
            isSuspended: nextSuspended,
            lastActiveAt: new Date(now),
          })
          .where(eq(users.id, existing.id))
          .returning();
        user = updated;
        lastActivityWriteMap.set(uid, now);
        userByUidCache.set(uid, { row: user, expiresAt: now + USER_CACHE_TTL_MS });
      } else {
        user = existing;
      }
    } else {
      const [inserted] = await db
        .insert(users)
        .values({
          uid,
          email: cleanEmail,
          displayName: displayName || cleanEmail.split('@')[0],
          role: bootstrapAdmin ? 'admin' : 'member',
          packageSlug: bootstrapAdmin ? 'vip' : 'free',
          isSuspended: false,
          lastActiveAt: new Date(now),
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: {
            email: cleanEmail,
            ...(displayName ? { displayName } : {}),
            lastActiveAt: new Date(now),
          },
        })
        .returning();
      user = inserted;
      lastActivityWriteMap.set(uid, now);
      userByUidCache.set(uid, { row: user, expiresAt: now + USER_CACHE_TTL_MS });
    }

    // Ensure default watchlist exists for new users (checked once per user per process)
    if (!defaultWatchlistSeededUserIds.has(user.id)) {
      const existingLists = await db
        .select({ id: watchlists.id })
        .from(watchlists)
        .where(eq(watchlists.userId, user.id))
        .limit(1);

      if (existingLists.length === 0) {
        const [created] = await db
          .insert(watchlists)
          .values({
            userId: user.id,
            name: 'Core Quant Watchlist',
            description: 'Primary monitored large-cap and high-beta crypto assets',
          })
          .returning();

        await db.insert(watchlistItems).values([
          { watchlistId: created.id, symbol: 'BTC', pair: 'BTC/USDT', exchange: 'Binance' },
          { watchlistId: created.id, symbol: 'ETH', pair: 'ETH/USDT', exchange: 'Binance' },
          { watchlistId: created.id, symbol: 'SOL', pair: 'SOL/USDT', exchange: 'Binance' },
        ]);
      }
      defaultWatchlistSeededUserIds.add(user.id);
    }

    return user;
  } catch (error) {
    console.error('Database error in getOrCreateUser:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export {
  adminAuditLogs,
  alerts,
  aiReports,
  apiUsageLogs,
  couponCodes,
  couponRedemptions,
  featureControls,
  forecastSnapshots,
  inviteLinks,
  notifications,
  packageFeatureRules,
  platformSettings,
  subscriptionPackages,
  upgradeRequests,
  userFeatureOverrides,
  userSettings,
  users,
  watchlistItems,
  watchlists,
};
