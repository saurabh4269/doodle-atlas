async (page) => {
const ts = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '-');
// Output folder. Relative paths resolve against the Playwright MCP workspace root; set globalThis.__previewDir in an earlier browser_run_code call to override.
const dir = globalThis.__previewDir ?? '.preview/';
const b = page.context().browser();
const out = [];
for (const [w, h] of [[390, 512], [390, 300], [700, 512]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })).newPage();
  await p.goto('http://localhost:5183/splash.html');
  await p.waitForTimeout(1200);
  const f = `${dir}j2-splash-${TAG}-${w}x${h}-${ts}.png`;
  await p.screenshot({ path: f });
  out.push(f);
  await p.close();
}
return out;
}
