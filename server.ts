import dotenv from 'dotenv';
dotenv.config();

import express, { NextFunction, Request, Response } from 'express';
import compression from 'compression';
import crypto from 'node:crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { and, desc, eq, sql } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import { db } from './src/db/index.ts';
import {
  aiReports,
  alerts,
  apiUsageLogs,
  forecastSnapshots,
  inviteLinks,
  notifications,
  paperTrades,
  screenerPresets,
  upgradeRequests,
  userSettings,
  users,
  watchlistItems,
  watchlists,
} from './src/db/schema.ts';
import { isBootstrapAdminEmail } from './src/db/users.ts';
import {
  AuthRequest,
  requireAdmin,
  requireAnyFeature,
  requireAnyRbacPermission,
  requireAuth,
  requireFeature,
  requireFirebaseIdentity,
  requireRbacPermission,
  requireSupportOrAdmin,
} from './src/middleware/auth.ts';
import {
  createAdminRouteGuard,
  createRateLimiter,
  validateBody,
} from './server/middleware/security.ts';
import {
  jobApplicationSchema,
  personalPasswordChangeSchema,
  personalPasswordSetupSchema,
  personalPasswordVerifySchema,
  redeemCodeSchema,
  riskConfigUpdateSchema,
} from './server/validation/schemas.ts';
import { registerJobsRoutes } from './server/routes/jobs.ts';
import { registerAlertsRoutes } from './server/routes/alerts.ts';
import { registerTelegramRoutes } from './server/routes/telegram.ts';
import { registerBrandingRoutes } from './server/routes/branding.ts';
import { registerSubscriberAffiliateRoutes } from './server/routes/subscriberAffiliateRoutes.ts';
import { registerHealthRoutes } from './server/routes/health.ts';
import {
  processScheduledTelegramMessages,
  processTelegramQueue,
  startTelegramWorkers,
} from './server/services/telegramService.ts';
import {
  REPORT_CATALOG,
  exportReportBinary,
  generateCustomReport,
  getRepeatedStopLossReport,
  type ReportExportFormat,
  type ReportFilterInput,
} from './server/services/reportsService.ts';
import {
  applyGovernanceControls,
  cancelApprovalRequest,
  createApprovalRequest,
  deleteRbacDepartment,
  getGovernanceControls,
  getGovernanceOverview,
  getUserGovernanceAuthority,
  listRbacDepartments,
  reviewApprovalRequest,
  upsertRbacDepartment,
} from './server/services/governanceService.ts';
import {
  applyBulkGlobalFeatureMode,
  applyReferralCodeForUser,
  buildMemberSessionPayload,
  bulkUpdateUsersAccess,
  createCouponCode,
  createInviteLink,
  createSubscriptionPackage,
  deleteCouponCode,
  deleteInviteLink,
  deleteSubscriptionPackage,
  ensureAccessControlSeeded,
  getAdminAnalyticsPayload,
  getAdminOverviewPayload,
  getAutoPaymentWebhookSecret,
  getPlatformSettings,
  getUserReferralSummary,
  invalidateAccessControlCaches,
  listPackagesWithRules,
  listSupportMemberDiagnostics,
  createSupportNoteRecord,
  updateSupportNoteStatusRecord,
  previewCouponCode,
  previewInviteCode,
  processSelfServeCheckout,
  recordAdminAuditLog,
  redeemCouponCodeForUser,
  redeemInviteCodeForUser,
  resetUserDailyAiQuota,
  resolveUserPermissions,
  rotateAutoPaymentWebhookSecret,
  runSystemMaintenanceCleanup,
  serializeMemberProfile,
  updateCouponCode,
  updateGlobalFeatureMode,
  updatePackageConfigAndRules,
  updatePlatformSettings,
  updateUserOverrides,
} from './server/services/accessControlService.ts';
import {
  dispatchAlertToExternalChannels,
  getUserChannelConfig,
  normalizeConsensusTimeframes,
  updateUserChannelConfig,
} from './server/services/deliveryChannelsService.ts';
import { getUpcomingMacroAndCryptoCatalysts } from './server/services/catalystService.ts';
import { getGlobalRiskConfig, updateGlobalRiskConfig } from './server/services/riskConfigService.ts';
import {
  answerJobQuestionByAdmin,
  createOrUpdateJobPosting,
  deleteApplication,
  deleteJobPosting,
  deleteJobQuestion,
  exportApplicationsCsv,
  getAdminJobsOverview,
  getApplicationImageBinary,
  getApplicationResumeBinary,
  getApplicationWithEmails,
  getPublicJobBySlug,
  listPublicJobs,
  lookupApplicationStatus,
  sendApplicantEmailByAdmin,
  submitJobApplication,
  submitPublicJobQuestion,
  updateApplicationReview,
} from './server/services/jobsService.ts';
import {
  activateUserSubscriptionPeriod,
  claimCompletedPreloginOrdersForUser,
  completePreloginOrder,
  createAndProcessPreloginCheckout,
  getConfiguredPaymentRails,
  getPublicPreloginOrderStatus,
  listPreloginCheckoutOrders,
  reviewPreloginCheckoutOrder,
  submitPreloginAutoLinkReference,
  verifyAndCompleteAutoLinkCallback,
  verifyStripeWebhookSignature,
} from './server/services/billingService.ts';
import {
  evaluateConsensusFlipTransition,
  matchScreenerPresetAssets,
  ScreenerPresetFilters as BackendScreenerPresetFilters,
} from './server/services/alertRules.ts';
import {
  getPublicVapidKey,
  removeUserPushSubscription,
  saveUserPushSubscription,
  sendWebPushToUser,
} from './server/services/webPushService.ts';
import {
  createAndSyncExchangeConnection,
  deleteExchangeConnection,
  listUserExchangeConnections,
  syncExchangeConnectionById,
} from './server/services/portfolioSyncService.ts';
import {
  computeRealizedRMultiple,
  parseAlphaTradeHints,
  resolvePaperTradeLiveSpot,
  settleOpenPaperTradesAgainstLivePrices,
} from './server/services/paperTradingService.ts';
import {
  escapeHtml,
  getSmtpSettingsDto,
  isValidEmail,
  listEmailCampaignsWithLogs,
  renderEmailPreviewHtml,
  sendDirectExternalEmail,
  sendMarketDigestBatch,
  sendMemberCampaignEmail,
  sendPriceAlertEmail,
  sendStyledTemplateTestEmail,
  sendTransactionalUpgradeEmail,
  sendWelcomeEmailIfEnabled,
  stripCrlf,
  updateSmtpSettings,
  verifyAndTestSmtpConnection,
} from './server/services/mailService.ts';
import {
  bulkImportMarketingContacts,
  deleteEmailTemplate,
  deleteMarketingContact,
  deleteMarketingSequence,
  findEmailTemplateBySlug,
  getMailDesignConfig,
  getMailMarketingStats,
  importMembersIntoMarketingContacts,
  listEmailTemplates,
  listMarketingContacts,
  listMarketingSequences,
  processUnsubscribeRequest,
  recordSequenceRun,
  setMarketingContactStatus,
  updateMailDesignConfig,
  upsertCustomEmailTemplate,
  upsertMarketingContact,
  upsertMarketingSequence,
} from './server/services/mailMarketingService.ts';
import {
  generateQubrixOverviewPdf,
  invalidateQubrixPdfCache,
} from './server/services/qubrixPdfService.ts';
import type { EmailDesignConfigDto, EmailTemplateCategory, EmailThemePreset, MarketingSequenceStepDto } from './src/types/mail.ts';
import {
  BannerSeverity,
  ConfiguredPaymentLinkDto,
  FEATURE_KEYS,
  FeatureKey,
  GlobalFeatureMode,
  MailAudienceFilter,
  OverrideMode,
  PackageSlug,
  SmtpSecurityMode,
  StoredPaymentGatewaysConfig,
} from './src/types/access.ts';
import {
  AssetClass,
  BullBearLookbackWindow,
  Candle,
  DEFAULT_SIGNAL_WEIGHTS,
  MultiAssetBacktestRow,
  SignalWeights,
} from './src/types/quant.ts';
import {
  discoverCoinsUniverse,
  fetchAlphaLiveKlines,
  fetchAlphaMarketOverview,
  fetchCandles,
  isLiveWsConnected,
  startMarketWebSocketStream,
  subscribeLivePrices,
} from './server/providers/marketData.ts';
import {
  fetchStockCandles,
  sanitizeStockTicker,
  searchStockTickers,
} from './server/providers/stockData.ts';
import {
  analyzeCoinDeep,
  enrichRadarCandidatesWithFullMtf,
  getCachedSpotPriceMap,
  getCoinChartTimeframe,
  getMarketQuantSummary,
} from './server/quant/scanner.ts';
import {
  getCachedStockEarningsFeed,
  getCachedStockSpotPriceMap,
  getFullStockAnalysis,
  getStockChartTimeframe,
  getStockMarketSummary,
} from './server/quant/stockScanner.ts';
import {
  applyCustomTimeframesToAnalysisPlan,
  recomputeOverviewPlanForCustomTimeframes,
} from './server/quant/consensus.ts';
import {
  buildAlphaMarketUpdate,
  fetchAlphaTokenPrediction,
  runAlphaLongDeepResearch,
} from './server/quant/alphaPredictor.ts';
import { generateCoinIntelligenceReport, runAiResearchQuery } from './server/services/aiService.ts';
import {
  captureOrderBookSnapshots,
  flushPendingMarketTicks,
  getDataFoundationStatus,
  repairMarketDataGaps,
  runAndPersistExecutionSimulation,
  scanMarketDataQuality,
  SimStrategyMode,
  startDataFoundationCollectors,
} from './server/services/dataFoundationService.ts';
import {
  analyzePortfolioRiskAndAllocation,
  getSmartWalletCohortsForSymbol,
} from './server/quant/portfolioRiskEngine.ts';
import {
  getModelBenchmarkLeaderboard,
  runPurgedWalkForwardBenchmarkSuite,
} from './server/quant/benchmarkModels.ts';
import {
  queryHybridRagDesk,
  RagSourceType,
} from './server/services/hybridRagService.ts';
import {
  listCatalystRagDocuments,
  syncEdgarAndUnlockCatalysts,
} from './server/services/edgarCatalystService.ts';
import {
  CURRENT_ENGINE_VERSION,
  createVersionNote,
  deleteVersionNote,
  ensureSeededVersionNotes,
  getAlphaMlCalibrationSnapshot,
  getBullBearAccuracyReport,
  getCachedMlCalibration,
  getDailyPredictionsMatrixReport,
  getLiveAccuracyScorecard,
  getMlCalibrationSnapshot,
  getStockMlCalibrationSnapshot,
  getVersionSummarySnapshot,
  gradeBullBearCalls,
  gradeDueForecastSnapshots,
  listVersionNotes,
  persistAlphaLongRadarCalls,
  persistBullBearRadarCalls,
  persistMultiHorizonSnapshots,
  recomputeAlphaClosedLoopCalibration,
  recomputeClosedLoopCalibration,
  recomputeStockClosedLoopCalibration,
  updateVersionNote,
} from './server/services/calibrationService.ts';
import { computeVersionSummary } from './src/utils/versionCounter.ts';
import { buildDetailedGoalAccuracyPayload } from './server/services/goalAccuracyReportService.ts';
import {
  fetchWhaleTapeForSymbol,
  getOnChainWhaleOverview,
} from './server/services/onChainService.ts';
import {
  getGainerScannerOverview,
  getGainerWalletDetail,
} from './server/services/gainerWalletService.ts';
import { getNext7DaysGainersForecast } from './server/services/gainerForecastService.ts';
import {
  getHighConvictionConfluence,
  getWhaleTransferAlerts,
} from './server/services/whaleAlertsService.ts';
import {
  addManualTrackedWallet,
  getSmartWalletOverview,
  getTrackedWalletProfile,
  runCmcBinanceBybitDiscovery,
  runDailyWalletMonitoring,
} from './server/services/smartWalletService.ts';
import {
  createResearchReport,
  evaluateAndDispatchMonitoringEvents,
  getFullWalletProfile,
  getMonitoringEvents,
  getNextHigherGainerPredictions,
  getOrInitScoringConfig,
  getPaginatedWalletTransactions,
  getProfitableWalletHunter,
  getResearchReportById,
  getWalletRelationshipGraph,
  listResearchReports,
  rebuildSmartWalletIntelligence,
  setWalletMonitoringStatus,
  updateScoringConfig,
} from './server/services/smartWalletIntelPro.ts';
import {
  createUserNotificationConnection,
  createUserNotificationRule,
  deleteUserNotificationConnection,
  deleteUserNotificationRule,
  listUserNotificationConnections,
  listUserNotificationDeliveries,
  listUserNotificationRules,
  testUserNotificationConnection,
  updateUserNotificationConnection,
} from './server/services/smartWalletNotifications.ts';
import {
  adminBulkFixUsersPersonalPasswords,
  adminResetUserPersonalPassword,
  adminSetUserPersonalPassword,
  adminUnlockAllLockedPersonalPasswords,
  adminUnlockUserPersonalPassword,
  changePersonalPasswordForUser,
  setupPersonalPasswordForUser,
  verifyPersonalPasswordForUser,
} from './server/services/personalPasswordService.ts';
import {
  addSupportTicketMessage,
  assignBillingInvoiceSignatory,
  createAnnouncementRecord,
  createFeedbackItemRecord,
  createMarketingAgencyRecord,
  createSupportTicketRecord,
  deleteAnnouncementRecord,
  ensureManagementSeeded,
  generateAgencyMonthlyPayout,
  getBillingLedgerSummary,
  getCrmOverview,
  getTeamPerformanceMetrics,
  grantMemberCompExtension,
  listAllSupportTicketsForStaff,
  listAnnouncements,
  listCmsDocuments,
  listFeedbackBoard,
  listMarketingAgenciesWithStats,
  listMemberInvoices,
  listRolePermissionsMatrix,
  listSupportTicketsForMember,
  listUserSessionsForAdmin,
  revokeUserSessionById,
  toggleFeedbackUpvote,
  updateAgencyPayoutStatus,
  updateAnnouncementRecord,
  updateBillingPaymentStatus,
  updateCmsDocumentRecord,
  updateFeedbackAdminStatus,
  updateMarketingAgencyRecord,
  updateMemberCrmRecord,
  updateRolePermissionsRow,
  updateSupportTicketMeta,
} from './server/services/managementService.ts';
import type {
  AgencyOfferType,
  AnnouncementDto,
  CmsDocumentDto,
  FeedbackItemDto,
  TicketCategory,
  TicketPriority,
  TicketStatus,
} from './src/types/management.ts';
import type { AgencyApprovalStatus, AgencyPartnershipMode } from './src/types/agency.ts';
import {
  adminReviewAgencyApplication,
  adminSetAgencyPortalPassword,
  adminProcessAgencyPayoutRequest,
  attributeUserToAgencyPartner,
  authenticateAgencyToken,
  createAgencyCampaignLink,
  ensureAgencySchemaReady,
  getAgencyPortalWorkspace,
  getPublicPartnerBranding,
  loginAgencyPartnerAccount,
  mintAgencyLicenseKeys,
  previewAgencyLicenseKey,
  recordPublicPartnerClick,
  redeemAgencyLicenseKeyForUser,
  registerAgencyPartnerAccount,
  revokeAgencyLicenseKey,
  submitAgencyPayoutRequest,
  updateAgencyProfileSettings,
  updateAgencyWhiteLabelSettings,
} from './server/services/agencyService.ts';
import {
  buildSampleUpgradeZipBuffer,
  buildStagedRunZipBuffer,
  createFullSystemBackup,
  discardStagedUpgradeRun,
  executeUpgradeRun,
  getBackupArchiveBuffer,
  getUpgradeSystemOverview,
  rollbackUpgradeRun,
  runPreFlightDryRun,
  runRepeatedUpgradeSelfTest,
  stageUpgradePackage,
} from './server/services/upgradeService.ts';
import type { StagedFeatureUpgradeDefinition } from './src/types/upgrades.ts';
import {
  createExternalApiIntegration,
  deleteExternalApiIntegration,
  executeExternalApiRequest,
  getExternalApiOverview,
  updateExternalApiIntegration,
  UpsertExternalApiInput,
} from './server/services/externalApiService.ts';
import {
  deleteSocialImagePreset,
  listSocialImagePresets,
  saveSocialImagePreset,
} from './server/services/socialImageService.ts';
import type { SocialImageDesignConfig } from './src/types/socialImage.ts';
import { verifyFirebaseIdToken } from './src/lib/firebase-admin.ts';
import { getOrCreateUser, invalidateUserByIdCache } from './src/db/users.ts';
import { verifyPersonalSecurityToken } from './server/services/personalPasswordService.ts';
import {
  createBosDepartment,
  createBosKpi,
  createBosOkr,
  createBosSop,
  createBosTask,
  deleteBosKpi,
  deleteBosOkr,
  deleteBosSop,
  deleteBosTask,
  getBosOverview,
  updateBosKpi,
  updateBosOkr,
  updateBosSop,
  updateBosTask,
} from './server/services/bosService.ts';
import {
  clockInEmployee,
  clockOutEmployee,
  createOrUpdateHrEmployee,
  createPayrollRun,
  createPerformanceReview,
  deleteHrEmployee,
  findEmployeeForUser,
  getHrmOverview,
  isWorkspaceStaffUser,
  reviewLeaveRequest,
  submitLeaveRequest,
  updatePayrollStatus,
} from './server/services/hrmService.ts';
import { createEnterpriseRouter } from './server/routes/enterpriseRoutes.ts';
import {
  getAdminNavDefaults,
  getUserNavPreferences,
  resetUserNavPreferences,
  saveAdminNavDefaults,
  saveUserNavPreferences,
} from './server/services/aiWorkforceHqService.ts';
import { getAdminPendingTasksSummary } from './server/services/hqNextPhaseService.ts';
import { syncPayrollRunToFinance } from './server/services/enterpriseService.ts';
import {
  addMembersToChatChannel,
  canUserAccessChatChannel,
  CHAT_UPLOAD_DIR,
  createChatChannel,
  createQuestionnaire,
  deleteChatMessageById,
  deleteQuestionnaire,
  findChatAttachmentByStoredName,
  getQuestionnaireAnalytics,
  listChannelMessages,
  listChatChannelsForUser,
  listQuestionnairesForMember,
  listWorkspaceChatDirectory,
  postChannelMessage,
  removeOrLeaveChatChannel,
  saveUploadedChatAttachment,
  submitQuestionnaireResponse,
  toggleChatMessageReaction,
  toggleQuestionnaireActive,
  verifyChatMediaToken,
} from './server/services/workplaceService.ts';
import type {
  BosKpiTrend,
  BosOkrStatus,
  BosSopStatus,
  BosTaskPriority,
  BosTaskStatus,
  ChatPresenceMemberDto,
  EmployeeStatus,
  EmploymentType,
  LeaveType,
  PayrollStatus,
  QuestionnaireAudience,
  QuestionnaireCategory,
  QuestionnaireQuestionDto,
  ReviewStatus,
  WorkMode,
} from './src/types/operations.ts';
import {
  deleteAuthorizedSignatory,
  deleteLetterheadPad,
  deleteOfficialLetter,
  getDefaultSignatory,
  getDocumentsOverview,
  listAuthorizedSignatories,
  listLetterheadPads,
  saveOfficialLetter,
  upsertAuthorizedSignatory,
  upsertLetterheadPad,
} from './server/services/documentsService.ts';
import type {
  LetterheadLayout,
  LetterheadLogoStyle,
  OfficialLetterStatus,
  OfficialLetterType,
} from './src/types/documents.ts';
import {
  createRbacRole,
  deleteRbacRole,
  hasUserRbacPermission,
  listEmployeeAccessDirectory,
  updateEmployeeAccessAndRoles,
  updateRbacRole,
} from './server/services/rbacService.ts';
import {
  deleteSupportRoutingRule,
  evaluateRoutingMatch,
  listDepartmentsAndRouting,
  upsertSupportDepartment,
  upsertSupportRoutingRule,
} from './server/services/supportRoutingService.ts';
import {
  adjustMerchStock,
  createApplication,
  createOrUpdateShipment,
  createReferralLink,
  createRevenueRewardEntry,
  deleteContact,
  deleteUniversity,
  generateMonthlyReportSnapshot,
  getUniversityCrmWorkspace,
  issueCertificate,
  recordReferralHit,
  reviewApplication,
  revokeCertificate,
  runFollowUpDispatch,
  scheduleFollowUpTask,
  toggleReferralLink,
  updateRevenuePayoutStatus,
  upsertAgreement,
  upsertCampaign,
  upsertContact,
  upsertEmailTemplate,
  upsertFollowUpRule,
  upsertMerchItem,
  upsertPartnershipTier,
  upsertSponsorshipBudget,
  upsertUniversity,
  verifyCertificatePublic,
} from './server/services/universityCrmService.ts';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(
  compression({
    threshold: 1024,
    filter: (req, res) => {
      if (req.headers['accept'] === 'text/event-stream') return false;
      if (
        process.env.NODE_ENV !== 'production' &&
        /^\/(src\/|node_modules\/|@vite|@fs|@react-refresh|@id)/.test(req.path || '')
      ) {
        return false;
      }
      return compression.filter(req, res);
    },
  })
);

// Per-IP, per-scope rate limiter with automatic stale-bucket pruning & Retry-After headers
function rateLimit(maxPerMin: number, scope?: string) {
  return createRateLimiter(maxPerMin, { scope });
}

// Stripe Webhook MUST be mounted with raw Buffer body before express.json()
app.post('/api/billing/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim() || '';
    if (!webhookSecret) {
      return res.status(503).json({ error: 'Stripe webhook secret is not configured on this server.' });
    }
    const sigHeader = String(req.headers['stripe-signature'] || '');
    const rawBody = req.body as Buffer;
    if (!Buffer.isBuffer(rawBody) || !verifyStripeWebhookSignature(rawBody, sigHeader, webhookSecret)) {
      return res.status(400).json({ error: 'Invalid Stripe webhook signature.' });
    }

    const event = JSON.parse(rawBody.toString('utf8')) as {
      type?: string;
      data?: {
        object?: {
          id?: string;
          amount_total?: number;
          payment_status?: string;
          metadata?: Record<string, string>;
        };
      };
    };

    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      const sess = event.data?.object;
      const meta = sess?.metadata || {};
      const preloginOrderRef = String(meta.preloginOrderRef || '').trim();
      const userId = Number(meta.userId || 0);
      const packageSlug = (meta.packageSlug === 'vip' ? 'vip' : 'pro') as PackageSlug;
      const durationDays = Math.max(1, Math.min(730, Number(meta.durationDays || 30)));
      const amountUsd = typeof sess?.amount_total === 'number' ? Number((sess.amount_total / 100).toFixed(2)) : 0;
      const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

      if (preloginOrderRef) {
        const completed = await completePreloginOrder({
          orderRef: preloginOrderRef,
          txOrSessionRef: sess?.id || preloginOrderRef,
          paymentChannel: 'Stripe Card / Apple Pay',
          appOrigin: origin,
        });
        if (completed?.order.claimedByUserId) {
          invalidateUserByIdCache(completed.order.claimedByUserId);
          invalidateAccessControlCaches(completed.order.claimedByUserId);
        }
        return res.json({
          received: true,
          activated: Boolean(completed && !completed.alreadyCompleted),
          alreadyCompleted: Boolean(completed?.alreadyCompleted),
          orderRef: preloginOrderRef,
        });
      }

      if (userId > 0 && sess?.id) {
        const result = await activateUserSubscriptionPeriod({
          userId,
          packageSlug,
          durationDays,
          paymentMethod: 'stripe',
          txOrSessionRef: sess.id,
          amountUsd,
        });
        invalidateUserByIdCache(userId);
        invalidateAccessControlCaches(userId);
        return res.json({
          received: true,
          activated: !result.alreadyCompleted,
          alreadyCompleted: result.alreadyCompleted,
          grantedUntil: result.grantedUntil.toISOString(),
        });
      }
    }

    return res.json({ received: true });
  } catch (err) {
    console.error('Stripe webhook error:', err);
    return res.status(500).json({ error: 'Webhook processing failed.' });
  }
});

// Automatic Payment Link Webhook Callback (mounted with raw body for HMAC-SHA256 verification)
app.post(
  '/api/public/checkout/auto-link/webhook',
  rateLimit(40),
  express.raw({ type: 'application/json', limit: '512kb' }),
  async (req, res) => {
    try {
      const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
      const parsed = JSON.parse(rawBody.toString('utf8') || '{}') as {
        orderRef?: string;
        buyerEmail?: string;
        txOrSessionRef?: string;
        paymentChannel?: string;
      };
      const webhookSecret = await getAutoPaymentWebhookSecret();
      const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
      const result = await verifyAndCompleteAutoLinkCallback({
        orderRef: String(parsed.orderRef || ''),
        buyerEmail: parsed.buyerEmail,
        txOrSessionRef: parsed.txOrSessionRef,
        paymentChannel: parsed.paymentChannel,
        headerSecret: String(req.headers['x-qubrix-webhook-secret'] || req.headers['x-webhook-secret'] || ''),
        headerSignature: String(req.headers['x-qubrix-signature'] || req.headers['x-webhook-signature'] || ''),
        rawBody,
        webhookSecret,
        appOrigin: origin,
      });
      if (!result.ok) {
        return res.status(result.statusCode).json({ error: result.error });
      }
      if (result.order?.claimedByUserId) {
        invalidateUserByIdCache(result.order.claimedByUserId);
        invalidateAccessControlCaches(result.order.claimedByUserId);
      }
      return res.json({ ok: true, order: result.order });
    } catch (err) {
      console.error('Auto-link webhook error:', err);
      return res.status(400).json({ error: 'Invalid webhook payload.' });
    }
  }
);

function requireStaffAccess(req: AuthRequest, res: Response, next: NextFunction) {
  requireAuth(req, res, async () => {
    try {
      if (!req.dbUser) {
        return res.status(401).json({ error: 'Authentication required.' });
      }
      const allowed = await isWorkspaceStaffUser({
        id: req.dbUser.id,
        email: req.dbUser.email,
        role: req.dbUser.role,
      });
      if (!allowed) {
        return res.status(403).json({
          error: 'Staff, Support, or Admin workspace privileges are required.',
          code: 'STAFF_REQUIRED',
        });
      }
      next();
    } catch (err) {
      console.error('Staff authorization check error:', err);
      return res.status(503).json({
        error: 'Workspace staff check is temporarily unavailable. Please retry.',
        code: 'STAFF_CHECK_UNAVAILABLE',
      });
    }
  });
}

// Raw binary file/image/video upload for Employee Chat (mounted before express.json)
app.post(
  '/api/chat/uploads',
  rateLimit(30),
  requireStaffAccess,
  express.raw({ type: '*/*', limit: '26mb' }),
  async (req: AuthRequest, res) => {
    try {
      const channelIdHeader = req.headers['x-channel-id'] || req.query.channelId;
      const channelId = channelIdHeader ? Number(channelIdHeader) : null;
      if (channelId !== null && (!Number.isFinite(channelId) || channelId <= 0)) {
        return res.status(400).json({ error: 'Invalid target channel ID.' });
      }
      if (channelId !== null) {
        const access = await canUserAccessChatChannel(channelId, {
          id: req.dbUser!.id,
          email: req.dbUser!.email,
          role: req.dbUser!.role,
        });
        if (!access.allowed) {
          return res.status(403).json({ error: 'You do not have permission to upload files to this channel.' });
        }
      }

      const rawFileNameHeader = String(req.headers['x-file-name'] || 'attachment');
      let originalName = rawFileNameHeader;
      try {
        originalName = decodeURIComponent(rawFileNameHeader);
      } catch {
        // Keep raw header if malformed URI sequence
      }
      const mimeType = String(req.headers['x-mime-type'] || req.headers['content-type'] || '');
      if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
        return res.status(400).json({ error: 'Uploaded file payload is empty.' });
      }

      const attachment = await saveUploadedChatAttachment({
        channelId,
        uploaderUserId: req.dbUser!.id,
        uploaderEmail: req.dbUser!.email,
        originalName,
        mimeType,
        buffer: req.body,
      });
      return res.json({ attachment });
    } catch (err) {
      return res.status(400).json({
        error: err instanceof Error ? err.message : 'Unable to upload attachment.',
      });
    }
  }
);

// Signed or authenticated media/file delivery with HTTP Range support for video streaming
app.get('/api/chat/uploads/:storedName', async (req: AuthRequest, res: Response) => {
  const storedName = path.basename(String(req.params.storedName || ''));
  const expMs = Number(req.query.exp || 0);
  const sig = String(req.query.sig || '');
  const hasValidSignature = Boolean(sig && verifyChatMediaToken(storedName, expMs, sig));

  const serveFile = async () => {
    const found = await findChatAttachmentByStoredName(storedName);
    if (!found || !found.filePath.startsWith(CHAT_UPLOAD_DIR + path.sep) || !fs.existsSync(found.filePath)) {
      return res.status(404).json({ error: 'Attachment not found.' });
    }

    const stat = await fs.promises.stat(found.filePath);
    const totalSize = stat.size;
    const forceDownload = req.query.dl === '1' || found.row.mediaKind === 'file';
    const safeFilename = found.row.originalName.replace(/["\\\r\n]+/g, '_');

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', found.row.mimeType || 'application/octet-stream');
    res.setHeader(
      'Content-Disposition',
      `${forceDownload ? 'attachment' : 'inline'}; filename="${safeFilename}"`
    );

    const rangeHeader = String(req.headers.range || '');
    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
      const [startStr, endStr] = rangeHeader.replace(/^bytes=/, '').split('-');
      const start = startStr ? Math.max(0, Number(startStr)) : 0;
      const end = endStr ? Math.min(totalSize - 1, Number(endStr)) : totalSize - 1;
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= totalSize) {
        return res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(found.filePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(totalSize));
    fs.createReadStream(found.filePath).pipe(res);
  };

  if (hasValidSignature) {
    serveFile().catch((err) => {
      console.error('Signed chat attachment stream error:', err);
      if (!res.headersSent) res.status(500).json({ error: 'Failed to read attachment.' });
    });
    return;
  }

  requireStaffAccess(req, res, () => {
    serveFile().catch((err) => {
      console.error('Authenticated chat attachment stream error:', err);
      if (!res.headersSent) res.status(500).json({ error: 'Failed to read attachment.' });
    });
  });
});

// High-limit upload parser dedicated exclusively to Admin software upgrade bundles
app.post(
  '/api/admin/upgrades/upload',
  rateLimit(20),
  requireAuth,
  requireAdmin,
  express.json({ limit: '50mb' }),
  async (req: AuthRequest, res) => {
    try {
      const body = (req.body ?? {}) as {
        filename?: string;
        contentBase64?: string;
      };
      const filename = String(body.filename || 'upgrade-package.zip').trim();
      const rawB64 = String(body.contentBase64 || '').trim();
      if (!rawB64) {
        return res.status(400).json({ error: 'Upgrade package archive payload is empty.' });
      }
      const cleanB64 = rawB64.includes(',') ? rawB64.split(',').pop() || '' : rawB64;
      const buffer = Buffer.from(cleanB64, 'base64');
      if (!buffer.length) {
        return res.status(400).json({ error: 'Unable to decode uploaded upgrade archive.' });
      }
      const staged = await stageUpgradePackage({
        filename,
        buffer,
        initiatedByEmail: req.dbUser?.email || 'admin',
      });
      await recordAdminAuditLog({
        actorUserId: req.dbUser?.id,
        actorEmail: req.dbUser?.email || 'admin',
        action: 'system_upgrade_staged',
        target: staged.runKey,
        details: `Staged package ${staged.packageFilename} for version ${staged.targetVersion}`,
      }).catch(() => undefined);
      res.json({ ok: true, run: staged });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to stage upgrade package.',
      });
    }
  }
);

// Public Job Application Submission (mounted before global 1mb json limit to support up to 2MB resumes)
app.post(
  '/api/public/jobs/:id/apply',
  rateLimit(10, 'public:jobs:apply'),
  express.json({ limit: '7mb' }),
  validateBody(jobApplicationSchema),
  async (req, res) => {
    try {
      const jobId = Number(req.params.id);
      if (!Number.isInteger(jobId) || jobId <= 0) {
        return res.status(400).json({ error: 'Invalid job position ID.' });
      }
      const result = await submitJobApplication({
        jobId,
        body: (req.body ?? {}) as Record<string, unknown>,
        appOrigin: String(req.headers.origin || 'https://qubrix.app'),
      });
      if (!result.ok) {
        return res.status(result.statusCode || 400).json({ error: result.error || 'Failed to submit application.' });
      }
      res.status(201).json({ ok: true, application: result.application });
    } catch (err) {
      console.error('Public job application error:', err);
      res.status(500).json({ error: 'Unable to submit application right now. Please try again.' });
    }
  }
);

// Route-specific 8MB limits for Admin Branding logo uploads & Telegram Excel coin imports
app.use('/api/admin/branding/upload', express.json({ limit: '8mb' }));
app.use('/api/admin/telegram/coins/import-excel', express.json({ limit: '8mb' }));

app.use(express.json({ limit: '1mb' }));

// Defense-in-depth guard: every /api/admin/* endpoint requires authenticated admin privileges
// (with GET /api/admin/team-performance intentionally readable by Support or Admin).
app.use(
  '/api/admin',
  createAdminRouteGuard({
    requireAuth,
    requireAdmin,
    requireSupportOrAdmin,
    supportReadablePaths: ['/team-performance'],
  })
);

let getActiveWsClientsCount = () => 0;

const lastWinningProbeHost = new Map<string, string>();
const lastGoodProbeByName = new Map<
  string,
  { at: number; latencyMs: number; detail: string }
>();
let lastProviderProbeCache: {
  at: number;
  results: Array<{ name: string; ok: boolean; latencyMs: number; detail?: string }>;
} | null = null;

const PROBE_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (compatible; QubrixHealth/1.0)',
  Accept: 'application/json, text/plain, */*',
  Connection: 'close',
};

async function probeProviderHealth(forceFresh = false): Promise<
  Array<{ name: string; ok: boolean; latencyMs: number; detail?: string }>
> {
  if (!forceFresh && lastProviderProbeCache && Date.now() - lastProviderProbeCache.at < 30_000) {
    return lastProviderProbeCache.results;
  }

  const probeDb = async () => {
    const start = Date.now();
    try {
      await db.execute(sql`SELECT 1`);
      return { name: 'PostgreSQL', ok: true, latencyMs: Date.now() - start, detail: 'Connected' };
    } catch {
      return { name: 'PostgreSQL', ok: false, latencyMs: Date.now() - start, detail: 'Unavailable' };
    }
  };

  const probeHostList = async (name: string, urls: string[], timeoutMs = 4000) => {
    const preferred = lastWinningProbeHost.get(name);
    const ordered = preferred && urls.includes(preferred)
      ? [preferred, ...urls.filter((u) => u !== preferred)]
      : urls;

    const totalStart = Date.now();
    let lastDetail = 'Unavailable';
    let lastTimedOut = false;

    for (const url of ordered) {
      let hostLabel = url;
      try {
        hostLabel = new URL(url).hostname;
      } catch {
        // keep url
      }
      // Two fast attempts per mirror cleanly recover from dropped proxy keep-alive tunnels
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        const start = Date.now();
        try {
          const resp = await fetch(url, {
            headers: PROBE_HEADERS,
            signal: AbortSignal.timeout(timeoutMs),
          });
          if (resp.ok) {
            const latencyMs = Date.now() - start;
            const detail = `HTTP ${resp.status} · ${hostLabel}`;
            lastWinningProbeHost.set(name, url);
            lastGoodProbeByName.set(name, { at: Date.now(), latencyMs, detail });
            return { name, ok: true, latencyMs, detail };
          }
          lastDetail = `HTTP ${resp.status} · ${hostLabel}`;
          lastTimedOut = false;
          break;
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'Timeout';
          lastTimedOut = /abort|timeout/i.test(msg);
          lastDetail = `${lastTimedOut ? 'Timeout' : msg.slice(0, 40)} · ${hostLabel}`;
        }
      }
    }

    // If every mirror hit a transient proxy timeout within 3 min of a verified OK, preserve honest recent status
    const recentGood = lastGoodProbeByName.get(name);
    if (lastTimedOut && recentGood && Date.now() - recentGood.at < 180_000) {
      const ageSec = Math.round((Date.now() - recentGood.at) / 1000);
      return {
        name,
        ok: true,
        latencyMs: recentGood.latencyMs,
        detail: `${recentGood.detail} (verified ${ageSec}s ago)`,
      };
    }

    return {
      name,
      ok: false,
      latencyMs: Date.now() - totalStart,
      detail: lastDetail,
    };
  };

  // PostgreSQL runs locally in parallel; external HTTP probes run sequentially to avoid egress proxy congestion
  const pgPromise = probeDb();
  const binance = await probeHostList('Binance Spot', [
    'https://data-api.binance.vision/api/v3/ping',
    'https://api-gcp.binance.com/api/v3/ping',
    'https://api2.binance.com/api/v3/ping',
    'https://api1.binance.com/api/v3/ping',
    'https://api.binance.com/api/v3/ping',
  ]);
  const bybit = await probeHostList('Bybit V5', [
    'https://api.bytick.com/v5/market/time',
    'https://api.bybit.com/v5/market/time',
    'https://api.bybit.tr/v5/market/time',
  ]);
  const yahoo = await probeHostList('Yahoo Finance', [
    'https://query1.finance.yahoo.com/v8/finance/chart/SPY?range=1d&interval=1h',
    'https://query2.finance.yahoo.com/v8/finance/chart/SPY?range=1d&interval=1h',
  ]);
  const pg = await pgPromise;

  const geminiReady = Boolean(process.env.GEMINI_API_KEY?.trim());
  const results = [
    binance,
    bybit,
    yahoo,
    pg,
    {
      name: 'Gemini AI Engine',
      ok: geminiReady,
      latencyMs: geminiReady ? 1 : 0,
      detail: geminiReady ? 'API Key Loaded' : 'Quant Fallback Only',
    },
  ];
  lastProviderProbeCache = { at: Date.now(), results };
  return results;
}

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, wsLive: isLiveWsConnected(), timestamp: Date.now() });
});

// Background automation state (shared between in-process timers and /api/automation/tick)
let collectorInFlight = false;
let lastCollectorRunAt = 0;
let lastTickRunAt = 0;
let lastTickScanAt = 0;

async function runBenchmarkCollectorCore(): Promise<{ ran: boolean }> {
  if (collectorInFlight) return { ran: false };
  collectorInFlight = true;
  lastCollectorRunAt = Date.now();
  try {
    const [{ summaries }, , alphaOverviewRes] = await Promise.all([
      getMarketQuantSummary(false),
      getStockMarketSummary(false).catch(() => null),
      fetchAlphaMarketOverview(false).catch(() => null),
    ]);
    await persistBullBearRadarCalls(summaries).catch((err) => {
      console.warn('[Automation] persistBullBearRadarCalls failed:', err instanceof Error ? err.message : String(err));
      return null;
    });
    if (alphaOverviewRes?.tokens?.length) {
      await persistAlphaLongRadarCalls(alphaOverviewRes.tokens).catch((err) => {
        console.warn('[Automation] persistAlphaLongRadarCalls failed:', err instanceof Error ? err.message : String(err));
        return null;
      });
    }
    const benchmarks = ['BTC', 'ETH', 'SOL', 'BNB', 'XRP'];
    for (const sym of benchmarks) {
      await analyzeCoinDeep(sym, '1h').catch(() => null);
    }
    const stockBenchmarks = ['SPY', 'QQQ', 'NVDA', 'AAPL'];
    for (const sSym of stockBenchmarks) {
      await getFullStockAnalysis(sSym, '1h').catch(() => null);
    }
    await Promise.all([gradeDueForecastSnapshots(), gradeBullBearCalls()]);
    await Promise.all([
      recomputeClosedLoopCalibration().catch(() => null),
      recomputeStockClosedLoopCalibration().catch(() => null),
      recomputeAlphaClosedLoopCalibration().catch(() => null),
    ]);
    return { ran: true };
  } catch (err) {
    console.warn('[Automation] benchmark collector failed:', err instanceof Error ? err.message : String(err));
    return { ran: false };
  } finally {
    collectorInFlight = false;
  }
}

// Idempotent, throttled endpoint for external cron / uptime monitors to keep automation running 24/7
const handleAutomationTick = async (req: Request, res: Response) => {
  const configuredSecret = (process.env.AUTOMATION_TICK_SECRET || '').trim();
  if (configuredSecret) {
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const headerSecret = String(req.headers['x-cron-secret'] || '').trim();
    const candidate = bearer || headerSecret;
    const expectedBuf = Buffer.from(configuredSecret, 'utf8');
    const actualBuf = Buffer.from(candidate, 'utf8');
    const authorized =
      candidate.length > 0 &&
      expectedBuf.length === actualBuf.length &&
      crypto.timingSafeEqual(expectedBuf, actualBuf);
    if (!authorized) {
      return res.status(401).json({ ok: false, error: 'Unauthorized' });
    }
  }

  const now = Date.now();
  if (now - lastTickRunAt < 10_000) {
    return res.json({
      ok: true,
      skipped: true,
      reason: 'throttled',
      timestamp: now,
    });
  }
  lastTickRunAt = now;

  let scanTriggered = false;
  let collectorTriggered = false;

  try {
    if (now - lastTickScanAt >= 60_000) {
      lastTickScanAt = now;
      scanTriggered = true;
      void Promise.all([
        getMarketQuantSummary(false).catch(() => null),
        gradeBullBearCalls().catch(() => null),
        gradeDueForecastSnapshots().catch(() => null),
      ]);
    }

    if (now - lastCollectorRunAt >= 12 * 60_000 && !collectorInFlight) {
      collectorTriggered = true;
      void runBenchmarkCollectorCore();
    }

    // Kick scheduler and Telegram delivery queue immediately without timing out external cron callers
    const queueFlush = Promise.race([
      (async () => {
        await processScheduledTelegramMessages().catch(() => null);
        return processTelegramQueue().catch(() => ({ processed: 0, sent: 0, failed: 0 }));
      })(),
      new Promise<{ processed: number; sent: number; failed: number; deferred: true }>((resolve) => {
        const t = setTimeout(() => resolve({ processed: 0, sent: 0, failed: 0, deferred: true }), 4_000);
        if (typeof t.unref === 'function') t.unref();
      }),
    ]);
    const queueRes = await queueFlush;

    return res.json({
      ok: true,
      skipped: false,
      scanTriggered,
      collectorTriggered,
      queuedProcessed: queueRes.processed,
      queuedSent: queueRes.sent,
      timestamp: Date.now(),
    });
  } catch (err) {
    console.warn('[Automation Tick] failed:', err instanceof Error ? err.message : String(err));
    return res.status(500).json({ ok: false, error: 'Automation tick failed' });
  }
};
app.get('/api/automation/tick', handleAutomationTick);
app.post('/api/automation/tick', handleAutomationTick);

interface ShowcaseSnapCacheEntry {
  expiresAt: number;
  marketRes: Awaited<ReturnType<typeof getMarketQuantSummary>> | null;
  alphaRes: Awaited<ReturnType<typeof fetchAlphaMarketOverview>> | null;
  versionSnap: Awaited<ReturnType<typeof getVersionSummarySnapshot>> | null;
  cryptoScorecard: Awaited<ReturnType<typeof getLiveAccuracyScorecard>> | null;
  alphaScorecard: Awaited<ReturnType<typeof getLiveAccuracyScorecard>> | null;
}

let showcaseSnapCache: ShowcaseSnapCacheEntry | null = null;
let showcaseSnapInFlight: Promise<ShowcaseSnapCacheEntry> | null = null;

async function getCachedShowcaseSnapshot(): Promise<ShowcaseSnapCacheEntry> {
  const now = Date.now();
  if (showcaseSnapCache && showcaseSnapCache.expiresAt > now) {
    return showcaseSnapCache;
  }
  if (showcaseSnapInFlight) return showcaseSnapInFlight;
  showcaseSnapInFlight = (async (): Promise<ShowcaseSnapCacheEntry> => {
    const [marketRes, alphaRes, versionSnap, cryptoScorecard, alphaScorecard] =
      await Promise.all([
        getMarketQuantSummary(false).catch(() => null),
        fetchAlphaMarketOverview(false).catch(() => null),
        getVersionSummarySnapshot().catch(() => null),
        getLiveAccuracyScorecard(undefined, 'crypto').catch(() => null),
        getLiveAccuracyScorecard(undefined, 'alpha').catch(() => null),
      ]);
    const entry: ShowcaseSnapCacheEntry = {
      expiresAt: Date.now() + 45_000,
      marketRes,
      alphaRes,
      versionSnap,
      cryptoScorecard,
      alphaScorecard,
    };
    showcaseSnapCache = entry;
    return entry;
  })().finally(() => {
    showcaseSnapInFlight = null;
  });
  return showcaseSnapInFlight;
}

let showcasePayloadCache: { expiresAt: number; payload: Record<string, unknown> } | null = null;

// Public Non-PII Showcase Payload for Frontend Customer Viewer Pages
app.get('/api/public/showcase', rateLimit(30), async (_req, res) => {
  try {
    res.setHeader('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    if (showcasePayloadCache && showcasePayloadCache.expiresAt > Date.now()) {
      return res.json(showcasePayloadCache.payload);
    }

    const [snap, pkgRows, plat] = await Promise.all([
      getCachedShowcaseSnapshot(),
      listPackagesWithRules().catch(() => []),
      getPlatformSettings().catch(() => null),
    ]);
    const { marketRes, alphaRes, versionSnap, cryptoScorecard, alphaScorecard } = snap;

    const topCrypto = (marketRes?.summaries ?? []).slice(0, 6).map((s) => ({
      symbol: s.asset.symbol,
      name: s.asset.name,
      price: s.asset.currentPrice,
      change24hPct: s.asset.change24hPct,
      signalLabel: s.signal.label,
      signalScore: s.signal.score,
    }));

    const alphaTokens = alphaRes?.tokens ?? [];
    const topAlpha = alphaTokens.slice(0, 4).map((t) => ({
      symbol: t.symbol,
      name: t.name,
      venue: t.venue,
      price: t.price,
      change24hPct: t.change24hPct,
      volume24hUsd: t.volume24hUsd,
    }));

    const publicPackages = pkgRows.map((p) => ({
      slug: p.slug,
      name: p.name,
      tagline: p.tagline,
      priceLabel: p.priceLabel,
      dailyAiLimit: p.dailyAiLimit,
      targetAudience: p.targetAudience,
      isActive: p.isActive,
      features: p.features,
    }));

    const liveRails = getConfiguredPaymentRails({
      manualLinks: plat?.manualPaymentLinks,
      automaticLinks: plat?.automaticPaymentLinks,
      paymentGateways: plat?.paymentGateways,
    });
    const supportedRailsSummary = [
      ...liveRails.cryptoRails.slice(0, 4).map((r) => r.label),
      ...liveRails.manualRails.slice(0, 3).map((r) => r.label),
      ...(liveRails.stripeEnabled ? ['Stripe Card & Coupons'] : ['Coupons & Invite Codes']),
    ];

    const payload = {
      generatedAt: Date.now(),
      versionTag: versionSnap?.currentVersion || CURRENT_ENGINE_VERSION,
      shippedCount: versionSnap?.shippedCount ?? 0,
      market: {
        overallSentiment: marketRes?.overview?.overallSentiment || 'Live Multi-Exchange Sync',
        trackedAssets: marketRes?.summaries?.length ?? 0,
        bullishCount: marketRes?.overview?.bullishCoinsCount ?? 0,
        topCrypto,
      },
      alpha: {
        totalTokens: alphaTokens.length,
        binanceCount: alphaRes?.binanceAlphaCount ?? 0,
        bybitCount: alphaRes?.bybitAlphaCount ?? 0,
        topAlpha,
      },
      accuracy: {
        cryptoDirectionalAccPct: cryptoScorecard?.overallDirectionalAccPct ?? null,
        cryptoGradedCount: cryptoScorecard?.gradedCount ?? 0,
        alphaDirectionalAccPct: alphaScorecard?.overallDirectionalAccPct ?? null,
        alphaGradedCount: alphaScorecard?.gradedCount ?? 0,
      },
      packages: publicPackages,
      supportedRailsSummary,
      railsCatalog: liveRails,
    };
    showcasePayloadCache = { expiresAt: Date.now() + 45_000, payload };
    res.json(payload);
  } catch (err) {
    console.error('Error in /api/public/showcase:', err);
    res.status(500).json({ error: 'Failed to load showcase summary.' });
  }
});

// Public Pre-Login Buy Package Catalog, Checkout, Order Status & Receipt Submission
app.get('/api/public/checkout-catalog', rateLimit(30), async (_req, res) => {
  try {
    const [packages, plat] = await Promise.all([listPackagesWithRules(), getPlatformSettings()]);
    const rails = getConfiguredPaymentRails({
      manualLinks: plat.manualPaymentLinks,
      automaticLinks: plat.automaticPaymentLinks,
      paymentGateways: plat.paymentGateways,
    });
    res.json({
      packages,
      rails,
      policy: {
        allowNewRegistrations: plat.allowNewRegistrations,
        requireInviteToJoin: plat.requireInviteToJoin,
        maintenanceMode: plat.maintenanceMode,
      },
    });
  } catch (err) {
    console.error('Public checkout catalog error:', err);
    res.status(500).json({ error: 'Failed to load package checkout catalog.' });
  }
});

app.post('/api/public/checkout', rateLimit(12), async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      buyerEmail?: string;
      buyerName?: string;
      packageSlug?: 'pro' | 'vip';
      billingCycle?: 'monthly' | 'annual';
      mode?: 'crypto' | 'stripe' | 'auto_link' | 'manual_link' | 'manual_transfer';
      couponCode?: string;
      railId?: string;
      linkId?: string;
      txHash?: string;
      referenceCode?: string;
      senderNameOrWallet?: string;
      proofNote?: string;
      completionSignature?: string;
    };
    const [plat, webhookSecret] = await Promise.all([
      getPlatformSettings(),
      getAutoPaymentWebhookSecret(),
    ]);
    const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const safeMode =
      body.mode === 'stripe' ||
      body.mode === 'auto_link' ||
      body.mode === 'manual_link' ||
      body.mode === 'manual_transfer'
        ? body.mode
        : 'crypto';

    const result = await createAndProcessPreloginCheckout({
      buyerEmail: String(body.buyerEmail || ''),
      buyerName: body.buyerName,
      packageSlug: body.packageSlug === 'vip' ? 'vip' : 'pro',
      billingCycle: body.billingCycle === 'annual' ? 'annual' : 'monthly',
      mode: safeMode,
      couponCode: typeof body.couponCode === 'string' ? body.couponCode : undefined,
      railId: body.railId,
      linkId: body.linkId,
      txHash: body.txHash,
      referenceCode: body.referenceCode,
      senderNameOrWallet: body.senderNameOrWallet,
      proofNote: body.proofNote,
      completionSignature: body.completionSignature,
      origin,
      manualLinks: plat.manualPaymentLinks,
      automaticLinks: plat.automaticPaymentLinks,
      paymentGateways: plat.paymentGateways,
      webhookSecret,
    });
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    if (result.order?.claimedByUserId) {
      invalidateUserByIdCache(result.order.claimedByUserId);
      invalidateAccessControlCaches(result.order.claimedByUserId);
    }
    res.json(result);
  } catch (err) {
    console.error('Public pre-login checkout error:', err);
    res.status(500).json({ error: 'Unable to process checkout request.' });
  }
});

app.get('/api/public/checkout/status', rateLimit(25), async (req, res) => {
  try {
    const orderRef = String(req.query.orderRef || '').trim();
    const email = String(req.query.email || '').trim();
    if (!orderRef || !email) {
      return res.status(400).json({ error: 'Both orderRef and buyer email are required.' });
    }
    const order = await getPublicPreloginOrderStatus({ orderRef, email });
    if (!order) {
      return res.status(404).json({ error: 'No matching checkout order found.' });
    }
    res.json({ order });
  } catch (err) {
    console.error('Public checkout status error:', err);
    res.status(500).json({ error: 'Unable to check order status.' });
  }
});

app.post('/api/public/checkout/auto-link/submit-ref', rateLimit(12), async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      orderRef?: string;
      buyerEmail?: string;
      referenceCode?: string;
      payerName?: string;
      completionSignature?: string;
    };
    const webhookSecret = await getAutoPaymentWebhookSecret();
    const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const result = await submitPreloginAutoLinkReference({
      orderRef: String(body.orderRef || ''),
      buyerEmail: String(body.buyerEmail || ''),
      referenceCode: String(body.referenceCode || ''),
      payerName: body.payerName,
      completionSignature: body.completionSignature,
      webhookSecret,
      origin,
    });
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    if (result.order?.claimedByUserId) {
      invalidateUserByIdCache(result.order.claimedByUserId);
      invalidateAccessControlCaches(result.order.claimedByUserId);
    }
    res.json(result);
  } catch (err) {
    console.error('Public auto-link receipt error:', err);
    res.status(500).json({ error: 'Failed to submit payment receipt.' });
  }
});

// Public Website Contact Us Inquiry Endpoint (rate-limited, validated, optional SMTP alert)
app.post('/api/public/contact', rateLimit(8), async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      name?: string;
      email?: string;
      topic?: string;
      organization?: string;
      message?: string;
    };
    const name = stripCrlf(String(body.name || '')).slice(0, 100);
    const email = stripCrlf(String(body.email || '')).toLowerCase().slice(0, 160);
    const topic = stripCrlf(String(body.topic || 'General Inquiry')).slice(0, 80);
    const organization = stripCrlf(String(body.organization || '')).slice(0, 120);
    const message = String(body.message || '').trim().slice(0, 2500);

    if (name.length < 2) {
      return res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (message.length < 10) {
      return res.status(400).json({ error: 'Please include at least 10 characters in your inquiry message.' });
    }

    const referenceId = `QB-INQ-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    const receivedAt = Date.now();
    let smtpDispatched = false;

    try {
      const smtp = await getSmtpSettingsDto();
      const deskRecipient =
        (smtp.replyTo && isValidEmail(smtp.replyTo) ? smtp.replyTo : null) ||
        (smtp.fromEmail && isValidEmail(smtp.fromEmail) ? smtp.fromEmail : null);
      if (smtp.enabled && deskRecipient) {
        const sendRes = await sendDirectExternalEmail({
          toEmails: [deskRecipient],
          recipientName: 'Zorted Labs Desk',
          subject: `[Qubrix Inquiry ${referenceId}] ${topic} — ${name}`,
          bodyText: [
            `Reference: ${referenceId}`,
            `From: ${name} (${email})`,
            organization ? `Organization: ${organization}` : '',
            `Topic: ${topic}`,
            '',
            message,
          ]
            .filter(Boolean)
            .join('\n'),
          replyToOverride: email,
          senderEmail: deskRecipient,
          appOrigin: String(req.headers.origin || 'https://qubrix.app'),
        });
        smtpDispatched = Boolean(sendRes.ok);
      }
    } catch {
      // Optional SMTP relay error never blocks verified public inquiry acknowledgment
    }

    res.json({
      ok: true,
      referenceId,
      receivedAt,
      smtpDispatched,
      message: `Thank you, ${name}. Your inquiry (${referenceId}) has been logged for Zorted Labs desk review.`,
    });
  } catch (err) {
    console.error('Public contact inquiry error:', err);
    res.status(500).json({ error: 'Unable to submit inquiry right now. Please try again shortly.' });
  }
});

// ============================================================================
// PUBLIC & ADMIN JOB PORTAL / CAREERS ATS (modular router: /server/routes/jobs.ts)
// ============================================================================
registerJobsRoutes(app, {
  requireAuth,
  requireAdmin,
  rateLimit,
  recordAdminAuditLog,
});

// ============================================================================
// TELEGRAM AUTOMATION & COMMUNICATION CONTROL CENTER (/server/routes/telegram.ts)
// ============================================================================
registerTelegramRoutes(app, {
  requireAuth,
  requireAdmin,
  rateLimit,
});

// ============================================================================
// BRANDING MANAGEMENT & USER LANGUAGE PREFERENCES (/server/routes/branding.ts)
// ============================================================================
registerBrandingRoutes(app, {
  requireAuth,
  requireAdmin,
  rateLimit,
});

// ============================================================================
// SUBSCRIBER AFFILIATE PROGRAM (/server/routes/subscriberAffiliateRoutes.ts)
// ============================================================================
registerSubscriberAffiliateRoutes(app, {
  requireAuth,
  requireAdmin,
  rateLimit,
});

// ============================================================================
// FULL WEBSITE HEALTH & READINESS (/server/routes/health.ts)
// ============================================================================
registerHealthRoutes(app, {
  requireAuth,
  requireAdmin,
  rateLimit,
  probeProviderHealth,
  isLiveWsConnected,
  getActiveWsClientsCount: () => getActiveWsClientsCount(),
  getAutomationStatus: () => ({
    collectorInFlight,
    lastCollectorRunAt,
    lastTickRunAt,
    lastTickScanAt,
  }),
});

// Public Invite & Coupon Preview (safe metadata only, shown on Firebase Sign-In screen)
app.get('/api/invites/preview/:code', async (req, res) => {
  try {
    const preview = await previewInviteCode(String(req.params.code || ''));
    res.json(preview);
  } catch (err) {
    console.error('Invite preview error:', err);
    res.status(500).json({ valid: false, reason: 'Unable to validate invite link.' });
  }
});

app.get('/api/coupons/preview/:code', rateLimit(30), async (req, res) => {
  try {
    const rawPkg = String(req.query.packageSlug || '').trim().toLowerCase();
    const rawCycle = String(req.query.billingCycle || '').trim().toLowerCase();
    const preview = await previewCouponCode(String(req.params.code || ''), {
      packageSlug: rawPkg === 'vip' ? 'vip' : rawPkg === 'pro' ? 'pro' : undefined,
      billingCycle: rawCycle === 'annual' ? 'annual' : rawCycle === 'monthly' ? 'monthly' : undefined,
    });
    res.json(preview);
  } catch (err) {
    console.error('Coupon preview error:', err);
    res.status(500).json({ valid: false, reason: 'Unable to validate coupon code.' });
  }
});

// Public Partner White-Label Branding & License Key Preview
app.get('/api/agency/public/partner/:slug', rateLimit(40), async (req, res) => {
  try {
    const partner = await getPublicPartnerBranding(String(req.params.slug || ''));
    res.json({ partner });
  } catch (err) {
    console.error('Public partner branding error:', err);
    res.status(500).json({ partner: null });
  }
});

app.post('/api/agency/public/track-click', rateLimit(40), async (req, res) => {
  try {
    const { partnerSlugOrRef, campaignSlug } = (req.body ?? {}) as {
      partnerSlugOrRef?: string;
      campaignSlug?: string;
    };
    await recordPublicPartnerClick({ partnerSlugOrRef, campaignSlug });
    res.json({ ok: true });
  } catch {
    res.json({ ok: false });
  }
});

app.get('/api/license-keys/preview/:code', rateLimit(30), async (req, res) => {
  try {
    const preview = await previewAgencyLicenseKey(String(req.params.code || ''));
    res.json(preview);
  } catch (err) {
    console.error('License key preview error:', err);
    res.status(500).json({ valid: false, reason: 'Unable to validate license key.' });
  }
});

// Standalone Agency Partner Auth Middleware & Self-Serve Portal Endpoints
interface AgencyPortalRequest extends Request {
  agency?: Awaited<ReturnType<typeof authenticateAgencyToken>> extends infer T
    ? NonNullable<T>
    : never;
}

const requireAgencyAuth = async (req: AgencyPortalRequest, res: Response, next: NextFunction) => {
  try {
    const authHeader = String(req.headers.authorization || '');
    const match = authHeader.trim().match(/^Bearer\s+(.+)$/i);
    const token = match ? match[1].trim() : '';
    const agency = await authenticateAgencyToken(token);
    if (!agency) {
      return res.status(401).json({
        error: 'Agency portal authentication required. Please sign in as a partner.',
        code: 'AGENCY_AUTH_REQUIRED',
      });
    }
    req.agency = agency;
    next();
  } catch (err) {
    console.error('Agency auth error:', err);
    res.status(401).json({ error: 'Invalid or expired agency portal session.' });
  }
};

app.post('/api/agency/register', rateLimit(8), async (req, res) => {
  try {
    const body = (req.body ?? {}) as {
      agencyName?: string;
      contactName?: string;
      email?: string;
      password?: string;
      websiteUrl?: string;
      marketingChannels?: string;
      partnershipMode?: AgencyPartnershipMode;
      requestedCommissionPct?: unknown;
      requestedRetainerUsd?: unknown;
      requestedLicensePriceUsd?: unknown;
      requestedTermsNote?: unknown;
      payoutMethod?: 'usdc' | 'bank' | 'wise';
      payoutAddress?: string;
      whiteLabelBrandName?: string;
    };
    const result = await registerAgencyPartnerAccount({
      agencyName: String(body.agencyName || ''),
      contactName: String(body.contactName || ''),
      email: String(body.email || ''),
      password: String(body.password || ''),
      websiteUrl: body.websiteUrl,
      marketingChannels: body.marketingChannels,
      partnershipMode: body.partnershipMode,
      requestedCommissionPct: body.requestedCommissionPct,
      requestedRetainerUsd: body.requestedRetainerUsd,
      requestedLicensePriceUsd: body.requestedLicensePriceUsd,
      requestedTermsNote: body.requestedTermsNote,
      payoutMethod: body.payoutMethod,
      payoutAddress: body.payoutAddress,
      whiteLabelBrandName: body.whiteLabelBrandName,
    });
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    res.status(201).json({ ok: true, token: result.token, workspace: result.workspace });
  } catch (err) {
    console.error('Agency register error:', err);
    res.status(500).json({ error: 'Failed to register agency partner account.' });
  }
});

app.post('/api/agency/login', rateLimit(10), async (req, res) => {
  try {
    const { email, password } = (req.body ?? {}) as { email?: string; password?: string };
    const result = await loginAgencyPartnerAccount({
      email: String(email || ''),
      password: String(password || ''),
    });
    if (!result.ok) {
      return res.status(result.statusCode || 401).json({ error: result.error });
    }
    res.json({ ok: true, token: result.token, workspace: result.workspace });
  } catch (err) {
    console.error('Agency login error:', err);
    res.status(500).json({ error: 'Failed to sign in to agency portal.' });
  }
});

app.get('/api/agency/me', requireAgencyAuth, async (req: AgencyPortalRequest, res) => {
  try {
    const workspace = await getAgencyPortalWorkspace(req.agency!.id);
    if (!workspace) return res.status(404).json({ error: 'Agency workspace not found.' });
    res.json({ ok: true, workspace });
  } catch (err) {
    console.error('Agency me error:', err);
    res.status(500).json({ error: 'Failed to load agency workspace.' });
  }
});

app.put('/api/agency/profile', requireAgencyAuth, async (req: AgencyPortalRequest, res) => {
  try {
    const result = await updateAgencyProfileSettings(req.agency!.id, req.body ?? {});
    if (!result.ok) return res.status(result.statusCode || 400).json({ error: result.error });
    res.json({ ok: true, workspace: result.workspace });
  } catch (err) {
    console.error('Agency profile update error:', err);
    res.status(500).json({ error: 'Failed to update agency profile.' });
  }
});

app.put('/api/agency/white-label', requireAgencyAuth, async (req: AgencyPortalRequest, res) => {
  try {
    const result = await updateAgencyWhiteLabelSettings(req.agency!.id, req.body ?? {});
    if (!result.ok) return res.status(result.statusCode || 400).json({ error: result.error });
    res.json({ ok: true, workspace: result.workspace });
  } catch (err) {
    console.error('Agency white-label update error:', err);
    res.status(500).json({ error: 'Failed to update white-label configuration.' });
  }
});

app.post('/api/agency/license-keys', requireAgencyAuth, async (req: AgencyPortalRequest, res) => {
  try {
    const result = await mintAgencyLicenseKeys(req.agency!.id, req.body ?? {});
    if (!result.ok) return res.status(result.statusCode || 400).json({ error: result.error });
    res.status(201).json({ ok: true, keys: result.keys, workspace: result.workspace });
  } catch (err) {
    console.error('Agency license key mint error:', err);
    res.status(500).json({ error: 'Failed to mint license keys.' });
  }
});

app.patch(
  '/api/agency/license-keys/:id/revoke',
  requireAgencyAuth,
  async (req: AgencyPortalRequest, res) => {
    try {
      const keyId = Number(req.params.id);
      if (!Number.isFinite(keyId) || keyId <= 0) {
        return res.status(400).json({ error: 'Invalid license key ID.' });
      }
      const result = await revokeAgencyLicenseKey(req.agency!.id, keyId);
      if (!result.ok) return res.status(result.statusCode || 404).json({ error: result.error });
      res.json({ ok: true, workspace: result.workspace });
    } catch (err) {
      console.error('Agency license key revoke error:', err);
      res.status(500).json({ error: 'Failed to revoke license key.' });
    }
  }
);

app.post('/api/agency/campaigns', requireAgencyAuth, async (req: AgencyPortalRequest, res) => {
  try {
    const result = await createAgencyCampaignLink(req.agency!.id, req.body ?? {});
    if (!result.ok) return res.status(result.statusCode || 400).json({ error: result.error });
    res.status(201).json({ ok: true, workspace: result.workspace });
  } catch (err) {
    console.error('Agency campaign create error:', err);
    res.status(500).json({ error: 'Failed to create campaign tracking link.' });
  }
});

app.post('/api/agency/payout-requests', requireAgencyAuth, async (req: AgencyPortalRequest, res) => {
  try {
    const result = await submitAgencyPayoutRequest(req.agency!.id, req.body ?? {});
    if (!result.ok) return res.status(result.statusCode || 400).json({ error: result.error });
    res.status(201).json({ ok: true, workspace: result.workspace });
  } catch (err) {
    console.error('Agency payout request error:', err);
    res.status(500).json({ error: 'Failed to submit payout request.' });
  }
});

// 0. Firebase Session Bootstrap, Member Profile, Packages & Upgrade Requests
app.post('/api/auth/bootstrap', requireFirebaseIdentity, async (req: AuthRequest, res) => {
  try {
    const { inviteCode, couponCode, licenseKey, partnerRef, campaignSlug } = (req.body ?? {}) as {
      inviteCode?: string;
      couponCode?: string;
      licenseKey?: string;
      partnerRef?: string;
      campaignSlug?: string;
    };
    let activeUser = req.dbUser!;
    let redeemedInfo: { code: string; assignedPackageSlug: PackageSlug } | null = null;
    let redeemedCouponInfo: { code: string; grantedPackageSlug: PackageSlug } | null = null;

    if (typeof inviteCode === 'string' && inviteCode.trim()) {
      const redemption = await redeemInviteCodeForUser(activeUser, inviteCode.trim());
      activeUser = redemption.updatedUser;
      if (redemption.redeemed && redemption.assignedPackageSlug) {
        redeemedInfo = {
          code: inviteCode.trim(),
          assignedPackageSlug: redemption.assignedPackageSlug,
        };
      }
    }

    if (typeof couponCode === 'string' && couponCode.trim()) {
      const couponRes = await redeemCouponCodeForUser(activeUser, couponCode.trim());
      activeUser = couponRes.updatedUser;
      if (couponRes.redeemed && couponRes.grantedPackageSlug && couponRes.code) {
        redeemedCouponInfo = {
          code: couponRes.code,
          grantedPackageSlug: couponRes.grantedPackageSlug,
        };
      }
    }

    if ((typeof partnerRef === 'string' && partnerRef.trim()) || (typeof campaignSlug === 'string' && campaignSlug.trim())) {
      activeUser = await attributeUserToAgencyPartner({
        userRow: activeUser,
        partnerRef,
        campaignSlug,
      });
    }

    if (typeof licenseKey === 'string' && licenseKey.trim()) {
      const licRes = await redeemAgencyLicenseKeyForUser(activeUser, licenseKey.trim());
      if (licRes.ok && licRes.updatedUser) {
        activeUser = licRes.updatedUser;
      }
    }

    const claimedPrelogin = await claimCompletedPreloginOrdersForUser(activeUser);
    activeUser = claimedPrelogin.updatedUser;

    invalidateUserByIdCache(activeUser.id);
    invalidateAccessControlCaches(activeUser.id);
    const payload = await buildMemberSessionPayload(activeUser, redeemedInfo, redeemedCouponInfo);
    if (req.isNewUser) {
      const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
      sendWelcomeEmailIfEnabled({ userId: activeUser.id, appOrigin: origin }).catch(() => {});
    }
    res.json(payload);
  } catch (err) {
    console.error('Auth bootstrap error:', err);
    res.status(500).json({ error: 'Failed to initialize member permissions.' });
  }
});

app.post('/api/license-keys/redeem', requireAuth, rateLimit(15), async (req: AuthRequest, res) => {
  try {
    const { keyCode } = (req.body ?? {}) as { keyCode?: string };
    if (typeof keyCode !== 'string' || !keyCode.trim()) {
      return res.status(400).json({ error: 'Please enter a valid license key code.' });
    }
    const result = await redeemAgencyLicenseKeyForUser(req.dbUser!, keyCode);
    if (!result.ok || !result.updatedUser) {
      return res.status(result.statusCode || 400).json({ error: result.error || 'License key could not be activated.' });
    }
    invalidateUserByIdCache(req.dbUser!.id);
    invalidateAccessControlCaches(req.dbUser!.id);
    const sessionPayload = await buildMemberSessionPayload(result.updatedUser);
    res.json({
      ok: true,
      grantedPackageSlug: result.grantedPackageSlug,
      durationDays: result.durationDays,
      agencyName: result.agencyName,
      message: `License key activated via ${result.agencyName}! Granted ${String(result.grantedPackageSlug).toUpperCase()} access for ${result.durationDays} days.`,
      session: sessionPayload,
    });
  } catch (err) {
    console.error('License key redeem error:', err);
    res.status(500).json({ error: 'Failed to redeem agency license key.' });
  }
});

app.post('/api/coupons/redeem', requireAuth, rateLimit(15, 'coupons:redeem'), validateBody(redeemCodeSchema), async (req: AuthRequest, res) => {
  try {
    const { code } = req.body as { code: string };
    if (typeof code !== 'string' || !code.trim()) {
      return res.status(400).json({ error: 'Please enter an access coupon code.' });
    }
    const result = await redeemCouponCodeForUser(req.dbUser!, code);
    if (!result.redeemed) {
      return res.status(400).json({ error: result.error || 'Coupon could not be redeemed.' });
    }
    invalidateUserByIdCache(req.dbUser!.id);
    invalidateAccessControlCaches(req.dbUser!.id);
    const sessionPayload = await buildMemberSessionPayload(result.updatedUser, null, {
      code: result.code!,
      grantedPackageSlug: result.grantedPackageSlug!,
    });
    res.json({
      ok: true,
      code: result.code,
      grantedPackageSlug: result.grantedPackageSlug,
      message: `Coupon ${result.code} activated! Your account now has ${result.grantedPackageSlug!.toUpperCase()} tier access.`,
      session: sessionPayload,
    });
  } catch (err) {
    console.error('Coupon redeem error:', err);
    res.status(500).json({ error: 'Failed to redeem coupon code.' });
  }
});

app.get('/api/auth/me', requireFirebaseIdentity, async (req: AuthRequest, res) => {
  try {
    const payload = await buildMemberSessionPayload(req.dbUser!);
    res.json(payload);
  } catch (err) {
    console.error('Auth me error:', err);
    res.status(500).json({ error: 'Failed to load account permissions.' });
  }
});

// Mandatory Personal Security Password Endpoints (Per-User, Required for All Roles)
app.post('/api/account/personal-password/setup', requireFirebaseIdentity, rateLimit(10, 'account:pw-setup'), validateBody(personalPasswordSetupSchema), async (req: AuthRequest, res) => {
  try {
    const { password } = (req.body ?? {}) as { password?: string };
    if (typeof password !== 'string') {
      return res.status(400).json({ error: 'Personal security password is required.' });
    }
    const result = await setupPersonalPasswordForUser({
      userId: req.dbUser!.id,
      uid: req.dbUser!.uid,
      password,
    });
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    invalidateUserByIdCache(req.dbUser!.id);
    const [freshUser] = await db.select().from(users).where(eq(users.id, req.dbUser!.id)).limit(1);
    const session = freshUser ? await buildMemberSessionPayload(freshUser) : undefined;
    res.status(201).json({ ok: true, token: result.token, session });
  } catch (err) {
    console.error('Personal password setup error:', err);
    res.status(500).json({ error: 'Failed to save personal security password.' });
  }
});

app.post('/api/account/personal-password/verify', requireFirebaseIdentity, rateLimit(15, 'account:pw-verify'), validateBody(personalPasswordVerifySchema), async (req: AuthRequest, res) => {
  try {
    const { password } = (req.body ?? {}) as { password?: string };
    if (typeof password !== 'string') {
      return res.status(400).json({ error: 'Personal security password is required.' });
    }
    const result = await verifyPersonalPasswordForUser({
      userId: req.dbUser!.id,
      password,
    });
    if (!result.ok) {
      return res.status(result.statusCode || 401).json({
        error: result.error,
        code: result.code,
        lockedUntil: result.lockedUntil,
      });
    }
    invalidateUserByIdCache(req.dbUser!.id);
    const [freshUser] = await db.select().from(users).where(eq(users.id, req.dbUser!.id)).limit(1);
    const session = freshUser ? await buildMemberSessionPayload(freshUser) : undefined;
    res.json({ ok: true, token: result.token, session });
  } catch (err) {
    console.error('Personal password verify error:', err);
    res.status(500).json({ error: 'Failed to verify personal security password.' });
  }
});

app.post('/api/account/personal-password/change', requireAuth, rateLimit(10, 'account:pw-change'), validateBody(personalPasswordChangeSchema), async (req: AuthRequest, res) => {
  try {
    const { currentPassword, newPassword } = (req.body ?? {}) as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      return res.status(400).json({
        error: 'Current personal password and a new personal password (8-128 characters) are required.',
      });
    }
    const result = await changePersonalPasswordForUser({
      userId: req.dbUser!.id,
      currentPassword,
      newPassword,
    });
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ error: result.error, code: result.code });
    }
    invalidateUserByIdCache(req.dbUser!.id);
    const [freshUser] = await db.select().from(users).where(eq(users.id, req.dbUser!.id)).limit(1);
    const session = freshUser ? await buildMemberSessionPayload(freshUser) : undefined;
    res.json({ ok: true, token: result.token, session });
  } catch (err) {
    console.error('Personal password change error:', err);
    res.status(500).json({ error: 'Failed to update personal security password.' });
  }
});

app.patch('/api/account/email-preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { emailNotificationsEnabled, digestFrequency } = (req.body ?? {}) as {
      emailNotificationsEnabled?: boolean;
      digestFrequency?: string;
    };
    const updatePatch: Partial<{ emailNotificationsEnabled: boolean; digestFrequency: string }> = {};
    if (typeof emailNotificationsEnabled === 'boolean') {
      updatePatch.emailNotificationsEnabled = emailNotificationsEnabled;
    }
    if (digestFrequency !== undefined) {
      if (!['off', 'daily', 'weekly'].includes(digestFrequency)) {
        return res.status(400).json({ error: 'digestFrequency must be off, daily, or weekly.' });
      }
      updatePatch.digestFrequency = digestFrequency;
    }
    if (Object.keys(updatePatch).length === 0) {
      return res.status(400).json({ error: 'Provide emailNotificationsEnabled or digestFrequency.' });
    }
    const [updated] = await db
      .update(users)
      .set(updatePatch)
      .where(eq(users.id, req.dbUser!.id))
      .returning();
    invalidateUserByIdCache(req.dbUser!.id);
    const payload = await buildMemberSessionPayload(updated);
    res.json({
      ok: true,
      emailNotificationsEnabled: updated.emailNotificationsEnabled,
      digestFrequency: updated.digestFrequency,
      session: payload,
    });
  } catch (err) {
    console.error('Email preferences update error:', err);
    res.status(500).json({ error: 'Failed to update email preferences.' });
  }
});

app.get('/api/packages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const payload = await buildMemberSessionPayload(req.dbUser!);
    res.json({
      packages: payload.packages,
      currentPackageSlug: payload.package.slug,
      upgradeRequests: payload.upgradeRequests,
    });
  } catch (err) {
    console.error('Packages GET error:', err);
    res.status(500).json({ error: 'Failed to load subscription packages.' });
  }
});

app.post('/api/packages/upgrade-request', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { requestedPackageSlug, note = '' } = req.body as {
      requestedPackageSlug?: string;
      note?: string;
    };
    const allPkgs = await listPackagesWithRules();
    if (!requestedPackageSlug || !allPkgs.some((p) => p.slug === requestedPackageSlug)) {
      return res.status(400).json({ error: 'Valid package tier is required.' });
    }

    const existingPending = await db
      .select()
      .from(upgradeRequests)
      .where(
        and(
          eq(upgradeRequests.userId, req.dbUser!.id),
          eq(upgradeRequests.status, 'pending')
        )
      )
      .limit(1);

    if (existingPending.length > 0) {
      const [updated] = await db
        .update(upgradeRequests)
        .set({
          requestedPackageSlug,
          note: String(note).slice(0, 400),
          createdAt: new Date(),
        })
        .where(eq(upgradeRequests.id, existingPending[0].id))
        .returning();
      return res.json(updated);
    }

    const [created] = await db
      .insert(upgradeRequests)
      .values({
        userId: req.dbUser!.id,
        requestedPackageSlug,
        note: String(note).slice(0, 400),
        status: 'pending',
      })
      .returning();

    res.status(201).json(created);
  } catch (err) {
    console.error('Upgrade request error:', err);
    res.status(500).json({ error: 'Failed to submit package upgrade request.' });
  }
});

// 0a-2. Unified Reports Center, Repeated Stop-Loss Audit & Custom Report Builder
function isReportStaffOrAdmin(req: AuthRequest): boolean {
  return req.dbUser?.role === 'admin' || req.dbUser?.role === 'support';
}

function parseReportFilterInput(raw: unknown): ReportFilterInput {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const assetRaw = String(src.assetClass || 'all').toLowerCase();
  const assetClass =
    assetRaw === 'crypto' || assetRaw === 'alpha' || assetRaw === 'stock' ? assetRaw : 'all';
  const dirRaw = String(src.direction || 'all').toLowerCase();
  const direction = dirRaw === 'bullish' || dirRaw === 'bearish' ? dirRaw : 'all';
  const days =
    src.days === 'all'
      ? 'all'
      : src.days !== undefined && src.days !== '' && Number.isFinite(Number(src.days))
        ? Math.max(1, Math.min(3650, Math.floor(Number(src.days))))
        : 90;

  return {
    reportType: typeof src.reportType === 'string' ? (src.reportType as ReportFilterInput['reportType']) : 'repeated_stop_loss',
    assetClass,
    direction,
    days,
    dateFrom: typeof src.dateFrom === 'string' && src.dateFrom.trim() ? src.dateFrom.trim() : undefined,
    dateTo: typeof src.dateTo === 'string' && src.dateTo.trim() ? src.dateTo.trim() : undefined,
    statuses: Array.isArray(src.statuses) ? src.statuses.map(String).slice(0, 12) : undefined,
    symbols: Array.isArray(src.symbols)
      ? src.symbols.map(String).slice(0, 100)
      : typeof src.symbols === 'string' && src.symbols.trim()
        ? src.symbols.split(/[\s,;]+/).filter(Boolean).slice(0, 100)
        : undefined,
    search: typeof src.search === 'string' ? src.search.slice(0, 120) : undefined,
    minFailures:
      src.minFailures !== undefined && Number.isFinite(Number(src.minFailures))
        ? Math.max(1, Math.min(50, Math.floor(Number(src.minFailures))))
        : 2,
    includeMissed: src.includeMissed !== false && src.includeMissed !== 'false',
    minReturnPct:
      src.minReturnPct !== null && src.minReturnPct !== undefined && src.minReturnPct !== '' && Number.isFinite(Number(src.minReturnPct))
        ? Number(src.minReturnPct)
        : null,
    maxReturnPct:
      src.maxReturnPct !== null && src.maxReturnPct !== undefined && src.maxReturnPct !== '' && Number.isFinite(Number(src.maxReturnPct))
        ? Number(src.maxReturnPct)
        : null,
    horizon: typeof src.horizon === 'string' ? src.horizon.slice(0, 20) : undefined,
    sortBy: typeof src.sortBy === 'string' ? src.sortBy.slice(0, 40) : undefined,
    sortDir: src.sortDir === 'asc' ? 'asc' : 'desc',
    limit:
      src.limit !== undefined && Number.isFinite(Number(src.limit))
        ? Math.max(1, Math.min(2000, Math.floor(Number(src.limit))))
        : 250,
    selectedColumns: Array.isArray(src.selectedColumns)
      ? src.selectedColumns.map(String).slice(0, 30)
      : undefined,
    customTitle: typeof src.customTitle === 'string' ? src.customTitle.slice(0, 120) : undefined,
    customNotes: typeof src.customNotes === 'string' ? src.customNotes.slice(0, 500) : undefined,
  };
}

app.get('/api/reports/catalog', requireAuth, async (req: AuthRequest, res) => {
  const staff = isReportStaffOrAdmin(req);
  res.json({
    catalog: REPORT_CATALOG.filter((item) => !item.staffOnly || staff),
    formats: ['xlsx', 'pdf', 'docx', 'csv', 'json'],
  });
});

app.get('/api/reports/repeated-stop-loss', requireAuth, async (req: AuthRequest, res) => {
  try {
    const filters = parseReportFilterInput(req.query);
    const data = await getRepeatedStopLossReport(filters);
    res.json(data);
  } catch (err) {
    console.error('Repeated stop-loss report error:', err);
    res.status(500).json({ error: 'Failed to generate repeated stop-loss report.' });
  }
});

app.post('/api/reports/generate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const filters = parseReportFilterInput(req.body);
    const report = await generateCustomReport(filters, {
      isStaffOrAdmin: isReportStaffOrAdmin(req),
      userId: req.dbUser?.id ?? null,
    });
    res.json(report);
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode || 500;
    console.error('Custom report generation error:', err);
    res.status(statusCode).json({
      error: err instanceof Error ? err.message : 'Failed to generate custom report.',
    });
  }
});

app.post('/api/reports/export', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rawFormat = String(req.body?.format || 'xlsx').toLowerCase();
    const allowed: ReportExportFormat[] = ['xlsx', 'pdf', 'docx', 'csv', 'json'];
    const format: ReportExportFormat = allowed.includes(rawFormat as ReportExportFormat)
      ? (rawFormat as ReportExportFormat)
      : 'xlsx';

    const filters = parseReportFilterInput(req.body?.filters ?? req.body);
    const report = await generateCustomReport(filters, {
      isStaffOrAdmin: isReportStaffOrAdmin(req),
      userId: req.dbUser?.id ?? null,
    });
    const exported = await exportReportBinary(report, format);

    res.setHeader('Content-Type', exported.mimeType);
    res.setHeader('Content-Disposition', `attachment; filename="${exported.filename}"`);
    res.setHeader('Content-Length', String(exported.buffer.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.send(exported.buffer);
  } catch (err) {
    const statusCode = (err as Error & { statusCode?: number }).statusCode || 500;
    console.error('Report export error:', err);
    res.status(statusCode).json({
      error: err instanceof Error ? err.message : 'Failed to export report.',
    });
  }
});

// 0b. Full Admin Control Center & Read-Only Support Routes
app.get('/api/support/members', requireAuth, requireSupportOrAdmin, async (_req: AuthRequest, res) => {
  try {
    const payload = await listSupportMemberDiagnostics();
    res.json(payload);
  } catch (err) {
    console.error('Support diagnostics error:', err);
    res.status(500).json({ error: 'Failed to load support diagnostics.' });
  }
});

app.post('/api/support/notes', requireAuth, requireSupportOrAdmin, async (req: AuthRequest, res) => {
  try {
    const { targetUserId, category = 'general', note } = (req.body ?? {}) as {
      targetUserId?: number;
      category?: string;
      note?: string;
    };
    const uid = Number(targetUserId);
    const cleanNote = String(note || '').trim();
    if (!Number.isFinite(uid) || uid <= 0 || !cleanNote) {
      return res.status(400).json({ error: 'Valid targetUserId and note text are required.' });
    }
    const allowedCat = ['billing', 'access', 'technical', 'general'].includes(category)
      ? (category as 'billing' | 'access' | 'technical' | 'general')
      : 'general';
    const created = await createSupportNoteRecord({
      targetUserId: uid,
      authorUserId: req.dbUser!.id,
      authorEmail: req.dbUser!.email,
      category: allowedCat,
      note: cleanNote,
    });
    if (!created) return res.status(404).json({ error: 'Member not found.' });
    res.status(201).json(created);
  } catch (err) {
    console.error('Support note POST error:', err);
    res.status(500).json({ error: 'Failed to save support note.' });
  }
});

app.patch('/api/support/notes/:id', requireAuth, requireSupportOrAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = (req.body ?? {}) as { status?: string };
    if (!Number.isFinite(id) || id <= 0 || (status !== 'open' && status !== 'resolved')) {
      return res.status(400).json({ error: 'Valid note ID and status (open or resolved) are required.' });
    }
    const updated = await updateSupportNoteStatusRecord(id, status);
    if (!updated) return res.status(404).json({ error: 'Support note not found.' });
    res.json(updated);
  } catch (err) {
    console.error('Support note PATCH error:', err);
    res.status(500).json({ error: 'Failed to update support note.' });
  }
});

app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const providerHealth = await probeProviderHealth().catch(() => []);
    const payload = await getAdminOverviewPayload({
      wsLive: isLiveWsConnected(),
      trackedCoinsCount: getCachedSpotPriceMap().size,
      activeWsClients: getActiveWsClientsCount(),
      providerHealth,
    });
    res.json(payload);
  } catch (err) {
    console.error('Admin overview error:', err);
    res.status(500).json({ error: 'Failed to load admin control overview.' });
  }
});

app.post('/api/admin/features/bulk', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { globalMode, reason } = req.body as { globalMode?: string; reason?: string };
    if (!globalMode || !['everyone_on', 'package_controlled', 'global_off'].includes(globalMode)) {
      return res.status(400).json({ error: 'Invalid global feature mode.' });
    }
    if (req.dbUser && !isBootstrapAdminEmail(req.dbUser.email)) {
      const govControls = await getGovernanceControls();
      if (govControls.highSecurityMode) {
        const request = await createApprovalRequest({
          requester: req.dbUser,
          category: 'feature_toggle',
          actionType: 'feature.bulk_mode',
          targetKey: 'all_features',
          title: `Bulk set all features to ${globalMode}`,
          reason: String(reason || 'Requested while High Security Mode is active.'),
          proposedPayload: { globalMode },
        });
        return res.status(202).json({ pendingApproval: true, request });
      }
    }
    const features = await applyBulkGlobalFeatureMode(globalMode as GlobalFeatureMode);
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'bulk_feature_mode',
      target: 'all_features',
      details: `Set all ${features.length} features to ${globalMode}`,
    });
    res.json({ ok: true, features });
  } catch (err) {
    console.error('Admin bulk feature update error:', err);
    res.status(500).json({ error: 'Failed to update global feature access.' });
  }
});

app.put('/api/admin/features/:key', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const key = String(req.params.key || '') as FeatureKey;
    if (!FEATURE_KEYS.includes(key)) {
      return res.status(400).json({ error: 'Unknown feature key.' });
    }
    const { globalMode, reason } = req.body as { globalMode?: string; reason?: string };
    if (!globalMode || !['everyone_on', 'package_controlled', 'global_off'].includes(globalMode)) {
      return res.status(400).json({ error: 'Valid globalMode is required.' });
    }
    if (req.dbUser && !isBootstrapAdminEmail(req.dbUser.email)) {
      const govControls = await getGovernanceControls();
      if (govControls.highSecurityMode) {
        const request = await createApprovalRequest({
          requester: req.dbUser,
          category: 'feature_toggle',
          actionType: 'feature.set_mode',
          targetKey: key,
          title: `Set feature "${key}" to ${globalMode}`,
          reason: String(reason || 'Requested while High Security Mode is active.'),
          proposedPayload: { featureKey: key, globalMode },
        });
        return res.status(202).json({ pendingApproval: true, request });
      }
    }
    const updated = await updateGlobalFeatureMode(key, globalMode as GlobalFeatureMode);
    if (!updated) return res.status(404).json({ error: 'Feature not found.' });
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'feature_mode',
      target: key,
      details: `Set global mode to ${globalMode}`,
    });
    res.json(updated);
  } catch (err) {
    console.error('Admin feature mode error:', err);
    res.status(500).json({ error: 'Failed to update feature switch.' });
  }
});

app.post('/api/admin/packages', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const result = await createSubscriptionPackage(req.body ?? {});
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    invalidateQubrixPdfCache();
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'package_create',
      target: result.pkg.slug,
      details: `Created package ${result.pkg.name} (${result.pkg.priceLabel}, ${result.pkg.dailyAiLimit} AI/day)`,
    });
    res.status(201).json(result.pkg);
  } catch (err) {
    console.error('Admin package create error:', err);
    res.status(500).json({ error: 'Failed to create subscription package.' });
  }
});

app.put('/api/admin/packages/:slug', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase() as PackageSlug;
    if (!/^[a-z][a-z0-9_-]{1,31}$/.test(slug)) {
      return res.status(400).json({ error: 'Invalid package slug.' });
    }
    const updated = await updatePackageConfigAndRules(slug, req.body ?? {});
    if (!updated) return res.status(404).json({ error: 'Subscription package not found.' });
    invalidateQubrixPdfCache();
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'package_update',
      target: slug,
      details: `Updated ${updated.name} (${updated.priceLabel}, ${updated.dailyAiLimit} AI/day)`,
    });
    res.json(updated);
  } catch (err) {
    console.error('Admin package update error:', err);
    res.status(500).json({ error: 'Failed to update subscription package.' });
  }
});

app.delete('/api/admin/packages/:slug', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const slug = String(req.params.slug || '').trim().toLowerCase();
    const result = await deleteSubscriptionPackage(slug);
    if (!result.ok) {
      return res.status(result.status).json({ error: result.error });
    }
    invalidateQubrixPdfCache();
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'package_delete',
      target: result.deletedSlug,
      details: `Deleted custom package ${result.deletedName}`,
    });
    res.json({ ok: true, deletedSlug: result.deletedSlug });
  } catch (err) {
    console.error('Admin package delete error:', err);
    res.status(500).json({ error: 'Failed to delete subscription package.' });
  }
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isFinite(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const [target] = await db.select().from(users).where(eq(users.id, targetId)).limit(1);
    if (!target) return res.status(404).json({ error: 'User not found.' });

    const { role, packageSlug, isSuspended, extendDays } = req.body as {
      role?: string;
      packageSlug?: string;
      isSuspended?: boolean;
      extendDays?: number;
    };

    const targetIsBootstrapAdmin = isBootstrapAdminEmail(target.email);
    const isSelf = target.id === req.dbUser!.id;

    if ((targetIsBootstrapAdmin || isSelf) && ((role && role !== 'admin') || isSuspended === true)) {
      return res.status(400).json({
        error: 'Root Admin and active Admin session cannot be demoted or suspended.',
      });
    }

    const nextRole =
      targetIsBootstrapAdmin
        ? 'admin'
        : role === 'admin' || role === 'apptester' || role === 'support' || role === 'member'
        ? role
        : target.role;
    const allPkgsForUser = packageSlug ? await listPackagesWithRules() : [];
    const nextPkg =
      nextRole === 'admin'
        ? 'vip'
        : packageSlug && allPkgsForUser.some((p) => p.slug === packageSlug)
        ? packageSlug
        : target.packageSlug;
    const nextSuspended =
      targetIsBootstrapAdmin || isSelf
        ? false
        : typeof isSuspended === 'boolean'
        ? isSuspended
        : target.isSuspended;

    let nextExpiresAt = target.subscriptionExpiresAt;
    if (typeof extendDays === 'number' && Number.isFinite(extendDays) && extendDays !== 0) {
      const baseMs =
        target.subscriptionExpiresAt && target.subscriptionExpiresAt.getTime() > Date.now()
          ? target.subscriptionExpiresAt.getTime()
          : Date.now();
      nextExpiresAt = new Date(baseMs + Math.round(extendDays) * 24 * 60 * 60 * 1000);
    }

    const [updated] = await db
      .update(users)
      .set({
        role: nextRole,
        packageSlug: nextPkg,
        isSuspended: nextSuspended,
        subscriptionExpiresAt: nextExpiresAt,
      })
      .where(eq(users.id, targetId))
      .returning();

    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'member_update',
      target: target.email,
      details: `role=${nextRole}, pkg=${nextPkg}, suspended=${nextSuspended}${extendDays ? `, extendDays=${extendDays}` : ''}`,
    });

    invalidateUserByIdCache(targetId);
    invalidateAccessControlCaches(targetId);
    const resolvedPerms = await resolveUserPermissions(updated);
    const enabledFeatureCount = Object.values(resolvedPerms.features).filter((f) => f.enabled).length;

    res.json({
      ...serializeMemberProfile(updated),
      isAdmin: resolvedPerms.isAdmin,
      dailyAiLimit: resolvedPerms.dailyAiLimit,
      enabledFeatureCount,
    });
  } catch (err) {
    console.error('Admin user update error:', err);
    res.status(500).json({ error: 'Failed to update member access.' });
  }
});

app.put('/api/admin/users/:id/overrides', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isFinite(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const [target] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);
    if (!target) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const { action = 'set', overrides } = (req.body ?? {}) as {
      action?: string;
      overrides?: Partial<Record<FeatureKey, OverrideMode>>;
    };
    if (!['set', 'grant_all', 'reset'].includes(action)) {
      return res.status(400).json({ error: 'Invalid override action.' });
    }
    const nextOverrides = await updateUserOverrides(
      targetId,
      action as 'set' | 'grant_all' | 'reset',
      overrides
    );
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'override_update',
      target: target.email,
      details: `action=${action}`,
    });
    res.json({ ok: true, overrides: nextOverrides });
  } catch (err) {
    console.error('Admin user overrides error:', err);
    res.status(500).json({ error: 'Failed to update user feature overrides.' });
  }
});

app.post('/api/admin/users/bulk', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { userIds, action, packageSlug } = (req.body ?? {}) as {
      userIds?: number[];
      action?: string;
      packageSlug?: string;
    };
    if (!Array.isArray(userIds) || userIds.length === 0) {
      return res.status(400).json({ error: 'Select at least one member.' });
    }
    if (!action || !['set_package', 'suspend', 'unsuspend', 'set_apptester', 'set_support', 'set_member'].includes(action)) {
      return res.status(400).json({ error: 'Valid bulk action (set_package, suspend, unsuspend, set_apptester, set_support, set_member) is required.' });
    }
    if (action === 'set_package') {
      const allPkgsForBulk = await listPackagesWithRules();
      if (!packageSlug || !allPkgsForBulk.some((p) => p.slug === packageSlug)) {
        return res.status(400).json({ error: 'Valid target package slug is required.' });
      }
    }
    const result = await bulkUpdateUsersAccess({
      userIds,
      action: action as 'set_package' | 'suspend' | 'unsuspend' | 'set_apptester' | 'set_support' | 'set_member',
      packageSlug: packageSlug as PackageSlug | undefined,
      actorUserId: req.dbUser!.id,
    });
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: `bulk_member_${action}`,
      target: `${result.updatedCount} members`,
      details: `${action}${packageSlug ? ` -> ${packageSlug}` : ''} (${result.skippedProtectedCount} protected skipped)`,
    });
    res.json({ ok: true, ...result });
  } catch (err) {
    console.error('Admin bulk user action error:', err);
    res.status(500).json({ error: 'Failed to execute bulk member update.' });
  }
});

app.post('/api/admin/users/:id/reset-quota', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isFinite(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const [target] = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, targetId))
      .limit(1);
    if (!target) {
      return res.status(404).json({ error: 'User not found.' });
    }
    const cleared = await resetUserDailyAiQuota(targetId);
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'reset_ai_quota',
      target: target.email,
      details: `Cleared ${cleared} last-24h AI request log(s)`,
    });
    res.json({ ok: true, cleared });
  } catch (err) {
    console.error('Admin reset quota error:', err);
    res.status(500).json({ error: 'Failed to reset member 24H AI quota.' });
  }
});

app.post('/api/admin/users/:id/reset-personal-password', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isFinite(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const result = await adminResetUserPersonalPassword(targetId);
    if (!result.ok) {
      return res.status(404).json({ error: result.error || 'Member not found.' });
    }
    invalidateUserByIdCache(targetId);
    invalidateAccessControlCaches(targetId);
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'reset_personal_password',
      target: result.email || String(targetId),
      details: 'Cleared personal security password and revoked active sessions (member must set a new password on next login)',
    });
    res.json({ ok: true, email: result.email });
  } catch (err) {
    console.error('Admin reset personal password error:', err);
    res.status(500).json({ error: 'Failed to reset member personal security password.' });
  }
});

app.post('/api/admin/users/:id/unlock-personal-password', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isFinite(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const result = await adminUnlockUserPersonalPassword(targetId);
    if (!result.ok) {
      return res.status(404).json({ error: result.error || 'Member not found.' });
    }
    invalidateUserByIdCache(targetId);
    invalidateAccessControlCaches(targetId);
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'unlock_personal_password',
      target: result.email || String(targetId),
      details: 'Cleared failed personal security password attempts and lockout timer',
    });
    res.json({ ok: true, email: result.email });
  } catch (err) {
    console.error('Admin unlock personal password error:', err);
    res.status(500).json({ error: 'Failed to unlock member personal security password.' });
  }
});

app.post('/api/admin/users/:id/set-personal-password', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const targetId = Number(req.params.id);
    if (!Number.isFinite(targetId) || targetId <= 0) {
      return res.status(400).json({ error: 'Invalid user ID.' });
    }
    const { newPassword } = (req.body ?? {}) as { newPassword?: string };
    if (typeof newPassword !== 'string') {
      return res.status(400).json({ error: 'A new personal security password (8-128 chars) is required.' });
    }
    const result = await adminSetUserPersonalPassword({
      targetUserId: targetId,
      newPassword,
      actorUserId: req.dbUser!.id,
    });
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    invalidateUserByIdCache(targetId);
    invalidateAccessControlCaches(targetId);
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'admin_set_personal_password',
      target: result.email || String(targetId),
      details: 'Administrator set/fixed user personal security password (salted scrypt) and revoked prior sessions',
    });
    res.json({
      ok: true,
      email: result.email,
      personalPasswordUpdatedAt: result.personalPasswordUpdatedAt,
      tokenIfSelf: result.tokenIfSelf,
    });
  } catch (err) {
    console.error('Admin set personal password error:', err);
    res.status(500).json({ error: 'Failed to set member personal security password.' });
  }
});

app.post('/api/admin/users/security/bulk-fix-passwords', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { scope = 'pending', userIds, newPassword } = (req.body ?? {}) as {
      scope?: string;
      userIds?: number[];
      newPassword?: string;
    };
    if (!['pending', 'all_non_admin', 'all_users', 'selected'].includes(scope)) {
      return res.status(400).json({ error: 'Invalid scope. Choose pending, all_non_admin, all_users, or selected.' });
    }
    if (typeof newPassword !== 'string') {
      return res.status(400).json({ error: 'Security password (8-128 characters) is required.' });
    }
    const result = await adminBulkFixUsersPersonalPasswords({
      scope: scope as 'pending' | 'all_non_admin' | 'all_users' | 'selected',
      userIds: Array.isArray(userIds) ? userIds : undefined,
      newPassword,
      actorUserId: req.dbUser!.id,
    });
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    invalidateUserByIdCache();
    invalidateAccessControlCaches();
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'bulk_fix_personal_passwords',
      target: `${result.updatedCount ?? 0} account(s)`,
      details: `scope=${scope}, cleared lockouts & assigned unique per-user salted scrypt hashes`,
    });
    res.json({
      ok: true,
      updatedCount: result.updatedCount,
      updatedEmails: result.updatedEmails,
      tokenIfSelf: result.tokenIfSelf,
    });
  } catch (err) {
    console.error('Admin bulk fix passwords error:', err);
    res.status(500).json({ error: 'Failed to fix personal security passwords.' });
  }
});

app.post('/api/admin/users/security/unlock-all', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const result = await adminUnlockAllLockedPersonalPasswords();
    invalidateUserByIdCache();
    invalidateAccessControlCaches();
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'unlock_all_personal_passwords',
      target: `${result.unlockedCount} account(s)`,
      details: 'Cleared failed security password attempts and lockout timers across accounts',
    });
    res.json({ ok: true, unlockedCount: result.unlockedCount });
  } catch (err) {
    console.error('Admin unlock all passwords error:', err);
    res.status(500).json({ error: 'Failed to clear account password lockouts.' });
  }
});

app.post('/api/admin/invites', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const {
      label = 'Trader Invite',
      assignedPackageSlug = 'free',
      maxUses = 25,
      expiresInDays = 30,
    } = (req.body ?? {}) as {
      label?: string;
      assignedPackageSlug?: string;
      maxUses?: number;
      expiresInDays?: number | null;
    };
    const allPkgsForInvite = await listPackagesWithRules();
    if (!allPkgsForInvite.some((p) => p.slug === assignedPackageSlug)) {
      return res.status(400).json({ error: 'Valid assigned package slug is required.' });
    }
    const created = await createInviteLink({
      label: String(label),
      assignedPackageSlug: assignedPackageSlug as PackageSlug,
      maxUses: Number(maxUses) || 25,
      expiresInDays: expiresInDays === null ? null : Number(expiresInDays),
      createdByUserId: req.dbUser!.id,
    });
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'invite_created',
      target: created.code,
      details: `${created.label} -> ${created.assignedPackageSlug} (max ${created.maxUses})`,
    });
    res.status(201).json(created);
  } catch (err) {
    console.error('Admin create invite error:', err);
    res.status(500).json({ error: 'Failed to create invite link.' });
  }
});

app.patch('/api/admin/invites/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { isActive } = (req.body ?? {}) as { isActive?: boolean };
    if (!Number.isFinite(id) || id <= 0 || typeof isActive !== 'boolean') {
      return res.status(400).json({ error: 'Valid invite ID and boolean isActive are required.' });
    }
    const [updated] = await db
      .update(inviteLinks)
      .set({ isActive })
      .where(eq(inviteLinks.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Invite link not found.' });
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'invite_toggle',
      target: updated.code,
      details: `isActive=${isActive}`,
    });
    res.json(updated);
  } catch (err) {
    console.error('Admin invite toggle error:', err);
    res.status(500).json({ error: 'Failed to update invite link.' });
  }
});

app.delete('/api/admin/invites/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Valid invite ID is required.' });
    }
    const removed = await deleteInviteLink(id);
    if (!removed) return res.status(404).json({ error: 'Invite link not found.' });
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'invite_deleted',
      target: String(id),
      details: 'Invite link permanently removed',
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin invite delete error:', err);
    res.status(500).json({ error: 'Failed to delete invite link.' });
  }
});

app.post('/api/admin/coupons', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const {
      code,
      label = 'Promo Coupon',
      couponType = 'discount',
      discountPct = 25,
      appliesToPackage = 'all',
      targetPackageSlug = 'pro',
      maxUses = 50,
      expiresInDays = 30,
      expiresAt,
    } = (req.body ?? {}) as {
      code?: string;
      label?: string;
      couponType?: 'access' | 'discount';
      discountPct?: number;
      appliesToPackage?: 'all' | 'pro' | 'vip';
      targetPackageSlug?: string;
      maxUses?: number;
      expiresInDays?: number | null;
      expiresAt?: string | null;
    };
    const safeType: 'access' | 'discount' = couponType === 'access' ? 'access' : 'discount';
    const safeAppliesTo: 'all' | 'pro' | 'vip' =
      appliesToPackage === 'pro' || appliesToPackage === 'vip' ? appliesToPackage : 'all';
    const allPkgsForCoupon = await listPackagesWithRules();
    if (!allPkgsForCoupon.some((p) => p.slug === targetPackageSlug)) {
      return res.status(400).json({ error: 'Valid target package slug is required.' });
    }
    const created = await createCouponCode({
      code: typeof code === 'string' ? code : undefined,
      label: String(label),
      couponType: safeType,
      discountPct: safeType === 'discount' ? Number(discountPct) : 0,
      appliesToPackage: safeAppliesTo,
      targetPackageSlug: targetPackageSlug as PackageSlug,
      maxUses: Number(maxUses) || 50,
      expiresInDays: expiresInDays === null ? null : Number(expiresInDays),
      expiresAt: expiresAt !== undefined ? expiresAt : undefined,
      createdByUserId: req.dbUser!.id,
    });
    if (!created.ok || !created.coupon) {
      return res.status(created.statusCode || 400).json({ error: created.error });
    }
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'coupon_created',
      target: created.coupon.code,
      details:
        created.coupon.couponType === 'discount'
          ? `${created.coupon.discountPct}% off (${created.coupon.appliesToPackage}) · max ${created.coupon.maxUses}`
          : `${created.coupon.label} -> ${created.coupon.targetPackageSlug} (max ${created.coupon.maxUses})`,
    });
    res.status(201).json(created.coupon);
  } catch (err) {
    console.error('Admin create coupon error:', err);
    res.status(500).json({ error: 'Failed to create coupon code.' });
  }
});

app.patch('/api/admin/coupons/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { isActive, maxUses, expiresAt, label, couponType, discountPct, appliesToPackage } =
      (req.body ?? {}) as {
        isActive?: boolean;
        maxUses?: number;
        expiresAt?: string | null;
        label?: string;
        couponType?: 'access' | 'discount';
        discountPct?: number;
        appliesToPackage?: 'all' | 'pro' | 'vip';
      };
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Valid coupon ID is required.' });
    }
    const result = await updateCouponCode(id, {
      ...(typeof isActive === 'boolean' ? { isActive } : {}),
      ...(typeof maxUses === 'number' && Number.isFinite(maxUses) ? { maxUses } : {}),
      ...(expiresAt !== undefined ? { expiresAt } : {}),
      ...(typeof label === 'string' ? { label } : {}),
      ...(couponType === 'discount' || couponType === 'access' ? { couponType } : {}),
      ...(typeof discountPct === 'number' && Number.isFinite(discountPct) ? { discountPct } : {}),
      ...(appliesToPackage === 'all' || appliesToPackage === 'pro' || appliesToPackage === 'vip'
        ? { appliesToPackage }
        : {}),
    });
    if (!result.ok || !result.coupon) {
      return res.status(result.statusCode || 400).json({ error: result.error || 'Update failed.' });
    }
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'coupon_updated',
      target: result.coupon.code,
      details: `active=${result.coupon.isActive}, type=${result.coupon.couponType || 'access'}, pct=${result.coupon.discountPct || 0}, maxUses=${result.coupon.maxUses}`,
    });
    res.json(result.coupon);
  } catch (err) {
    console.error('Admin coupon update error:', err);
    res.status(500).json({ error: 'Failed to update coupon code.' });
  }
});

app.delete('/api/admin/coupons/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Valid coupon ID is required.' });
    }
    const removed = await deleteCouponCode(id);
    if (!removed) return res.status(404).json({ error: 'Coupon code not found.' });
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'coupon_deleted',
      target: String(id),
      details: 'Coupon code permanently removed',
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin coupon delete error:', err);
    res.status(500).json({ error: 'Failed to delete coupon code.' });
  }
});

app.post('/api/admin/upgrade-requests/:id/review', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { decision } = (req.body ?? {}) as { decision?: 'approved' | 'declined' };
    if (!Number.isFinite(id) || id <= 0 || !decision || !['approved', 'declined'].includes(decision)) {
      return res.status(400).json({ error: 'Valid request ID and decision (approved or declined) required.' });
    }
    const [existing] = await db.select().from(upgradeRequests).where(eq(upgradeRequests.id, id)).limit(1);
    if (!existing) return res.status(404).json({ error: 'Upgrade request not found.' });

    await db.transaction(async (tx) => {
      await tx
        .update(upgradeRequests)
        .set({
          status: decision,
          reviewedByUserId: req.dbUser!.id,
          reviewedAt: new Date(),
        })
        .where(eq(upgradeRequests.id, id));

      if (decision === 'approved') {
        await tx
          .update(users)
          .set({ packageSlug: existing.requestedPackageSlug })
          .where(eq(users.id, existing.userId));
      }
    });

    invalidateUserByIdCache(existing.userId);
    invalidateAccessControlCaches(existing.userId);
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'upgrade_review',
      target: `request#${id}`,
      details: `${decision} -> ${existing.requestedPackageSlug}`,
    });

    if (decision === 'approved') {
      const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
      sendTransactionalUpgradeEmail({
        userId: existing.userId,
        newPackageSlug: existing.requestedPackageSlug as PackageSlug,
        appOrigin: origin,
      }).catch(() => {});
    }

    res.json({ ok: true, id, status: decision });
  } catch (err) {
    console.error('Admin upgrade review error:', err);
    res.status(500).json({ error: 'Failed to process upgrade request.' });
  }
});

app.put('/api/admin/platform-settings', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as Partial<{
      bannerEnabled: boolean;
      bannerTitle: string;
      bannerMessage: string;
      bannerSeverity: BannerSeverity;
      allowNewRegistrations: boolean;
      requireInviteToJoin: boolean;
      maintenanceMode: boolean;
      defaultScanIntervalSec: number;
      manualPaymentLinks: ConfiguredPaymentLinkDto[];
      automaticPaymentLinks: ConfiguredPaymentLinkDto[];
      paymentGateways: StoredPaymentGatewaysConfig;
    }>;
    const updated = await updatePlatformSettings(body);
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'platform_settings',
      target: 'global_website',
      details: `maintenance=${updated.maintenanceMode}, inviteOnly=${updated.requireInviteToJoin}, openSignup=${updated.allowNewRegistrations}, banner=${updated.bannerEnabled}, manualLinks=${updated.manualPaymentLinks?.length || 0}, autoLinks=${updated.automaticPaymentLinks?.length || 0}, cryptoGateway=${updated.paymentGateways?.switches?.cryptoEnabled !== false}`,
    });
    res.json(updated);
  } catch (err) {
    console.error('Admin platform settings error:', err);
    res.status(500).json({ error: 'Failed to update website platform settings.' });
  }
});

app.get('/api/config/risk', async (_req, res) => {
  try {
    const cfg = await getGlobalRiskConfig();
    res.json(cfg);
  } catch (err) {
    console.error('Public risk config GET error:', err);
    res.status(500).json({ error: 'Failed to load global risk settings.' });
  }
});

app.put('/api/admin/risk-config', requireAuth, requireAdmin, validateBody(riskConfigUpdateSchema), async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const patch = {
      ...(body.slMultiplier !== undefined ? { slMultiplier: Number(body.slMultiplier) } : {}),
      ...(body.cryptoMaxSlPct !== undefined ? { cryptoMaxSlPct: Number(body.cryptoMaxSlPct) } : {}),
      ...(body.stockMaxSlPct !== undefined ? { stockMaxSlPct: Number(body.stockMaxSlPct) } : {}),
      ...(body.alphaMaxSlPct !== undefined ? { alphaMaxSlPct: Number(body.alphaMaxSlPct) } : {}),
      ...(body.defaultRiskPerTradePct !== undefined
        ? { defaultRiskPerTradePct: Number(body.defaultRiskPerTradePct) }
        : {}),
      ...(body.defaultMaxPortfolioHeatPct !== undefined
        ? { defaultMaxPortfolioHeatPct: Number(body.defaultMaxPortfolioHeatPct) }
        : {}),
      ...(body.defaultLeverage !== undefined ? { defaultLeverage: Number(body.defaultLeverage) } : {}),
      ...(body.maxAllowedRiskPerTradePct !== undefined
        ? { maxAllowedRiskPerTradePct: Number(body.maxAllowedRiskPerTradePct) }
        : {}),
    };
    const updated = await updateGlobalRiskConfig(patch, req.dbUser?.email || 'admin');
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'global_risk_config',
      target: 'global_website',
      details: `slMult=${updated.slMultiplier}x, caps=${updated.cryptoMaxSlPct}/${updated.stockMaxSlPct}/${updated.alphaMaxSlPct}%, defaultRisk=${updated.defaultRiskPerTradePct}%, heatCap=${updated.defaultMaxPortfolioHeatPct}%, lev=${updated.defaultLeverage}x, warn=${updated.maxAllowedRiskPerTradePct}%`,
    });
    res.json(updated);
  } catch (err) {
    console.error('Admin risk config PUT error:', err);
    res.status(500).json({ error: 'Failed to update global risk controls.' });
  }
});

app.get('/api/admin/payment-gateways/catalog', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const plat = await getPlatformSettings();
    const catalog = getConfiguredPaymentRails({
      manualLinks: plat.manualPaymentLinks,
      automaticLinks: plat.automaticPaymentLinks,
      paymentGateways: plat.paymentGateways,
      includeDisabled: true,
    });
    res.json(catalog);
  } catch (err) {
    console.error('Admin gateway catalog GET error:', err);
    res.status(500).json({ error: 'Failed to load full payment gateways catalog.' });
  }
});

app.get('/api/admin/payment-links/webhook-info', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const webhookSecret = await getAutoPaymentWebhookSecret();
    const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    res.json({
      webhookUrl: `${origin.replace(/\/+$/, '')}/api/public/checkout/auto-link/webhook`,
      webhookSecret,
    });
  } catch (err) {
    console.error('Admin webhook info GET error:', err);
    res.status(500).json({ error: 'Failed to load automatic payment link webhook details.' });
  }
});

app.post('/api/admin/payment-links/rotate-secret', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const webhookSecret = await rotateAutoPaymentWebhookSecret();
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'payment_link_secret_rotated',
      target: 'auto_link_webhook',
      details: 'Rotated automatic payment link HMAC webhook secret',
    });
    res.json({ webhookSecret });
  } catch (err) {
    console.error('Admin rotate webhook secret error:', err);
    res.status(500).json({ error: 'Failed to rotate webhook secret.' });
  }
});

app.post('/api/admin/system/action', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { action } = (req.body ?? {}) as { action?: string };
    if (!action || !['rescan_market', 'grade_all', 'snapshot_radar', 'retrain_ml'].includes(action)) {
      return res.status(400).json({ error: 'Invalid system action.' });
    }

    let message = '';
    if (action === 'rescan_market') {
      const { summaries } = await getMarketQuantSummary(true);
      message = `Forced Binance & Bybit rescan complete across ${summaries.length} coins.`;
    } else if (action === 'grade_all') {
      const [snapRes, bbRes] = await Promise.all([
        gradeDueForecastSnapshots(),
        gradeBullBearCalls(),
      ]);
      message = `Graded ${snapRes.graded ?? 0} forecast snapshots and ${bbRes.graded ?? 0} Bull/Bear calls.`;
    } else if (action === 'snapshot_radar') {
      const { summaries } = await getMarketQuantSummary(false);
      const inserted = await persistBullBearRadarCalls(summaries);
      message = `Radar snapshot complete (${inserted} new directional setups logged).`;
    } else if (action === 'retrain_ml') {
      const cal = await recomputeClosedLoopCalibration();
      message = `ML calibration retrained (${cal.sampleCount} samples · v${cal.engineVersion}).`;
    }

    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: `system_${action}`,
      target: 'quant_engine',
      details: message,
    });

    res.json({ ok: true, message });
  } catch (err) {
    console.error('Admin system action error:', err);
    res.status(500).json({ error: 'Failed to execute system operation.' });
  }
});

// 0c. Admin Analytics, SMTP Configuration & Member Mailing System
app.get('/api/admin/analytics', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const analytics = await getAdminAnalyticsPayload();
    res.json(analytics);
  } catch (err) {
    console.error('Admin analytics error:', err);
    res.status(500).json({ error: 'Failed to load usage & revenue analytics.' });
  }
});

app.get('/api/admin/smtp', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const settings = await getSmtpSettingsDto();
    res.json(settings);
  } catch (err) {
    console.error('Admin SMTP GET error:', err);
    res.status(500).json({ error: 'Failed to load SMTP configuration.' });
  }
});

app.put('/api/admin/smtp', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as {
      enabled?: boolean;
      host?: string;
      port?: number;
      securityMode?: SmtpSecurityMode;
      username?: string;
      password?: string;
      clearPassword?: boolean;
      fromName?: string;
      fromEmail?: string;
      replyTo?: string;
      autoWelcomeEmail?: boolean;
      autoUpgradeEmail?: boolean;
    };
    const result = await updateSmtpSettings(body);
    if (!result.ok || !result.settings) {
      return res.status(result.statusCode || 400).json({ error: result.error || 'Failed to save SMTP settings.' });
    }
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'smtp_updated',
      target: result.settings.host || 'smtp',
      details: `enabled=${result.settings.enabled}, port=${result.settings.port}, security=${result.settings.securityMode}`,
    });
    res.json(result.settings);
  } catch (err) {
    console.error('Admin SMTP PUT error:', err);
    res.status(500).json({ error: 'Failed to update SMTP settings.' });
  }
});

app.post('/api/admin/smtp/test', requireAuth, requireAdmin, rateLimit(10), async (req: AuthRequest, res) => {
  try {
    const { testEmail } = (req.body ?? {}) as { testEmail?: string };
    const appOrigin =
      process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const result = await verifyAndTestSmtpConnection({
      testEmail: typeof testEmail === 'string' && testEmail.trim() ? testEmail.trim() : undefined,
      appOrigin,
    });
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'smtp_tested',
      target: testEmail ? testEmail.trim() : 'verify_handshake',
      details: result.ok ? result.message : `FAILED: ${result.message}`,
    });
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ error: result.message, settings: result.settings });
    }
    res.json(result);
  } catch (err) {
    console.error('Admin SMTP test error:', err);
    res.status(500).json({ error: 'Failed to test SMTP connection.' });
  }
});

app.get('/api/admin/mail/campaigns', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const campaigns = await listEmailCampaignsWithLogs(25);
    res.json({ campaigns });
  } catch (err) {
    console.error('Admin mail campaigns GET error:', err);
    res.status(500).json({ error: 'Failed to load email campaign history.' });
  }
});

app.post('/api/admin/mail/send', requireAuth, requireAdmin, rateLimit(8), async (req: AuthRequest, res) => {
  try {
    const {
      subject,
      bodyText,
      audienceFilter = 'all',
      customUserIds,
      respectOptOut = true,
      preheader,
      highlights,
      ctaLabel,
      ctaPath,
      couponCode,
      discountPct,
      themeOverride,
      attachQubrixPdf,
      templateSlug,
    } = (req.body ?? {}) as {
      subject?: string;
      bodyText?: string;
      audienceFilter?: MailAudienceFilter;
      customUserIds?: number[];
      respectOptOut?: boolean;
      preheader?: string;
      highlights?: string[];
      ctaLabel?: string;
      ctaPath?: string;
      couponCode?: string;
      discountPct?: string;
      themeOverride?: EmailThemePreset | null;
      attachQubrixPdf?: boolean;
      templateSlug?: string;
    };

    const rawAud = String(audienceFilter || 'all').trim();
    const safeAudience: MailAudienceFilter =
      rawAud === 'leads_all' ||
      rawAud.startsWith('leads_tag:') ||
      rawAud.startsWith('package:') ||
      ['all', 'active', 'free', 'pro', 'vip', 'apptesters', 'admins', 'custom'].includes(rawAud)
        ? rawAud
        : 'all';

    const appOrigin =
      process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const result = await sendMemberCampaignEmail({
      subject: String(subject || ''),
      bodyText: String(bodyText || ''),
      audienceFilter: safeAudience,
      customUserIds: Array.isArray(customUserIds) ? customUserIds : undefined,
      respectOptOut: respectOptOut !== false,
      senderEmail: req.dbUser?.email || 'admin',
      appOrigin,
      preheader: typeof preheader === 'string' ? preheader : undefined,
      highlights: Array.isArray(highlights) ? highlights.map(String) : undefined,
      ctaLabel: typeof ctaLabel === 'string' ? ctaLabel : undefined,
      ctaPath: typeof ctaPath === 'string' ? ctaPath : undefined,
      couponCode: typeof couponCode === 'string' ? couponCode : undefined,
      discountPct: typeof discountPct === 'string' ? discountPct : undefined,
      themeOverride: themeOverride || null,
      attachQubrixPdf: Boolean(attachQubrixPdf),
      templateSlug: typeof templateSlug === 'string' ? templateSlug : undefined,
    });

    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'mail_campaign_sent',
      target: safeAudience,
      details: result.campaign
        ? `${result.campaign.subject} -> sent ${result.campaign.sentCount}/${result.campaign.recipientCount}${attachQubrixPdf ? ' [+PDF]' : ''}`
        : `Error: ${result.error || 'unknown'}`,
    });

    if (!result.ok && !result.campaign) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    res.status(result.statusCode || 200).json(result);
  } catch (err) {
    console.error('Admin mail send error:', err);
    res.status(500).json({ error: 'Failed to send member campaign.' });
  }
});

app.post('/api/admin/mail/send-direct', requireAuth, requireAdmin, rateLimit(8), async (req: AuthRequest, res) => {
  try {
    const {
      toEmails,
      recipientName,
      subject,
      bodyText,
      replyTo,
      preheader,
      highlights,
      ctaLabel,
      ctaPath,
      couponCode,
      discountPct,
      themeOverride,
      attachQubrixPdf,
      templateSlug,
    } = (req.body ?? {}) as {
      toEmails?: string | string[];
      recipientName?: string;
      subject?: string;
      bodyText?: string;
      replyTo?: string;
      preheader?: string;
      highlights?: string[];
      ctaLabel?: string;
      ctaPath?: string;
      couponCode?: string;
      discountPct?: string;
      themeOverride?: EmailThemePreset | null;
      attachQubrixPdf?: boolean;
      templateSlug?: string;
    };

    const appOrigin =
      process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const result = await sendDirectExternalEmail({
      toEmails: Array.isArray(toEmails) ? toEmails : String(toEmails || ''),
      recipientName: typeof recipientName === 'string' ? recipientName : undefined,
      subject: String(subject || ''),
      bodyText: String(bodyText || ''),
      replyToOverride: typeof replyTo === 'string' ? replyTo : undefined,
      senderEmail: req.dbUser?.email || 'admin',
      appOrigin,
      preheader: typeof preheader === 'string' ? preheader : undefined,
      highlights: Array.isArray(highlights) ? highlights.map(String) : undefined,
      ctaLabel: typeof ctaLabel === 'string' ? ctaLabel : undefined,
      ctaPath: typeof ctaPath === 'string' ? ctaPath : undefined,
      couponCode: typeof couponCode === 'string' ? couponCode : undefined,
      discountPct: typeof discountPct === 'string' ? discountPct : undefined,
      themeOverride: themeOverride || null,
      attachQubrixPdf: Boolean(attachQubrixPdf),
      templateSlug: typeof templateSlug === 'string' ? templateSlug : undefined,
    });

    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'mail_direct_sent',
      target: result.campaign
        ? `${result.campaign.recipientCount} direct recipient(s)`
        : 'direct_email',
      details: result.campaign
        ? `${result.campaign.subject} -> sent ${result.campaign.sentCount}/${result.campaign.recipientCount}${attachQubrixPdf ? ' [+PDF]' : ''}`
        : `Error: ${result.error || 'unknown'}`,
    });

    if (!result.ok && !result.campaign) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    res.status(result.statusCode || 200).json(result);
  } catch (err) {
    console.error('Admin direct mail send error:', err);
    res.status(500).json({ error: 'Failed to send direct email.' });
  }
});

// Public downloadable "What Is Qubrix?" Platform Overview PDF (shareable in emails & sales outreach)
app.get('/api/public/qubrix-brochure.pdf', rateLimit(20), async (req, res) => {
  try {
    const appOrigin =
      process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const forceRefresh = req.query.refresh === '1';
    const { buffer, meta } = await generateQubrixOverviewPdf({ appOrigin, forceRefresh });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${meta.filename}"`);
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.send(buffer);
  } catch (err) {
    console.error('Public Qubrix PDF error:', err);
    res.status(500).json({ error: 'Unable to generate Qubrix brochure PDF.' });
  }
});

// Public HMAC-verified one-click unsubscribe endpoint for marketing emails
app.get('/api/mail/unsubscribe', rateLimit(30), async (req, res) => {
  const email = typeof req.query.email === 'string' ? req.query.email : '';
  const sig = typeof req.query.sig === 'string' ? req.query.sig : '';
  try {
    const result = await processUnsubscribeRequest(email, sig);
    const title = result.ok ? 'Unsubscribed Successfully' : 'Invalid Unsubscribe Link';
    const color = result.ok ? '#10B981' : '#F43F5E';
    res
      .status(result.ok ? 200 : 400)
      .type('html')
      .send(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · Qubrix</title></head><body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#06090F;color:#E2E8F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;padding:24px;"><div style="max-width:440px;width:100%;background:#0B1019;border:1px solid rgba(255,255,255,0.12);border-radius:14px;padding:28px;text-align:center;"><div style="font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:#38BDF8;font-weight:700;margin-bottom:8px;">Qubrix · Zorted Labs</div><h1 style="margin:0 0 10px 0;font-size:20px;color:${color};">${escapeHtml(title)}</h1><p style="margin:0 0 16px 0;font-size:14px;color:#94A3B8;line-height:1.6;">${escapeHtml(result.message)}</p>${result.email ? `<div style="font-family:monospace;font-size:12px;color:#CBD5E1;background:#070B12;padding:8px 12px;border-radius:8px;border:1px solid rgba(255,255,255,0.08);">${escapeHtml(result.email)}</div>` : ''}</div></body></html>`);
  } catch (err) {
    console.error('Unsubscribe route error:', err);
    res.status(500).type('text').send('Unable to process unsubscribe request.');
  }
});

// Admin Mail & Marketing Hub aggregate overview
app.get('/api/admin/mail/overview', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const appOrigin =
      process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const [design, templates, stats, sequences, pdfResult] = await Promise.all([
      getMailDesignConfig(),
      listEmailTemplates(),
      getMailMarketingStats(),
      listMarketingSequences(),
      generateQubrixOverviewPdf({ appOrigin }),
    ]);
    res.json({
      design,
      templates,
      stats,
      sequences,
      pdfMeta: pdfResult.meta,
      publicPdfUrl: `${appOrigin.replace(/\/+$/, '')}/api/public/qubrix-brochure.pdf`,
    });
  } catch (err) {
    console.error('Admin mail overview GET error:', err);
    res.status(500).json({ error: 'Failed to load mail marketing overview.' });
  }
});

// SMTP Email Design Settings
app.get('/api/admin/mail/design', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    res.json(await getMailDesignConfig());
  } catch (err) {
    console.error('Mail design GET error:', err);
    res.status(500).json({ error: 'Failed to load email design settings.' });
  }
});

app.put('/api/admin/mail/design', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const patch = (req.body ?? {}) as Partial<Omit<EmailDesignConfigDto, 'updatedAt'>>;
    const result = await updateMailDesignConfig(patch);
    if (!result.ok) {
      return res.status(result.statusCode).json({ error: result.error });
    }
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'mail_design_updated',
      target: result.config.themePreset,
      details: `brand=${result.config.brandName}, header=${result.config.headerStyle}, accent=${result.config.accentColor}`,
    });
    res.json(result.config);
  } catch (err) {
    console.error('Mail design PUT error:', err);
    res.status(500).json({ error: 'Failed to save email design settings.' });
  }
});

// Email Templates CRUD
app.get('/api/admin/mail/templates', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    res.json({ templates: await listEmailTemplates() });
  } catch (err) {
    console.error('Mail templates GET error:', err);
    res.status(500).json({ error: 'Failed to load email templates.' });
  }
});

app.post('/api/admin/mail/templates', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as {
      slug?: string;
      name?: string;
      category?: EmailTemplateCategory;
      description?: string;
      subject?: string;
      preheader?: string;
      bodyText?: string;
      highlights?: string[];
      ctaLabel?: string;
      ctaPath?: string;
      themeOverride?: EmailThemePreset | null;
      attachQubrixPdf?: boolean;
      isActive?: boolean;
    };
    const result = await upsertCustomEmailTemplate({
      slug: body.slug,
      name: String(body.name || ''),
      category: body.category,
      description: body.description,
      subject: String(body.subject || ''),
      preheader: body.preheader,
      bodyText: String(body.bodyText || ''),
      highlights: Array.isArray(body.highlights) ? body.highlights.map(String) : [],
      ctaLabel: body.ctaLabel,
      ctaPath: body.ctaPath,
      themeOverride: body.themeOverride || null,
      attachQubrixPdf: Boolean(body.attachQubrixPdf),
      isActive: body.isActive !== false,
    });
    if (!result.ok) {
      return res.status(result.statusCode).json({ error: result.error });
    }
    res.json({ template: result.template, templates: await listEmailTemplates() });
  } catch (err) {
    console.error('Mail template POST error:', err);
    res.status(500).json({ error: 'Failed to save email template.' });
  }
});

app.delete('/api/admin/mail/templates/:slug', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const slug = String(req.params.slug || '');
    const result = await deleteEmailTemplate(slug);
    if (!result.ok) {
      return res.status(result.statusCode).json({ error: result.error });
    }
    res.json({ ...result, templates: await listEmailTemplates() });
  } catch (err) {
    console.error('Mail template DELETE error:', err);
    res.status(500).json({ error: 'Failed to delete email template.' });
  }
});

// Live HTML Preview + Styled Test Send
app.post('/api/admin/mail/preview', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const appOrigin =
      process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const body = (req.body ?? {}) as {
      subject?: string;
      bodyText?: string;
      preheader?: string;
      highlights?: string[];
      ctaLabel?: string;
      ctaPath?: string;
      couponCode?: string;
      discountPct?: string;
      themeOverride?: EmailThemePreset | null;
      attachQubrixPdf?: boolean;
      recipientName?: string;
      recipientEmail?: string;
      packageSlug?: string;
      isExternalRecipient?: boolean;
      designOverride?: Partial<EmailDesignConfigDto> | null;
    };
    const rendered = await renderEmailPreviewHtml({
      subject: String(body.subject || ''),
      bodyText: String(body.bodyText || ''),
      preheader: body.preheader,
      highlights: Array.isArray(body.highlights) ? body.highlights.map(String) : [],
      ctaLabel: body.ctaLabel,
      ctaPath: body.ctaPath,
      couponCode: body.couponCode,
      discountPct: body.discountPct,
      themeOverride: body.themeOverride || null,
      attachQubrixPdf: Boolean(body.attachQubrixPdf),
      recipientName: body.recipientName,
      recipientEmail: body.recipientEmail,
      packageSlug: body.packageSlug,
      isExternalRecipient: body.isExternalRecipient,
      designOverride: body.designOverride || null,
      appOrigin,
    });
    res.json(rendered);
  } catch (err) {
    console.error('Mail preview POST error:', err);
    res.status(500).json({ error: 'Failed to render email preview.' });
  }
});

app.post('/api/admin/mail/send-test-template', requireAuth, requireAdmin, rateLimit(10), async (req: AuthRequest, res) => {
  try {
    const appOrigin =
      process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const body = (req.body ?? {}) as {
      toEmail?: string;
      subject?: string;
      bodyText?: string;
      preheader?: string;
      highlights?: string[];
      ctaLabel?: string;
      ctaPath?: string;
      couponCode?: string;
      discountPct?: string;
      themeOverride?: EmailThemePreset | null;
      attachQubrixPdf?: boolean;
    };
    const result = await sendStyledTemplateTestEmail({
      toEmail: String(body.toEmail || ''),
      subject: String(body.subject || ''),
      bodyText: String(body.bodyText || ''),
      preheader: body.preheader,
      highlights: Array.isArray(body.highlights) ? body.highlights.map(String) : [],
      ctaLabel: body.ctaLabel,
      ctaPath: body.ctaPath,
      couponCode: body.couponCode,
      discountPct: body.discountPct,
      themeOverride: body.themeOverride || null,
      attachQubrixPdf: Boolean(body.attachQubrixPdf),
      appOrigin,
    });
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    res.json(result);
  } catch (err) {
    console.error('Mail test template error:', err);
    res.status(500).json({ error: 'Failed to send test template email.' });
  }
});

// Admin PDF brochure download (supports ?refresh=1&download=1)
app.get('/api/admin/mail/qubrix-pdf', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const appOrigin =
      process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const forceRefresh = req.query.refresh === '1';
    const isDownload = req.query.download === '1';
    const { buffer, meta } = await generateQubrixOverviewPdf({ appOrigin, forceRefresh });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `${isDownload ? 'attachment' : 'inline'}; filename="${meta.filename}"`
    );
    res.send(buffer);
  } catch (err) {
    console.error('Admin Qubrix PDF GET error:', err);
    res.status(500).json({ error: 'Failed to generate Qubrix overview PDF.' });
  }
});

// Marketing Contacts / Leads CRM
app.get('/api/admin/mail/contacts', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const tag = typeof req.query.tag === 'string' ? req.query.tag : undefined;
    const statusRaw = typeof req.query.status === 'string' ? req.query.status : 'all';
    const status = (['all', 'subscribed', 'unsubscribed'].includes(statusRaw)
      ? statusRaw
      : 'all') as 'all' | 'subscribed' | 'unsubscribed';
    const q = typeof req.query.q === 'string' ? req.query.q : undefined;
    const [contacts, stats] = await Promise.all([
      listMarketingContacts({ tag, status, q }),
      getMailMarketingStats(),
    ]);
    res.json({ contacts, stats });
  } catch (err) {
    console.error('Mail contacts GET error:', err);
    res.status(500).json({ error: 'Failed to load marketing contacts.' });
  }
});

app.post('/api/admin/mail/contacts', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as {
      email?: string;
      name?: string;
      company?: string;
      tags?: string[] | string;
      notes?: string;
      status?: 'subscribed' | 'unsubscribed';
    };
    const result = await upsertMarketingContact({
      email: String(body.email || ''),
      name: body.name,
      company: body.company,
      tags: body.tags,
      notes: body.notes,
      status: body.status,
      source: 'manual',
    });
    if (!result.ok) return res.status(result.statusCode).json({ error: result.error });
    res.json({ contact: result.contact, stats: await getMailMarketingStats() });
  } catch (err) {
    console.error('Mail contact POST error:', err);
    res.status(500).json({ error: 'Failed to save contact.' });
  }
});

app.post('/api/admin/mail/contacts/bulk', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { rawText, defaultTags } = (req.body ?? {}) as {
      rawText?: string;
      defaultTags?: string[] | string;
    };
    const result = await bulkImportMarketingContacts({
      rawText: String(rawText || ''),
      defaultTags,
      source: 'bulk_import',
    });
    res.json({ ...result, stats: await getMailMarketingStats() });
  } catch (err) {
    console.error('Mail contacts bulk POST error:', err);
    res.status(500).json({ error: 'Failed to bulk import contacts.' });
  }
});

app.post('/api/admin/mail/contacts/import-members', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { tierFilter } = (req.body ?? {}) as { tierFilter?: string };
    const result = await importMembersIntoMarketingContacts(tierFilter);
    res.json({ ...result, stats: await getMailMarketingStats() });
  } catch (err) {
    console.error('Import members to contacts error:', err);
    res.status(500).json({ error: 'Failed to sync platform members.' });
  }
});

app.patch('/api/admin/mail/contacts/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid contact ID.' });
    const status = req.body?.status === 'unsubscribed' ? 'unsubscribed' : 'subscribed';
    const updated = await setMarketingContactStatus(id, status);
    if (!updated) return res.status(404).json({ error: 'Contact not found.' });
    res.json({ contact: updated, stats: await getMailMarketingStats() });
  } catch (err) {
    console.error('Mail contact PATCH error:', err);
    res.status(500).json({ error: 'Failed to update contact status.' });
  }
});

app.delete('/api/admin/mail/contacts/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid contact ID.' });
    const deleted = await deleteMarketingContact(id);
    if (!deleted) return res.status(404).json({ error: 'Contact not found.' });
    res.json({ ok: true, stats: await getMailMarketingStats() });
  } catch (err) {
    console.error('Mail contact DELETE error:', err);
    res.status(500).json({ error: 'Failed to delete contact.' });
  }
});

// Marketing Sequences (Drip Funnels)
app.get('/api/admin/mail/sequences', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    res.json({ sequences: await listMarketingSequences() });
  } catch (err) {
    console.error('Mail sequences GET error:', err);
    res.status(500).json({ error: 'Failed to load marketing sequences.' });
  }
});

app.post('/api/admin/mail/sequences', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as {
      id?: number;
      name?: string;
      description?: string;
      targetTag?: string;
      isActive?: boolean;
      steps?: MarketingSequenceStepDto[];
    };
    const result = await upsertMarketingSequence({
      id: body.id ? Number(body.id) : undefined,
      name: String(body.name || ''),
      description: body.description,
      targetTag: body.targetTag,
      isActive: body.isActive !== false,
      steps: Array.isArray(body.steps) ? body.steps : [],
    });
    if (!result.ok) return res.status(result.statusCode).json({ error: result.error });
    res.json({ sequence: result.sequence, sequences: await listMarketingSequences() });
  } catch (err) {
    console.error('Mail sequence POST error:', err);
    res.status(500).json({ error: 'Failed to save marketing sequence.' });
  }
});

app.post('/api/admin/mail/sequences/:id/run-step', requireAuth, requireAdmin, rateLimit(6), async (req: AuthRequest, res) => {
  try {
    const seqId = Number(req.params.id);
    const stepOrder = Math.max(1, Number(req.body?.stepOrder) || 1);
    const couponCode = typeof req.body?.couponCode === 'string' ? req.body.couponCode : 'QUBRIX25';
    const discountPct = typeof req.body?.discountPct === 'string' ? req.body.discountPct : '25%';

    const seqs = await listMarketingSequences();
    const seq = seqs.find((s) => s.id === seqId);
    if (!seq) return res.status(404).json({ error: 'Marketing sequence not found.' });
    const step = seq.steps.find((st) => st.stepOrder === stepOrder) || seq.steps[0];
    if (!step) return res.status(400).json({ error: 'Sequence step not found.' });

    const tpl = await findEmailTemplateBySlug(step.templateSlug);
    if (!tpl) return res.status(404).json({ error: `Template "${step.templateSlug}" not found.` });

    const appOrigin =
      process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;

    const dispatch = await sendMemberCampaignEmail({
      subject: step.subjectOverride || tpl.subject,
      bodyText: tpl.bodyText,
      preheader: tpl.preheader,
      highlights: tpl.highlights,
      ctaLabel: tpl.ctaLabel,
      ctaPath: tpl.ctaPath,
      couponCode,
      discountPct,
      themeOverride: tpl.themeOverride,
      attachQubrixPdf: tpl.attachQubrixPdf,
      templateSlug: tpl.slug,
      audienceFilter: seq.targetTag === 'all' ? 'leads_all' : `leads_tag:${seq.targetTag}`,
      respectOptOut: true,
      senderEmail: req.dbUser?.email || 'admin',
      appOrigin,
    });

    if (dispatch.campaign && dispatch.campaign.sentCount > 0) {
      await recordSequenceRun(seq.id, dispatch.campaign.sentCount);
    }

    if (!dispatch.ok && !dispatch.campaign) {
      return res.status(dispatch.statusCode || 400).json({ error: dispatch.error });
    }
    res.json({ ...dispatch, sequences: await listMarketingSequences() });
  } catch (err) {
    console.error('Mail sequence run-step error:', err);
    res.status(500).json({ error: 'Failed to execute sequence step.' });
  }
});

app.delete('/api/admin/mail/sequences/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const seqId = Number(req.params.id);
    if (!Number.isFinite(seqId)) return res.status(400).json({ error: 'Invalid sequence ID.' });
    const deleted = await deleteMarketingSequence(seqId);
    if (!deleted) return res.status(404).json({ error: 'Sequence not found.' });
    res.json({ ok: true, sequences: await listMarketingSequences() });
  } catch (err) {
    console.error('Mail sequence DELETE error:', err);
    res.status(500).json({ error: 'Failed to delete sequence.' });
  }
});

app.post('/api/admin/mail/send-digest', requireAuth, requireAdmin, rateLimit(6), async (req: AuthRequest, res) => {
  try {
    const { summaries, overview } = await getMarketQuantSummary(false);
    const bullishTop = summaries
      .filter((s) => s.signal.label === 'Strong Buy' || s.signal.label === 'Buy')
      .sort((a, b) => b.signal.score - a.signal.score)
      .slice(0, 4);
    const bearishTop = summaries
      .filter((s) => s.signal.label === 'Strong Sell' || s.signal.label === 'Sell')
      .sort((a, b) => a.signal.score - b.signal.score)
      .slice(0, 3);

    const summaryLines = [
      `Market Regime: ${overview.overallSentiment} (${overview.bullishCoinsCount} Bullish · ${overview.neutralCoinsCount} Neutral · ${overview.bearishCoinsCount} Bearish)`,
      ...(overview.fearGreedIndex
        ? [`Fear & Greed Index: ${overview.fearGreedIndex.value}/100 (${overview.fearGreedIndex.classification})`]
        : []),
      '',
      'Top Bullish Setups (MTF Consensus):',
      ...(bullishTop.length > 0
        ? bullishTop.map((c) => {
            const tp = c.consensusPlan;
            if (tp) {
              return `• ${c.asset.symbol} (${tp.action} ${tp.alignedTimeframes}/${Math.max(1, tp.totalTimeframes)} TFs) · Entry: ${tp.entryPrice} | TP1: ${tp.takeProfit1} | TP2: ${tp.takeProfit2} | SL: ${tp.stopLoss}`;
            }
            return `• ${c.asset.symbol}: $${c.asset.currentPrice.toLocaleString()} (${c.asset.change24hPct >= 0 ? '+' : ''}${c.asset.change24hPct.toFixed(2)}%) · Score +${c.signal.score}`;
          })
        : ['• No high-conviction bullish setups active right now.']),
      '',
      'Top Bearish Setups (MTF Consensus):',
      ...(bearishTop.length > 0
        ? bearishTop.map((c) => {
            const tp = c.consensusPlan;
            if (tp) {
              return `• ${c.asset.symbol} (${tp.action} ${tp.alignedTimeframes}/${Math.max(1, tp.totalTimeframes)} TFs) · Entry: ${tp.entryPrice} | TP1: ${tp.takeProfit1} | TP2: ${tp.takeProfit2} | SL: ${tp.stopLoss}`;
            }
            return `• ${c.asset.symbol}: $${c.asset.currentPrice.toLocaleString()} (${c.asset.change24hPct >= 0 ? '+' : ''}${c.asset.change24hPct.toFixed(2)}%) · Score ${c.signal.score}`;
          })
        : ['• No high-conviction bearish setups active right now.']),
    ];

    const appOrigin =
      process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const result = await sendMarketDigestBatch({
      summaryLines,
      marketHeadline: `${overview.overallSentiment} Regime`,
      mode: 'manual',
      senderEmail: req.dbUser?.email || 'admin',
      appOrigin,
    });

    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'mail_digest_sent',
      target: 'digest_subscribers',
      details: result.ok
        ? `Sent market digest to ${result.sentCount}/${result.recipientCount} opted-in subscribers`
        : result.error || 'Digest send skipped',
    });

    if (!result.ok) {
      return res.status(400).json({ error: result.error || 'Could not send digest.' });
    }
    res.json(result);
  } catch (err) {
    console.error('Admin digest send error:', err);
    res.status(500).json({ error: 'Failed to send market digest.' });
  }
});

app.post('/api/admin/system/cleanup', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const summary = await runSystemMaintenanceCleanup({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
    });
    res.json({ ok: true, summary });
  } catch (err) {
    console.error('Admin cleanup error:', err);
    res.status(500).json({ error: 'Failed to run retention maintenance cleanup.' });
  }
});

// 0c-bis. Project Upgrades, Backups, Migrations & Rollback Engine
app.get('/api/admin/upgrades/overview', rateLimit(60), requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const overview = await getUpgradeSystemOverview();
    res.json(overview);
  } catch (err) {
    console.error('Admin upgrades overview error:', err);
    res.status(500).json({ error: 'Failed to load project upgrade & migration status.' });
  }
});

app.get('/api/admin/upgrades/sample-package', rateLimit(30), requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const overview = await getUpgradeSystemOverview();
    const sample = buildSampleUpgradeZipBuffer(overview.currentVersion);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${sample.filename}"`);
    res.send(sample.buffer);
  } catch (err) {
    console.error('Sample upgrade package build error:', err);
    res.status(500).json({ error: 'Failed to build sample upgrade package.' });
  }
});

app.post('/api/admin/upgrades/backup', rateLimit(15), requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { label } = (req.body ?? {}) as { label?: string };
    const backup = await createFullSystemBackup({
      label: String(label || '').trim() || `Manual Backup (${new Date().toLocaleDateString()})`,
      createdByEmail: req.dbUser?.email || 'admin',
    });
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'system_backup_created',
      target: backup.backupKey,
      details: `Created full pre-upgrade backup (${backup.fileCount} files, SHA-256 ${backup.checksumSha256.slice(0, 12)})`,
    }).catch(() => undefined);
    res.json({ ok: true, backup });
  } catch (err) {
    console.error('Manual backup creation error:', err);
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to create system backup.' });
  }
});

app.get(
  '/api/admin/upgrades/backups/:backupKey/download',
  rateLimit(30),
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const backupKey = String(req.params.backupKey || '').trim();
      const archive = await getBackupArchiveBuffer(backupKey);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${archive.filename}"`);
      res.send(archive.buffer);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Backup archive not found.',
      });
    }
  }
);

app.post('/api/admin/upgrades/stage-inline', rateLimit(20), requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as {
      version?: string;
      title?: string;
      notes?: string;
      category?: string;
      files?: Array<{ path: string; content?: string; contentBase64?: string }>;
      migrations?: Array<{ id: string; description?: string; upSql: string; downSql?: string }>;
      featureUpgrades?: StagedFeatureUpgradeDefinition[];
    };
    const staged = await stageUpgradePackage({
      filename: `inline-release-${String(body.version || 'vNext').replace(/[^a-zA-Z0-9._-]/g, '_')}.json`,
      inlineBundle: {
        version: String(body.version || '').trim(),
        title: String(body.title || '').trim(),
        notes: body.notes,
        category: body.category,
        files: Array.isArray(body.files) ? body.files : [],
        migrations: Array.isArray(body.migrations) ? body.migrations : [],
        featureUpgrades: Array.isArray(body.featureUpgrades) ? body.featureUpgrades : [],
      },
      initiatedByEmail: req.dbUser?.email || 'admin',
    });
    res.json({ ok: true, run: staged });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to stage release configuration.',
    });
  }
});

app.post('/api/admin/upgrades/preflight', rateLimit(30), requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { runKey } = (req.body ?? {}) as { runKey?: string };
    const cleanKey = String(runKey || '').trim();
    if (!cleanKey) {
      return res.status(400).json({ error: 'runKey is required for pre-flight dry-run.' });
    }
    const report = await runPreFlightDryRun(cleanKey);
    res.json(report);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Pre-flight dry-run failed.',
    });
  }
});

app.get(
  '/api/admin/upgrades/runs/:runKey/download',
  rateLimit(30),
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const runKey = String(req.params.runKey || '').trim();
      const pkg = await buildStagedRunZipBuffer(runKey);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${pkg.filename}"`);
      res.send(pkg.buffer);
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Staged package archive not found.',
      });
    }
  }
);

app.delete(
  '/api/admin/upgrades/staged/:runKey',
  rateLimit(20),
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const runKey = String(req.params.runKey || '').trim();
      const result = await discardStagedUpgradeRun(
        runKey,
        req.dbUser?.email || 'admin'
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to discard staged package.',
      });
    }
  }
);

app.post('/api/admin/upgrades/execute', rateLimit(15), requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as {
      runKey?: string;
      activateMaintenance?: boolean;
      createBackup?: boolean;
      autoDisableMaintenance?: boolean;
      autoRollbackOnError?: boolean;
      dryRunSql?: boolean;
      simulateFailureAtStep?: 'file_replace' | 'migration' | 'feature_upgrade' | 'verification';
    };
    const runKey = String(body.runKey || '').trim();
    if (!runKey) {
      return res.status(400).json({ error: 'runKey is required to execute an upgrade.' });
    }
    const result = await executeUpgradeRun({
      runKey,
      initiatedByEmail: req.dbUser?.email || 'admin',
      options: {
        activateMaintenance: body.activateMaintenance ?? true,
        createBackup: body.createBackup ?? true,
        autoDisableMaintenance: body.autoDisableMaintenance ?? true,
        autoRollbackOnError: body.autoRollbackOnError ?? true,
        dryRunSql: Boolean(body.dryRunSql),
        simulateFailureAtStep: body.simulateFailureAtStep,
      },
    });
    res.json({ ok: result.status === 'completed', run: result });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Upgrade execution failed.',
    });
  }
});

app.post('/api/admin/upgrades/rollback', rateLimit(15), requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { runKey } = (req.body ?? {}) as { runKey?: string };
    if (!runKey || !String(runKey).trim()) {
      return res.status(400).json({ error: 'runKey is required for rollback.' });
    }
    const rolledBack = await rollbackUpgradeRun({
      runKey: String(runKey).trim(),
      initiatedByEmail: req.dbUser?.email || 'admin',
      restoreMaintenanceTo: false,
    });
    res.json({ ok: true, run: rolledBack });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Rollback failed.',
    });
  }
});

app.post('/api/admin/upgrades/maintenance', rateLimit(30), requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { enabled, message } = (req.body ?? {}) as { enabled?: boolean; message?: string };
    const updated = await updatePlatformSettings({
      maintenanceMode: Boolean(enabled),
      ...(message !== undefined ? { bannerEnabled: Boolean(enabled), bannerTitle: 'Scheduled Upgrade Maintenance', bannerMessage: message, bannerSeverity: 'warning' as const } : {}),
    });
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'upgrade_maintenance_toggle',
      target: 'platform_settings',
      details: `Maintenance mode set to ${updated.maintenanceMode}`,
    }).catch(() => undefined);
    res.json({ ok: true, maintenanceMode: updated.maintenanceMode, settings: updated });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to toggle maintenance mode.',
    });
  }
});

app.post('/api/admin/upgrades/self-test', rateLimit(10), requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { cycles = 3 } = (req.body ?? {}) as { cycles?: number };
    const report = await runRepeatedUpgradeSelfTest({
      cycles: Number(cycles) || 3,
      initiatedByEmail: req.dbUser?.email || 'admin',
    });
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'system_upgrade_self_test',
      target: 'upgrade_engine',
      details: `Ran ${report.cyclesRequested} verification cycles (${report.cyclesPassed}/${report.cyclesRequested} passed in ${report.totalDurationMs}ms)`,
    }).catch(() => undefined);
    res.json(report);
  } catch (err) {
    console.error('Upgrade self-test error:', err);
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Repeated upgrade self-test failed.',
    });
  }
});

// 0c-ter. External Company API Integration Hub (Admin Only)
app.get('/api/admin/integrations', rateLimit(60), requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const overview = await getExternalApiOverview();
    res.json(overview);
  } catch (err) {
    console.error('External API integrations overview error:', err);
    res.status(500).json({ error: 'Failed to load external API integrations.' });
  }
});

app.post('/api/admin/integrations', rateLimit(25), requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const created = await createExternalApiIntegration(
      (req.body ?? {}) as UpsertExternalApiInput,
      req.dbUser?.email || 'admin'
    );
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'external_api_created',
      target: `${created.companyName} (${created.slug})`,
      details: `Connected external API "${created.displayName}" (${created.authType}, ${created.environment})`,
    }).catch(() => undefined);
    res.json({ ok: true, integration: created });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to create external API integration.',
    });
  }
});

app.patch('/api/admin/integrations/:id', rateLimit(30), requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid integration ID.' });
    }
    const updated = await updateExternalApiIntegration(id, (req.body ?? {}) as UpsertExternalApiInput);
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'external_api_updated',
      target: `${updated.companyName} (#${updated.id})`,
      details: `Updated external API configuration (${updated.enabled ? 'enabled' : 'disabled'}, ${updated.authType})`,
    }).catch(() => undefined);
    res.json({ ok: true, integration: updated });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to update external API integration.',
    });
  }
});

app.delete('/api/admin/integrations/:id', rateLimit(20), requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid integration ID.' });
    }
    await deleteExternalApiIntegration(id);
    await recordAdminAuditLog({
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      action: 'external_api_deleted',
      target: `integration:${id}`,
      details: `Removed external company API integration #${id}`,
    }).catch(() => undefined);
    res.json({ ok: true });
  } catch (err) {
    res.status(404).json({
      error: err instanceof Error ? err.message : 'External API integration not found.',
    });
  }
});

app.post('/api/admin/integrations/:id/test', rateLimit(20), requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid integration ID.' });
    }
    const outcome = await executeExternalApiRequest({
      integrationId: id,
      action: 'health_test',
      triggeredByEmail: req.dbUser?.email || 'admin',
    });
    res.json(outcome);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'External API connection test failed.',
    });
  }
});

app.post('/api/admin/integrations/:id/execute', rateLimit(25), requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid integration ID.' });
    }
    const body = (req.body ?? {}) as { method?: string; path?: string; bodyText?: string };
    const outcome = await executeExternalApiRequest({
      integrationId: id,
      method: body.method,
      path: body.path,
      bodyText: body.bodyText,
      action: 'manual_request',
      triggeredByEmail: req.dbUser?.email || 'admin',
    });
    res.json(outcome);
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'External API request execution failed.',
    });
  }
});

// 0c-quater. Programmatic Social Media Studio Presets
app.get('/api/social-studio/presets', requireAuth, requireFeature('social_media_studio'), async (req: AuthRequest, res) => {
  try {
    const presets = await listSocialImagePresets(req.dbUser!.id);
    res.json({ presets });
  } catch (err) {
    console.error('Social studio presets list error:', err);
    res.status(500).json({ error: 'Failed to load saved social templates.' });
  }
});

app.post('/api/social-studio/presets', rateLimit(30), requireAuth, requireFeature('social_media_studio'), async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as { name?: string; config?: SocialImageDesignConfig };
    if (!body.config || typeof body.config !== 'object') {
      return res.status(400).json({ error: 'Design configuration is required.' });
    }
    const saved = await saveSocialImagePreset({
      userId: req.dbUser!.id,
      userEmail: req.dbUser!.email,
      name: String(body.name || ''),
      config: body.config,
    });
    res.json({ ok: true, preset: saved });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to save social preset.',
    });
  }
});

app.delete('/api/social-studio/presets/:id', rateLimit(30), requireAuth, requireFeature('social_media_studio'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid preset ID.' });
    }
    await deleteSocialImagePreset(req.dbUser!.id, id);
    res.json({ ok: true });
  } catch (err) {
    res.status(404).json({
      error: err instanceof Error ? err.message : 'Preset not found.',
    });
  }
});

// 0d. Business Management, Team Performance, Support Tickets, Agencies, Billing, CRM, Security & CMS
app.get('/api/admin/team-performance', requireAuth, requireSupportOrAdmin, async (req: AuthRequest, res) => {
  try {
    const rawWindow = String(req.query.window || '30d');
    const window: '7d' | '30d' | 'all' =
      rawWindow === '7d' || rawWindow === 'all' ? rawWindow : '30d';
    const metrics = await getTeamPerformanceMetrics(window);
    res.json(metrics);
  } catch (err) {
    console.error('Team performance metrics error:', err);
    res.status(500).json({ error: 'Failed to compute team performance metrics.' });
  }
});

let broadcastSupportTicketEvent:
  | ((eventType: 'support:ticket_created' | 'support:ticket_updated' | 'support:message', ticket: import('./src/types/management.ts').SupportTicketDto) => void)
  | null = null;

app.get(
  '/api/staff/tickets',
  requireAuth,
  requireAnyRbacPermission(['view_support_inbox', 'manage_support_tickets']),
  async (_req: AuthRequest, res) => {
    try {
      const payload = await listAllSupportTicketsForStaff();
      res.json(payload);
    } catch (err) {
      console.error('Staff tickets GET error:', err);
      res.status(500).json({ error: 'Failed to load support ticket queue.' });
    }
  }
);

app.post(
  '/api/staff/tickets/:id/reply',
  requireAuth,
  requireAnyRbacPermission(['view_support_inbox', 'manage_support_tickets']),
  async (req: AuthRequest, res) => {
    try {
      const ticketId = Number(req.params.id);
      const { message, isInternalNote = false } = (req.body ?? {}) as {
        message?: string;
        isInternalNote?: boolean;
      };
      if (!Number.isFinite(ticketId) || ticketId <= 0 || !String(message || '').trim()) {
        return res.status(400).json({ error: 'Valid ticket ID and reply message are required.' });
      }
      const updated = await addSupportTicketMessage({
        ticketId,
        authorUserId: req.dbUser!.id,
        authorEmail: req.dbUser!.email,
        authorRole: req.dbUser!.role,
        isStaff: true,
        isInternalNote: Boolean(isInternalNote),
        message: String(message),
      });
      if (!updated) return res.status(404).json({ error: 'Support ticket not found.' });
      broadcastSupportTicketEvent?.('support:message', updated);
      res.json({ ticket: updated });
    } catch (err) {
      console.error('Staff ticket reply error:', err);
      res.status(500).json({ error: 'Failed to post support reply.' });
    }
  }
);

app.patch(
  '/api/staff/tickets/:id',
  requireAuth,
  requireAnyRbacPermission(['manage_support_tickets', 'view_support_inbox']),
  async (req: AuthRequest, res) => {
    try {
      const ticketId = Number(req.params.id);
      const { status, priority, departmentSlug, assignedAgentUserId } = (req.body ?? {}) as {
        status?: TicketStatus;
        priority?: TicketPriority;
        departmentSlug?: string;
        assignedAgentUserId?: number | null;
      };
      if (!Number.isFinite(ticketId) || ticketId <= 0) {
        return res.status(400).json({ error: 'Valid ticket ID is required.' });
      }
      const validStatuses: TicketStatus[] = ['open', 'in_progress', 'waiting_user', 'resolved', 'closed'];
      const validPriorities: TicketPriority[] = ['low', 'normal', 'high', 'urgent'];
      const updated = await updateSupportTicketMeta({
        ticketId,
        status: status && validStatuses.includes(status) ? status : undefined,
        priority: priority && validPriorities.includes(priority) ? priority : undefined,
        departmentSlug: typeof departmentSlug === 'string' && departmentSlug.trim() ? departmentSlug.trim() : undefined,
        assignedAgentUserId,
        actorUserId: req.dbUser?.id,
        actorEmail: req.dbUser?.email || 'staff',
      });
      if (!updated) return res.status(404).json({ error: 'Support ticket not found.' });
      broadcastSupportTicketEvent?.('support:ticket_updated', updated);
      res.json({ ticket: updated });
    } catch (err) {
      console.error('Staff ticket update error:', err);
      res.status(500).json({ error: 'Failed to update support ticket.' });
    }
  }
);

// Member-facing Help, Tickets, Invoices, Announcements, Feedback & Legal CMS
app.get('/api/member/tickets', requireAuth, async (req: AuthRequest, res) => {
  try {
    const tickets = await listSupportTicketsForMember(req.dbUser!.id);
    res.json({ tickets });
  } catch (err) {
    console.error('Member tickets GET error:', err);
    res.status(500).json({ error: 'Failed to load your support tickets.' });
  }
});

app.post('/api/member/tickets', requireAuth, rateLimit(20), async (req: AuthRequest, res) => {
  try {
    const {
      subject,
      category = 'general',
      priority = 'normal',
      message,
      requestedDepartmentSlug,
      sourceChannel = 'portal',
    } = (req.body ?? {}) as {
      subject?: string;
      category?: TicketCategory;
      priority?: TicketPriority;
      message?: string;
      requestedDepartmentSlug?: string;
      sourceChannel?: 'portal' | 'crm' | 'chat';
    };
    if (!String(subject || '').trim() || !String(message || '').trim()) {
      return res.status(400).json({ error: 'Subject and description message are required.' });
    }
    const validCats: TicketCategory[] = [
      'billing',
      'account',
      'bug',
      'feature',
      'university_partnership',
      'compliance_security',
      'general',
    ];
    const validPrios: TicketPriority[] = ['low', 'normal', 'high', 'urgent'];
    const ticket = await createSupportTicketRecord({
      userId: req.dbUser!.id,
      userEmail: req.dbUser!.email,
      requesterName: req.dbUser!.displayName || req.dbUser!.email.split('@')[0],
      subject: String(subject),
      category: validCats.includes(category) ? category : 'general',
      priority: validPrios.includes(priority) ? priority : 'normal',
      message: String(message),
      requestedDepartmentSlug: typeof requestedDepartmentSlug === 'string' ? requestedDepartmentSlug.trim() : undefined,
      sourceChannel,
    });
    broadcastSupportTicketEvent?.('support:ticket_created', ticket);
    res.status(201).json({ ticket });
  } catch (err) {
    console.error('Member ticket POST error:', err);
    res.status(500).json({ error: 'Failed to submit support ticket.' });
  }
});

app.post('/api/member/tickets/:id/reply', requireAuth, rateLimit(30), async (req: AuthRequest, res) => {
  try {
    const ticketId = Number(req.params.id);
    const { message } = (req.body ?? {}) as { message?: string };
    if (!Number.isFinite(ticketId) || ticketId <= 0 || !String(message || '').trim()) {
      return res.status(400).json({ error: 'Valid ticket ID and message are required.' });
    }
    const updated = await addSupportTicketMessage({
      ticketId,
      authorUserId: req.dbUser!.id,
      authorEmail: req.dbUser!.email,
      authorRole: 'member',
      isStaff: false,
      isInternalNote: false,
      message: String(message),
    });
    if (!updated) return res.status(404).json({ error: 'Ticket not found.' });
    broadcastSupportTicketEvent?.('support:message', updated);
    res.json({ ticket: updated });
  } catch (err) {
    console.error('Member ticket reply error:', err);
    res.status(500).json({ error: 'Failed to reply to ticket.' });
  }
});

app.get('/api/member/invoices', requireAuth, async (req: AuthRequest, res) => {
  try {
    const invoices = await listMemberInvoices(req.dbUser!.id);
    res.json({ invoices });
  } catch (err) {
    console.error('Member invoices error:', err);
    res.status(500).json({ error: 'Failed to load billing invoices.' });
  }
});

app.get('/api/member/announcements', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureManagementSeeded();
    const all = await listAnnouncements();
    const pkg = req.dbUser!.packageSlug;
    const role = req.dbUser!.role;
    const visible = all.filter((a) => {
      if (!a.isActive) return false;
      if (a.targetAudience === 'all') return true;
      if (a.targetAudience === 'staff') return role === 'admin' || role === 'support' || role === 'apptester';
      return a.targetAudience === pkg;
    });
    res.json({ announcements: visible });
  } catch (err) {
    console.error('Member announcements error:', err);
    res.status(500).json({ error: 'Failed to load announcements.' });
  }
});

app.get('/api/member/feedback', requireAuth, async (req: AuthRequest, res) => {
  try {
    const items = await listFeedbackBoard(req.dbUser!.id);
    res.json({ items });
  } catch (err) {
    console.error('Member feedback GET error:', err);
    res.status(500).json({ error: 'Failed to load feedback board.' });
  }
});

app.post('/api/member/feedback', requireAuth, rateLimit(20), async (req: AuthRequest, res) => {
  try {
    const { kind = 'feature', title, description, severity = 'medium', environmentInfo = '' } = (req.body ?? {}) as {
      kind?: 'bug' | 'feature';
      title?: string;
      description?: string;
      severity?: FeedbackItemDto['severity'];
      environmentInfo?: string;
    };
    if (!String(title || '').trim() || !String(description || '').trim()) {
      return res.status(400).json({ error: 'Title and description are required.' });
    }
    const item = await createFeedbackItemRecord({
      userId: req.dbUser!.id,
      authorEmail: req.dbUser!.email,
      authorRole: req.dbUser!.role,
      kind: kind === 'bug' ? 'bug' : 'feature',
      title: String(title),
      description: String(description),
      severity: ['low', 'medium', 'high', 'critical'].includes(severity) ? severity : 'medium',
      environmentInfo: String(environmentInfo || ''),
    });
    res.status(201).json({ item });
  } catch (err) {
    console.error('Member feedback POST error:', err);
    res.status(500).json({ error: 'Failed to submit feedback item.' });
  }
});

app.post('/api/member/feedback/:id/vote', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid feedback ID.' });
    }
    const result = await toggleFeedbackUpvote(id, req.dbUser!.id);
    res.json(result);
  } catch (err) {
    console.error('Member feedback vote error:', err);
    res.status(500).json({ error: 'Failed to toggle vote.' });
  }
});

app.get('/api/member/cms', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const documents = await listCmsDocuments();
    res.json({ documents });
  } catch (err) {
    console.error('CMS GET error:', err);
    res.status(500).json({ error: 'Failed to load legal & FAQ documents.' });
  }
});

// Admin-Only: Marketing Agencies & Rev-Share Hub
app.get('/api/admin/agencies', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const payload = await listMarketingAgenciesWithStats();
    res.json(payload);
  } catch (err) {
    console.error('Admin agencies GET error:', err);
    res.status(500).json({ error: 'Failed to load marketing agencies.' });
  }
});

app.post('/api/admin/agencies', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as {
      name?: string;
      contactName?: string;
      contactEmail?: string;
      offerType?: AgencyOfferType;
      commissionPct?: number;
      baseRetainerUsd?: number;
      tailMonths?: number;
      referralCode?: string;
      couponCode?: string;
      payoutMethod?: 'usdc' | 'bank' | 'wise';
      payoutAddress?: string;
      notes?: string;
    };
    if (!String(body.name || '').trim()) {
      return res.status(400).json({ error: 'Agency name is required.' });
    }
    const created = await createMarketingAgencyRecord({
      name: String(body.name),
      contactName: String(body.contactName || ''),
      contactEmail: String(body.contactEmail || ''),
      offerType: body.offerType || 'offer_b_net',
      commissionPct: Number(body.commissionPct ?? 35),
      baseRetainerUsd: Number(body.baseRetainerUsd ?? 0),
      tailMonths: Number(body.tailMonths ?? 24),
      referralCode: body.referralCode,
      couponCode: body.couponCode,
      payoutMethod: body.payoutMethod || 'usdc',
      payoutAddress: String(body.payoutAddress || ''),
      notes: body.notes,
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
    });
    res.status(201).json({ agency: created });
  } catch (err) {
    console.error('Admin agency POST error:', err);
    res.status(500).json({ error: 'Failed to create marketing agency (referral code must be unique).' });
  }
});

app.patch('/api/admin/agencies/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid agency ID.' });
    }
    const updated = await updateMarketingAgencyRecord(id, req.body ?? {}, {
      userId: req.dbUser?.id,
      email: req.dbUser?.email || 'admin',
    });
    if (!updated) return res.status(404).json({ error: 'Agency not found.' });
    res.json({ agency: updated });
  } catch (err) {
    console.error('Admin agency PATCH error:', err);
    res.status(500).json({ error: 'Failed to update marketing agency.' });
  }
});

app.post('/api/admin/agencies/:id/payouts', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const agencyId = Number(req.params.id);
    const { periodMonth, grossSalesOverride, refundsOverride, infraFeePct } = (req.body ?? {}) as {
      periodMonth?: string;
      grossSalesOverride?: number;
      refundsOverride?: number;
      infraFeePct?: number;
    };
    if (!Number.isFinite(agencyId) || agencyId <= 0) {
      return res.status(400).json({ error: 'Invalid agency ID.' });
    }
    const created = await generateAgencyMonthlyPayout({
      agencyId,
      periodMonth: String(periodMonth || new Date().toISOString().slice(0, 7)),
      grossSalesOverride,
      refundsOverride,
      infraFeePct,
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
    });
    if (!created) return res.status(404).json({ error: 'Agency not found.' });
    res.status(201).json({ payout: created });
  } catch (err) {
    console.error('Admin agency payout POST error:', err);
    res.status(500).json({ error: 'Failed to generate agency payout statement.' });
  }
});

app.patch('/api/admin/agency-payouts/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const payoutId = Number(req.params.id);
    const { status, txReference } = (req.body ?? {}) as {
      status?: 'pending' | 'approved' | 'paid';
      txReference?: string;
    };
    if (!Number.isFinite(payoutId) || payoutId <= 0 || !status || !['pending', 'approved', 'paid'].includes(status)) {
      return res.status(400).json({ error: 'Valid payout ID and status required.' });
    }
    const updated = await updateAgencyPayoutStatus({
      payoutId,
      status,
      txReference,
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
    });
    if (!updated) return res.status(404).json({ error: 'Payout record not found.' });
    res.json({ payout: updated });
  } catch (err) {
    console.error('Admin agency payout PATCH error:', err);
    res.status(500).json({ error: 'Failed to update payout status.' });
  }
});

app.post('/api/admin/agencies/:id/review', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const agencyId = Number(req.params.id);
    if (!Number.isFinite(agencyId) || agencyId <= 0) {
      return res.status(400).json({ error: 'Invalid agency ID.' });
    }
    const body = (req.body ?? {}) as {
      decision?: AgencyApprovalStatus;
      fixedCommissionPct?: number;
      wholesaleDiscountPct?: number;
      baseRetainerUsd?: number;
      tailMonths?: number;
      licenseKeyQuota?: number;
      offerType?: AgencyOfferType;
      partnershipMode?: AgencyPartnershipMode;
      allowedModes?: AgencyPartnershipMode[];
      whiteLabelEnabled?: boolean;
      adminDecisionNote?: string;
    };
    const updated = await adminReviewAgencyApplication({
      agencyId,
      decision: body.decision || 'approved',
      fixedCommissionPct: body.fixedCommissionPct,
      wholesaleDiscountPct: body.wholesaleDiscountPct,
      baseRetainerUsd: body.baseRetainerUsd,
      tailMonths: body.tailMonths,
      licenseKeyQuota: body.licenseKeyQuota,
      offerType: body.offerType,
      partnershipMode: body.partnershipMode,
      allowedModes: body.allowedModes,
      whiteLabelEnabled: body.whiteLabelEnabled,
      adminDecisionNote: body.adminDecisionNote,
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
    });
    if (!updated) return res.status(404).json({ error: 'Agency not found.' });
    res.json({ ok: true, agency: updated });
  } catch (err) {
    console.error('Admin agency review error:', err);
    res.status(500).json({ error: 'Failed to review and update agency terms.' });
  }
});

app.post(
  '/api/admin/agencies/:id/set-password',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const agencyId = Number(req.params.id);
      const { password } = (req.body ?? {}) as { password?: string };
      if (!Number.isFinite(agencyId) || agencyId <= 0) {
        return res.status(400).json({ error: 'Invalid agency ID.' });
      }
      const result = await adminSetAgencyPortalPassword({
        agencyId,
        password: String(password || ''),
        actorUserId: req.dbUser?.id,
        actorEmail: req.dbUser?.email || 'admin',
      });
      if (!result.ok) {
        return res.status(result.statusCode || 400).json({ error: result.error });
      }
      res.json({ ok: true });
    } catch (err) {
      console.error('Admin agency set-password error:', err);
      res.status(500).json({ error: 'Failed to set agency portal password.' });
    }
  }
);

app.patch(
  '/api/admin/agency-payout-requests/:id',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const requestId = Number(req.params.id);
      const { status, txReference, adminNote } = (req.body ?? {}) as {
        status?: 'approved' | 'paid' | 'rejected';
        txReference?: string;
        adminNote?: string;
      };
      if (
        !Number.isFinite(requestId) ||
        requestId <= 0 ||
        !status ||
        !['approved', 'paid', 'rejected'].includes(status)
      ) {
        return res.status(400).json({ error: 'Valid payout request ID and status required.' });
      }
      const updated = await adminProcessAgencyPayoutRequest({
        requestId,
        status,
        txReference,
        adminNote,
        actorUserId: req.dbUser?.id,
        actorEmail: req.dbUser?.email || 'admin',
      });
      if (!updated) return res.status(404).json({ error: 'Payout request not found.' });
      res.json({ ok: true, payoutRequest: updated });
    } catch (err) {
      console.error('Admin agency payout request PATCH error:', err);
      res.status(500).json({ error: 'Failed to update payout request status.' });
    }
  }
);

// Admin-Only: Billing Ledger, Refunds & Comp Days
app.get('/api/admin/billing', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const summary = await getBillingLedgerSummary(statusFilter);
    res.json(summary);
  } catch (err) {
    console.error('Admin billing GET error:', err);
    res.status(500).json({ error: 'Failed to load billing ledger.' });
  }
});

app.post('/api/admin/billing/:id/action', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const paymentId = Number(req.params.id);
    const { action, reason, downgradeToFree = true } = (req.body ?? {}) as {
      action?: 'refund' | 'approve' | 'reject' | 'void';
      reason?: string;
      downgradeToFree?: boolean;
    };
    if (
      !Number.isFinite(paymentId) ||
      paymentId <= 0 ||
      !action ||
      !['refund', 'approve', 'reject', 'void'].includes(action)
    ) {
      return res.status(400).json({ error: 'Valid payment ID and action required.' });
    }
    const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const updated = await updateBillingPaymentStatus({
      paymentId,
      action,
      reason,
      downgradeToFree,
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      appOrigin: origin,
    });
    if (!updated) return res.status(404).json({ error: 'Payment record not found.' });
    invalidateUserByIdCache();
    invalidateAccessControlCaches();
    res.json({ payment: updated });
  } catch (err) {
    console.error('Admin billing action error:', err);
    res.status(500).json({ error: 'Failed to update payment status.' });
  }
});

app.get('/api/admin/billing/prelogin-orders', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const orders = await listPreloginCheckoutOrders(statusFilter);
    res.json({ orders });
  } catch (err) {
    console.error('Admin prelogin orders GET error:', err);
    res.status(500).json({ error: 'Failed to load pre-login package orders.' });
  }
});

app.post('/api/admin/billing/prelogin-orders/:id/review', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const orderId = Number(req.params.id);
    const { action, reason } = (req.body ?? {}) as { action?: 'approve' | 'reject'; reason?: string };
    if (!Number.isFinite(orderId) || orderId <= 0 || !action || !['approve', 'reject'].includes(action)) {
      return res.status(400).json({ error: 'Valid order ID and action (approve or reject) required.' });
    }
    const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const order = await reviewPreloginCheckoutOrder({
      orderId,
      action,
      reason,
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
      appOrigin: origin,
    });
    if (!order) return res.status(404).json({ error: 'Pre-login order not found.' });
    if (order.claimedByUserId) {
      invalidateUserByIdCache(order.claimedByUserId);
      invalidateAccessControlCaches(order.claimedByUserId);
    }
    res.json({ order });
  } catch (err) {
    console.error('Admin prelogin order review error:', err);
    res.status(500).json({ error: 'Failed to review pre-login package order.' });
  }
});

app.post('/api/admin/billing/:id/authorize', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const paymentId = Number(req.params.id);
    if (!Number.isFinite(paymentId) || paymentId <= 0) {
      return res.status(400).json({ error: 'Valid payment ID required.' });
    }
    const body = (req.body ?? {}) as {
      signatoryId?: number;
      authorizedByName?: string;
      authorizedByTitle?: string;
      authorizedByDepartment?: string;
      authorizedByEmail?: string;
      authorizedByEmployeeCode?: string;
      authorizedSignatureDataUrl?: string;
    };
    const updated = await assignBillingInvoiceSignatory({
      paymentId,
      signatoryId: body.signatoryId ? Number(body.signatoryId) : undefined,
      authorizedByName: body.authorizedByName,
      authorizedByTitle: body.authorizedByTitle,
      authorizedByDepartment: body.authorizedByDepartment,
      authorizedByEmail: body.authorizedByEmail,
      authorizedByEmployeeCode: body.authorizedByEmployeeCode,
      authorizedSignatureDataUrl: body.authorizedSignatureDataUrl,
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
    });
    if (!updated) return res.status(404).json({ error: 'Payment record not found.' });
    res.json({ invoice: updated });
  } catch (err) {
    console.error('Billing invoice authorize error:', err);
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to assign invoice authorizer.' });
  }
});

app.post('/api/admin/billing/comp-grant', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { userId, packageSlug = 'pro', days = 30, reason } = (req.body ?? {}) as {
      userId?: number;
      packageSlug?: 'pro' | 'vip';
      days?: number;
      reason?: string;
    };
    const uid = Number(userId);
    if (!Number.isFinite(uid) || uid <= 0 || (packageSlug !== 'pro' && packageSlug !== 'vip')) {
      return res.status(400).json({ error: 'Valid userId and target tier (pro/vip) required.' });
    }
    const result = await grantMemberCompExtension({
      userId: uid,
      packageSlug,
      days: Number(days) || 30,
      reason,
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
    });
    if (!result) return res.status(404).json({ error: 'Member not found.' });
    invalidateUserByIdCache(uid);
    invalidateAccessControlCaches(uid);
    res.status(201).json(result);
  } catch (err) {
    console.error('Admin comp grant error:', err);
    res.status(500).json({ error: 'Failed to grant complimentary access.' });
  }
});

// Admin-Only: Announcements, Changelog & Feedback Triage
app.get('/api/admin/announcements', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    await ensureManagementSeeded();
    const [items, feedback] = await Promise.all([listAnnouncements(), listFeedbackBoard()]);
    res.json({ announcements: items, feedback });
  } catch (err) {
    console.error('Admin announcements GET error:', err);
    res.status(500).json({ error: 'Failed to load announcements and feedback.' });
  }
});

app.post('/api/admin/announcements', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as {
      title?: string;
      message?: string;
      type?: AnnouncementDto['type'];
      severity?: AnnouncementDto['severity'];
      targetAudience?: AnnouncementDto['targetAudience'];
      versionTag?: string;
      dismissible?: boolean;
    };
    if (!String(body.title || '').trim() || !String(body.message || '').trim()) {
      return res.status(400).json({ error: 'Title and message are required.' });
    }
    const created = await createAnnouncementRecord({
      title: String(body.title),
      message: String(body.message),
      type: body.type || 'banner',
      severity: body.severity || 'info',
      targetAudience: body.targetAudience || 'all',
      versionTag: body.versionTag,
      dismissible: body.dismissible,
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
    });
    res.status(201).json({ announcement: created });
  } catch (err) {
    console.error('Admin announcement POST error:', err);
    res.status(500).json({ error: 'Failed to create announcement.' });
  }
});

app.patch('/api/admin/announcements/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid announcement ID.' });
    }
    const updated = await updateAnnouncementRecord(id, req.body ?? {}, {
      userId: req.dbUser?.id,
      email: req.dbUser?.email || 'admin',
    });
    if (!updated) return res.status(404).json({ error: 'Announcement not found.' });
    res.json({ announcement: updated });
  } catch (err) {
    console.error('Admin announcement PATCH error:', err);
    res.status(500).json({ error: 'Failed to update announcement.' });
  }
});

app.delete('/api/admin/announcements/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid announcement ID.' });
    }
    const ok = await deleteAnnouncementRecord(id, {
      userId: req.dbUser?.id,
      email: req.dbUser?.email || 'admin',
    });
    if (!ok) return res.status(404).json({ error: 'Announcement not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('Admin announcement DELETE error:', err);
    res.status(500).json({ error: 'Failed to delete announcement.' });
  }
});

app.patch('/api/admin/feedback/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { status, adminResponse } = (req.body ?? {}) as {
      status?: FeedbackItemDto['status'];
      adminResponse?: string;
    };
    const validStatuses: FeedbackItemDto['status'][] = [
      'reported',
      'under_review',
      'planned',
      'in_progress',
      'shipped',
      'declined',
    ];
    if (!Number.isFinite(id) || id <= 0 || !status || !validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Valid feedback ID and status required.' });
    }
    const updated = await updateFeedbackAdminStatus({
      feedbackId: id,
      status,
      adminResponse,
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
    });
    if (!updated) return res.status(404).json({ error: 'Feedback item not found.' });
    res.json({ item: updated });
  } catch (err) {
    console.error('Admin feedback PATCH error:', err);
    res.status(500).json({ error: 'Failed to triage feedback item.' });
  }
});

// Admin-Only: Member CRM & Retention
app.get('/api/admin/crm', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const overview = await getCrmOverview();
    res.json(overview);
  } catch (err) {
    console.error('Admin CRM GET error:', err);
    res.status(500).json({ error: 'Failed to load member CRM overview.' });
  }
});

app.put('/api/admin/crm/:userId', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const userId = Number(req.params.userId);
    if (!Number.isFinite(userId) || userId <= 0) {
      return res.status(400).json({ error: 'Valid userId is required.' });
    }
    const { tags, adminNotes, leadSource, agencyId } = (req.body ?? {}) as {
      tags?: string[];
      adminNotes?: string;
      leadSource?: string;
      agencyId?: number | null;
    };
    const updated = await updateMemberCrmRecord({
      userId,
      tags,
      adminNotes,
      leadSource,
      agencyId,
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
    });
    if (!updated) return res.status(404).json({ error: 'Member not found.' });
    res.json({ crm: updated });
  } catch (err) {
    console.error('Admin CRM PUT error:', err);
    res.status(500).json({ error: 'Failed to update member CRM metadata.' });
  }
});

// Admin-Only: Security Sessions, Role Permissions Matrix & Legal/FAQ CMS
app.get('/api/admin/security', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const [sessions, roleMatrix, cmsDocs] = await Promise.all([
      listUserSessionsForAdmin(),
      listRolePermissionsMatrix(),
      listCmsDocuments(),
    ]);
    res.json({ sessions, roleMatrix, cmsDocs });
  } catch (err) {
    console.error('Admin security GET error:', err);
    res.status(500).json({ error: 'Failed to load security & CMS settings.' });
  }
});

app.post('/api/admin/sessions/:id/revoke', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid session ID.' });
    }
    const updated = await revokeUserSessionById(id, {
      userId: req.dbUser?.id,
      email: req.dbUser?.email || 'admin',
    });
    if (!updated) return res.status(404).json({ error: 'Session not found.' });
    res.json({ session: updated });
  } catch (err) {
    console.error('Admin session revoke error:', err);
    res.status(500).json({ error: 'Failed to revoke user session.' });
  }
});

app.put('/api/admin/role-permissions/:role', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const role = String(req.params.role || '');
    const updated = await updateRolePermissionsRow(role, req.body ?? {}, {
      userId: req.dbUser?.id,
      email: req.dbUser?.email || 'admin',
    });
    if (!updated) return res.status(400).json({ error: 'Role cannot be modified or was not found.' });
    res.json({ rolePermission: updated });
  } catch (err) {
    console.error('Admin role permissions PUT error:', err);
    res.status(500).json({ error: 'Failed to update role permissions.' });
  }
});

app.put('/api/admin/cms/:slug', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const slug = String(req.params.slug || '') as CmsDocumentDto['slug'];
    if (!['terms', 'privacy', 'disclaimer', 'faq', 'brand'].includes(slug)) {
      return res.status(400).json({ error: 'Invalid CMS document slug.' });
    }
    const { title, content, version = '1.0', requireReaccept = false } = (req.body ?? {}) as {
      title?: string;
      content?: string;
      version?: string;
      requireReaccept?: boolean;
    };
    if (!String(title || '').trim() || !String(content || '').trim()) {
      return res.status(400).json({ error: 'Document title and content are required.' });
    }
    const updated = await updateCmsDocumentRecord({
      slug,
      title: String(title),
      content: String(content),
      version: String(version),
      requireReaccept: Boolean(requireReaccept),
      actorUserId: req.dbUser?.id,
      actorEmail: req.dbUser?.email || 'admin',
    });
    if (!updated) return res.status(404).json({ error: 'CMS document not found.' });
    res.json({ document: updated });
  } catch (err) {
    console.error('Admin CMS PUT error:', err);
    res.status(500).json({ error: 'Failed to update CMS document.' });
  }
});

// ============================================================================
// EMPLOYEE RBAC & ACCESS MANAGEMENT
// ============================================================================

app.get(
  '/api/rbac/overview',
  requireAuth,
  requireAnyRbacPermission(['manage_rbac', 'manage_employee_access']),
  async (_req: AuthRequest, res) => {
    try {
      const data = await listEmployeeAccessDirectory();
      res.json(data);
    } catch (err) {
      console.error('RBAC overview GET error:', err);
      res.status(500).json({ error: 'Failed to load RBAC directory.' });
    }
  }
);

app.post(
  '/api/rbac/roles',
  requireAuth,
  requireRbacPermission('manage_rbac'),
  async (req: AuthRequest, res) => {
    try {
      const role = await createRbacRole({
        ...(req.body ?? {}),
        actorUserId: req.dbUser?.id,
        actorEmail: req.dbUser?.email || 'admin',
      });
      res.status(201).json({ role });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create role.' });
    }
  }
);

app.put(
  '/api/rbac/roles/:slug',
  requireAuth,
  requireRbacPermission('manage_rbac'),
  async (req: AuthRequest, res) => {
    try {
      const updated = await updateRbacRole({
        slug: String(req.params.slug || ''),
        ...(req.body ?? {}),
        actorUserId: req.dbUser?.id,
        actorEmail: req.dbUser?.email || 'admin',
      });
      if (!updated) return res.status(404).json({ error: 'Role not found.' });
      res.json({ role: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update role.' });
    }
  }
);

app.delete(
  '/api/rbac/roles/:slug',
  requireAuth,
  requireRbacPermission('manage_rbac'),
  async (req: AuthRequest, res) => {
    try {
      const result = await deleteRbacRole({
        slug: String(req.params.slug || ''),
        actorUserId: req.dbUser?.id,
        actorEmail: req.dbUser?.email || 'admin',
      });
      if (!result.ok) return res.status(400).json({ error: result.error });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete role.' });
    }
  }
);

app.put(
  '/api/rbac/employees/:userId',
  requireAuth,
  requireRbacPermission('manage_employee_access'),
  async (req: AuthRequest, res) => {
    try {
      const targetUserId = Number(req.params.userId);
      if (!Number.isFinite(targetUserId) || targetUserId <= 0) {
        return res.status(400).json({ error: 'Valid user ID is required.' });
      }
      const result = await updateEmployeeAccessAndRoles({
        targetUserId,
        ...(req.body ?? {}),
        actorUserId: req.dbUser?.id,
        actorEmail: req.dbUser?.email || 'admin',
      });
      if (!result.ok) return res.status(400).json({ error: result.error });
      invalidateUserByIdCache(targetUserId);
      invalidateAccessControlCaches(targetUserId);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update employee access.' });
    }
  }
);

// ============================================================================
// PLATFORM KILL-SWITCH, HIGH SECURITY, RBAC DEPARTMENTS & SENIOR APPROVALS
// ============================================================================

app.get('/api/governance/overview', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser) return res.status(401).json({ error: 'Authentication required.' });
    const authority = await getUserGovernanceAuthority(req.dbUser);
    const isStaff = req.dbUser.role === 'admin' || req.dbUser.role === 'support';
    if (!isStaff && !authority.canApprove && authority.effectiveHierarchyLevel < 25) {
      return res.status(403).json({ error: 'Staff or governance access is required.' });
    }
    const data = await getGovernanceOverview(req.dbUser);
    res.json(data);
  } catch (err) {
    console.error('Governance overview error:', err);
    res.status(500).json({ error: 'Failed to load governance & security overview.' });
  }
});

app.put('/api/governance/controls', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser) return res.status(401).json({ error: 'Authentication required.' });
    const authority = await getUserGovernanceAuthority(req.dbUser);
    const body = (req.body ?? {}) as Record<string, unknown>;
    const reason = typeof body.reason === 'string' ? body.reason.trim() : '';

    if (authority.canToggleEmergency) {
      const updated = await applyGovernanceControls(
        {
          ...(typeof body.siteClosed === 'boolean' ? { siteClosed: body.siteClosed } : {}),
          ...(typeof body.siteClosedTitle === 'string'
            ? { siteClosedTitle: body.siteClosedTitle }
            : {}),
          ...(typeof body.siteClosedMessage === 'string'
            ? { siteClosedMessage: body.siteClosedMessage }
            : {}),
          ...(typeof body.siteClosedEta === 'string' ? { siteClosedEta: body.siteClosedEta } : {}),
          ...(typeof body.signalsKillSwitch === 'boolean'
            ? { signalsKillSwitch: body.signalsKillSwitch }
            : {}),
          ...(typeof body.signalsPausedReason === 'string'
            ? { signalsPausedReason: body.signalsPausedReason }
            : {}),
          ...(typeof body.highSecurityMode === 'boolean'
            ? { highSecurityMode: body.highSecurityMode }
            : {}),
          ...(typeof body.requireSeniorApprovalForChanges === 'boolean'
            ? { requireSeniorApprovalForChanges: body.requireSeniorApprovalForChanges }
            : {}),
          ...(typeof body.minApprovalHierarchyLevel === 'number'
            ? { minApprovalHierarchyLevel: body.minApprovalHierarchyLevel }
            : {}),
          ...(typeof body.requiredApproverCount === 'number'
            ? { requiredApproverCount: body.requiredApproverCount }
            : {}),
          ...(typeof body.maintenanceMode === 'boolean'
            ? { maintenanceMode: body.maintenanceMode }
            : {}),
        },
        { userId: req.dbUser.id, email: req.dbUser.email, reason }
      );
      return res.json({ ok: true, controls: updated, pendingApproval: false });
    }

    // Non-emergency staff must submit a senior approval request instead of direct mutation
    if (req.dbUser.role !== 'support' && authority.effectiveHierarchyLevel < 25) {
      return res.status(403).json({ error: 'You are not authorized to modify or request platform controls.' });
    }
    const request = await createApprovalRequest({
      requester: req.dbUser,
      category:
        typeof body.highSecurityMode === 'boolean'
          ? 'security_mode'
          : typeof body.signalsKillSwitch === 'boolean'
            ? 'signals_control'
            : 'kill_switch',
      actionType: 'platform.update_controls',
      targetKey: 'platform_controls',
      title: String(body.title || 'Update platform emergency / security controls').slice(0, 140),
      reason: reason || 'Submitted via Governance Controls.',
      proposedPayload: body,
    });
    res.status(202).json({ ok: true, pendingApproval: true, request });
  } catch (err) {
    console.error('Governance controls update error:', err);
    res.status(500).json({ error: 'Failed to update governance controls.' });
  }
});

app.get('/api/governance/departments', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const departments = await listRbacDepartments();
    res.json({ departments });
  } catch (err) {
    console.error('List RBAC departments error:', err);
    res.status(500).json({ error: 'Failed to list departments.' });
  }
});

app.post(
  '/api/governance/departments',
  requireAuth,
  requireAnyRbacPermission(['manage_departments', 'manage_rbac']),
  async (req: AuthRequest, res) => {
    try {
      if (!req.dbUser) return res.status(401).json({ error: 'Authentication required.' });
      const authority = await getUserGovernanceAuthority(req.dbUser);
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (!authority.isRootAdmin && authority.mustRequestApprovalForFeatures) {
        const request = await createApprovalRequest({
          requester: req.dbUser,
          category: 'department_change',
          actionType: 'department.upsert',
          targetKey: String(body.slug || body.name || 'new_dept'),
          title: `Create department "${String(body.name || 'New Department')}"`,
          reason: String(body.reason || 'Requested under High Security / Senior Approval policy.'),
          proposedPayload: body,
        });
        return res.status(202).json({ ok: true, pendingApproval: true, request });
      }
      const result = await upsertRbacDepartment({
        name: String(body.name || ''),
        slug: body.slug ? String(body.slug) : undefined,
        code: body.code ? String(body.code) : undefined,
        description: body.description ? String(body.description) : undefined,
        parentDepartmentId:
          body.parentDepartmentId === undefined
            ? undefined
            : body.parentDepartmentId === null || body.parentDepartmentId === ''
              ? null
              : Number.isFinite(Number(body.parentDepartmentId))
                ? Number(body.parentDepartmentId)
                : null,
        headUserId:
          body.headUserId === undefined
            ? undefined
            : body.headUserId === null || body.headUserId === ''
              ? null
              : Number.isFinite(Number(body.headUserId))
                ? Number(body.headUserId)
                : null,
        color: body.color ? String(body.color) : undefined,
        minApprovalLevel:
          body.minApprovalLevel !== undefined && Number.isFinite(Number(body.minApprovalLevel))
            ? Number(body.minApprovalLevel)
            : undefined,
        requiresSeniorApproval:
          typeof body.requiresSeniorApproval === 'boolean'
            ? body.requiresSeniorApproval
            : undefined,
        sortOrder:
          body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
            ? Number(body.sortOrder)
            : undefined,
        actorUserId: req.dbUser.id,
        actorEmail: req.dbUser.email,
      });
      if (!result.ok) return res.status(400).json({ error: result.error });
      res.status(201).json({ ok: true, department: result.department });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to create department.',
      });
    }
  }
);

app.put(
  '/api/governance/departments/:id',
  requireAuth,
  requireAnyRbacPermission(['manage_departments', 'manage_rbac']),
  async (req: AuthRequest, res) => {
    try {
      if (!req.dbUser) return res.status(401).json({ error: 'Authentication required.' });
      const deptId = Number(req.params.id);
      if (!Number.isFinite(deptId) || deptId <= 0) {
        return res.status(400).json({ error: 'Valid department ID is required.' });
      }
      const authority = await getUserGovernanceAuthority(req.dbUser);
      const body = (req.body ?? {}) as Record<string, unknown>;
      if (!authority.isRootAdmin && authority.mustRequestApprovalForFeatures) {
        const request = await createApprovalRequest({
          requester: req.dbUser,
          category: 'department_change',
          actionType: 'department.upsert',
          targetKey: String(deptId),
          title: `Update department "${String(body.name || deptId)}"`,
          reason: String(body.reason || 'Requested under High Security / Senior Approval policy.'),
          proposedPayload: { ...body, id: deptId },
        });
        return res.status(202).json({ ok: true, pendingApproval: true, request });
      }
      const result = await upsertRbacDepartment({
        id: deptId,
        name: String(body.name || ''),
        slug: body.slug ? String(body.slug) : undefined,
        code: body.code ? String(body.code) : undefined,
        description: body.description ? String(body.description) : undefined,
        parentDepartmentId:
          body.parentDepartmentId === undefined
            ? undefined
            : body.parentDepartmentId === null || body.parentDepartmentId === ''
              ? null
              : Number.isFinite(Number(body.parentDepartmentId))
                ? Number(body.parentDepartmentId)
                : null,
        headUserId:
          body.headUserId === undefined
            ? undefined
            : body.headUserId === null || body.headUserId === ''
              ? null
              : Number.isFinite(Number(body.headUserId))
                ? Number(body.headUserId)
                : null,
        color: body.color ? String(body.color) : undefined,
        minApprovalLevel:
          body.minApprovalLevel !== undefined && Number.isFinite(Number(body.minApprovalLevel))
            ? Number(body.minApprovalLevel)
            : undefined,
        requiresSeniorApproval:
          typeof body.requiresSeniorApproval === 'boolean'
            ? body.requiresSeniorApproval
            : undefined,
        isActive: typeof body.isActive === 'boolean' ? body.isActive : undefined,
        sortOrder:
          body.sortOrder !== undefined && Number.isFinite(Number(body.sortOrder))
            ? Number(body.sortOrder)
            : undefined,
        actorUserId: req.dbUser.id,
        actorEmail: req.dbUser.email,
      });
      if (!result.ok) return res.status(400).json({ error: result.error });
      res.json({ ok: true, department: result.department });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to update department.',
      });
    }
  }
);

app.delete(
  '/api/governance/departments/:id',
  requireAuth,
  requireAnyRbacPermission(['manage_departments', 'manage_rbac']),
  async (req: AuthRequest, res) => {
    try {
      if (!req.dbUser) return res.status(401).json({ error: 'Authentication required.' });
      const deptId = Number(req.params.id);
      if (!Number.isFinite(deptId) || deptId <= 0) {
        return res.status(400).json({ error: 'Valid department ID is required.' });
      }
      const result = await deleteRbacDepartment({
        id: deptId,
        actorUserId: req.dbUser.id,
        actorEmail: req.dbUser.email,
      });
      if (!result.ok) return res.status(400).json({ error: result.error });
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Failed to delete department.',
      });
    }
  }
);

app.post('/api/governance/requests', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser) return res.status(401).json({ error: 'Authentication required.' });
    const authority = await getUserGovernanceAuthority(req.dbUser);
    if (
      req.dbUser.role !== 'admin' &&
      req.dbUser.role !== 'support' &&
      authority.effectiveHierarchyLevel < 25
    ) {
      return res.status(403).json({ error: 'Only employees or staff can submit governance requests.' });
    }
    const body = (req.body ?? {}) as {
      category?: string;
      actionType?: string;
      targetKey?: string;
      title?: string;
      reason?: string;
      departmentSlug?: string;
      proposedPayload?: Record<string, unknown>;
    };
    const allowedCategories = [
      'kill_switch',
      'security_mode',
      'signals_control',
      'feature_toggle',
      'rbac_role',
      'employee_access',
      'department_change',
      'platform_settings',
      'custom',
    ];
    const category = allowedCategories.includes(String(body.category))
      ? (body.category as Parameters<typeof createApprovalRequest>[0]['category'])
      : 'custom';
    const title = String(body.title || '').trim();
    if (title.length < 3) {
      return res.status(400).json({ error: 'Please provide a clear request title (min 3 characters).' });
    }
    const request = await createApprovalRequest({
      requester: req.dbUser,
      category,
      actionType: String(body.actionType || 'custom.change'),
      targetKey: String(body.targetKey || ''),
      title,
      reason: String(body.reason || ''),
      departmentSlug: body.departmentSlug ? String(body.departmentSlug) : undefined,
      proposedPayload:
        body.proposedPayload && typeof body.proposedPayload === 'object'
          ? body.proposedPayload
          : {},
    });
    res.status(201).json({ ok: true, request });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to submit approval request.',
    });
  }
});

app.post('/api/governance/requests/:id/review', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser) return res.status(401).json({ error: 'Authentication required.' });
    const requestId = Number(req.params.id);
    if (!Number.isFinite(requestId) || requestId <= 0) {
      return res.status(400).json({ error: 'Valid request ID is required.' });
    }
    const { decision, comment } = (req.body ?? {}) as { decision?: string; comment?: string };
    if (decision !== 'approved' && decision !== 'rejected') {
      return res.status(400).json({ error: 'Decision must be "approved" or "rejected".' });
    }
    const result = await reviewApprovalRequest({
      requestId,
      reviewer: req.dbUser,
      decision,
      comment,
    });
    if (!result.ok) {
      return res.status(result.status || 400).json({ error: result.error, request: result.request });
    }
    invalidateAccessControlCaches();
    res.json({ ok: true, request: result.request });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to review approval request.',
    });
  }
});

app.post('/api/governance/requests/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.dbUser) return res.status(401).json({ error: 'Authentication required.' });
    const requestId = Number(req.params.id);
    if (!Number.isFinite(requestId) || requestId <= 0) {
      return res.status(400).json({ error: 'Valid request ID is required.' });
    }
    const result = await cancelApprovalRequest({ requestId, actor: req.dbUser });
    if (!result.ok) return res.status(result.status || 400).json({ error: result.error });
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to cancel request.',
    });
  }
});

// ============================================================================
// COMPANY COMMUNICATION & DEPARTMENT SUPPORT ROUTING
// ============================================================================

app.get('/api/support-comms/departments', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const data = await listDepartmentsAndRouting();
    res.json({ departments: data.departments.filter((d) => d.isActive) });
  } catch (err) {
    console.error('Support departments GET error:', err);
    res.status(500).json({ error: 'Failed to load company departments.' });
  }
});

app.post('/api/support-comms/preview-routing', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { requestedDepartmentSlug, category = 'general', priority = 'normal', subject = '', message = '' } =
      (req.body ?? {}) as {
        requestedDepartmentSlug?: string;
        category?: string;
        priority?: TicketPriority;
        subject?: string;
        message?: string;
      };
    const { departments, rules } = await listDepartmentsAndRouting();
    const match = evaluateRoutingMatch({
      requestedDepartmentSlug,
      category,
      subject,
      message,
      priority,
      departments,
      rules,
    });
    res.json({ preview: match });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Routing preview failed.' });
  }
});

app.get(
  '/api/support-comms/routing',
  requireAuth,
  requireAnyRbacPermission(['view_support_inbox', 'manage_support_tickets', 'manage_support_routing']),
  async (_req: AuthRequest, res) => {
    try {
      const data = await listDepartmentsAndRouting();
      res.json(data);
    } catch (err) {
      console.error('Support routing GET error:', err);
      res.status(500).json({ error: 'Failed to load department routing configuration.' });
    }
  }
);

app.post(
  '/api/support-comms/departments',
  requireAuth,
  requireRbacPermission('manage_support_routing'),
  async (req: AuthRequest, res) => {
    try {
      const department = await upsertSupportDepartment({
        ...(req.body ?? {}),
        actorEmail: req.dbUser?.email || 'admin',
      });
      res.json({ department });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save department.' });
    }
  }
);

app.post(
  '/api/support-comms/rules',
  requireAuth,
  requireRbacPermission('manage_support_routing'),
  async (req: AuthRequest, res) => {
    try {
      const rule = await upsertSupportRoutingRule(req.body ?? {});
      res.json({ rule });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save routing rule.' });
    }
  }
);

app.delete(
  '/api/support-comms/rules/:id',
  requireAuth,
  requireRbacPermission('manage_support_routing'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isFinite(id) || id <= 0) return res.status(400).json({ error: 'Invalid rule ID.' });
      await deleteSupportRoutingRule(id);
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete routing rule.' });
    }
  }
);

// ============================================================================
// UNIVERSITY & CLUB MANAGEMENT CRM
// ============================================================================

app.get(
  '/api/uni-crm/workspace',
  requireAuth,
  requireRbacPermission('view_university_crm'),
  async (_req: AuthRequest, res) => {
    try {
      const workspace = await getUniversityCrmWorkspace();
      res.json(workspace);
    } catch (err) {
      console.error('University CRM workspace GET error:', err);
      res.status(500).json({ error: 'Failed to load University & Club CRM workspace.' });
    }
  }
);

app.post(
  '/api/uni-crm/tiers',
  requireAuth,
  requireRbacPermission('manage_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      const tier = await upsertPartnershipTier(req.body ?? {});
      res.json({ tier });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save tier.' });
    }
  }
);

app.post(
  '/api/uni-crm/universities',
  requireAuth,
  requireRbacPermission('manage_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      const university = await upsertUniversity(req.body ?? {});
      res.json({ university });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save university.' });
    }
  }
);

app.delete(
  '/api/uni-crm/universities/:id',
  requireAuth,
  requireRbacPermission('manage_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      await deleteUniversity(Number(req.params.id));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete university.' });
    }
  }
);

app.post(
  '/api/uni-crm/contacts',
  requireAuth,
  requireRbacPermission('manage_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      const contact = await upsertContact(req.body ?? {});
      res.json({ contact });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save contact.' });
    }
  }
);

app.delete(
  '/api/uni-crm/contacts/:id',
  requireAuth,
  requireRbacPermission('manage_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      await deleteContact(Number(req.params.id));
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete contact.' });
    }
  }
);

app.post(
  '/api/uni-crm/applications',
  requireAuth,
  requireRbacPermission('manage_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      const application = await createApplication(req.body ?? {});
      res.status(201).json({ application });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create application.' });
    }
  }
);

app.patch(
  '/api/uni-crm/applications/:id',
  requireAuth,
  requireRbacPermission('manage_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      const application = await reviewApplication({
        id: Number(req.params.id),
        ...(req.body ?? {}),
        actorEmail: req.dbUser?.email || 'admin',
        actorUserId: req.dbUser?.id,
      });
      if (!application) return res.status(404).json({ error: 'Application not found.' });
      res.json({ application });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to review application.' });
    }
  }
);

app.post(
  '/api/uni-crm/agreements',
  requireAuth,
  requireRbacPermission('manage_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      const agreement = await upsertAgreement(req.body ?? {});
      res.json({ agreement });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save agreement.' });
    }
  }
);

app.post(
  '/api/uni-crm/referral-links',
  requireAuth,
  requireRbacPermission('manage_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      const link = await createReferralLink(req.body ?? {});
      res.status(201).json({ link });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create referral link.' });
    }
  }
);

app.post(
  '/api/uni-crm/referral-links/:id/hit',
  requireAuth,
  requireRbacPermission('manage_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      const link = await recordReferralHit({
        id: Number(req.params.id),
        event: req.body?.event || 'click',
        revenueUsd: req.body?.revenueUsd,
      });
      if (!link) return res.status(404).json({ error: 'Referral link not found.' });
      res.json({ link });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to record referral event.' });
    }
  }
);

app.patch(
  '/api/uni-crm/referral-links/:id',
  requireAuth,
  requireRbacPermission('manage_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      const link = await toggleReferralLink(Number(req.params.id), Boolean(req.body?.isActive));
      if (!link) return res.status(404).json({ error: 'Referral link not found.' });
      res.json({ link });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to toggle referral link.' });
    }
  }
);

app.post(
  '/api/uni-crm/revenue-rewards',
  requireAuth,
  requireRbacPermission('manage_uni_budgets_payouts'),
  async (req: AuthRequest, res) => {
    try {
      const entry = await createRevenueRewardEntry(req.body ?? {});
      res.status(201).json({ entry });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to log revenue/reward.' });
    }
  }
);

app.patch(
  '/api/uni-crm/revenue-rewards/:id/status',
  requireAuth,
  requireRbacPermission('manage_uni_budgets_payouts'),
  async (req: AuthRequest, res) => {
    try {
      const entry = await updateRevenuePayoutStatus({
        id: Number(req.params.id),
        payoutStatus: req.body?.payoutStatus || 'approved',
        payoutRef: req.body?.payoutRef,
      });
      if (!entry) return res.status(404).json({ error: 'Reward entry not found.' });
      res.json({ entry });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update reward payout.' });
    }
  }
);

app.post(
  '/api/uni-crm/merch',
  requireAuth,
  requireRbacPermission('manage_uni_merch_shipping'),
  async (req: AuthRequest, res) => {
    try {
      const item = await upsertMerchItem(req.body ?? {});
      res.json({ item });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save merch item.' });
    }
  }
);

app.post(
  '/api/uni-crm/merch/:id/adjust',
  requireAuth,
  requireRbacPermission('manage_uni_merch_shipping'),
  async (req: AuthRequest, res) => {
    try {
      const item = await adjustMerchStock(Number(req.params.id), Number(req.body?.delta || 0));
      if (!item) return res.status(404).json({ error: 'Merch item not found.' });
      res.json({ item });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to adjust stock.' });
    }
  }
);

app.post(
  '/api/uni-crm/budgets',
  requireAuth,
  requireRbacPermission('manage_uni_budgets_payouts'),
  async (req: AuthRequest, res) => {
    try {
      const budget = await upsertSponsorshipBudget(req.body ?? {});
      res.json({ budget });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save sponsorship budget.' });
    }
  }
);

app.post(
  '/api/uni-crm/shipments',
  requireAuth,
  requireRbacPermission('manage_uni_merch_shipping'),
  async (req: AuthRequest, res) => {
    try {
      const shipment = await createOrUpdateShipment(req.body ?? {});
      res.json({ shipment });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save shipment.' });
    }
  }
);

app.post(
  '/api/uni-crm/campaigns',
  requireAuth,
  requireRbacPermission('manage_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      const campaign = await upsertCampaign(req.body ?? {});
      res.json({ campaign });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save campaign.' });
    }
  }
);

app.post(
  '/api/uni-crm/monthly-reports',
  requireAuth,
  requireRbacPermission('view_university_crm'),
  async (req: AuthRequest, res) => {
    try {
      const report = await generateMonthlyReportSnapshot({
        periodMonth: String(req.body?.periodMonth || new Date().toISOString().slice(0, 7)),
        universityId: req.body?.universityId ? Number(req.body.universityId) : null,
        highlights: req.body?.highlights,
        actorEmail: req.dbUser?.email || 'staff',
      });
      res.status(201).json({ report });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to generate report.' });
    }
  }
);

app.post(
  '/api/uni-crm/certificates',
  requireAuth,
  requireRbacPermission('issue_uni_certificates'),
  async (req: AuthRequest, res) => {
    try {
      const certificate = await issueCertificate(req.body ?? {});
      res.status(201).json({ certificate });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to issue certificate.' });
    }
  }
);

app.post(
  '/api/uni-crm/certificates/:id/revoke',
  requireAuth,
  requireRbacPermission('issue_uni_certificates'),
  async (req: AuthRequest, res) => {
    try {
      const certificate = await revokeCertificate(Number(req.params.id));
      if (!certificate) return res.status(404).json({ error: 'Certificate not found.' });
      res.json({ certificate });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to revoke certificate.' });
    }
  }
);

app.get('/api/uni-crm/certificates/verify/:certNumber', async (req, res) => {
  try {
    const certificate = await verifyCertificatePublic(String(req.params.certNumber || ''));
    if (!certificate) return res.status(404).json({ valid: false, error: 'Certificate number not found.' });
    res.json({ valid: certificate.status === 'issued', certificate });
  } catch (err) {
    res.status(500).json({ valid: false, error: 'Verification failed.' });
  }
});

app.post(
  '/api/uni-crm/email-templates',
  requireAuth,
  requireRbacPermission('send_uni_emails'),
  async (req: AuthRequest, res) => {
    try {
      const template = await upsertEmailTemplate(req.body ?? {});
      res.json({ template });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save template.' });
    }
  }
);

app.post(
  '/api/uni-crm/follow-up-rules',
  requireAuth,
  requireRbacPermission('send_uni_emails'),
  async (req: AuthRequest, res) => {
    try {
      const rule = await upsertFollowUpRule(req.body ?? {});
      res.json({ rule });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save follow-up rule.' });
    }
  }
);

app.post(
  '/api/uni-crm/follow-ups/schedule',
  requireAuth,
  requireRbacPermission('send_uni_emails'),
  async (req: AuthRequest, res) => {
    try {
      const task = await scheduleFollowUpTask({
        ...(req.body ?? {}),
        actorEmail: req.dbUser?.email || 'staff',
      });
      res.status(201).json({ task });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to schedule follow-up.' });
    }
  }
);

app.post(
  '/api/uni-crm/follow-ups/run',
  requireAuth,
  requireRbacPermission('send_uni_emails'),
  async (req: AuthRequest, res) => {
    try {
      const appOrigin = `${req.protocol}://${req.get('host')}`;
      const result = await runFollowUpDispatch({
        taskId: req.body?.taskId ? Number(req.body.taskId) : undefined,
        actorEmail: req.dbUser?.email || 'staff',
        appOrigin,
      });
      res.json(result);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to run follow-ups.' });
    }
  }
);

// 1. Overview & Live Market Explorer
app.get('/api/market/overview', requireAuth, requireFeature('crypto_market_suite'), async (req: AuthRequest, res) => {
  try {
    const force = req.query.refresh === '1';
    let weights: SignalWeights | undefined = undefined;
    let customTfs: string[] | null = null;
    if (req.dbUser) {
      const [settings] = await db
        .select()
        .from(userSettings)
        .where(eq(userSettings.userId, req.dbUser.id));
      if (settings?.signalWeights) {
        weights = settings.signalWeights as SignalWeights;
      }
      if (settings?.customConsensusTimeframes) {
        customTfs = normalizeConsensusTimeframes(settings.customConsensusTimeframes);
      }
    }

    const data = await getMarketQuantSummary(force, weights);
    const summaries =
      customTfs && customTfs.length < 6
        ? data.summaries.map((item) => {
            if (!item.consensusPlan || !item.mtfConfluence || item.mtfConfluence.length < 2) {
              return item;
            }
            const nextPlan = recomputeOverviewPlanForCustomTimeframes({
              plan: item.consensusPlan,
              mtfConfluence: item.mtfConfluence,
              customTimeframes: customTfs,
              symbol: item.asset.symbol,
              quoteUnit: 'USDT',
              signalScore: item.signal.score,
            });
            return { ...item, consensusPlan: nextPlan };
          })
        : data.summaries;

    res.json({
      ...data,
      summaries,
      customConsensusTimeframes: customTfs ?? ['15m', '1h', '2h', '4h', '6h', '1d'],
      wsLive: isLiveWsConnected(),
      engineVersion: CURRENT_ENGINE_VERSION,
    });
  } catch (err) {
    console.error('Error in /api/market/overview:', err);
    res.status(500).json({ error: 'Failed to load market overview.' });
  }
});

// Deep 6-TF Multi-Timeframe Radar Enrichment (Entry Zone, Stop Loss, TP1, TP2, 24H Target)
app.post('/api/market/radar/deep-mtf', requireAuth, requireFeature('crypto_market_suite'), async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as { symbols?: unknown; force?: boolean };
    const rawSymbols = Array.isArray(body.symbols)
      ? body.symbols.filter((s): s is string => typeof s === 'string')
      : [];
    if (rawSymbols.length === 0) {
      return res.json({ enriched: [], failedSymbols: [], analyzedCount: 0, timestamp: Date.now() });
    }

    let weights: SignalWeights | undefined = undefined;
    let neutralFactor = 0.35;
    let customTfs: string[] | null = null;
    if (req.dbUser) {
      const [settings] = await db
        .select()
        .from(userSettings)
        .where(eq(userSettings.userId, req.dbUser.id));
      if (settings) {
        weights = (settings.signalWeights as SignalWeights) || undefined;
        neutralFactor = settings.neutralThresholdFactor || 0.35;
        if (settings.customConsensusTimeframes) {
          customTfs = normalizeConsensusTimeframes(settings.customConsensusTimeframes);
        }
      }
    }

    const { enriched, failedSymbols } = await enrichRadarCandidatesWithFullMtf({
      symbols: rawSymbols,
      weights,
      neutralThresholdFactor: neutralFactor,
      customTimeframes: customTfs,
      force: Boolean(body.force),
    });

    res.json({
      enriched,
      failedSymbols,
      analyzedCount: enriched.length,
      customConsensusTimeframes: customTfs ?? ['15m', '1h', '2h', '4h', '6h', '1d'],
      timestamp: Date.now(),
    });
  } catch (err) {
    console.error('Error in /api/market/radar/deep-mtf:', err);
    res.status(500).json({ error: 'Failed to run deep MTF radar analysis.' });
  }
});

// Live Binance Alpha & Bybit Alpha Feed
app.get('/api/market/alpha', requireAuth, requireFeature('crypto_market_suite'), requireFeature('alpha_zone_suite'), async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const data = await fetchAlphaMarketOverview(force);
    res.json(data);
  } catch (err) {
    console.error('Error in /api/market/alpha:', err);
    res.status(500).json({ error: 'Failed to load Binance Alpha & Bybit Alpha market feed.' });
  }
});

// Deep Candle & Orderbook Verified Alpha Long Radar Shortlist
app.get('/api/market/alpha/long-research', requireAuth, requireFeature('crypto_market_suite'), requireFeature('alpha_zone_suite'), async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const rawLimit = Number(req.query.limit || 10);
    const maxCandidates = Number.isFinite(rawLimit) ? Math.max(3, Math.min(50, Math.round(rawLimit))) : 10;
    const rawVenue = String(req.query.venue || 'ALL');
    const venue =
      rawVenue === 'Binance Alpha' || rawVenue === 'Bybit Alpha' ? rawVenue : 'ALL';
    const data = await runAlphaLongDeepResearch({
      venue,
      maxCandidates,
      force,
    });
    res.json(data);
  } catch (err) {
    console.error('Error in /api/market/alpha/long-research:', err);
    res.status(500).json({ error: 'Failed to run deep Alpha Long Radar research.' });
  }
});

// Live Alpha & Spot OHLCV Klines via Binance Alpha Open API & Bybit V5 Open API
app.get('/api/market/alpha/klines', requireAuth, requireFeature('crypto_market_suite'), requireFeature('alpha_zone_suite'), async (req, res) => {
  try {
    const venue = String(req.query.venue || 'Binance Alpha');
    const pairSymbol = String(req.query.pairSymbol || '');
    const symbol = String(req.query.symbol || '');
    const interval = String(req.query.interval || '1h');
    const limit = Number(req.query.limit || 48);
    if (!pairSymbol && !symbol) {
      return res.status(400).json({ error: 'pairSymbol or symbol is required.' });
    }
    const klines = await fetchAlphaLiveKlines({ venue, pairSymbol, symbol, interval, limit });
    res.json({ venue, pairSymbol, symbol, interval, klines });
  } catch (err) {
    console.error('Error in /api/market/alpha/klines:', err);
    res.status(500).json({ error: 'Failed to load Alpha Open API klines.' });
  }
});

// Live Alpha Market Update (Breadth, Top Movers, Chain Rotation)
app.get('/api/market/alpha/update', requireAuth, requireFeature('crypto_market_suite'), requireFeature('alpha_zone_suite'), async (req, res) => {
  try {
    const force = req.query.refresh === '1';
    const overview = await fetchAlphaMarketOverview(force);
    const marketUpdate = buildAlphaMarketUpdate(overview);
    res.json({ marketUpdate });
  } catch (err) {
    console.error('Error in /api/market/alpha/update:', err);
    res.status(500).json({ error: 'Failed to compute Alpha market update.' });
  }
});

// Live Alpha Multi-Horizon Price Predictor ("Where is this Alpha going?")
app.get('/api/market/alpha/predict', requireAuth, requireFeature('crypto_market_suite'), requireFeature('alpha_zone_suite'), async (req, res) => {
  try {
    const tokenId = String(req.query.id || '');
    const venue = String(req.query.venue || '');
    const pairSymbol = String(req.query.pairSymbol || '');
    const symbol = String(req.query.symbol || '');
    const timeframe = String(req.query.timeframe || '1h');
    const force = req.query.refresh === '1';
    const result = await fetchAlphaTokenPrediction({
      tokenId,
      venue,
      pairSymbol,
      symbol,
      timeframe,
      force,
    });
    if (!result.analysis) {
      return res.status(404).json({
        error: 'Insufficient live Open API candle history available for this Alpha token.',
        marketUpdate: result.marketUpdate,
      });
    }
    res.json(result);
  } catch (err) {
    console.error('Error in /api/market/alpha/predict:', err);
    res.status(500).json({ error: 'Failed to compute Alpha quantitative price prediction.' });
  }
});

// Multi-Source Verified Live Price Audit for any Alpha Token
app.get('/api/market/alpha/verify', requireAuth, requireFeature('crypto_market_suite'), requireFeature('alpha_zone_suite'), async (req, res) => {
  try {
    const tokenId = String(req.query.id || '').trim().toLowerCase();
    const symbol = String(req.query.symbol || '').trim().toUpperCase();
    const force = req.query.refresh === '1';
    const overview = await fetchAlphaMarketOverview(force);
    const token =
      (tokenId ? overview.tokens.find((t) => t.id.toLowerCase() === tokenId) : undefined) ??
      (symbol ? overview.tokens.find((t) => t.symbol.toUpperCase() === symbol) : undefined);
    if (!token) {
      return res.status(404).json({ error: 'Alpha token not found.' });
    }
    const { verifyAlphaTokenLivePrice } = await import('./server/providers/marketData.ts');
    const verification = await verifyAlphaTokenLivePrice(token, null, force);
    res.json({ tokenId: token.id, symbol: token.symbol, venue: token.venue, verification });
  } catch (err) {
    console.error('Error in /api/market/alpha/verify:', err);
    res.status(500).json({ error: 'Failed to verify live Alpha token price.' });
  }
});

// Batch 24H hourly sparklines for Explorer rows without cached 24h trajectory
app.get('/api/market/sparklines', requireAuth, requireFeature('crypto_market_suite'), async (req, res) => {
  try {
    const raw = String(req.query.symbols || '');
    const symbols = Array.from(
      new Set(
        raw
          .split(',')
          .map((s) => s.trim().toUpperCase())
          .filter((s) => /^[A-Z0-9]{1,15}$/.test(s))
      )
    ).slice(0, 20);

    if (symbols.length === 0) {
      return res.json({});
    }

    const entries = await Promise.all(
      symbols.map(async (sym) => {
        try {
          const { candles } = await fetchCandles(sym, '1h', 25);
          if (candles.length >= 4) {
            return [sym, candles.slice(-24).map((c) => c.close)] as const;
          }
        } catch {
          // ignore individual feed miss
        }
        return [sym, null] as const;
      })
    );

    const out: Record<string, number[]> = {};
    for (const [sym, prices] of entries) {
      if (prices) out[sym] = prices;
    }
    res.json(out);
  } catch (err) {
    console.error('Error in /api/market/sparklines:', err);
    res.status(500).json({ error: 'Failed to fetch sparklines.' });
  }
});

// CSV Export for Explorer
app.get('/api/market/export.csv', requireAuth, requireFeature('crypto_market_suite'), requireFeature('report_exports'), async (_req, res) => {
  try {
    const { summaries } = await getMarketQuantSummary(false);
    const header = [
      'Symbol',
      'Name',
      'PrimaryPair',
      'PriceUSD',
      'Change24hPct',
      'Volume24hUSD',
      'MarketCapUSD',
      'RSI14',
      'Trend',
      'Forecast24hPrice',
      'Expected24hPct',
      'BullishProb',
      'BearishProb',
      'NeutralProb',
      'Signal',
      'SignalScore',
      'Exchanges',
    ].join(',');

    const rows = summaries.map((s) =>
      [
        s.asset.symbol,
        `"${s.asset.name.replace(/"/g, '""')}"`,
        s.asset.primaryPair,
        s.asset.currentPrice,
        s.asset.change24hPct,
        s.asset.volume24h,
        s.asset.marketCap ?? '',
        s.rsi14 ?? '',
        s.trend,
        s.forecast24h?.predictedPrice ?? '',
        s.forecast24h?.expectedChangePct ?? '',
        s.forecast24h?.bullishProb ?? '',
        s.forecast24h?.bearishProb ?? '',
        s.forecast24h?.neutralProb ?? '',
        s.signal.label,
        s.signal.score,
        `"${s.asset.exchanges.join(';')}"`,
      ].join(',')
    );

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="qubrix-market-explorer.csv"');
    res.send([header, ...rows].join('\n'));
  } catch (err) {
    console.error('CSV export error:', err);
    res.status(500).json({ error: 'Failed to export CSV.' });
  }
});

// 2a. Fast Graph Panel Timeframe Route (OHLCV + Indicators + SMC in <350ms)
app.get('/api/quant/chart/:symbol', requireAuth, requireFeature('crypto_market_suite'), requireAnyFeature(['coin_intelligence', 'price_predictions']), async (req, res) => {
  try {
    const symbol = String(req.params.symbol || 'BTC').toUpperCase();
    const timeframe = String(req.query.timeframe || '1h');
    if (!/^[A-Z0-9]{1,15}$/.test(symbol)) {
      return res.status(400).json({ error: 'Invalid cryptocurrency symbol.' });
    }
    if (!['15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d'].includes(timeframe)) {
      return res.status(400).json({ error: 'Unsupported timeframe.' });
    }
    const payload = await getCoinChartTimeframe(symbol, timeframe);
    if (!payload) {
      return res.status(404).json({ error: `No candle history available for ${symbol} (${timeframe}).` });
    }
    res.json(payload);
  } catch (err) {
    console.error('Error in /api/quant/chart:', err);
    res.status(500).json({ error: 'Failed to load timeframe chart data.' });
  }
});

// 2. Deep Coin Intelligence (Technicals, SMC, Derivatives, Multi-Horizon Forecasts, Backtests)
app.get('/api/quant/coin/:symbol', requireAuth, requireFeature('crypto_market_suite'), requireAnyFeature(['coin_intelligence', 'price_predictions']), async (req: AuthRequest, res) => {
  try {
    const symbol = String(req.params.symbol || 'BTC').toUpperCase();
    const timeframe = String(req.query.timeframe || '1h');
    if (!/^[A-Z0-9]{1,15}$/.test(symbol)) {
      return res.status(400).json({ error: 'Invalid cryptocurrency symbol.' });
    }
    if (!['15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d'].includes(timeframe)) {
      return res.status(400).json({ error: 'Unsupported timeframe.' });
    }

    let weights: SignalWeights | undefined = undefined;
    let neutralFactor = 0.35;
    let customTfs: string[] | null = null;
    if (req.dbUser) {
      const [settings] = await db
        .select()
        .from(userSettings)
        .where(eq(userSettings.userId, req.dbUser.id));
      if (settings) {
        weights = (settings.signalWeights as SignalWeights) || undefined;
        neutralFactor = settings.neutralThresholdFactor || 0.35;
        if (settings.customConsensusTimeframes) {
          customTfs = normalizeConsensusTimeframes(settings.customConsensusTimeframes);
        }
      }
    }

    const analysis = await analyzeCoinDeep(symbol, timeframe, weights, neutralFactor);
    if (!analysis) {
      return res.status(404).json({ error: `Insufficient market candle data available for ${symbol}.` });
    }

    // Apply user custom MTF timeframes if subset differs from all 6
    let finalAnalysis = analysis;
    if (customTfs && customTfs.length >= 2 && customTfs.length < 6) {
      const forecast24h = analysis.forecasts.find((f) => f.horizon === '24h') ?? analysis.forecasts[0] ?? null;
      const applied = applyCustomTimeframesToAnalysisPlan({
        symbol: analysis.asset.symbol,
        quoteUnit: 'USDT',
        currentPrice: analysis.asset.currentPrice,
        signal: analysis.signal,
        multiTimeframeConfluence: analysis.multiTimeframeConfluence,
        indicators: analysis.indicators,
        smc: analysis.smc,
        forecast24h,
        orderBook: analysis.derivatives.orderBook,
        isStock: false,
        customTimeframes: customTfs,
      });
      finalAnalysis = {
        ...analysis,
        multiTimeframeConfluence: applied.filteredConfluence,
        consensusPlan: applied.consensusPlan,
      };
    }

    // Persist all 12 horizons asynchronously (deduplicated every 15m inside calibrationService)
    persistMultiHorizonSnapshots(analysis).catch(() => {});

    res.json(finalAnalysis);
  } catch (err) {
    console.error('Error in /api/quant/coin:', err);
    res.status(500).json({ error: 'Failed to run quantitative coin analysis.' });
  }
});

// 2b. Stock Market & Equity Intelligence Routes
app.get('/api/stocks/overview', requireAuth, requireFeature('stock_market_suite'), async (req: AuthRequest, res) => {
  try {
    const force = req.query.refresh === '1';
    let weights: SignalWeights | undefined = undefined;
    let customTfs: string[] | null = null;
    if (req.dbUser) {
      const [settings] = await db
        .select()
        .from(userSettings)
        .where(eq(userSettings.userId, req.dbUser.id));
      if (settings?.signalWeights) {
        weights = settings.signalWeights as SignalWeights;
      }
      if (settings?.customConsensusTimeframes) {
        customTfs = normalizeConsensusTimeframes(settings.customConsensusTimeframes);
      }
    }
    const data = await getStockMarketSummary(force, weights);
    const summaries =
      customTfs && customTfs.length < 6
        ? data.summaries.map((item) => {
            if (!item.consensusPlan || !item.mtfConfluence || item.mtfConfluence.length < 2) {
              return item;
            }
            const nextPlan = recomputeOverviewPlanForCustomTimeframes({
              plan: item.consensusPlan,
              mtfConfluence: item.mtfConfluence,
              customTimeframes: customTfs,
              symbol: item.symbol,
              quoteUnit: 'USD',
              signalScore: item.signal.score,
            });
            return { ...item, consensusPlan: nextPlan };
          })
        : data.summaries;

    res.json({
      ...data,
      summaries,
      customConsensusTimeframes: customTfs ?? ['15m', '1h', '2h', '4h', '6h', '1d'],
      engineVersion: CURRENT_ENGINE_VERSION,
    });
  } catch (err) {
    console.error('Error in /api/stocks/overview:', err);
    res.status(500).json({ error: 'Failed to load stock market overview.' });
  }
});

app.get('/api/stocks/search', requireAuth, requireFeature('stock_market_suite'), async (req, res) => {
  try {
    const q = String(req.query.q || '').trim();
    if (!q || q.length > 40) return res.json({ results: [] });
    const results = await searchStockTickers(q);
    res.json({ results });
  } catch (err) {
    console.error('Error in /api/stocks/search:', err);
    res.status(500).json({ error: 'Failed to search stock tickers.' });
  }
});

app.get('/api/stocks/chart/:symbol', requireAuth, requireFeature('stock_market_suite'), requireAnyFeature(['coin_intelligence', 'price_predictions']), async (req, res) => {
  try {
    const cleanSym = sanitizeStockTicker(String(req.params.symbol || ''));
    const timeframe = String(req.query.timeframe || '1h');
    if (!cleanSym) {
      return res.status(400).json({ error: 'Invalid stock ticker symbol.' });
    }
    if (!['15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d'].includes(timeframe)) {
      return res.status(400).json({ error: 'Unsupported timeframe.' });
    }
    const payload = await getStockChartTimeframe(cleanSym, timeframe);
    if (!payload) {
      return res.status(404).json({ error: `No market bars available for ${cleanSym} (${timeframe}).` });
    }
    res.json(payload);
  } catch (err) {
    console.error('Error in /api/stocks/chart:', err);
    res.status(500).json({ error: 'Failed to load equity chart data.' });
  }
});

app.get('/api/stocks/coin/:symbol', requireAuth, requireFeature('stock_market_suite'), requireAnyFeature(['coin_intelligence', 'price_predictions']), async (req: AuthRequest, res) => {
  try {
    const cleanSym = sanitizeStockTicker(String(req.params.symbol || ''));
    const timeframe = String(req.query.timeframe || '1h');
    if (!cleanSym) {
      return res.status(400).json({ error: 'Invalid stock ticker symbol.' });
    }
    if (!['15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d'].includes(timeframe)) {
      return res.status(400).json({ error: 'Unsupported timeframe.' });
    }

    let weights: SignalWeights | undefined = undefined;
    let neutralFactor = 0.25;
    let customTfs: string[] | null = null;
    if (req.dbUser) {
      const [settings] = await db
        .select()
        .from(userSettings)
        .where(eq(userSettings.userId, req.dbUser.id));
      if (settings) {
        weights = (settings.signalWeights as SignalWeights) || undefined;
        neutralFactor = Math.min(0.45, Math.max(0.15, (settings.neutralThresholdFactor || 0.35) * 0.72));
        if (settings.customConsensusTimeframes) {
          customTfs = normalizeConsensusTimeframes(settings.customConsensusTimeframes);
        }
      }
    }

    const analysis = await getFullStockAnalysis(cleanSym, timeframe, weights, neutralFactor);
    if (!analysis) {
      return res.status(404).json({ error: `Insufficient equity market data available for ${cleanSym}.` });
    }

    let finalAnalysis = analysis;
    if (customTfs && customTfs.length >= 2 && customTfs.length < 6) {
      const forecast24h = analysis.forecasts.find((f) => f.horizon === '24h') ?? analysis.forecasts[0] ?? null;
      const applied = applyCustomTimeframesToAnalysisPlan({
        symbol: analysis.symbol,
        quoteUnit: 'USD',
        currentPrice: analysis.currentPrice,
        signal: analysis.signal,
        multiTimeframeConfluence: analysis.multiTimeframeConfluence,
        indicators: analysis.indicators,
        smc: analysis.smc,
        forecast24h,
        isStock: true,
        customTimeframes: customTfs,
      });
      finalAnalysis = {
        ...analysis,
        multiTimeframeConfluence: applied.filteredConfluence,
        consensusPlan: applied.consensusPlan,
      };
    }

    res.json(finalAnalysis);
  } catch (err) {
    console.error('Error in /api/stocks/coin:', err);
    res.status(500).json({ error: 'Failed to run quantitative stock analysis.' });
  }
});

// On-Chain & Whale Flow Metrics (Exchange Inflows/Outflows, Active Addresses, Stablecoin Mint/Burn, Live Whale Tape)
app.get('/api/onchain/overview', requireAuth, requireFeature('crypto_market_suite'), requireFeature('onchain_whale_flow'), async (req, res) => {
  try {
    const symbol = typeof req.query.symbol === 'string' && req.query.symbol.trim()
      ? req.query.symbol.trim().toUpperCase()
      : 'BTC';
    const data = await getOnChainWhaleOverview(symbol);
    res.json(data);
  } catch (err) {
    console.error('Error in /api/onchain/overview:', err);
    res.status(500).json({ error: 'Failed to fetch on-chain & whale flow metrics.' });
  }
});

app.get('/api/onchain/whale-tape/:symbol', requireAuth, requireFeature('crypto_market_suite'), requireFeature('onchain_whale_flow'), async (req, res) => {
  try {
    const symbol = String(req.params.symbol || 'BTC').toUpperCase();
    const tape = await fetchWhaleTapeForSymbol(symbol);
    res.json(tape);
  } catch (err) {
    console.error('Error in /api/onchain/whale-tape:', err);
    res.status(500).json({ error: 'Failed to fetch live whale trade tape.' });
  }
});

// Top Gainer & Buyer Wallet Scanner (DexScreener + GeckoTerminal + 3/7/15/30d Historical Windows)
app.get(
  '/api/gainers/scanner',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const data = await getGainerScannerOverview({
        windowDays: req.query.windowDays !== undefined ? Number(req.query.windowDays) : 7,
        windowOffset: req.query.windowOffset !== undefined ? Number(req.query.windowOffset) : 0,
        chain: typeof req.query.chain === 'string' ? req.query.chain : 'all',
        q: typeof req.query.q === 'string' ? req.query.q : '',
        sortBy: typeof req.query.sortBy === 'string' ? req.query.sortBy : 'gain',
        minLiquidity: req.query.minLiquidity !== undefined ? Number(req.query.minLiquidity) : 0,
        page: req.query.page !== undefined ? Number(req.query.page) : 1,
        pageSize: req.query.pageSize !== undefined ? Number(req.query.pageSize) : 12,
      });
      res.json(data);
    } catch (err) {
      console.error('Error in /api/gainers/scanner:', err);
      res.status(500).json({ error: 'Failed to scan DexScreener top gainers.' });
    }
  }
);

app.get(
  '/api/gainers/wallet-detail',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const detail = await getGainerWalletDetail({
        chain: typeof req.query.chain === 'string' ? req.query.chain : 'solana',
        tokenAddress: typeof req.query.tokenAddress === 'string' ? req.query.tokenAddress : '',
        pairAddress: typeof req.query.pairAddress === 'string' ? req.query.pairAddress : '',
        symbol: typeof req.query.symbol === 'string' ? req.query.symbol : '',
        windowDays: req.query.windowDays !== undefined ? Number(req.query.windowDays) : 7,
      });
      res.json(detail);
    } catch (err) {
      console.error('Error in /api/gainers/wallet-detail:', err);
      res.status(500).json({ error: 'Failed to load buyer wallet breakdown.' });
    }
  }
);

app.get(
  '/api/gainers/forecast-7d',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const rawDay = String(req.query.day || 'all').toLowerCase();
      const parsedDay = Number(rawDay);
      const day =
        rawDay !== 'all' && Number.isInteger(parsedDay) && parsedDay >= 1 && parsedDay <= 7
          ? (parsedDay as 1 | 2 | 3 | 4 | 5 | 6 | 7)
          : 'all';
      const rawRisk = String(req.query.riskFilter || 'all').toLowerCase();
      const riskFilter = ['low', 'moderate', 'elevated', 'high'].includes(rawRisk)
        ? (rawRisk as 'low' | 'moderate' | 'elevated' | 'high')
        : 'all';
      const rawSort = String(req.query.sortBy || 'projected_gain').toLowerCase();
      const sortBy = ['projected_gain', 'composite', 'probability', 'volume', 'accuracy'].includes(rawSort)
        ? (rawSort as 'projected_gain' | 'composite' | 'probability' | 'volume' | 'accuracy')
        : 'projected_gain';

      const data = await getNext7DaysGainersForecast({
        day,
        minConfidence: req.query.minConfidence !== undefined ? Number(req.query.minConfidence) : 0,
        riskFilter,
        q: typeof req.query.q === 'string' ? req.query.q : '',
        sortBy,
        forceRefresh: req.query.refresh === 'true',
      });
      res.json(data);
    } catch (err) {
      console.error('Error in /api/gainers/forecast-7d:', err);
      res.status(500).json({ error: 'Failed to generate Next 1–7 Days top gainers forecast.' });
    }
  }
);

app.get(
  '/api/gainers/whale-alerts',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const rawCat = String(req.query.category || 'all').toLowerCase();
      const allowedCats = [
        'exchange_inflow',
        'exchange_outflow',
        'dex_whale_swap',
        'cex_block_trade',
        'stablecoin_mint_burn',
      ];
      const category = allowedCats.includes(rawCat)
        ? (rawCat as 'exchange_inflow' | 'exchange_outflow' | 'dex_whale_swap' | 'cex_block_trade' | 'stablecoin_mint_burn')
        : 'all';
      const rawSev = String(req.query.severity || 'all').toLowerCase();
      const severity = ['critical', 'high', 'medium'].includes(rawSev)
        ? (rawSev as 'critical' | 'high' | 'medium')
        : 'all';

      const data = await getWhaleTransferAlerts({
        minUsd: req.query.minUsd !== undefined ? Number(req.query.minUsd) : 0,
        category,
        severity,
        asset: typeof req.query.asset === 'string' ? req.query.asset : '',
        forceRefresh: req.query.refresh === 'true',
      });
      res.json(data);
    } catch (err) {
      console.error('Error in /api/gainers/whale-alerts:', err);
      res.status(500).json({ error: 'Failed to load whale transfer & exchange flow alerts.' });
    }
  }
);

app.get(
  '/api/gainers/confluence',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const data = await getHighConvictionConfluence({
        minLayers: req.query.minLayers !== undefined ? Number(req.query.minLayers) : 0,
        forceRefresh: req.query.refresh === 'true',
      });
      res.json(data);
    } catch (err) {
      console.error('Error in /api/gainers/confluence:', err);
      res.status(500).json({ error: 'Failed to compute high-conviction confluence picks.' });
    }
  }
);

// ============================================================================
// Qubrix Smart Wallet Intelligence & Whale Tracking (CMC + Binance/Bybit Only)
// ============================================================================

app.get(
  '/api/smart-wallet/overview',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const rawEx = String(req.query.exchange || 'all').toLowerCase();
      const exchange = ['binance', 'bybit', 'both'].includes(rawEx)
        ? (rawEx as 'binance' | 'bybit' | 'both')
        : 'all';
      const data = await getSmartWalletOverview({
        windowDays: req.query.windowDays !== undefined ? Number(req.query.windowDays) : 1,
        exchange,
        category: typeof req.query.category === 'string' ? req.query.category : '',
        search: typeof req.query.search === 'string' ? req.query.search : '',
      });
      res.json(data);
    } catch (err) {
      console.error('Error in /api/smart-wallet/overview:', err);
      res.status(500).json({ error: 'Failed to load Smart Wallet Intelligence overview.' });
    }
  }
);

app.post(
  '/api/smart-wallet/discover',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const body = (req.body || {}) as {
        windowDays?: number;
        exchange?: string;
        maxTokens?: number;
      };
      const rawEx = String(body.exchange || 'all').toLowerCase();
      const exchange = ['binance', 'bybit', 'both'].includes(rawEx)
        ? (rawEx as 'binance' | 'bybit' | 'both')
        : 'all';
      const result = await runCmcBinanceBybitDiscovery({
        windowDays: body.windowDays !== undefined ? Number(body.windowDays) : 1,
        exchange,
        maxTokens: body.maxTokens !== undefined ? Number(body.maxTokens) : 10,
      });
      res.json(result);
    } catch (err) {
      console.error('Error in /api/smart-wallet/discover:', err);
      res.status(500).json({ error: 'Failed to run CoinMarketCap + Binance/Bybit wallet discovery.' });
    }
  }
);

app.get(
  '/api/smart-wallet/wallets',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const data = await getSmartWalletOverview({
        category: typeof req.query.category === 'string' ? req.query.category : '',
        search: typeof req.query.search === 'string' ? req.query.search : '',
      });
      res.json({ wallets: data.wallets, stats: data.stats });
    } catch (err) {
      console.error('Error in /api/smart-wallet/wallets:', err);
      res.status(500).json({ error: 'Failed to load tracked wallets.' });
    }
  }
);

app.get(
  '/api/smart-wallet/wallets/:address',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const addr = String(req.params.address || '').trim();
      const chain = typeof req.query.chain === 'string' ? req.query.chain : undefined;
      if (!addr || addr.length < 20) {
        return res.status(400).json({ error: 'Valid wallet address is required.' });
      }
      const profile = await getTrackedWalletProfile(addr, chain);
      if (!profile) {
        return res.status(404).json({ error: 'Tracked wallet not found in database.' });
      }
      res.json(profile);
    } catch (err) {
      console.error('Error in /api/smart-wallet/wallets/:address:', err);
      res.status(500).json({ error: 'Failed to load tracked wallet profile.' });
    }
  }
);

app.post(
  '/api/smart-wallet/wallets/track',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const body = (req.body || {}) as {
        address?: string;
        chain?: string;
        label?: string;
        notes?: string;
      };
      if (!body.address || !body.chain) {
        return res.status(400).json({ error: 'Wallet address and chain are required.' });
      }
      const saved = await addManualTrackedWallet({
        address: body.address,
        chain: body.chain,
        label: body.label,
        notes: body.notes,
      });
      res.status(201).json(saved);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to track wallet.';
      res.status(400).json({ error: msg });
    }
  }
);

app.get(
  '/api/smart-wallet/radar',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const rawEx = String(req.query.exchange || 'all').toLowerCase();
      const exchange = ['binance', 'bybit', 'both'].includes(rawEx)
        ? (rawEx as 'binance' | 'bybit' | 'both')
        : 'all';
      const data = await getSmartWalletOverview({ exchange });
      res.json({ radar: data.radar, stats: data.stats, disclaimers: data.disclaimers });
    } catch (err) {
      console.error('Error in /api/smart-wallet/radar:', err);
      res.status(500).json({ error: 'Failed to load Smart Money Radar.' });
    }
  }
);

app.get(
  '/api/smart-wallet/performance',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (_req, res) => {
    try {
      const data = await getSmartWalletOverview();
      res.json({
        wallets: data.wallets,
        reports: data.reports,
        stats: data.stats,
        disclaimers: data.disclaimers,
      });
    } catch (err) {
      console.error('Error in /api/smart-wallet/performance:', err);
      res.status(500).json({ error: 'Failed to load Wallet Performance Lab.' });
    }
  }
);

app.post(
  '/api/smart-wallet/monitor/run',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (_req, res) => {
    try {
      const result = await runDailyWalletMonitoring();
      res.json(result);
    } catch (err) {
      console.error('Error in /api/smart-wallet/monitor/run:', err);
      res.status(500).json({ error: 'Failed to run daily wallet monitoring evaluation.' });
    }
  }
);

app.get(
  '/api/smart-wallet/reports',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (_req, res) => {
    try {
      const data = await getSmartWalletOverview();
      res.json({ reports: data.reports, stats: data.stats });
    } catch (err) {
      console.error('Error in /api/smart-wallet/reports:', err);
      res.status(500).json({ error: 'Failed to load daily intelligence reports.' });
    }
  }
);

// ── Smart Wallet Intelligence Pro — Modules 07–12 ───────────────────────────

app.get(
  '/api/smart-wallet/profitable-hunter',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const data = await getProfitableWalletHunter({
        windowDays: req.query.windowDays !== undefined ? Number(req.query.windowDays) : 7,
        dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
        dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
        exchange: typeof req.query.exchange === 'string' ? req.query.exchange : 'all',
        chain: typeof req.query.chain === 'string' ? req.query.chain : undefined,
        minScore: req.query.minScore !== undefined ? Number(req.query.minScore) : 0,
        minBuyUsd: req.query.minBuyUsd !== undefined ? Number(req.query.minBuyUsd) : 0,
        confidence: typeof req.query.confidence === 'string' ? req.query.confidence : undefined,
        classification: typeof req.query.classification === 'string' ? req.query.classification : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        sortBy: typeof req.query.sortBy === 'string' ? req.query.sortBy : 'score',
      });
      res.json(data);
    } catch (err) {
      console.error('Error in /api/smart-wallet/profitable-hunter:', err);
      res.status(500).json({ error: 'Failed to load Profitable Wallet Hunter data.' });
    }
  }
);

app.get(
  '/api/smart-wallet/scoring-config',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (_req, res) => {
    try {
      const cfg = await getOrInitScoringConfig();
      res.json(cfg);
    } catch (err) {
      console.error('Error in GET /api/smart-wallet/scoring-config:', err);
      res.status(500).json({ error: 'Failed to load scoring configuration.' });
    }
  }
);

app.put(
  '/api/smart-wallet/scoring-config',
  requireAuth,
  requireAdmin,
  async (req: AuthRequest, res) => {
    try {
      const updated = await updateScoringConfig(req.body || {}, req.dbUser?.email || 'admin');
      await rebuildSmartWalletIntelligence();
      res.json(updated);
    } catch (err) {
      console.error('Error in PUT /api/smart-wallet/scoring-config:', err);
      res.status(500).json({ error: 'Failed to update scoring configuration.' });
    }
  }
);

app.post(
  '/api/smart-wallet/rebuild-intelligence',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (_req, res) => {
    try {
      const result = await rebuildSmartWalletIntelligence();
      res.json({ ok: true, ...result });
    } catch (err) {
      console.error('Error in /api/smart-wallet/rebuild-intelligence:', err);
      res.status(500).json({ error: 'Failed to recompute FIFO positions and reputation scores.' });
    }
  }
);

app.get(
  '/api/smart-wallet/wallets/:address/profile',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const addr = String(req.params.address || '').trim();
      const chain = typeof req.query.chain === 'string' ? req.query.chain : undefined;
      if (!addr || addr.length < 16) {
        return res.status(400).json({ error: 'Valid wallet address is required.' });
      }
      const profile = await getFullWalletProfile(addr, chain);
      if (!profile) return res.status(404).json({ error: 'Wallet not found.' });
      res.json(profile);
    } catch (err) {
      console.error('Error in /api/smart-wallet/wallets/:address/profile:', err);
      res.status(500).json({ error: 'Failed to load full wallet intelligence profile.' });
    }
  }
);

app.get(
  '/api/smart-wallet/wallets/:address/transactions',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const data = await getPaginatedWalletTransactions({
        address: String(req.params.address || '').trim(),
        chain: typeof req.query.chain === 'string' ? req.query.chain : undefined,
        page: req.query.page !== undefined ? Number(req.query.page) : 1,
        pageSize: req.query.pageSize !== undefined ? Number(req.query.pageSize) : 20,
        token: typeof req.query.token === 'string' ? req.query.token : undefined,
        txType: typeof req.query.txType === 'string' ? req.query.txType : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      });
      res.json(data);
    } catch (err) {
      console.error('Error in /api/smart-wallet/wallets/:address/transactions:', err);
      res.status(500).json({ error: 'Failed to load wallet transactions.' });
    }
  }
);

app.get(
  '/api/smart-wallet/wallets/:address/holdings',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const profile = await getFullWalletProfile(
        String(req.params.address || '').trim(),
        typeof req.query.chain === 'string' ? req.query.chain : undefined
      );
      if (!profile) return res.status(404).json({ error: 'Wallet not found.' });
      res.json({ positions: profile.positions, earlyEntries: profile.earlyEntries });
    } catch (err) {
      console.error('Error in /api/smart-wallet/wallets/:address/holdings:', err);
      res.status(500).json({ error: 'Failed to load wallet FIFO holdings.' });
    }
  }
);

app.get(
  '/api/smart-wallet/wallets/:address/performance',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const profile = await getFullWalletProfile(
        String(req.params.address || '').trim(),
        typeof req.query.chain === 'string' ? req.query.chain : undefined
      );
      if (!profile) return res.status(404).json({ error: 'Wallet not found.' });
      res.json({ wallet: profile.wallet, reputation: profile.reputation, positions: profile.positions });
    } catch (err) {
      console.error('Error in /api/smart-wallet/wallets/:address/performance:', err);
      res.status(500).json({ error: 'Failed to load wallet performance.' });
    }
  }
);

app.get(
  '/api/smart-wallet/wallets/:address/relationships',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const graph = await getWalletRelationshipGraph({
        centerWallet: String(req.params.address || '').trim(),
        chain: typeof req.query.chain === 'string' ? req.query.chain : undefined,
        limit: 50,
      });
      res.json(graph);
    } catch (err) {
      console.error('Error in /api/smart-wallet/wallets/:address/relationships:', err);
      res.status(500).json({ error: 'Failed to load wallet relationships.' });
    }
  }
);

app.post(
  '/api/smart-wallet/wallets/:address/monitor',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const updated = await setWalletMonitoringStatus(
        String(req.params.address || '').trim(),
        true,
        typeof req.body?.chain === 'string' ? req.body.chain : undefined
      );
      if (!updated) return res.status(404).json({ error: 'Wallet not found.' });
      res.json(updated);
    } catch (err) {
      console.error('Error enabling wallet monitor:', err);
      res.status(500).json({ error: 'Failed to enable monitoring for wallet.' });
    }
  }
);

app.delete(
  '/api/smart-wallet/wallets/:address/monitor',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const updated = await setWalletMonitoringStatus(
        String(req.params.address || '').trim(),
        false,
        typeof req.query.chain === 'string' ? req.query.chain : undefined
      );
      if (!updated) return res.status(404).json({ error: 'Wallet not found.' });
      res.json(updated);
    } catch (err) {
      console.error('Error pausing wallet monitor:', err);
      res.status(500).json({ error: 'Failed to pause monitoring for wallet.' });
    }
  }
);

app.get(
  '/api/smart-wallet/graph',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const graph = await getWalletRelationshipGraph({
        centerWallet: typeof req.query.centerWallet === 'string' ? req.query.centerWallet : undefined,
        chain: typeof req.query.chain === 'string' ? req.query.chain : undefined,
        token: typeof req.query.token === 'string' ? req.query.token : undefined,
        edgeType: typeof req.query.edgeType === 'string' ? req.query.edgeType : undefined,
        minUsd: req.query.minUsd !== undefined ? Number(req.query.minUsd) : 0,
        limit: req.query.limit !== undefined ? Number(req.query.limit) : 60,
      });
      res.json(graph);
    } catch (err) {
      console.error('Error in /api/smart-wallet/graph:', err);
      res.status(500).json({ error: 'Failed to load wallet relationship graph.' });
    }
  }
);

app.get(
  '/api/smart-wallet/monitor/events',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const events = await getMonitoringEvents({
        eventType: typeof req.query.eventType === 'string' ? req.query.eventType : undefined,
        chain: typeof req.query.chain === 'string' ? req.query.chain : undefined,
        walletAddress: typeof req.query.walletAddress === 'string' ? req.query.walletAddress : undefined,
        minUsd: req.query.minUsd !== undefined ? Number(req.query.minUsd) : 0,
        limit: req.query.limit !== undefined ? Number(req.query.limit) : 80,
      });
      res.json({ events });
    } catch (err) {
      console.error('Error in /api/smart-wallet/monitor/events:', err);
      res.status(500).json({ error: 'Failed to load live monitoring events.' });
    }
  }
);

app.post(
  '/api/smart-wallet/monitor/events/evaluate',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (_req, res) => {
    try {
      const result = await evaluateAndDispatchMonitoringEvents();
      res.json({ ok: true, ...result });
    } catch (err) {
      console.error('Error in /api/smart-wallet/monitor/events/evaluate:', err);
      res.status(500).json({ error: 'Failed to evaluate monitoring events and dispatch alerts.' });
    }
  }
);

// ── User-Isolated Notification Center (Encrypted at Rest) ────────────────────

app.get(
  '/api/smart-wallet/notifications/connections',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req: AuthRequest, res) => {
    try {
      const items = await listUserNotificationConnections(req.dbUser!.id);
      res.json({ connections: items });
    } catch (err) {
      console.error('Error listing notification connections:', err);
      res.status(500).json({ error: 'Failed to load notification connections.' });
    }
  }
);

app.post(
  '/api/smart-wallet/notifications/connections',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req: AuthRequest, res) => {
    try {
      const body = (req.body || {}) as {
        channelType?: 'discord' | 'telegram' | 'email';
        name?: string;
        webhookUrl?: string;
        botToken?: string;
        chatId?: string;
        emailAddress?: string;
      };
      if (!body.channelType || !['discord', 'telegram', 'email'].includes(body.channelType)) {
        return res.status(400).json({ error: 'channelType must be discord, telegram, or email.' });
      }
      const result = await createUserNotificationConnection({
        userId: req.dbUser!.id,
        channelType: body.channelType,
        name: body.name || '',
        webhookUrl: body.webhookUrl,
        botToken: body.botToken,
        chatId: body.chatId,
        emailAddress: body.emailAddress,
      });
      if (!result.ok) return res.status(400).json({ error: result.error });
      res.status(201).json(result.connection);
    } catch (err) {
      console.error('Error creating notification connection:', err);
      res.status(500).json({ error: 'Failed to save notification connection.' });
    }
  }
);

app.post(
  '/api/smart-wallet/notifications/connections/:id/test',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Valid connection ID required.' });
      }
      const result = await testUserNotificationConnection(req.dbUser!.id, id);
      res.status(result.ok ? 200 : 400).json(result);
    } catch (err) {
      console.error('Error testing notification connection:', err);
      res.status(500).json({ error: 'Failed to send test notification.' });
    }
  }
);

app.patch(
  '/api/smart-wallet/notifications/connections/:id',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Valid connection ID required.' });
      }
      const result = await updateUserNotificationConnection({
        userId: req.dbUser!.id,
        connectionId: id,
        name: typeof req.body?.name === 'string' ? req.body.name : undefined,
        isEnabled: typeof req.body?.isEnabled === 'boolean' ? req.body.isEnabled : undefined,
      });
      if (!result.ok) return res.status(404).json({ error: result.error });
      res.json(result.connection);
    } catch (err) {
      console.error('Error updating notification connection:', err);
      res.status(500).json({ error: 'Failed to update notification connection.' });
    }
  }
);

app.delete(
  '/api/smart-wallet/notifications/connections/:id',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Valid connection ID required.' });
      }
      const ok = await deleteUserNotificationConnection(req.dbUser!.id, id);
      if (!ok) return res.status(404).json({ error: 'Connection not found.' });
      res.json({ ok: true });
    } catch (err) {
      console.error('Error deleting notification connection:', err);
      res.status(500).json({ error: 'Failed to delete notification connection.' });
    }
  }
);

app.get(
  '/api/smart-wallet/notifications/rules',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req: AuthRequest, res) => {
    try {
      const rules = await listUserNotificationRules(req.dbUser!.id);
      res.json({ rules });
    } catch (err) {
      console.error('Error listing notification rules:', err);
      res.status(500).json({ error: 'Failed to load notification routing rules.' });
    }
  }
);

app.post(
  '/api/smart-wallet/notifications/rules',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req: AuthRequest, res) => {
    try {
      const body = (req.body || {}) as {
        connectionId?: number;
        walletAddress?: string | null;
        chain?: string | null;
        events?: string[];
        minUsdValue?: number;
        minIntelScore?: number;
        frequency?: 'instant' | 'daily_digest';
      };
      const connId = Number(body.connectionId);
      if (!Number.isInteger(connId) || connId <= 0) {
        return res.status(400).json({ error: 'Valid connectionId is required.' });
      }
      const result = await createUserNotificationRule({
        userId: req.dbUser!.id,
        connectionId: connId,
        walletAddress: body.walletAddress,
        chain: body.chain,
        events: Array.isArray(body.events) ? body.events : [],
        minUsdValue: body.minUsdValue,
        minIntelScore: body.minIntelScore,
        frequency: body.frequency,
      });
      if (!result.ok) return res.status(400).json({ error: result.error });
      res.status(201).json(result.rule);
    } catch (err) {
      console.error('Error creating notification rule:', err);
      res.status(500).json({ error: 'Failed to save notification rule.' });
    }
  }
);

app.delete(
  '/api/smart-wallet/notifications/rules/:id',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Valid rule ID required.' });
      }
      const ok = await deleteUserNotificationRule(req.dbUser!.id, id);
      if (!ok) return res.status(404).json({ error: 'Rule not found.' });
      res.json({ ok: true });
    } catch (err) {
      console.error('Error deleting notification rule:', err);
      res.status(500).json({ error: 'Failed to delete notification rule.' });
    }
  }
);

app.get(
  '/api/smart-wallet/notifications/deliveries',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req: AuthRequest, res) => {
    try {
      const deliveries = await listUserNotificationDeliveries(
        req.dbUser!.id,
        req.query.limit !== undefined ? Number(req.query.limit) : 60
      );
      res.json({ deliveries });
    } catch (err) {
      console.error('Error listing notification deliveries:', err);
      res.status(500).json({ error: 'Failed to load notification delivery logs.' });
    }
  }
);

// ── Research & Report Archive Center ─────────────────────────────────────────

app.get(
  '/api/smart-wallet/research-reports',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const reports = await listResearchReports(
        req.query.limit !== undefined ? Number(req.query.limit) : 40
      );
      res.json({ reports });
    } catch (err) {
      console.error('Error listing research reports:', err);
      res.status(500).json({ error: 'Failed to load research report archive.' });
    }
  }
);

app.post(
  '/api/smart-wallet/research-reports',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req: AuthRequest, res) => {
    try {
      const body = (req.body || {}) as {
        reportType?: string;
        walletAddress?: string;
        chain?: string;
        dateFrom?: string;
        dateTo?: string;
        format?: string;
      };
      const created = await createResearchReport({
        userId: req.dbUser?.id ?? null,
        reportType: (body.reportType || 'smart_money_performance') as Parameters<
          typeof createResearchReport
        >[0]['reportType'],
        walletAddress: body.walletAddress,
        chain: body.chain,
        dateFrom: body.dateFrom,
        dateTo: body.dateTo,
        format: body.format,
      });
      res.status(201).json(created);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to generate research report.';
      res.status(400).json({ error: msg });
    }
  }
);

app.get(
  '/api/smart-wallet/research-reports/:id',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Valid report ID required.' });
      }
      const report = await getResearchReportById(id);
      if (!report) return res.status(404).json({ error: 'Report not found.' });
      res.json(report);
    } catch (err) {
      console.error('Error loading research report:', err);
      res.status(500).json({ error: 'Failed to load research report.' });
    }
  }
);

app.get(
  '/api/smart-wallet/next-gainers',
  requireAuth,
  requireFeature('crypto_market_suite'),
  requireFeature('onchain_whale_flow'),
  async (req, res) => {
    try {
      const data = await getNextHigherGainerPredictions({
        exchange: typeof req.query.exchange === 'string' ? req.query.exchange : 'all',
        horizon: typeof req.query.horizon === 'string' ? req.query.horizon : '7d',
        minScore: req.query.minScore !== undefined ? Number(req.query.minScore) : 0,
      });
      res.json(data);
    } catch (err) {
      console.error('Error computing next higher gainers:', err);
      res.status(500).json({ error: 'Failed to compute next higher gainer predictions.' });
    }
  }
);


// Historical persisted forecast snapshots for a symbol (includes all horizons + graded outcome metrics)
app.get('/api/quant/forecasts/history/:symbol', requireAuth, requireFeature('crypto_market_suite'), requireFeature('price_predictions'), async (req, res) => {
  try {
    const symbol = String(req.params.symbol || 'BTC').toUpperCase();
    const rows = await db
      .select()
      .from(forecastSnapshots)
      .where(eq(forecastSnapshots.symbol, symbol))
      .orderBy(desc(forecastSnapshots.createdAt))
      .limit(36);
    res.json(rows);
  } catch (err) {
    console.error('Error fetching forecast history:', err);
    res.status(500).json({ error: 'Failed to fetch forecast history.' });
  }
});

// Live Empirical Accuracy Scorecard & Conformal Error Summary
app.get('/api/quant/accuracy', requireAuth, requireFeature('crypto_market_suite'), requireFeature('backtesting_lab'), async (req, res) => {
  try {
    const symbol = typeof req.query.symbol === 'string' && req.query.symbol.trim()
      ? req.query.symbol.trim().toUpperCase()
      : undefined;
    const scorecard = await getLiveAccuracyScorecard(symbol);
    res.json(scorecard);
  } catch (err) {
    console.error('Error fetching accuracy scorecard:', err);
    res.status(500).json({ error: 'Failed to load live forecast accuracy scorecard.' });
  }
});

// Trigger immediate grading of matured forecast snapshots
app.post('/api/quant/accuracy/grade', requireAuth, requireFeature('crypto_market_suite'), requireFeature('backtesting_lab'), async (_req, res) => {
  try {
    const result = await gradeDueForecastSnapshots();
    const bbResult = await gradeBullBearCalls();
    const scorecard = await getLiveAccuracyScorecard();
    res.json({ ...result, bullBearGraded: bbResult.graded, scorecard });
  } catch (err) {
    console.error('Error grading snapshots:', err);
    res.status(500).json({ error: 'Failed to run live forecast grader.' });
  }
});

const VALID_LOOKBACK_WINDOWS = new Set<BullBearLookbackWindow>([
  'all',
  'today',
  'last_1d',
  '1d_ago',
  '2d_ago',
  '3d_ago',
  'last_3d',
  'last_7d',
  'date',
]);

async function getBinanceBybitSpotMap(): Promise<Map<string, number>> {
  const spotMap = new Map(getCachedSpotPriceMap());
  const universe = await discoverCoinsUniverse(2500).catch(() => []);
  for (const c of universe) {
    if (!spotMap.has(c.symbol)) {
      spotMap.set(c.symbol, c.currentPrice);
    }
  }
  return spotMap;
}

function parseBullBearReportOptions(raw: Record<string, unknown>) {
  const symbol =
    typeof raw.symbol === 'string' && raw.symbol.trim()
      ? raw.symbol.trim().toUpperCase()
      : undefined;
  const rawDir = String(raw.direction || 'all').toLowerCase();
  const direction: 'all' | 'bullish' | 'bearish' =
    rawDir === 'bullish' || rawDir === 'bearish' ? rawDir : 'all';
  const rawWindow = String(raw.window || 'all') as BullBearLookbackWindow;
  const window: BullBearLookbackWindow = VALID_LOOKBACK_WINDOWS.has(rawWindow) ? rawWindow : 'all';
  const date =
    typeof raw.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.date.trim())
      ? raw.date.trim()
      : undefined;
  const horizon =
    typeof raw.horizon === 'string' && raw.horizon.trim() ? raw.horizon.trim() : undefined;
  const parsedTz = Number(raw.tzOffsetMin);
  const tzOffsetMin =
    Number.isFinite(parsedTz) && Math.abs(parsedTz) <= 840 ? Math.round(parsedTz) : 0;

  return { symbol, direction, window, date, horizon, tzOffsetMin };
}

// 2b. Bull / Bear Goal Hit & Accuracy Verification Endpoints
app.get('/api/quant/bull-bear-accuracy', requireAuth, requireFeature('crypto_market_suite'), requireFeature('goal_accuracy_reports'), async (req, res) => {
  try {
    const opts = parseBullBearReportOptions(req.query as Record<string, unknown>);
    const liveSpotMap = await getBinanceBybitSpotMap();

    const report = await getBullBearAccuracyReport({
      ...opts,
      liveSpotMap,
    });
    res.json(report);
  } catch (err) {
    console.error('Error in /api/quant/bull-bear-accuracy:', err);
    res.status(500).json({ error: 'Failed to load Bull/Bear goal accuracy report.' });
  }
});

app.get('/api/quant/bull-bear-accuracy/details', requireAuth, requireFeature('crypto_market_suite'), requireFeature('goal_accuracy_reports'), async (req, res) => {
  try {
    const opts = parseBullBearReportOptions(req.query as Record<string, unknown>);
    const liveSpotMap = await getBinanceBybitSpotMap();
    const payload = await buildDetailedGoalAccuracyPayload({
      ...opts,
      liveSpotMap,
    });
    res.json(payload);
  } catch (err) {
    console.error('Error in /api/quant/bull-bear-accuracy/details:', err);
    res.status(500).json({ error: 'Failed to compile detailed Goal Accuracy & Coin Predictions report.' });
  }
});

app.post('/api/quant/bull-bear-accuracy/grade', requireAuth, requireFeature('crypto_market_suite'), requireFeature('goal_accuracy_reports'), async (req, res) => {
  try {
    const opts = parseBullBearReportOptions((req.body ?? {}) as Record<string, unknown>);
    const [bbRes, fsRes] = await Promise.all([
      gradeBullBearCalls(),
      gradeDueForecastSnapshots(),
    ]);
    const liveSpotMap = await getBinanceBybitSpotMap();
    const report = await getBullBearAccuracyReport({ ...opts, liveSpotMap });
    res.json({
      gradedRadarCalls: bbRes.graded,
      checkedRadarCalls: bbRes.checked,
      gradedForecastSnapshots: fsRes.graded,
      report,
    });
  } catch (err) {
    console.error('Error grading bull/bear calls:', err);
    res.status(500).json({ error: 'Failed to grade active Bull/Bear goals.' });
  }
});

app.post('/api/quant/bull-bear-accuracy/snapshot', requireAuth, requireFeature('crypto_market_suite'), requireFeature('goal_accuracy_reports'), async (req, res) => {
  try {
    const opts = parseBullBearReportOptions((req.body ?? {}) as Record<string, unknown>);
    const { summaries } = await getMarketQuantSummary(false);
    const snapRes = await persistBullBearRadarCalls(summaries, true);
    await gradeBullBearCalls();
    const liveSpotMap = await getBinanceBybitSpotMap();
    const report = await getBullBearAccuracyReport({ ...opts, liveSpotMap });
    res.json({
      inserted: snapRes.inserted,
      report,
    });
  } catch (err) {
    console.error('Error snapshotting bull/bear radar:', err);
    res.status(500).json({ error: 'Failed to snapshot current Bull/Bear Radar.' });
  }
});

function parseDailyMatrixOptions(raw: Record<string, unknown>) {
  const opts = parseBullBearReportOptions(raw);
  const rawDays = String(raw.days ?? '').trim().toLowerCase();
  const allHistory = rawDays === 'all' || raw.allHistory === '1' || raw.allHistory === 'true';
  const parsedDays = Number(raw.days);
  const days = Number.isFinite(parsedDays) ? Math.max(2, Math.min(120, Math.round(parsedDays))) : 7;
  const fullExport = raw.fullExport === '1' || raw.fullExport === 'true';
  return {
    days,
    allHistory,
    fullExport,
    tzOffsetMin: opts.tzOffsetMin,
    symbol: opts.symbol,
    direction: opts.direction,
  };
}

app.get('/api/quant/daily-predictions-matrix', requireAuth, requireFeature('crypto_market_suite'), requireFeature('goal_accuracy_reports'), async (req, res) => {
  try {
    const opts = parseDailyMatrixOptions(req.query as Record<string, unknown>);
    const liveSpotMap = await getBinanceBybitSpotMap();
    const matrix = await getDailyPredictionsMatrixReport({
      ...opts,
      assetClass: 'crypto',
      liveSpotMap,
    });
    res.json(matrix);
  } catch (err) {
    console.error('Error in /api/quant/daily-predictions-matrix:', err);
    res.status(500).json({ error: 'Failed to compile daily prediction tabulation matrix.' });
  }
});

// 2b-stocks. Equity Goal Accuracy & Closed-Loop Calibration Routes
app.get('/api/stocks/accuracy', requireAuth, requireFeature('stock_market_suite'), requireFeature('goal_accuracy_reports'), async (req, res) => {
  try {
    const opts = parseBullBearReportOptions(req.query as Record<string, unknown>);
    const liveSpotMap = getCachedStockSpotPriceMap();
    const [report, scorecard, calibration] = await Promise.all([
      getBullBearAccuracyReport({
        ...opts,
        liveSpotMap,
        assetClass: 'stock',
      }),
      getLiveAccuracyScorecard(opts.symbol, 'stock'),
      getStockMlCalibrationSnapshot(),
    ]);
    res.json({ report, scorecard, calibration });
  } catch (err) {
    console.error('Error in /api/stocks/accuracy:', err);
    res.status(500).json({ error: 'Failed to load stock forecast accuracy report.' });
  }
});

app.post('/api/stocks/accuracy/grade', requireAuth, requireFeature('stock_market_suite'), requireFeature('goal_accuracy_reports'), async (req, res) => {
  try {
    const opts = parseBullBearReportOptions((req.body ?? {}) as Record<string, unknown>);
    const [bbRes, fsRes] = await Promise.all([
      gradeBullBearCalls(),
      gradeDueForecastSnapshots(),
    ]);
    const calibration = await recomputeStockClosedLoopCalibration();
    const liveSpotMap = getCachedStockSpotPriceMap();
    const [report, scorecard] = await Promise.all([
      getBullBearAccuracyReport({ ...opts, liveSpotMap, assetClass: 'stock' }),
      getLiveAccuracyScorecard(opts.symbol, 'stock'),
    ]);
    res.json({
      gradedRadarCalls: bbRes.graded,
      gradedForecastSnapshots: fsRes.graded,
      report,
      scorecard,
      calibration,
    });
  } catch (err) {
    console.error('Error grading stock accuracy:', err);
    res.status(500).json({ error: 'Failed to grade active equity calls.' });
  }
});

app.post('/api/stocks/calibration/retrain', requireAuth, requireAdmin, async (_req, res) => {
  try {
    await Promise.all([gradeDueForecastSnapshots(), gradeBullBearCalls()]);
    const calibration = await recomputeStockClosedLoopCalibration();
    res.json({ ok: true, calibration });
  } catch (err) {
    console.error('Error in /api/stocks/calibration/retrain:', err);
    res.status(500).json({ error: 'Failed to retrain equity ML calibration.' });
  }
});

app.get('/api/stocks/daily-predictions-matrix', requireAuth, requireFeature('stock_market_suite'), requireFeature('goal_accuracy_reports'), async (req, res) => {
  try {
    const opts = parseDailyMatrixOptions(req.query as Record<string, unknown>);
    const liveSpotMap = getCachedStockSpotPriceMap();
    const matrix = await getDailyPredictionsMatrixReport({
      ...opts,
      assetClass: 'stock',
      liveSpotMap,
    });
    res.json(matrix);
  } catch (err) {
    console.error('Error in /api/stocks/daily-predictions-matrix:', err);
    res.status(500).json({ error: 'Failed to compile equity daily prediction tabulation matrix.' });
  }
});

async function getAlphaLiveSpotMap(venueFilter?: string): Promise<Map<string, number>> {
  const spotMap = new Map<string, number>();
  const volBySym = new Map<string, number>();
  const ov = await fetchAlphaMarketOverview(false).catch(() => null);
  if (!ov) return spotMap;
  const vClean = String(venueFilter || '').trim().toLowerCase();
  for (const t of ov.tokens) {
    if (vClean === 'binance_alpha' && t.venue !== 'Binance Alpha') continue;
    if (vClean === 'bybit_alpha' && t.venue !== 'Bybit Alpha') continue;
    const sym = t.symbol.toUpperCase();
    const livePx = t.verifiedPrice && t.verifiedPrice > 0 ? t.verifiedPrice : t.price;
    if (!Number.isFinite(livePx) || livePx <= 0) continue;
    if (t.pairSymbol) {
      spotMap.set(`PAIR:${t.pairSymbol.toUpperCase()}`, livePx);
    }
    spotMap.set(`${t.venue.toUpperCase()}:${sym}`, livePx);
    const prevVol = volBySym.get(sym) ?? -1;
    if (t.volume24hUsd > prevVol || !spotMap.has(sym)) {
      spotMap.set(sym, livePx);
      volBySym.set(sym, t.volume24hUsd);
    }
  }
  return spotMap;
}

// 2b-alpha. Alpha Zone Goal Accuracy & Closed-Loop Calibration Routes
app.get('/api/alpha/accuracy', requireAuth, requireFeature('crypto_market_suite'), requireFeature('alpha_zone_suite'), requireFeature('goal_accuracy_reports'), async (req, res) => {
  try {
    const opts = parseBullBearReportOptions(req.query as Record<string, unknown>);
    const venueFilter = typeof req.query.venue === 'string' ? req.query.venue : undefined;
    const liveSpotMap = await getAlphaLiveSpotMap(venueFilter);
    const [report, scorecard, calibration] = await Promise.all([
      getBullBearAccuracyReport({
        ...opts,
        liveSpotMap,
        assetClass: 'alpha',
      }),
      getLiveAccuracyScorecard(opts.symbol, 'alpha'),
      getAlphaMlCalibrationSnapshot(),
    ]);
    res.json({ report, scorecard, calibration });
  } catch (err) {
    console.error('Error in /api/alpha/accuracy:', err);
    res.status(500).json({ error: 'Failed to load Alpha accuracy report.' });
  }
});

app.post('/api/alpha/accuracy/grade', requireAuth, requireFeature('crypto_market_suite'), requireFeature('alpha_zone_suite'), requireFeature('goal_accuracy_reports'), async (req, res) => {
  try {
    const opts = parseBullBearReportOptions((req.body ?? {}) as Record<string, unknown>);
    const venueFilter = typeof req.body?.venue === 'string' ? req.body.venue : undefined;
    const ov = await fetchAlphaMarketOverview(true).catch(() => null);
    const [snapRes, bbRes, fsRes] = await Promise.all([
      ov ? persistAlphaLongRadarCalls(ov.tokens, true) : Promise.resolve({ inserted: 0 }),
      gradeBullBearCalls(),
      gradeDueForecastSnapshots(),
    ]);
    const calibration = await recomputeAlphaClosedLoopCalibration();
    const liveSpotMap = await getAlphaLiveSpotMap(venueFilter);
    const [report, scorecard] = await Promise.all([
      getBullBearAccuracyReport({ ...opts, liveSpotMap, assetClass: 'alpha' }),
      getLiveAccuracyScorecard(opts.symbol, 'alpha'),
    ]);
    res.json({
      insertedCalls: snapRes.inserted,
      gradedRadarCalls: bbRes.graded,
      gradedForecastSnapshots: fsRes.graded,
      report,
      scorecard,
      calibration,
    });
  } catch (err) {
    console.error('Error grading Alpha accuracy:', err);
    res.status(500).json({ error: 'Failed to grade Alpha token calls.' });
  }
});

app.post('/api/alpha/calibration/retrain', requireAuth, requireAdmin, async (_req, res) => {
  try {
    await Promise.all([gradeDueForecastSnapshots(), gradeBullBearCalls()]);
    const calibration = await recomputeAlphaClosedLoopCalibration();
    res.json({ ok: true, calibration });
  } catch (err) {
    console.error('Error in /api/alpha/calibration/retrain:', err);
    res.status(500).json({ error: 'Failed to retrain Alpha ML calibration.' });
  }
});

app.get('/api/alpha/daily-predictions-matrix', requireAuth, requireFeature('crypto_market_suite'), requireFeature('alpha_zone_suite'), requireFeature('goal_accuracy_reports'), async (req, res) => {
  try {
    const opts = parseDailyMatrixOptions(req.query as Record<string, unknown>);
    const venueFilter = typeof req.query.venue === 'string' ? req.query.venue : undefined;
    const liveSpotMap = await getAlphaLiveSpotMap(venueFilter);
    const matrix = await getDailyPredictionsMatrixReport({
      ...opts,
      assetClass: 'alpha',
      liveSpotMap,
    });
    res.json(matrix);
  } catch (err) {
    console.error('Error in /api/alpha/daily-predictions-matrix:', err);
    res.status(500).json({ error: 'Failed to compile Alpha daily prediction tabulation matrix.' });
  }
});

// 2c. Closed-Loop ML Calibration & App Version Roadmap Notepad Endpoints
app.get('/api/ml/calibration', requireAuth, async (_req, res) => {
  try {
    const calibration = await getMlCalibrationSnapshot();
    res.json(calibration);
  } catch (err) {
    console.error('Error in /api/ml/calibration:', err);
    res.status(500).json({ error: 'Failed to load ML calibration state.' });
  }
});

app.post('/api/ml/calibration/retrain', requireAuth, requireAdmin, async (_req, res) => {
  try {
    await Promise.all([gradeDueForecastSnapshots(), gradeBullBearCalls()]);
    const calibration = await recomputeClosedLoopCalibration();
    res.json({ ok: true, calibration });
  } catch (err) {
    console.error('Error in /api/ml/calibration/retrain:', err);
    res.status(500).json({ error: 'Failed to retrain closed-loop ML calibration.' });
  }
});

app.get('/api/versions/summary', requireAuth, async (_req, res) => {
  try {
    const summary = await getVersionSummarySnapshot();
    res.json({ summary });
  } catch (err) {
    console.error('Error in /api/versions/summary:', err);
    res.status(500).json({ error: 'Failed to load version summary.' });
  }
});

app.get('/api/versions', requireAuth, async (_req, res) => {
  try {
    const [calibration, notes] = await Promise.all([
      getMlCalibrationSnapshot(),
      listVersionNotes(),
    ]);
    const versionSummary = computeVersionSummary(notes, CURRENT_ENGINE_VERSION);
    res.json({
      engineVersion: versionSummary.currentVersion || CURRENT_ENGINE_VERSION,
      versionSummary,
      calibration,
      notes,
    });
  } catch (err) {
    console.error('Error in /api/versions:', err);
    res.status(500).json({ error: 'Failed to load version history & upgrade notes.' });
  }
});

app.post('/api/versions', requireAuth, requireAdmin, async (req, res) => {
  try {
    const {
      versionTag = 'v2.5.0-idea',
      title,
      category = 'ML & Quant',
      status = 'idea',
      impactPriority = 'high',
      accuracyImpact = '',
      notes,
    } = req.body as {
      versionTag?: string;
      title?: string;
      category?: string;
      status?: string;
      impactPriority?: string;
      accuracyImpact?: string;
      notes?: string;
    };

    if (!title || !title.trim() || !notes || !notes.trim()) {
      return res.status(400).json({ error: 'Both title and detailed notes are required.' });
    }

    const allowedStatus = ['idea', 'planned', 'in_progress', 'shipped'].includes(status)
      ? status
      : 'idea';
    const allowedPriority = ['low', 'medium', 'high', 'critical'].includes(impactPriority)
      ? impactPriority
      : 'high';

    const created = await createVersionNote({
      versionTag,
      title,
      category,
      status: allowedStatus,
      impactPriority: allowedPriority,
      accuracyImpact,
      notes,
    });
    await recordAdminAuditLog({
      actorUserId: (req as AuthRequest).dbUser?.id,
      actorEmail: (req as AuthRequest).dbUser?.email || 'admin',
      action: 'version_note_created',
      target: created.versionTag,
      details: `${created.status}: ${created.title}`,
    });
    res.status(201).json(created);
  } catch (err) {
    console.error('Error creating version note:', err);
    res.status(500).json({ error: 'Failed to save version upgrade note.' });
  }
});

app.patch('/api/versions/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid note ID.' });
    }
    const { versionTag, title, category, status, impactPriority, accuracyImpact, notes } =
      req.body as Partial<{
        versionTag: string;
        title: string;
        category: string;
        status: string;
        impactPriority: string;
        accuracyImpact: string;
        notes: string;
      }>;

    const updated = await updateVersionNote(id, {
      ...(versionTag !== undefined ? { versionTag } : {}),
      ...(title !== undefined ? { title } : {}),
      ...(category !== undefined ? { category } : {}),
      ...(status !== undefined && ['idea', 'planned', 'in_progress', 'shipped'].includes(status)
        ? { status }
        : {}),
      ...(impactPriority !== undefined && ['low', 'medium', 'high', 'critical'].includes(impactPriority)
        ? { impactPriority }
        : {}),
      ...(accuracyImpact !== undefined ? { accuracyImpact } : {}),
      ...(notes !== undefined ? { notes } : {}),
    });

    if (!updated) {
      return res.status(404).json({ error: 'Version note not found.' });
    }
    await recordAdminAuditLog({
      actorUserId: (req as AuthRequest).dbUser?.id,
      actorEmail: (req as AuthRequest).dbUser?.email || 'admin',
      action: 'version_note_updated',
      target: updated.versionTag,
      details: `${updated.status}: ${updated.title}`,
    });
    res.json(updated);
  } catch (err) {
    console.error('Error updating version note:', err);
    res.status(500).json({ error: 'Failed to update version note.' });
  }
});

app.delete('/api/versions/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid note ID.' });
    }
    const ok = await deleteVersionNote(id);
    if (!ok) {
      return res.status(404).json({ error: 'Version note not found.' });
    }
    await recordAdminAuditLog({
      actorUserId: (req as AuthRequest).dbUser?.id,
      actorEmail: (req as AuthRequest).dbUser?.email || 'admin',
      action: 'version_note_deleted',
      target: `note#${id}`,
      details: 'Removed version roadmap task',
    });
    res.json({ ok: true });
  } catch (err) {
    console.error('Error deleting version note:', err);
    res.status(500).json({ error: 'Failed to delete version note.' });
  }
});

// 3. AI Market Intelligence Report (15 structured sections)
app.post('/api/ai/report', rateLimit(15), requireAuth, requireFeature('crypto_market_suite'), requireFeature('ai_research_engine'), async (req: AuthRequest, res) => {
  try {
    const { symbol, timeframe = '1h', allowAi = true } = req.body as {
      symbol?: string;
      timeframe?: string;
      allowAi?: boolean;
    };
    if (allowAi !== false && req.dbUser) {
      const perms = await resolveUserPermissions(req.dbUser);
      if (!perms.isAdmin && perms.dailyAiUsed >= perms.dailyAiLimit) {
        return res.status(429).json({
          error: `Daily AI request quota (${perms.dailyAiUsed}/${perms.dailyAiLimit}) reached for your ${perms.package.name} package. Upgrade to Pro or VIP for higher limits.`,
          code: 'AI_QUOTA_EXCEEDED',
        });
      }
    }
    if (!symbol || !/^[A-Za-z0-9]{1,15}$/.test(symbol)) {
      return res.status(400).json({ error: 'Valid cryptocurrency symbol is required.' });
    }
    const validTf = ['15m', '30m', '1h', '2h', '4h', '6h', '12h', '1d'].includes(timeframe)
      ? timeframe
      : '1h';
    const cleanSym = symbol.toUpperCase();
    const analysis = await analyzeCoinDeep(cleanSym, validTf);
    if (!analysis) {
      return res.status(404).json({ error: `Unable to gather quantitative data for ${cleanSym}.` });
    }

    const quantContext = {
      symbol: analysis.asset.symbol,
      pair: analysis.asset.primaryPair,
      timeframe: validTf,
      price: analysis.asset.currentPrice,
      change24hPct: analysis.asset.change24hPct,
      volume24h: analysis.asset.volume24h,
      marketCap: analysis.asset.marketCap,
      multiTimeframeConfluence: analysis.multiTimeframeConfluence,
      indicators: {
        regime: analysis.indicators.regime,
        trend: analysis.indicators.trend,
        momentum: analysis.indicators.momentum,
        volatility: analysis.indicators.volatility,
        volume: analysis.indicators.volume,
      },
      smc: {
        currentBias: analysis.smc.currentBias,
        structureEvents: analysis.smc.structureEvents.slice(-4),
        fairValueGaps: analysis.smc.fairValueGaps.slice(-3),
        orderBlocks: analysis.smc.orderBlocks.slice(-3),
        liquiditySweeps: analysis.smc.liquiditySweeps.slice(-3),
        supportLevels: analysis.smc.supportLevels,
        resistanceLevels: analysis.smc.resistanceLevels,
        dealingRange: analysis.smc.dealingRange,
        fibonacci: analysis.smc.fibonacci,
      },
      derivatives: {
        openInterestUsd: analysis.derivatives.openInterestUsd,
        openInterestChange24hPct: analysis.derivatives.openInterestChange24hPct,
        fundingRatePct: analysis.derivatives.fundingRatePct,
        longShortRatio: analysis.derivatives.longShortRatio,
        takerBuySellRatio: analysis.derivatives.takerBuySellRatio,
        bidAskImbalance: analysis.derivatives.orderBook?.bidAskImbalance ?? null,
        marketRegimes: analysis.derivatives.marketRegimes,
      },
      forecasts: analysis.forecasts,
      forecast24h: analysis.forecasts.find((f) => f.horizon === '24h') ?? null,
      signal: analysis.signal,
    };

    const result = await generateCoinIntelligenceReport({
      userId: req.dbUser?.id ?? null,
      symbol: cleanSym,
      pair: analysis.asset.primaryPair,
      timeframe,
      quantContext,
      allowAi: allowAi !== false,
    });

    res.json(result);
  } catch (err) {
    console.error('AI report error:', err);
    res.status(500).json({ error: 'Failed to generate AI intelligence report.' });
  }
});

// Get saved AI reports for a symbol
app.get('/api/ai/reports/:symbol', requireAuth, async (req, res) => {
  try {
    const symbol = String(req.params.symbol || 'BTC').toUpperCase();
    const rows = await db
      .select()
      .from(aiReports)
      .where(eq(aiReports.symbol, symbol))
      .orderBy(desc(aiReports.createdAt))
      .limit(5);
    res.json(rows);
  } catch (err) {
    console.error('Error fetching saved AI reports:', err);
    res.status(500).json({ error: 'Failed to fetch saved AI reports.' });
  }
});

// 4. AI Research Terminal (Grounded Q&A against live quant data)
app.post('/api/ai/research', rateLimit(20), requireAuth, requireFeature('ai_research_engine'), async (req: AuthRequest, res) => {
  try {
    const { question, focusSymbols, allowAi = true } = req.body as {
      question?: string;
      focusSymbols?: string[];
      allowAi?: boolean;
    };
    if (allowAi !== false && req.dbUser) {
      const perms = await resolveUserPermissions(req.dbUser);
      if (!perms.isAdmin && perms.dailyAiUsed >= perms.dailyAiLimit) {
        return res.status(429).json({
          error: `Daily AI request quota (${perms.dailyAiUsed}/${perms.dailyAiLimit}) reached for your ${perms.package.name} package. Upgrade to Pro or VIP for higher limits.`,
          code: 'AI_QUOTA_EXCEEDED',
        });
      }
    }
    if (!question || typeof question !== 'string' || question.trim().length < 3) {
      return res.status(400).json({ error: 'Please enter a valid research question.' });
    }

    const { summaries, overview } = await getMarketQuantSummary(false);

    // Extract any explicitly mentioned symbols from question + focusSymbols
    const mentioned = new Set<string>(
      (focusSymbols || []).map((s) => s.toUpperCase())
    );
    for (const s of summaries.slice(0, 35)) {
      if (new RegExp(`\\b${s.asset.symbol}\\b`, 'i').test(question)) {
        mentioned.add(s.asset.symbol);
      }
    }

    if (mentioned.size === 0) {
      mentioned.add('BTC');
      mentioned.add('ETH');
    }

    const deepSnapshots: Record<string, unknown> = {};
    for (const sym of Array.from(mentioned).slice(0, 3)) {
      const deep = await analyzeCoinDeep(sym, '1h');
      if (deep) {
        deepSnapshots[sym] = {
          price: deep.asset.currentPrice,
          change24hPct: deep.asset.change24hPct,
          multiTimeframeConfluence: deep.multiTimeframeConfluence,
          rsi14: deep.indicators.momentum.rsi14,
          macd: deep.indicators.trend.macd,
          supertrend: deep.indicators.trend.supertrend,
          smcBias: deep.smc.currentBias,
          dealingRange: deep.smc.dealingRange,
          supportLevels: deep.smc.supportLevels,
          resistanceLevels: deep.smc.resistanceLevels,
          derivatives: {
            openInterestUsd: deep.derivatives.openInterestUsd,
            openInterestChange24hPct: deep.derivatives.openInterestChange24hPct,
            fundingRatePct: deep.derivatives.fundingRatePct,
            longShortRatio: deep.derivatives.longShortRatio,
            regimes: deep.derivatives.marketRegimes,
          },
          forecasts: deep.forecasts,
          signal: deep.signal,
        };
      }
    }

    const marketSnapshot = {
      overview,
      top25Coins: summaries.slice(0, 25).map((s) => ({
        symbol: s.asset.symbol,
        name: s.asset.name,
        price: s.asset.currentPrice,
        marketCap: s.asset.marketCap,
        volume24h: s.asset.volume24h,
        change24hPct: s.asset.change24hPct,
        rsi14: s.rsi14,
        trend: s.trend,
        signal: s.signal.label,
        signalScore: s.signal.score,
        forecast24hPct: s.forecast24h?.expectedChangePct ?? null,
        bullishProb: s.forecast24h?.bullishProb ?? null,
        bearishProb: s.forecast24h?.bearishProb ?? null,
        scannerFlags: s.scannerFlags,
      })),
      deepCoinAnalysis: deepSnapshots,
    };

    const response = await runAiResearchQuery({
      userId: req.dbUser?.id ?? null,
      question: question.trim(),
      marketSnapshot,
      allowAi: allowAi !== false,
    });

    res.json(response);
  } catch (err) {
    console.error('AI research error:', err);
    res.status(500).json({ error: 'Failed to process AI research query.' });
  }
});

// 5. Authenticated User Routes: Watchlists, Alerts, Notifications, Settings & Usage Logs
// ============================================================================
// WATCHLISTS, ALERTS, NOTIFICATIONS & SEND-SETUP (modular router: /server/routes/alerts.ts)
// ============================================================================
registerAlertsRoutes(app, {
  requireAuth,
  requireFeature,
  rateLimit,
  resolveUserPermissions,
  sanitizeStockTicker,
  getStockMarketSummary,
  getMarketQuantSummary,
  getFullStockAnalysis,
  fetchAlphaTokenPrediction,
  analyzeCoinDeep,
  evaluateActiveAlerts,
  sendPriceAlertEmail,
  dispatchAlertToExternalChannels,
});

// Phase 2 & 3 & 4 Routes: Delivery Channels, Web Push VAPID, Catalysts, Portfolio Sync, Self-Serve Billing & Referrals
app.get('/api/catalysts', requireAuth, async (_req, res) => {
  try {
    res.json(getUpcomingMacroAndCryptoCatalysts(Date.now(), getCachedStockEarningsFeed()));
  } catch (err) {
    console.error('Catalysts error:', err);
    res.status(500).json({ error: 'Failed to load macro & crypto catalyst calendar.' });
  }
});

app.get('/api/push/vapid-key', requireAuth, async (_req, res) => {
  try {
    const publicKey = await getPublicVapidKey();
    res.json({ publicKey });
  } catch (err) {
    console.error('VAPID key error:', err);
    res.status(500).json({ error: 'Failed to load Web Push public key.' });
  }
});

app.post('/api/push/subscribe', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { endpoint, keys } = (req.body ?? {}) as {
      endpoint?: string;
      keys?: { p256dh?: string; auth?: string };
    };
    const saveRes = await saveUserPushSubscription({
      userId: req.dbUser!.id,
      endpoint: String(endpoint || ''),
      keys: {
        p256dh: String(keys?.p256dh || ''),
        auth: String(keys?.auth || ''),
      },
      userAgent: String(req.headers['user-agent'] || ''),
    });
    if (!saveRes.ok) {
      return res.status(400).json({ error: saveRes.error });
    }
    await db
      .insert(userSettings)
      .values({
        userId: req.dbUser!.id,
        signalWeights: DEFAULT_SIGNAL_WEIGHTS,
        pushAlertsEnabled: true,
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: { pushAlertsEnabled: true, updatedAt: new Date() },
      });
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error('Push subscribe error:', err);
    res.status(500).json({ error: 'Failed to register Web Push subscription.' });
  }
});

app.post('/api/push/unsubscribe', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { endpoint } = (req.body ?? {}) as { endpoint?: string };
    if (endpoint) {
      await removeUserPushSubscription(req.dbUser!.id, String(endpoint));
    }
    res.json({ ok: true });
  } catch (err) {
    console.error('Push unsubscribe error:', err);
    res.status(500).json({ error: 'Failed to remove Web Push subscription.' });
  }
});

app.post('/api/push/test', requireAuth, rateLimit(8), async (req: AuthRequest, res) => {
  try {
    const pushRes = await sendWebPushToUser(req.dbUser!.id, {
      title: 'Qubrix Terminal Test Push',
      body: 'Background Web Push alerts are verified and active on this browser.',
      symbol: 'BTC',
    });
    if (pushRes.sent === 0) {
      return res.status(400).json({
        error: 'No active Web Push subscription found for this browser. Enable Desktop Browser Push first.',
      });
    }
    res.json({ ok: true, ...pushRes });
  } catch (err) {
    console.error('Push test error:', err);
    res.status(500).json({ error: 'Failed to dispatch test Web Push notification.' });
  }
});

app.get('/api/account/channels', requireAuth, async (req: AuthRequest, res) => {
  try {
    const config = await getUserChannelConfig(req.dbUser!.id);
    res.json(config);
  } catch (err) {
    console.error('Account channels GET error:', err);
    res.status(500).json({ error: 'Failed to load delivery channel settings.' });
  }
});

app.put('/api/account/channels', requireAuth, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as {
      telegramBotToken?: string;
      clearTelegramToken?: boolean;
      telegramChatId?: string;
      discordWebhookUrl?: string;
      clearDiscordWebhook?: boolean;
      channelAlertsEnabled?: boolean;
      pushAlertsEnabled?: boolean;
      customConsensusTimeframes?: string[];
      maxPortfolioHeatPct?: number;
    };
    const result = await updateUserChannelConfig(req.dbUser!.id, body);
    if (!result.ok) {
      return res.status(400).json({ error: result.error || 'Failed to update channel settings.' });
    }
    res.json(result.config);
  } catch (err) {
    console.error('Account channels PUT error:', err);
    res.status(500).json({ error: 'Failed to save delivery channel settings.' });
  }
});

app.post('/api/account/channels/test', requireAuth, rateLimit(8), async (req: AuthRequest, res) => {
  try {
    const resDispatch = await dispatchAlertToExternalChannels({
      userId: req.dbUser!.id,
      symbol: 'BTC',
      title: 'Qubrix Terminal Test Alert',
      message: 'Your external Telegram / Discord real-time signal pipeline is verified and operational.',
      forceDispatch: true,
    });
    if (!resDispatch.discordSent && !resDispatch.telegramSent && resDispatch.errors.length > 0) {
      return res.status(400).json({ error: resDispatch.errors.join(' | '), ...resDispatch });
    }
    if (!resDispatch.discordSent && !resDispatch.telegramSent) {
      return res.status(400).json({ error: 'Configure and save a Discord Webhook or Telegram Bot first.' });
    }
    res.json({ ok: true, ...resDispatch });
  } catch (err) {
    console.error('Channel test error:', err);
    res.status(500).json({ error: 'Failed to send test alert.' });
  }
});

app.get('/api/portfolio/connections', requireAuth, requireFeature('paper_trading_journal'), async (req: AuthRequest, res) => {
  try {
    const connections = await listUserExchangeConnections(req.dbUser!.id);
    res.json({ connections });
  } catch (err) {
    console.error('Portfolio connections GET error:', err);
    res.status(500).json({ error: 'Failed to load portfolio connections.' });
  }
});

app.post('/api/portfolio/connections', requireAuth, requireFeature('paper_trading_journal'), rateLimit(10), async (req: AuthRequest, res) => {
  try {
    const { provider, label, apiKey, apiSecret, isTestnet } = (req.body ?? {}) as {
      provider?: 'binance' | 'bybit' | 'alpaca';
      label?: string;
      apiKey?: string;
      apiSecret?: string;
      isTestnet?: boolean;
    };
    if (!provider || !['binance', 'bybit', 'alpaca'].includes(provider)) {
      return res.status(400).json({ error: 'Provider must be binance, bybit, or alpaca.' });
    }
    if (!apiKey || !apiSecret) {
      return res.status(400).json({ error: 'Read-only API Key and API Secret are required.' });
    }
    const result = await createAndSyncExchangeConnection({
      userId: req.dbUser!.id,
      provider,
      label,
      apiKey,
      apiSecret,
      isTestnet: Boolean(isTestnet),
    });
    if (!result.ok && !result.connection) {
      return res.status(400).json({ error: result.error || 'Unable to save exchange connection.' });
    }
    res.status(201).json(result);
  } catch (err) {
    console.error('Portfolio connection POST error:', err);
    res.status(500).json({ error: 'Failed to link read-only exchange account.' });
  }
});

app.post('/api/portfolio/connections/:id/sync', requireAuth, requireFeature('paper_trading_journal'), rateLimit(12), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid connection ID.' });
    }
    const result = await syncExchangeConnectionById(req.dbUser!.id, id);
    if (!result.ok && !result.connection) {
      return res.status(404).json({ error: result.error || 'Connection not found.' });
    }
    res.json(result);
  } catch (err) {
    console.error('Portfolio sync error:', err);
    res.status(500).json({ error: 'Failed to sync live balances.' });
  }
});

app.delete('/api/portfolio/connections/:id', requireAuth, requireFeature('paper_trading_journal'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid connection ID.' });
    }
    const deleted = await deleteExchangeConnection(req.dbUser!.id, id);
    if (!deleted) return res.status(404).json({ error: 'Connection not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('Portfolio connection DELETE error:', err);
    res.status(500).json({ error: 'Failed to unlink exchange connection.' });
  }
});

app.get('/api/referrals/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    const summary = await getUserReferralSummary(req.dbUser!);
    res.json(summary);
  } catch (err) {
    console.error('Referrals GET error:', err);
    res.status(500).json({ error: 'Failed to load referral partner summary.' });
  }
});

app.post('/api/referrals/apply', requireAuth, rateLimit(10), async (req: AuthRequest, res) => {
  try {
    const { code } = (req.body ?? {}) as { code?: string };
    const result = await applyReferralCodeForUser(req.dbUser!, String(code || ''));
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    const summary = await getUserReferralSummary(req.dbUser!);
    res.json({ ok: true, bonusDaysGranted: result.bonusDaysGranted, summary });
  } catch (err) {
    console.error('Referrals apply error:', err);
    res.status(500).json({ error: 'Failed to apply referral code.' });
  }
});

app.get('/api/billing/rails', requireAuth, async (_req, res) => {
  try {
    const plat = await getPlatformSettings();
    res.json(
      getConfiguredPaymentRails({
        manualLinks: plat.manualPaymentLinks,
        automaticLinks: plat.automaticPaymentLinks,
        paymentGateways: plat.paymentGateways,
      })
    );
  } catch {
    res.json(getConfiguredPaymentRails());
  }
});

app.post('/api/billing/checkout', requireAuth, rateLimit(10), async (req: AuthRequest, res) => {
  try {
    const {
      targetPackageSlug,
      billingCycle = 'monthly',
      provider = 'usdc',
      railId,
      txHash,
      referenceCode,
      senderNameOrWallet,
      proofNote,
    } = (req.body ?? {}) as {
      targetPackageSlug?: PackageSlug;
      billingCycle?: 'monthly' | 'annual';
      provider?: 'stripe' | 'usdc' | 'crypto_manual' | 'manual_transfer';
      railId?: string;
      txHash?: string;
      referenceCode?: string;
      senderNameOrWallet?: string;
      proofNote?: string;
    };
    const safeProvider =
      provider === 'stripe' ||
      provider === 'manual_transfer' ||
      provider === 'crypto_manual' ||
      provider === 'usdc'
        ? provider
        : 'usdc';
    const origin = process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const result = await processSelfServeCheckout({
      userRow: req.dbUser!,
      targetPackageSlug: (targetPackageSlug || 'pro') as PackageSlug,
      billingCycle: billingCycle === 'annual' ? 'annual' : 'monthly',
      provider: safeProvider,
      railId,
      txHash,
      referenceCode,
      senderNameOrWallet,
      proofNote,
      origin,
    });
    if (!result.ok) {
      return res.status(result.statusCode || 400).json({ error: result.error });
    }
    invalidateUserByIdCache(req.dbUser!.id);
    invalidateAccessControlCaches(req.dbUser!.id);
    res.json(result);
  } catch (err) {
    console.error('Billing checkout error:', err);
    res.status(500).json({ error: 'Failed to process subscription checkout.' });
  }
});

// Paper Trading & Signal Execution Journal
app.get('/api/paper-trades', requireAuth, requireFeature('paper_trading_journal'), async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(paperTrades)
      .where(eq(paperTrades.userId, req.dbUser!.id))
      .orderBy(desc(paperTrades.openedAt));
    res.json({
      trades: rows.map((r) => ({
        ...r,
        openedAt: r.openedAt.toISOString(),
        closedAt: r.closedAt ? r.closedAt.toISOString() : null,
      })),
    });
  } catch (err) {
    console.error('Paper trades GET error:', err);
    res.status(500).json({ error: 'Failed to load paper trading journal.' });
  }
});

app.post('/api/paper-trades', requireAuth, requireFeature('paper_trading_journal'), async (req: AuthRequest, res) => {
  try {
    const {
      symbol,
      pair,
      pairSymbol,
      venue,
      assetClass,
      side,
      entryPrice,
      sizeUsd,
      leverage = 1,
      stopLoss = null,
      takeProfit = null,
      takeProfit2 = null,
      trailingBreakeven = false,
      notes = '',
    } = (req.body ?? {}) as {
      symbol?: string;
      pair?: string;
      pairSymbol?: string;
      venue?: string;
      assetClass?: string;
      side?: string;
      entryPrice?: number;
      sizeUsd?: number;
      leverage?: number;
      stopLoss?: number | null;
      takeProfit?: number | null;
      takeProfit2?: number | null;
      trailingBreakeven?: boolean;
      notes?: string;
    };

    const resolvedClass: AssetClass = assetClass === 'stock' ? 'stock' : 'crypto';
    const requiredSuiteKey: FeatureKey = resolvedClass === 'stock' ? 'stock_market_suite' : 'crypto_market_suite';
    const perms = await resolveUserPermissions(req.dbUser!);
    if (!perms.features[requiredSuiteKey]?.enabled) {
      return res.status(403).json({
        error: `${resolvedClass === 'stock' ? 'Stock' : 'Crypto'} Market Features are disabled for your account.`,
        code: 'FEATURE_LOCKED',
        featureKey: requiredSuiteKey,
      });
    }
    const cleanSym =
      resolvedClass === 'stock'
        ? sanitizeStockTicker(String(symbol || ''))
        : String(symbol || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!cleanSym || (side !== 'long' && side !== 'short')) {
      return res.status(400).json({ error: 'Valid symbol and side (long or short) are required.' });
    }
    const parsedEntry = Number(entryPrice);
    const parsedSize = Number(sizeUsd);
    const parsedLev = Math.max(1, Math.min(50, Math.round(Number(leverage) || 1)));
    if (!Number.isFinite(parsedEntry) || parsedEntry <= 0 || !Number.isFinite(parsedSize) || parsedSize <= 0) {
      return res.status(400).json({ error: 'Entry price and position size USD must be positive numbers.' });
    }
    const parsedSl = stopLoss !== null && stopLoss !== undefined && Number.isFinite(Number(stopLoss)) && Number(stopLoss) > 0
      ? Number(stopLoss)
      : null;
    const parsedTp = takeProfit !== null && takeProfit !== undefined && Number.isFinite(Number(takeProfit)) && Number(takeProfit) > 0
      ? Number(takeProfit)
      : null;
    const parsedTp2 = takeProfit2 !== null && takeProfit2 !== undefined && Number.isFinite(Number(takeProfit2)) && Number(takeProfit2) > 0
      ? Number(takeProfit2)
      : null;

    const cleanPairSym = pairSymbol ? String(pairSymbol).trim().toUpperCase().replace(/[^A-Z0-9_]/g, '') : '';
    const cleanVenue = venue ? String(venue).trim().slice(0, 32) : '';
    let resolvedPair = resolvedClass === 'stock' ? `${cleanSym}/USD` : `${cleanSym}/USDT`;
    if (resolvedClass !== 'stock') {
      if (pair && typeof pair === 'string' && pair.trim().length > 0) {
        resolvedPair = pair.trim().slice(0, 80);
        if (cleanPairSym && !resolvedPair.includes(`[${cleanPairSym}]`)) {
          resolvedPair = `${resolvedPair} [${cleanPairSym}]`.slice(0, 80);
        }
      } else if (cleanVenue || cleanPairSym) {
        const quote = cleanPairSym.endsWith('USDC') ? 'USDC' : 'USDT';
        resolvedPair = `${cleanSym}/${quote}${cleanVenue ? ` · ${cleanVenue}` : ''}${cleanPairSym ? ` [${cleanPairSym}]` : ''}`.slice(0, 80);
      }
    }

    const quantity = (parsedSize * parsedLev) / parsedEntry;

    const [created] = await db
      .insert(paperTrades)
      .values({
        userId: req.dbUser!.id,
        assetClass: resolvedClass,
        symbol: cleanSym,
        pair: resolvedPair,
        side,
        entryPrice: parsedEntry,
        sizeUsd: parsedSize,
        leverage: parsedLev,
        quantity,
        stopLoss: parsedSl,
        initialStopLoss: parsedSl,
        takeProfit: parsedTp,
        takeProfit2: parsedTp2,
        trailingBreakeven: Boolean(trailingBreakeven),
        status: 'open',
        notes: String(notes || '').trim().slice(0, 500),
      })
      .returning();

    res.status(201).json({
      ...created,
      openedAt: created.openedAt.toISOString(),
      closedAt: null,
    });
  } catch (err) {
    console.error('Create paper trade error:', err);
    res.status(500).json({ error: 'Failed to open paper trade.' });
  }
});

app.patch('/api/paper-trades/:id', requireAuth, requireFeature('paper_trading_journal'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid trade ID.' });
    }
    const [existing] = await db
      .select()
      .from(paperTrades)
      .where(and(eq(paperTrades.id, id), eq(paperTrades.userId, req.dbUser!.id)))
      .limit(1);
    if (!existing) return res.status(404).json({ error: 'Paper trade not found.' });
    if (existing.status === 'closed') {
      return res.status(400).json({ error: 'Closed paper trades cannot be modified.' });
    }
    const { stopLoss, takeProfit, takeProfit2, trailingBreakeven } = (req.body ?? {}) as {
      stopLoss?: number | null;
      takeProfit?: number | null;
      takeProfit2?: number | null;
      trailingBreakeven?: boolean;
    };
    const [updated] = await db
      .update(paperTrades)
      .set({
        ...(stopLoss !== undefined ? { stopLoss: stopLoss && Number(stopLoss) > 0 ? Number(stopLoss) : null } : {}),
        ...(takeProfit !== undefined ? { takeProfit: takeProfit && Number(takeProfit) > 0 ? Number(takeProfit) : null } : {}),
        ...(takeProfit2 !== undefined ? { takeProfit2: takeProfit2 && Number(takeProfit2) > 0 ? Number(takeProfit2) : null } : {}),
        ...(typeof trailingBreakeven === 'boolean' ? { trailingBreakeven } : {}),
      })
      .where(and(eq(paperTrades.id, id), eq(paperTrades.userId, req.dbUser!.id)))
      .returning();
    res.json({
      ...updated,
      openedAt: updated.openedAt.toISOString(),
      closedAt: updated.closedAt ? updated.closedAt.toISOString() : null,
    });
  } catch (err) {
    console.error('Update paper trade error:', err);
    res.status(500).json({ error: 'Failed to update paper trade.' });
  }
});

app.patch('/api/paper-trades/:id/close', requireAuth, requireFeature('paper_trading_journal'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { exitPrice } = (req.body ?? {}) as { exitPrice?: number };
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid trade ID.' });
    }
    const [existing] = await db
      .select()
      .from(paperTrades)
      .where(and(eq(paperTrades.id, id), eq(paperTrades.userId, req.dbUser!.id)))
      .limit(1);
    if (!existing) {
      return res.status(404).json({ error: 'Paper trade not found.' });
    }
    if (existing.status === 'closed') {
      return res.status(400).json({ error: 'Trade is already closed.' });
    }

    let resolvedExit = Number(exitPrice);
    if (!Number.isFinite(resolvedExit) || resolvedExit <= 0) {
      if (existing.assetClass === 'stock') {
        const liveSpot = getCachedStockSpotPriceMap().get(existing.symbol);
        if (typeof liveSpot === 'number' && liveSpot > 0) {
          resolvedExit = liveSpot;
        } else {
          const latest = await fetchStockCandles(existing.symbol, '1h', 10).catch(() => null);
          if (latest?.meta.currentPrice) resolvedExit = latest.meta.currentPrice;
        }
      } else {
        const hints = parseAlphaTradeHints(existing.pair, existing.notes);
        const alphaMap = hints.isAlpha
          ? await getAlphaLiveSpotMap().catch(() => new Map<string, number>())
          : undefined;
        const resolvedSpot = resolvePaperTradeLiveSpot({
          symbol: existing.symbol,
          assetClass: existing.assetClass,
          pair: existing.pair,
          notes: existing.notes,
          entryPrice: existing.entryPrice,
          cryptoSpotMap: getCachedSpotPriceMap(),
          stockSpotMap: getCachedStockSpotPriceMap(),
          alphaSpotMap: alphaMap,
        });
        if (resolvedSpot && resolvedSpot > 0) {
          resolvedExit = resolvedSpot;
        } else if (!alphaMap) {
          const fallbackAlphaMap = await getAlphaLiveSpotMap().catch(() => new Map<string, number>());
          const fbSpot = resolvePaperTradeLiveSpot({
            symbol: existing.symbol,
            assetClass: existing.assetClass,
            pair: existing.pair,
            notes: existing.notes,
            entryPrice: existing.entryPrice,
            cryptoSpotMap: getCachedSpotPriceMap(),
            stockSpotMap: getCachedStockSpotPriceMap(),
            alphaSpotMap: fallbackAlphaMap,
          });
          if (fbSpot && fbSpot > 0) resolvedExit = fbSpot;
        }
      }
    }
    if (!Number.isFinite(resolvedExit) || resolvedExit <= 0) {
      return res.status(400).json({ error: 'Valid positive exitPrice is required.' });
    }

    const side = existing.side === 'short' ? 'short' : 'long';
    const priceMovePct =
      side === 'long'
        ? ((resolvedExit - existing.entryPrice) / existing.entryPrice) * 100
        : ((existing.entryPrice - resolvedExit) / existing.entryPrice) * 100;
    let realizedPnlPct = Number((priceMovePct * existing.leverage).toFixed(2));
    let realizedPnlUsd = Number(((existing.sizeUsd * realizedPnlPct) / 100).toFixed(2));

    if ((existing.partialClosedPct || 0) >= 50 && existing.takeProfit) {
      const tp1MovePct =
        side === 'long'
          ? ((existing.takeProfit - existing.entryPrice) / existing.entryPrice) * 100
          : ((existing.entryPrice - existing.takeProfit) / existing.entryPrice) * 100;
      const blendedMove = (tp1MovePct + priceMovePct) / 2;
      realizedPnlPct = Number((blendedMove * existing.leverage).toFixed(2));
      realizedPnlUsd = Number(((existing.sizeUsd * realizedPnlPct) / 100).toFixed(2));
    }

    const realizedRMultiple = computeRealizedRMultiple({
      side,
      entryPrice: existing.entryPrice,
      exitPrice: resolvedExit,
      initialStopLoss: existing.initialStopLoss ?? existing.stopLoss,
    });

    const [updated] = await db
      .update(paperTrades)
      .set({
        status: 'closed',
        exitPrice: resolvedExit,
        realizedPnlUsd,
        realizedPnlPct,
        realizedRMultiple,
        closeReason: 'manual',
        closedAt: new Date(),
      })
      .where(and(eq(paperTrades.id, id), eq(paperTrades.userId, req.dbUser!.id)))
      .returning();

    res.json({
      ...updated,
      openedAt: updated.openedAt.toISOString(),
      closedAt: updated.closedAt ? updated.closedAt.toISOString() : null,
    });
  } catch (err) {
    console.error('Close paper trade error:', err);
    res.status(500).json({ error: 'Failed to close paper trade.' });
  }
});

app.delete('/api/paper-trades/:id', requireAuth, requireFeature('paper_trading_journal'), async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid trade ID.' });
    }
    const [deleted] = await db
      .delete(paperTrades)
      .where(and(eq(paperTrades.id, id), eq(paperTrades.userId, req.dbUser!.id)))
      .returning({ id: paperTrades.id });
    if (!deleted) return res.status(404).json({ error: 'Paper trade not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete paper trade error:', err);
    res.status(500).json({ error: 'Failed to delete paper trade.' });
  }
});

// Multi-Asset Walk-Forward Strategy Backtester
app.post(
  '/api/quant/multi-backtest',
  requireAuth,
  requireAnyFeature(['backtesting_lab', 'crypto_market_suite', 'stock_market_suite']),
  rateLimit(12),
  async (req: AuthRequest, res) => {
    try {
      const { symbols, weights, forwardBars = 12 } = (req.body ?? {}) as {
        symbols?: Array<{ symbol: string; assetClass: 'crypto' | 'stock' }>;
        weights?: SignalWeights;
        forwardBars?: number;
      };
      const list = Array.isArray(symbols) ? symbols.slice(0, 10) : [];
      if (list.length === 0) {
        return res.status(400).json({ error: 'Select at least 1 Crypto or Stock symbol to backtest.' });
      }
      const w: SignalWeights = { ...DEFAULT_SIGNAL_WEIGHTS, ...(weights ?? {}) };
      const fwdBars = Math.max(4, Math.min(48, Math.round(Number(forwardBars) || 12)));

      const rows = (
        await Promise.all(
          list.map(async (item): Promise<MultiAssetBacktestRow | null> => {
            const cls = item.assetClass === 'stock' ? 'stock' : 'crypto';
            const cleanSym =
              cls === 'stock'
                ? sanitizeStockTicker(String(item.symbol || ''))
                : String(item.symbol || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
            if (!cleanSym) return null;

            const candles =
              cls === 'stock'
                ? (await fetchStockCandles(cleanSym, '1h', 240).catch(() => null))?.candles ?? []
                : (await fetchCandles(cleanSym, '1h', 240).catch(() => null))?.candles ?? [];

            if (candles.length < 48 + fwdBars) return null;

            const returns: number[] = [];
            let equity = 1;
            let peak = 1;
            let maxDd = 0;

            for (let i = 26; i < candles.length - fwdBars; i += Math.max(2, Math.floor(fwdBars / 2))) {
              const slice = candles.slice(i - 20, i + 1);
              const closes = slice.map((c) => c.close);
              const cNow = closes[closes.length - 1];
              const smaFast = closes.slice(-5).reduce((a, b) => a + b, 0) / 5;
              const smaSlow = closes.reduce((a, b) => a + b, 0) / closes.length;
              const tech = Math.max(-1, Math.min(1, ((smaFast - smaSlow) / Math.max(1e-9, smaSlow)) * 35));

              const hi = Math.max(...slice.map((c) => c.high));
              const lo = Math.min(...slice.map((c) => c.low));
              const rangePos = hi > lo ? ((cNow - lo) / (hi - lo)) * 2 - 1 : 0;

              let upVol = 0;
              let dnVol = 0;
              for (const c of slice) {
                if (c.close >= c.open) upVol += c.volume;
                else dnVol += c.volume;
              }
              const vol = upVol + dnVol > 0 ? (upVol - dnVol) / (upVol + dnVol) : 0;
              const roc = closes[0] > 0 ? ((cNow - closes[0]) / closes[0]) * 18 : 0;
              const forecast = Math.max(-1, Math.min(1, roc));
              const last = slice[slice.length - 1];
              const wickBody =
                last.high - last.low > 0
                  ? (last.close - (last.high + last.low) / 2) / ((last.high - last.low) / 2)
                  : 0;

              const score =
                (tech * w.technical +
                  rangePos * w.structure +
                  forecast * w.forecast +
                  wickBody * w.derivatives +
                  vol * w.volume) /
                Math.max(1, 100 - w.sentiment);

              if (Math.abs(score) >= 0.14) {
                const fwd = candles[i + fwdBars].close;
                const rawRet = (fwd - cNow) / Math.max(1e-9, cNow);
                const dirRet = score >= 0 ? rawRet : -rawRet;
                returns.push(dirRet);
                equity *= 1 + dirRet;
                if (equity > peak) peak = equity;
                const dd = peak > 0 ? ((peak - equity) / peak) * 100 : 0;
                if (dd > maxDd) maxDd = dd;
              }
            }

            if (returns.length === 0) {
              return {
                symbol: cleanSym,
                assetClass: cls,
                tradesCount: 0,
                winRatePct: 0,
                totalReturnPct: 0,
                maxDrawdownPct: 0,
                sharpe: 0,
                avgRMultiple: 0,
              };
            }

            const wins = returns.filter((r) => r > 0).length;
            const mean = returns.reduce((a, b) => a + b, 0) / returns.length;
            const variance =
              returns.reduce((a, b) => a + (b - mean) * (b - mean), 0) / Math.max(1, returns.length - 1);
            const std = Math.sqrt(variance);
            const sharpe = std > 1e-9 ? (mean / std) * Math.sqrt(returns.length) : 0;
            const lossReturns = returns.filter((r) => r < 0);
            const avgLoss =
              lossReturns.length > 0
                ? Math.abs(lossReturns.reduce((a, b) => a + b, 0) / lossReturns.length)
                : Math.max(0.008, std);
            const avgRMultiple = avgLoss > 1e-9 ? mean / avgLoss : 0;

            return {
              symbol: cleanSym,
              assetClass: cls,
              tradesCount: returns.length,
              winRatePct: Number(((wins / returns.length) * 100).toFixed(1)),
              totalReturnPct: Number(((equity - 1) * 100).toFixed(2)),
              maxDrawdownPct: Number(maxDd.toFixed(2)),
              sharpe: Number(sharpe.toFixed(2)),
              avgRMultiple: Number(avgRMultiple.toFixed(2)),
            };
          })
        )
      ).filter((r): r is MultiAssetBacktestRow => r !== null);

      const count = Math.max(1, rows.length);
      const portfolio = {
        avgWinRatePct: Number((rows.reduce((a, b) => a + b.winRatePct, 0) / count).toFixed(1)),
        avgTotalReturnPct: Number((rows.reduce((a, b) => a + b.totalReturnPct, 0) / count).toFixed(2)),
        worstDrawdownPct: Number(Math.max(0, ...rows.map((r) => r.maxDrawdownPct)).toFixed(2)),
        avgSharpe: Number((rows.reduce((a, b) => a + b.sharpe, 0) / count).toFixed(2)),
        avgRMultiple: Number((rows.reduce((a, b) => a + b.avgRMultiple, 0) / count).toFixed(2)),
      };

      res.json({ rows, portfolio, forwardBars: fwdBars });
    } catch (err) {
      console.error('Multi-asset backtest error:', err);
      res.status(500).json({ error: 'Failed to run multi-asset strategy backtest.' });
    }
  }
);

// Saved Screener Filter Presets + Auto-Alerts
app.get('/api/screener-presets', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(screenerPresets)
      .where(eq(screenerPresets.userId, req.dbUser!.id))
      .orderBy(desc(screenerPresets.updatedAt));
    res.json({
      presets: rows.map((r) => ({
        id: r.id,
        name: r.name,
        filters: r.filtersJson,
        alertEnabled: Boolean(r.alertEnabled),
        lastAlertAt: r.lastAlertAt ? r.lastAlertAt.toISOString() : null,
        lastMatchedSymbols: Array.isArray(r.lastMatchedSymbols) ? r.lastMatchedSymbols : [],
        createdAt: r.createdAt.toISOString(),
        updatedAt: r.updatedAt.toISOString(),
      })),
    });
  } catch (err) {
    console.error('Screener presets GET error:', err);
    res.status(500).json({ error: 'Failed to load screener presets.' });
  }
});

app.post('/api/screener-presets', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { name, filters, alertEnabled = false } = (req.body ?? {}) as {
      name?: string;
      filters?: Record<string, unknown>;
      alertEnabled?: boolean;
    };
    const cleanName = String(name || '').trim().slice(0, 60);
    if (!cleanName || !filters || typeof filters !== 'object' || Array.isArray(filters)) {
      return res.status(400).json({ error: 'Preset name and filters object are required.' });
    }
    const existingCount = await db
      .select({ id: screenerPresets.id })
      .from(screenerPresets)
      .where(eq(screenerPresets.userId, req.dbUser!.id));
    if (existingCount.length >= 25) {
      return res.status(400).json({ error: 'Maximum of 25 saved presets reached. Delete an unused preset first.' });
    }
    const [created] = await db
      .insert(screenerPresets)
      .values({
        userId: req.dbUser!.id,
        name: cleanName,
        filtersJson: filters,
        alertEnabled: Boolean(alertEnabled),
      })
      .returning();
    res.status(201).json({
      id: created.id,
      name: created.name,
      filters: created.filtersJson,
      alertEnabled: Boolean(created.alertEnabled),
      lastAlertAt: created.lastAlertAt ? created.lastAlertAt.toISOString() : null,
      lastMatchedSymbols: [],
      createdAt: created.createdAt.toISOString(),
      updatedAt: created.updatedAt.toISOString(),
    });
  } catch (err) {
    console.error('Create screener preset error:', err);
    res.status(500).json({ error: 'Failed to save screener preset.' });
  }
});

app.patch('/api/screener-presets/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { alertEnabled } = (req.body ?? {}) as { alertEnabled?: boolean };
    if (!Number.isFinite(id) || id <= 0 || typeof alertEnabled !== 'boolean') {
      return res.status(400).json({ error: 'Valid preset ID and boolean alertEnabled are required.' });
    }
    const [updated] = await db
      .update(screenerPresets)
      .set({ alertEnabled, updatedAt: new Date() })
      .where(and(eq(screenerPresets.id, id), eq(screenerPresets.userId, req.dbUser!.id)))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Preset not found.' });
    res.json({
      id: updated.id,
      name: updated.name,
      filters: updated.filtersJson,
      alertEnabled: Boolean(updated.alertEnabled),
      lastAlertAt: updated.lastAlertAt ? updated.lastAlertAt.toISOString() : null,
      lastMatchedSymbols: Array.isArray(updated.lastMatchedSymbols) ? updated.lastMatchedSymbols : [],
      createdAt: updated.createdAt.toISOString(),
      updatedAt: updated.updatedAt.toISOString(),
    });
  } catch (err) {
    console.error('Patch screener preset error:', err);
    res.status(500).json({ error: 'Failed to update screener preset.' });
  }
});

app.delete('/api/screener-presets/:id', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id) || id <= 0) {
      return res.status(400).json({ error: 'Invalid preset ID.' });
    }
    const [deleted] = await db
      .delete(screenerPresets)
      .where(and(eq(screenerPresets.id, id), eq(screenerPresets.userId, req.dbUser!.id)))
      .returning({ id: screenerPresets.id });
    if (!deleted) return res.status(404).json({ error: 'Preset not found.' });
    res.json({ ok: true });
  } catch (err) {
    console.error('Delete screener preset error:', err);
    res.status(500).json({ error: 'Failed to delete preset.' });
  }
});

// User Signal Weight & Refresh Settings + AI Token Usage
app.get('/api/settings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [row] = await db
      .select()
      .from(userSettings)
      .where(eq(userSettings.userId, req.dbUser!.id));
    const usage = await db
      .select()
      .from(apiUsageLogs)
      .where(eq(apiUsageLogs.userId, req.dbUser!.id))
      .orderBy(desc(apiUsageLogs.createdAt))
      .limit(20);

    res.json({
      settings: row
        ? {
            signalWeights: row.signalWeights,
            refreshIntervalSec: row.refreshIntervalSec,
            neutralThresholdFactor: row.neutralThresholdFactor,
            customConsensusTimeframes: normalizeConsensusTimeframes(row.customConsensusTimeframes),
            maxPortfolioHeatPct: Number(row.maxPortfolioHeatPct || 6),
          }
        : {
            signalWeights: getCachedMlCalibration().adaptiveWeights ?? DEFAULT_SIGNAL_WEIGHTS,
            refreshIntervalSec: 60,
            neutralThresholdFactor: 0.35,
            customConsensusTimeframes: ['15m', '1h', '2h', '4h', '6h', '1d'],
            maxPortfolioHeatPct: 6,
          },
      usageLogs: usage,
    });
  } catch (err) {
    console.error('Settings GET error:', err);
    res.status(500).json({ error: 'Failed to load settings.' });
  }
});

app.put('/api/settings', requireAuth, requireFeature('custom_quant_weights'), async (req: AuthRequest, res) => {
  try {
    const {
      signalWeights,
      refreshIntervalSec = 60,
      neutralThresholdFactor = 0.35,
      customConsensusTimeframes,
      maxPortfolioHeatPct,
    } = req.body as {
      signalWeights?: SignalWeights;
      refreshIntervalSec?: number;
      neutralThresholdFactor?: number;
      customConsensusTimeframes?: string[];
      maxPortfolioHeatPct?: number;
    };
    const weights = signalWeights ?? DEFAULT_SIGNAL_WEIGHTS;
    const cleanTfs =
      customConsensusTimeframes !== undefined
        ? normalizeConsensusTimeframes(customConsensusTimeframes)
        : undefined;
    const cleanHeat =
      typeof maxPortfolioHeatPct === 'number' && Number.isFinite(maxPortfolioHeatPct)
        ? Math.max(1, Math.min(25, Number(maxPortfolioHeatPct)))
        : undefined;

    const [updated] = await db
      .insert(userSettings)
      .values({
        userId: req.dbUser!.id,
        signalWeights: weights,
        refreshIntervalSec: Math.max(15, Math.min(600, Number(refreshIntervalSec))),
        neutralThresholdFactor: Math.max(0.1, Math.min(1.0, Number(neutralThresholdFactor))),
        ...(cleanTfs ? { customConsensusTimeframes: cleanTfs } : {}),
        ...(cleanHeat !== undefined ? { maxPortfolioHeatPct: cleanHeat } : {}),
      })
      .onConflictDoUpdate({
        target: userSettings.userId,
        set: {
          signalWeights: weights,
          refreshIntervalSec: Math.max(15, Math.min(600, Number(refreshIntervalSec))),
          neutralThresholdFactor: Math.max(0.1, Math.min(1.0, Number(neutralThresholdFactor))),
          ...(cleanTfs ? { customConsensusTimeframes: cleanTfs } : {}),
          ...(cleanHeat !== undefined ? { maxPortfolioHeatPct: cleanHeat } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    res.json({
      signalWeights: updated.signalWeights,
      refreshIntervalSec: updated.refreshIntervalSec,
      neutralThresholdFactor: updated.neutralThresholdFactor,
      customConsensusTimeframes: normalizeConsensusTimeframes(updated.customConsensusTimeframes),
      maxPortfolioHeatPct: Number(updated.maxPortfolioHeatPct || 6),
    });
  } catch (err) {
    console.error('Settings PUT error:', err);
    res.status(500).json({ error: 'Failed to save settings.' });
  }
});

// ============================================================================
// BUSINESS OPERATING SYSTEM (BOS), HRM, REAL-TIME CHAT & QUESTIONNAIRES
// ============================================================================

// --- Business Operating System (BOS) ---
app.get('/api/bos/overview', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const overview = await getBosOverview(req.dbUser?.email);
    res.json(overview);
  } catch (err) {
    console.error('BOS overview GET error:', err);
    res.status(500).json({ error: 'Failed to load Business Operating System overview.' });
  }
});

app.post('/api/bos/departments', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { code, name, leadName, leadEmail, budgetUsd, headcountTarget, description } =
      req.body as Record<string, unknown>;
    if (!String(code || '').trim() || !String(name || '').trim()) {
      return res.status(400).json({ error: 'Department code and name are required.' });
    }
    const department = await createBosDepartment({
      code: String(code),
      name: String(name),
      leadName: leadName ? String(leadName) : undefined,
      leadEmail: leadEmail ? String(leadEmail) : undefined,
      budgetUsd: Number(budgetUsd || 0),
      headcountTarget: Number(headcountTarget || 1),
      description: description ? String(description) : undefined,
    });
    res.json({ department });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create department.' });
  }
});

app.post('/api/bos/okrs', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { objective, keyResult, department, ownerEmail, quarter, targetValue, currentValue, unit, status } =
      req.body as Record<string, unknown>;
    if (!String(objective || '').trim() || !String(keyResult || '').trim()) {
      return res.status(400).json({ error: 'Objective and key result are required.' });
    }
    const okr = await createBosOkr({
      objective: String(objective),
      keyResult: String(keyResult),
      department: department ? String(department) : undefined,
      ownerEmail: ownerEmail ? String(ownerEmail) : req.dbUser?.email,
      quarter: quarter ? String(quarter) : undefined,
      targetValue: Number(targetValue ?? 100),
      currentValue: Number(currentValue ?? 0),
      unit: unit ? String(unit) : undefined,
      status: status as BosOkrStatus | undefined,
    });
    res.json({ okr });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create OKR.' });
  }
});

app.patch('/api/bos/okrs/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const body = req.body as Record<string, unknown>;
    const okr = await updateBosOkr(id, {
      currentValue: body.currentValue !== undefined ? Number(body.currentValue) : undefined,
      targetValue: body.targetValue !== undefined ? Number(body.targetValue) : undefined,
      status: body.status as BosOkrStatus | undefined,
      objective: body.objective ? String(body.objective) : undefined,
      keyResult: body.keyResult ? String(body.keyResult) : undefined,
    });
    if (!okr) return res.status(404).json({ error: 'OKR not found.' });
    res.json({ okr });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update OKR.' });
  }
});

app.delete('/api/bos/okrs/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await deleteBosOkr(Number(req.params.id));
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete OKR.' });
  }
});

app.post('/api/bos/tasks', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const { title, description, department, assigneeEmail, priority, status, dueDate, okrId } =
      req.body as Record<string, unknown>;
    if (!String(title || '').trim()) {
      return res.status(400).json({ error: 'Task title is required.' });
    }
    const task = await createBosTask({
      title: String(title),
      description: description ? String(description) : undefined,
      department: department ? String(department) : undefined,
      assigneeEmail: assigneeEmail ? String(assigneeEmail) : undefined,
      priority: priority as BosTaskPriority | undefined,
      status: status as BosTaskStatus | undefined,
      dueDate: dueDate ? String(dueDate) : undefined,
      okrId: okrId ? Number(okrId) : null,
      createdByEmail: req.dbUser!.email,
    });
    res.json({ task });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create task.' });
  }
});

app.patch('/api/bos/tasks/:id', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const body = req.body as Record<string, unknown>;
    const task = await updateBosTask(id, {
      status: body.status as BosTaskStatus | undefined,
      priority: body.priority as BosTaskPriority | undefined,
      assigneeEmail: body.assigneeEmail !== undefined ? String(body.assigneeEmail) : undefined,
      title: body.title !== undefined ? String(body.title) : undefined,
      description: body.description !== undefined ? String(body.description) : undefined,
      dueDate: body.dueDate !== undefined ? String(body.dueDate) : undefined,
    });
    if (!task) return res.status(404).json({ error: 'Task not found.' });
    res.json({ task });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update task.' });
  }
});

app.delete('/api/bos/tasks/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await deleteBosTask(Number(req.params.id));
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete task.' });
  }
});

app.post('/api/bos/sops', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { title, department, category, version, status, content } = req.body as Record<string, unknown>;
    if (!String(title || '').trim() || !String(content || '').trim()) {
      return res.status(400).json({ error: 'SOP title and content are required.' });
    }
    const sop = await createBosSop({
      title: String(title),
      department: department ? String(department) : undefined,
      category: category ? String(category) : undefined,
      version: version ? String(version) : undefined,
      status: status as BosSopStatus | undefined,
      content: String(content),
      ownerEmail: req.dbUser!.email,
    });
    res.json({ sop });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create SOP.' });
  }
});

app.patch('/api/bos/sops/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const body = req.body as Record<string, unknown>;
    const sop = await updateBosSop(id, {
      title: body.title ? String(body.title) : undefined,
      department: body.department ? String(body.department) : undefined,
      category: body.category ? String(body.category) : undefined,
      version: body.version ? String(body.version) : undefined,
      status: body.status as BosSopStatus | undefined,
      content: body.content ? String(body.content) : undefined,
    });
    if (!sop) return res.status(404).json({ error: 'SOP not found.' });
    res.json({ sop });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update SOP.' });
  }
});

app.delete('/api/bos/sops/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await deleteBosSop(Number(req.params.id));
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete SOP.' });
  }
});

app.post('/api/bos/kpis', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { name, department, metricValue, targetValue, unit, periodLabel, trend, ownerEmail, notes } =
      req.body as Record<string, unknown>;
    if (!String(name || '').trim()) {
      return res.status(400).json({ error: 'KPI name is required.' });
    }
    const kpi = await createBosKpi({
      name: String(name),
      department: department ? String(department) : undefined,
      metricValue: Number(metricValue ?? 0),
      targetValue: Number(targetValue ?? 0),
      unit: unit ? String(unit) : undefined,
      periodLabel: periodLabel ? String(periodLabel) : undefined,
      trend: trend as BosKpiTrend | undefined,
      ownerEmail: ownerEmail ? String(ownerEmail) : req.dbUser?.email,
      notes: notes ? String(notes) : undefined,
    });
    res.json({ kpi });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create KPI.' });
  }
});

app.patch('/api/bos/kpis/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    const kpi = await updateBosKpi(Number(req.params.id), {
      metricValue: body.metricValue !== undefined ? Number(body.metricValue) : undefined,
      targetValue: body.targetValue !== undefined ? Number(body.targetValue) : undefined,
      trend: body.trend as BosKpiTrend | undefined,
      notes: body.notes !== undefined ? String(body.notes) : undefined,
    });
    if (!kpi) return res.status(404).json({ error: 'KPI not found.' });
    res.json({ kpi });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update KPI.' });
  }
});

app.delete('/api/bos/kpis/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await deleteBosKpi(Number(req.params.id));
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete KPI.' });
  }
});

// --- Human Resource Management (HRM) ---
app.get('/api/hrm/overview', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const overview = await getHrmOverview({
      id: req.dbUser!.id,
      email: req.dbUser!.email,
      role: req.dbUser!.role,
      displayName: req.dbUser!.displayName,
    });
    res.json(overview);
  } catch (err) {
    console.error('HRM overview GET error:', err);
    res.status(500).json({ error: 'Failed to load HRM overview.' });
  }
});

app.post('/api/hrm/employees', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const body = req.body as Record<string, unknown>;
    if (!String(body.fullName || '').trim() || !String(body.email || '').trim() || !String(body.jobTitle || '').trim()) {
      return res.status(400).json({ error: 'Full name, email, and job title are required.' });
    }
    const employee = await createOrUpdateHrEmployee({
      id: body.id ? Number(body.id) : undefined,
      fullName: String(body.fullName),
      email: String(body.email),
      jobTitle: String(body.jobTitle),
      department: body.department ? String(body.department) : undefined,
      employmentType: body.employmentType as EmploymentType | undefined,
      workLocation: body.workLocation as WorkMode | undefined,
      baseSalaryUsd: body.baseSalaryUsd !== undefined ? Number(body.baseSalaryUsd) : 0,
      startDate: body.startDate ? String(body.startDate) : undefined,
      status: body.status as EmployeeStatus | undefined,
      managerEmail: body.managerEmail ? String(body.managerEmail) : undefined,
      notes: body.notes ? String(body.notes) : undefined,
    });
    res.json({ employee });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save employee.' });
  }
});

app.delete('/api/hrm/employees/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await deleteHrEmployee(Number(req.params.id));
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete employee.' });
  }
});

app.post('/api/hrm/attendance/clock-in', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const { workMode, note, employeeId } = req.body as {
      workMode?: WorkMode;
      note?: string;
      employeeId?: number;
    };
    let emp = await findEmployeeForUser(req.dbUser!.id, req.dbUser!.email);
    if (req.dbUser!.role === 'admin' && employeeId && (!emp || emp.id !== Number(employeeId))) {
      const overview = await getHrmOverview({
        id: req.dbUser!.id,
        email: req.dbUser!.email,
        role: req.dbUser!.role,
      });
      emp = overview.employees.find((e) => e.id === Number(employeeId)) || emp;
    }
    if (!emp) {
      return res.status(400).json({ error: 'No employee profile found for your account. Add yourself in Employee Directory first.' });
    }
    const log = await clockInEmployee({ employee: emp, workMode, note });
    res.json({ log });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Clock-in failed.' });
  }
});

app.post('/api/hrm/attendance/clock-out', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const { note, employeeId } = req.body as { note?: string; employeeId?: number };
    let emp = await findEmployeeForUser(req.dbUser!.id, req.dbUser!.email);
    if (req.dbUser!.role === 'admin' && employeeId) {
      const overview = await getHrmOverview({
        id: req.dbUser!.id,
        email: req.dbUser!.email,
        role: req.dbUser!.role,
      });
      emp = overview.employees.find((e) => e.id === Number(employeeId)) || emp;
    }
    if (!emp) {
      return res.status(400).json({ error: 'No employee profile linked to your account.' });
    }
    const log = await clockOutEmployee(emp.id, note);
    res.json({ log });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Clock-out failed.' });
  }
});

app.post('/api/hrm/leave-requests', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const { leaveType, startDate, endDate, reason } = req.body as {
      leaveType?: LeaveType;
      startDate?: string;
      endDate?: string;
      reason?: string;
    };
    const emp = await findEmployeeForUser(req.dbUser!.id, req.dbUser!.email);
    if (!emp) {
      return res.status(400).json({ error: 'An active Employee Directory profile is required before submitting leave.' });
    }
    if (!startDate || !endDate) {
      return res.status(400).json({ error: 'Start and end dates are required.' });
    }
    const leaveRequest = await submitLeaveRequest({
      employee: emp,
      leaveType: leaveType || 'pto',
      startDate,
      endDate,
      reason,
    });
    res.json({ leaveRequest });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to submit leave request.' });
  }
});

app.patch('/api/hrm/leave-requests/:id/review', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { decision, reviewNote } = req.body as {
      decision?: 'approved' | 'rejected';
      reviewNote?: string;
    };
    if (decision !== 'approved' && decision !== 'rejected') {
      return res.status(400).json({ error: 'Decision must be approved or rejected.' });
    }
    const leaveRequest = await reviewLeaveRequest({
      id: Number(req.params.id),
      decision,
      reviewerEmail: req.dbUser!.email,
      reviewNote,
    });
    if (!leaveRequest) return res.status(404).json({ error: 'Leave request not found.' });
    res.json({ leaveRequest });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to review leave request.' });
  }
});

app.post('/api/hrm/payroll', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { employeeId, periodMonth, basePayUsd, bonusUsd, deductionsUsd, status, paymentRef } =
      req.body as Record<string, unknown>;
    if (!employeeId || !String(periodMonth || '').trim()) {
      return res.status(400).json({ error: 'Employee and period month are required.' });
    }
    const payroll = await createPayrollRun({
      employeeId: Number(employeeId),
      periodMonth: String(periodMonth),
      basePayUsd: basePayUsd !== undefined ? Number(basePayUsd) : undefined,
      bonusUsd: Number(bonusUsd || 0),
      deductionsUsd: Number(deductionsUsd || 0),
      status: status as PayrollStatus | undefined,
      paymentRef: paymentRef ? String(paymentRef) : undefined,
    });
    let financeSync = null;
    if (payroll.status === 'approved' || payroll.status === 'paid') {
      financeSync = await syncPayrollRunToFinance(payroll, req.dbUser!.email).catch(() => null);
    }
    res.json({ payroll, financeSync });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create payroll run.' });
  }
});

app.patch('/api/hrm/payroll/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { status, paymentRef } = req.body as { status?: PayrollStatus; paymentRef?: string };
    if (!status) return res.status(400).json({ error: 'Status is required.' });
    const payroll = await updatePayrollStatus({
      id: Number(req.params.id),
      status,
      paymentRef,
    });
    if (!payroll) return res.status(404).json({ error: 'Payroll record not found.' });
    let financeSync = null;
    if (payroll.status === 'approved' || payroll.status === 'paid') {
      financeSync = await syncPayrollRunToFinance(payroll, req.dbUser!.email).catch(() => null);
    }
    res.json({ payroll, financeSync });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update payroll status.' });
  }
});

app.post('/api/hrm/reviews', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { employeeId, reviewPeriod, rating, strengths, improvements, goalsNextPeriod, status } =
      req.body as Record<string, unknown>;
    if (!employeeId || !String(reviewPeriod || '').trim()) {
      return res.status(400).json({ error: 'Employee and review period are required.' });
    }
    const review = await createPerformanceReview({
      employeeId: Number(employeeId),
      reviewerEmail: req.dbUser!.email,
      reviewPeriod: String(reviewPeriod),
      rating: Number(rating || 4),
      strengths: strengths ? String(strengths) : undefined,
      improvements: improvements ? String(improvements) : undefined,
      goalsNextPeriod: goalsNextPeriod ? String(goalsNextPeriod) : undefined,
      status: status as ReviewStatus | undefined,
    });
    res.json({ review });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create performance review.' });
  }
});

// --- Real-Time Employee Chat (REST Sync + WebSocket broadcast helpers) ---
let broadcastChatMessageToClients: ((msg: ReturnType<typeof Object> & { channelId: number }) => void) | null =
  null;
let broadcastChatEventToClients: ((payload: Record<string, unknown>) => void) | null = null;

app.get('/api/chat/directory', requireStaffAccess, async (_req: AuthRequest, res) => {
  try {
    const people = await listWorkspaceChatDirectory();
    res.json({ people });
  } catch (err) {
    console.error('Chat directory GET error:', err);
    res.status(500).json({ error: 'Failed to load workspace people directory.' });
  }
});

app.get('/api/chat/channels', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const channels = await listChatChannelsForUser({
      id: req.dbUser!.id,
      email: req.dbUser!.email,
      role: req.dbUser!.role,
    });
    res.json({ channels });
  } catch (err) {
    console.error('Chat channels GET error:', err);
    res.status(500).json({ error: 'Failed to load chat channels.' });
  }
});

app.post('/api/chat/channels', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const { name, description, department, isPrivate, memberUserIds } = req.body as {
      name?: string;
      description?: string;
      department?: string;
      isPrivate?: boolean;
      memberUserIds?: number[];
    };
    if (!String(name || '').trim()) {
      return res.status(400).json({ error: 'Channel name is required.' });
    }
    const channel = await createChatChannel({
      name: String(name),
      description,
      department,
      isPrivate: Boolean(isPrivate && req.dbUser!.role === 'admin'),
      createdByUserId: req.dbUser!.id,
      createdByName: req.dbUser!.displayName || req.dbUser!.email.split('@')[0],
      createdByRole: req.dbUser!.role,
      createdByEmail: req.dbUser!.email,
      memberUserIds: Array.isArray(memberUserIds) ? memberUserIds.map(Number) : [],
    });
    broadcastChatEventToClients?.({ type: 'chat:channel_updated', channelId: channel.id });
    res.json({ channel });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create channel.' });
  }
});

app.post('/api/chat/channels/:id/members', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.id);
    const { userIds } = req.body as { userIds?: number[] };
    const result = await addMembersToChatChannel({
      channelId,
      userIds: Array.isArray(userIds) ? userIds.map(Number) : [],
      actor: {
        id: req.dbUser!.id,
        email: req.dbUser!.email,
        name: req.dbUser!.displayName || req.dbUser!.email.split('@')[0],
        role: req.dbUser!.role,
      },
    });
    if (result.systemMessage) {
      broadcastChatMessageToClients?.(result.systemMessage);
    }
    broadcastChatEventToClients?.({ type: 'chat:channel_updated', channelId });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to add channel members.' });
  }
});

app.post('/api/chat/channels/:id/join', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.id);
    const access = await canUserAccessChatChannel(channelId, {
      id: req.dbUser!.id,
      email: req.dbUser!.email,
      role: req.dbUser!.role,
    });
    if (!access.channel) {
      return res.status(404).json({ error: 'Channel not found.' });
    }
    if (access.channel.isPrivate && !access.allowed) {
      return res.status(403).json({ error: 'Private channels require an admin or member invitation.' });
    }
    const result = await addMembersToChatChannel({
      channelId,
      userIds: [req.dbUser!.id],
      actor: {
        id: req.dbUser!.id,
        email: req.dbUser!.email,
        name: req.dbUser!.displayName || req.dbUser!.email.split('@')[0],
        role: req.dbUser!.role,
      },
    });
    if (result.systemMessage) {
      broadcastChatMessageToClients?.(result.systemMessage);
    }
    broadcastChatEventToClients?.({ type: 'chat:channel_updated', channelId });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to join channel.' });
  }
});

app.post('/api/chat/channels/:id/leave', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.id);
    const result = await removeOrLeaveChatChannel({
      channelId,
      targetUserId: req.dbUser!.id,
      actor: {
        id: req.dbUser!.id,
        email: req.dbUser!.email,
        name: req.dbUser!.displayName || req.dbUser!.email.split('@')[0],
        role: req.dbUser!.role,
      },
    });
    if (result.systemMessage) {
      broadcastChatMessageToClients?.(result.systemMessage);
    }
    broadcastChatEventToClients?.({ type: 'chat:channel_updated', channelId });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to leave channel.' });
  }
});

app.delete('/api/chat/channels/:id/members/:userId', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.id);
    const targetUserId = Number(req.params.userId);
    const result = await removeOrLeaveChatChannel({
      channelId,
      targetUserId,
      actor: {
        id: req.dbUser!.id,
        email: req.dbUser!.email,
        name: req.dbUser!.displayName || req.dbUser!.email.split('@')[0],
        role: req.dbUser!.role,
      },
    });
    if (result.systemMessage) {
      broadcastChatMessageToClients?.(result.systemMessage);
    }
    broadcastChatEventToClients?.({ type: 'chat:channel_updated', channelId });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to remove channel member.' });
  }
});

app.get('/api/chat/channels/:id/messages', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.id);
    const access = await canUserAccessChatChannel(channelId, {
      id: req.dbUser!.id,
      email: req.dbUser!.email,
      role: req.dbUser!.role,
    });
    if (!access.allowed) {
      return res.status(403).json({ error: 'You do not have access to read this channel.' });
    }
    const messages = await listChannelMessages(channelId, 120);
    res.json({ messages });
  } catch (err) {
    res.status(500).json({ error: 'Failed to load channel messages.' });
  }
});

app.post('/api/chat/channels/:id/messages', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const channelId = Number(req.params.id);
    const access = await canUserAccessChatChannel(channelId, {
      id: req.dbUser!.id,
      email: req.dbUser!.email,
      role: req.dbUser!.role,
    });
    if (!access.allowed) {
      return res.status(403).json({ error: 'You do not have access to post in this channel.' });
    }
    const { body, attachmentIds, replyToId } = req.body as {
      body?: string;
      attachmentIds?: number[];
      replyToId?: number | null;
    };
    const message = await postChannelMessage({
      channelId,
      senderUserId: req.dbUser!.id,
      senderEmail: req.dbUser!.email,
      senderName: req.dbUser!.displayName || req.dbUser!.email.split('@')[0],
      senderRole: req.dbUser!.role,
      body: String(body || ''),
      attachmentIds: Array.isArray(attachmentIds) ? attachmentIds.map(Number) : [],
      replyToId: replyToId ?? null,
    });
    broadcastChatMessageToClients?.(message);
    res.json({ message });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to send message.' });
  }
});

app.post('/api/chat/messages/:id/react', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const messageId = Number(req.params.id);
    const { emoji } = req.body as { emoji?: string };
    const message = await toggleChatMessageReaction({
      messageId,
      emoji: String(emoji || ''),
      userEmail: req.dbUser!.email,
      actor: {
        id: req.dbUser!.id,
        email: req.dbUser!.email,
        role: req.dbUser!.role,
      },
    });
    broadcastChatEventToClients?.({ type: 'chat:message_updated', message });
    res.json({ message });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update reaction.' });
  }
});

app.delete('/api/chat/messages/:id', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const messageId = Number(req.params.id);
    const deleted = await deleteChatMessageById({
      messageId,
      actor: {
        id: req.dbUser!.id,
        email: req.dbUser!.email,
        role: req.dbUser!.role,
      },
    });
    broadcastChatEventToClients?.({
      type: 'chat:message_deleted',
      id: deleted.id,
      channelId: deleted.channelId,
    });
    res.json({ deleted: true, ...deleted });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to delete message.' });
  }
});

// --- Member Questionnaires & Surveys ---
app.get('/api/questionnaires', requireAuth, async (req: AuthRequest, res) => {
  try {
    const list = await listQuestionnairesForMember({
      userId: req.dbUser!.id,
      packageSlug: req.dbUser!.packageSlug,
      isAdmin: req.dbUser!.role === 'admin',
    });
    res.json({ questionnaires: list });
  } catch (err) {
    console.error('Questionnaires GET error:', err);
    res.status(500).json({ error: 'Failed to load questionnaires.' });
  }
});

app.post('/api/questionnaires/:id/submit', requireAuth, async (req: AuthRequest, res) => {
  try {
    const { answers } = req.body as { answers?: Record<string, unknown> };
    const response = await submitQuestionnaireResponse({
      questionnaireId: Number(req.params.id),
      userId: req.dbUser!.id,
      userEmail: req.dbUser!.email,
      userPackageSlug: req.dbUser!.packageSlug,
      answers: answers || {},
    });
    res.json({ response });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to submit response.' });
  }
});

app.post('/api/admin/questionnaires', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { title, description, category, targetAudience, questions, isActive, allowMultiple } =
      req.body as {
        title?: string;
        description?: string;
        category?: QuestionnaireCategory;
        targetAudience?: QuestionnaireAudience;
        questions?: QuestionnaireQuestionDto[];
        isActive?: boolean;
        allowMultiple?: boolean;
      };
    const questionnaire = await createQuestionnaire({
      title: String(title || ''),
      description,
      category,
      targetAudience,
      questions: questions || [],
      isActive,
      allowMultiple,
      createdByEmail: req.dbUser!.email,
    });
    res.json({ questionnaire });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create questionnaire.' });
  }
});

app.patch('/api/admin/questionnaires/:id/toggle', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { isActive } = req.body as { isActive?: boolean };
    const questionnaire = await toggleQuestionnaireActive(Number(req.params.id), Boolean(isActive));
    if (!questionnaire) return res.status(404).json({ error: 'Questionnaire not found.' });
    res.json({ questionnaire });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update questionnaire.' });
  }
});

app.delete('/api/admin/questionnaires/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await deleteQuestionnaire(Number(req.params.id));
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete questionnaire.' });
  }
});

app.get('/api/admin/questionnaires/:id/analytics', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const analytics = await getQuestionnaireAnalytics(Number(req.params.id));
    if (!analytics) return res.status(404).json({ error: 'Questionnaire not found.' });
    res.json(analytics);
  } catch (err) {
    console.error('Questionnaire analytics GET error:', err);
    res.status(500).json({ error: 'Failed to load questionnaire analytics.' });
  }
});

// --- Letterhead Pads, Authorized Signatories & Official Letters Studio ---
app.get('/api/documents/default-letterhead', requireAuth, async (req: AuthRequest, res) => {
  try {
    const [pads, defaultSignatory] = await Promise.all([
      listLetterheadPads(req.dbUser?.email),
      getDefaultSignatory(req.dbUser?.email),
    ]);
    const active = pads.find((p) => p.isDefault) || pads[0] || null;
    res.json({ letterhead: active, signatory: defaultSignatory });
  } catch (err) {
    console.error('Default letterhead GET error:', err);
    res.status(500).json({ error: 'Failed to load default letterhead pad.' });
  }
});

app.get('/api/documents/signatories', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const signatories = await listAuthorizedSignatories(req.dbUser?.email, false);
    res.json({ signatories });
  } catch (err) {
    console.error('Signatories GET error:', err);
    res.status(500).json({ error: 'Failed to load authorized signatories.' });
  }
});

app.post('/api/documents/signatories', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const body = (req.body ?? {}) as {
      id?: number;
      fullName?: string;
      designation?: string;
      department?: string;
      email?: string;
      phone?: string;
      employeeCode?: string;
      signatureDataUrl?: string;
      isDefault?: boolean;
      isActive?: boolean;
    };
    const signatory = await upsertAuthorizedSignatory({
      id: body.id ? Number(body.id) : undefined,
      fullName: String(body.fullName || ''),
      designation: String(body.designation || ''),
      department: body.department,
      email: body.email,
      phone: body.phone,
      employeeCode: body.employeeCode,
      signatureDataUrl: body.signatureDataUrl,
      isDefault: Boolean(body.isDefault),
      isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
      createdByEmail: req.dbUser!.email,
    });
    res.json({ signatory });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save signatory.' });
  }
});

app.delete('/api/documents/signatories/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await deleteAuthorizedSignatory(Number(req.params.id));
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete authorized signatory.' });
  }
});

app.get('/api/documents/overview', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const overview = await getDocumentsOverview(req.dbUser?.email);
    res.json(overview);
  } catch (err) {
    console.error('Documents overview GET error:', err);
    res.status(500).json({ error: 'Failed to load letterhead pads and letters.' });
  }
});

app.post('/api/documents/letterheads', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const body = req.body as {
      id?: number;
      name?: string;
      organizationName?: string;
      tagline?: string;
      registrationNo?: string;
      email?: string;
      phone?: string;
      website?: string;
      address?: string;
      accentColor?: string;
      logoStyle?: LetterheadLogoStyle;
      headerLayout?: LetterheadLayout;
      footerText?: string;
      signatoryName?: string;
      signatoryTitle?: string;
      isDefault?: boolean;
    };
    const letterhead = await upsertLetterheadPad({
      id: body.id ? Number(body.id) : undefined,
      name: String(body.name || ''),
      organizationName: String(body.organizationName || ''),
      tagline: body.tagline,
      registrationNo: body.registrationNo,
      email: body.email,
      phone: body.phone,
      website: body.website,
      address: body.address,
      accentColor: body.accentColor,
      logoStyle: body.logoStyle,
      headerLayout: body.headerLayout,
      footerText: body.footerText,
      signatoryName: body.signatoryName,
      signatoryTitle: body.signatoryTitle,
      isDefault: Boolean(body.isDefault),
      createdByEmail: req.dbUser!.email,
    });
    res.json({ letterhead });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save letterhead pad.' });
  }
});

app.delete('/api/documents/letterheads/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await deleteLetterheadPad(Number(req.params.id));
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete letterhead pad.' });
  }
});

app.post('/api/documents/letters', requireStaffAccess, async (req: AuthRequest, res) => {
  try {
    const body = req.body as {
      id?: number;
      referenceNumber?: string;
      letterheadId?: number | null;
      letterType?: OfficialLetterType;
      title?: string;
      subject?: string;
      recipientName?: string;
      recipientEmail?: string;
      recipientAddress?: string;
      recipientRole?: string;
      department?: string;
      effectiveDate?: string;
      compensationSummary?: string;
      bodyContent?: string;
      signatoryName?: string;
      signatoryTitle?: string;
      signatoryDepartment?: string;
      signatoryEmail?: string;
      signatoryEmployeeCode?: string;
      signatorySignatureDataUrl?: string;
      status?: OfficialLetterStatus;
      issuedDate?: string;
    };
    const letter = await saveOfficialLetter({
      id: body.id ? Number(body.id) : undefined,
      referenceNumber: body.referenceNumber,
      letterheadId: body.letterheadId !== undefined ? (body.letterheadId ? Number(body.letterheadId) : null) : null,
      letterType: body.letterType || 'appointment',
      title: String(body.title || ''),
      subject: String(body.subject || ''),
      recipientName: String(body.recipientName || ''),
      recipientEmail: body.recipientEmail,
      recipientAddress: body.recipientAddress,
      recipientRole: body.recipientRole,
      department: body.department,
      effectiveDate: body.effectiveDate,
      compensationSummary: body.compensationSummary,
      bodyContent: String(body.bodyContent || ''),
      signatoryName: body.signatoryName,
      signatoryTitle: body.signatoryTitle,
      signatoryDepartment: body.signatoryDepartment,
      signatoryEmail: body.signatoryEmail,
      signatoryEmployeeCode: body.signatoryEmployeeCode,
      signatorySignatureDataUrl: body.signatorySignatureDataUrl,
      status: body.status || 'draft',
      issuedDate: body.issuedDate,
      createdByEmail: req.dbUser!.email,
    });
    res.json({ letter });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save official letter.' });
  }
});

app.delete('/api/documents/letters/:id', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    await deleteOfficialLetter(Number(req.params.id));
    res.json({ ok: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete letter.' });
  }
});

// ============================================================================
// PHASE 1–3: DATA FOUNDATION, EXECUTION SIM, TAIL-RISK & HYBRID RAG APIs
// ============================================================================

app.get('/api/data-ops/status', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const status = await getDataFoundationStatus();
    res.json(status);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load data ops status.' });
  }
});

app.post('/api/data-ops/gap-scan', requireAuth, rateLimit(10), async (_req: AuthRequest, res) => {
  try {
    await flushPendingMarketTicks();
    const [snapshotsSaved, gaps] = await Promise.all([
      captureOrderBookSnapshots(),
      scanMarketDataQuality(),
    ]);
    res.json({ snapshotsSaved, scannedCount: gaps.length, gaps });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gap scan failed.' });
  }
});

app.post('/api/data-ops/repair-gaps', requireAuth, rateLimit(8), async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as { gapIds?: unknown };
    const gapIds = Array.isArray(body.gapIds)
      ? body.gapIds.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0)
      : undefined;
    const repaired = await repairMarketDataGaps(gapIds);
    res.json({ repairedCount: repaired.length, repaired });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Gap repair failed.' });
  }
});

app.post('/api/execution-sim/run', requireAuth, rateLimit(12), async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as {
      symbol?: string;
      assetClass?: 'crypto' | 'stock';
      timeframe?: string;
      strategyMode?: SimStrategyMode;
      feeBps?: number;
      latencyMs?: number;
      orderSizeUsd?: number;
    };
    const symbol = String(body.symbol || 'BTC')
      .toUpperCase()
      .replace(/[^A-Z0-9._-]/g, '')
      .slice(0, 16);
    if (!symbol) {
      return res.status(400).json({ error: 'Valid symbol is required.' });
    }
    const assetClass = body.assetClass === 'stock' ? 'stock' : 'crypto';
    const timeframe = ['15m', '30m', '1h', '4h', '1d'].includes(String(body.strategyMode ? body.timeframe : body.timeframe))
      ? String(body.timeframe)
      : assetClass === 'stock'
        ? '1d'
        : '1h';
    const strategyMode: SimStrategyMode =
      body.strategyMode === 'mean_reversion' || body.strategyMode === 'ema_crossover'
        ? body.strategyMode
        : 'momentum_breakout';

    const result = await runAndPersistExecutionSimulation({
      userId: req.dbUser?.id ?? null,
      symbol,
      assetClass,
      timeframe,
      strategyMode,
      feeBps: Number(body.feeBps ?? 10),
      latencyMs: Number(body.latencyMs ?? 120),
      orderSizeUsd: Number(body.orderSizeUsd ?? 10_000),
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Execution simulation failed.' });
  }
});

app.post('/api/quant/portfolio-risk', requireAuth, rateLimit(15), async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as {
      assets?: Array<{ symbol?: string; assetClass?: 'crypto' | 'stock' }>;
      timeframe?: string;
      confidenceLevel?: number;
    };
    const defaultAssets: Array<{ symbol: string; assetClass: 'crypto' | 'stock' }> = [
      { symbol: 'BTC', assetClass: 'crypto' },
      { symbol: 'ETH', assetClass: 'crypto' },
      { symbol: 'SOL', assetClass: 'crypto' },
      { symbol: 'NVDA', assetClass: 'stock' },
      { symbol: 'SPY', assetClass: 'stock' },
    ];
    const parsedAssets =
      Array.isArray(body.assets) && body.assets.length >= 2
        ? body.assets
            .slice(0, 10)
            .map((a) => ({
              symbol: String(a.symbol || '')
                .toUpperCase()
                .replace(/[^A-Z0-9._-]/g, '')
                .slice(0, 14),
              assetClass: (a.assetClass === 'stock' ? 'stock' : 'crypto') as 'crypto' | 'stock',
            }))
            .filter((a) => a.symbol.length > 0)
        : defaultAssets;

    if (parsedAssets.length < 2) {
      return res.status(400).json({ error: 'Select at least 2 valid assets for portfolio covariance analysis.' });
    }

    const analysis = await analyzePortfolioRiskAndAllocation({
      assets: parsedAssets,
      timeframe: body.timeframe === '1h' ? '1h' : '1d',
      confidenceLevel: Number(body.confidenceLevel ?? 0.99),
    });
    res.json(analysis);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Portfolio risk calculation failed.' });
  }
});

app.get('/api/onchain/wallet-cohorts/:symbol', requireAuth, async (req: AuthRequest, res) => {
  try {
    const sym = String(req.params.symbol || 'BTC')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 14);
    const report = await getSmartWalletCohortsForSymbol(sym || 'BTC');
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to cluster wallet cohorts.' });
  }
});

app.get('/api/models/benchmarks', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const benchmarks = await getModelBenchmarkLeaderboard();
    res.json({ benchmarks });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load model benchmarks.' });
  }
});

app.post('/api/models/benchmarks/run', requireAuth, rateLimit(8), async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as { symbol?: string; assetClass?: 'crypto' | 'stock' };
    const symbol = String(body.symbol || 'BTC')
      .toUpperCase()
      .replace(/[^A-Z0-9._-]/g, '')
      .slice(0, 14);
    const assetClass = body.assetClass === 'stock' ? 'stock' : 'crypto';
    const benchmarks = await runPurgedWalkForwardBenchmarkSuite({ symbol, assetClass });
    res.json({ benchmarks });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Purged walk-forward benchmark run failed.' });
  }
});

app.get('/api/rag/catalysts', requireAuth, async (_req: AuthRequest, res) => {
  try {
    const docs = await listCatalystRagDocuments(40);
    res.json({ documents: docs });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load catalyst documents.' });
  }
});

app.post('/api/rag/sync-edgar', requireAuth, rateLimit(6), async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as { symbols?: string[]; allowAi?: boolean };
    const result = await syncEdgarAndUnlockCatalysts({
      symbols: Array.isArray(body.symbols) ? body.symbols.map(String) : undefined,
      allowAi: body.allowAi === true,
    });
    const docs = await listCatalystRagDocuments(40);
    res.json({ ...result, documents: docs });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'SEC EDGAR & catalyst sync failed.' });
  }
});

app.post('/api/rag/query', requireAuth, requireFeature('ai_research_engine'), rateLimit(20), async (req: AuthRequest, res) => {
  try {
    const body = (req.body || {}) as {
      question?: string;
      symbol?: string;
      sourceTypes?: RagSourceType[];
      allowAi?: boolean;
    };
    const question = String(body.question || '').trim();
    if (question.length < 2) {
      return res.status(400).json({ error: 'Enter a query (at least 2 characters).' });
    }
    const result = await queryHybridRagDesk({
      question,
      symbol: body.symbol ? String(body.symbol).toUpperCase().slice(0, 14) : undefined,
      sourceTypes: Array.isArray(body.sourceTypes) ? body.sourceTypes : undefined,
      allowAi: body.allowAi !== false,
    });
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Hybrid RAG query failed.' });
  }
});

// Background Worker: periodic market scan + active alert evaluation
async function evaluateActiveAlerts() {
  try {
    const activeAlerts = await db.select().from(alerts).where(eq(alerts.isActive, true));
    if (activeAlerts.length === 0) return;

    const hasStockAlerts = activeAlerts.some((a) => a.assetClass === 'stock');
    const [{ summaries }, stockData] = await Promise.all([
      getMarketQuantSummary(false),
      hasStockAlerts ? getStockMarketSummary(false).catch(() => null) : Promise.resolve(null),
    ]);
    const cryptoBySym = new Map(summaries.map((s) => [s.asset.symbol, s]));
    const stockBySym = new Map((stockData?.summaries ?? []).map((s) => [s.symbol, s]));

    for (const al of activeAlerts) {
      const isStock = al.assetClass === 'stock';
      const coin = isStock ? null : cryptoBySym.get(al.symbol);
      const stock = isStock ? stockBySym.get(al.symbol) : null;
      if (!coin && !stock) continue;

      const currentPrice = coin ? coin.asset.currentPrice : stock!.currentPrice;
      const changePct = coin ? coin.asset.change24hPct : stock!.change1dPct;
      const rsi14 = coin ? coin.rsi14 : stock!.rsi14;
      const macdCross = coin ? coin.macdCrossover : stock!.macdCrossover;
      const f24 = coin ? coin.forecast24h : stock!.forecast24h;
      const sig = coin ? coin.signal : stock!.signal;
      const cPlan = coin ? coin.consensusPlan ?? null : stock!.consensusPlan ?? null;

      let currentVal: number | null = null;
      let triggered = false;
      let msg = '';

      switch (al.conditionType) {
        case 'price_above':
          currentVal = currentPrice;
          triggered = currentVal >= al.threshold;
          msg = `${al.symbol} price $${currentVal.toLocaleString()} crossed above $${al.threshold.toLocaleString()}`;
          break;
        case 'price_below':
          currentVal = currentPrice;
          triggered = currentVal <= al.threshold;
          msg = `${al.symbol} price $${currentVal.toLocaleString()} dropped below $${al.threshold.toLocaleString()}`;
          break;
        case 'pct_change_24h':
          currentVal = Math.abs(changePct);
          triggered = currentVal >= al.threshold;
          msg = `${al.symbol} 24H move ${changePct}% exceeded ${al.threshold}%`;
          break;
        case 'rsi_below':
          currentVal = rsi14;
          triggered = currentVal !== null && currentVal <= al.threshold;
          msg = `${al.symbol} RSI(14) at ${currentVal} fell below ${al.threshold}`;
          break;
        case 'rsi_above':
          currentVal = rsi14;
          triggered = currentVal !== null && currentVal >= al.threshold;
          msg = `${al.symbol} RSI(14) at ${currentVal} rose above ${al.threshold}`;
          break;
        case 'macd_bull_cross':
          triggered = macdCross === 'bullish';
          msg = `${al.symbol} triggered bullish MACD crossover`;
          break;
        case 'macd_bear_cross':
          triggered = macdCross === 'bearish';
          msg = `${al.symbol} triggered bearish MACD crossover`;
          break;
        case 'forecast_threshold':
          currentVal = f24?.expectedChangePct ?? null;
          triggered = currentVal !== null && currentVal >= al.threshold;
          msg = `${al.symbol} MTF upside (+${currentVal}%) exceeded +${al.threshold}%`;
          break;
        case 'signal_change':
          currentVal = sig.score;
          triggered = Math.abs(currentVal) >= al.threshold;
          msg = `${al.symbol} quant signal reached ${sig.label} (${currentVal})`;
          break;
        case 'mtf_consensus':
          currentVal = cPlan ? cPlan.alignedTimeframes : null;
          triggered =
            cPlan !== null &&
            cPlan.action !== 'WAIT' &&
            cPlan.alignedTimeframes >= Math.max(1, Math.round(al.threshold));
          msg = cPlan
            ? `${al.symbol} ${cPlan.action} Consensus (${cPlan.alignedTimeframes}/${Math.max(1, cPlan.totalTimeframes)} TFs aligned)`
            : `${al.symbol} MTF consensus triggered`;
          break;
        case 'consensus_flip': {
          currentVal = cPlan ? cPlan.alignedTimeframes : null;
          const flipRes = evaluateConsensusFlipTransition({
            currentAction: cPlan?.action ?? null,
            baselineState: al.baselineState,
          });
          triggered = flipRes.triggered;
          if (!triggered && flipRes.shouldPersistBaseline && flipRes.nextBaseline) {
            await db
              .update(alerts)
              .set({ baselineState: flipRes.nextBaseline, lastCheckedValue: currentVal })
              .where(eq(alerts.id, al.id));
          }
          msg = cPlan
            ? `${al.symbol} Consensus Flipped -> ${cPlan.action} (${cPlan.alignedTimeframes}/${Math.max(1, cPlan.totalTimeframes)} TFs)`
            : `${al.symbol} consensus flip triggered`;
          break;
        }
        default:
          break;
      }

      if (triggered) {
        const finalMsg = cPlan ? `${msg}\n\n${cPlan.formattedSummary}` : msg;
        await db
          .update(alerts)
          .set({
            isActive: false,
            triggeredAt: new Date(),
            lastCheckedValue: currentVal,
            ...(al.conditionType === 'consensus_flip' && cPlan ? { baselineState: cPlan.action } : {}),
          })
          .where(eq(alerts.id, al.id));
        const alertTitle = isStock ? `Equity Alert: ${al.symbol}` : `Quant Alert: ${al.symbol}`;
        await db.insert(notifications).values({
          userId: al.userId,
          alertId: al.id,
          symbol: al.symbol,
          title: alertTitle,
          message: finalMsg,
          severity:
            al.conditionType.includes('below') ||
            al.conditionType.includes('bear') ||
            cPlan?.action === 'SHORT'
              ? 'bearish'
              : 'bullish',
        });
        if (al.notifyEmail !== false) {
          sendPriceAlertEmail({
            userId: al.userId,
            symbol: al.symbol,
            title: alertTitle,
            message: finalMsg,
            tradePlan: cPlan,
            appOrigin: process.env.APP_URL?.trim() || 'https://qubrix.app',
          }).catch(() => {});
        }
        dispatchAlertToExternalChannels({
          userId: al.userId,
          symbol: al.symbol,
          title: alertTitle,
          message: finalMsg,
          tradePlan: cPlan,
        }).catch(() => {});
        sendWebPushToUser(al.userId, {
          title: alertTitle,
          body: msg,
          symbol: al.symbol,
        }).catch(() => {});
      } else if (currentVal !== null) {
        await db
          .update(alerts)
          .set({ lastCheckedValue: currentVal })
          .where(eq(alerts.id, al.id));
      }
    }
  } catch (err) {
    console.error('Alert evaluation worker error:', err);
  }
}

async function evaluateScreenerPresetAlerts() {
  try {
    const activePresets = await db
      .select()
      .from(screenerPresets)
      .where(eq(screenerPresets.alertEnabled, true));
    if (activePresets.length === 0) return;

    const [{ summaries }, stockData] = await Promise.all([
      getMarketQuantSummary(false),
      getStockMarketSummary(false).catch(() => null),
    ]);
    const stocks = stockData?.summaries ?? [];
    const nowMs = Date.now();

    for (const preset of activePresets) {
      if (preset.lastAlertAt && nowMs - preset.lastAlertAt.getTime() < 20 * 60_000) {
        continue;
      }
      const raw = (preset.filtersJson ?? {}) as Record<string, unknown>;
      const mappedFilters: BackendScreenerPresetFilters = {
        assetClass: raw.assetClass === 'stock' ? 'stock' : 'crypto',
        bias:
          raw.trendFilter === 'Bullish'
            ? 'bullish'
            : raw.trendFilter === 'Bearish'
            ? 'bearish'
            : 'all',
        minScore: raw.signalFilter === 'STRONG_BUY' ? 35 : raw.signalFilter === 'BUY' ? 15 : undefined,
        minRsi: raw.rsiFilter === 'OVERBOUGHT' ? 70 : undefined,
        maxRsi: raw.rsiFilter === 'OVERSOLD' ? 30 : undefined,
        consensusOnly: Boolean(raw.alertsOnly),
      };
      const matches = matchScreenerPresetAssets(mappedFilters, summaries, stocks, false);
      const currentSymbols = matches.map((m) => m.symbol);
      const prevSymbols = new Set(
        Array.isArray(preset.lastMatchedSymbols) ? preset.lastMatchedSymbols.map(String) : []
      );
      const newEntrants = matches.filter((m) => !prevSymbols.has(m.symbol));

      if (newEntrants.length > 0) {
        const top = newEntrants.slice(0, 4);
        const title = `Screener Match: ${preset.name}`;
        const body = `${newEntrants.length} new asset(s) matched (${top.map((t) => `${t.symbol} $${t.price.toLocaleString()}`).join(', ')})`;

        await db.insert(notifications).values({
          userId: preset.userId,
          symbol: top[0].symbol,
          title,
          message: body,
          severity: 'bullish',
        });
        dispatchAlertToExternalChannels({
          userId: preset.userId,
          symbol: top[0].symbol,
          title,
          message: body,
          tradePlan: top[0].plan ?? null,
        }).catch(() => {});
        sendWebPushToUser(preset.userId, {
          title,
          body,
          symbol: top[0].symbol,
        }).catch(() => {});

        await db
          .update(screenerPresets)
          .set({
            lastAlertAt: new Date(),
            lastMatchedSymbols: currentSymbols,
            updatedAt: new Date(),
          })
          .where(eq(screenerPresets.id, preset.id));
      } else if (
        currentSymbols.length !== prevSymbols.size ||
        currentSymbols.some((s) => !prevSymbols.has(s))
      ) {
        await db
          .update(screenerPresets)
          .set({ lastMatchedSymbols: currentSymbols })
          .where(eq(screenerPresets.id, preset.id));
      }
    }
  } catch (err) {
    console.error('Screener preset alert worker error:', err);
  }
}

app.use(
  '/api/erp',
  createEnterpriseRouter({
    requireAuth,
    requireAdmin,
    requireStaffAccess,
  })
);

// Module 09: Customizable Sidebar Preferences (personalization only — RBAC enforced server-side)
app.get('/api/navigation/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser?.id;
    if (!userId) return res.status(401).json({ error: 'Authentication required.' });
    const [preferences, defaults] = await Promise.all([
      getUserNavPreferences(userId),
      getAdminNavDefaults(),
    ]);
    res.json({ preferences, defaults });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load navigation preferences.' });
  }
});

app.put('/api/navigation/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser?.id;
    if (!userId) return res.status(401).json({ error: 'Authentication required.' });
    const preferences = await saveUserNavPreferences(userId, req.body || {});
    res.json({ preferences });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save navigation preferences.' });
  }
});

app.delete('/api/navigation/preferences', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser?.id;
    if (!userId) return res.status(401).json({ error: 'Authentication required.' });
    const preferences = await resetUserNavPreferences(userId);
    res.json({ preferences });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to reset navigation preferences.' });
  }
});

app.put('/api/admin/navigation/defaults', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const defaults = await saveAdminNavDefaults(req.body || {}, req.dbUser?.email || 'admin');
    res.json({ defaults });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to save admin navigation defaults.' });
  }
});

app.get('/api/admin/pending-summary', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
  try {
    const summary = await getAdminPendingTasksSummary();
    res.json({ summary });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load pending tasks summary.' });
  }
});

async function startServer() {
  const server = http.createServer(app);

  // Local WebSocket server broadcasting real-time exchange ticks to browser clients
  const wss = new WebSocketServer({
    noServer: true,
    handleProtocols: (protocols) => (protocols.has('qubrix-market') ? 'qubrix-market' : false),
  });
  const clients = new Set<WebSocket>();
  getActiveWsClientsCount = () => clients.size;

  // Real-Time Employee Chat WebSocket server (/ws/chat)
  const chatWss = new WebSocketServer({ noServer: true });
  interface ChatSocketClient {
    ws: WebSocket;
    userId: number;
    email: string;
    name: string;
    role: string;
    channelId: number | null;
  }
  const chatClients = new Set<ChatSocketClient>();

  const broadcastChatPresence = () => {
    const byUser = new Map<number, ChatPresenceMemberDto>();
    for (const c of chatClients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        byUser.set(c.userId, {
          userId: c.userId,
          email: c.email,
          name: c.name,
          role: c.role,
          channelId: c.channelId,
        });
      }
    }
    const payload = JSON.stringify({
      type: 'chat:presence',
      members: Array.from(byUser.values()),
    });
    for (const c of chatClients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(payload);
      }
    }
  };

  broadcastChatMessageToClients = (message) => {
    const payload = JSON.stringify({ type: 'chat:message', message });
    for (const c of chatClients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(payload);
      }
    }
  };

  broadcastChatEventToClients = (payloadObj) => {
    const payload = JSON.stringify(payloadObj);
    for (const c of chatClients) {
      if (c.ws.readyState === WebSocket.OPEN) {
        c.ws.send(payload);
      }
    }
  };

  // Real-Time Support Conversations WebSocket server (/ws/support)
  const supportWss = new WebSocketServer({ noServer: true });
  interface SupportSocketClient {
    ws: WebSocket;
    userId: number;
    email: string;
    isStaff: boolean;
  }
  const supportClients = new Set<SupportSocketClient>();

  broadcastSupportTicketEvent = (eventType, ticket) => {
    const publicTicket = {
      ...ticket,
      messages: ticket.messages.filter((m) => !m.isInternalNote),
    };
    const staffPayload = JSON.stringify({ type: eventType, ticket });
    const memberPayload = JSON.stringify({ type: eventType, ticket: publicTicket });
    for (const c of supportClients) {
      if (c.ws.readyState !== WebSocket.OPEN) continue;
      if (c.isStaff) {
        c.ws.send(staffPayload);
      } else if (c.userId === ticket.userId) {
        c.ws.send(memberPayload);
      }
    }
  };

  server.on('upgrade', (req, socket, head) => {
    const pathname = (req.url || '/').split('?')[0];
    if (pathname === '/ws/market') {
      wss.handleUpgrade(req, socket, head, (ws) => {
        wss.emit('connection', ws, req);
      });
    } else if (pathname === '/ws/chat') {
      chatWss.handleUpgrade(req, socket, head, (ws) => {
        chatWss.emit('connection', ws, req);
      });
    } else if (pathname === '/ws/support') {
      supportWss.handleUpgrade(req, socket, head, (ws) => {
        supportWss.emit('connection', ws, req);
      });
    }
  });

  supportWss.on('connection', (ws, req) => {
    let clientRecord: SupportSocketClient | null = null;
    const urlObj = new URL(req.url || '/ws/support', 'http://localhost');
    const queryToken = urlObj.searchParams.get('token') || '';
    const queryPtoken = urlObj.searchParams.get('ptoken') || '';

    const authenticateSupportSocket = async (idToken: string, pToken: string) => {
      try {
        if (!idToken) {
          ws.send(JSON.stringify({ type: 'support:error', error: 'Authentication token required.' }));
          ws.close(4001, 'Unauthorized');
          return;
        }
        const decoded = await verifyFirebaseIdToken(idToken);
        const email = decoded.email || `${decoded.uid}@user.local`;
        const dbUser = await getOrCreateUser(decoded.uid, email, decoded.name);
        if (
          !dbUser.personalPasswordHash ||
          !verifyPersonalSecurityToken(pToken, {
            userId: dbUser.id,
            uid: dbUser.uid,
            passwordHash: dbUser.personalPasswordHash,
          })
        ) {
          ws.send(JSON.stringify({ type: 'support:error', error: 'Personal security unlock required.' }));
          ws.close(4003, 'Locked');
          return;
        }
        const [canViewInbox, canManageTickets] = await Promise.all([
          hasUserRbacPermission(dbUser, 'view_support_inbox'),
          hasUserRbacPermission(dbUser, 'manage_support_tickets'),
        ]);
        const isStaff =
          dbUser.role === 'admin' || dbUser.role === 'support' || canViewInbox || canManageTickets;

        if (clientRecord) {
          supportClients.delete(clientRecord);
        }
        clientRecord = {
          ws,
          userId: dbUser.id,
          email: dbUser.email,
          isStaff,
        };
        supportClients.add(clientRecord);
        ws.send(JSON.stringify({ type: 'support:ready', userId: dbUser.id, isStaff }));
      } catch {
        ws.send(JSON.stringify({ type: 'support:error', error: 'Invalid support socket authentication.' }));
        ws.close(4001, 'Invalid token');
      }
    };

    if (queryToken) {
      authenticateSupportSocket(queryToken, queryPtoken).catch(() => {});
    }

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as { type?: string; token?: string; ptoken?: string };
        if (msg.type === 'auth') {
          await authenticateSupportSocket(msg.token || '', msg.ptoken || '');
        }
      } catch {
        // Ignore malformed socket frames
      }
    });

    ws.on('close', () => {
      if (clientRecord) {
        supportClients.delete(clientRecord);
      }
    });
  });

  wss.on('connection', (ws) => {
    clients.add(ws);
    ws.send(JSON.stringify({ type: 'status', live: isLiveWsConnected() }));
    ws.on('close', () => clients.delete(ws));
  });

  chatWss.on('connection', (ws, req) => {
    let clientRecord: ChatSocketClient | null = null;
    const urlObj = new URL(req.url || '/ws/chat', 'http://localhost');
    const queryToken = urlObj.searchParams.get('token') || '';
    const queryPtoken = urlObj.searchParams.get('ptoken') || '';

    const authenticateSocket = async (idToken: string, pToken: string, channelId?: number) => {
      try {
        if (!idToken) {
          ws.send(JSON.stringify({ type: 'chat:error', error: 'Authentication token required.' }));
          ws.close(4001, 'Unauthorized');
          return;
        }
        const decoded = await verifyFirebaseIdToken(idToken);
        const email = decoded.email || `${decoded.uid}@user.local`;
        const dbUser = await getOrCreateUser(decoded.uid, email, decoded.name);
        if (
          !dbUser.personalPasswordHash ||
          !verifyPersonalSecurityToken(pToken, {
            userId: dbUser.id,
            uid: dbUser.uid,
            passwordHash: dbUser.personalPasswordHash,
          })
        ) {
          ws.send(JSON.stringify({ type: 'chat:error', error: 'Personal security unlock required.' }));
          ws.close(4003, 'Locked');
          return;
        }
        const allowed = await isWorkspaceStaffUser({
          id: dbUser.id,
          email: dbUser.email,
          role: dbUser.role,
        });
        if (!allowed) {
          ws.send(JSON.stringify({ type: 'chat:error', error: 'Staff access required for team chat.' }));
          ws.close(4003, 'Forbidden');
          return;
        }
        if (clientRecord) {
          chatClients.delete(clientRecord);
        }
        clientRecord = {
          ws,
          userId: dbUser.id,
          email: dbUser.email,
          name: dbUser.displayName || dbUser.email.split('@')[0],
          role: dbUser.role,
          channelId: channelId ? Number(channelId) : null,
        };
        chatClients.add(clientRecord);
        ws.send(JSON.stringify({ type: 'chat:ready', userId: dbUser.id, email: dbUser.email }));
        broadcastChatPresence();
      } catch {
        ws.send(JSON.stringify({ type: 'chat:error', error: 'Invalid chat authentication.' }));
        ws.close(4001, 'Invalid token');
      }
    };

    if (queryToken) {
      authenticateSocket(queryToken, queryPtoken).catch(() => {});
    }

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(String(raw)) as {
          type?: string;
          token?: string;
          ptoken?: string;
          channelId?: number;
          body?: string;
          attachmentIds?: number[];
          replyToId?: number | null;
        };
        if (msg.type === 'auth') {
          await authenticateSocket(msg.token || '', msg.ptoken || '', msg.channelId);
          return;
        }
        if (!clientRecord) {
          ws.send(JSON.stringify({ type: 'chat:error', error: 'Not authenticated.' }));
          return;
        }
        if (msg.type === 'chat:join' && msg.channelId) {
          const access = await canUserAccessChatChannel(Number(msg.channelId), {
            id: clientRecord.userId,
            email: clientRecord.email,
            role: clientRecord.role,
          });
          if (access.allowed) {
            clientRecord.channelId = Number(msg.channelId);
            broadcastChatPresence();
          }
          return;
        }
        if (msg.type === 'chat:typing' && msg.channelId) {
          const typingPayload = JSON.stringify({
            type: 'chat:typing',
            channelId: Number(msg.channelId),
            userId: clientRecord.userId,
            name: clientRecord.name,
          });
          for (const c of chatClients) {
            if (c !== clientRecord && c.ws.readyState === WebSocket.OPEN) {
              c.ws.send(typingPayload);
            }
          }
          return;
        }
        const hasAttachments = Array.isArray(msg.attachmentIds) && msg.attachmentIds.length > 0;
        if (msg.type === 'chat:send' && msg.channelId && (msg.body || hasAttachments)) {
          const access = await canUserAccessChatChannel(Number(msg.channelId), {
            id: clientRecord.userId,
            email: clientRecord.email,
            role: clientRecord.role,
          });
          if (!access.allowed) {
            ws.send(JSON.stringify({ type: 'chat:error', error: 'Access denied for this channel.' }));
            return;
          }
          const saved = await postChannelMessage({
            channelId: Number(msg.channelId),
            senderUserId: clientRecord.userId,
            senderEmail: clientRecord.email,
            senderName: clientRecord.name,
            senderRole: clientRecord.role,
            body: msg.body || '',
            attachmentIds: hasAttachments ? msg.attachmentIds!.map(Number) : [],
            replyToId: msg.replyToId ?? null,
          });
          broadcastChatMessageToClients?.(saved);
        }
      } catch {
        // Ignore malformed chat frames safely
      }
    });

    ws.on('close', () => {
      if (clientRecord) {
        chatClients.delete(clientRecord);
        broadcastChatPresence();
      }
    });
  });

  // Throttle broadcast to 1 batch per 1.5s to keep browser crisp
  const pendingUpdates = new Map<string, { symbol: string; price: number; change24hPct: number; updatedAt: number }>();
  subscribeLivePrices((upd) => {
    pendingUpdates.set(upd.symbol, upd);
  });
  setInterval(() => {
    if (clients.size === 0 || pendingUpdates.size === 0) {
      pendingUpdates.clear();
      return;
    }
    const batch = Array.from(pendingUpdates.values());
    pendingUpdates.clear();
    const payload = JSON.stringify({ type: 'ticks', data: batch, live: isLiveWsConnected() });
    for (const c of clients) {
      if (c.readyState === WebSocket.OPEN) {
        c.send(payload);
      }
    }
  }, 1500);

  startMarketWebSocketStream();
  startDataFoundationCollectors();
  setInterval(async () => {
    evaluateActiveAlerts().catch(() => {});
    evaluateScreenerPresetAlerts().catch(() => {});
    try {
      const [alphaSpotMap, alphaOv] = await Promise.all([
        getAlphaLiveSpotMap().catch(() => new Map<string, number>()),
        fetchAlphaMarketOverview(false).catch(() => null),
      ]);
      const tickBarCache = new Map<string, Promise<Candle[]>>();
      const fetchBarsForTrade = (trade: typeof paperTrades.$inferSelect): Promise<Candle[]> => {
        if (Date.now() - trade.openedAt.getTime() < 45_000) return Promise.resolve([]);
        const hints = parseAlphaTradeHints(trade.pair, trade.notes);
        const symUpper = trade.symbol.toUpperCase();
        const cacheKey = `${trade.assetClass}:${symUpper}:${hints.venue || ''}:${hints.pairSymbol || ''}`;
        const existingPromise = tickBarCache.get(cacheKey);
        if (existingPromise) return existingPromise;

        const promise = (async (): Promise<Candle[]> => {
          if (trade.assetClass === 'stock') {
            const res = await fetchStockCandles(symUpper, '15m', 96).catch(() => null);
            return res?.candles ?? [];
          }
          if (hints.isAlpha) {
            const matchedTok = alphaOv?.tokens.find((t) => {
              if (hints.pairSymbol && t.pairSymbol.toUpperCase() === hints.pairSymbol) return true;
              if (hints.venue && t.venue === hints.venue && t.symbol.toUpperCase() === symUpper) return true;
              return t.symbol.toUpperCase() === symUpper && t.price / trade.entryPrice >= 0.2 && t.price / trade.entryPrice <= 5;
            });
            const venue = hints.venue || matchedTok?.venue || 'Binance Alpha';
            const pairSymbol = hints.pairSymbol || matchedTok?.pairSymbol || `${symUpper}USDT`;
            const klines = await fetchAlphaLiveKlines({
              venue,
              pairSymbol,
              symbol: symUpper,
              interval: '15m',
              limit: 96,
              contractAddress: matchedTok?.contractAddress,
              chainName: matchedTok?.chainName,
              referencePrice: trade.entryPrice,
            }).catch(() => []);
            if (klines.length > 0) {
              return klines.map((b) => ({
                timestamp: b.time,
                open: b.open,
                high: b.high,
                low: b.low,
                close: b.close,
                volume: b.volume,
              }));
            }
          }
          const cRes = await fetchCandles(symUpper, '15m', 96).catch(() => ({ candles: [] as Candle[] }));
          return cRes.candles;
        })();
        tickBarCache.set(cacheKey, promise);
        return promise;
      };

      await settleOpenPaperTradesAgainstLivePrices(
        getCachedSpotPriceMap(),
        getCachedStockSpotPriceMap(),
        alphaSpotMap,
        fetchBarsForTrade
      );
    } catch {
      // ignore non-critical background sweep failures
    }
  }, 45_000);

  // Hydrate persisted access control defaults, ML calibration & release roadmap on boot
  ensureAccessControlSeeded().catch((err) =>
    console.error('Failed to seed access control defaults:', err)
  );
  ensureAgencySchemaReady().catch((err) =>
    console.error('Failed to verify agency schema defaults:', err)
  );
  startTelegramWorkers();
  ensureSeededVersionNotes().catch(() => {});
  getMlCalibrationSnapshot()
    .then(() => recomputeClosedLoopCalibration())
    .catch(() => {});
  getStockMlCalibrationSnapshot()
    .then(() => recomputeStockClosedLoopCalibration())
    .catch(() => {});

  // Background Forecast & Bull/Bear Goal Grader (every 3 min) + Collector & Closed-Loop Calibrator (every 15 min)
  const runBenchmarkCollector = () => {
    void runBenchmarkCollectorCore();
  };
  setTimeout(() => {
    getMarketQuantSummary(false).catch(() => {});
    fetchAlphaMarketOverview(false).catch(() => {});
  }, 800);
  setTimeout(runBenchmarkCollector, 6_000);
  setInterval(() => {
    getMarketQuantSummary(false).catch(() => {});
    fetchAlphaMarketOverview(false).catch(() => {});
  }, 75_000);
  setInterval(() => {
    gradeDueForecastSnapshots().catch(() => {});
    gradeBullBearCalls().catch(() => {});
  }, 60_000);
  setInterval(runBenchmarkCollector, 15 * 60_000);

  // Daily Retention Cleanup & Automated Market Digest Scheduler (every 24h)
  setInterval(() => {
    runSystemMaintenanceCleanup().catch(() => {});
    getMarketQuantSummary(false)
      .then(({ summaries, overview }) => {
        const topBull = summaries
          .filter((s) => s.signal.label === 'Strong Buy' || s.signal.label === 'Buy')
          .sort((a, b) => b.signal.score - a.signal.score)
          .slice(0, 4)
          .map((c) => {
            const tp = c.consensusPlan;
            if (tp) {
              return `• ${c.asset.symbol} (${tp.action} ${tp.alignedTimeframes}/${Math.max(1, tp.totalTimeframes)} TFs) · Entry: ${tp.entryPrice} | TP1: ${tp.takeProfit1} | TP2: ${tp.takeProfit2} | SL: ${tp.stopLoss}`;
            }
            return `• ${c.asset.symbol}: $${c.asset.currentPrice.toLocaleString()} (${c.asset.change24hPct >= 0 ? '+' : ''}${c.asset.change24hPct.toFixed(2)}%) · Score +${c.signal.score}`;
          });
        if (topBull.length === 0) return;
        return sendMarketDigestBatch({
          summaryLines: [
            `Market Regime: ${overview.overallSentiment} (${overview.bullishCoinsCount} Bullish · ${overview.bearishCoinsCount} Bearish)`,
            '',
            'Top Bullish Setups:',
            ...topBull,
          ],
          marketHeadline: `${overview.overallSentiment} Regime`,
          mode: 'daily',
          senderEmail: 'scheduler@qubrix',
          appOrigin: process.env.APP_URL?.trim() || 'https://qubrix.app',
        });
      })
      .catch(() => {});
  }, 24 * 60 * 60_000);

  app.use(
    '/decks',
    express.static(path.resolve(process.cwd(), 'public', 'decks'), { maxAge: '1h' })
  );
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  let viteServer: Awaited<ReturnType<typeof createViteServer>> | null = null;
  if (process.env.NODE_ENV !== 'production') {
    viteServer = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        allowedHosts: true,
        ws: {
          server,
          path: '/vite-ws',
        },
      },
      appType: 'spa',
    });
    app.use(viteServer.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          const base = path.basename(filePath);
          if (base === 'index.html' || base === 'sw.js' || base === 'manifest.webmanifest') {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (/\.(png|svg|ico|webp|woff2?)$/i.test(base)) {
            res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      if (!fs.existsSync(indexHtmlPath)) {
        return res.status(503).send('Webapp build is initializing. Please refresh in a moment.');
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(indexHtmlPath);
    });
  }

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    const forceTimer = setTimeout(() => process.exit(0), 1500);
    forceTimer.unref();

    for (const c of clients) {
      try {
        c.terminate();
      } catch {
        // ignore
      }
    }
    for (const c of chatClients) {
      try {
        c.ws.terminate();
      } catch {
        // ignore
      }
    }
    try {
      wss.close();
      chatWss.close();
    } catch {
      // ignore
    }
    if (viteServer) {
      viteServer.close().catch(() => {});
    }
    if (typeof server.closeAllConnections === 'function') {
      server.closeAllConnections();
    }
    server.close(() => {
      clearTimeout(forceTimer);
      process.exit(0);
    });
    console.log(`Qubrix Terminal shutting down on ${signal}`);
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));

  const port = Number(process.env.PORT || 3000);
  let listenAttempts = 0;
  const startListening = () => {
    listenAttempts += 1;
    server.listen(port, '0.0.0.0', () => {
      console.log(`Qubrix Terminal listening on http://0.0.0.0:${port}`);
    });
  };

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && listenAttempts < 3 && !shuttingDown) {
      console.warn(
        `Port ${port} is still in use (attempt ${listenAttempts}/3); retrying in 750ms...`
      );
      setTimeout(startListening, 750);
      return;
    }
    console.error(`HTTP server error on 0.0.0.0:${port}:`, err.message);
    process.exit(1);
  });

  await getGlobalRiskConfig().catch(() => null);
  startListening();
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
