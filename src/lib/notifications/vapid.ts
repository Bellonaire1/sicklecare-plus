import crypto from 'node:crypto';

/**
 * Returns the configured VAPID public key, or null if not configured.
 */
export function getVapidPublicKey(): string | null {
  const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || process.env.VAPID_PUBLIC_KEY;
  if (!key || key.trim().length === 0) {
    return null;
  }
  return key.trim();
}

/**
 * Returns the configured VAPID private key, or null if not configured.
 */
export function getVapidPrivateKey(): string | null {
  const key = process.env.VAPID_PRIVATE_KEY;
  if (!key || key.trim().length === 0) {
    return null;
  }
  return key.trim();
}

/**
 * Returns the configured VAPID subject (e.g. mailto: or URL).
 */
export function getVapidSubject(): string {
  const subject = process.env.VAPID_SUBJECT;
  if (!subject || subject.trim().length === 0) {
    return 'mailto:reminders@sicklecare.app';
  }
  return subject.trim();
}

/**
 * Returns the VAPID configuration object if both public and private keys are present.
 */
export function getVapidConfig(): { publicKey: string; privateKey: string; subject: string } | null {
  const publicKey = getVapidPublicKey();
  const privateKey = getVapidPrivateKey();
  const subject = getVapidSubject();
  if (!publicKey || !privateKey) {
    return null;
  }
  return { publicKey, privateKey, subject };
}

/**
 * Resolves the 32-byte encryption key for encrypting subscription keys at rest.
 * Strictly requires exactly 64 hexadecimal characters (32 random bytes).
 * Weak, malformed, or missing values are rejected; arbitrary passphrase hashing is removed.
 */
function resolveEncryptionKey(): Buffer | null {
  const raw = process.env.PUSH_DATA_ENCRYPTION_KEY?.trim();
  if (!raw) {
    return null;
  }
  // Strictly require exactly 64 hex characters (32 bytes)
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  return null;
}

/**
 * Indicates whether subscription key encryption at rest is configured.
 */
export function isSubscriptionEncryptionConfigured(): boolean {
  return resolveEncryptionKey() !== null;
}

/**
 * Indicates whether Web Push credentials and encryption are fully configured and ready.
 */
export function isPushConfigured(): boolean {
  return (
    getVapidPublicKey() !== null &&
    getVapidPrivateKey() !== null &&
    isSubscriptionEncryptionConfigured()
  );
}

/**
 * Indicates whether live background reminder dispatch is enabled in this environment.
 * Strictly defaults to false (disabled / dry-run) unless explicitly opted in.
 */
export function isPushDispatchEnabled(): boolean {
  return process.env.MEDICATION_PUSH_DISPATCH_ENABLED === 'true' && isPushConfigured();
}

/**
 * Returns the CRON_SECRET used to authenticate scheduled dispatch triggers.
 */
export function getCronSecret(): string | null {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.trim().length === 0) {
    return null;
  }
  return secret.trim();
}

/**
 * Encrypts a sensitive subscription key (p256dh or auth) before storing in the database.
 * Strictly requires PUSH_DATA_ENCRYPTION_KEY. Plaintext fallback is forbidden.
 */
export function encryptSubscriptionKey(plaintext: string): string {
  const key = resolveEncryptionKey();
  if (!key) {
    throw new Error(
      'Cannot encrypt push subscription key: PUSH_DATA_ENCRYPTION_KEY is required but not configured or invalid'
    );
  }

  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `enc:gcm:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts a stored subscription key (p256dh or auth).
 * Strictly requires authenticated AES-256-GCM encrypted format (enc:gcm:...).
 * Plaintext, raw:, or un-prefixed values are strictly rejected.
 */
export function decryptSubscriptionKey(stored: string): string {
  if (!stored || !stored.startsWith('enc:gcm:')) {
    throw new Error(
      'Malformed or unencrypted subscription key: only authenticated AES-256-GCM records are accepted'
    );
  }

  const parts = stored.split(':');
  if (parts.length !== 5) {
    throw new Error('Malformed encrypted subscription key format');
  }
  const [, , ivHex, tagHex, dataHex] = parts;
  const key = resolveEncryptionKey();
  if (!key) {
    throw new Error(
      'Cannot decrypt push subscription key: PUSH_DATA_ENCRYPTION_KEY is required but not configured or invalid'
    );
  }

  const iv = Buffer.from(ivHex, 'hex');
  const tag = Buffer.from(tagHex, 'hex');
  const encryptedData = Buffer.from(dataHex, 'hex');

  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(encryptedData), decipher.final()]);

  return decrypted.toString('utf8');
}
