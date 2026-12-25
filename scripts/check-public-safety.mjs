import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';

const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0');
const violations = [];
// Every picture in this repository was drawn for the sample.
const PICTURES = new Set([
  'public/invoice-bg.png', 'public/invoice-bg.webp', 'public/logo-small.png', 'public/logo.png',
  'public/maskable-icon-512.png', 'public/pwa-icon-192.png', 'public/pwa-icon-512.png', 'src/assets/hero.png',
]);
// Sample numbers start with 0917-000 (or 0917 1234567 as a format example).
const REAL_PHONE = /(?<!\d)(?:\+?63|0)9\d{2}[ -]?\d{3}[ -]?\d{4}(?!\d)/g;
const isSample = number => /917(000\d{4}|1234567)$/.test(number.replace(/\D/g, ''));
for (const file of files) {
  if (!file || !existsSync(file) || !statSync(file).isFile()) continue;
  if (/^(qa|verification-screens|archive|android)\//.test(file) || /import-invoices/.test(file)) {
    violations.push(`${file}: private deployment artifact`);
  }
  if (/\.(png|jpe?g|webp|gif|heic|avif|mp4|mov|pdf)$/i.test(file) && !PICTURES.has(file)) {
    violations.push(`${file}: new picture. Check that it shows no real person, pet or record, then list it here`);
  }
  if (statSync(file).size > 3_000_000) continue;
  const buffer = readFileSync(file);
  if (buffer.includes(0)) continue;
  const content = buffer.toString('utf8');
  const rules = [
    ['literal Google API key', /AIza[0-9A-Za-z_-]{30,}/],
    ['private key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
    ['hardcoded login password', /FIREBASE_PASSWORD\s*=\s*['"][^'"\r\n]+['"]/],
    ['GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9_]{30,}|github_pat_[A-Za-z0-9_]{50,})\b/],
  ];
  for (const [label, pattern] of rules) {
    if (pattern.test(content)) violations.push(`${file}: ${label}`);
  }
  // Tests use invented numbers in many formats. The app itself shows only sample ones.
  if (/^(src|public)\/|^index\.html$/.test(file) && !/\.test\.mjs$/.test(file)
    && (content.match(REAL_PHONE) || []).some(number => !isSample(number))) {
    violations.push(`${file}: phone number that is not a sample`);
  }
}
if (violations.length) {
  console.error(violations.join('\n'));
  process.exit(1);
}
console.log('Public source safety checks passed.');
