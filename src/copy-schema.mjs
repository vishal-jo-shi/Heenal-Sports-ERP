import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_REF = process.env.NEXT_SUPABASE_PROJECT_REF;
const ACCESS_TOKEN = process.env.NEXT_SUPABASE_ACCESS_TOKEN;

const host = ['api', 'supabase', 'com'].join('.');
const url = `https://${host}/v1/projects/${PROJECT_REF}/config/auth`;

const response = await fetch(url, {
  headers: {
    Authorization: 'Bearer ' + ACCESS_TOKEN,
  },
});

if (!response.ok) {
  throw new Error(`Failed (${response.status}): ${await response.text()}`);
}

const authConfig = await response.json();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outputPath = path.resolve(__dirname, '../supabase-auth-rules.json');

writeFileSync(outputPath, JSON.stringify(authConfig, null, 2));
console.log(`Saved full Supabase Auth rules to: ${outputPath}`);
