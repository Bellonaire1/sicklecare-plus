import fs from 'node:fs';
import path from 'node:path';

// Load environment variables from .env before any test module is imported, so
// module-scope code (e.g. the Prisma/pg pool in src/lib/db) sees DATABASE_URL.
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf-8');
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Za-z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (match && !process.env[match[1]]) {
      process.env[match[1]] = match[2];
    }
  }
}
