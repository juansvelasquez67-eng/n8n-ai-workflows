// Capture canvas / execution screenshots from a local n8n (used for docs/img/).
//   1. Import the workflows and run scripts/build_smoke.py copies with `n8n execute` (see docs/run-in-n8n.md).
//   2. `n8n start`, create the owner account, and copy the `n8n-auth` cookie value.
//   3. npm i puppeteer-core (outside this repo) and run:
//      N8N_AUTH=<cookie> CHROME=/usr/bin/google-chrome node scripts/screenshots.js docs/img \
//        canvas-01=http://127.0.0.1:5678/workflow/<id> smoke-execution-01=http://127.0.0.1:5678/workflow/<id>/executions/<n>
const puppeteer = require('puppeteer-core');

const [outDir, ...targets] = process.argv.slice(2);
(async () => {
  const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new',
    args: ['--no-sandbox', '--no-proxy-server', '--window-size=1600,900'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1600, height: 900 });
  await page.setCookie({ name: 'n8n-auth', value: process.env.N8N_AUTH, domain: '127.0.0.1', path: '/' });
  for (const t of targets) {
    const [name, url] = t.split('=');
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
    await new Promise(r => setTimeout(r, 4000)); // let the canvas fit to view
    await page.screenshot({ path: `${outDir}/${name}.png` });
    console.log('saved', name);
  }
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
