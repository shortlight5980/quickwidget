const task = await taskSpace(5);
const page = task.page("p1");
await page.click('button[aria-label="新建会话"]');
await page.waitForTimeout(300);
const input = '做一个带暂停按钮的番茄钟';
await page.fill('textarea[placeholder="例如：一个简洁的番茄钟，带有开始和暂停按钮..."]', input);
await page.press('textarea[placeholder="例如：一个简洁的番茄钟，带有开始和暂停按钮..."]', 'Enter');
await page.waitForFunction(
  () => Boolean(document.querySelector('.message-failed')),
  undefined,
  { timeout: 10000 },
);
const stateBeforeReload = await page.evaluate(() => ({
  sessions: [...document.querySelectorAll('.session-item-title')].map((node) => node.textContent),
  messages: [...document.querySelectorAll('.message')].map((node) => node.textContent.trim()),
}));
await page.reload();
await page.waitForSelector('css=.session-section .section-label span:first-child', { timeout: 10000 });
await page.waitForFunction(
  () => document.querySelectorAll('.message').length >= 2,
  undefined,
  { timeout: 10000 },
);
console.log({
  stateBeforeReload,
  stateAfterReload: await page.evaluate(() => ({
    sessions: [...document.querySelectorAll('.session-item-title')].map((node) => node.textContent),
    messages: [...document.querySelectorAll('.message')].map((node) => node.textContent.trim()),
  })),
});
