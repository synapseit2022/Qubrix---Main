import {
  FeatureControlDto,
  FeatureKey,
  OverrideMode,
  PackageSlug,
  ResolvedFeatureAccess,
  SubscriptionPackageDto,
  UserRole,
} from '../types/access.ts';

export function resolveNormalizedRole(
  rawRole: string | null | undefined,
  isBootstrapAdmin = false
): UserRole {
  if (rawRole === 'admin' || isBootstrapAdmin) return 'admin';
  if (rawRole === 'apptester') return 'apptester';
  if (rawRole === 'support') return 'support';
  return 'member';
}

export interface EvaluateAccessInput {
  rawRole: string | null | undefined;
  isBootstrapAdmin?: boolean;
  isSuspended: boolean;
  packageSlug: string | null | undefined;
  packages: SubscriptionPackageDto[];
  controls: FeatureControlDto[];
  overrides: Array<{ featureKey: string; mode: string }>;
}

export function evaluateUserFeaturePermissions(input: EvaluateAccessInput): {
  role: UserRole;
  isAdmin: boolean;
  isAppTester: boolean;
  isSuspended: boolean;
  activePackage: SubscriptionPackageDto;
  features: Record<FeatureKey, ResolvedFeatureAccess>;
  dailyAiLimit: number;
} {
  const role = resolveNormalizedRole(input.rawRole, Boolean(input.isBootstrapAdmin));
  const isAdmin = role === 'admin';
  const isAppTester = role === 'apptester';
  const isSuspended = Boolean(input.isSuspended) && !isAdmin;

  const activePkgSlug = (isAdmin || isAppTester ? 'vip' : input.packageSlug || 'free') as PackageSlug;
  const activePackage =
    input.packages.find((p) => p.slug === activePkgSlug) ||
    input.packages.find((p) => p.slug === 'free') ||
    input.packages[0];

  const overrideMap = new Map<string, OverrideMode>();
  for (const ov of input.overrides) {
    if (ov.mode === 'allow' || ov.mode === 'deny') {
      overrideMap.set(ov.featureKey, ov.mode);
    }
  }

  const features = {} as Record<FeatureKey, ResolvedFeatureAccess>;
  for (const ctrl of input.controls) {
    if (isSuspended) {
      features[ctrl.key] = {
        enabled: false,
        source: 'suspended',
        globalMode: ctrl.globalMode,
        label: ctrl.label,
      };
      continue;
    }

    if (isAdmin) {
      features[ctrl.key] = {
        enabled: true,
        source: 'admin',
        globalMode: ctrl.globalMode,
        label: ctrl.label,
      };
      continue;
    }

    // Global kill-switch turns off a suite or module for all non-admin members & testers immediately
    if (ctrl.globalMode === 'global_off') {
      features[ctrl.key] = {
        enabled: false,
        source: 'global_off',
        globalMode: ctrl.globalMode,
        label: ctrl.label,
      };
      continue;
    }

    // Per-member profile switches take precedence over everyone_on, apptester, and package rules
    const userOverride = overrideMap.get(ctrl.key);
    if (userOverride === 'deny') {
      features[ctrl.key] = {
        enabled: false,
        source: 'user_override_deny',
        globalMode: ctrl.globalMode,
        label: ctrl.label,
      };
      continue;
    }
    if (userOverride === 'allow') {
      features[ctrl.key] = {
        enabled: true,
        source: 'user_override_allow',
        globalMode: ctrl.globalMode,
        label: ctrl.label,
      };
      continue;
    }

    // AppTester role unlocks all features and modes (except Admin features) unless globally off or overridden off
    if (isAppTester) {
      features[ctrl.key] = {
        enabled: true,
        source: 'apptester',
        globalMode: ctrl.globalMode,
        label: ctrl.label,
      };
      continue;
    }

    if (ctrl.globalMode === 'everyone_on') {
      features[ctrl.key] = {
        enabled: true,
        source: 'global_on',
        globalMode: ctrl.globalMode,
        label: ctrl.label,
      };
      continue;
    }

    features[ctrl.key] = {
      enabled: Boolean(activePackage?.features[ctrl.key]),
      source: 'package',
      globalMode: ctrl.globalMode,
      label: ctrl.label,
    };
  }

  return {
    role,
    isAdmin,
    isAppTester,
    isSuspended,
    activePackage,
    features,
    dailyAiLimit: isAdmin
      ? 9999
      : isAppTester
      ? Math.max(999, activePackage?.dailyAiLimit || 250)
      : activePackage?.dailyAiLimit || 2,
  };
}
