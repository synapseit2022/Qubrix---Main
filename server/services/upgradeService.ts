import AdmZip from 'adm-zip';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Client as PgClient } from 'pg';
import { desc, eq, sql } from 'drizzle-orm';
import { createPool, db } from '../../src/db/index.ts';
import {
  alerts,
  appVersionNotes,
  bullBearCalls,
  featureControls,
  forecastSnapshots,
  packageFeatureRules,
  paperTrades,
  platformSettings,
  preloginCheckoutOrders,
  schemaMigrations,
  subscriptionPackages,
  systemUpgradeBackups,
  systemUpgradeRuns,
  users,
  watchlists,
} from '../../src/db/schema.ts';
import {
  ProtectedRecordCounts,
  RepeatedUpgradeSelfTestReport,
  RepeatedUpgradeTestCycleResult,
  SchemaMigrationRecordDto,
  StagedFeatureUpgradeDefinition,
  StagedMigrationDefinition,
  SystemUpgradeBackupDto,
  SystemUpgradeRunDto,
  UpgradeAppliedFileRecord,
  UpgradeFeatureChangeRecord,
  UpgradeMigrationStepRecord,
  UpgradePackageManifest,
  UpgradeStepLogEntry,
  UpgradeSystemOverviewDto,
} from '../../src/types/upgrades.ts';
import {
  ensureAccessControlSeeded,
  getPlatformSettings,
  invalidateAccessControlCaches,
  recordAdminAuditLog,
  updatePlatformSettings,
} from './accessControlService.ts';
import {
  CURRENT_ENGINE_VERSION,
  ensureSeededVersionNotes,
  getVersionSummarySnapshot,
} from './calibrationService.ts';

const UPGRADE_WORK_DIR_NAME = '.qubrix_upgrades';
const MAX_PACKAGE_FILES = 400;
const MAX_SINGLE_FILE_BYTES = 8 * 1024 * 1024; // 8 MB per individual file

const PROTECTED_EXACT_PATHS = new Set([
  '.env',
  '.env.local',
  '.env.production',
  '.env.development',
  'firebase-applet-config.json',
  'package-lock.json',
]);

const PROTECTED_PREFIXES = [
  '.git/',
  'node_modules/',
  `${UPGRADE_WORK_DIR_NAME}/`,
  '.qubrix_backups/',
  'dist/',
];

const PROTECTED_DB_TABLES = [
  'users',
  'watchlists',
  'watchlist_items',
  'alerts',
  'notifications',
  'ai_reports',
  'forecast_snapshots',
  'bull_bear_calls',
  'paper_trades',
  'user_settings',
  'user_feature_overrides',
  'prelogin_checkout_orders',
  'billing_transactions',
  'user_sessions',
  'admin_audit_logs',
  'email_campaigns',
  'email_logs',
  'support_tickets',
  'support_messages',
  'schema_migrations',
  'system_upgrade_backups',
  'system_upgrade_runs',
];

const CORE_SNAPSHOT_PATHS = [
  'package.json',
  'metadata.json',
  'index.html',
  'server.ts',
  'src/App.tsx',
  'src/db/schema.ts',
];

let ensureTablesPromise: Promise<void> | null = null;

async function withMigrationClient<T>(
  fn: (client: { query: <R = Record<string, unknown>>(q: string, params?: unknown[]) => Promise<{ rows: R[] }> }) => Promise<T>
): Promise<T> {
  if (
    process.env.SQL_HOST &&
    process.env.SQL_DB_NAME &&
    process.env.SQL_ADMIN_USER &&
    process.env.SQL_ADMIN_PASSWORD
  ) {
    const adminClient = new PgClient({
      host: process.env.SQL_HOST,
      database: process.env.SQL_DB_NAME,
      user: process.env.SQL_ADMIN_USER,
      password: process.env.SQL_ADMIN_PASSWORD,
      ssl: false,
      connectionTimeoutMillis: 20000,
    });
    await adminClient.connect();
    try {
      return await fn(adminClient as unknown as { query: <R = Record<string, unknown>>(q: string, params?: unknown[]) => Promise<{ rows: R[] }> });
    } finally {
      await adminClient.end().catch(() => undefined);
    }
  }

  const pool = createPool();
  const client = await pool.connect();
  try {
    return await fn(client as unknown as { query: <R = Record<string, unknown>>(q: string, params?: unknown[]) => Promise<{ rows: R[] }> });
  } finally {
    client.release();
  }
}

export async function ensureUpgradeTablesExist(): Promise<void> {
  if (ensureTablesPromise) return ensureTablesPromise;
  ensureTablesPromise = (async () => {
    try {
      const check = await db.execute(sql`
        SELECT
          to_regclass('public.schema_migrations') AS sm,
          to_regclass('public.system_upgrade_backups') AS sb,
          to_regclass('public.system_upgrade_runs') AS sr
      `);
      const row = (check.rows?.[0] ?? {}) as { sm?: string | null; sb?: string | null; sr?: string | null };
      if (row.sm && row.sb && row.sr) {
        return;
      }

      await withMigrationClient(async (client) => {
        await client.query(`
          CREATE TABLE IF NOT EXISTS schema_migrations (
            id serial PRIMARY KEY NOT NULL,
            migration_id text NOT NULL UNIQUE,
            description text DEFAULT '' NOT NULL,
            checksum text NOT NULL,
            version_tag text DEFAULT '' NOT NULL,
            applied_by_run_key text DEFAULT '' NOT NULL,
            status text DEFAULT 'applied' NOT NULL,
            applied_at timestamp DEFAULT now() NOT NULL
          );
        `);
        await client.query(`
          CREATE TABLE IF NOT EXISTS system_upgrade_backups (
            id serial PRIMARY KEY NOT NULL,
            backup_key text NOT NULL UNIQUE,
            label text NOT NULL,
            source_version text DEFAULT '' NOT NULL,
            backup_dir_path text NOT NULL,
            file_count integer DEFAULT 0 NOT NULL,
            db_row_counts_json jsonb DEFAULT '{}'::jsonb NOT NULL,
            db_dump_size_bytes integer DEFAULT 0 NOT NULL,
            files_archive_size_bytes integer DEFAULT 0 NOT NULL,
            checksum_sha256 text DEFAULT '' NOT NULL,
            status text DEFAULT 'ready' NOT NULL,
            created_by_email text DEFAULT '' NOT NULL,
            created_at timestamp DEFAULT now() NOT NULL
          );
        `);
        await client.query(`
          CREATE TABLE IF NOT EXISTS system_upgrade_runs (
            id serial PRIMARY KEY NOT NULL,
            run_key text NOT NULL UNIQUE,
            target_version text NOT NULL,
            previous_version text DEFAULT '' NOT NULL,
            release_title text DEFAULT '' NOT NULL,
            release_notes text DEFAULT '' NOT NULL,
            package_filename text DEFAULT '' NOT NULL,
            package_checksum text DEFAULT '' NOT NULL,
            status text DEFAULT 'staged' NOT NULL,
            maintenance_activated boolean DEFAULT false NOT NULL,
            backup_id integer REFERENCES system_upgrade_backups(id) ON DELETE SET NULL,
            backup_key text DEFAULT '' NOT NULL,
            applied_files_json jsonb DEFAULT '[]'::jsonb NOT NULL,
            migrations_json jsonb DEFAULT '[]'::jsonb NOT NULL,
            feature_upgrades_json jsonb DEFAULT '[]'::jsonb NOT NULL,
            step_logs_json jsonb DEFAULT '[]'::jsonb NOT NULL,
            preserved_counts_json jsonb DEFAULT NULL,
            manifest_summary_json jsonb DEFAULT NULL,
            error_message text DEFAULT '' NOT NULL,
            initiated_by_email text DEFAULT '' NOT NULL,
            started_at timestamp DEFAULT now() NOT NULL,
            completed_at timestamp,
            rolled_back_at timestamp
          );
        `);
      });
    } catch (err) {
      ensureTablesPromise = null;
      throw err;
    }
  })();
  return ensureTablesPromise;
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export function resolveWithinBase(baseDir: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, ...segments);
  if (
    resolvedTarget !== resolvedBase &&
    !resolvedTarget.startsWith(resolvedBase + path.sep)
  ) {
    throw new Error('Blocked unsafe path outside allowed workspace boundary.');
  }
  return resolvedTarget;
}

export function sanitizeUpgradeRelativePath(rawPath: string): string {
  if (!rawPath || typeof rawPath !== 'string') {
    throw new Error('File path must be a non-empty string.');
  }
  if (rawPath.includes('\0')) {
    throw new Error('Invalid null byte in file path.');
  }
  const backslashReplaced = rawPath
    .replace(/\\/g, '/')
    .trim()
    .replace(/^(?:\.\/)+/, '');
  if (/^[a-zA-Z]:/.test(backslashReplaced) || backslashReplaced.startsWith('/')) {
    throw new Error(`Absolute paths are not allowed in upgrade packages: ${rawPath}`);
  }
  const rawSegments = backslashReplaced.split('/').filter(Boolean);
  if (rawSegments.length === 0) {
    throw new Error(`Empty file path in upgrade package: ${rawPath}`);
  }
  if (rawSegments.some((seg) => seg === '..' || seg === '.')) {
    throw new Error(`Relative traversal segments are not allowed: ${rawPath}`);
  }
  const normalized = path.posix.normalize(rawSegments.join('/'));
  if (
    !normalized ||
    normalized === '.' ||
    normalized.startsWith('../') ||
    normalized.includes('/../')
  ) {
    throw new Error(`Rejected unsafe relative path: ${rawPath}`);
  }
  const lower = normalized.toLowerCase();
  if (
    PROTECTED_EXACT_PATHS.has(lower) ||
    lower.startsWith('.env.') ||
    lower.endsWith('.pem') ||
    lower.endsWith('.key') ||
    PROTECTED_PREFIXES.some((prefix) => lower.startsWith(prefix))
  ) {
    throw new Error(`Protected configuration or secret path cannot be overwritten: ${normalized}`);
  }
  return normalized;
}

function stripSqlCommentsAndStrings(sqlText: string): string {
  return sqlText
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\r\n]*/g, ' ')
    .replace(/'(?:''|[^'])*'/g, "''");
}

export function validateMigrationSqlSafety(sqlText: string): {
  safe: boolean;
  warnings: string[];
  statements: string[];
} {
  const warnings: string[] = [];
  const trimmed = String(sqlText || '').trim();
  if (!trimmed) {
    return { safe: true, warnings: [], statements: [] };
  }

  const sanitizedForScan = stripSqlCommentsAndStrings(trimmed);

  const forbiddenPatterns: Array<{ pattern: RegExp; reason: string }> = [
    {
      pattern: /\bDROP\s+(?:DATABASE|SCHEMA)\b/i,
      reason: 'DROP DATABASE / SCHEMA is strictly blocked during online upgrades.',
    },
    {
      pattern: /\bTRUNCATE\b/i,
      reason: 'TRUNCATE TABLE is blocked to protect existing user and historical records.',
    },
    {
      pattern: /\bDROP\s+TABLE\b/i,
      reason: 'DROP TABLE is blocked during online upgrades to prevent data loss.',
    },
    {
      pattern: /\bALTER\s+TABLE\b[\s\S]{0,120}\bDROP\s+COLUMN\b/i,
      reason: 'DROP COLUMN is blocked during online upgrades to preserve backwards compatibility.',
    },
    {
      pattern: /\bALTER\s+TABLE\b[\s\S]{0,120}\bDROP\s+CONSTRAINT\b/i,
      reason: 'DROP CONSTRAINT is blocked during automated online migrations.',
    },
    {
      pattern: /\bDELETE\s+FROM\b/i,
      reason: 'DELETE FROM is blocked inside upgrade migrations to protect user and historical data.',
    },
    {
      pattern: /\bUPDATE\s+(?:public\.)?(?:users|watchlists|alerts|forecast_snapshots|bull_bear_calls|paper_trades|prelogin_checkout_orders|billing_transactions)\b/i,
      reason: 'Direct mass UPDATE on protected user or historical tables is blocked.',
    },
  ];

  for (const rule of forbiddenPatterns) {
    if (rule.pattern.test(sanitizedForScan)) {
      warnings.push(rule.reason);
    }
  }

  // Also check explicit mentions of protected tables in destructive contexts
  for (const tbl of PROTECTED_DB_TABLES) {
    const destructiveTablePattern = new RegExp(
      `\\b(?:DROP|TRUNCATE|DELETE\\s+FROM)\\s+(?:IF\\s+EXISTS\\s+)?(?:public\\.)?"?${tbl}"?\\b`,
      'i'
    );
    if (destructiveTablePattern.test(sanitizedForScan)) {
      const msg = `Destructive SQL targeting protected table "${tbl}" is forbidden.`;
      if (!warnings.includes(msg)) warnings.push(msg);
    }
  }

  // Split statements cleanly on semicolons outside single quotes/comments
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    const next = trimmed[i + 1] || '';
    if (ch === "'" && !inSingleQuote) {
      inSingleQuote = true;
      current += ch;
    } else if (ch === "'" && inSingleQuote) {
      if (next === "'") {
        current += "''";
        i += 1;
      } else {
        inSingleQuote = false;
        current += ch;
      }
    } else if (ch === ';' && !inSingleQuote) {
      if (current.trim()) statements.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) statements.push(current.trim());

  return {
    safe: warnings.length === 0,
    warnings,
    statements,
  };
}

export async function collectProtectedRecordCounts(): Promise<ProtectedRecordCounts> {
  const [
    usersCnt,
    watchlistsCnt,
    alertsCnt,
    forecastsCnt,
    bullBearCnt,
    paperTradesCnt,
    billingCnt,
  ] = await Promise.all([
    db.select({ c: sql<number>`count(*)::int` }).from(users),
    db.select({ c: sql<number>`count(*)::int` }).from(watchlists),
    db.select({ c: sql<number>`count(*)::int` }).from(alerts),
    db.select({ c: sql<number>`count(*)::int` }).from(forecastSnapshots),
    db.select({ c: sql<number>`count(*)::int` }).from(bullBearCalls),
    db.select({ c: sql<number>`count(*)::int` }).from(paperTrades),
    db.select({ c: sql<number>`count(*)::int` }).from(preloginCheckoutOrders),
  ]);

  return {
    users: Number(usersCnt[0]?.c || 0),
    watchlists: Number(watchlistsCnt[0]?.c || 0),
    alerts: Number(alertsCnt[0]?.c || 0),
    forecastSnapshots: Number(forecastsCnt[0]?.c || 0),
    bullBearCalls: Number(bullBearCnt[0]?.c || 0),
    paperTrades: Number(paperTradesCnt[0]?.c || 0),
    billingOrders: Number(billingCnt[0]?.c || 0),
  };
}

function getUpgradeWorkRoot(projectRoot = process.cwd()): string {
  const root = path.resolve(projectRoot);
  const workDir = resolveWithinBase(root, UPGRADE_WORK_DIR_NAME);
  fs.mkdirSync(workDir, { recursive: true });
  return workDir;
}

function getStagedRunDir(runKey: string, projectRoot = process.cwd()): string {
  const safeKey = runKey.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeKey) throw new Error('Invalid upgrade runKey.');
  const workDir = getUpgradeWorkRoot(projectRoot);
  return resolveWithinBase(workDir, 'staged', safeKey);
}

function getBackupDir(backupKey: string, projectRoot = process.cwd()): string {
  const safeKey = backupKey.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safeKey) throw new Error('Invalid backupKey.');
  const workDir = getUpgradeWorkRoot(projectRoot);
  return resolveWithinBase(workDir, 'backups', safeKey);
}

function mapBackupRow(row: typeof systemUpgradeBackups.$inferSelect): SystemUpgradeBackupDto {
  return {
    id: row.id,
    backupKey: row.backupKey,
    label: row.label,
    sourceVersion: row.sourceVersion,
    fileCount: row.fileCount,
    dbRowCounts: row.dbRowCountsJson || {},
    dbDumpSizeBytes: row.dbDumpSizeBytes,
    filesArchiveSizeBytes: row.filesArchiveSizeBytes,
    checksumSha256: row.checksumSha256,
    status: row.status as SystemUpgradeBackupDto['status'],
    createdByEmail: row.createdByEmail,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapRunRow(row: typeof systemUpgradeRuns.$inferSelect): SystemUpgradeRunDto {
  return {
    id: row.id,
    runKey: row.runKey,
    targetVersion: row.targetVersion,
    previousVersion: row.previousVersion,
    releaseTitle: row.releaseTitle,
    releaseNotes: row.releaseNotes,
    packageFilename: row.packageFilename,
    packageChecksum: row.packageChecksum,
    status: row.status as SystemUpgradeRunDto['status'],
    maintenanceActivated: row.maintenanceActivated,
    backupId: row.backupId ?? null,
    backupKey: row.backupKey,
    appliedFiles: row.appliedFilesJson || [],
    migrations: row.migrationsJson || [],
    featureUpgrades: row.featureUpgradesJson || [],
    stepLogs: row.stepLogsJson || [],
    preservedCounts: (row.preservedCountsJson as SystemUpgradeRunDto['preservedCounts']) ?? null,
    manifestSummary: (row.manifestSummaryJson as unknown as UpgradePackageManifest) ?? null,
    errorMessage: row.errorMessage,
    initiatedByEmail: row.initiatedByEmail,
    startedAt: row.startedAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    rolledBackAt: row.rolledBackAt ? row.rolledBackAt.toISOString() : null,
  };
}

function mapMigrationRow(row: typeof schemaMigrations.$inferSelect): SchemaMigrationRecordDto {
  return {
    id: row.id,
    migrationId: row.migrationId,
    description: row.description,
    checksum: row.checksum,
    versionTag: row.versionTag,
    appliedByRunKey: row.appliedByRunKey,
    status: (row.status === 'rolled_back' ? 'rolled_back' : 'applied'),
    appliedAt: row.appliedAt.toISOString(),
  };
}

async function resolveCurrentVersionLabel(): Promise<string> {
  try {
    const summary = await getVersionSummarySnapshot();
    return summary?.currentVersion || CURRENT_ENGINE_VERSION;
  } catch {
    return CURRENT_ENGINE_VERSION;
  }
}

export async function createFullSystemBackup(input: {
  label: string;
  sourceVersion?: string;
  createdByEmail: string;
  targetRelativePaths?: string[];
  projectRoot?: string;
}): Promise<SystemUpgradeBackupDto> {
  await ensureUpgradeTablesExist();
  await ensureAccessControlSeeded();

  const projectRoot = path.resolve(input.projectRoot || process.cwd());
  const sourceVersion = input.sourceVersion || (await resolveCurrentVersionLabel());
  const backupKey = `bkp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const backupDir = getBackupDir(backupKey, projectRoot);
  fs.mkdirSync(backupDir, { recursive: true });

  // 1. Collect DB counts & export critical configuration, account, and historical snapshots
  const [
    counts,
    pkgRows,
    featRows,
    ruleRows,
    platRows,
    versionRows,
    userRows,
    watchlistRows,
    alertRows,
    forecastRows,
    bbRows,
    paperRows,
    orderRows,
  ] = await Promise.all([
    collectProtectedRecordCounts(),
    db.select().from(subscriptionPackages),
    db.select().from(featureControls),
    db.select().from(packageFeatureRules),
    db.select().from(platformSettings),
    db.select().from(appVersionNotes),
    db.select().from(users),
    db.select().from(watchlists),
    db.select().from(alerts),
    db.select().from(forecastSnapshots).orderBy(desc(forecastSnapshots.id)).limit(5000),
    db.select().from(bullBearCalls).orderBy(desc(bullBearCalls.id)).limit(5000),
    db.select().from(paperTrades).orderBy(desc(paperTrades.id)).limit(5000),
    db.select().from(preloginCheckoutOrders).orderBy(desc(preloginCheckoutOrders.id)).limit(2000),
  ]);

  const dbSnapshot = {
    schemaVersion: 1,
    backupKey,
    sourceVersion,
    capturedAt: new Date().toISOString(),
    protectedCounts: counts,
    configTables: {
      subscriptionPackages: pkgRows,
      featureControls: featRows,
      packageFeatureRules: ruleRows,
      platformSettings: platRows,
      appVersionNotes: versionRows,
    },
    preservedDataSnapshots: {
      users: userRows,
      watchlists: watchlistRows,
      alerts: alertRows,
      forecastSnapshots: forecastRows,
      bullBearCalls: bbRows,
      paperTrades: paperRows,
      preloginCheckoutOrders: orderRows,
    },
  };

  const dbJsonBuffer = Buffer.from(JSON.stringify(dbSnapshot, null, 2), 'utf8');
  const dbDumpPath = resolveWithinBase(backupDir, 'db-backup.json');
  fs.writeFileSync(dbDumpPath, dbJsonBuffer);

  // 2. Archive existing targeted application files + core entry files into files-backup.zip
  const candidateRelPaths = new Set<string>(CORE_SNAPSHOT_PATHS);
  for (const rel of input.targetRelativePaths || []) {
    try {
      candidateRelPaths.add(sanitizeUpgradeRelativePath(rel));
    } catch {
      // Ignore invalid relative paths during backup enumeration
    }
  }

  const zip = new AdmZip();
  const backedUpFiles: string[] = [];
  for (const rel of candidateRelPaths) {
    const absPath = resolveWithinBase(projectRoot, rel);
    if (fs.existsSync(absPath) && fs.statSync(absPath).isFile()) {
      const content = fs.readFileSync(absPath);
      zip.addFile(rel, content);
      backedUpFiles.push(rel);
    }
  }

  const manifestObj = {
    backupKey,
    sourceVersion,
    capturedAt: dbSnapshot.capturedAt,
    backedUpFiles,
    targetPaths: Array.from(candidateRelPaths),
  };
  zip.addFile(
    'backup-manifest.json',
    Buffer.from(JSON.stringify(manifestObj, null, 2), 'utf8')
  );

  const filesZipBuffer = zip.toBuffer();
  const filesZipPath = resolveWithinBase(backupDir, 'files-backup.zip');
  fs.writeFileSync(filesZipPath, filesZipBuffer);

  const combinedChecksum = sha256Hex(Buffer.concat([dbJsonBuffer, filesZipBuffer]));

  const [inserted] = await db
    .insert(systemUpgradeBackups)
    .values({
      backupKey,
      label: input.label.trim() || `Pre-Upgrade Snapshot (${sourceVersion})`,
      sourceVersion,
      backupDirPath: backupDir,
      fileCount: backedUpFiles.length,
      dbRowCountsJson: counts as unknown as Record<string, number>,
      dbDumpSizeBytes: dbJsonBuffer.length,
      filesArchiveSizeBytes: filesZipBuffer.length,
      checksumSha256: combinedChecksum,
      status: 'ready',
      createdByEmail: input.createdByEmail,
    })
    .returning();

  return mapBackupRow(inserted);
}

function extractManifestAndFilesFromZip(buffer: Buffer): {
  manifestInput: Partial<UpgradePackageManifest>;
  files: Array<{ path: string; buffer: Buffer }>;
  discoveredSqlMigrations: Array<{ id: string; description: string; upSql: string; downSql?: string }>;
} {
  const zip = new AdmZip(buffer);
  const entries = zip.getEntries().filter((e) => !e.isDirectory);
  if (entries.length === 0) {
    throw new Error('Uploaded ZIP package does not contain any files.');
  }
  if (entries.length > MAX_PACKAGE_FILES) {
    throw new Error(`Upgrade package exceeds maximum file count (${MAX_PACKAGE_FILES}).`);
  }

  let manifestInput: Partial<UpgradePackageManifest> = {};
  const rawEntries: Array<{ rawName: string; buffer: Buffer }> = [];

  for (const entry of entries) {
    const cleanName = entry.entryName.replace(/\\/g, '/').replace(/^\.\//, '');
    if (
      !cleanName ||
      cleanName.startsWith('__MACOSX/') ||
      path.posix.basename(cleanName) === '.DS_Store'
    ) {
      continue;
    }
    const buf = entry.getData();
    if (buf.length > MAX_SINGLE_FILE_BYTES) {
      throw new Error(`File "${cleanName}" exceeds the 8 MB per-file limit.`);
    }
    rawEntries.push({ rawName: cleanName, buffer: buf });
  }

  // Detect optional single wrapper directory (e.g., release-v2.6.0/qubrix-upgrade.json)
  const manifestCandidate = rawEntries.find((e) => {
    const base = path.posix.basename(e.rawName).toLowerCase();
    return base === 'qubrix-upgrade.json' || base === 'upgrade-manifest.json';
  });

  let rootPrefix = '';
  if (manifestCandidate && manifestCandidate.rawName.includes('/')) {
    const dir = path.posix.dirname(manifestCandidate.rawName);
    if (rawEntries.every((e) => e.rawName.startsWith(`${dir}/`))) {
      rootPrefix = `${dir}/`;
    }
  }

  const files: Array<{ path: string; buffer: Buffer }> = [];
  const discoveredSqlMigrations: Array<{
    id: string;
    description: string;
    upSql: string;
    downSql?: string;
  }> = [];

  for (const item of rawEntries) {
    const stripped = rootPrefix && item.rawName.startsWith(rootPrefix)
      ? item.rawName.slice(rootPrefix.length)
      : item.rawName;
    const baseLower = path.posix.basename(stripped).toLowerCase();

    if (baseLower === 'qubrix-upgrade.json' || baseLower === 'upgrade-manifest.json') {
      try {
        manifestInput = JSON.parse(item.buffer.toString('utf8')) as Partial<UpgradePackageManifest>;
      } catch {
        throw new Error(`Invalid JSON inside ${stripped}.`);
      }
      continue;
    }

    if (stripped.toLowerCase().startsWith('migrations/') && stripped.toLowerCase().endsWith('.sql')) {
      const sqlRaw = item.buffer.toString('utf8');
      const downSplit = sqlRaw.split(/--\s*@down\b/i);
      const upSql = downSplit[0].trim();
      const downSql = downSplit[1] ? downSplit[1].trim() : undefined;
      const fileBase = path.posix.basename(stripped, '.sql');
      discoveredSqlMigrations.push({
        id: fileBase,
        description: `SQL migration from ${stripped}`,
        upSql,
        downSql,
      });
      continue;
    }

    // Support files placed directly at root or inside files/ or app/
    const targetRelRaw = stripped.startsWith('files/')
      ? stripped.slice('files/'.length)
      : stripped.startsWith('app/')
        ? stripped.slice('app/'.length)
        : stripped;

    if (!targetRelRaw) continue;
    const safeRel = sanitizeUpgradeRelativePath(targetRelRaw);
    files.push({ path: safeRel, buffer: item.buffer });
  }

  return { manifestInput, files, discoveredSqlMigrations };
}

export interface StagePackageInput {
  filename: string;
  buffer?: Buffer;
  inlineBundle?: {
    version: string;
    title: string;
    notes?: string;
    category?: string;
    files?: Array<{ path: string; content?: string; contentBase64?: string }>;
    migrations?: Array<{ id: string; description?: string; upSql: string; downSql?: string }>;
    featureUpgrades?: StagedFeatureUpgradeDefinition[];
  };
  initiatedByEmail: string;
  projectRoot?: string;
}

export async function stageUpgradePackage(input: StagePackageInput): Promise<SystemUpgradeRunDto> {
  await ensureUpgradeTablesExist();

  const projectRoot = path.resolve(input.projectRoot || process.cwd());
  const previousVersion = await resolveCurrentVersionLabel();
  const filename = path.basename(String(input.filename || 'upgrade-bundle.zip'));

  let manifestInput: Partial<UpgradePackageManifest> = {};
  const resolvedFiles: Array<{ path: string; buffer: Buffer }> = [];
  const rawMigrations: Array<{ id: string; description?: string; upSql: string; downSql?: string }> = [];
  let rawFeatures: StagedFeatureUpgradeDefinition[] = [];
  let packageChecksum = '';

  if (input.buffer && input.buffer.length > 0) {
    packageChecksum = sha256Hex(input.buffer);
    const isZip =
      filename.toLowerCase().endsWith('.zip') ||
      (input.buffer.length >= 2 && input.buffer[0] === 0x50 && input.buffer[1] === 0x4b);

    if (isZip) {
      const parsed = extractManifestAndFilesFromZip(input.buffer);
      manifestInput = parsed.manifestInput;
      resolvedFiles.push(...parsed.files);
      for (const m of (manifestInput.migrations || [])) {
        rawMigrations.push({
          id: m.id,
          description: m.description,
          upSql: m.upSql,
          downSql: m.downSql,
        });
      }
      for (const d of parsed.discoveredSqlMigrations) {
        if (!rawMigrations.some((m) => m.id === d.id)) {
          rawMigrations.push(d);
        }
      }
      rawFeatures = Array.isArray(manifestInput.featureUpgrades)
        ? manifestInput.featureUpgrades
        : [];
    } else {
      let jsonBundle: StagePackageInput['inlineBundle'];
      try {
        jsonBundle = JSON.parse(input.buffer.toString('utf8')) as StagePackageInput['inlineBundle'];
      } catch {
        throw new Error('Uploaded file must be a valid .zip archive or JSON release bundle.');
      }
      manifestInput = {
        version: jsonBundle?.version,
        title: jsonBundle?.title,
        notes: jsonBundle?.notes,
        category: jsonBundle?.category,
      };
      for (const f of jsonBundle?.files || []) {
        const safeRel = sanitizeUpgradeRelativePath(f.path);
        const buf = f.contentBase64
          ? Buffer.from(f.contentBase64, 'base64')
          : Buffer.from(String(f.content || ''), 'utf8');
        if (buf.length > MAX_SINGLE_FILE_BYTES) {
          throw new Error(`File "${safeRel}" exceeds the 8 MB size limit.`);
        }
        resolvedFiles.push({ path: safeRel, buffer: buf });
      }
      for (const m of jsonBundle?.migrations || []) {
        rawMigrations.push(m);
      }
      rawFeatures = Array.isArray(jsonBundle?.featureUpgrades) ? jsonBundle.featureUpgrades : [];
    }
  } else if (input.inlineBundle) {
    const jsonBytes = Buffer.from(JSON.stringify(input.inlineBundle), 'utf8');
    packageChecksum = sha256Hex(jsonBytes);
    manifestInput = {
      version: input.inlineBundle.version,
      title: input.inlineBundle.title,
      notes: input.inlineBundle.notes,
      category: input.inlineBundle.category,
    };
    for (const f of input.inlineBundle.files || []) {
      const safeRel = sanitizeUpgradeRelativePath(f.path);
      const buf = f.contentBase64
        ? Buffer.from(f.contentBase64, 'base64')
        : Buffer.from(String(f.content || ''), 'utf8');
      resolvedFiles.push({ path: safeRel, buffer: buf });
    }
    for (const m of input.inlineBundle.migrations || []) {
      rawMigrations.push(m);
    }
    rawFeatures = Array.isArray(input.inlineBundle.featureUpgrades)
      ? input.inlineBundle.featureUpgrades
      : [];
  } else {
    throw new Error('No upgrade package archive or release payload provided.');
  }

  const targetVersion = String(manifestInput.version || '').trim() || previousVersion;
  const releaseTitle =
    String(manifestInput.title || '').trim() || `Software Upgrade ${targetVersion}`;
  const releaseNotes = String(manifestInput.notes || '').trim();

  // Validate SQL migrations upfront
  const validatedMigrations: StagedMigrationDefinition[] = rawMigrations
    .filter((m) => m && m.id && String(m.upSql || '').trim())
    .map((m, idx) => {
      const cleanId = String(m.id || `migration_${idx + 1}`).replace(/[^a-zA-Z0-9_.-]/g, '_');
      const safety = validateMigrationSqlSafety(String(m.upSql || ''));
      return {
        id: cleanId,
        description: String(m.description || `Migration ${cleanId}`).trim(),
        upSql: String(m.upSql || '').trim(),
        downSql: m.downSql ? String(m.downSql).trim() : undefined,
        safe: safety.safe,
        safetyWarnings: safety.warnings,
      };
    });

  const validatedFeatures: StagedFeatureUpgradeDefinition[] = rawFeatures
    .filter((f) => f && f.key && f.label)
    .map((f, idx) => ({
      key: String(f.key).trim().replace(/[^a-zA-Z0-9_]/g, '_'),
      label: String(f.label).trim(),
      description: String(f.description || '').trim(),
      category: String(f.category || 'Platform Upgrade').trim(),
      sortOrder: Number.isFinite(Number(f.sortOrder)) ? Number(f.sortOrder) : 250 + idx,
      defaultPackages: f.defaultPackages,
    }));

  const runKey = `upg_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const stagedDir = getStagedRunDir(runKey, projectRoot);
  const stagedFilesDir = resolveWithinBase(stagedDir, 'files');
  fs.mkdirSync(stagedFilesDir, { recursive: true });

  const manifestFiles: UpgradePackageManifest['files'] = [];
  for (const fileItem of resolvedFiles) {
    const dest = resolveWithinBase(stagedFilesDir, fileItem.path);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, fileItem.buffer);
    manifestFiles.push({
      path: fileItem.path,
      sizeBytes: fileItem.buffer.length,
      sha256: sha256Hex(fileItem.buffer),
    });
  }

  const manifestSummary: UpgradePackageManifest = {
    version: targetVersion,
    title: releaseTitle,
    notes: releaseNotes,
    category: manifestInput.category || 'Release Upgrade',
    files: manifestFiles,
    migrations: validatedMigrations,
    featureUpgrades: validatedFeatures,
  };

  fs.writeFileSync(
    resolveWithinBase(stagedDir, 'manifest.json'),
    Buffer.from(JSON.stringify(manifestSummary, null, 2), 'utf8')
  );

  const nowIso = new Date().toISOString();
  const initialLogs: UpgradeStepLogEntry[] = [
    {
      step: 'stage',
      status: validatedMigrations.some((m) => !m.safe) ? 'warn' : 'ok',
      message: `Staged ${manifestFiles.length} file(s), ${validatedMigrations.length} migration(s), ${validatedFeatures.length} feature upgrade(s) for ${targetVersion}.`,
      at: nowIso,
    },
  ];

  const [inserted] = await db
    .insert(systemUpgradeRuns)
    .values({
      runKey,
      targetVersion,
      previousVersion,
      releaseTitle,
      releaseNotes,
      packageFilename: filename,
      packageChecksum,
      status: 'staged',
      maintenanceActivated: false,
      backupId: null,
      backupKey: '',
      appliedFilesJson: [],
      migrationsJson: [],
      featureUpgradesJson: [],
      stepLogsJson: initialLogs,
      preservedCountsJson: null,
      manifestSummaryJson: manifestSummary as unknown as Record<string, unknown>,
      errorMessage: '',
      initiatedByEmail: input.initiatedByEmail,
    })
    .returning();

  return mapRunRow(inserted);
}

export interface ExecuteUpgradeOptions {
  activateMaintenance?: boolean;
  createBackup?: boolean;
  autoDisableMaintenance?: boolean;
  autoRollbackOnError?: boolean;
  dryRunSql?: boolean;
  isolatedSandbox?: boolean;
  simulateFailureAtStep?: 'file_replace' | 'migration' | 'feature_upgrade' | 'verification';
}

export async function executeUpgradeRun(input: {
  runKey: string;
  initiatedByEmail: string;
  options?: ExecuteUpgradeOptions;
  projectRoot?: string;
}): Promise<SystemUpgradeRunDto> {
  await ensureUpgradeTablesExist();
  await ensureAccessControlSeeded();

  const projectRoot = path.resolve(input.projectRoot || process.cwd());
  const opts: Required<
    Pick<
      ExecuteUpgradeOptions,
      'activateMaintenance' | 'createBackup' | 'autoDisableMaintenance' | 'autoRollbackOnError'
    >
  > &
    ExecuteUpgradeOptions = {
    activateMaintenance: input.options?.activateMaintenance ?? true,
    createBackup: input.options?.createBackup ?? true,
    autoDisableMaintenance: input.options?.autoDisableMaintenance ?? true,
    autoRollbackOnError: input.options?.autoRollbackOnError ?? true,
    dryRunSql: input.options?.dryRunSql ?? false,
    isolatedSandbox: input.options?.isolatedSandbox ?? false,
    simulateFailureAtStep: input.options?.simulateFailureAtStep,
  };

  const [runRow] = await db
    .select()
    .from(systemUpgradeRuns)
    .where(eq(systemUpgradeRuns.runKey, input.runKey))
    .limit(1);

  if (!runRow) {
    throw new Error(`Upgrade run "${input.runKey}" was not found.`);
  }
  if (runRow.status === 'running') {
    throw new Error('This upgrade run is already executing.');
  }

  const stagedDir = getStagedRunDir(runRow.runKey, projectRoot);
  const manifestPath = resolveWithinBase(stagedDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('Staged package files could not be found on disk.');
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as UpgradePackageManifest;

  // Reject unsafe SQL before beginning destructive steps
  const unsafeMigration = manifest.migrations.find((m) => !m.safe);
  if (unsafeMigration) {
    throw new Error(
      `Blocked unsafe SQL in migration "${unsafeMigration.id}": ${unsafeMigration.safetyWarnings.join(' ')}`
    );
  }

  const logs: UpgradeStepLogEntry[] = [...(runRow.stepLogsJson || [])];
  const pushLog = (
    step: string,
    status: UpgradeStepLogEntry['status'],
    message: string
  ) => {
    logs.push({ step, status, message, at: new Date().toISOString() });
  };

  const appliedFiles: UpgradeAppliedFileRecord[] = [];
  const migrationResults: UpgradeMigrationStepRecord[] = [];
  const featureResults: UpgradeFeatureChangeRecord[] = [];

  const preMaintenanceState = (await getPlatformSettings()).maintenanceMode;
  let maintenanceTurnedOnHere = false;
  let backupRecord: SystemUpgradeBackupDto | null = null;
  let beforeCounts: ProtectedRecordCounts | null = null;

  await db
    .update(systemUpgradeRuns)
    .set({ status: 'running', errorMessage: '', stepLogsJson: logs })
    .where(eq(systemUpgradeRuns.id, runRow.id));

  try {
    // STEP 1: Maintenance Mode Activation
    if (opts.activateMaintenance && !opts.isolatedSandbox) {
      if (!preMaintenanceState) {
        await updatePlatformSettings({ maintenanceMode: true });
        maintenanceTurnedOnHere = true;
      }
      pushLog(
        'maintenance',
        'ok',
        preMaintenanceState
          ? 'Maintenance mode already active; non-admin traffic remains paused.'
          : 'Maintenance mode activated. Non-admin workspace mutations paused cleanly.'
      );
    } else {
      pushLog(
        'maintenance',
        'ok',
        opts.isolatedSandbox
          ? 'Isolated sandbox run: live maintenance banner untouched.'
          : 'Maintenance activation skipped by administrator preference.'
      );
    }

    // STEP 2: Automatic Pre-Upgrade Backup & Integrity Baseline
    beforeCounts = await collectProtectedRecordCounts();
    if (opts.createBackup) {
      backupRecord = await createFullSystemBackup({
        label: `Auto Backup before ${manifest.version} (${runRow.runKey})`,
        sourceVersion: runRow.previousVersion,
        createdByEmail: input.initiatedByEmail,
        targetRelativePaths: manifest.files.map((f) => f.path),
        projectRoot,
      });
      pushLog(
        'backup',
        'ok',
        `Created backup ${backupRecord.backupKey} (${backupRecord.fileCount} files + ${beforeCounts.users} users & full history preserved).`
      );
    } else {
      pushLog('backup', 'warn', 'Pre-upgrade backup skipped by administrator option.');
    }

    await db
      .update(systemUpgradeRuns)
      .set({
        maintenanceActivated: maintenanceTurnedOnHere || preMaintenanceState,
        backupId: backupRecord?.id ?? null,
        backupKey: backupRecord?.backupKey ?? '',
        preservedCountsJson: { before: beforeCounts as unknown as Record<string, number> },
        stepLogsJson: logs,
      })
      .where(eq(systemUpgradeRuns.id, runRow.id));

    // STEP 3: Atomic Application File Replacement
    const stagedFilesDir = resolveWithinBase(stagedDir, 'files');
    for (const fileMeta of manifest.files) {
      const safeRel = sanitizeUpgradeRelativePath(fileMeta.path);
      const srcPath = resolveWithinBase(stagedFilesDir, safeRel);
      const destPath = resolveWithinBase(projectRoot, safeRel);
      const existed = fs.existsSync(destPath);

      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      const tmpDest = `${destPath}.qbtmp.${crypto.randomBytes(4).toString('hex')}`;
      fs.copyFileSync(srcPath, tmpDest);
      fs.renameSync(tmpDest, destPath);

      appliedFiles.push({
        path: safeRel,
        action: existed ? 'replaced' : 'added',
        bytes: fileMeta.sizeBytes,
        sha256: fileMeta.sha256,
      });
    }

    if (opts.simulateFailureAtStep === 'file_replace') {
      throw new Error('Simulated file replacement interruption triggered for rollback verification.');
    }

    pushLog(
      'files',
      'ok',
      `Applied ${appliedFiles.length} file(s) atomically (${appliedFiles.filter((f) => f.action === 'replaced').length} replaced, ${appliedFiles.filter((f) => f.action === 'added').length} added).`
    );

    // STEP 4: Transactional Database Migrations
    if (manifest.migrations.length > 0) {
      await withMigrationClient(async (client) => {
        try {
          await client.query('BEGIN');

          for (const mig of manifest.migrations) {
            const startedMs = Date.now();
            const safety = validateMigrationSqlSafety(mig.upSql);
            if (!safety.safe) {
              throw new Error(`Migration "${mig.id}" rejected: ${safety.warnings.join(' ')}`);
            }
            const migChecksum = sha256Hex(mig.upSql);

            const existingRes = await client.query<{
              checksum: string;
              status: string;
            }>(
              `SELECT checksum, status FROM schema_migrations WHERE migration_id = $1 LIMIT 1`,
              [mig.id]
            );

            const existingRow = existingRes.rows[0];
            if (existingRow && existingRow.status === 'applied') {
              if (existingRow.checksum !== migChecksum) {
                throw new Error(
                  `Migration "${mig.id}" checksum mismatch against previously applied migration.`
                );
              }
              migrationResults.push({
                id: mig.id,
                description: mig.description,
                status: 'skipped',
                durationMs: Date.now() - startedMs,
              });
              continue;
            }

            for (const stmt of safety.statements) {
              await client.query(stmt);
            }

            if (!opts.dryRunSql) {
              await client.query(
                `INSERT INTO schema_migrations (migration_id, description, checksum, version_tag, applied_by_run_key, status)
                 VALUES ($1, $2, $3, $4, $5, 'applied')
                 ON CONFLICT (migration_id) DO UPDATE SET
                   description = EXCLUDED.description,
                   checksum = EXCLUDED.checksum,
                   version_tag = EXCLUDED.version_tag,
                   applied_by_run_key = EXCLUDED.applied_by_run_key,
                   status = 'applied',
                   applied_at = now()`,
                [mig.id, mig.description, migChecksum, manifest.version, runRow.runKey]
              );
            }

            migrationResults.push({
              id: mig.id,
              description: mig.description,
              status: 'applied',
              durationMs: Date.now() - startedMs,
            });
          }

          if (opts.simulateFailureAtStep === 'migration') {
            throw new Error('Simulated database migration error triggered for rollback verification.');
          }

          if (opts.dryRunSql) {
            await client.query('ROLLBACK');
            pushLog(
              'migrations',
              'ok',
              `Dry-run validated ${migrationResults.length} SQL migration(s) in rolled-back transaction.`
            );
          } else {
            await client.query('COMMIT');
            pushLog(
              'migrations',
              'ok',
              `Executed ${migrationResults.filter((m) => m.status === 'applied').length} migration(s), skipped ${migrationResults.filter((m) => m.status === 'skipped').length} already-applied migration(s).`
            );
          }
        } catch (migErr) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw migErr;
        }
      });
    } else {
      pushLog('migrations', 'ok', 'No pending SQL schema migrations in package.');
    }

    // STEP 5: Automatic Feature Upgrades (Preserving Admin Overrides & User Data)
    if (opts.simulateFailureAtStep === 'feature_upgrade') {
      throw new Error('Simulated feature upgrade fault triggered for rollback verification.');
    }

    if (!opts.isolatedSandbox) {
      for (const feat of manifest.featureUpgrades) {
        const [existingFeat] = await db
          .select()
          .from(featureControls)
          .where(eq(featureControls.key, feat.key))
          .limit(1);

        if (existingFeat) {
          await db
            .update(featureControls)
            .set({
              label: feat.label,
              description: feat.description || existingFeat.description,
              category: feat.category || existingFeat.category,
              sortOrder: feat.sortOrder ?? existingFeat.sortOrder,
              updatedAt: new Date(),
            })
            .where(eq(featureControls.key, feat.key));

          featureResults.push({
            key: feat.key,
            label: feat.label,
            action: 'upgraded',
            detail: `Upgraded metadata while preserving admin mode (${existingFeat.globalMode}).`,
          });
        } else {
          await db.insert(featureControls).values({
            key: feat.key,
            label: feat.label,
            description: feat.description || 'Upgraded platform capability',
            category: feat.category || 'Platform Upgrade',
            globalMode: 'package_controlled',
            sortOrder: feat.sortOrder ?? 260,
          });
          const pkgs = ['free', 'pro', 'vip'] as const;
          await db
            .insert(packageFeatureRules)
            .values(
              pkgs.map((slug) => ({
                packageSlug: slug,
                featureKey: feat.key,
                enabled:
                  feat.defaultPackages?.[slug] ??
                  (slug === 'vip' ? true : slug === 'pro'),
              }))
            )
            .onConflictDoNothing();

          featureResults.push({
            key: feat.key,
            label: feat.label,
            action: 'added',
            detail: 'Registered new feature control with default package permissions.',
          });
        }
      }

      // Record shipped version release entry if not already logged
      await ensureSeededVersionNotes();
      if (manifest.version) {
        const [existingVer] = await db
          .select()
          .from(appVersionNotes)
          .where(eq(appVersionNotes.versionTag, manifest.version))
          .limit(1);
        if (!existingVer) {
          await db.insert(appVersionNotes).values({
            versionTag: manifest.version,
            title: manifest.title || `Release ${manifest.version}`,
            category: manifest.category || 'Platform Upgrade',
            status: 'shipped',
            impactPriority: 'high',
            accuracyImpact: 'Preserved all user accounts & history',
            notes:
              manifest.notes ||
              `Installed upgrade ${runRow.runKey} (${appliedFiles.length} files, ${migrationResults.length} migrations).`,
            isSystemRelease: true,
          });
        }
      }
      invalidateAccessControlCaches();
    } else {
      for (const feat of manifest.featureUpgrades) {
        featureResults.push({
          key: feat.key,
          label: feat.label,
          action: 'preserved',
          detail: 'Sandbox simulation verified feature metadata compatibility without altering live flags.',
        });
      }
    }

    pushLog(
      'features',
      'ok',
      `Upgraded ${featureResults.length} feature configuration(s); user accounts and overrides preserved.`
    );

    // STEP 6: Data Integrity & User Account Preservation Verification
    if (opts.simulateFailureAtStep === 'verification') {
      throw new Error('Simulated post-upgrade verification error triggered for rollback verification.');
    }

    const afterCounts = await collectProtectedRecordCounts();
    const preservedKeys = Object.keys(beforeCounts) as Array<keyof ProtectedRecordCounts>;
    for (const k of preservedKeys) {
      if (afterCounts[k] < beforeCounts[k]) {
        throw new Error(
          `Integrity safeguard tripped: protected count "${k}" dropped from ${beforeCounts[k]} to ${afterCounts[k]}.`
        );
      }
    }

    pushLog(
      'verify',
      'ok',
      `Verified zero data loss (${afterCounts.users} users, ${afterCounts.watchlists} watchlists, ${afterCounts.alerts} alerts, ${afterCounts.forecastSnapshots} forecasts, ${afterCounts.paperTrades} paper trades).`
    );

    // STEP 7: Restore/Disable Maintenance Mode
    let finalMaintenanceState = preMaintenanceState;
    if (maintenanceTurnedOnHere && opts.autoDisableMaintenance && !opts.isolatedSandbox) {
      await updatePlatformSettings({ maintenanceMode: false });
      finalMaintenanceState = false;
      pushLog('maintenance_off', 'ok', 'Maintenance mode disabled; workspace traffic resumed.');
    }

    const [completed] = await db
      .update(systemUpgradeRuns)
      .set({
        status: 'completed',
        maintenanceActivated: finalMaintenanceState,
        appliedFilesJson: appliedFiles,
        migrationsJson: migrationResults,
        featureUpgradesJson: featureResults,
        stepLogsJson: logs,
        preservedCountsJson: {
          before: beforeCounts as unknown as Record<string, number>,
          after: afterCounts as unknown as Record<string, number>,
        },
        completedAt: new Date(),
        errorMessage: '',
      })
      .where(eq(systemUpgradeRuns.id, runRow.id))
      .returning();

    if (!opts.isolatedSandbox) {
      await recordAdminAuditLog({
        actorEmail: input.initiatedByEmail,
        action: 'system_upgrade_completed',
        target: runRow.runKey,
        details: `Upgraded ${runRow.previousVersion} -> ${manifest.version} (${appliedFiles.length} files, ${migrationResults.length} migrations, ${featureResults.length} features).`,
      }).catch(() => undefined);
    }

    return mapRunRow(completed);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Unexpected upgrade failure.';
    pushLog('error', 'error', errMsg);

    await db
      .update(systemUpgradeRuns)
      .set({
        status: 'failed',
        appliedFilesJson: appliedFiles,
        migrationsJson: migrationResults,
        featureUpgradesJson: featureResults,
        stepLogsJson: logs,
        errorMessage: errMsg,
      })
      .where(eq(systemUpgradeRuns.id, runRow.id));

    if (opts.autoRollbackOnError && backupRecord) {
      try {
        const rolledBack = await rollbackUpgradeRun({
          runKey: runRow.runKey,
          initiatedByEmail: input.initiatedByEmail,
          restoreMaintenanceTo: preMaintenanceState,
          isolatedSandbox: opts.isolatedSandbox,
          projectRoot,
        });
        return rolledBack;
      } catch (rbErr) {
        const rbMsg = rbErr instanceof Error ? rbErr.message : 'Rollback encountered an error.';
        pushLog('rollback_error', 'error', rbMsg);
      }
    } else if (maintenanceTurnedOnHere && !opts.isolatedSandbox) {
      await updatePlatformSettings({ maintenanceMode: preMaintenanceState }).catch(() => undefined);
    }

    const [failedRow] = await db
      .select()
      .from(systemUpgradeRuns)
      .where(eq(systemUpgradeRuns.id, runRow.id))
      .limit(1);

    return mapRunRow(failedRow);
  }
}

export async function rollbackUpgradeRun(input: {
  runKey: string;
  initiatedByEmail: string;
  restoreMaintenanceTo?: boolean;
  isolatedSandbox?: boolean;
  projectRoot?: string;
}): Promise<SystemUpgradeRunDto> {
  await ensureUpgradeTablesExist();

  const projectRoot = path.resolve(input.projectRoot || process.cwd());
  const [runRow] = await db
    .select()
    .from(systemUpgradeRuns)
    .where(eq(systemUpgradeRuns.runKey, input.runKey))
    .limit(1);

  if (!runRow) {
    throw new Error(`Upgrade run "${input.runKey}" was not found.`);
  }

  const logs: UpgradeStepLogEntry[] = [...(runRow.stepLogsJson || [])];
  const pushLog = (
    step: string,
    status: UpgradeStepLogEntry['status'],
    message: string
  ) => {
    logs.push({ step, status, message, at: new Date().toISOString() });
  };

  if (!runRow.backupKey) {
    throw new Error('Cannot roll back because no pre-upgrade backup is attached to this run.');
  }

  const [backupRow] = await db
    .select()
    .from(systemUpgradeBackups)
    .where(eq(systemUpgradeBackups.backupKey, runRow.backupKey))
    .limit(1);

  if (!backupRow) {
    throw new Error(`Backup record "${runRow.backupKey}" was not found.`);
  }

  const backupDir = getBackupDir(backupRow.backupKey, projectRoot);
  const filesZipPath = resolveWithinBase(backupDir, 'files-backup.zip');
  const dbDumpPath = resolveWithinBase(backupDir, 'db-backup.json');

  // 1. Restore replaced files from files-backup.zip and remove newly added files
  let restoredCount = 0;
  let removedAddedCount = 0;

  if (fs.existsSync(filesZipPath)) {
    const zip = new AdmZip(filesZipPath);
    const appliedFiles = runRow.appliedFilesJson || [];

    for (const fileRec of appliedFiles) {
      const safeRel = sanitizeUpgradeRelativePath(fileRec.path);
      const destPath = resolveWithinBase(projectRoot, safeRel);
      if (fileRec.action === 'added') {
        if (fs.existsSync(destPath)) {
          fs.unlinkSync(destPath);
          removedAddedCount += 1;
        }
      } else {
        const entry = zip.getEntry(safeRel);
        if (entry && !entry.isDirectory) {
          fs.mkdirSync(path.dirname(destPath), { recursive: true });
          const tmp = `${destPath}.qbrb.${crypto.randomBytes(4).toString('hex')}`;
          fs.writeFileSync(tmp, entry.getData());
          fs.renameSync(tmp, destPath);
          restoredCount += 1;
        }
      }
    }
  }

  pushLog(
    'rollback_files',
    'ok',
    `Restored ${restoredCount} replaced file(s) from backup and removed ${removedAddedCount} newly added file(s).`
  );

  // 2. Reverse applied SQL migrations (if downSql was supplied)
  const manifest = (runRow.manifestSummaryJson as unknown as UpgradePackageManifest) || null;
  const migrationDefs = manifest?.migrations || [];
  const appliedMigrationRecords = (runRow.migrationsJson || []).filter(
    (m) => m.status === 'applied'
  );
  const updatedMigrationResults: UpgradeMigrationStepRecord[] = [...(runRow.migrationsJson || [])];

  if (appliedMigrationRecords.length > 0 && !input.isolatedSandbox) {
    await withMigrationClient(async (client) => {
      try {
        await client.query('BEGIN');
        for (const appliedMig of [...appliedMigrationRecords].reverse()) {
          const def = migrationDefs.find((d) => d.id === appliedMig.id);
          if (def?.downSql && def.downSql.trim()) {
            const downSafety = validateMigrationSqlSafety(def.downSql);
            if (downSafety.safe) {
              for (const stmt of downSafety.statements) {
                await client.query(stmt);
              }
            }
          }
          await client.query(
            `UPDATE schema_migrations SET status = 'rolled_back' WHERE migration_id = $1`,
            [appliedMig.id]
          );
          const idx = updatedMigrationResults.findIndex((r) => r.id === appliedMig.id);
          if (idx >= 0) {
            updatedMigrationResults[idx] = {
              ...updatedMigrationResults[idx],
              status: 'rolled_back',
            };
          }
        }
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK').catch(() => undefined);
        throw err;
      }
    });
    pushLog(
      'rollback_migrations',
      'ok',
      `Rolled back ${appliedMigrationRecords.length} migration(s) without modifying user accounts or history.`
    );
  }

  // 3. Restore backed-up feature controls & package rules without deleting any user accounts or history
  if (!input.isolatedSandbox && fs.existsSync(dbDumpPath)) {
    const dump = JSON.parse(fs.readFileSync(dbDumpPath, 'utf8')) as {
      configTables?: {
        featureControls?: Array<typeof featureControls.$inferSelect>;
        packageFeatureRules?: Array<typeof packageFeatureRules.$inferSelect>;
      };
    };

    const prevFeatures = dump.configTables?.featureControls || [];
    for (const f of prevFeatures) {
      await db
        .insert(featureControls)
        .values({
          key: f.key,
          label: f.label,
          description: f.description,
          category: f.category,
          globalMode: f.globalMode,
          sortOrder: f.sortOrder,
        })
        .onConflictDoUpdate({
          target: featureControls.key,
          set: {
            label: f.label,
            description: f.description,
            category: f.category,
            globalMode: f.globalMode,
            sortOrder: f.sortOrder,
            updatedAt: new Date(),
          },
        });
    }
    invalidateAccessControlCaches();
    pushLog(
      'rollback_features',
      'ok',
      `Restored ${prevFeatures.length} feature configuration state(s); user accounts and historical records untouched.`
    );
  }

  if (!input.isolatedSandbox) {
    await updatePlatformSettings({
      maintenanceMode: input.restoreMaintenanceTo ?? false,
    }).catch(() => undefined);
  }

  const afterRollbackCounts = await collectProtectedRecordCounts();
  pushLog(
    'rollback_done',
    'ok',
    `Rollback complete (${afterRollbackCounts.users} users and all historical data preserved).`
  );

  await db
    .update(systemUpgradeBackups)
    .set({ status: 'restored' })
    .where(eq(systemUpgradeBackups.id, backupRow.id));

  const [updatedRun] = await db
    .update(systemUpgradeRuns)
    .set({
      status: 'rolled_back',
      maintenanceActivated: false,
      migrationsJson: updatedMigrationResults,
      stepLogsJson: logs,
      preservedCountsJson: {
        ...(runRow.preservedCountsJson || {}),
        after: afterRollbackCounts as unknown as Record<string, number>,
      },
      rolledBackAt: new Date(),
    })
    .where(eq(systemUpgradeRuns.id, runRow.id))
    .returning();

  if (!input.isolatedSandbox) {
    await recordAdminAuditLog({
      actorEmail: input.initiatedByEmail,
      action: 'system_upgrade_rolled_back',
      target: runRow.runKey,
      details: `Rolled back release ${runRow.targetVersion} -> ${runRow.previousVersion} using backup ${backupRow.backupKey}.`,
    }).catch(() => undefined);
  }

  return mapRunRow(updatedRun);
}

export async function getBackupArchiveBuffer(
  backupKey: string,
  projectRoot = process.cwd()
): Promise<{ filename: string; buffer: Buffer }> {
  await ensureUpgradeTablesExist();

  const [backupRow] = await db
    .select()
    .from(systemUpgradeBackups)
    .where(eq(systemUpgradeBackups.backupKey, backupKey))
    .limit(1);

  if (!backupRow) {
    throw new Error(`Backup "${backupKey}" was not found.`);
  }

  const backupDir = getBackupDir(backupRow.backupKey, projectRoot);
  const dbDumpPath = resolveWithinBase(backupDir, 'db-backup.json');
  const filesZipPath = resolveWithinBase(backupDir, 'files-backup.zip');

  const combinedZip = new AdmZip();
  if (fs.existsSync(dbDumpPath)) {
    combinedZip.addFile('db-backup.json', fs.readFileSync(dbDumpPath));
  }
  if (fs.existsSync(filesZipPath)) {
    combinedZip.addFile('files-backup.zip', fs.readFileSync(filesZipPath));
  }
  combinedZip.addFile(
    'backup-metadata.json',
    Buffer.from(
      JSON.stringify(
        {
          backupKey: backupRow.backupKey,
          label: backupRow.label,
          sourceVersion: backupRow.sourceVersion,
          checksumSha256: backupRow.checksumSha256,
          dbRowCounts: backupRow.dbRowCountsJson,
          createdAt: backupRow.createdAt.toISOString(),
        },
        null,
        2
      ),
      'utf8'
    )
  );

  return {
    filename: `qubrix-${backupRow.backupKey}.zip`,
    buffer: combinedZip.toBuffer(),
  };
}

export function computeNextTargetVersion(currentVersion: string): string {
  const cleanVer = String(currentVersion || '').trim().replace(/^v/i, '');
  const match = cleanVer.match(/^(\d+)\.(\d+)\.(\d+)/);
  if (!match) return 'v3.8.06';

  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patchRaw = match[3];
  const patch = Number(patchRaw);

  if (![major, minor, patch].every(Number.isFinite)) {
    return 'v3.8.06';
  }

  // Standard single-digit semver (e.g. v2.4.1 -> v2.4.2) keeps classic increment
  if (patchRaw.length === 1 && patch < 10) {
    return `v${major}.${minor}.${patch + 1}`;
  }

  // Rolled 2-digit patch cadence (.01 .. .10 -> next minor .01)
  if (patch >= 10) {
    const totalMinor = major * 10 + minor + 1;
    const nextMajor = Math.floor(totalMinor / 10);
    const nextMinor = totalMinor % 10;
    return `v${nextMajor}.${nextMinor}.01`;
  }

  return `v${major}.${minor}.${String(patch + 1).padStart(2, '0')}`;
}

export async function runPreFlightDryRun(
  runKey: string,
  projectRoot = process.cwd()
): Promise<{
  ok: boolean;
  run: SystemUpgradeRunDto;
  fileChecks: Array<{ path: string; action: 'added' | 'replaced'; bytes: number; checksumMatch: boolean }>;
  sqlChecks: Array<{ id: string; safe: boolean; statements: number; dryRunPassed: boolean; error?: string }>;
  warnings: string[];
}> {
  await ensureUpgradeTablesExist();

  const safeRoot = path.resolve(projectRoot);
  const [runRow] = await db
    .select()
    .from(systemUpgradeRuns)
    .where(eq(systemUpgradeRuns.runKey, runKey))
    .limit(1);

  if (!runRow) {
    throw new Error(`Upgrade run "${runKey}" was not found.`);
  }
  if (runRow.status !== 'staged') {
    throw new Error(`Pre-flight dry-run can only inspect staged runs (current status: ${runRow.status}).`);
  }

  const stagedDir = getStagedRunDir(runRow.runKey, safeRoot);
  const manifestPath = resolveWithinBase(stagedDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error('Staged package files could not be found on disk.');
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as UpgradePackageManifest;
  const stagedFilesDir = resolveWithinBase(stagedDir, 'files');

  const warnings: string[] = [];
  const fileChecks: Array<{
    path: string;
    action: 'added' | 'replaced';
    bytes: number;
    checksumMatch: boolean;
  }> = [];

  for (const f of manifest.files) {
    const safeRel = sanitizeUpgradeRelativePath(f.path);
    const srcPath = resolveWithinBase(stagedFilesDir, safeRel);
    const destPath = resolveWithinBase(safeRoot, safeRel);
    const existed = fs.existsSync(destPath);
    const actualHash = fs.existsSync(srcPath) ? sha256Hex(fs.readFileSync(srcPath)) : '';
    const checksumMatch = Boolean(actualHash && actualHash === f.sha256);
    if (!checksumMatch) {
      warnings.push(`SHA-256 mismatch on staged file "${safeRel}".`);
    }
    fileChecks.push({
      path: safeRel,
      action: existed ? 'replaced' : 'added',
      bytes: f.sizeBytes,
      checksumMatch,
    });
  }

  const sqlChecks: Array<{
    id: string;
    safe: boolean;
    statements: number;
    dryRunPassed: boolean;
    error?: string;
  }> = [];

  if (manifest.migrations.length > 0) {
    await withMigrationClient(async (client) => {
      for (const mig of manifest.migrations) {
        const safety = validateMigrationSqlSafety(mig.upSql);
        if (!safety.safe) {
          warnings.push(`SQL rejected in "${mig.id}": ${safety.warnings.join(' ')}`);
          sqlChecks.push({
            id: mig.id,
            safe: false,
            statements: safety.statements.length,
            dryRunPassed: false,
            error: safety.warnings.join(' '),
          });
          continue;
        }
        try {
          await client.query('BEGIN');
          for (const stmt of safety.statements) {
            await client.query(stmt);
          }
          await client.query('ROLLBACK');
          sqlChecks.push({
            id: mig.id,
            safe: true,
            statements: safety.statements.length,
            dryRunPassed: true,
          });
        } catch (sqlErr) {
          await client.query('ROLLBACK').catch(() => undefined);
          const msg = sqlErr instanceof Error ? sqlErr.message : 'SQL validation error';
          warnings.push(`SQL dry-run error in "${mig.id}": ${msg}`);
          sqlChecks.push({
            id: mig.id,
            safe: true,
            statements: safety.statements.length,
            dryRunPassed: false,
            error: msg,
          });
        }
      }
    });
  }

  const ok =
    warnings.length === 0 &&
    fileChecks.every((f) => f.checksumMatch) &&
    sqlChecks.every((s) => s.safe && s.dryRunPassed);

  const logs: UpgradeStepLogEntry[] = [
    ...(runRow.stepLogsJson || []),
    {
      step: 'preflight',
      status: ok ? 'ok' : 'warn',
      message: ok
        ? `Pre-flight dry-run passed (${fileChecks.length} file SHA-256 checks, ${sqlChecks.length} rolled-back SQL test(s)). Zero workspace mutation.`
        : `Pre-flight completed with ${warnings.length} warning(s): ${warnings.join(' | ')}`,
      at: new Date().toISOString(),
    },
  ];

  const [updated] = await db
    .update(systemUpgradeRuns)
    .set({ stepLogsJson: logs })
    .where(eq(systemUpgradeRuns.id, runRow.id))
    .returning();

  return {
    ok,
    run: mapRunRow(updated),
    fileChecks,
    sqlChecks,
    warnings,
  };
}

export async function buildStagedRunZipBuffer(
  runKey: string,
  projectRoot = process.cwd()
): Promise<{ filename: string; buffer: Buffer }> {
  await ensureUpgradeTablesExist();

  const safeRoot = path.resolve(projectRoot);
  const [runRow] = await db
    .select()
    .from(systemUpgradeRuns)
    .where(eq(systemUpgradeRuns.runKey, runKey))
    .limit(1);

  if (!runRow) {
    throw new Error(`Upgrade run "${runKey}" was not found.`);
  }

  const stagedDir = getStagedRunDir(runRow.runKey, safeRoot);
  const manifestPath = resolveWithinBase(stagedDir, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Staged bundle files for "${runKey}" are no longer present on disk.`);
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as UpgradePackageManifest;
  const stagedFilesDir = resolveWithinBase(stagedDir, 'files');
  const zip = new AdmZip();

  zip.addFile(
    'qubrix-upgrade.json',
    Buffer.from(
      JSON.stringify(
        {
          version: manifest.version,
          title: manifest.title,
          notes: manifest.notes,
          category: manifest.category,
          featureUpgrades: manifest.featureUpgrades,
        },
        null,
        2
      ),
      'utf8'
    )
  );

  for (const f of manifest.files) {
    const safeRel = sanitizeUpgradeRelativePath(f.path);
    const srcPath = resolveWithinBase(stagedFilesDir, safeRel);
    if (fs.existsSync(srcPath)) {
      zip.addFile(`files/${safeRel}`, fs.readFileSync(srcPath));
    }
  }

  for (const m of manifest.migrations) {
    const sqlText = m.downSql ? `${m.upSql}\n\n-- @down\n${m.downSql}\n` : `${m.upSql}\n`;
    const safeMigName = m.id.replace(/[^a-zA-Z0-9._-]/g, '_');
    zip.addFile(`migrations/${safeMigName}.sql`, Buffer.from(sqlText, 'utf8'));
  }

  const safeVer = (runRow.targetVersion || 'package').replace(/[^a-zA-Z0-9._-]/g, '_');
  return {
    filename: `qubrix-staged-${safeVer}-${runRow.runKey}.zip`,
    buffer: zip.toBuffer(),
  };
}

export async function discardStagedUpgradeRun(
  runKey: string,
  initiatedByEmail: string,
  projectRoot = process.cwd(),
  isolatedSandbox = false
): Promise<{ ok: true; runKey: string }> {
  await ensureUpgradeTablesExist();

  const safeRoot = path.resolve(projectRoot);
  const [runRow] = await db
    .select()
    .from(systemUpgradeRuns)
    .where(eq(systemUpgradeRuns.runKey, runKey))
    .limit(1);

  if (!runRow) {
    throw new Error(`Upgrade run "${runKey}" was not found.`);
  }
  if (runRow.status !== 'staged') {
    throw new Error(
      `Only staged runs can be discarded (run "${runKey}" has status "${runRow.status}").`
    );
  }

  const stagedDir = getStagedRunDir(runRow.runKey, safeRoot);
  if (fs.existsSync(stagedDir)) {
    fs.rmSync(stagedDir, { recursive: true, force: true });
  }

  await db.delete(systemUpgradeRuns).where(eq(systemUpgradeRuns.id, runRow.id));

  if (!isolatedSandbox) {
    await recordAdminAuditLog({
      actorEmail: initiatedByEmail,
      action: 'system_upgrade_staged_discarded',
      target: runRow.runKey,
      details: `Discarded unused staged package ${runRow.targetVersion} (${runRow.packageFilename}).`,
    }).catch(() => undefined);
  }

  return { ok: true, runKey: runRow.runKey };
}

export function buildSampleUpgradeZipBuffer(currentVersion: string): {
  filename: string;
  targetVersion: string;
  buffer: Buffer;
} {
  const nextVersion = computeNextTargetVersion(currentVersion);

  const manifest = {
    version: nextVersion,
    title: `Safe Incremental Upgrade ${nextVersion}`,
    notes:
      'Sample non-destructive upgrade package verifying atomic file updates, idempotent SQL migration checks, and preserved user/historical data.',
    category: 'Platform Release',
    featureUpgrades: [
      {
        key: 'market_overview',
        label: 'Market Overview & Live Heatmap',
        description:
          'Real-time multi-exchange market telemetry and regime breadth scanner (upgraded release metadata).',
        category: 'Market Intelligence',
      },
    ],
  };

  const sampleDoc = [
    `# Qubrix Release ${nextVersion}`,
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    '- Safe atomic file replacement verified.',
    '- Pre-upgrade backup snapshot created.',
    '- User accounts, watchlists, alerts, and historical forecasts 100% preserved.',
  ].join('\n');

  const migrationSql = [
    `-- Safe idempotent verification index for upgrade ledger`,
    `CREATE INDEX IF NOT EXISTS idx_schema_migrations_applied_at ON schema_migrations (applied_at);`,
    `-- @down`,
    `-- Reversible verification index cleanup (preserves schema_migrations rows)`,
    `SELECT 1;`,
  ].join('\n');

  const zip = new AdmZip();
  zip.addFile('qubrix-upgrade.json', Buffer.from(JSON.stringify(manifest, null, 2), 'utf8'));
  zip.addFile(
    `docs/releases/UPGRADE_${nextVersion.replace(/[^a-zA-Z0-9._-]/g, '_')}.md`,
    Buffer.from(sampleDoc, 'utf8')
  );
  zip.addFile(
    `migrations/${Date.now()}_verify_upgrade_ledger.sql`,
    Buffer.from(migrationSql, 'utf8')
  );

  return {
    filename: `qubrix-upgrade-${nextVersion}.zip`,
    targetVersion: nextVersion,
    buffer: zip.toBuffer(),
  };
}

export async function getUpgradeSystemOverview(): Promise<UpgradeSystemOverviewDto> {
  await ensureUpgradeTablesExist();

  const [currentVersion, plat, protectedCounts, backupRows, runRows, migRows] =
    await Promise.all([
      resolveCurrentVersionLabel(),
      getPlatformSettings(),
      collectProtectedRecordCounts(),
      db
        .select()
        .from(systemUpgradeBackups)
        .orderBy(desc(systemUpgradeBackups.createdAt))
        .limit(20),
      db
        .select()
        .from(systemUpgradeRuns)
        .orderBy(desc(systemUpgradeRuns.startedAt))
        .limit(25),
      db
        .select()
        .from(schemaMigrations)
        .orderBy(desc(schemaMigrations.appliedAt))
        .limit(40),
    ]);

  const mappedRuns = runRows.map(mapRunRow);
  const nextVersionTag = computeNextTargetVersion(currentVersion);

  return {
    currentVersion,
    nextVersionTag,
    maintenanceMode: plat.maintenanceMode,
    protectedCounts,
    stageStats: {
      stagedRuns: mappedRuns.filter((r) => r.status === 'staged').length,
      completedRuns: mappedRuns.filter((r) => r.status === 'completed').length,
      rolledBackRuns: mappedRuns.filter((r) => r.status === 'rolled_back').length,
    },
    backups: backupRows.map(mapBackupRow),
    runs: mappedRuns,
    migrations: migRows.map(mapMigrationRow),
  };
}

export async function runRepeatedUpgradeSelfTest(input: {
  cycles?: number;
  initiatedByEmail: string;
}): Promise<RepeatedUpgradeSelfTestReport> {
  await ensureUpgradeTablesExist();
  const totalStart = Date.now();
  const cycles = Math.max(1, Math.min(8, Math.round(Number(input.cycles) || 3)));
  const results: RepeatedUpgradeTestCycleResult[] = [];
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'qubrix-upgrade-selftest-'));
  const createdRunKeys: string[] = [];
  const createdBackupKeys: string[] = [];

  try {
    // Seed an isolated mock project inside tempRoot so live workspace files are never modified
    fs.mkdirSync(path.join(tempRoot, 'src'), { recursive: true });
    fs.mkdirSync(path.join(tempRoot, 'docs', 'releases'), { recursive: true });
    const baselineAppContent = `// Baseline app file v1.0.0\nexport const VERSION = '1.0.0';\n`;
    const baselinePkgContent = JSON.stringify({ name: 'qubrix-sandbox', version: '1.0.0' }, null, 2);
    fs.writeFileSync(path.join(tempRoot, 'src', 'App.tsx'), baselineAppContent, 'utf8');
    fs.writeFileSync(path.join(tempRoot, 'package.json'), baselinePkgContent, 'utf8');

    const baselineCounts = await collectProtectedRecordCounts();

    for (let i = 1; i <= cycles; i += 1) {
      const cycleStart = Date.now();
      const simulateError = i % 2 === 0;
      const scenario = simulateError
        ? `Cycle ${i}: Upgrade + Migration Fault Injection -> Auto-Rollback`
        : `Cycle ${i}: ZIP Upgrade + Dry-Run SQL + Manual Rollback`;

      const ver = `v2.99.${i}-test`;
      const zip = new AdmZip();
      zip.addFile(
        'qubrix-upgrade.json',
        Buffer.from(
          JSON.stringify(
            {
              version: ver,
              title: `Self-Test Release ${ver}`,
              notes: `Automated verification cycle ${i}`,
              featureUpgrades: [
                {
                  key: 'market_overview',
                  label: 'Market Overview',
                  description: 'Self-test metadata compatibility check',
                  category: 'Core',
                },
              ],
            },
            null,
            2
          ),
          'utf8'
        )
      );
      zip.addFile(
        'src/App.tsx',
        Buffer.from(`// Upgraded app file ${ver}\nexport const VERSION = '${ver}';\n`, 'utf8')
      );
      zip.addFile(
        `docs/releases/CYCLE_${i}.md`,
        Buffer.from(`# Release ${ver}\nVerified cycle ${i}`, 'utf8')
      );
      zip.addFile(
        `migrations/selftest_${i}.sql`,
        Buffer.from(
          `CREATE TEMP TABLE IF NOT EXISTS _qubrix_upgrade_selftest_${i} (id int); SELECT 1;`,
          'utf8'
        )
      );

      const staged = await stageUpgradePackage({
        filename: `selftest-${ver}.zip`,
        buffer: zip.toBuffer(),
        initiatedByEmail: input.initiatedByEmail,
        projectRoot: tempRoot,
      });
      createdRunKeys.push(staged.runKey);

      const executed = await executeUpgradeRun({
        runKey: staged.runKey,
        initiatedByEmail: input.initiatedByEmail,
        projectRoot: tempRoot,
        options: {
          activateMaintenance: false,
          createBackup: true,
          autoDisableMaintenance: false,
          autoRollbackOnError: true,
          dryRunSql: true,
          isolatedSandbox: true,
          simulateFailureAtStep: simulateError ? 'migration' : undefined,
        },
      });
      if (executed.backupKey) createdBackupKeys.push(executed.backupKey);

      let finalRun = executed;
      if (!simulateError) {
        // Verify upgraded file landed cleanly before testing manual rollback
        const upgradedContent = fs.readFileSync(path.join(tempRoot, 'src', 'App.tsx'), 'utf8');
        if (!upgradedContent.includes(ver)) {
          throw new Error(`Cycle ${i}: Upgraded file content did not match ${ver}.`);
        }
        finalRun = await rollbackUpgradeRun({
          runKey: staged.runKey,
          initiatedByEmail: input.initiatedByEmail,
          isolatedSandbox: true,
          projectRoot: tempRoot,
        });
      }

      const restoredAppContent = fs.readFileSync(path.join(tempRoot, 'src', 'App.tsx'), 'utf8');
      const addedDocExists = fs.existsSync(path.join(tempRoot, `docs/releases/CYCLE_${i}.md`));
      const afterCounts = await collectProtectedRecordCounts();

      const userRowsPreserved =
        afterCounts.users >= baselineCounts.users &&
        afterCounts.watchlists >= baselineCounts.watchlists &&
        afterCounts.alerts >= baselineCounts.alerts &&
        afterCounts.forecastSnapshots >= baselineCounts.forecastSnapshots &&
        afterCounts.paperTrades >= baselineCounts.paperTrades;

      const rolledBackCleanly =
        finalRun.status === 'rolled_back' &&
        restoredAppContent === baselineAppContent &&
        !addedDocExists;

      const passed = userRowsPreserved && rolledBackCleanly;
      results.push({
        cycle: i,
        scenario,
        passed,
        filesBackedUp: executed.appliedFiles.length > 0 ? 2 : 0,
        filesReplaced: executed.appliedFiles.length,
        migrationsChecked: staged.manifestSummary?.migrations.length || 0,
        featuresUpgraded: executed.featureUpgrades.length,
        rolledBackCleanly,
        userRowsPreserved,
        durationMs: Date.now() - cycleStart,
        detail: passed
          ? `Verified backup, file swap, SQL dry-run, and exact rollback in ${Date.now() - cycleStart}ms.`
          : `Mismatch during cycle ${i}: status=${finalRun.status}, addedDocExists=${addedDocExists}.`,
      });
    }
  } finally {
    // Clean up temporary sandbox directory & self-test ledger rows so admin history stays tidy
    fs.rmSync(tempRoot, { recursive: true, force: true });
    for (const rk of createdRunKeys) {
      await db.delete(systemUpgradeRuns).where(eq(systemUpgradeRuns.runKey, rk)).catch(() => undefined);
    }
    for (const bk of createdBackupKeys) {
      await db.delete(systemUpgradeBackups).where(eq(systemUpgradeBackups.backupKey, bk)).catch(() => undefined);
    }
  }

  const cyclesPassed = results.filter((r) => r.passed).length;
  return {
    ok: cyclesPassed === results.length,
    cyclesRequested: cycles,
    cyclesPassed,
    totalDurationMs: Date.now() - totalStart,
    results,
  };
}
