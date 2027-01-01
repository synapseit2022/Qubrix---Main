import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Film,
  Hash,
  Image as ImageIcon,
  Info,
  Lock,
  LogOut,
  Maximize2,
  Search,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type {
  ChatAttachmentDto,
  ChatChannelDto,
  ChatDirectoryPersonDto,
  ChatMessageDto,
  ChatPresenceMemberDto,
} from '../../types/operations.ts';

export const CHAT_REACTION_EMOJIS = ['👍', '✅', '🔥', '👀', '❤️', '🚀'] as const;

const AVATAR_TONES = [
  'bg-sky-500/12 text-sky-700 dark:text-sky-300 border-sky-500/25',
  'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 border-indigo-500/25',
  'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 border-emerald-500/25',
  'bg-amber-500/12 text-amber-700 dark:text-amber-300 border-amber-500/25',
  'bg-violet-500/12 text-violet-700 dark:text-violet-300 border-violet-500/25',
  'bg-teal-500/12 text-teal-700 dark:text-teal-300 border-teal-500/25',
] as const;

export function getChatAvatarTone(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

export function getChatInitials(nameOrEmail: string): string {
  const clean = (nameOrEmail || 'TM').trim();
  const words = clean.split(/[\s@._-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function formatChatRoleLabel(role: string): string {
  const r = (role || 'member').toLowerCase();
  if (r === 'admin') return 'Admin';
  if (r === 'support') return 'Support';
  if (r === 'apptester') return 'QA Tester';
  return 'Staff';
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function renderAttachmentIcon(att: ChatAttachmentDto, className = 'w-4 h-4') {
  if (att.mediaKind === 'image') return <ImageIcon className={className} />;
  if (att.mediaKind === 'video') return <Film className={className} />;
  const lower = att.originalName.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.xlsx')) {
    return <FileSpreadsheet className={className} />;
  }
  if (lower.endsWith('.zip')) {
    return <FileArchive className={className} />;
  }
  return <FileText className={className} />;
}

interface ManagePeopleModalProps {
  channel: ChatChannelDto;
  directory: ChatDirectoryPersonDto[];
  presence: ChatPresenceMemberDto[];
  currentUserId?: number;
  currentUserEmail?: string;
  isAdmin: boolean;
  onClose: () => void;
  onAddMembers: (userIds: number[]) => Promise<void>;
  onRemoveMember: (userId: number) => Promise<void>;
  onLeaveChannel: () => Promise<void>;
}

export const ManagePeopleModal: React.FC<ManagePeopleModalProps> = ({
  channel,
  directory,
  presence,
  currentUserId,
  currentUserEmail,
  isAdmin,
  onClose,
  onAddMembers,
  onRemoveMember,
  onLeaveChannel,
}) => {
  const [search, setSearch] = useState('');
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const onlineIds = useMemo(() => new Set(presence.map((p) => p.userId)), [presence]);
  const joinedMemberList = channel.members || [];
  const joinedUserIds = useMemo(
    () => new Set(joinedMemberList.map((m) => m.userId)),
    [joinedMemberList]
  );

  const isCreator =
    Boolean(currentUserEmail) &&
    channel.createdByEmail.trim().toLowerCase() === currentUserEmail!.trim().toLowerCase();
  const canRemoveOthers = isAdmin || isCreator;

  const availableCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return directory.filter((p) => {
      if (joinedUserIds.has(p.userId)) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.department.toLowerCase().includes(q) ||
        p.jobTitle.toLowerCase().includes(q)
      );
    });
  }, [directory, joinedUserIds, search]);

  const toggleSelect = (userId: number) => {
    setSelectedIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleAddSelected = async () => {
    if (selectedIds.length === 0 || submitting) return;
    setSubmitting(true);
    try {
      await onAddMembers(selectedIds);
      setSelectedIds([]);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Manage people in #${channel.slug}`}
    >
      <div className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0B111C] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-sm font-display font-bold text-slate-900 dark:text-slate-100">
              {channel.isPrivate ? (
                <Lock className="w-4 h-4 text-amber-500 shrink-0" />
              ) : (
                <Hash className="w-4 h-4 text-sky-500 shrink-0" />
              )}
              <span className="truncate">Manage Channel People · #{channel.slug}</span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Manually select workspace staff or team members to add, remove, or update channel membership.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-2 gap-5 min-h-0">
          {/* Column 1: Add People Picker */}
          <div className="flex flex-col space-y-3 min-h-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Add People from Directory
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                {selectedIds.length} selected
              </span>
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search name, email, department..."
                className="w-full pl-8 pr-3 py-2 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500/60"
              />
            </div>

            <div className="flex-1 overflow-y-auto max-h-[290px] space-y-1 pr-1">
              {availableCandidates.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-lg">
                  {directory.length === 0
                    ? 'Loading workspace directory...'
                    : 'All matching people are already in this channel.'}
                </div>
              ) : (
                availableCandidates.map((person) => {
                  const checked = selectedIds.includes(person.userId);
                  const online = onlineIds.has(person.userId);
                  return (
                    <button
                      key={person.userId}
                      type="button"
                      onClick={() => toggleSelect(person.userId)}
                      className={`w-full p-2.5 rounded-lg border text-left flex items-center gap-2.5 transition-colors ${
                        checked
                          ? 'border-sky-500/50 bg-sky-500/10'
                          : 'border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#080D16] hover:border-slate-300 dark:hover:border-white/[0.16]'
                      }`}
                    >
                      <div
                        className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-sky-600 border-sky-600 text-white'
                            : 'border-slate-300 dark:border-white/[0.2]'
                        }`}
                      >
                        {checked && <Check className="w-3 h-3" />}
                      </div>
                      <div
                        className={`w-7 h-7 rounded-lg border font-mono text-[10px] font-bold flex items-center justify-center shrink-0 ${getChatAvatarTone(
                          person.email
                        )}`}
                      >
                        {getChatInitials(person.displayName)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                          <span className="truncate">{person.displayName}</span>
                          {online && (
                            <span className="w-1.5 h-1.5 rounded-sm bg-emerald-500 shrink-0" title="Online" />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {formatChatRoleLabel(person.role)} · {person.department}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            <button
              type="button"
              disabled={selectedIds.length === 0 || submitting}
              onClick={handleAddSelected}
              className="w-full py-2 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold disabled:opacity-40 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>
                {submitting
                  ? 'Adding...'
                  : `Add ${selectedIds.length > 0 ? selectedIds.length : ''} Selected`}
              </span>
            </button>
          </div>

          {/* Column 2: Current Channel Roster */}
          <div className="flex flex-col space-y-3 min-h-0">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                Channel Roster
              </span>
              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                {joinedMemberList.length} joined
              </span>
            </div>

            <div className="flex-1 overflow-y-auto max-h-[340px] space-y-1.5 pr-1">
              {joinedMemberList.length === 0 ? (
                <div className="py-8 px-3 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-lg leading-relaxed">
                  Team-wide open room. Select people on the left to formally assign members and post join notices.
                </div>
              ) : (
                joinedMemberList.map((member) => {
                  const isSelf =
                    member.userId === currentUserId ||
                    (Boolean(currentUserEmail) &&
                      member.userEmail.toLowerCase() === currentUserEmail!.toLowerCase());
                  const online = onlineIds.has(member.userId);
                  return (
                    <div
                      key={member.userId}
                      className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-slate-50/70 dark:bg-[#080D16] flex items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div
                          className={`w-7 h-7 rounded-lg border font-mono text-[10px] font-bold flex items-center justify-center shrink-0 ${getChatAvatarTone(
                            member.userEmail
                          )}`}
                        >
                          {getChatInitials(member.userName)}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                            <span className="truncate">
                              {member.userName}
                              {isSelf ? ' (You)' : ''}
                            </span>
                            {online && (
                              <span className="w-1.5 h-1.5 rounded-sm bg-emerald-500 shrink-0" title="Online" />
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                            {formatChatRoleLabel(member.userRole)} · {member.userEmail}
                          </div>
                        </div>
                      </div>

                      {isSelf ? (
                        <button
                          type="button"
                          onClick={onLeaveChannel}
                          className="px-2.5 py-1 rounded-md border border-rose-500/30 text-[11px] font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 whitespace-nowrap shrink-0"
                        >
                          Leave
                        </button>
                      ) : canRemoveOthers ? (
                        <button
                          type="button"
                          onClick={() => onRemoveMember(member.userId)}
                          className="p-1.5 rounded-md border border-slate-200 dark:border-white/[0.1] text-slate-500 hover:text-rose-600 dark:hover:text-rose-300 hover:border-rose-500/35 shrink-0"
                          title={`Remove ${member.userName}`}
                          aria-label={`Remove ${member.userName}`}
                        >
                          <UserMinus className="w-3.5 h-3.5" />
                        </button>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

interface MediaLightboxModalProps {
  attachment: ChatAttachmentDto;
  onClose: () => void;
}

export const MediaLightboxModal: React.FC<MediaLightboxModalProps> = ({ attachment, onClose }) => {
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex flex-col p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label={attachment.originalName}
      onClick={onClose}
    >
      <div
        className="flex items-center justify-between gap-4 pb-3 border-b border-white/[0.1] text-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="min-w-0">
          <div className="text-sm font-medium truncate">{attachment.originalName}</div>
          <div className="text-xs font-mono tabular-nums text-slate-400">
            {attachment.mediaKind.toUpperCase()} · {formatFileSize(attachment.sizeBytes)}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a
            href={attachment.downloadUrl}
            download={attachment.originalName}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/[0.16] bg-white/[0.06] hover:bg-white/[0.12] text-xs font-medium text-white whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg border border-white/[0.16] bg-white/[0.06] hover:bg-white/[0.14] text-white"
            aria-label="Close media viewer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div
        className="flex-1 min-h-0 flex items-center justify-center pt-4"
        onClick={(e) => e.stopPropagation()}
      >
        {attachment.mediaKind === 'image' ? (
          <img
            src={attachment.url}
            alt={attachment.originalName}
            className="max-w-full max-h-[82vh] object-contain rounded-lg border border-white/[0.12] shadow-2xl"
          />
        ) : (
          <video
            src={attachment.url}
            controls
            autoPlay
            playsInline
            className="max-w-full max-h-[82vh] rounded-lg border border-white/[0.12] shadow-2xl bg-black"
          />
        )}
      </div>
    </div>
  );
};

interface RightInspectorPanelProps {
  activeChannel: ChatChannelDto | null;
  messages: ChatMessageDto[];
  presence: ChatPresenceMemberDto[];
  currentUserId?: number;
  currentUserEmail?: string;
  isAdmin: boolean;
  onMentionPerson: (name: string) => void;
  onOpenAddPeople: () => void;
  onRemoveMember: (userId: number) => Promise<void>;
  onLeaveChannel: () => Promise<void>;
  onJoinChannel: () => Promise<void>;
  onOpenLightbox: (att: ChatAttachmentDto) => void;
}

export const RightInspectorPanel: React.FC<RightInspectorPanelProps> = ({
  activeChannel,
  messages,
  presence,
  currentUserId,
  currentUserEmail,
  isAdmin,
  onMentionPerson,
  onOpenAddPeople,
  onRemoveMember,
  onLeaveChannel,
  onJoinChannel,
  onOpenLightbox,
}) => {
  const [tab, setTab] = useState<'members' | 'media' | 'info'>('members');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'image' | 'video' | 'file'>('all');

  const onlineUserIds = useMemo(() => new Set(presence.map((p) => p.userId)), [presence]);

  const sharedAttachments = useMemo(() => {
    const items: Array<{ att: ChatAttachmentDto; senderName: string; createdAt: string }> = [];
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      const m = messages[i];
      for (const att of m.attachments || []) {
        items.push({
          att,
          senderName: m.senderName || m.senderEmail.split('@')[0],
          createdAt: m.createdAt,
        });
      }
    }
    return items;
  }, [messages]);

  const filteredMedia = useMemo(() => {
    if (mediaFilter === 'all') return sharedAttachments;
    return sharedAttachments.filter((item) => item.att.mediaKind === mediaFilter);
  }, [sharedAttachments, mediaFilter]);

  const channelMembers = activeChannel?.members || [];
  const isCreator =
    Boolean(activeChannel && currentUserEmail) &&
    activeChannel!.createdByEmail.trim().toLowerCase() === currentUserEmail!.trim().toLowerCase();
  const canRemoveOthers = isAdmin || isCreator;
  const isLeft = activeChannel?.membershipStatus === 'left';

  return (
    <aside className="hidden lg:flex lg:col-span-3 border-l border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#070B13] flex-col min-h-0">
      {/* Tab Header */}
      <div className="px-3 py-2.5 border-b border-slate-200 dark:border-white/[0.08] grid grid-cols-3 gap-1">
        <button
          type="button"
          onClick={() => setTab('members')}
          className={`py-1.5 px-2 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
            tab === 'members'
              ? 'bg-sky-500/12 text-sky-700 dark:text-sky-200 border border-sky-500/35'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <Users className="w-3 h-3" />
          <span className="font-mono tabular-nums">People ({channelMembers.length || presence.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('media')}
          className={`py-1.5 px-2 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
            tab === 'media'
              ? 'bg-sky-500/12 text-sky-700 dark:text-sky-200 border border-sky-500/35'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <ImageIcon className="w-3 h-3" />
          <span className="font-mono tabular-nums">Files ({sharedAttachments.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setTab('info')}
          className={`py-1.5 px-2 rounded-md text-[11px] font-semibold inline-flex items-center justify-center gap-1 whitespace-nowrap transition-colors ${
            tab === 'info'
              ? 'bg-sky-500/12 text-sky-700 dark:text-sky-200 border border-sky-500/35'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-200/60 dark:hover:bg-white/[0.04] border border-transparent'
          }`}
        >
          <Info className="w-3 h-3" />
          <span>Info</span>
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4 min-h-0">
        {tab === 'members' && (
          <>
            {activeChannel && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onOpenAddPeople}
                  className="flex-1 py-1.5 px-2.5 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] hover:border-sky-500/50 text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                >
                  <UserPlus className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Add People</span>
                </button>
                {isLeft ? (
                  <button
                    type="button"
                    onClick={onJoinChannel}
                    className="py-1.5 px-2.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white whitespace-nowrap shrink-0"
                  >
                    Rejoin
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onLeaveChannel}
                    className="py-1.5 px-2.5 rounded-lg border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    title="Leave this channel"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Leave</span>
                  </button>
                )}
              </div>
            )}

            {/* Explicit Channel Members */}
            <div className="space-y-2">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>Channel Roster</span>
                <span className="font-mono tabular-nums">{channelMembers.length}</span>
              </div>

              {channelMembers.length === 0 ? (
                <div className="p-2.5 rounded-lg border border-dashed border-slate-200 dark:border-white/[0.08] text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  No explicit members pinned yet. Use &ldquo;Add People&rdquo; above to assign teammates manually.
                </div>
              ) : (
                <div className="space-y-1">
                  {channelMembers.map((m) => {
                    const isSelf =
                      m.userId === currentUserId ||
                      (Boolean(currentUserEmail) &&
                        m.userEmail.toLowerCase() === currentUserEmail!.toLowerCase());
                    const online = onlineUserIds.has(m.userId);
                    return (
                      <div
                        key={m.userId}
                        className="p-2 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-white/[0.08] hover:bg-white dark:hover:bg-white/[0.03] flex items-center gap-2 transition-colors"
                      >
                        <button
                          type="button"
                          onClick={() => onMentionPerson(m.userName)}
                          className="flex items-center gap-2 min-w-0 flex-1 text-left"
                          title={`Mention @${m.userName}`}
                        >
                          <div
                            className={`w-7 h-7 rounded-lg border font-mono text-[10px] font-bold flex items-center justify-center shrink-0 ${getChatAvatarTone(
                              m.userEmail
                            )}`}
                          >
                            {getChatInitials(m.userName)}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate flex items-center gap-1.5">
                              <span className="truncate">
                                {m.userName}
                                {isSelf ? ' (You)' : ''}
                              </span>
                              <span
                                className={`w-1.5 h-1.5 rounded-sm shrink-0 ${
                                  online ? 'bg-emerald-500' : 'bg-slate-400/50'
                                }`}
                                title={online ? 'Online' : 'Offline'}
                              />
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              {formatChatRoleLabel(m.userRole)} · {online ? 'Online' : 'Offline'}
                            </div>
                          </div>
                        </button>
                        {!isSelf && canRemoveOthers && (
                          <button
                            type="button"
                            onClick={() => onRemoveMember(m.userId)}
                            className="p-1 rounded text-slate-400 hover:text-rose-500 shrink-0"
                            title={`Remove ${m.userName}`}
                            aria-label={`Remove ${m.userName}`}
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Online Workspace Desk Staff */}
            <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] space-y-2">
              <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>Online Now (All Desks)</span>
                <span className="font-mono tabular-nums">{presence.length}</span>
              </div>
              {presence.length === 0 ? (
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  No active WebSocket sessions right now.
                </div>
              ) : (
                <div className="space-y-1">
                  {presence.map((m) => (
                    <button
                      key={m.userId}
                      type="button"
                      onClick={() => onMentionPerson(m.name)}
                      className="w-full p-2 rounded-lg border border-transparent hover:border-slate-200 dark:hover:border-white/[0.08] hover:bg-white dark:hover:bg-white/[0.03] flex items-center gap-2 text-left transition-colors"
                    >
                      <div
                        className={`w-6 h-6 rounded-md border font-mono text-[10px] font-bold flex items-center justify-center shrink-0 ${getChatAvatarTone(
                          m.email
                        )}`}
                      >
                        {getChatInitials(m.name)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                          {m.name}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                          {formatChatRoleLabel(m.role)} · Click to @mention
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </>
        )}

        {tab === 'media' && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-1">
              {(['all', 'image', 'video', 'file'] as const).map((kind) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => setMediaFilter(kind)}
                  className={`py-1 px-1.5 rounded text-[11px] font-medium capitalize border transition-colors ${
                    mediaFilter === kind
                      ? 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-200'
                      : 'border-slate-200 dark:border-white/[0.08] text-slate-600 dark:text-slate-400'
                  }`}
                >
                  {kind === 'all' ? 'All' : `${kind}s`}
                </button>
              ))}
            </div>

            {filteredMedia.length === 0 ? (
              <div className="py-10 px-3 text-center text-xs text-slate-500 dark:text-slate-400 border border-dashed border-slate-200 dark:border-white/[0.08] rounded-lg">
                No {mediaFilter === 'all' ? 'shared files or media' : `${mediaFilter}s`} in this channel yet.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredMedia.map(({ att, senderName }) =>
                  att.mediaKind === 'image' ? (
                    <button
                      key={att.id}
                      type="button"
                      onClick={() => onOpenLightbox(att)}
                      className="w-full rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B111C] overflow-hidden text-left group hover:border-sky-500/50 transition-colors"
                    >
                      <div className="relative h-28 bg-slate-100 dark:bg-[#05080E]">
                        <img
                          src={att.url}
                          alt={att.originalName}
                          loading="lazy"
                          className="w-full h-full object-cover"
                        />
                        <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute top-2 right-2 p-1 rounded bg-slate-950/70 text-white">
                          <Maximize2 className="w-3 h-3" />
                        </span>
                      </div>
                      <div className="px-2.5 py-2">
                        <div className="text-[11.5px] font-medium text-slate-800 dark:text-slate-100 truncate">
                          {att.originalName}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                          {senderName} · {formatFileSize(att.sizeBytes)}
                        </div>
                      </div>
                    </button>
                  ) : att.mediaKind === 'video' ? (
                    <div
                      key={att.id}
                      className="rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B111C] overflow-hidden"
                    >
                      <video
                        src={att.url}
                        controls
                        preload="metadata"
                        playsInline
                        className="w-full max-h-36 bg-black"
                      />
                      <div className="px-2.5 py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-medium text-slate-800 dark:text-slate-100 truncate">
                            {att.originalName}
                          </div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                            {senderName} · {formatFileSize(att.sizeBytes)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenLightbox(att)}
                          className="p-1.5 rounded border border-slate-200 dark:border-white/[0.1] text-slate-500 hover:text-sky-500 shrink-0"
                          title="Expand video"
                        >
                          <Maximize2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <a
                      key={att.id}
                      href={att.downloadUrl}
                      download={att.originalName}
                      className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B111C] hover:border-sky-500/50 flex items-center justify-between gap-2 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-7 h-7 rounded-md bg-sky-500/10 border border-sky-500/25 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                          {renderAttachmentIcon(att, 'w-3.5 h-3.5')}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11.5px] font-medium text-slate-800 dark:text-slate-100 truncate">
                            {att.originalName}
                          </div>
                          <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                            {senderName} · {formatFileSize(att.sizeBytes)}
                          </div>
                        </div>
                      </div>
                      <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    </a>
                  )
                )}
              </div>
            )}
          </div>
        )}

        {tab === 'info' && activeChannel && (
          <div className="space-y-4 text-xs">
            <dl className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Channel</dt>
                <dd className="font-mono font-medium text-slate-800 dark:text-slate-200 truncate">
                  #{activeChannel.slug}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Department</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200 truncate">
                  {activeChannel.department}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Visibility</dt>
                <dd className="font-medium text-slate-800 dark:text-slate-200">
                  {activeChannel.isPrivate ? 'Private Staff' : 'Team-Wide'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Members</dt>
                <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {channelMembers.length}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Messages</dt>
                <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {messages.length}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-slate-500 dark:text-slate-400">Media & Files</dt>
                <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                  {sharedAttachments.length}
                </dd>
              </div>
              {activeChannel.createdByEmail && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-slate-500 dark:text-slate-400">Created by</dt>
                  <dd className="font-mono text-[11px] text-slate-700 dark:text-slate-300 truncate max-w-[140px]">
                    {activeChannel.createdByEmail}
                  </dd>
                </div>
              )}
            </dl>

            {activeChannel.description && (
              <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08]">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
                  Topic & Desk Purpose
                </div>
                <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {activeChannel.description}
                </p>
              </div>
            )}

            <div className="pt-3 border-t border-slate-200 dark:border-white/[0.08] space-y-2">
              <button
                type="button"
                onClick={onOpenAddPeople}
                className="w-full py-2 px-3 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] hover:border-sky-500/50 text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5"
              >
                <UserPlus className="w-3.5 h-3.5 text-sky-500" />
                <span>Manage Channel People</span>
              </button>
              {isLeft ? (
                <button
                  type="button"
                  onClick={onJoinChannel}
                  className="w-full py-2 px-3 rounded-lg bg-sky-600 hover:bg-sky-500 text-xs font-semibold text-white"
                >
                  Rejoin Channel
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onLeaveChannel}
                  className="w-full py-2 px-3 rounded-lg border border-rose-500/30 text-xs font-medium text-rose-600 dark:text-rose-300 hover:bg-rose-500/10 inline-flex items-center justify-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Leave Channel</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
