export type UpgradeRunStatus =
  | 'staged'
  | 'running'
  | 'completed'
  | 'failed'
  | 'rolled_back';

export type UpgradeBackupStatus = 'ready' | 'restored' | 'failed';

export interface UpgradeAppliedFileRecord {
  path: string;
  action: 'added' | 'replaced';
  bytes: number;
  sha256: string;
}

export interface UpgradeMigrationStepRecord {
  id: string;
  description: string;
  status: 'applied' | 'skipped' | 'failed' | 'rolled_back';
  durationMs: number;
  error?: string;
}

export interface UpgradeFeatureChangeRecord {
  key: string;
  label: string;
  action: 'added' | 'upgraded' | 'preserved';
  detail: string;
}

export interface UpgradeStepLogEntry {
  step: string;
  status: 'pending' | 'running' | 'ok' | 'warn' | 'error';
  message: string;
  at: string;
}

export interface ProtectedRecordCounts {
  users: number;
  watchlists: number;
  alerts: number;
  forecastSnapshots: number;
  bullBearCalls: number;
  paperTrades: number;
  billingOrders: number;
}

export interface StagedMigrationDefinition {
  id: string;
  description: string;
  upSql: string;
  downSql?: string;
  safe: boolean;
  safetyWarnings: string[];
}

export interface StagedFeatureUpgradeDefinition {
  key: string;
  label: string;
  description: string;
  category: string;
  sortOrder?: number;
  defaultPackages?: {
    free?: boolean;
    pro?: boolean;
    vip?: boolean;
  };
}

export interface UpgradePackageManifest {
  version: string;
  title: string;
  notes: string;
  category?: string;
  files: Array<{
    path: string;
    sizeBytes: number;
    sha256: string;
  }>;
  migrations: StagedMigrationDefinition[];
  featureUpgrades: StagedFeatureUpgradeDefinition[];
}

export interface SystemUpgradeBackupDto {
  id: number;
  backupKey: string;
  label: string;
  sourceVersion: string;
  fileCount: number;
  dbRowCounts: Record<string, number>;
  dbDumpSizeBytes: number;
  filesArchiveSizeBytes: number;
  checksumSha256: string;
  status: UpgradeBackupStatus;
  createdByEmail: string;
  createdAt: string;
}

export interface SystemUpgradeRunDto {
  id: number;
  runKey: string;
  targetVersion: string;
  previousVersion: string;
  releaseTitle: string;
  releaseNotes: string;
  packageFilename: string;
  packageChecksum: string;
  status: UpgradeRunStatus;
  maintenanceActivated: boolean;
  backupId: number | null;
  backupKey: string;
  appliedFiles: UpgradeAppliedFileRecord[];
  migrations: UpgradeMigrationStepRecord[];
  featureUpgrades: UpgradeFeatureChangeRecord[];
  stepLogs: UpgradeStepLogEntry[];
  preservedCounts: {
    before?: ProtectedRecordCounts;
    after?: ProtectedRecordCounts;
  } | null;
  manifestSummary?: UpgradePackageManifest | null;
  errorMessage: string;
  initiatedByEmail: string;
  startedAt: string;
  completedAt: string | null;
  rolledBackAt: string | null;
}

export interface SchemaMigrationRecordDto {
  id: number;
  migrationId: string;
  description: string;
  checksum: string;
  versionTag: string;
  appliedByRunKey: string;
  status: 'applied' | 'rolled_back';
  appliedAt: string;
}

export interface UpgradeSystemOverviewDto {
  currentVersion: string;
  nextVersionTag: string;
  maintenanceMode: boolean;
  protectedCounts: ProtectedRecordCounts;
  stageStats?: {
    stagedRuns: number;
    completedRuns: number;
    rolledBackRuns: number;
  };
  backups: SystemUpgradeBackupDto[];
  runs: SystemUpgradeRunDto[];
  migrations: SchemaMigrationRecordDto[];
}

export interface RepeatedUpgradeTestCycleResult {
  cycle: number;
  scenario: string;
  passed: boolean;
  filesBackedUp: number;
  filesReplaced: number;
  migrationsChecked: number;
  featuresUpgraded: number;
  rolledBackCleanly: boolean;
  userRowsPreserved: boolean;
  durationMs: number;
  detail: string;
}

export interface RepeatedUpgradeSelfTestReport {
  ok: boolean;
  cyclesRequested: number;
  cyclesPassed: number;
  totalDurationMs: number;
  results: RepeatedUpgradeTestCycleResult[];
}
