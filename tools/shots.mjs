async (page) => {
const label = 'after2';
// LOCAL ONLY: screenshot the mock harness (feed, play, result, crowd) at phone + desktop widths.
// Run through the Playwright MCP (browser_run_code_unsafe, filename=tools/shots.mjs). Set LABEL below.

const ts = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '-');
// Output folder. Relative paths resolve against the Playwright MCP workspace root; set globalThis.__previewDir in an earlier browser_run_code call to override.
const dir = globalThis.__previewDir ?? '.preview/';
const b = page.context().browser();
const shot = async (p, name, opts = {}) => p.screenshot({ path: `${dir}${label}-${name}-${ts}.png`, ...opts });
for (const [w, h, tag] of [[390, 500, 'feed-390'], [620, 512, 'feed-desk'], [390, 250, 'feed-compact']]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })).newPage();
  await p.goto('http://localhost:5183/splash.html');
  await p.waitForTimeout(1500);
  await shot(p, tag);
  await p.close();
}
for (const [w, h, tag] of [[390, 844, '390'], [1100, 900, 'desk']]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })).newPage();
  await p.goto('http://localhost:5183/');
  await p.evaluate(() => { localStorage.clear(); localStorage.setItem('mm:drew', '1'); });
  await p.reload();
  const sheet = p.getByLabel(/Drawing sheet/);
  if (!(await sheet.isVisible({ timeout: 4000 }).catch(() => false))) {
    await p.waitForTimeout(1500); // already played on this mock: the result is the page
    await shot(p, `result-${tag}`, { fullPage: true });
    await p.close();
    continue;
  }
  const r = await sheet.boundingBox();
  // a rough boot, drawn freehand-ish (not traced)
  const pts = [[0.36,0.30],[0.47,0.28],[0.52,0.36],[0.60,0.47],[0.70,0.58],[0.74,0.66],[0.66,0.64],[0.62,0.70],[0.57,0.64],[0.50,0.52],[0.42,0.42],[0.36,0.36]];
  await p.mouse.move(r.x + pts[0][0] * r.width, r.y + pts[0][1] * r.height);
  await p.mouse.down();
  for (let i = 1; i < pts.length * 6; i++) {
    const a = pts[Math.floor(i / 6) % pts.length], c = pts[(Math.floor(i / 6) + 1) % pts.length], t = (i % 6) / 6;
    await p.mouse.move(r.x + (a[0] + (c[0] - a[0]) * t) * r.width, r.y + (a[1] + (c[1] - a[1]) * t) * r.height);
    if (i === 30) await shot(p, `play-${tag}`);
  }
  await p.mouse.up();
  await shot(p, `drawn-${tag}`);
  await p.getByRole('button', { name: /Submit drawing/ }).click();
  const confirm = p.getByRole('button', { name: 'Count drawing' });
  if (await confirm.isVisible({ timeout: 800 }).catch(() => false)) { await shot(p, `confirm-${tag}`); await confirm.click(); }
  await p.waitForTimeout(820);
  await shot(p, `lift-${tag}`);
  await p.waitForTimeout(3200);
  await shot(p, `result-${tag}`, { fullPage: true });
  const crowd = p.getByRole('button', { name: /Explore the crowd map|See Reddit/ });
  if (await crowd.count()) { await crowd.first().click(); await p.waitForTimeout(1200); await shot(p, `crowd-${tag}`, { fullPage: true }); }
  await p.close();
}
return `saved ${label} ${ts}`;

}
