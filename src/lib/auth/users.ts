/**
 * Login accounts (app_users) and password hashing.
 * Passwords are hashed with scrypt from node:crypto; plaintext is never stored.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { query } from '@/lib/db';

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number
) => Promise<Buffer>;

export type AccessLevel = 'admin' | 'viewer';

export interface AppUser {
  id: number;
  username: string;
  display_name: string;
  role: AccessLevel;
  /** Links to profiles / INITIAL_USERS id, e.g. 'user_nihal' */
  profile_id: string | null;
  title: string | null;
  department: string | null;
  session_version: number;
  is_active: boolean;
}

let tableReady: Promise<void> | null = null;

export function ensureUsersTable(): Promise<void> {
  if (!tableReady) {
    tableReady = query(`
      CREATE TABLE IF NOT EXISTS app_users (
        id SERIAL PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'viewer')),
        password_hash TEXT NOT NULL,
        profile_id TEXT,
        title TEXT,
        department TEXT,
        session_version INTEGER NOT NULL DEFAULT 1,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )
    `).then(() => undefined);
    tableReady.catch(() => {
      tableReady = null;
    });
  }
  return tableReady;
}

const KEYLEN = 64;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, KEYLEN);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltB64, hashB64] = stored.split('$');
  if (scheme !== 'scrypt' || !saltB64 || !hashB64) return false;
  const expected = Buffer.from(hashB64, 'base64');
  const actual = await scrypt(password, Buffer.from(saltB64, 'base64'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

const USER_COLUMNS =
  'id, username, display_name, role, profile_id, title, department, session_version, is_active';

export async function getUserById(id: number): Promise<AppUser | null> {
  await ensureUsersTable();
  const res = await query<AppUser>(`SELECT ${USER_COLUMNS} FROM app_users WHERE id = $1`, [id]);
  return res.rows[0] ?? null;
}

// A fixed dummy hash so failed lookups take as long as real ones.
let dummyHash: Promise<string> | null = null;

export async function authenticate(username: string, password: string): Promise<AppUser | null> {
  await ensureUsersTable();
  const res = await query<AppUser & { password_hash: string }>(
    `SELECT ${USER_COLUMNS}, password_hash FROM app_users WHERE lower(username) = lower($1)`,
    [username.trim()]
  );
  const row = res.rows[0];
  if (!row || !row.is_active) {
    dummyHash ??= hashPassword('dummy-password-for-timing');
    await verifyPassword(password, await dummyHash);
    return null;
  }
  if (!(await verifyPassword(password, row.password_hash))) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password_hash, ...user } = row;
  return user;
}
