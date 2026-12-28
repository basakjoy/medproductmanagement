const fs = require('fs');
const path = require('path');

let databaseUrl = process.env.DATABASE_URL?.trim();

if (!databaseUrl) {
  const envPath = path.join(__dirname, '..', '.env');
  if (fs.existsSync(envPath)) {
    const envLine = fs
      .readFileSync(envPath, 'utf8')
      .split(/\r?\n/)
      .find((line) => line.trim().startsWith('DATABASE_URL='));

    if (envLine) {
      databaseUrl = envLine
        .slice(envLine.indexOf('=') + 1)
        .trim()
        .replace(/^(['"])(.*)\1$/, '$2');
    }
  }
}

if (!databaseUrl) {
  console.error(
    'DATABASE_URL is missing. Add the Neon PostgreSQL URL to Render Environment Variables.'
  );
  process.exit(1);
}

if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
  console.error(
    'DATABASE_URL is invalid. Enter the raw URL starting with postgresql://, without quotes or whitespace.'
  );
  process.exit(1);
}

console.log('DATABASE_URL format: valid');
