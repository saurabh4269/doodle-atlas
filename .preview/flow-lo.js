async (page) => {
  const W = 360, H = 740, dir = 'games/mental-map/.preview/';
  const pts = [[285,293],[315,294],[327,274],[341,276],[353,290],[362,288],[374,261],[387,273],[407,275],[408,254],[416,252],[433,246],[449,234],[486,230],[494,250],[543,263],[534,277],[536,290],[545,303],[548,310],[535,305],[498,319],[497,315],[489,333],[496,353],[488,360],[514,403],[548,443],[577,492],[611,510],[641,515],[630,530],[676,554],[712,579],[730,603],[706,594],[679,582],[660,601],[657,626],[679,658],[663,664],[655,687],[623,711],[622,695],[629,677],[641,670],[634,640],[606,604],[594,589],[586,574],[568,567],[550,550],[527,542],[511,536],[471,501],[445,485],[446,477],[428,456],[418,433],[408,402],[373,382],[323,406],[311,395],[281,381],[284,354],[270,338],[288,332],[277,300]];
  await page.setViewportSize({ width: W, height: H });
  const errs = [];
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await page.goto('http://localhost:5183/game.html');
  await page.waitForTimeout(800);
  const box = await page.locator('canvas.sheet-ink').boundingBox();
  const map = ([x, y], i) => [box.x + (x / 1000) * box.width + Math.sin(i / 4) * 6, box.y + (y / 1000) * box.height + Math.cos(i / 5) * 5];
  let [x, y] = map(pts[0], 0);
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i < pts.length; i++) { [x, y] = map(pts[i], i); await page.mouse.move(x, y, { steps: 3 }); }
  await page.mouse.up();
  await page.waitForTimeout(200);
  await page.screenshot({ path: dir + 'L1-drawn.png' });
  await page.getByRole('button', { name: /Submit/ }).click();
  await page.waitForTimeout(1400);
  await page.screenshot({ path: dir + 'L2-revealing.png' });
  await page.waitForTimeout(2200);
  await page.screenshot({ path: dir + 'L3-result.png', fullPage: true });
  await page.getByRole('button', { name: /See Reddit/ }).click();
  await page.waitForTimeout(900);
  await page.screenshot({ path: dir + 'L4-crowd.png', fullPage: true });
  await page.setViewportSize({ width: 360, height: 250 });
  await page.goto('http://localhost:5183/splash.html');
  await page.waitForTimeout(700);
  await page.screenshot({ path: dir + 'L5-card-short.png' });
  await page.setViewportSize({ width: 700, height: 420 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: dir + 'L6-card-wide.png' });
  return errs;
}
