import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  AtSign,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  CornerUpLeft,
  Download,
  Hash,
  Image as ImageIcon,
  Loader2,
  Lock,
  Maximize2,
  MessageSquare,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  SmilePlus,
  Trash2,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useAccessControl } from '../context/AccessControlContext.tsx';
import { siteFetch, useSiteAccess } from '../context/SiteAccessContext.tsx';
import type {
  ChatAttachmentDto,
  ChatChannelDto,
  ChatDirectoryPersonDto,
  ChatMessageDto,
  ChatPresenceMemberDto,
} from '../types/operations.ts';
import {
  CHAT_REACTION_EMOJIS,
  formatChatRoleLabel,
  formatFileSize,
  getChatAvatarTone,
  getChatInitials,
  ManagePeopleModal,
  MediaLightboxModal,
  renderAttachmentIcon,
  RightInspectorPanel,
} from './chat/ChatInspectorAndModals.tsx';

export interface EmployeeChatViewProps {
  selectedChannelSlug?: string;
  onSelectChannelSlug?: (slug: string) => void;
}

function getDayKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate()
  ).padStart(2, '0')}`;
}

function formatDayDivider(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);

  if (getDayKey(iso) === getDayKey(today.toISOString())) return 'Today';
  if (getDayKey(iso) === getDayKey(yesterday.toISOString())) return 'Yesterday';
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export const EmployeeChatView: React.FC<EmployeeChatViewProps> = ({
  selectedChannelSlug,
  onSelectChannelSlug,
}) => {
  const { getToken } = useAuth();
  const { session, isAdmin } = useAccessControl();
  const { personalToken } = useSiteAccess();

  const [channels, setChannels] = useState<ChatChannelDto[]>([]);
  const [directory, setDirectory] = useState<ChatDirectoryPersonDto[]>([]);
  const [activeChannelId, setActiveChannelId] = useState<number | null>(null);
  const [messages, setMessages] = useState<ChatMessageDto[]>([]);
  const [presence, setPresence] = useState<ChatPresenceMemberDto[]>([]);
  const [typingUsers, setTypingUsers] = useState<
    Record<number, { name: string; expiresAt: number }>
  >({});
  const [wsConnected, setWsConnected] = useState(false);

  const [loadingChannels, setLoadingChannels] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [composerText, setComposerText] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Navigation, search & workspace drawers
  const [channelQuery, setChannelQuery] = useState('');
  const [collapsedDepts, setCollapsedDepts] = useState<Record<string, boolean>>({});
  const [unreadByChannel, setUnreadByChannel] = useState<Record<number, number>>({});
  const [showThreadSearch, setShowThreadSearch] = useState(false);
  const [threadQuery, setThreadQuery] = useState('');
  const [showInspector, setShowInspector] = useState(true);
  const [showMentionMenu, setShowMentionMenu] = useState(false);
  const [showLeftChannels, setShowLeftChannels] = useState(true);

  // Modals & Lightbox
  const [showManagePeople, setShowManagePeople] = useState(false);
  const [lightboxAttachment, setLightboxAttachment] = useState<ChatAttachmentDto | null>(null);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<number | null>(null);

  // Message actions & quoting
  const [replyingTo, setReplyingTo] = useState<ChatMessageDto | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<number | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  // File / Image / Video upload state
  const [stagedAttachments, setStagedAttachments] = useState<ChatAttachmentDto[]>([]);
  const [uploadingCount, setUploadingCount] = useState(0);
  const [dragActive, setDragActive] = useState(false);

  // Create channel drawer + manual people selection
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelDept, setNewChannelDept] = useState('Operations');
  const [newChannelDesc, setNewChannelDesc] = useState('');
  const [newChannelPrivate, setNewChannelPrivate] = useState(false);
  const [newChannelPeopleIds, setNewChannelPeopleIds] = useState<number[]>([]);
  const [newChannelPeopleSearch, setNewChannelPeopleSearch] = useState('');

  const wsRef = useRef<WebSocket | null>(null);
  const activeChannelIdRef = useRef<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const composerInputRef = useRef<HTMLTextAreaElement | null>(null);
  const mediaFileInputRef = useRef<HTMLInputElement | null>(null);
  const generalFileInputRef = useRef<HTMLInputElement | null>(null);
  const messageRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const lastTypingEmitRef = useRef(0);
  const dragDepthRef = useRef(0);

  activeChannelIdRef.current = activeChannelId;

  const selectChannel = useCallback(
    (ch: ChatChannelDto) => {
      setActiveChannelId(ch.id);
      setReplyingTo(null);
      setThreadQuery('');
      setShowThreadSearch(false);
      setReactionPickerMsgId(null);
      setUnreadByChannel((prev) => {
        if (!prev[ch.id]) return prev;
        const next = { ...prev };
        delete next[ch.id];
        return next;
      });
      onSelectChannelSlug?.(ch.slug);
    },
    [onSelectChannelSlug]
  );

  const loadDirectory = useCallback(async () => {
    try {
      const token = await getToken();
      const res = await siteFetch('/api/chat/directory', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (res.ok && Array.isArray(json.people)) {
        setDirectory(json.people as ChatDirectoryPersonDto[]);
      }
    } catch {
      // ignore background directory load issue
    }
  }, [getToken]);

  const loadChannels = useCallback(async () => {
    setLoadingChannels(true);
    try {
      const token = await getToken();
      const res = await siteFetch('/api/chat/channels', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to load chat channels');
      const list = (json.channels || []) as ChatChannelDto[];
      setChannels(list);

      if (list.length > 0) {
        const joinedOnly = list.filter((c) => c.membershipStatus !== 'left');
        const preferredPool = joinedOnly.length > 0 ? joinedOnly : list;

        if (selectedChannelSlug && selectedChannelSlug !== 'all') {
          const matched = list.find((c) => c.slug === selectedChannelSlug);
          if (matched) {
            setActiveChannelId((prev) => prev ?? matched.id);
            return;
          }
        }
        setActiveChannelId((prev) =>
          prev && list.some((c) => c.id === prev) ? prev : preferredPool[0].id
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load channels.');
    } finally {
      setLoadingChannels(false);
    }
  }, [getToken, selectedChannelSlug]);

  useEffect(() => {
    loadChannels();
    loadDirectory();
  }, [loadChannels, loadDirectory]);

  useEffect(() => {
    if (!selectedChannelSlug || selectedChannelSlug === 'all' || channels.length === 0) return;
    const match = channels.find((c) => c.slug === selectedChannelSlug);
    if (match && match.id !== activeChannelId) {
      setActiveChannelId(match.id);
    }
  }, [selectedChannelSlug, channels, activeChannelId]);

  const loadMessages = useCallback(
    async (channelId: number) => {
      setLoadingMessages(true);
      try {
        const token = await getToken();
        const res = await siteFetch(`/api/chat/channels/${channelId}/messages`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || 'Failed to load messages');
        setMessages((json.messages || []) as ChatMessageDto[]);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to load message thread.');
      } finally {
        setLoadingMessages(false);
      }
    },
    [getToken]
  );

  useEffect(() => {
    if (!activeChannelId) return;
    loadMessages(activeChannelId);
    setUnreadByChannel((prev) => {
      if (!prev[activeChannelId]) return prev;
      const next = { ...prev };
      delete next[activeChannelId];
      return next;
    });
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'chat:join', channelId: activeChannelId }));
    }
  }, [activeChannelId, loadMessages]);

  useEffect(() => {
    if (!threadQuery.trim()) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, activeChannelId, threadQuery]);

  // Real-time WebSocket connection (/ws/chat)
  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = 1200;

    const connect = async () => {
      if (closed) return;
      try {
        const idToken = await getToken();
        if (!idToken || !personalToken || closed) return;

        const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const ws = new WebSocket(`${proto}//${window.location.host}/ws/chat`);
        wsRef.current = ws;

        ws.onopen = () => {
          retryDelay = 1200;
          ws.send(
            JSON.stringify({
              type: 'auth',
              token: idToken,
              ptoken: personalToken,
              channelId: activeChannelIdRef.current,
            })
          );
        };

        ws.onmessage = (evt) => {
          try {
            const payload = JSON.parse(String(evt.data)) as {
              type?: string;
              id?: number;
              message?: ChatMessageDto;
              members?: ChatPresenceMemberDto[];
              channelId?: number;
              userId?: number;
              name?: string;
              error?: string;
            };
            if (payload.type === 'chat:ready') {
              setWsConnected(true);
              setErrorMsg(null);
            } else if (payload.type === 'chat:presence' && Array.isArray(payload.members)) {
              setPresence(payload.members);
            } else if (payload.type === 'chat:message' && payload.message) {
              const incoming = payload.message;
              if (incoming.channelId === activeChannelIdRef.current) {
                setMessages((prev) =>
                  prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]
                );
              } else {
                setUnreadByChannel((prev) => ({
                  ...prev,
                  [incoming.channelId]: (prev[incoming.channelId] || 0) + 1,
                }));
              }
              setChannels((prev) =>
                prev.map((c) =>
                  c.id === incoming.channelId
                    ? { ...c, messageCount: (c.messageCount || 0) + 1 }
                    : c
                )
              );
            } else if (payload.type === 'chat:message_updated' && payload.message) {
              const updatedMsg = payload.message;
              if (updatedMsg.channelId === activeChannelIdRef.current) {
                setMessages((prev) =>
                  prev.map((m) => (m.id === updatedMsg.id ? updatedMsg : m))
                );
              }
            } else if (
              payload.type === 'chat:message_deleted' &&
              payload.id &&
              payload.channelId === activeChannelIdRef.current
            ) {
              setMessages((prev) => prev.filter((m) => m.id !== payload.id));
            } else if (payload.type === 'chat:channel_updated') {
              void loadChannels();
            } else if (
              payload.type === 'chat:typing' &&
              payload.channelId === activeChannelIdRef.current &&
              payload.userId &&
              payload.name
            ) {
              setTypingUsers((prev) => ({
                ...prev,
                [payload.userId!]: {
                  name: payload.name!,
                  expiresAt: Date.now() + 2500,
                },
              }));
            } else if (payload.type === 'chat:error' && payload.error) {
              setErrorMsg(payload.error);
            }
          } catch {
            // ignore malformed websocket payload
          }
        };

        ws.onclose = () => {
          setWsConnected(false);
          if (!closed) {
            reconnectTimer = setTimeout(connect, retryDelay);
            retryDelay = Math.min(12_000, Math.round(retryDelay * 1.5));
          }
        };
      } catch {
        if (!closed) {
          reconnectTimer = setTimeout(connect, retryDelay);
        }
      }
    };

    connect();

    const pruneTimer = setInterval(() => {
      const now = Date.now();
      setTypingUsers((prev) => {
        const next: typeof prev = {};
        let changed = false;
        for (const [k, v] of Object.entries(prev)) {
          if (v.expiresAt > now) {
            next[Number(k)] = v;
          } else {
            changed = true;
          }
        }
        return changed ? next : prev;
      });
    }, 1000);

    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      clearInterval(pruneTimer);
      wsRef.current?.close();
    };
  }, [getToken, personalToken, loadChannels]);

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeChannelId) || null,
    [channels, activeChannelId]
  );

  const { groupedJoinedChannels, leftChannels } = useMemo(() => {
    const q = channelQuery.trim().toLowerCase();
    const matches = (ch: ChatChannelDto) =>
      !q ||
      ch.name.toLowerCase().includes(q) ||
      ch.slug.toLowerCase().includes(q) ||
      (ch.department || '').toLowerCase().includes(q);

    const joined = channels.filter((c) => c.membershipStatus !== 'left' && matches(c));
    const left = channels.filter((c) => c.membershipStatus === 'left' && matches(c));

    const groups = new Map<string, ChatChannelDto[]>();
    for (const ch of joined) {
      const dept = (ch.department || 'General').trim() || 'General';
      const arr = groups.get(dept) ?? [];
      arr.push(ch);
      groups.set(dept, arr);
    }
    return {
      groupedJoinedChannels: Array.from(groups.entries()),
      leftChannels: left,
    };
  }, [channels, channelQuery]);

  const messagesById = useMemo(() => {
    const map = new Map<number, ChatMessageDto>();
    for (const m of messages) map.set(m.id, m);
    return map;
  }, [messages]);

  const displayedMessages = useMemo(() => {
    const q = threadQuery.trim().toLowerCase();
    if (!q) return messages;
    return messages.filter(
      (m) =>
        m.body.toLowerCase().includes(q) ||
        m.senderName.toLowerCase().includes(q) ||
        m.senderEmail.toLowerCase().includes(q) ||
        (m.attachments || []).some((a) => a.originalName.toLowerCase().includes(q))
    );
  }, [messages, threadQuery]);

  const mentionCandidates = useMemo(() => {
    const seen = new Map<string, { name: string; email: string }>();
    for (const m of activeChannel?.members || []) {
      seen.set(m.userEmail, { name: m.userName, email: m.userEmail });
    }
    for (const p of presence) {
      seen.set(p.email, { name: p.name, email: p.email });
    }
    for (const d of directory) {
      if (!seen.has(d.email)) {
        seen.set(d.email, { name: d.displayName, email: d.email });
      }
    }
    return Array.from(seen.values()).slice(0, 14);
  }, [activeChannel?.members, presence, directory]);

  // Upload one or more Files directly as binary payloads
  const uploadSelectedFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList || []).filter((f) => f && f.size > 0);
      if (files.length === 0 || !activeChannelId) return;
      if (stagedAttachments.length + files.length > 6) {
        setErrorMsg('You can attach up to 6 files per message.');
        return;
      }

      setErrorMsg(null);
      setUploadingCount((c) => c + files.length);
      try {
        const token = await getToken();
        for (const file of files) {
          if (file.size > 25 * 1024 * 1024) {
            throw new Error(`"${file.name}" exceeds the 25 MB upload limit.`);
          }
          const res = await siteFetch('/api/chat/uploads', {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/octet-stream',
              'x-file-name': encodeURIComponent(file.name),
              'x-mime-type': file.type || 'application/octet-stream',
              'x-channel-id': String(activeChannelId),
            },
            body: file,
          });
          const json = await res.json();
          if (!res.ok) {
            throw new Error(json.error || `Failed to upload ${file.name}`);
          }
          if (json.attachment) {
            setStagedAttachments((prev) =>
              prev.length >= 6 ? prev : [...prev, json.attachment as ChatAttachmentDto]
            );
          }
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'File upload failed.');
      } finally {
        setUploadingCount((c) => Math.max(0, c - files.length));
      }
    },
    [activeChannelId, getToken, stagedAttachments.length]
  );

  const sendMessage = async () => {
    const text = composerText.trim();
    const attIds = stagedAttachments.map((a) => a.id);
    if ((!text && attIds.length === 0) || !activeChannelId || sending || uploadingCount > 0) return;
    setErrorMsg(null);
    const targetReplyId = replyingTo?.id ?? null;

    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'chat:send',
          channelId: activeChannelId,
          body: text,
          attachmentIds: attIds,
          replyToId: targetReplyId,
        })
      );
      setComposerText('');
      setStagedAttachments([]);
      setReplyingTo(null);
      setShowMentionMenu(false);
      return;
    }

    setSending(true);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/chat/channels/${activeChannelId}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          body: text,
          attachmentIds: attIds,
          replyToId: targetReplyId,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to send message');
      setComposerText('');
      setStagedAttachments([]);
      setReplyingTo(null);
      setShowMentionMenu(false);
      if (json.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === json.message.id) ? prev : [...prev, json.message]
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to send message.');
    } finally {
      setSending(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendMessage();
  };

  const handleComposerChange = (val: string) => {
    setComposerText(val);
    const now = Date.now();
    if (
      activeChannelId &&
      wsRef.current?.readyState === WebSocket.OPEN &&
      now - lastTypingEmitRef.current > 1400
    ) {
      lastTypingEmitRef.current = now;
      wsRef.current.send(
        JSON.stringify({ type: 'chat:typing', channelId: activeChannelId })
      );
    }
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const pastedFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      void uploadSelectedFiles(pastedFiles);
    }
  };

  const handleInsertText = (snippet: string) => {
    setComposerText((prev) => {
      const needsSpace = prev.length > 0 && !/[\s\n]$/.test(prev);
      return `${prev}${needsSpace ? ' ' : ''}${snippet}`;
    });
    setShowMentionMenu(false);
    composerInputRef.current?.focus();
  };

  const handleToggleReaction = async (messageId: number, emoji: string) => {
    setReactionPickerMsgId(null);
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/chat/messages/${messageId}/react`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ emoji }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to update reaction');
      if (json.message) {
        setMessages((prev) =>
          prev.map((m) => (m.id === json.message.id ? (json.message as ChatMessageDto) : m))
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to react.');
    }
  };

  const handleDeleteMessage = async (messageId: number) => {
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/chat/messages/${messageId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to delete message');
      setMessages((prev) => prev.filter((m) => m.id !== messageId));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete message.');
    }
  };

  const handleAddMembers = async (userIds: number[]) => {
    if (!activeChannelId) return;
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/chat/channels/${activeChannelId}/members`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ userIds }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to add people');
      if (json.systemMessage) {
        setMessages((prev) =>
          prev.some((m) => m.id === json.systemMessage.id) ? prev : [...prev, json.systemMessage]
        );
      }
      await loadChannels();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to add people.');
    }
  };

  const handleRemoveMember = async (userId: number) => {
    if (!activeChannelId) return;
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/chat/channels/${activeChannelId}/members/${userId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to remove member');
      if (json.systemMessage) {
        setMessages((prev) =>
          prev.some((m) => m.id === json.systemMessage.id) ? prev : [...prev, json.systemMessage]
        );
      }
      await loadChannels();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to remove member.');
    }
  };

  const handleLeaveChannel = async () => {
    if (!activeChannelId) return;
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/chat/channels/${activeChannelId}/leave`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to leave channel');
      setShowManagePeople(false);
      await loadChannels();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to leave channel.');
    }
  };

  const handleJoinChannel = async (targetId?: number) => {
    const channelIdToJoin = targetId ?? activeChannelId;
    if (!channelIdToJoin) return;
    try {
      const token = await getToken();
      const res = await siteFetch(`/api/chat/channels/${channelIdToJoin}/join`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to join channel');
      await loadChannels();
      setActiveChannelId(channelIdToJoin);
      await loadMessages(channelIdToJoin);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to join channel.');
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelName.trim()) return;
    try {
      const token = await getToken();
      const res = await siteFetch('/api/chat/channels', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newChannelName,
          department: newChannelDept,
          description: newChannelDesc,
          isPrivate: newChannelPrivate,
          memberUserIds: newChannelPeopleIds,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || 'Failed to create channel');
      setNewChannelName('');
      setNewChannelDesc('');
      setNewChannelPrivate(false);
      setNewChannelPeopleIds([]);
      setNewChannelPeopleSearch('');
      setShowCreateChannel(false);
      await loadChannels();
      if (json.channel) {
        selectChannel(json.channel as ChatChannelDto);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Channel creation failed.');
    }
  };

  const handleJumpToMessage = (messageId: number) => {
    const el = messageRefs.current[messageId];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(messageId);
      setTimeout(() => {
        setHighlightedMsgId((cur) => (cur === messageId ? null : cur));
      }, 1600);
    }
  };

  const handleCopyMessage = async (msg: ChatMessageDto) => {
    try {
      await navigator.clipboard.writeText(msg.body);
      setCopiedMsgId(msg.id);
      setTimeout(() => setCopiedMsgId((cur) => (cur === msg.id ? null : cur)), 1500);
    } catch {
      // clipboard unavailable
    }
  };

  const handleThreadScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distFromBottom > 140);
  };

  const activeTypingNames = Object.values(typingUsers)
    .map((v) => v.name)
    .filter(Boolean);

  const filteredDirectoryForCreate = useMemo(() => {
    const q = newChannelPeopleSearch.trim().toLowerCase();
    return directory.filter((p) => {
      if (p.userId === session?.user?.id) return false;
      if (!q) return true;
      return (
        p.displayName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.department.toLowerCase().includes(q)
      );
    });
  }, [directory, newChannelPeopleSearch, session?.user?.id]);

  const currentUserEmailLower = (session?.user?.email || '').trim().toLowerCase();
  const isLeftActiveChannel = activeChannel?.membershipStatus === 'left';

  return (
    <div className="space-y-3">
      {errorMsg && (
        <div className="px-4 py-2.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-2">
          <span>{errorMsg}</span>
          <button
            type="button"
            onClick={() => setErrorMsg(null)}
            className="text-rose-700 dark:text-rose-200 hover:underline text-[11px] whitespace-nowrap shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* 3-Zone Institutional Team Chat Workspace */}
      <section className="rounded-xl qb-panel overflow-hidden grid grid-cols-1 lg:grid-cols-12 lg:h-[calc(100vh-11.5rem)] lg:min-h-[620px] lg:max-h-[860px]">
        {/* Zone 1: Left Channel Rail */}
        <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-white/[0.08] bg-slate-50/80 dark:bg-[#070B13] flex flex-col min-h-0">
          <div className="px-4 py-3.5 border-b border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                <MessageSquare className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                <span className="truncate">Team Channels</span>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 flex items-center gap-1.5">
                <span
                  className={
                    wsConnected
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }
                >
                  {wsConnected ? 'Live Sync' : 'HTTP Sync'}
                </span>
                <span aria-hidden="true">·</span>
                <span>{presence.length} online</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateChannel((p) => !p)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-white dark:bg-white/[0.04] text-xs font-medium text-slate-800 dark:text-slate-100 hover:border-sky-500/50 hover:text-sky-700 dark:hover:text-sky-300 transition-colors whitespace-nowrap shrink-0"
              title="Create new team channel"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New</span>
            </button>
          </div>

          {/* Channel Filter */}
          <div className="px-3.5 pt-3 pb-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={channelQuery}
                onChange={(e) => setChannelQuery(e.target.value)}
                placeholder="Jump to channel..."
                aria-label="Filter team channels"
                className="w-full pl-8 pr-7 py-1.5 rounded-lg bg-white dark:bg-[#0B111C] border border-slate-200 dark:border-white/[0.1] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-sky-500/60"
              />
              {channelQuery && (
                <button
                  type="button"
                  onClick={() => setChannelQuery('')}
                  aria-label="Clear channel search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>

          {/* Collapsible Joined Department Channels & Left/Rejoin List */}
          <div className="flex-1 overflow-y-auto px-2.5 py-2 space-y-3 min-h-0 max-h-[240px] lg:max-h-none">
            {loadingChannels && channels.length === 0 ? (
              <div className="space-y-2 px-1.5 animate-pulse">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-8 rounded-lg bg-slate-200/70 dark:bg-white/[0.04]"
                  />
                ))}
              </div>
            ) : groupedJoinedChannels.length === 0 && leftChannels.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                No channels match &ldquo;{channelQuery}&rdquo;.
              </div>
            ) : (
              <>
                {groupedJoinedChannels.map(([dept, deptChannels]) => {
                  const isCollapsed = Boolean(collapsedDepts[dept]);
                  return (
                    <div key={dept} className="space-y-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setCollapsedDepts((prev) => ({ ...prev, [dept]: !prev[dept] }))
                        }
                        className="w-full px-2 py-1 flex items-center justify-between text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
                      >
                        <span className="inline-flex items-center gap-1 truncate">
                          {isCollapsed ? (
                            <ChevronRight className="w-3 h-3 shrink-0" />
                          ) : (
                            <ChevronDown className="w-3 h-3 shrink-0" />
                          )}
                          <span className="truncate">{dept}</span>
                        </span>
                        <span className="font-mono tabular-nums text-[10px] text-slate-400">
                          {deptChannels.length}
                        </span>
                      </button>

                      {!isCollapsed && (
                        <div className="space-y-0.5">
                          {deptChannels.map((ch) => {
                            const active = ch.id === activeChannelId;
                            const unread = unreadByChannel[ch.id] || 0;
                            return (
                              <button
                                key={ch.id}
                                type="button"
                                onClick={() => selectChannel(ch)}
                                className={`w-full px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors ${
                                  active
                                    ? 'bg-sky-500/12 border border-sky-500/35 text-slate-950 dark:text-sky-100 font-semibold'
                                    : 'border border-transparent text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-white/[0.04]'
                                }`}
                              >
                                <span className="inline-flex items-center gap-2 min-w-0">
                                  {ch.isPrivate ? (
                                    <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                                  ) : (
                                    <Hash
                                      className={`w-3.5 h-3.5 shrink-0 ${
                                        active
                                          ? 'text-sky-600 dark:text-sky-400'
                                          : 'text-slate-400'
                                      }`}
                                    />
                                  )}
                                  <span className="truncate">{ch.name}</span>
                                </span>
                                <span className="font-mono tabular-nums text-[11px] shrink-0">
                                  {unread > 0 ? (
                                    <span className="text-sky-600 dark:text-sky-400 font-bold">
                                      +{unread}
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">{ch.messageCount ?? 0}</span>
                                  )}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* Left Channels / Rejoin Area */}
                {leftChannels.length > 0 && (
                  <div className="pt-2 border-t border-slate-200 dark:border-white/[0.06] space-y-1">
                    <button
                      type="button"
                      onClick={() => setShowLeftChannels((v) => !v)}
                      className="w-full px-2 py-1 flex items-center justify-between text-[11px] font-semibold tracking-wide text-slate-500 dark:text-slate-400"
                    >
                      <span className="inline-flex items-center gap-1 truncate">
                        {showLeftChannels ? (
                          <ChevronDown className="w-3 h-3 shrink-0" />
                        ) : (
                          <ChevronRight className="w-3 h-3 shrink-0" />
                        )}
                        <span>Left Channels</span>
                      </span>
                      <span className="font-mono tabular-nums text-[10px]">
                        {leftChannels.length}
                      </span>
                    </button>

                    {showLeftChannels &&
                      leftChannels.map((ch) => (
                        <div
                          key={ch.id}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200/70 dark:border-white/[0.06] flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400"
                        >
                          <button
                            type="button"
                            onClick={() => selectChannel(ch)}
                            className="inline-flex items-center gap-1.5 min-w-0 text-left hover:text-slate-800 dark:hover:text-slate-200"
                          >
                            <Hash className="w-3 h-3 shrink-0" />
                            <span className="truncate">{ch.name}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => handleJoinChannel(ch.id)}
                            className="px-2 py-0.5 rounded border border-sky-500/35 text-[10.5px] font-semibold text-sky-600 dark:text-sky-300 hover:bg-sky-500/10 whitespace-nowrap shrink-0"
                          >
                            Rejoin
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Current Operator Identity Footer */}
          {session?.user && (
            <div className="px-3.5 py-3 border-t border-slate-200 dark:border-white/[0.08] bg-white/75 dark:bg-[#06090F]/80 flex items-center gap-2.5">
              <div
                className={`w-7 h-7 rounded-lg border font-mono text-[10px] font-bold flex items-center justify-center shrink-0 ${getChatAvatarTone(
                  session.user.email
                )}`}
              >
                {getChatInitials(session.user.displayName || session.user.email)}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {session.user.displayName || session.user.email.split('@')[0]}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {formatChatRoleLabel(session.user.role)} · Active
                </div>
              </div>
            </div>
          )}
        </aside>

        {/* Zone 2: Center Conversation Stage with Drag-and-Drop Media Support */}
        <section
          className={`relative ${
            showInspector ? 'lg:col-span-6' : 'lg:col-span-9'
          } flex flex-col bg-white dark:bg-[#090E18] min-h-[500px] max-h-[720px] lg:max-h-none lg:min-h-0`}
          onDragEnter={(e) => {
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
            dragDepthRef.current += 1;
            setDragActive(true);
          }}
          onDragOver={(e) => {
            if (!e.dataTransfer?.types?.includes('Files')) return;
            e.preventDefault();
          }}
          onDragLeave={() => {
            dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
            if (dragDepthRef.current === 0) setDragActive(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            dragDepthRef.current = 0;
            setDragActive(false);
            if (e.dataTransfer?.files?.length) {
              void uploadSelectedFiles(e.dataTransfer.files);
            }
          }}
        >
          {/* Drag-and-Drop Overlay */}
          {dragActive && activeChannel && (
            <div className="absolute inset-0 z-30 bg-sky-950/75 backdrop-blur-[2px] border-2 border-dashed border-sky-400 flex flex-col items-center justify-center gap-2 text-white pointer-events-none">
              <Upload className="w-8 h-8 text-sky-300" />
              <div className="text-sm font-semibold">
                Drop images, videos, or files to attach in #{activeChannel.slug}
              </div>
              <div className="text-xs text-sky-200/80">Up to 25 MB per file · Max 6 files</div>
            </div>
          )}

          {/* Channel Masthead */}
          <header className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5 bg-white dark:bg-[#0B111C] shrink-0">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                {activeChannel?.isPrivate ? (
                  <Lock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <Hash className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
                )}
                <h2 className="text-base font-display font-bold text-slate-900 dark:text-slate-50 truncate">
                  {activeChannel ? activeChannel.name : 'Select Channel'}
                </h2>
              </div>
              {activeChannel && (
                <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 truncate">
                  <span className="font-mono">#{activeChannel.slug}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeChannel.department}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    {activeChannel.members?.length || 0} members
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{messages.length} msgs</span>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
              {activeChannel && (
                <button
                  type="button"
                  onClick={() => setShowManagePeople(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.04] hover:border-sky-500/50 text-xs font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap shrink-0"
                  title="Select people to add or remove"
                >
                  <UserPlus className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>Add People</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setShowThreadSearch((v) => !v);
                  if (showThreadSearch) setThreadQuery('');
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showThreadSearch
                    ? 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-200'
                    : 'border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
                <span>Find</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  void loadChannels();
                  if (activeChannelId) void loadMessages(activeChannelId);
                }}
                disabled={loadingChannels || loadingMessages}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.03] text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07] whitespace-nowrap shrink-0"
                title="Refresh conversation"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingMessages ? 'animate-spin' : ''}`} />
              </button>

              <button
                type="button"
                onClick={() => setShowInspector((v) => !v)}
                className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  showInspector
                    ? 'border-sky-500/40 bg-sky-500/12 text-sky-700 dark:text-sky-200'
                    : 'border-slate-300 dark:border-white/[0.12] bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/[0.07]'
                }`}
                aria-label={showInspector ? 'Hide inspector panel' : 'Show inspector panel'}
              >
                {showInspector ? (
                  <PanelRightClose className="w-3.5 h-3.5" />
                ) : (
                  <PanelRightOpen className="w-3.5 h-3.5" />
                )}
                <span>Inspector</span>
              </button>
            </div>
          </header>

          {/* Toggleable Thread Search Bar */}
          {showThreadSearch && (
            <div className="px-5 py-2.5 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50/90 dark:bg-[#070B13] flex items-center gap-2.5 shrink-0">
              <Search className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <input
                type="search"
                autoFocus
                value={threadQuery}
                onChange={(e) => setThreadQuery(e.target.value)}
                placeholder="Search messages, filenames, or teammate name..."
                className="flex-1 min-w-0 bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
              />
              {threadQuery && (
                <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                  {displayedMessages.length} match{displayedMessages.length === 1 ? '' : 'es'}
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  setThreadQuery('');
                  setShowThreadSearch(false);
                }}
                className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 whitespace-nowrap shrink-0"
              >
                Close
              </button>
            </div>
          )}

          {/* Collapsible Create Channel Drawer with Manual People Picker */}
          {showCreateChannel && (
            <div className="px-5 py-3.5 border-b border-slate-200 dark:border-white/[0.08] bg-slate-50 dark:bg-[#070B13] space-y-3 shrink-0">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-100">
                  Create Channel &amp; Select People
                </span>
                <button
                  type="button"
                  onClick={() => setShowCreateChannel(false)}
                  className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label="Close channel form"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <form onSubmit={handleCreateChannel} className="space-y-2.5 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    value={newChannelName}
                    onChange={(e) => setNewChannelName(e.target.value)}
                    placeholder="Channel name (e.g. Trading Ops)"
                    className="px-3 py-2 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={newChannelDept}
                    onChange={(e) => setNewChannelDept(e.target.value)}
                    placeholder="Department"
                    className="px-3 py-2 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                  <input
                    type="text"
                    value={newChannelDesc}
                    onChange={(e) => setNewChannelDesc(e.target.value)}
                    placeholder="Topic or desk purpose"
                    className="px-3 py-2 rounded-lg bg-white dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-slate-900 dark:text-slate-100"
                  />
                </div>

                {/* Manual People Selection inside Creation */}
                <div className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B111C] space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Add people manually ({newChannelPeopleIds.length} selected)
                    </span>
                    <input
                      type="search"
                      value={newChannelPeopleSearch}
                      onChange={(e) => setNewChannelPeopleSearch(e.target.value)}
                      placeholder="Filter people..."
                      className="px-2.5 py-1 rounded border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#06090F] text-[11px] text-slate-900 dark:text-slate-100 w-44"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto">
                    {filteredDirectoryForCreate.length === 0 ? (
                      <span className="text-[11px] text-slate-400">
                        No matching teammates in directory
                      </span>
                    ) : (
                      filteredDirectoryForCreate.map((p) => {
                        const selected = newChannelPeopleIds.includes(p.userId);
                        return (
                          <button
                            key={p.userId}
                            type="button"
                            onClick={() =>
                              setNewChannelPeopleIds((prev) =>
                                prev.includes(p.userId)
                                  ? prev.filter((id) => id !== p.userId)
                                  : [...prev, p.userId]
                              )
                            }
                            className={`px-2 py-1 rounded-md border text-[11px] inline-flex items-center gap-1 transition-colors ${
                              selected
                                ? 'border-sky-500/50 bg-sky-500/12 text-sky-700 dark:text-sky-200 font-semibold'
                                : 'border-slate-200 dark:border-white/[0.1] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                            }`}
                          >
                            {selected && <Check className="w-3 h-3" />}
                            <span>{p.displayName}</span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3">
                  {isAdmin ? (
                    <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 whitespace-nowrap cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newChannelPrivate}
                        onChange={(e) => setNewChannelPrivate(e.target.checked)}
                      />
                      Private channel (only selected members &amp; admins)
                    </label>
                  ) : (
                    <span />
                  )}
                  <button
                    type="submit"
                    className="py-2 px-4 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold whitespace-nowrap shrink-0"
                  >
                    Create Channel
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Editorial Timeline Stream */}
          <div className="relative flex-1 min-h-0 flex flex-col">
            <div
              ref={scrollContainerRef}
              onScroll={handleThreadScroll}
              className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-0.5"
            >
              {loadingMessages && messages.length === 0 ? (
                <div className="space-y-4 py-4 animate-pulse">
                  {[1, 2, 3, 4].map((row) => (
                    <div key={row} className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-white/[0.06] shrink-0" />
                      <div className="flex-1 space-y-2">
                        <div className="h-3.5 w-40 rounded bg-slate-200 dark:bg-white/[0.06]" />
                        <div className="h-4 w-3/4 rounded bg-slate-100 dark:bg-white/[0.04]" />
                      </div>
                    </div>
                  ))}
                </div>
              ) : displayedMessages.length === 0 ? (
                <div className="py-16 max-w-md mx-auto text-center space-y-3">
                  <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                    {threadQuery
                      ? `No messages match "${threadQuery}"`
                      : `Start the conversation in #${activeChannel?.slug || 'channel'}`}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    {threadQuery
                      ? 'Clear the thread filter to view all messages and media.'
                      : activeChannel?.description ||
                        'Send updates, drop images or videos, attach files, or add people to collaborate.'}
                  </p>
                </div>
              ) : (
                displayedMessages.map((msg, idx) => {
                  const prev = idx > 0 ? displayedMessages[idx - 1] : null;
                  const showDayDivider =
                    !prev || getDayKey(prev.createdAt) !== getDayKey(msg.createdAt);

                  if (msg.messageType === 'system') {
                    return (
                      <React.Fragment key={msg.id}>
                        {showDayDivider && (
                          <div className="flex items-center gap-3 py-3">
                            <span className="h-px flex-1 bg-slate-200 dark:bg-white/[0.08]" />
                            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {formatDayDivider(msg.createdAt)}
                            </span>
                            <span className="h-px flex-1 bg-slate-200 dark:bg-white/[0.08]" />
                          </div>
                        )}
                        <div className="py-2 px-3 my-1 flex items-center justify-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                          <span className="h-px w-8 bg-slate-200 dark:bg-white/[0.08]" />
                          <span className="font-medium text-slate-600 dark:text-slate-300">
                            {msg.body}
                          </span>
                          <span className="font-mono tabular-nums text-[10px]">
                            {new Date(msg.createdAt).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                          <span className="h-px w-8 bg-slate-200 dark:bg-white/[0.08]" />
                        </div>
                      </React.Fragment>
                    );
                  }

                  const isSelf = msg.senderEmail.trim().toLowerCase() === currentUserEmailLower;
                  const withinFiveMin =
                    prev &&
                    prev.messageType !== 'system' &&
                    Math.abs(new Date(msg.createdAt).getTime() - new Date(prev.createdAt).getTime()) <
                      300_000;
                  const isGrouped =
                    Boolean(prev) &&
                    !showDayDivider &&
                    prev?.messageType !== 'system' &&
                    prev?.senderEmail === msg.senderEmail &&
                    Boolean(withinFiveMin) &&
                    !msg.replyToId;

                  const senderLabel = msg.senderName || msg.senderEmail.split('@')[0];
                  const quotedParent = msg.replyToId ? messagesById.get(msg.replyToId) : undefined;
                  const isHighlighted = highlightedMsgId === msg.id;

                  const images = (msg.attachments || []).filter((a) => a.mediaKind === 'image');
                  const videos = (msg.attachments || []).filter((a) => a.mediaKind === 'video');
                  const docFiles = (msg.attachments || []).filter((a) => a.mediaKind === 'file');
                  const reactionEntries = Object.entries(msg.reactions || {}).filter(
                    ([, users]) => Array.isArray(users) && users.length > 0
                  );

                  return (
                    <React.Fragment key={msg.id}>
                      {showDayDivider && (
                        <div className="flex items-center gap-3 py-3">
                          <span className="h-px flex-1 bg-slate-200 dark:bg-white/[0.08]" />
                          <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                            {formatDayDivider(msg.createdAt)}
                          </span>
                          <span className="h-px flex-1 bg-slate-200 dark:bg-white/[0.08]" />
                        </div>
                      )}

                      <div
                        ref={(el) => {
                          messageRefs.current[msg.id] = el;
                        }}
                        className={`group relative flex items-start gap-3 px-3 rounded-lg transition-colors ${
                          isGrouped ? 'py-1' : 'pt-2.5 pb-1.5 mt-1'
                        } ${
                          isHighlighted
                            ? 'bg-sky-500/12'
                            : isSelf
                            ? 'bg-slate-50/70 dark:bg-white/[0.02] hover:bg-slate-100/80 dark:hover:bg-white/[0.04]'
                            : 'hover:bg-slate-100/70 dark:hover:bg-white/[0.03]'
                        }`}
                      >
                        {/* Left Avatar Gutter */}
                        <div className="w-8 shrink-0 flex justify-center">
                          {isGrouped ? (
                            <span className="opacity-0 group-hover:opacity-100 transition-opacity font-mono tabular-nums text-[10px] text-slate-400 pt-0.5">
                              {new Date(msg.createdAt).toLocaleTimeString([], {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          ) : (
                            <div
                              className={`w-8 h-8 rounded-lg border font-mono text-[11px] font-bold flex items-center justify-center ${getChatAvatarTone(
                                msg.senderEmail
                              )}`}
                            >
                              {getChatInitials(senderLabel)}
                            </div>
                          )}
                        </div>

                        {/* Message Body & Attachments */}
                        <div className="min-w-0 flex-1 space-y-1.5">
                          {!isGrouped && (
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                              <span className="font-semibold text-slate-900 dark:text-slate-100">
                                {senderLabel}
                              </span>
                              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                                {formatChatRoleLabel(msg.senderRole)}
                                {isSelf ? ' · You' : ''}
                              </span>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">
                                ·
                              </span>
                              <span className="font-mono tabular-nums text-[11px] text-slate-500 dark:text-slate-400">
                                {new Date(msg.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </span>
                            </div>
                          )}

                          {/* Quoted Reply Reference */}
                          {msg.replyToId && (
                            <button
                              type="button"
                              onClick={() => quotedParent && handleJumpToMessage(quotedParent.id)}
                              className="w-full max-w-xl text-left px-2.5 py-1.5 rounded-md bg-slate-100/90 dark:bg-[#0D1422] border border-slate-200 dark:border-white/[0.08] text-[11.5px] text-slate-600 dark:text-slate-300 hover:border-sky-500/40 transition-colors flex items-center gap-2"
                            >
                              <CornerUpLeft className="w-3 h-3 text-sky-600 dark:text-sky-400 shrink-0" />
                              {quotedParent ? (
                                <span className="truncate">
                                  <strong className="font-semibold text-slate-800 dark:text-slate-100">
                                    {quotedParent.senderName || quotedParent.senderEmail.split('@')[0]}
                                  </strong>
                                  <span className="mx-1.5 text-slate-400">:</span>
                                  <span>
                                    {quotedParent.body ||
                                      `${quotedParent.attachments?.length || 1} attachment`}
                                  </span>
                                </span>
                              ) : (
                                <span className="text-slate-400 italic">
                                  Replying to earlier message #{msg.replyToId}
                                </span>
                              )}
                            </button>
                          )}

                          {msg.body && (
                            <div className="text-[13px] leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words pr-20">
                              {msg.body}
                            </div>
                          )}

                          {/* Image Attachments Grid */}
                          {images.length > 0 && (
                            <div
                              className={`grid gap-2 max-w-xl ${
                                images.length === 1 ? 'grid-cols-1 max-w-md' : 'grid-cols-2'
                              }`}
                            >
                              {images.map((img) => (
                                <button
                                  key={img.id}
                                  type="button"
                                  onClick={() => setLightboxAttachment(img)}
                                  className="relative group/img rounded-lg overflow-hidden border border-slate-200 dark:border-white/[0.1] bg-slate-100 dark:bg-[#05080E] text-left hover:border-sky-500/50 transition-colors"
                                >
                                  <img
                                    src={img.url}
                                    alt={img.originalName}
                                    loading="lazy"
                                    className="w-full max-h-72 object-cover"
                                  />
                                  <span className="opacity-0 group-hover/img:opacity-100 transition-opacity absolute bottom-2 right-2 px-2 py-1 rounded bg-slate-950/75 text-white text-[10.5px] inline-flex items-center gap-1">
                                    <Maximize2 className="w-3 h-3" />
                                    <span>View</span>
                                  </span>
                                </button>
                              ))}
                            </div>
                          )}

                          {/* Video Attachments Player */}
                          {videos.length > 0 && (
                            <div className="space-y-2 max-w-xl">
                              {videos.map((vid) => (
                                <div
                                  key={vid.id}
                                  className="rounded-lg overflow-hidden border border-slate-200 dark:border-white/[0.1] bg-black"
                                >
                                  <video
                                    src={vid.url}
                                    controls
                                    preload="metadata"
                                    playsInline
                                    className="w-full max-h-80"
                                  />
                                  <div className="px-3 py-1.5 bg-slate-900/95 text-slate-200 flex items-center justify-between gap-2 text-[11px]">
                                    <span className="truncate">
                                      {vid.originalName} · {formatFileSize(vid.sizeBytes)}
                                    </span>
                                    <div className="flex items-center gap-2 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => setLightboxAttachment(vid)}
                                        className="text-sky-300 hover:underline inline-flex items-center gap-1"
                                      >
                                        <Maximize2 className="w-3 h-3" />
                                        Expand
                                      </button>
                                      <a
                                        href={vid.downloadUrl}
                                        download={vid.originalName}
                                        className="text-slate-300 hover:text-white inline-flex items-center gap-1"
                                      >
                                        <Download className="w-3 h-3" />
                                        Save
                                      </a>
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* Document / Archive File Cards */}
                          {docFiles.length > 0 && (
                            <div className="flex flex-wrap gap-2 max-w-xl">
                              {docFiles.map((file) => (
                                <a
                                  key={file.id}
                                  href={file.downloadUrl}
                                  download={file.originalName}
                                  className="px-3 py-2 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#0D1422] hover:border-sky-500/50 flex items-center gap-2.5 text-xs transition-colors max-w-xs"
                                >
                                  <div className="w-7 h-7 rounded-md bg-sky-500/12 border border-sky-500/25 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                                    {renderAttachmentIcon(file, 'w-3.5 h-3.5')}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="font-medium text-slate-800 dark:text-slate-100 truncate">
                                      {file.originalName}
                                    </div>
                                    <div className="font-mono tabular-nums text-[10.5px] text-slate-500 dark:text-slate-400">
                                      {formatFileSize(file.sizeBytes)} · Download
                                    </div>
                                  </div>
                                  <Download className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                                </a>
                              ))}
                            </div>
                          )}

                          {/* Emoji Reaction Chips */}
                          {reactionEntries.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {reactionEntries.map(([emoji, emails]) => {
                                const reactedByMe = emails.some(
                                  (e) => e.toLowerCase() === currentUserEmailLower
                                );
                                return (
                                  <button
                                    key={emoji}
                                    type="button"
                                    onClick={() => handleToggleReaction(msg.id, emoji)}
                                    className={`px-2 py-0.5 rounded-md border text-[11px] font-mono tabular-nums inline-flex items-center gap-1 transition-colors ${
                                      reactedByMe
                                        ? 'border-sky-500/45 bg-sky-500/12 text-sky-700 dark:text-sky-200'
                                        : 'border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-white/[0.03] text-slate-700 dark:text-slate-300 hover:border-slate-300'
                                    }`}
                                    title={emails.join(', ')}
                                  >
                                    <span>{emoji}</span>
                                    <span>{emails.length}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>

                        {/* Floating Hover Action Toolbar */}
                        <div className="opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity absolute right-2.5 top-2 flex items-center gap-0.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0C1320] p-0.5 shadow-sm z-10">
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() =>
                                setReactionPickerMsgId((cur) => (cur === msg.id ? null : msg.id))
                              }
                              className="p-1.5 rounded-md text-slate-500 hover:text-sky-600 dark:hover:text-sky-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                              title="Add reaction"
                              aria-label="Add reaction"
                            >
                              <SmilePlus className="w-3.5 h-3.5" />
                            </button>
                            {reactionPickerMsgId === msg.id && (
                              <div className="absolute right-0 bottom-full mb-1.5 flex items-center gap-1 px-1.5 py-1 rounded-lg border border-slate-200 dark:border-white/[0.12] bg-white dark:bg-[#0B111C] shadow-lg z-20">
                                {CHAT_REACTION_EMOJIS.map((em) => (
                                  <button
                                    key={em}
                                    type="button"
                                    onClick={() => handleToggleReaction(msg.id, em)}
                                    className="px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-white/[0.08] text-sm"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => {
                              setReplyingTo(msg);
                              composerInputRef.current?.focus();
                            }}
                            className="p-1.5 rounded-md text-slate-500 hover:text-sky-600 dark:hover:text-sky-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                            title="Reply to message"
                            aria-label="Reply to message"
                          >
                            <CornerUpLeft className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleInsertText(`@${senderLabel}`)}
                            className="p-1.5 rounded-md text-slate-500 hover:text-sky-600 dark:hover:text-sky-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                            title={`Mention ${senderLabel}`}
                            aria-label={`Mention ${senderLabel}`}
                          >
                            <AtSign className="w-3.5 h-3.5" />
                          </button>

                          {msg.body && (
                            <button
                              type="button"
                              onClick={() => handleCopyMessage(msg)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-sky-600 dark:hover:text-sky-300 hover:bg-slate-100 dark:hover:bg-white/[0.06]"
                              title="Copy message"
                              aria-label="Copy message"
                            >
                              {copiedMsgId === msg.id ? (
                                <Check className="w-3.5 h-3.5 text-emerald-500" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                          )}

                          {(isSelf || isAdmin) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMessage(msg.id)}
                              className="p-1.5 rounded-md text-slate-500 hover:text-rose-600 dark:hover:text-rose-300 hover:bg-rose-500/10"
                              title="Delete message"
                              aria-label="Delete message"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </React.Fragment>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {showScrollBottom && (
              <button
                type="button"
                onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })}
                className="absolute bottom-3 right-5 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-white/[0.14] bg-white dark:bg-[#0C1320] text-xs font-medium text-slate-700 dark:text-slate-100 shadow-sm hover:border-sky-500/50 whitespace-nowrap"
              >
                <ArrowDown className="w-3.5 h-3.5 text-sky-500" />
                <span>Latest</span>
              </button>
            )}
          </div>

          {/* Composer Dock or Left-Channel Rejoin Banner */}
          <div className="px-4 sm:px-5 pt-2.5 pb-4 border-t border-slate-200 dark:border-white/[0.08] bg-white dark:bg-[#0B111C] space-y-2 shrink-0">
            {isLeftActiveChannel && activeChannel ? (
              <div className="p-3 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#070B13] flex items-center justify-between gap-3 text-xs">
                <span className="text-slate-600 dark:text-slate-300">
                  You left <strong className="font-mono">#{activeChannel.slug}</strong>. Rejoin to send messages or share media.
                </span>
                <button
                  type="button"
                  onClick={() => handleJoinChannel(activeChannel.id)}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold whitespace-nowrap shrink-0"
                >
                  Rejoin Channel
                </button>
              </div>
            ) : (
              <>
                {/* Active Reply Preview Banner */}
                {replyingTo && (
                  <div className="px-3 py-2 rounded-lg bg-slate-100 dark:bg-[#0E1624] border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0">
                      <CornerUpLeft className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
                      <span className="truncate text-slate-600 dark:text-slate-300">
                        Replying to{' '}
                        <strong className="font-semibold text-slate-900 dark:text-slate-100">
                          {replyingTo.senderName || replyingTo.senderEmail.split('@')[0]}
                        </strong>
                        : &ldquo;{replyingTo.body || `${replyingTo.attachments?.length || 1} attachment`}&rdquo;
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReplyingTo(null)}
                      className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0"
                      aria-label="Cancel reply"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {/* Staged Attachment Preview Strip */}
                {(stagedAttachments.length > 0 || uploadingCount > 0) && (
                  <div className="p-2.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-slate-50 dark:bg-[#070B13] flex flex-wrap items-center gap-2">
                    {stagedAttachments.map((att) => (
                      <div
                        key={att.id}
                        className="relative group/staged flex items-center gap-2 pr-7 pl-2 py-1.5 rounded-lg border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B111C] text-xs max-w-[220px]"
                      >
                        {att.mediaKind === 'image' ? (
                          <img
                            src={att.url}
                            alt={att.originalName}
                            className="w-8 h-8 rounded object-cover shrink-0 border border-slate-200 dark:border-white/[0.08]"
                          />
                        ) : (
                          <div className="w-8 h-8 rounded bg-sky-500/12 border border-sky-500/25 text-sky-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                            {renderAttachmentIcon(att, 'w-4 h-4')}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-slate-800 dark:text-slate-100 truncate">
                            {att.originalName}
                          </div>
                          <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatFileSize(att.sizeBytes)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setStagedAttachments((prev) => prev.filter((x) => x.id !== att.id))
                          }
                          className="absolute top-1 right-1 p-0.5 rounded text-slate-400 hover:text-rose-500"
                          aria-label={`Remove ${att.originalName}`}
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                    {uploadingCount > 0 && (
                      <div className="px-2.5 py-1.5 rounded-lg border border-sky-500/30 bg-sky-500/10 text-xs text-sky-700 dark:text-sky-300 inline-flex items-center gap-1.5">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Uploading {uploadingCount} file{uploadingCount > 1 ? 's' : ''}...</span>
                      </div>
                    )}
                  </div>
                )}

                {/* Quick Mention Picker */}
                {showMentionMenu && (
                  <div className="p-2 rounded-lg bg-slate-50 dark:bg-[#070B13] border border-slate-200 dark:border-white/[0.1] flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 px-1">
                      Mention teammate:
                    </span>
                    {mentionCandidates.length === 0 ? (
                      <span className="text-[11px] text-slate-400">No active participants yet</span>
                    ) : (
                      mentionCandidates.map((p) => (
                        <button
                          key={p.email}
                          type="button"
                          onClick={() => handleInsertText(`@${p.name}`)}
                          className="px-2 py-1 rounded-md border border-slate-200 dark:border-white/[0.1] bg-white dark:bg-[#0B111C] text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:border-sky-500/45 whitespace-nowrap shrink-0"
                        >
                          @{p.name}
                        </button>
                      ))
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between text-[11px] font-mono min-h-[16px]">
                  <span className="text-sky-600 dark:text-sky-400 truncate">
                    {activeTypingNames.length > 0 ? `${activeTypingNames.join(', ')} typing...` : ''}
                  </span>
                  <span className="text-slate-400 tabular-nums whitespace-nowrap">
                    Drop/Paste media · Enter send · {composerText.length}/2000
                  </span>
                </div>

                {/* Hidden File Inputs */}
                <input
                  ref={mediaFileInputRef}
                  type="file"
                  multiple
                  accept="image/*,video/*"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) void uploadSelectedFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
                <input
                  ref={generalFileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.txt,.md,.json,.zip,image/*,video/*"
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files?.length) void uploadSelectedFiles(e.target.files);
                    e.target.value = '';
                  }}
                />

                <form onSubmit={handleSendMessage} className="flex items-end gap-1.5 sm:gap-2">
                  <button
                    type="button"
                    onClick={() => mediaFileInputRef.current?.click()}
                    disabled={!activeChannelId || uploadingCount > 0}
                    className="h-[42px] px-2.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-[#06090F] text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-300 hover:border-sky-500/45 transition-colors shrink-0 disabled:opacity-40"
                    title="Upload image or video"
                    aria-label="Upload image or video"
                  >
                    <ImageIcon className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => generalFileInputRef.current?.click()}
                    disabled={!activeChannelId || uploadingCount > 0}
                    className="h-[42px] px-2.5 rounded-lg border border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-[#06090F] text-slate-600 dark:text-slate-300 hover:text-sky-600 dark:hover:text-sky-300 hover:border-sky-500/45 transition-colors shrink-0 disabled:opacity-40"
                    title="Attach file or document"
                    aria-label="Attach file or document"
                  >
                    <Paperclip className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowMentionMenu((v) => !v)}
                    className={`h-[42px] px-2.5 rounded-lg border transition-colors shrink-0 ${
                      showMentionMenu
                        ? 'border-sky-500/45 bg-sky-500/12 text-sky-700 dark:text-sky-300'
                        : 'border-slate-300 dark:border-white/[0.1] bg-slate-50 dark:bg-[#06090F] text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                    }`}
                    title="Mention a teammate"
                    aria-label="Mention a teammate"
                  >
                    <AtSign className="w-4 h-4" />
                  </button>

                  <textarea
                    ref={composerInputRef}
                    rows={2}
                    value={composerText}
                    onChange={(e) => handleComposerChange(e.target.value)}
                    onPaste={handleComposerPaste}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        void sendMessage();
                      }
                    }}
                    placeholder={
                      activeChannel
                        ? `Message #${activeChannel.slug} or paste/drop files...`
                        : 'Select a channel to message...'
                    }
                    disabled={!activeChannelId || sending}
                    maxLength={2000}
                    className="flex-1 resize-none px-3.5 py-2.5 rounded-lg bg-slate-50 dark:bg-[#06090F] border border-slate-300 dark:border-white/[0.1] text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 leading-relaxed focus:outline-none focus:border-sky-500/60"
                  />

                  <button
                    type="submit"
                    disabled={
                      !activeChannelId ||
                      (!composerText.trim() && stagedAttachments.length === 0) ||
                      sending ||
                      uploadingCount > 0
                    }
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold disabled:opacity-40 whitespace-nowrap shrink-0 h-[42px]"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Send</span>
                  </button>
                </form>
              </>
            )}
          </div>
        </section>

        {/* Zone 3: Tabbed Right Inspector (Members | Media & Files | Channel Info) */}
        {showInspector && (
          <RightInspectorPanel
            activeChannel={activeChannel}
            messages={messages}
            presence={presence}
            currentUserId={session?.user?.id}
            currentUserEmail={session?.user?.email}
            isAdmin={isAdmin}
            onMentionPerson={(name) => handleInsertText(`@${name}`)}
            onOpenAddPeople={() => setShowManagePeople(true)}
            onRemoveMember={handleRemoveMember}
            onLeaveChannel={handleLeaveChannel}
            onJoinChannel={() => handleJoinChannel()}
            onOpenLightbox={(att) => setLightboxAttachment(att)}
          />
        )}
      </section>

      {/* Manual People Selection & Membership Modal */}
      {showManagePeople && activeChannel && (
        <ManagePeopleModal
          channel={activeChannel}
          directory={directory}
          presence={presence}
          currentUserId={session?.user?.id}
          currentUserEmail={session?.user?.email}
          isAdmin={isAdmin}
          onClose={() => setShowManagePeople(false)}
          onAddMembers={handleAddMembers}
          onRemoveMember={handleRemoveMember}
          onLeaveChannel={handleLeaveChannel}
        />
      )}

      {/* Full-Screen Media Lightbox Viewer */}
      {lightboxAttachment && (
        <MediaLightboxModal
          attachment={lightboxAttachment}
          onClose={() => setLightboxAttachment(null)}
        />
      )}
    </div>
  );
};
