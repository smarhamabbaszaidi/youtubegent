import { chromium } from 'playwright';

const TOOL = 'https://youtubepanstudio.html-5.me/';
const jobUrl = process.env.JOB_URL;
const groqKey = process.env.GROQ_API_KEY || '';

if (!jobUrl) {
  console.error('JOB_URL is empty — client_payload.job_url did not arrive');
  process.exit(1);
}

const target = TOOL + '?job=' + encodeURIComponent(jobUrl);
const UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ userAgent: UA, viewport: { width: 1280, height: 720 } });
await context.addInitScript((key) => { window.__GROQ_KEY__ = key; }, groqKey);

const page = await context.newPage();
page.on('console', (m) => console.log('[page]', m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));

// InfinityFree serves a JS anti-bot challenge that sets a cookie and redirects to ?i=1,
// which drops the ?job= query. The first load clears the challenge, later loads keep the job.
let started = false;
for (let attempt = 1; attempt <= 4 && !started; attempt++) {
  await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 120000 });
  try {
    await page.waitForFunction(() => !!document.getElementById('autoPanel'), null, { timeout: 20000 });
    started = true;
  } catch {
    console.log(`attempt ${attempt}: auto panel not present, reloading`);
  }
}

if (!started) {
  console.error('auto mode never started — is the new index.html uploaded to InfinityFree?');
  await browser.close();
  process.exit(1);
}

await page.waitForFunction(
  () => document.title === 'AUTO:DONE' || document.title === 'AUTO:FAILED',
  null,
  { timeout: 50 * 60 * 1000, polling: 2000 }
);

const result = await page.evaluate(() => window.__AUTO_RESULT__);
const log = await page.evaluate(() => document.getElementById('autoPanel')?.innerText || '');

console.log('---- tool log ----');
console.log(log);
console.log('---- result ----');
console.log(JSON.stringify(result, null, 2));

await browser.close();

if (!result || !result.ok) process.exit(1);
console.log(`rendered ${result.name} (${(result.bytes / 1048576).toFixed(1)} MB) and delivered to the webhook`);
