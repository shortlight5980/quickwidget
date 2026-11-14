const task = await taskSpace(5);
await task.finish({ keep: [] });
console.log({ finished: true, taskSpaceId: 5 });
