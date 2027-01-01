import crypto from 'node:crypto';

function getVaultKey(): Buffer {
  const secret =
    process.env.CREDENTIALS_ENCRYPTION_KEY?.trim() ||
    process.env.SMTP_ENCRYPTION_KEY?.trim() ||
    process.env.SITE_SESSION_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    'qubrix-credentials-vault-v1';
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptSecretValue(plain: string): string {
  const clean = plain.trim();
  if (!clean) return '';
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getVaultKey(), iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecretValue(encoded: string): string {
  if (!encoded) return '';
  const parts = encoded.split(':');
  if (parts.length !== 3) return '';
  try {
    const iv = Buffer.from(parts[0], 'hex');
    const tag = Buffer.from(parts[1], 'hex');
    const data = Buffer.from(parts[2], 'hex');
    if (iv.length !== 12 || tag.length !== 16) return '';
    const decipher = crypto.createDecipheriv('aes-256-gcm', getVaultKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}
