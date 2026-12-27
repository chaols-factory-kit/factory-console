// 重錄初始資料的錄影：playwright test -c scripts/seed-video/playwright.config.cjs
module.exports = { testDir: __dirname, testMatch: '**/record.cjs', outputDir: '../../.factory/tmp/playwright-out' };
