import type { Express, RequestHandler } from 'express';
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
  submitPublicJobQuestion,
  updateApplicationReview,
} from '../services/jobsService.ts';
import type { AuthRequest } from '../../src/middleware/auth.ts';
import { validateBody, validateParams } from '../middleware/security.ts';
import {
  adminJobEmailTemplateSchema,
  adminJobQaAnswerSchema,
  jobQaSubmitSchema,
  jobStatusLookupSchema,
  positiveIntIdParamsSchema,
} from '../validation/schemas.ts';

export interface JobsRouteDeps {
  requireAuth: RequestHandler;
  requireAdmin: RequestHandler;
  rateLimit: (maxPerMin: number, scope?: string) => RequestHandler;
  recordAdminAuditLog: (entry: {
    actorUserId?: number;
    actorEmail: string;
    action: string;
    target: string;
    details: string;
  }) => Promise<unknown>;
}

export function registerJobsRoutes(app: Express, deps: JobsRouteDeps): void {
  const { requireAuth, requireAdmin, rateLimit, recordAdminAuditLog } = deps;

  app.get('/api/public/jobs', rateLimit(60, 'public:jobs:list'), async (_req, res) => {
    try {
      const payload = await listPublicJobs();
      res.json(payload);
    } catch (err) {
      console.error('Public jobs list error:', err);
      res.status(500).json({ error: 'Unable to load open positions right now.' });
    }
  });

  app.get('/api/public/jobs/:slug', rateLimit(60, 'public:jobs:detail'), async (req, res) => {
    try {
      const slug = String(req.params.slug || '').trim().toLowerCase().slice(0, 80);
      if (!slug) return res.status(400).json({ error: 'Job slug is required.' });
      const job = await getPublicJobBySlug(slug);
      if (!job) return res.status(404).json({ error: 'Position not found or closed.' });
      res.json({ job });
    } catch (err) {
      console.error('Public job detail error:', err);
      res.status(500).json({ error: 'Unable to load job details.' });
    }
  });

  app.post(
    '/api/public/jobs/status',
    rateLimit(15, 'public:jobs:status'),
    validateBody(jobStatusLookupSchema),
    async (req, res) => {
      try {
        const body = req.body as { referenceCode: string; email: string };
        const status = await lookupApplicationStatus(body.referenceCode, body.email);
        if (!status) {
          return res.status(404).json({
            error:
              'No matching application found. Verify both your reference code (QB-JOB-...) and email address.',
          });
        }
        res.json({ ok: true, application: status });
      } catch (err) {
        console.error('Public job status lookup error:', err);
        res.status(500).json({ error: 'Unable to check application status.' });
      }
    }
  );

  app.post(
    '/api/public/jobs/qa',
    rateLimit(8, 'public:jobs:qa'),
    validateBody(jobQaSubmitSchema),
    async (req, res) => {
      try {
        const body = req.body as {
          jobId?: number | null;
          askerName: string;
          askerEmail: string;
          questionText: string;
        };
        const result = await submitPublicJobQuestion({
          jobId: body.jobId ?? null,
          askerName: body.askerName,
          askerEmail: body.askerEmail,
          questionText: body.questionText,
        });
        if (!result.ok) {
          return res
            .status(result.statusCode || 400)
            .json({ error: result.error || 'Invalid question.' });
        }
        res.status(201).json({
          ok: true,
          id: result.id,
          message: 'Question submitted! Our hiring team will review and reply to your email.',
        });
      } catch (err) {
        console.error('Public job Q&A submit error:', err);
        res.status(500).json({ error: 'Unable to submit your question right now.' });
      }
    }
  );

  app.get('/api/admin/jobs/overview', requireAuth, requireAdmin, async (_req: AuthRequest, res) => {
    try {
      const overview = await getAdminJobsOverview();
      res.json(overview);
    } catch (err) {
      console.error('Admin jobs overview error:', err);
      res.status(500).json({ error: 'Failed to load Job Portal overview.' });
    }
  });

  app.post('/api/admin/jobs', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const job = await createOrUpdateJobPosting({
        body: (req.body ?? {}) as Record<string, unknown>,
        actorEmail: req.dbUser?.email || 'admin',
      });
      await recordAdminAuditLog({
        actorUserId: req.dbUser?.id,
        actorEmail: req.dbUser?.email || 'admin',
        action: 'job_posting_created',
        target: `job:${job.id}`,
        details: `${job.title} (${job.status}, ${job.screeningQuestions.length} questions)`,
      }).catch(() => {});
      res.status(201).json({ ok: true, job });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to create role.' });
    }
  });

  app.put(
    '/api/admin/jobs/:id',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const job = await createOrUpdateJobPosting({
          id,
          body: (req.body ?? {}) as Record<string, unknown>,
          actorEmail: req.dbUser?.email || 'admin',
        });
        await recordAdminAuditLog({
          actorUserId: req.dbUser?.id,
          actorEmail: req.dbUser?.email || 'admin',
          action: 'job_posting_updated',
          target: `job:${job.id}`,
          details: `${job.title} (${job.status}, ${job.screeningQuestions.length} questions)`,
        }).catch(() => {});
        res.json({ ok: true, job });
      } catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to update role.' });
      }
    }
  );

  app.delete(
    '/api/admin/jobs/:id',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const ok = await deleteJobPosting(id);
        if (!ok) return res.status(404).json({ error: 'Job posting not found.' });
        await recordAdminAuditLog({
          actorUserId: req.dbUser?.id,
          actorEmail: req.dbUser?.email || 'admin',
          action: 'job_posting_deleted',
          target: `job:${id}`,
          details: `Deleted job posting #${id}`,
        }).catch(() => {});
        res.json({ ok: true });
      } catch (err) {
        console.error('Admin delete job error:', err);
        res.status(500).json({ error: 'Failed to delete role.' });
      }
    }
  );

  app.get(
    '/api/admin/jobs/applications/export.csv',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const jobIdParam = req.query.jobId ? Number(req.query.jobId) : undefined;
        const csv = await exportApplicationsCsv(
          jobIdParam && Number.isInteger(jobIdParam) && jobIdParam > 0 ? jobIdParam : undefined
        );
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', 'attachment; filename="qubrix-job-applications.csv"');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(csv);
      } catch (err) {
        console.error('Admin export job CSV error:', err);
        res.status(500).json({ error: 'Failed to export applications CSV.' });
      }
    }
  );

  app.get(
    '/api/admin/jobs/applications/:id',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const appItem = await getApplicationWithEmails(id);
        if (!appItem) return res.status(404).json({ error: 'Application not found.' });
        res.json({ application: appItem });
      } catch (err) {
        console.error('Admin get application error:', err);
        res.status(500).json({ error: 'Failed to load application.' });
      }
    }
  );

  app.get(
    '/api/admin/jobs/applications/:id/resume',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const file = await getApplicationResumeBinary(id);
        if (!file) {
          return res.status(404).json({ error: 'No uploaded resume file found for this application.' });
        }
        res.setHeader('Content-Type', file.mimeType);
        res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(file.buffer);
      } catch (err) {
        console.error('Admin download resume error:', err);
        res.status(500).json({ error: 'Failed to download resume.' });
      }
    }
  );

  app.get(
    '/api/admin/jobs/applications/:id/image',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const file = await getApplicationImageBinary(id);
        if (!file) {
          return res.status(404).json({ error: 'No uploaded image found for this application.' });
        }
        const asDownload = req.query.download === '1';
        res.setHeader('Content-Type', file.mimeType);
        res.setHeader(
          'Content-Disposition',
          `${asDownload ? 'attachment' : 'inline'}; filename="${file.filename}"`
        );
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'private, no-store');
        res.send(file.buffer);
      } catch (err) {
        console.error('Admin fetch applicant image error:', err);
        res.status(500).json({ error: 'Failed to load applicant image.' });
      }
    }
  );

  app.put(
    '/api/admin/jobs/applications/:id',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const updated = await updateApplicationReview({
          id,
          body: (req.body ?? {}) as Record<string, unknown>,
          actorEmail: req.dbUser?.email || 'admin',
        });
        if (!updated) return res.status(404).json({ error: 'Application not found.' });
        await recordAdminAuditLog({
          actorUserId: req.dbUser?.id,
          actorEmail: req.dbUser?.email || 'admin',
          action: 'job_application_reviewed',
          target: `application:${updated.referenceCode}`,
          details: `stage=${updated.stage}, rating=${updated.rating ?? 'none'}`,
        }).catch(() => {});
        res.json({ ok: true, application: updated });
      } catch (err) {
        console.error('Admin update application error:', err);
        res.status(500).json({ error: 'Failed to update application review.' });
      }
    }
  );

  app.delete(
    '/api/admin/jobs/applications/:id',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const ok = await deleteApplication(id);
        if (!ok) return res.status(404).json({ error: 'Application not found.' });
        await recordAdminAuditLog({
          actorUserId: req.dbUser?.id,
          actorEmail: req.dbUser?.email || 'admin',
          action: 'job_application_deleted',
          target: `application:${id}`,
          details: `Deleted application #${id}`,
        }).catch(() => {});
        res.json({ ok: true });
      } catch (err) {
        console.error('Admin delete application error:', err);
        res.status(500).json({ error: 'Failed to delete application.' });
      }
    }
  );

  app.post(
    '/api/admin/jobs/applications/:id/email',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    validateBody(adminJobEmailTemplateSchema),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const body = req.body as {
          templateKey: 'ack' | 'shortlisted' | 'interview' | 'offer' | 'rejected' | 'custom';
          subject: string;
          bodyText: string;
        };
        const result = await sendApplicantEmailByAdmin({
          applicationId: id,
          templateKey: body.templateKey,
          subject: body.subject,
          bodyText: body.bodyText,
          actorEmail: req.dbUser?.email || 'admin',
          appOrigin: String(req.headers.origin || 'https://qubrix.app'),
        });
        if (!result.ok) {
          return res
            .status(result.statusCode || 400)
            .json({ error: result.error || 'Failed to log email template.' });
        }
        await recordAdminAuditLog({
          actorUserId: req.dbUser?.id,
          actorEmail: req.dbUser?.email || 'admin',
          action: 'job_applicant_template_logged',
          target: `application:${id}`,
          details: `template=${body.templateKey}, status=${result.deliveryStatus}`,
        }).catch(() => {});
        res.json(result);
      } catch (err) {
        console.error('Admin log applicant email template error:', err);
        res.status(500).json({ error: 'Failed to log email template.' });
      }
    }
  );

  app.put(
    '/api/admin/jobs/qa/:id',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    validateBody(adminJobQaAnswerSchema),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const body = req.body as {
          answerText: string;
          isPublic: boolean;
          status: 'open' | 'answered' | 'hidden';
        };
        const result = await answerJobQuestionByAdmin({
          id,
          answerText: body.answerText,
          isPublic: body.isPublic,
          status: body.status,
          sendEmailReply: false,
          actorEmail: req.dbUser?.email || 'admin',
          appOrigin: String(req.headers.origin || 'https://qubrix.app'),
        });
        if (!result.ok) return res.status(404).json({ error: 'Question not found.' });
        await recordAdminAuditLog({
          actorUserId: req.dbUser?.id,
          actorEmail: req.dbUser?.email || 'admin',
          action: 'job_question_answered',
          target: `qa:${id}`,
          details: `status=${result.question?.status}, public=${result.question?.isPublic}, manualOnly=true`,
        }).catch(() => {});
        res.json(result);
      } catch (err) {
        console.error('Admin answer Q&A error:', err);
        res.status(500).json({ error: 'Failed to update question.' });
      }
    }
  );

  app.delete(
    '/api/admin/jobs/qa/:id',
    requireAuth,
    requireAdmin,
    validateParams(positiveIntIdParamsSchema),
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params.id);
        const ok = await deleteJobQuestion(id);
        if (!ok) return res.status(404).json({ error: 'Question not found.' });
        res.json({ ok: true });
      } catch (err) {
        console.error('Admin delete Q&A error:', err);
        res.status(500).json({ error: 'Failed to delete question.' });
      }
    }
  );
}
