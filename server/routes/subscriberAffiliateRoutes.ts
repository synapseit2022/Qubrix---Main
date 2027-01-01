import type { Express, RequestHandler } from 'express';
import type { DbUserRow } from '../services/accessControlService.ts';
import {
  adminAdjustSubscriberWalletAtomic,
  adminProcessSubscriberPayoutAtomic,
  adminReviewSubscriberCommissionAtomic,
  getAdminSubscriberAffiliateOverview,
  getSubscriberAffiliateDashboard,
  redeemSubscriberWalletForSubscriptionAtomic,
  requestSubscriberPayoutAtomic,
  trackSubscriberReferralClick,
  updateAffiliateProgramConfig,
  type AffiliateTierRule,
} from '../services/subscriberAffiliateService.ts';

interface AuthReq {
  dbUser?: DbUserRow;
}

export interface SubscriberAffiliateRouteDeps {
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  rateLimit: (maxPerMin: number, scope?: string) => RequestHandler;
}

export function registerSubscriberAffiliateRoutes(
  app: Express,
  deps: SubscriberAffiliateRouteDeps
): void {
  const { requireAuth, requireAdmin, rateLimit } = deps;

  // Public click tracker when a visitor opens /?ref=QB-REF-XXXXXX
  app.post(
    '/api/public/referrals/track-click',
    rateLimit(60, 'public:ref:click'),
    async (req, res) => {
      try {
        const { code } = (req.body ?? {}) as { code?: string };
        const result = await trackSubscriberReferralClick(String(code || ''));
        if (!result.ok) {
          return res.status(400).json({ error: result.error });
        }
        res.json({ ok: true, tracked: result.tracked });
      } catch (err) {
        console.error('Referral click track error:', err);
        res.status(500).json({ error: 'Unable to record referral click.' });
      }
    }
  );

  // Member: full subscriber affiliate dashboard (config, wallet, stats, plans, milestones, payouts, ledger)
  app.get('/api/affiliate/me', requireAuth, async (req, res) => {
    try {
      const userRow = (req as unknown as AuthReq).dbUser;
      if (!userRow) return res.status(401).json({ error: 'Sign in required.' });
      const dashboard = await getSubscriberAffiliateDashboard(userRow);
      res.json(dashboard);
    } catch (err) {
      console.error('Affiliate /me GET error:', err);
      res.status(500).json({ error: 'Failed to load affiliate dashboard.' });
    }
  });

  // Member: submit payout request from approved availableUsd balance
  app.post(
    '/api/affiliate/payout-requests',
    requireAuth,
    rateLimit(10, 'affiliate:payout'),
    async (req, res) => {
      try {
        const userRow = (req as unknown as AuthReq).dbUser;
        if (!userRow) return res.status(401).json({ error: 'Sign in required.' });
        const { amountUsd, payoutMethod, payoutAddress, note } = (req.body ?? {}) as {
          amountUsd?: number;
          payoutMethod?: string;
          payoutAddress?: string;
          note?: string;
        };
        const out = await requestSubscriberPayoutAtomic(userRow, {
          amountUsd: Number(amountUsd),
          payoutMethod: String(payoutMethod || ''),
          payoutAddress: String(payoutAddress || ''),
          note: String(note || ''),
        });
        if (!out.ok) {
          return res.status(out.statusCode || 400).json({ error: out.error });
        }
        const dashboard = await getSubscriberAffiliateDashboard(userRow);
        res.json({ ok: true, payout: out.payout, dashboard });
      } catch (err) {
        console.error('Affiliate payout request POST error:', err);
        res.status(500).json({ error: 'Failed to submit payout request.' });
      }
    }
  );

  // Member: redeem approved affiliate wallet balance directly toward Pro/VIP subscription
  app.post(
    '/api/affiliate/redeem-subscription',
    requireAuth,
    rateLimit(10, 'affiliate:redeem_sub'),
    async (req, res) => {
      try {
        const userRow = (req as unknown as AuthReq).dbUser;
        if (!userRow) return res.status(401).json({ error: 'Sign in required.' });
        const { packageSlug, billingCycle } = (req.body ?? {}) as {
          packageSlug?: 'pro' | 'vip';
          billingCycle?: 'monthly' | 'annual';
        };
        const out = await redeemSubscriberWalletForSubscriptionAtomic(userRow, {
          packageSlug: packageSlug === 'vip' ? 'vip' : 'pro',
          billingCycle: billingCycle === 'annual' ? 'annual' : 'monthly',
        });
        if (!out.ok) {
          return res.status(out.statusCode || 400).json({ error: out.error });
        }
        const dashboard = await getSubscriberAffiliateDashboard(userRow);
        res.json({
          ok: true,
          amountUsd: out.amountUsd,
          packageSlug: out.packageSlug,
          grantedUntil: out.grantedUntil,
          dashboard,
        });
      } catch (err) {
        console.error('Affiliate redeem subscription POST error:', err);
        res.status(500).json({ error: 'Failed to redeem affiliate balance.' });
      }
    }
  );

  // Admin: overview of subscriber affiliate program, wallets, pending commissions, payouts & ledger
  app.get('/api/admin/subscriber-affiliates', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const overview = await getAdminSubscriberAffiliateOverview();
      res.json(overview);
    } catch (err) {
      console.error('Admin subscriber affiliates GET error:', err);
      res.status(500).json({ error: 'Failed to load subscriber affiliate overview.' });
    }
  });

  // Admin: update program rates, recurring toggle, bonus days, min payout, auto-approve, tiers
  app.put(
    '/api/admin/subscriber-affiliates/config',
    requireAuth,
    requireAdmin,
    rateLimit(20, 'admin:sub_aff:cfg'),
    async (req, res) => {
      try {
        const admin = (req as unknown as AuthReq).dbUser;
        const body = (req.body ?? {}) as Partial<{
          isEnabled: boolean;
          commissionPctPro: number;
          commissionPctVip: number;
          recurringEnabled: boolean;
          refereeBonusDays: number;
          referrerBonusDays: number;
          minPayoutUsd: number;
          holdDays: number;
          attributionDays: number;
          autoApproveCommissions: boolean;
          allowWalletToSubscription: boolean;
          tierRules: AffiliateTierRule[];
        }>;
        const config = await updateAffiliateProgramConfig(
          body,
          admin?.email || 'admin',
          admin?.id
        );
        res.json({ ok: true, config });
      } catch (err) {
        console.error('Admin subscriber affiliates config PUT error:', err);
        res.status(500).json({ error: 'Failed to save affiliate program settings.' });
      }
    }
  );

  // Admin: approve or reject a pending commission entry atomically
  app.post(
    '/api/admin/subscriber-affiliates/commissions/:ledgerId/review',
    requireAuth,
    requireAdmin,
    rateLimit(30, 'admin:sub_aff:comm_rev'),
    async (req, res) => {
      try {
        const admin = (req as unknown as AuthReq).dbUser;
        const ledgerId = Number(req.params.ledgerId);
        if (!Number.isFinite(ledgerId) || ledgerId <= 0) {
          return res.status(400).json({ error: 'Invalid commission ledger id.' });
        }
        const { decision, note } = (req.body ?? {}) as {
          decision?: 'approve' | 'reject';
          note?: string;
        };
        if (decision !== 'approve' && decision !== 'reject') {
          return res.status(400).json({ error: 'Decision must be approve or reject.' });
        }
        const out = await adminReviewSubscriberCommissionAtomic({
          ledgerId,
          decision,
          note: String(note || ''),
          adminEmail: admin?.email || 'admin',
          adminUserId: admin?.id,
        });
        if (!out.ok) {
          return res.status(out.statusCode || 400).json({ error: out.error });
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('Admin commission review POST error:', err);
        res.status(500).json({ error: 'Failed to review commission.' });
      }
    }
  );

  // Admin: mark payout under_review / approved / paid / rejected (release hold)
  app.post(
    '/api/admin/subscriber-affiliates/payouts/:id/process',
    requireAuth,
    requireAdmin,
    rateLimit(30, 'admin:sub_aff:payout'),
    async (req, res) => {
      try {
        const admin = (req as unknown as AuthReq).dbUser;
        const payoutId = Number(req.params.id);
        if (!Number.isFinite(payoutId) || payoutId <= 0) {
          return res.status(400).json({ error: 'Invalid payout request id.' });
        }
        const { decision, txReference, adminNote } = (req.body ?? {}) as {
          decision?: 'under_review' | 'approved' | 'rejected' | 'paid';
          txReference?: string;
          adminNote?: string;
        };
        if (!decision || !['under_review', 'approved', 'rejected', 'paid'].includes(decision)) {
          return res.status(400).json({ error: 'Invalid payout decision.' });
        }
        const out = await adminProcessSubscriberPayoutAtomic({
          payoutId,
          decision,
          txReference: String(txReference || ''),
          adminNote: String(adminNote || ''),
          adminEmail: admin?.email || 'admin',
          adminUserId: admin?.id,
        });
        if (!out.ok) {
          return res.status(out.statusCode || 400).json({ error: out.error });
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('Admin payout process POST error:', err);
        res.status(500).json({ error: 'Failed to process payout request.' });
      }
    }
  );

  // Admin: manual credit or debit adjustment on a subscriber affiliate wallet
  app.post(
    '/api/admin/subscriber-affiliates/adjust',
    requireAuth,
    requireAdmin,
    rateLimit(20, 'admin:sub_aff:adjust'),
    async (req, res) => {
      try {
        const admin = (req as unknown as AuthReq).dbUser;
        const { userId, userEmail, amountUsd, mode, note } = (req.body ?? {}) as {
          userId?: number;
          userEmail?: string;
          amountUsd?: number;
          mode?: 'credit' | 'debit';
          note?: string;
        };
        const out = await adminAdjustSubscriberWalletAtomic({
          userId: userId ? Number(userId) : undefined,
          userEmail: userEmail ? String(userEmail) : undefined,
          amountUsd: Number(amountUsd),
          mode: mode === 'debit' ? 'debit' : 'credit',
          note: String(note || ''),
          adminEmail: admin?.email || 'admin',
          adminUserId: admin?.id,
        });
        if (!out.ok) {
          return res.status(out.statusCode || 400).json({ error: out.error });
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('Admin wallet adjust POST error:', err);
        res.status(500).json({ error: 'Failed to adjust affiliate wallet.' });
      }
    }
  );
}
