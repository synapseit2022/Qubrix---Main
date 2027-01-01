import { z } from 'zod';

export const positiveIntIdParamsSchema = z.object({
  id: z.coerce.number().int().positive('Must be a positive integer ID.'),
});

export const sendSetupSchema = z.object({
  symbol: z.string().trim().min(1, 'Valid symbol is required.').max(32),
  assetClass: z.enum(['crypto', 'stock', 'alpha']).default('crypto'),
  tokenId: z.string().trim().max(128).optional(),
  trackTargets: z.boolean().optional().default(false),
  sendEmail: z.boolean().optional().default(true),
  respectLongOnly: z.boolean().optional().default(false),
});

export const createWatchlistSchema = z.object({
  name: z.string().trim().min(1, 'Watchlist name is required.').max(80),
  description: z.string().trim().max(300).optional().default(''),
});

export const addWatchlistItemSchema = z.object({
  symbol: z.string().trim().min(1, 'Symbol is required.').max(32),
  pair: z.string().trim().max(40).optional(),
  exchange: z.string().trim().max(60).optional().default('Binance'),
  assetClass: z.enum(['crypto', 'stock']).optional(),
});

export const createAlertSchema = z.object({
  symbol: z.string().trim().min(1, 'Symbol is required.').max(32),
  conditionType: z.string().trim().min(1, 'Condition type is required.').max(64),
  threshold: z.number().finite('Threshold must be a finite number.'),
  timeframe: z.string().trim().min(1).max(16).optional().default('1h'),
  notifyEmail: z.boolean().optional().default(true),
  assetClass: z.enum(['crypto', 'stock']).optional(),
});

export const jobStatusLookupSchema = z.object({
  referenceCode: z.string().trim().min(3, 'Reference code is required.').max(64),
  email: z.string().trim().email('Valid email address is required.').max(160),
});

export const jobQaSubmitSchema = z.object({
  jobId: z.coerce.number().int().positive().nullable().optional(),
  askerName: z.string().trim().min(1, 'Name is required.').max(120),
  askerEmail: z.string().trim().email('Valid email address is required.').max(160),
  questionText: z.string().trim().min(5, 'Question must be at least 5 characters.').max(2000),
});

const jobFileSchema = z.object({
  filename: z.string().trim().min(1).max(180),
  mimeType: z.string().trim().min(1).max(120),
  base64: z.string().min(1),
});

/**
 * Baseline structural check for public job applications.
 * Enforces always-required contact phone, WhatsApp availability, and mandatory applicant image
 * before handing off to the domain validator in `jobsService.ts`.
 */
export const jobApplicationSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required.').max(160),
    email: z.string().trim().email('Valid email address is required.').max(160),
    phone: z
      .string()
      .trim()
      .min(6, 'Contact phone number is required.')
      .max(40)
      .refine((v) => v.replace(/[^0-9]/g, '').length >= 6, 'Contact phone number must include at least 6 digits.'),
    whatsappAvailable: z.enum(['yes', 'no'], {
      message: 'Please indicate whether WhatsApp is available (yes or no).',
    }),
    imageFile: jobFileSchema.optional(),
  })
  .passthrough();

export const redeemCodeSchema = z.object({
  code: z.string().trim().min(3, 'Code is required.').max(80),
});

export const personalPasswordSetupSchema = z.object({
  password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
});

export const personalPasswordVerifySchema = z.object({
  password: z.string().min(1, 'Password is required.').max(128),
});

export const personalPasswordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.').max(128),
  newPassword: z.string().min(8, 'New password must be at least 8 characters.').max(128),
});

export const billingCheckoutSchema = z
  .object({
    packageSlug: z.enum(['pro', 'vip']).optional(),
    durationDays: z.coerce.number().int().min(1).max(730).optional(),
  })
  .passthrough();

export const riskConfigUpdateSchema = z
  .object({
    slMultiplier: z.coerce.number().finite().positive().max(10).optional(),
    cryptoMaxSlPct: z.coerce.number().finite().positive().max(50).optional(),
    stockMaxSlPct: z.coerce.number().finite().positive().max(50).optional(),
    alphaMaxSlPct: z.coerce.number().finite().positive().max(50).optional(),
    defaultRiskPerTradePct: z.coerce.number().finite().positive().max(25).optional(),
    defaultMaxPortfolioHeatPct: z.coerce.number().finite().positive().max(100).optional(),
    defaultLeverage: z.coerce.number().finite().positive().max(125).optional(),
    maxAllowedRiskPerTradePct: z.coerce.number().finite().positive().max(50).optional(),
  })
  .passthrough();

export const adminJobEmailTemplateSchema = z.object({
  templateKey: z
    .enum(['ack', 'shortlisted', 'interview', 'offer', 'rejected', 'custom'])
    .optional()
    .default('custom'),
  subject: z.string().trim().max(240).optional().default(''),
  bodyText: z.string().max(12000).optional().default(''),
});

export const adminJobQaAnswerSchema = z.object({
  answerText: z.string().max(5000).optional().default(''),
  isPublic: z.boolean().optional().default(false),
  status: z.enum(['open', 'answered', 'hidden']).optional().default('answered'),
});
