// 合成的初始資料錄影：畫面上寫著現在是第幾秒，拖到哪裡一眼看得出來。
// 證據檔單檔不能超過 50 KB（scripts/seed-verify.mjs），所以畫面小、長度短。
const path = require('node:path');
const { test } = require('@playwright/test');

const SECONDS = 17;
const TARGETS = ['pr-203/run1/flow.webm', 'pr-9532/run1/flow-only.webm', 'pr-9533/run1/flow.webm'];

test('重錄 seed/evidence 的錄影', async ({ browser }, testInfo) => {
  test.setTimeout(60000);
  const size = { width: 160, height: 90 };
  const context = await browser.newContext({ viewport: size, recordVideo: { dir: testInfo.outputDir, size } });
  const page = await context.newPage();
  await page.setContent(
    '<body style="margin:0;background:#fff;color:#000;display:grid;place-items:center;height:90px;font:bold 40px monospace">0:00</body>',
  );
  await page.evaluate(() => {
    let s = 0;
    setInterval(() => {
      s += 1;
      document.body.textContent = `0:${String(s).padStart(2, '0')}`;
    }, 1000);
  });
  await page.waitForTimeout(SECONDS * 1000);
  const video = page.video();
  await context.close();
  for (const target of TARGETS) await video.saveAs(path.join(__dirname, '../../seed/evidence', target));
});
