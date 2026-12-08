async (page) => {
// LOCAL ONLY: play once in the mock, check the submitted per-point timing, then screenshot "Watch Reddit draw".
const ts = new Date().toISOString().replace(/[-:]/g, '').slice(0, 13).replace('T', '-');
// Output folder. Relative paths resolve against the Playwright MCP workspace root; set globalThis.__previewDir in an earlier browser_run_code call to override.
const dir = globalThis.__previewDir ?? '.preview/';
const p = await (await page.context().browser().newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
let body = null;
p.on('request', (r) => { if (r.url().includes('/api/submit')) body = r.postDataJSON(); });
await p.goto('http://localhost:5183/');
await p.evaluate(() => { localStorage.clear(); localStorage.setItem('mm:drew', '1'); });
await p.reload();
const sheet = p.getByLabel(/Drawing sheet/);
await sheet.waitFor({ timeout: 5000 });
const r = await sheet.boundingBox();
const pts = [[0.36,0.30],[0.47,0.28],[0.52,0.36],[0.60,0.47],[0.70,0.58],[0.74,0.66],[0.66,0.64],[0.62,0.70],[0.57,0.64],[0.50,0.52],[0.42,0.42],[0.36,0.36]];
await p.mouse.move(r.x + pts[0][0] * r.width, r.y + pts[0][1] * r.height);
await p.mouse.down();
for (let i = 1; i < pts.length * 6; i++) {
  const a = pts[Math.floor(i / 6) % pts.length], c = pts[(Math.floor(i / 6) + 1) % pts.length], t = (i % 6) / 6;
  await p.mouse.move(r.x + (a[0] + (c[0] - a[0]) * t) * r.width, r.y + (a[1] + (c[1] - a[1]) * t) * r.height);
  await p.waitForTimeout(i < 30 ? 8 : 25); // slow down halfway, so the timing has shape
}
await p.mouse.up();
await p.getByRole('button', { name: /Submit drawing/ }).click();
const confirm = p.getByRole('button', { name: 'Count drawing' });
if (await confirm.isVisible({ timeout: 800 }).catch(() => false)) await confirm.click();
await p.waitForTimeout(4500);
await p.getByRole('button', { name: /See Reddit/ }).click();
await p.waitForTimeout(1500);
await p.screenshot({ path: `${dir}rpm-01-card2-${ts}.png` });
await p.getByRole('button', { name: /Watch Reddit draw/ }).click();
await p.waitForTimeout(1200);
await p.screenshot({ path: `${dir}rpm-02-mid1-${ts}.png` });
await p.waitForTimeout(2200);
await p.screenshot({ path: `${dir}rpm-03-mid2-${ts}.png` });
await p.waitForTimeout(4500);
await p.screenshot({ path: `${dir}rpm-04-end-${ts}.png` });
const t = body?.timing;
await p.close();
return { ts, strokes: t?.length, first: t?.[0]?.slice(0, 8), steps: t ? t[0].length - 2 : null, points: body ? body.drawing[0].length / 2 : null };
}
