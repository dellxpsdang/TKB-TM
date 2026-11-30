import type { UserRole } from '../types';
import { firebaseService } from '../firebase/firebaseService';

type SupportedRole = Extract<UserRole, 'ADMIN' | 'VIEWER'>;
type PasswordRecord = { salt: string; hash: string };
type CredentialStore = Partial<Record<SupportedRole, PasswordRecord>>;

const DEFAULT_PASSWORD = '123456';
const ITERATIONS = 120_000;
const LOCAL_CREDENTIALS_KEY = 'THCS_TIMETABLE_CREDENTIALS_V1';

async function readCredentials(): Promise<CredentialStore | null> {
  try {
    const cloudStore = await firebaseService.getLocalRoleCredentials() as CredentialStore | null;
    if (cloudStore) return cloudStore;
  } catch {
    // Continue with the local account copy when cloud access is unavailable.
  }
  try {
    const saved = localStorage.getItem(LOCAL_CREDENTIALS_KEY);
    return saved ? JSON.parse(saved) as CredentialStore : null;
  } catch {
    return null;
  }
}

async function writeCredentials(store: CredentialStore): Promise<void> {
  localStorage.setItem(LOCAL_CREDENTIALS_KEY, JSON.stringify(store));
  try {
    await firebaseService.setLocalRoleCredentials(store);
  } catch {
    // Local account credentials remain available until Firestore can sync again.
  }
}

function toBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes));
}

function fromBase64(value: string): Uint8Array {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
}

async function hashPassword(password: string, salt: Uint8Array): Promise<string> {
  const saltBuffer = new ArrayBuffer(salt.byteLength);
  new Uint8Array(saltBuffer).set(salt);
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const result = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: saltBuffer, iterations: ITERATIONS },
    key,
    256
  );
  return toBase64(new Uint8Array(result));
}

async function createRecord(password: string): Promise<PasswordRecord> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: toBase64(salt), hash: await hashPassword(password, salt) };
}

export const localAuth = {
  async authenticate(role: SupportedRole, password: string): Promise<boolean> {
    const store = await readCredentials();
    if (!store) {
      if (password !== DEFAULT_PASSWORD) return false;
      const initial: CredentialStore = {
        ADMIN: await createRecord(DEFAULT_PASSWORD),
        VIEWER: await createRecord(DEFAULT_PASSWORD),
      };
      await writeCredentials(initial);
      return true;
    }

    const record = store[role];
    if (!record?.salt || !record.hash) return false;
    try {
      return (await hashPassword(password, fromBase64(record.salt))) === record.hash;
    } catch {
      return false;
    }
  },

  async changePassword(role: SupportedRole, currentPassword: string, newPassword: string): Promise<boolean> {
    if (!(await this.authenticate(role, currentPassword))) return false;
    const store = await readCredentials();
    if (!store) return false;
    store[role] = await createRecord(newPassword);
    await writeCredentials(store);
    return true;
  },
};
