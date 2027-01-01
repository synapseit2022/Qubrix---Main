import type { VersionNoteRecord, VersionSummaryMetrics } from '../types/quant.ts';

export interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  hasPrerelease: boolean;
}

export function parseSemverTag(tag: string | null | undefined): ParsedSemver | null {
  const clean = String(tag || '').trim();
  const match = clean.match(/^v?(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/i);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    hasPrerelease: Boolean(match[4]),
  };
}

export function compareSemverDesc(a: ParsedSemver, b: ParsedSemver): number {
  if (a.major !== b.major) return b.major - a.major;
  if (a.minor !== b.minor) return b.minor - a.minor;
  if (a.patch !== b.patch) return b.patch - a.patch;
  if (a.hasPrerelease !== b.hasPrerelease) return a.hasPrerelease ? 1 : -1;
  return 0;
}

/**
 * Formats an upgrade count into a rolled 2-digit version number where each minor
 * holds 10 upgrades (.01 to .10), then rolls minor +1 and resets patch to .01:
 *   1..10  -> v3.6.01 .. v3.6.10
 *   11..20 -> v3.7.01 .. v3.7.10
 *   21..30 -> v3.8.01 .. v3.8.10
 *   31..40 -> v3.9.01 .. v3.9.10
 *   41..50 -> v4.0.01 .. v4.0.10
 */
export function formatRolledVersionFromCount(count: number): string {
  const safeCount = Math.max(1, Math.floor(count));
  const zeroBased = safeCount - 1;
  const minorOffset = Math.floor(zeroBased / 10);
  const patch = (zeroBased % 10) + 1;
  const totalMinorIndex = 36 + minorOffset; // 3.6 base for upgrades 1..10, so 11..20 = 3.7.01..3.7.10, 21 = 3.8.01
  const major = Math.floor(totalMinorIndex / 10);
  const minor = totalMinorIndex % 10;
  return `v${major}.${minor}.${String(patch).padStart(2, '0')}`;
}

/**
 * Counts every shipped feature/upgrade, active planned work, and future roadmap ideas,
 * and computes the rolled active version (e.g. v3.7.09 -> v3.7.10 -> v3.8.01).
 */
export function computeVersionSummary(
  notes: VersionNoteRecord[],
  fallbackVersion = 'v3.8.05'
): VersionSummaryMetrics {
  const shipped = notes.filter((n) => n.status === 'shipped');
  const inProgressCount = notes.filter((n) => n.status === 'in_progress').length;
  const plannedCount = notes.filter((n) => n.status === 'planned').length;
  const ideasCount = notes.filter((n) => n.status === 'idea').length;

  // Sort shipped chronologically (oldest first) to assign Upgrade #1 .. #N & rolled tags deterministically
  const shippedChrono = [...shipped].sort((a, b) => {
    const sa = parseSemverTag(a.versionTag);
    const sb = parseSemverTag(b.versionTag);
    if (sa && sb) {
      const cmp = compareSemverDesc(sb, sa); // ascending
      if (cmp !== 0) return cmp;
    }
    const ta = new Date(a.createdAt).getTime();
    const tb = new Date(b.createdAt).getTime();
    if (ta !== tb) return ta - tb;
    return a.id - b.id;
  });

  const upgradeNumbersById: Record<number, number> = {};
  const rolledTagsById: Record<number, string> = {};
  shippedChrono.forEach((item, idx) => {
    const seq = idx + 1;
    upgradeNumbersById[item.id] = seq;
    rolledTagsById[item.id] = formatRolledVersionFromCount(seq);
  });

  // Sort future items in roadmap order to preview their upcoming rolled versions
  const futureChrono = notes
    .filter((n) => n.status !== 'shipped')
    .sort((a, b) => {
      const sa = parseSemverTag(a.versionTag);
      const sb = parseSemverTag(b.versionTag);
      if (sa && sb) {
        const cmp = compareSemverDesc(sb, sa);
        if (cmp !== 0) return cmp;
      }
      return a.id - b.id;
    });
  futureChrono.forEach((item, idx) => {
    rolledTagsById[item.id] = formatRolledVersionFromCount(shipped.length + idx + 1);
  });

  const currentVersion =
    shipped.length > 0 ? formatRolledVersionFromCount(shipped.length) : fallbackVersion;
  const futureCount = inProgressCount + plannedCount + ideasCount;
  const totalTrackedCount = notes.length;
  const nextVersionTag = formatRolledVersionFromCount(shipped.length + 1);

  return {
    currentVersion,
    versionCount: shipped.length,
    shippedCount: shipped.length,
    inProgressCount,
    plannedCount,
    ideasCount,
    futureCount,
    totalTrackedCount,
    nextVersionTag,
    upgradeNumbersById,
    rolledTagsById,
  };
}

/**
 * Auto-suggests the next sequential rolled version tag (rolling .10 -> next minor .01)
 * whenever an admin logs a new shipped upgrade, planned milestone, or future idea.
 */
export function suggestNextVersionTag(
  notes: VersionNoteRecord[],
  targetStatus: 'shipped' | 'in_progress' | 'planned' | 'idea' = 'shipped'
): string {
  const shippedCount = notes.filter((n) => n.status === 'shipped').length;
  if (targetStatus === 'shipped') {
    return formatRolledVersionFromCount(shippedCount + 1);
  }
  const upcomingIndex = notes.length + 1;
  const rolled = formatRolledVersionFromCount(Math.max(shippedCount + 1, upcomingIndex));
  return targetStatus === 'idea' ? `${rolled}-idea` : `${rolled}-plan`;
}

export interface VersionRolloverTooltip {
  headline: string;
  detail: string;
  rolloverCapTag: string;
  nextMinorTag: string;
}

/**
 * Returns a concise release-cadence explanation when a version string uses rolled
 * patch formatting (2+ digit patch such as v3.7.09, v3.7.10, v3.8.01, or v3.7.19).
 */
export function getVersionRolloverTooltip(
  versionTag: string | null | undefined,
  shippedCount?: number
): VersionRolloverTooltip | null {
  const clean = String(versionTag || '').trim();
  const match = clean.match(/^v?(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/i);
  if (!match) return null;

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patchRaw = match[3];
  const patch = Number(patchRaw);

  // Standard single-digit semver (e.g. v3.7.0) does not indicate a rolled cadence
  const indicatesRollover = patchRaw.length >= 2 || patch >= 10;
  if (!indicatesRollover) return null;

  const rolloverCap = patch <= 10 ? 10 : patch <= 19 ? 19 : Math.ceil(patch / 10) * 10;
  const capLabel = `.${String(rolloverCap).padStart(2, '0')}`;
  const rolloverCapTag = `v${major}.${minor}${capLabel}`;

  const nextTotalMinor = major * 10 + minor + 1;
  const nextMajor = Math.floor(nextTotalMinor / 10);
  const nextMinor = nextTotalMinor % 10;
  const nextMinorTag = `v${nextMajor}.${nextMinor}.01`;

  const headline = `Minor release increments after ${capLabel}`;
  const countPrefix =
    typeof shippedCount === 'number' && shippedCount > 0 ? `${shippedCount} upgrades · ` : '';

  if (patch >= rolloverCap) {
    return {
      headline,
      detail: `${countPrefix}Next upgrade rolls to ${nextMinorTag}`,
      rolloverCapTag,
      nextMinorTag,
    };
  }

  const nextPatchTag = `v${major}.${minor}.${String(patch + 1).padStart(2, '0')}`;
  return {
    headline,
    detail: `${countPrefix}Next ${nextPatchTag} · ${capLabel} → ${nextMinorTag}`,
    rolloverCapTag,
    nextMinorTag,
  };
}

export interface PendingChecklistItem {
  id: number;
  versionTag: string;
  title: string;
  notes: string;
  category: VersionNoteRecord['category'];
  status: VersionNoteRecord['status'];
  impactPriority: VersionNoteRecord['impactPriority'];
  accuracyImpact: string;
  progressPct: number;
  upgradeNumber: number | null;
  rolledTag: string;
}

export interface PendingChecklistMetrics {
  totalItems: number;
  pendingCount: number;
  inProgressCount: number;
  plannedCount: number;
  ideaCount: number;
  shippedCount: number;
  criticalPendingCount: number;
  overallCompletionPct: number;
  items: PendingChecklistItem[];
}

const PRIORITY_WEIGHT: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const PENDING_STATUS_WEIGHT: Record<string, number> = {
  in_progress: 0,
  planned: 1,
  idea: 2,
  shipped: 3,
};

function deriveStatusProgressPct(status: string): number {
  if (status === 'shipped') return 100;
  if (status === 'in_progress') return 55;
  if (status === 'planned') return 15;
  return 0;
}

export function buildPendingChecklistMetrics(
  notes: readonly VersionNoteRecord[],
  options?: {
    includeCompleted?: boolean;
    statusFilter?: 'all_pending' | 'shipped' | 'in_progress' | 'planned' | 'idea' | string;
    priorityFilter?: 'all' | 'critical' | 'high' | 'medium' | 'low' | string;
    categoryFilter?: 'all' | string;
  }
): PendingChecklistMetrics {
  const includeCompleted = options?.includeCompleted ?? false;
  const statusFilter = options?.statusFilter ?? 'all_pending';
  const priorityFilter = options?.priorityFilter ?? 'all';
  const categoryFilter = options?.categoryFilter ?? 'all';

  const summary = computeVersionSummary([...notes]);

  let inProgressCount = 0;
  let plannedCount = 0;
  let ideaCount = 0;
  let shippedCount = 0;
  let criticalPendingCount = 0;
  let pctSum = 0;

  for (const n of notes) {
    if (n.status === 'shipped') {
      shippedCount += 1;
    } else {
      if (n.status === 'in_progress') inProgressCount += 1;
      else if (n.status === 'planned') plannedCount += 1;
      else if (n.status === 'idea') ideaCount += 1;

      if (n.impactPriority === 'critical' || n.impactPriority === 'high') {
        criticalPendingCount += 1;
      }
    }
    pctSum += deriveStatusProgressPct(n.status);
  }

  const pendingCount = inProgressCount + plannedCount + ideaCount;
  const overallCompletionPct =
    notes.length > 0 ? Math.round(pctSum / notes.length) : 100;

  const items = notes
    .filter((n) => {
      if (statusFilter === 'all_pending') {
        if (n.status === 'shipped' && !includeCompleted) return false;
      } else if (n.status !== statusFilter) {
        return false;
      }
      if (priorityFilter !== 'all' && n.impactPriority !== priorityFilter) return false;
      if (categoryFilter !== 'all' && n.category !== categoryFilter) return false;
      return true;
    })
    .map<PendingChecklistItem>((n) => ({
      id: n.id,
      versionTag: n.versionTag,
      title: n.title,
      notes: n.notes,
      category: n.category,
      status: n.status,
      impactPriority: n.impactPriority,
      accuracyImpact: n.accuracyImpact || '',
      progressPct: deriveStatusProgressPct(n.status),
      upgradeNumber: summary.upgradeNumbersById[n.id] ?? null,
      rolledTag: summary.rolledTagsById[n.id] || n.versionTag,
    }))
    .sort((a, b) => {
      const sw = (PENDING_STATUS_WEIGHT[a.status] ?? 9) - (PENDING_STATUS_WEIGHT[b.status] ?? 9);
      if (sw !== 0) return sw;
      const pw = (PRIORITY_WEIGHT[a.impactPriority] ?? 9) - (PRIORITY_WEIGHT[b.impactPriority] ?? 9);
      if (pw !== 0) return pw;
      return b.id - a.id;
    });

  return {
    totalItems: notes.length,
    pendingCount,
    inProgressCount,
    plannedCount,
    ideaCount,
    shippedCount,
    criticalPendingCount,
    overallCompletionPct,
    items,
  };
}

export function buildVersionChangelogMarkdown(
  notes: readonly VersionNoteRecord[],
  summary: VersionSummaryMetrics
): string {
  const shipped = notes.filter((n) => n.status === 'shipped');
  const pending = notes.filter((n) => n.status !== 'shipped');

  const lines: string[] = [
    `# Qubrix Platform Release Ledger (${summary.currentVersion})`,
    '',
    `- **Active Version**: ${summary.currentVersion}`,
    `- **Next Upgrade Target**: ${summary.nextVersionTag}`,
    `- **Shipped Upgrades**: ${summary.shippedCount}`,
    `- **Pending / Future Plans**: ${summary.futureCount}`,
    `- **Exported At**: ${new Date().toISOString()}`,
    '',
    '## Shipped Upgrades',
    '',
  ];

  for (const n of shipped) {
    const seq = summary.upgradeNumbersById[n.id];
    const rolled = summary.rolledTagsById[n.id] || n.versionTag;
    lines.push(
      `### ${rolled}${seq ? ` (Upgrade #${seq})` : ''} — ${n.title}`,
      `- **Category**: ${n.category} · **Priority**: ${n.impactPriority.toUpperCase()}`,
      ...(n.accuracyImpact ? [`- **Impact**: ${n.accuracyImpact}`] : []),
      '',
      n.notes,
      ''
    );
  }

  if (pending.length > 0) {
    lines.push('## Upcoming Roadmap & Pending Checklist', '');
    for (const n of pending) {
      const rolled = summary.rolledTagsById[n.id] || n.versionTag;
      lines.push(
        `- [${n.status.toUpperCase()}] **${rolled}** · ${n.title} (${n.category}, ${n.impactPriority.toUpperCase()})`,
        ...(n.accuracyImpact ? [`  - Impact: ${n.accuracyImpact}`] : [])
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}

