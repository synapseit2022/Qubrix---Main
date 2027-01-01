import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import {
  ChatAttachmentStored,
  chatAttachments,
  chatChannelMembers,
  chatChannels,
  chatMessages,
  hrEmployees,
  questionnaireResponses,
  questionnaires,
  users,
} from '../../src/db/schema.ts';
import {
  ChatAttachmentDto,
  ChatChannelDto,
  ChatChannelMemberDto,
  ChatDirectoryPersonDto,
  ChatMediaKind,
  ChatMessageDto,
  QuestionnaireAnalyticsDto,
  QuestionnaireAudience,
  QuestionnaireCategory,
  QuestionnaireDto,
  QuestionnaireQuestionDto,
  QuestionnaireQuestionSummaryDto,
  QuestionnaireResponseDto,
} from '../../src/types/operations.ts';

export const CHAT_UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'chat');
export const MAX_CHAT_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB

const CHAT_MEDIA_EPHEMERAL_SECRET = crypto.randomBytes(32).toString('hex');
function getChatMediaSecret(): string {
  return (
    process.env.CHAT_MEDIA_SECRET?.trim() ||
    process.env.SITE_SESSION_SECRET?.trim() ||
    CHAT_MEDIA_EPHEMERAL_SECRET
  );
}

const SAFE_IMAGE_MIMES = new Map<string, string>([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/jpg', '.jpg'],
  ['image/webp', '.webp'],
  ['image/gif', '.gif'],
]);

const SAFE_VIDEO_MIMES = new Map<string, string>([
  ['video/mp4', '.mp4'],
  ['video/webm', '.webm'],
  ['video/quicktime', '.mov'],
]);

const SAFE_FILE_EXTENSIONS = new Map<string, string>([
  ['.pdf', 'application/pdf'],
  ['.txt', 'text/plain; charset=utf-8'],
  ['.md', 'text/plain; charset=utf-8'],
  ['.csv', 'text/csv; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.zip', 'application/zip'],
  ['.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  ['.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.gif', 'image/gif'],
  ['.mp4', 'video/mp4'],
  ['.webm', 'video/webm'],
  ['.mov', 'video/quicktime'],
]);

export function classifyChatUpload(params: {
  originalName: string;
  mimeType: string;
  sizeBytes: number;
}): {
  ok: boolean;
  error?: string;
  mediaKind?: ChatMediaKind;
  safeMimeType?: string;
  safeExt?: string;
  sanitizedOriginalName?: string;
} {
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return { ok: false, error: 'Uploaded file cannot be empty.' };
  }
  if (params.sizeBytes > MAX_CHAT_UPLOAD_BYTES) {
    return { ok: false, error: 'File exceeds the 25 MB upload limit.' };
  }

  const rawName = path.basename(String(params.originalName || 'attachment').replace(/[\r\n\0]+/g, ''));
  const sanitizedOriginalName =
    rawName.replace(/[^\w.\-()\s]+/g, '_').trim().slice(0, 140) || 'attachment';
  const ext = path.extname(sanitizedOriginalName).toLowerCase();
  const mime = String(params.mimeType || '').split(';')[0].trim().toLowerCase();

  // Explicitly block active web script / executable extensions
  const blockedExts = new Set([
    '.html',
    '.htm',
    '.svg',
    '.js',
    '.mjs',
    '.cjs',
    '.ts',
    '.tsx',
    '.jsx',
    '.sh',
    '.bat',
    '.cmd',
    '.exe',
    '.dll',
    '.php',
  ]);
  if (blockedExts.has(ext) || mime.includes('html') || mime.includes('svg') || mime.includes('javascript')) {
    return {
      ok: false,
      error: 'Executable, HTML, and SVG files are blocked for security. Upload PNG/JPG/GIF/WebP, MP4/WebM/MOV, PDF, CSV, Office docs, TXT, or ZIP.',
    };
  }

  if (SAFE_IMAGE_MIMES.has(mime)) {
    const safeExt = SAFE_IMAGE_MIMES.get(mime)!;
    return { ok: true, mediaKind: 'image', safeMimeType: mime === 'image/jpg' ? 'image/jpeg' : mime, safeExt, sanitizedOriginalName };
  }

  if (SAFE_VIDEO_MIMES.has(mime)) {
    const safeExt = SAFE_VIDEO_MIMES.get(mime)!;
    return { ok: true, mediaKind: 'video', safeMimeType: mime, safeExt, sanitizedOriginalName };
  }

  if (SAFE_FILE_EXTENSIONS.has(ext)) {
    const resolvedMime = SAFE_FILE_EXTENSIONS.get(ext)!;
    const mediaKind: ChatMediaKind = resolvedMime.startsWith('image/')
      ? 'image'
      : resolvedMime.startsWith('video/')
      ? 'video'
      : 'file';
    return { ok: true, mediaKind, safeMimeType: resolvedMime, safeExt: ext, sanitizedOriginalName };
  }

  return {
    ok: false,
    error: 'Unsupported file type. Allowed: PNG, JPG, GIF, WebP, MP4, WebM, MOV, PDF, DOCX, XLSX, PPTX, CSV, TXT, JSON, ZIP.',
  };
}

export function signChatMediaToken(storedName: string, expMs: number): string {
  return crypto
    .createHmac('sha256', getChatMediaSecret())
    .update(`${storedName}:${expMs}`)
    .digest('hex');
}

export function verifyChatMediaToken(storedName: string, expMs: number, sig: string): boolean {
  if (!storedName || !Number.isFinite(expMs) || expMs < Date.now() || !sig) return false;
  const expected = signChatMediaToken(storedName, expMs);
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(String(sig), 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function serializeAttachmentDto(att: ChatAttachmentStored): ChatAttachmentDto {
  const exp = Date.now() + 12 * 60 * 60 * 1000;
  const sig = signChatMediaToken(att.storedName, exp);
  const baseUrl = `/api/chat/uploads/${encodeURIComponent(att.storedName)}?exp=${exp}&sig=${sig}`;
  return {
    id: att.id,
    storedName: att.storedName,
    originalName: att.originalName,
    mimeType: att.mimeType,
    mediaKind: att.mediaKind,
    sizeBytes: att.sizeBytes,
    url: baseUrl,
    downloadUrl: `${baseUrl}&dl=1`,
  };
}

function serializeMember(r: typeof chatChannelMembers.$inferSelect): ChatChannelMemberDto {
  return {
    id: r.id,
    channelId: r.channelId,
    userId: r.userId,
    userEmail: r.userEmail,
    userName: r.userName || r.userEmail.split('@')[0],
    userRole: r.userRole,
    membershipStatus: r.membershipStatus === 'left' ? 'left' : 'joined',
    addedByEmail: r.addedByEmail,
    joinedAt: r.joinedAt.toISOString(),
  };
}

function serializeChannel(
  r: typeof chatChannels.$inferSelect,
  extras?: {
    messageCount?: number;
    memberCount?: number;
    membershipStatus?: 'joined' | 'left' | 'available';
    members?: ChatChannelMemberDto[];
  }
): ChatChannelDto {
  return {
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    department: r.department,
    isPrivate: r.isPrivate,
    createdByEmail: r.createdByEmail,
    createdAt: r.createdAt.toISOString(),
    ...(extras?.messageCount !== undefined ? { messageCount: extras.messageCount } : {}),
    ...(extras?.memberCount !== undefined ? { memberCount: extras.memberCount } : {}),
    ...(extras?.membershipStatus ? { membershipStatus: extras.membershipStatus } : {}),
    ...(extras?.members ? { members: extras.members } : {}),
  };
}

function serializeMessage(r: typeof chatMessages.$inferSelect): ChatMessageDto {
  const rawAtts = Array.isArray(r.attachmentsJson) ? r.attachmentsJson : [];
  const rawReacts =
    r.reactionsJson && typeof r.reactionsJson === 'object' ? r.reactionsJson : {};
  return {
    id: r.id,
    channelId: r.channelId,
    senderUserId: r.senderUserId ?? null,
    senderEmail: r.senderEmail,
    senderName: r.senderName,
    senderRole: r.senderRole,
    messageType: r.messageType === 'system' ? 'system' : 'text',
    body: r.body,
    attachments: rawAtts.map(serializeAttachmentDto),
    reactions: rawReacts,
    replyToId: r.replyToId ?? null,
    createdAt: r.createdAt.toISOString(),
  };
}

function serializeQuestionnaire(
  r: typeof questionnaires.$inferSelect,
  meta?: {
    responseCount?: number;
    userSubmitted?: boolean;
    userLastSubmittedAt?: string | null;
  }
): QuestionnaireDto {
  return {
    id: r.id,
    title: r.title,
    description: r.description,
    category: r.category as QuestionnaireCategory,
    targetAudience: r.targetAudience as QuestionnaireAudience,
    questions: Array.isArray(r.questionsJson) ? r.questionsJson : [],
    isActive: r.isActive,
    allowMultiple: r.allowMultiple,
    createdByEmail: r.createdByEmail,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
    ...meta,
  };
}

function serializeResponse(r: typeof questionnaireResponses.$inferSelect): QuestionnaireResponseDto {
  return {
    id: r.id,
    questionnaireId: r.questionnaireId,
    userId: r.userId,
    userEmail: r.userEmail,
    userPackageSlug: r.userPackageSlug,
    answers: (r.answersJson || {}) as Record<string, string | string[] | number | boolean>,
    submittedAt: r.submittedAt.toISOString(),
  };
}

export async function ensureWorkplaceSeeded(adminEmail = 'sashadab06@gmail.com'): Promise<void> {
  const existingChannels = await db.select().from(chatChannels).limit(1);
  if (existingChannels.length === 0) {
    await db
      .insert(chatChannels)
      .values([
        {
          slug: 'general',
          name: 'General Team',
          description: 'Company-wide announcements, shift handoffs, and daily coordination.',
          department: 'All Hands',
          isPrivate: false,
          createdByEmail: adminEmail,
        },
        {
          slug: 'support-ops',
          name: 'Support Ops',
          description: 'Live customer ticket escalations, billing verifications, and SLA triage.',
          department: 'Support & Member Success',
          isPrivate: false,
          createdByEmail: adminEmail,
        },
        {
          slug: 'engineering',
          name: 'Engineering',
          description: 'Deployments, database health, bug triage, and architecture coordination.',
          department: 'Platform & Quant Engineering',
          isPrivate: false,
          createdByEmail: adminEmail,
        },
        {
          slug: 'growth-marketing',
          name: 'Growth & Marketing',
          description: 'Agency partner campaigns, retention CRM, and user survey insights.',
          department: 'Growth & Agency Partners',
          isPrivate: false,
          createdByEmail: adminEmail,
        },
        {
          slug: 'leadership',
          name: 'Leadership & HR',
          description: 'Executive decisions, OKR reviews, and people operations.',
          department: 'Executive & Operations',
          isPrivate: true,
          createdByEmail: adminEmail,
        },
      ])
      .onConflictDoNothing();
  }

  const existingSurveys = await db.select().from(questionnaires).limit(1);
  if (existingSurveys.length === 0) {
    await db.insert(questionnaires).values([
      {
        title: 'Member Onboarding & Workspace Experience Survey',
        description:
          'Help us tailor Qubrix tools, alert workflows, and account support to your daily goals.',
        category: 'onboarding',
        targetAudience: 'all',
        isActive: true,
        allowMultiple: false,
        createdByEmail: adminEmail,
        questionsJson: [
          {
            id: 'q_experience',
            prompt: 'Which workflow do you rely on most inside Qubrix?',
            type: 'single_choice',
            required: true,
            options: [
              'Live Market Explorer & Signals',
              'Price Alerts & Watchlists',
              'Paper Trading & Backtesting',
              'Equities & Macro Research',
            ],
          },
          {
            id: 'q_rating',
            prompt: 'How satisfied are you with platform speed and responsiveness (1-5)?',
            type: 'rating_1_5',
            required: true,
          },
          {
            id: 'q_channels',
            prompt: 'Which notification channels would you like prioritized?',
            type: 'multi_choice',
            required: false,
            options: ['In-App Alerts', 'Email Digest', 'Web Push', 'Telegram / Webhook'],
          },
          {
            id: 'q_recommend',
            prompt: 'Would you recommend Qubrix to a colleague?',
            type: 'boolean',
            required: true,
          },
          {
            id: 'q_notes',
            prompt: 'What single management or research feature should we prioritize next?',
            type: 'text',
            required: false,
          },
        ],
      },
    ]);
  }
}

// ============================================================================
// EMPLOYEE CHAT OPERATIONS
// ============================================================================

export async function listWorkspaceChatDirectory(): Promise<ChatDirectoryPersonDto[]> {
  const [allUsers, allEmployees] = await Promise.all([
    db.select().from(users),
    db.select().from(hrEmployees),
  ]);

  const empByUserId = new Map<number, typeof hrEmployees.$inferSelect>();
  const empByEmail = new Map<string, typeof hrEmployees.$inferSelect>();
  for (const e of allEmployees) {
    if (e.userId) empByUserId.set(e.userId, e);
    empByEmail.set(e.email.trim().toLowerCase(), e);
  }

  const out: ChatDirectoryPersonDto[] = [];
  for (const u of allUsers) {
    if (u.isSuspended) continue;
    const emp = empByUserId.get(u.id) || empByEmail.get(u.email.trim().toLowerCase());
    const isStaff =
      u.role === 'admin' ||
      u.role === 'support' ||
      u.role === 'apptester' ||
      Boolean(emp && emp.status !== 'offboarded');
    out.push({
      userId: u.id,
      email: u.email,
      displayName: emp?.fullName || u.displayName || u.email.split('@')[0],
      role: u.role,
      department: emp?.department || (u.role === 'admin' ? 'Executive & Operations' : u.role === 'support' ? 'Support & Member Success' : 'Workspace'),
      jobTitle: emp?.jobTitle || (u.role === 'admin' ? 'Administrator' : u.role === 'support' ? 'Support Desk' : u.role === 'apptester' ? 'QA Tester' : 'Member'),
      isStaff,
    });
  }

  return out.sort((a, b) => {
    if (a.isStaff !== b.isStaff) return a.isStaff ? -1 : 1;
    return a.displayName.localeCompare(b.displayName);
  });
}

export async function listChatChannelsForUser(caller: {
  id: number;
  email: string;
  role: string;
}): Promise<ChatChannelDto[]> {
  await ensureWorkplaceSeeded().catch(() => {});
  const [allChannels, allMembers, counts] = await Promise.all([
    db.select().from(chatChannels).orderBy(chatChannels.id),
    db.select().from(chatChannelMembers),
    db
      .select({
        channelId: chatMessages.channelId,
        total: sql<number>`count(*)::int`,
      })
      .from(chatMessages)
      .groupBy(chatMessages.channelId),
  ]);

  const countMap = new Map(counts.map((c) => [c.channelId, Number(c.total || 0)]));
  const membersByChannel = new Map<number, Array<typeof chatChannelMembers.$inferSelect>>();
  for (const m of allMembers) {
    const arr = membersByChannel.get(m.channelId) ?? [];
    arr.push(m);
    membersByChannel.set(m.channelId, arr);
  }

  const callerEmail = caller.email.trim().toLowerCase();
  const results: ChatChannelDto[] = [];

  for (const ch of allChannels) {
    const rawMembers = membersByChannel.get(ch.id) ?? [];
    const joinedMembers = rawMembers.filter((m) => m.membershipStatus === 'joined').map(serializeMember);
    const callerRow = rawMembers.find((m) => m.userId === caller.id);
    const isCreator = ch.createdByEmail.trim().toLowerCase() === callerEmail;

    if (ch.isPrivate) {
      const hasLegacyLeadershipAccess =
        ch.slug === 'leadership' &&
        joinedMembers.length === 0 &&
        (caller.role === 'admin' || caller.role === 'support') &&
        callerRow?.membershipStatus !== 'left';
      const isJoined =
        callerRow?.membershipStatus === 'joined' ||
        (isCreator && callerRow?.membershipStatus !== 'left') ||
        (caller.role === 'admin' && callerRow?.membershipStatus !== 'left' && joinedMembers.length === 0) ||
        hasLegacyLeadershipAccess;

      if (!isJoined && caller.role !== 'admin') continue;
      const status: 'joined' | 'left' | 'available' =
        callerRow?.membershipStatus === 'left'
          ? 'left'
          : isJoined
          ? 'joined'
          : 'available';
      results.push(
        serializeChannel(ch, {
          messageCount: countMap.get(ch.id) ?? 0,
          memberCount: joinedMembers.length,
          membershipStatus: status,
          members: joinedMembers,
        })
      );
    } else {
      const status: 'joined' | 'left' | 'available' =
        callerRow?.membershipStatus === 'left' ? 'left' : 'joined';
      results.push(
        serializeChannel(ch, {
          messageCount: countMap.get(ch.id) ?? 0,
          memberCount: joinedMembers.length,
          membershipStatus: status,
          members: joinedMembers,
        })
      );
    }
  }

  return results;
}

export async function canUserAccessChatChannel(
  channelId: number,
  caller: { id: number; email: string; role: string }
): Promise<{ allowed: boolean; channel?: typeof chatChannels.$inferSelect }> {
  const [ch] = await db
    .select()
    .from(chatChannels)
    .where(eq(chatChannels.id, channelId))
    .limit(1);
  if (!ch) return { allowed: false };
  if (!ch.isPrivate || caller.role === 'admin') return { allowed: true, channel: ch };

  const [memberRow] = await db
    .select()
    .from(chatChannelMembers)
    .where(and(eq(chatChannelMembers.channelId, channelId), eq(chatChannelMembers.userId, caller.id)))
    .limit(1);

  if (memberRow?.membershipStatus === 'joined') return { allowed: true, channel: ch };
  if (memberRow?.membershipStatus === 'left') return { allowed: false, channel: ch };
  if (ch.createdByEmail.trim().toLowerCase() === caller.email.trim().toLowerCase()) {
    return { allowed: true, channel: ch };
  }
  if (ch.slug === 'leadership' && caller.role === 'support') {
    return { allowed: true, channel: ch };
  }
  return { allowed: false, channel: ch };
}

export async function createChatChannel(input: {
  name: string;
  description?: string;
  department?: string;
  isPrivate?: boolean;
  createdByUserId?: number;
  createdByName?: string;
  createdByRole?: string;
  createdByEmail: string;
  memberUserIds?: number[];
}): Promise<ChatChannelDto> {
  const cleanName = input.name.trim();
  const baseSlug =
    cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || `room-${Date.now().toString(36)}`;
  const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
  const [row] = await db
    .insert(chatChannels)
    .values({
      slug,
      name: cleanName,
      description: (input.description || '').trim(),
      department: (input.department || 'All Hands').trim(),
      isPrivate: Boolean(input.isPrivate),
      createdByEmail: input.createdByEmail,
    })
    .returning();

  const targetIds = new Set<number>();
  if (input.createdByUserId) targetIds.add(input.createdByUserId);
  for (const id of input.memberUserIds || []) {
    if (Number.isFinite(Number(id)) && Number(id) > 0) targetIds.add(Number(id));
  }

  let members: ChatChannelMemberDto[] = [];
  if (targetIds.size > 0) {
    const matchedUsers = await db
      .select()
      .from(users)
      .where(inArray(users.id, Array.from(targetIds)));

    const toInsert = matchedUsers
      .filter((u) => !u.isSuspended)
      .map((u) => ({
        channelId: row.id,
        userId: u.id,
        userEmail: u.email,
        userName: u.displayName || u.email.split('@')[0],
        userRole: u.role,
        membershipStatus: 'joined',
        addedByEmail: input.createdByEmail,
      }));

    if (toInsert.length > 0) {
      const inserted = await db.insert(chatChannelMembers).values(toInsert).returning();
      members = inserted.map(serializeMember);
    }
  }

  return serializeChannel(row, {
    messageCount: 0,
    memberCount: members.length,
    membershipStatus: 'joined',
    members,
  });
}

async function postSystemChannelMessage(params: {
  channelId: number;
  actorEmail: string;
  actorName: string;
  body: string;
}): Promise<ChatMessageDto> {
  const [row] = await db
    .insert(chatMessages)
    .values({
      channelId: params.channelId,
      senderUserId: null,
      senderEmail: params.actorEmail,
      senderName: params.actorName || params.actorEmail.split('@')[0],
      senderRole: 'system',
      messageType: 'system',
      body: params.body.slice(0, 500),
      attachmentsJson: [],
      reactionsJson: {},
      replyToId: null,
    })
    .returning();
  return serializeMessage(row);
}

export async function addMembersToChatChannel(params: {
  channelId: number;
  userIds: number[];
  actor: { id: number; email: string; name: string; role: string };
}): Promise<{ members: ChatChannelMemberDto[]; systemMessage?: ChatMessageDto }> {
  const access = await canUserAccessChatChannel(params.channelId, params.actor);
  if (!access.allowed || !access.channel) {
    throw new Error('You do not have permission to manage members in this channel.');
  }

  const cleanIds = Array.from(
    new Set(params.userIds.map(Number).filter((n) => Number.isFinite(n) && n > 0))
  ).slice(0, 50);
  if (cleanIds.length === 0) {
    throw new Error('Select at least one person to add.');
  }

  const targetUsers = await db.select().from(users).where(inArray(users.id, cleanIds));
  const activeUsers = targetUsers.filter((u) => !u.isSuspended);
  if (activeUsers.length === 0) {
    throw new Error('No eligible active users found for selection.');
  }

  const existingRows = await db
    .select()
    .from(chatChannelMembers)
    .where(eq(chatChannelMembers.channelId, params.channelId));
  const existingByUserId = new Map(existingRows.map((r) => [r.userId, r]));

  const addedNames: string[] = [];
  for (const u of activeUsers) {
    const existing = existingByUserId.get(u.id);
    const displayName = u.displayName || u.email.split('@')[0];
    if (!existing) {
      await db.insert(chatChannelMembers).values({
        channelId: params.channelId,
        userId: u.id,
        userEmail: u.email,
        userName: displayName,
        userRole: u.role,
        membershipStatus: 'joined',
        addedByEmail: params.actor.email,
      });
      addedNames.push(displayName);
    } else if (existing.membershipStatus !== 'joined') {
      await db
        .update(chatChannelMembers)
        .set({
          membershipStatus: 'joined',
          userName: displayName,
          userRole: u.role,
          addedByEmail: params.actor.email,
          updatedAt: new Date(),
        })
        .where(eq(chatChannelMembers.id, existing.id));
      addedNames.push(displayName);
    }
  }

  let systemMessage: ChatMessageDto | undefined;
  if (addedNames.length > 0) {
    const summaryNames =
      addedNames.length <= 3
        ? addedNames.join(', ')
        : `${addedNames.slice(0, 3).join(', ')} and ${addedNames.length - 3} more`;
    systemMessage = await postSystemChannelMessage({
      channelId: params.channelId,
      actorEmail: params.actor.email,
      actorName: params.actor.name,
      body: `${params.actor.name} added ${summaryNames} to #${access.channel.slug}.`,
    });
  }

  const updated = await db
    .select()
    .from(chatChannelMembers)
    .where(
      and(
        eq(chatChannelMembers.channelId, params.channelId),
        eq(chatChannelMembers.membershipStatus, 'joined')
      )
    );
  return { members: updated.map(serializeMember), systemMessage };
}

export async function removeOrLeaveChatChannel(params: {
  channelId: number;
  targetUserId: number;
  actor: { id: number; email: string; name: string; role: string };
}): Promise<{ members: ChatChannelMemberDto[]; systemMessage?: ChatMessageDto; leftSelf: boolean }> {
  const [ch] = await db
    .select()
    .from(chatChannels)
    .where(eq(chatChannels.id, params.channelId))
    .limit(1);
  if (!ch) throw new Error('Channel not found.');

  const isSelf = params.targetUserId === params.actor.id;
  const isCreator = ch.createdByEmail.trim().toLowerCase() === params.actor.email.trim().toLowerCase();
  if (!isSelf && params.actor.role !== 'admin' && !isCreator) {
    throw new Error('Only channel creators or admins can remove other members.');
  }

  const [targetUser] = await db
    .select()
    .from(users)
    .where(eq(users.id, params.targetUserId))
    .limit(1);
  if (!targetUser) throw new Error('User not found.');

  const targetName = targetUser.displayName || targetUser.email.split('@')[0];
  const [existing] = await db
    .select()
    .from(chatChannelMembers)
    .where(
      and(
        eq(chatChannelMembers.channelId, params.channelId),
        eq(chatChannelMembers.userId, params.targetUserId)
      )
    )
    .limit(1);

  if (existing) {
    await db
      .update(chatChannelMembers)
      .set({
        membershipStatus: 'left',
        updatedAt: new Date(),
      })
      .where(eq(chatChannelMembers.id, existing.id));
  } else {
    await db.insert(chatChannelMembers).values({
      channelId: params.channelId,
      userId: targetUser.id,
      userEmail: targetUser.email,
      userName: targetName,
      userRole: targetUser.role,
      membershipStatus: 'left',
      addedByEmail: params.actor.email,
    });
  }

  const systemMessage = await postSystemChannelMessage({
    channelId: params.channelId,
    actorEmail: params.actor.email,
    actorName: params.actor.name,
    body: isSelf
      ? `${targetName} left #${ch.slug}.`
      : `${params.actor.name} removed ${targetName} from #${ch.slug}.`,
  });

  const updated = await db
    .select()
    .from(chatChannelMembers)
    .where(
      and(
        eq(chatChannelMembers.channelId, params.channelId),
        eq(chatChannelMembers.membershipStatus, 'joined')
      )
    );
  return { members: updated.map(serializeMember), systemMessage, leftSelf: isSelf };
}

export async function saveUploadedChatAttachment(params: {
  channelId: number | null;
  uploaderUserId: number;
  uploaderEmail: string;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
}): Promise<ChatAttachmentDto> {
  const checked = classifyChatUpload({
    originalName: params.originalName,
    mimeType: params.mimeType,
    sizeBytes: params.buffer.length,
  });
  if (!checked.ok || !checked.mediaKind || !checked.safeMimeType || !checked.safeExt || !checked.sanitizedOriginalName) {
    throw new Error(checked.error || 'Invalid file upload.');
  }

  await fs.promises.mkdir(CHAT_UPLOAD_DIR, { recursive: true });
  const storedName = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${checked.safeExt}`;
  const targetPath = path.resolve(CHAT_UPLOAD_DIR, storedName);
  if (!targetPath.startsWith(CHAT_UPLOAD_DIR + path.sep)) {
    throw new Error('Invalid upload target path.');
  }
  await fs.promises.writeFile(targetPath, params.buffer);

  const [row] = await db
    .insert(chatAttachments)
    .values({
      channelId: params.channelId,
      uploaderUserId: params.uploaderUserId,
      uploaderEmail: params.uploaderEmail,
      storedName,
      originalName: checked.sanitizedOriginalName,
      mimeType: checked.safeMimeType,
      mediaKind: checked.mediaKind,
      sizeBytes: params.buffer.length,
    })
    .returning();

  return serializeAttachmentDto({
    id: row.id,
    storedName: row.storedName,
    originalName: row.originalName,
    mimeType: row.mimeType,
    mediaKind: row.mediaKind as ChatMediaKind,
    sizeBytes: row.sizeBytes,
  });
}

export async function findChatAttachmentByStoredName(storedName: string) {
  const safeBase = path.basename(String(storedName || ''));
  if (!safeBase || !/^[0-9a-zA-Z._-]+$/.test(safeBase)) return null;
  const [row] = await db
    .select()
    .from(chatAttachments)
    .where(eq(chatAttachments.storedName, safeBase))
    .limit(1);
  if (!row) return null;
  const filePath = path.resolve(CHAT_UPLOAD_DIR, row.storedName);
  if (!filePath.startsWith(CHAT_UPLOAD_DIR + path.sep)) return null;
  return { row, filePath };
}

export async function listChannelMessages(channelId: number, limit = 120): Promise<ChatMessageDto[]> {
  const rows = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.channelId, channelId))
    .orderBy(desc(chatMessages.id))
    .limit(Math.max(1, Math.min(200, limit)));
  return rows.reverse().map(serializeMessage);
}

export async function postChannelMessage(input: {
  channelId: number;
  senderUserId: number;
  senderEmail: string;
  senderName: string;
  senderRole: string;
  body: string;
  attachmentIds?: number[];
  replyToId?: number | null;
}): Promise<ChatMessageDto> {
  const body = input.body.trim();
  const cleanAttIds = Array.from(
    new Set((input.attachmentIds || []).map(Number).filter((n) => Number.isFinite(n) && n > 0))
  ).slice(0, 6);

  if (!body && cleanAttIds.length === 0) {
    throw new Error('Message text or at least one attachment is required.');
  }

  const [ch] = await db
    .select()
    .from(chatChannels)
    .where(eq(chatChannels.id, input.channelId))
    .limit(1);
  if (!ch) throw new Error('Chat channel not found.');

  let storedAttachments: ChatAttachmentStored[] = [];
  if (cleanAttIds.length > 0) {
    const attRows = await db
      .select()
      .from(chatAttachments)
      .where(
        and(
          inArray(chatAttachments.id, cleanAttIds),
          eq(chatAttachments.uploaderUserId, input.senderUserId)
        )
      );
    storedAttachments = attRows.map((a) => ({
      id: a.id,
      storedName: a.storedName,
      originalName: a.originalName,
      mimeType: a.mimeType,
      mediaKind: (a.mediaKind === 'image' || a.mediaKind === 'video' ? a.mediaKind : 'file') as ChatMediaKind,
      sizeBytes: a.sizeBytes,
    }));
  }

  const [row] = await db
    .insert(chatMessages)
    .values({
      channelId: ch.id,
      senderUserId: input.senderUserId,
      senderEmail: input.senderEmail,
      senderName: input.senderName || input.senderEmail.split('@')[0],
      senderRole: input.senderRole,
      messageType: 'text',
      body: body.slice(0, 2000),
      attachmentsJson: storedAttachments,
      reactionsJson: {},
      replyToId: input.replyToId ?? null,
    })
    .returning();
  return serializeMessage(row);
}

export async function toggleChatMessageReaction(params: {
  messageId: number;
  emoji: string;
  userEmail: string;
  actor?: { id: number; email: string; role: string };
}): Promise<ChatMessageDto> {
  const cleanEmoji = String(params.emoji || '').trim().slice(0, 8);
  const allowedEmojis = new Set(['👍', '✅', '🔥', '👀', '❤️', '🚀']);
  if (!allowedEmojis.has(cleanEmoji)) {
    throw new Error('Unsupported reaction emoji.');
  }

  const [msg] = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.id, params.messageId))
    .limit(1);
  if (!msg) throw new Error('Message not found.');

  if (params.actor) {
    const access = await canUserAccessChatChannel(msg.channelId, params.actor);
    if (!access.allowed) {
      throw new Error('You do not have access to react in this channel.');
    }
  }

  const current = { ...(msg.reactionsJson || {}) };
  const list = Array.isArray(current[cleanEmoji]) ? [...current[cleanEmoji]] : [];
  const lowerEmail = params.userEmail.trim().toLowerCase();
  const idx = list.findIndex((e) => e.toLowerCase() === lowerEmail);
  if (idx >= 0) {
    list.splice(idx, 1);
  } else {
    list.push(lowerEmail);
  }
  if (list.length === 0) {
    delete current[cleanEmoji];
  } else {
    current[cleanEmoji] = list;
  }

  const [updated] = await db
    .update(chatMessages)
    .set({ reactionsJson: current })
    .where(eq(chatMessages.id, msg.id))
    .returning();
  return serializeMessage(updated);
}

export async function deleteChatMessageById(params: {
  messageId: number;
  actor: { id: number; email: string; role: string };
}): Promise<{ id: number; channelId: number }> {
  const [msg] = await db
    .select()
    .from(chatMessages)
    .where(eq(chatMessages.id, params.messageId))
    .limit(1);
  if (!msg) throw new Error('Message not found.');

  const isOwner =
    msg.senderUserId === params.actor.id ||
    msg.senderEmail.trim().toLowerCase() === params.actor.email.trim().toLowerCase();
  if (!isOwner && params.actor.role !== 'admin') {
    throw new Error('Only the sender or an admin can delete this message.');
  }

  await db.delete(chatMessages).where(eq(chatMessages.id, msg.id));
  return { id: msg.id, channelId: msg.channelId };
}

// ============================================================================
// MEMBER QUESTIONNAIRES & ANALYTICS
// ============================================================================

export async function listQuestionnairesForMember(input: {
  userId: number;
  packageSlug: string;
  isAdmin: boolean;
}): Promise<QuestionnaireDto[]> {
  await ensureWorkplaceSeeded().catch(() => {});
  const all = await db.select().from(questionnaires).orderBy(desc(questionnaires.createdAt));

  const [allCounts, myResponses] = await Promise.all([
    db
      .select({
        questionnaireId: questionnaireResponses.questionnaireId,
        total: sql<number>`count(*)::int`,
      })
      .from(questionnaireResponses)
      .groupBy(questionnaireResponses.questionnaireId),
    db
      .select()
      .from(questionnaireResponses)
      .where(eq(questionnaireResponses.userId, input.userId))
      .orderBy(desc(questionnaireResponses.submittedAt)),
  ]);

  const countMap = new Map(allCounts.map((c) => [c.questionnaireId, Number(c.total || 0)]));
  const myMap = new Map<number, string>();
  for (const r of myResponses) {
    if (!myMap.has(r.questionnaireId)) {
      myMap.set(r.questionnaireId, r.submittedAt.toISOString());
    }
  }

  return all
    .filter((q) => {
      if (input.isAdmin) return true;
      if (!q.isActive) return false;
      return q.targetAudience === 'all' || q.targetAudience === input.packageSlug;
    })
    .map((q) =>
      serializeQuestionnaire(q, {
        responseCount: countMap.get(q.id) ?? 0,
        userSubmitted: myMap.has(q.id),
        userLastSubmittedAt: myMap.get(q.id) ?? null,
      })
    );
}

export async function createQuestionnaire(input: {
  title: string;
  description?: string;
  category?: QuestionnaireCategory;
  targetAudience?: QuestionnaireAudience;
  questions: QuestionnaireQuestionDto[];
  isActive?: boolean;
  allowMultiple?: boolean;
  createdByEmail: string;
}): Promise<QuestionnaireDto> {
  if (!input.title.trim()) throw new Error('Questionnaire title is required.');
  if (!Array.isArray(input.questions) || input.questions.length === 0) {
    throw new Error('At least one question is required.');
  }
  const cleanQuestions = input.questions.map((q, idx) => ({
    id: (q.id || `q_${idx + 1}`).trim(),
    prompt: q.prompt.trim(),
    type: q.type,
    required: Boolean(q.required),
    options: Array.isArray(q.options)
      ? q.options.map((o) => o.trim()).filter(Boolean)
      : undefined,
  }));

  const [row] = await db
    .insert(questionnaires)
    .values({
      title: input.title.trim(),
      description: (input.description || '').trim(),
      category: input.category || 'onboarding',
      targetAudience: input.targetAudience || 'all',
      questionsJson: cleanQuestions,
      isActive: input.isActive !== false,
      allowMultiple: Boolean(input.allowMultiple),
      createdByEmail: input.createdByEmail,
    })
    .returning();
  return serializeQuestionnaire(row, { responseCount: 0, userSubmitted: false });
}

export async function toggleQuestionnaireActive(id: number, isActive: boolean): Promise<QuestionnaireDto | null> {
  const [updated] = await db
    .update(questionnaires)
    .set({ isActive, updatedAt: new Date() })
    .where(eq(questionnaires.id, id))
    .returning();
  return updated ? serializeQuestionnaire(updated) : null;
}

export async function deleteQuestionnaire(id: number): Promise<void> {
  await db.delete(questionnaires).where(eq(questionnaires.id, id));
}

export function validateQuestionnaireSubmission(
  questions: QuestionnaireQuestionDto[],
  answers: Record<string, unknown>
): Record<string, string | string[] | number | boolean> {
  const cleaned: Record<string, string | string[] | number | boolean> = {};
  for (const q of questions) {
    const val = answers[q.id];
    const isEmpty =
      val === undefined ||
      val === null ||
      (typeof val === 'string' && val.trim() === '') ||
      (Array.isArray(val) && val.length === 0);

    if (q.required && isEmpty) {
      throw new Error(`Please answer required question: "${q.prompt}"`);
    }
    if (isEmpty) continue;

    if (q.type === 'rating_1_5') {
      const n = Number(val);
      if (!Number.isFinite(n) || n < 1 || n > 5) {
        throw new Error(`Rating for "${q.prompt}" must be between 1 and 5.`);
      }
      cleaned[q.id] = Math.round(n);
    } else if (q.type === 'boolean') {
      cleaned[q.id] = Boolean(val);
    } else if (q.type === 'multi_choice') {
      cleaned[q.id] = Array.isArray(val) ? val.map((x) => String(x).trim()).filter(Boolean) : [String(val)];
    } else {
      cleaned[q.id] = String(val).trim().slice(0, 2000);
    }
  }
  return cleaned;
}

export async function submitQuestionnaireResponse(input: {
  questionnaireId: number;
  userId: number;
  userEmail: string;
  userPackageSlug: string;
  answers: Record<string, unknown>;
}): Promise<QuestionnaireResponseDto> {
  const [q] = await db
    .select()
    .from(questionnaires)
    .where(eq(questionnaires.id, input.questionnaireId))
    .limit(1);
  if (!q) throw new Error('Questionnaire not found.');
  if (!q.isActive) throw new Error('This questionnaire is currently closed.');

  if (!q.allowMultiple) {
    const existing = await db
      .select({ id: questionnaireResponses.id })
      .from(questionnaireResponses)
      .where(
        and(
          eq(questionnaireResponses.questionnaireId, q.id),
          eq(questionnaireResponses.userId, input.userId)
        )
      )
      .limit(1);
    if (existing.length > 0) {
      throw new Error('You have already submitted a response to this questionnaire.');
    }
  }

  const cleaned = validateQuestionnaireSubmission(q.questionsJson || [], input.answers || {});
  const [row] = await db
    .insert(questionnaireResponses)
    .values({
      questionnaireId: q.id,
      userId: input.userId,
      userEmail: input.userEmail,
      userPackageSlug: input.userPackageSlug,
      answersJson: cleaned,
    })
    .returning();
  return serializeResponse(row);
}

export function aggregateQuestionnaireAnalytics(
  q: QuestionnaireDto,
  responses: QuestionnaireResponseDto[]
): QuestionnaireAnalyticsDto {
  const questionSummaries: QuestionnaireQuestionSummaryDto[] = q.questions.map((question) => {
    const rawValues = responses
      .map((r) => r.answers[question.id])
      .filter((v) => v !== undefined && v !== null && v !== '');

    if (question.type === 'rating_1_5') {
      const nums = rawValues.map((v) => Number(v)).filter((n) => Number.isFinite(n));
      const avg = nums.length > 0 ? Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2)) : 0;
      const buckets = [1, 2, 3, 4, 5].map((star) => {
        const count = nums.filter((n) => Math.round(n) === star).length;
        return {
          label: `${star} / 5`,
          count,
          pct: nums.length > 0 ? Math.round((count / nums.length) * 100) : 0,
        };
      });
      return {
        questionId: question.id,
        prompt: question.prompt,
        type: question.type,
        totalAnswers: nums.length,
        averageRating: avg,
        optionCounts: buckets,
      };
    }

    if (question.type === 'boolean') {
      const yesCount = rawValues.filter((v) => v === true || v === 'true' || v === 'Yes').length;
      const noCount = rawValues.length - yesCount;
      const total = rawValues.length;
      return {
        questionId: question.id,
        prompt: question.prompt,
        type: question.type,
        totalAnswers: total,
        optionCounts: [
          { label: 'Yes', count: yesCount, pct: total > 0 ? Math.round((yesCount / total) * 100) : 0 },
          { label: 'No', count: noCount, pct: total > 0 ? Math.round((noCount / total) * 100) : 0 },
        ],
      };
    }

    if (question.type === 'single_choice' || question.type === 'multi_choice') {
      const counts = new Map<string, number>();
      for (const opt of question.options || []) counts.set(opt, 0);
      for (const val of rawValues) {
        const arr = Array.isArray(val) ? val : [String(val)];
        for (const item of arr) {
          counts.set(item, (counts.get(item) || 0) + 1);
        }
      }
      const total = rawValues.length;
      const optionCounts = Array.from(counts.entries()).map(([label, count]) => ({
        label,
        count,
        pct: total > 0 ? Math.round((count / total) * 100) : 0,
      }));
      return {
        questionId: question.id,
        prompt: question.prompt,
        type: question.type,
        totalAnswers: total,
        optionCounts,
      };
    }

    return {
      questionId: question.id,
      prompt: question.prompt,
      type: question.type,
      totalAnswers: rawValues.length,
      recentTextAnswers: rawValues.slice(0, 12).map((v) => String(v)),
    };
  });

  return {
    questionnaire: q,
    totalResponses: responses.length,
    responses,
    questionSummaries,
  };
}

export async function getQuestionnaireAnalytics(questionnaireId: number): Promise<QuestionnaireAnalyticsDto | null> {
  const [q] = await db
    .select()
    .from(questionnaires)
    .where(eq(questionnaires.id, questionnaireId))
    .limit(1);
  if (!q) return null;

  const rows = await db
    .select()
    .from(questionnaireResponses)
    .where(eq(questionnaireResponses.questionnaireId, questionnaireId))
    .orderBy(desc(questionnaireResponses.submittedAt));

  const serializedResponses = rows.map(serializeResponse);
  const dto = serializeQuestionnaire(q, { responseCount: serializedResponses.length });
  return aggregateQuestionnaireAnalytics(dto, serializedResponses);
}
