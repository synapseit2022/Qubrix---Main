import 'dotenv/config';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import AdmZip from 'adm-zip';
import { eq } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  systemUpgradeBackups,
  systemUpgradeRuns,
} from '../src/db/schema.ts';
import {
  buildSampleUpgradeZipBuffer,
  buildStagedRunZipBuffer,
  collectProtectedRecordCounts,
  computeNextTargetVersion,
  discardStagedUpgradeRun,
  executeUpgradeRun,
  getBackupArchiveBuffer,
  resolveWithinBase,
  rollbackUpgradeRun,
  runPreFlightDryRun,
  runRepeatedUpgradeSelfTest,
  sanitizeUpgradeRelativePath,
  stageUpgradePackage,
  validateMigrationSqlSafety,
} from '../server/services/upgradeService.ts';

test('Path sanitization blocks traversal, absolute paths, and protected secrets/config files', () => {
  const blocked = [
    '',
    '../.env',
    'src/../../.env.local',
    '/etc/passwd',
    'C:\\Windows\\system32\\cmd.exe',
    '.env',
    '.env.production',
    'firebase-applet-config.json',
    '.git/config',
    'node_modules/pkg/index.js',
    '.qubrix_upgrades/staged/foo.json',
    'certs/private.key',
  ];

  for (const candidate of blocked) {
    assert.throws(
      () => sanitizeUpgradeRelativePath(candidate),
      /Blocked|not allowed|Protected|Empty|Invalid|Rejected/i,
      `Expected path "${candidate}" to be rejected`
    );
  }

  assert.equal(
    sanitizeUpgradeRelativePath('./src/components\\NewPanel.tsx'),
    'src/components/NewPanel.tsx'
  );
  assert.equal(sanitizeUpgradeRelativePath('docs/RELEASE_NOTES.md'), 'docs/RELEASE_NOTES.md');

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'qubrix-path-bound-'));
  try {
    assert.throws(
      () => resolveWithinBase(root, '..', 'outside.txt'),
      /Blocked unsafe path/i
    );
    const inside = resolveWithinBase(root, 'src', 'App.tsx');
    assert.ok(inside.startsWith(path.resolve(root) + path.sep));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('SQL migration validator rejects destructive DDL/DML and allows safe additive statements', () => {
  const unsafeQueries = [
    'DROP TABLE users;',
    'DROP TABLE IF EXISTS public.paper_trades;',
    'TRUNCATE TABLE alerts;',
    'DELETE FROM watchlists WHERE id > 0;',
    'ALTER TABLE users DROP COLUMN email;',
    'DROP DATABASE qubrix;',
  ];

  for (const sqlText of unsafeQueries) {
    const verdict = validateMigrationSqlSafety(sqlText);
    assert.equal(verdict.safe, false, `Expected "${sqlText}" to be flagged unsafe`);
    assert.ok(verdict.warnings.length > 0);
  }

  const safeSql = `
    -- Safe additive migration (comments mentioning DROP TABLE are ignored safely)
    CREATE TABLE IF NOT EXISTS custom_feature_notes (
      id serial PRIMARY KEY NOT NULL,
      title text NOT NULL
    );
    ALTER TABLE custom_feature_notes ADD COLUMN IF NOT EXISTS note_body text DEFAULT '' NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_schema_migrations_tag ON schema_migrations (version_tag);
  `;
  const safeVerdict = validateMigrationSqlSafety(safeSql);
  assert.equal(safeVerdict.safe, true);
  assert.equal(safeVerdict.warnings.length, 0);
  assert.equal(safeVerdict.statements.length, 3);
});

test('Version rollover and sample upgrade ZIP generator build valid staged release bundles', () => {
  assert.equal(computeNextTargetVersion('v2.4.1'), 'v2.4.2');
  assert.equal(computeNextTargetVersion('v3.8.05'), 'v3.8.06');
  assert.equal(computeNextTargetVersion('v3.8.10'), 'v3.9.01');

  const sample = buildSampleUpgradeZipBuffer('v2.4.1');
  assert.equal(sample.targetVersion, 'v2.4.2');
  assert.ok(sample.filename.endsWith('.zip'));

  const zip = new AdmZip(sample.buffer);
  const entryNames = zip.getEntries().map((e) => e.entryName);
  assert.ok(entryNames.includes('qubrix-upgrade.json'));
  assert.ok(entryNames.some((n) => n.startsWith('docs/releases/UPGRADE_v2.4.2')));
  assert.ok(entryNames.some((n) => n.startsWith('migrations/') && n.endsWith('.sql')));
});

test('End-to-end repeated upgrade, backup archive, fault auto-rollback, and manual rollback preserve user & historical data', async () => {
  const sandboxRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'qubrix-e2e-upgrade-'));
  const cleanupRunKeys: string[] = [];
  const cleanupBackupKeys: string[] = [];

  try {
    fs.mkdirSync(path.join(sandboxRoot, 'src'), { recursive: true });
    const origApp = `export const RELEASE = 'v2.4.0';\n`;
    fs.writeFileSync(path.join(sandboxRoot, 'src', 'App.tsx'), origApp, 'utf8');
    fs.writeFileSync(
      path.join(sandboxRoot, 'package.json'),
      JSON.stringify({ name: 'qubrix-e2e', version: '2.4.0' }, null, 2),
      'utf8'
    );

    const beforeCounts = await collectProtectedRecordCounts();

    // 1. Clean upgrade + downloadable backup archive + manual rollback
    const zip1 = new AdmZip();
    zip1.addFile(
      'qubrix-upgrade.json',
      Buffer.from(
        JSON.stringify({
          version: 'v2.5.0-e2e',
          title: 'E2E Verified Upgrade',
          notes: 'Automated E2E verification run',
        }),
        'utf8'
      )
    );
    zip1.addFile('src/App.tsx', Buffer.from(`export const RELEASE = 'v2.5.0-e2e';\n`, 'utf8'));
    zip1.addFile('docs/E2E_NEW_DOC.md', Buffer.from('# Added by v2.5.0-e2e', 'utf8'));
    zip1.addFile(
      'migrations/e2e_dryrun_01.sql',
      Buffer.from('CREATE TEMP TABLE IF NOT EXISTS _e2e_mig_check (id int); SELECT 1;', 'utf8')
    );

    const staged1 = await stageUpgradePackage({
      filename: 'e2e-v2.5.0.zip',
      buffer: zip1.toBuffer(),
      initiatedByEmail: 'test-admin@qubrix.local',
      projectRoot: sandboxRoot,
    });
    cleanupRunKeys.push(staged1.runKey);

    const exec1 = await executeUpgradeRun({
      runKey: staged1.runKey,
      initiatedByEmail: 'test-admin@qubrix.local',
      projectRoot: sandboxRoot,
      options: {
        activateMaintenance: false,
        createBackup: true,
        autoDisableMaintenance: false,
        autoRollbackOnError: true,
        dryRunSql: true,
        isolatedSandbox: true,
      },
    });
    if (exec1.backupKey) cleanupBackupKeys.push(exec1.backupKey);

    assert.equal(exec1.status, 'completed');
    assert.ok(exec1.backupKey.startsWith('bkp_'));
    assert.equal(
      fs.readFileSync(path.join(sandboxRoot, 'src', 'App.tsx'), 'utf8'),
      `export const RELEASE = 'v2.5.0-e2e';\n`
    );
    assert.equal(fs.existsSync(path.join(sandboxRoot, 'docs', 'E2E_NEW_DOC.md')), true);

    // Downloadable backup archive contains db-backup.json and files-backup.zip
    const archive = await getBackupArchiveBuffer(exec1.backupKey, sandboxRoot);
    const bkpZip = new AdmZip(archive.buffer);
    const bkpEntries = bkpZip.getEntries().map((e) => e.entryName);
    assert.ok(bkpEntries.includes('db-backup.json'));
    assert.ok(bkpEntries.includes('files-backup.zip'));

    // Manual rollback restores original App.tsx and removes added E2E_NEW_DOC.md
    const rb1 = await rollbackUpgradeRun({
      runKey: staged1.runKey,
      initiatedByEmail: 'test-admin@qubrix.local',
      isolatedSandbox: true,
      projectRoot: sandboxRoot,
    });
    assert.equal(rb1.status, 'rolled_back');
    assert.equal(fs.readFileSync(path.join(sandboxRoot, 'src', 'App.tsx'), 'utf8'), origApp);
    assert.equal(fs.existsSync(path.join(sandboxRoot, 'docs', 'E2E_NEW_DOC.md')), false);

    // 2. Repeated 3-cycle automated self-test (clean + fault-injected auto-rollback + consecutive upgrade)
    const report = await runRepeatedUpgradeSelfTest({
      cycles: 3,
      initiatedByEmail: 'test-admin@qubrix.local',
    });
    assert.equal(report.ok, true);
    assert.equal(report.cyclesPassed, 3);
    assert.ok(report.results.every((r) => r.passed && r.rolledBackCleanly && r.userRowsPreserved));

    const afterCounts = await collectProtectedRecordCounts();
    assert.ok(afterCounts.users >= beforeCounts.users);
    assert.ok(afterCounts.watchlists >= beforeCounts.watchlists);
    assert.ok(afterCounts.alerts >= beforeCounts.alerts);
    assert.ok(afterCounts.forecastSnapshots >= beforeCounts.forecastSnapshots);
    assert.ok(afterCounts.paperTrades >= beforeCounts.paperTrades);

    // 3. Pre-flight dry-run, staged ZIP export, and clean staged discard
    const zipDryRun = new AdmZip();
    zipDryRun.addFile(
      'qubrix-upgrade.json',
      Buffer.from(
        JSON.stringify({
          version: 'v2.6.0-preflight',
          title: 'Pre-Flight & Discard Test',
          notes: 'Verify zero-mutation dry-run and exportable bundle',
        }),
        'utf8'
      )
    );
    zipDryRun.addFile('src/App.tsx', Buffer.from(`export const RELEASE = 'v2.6.0-preflight';\n`, 'utf8'));
    zipDryRun.addFile(
      'migrations/dry_check.sql',
      Buffer.from('CREATE TEMP TABLE IF NOT EXISTS _pf_check (id int);', 'utf8')
    );

    const stagedPf = await stageUpgradePackage({
      filename: 'preflight-test.zip',
      buffer: zipDryRun.toBuffer(),
      initiatedByEmail: 'test-admin@qubrix.local',
      projectRoot: sandboxRoot,
    });
    cleanupRunKeys.push(stagedPf.runKey);

    const dryRes = await runPreFlightDryRun(stagedPf.runKey, sandboxRoot);
    assert.equal(dryRes.ok, true);
    assert.equal(dryRes.fileChecks.length, 1);
    assert.equal(dryRes.fileChecks[0].action, 'replaced');
    assert.equal(dryRes.fileChecks[0].checksumMatch, true);
    assert.equal(dryRes.sqlChecks.length, 1);
    assert.equal(dryRes.sqlChecks[0].dryRunPassed, true);
    // Sandbox file must remain unchanged after pre-flight dry-run
    assert.equal(fs.readFileSync(path.join(sandboxRoot, 'src', 'App.tsx'), 'utf8'), origApp);

    const exportedStaged = await buildStagedRunZipBuffer(stagedPf.runKey, sandboxRoot);
    assert.ok(exportedStaged.filename.endsWith('.zip'));
    const exportedZip = new AdmZip(exportedStaged.buffer);
    const exportedNames = exportedZip.getEntries().map((e) => e.entryName);
    assert.ok(exportedNames.includes('qubrix-upgrade.json'));
    assert.ok(exportedNames.includes('files/src/App.tsx'));
    assert.ok(exportedNames.includes('migrations/dry_check.sql'));

    const discarded = await discardStagedUpgradeRun(
      stagedPf.runKey,
      'test-admin@qubrix.local',
      sandboxRoot,
      true
    );
    assert.equal(discarded.ok, true);
    assert.equal(discarded.runKey, stagedPf.runKey);
  } finally {
    fs.rmSync(sandboxRoot, { recursive: true, force: true });
    for (const rk of cleanupRunKeys) {
      await db.delete(systemUpgradeRuns).where(eq(systemUpgradeRuns.runKey, rk)).catch(() => undefined);
    }
    for (const bk of cleanupBackupKeys) {
      await db.delete(systemUpgradeBackups).where(eq(systemUpgradeBackups.backupKey, bk)).catch(() => undefined);
    }
  }
});
