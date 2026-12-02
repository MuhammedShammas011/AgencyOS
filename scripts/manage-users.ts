/**
 * Manage Agency OS login accounts.
 *
 *   npx tsx scripts/manage-users.ts create-defaults   # create the 5 team accounts (skips existing)
 *   npx tsx scripts/manage-users.ts reset <username>  # new password + sign out everywhere
 *   npx tsx scripts/manage-users.ts list
 *
 * Needs DATABASE_URL. Generated passwords are printed ONCE and never stored in plain text.
 */
import { randomInt } from 'node:crypto';
import { pool, query } from '@/lib/db';
import { ensureUsersTable, hashPassword } from '@/lib/auth/users';

const TEAM = [
  { username: 'nihal', display_name: 'Nihal', role: 'admin', profile_id: 'user_nihal', title: 'Strategic Growth & Inbound', department: 'Performance & Inbound' },
  { username: 'shahil', display_name: 'Shahil Mohammed', role: 'viewer', profile_id: 'user_shahil', title: 'Business Development & Growth', department: 'Sales & Client Acquisition' },
  { username: 'irshad', display_name: 'Irshad Puthiyakath', role: 'viewer', profile_id: 'user_irshad', title: 'Client Acquisition & Partnerships', department: 'Sales & Partnerships' },
  { username: 'shammas', display_name: 'Shammas', role: 'viewer', profile_id: 'user_shammas', title: 'Lead - Web Development & Production', department: 'Engineering & Production' },
  { username: 'shadin', display_name: 'Shadin', role: 'viewer', profile_id: 'user_shadin', title: 'Lead - Branding & Creative Direction', department: 'Design & Creative' },
] as const;

// No look-alike characters (0/O, 1/l/I).
const ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';

function generatePassword(): string {
  const groups: string[] = [];
  for (let g = 0; g < 4; g++) {
    let part = '';
    for (let i = 0; i < 4; i++) part += ALPHABET[randomInt(ALPHABET.length)];
    groups.push(part);
  }
  return groups.join('-'); // e.g. Hk7p-9qRt-mW2z-Fx4c (~91 bits)
}

async function createDefaults() {
  const created: { username: string; role: string; password: string }[] = [];
  for (const u of TEAM) {
    const exists = await query('SELECT 1 FROM app_users WHERE username = $1', [u.username]);
    if (exists.rows.length > 0) {
      console.log(`- ${u.username}: already exists, skipped (use "reset ${u.username}" for a new password)`);
      continue;
    }
    const password = generatePassword();
    await query(
      `INSERT INTO app_users (username, display_name, role, password_hash, profile_id, title, department)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [u.username, u.display_name, u.role, await hashPassword(password), u.profile_id, u.title, u.department]
    );
    created.push({ username: u.username, role: u.role, password });
  }
  if (created.length) {
    console.log('\nNew accounts (passwords are shown only now):');
    for (const c of created) console.log(`  ${c.username.padEnd(10)} ${c.role.padEnd(7)} ${c.password}`);
  }
}

async function reset(username: string) {
  const password = generatePassword();
  const res = await query(
    `UPDATE app_users
        SET password_hash = $2, session_version = session_version + 1, updated_at = now()
      WHERE lower(username) = lower($1)
      RETURNING username, role`,
    [username, await hashPassword(password)]
  );
  if (res.rows.length === 0) {
    console.error(`No user named "${username}"`);
    process.exitCode = 1;
    return;
  }
  console.log(`New password for ${res.rows[0].username} (${res.rows[0].role}): ${password}`);
  console.log('All of their existing sessions are signed out.');
}

async function list() {
  const res = await query(
    'SELECT username, display_name, role, is_active, created_at FROM app_users ORDER BY id'
  );
  console.table(res.rows);
}

async function main() {
  await ensureUsersTable();
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'create-defaults') await createDefaults();
  else if (cmd === 'reset' && arg) await reset(arg);
  else if (cmd === 'list') await list();
  else {
    console.log('Usage: manage-users.ts create-defaults | reset <username> | list');
    process.exitCode = 1;
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
