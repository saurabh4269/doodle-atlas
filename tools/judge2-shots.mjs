async (page) => {
const ts = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '-');
// Output folder. Relative paths resolve against the Playwright MCP workspace root; set globalThis.__previewDir in an earlier browser_run_code call to override.
const dir = globalThis.__previewDir ?? '.preview/';
const b = page.context().browser();
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
let n = 0;
const shot = async (name) => { n++; await p.screenshot({ path: `${dir}j2-${globalThis.__tag ?? "x"}-${String(n).padStart(2, '0')}-${name}-${ts}.png` }); };
await p.goto('http://localhost:5183/');
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('mm:drew', '1'); });
await p.reload();
const sheet = p.getByLabel(/Drawing sheet/);
await sheet.waitFor({ timeout: 5000 });
await p.waitForTimeout(800);
await shot('play');
const r = await sheet.boundingBox();
const pts = [[0.36,0.30],[0.47,0.28],[0.52,0.36],[0.60,0.47],[0.70,0.58],[0.74,0.66],[0.66,0.64],[0.62,0.70],[0.57,0.64],[0.50,0.52],[0.42,0.42],[0.36,0.36]];
await p.mouse.move(r.x + pts[0][0] * r.width, r.y + pts[0][1] * r.height);
await p.mouse.down();
for (let i = 1; i < pts.length * 6; i++) {
  const a = pts[Math.floor(i / 6) % pts.length], c = pts[(Math.floor(i / 6) + 1) % pts.length], t = (i % 6) / 6;
  await p.mouse.move(r.x + (a[0] + (c[0] - a[0]) * t) * r.width, r.y + (a[1] + (c[1] - a[1]) * t) * r.height);
}
await p.mouse.up();
await p.getByRole('button', { name: /Submit drawing/ }).click();
const confirm = p.getByRole('button', { name: 'Count drawing' });
if (await confirm.isVisible({ timeout: 800 }).catch(() => false)) { await confirm.click(); }
await p.waitForTimeout(4500);
await shot('card1-reveal');
for (const name of ['card2-crowd', 'card3-move', 'card4-card']) {
  const next = p.locator('.story-next .btn.primary, .story-next .btn.grow, button:has-text("See Reddit"), button:has-text("Your move"), a:has-text("Next:"), button:has-text("Next:")');
  await next.first().click();
  await p.waitForTimeout(1600);
  await shot(name);
}
await p.getByRole('button', { name: /^Done/ }).first().click();
await p.waitForTimeout(900);
await p.screenshot({ path: `${dir}j2-${globalThis.__tag ?? "x"}-${String(++n).padStart(2, '0')}-hub-${ts}.png`, fullPage: true });
await p.getByRole('button', { name: /Your atlas/ }).first().click();
await p.waitForTimeout(1500);
await p.screenshot({ path: `${dir}j2-${globalThis.__tag ?? "x"}-${String(++n).padStart(2, '0')}-atlas-${ts}.png`, fullPage: true });
await p.getByRole('button', { name: /Back|Close|←/ }).first().click().catch(() => p.goBack());
await p.waitForTimeout(600);
await p.getByRole('button', { name: /Reddit’s/ }).first().click();
await p.waitForTimeout(1500);
await p.screenshot({ path: `${dir}j2-${globalThis.__tag ?? "x"}-${String(++n).padStart(2, '0')}-crowd-${ts}.png`, fullPage: true });
const g = p.getByRole('button', { name: /gallery/i });
if (await g.count()) { await g.first().click(); await p.waitForTimeout(1500); await p.screenshot({ path: `${dir}j2-${globalThis.__tag ?? "x"}-${String(++n).padStart(2, '0')}-gallery-${ts}.png`, fullPage: true }); }
await p.close();
return ts;
}
