// Two windows with one real test service. No app data is used.
const { ok, openApp, run } = require("./lib.cjs");

run(async () => {
  const { page: a, errors } = await openApp();
  const leave = (page) => page.evaluate(async () => (await window.scripttopod.leave()).saved);
  const title = (page, text) => page.locator("#docTitle").fill(text);
  await a.evaluate(() => document.querySelector("#newScript").click());
  await title(a, "Initial");
  ok("first revision saved", await leave(a));

  const b = await a.context().browser().newPage();
  await b.goto(a.url());
  await b.waitForSelector("#docTitle:visible");
  ok("other window loaded first revision", (await b.textContent("#docTitle")) === "Initial");
  await title(a, "Latest");
  ok("first window saves edits", await leave(a));
  await title(b, "Conflicting copy");
  ok("second window cannot report success", !(await leave(b)));
  ok("conflict and recovery location are visible", (await b.textContent("#pageMeta")).includes("data/backups"));
  const disk = await a.evaluate(async () => (await (await fetch("/api/state")).json()).scripts[0].title);
  ok("second window cannot replace first", disk === "Latest");
  await b.reload();
  await b.waitForSelector("#docTitle:visible");
  ok("reload shows the newest server version", (await b.textContent("#docTitle")) === "Latest");
  await b.route("**/api/state?*", (route) => route.fulfill({ json: {} }));
  await b.reload();
  await b.waitForSelector("#docTitle:visible");
  await title(b, "Unconfirmed");
  ok("invalid response leaves the disk disconnected", !(await leave(b)));
  ok("the last healthy library survives", await a.evaluate(async () => (await (await fetch("/api/state")).json()).scripts[0].title === "Latest"));
  ok("no page errors", !errors.length, errors.join(" | "));
});
