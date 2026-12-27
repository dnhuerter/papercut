// The start screen: it has the window to itself, leads to a script and to the recordings, and the name of the app leads back to it.
const { ok, openApp, run } = require("./lib.cjs");

run(async () => {
  const { page: p, errors } = await openApp();
  p.setDefaultTimeout(5000);
  const visible = (selector) => p.isVisible(selector);
  const box = (selector) => p.locator(selector).boundingBox();

  ok("without scripts the start screen is open", await visible("#empty"));
  ok("without the top bar and the empty list of scripts", !(await visible(".top")) && !(await visible("#sidebar")));
  ok("without the buttons at the edges", !(await p.locator(".corner:visible").count()));
  ok("the picture is loaded", await p.evaluate(() => document.querySelector(".startPicture img").naturalWidth > 1000));

  const pick = async (selector, name) => {
    const [chooser] = await Promise.all([p.waitForEvent("filechooser"), p.click(selector)]);
    await chooser.setFiles({ name, mimeType: "text/markdown", buffer: Buffer.from("Good evening.") });
    await p.waitForSelector("#page:not([hidden])");
    return p.textContent("#docTitle");
  };
  ok("the first question opens a script", (await pick("#startScript", "Night shift.md")) === "Night shift");
  ok("then the usual window is back", (await visible(".top")) && (await visible("#sidebar")) && (await visible("#exportBtn")));

  await p.click("#toStart");
  ok("the name of the app leads to the start screen", (await visible("#empty")) && !(await visible("#page")));
  ok("still without the buttons and the list", !(await visible("#sidebar")) && !(await p.locator(".corner:visible").count()));

  for (const [width, height] of [
    [1230, 822],
    [1000, 1100],
    [1900, 900],
    [1280, 620],
  ]) {
    await p.setViewportSize({ width, height });
    const [picture, last] = [await box(".startPicture"), await box("#emptyNew")];
    ok(
      `${width} × ${height}: the red reaches the edges below a bar`,
      picture.y >= 32 && picture.x + picture.width >= width - 1 && picture.y + picture.height >= height - 1,
    );
    ok(`${width} × ${height}: "New script" is on the screen`, last.y + last.height <= height);
  }
  await p.setViewportSize({ width: 800, height: 800 });
  ok("a narrow window has no picture", !(await visible(".startPicture img")) && (await visible("#emptyNew")));
  await p.setViewportSize({ width: 1600, height: 1000 });

  ok("the picture has no button", !(await p.locator(".startPicture button").count()));
  await p.click("#emptyNew");
  await p.click("#sidebarBtn");
  await p.click("#toStart");
  await p.click("#emptyNew");
  const listed = await p.locator(".treeItem .name").allTextContents();
  ok("a new script opens a blank page", (await p.textContent("#docTitle")) === "" && !(await visible("#empty")));
  ok("beside it are the other scripts, also after closing the list", await p.locator(".treeItem >> text=Night shift").isVisible());
  ok("an unused blank page is taken again", listed.filter((name) => name === "Untitled script").length === 1, listed.join());
  await p.evaluate(() => {
    const files = new DataTransfer();
    files.items.add(new File(["Good morning."], "Morning.md", { type: "text/markdown" }));
    window.dispatchEvent(new DragEvent("drop", { dataTransfer: files, bubbles: true, cancelable: true }));
  });
  await p.waitForFunction(() => document.querySelector("#docTitle").textContent === "Morning");
  ok("a file can be dropped there", (await p.textContent(".prose")).includes("Good morning."));
  await p.click(".treeItem >> text=Night shift");
  ok("and another script opened from the list", (await p.textContent("#docTitle")) === "Night shift");
  await p.click("#toStart");

  const asked = p.waitForRequest((r) => r.url().includes("/api/pick-recordings"));
  await p.route("**/api/pick-recordings", (route) => route.fulfill({ json: { folders: [], files: [] } }));
  await p.click("#startRecordings");
  await asked;
  await p.waitForSelector(".srcOpen #sources");
  ok("the second question asks for recordings and shows them", await visible("#srcBody"));
  await p.click("#srcClose");
  ok("closing them leaves the start screen clean", !(await p.locator(".corner:visible").count()));
  ok("no errors in the page", errors.length === 0, errors.join(" | "));
});
