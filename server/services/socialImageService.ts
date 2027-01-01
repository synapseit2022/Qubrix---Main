import { and, desc, eq } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { socialImagePresets } from '../../src/db/schema.ts';
import {
  DEFAULT_SOCIAL_DESIGN,
  SocialImageDesignConfig,
  SocialImagePresetDto,
  SocialPlatformFormatId,
  SocialTemplateId,
} from '../../src/types/socialImage.ts';

function mapPresetRow(row: typeof socialImagePresets.$inferSelect): SocialImagePresetDto {
  const rawConfig = (row.configJson && typeof row.configJson === 'object' ? row.configJson : {}) as Partial<SocialImageDesignConfig>;
  return {
    id: row.id,
    name: row.name,
    templateId: (row.templateId as SocialTemplateId) || 'trade_signal',
    formatId: (row.formatId as SocialPlatformFormatId) || 'x_landscape',
    config: {
      ...DEFAULT_SOCIAL_DESIGN,
      ...rawConfig,
      metrics: Array.isArray(rawConfig.metrics) ? rawConfig.metrics.slice(0, 6) : DEFAULT_SOCIAL_DESIGN.metrics,
      highlights: Array.isArray(rawConfig.highlights) ? rawConfig.highlights.slice(0, 6) : DEFAULT_SOCIAL_DESIGN.highlights,
      sparklinePoints: Array.isArray(rawConfig.sparklinePoints)
        ? rawConfig.sparklinePoints.map(Number).filter(Number.isFinite).slice(0, 60)
        : DEFAULT_SOCIAL_DESIGN.sparklinePoints,
    },
    createdByEmail: row.createdByEmail,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listSocialImagePresets(userId: number): Promise<SocialImagePresetDto[]> {
  const rows = await db
    .select()
    .from(socialImagePresets)
    .where(eq(socialImagePresets.userId, userId))
    .orderBy(desc(socialImagePresets.updatedAt))
    .limit(40);
  return rows.map(mapPresetRow);
}

export async function saveSocialImagePreset(params: {
  userId: number;
  userEmail: string;
  name: string;
  config: SocialImageDesignConfig;
}): Promise<SocialImagePresetDto> {
  const cleanName = String(params.name || '').trim().slice(0, 80);
  if (!cleanName) {
    throw new Error('Preset name is required.');
  }
  const [inserted] = await db
    .insert(socialImagePresets)
    .values({
      userId: params.userId,
      name: cleanName,
      templateId: String(params.config.templateId || 'trade_signal'),
      formatId: String(params.config.formatId || 'x_landscape'),
      configJson: params.config as unknown as Record<string, unknown>,
      createdByEmail: params.userEmail,
    })
    .returning();
  return mapPresetRow(inserted);
}

export async function deleteSocialImagePreset(userId: number, presetId: number): Promise<void> {
  const [deleted] = await db
    .delete(socialImagePresets)
    .where(and(eq(socialImagePresets.id, presetId), eq(socialImagePresets.userId, userId)))
    .returning();
  if (!deleted) {
    throw new Error('Social preset not found.');
  }
}
