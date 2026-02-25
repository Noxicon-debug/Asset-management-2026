import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

const CIPHER_ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

const getEncryptionKey = () => {
  const rawKey = process.env.APP_ENCRYPTION_KEY;
  if (!rawKey || rawKey.trim().length < 16) {
    throw new Error(
      'APP_ENCRYPTION_KEY is not configured or too short (minimum 16 characters required)'
    );
  }
  return createHash('sha256').update(rawKey).digest();
};

export const encryptSecret = (plaintext: string): string => {
  const key = getEncryptionKey();
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(CIPHER_ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString(
    'base64'
  )}`;
};

export const decryptSecret = (ciphertext: string): string => {
  const key = getEncryptionKey();
  const [version, ivB64, tagB64, encryptedB64] = ciphertext.split(':');
  if (version !== 'v1' || !ivB64 || !tagB64 || !encryptedB64) {
    throw new Error('Invalid encrypted secret format');
  }

  const decipher = createDecipheriv(CIPHER_ALGORITHM, key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedB64, 'base64')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
};
