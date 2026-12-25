// The new name: Papercut on the page, and scripts saved while it was called ScriptToPod are still there.
const { ok, openApp, run } = require("./lib.cjs");

run(async () => {
  const { page: p, errors } = await openApp();
  ok("the window has the new name", (await p.title()) === "Papercut", await p.title());
  ok("so has the top of the page", (await p.textContent(".wordmark")) === "papercut");

  await p.route("**/api/health", (route) => route.abort()); // without the service, scripts are in the browser
  await p.addInitScript(() => {
    const script = { id: "old", title: "From before", folderId: null, doc: null, comments: [], updated: 1 };
    localStorage.setItem("scripttopod.state.v1", JSON.stringify({ scripts: [script], folders: [], activeId: "old", sidebar: true }));
  });
  await p.reload();
  await p.waitForSelector(".treeItem");
  ok("finds scripts saved under the old name", (await p.textContent(".treeItem")).includes("From before"));
  ok("no errors in the page", errors.length === 0, errors.join(" | "));
});
