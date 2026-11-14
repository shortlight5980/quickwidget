const task = await taskSpace("quickwidget session workbench");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5173");
await page.waitForSelector("text=会话", { timeout: 10000 });
await page.waitForTimeout(500);
console.log({
  taskSpaceId: task.spaceId,
  page: page.label,
  title: await page.title(),
  snapshot: await page.snapshot(),
});
