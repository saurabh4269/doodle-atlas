// The daily calendar. Day #1 is Monday 2026-12-07 (UTC). Weekly difficulty curve:
// Mon–Wed "fill" (neighbours shown, draw it in place) · Thu–Sat "blank" (name only)
// · Sun "boss" (a notoriously tricky outline, blank page). After the last entry the list repeats.
const c = (name, region, mode, extra = {}) => ({ id: slug(name), name, kind: 'country', region, mode, ...extra });
const s = (name, mode, extra = {}) => ({ id: slug(name), name, kind: 'state', region: 'a US state', mode, ...extra });
const slug = (n) => n.toLowerCase().replace(/[^a-z]+/g, '-').replace(/^-|-$/g, '');

export const SCHEDULE = [
  // week 1
  c('France', 'Europe', 'fill'), c('Italy', 'Europe', 'fill'), s('Texas', 'fill'),
  c('Australia', 'Oceania', 'blank'), c('Iceland', 'Europe', 'blank'), c('Madagascar', 'Africa', 'blank'),
  c('Japan', 'Asia', 'boss', { minShare: 0.01 }),
  // week 2
  c('Spain', 'Europe', 'fill'), s('California', 'fill'), c('Germany', 'Europe', 'fill'),
  c('United Kingdom', 'Europe', 'blank', { minShare: 0.01 }), s('Florida', 'blank', { minShare: 0.01 }), c('Cuba', 'the Caribbean', 'blank'),
  c('Chile', 'South America', 'boss', { minShare: 0.02 }),
  // week 3
  c('Poland', 'Europe', 'fill'), c('Turkey', 'Europe & Asia', 'fill'), s('Ohio', 'fill'),
  c('Ireland', 'Europe', 'blank'), c('Sri Lanka', 'Asia', 'blank'), c('Greenland', 'the Arctic', 'blank', { minShare: 0.01 }),
  c('Norway', 'Europe', 'boss', { minShare: 0.01 }),
  // week 4
  c('Mexico', 'North America', 'fill'), c('Egypt', 'Africa', 'fill'), s('Nevada', 'fill'),
  c('South Africa', 'Africa', 'blank'), c('Vietnam', 'Asia', 'blank'), c('Mozambique', 'Africa', 'blank'),
  c('Greece', 'Europe', 'boss', { minShare: 0.015 }),
  // week 5
  c('Brazil', 'South America', 'fill'), c('Portugal', 'Europe', 'fill'), c('Switzerland', 'Europe', 'fill'),
  c('Thailand', 'Asia', 'blank'), s('Oklahoma', 'blank'), c('South Korea', 'Asia', 'blank', { minShare: 0.02 }),
  c('Croatia', 'Europe', 'boss', { minShare: 0.02 }),
  // week 6
  c('Argentina', 'South America', 'fill', { minShare: 0.02 }), c('Iran', 'Asia', 'fill'), s('Kentucky', 'fill'),
  s('Idaho', 'blank'), c('Saudi Arabia', 'Asia', 'blank'), c('Mongolia', 'Asia', 'blank'),
  c('New Zealand', 'Oceania', 'boss', { minShare: 0.02 }),
  // week 7
  c('Sweden', 'Europe', 'fill', { minShare: 0.01 }), c('Austria', 'Europe', 'fill'), c('Peru', 'South America', 'fill'),
  s('Louisiana', 'blank', { minShare: 0.02 }), c('Papua New Guinea', 'Oceania', 'blank', { minShare: 0.03 }), s('Tennessee', 'blank'),
  s('Maryland', 'boss', { minShare: 0.03 }),
  // week 8
  c('Colombia', 'South America', 'fill'), c('Finland', 'Europe', 'fill', { minShare: 0.01 }), s('New York', 'fill', { minShare: 0.01 }),
  c('Nigeria', 'Africa', 'blank'), c('Cambodia', 'Asia', 'blank'), c('Kazakhstan', 'Asia', 'blank'),
  c('Denmark', 'Europe', 'boss', { minShare: 0.02 }),
  // week 9
  c('Czechia', 'Europe', 'fill'), c('Ethiopia', 'Africa', 'fill'), s('Pennsylvania', 'fill'),
  s('Massachusetts', 'blank', { minShare: 0.02 }), c('Laos', 'Asia', 'blank'), c('Venezuela', 'South America', 'blank', { minShare: 0.02 }),
  s('Michigan', 'boss', { minShare: 0.01 }),
];
