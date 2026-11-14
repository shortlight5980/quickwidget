const spaces = await listTaskSpaces();
const entry = spaces.find((item) => item.name === "quickwidget session workbench");
const task = entry ? await taskSpace(entry.id) : await taskSpace("quickwidget session workbench");
const page = task.page("p1");
await page.waitForSelector("css=.session-section .section-label span:first-child", { timeout: 10000 });
await page.waitForTimeout(800);
console.log({
  taskSpaceId: task.spaceId,
  page: page.label,
  title: await page.title(),
  snapshot: await page.snapshot(),
});
