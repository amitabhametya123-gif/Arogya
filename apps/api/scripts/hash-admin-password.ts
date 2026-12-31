/**
 * Generates a bcrypt password hash (cost 12) for ADMIN_PASSWORD_HASH in .env.
 *
 * Usage:
 *   npm run admin:hash -- "YourStrongPassword"
 */
import bcrypt from 'bcryptjs';

const password = process.argv[2];

if (!password || password.length < 8) {
  console.error('Usage: npm run admin:hash -- "<password-at-least-8-chars>"');
  process.exit(1);
}

const hash = await bcrypt.hash(password, 12);
console.log('\nAdd these lines to your .env file (never commit .env):\n');
console.log("ADMIN_EMAIL=your-admin@example.com");
console.log(`ADMIN_PASSWORD_HASH='${hash}'\n`);
