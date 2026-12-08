import { SCHEDULE, SHAPES, type Mode, type ShapeInfo } from './catalog.gen';

/** Plate No. 1 is Monday 2026-12-07 (UTC). */
const EPOCH_UTC = Date.UTC(2026, 11, 7);
const DAY_MS = 86_400_000;

export const dayKeyFor = (date: Date): string => date.toISOString().slice(0, 10);
export const todayKey = (): string => dayKeyFor(new Date());
export const isDayKey = (v: unknown): v is string =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

export const addDays = (day: string, n: number): string => {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return dayKeyFor(d);
};

export const plateNumber = (day: string): number =>
  Math.floor((Date.parse(`${day}T00:00:00Z`) - EPOCH_UTC) / DAY_MS) + 1;

/** "08 DEC": the masthead date. */
export const stampDay = (day: string): string => {
  const d = new Date(`${day}T00:00:00Z`);
  return `${String(d.getUTCDate()).padStart(2, '0')} ${d.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' }).toUpperCase()}`;
};

export const prettyDay = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

export type Puzzle = { day: string; number: number; id: string; mode: Mode; shape: ShapeInfo };

export const puzzleFor = (day: string): Puzzle => {
  const number = Math.max(1, plateNumber(day));
  const [id, mode] = SCHEDULE[(number - 1) % SCHEDULE.length]!;
  return { day, number, id, mode, shape: SHAPES[id]! };
};

export const MODE_LABEL: Record<Mode, { title: string; blurb: string; feed: string; instruction: string }> = {
  fill: {
    title: 'Fill the gap',
    blurb: 'Neighbours are drawn. Draw it in place.',
    feed: 'Fill the gap. Neighbours shown.',
    instruction: 'Draw it in place, using the neighbours.',
  },
  blank: {
    title: 'Blank page',
    blurb: 'Just the name. Shape counts, position doesn’t.',
    feed: 'Blank page. Only the shape counts.',
    instruction: 'Draw the outline from memory.',
  },
  boss: {
    title: 'Sunday boss',
    blurb: 'A notorious outline. Blank page.',
    feed: 'Sunday boss. A notorious outline.',
    instruction: 'Draw the outline from memory.',
  },
};

export const kindLabel = (s: ShapeInfo): string =>
  s.kind === 'state' ? 'a US state' : `a country in ${s.region}`;

/**
 * Tomorrow's clue: one geographic hint from the catalogue (region, rough position, real size), never
 * the name. cx = longitude, cy = -latitude in the catalogue.
 */
export const tomorrowClue = (s: ShapeInfo): string => {
  const km = `${(s.km >= 1000 ? Math.round(s.km / 100) * 100 : Math.round(s.km / 10) * 10).toLocaleString('en-US')} km`;
  const size = `about ${km} end to end`;
  if (s.kind === 'state') {
    const lat = -s.cy, lon = s.cx;
    const where = lon < -104 ? 'in the West' : lat < 37 ? 'in the South' : lon > -81 && lat > 39 ? 'in the Northeast' : 'in the Midwest';
    return `A US state ${where}, ${size}.`;
  }
  const south = s.cy > 0 ? ', south of the equator' : '';
  return `A country in ${s.region}${south}, ${size}.`;
};

/**
 * One fixed frame, new paper every day: each plate gets an accent colour from a 7-colour rotation,
 * so consecutive posts in the feed read as different days. Keyed by plate number.
 */
/** Per-day accent; `on` is the text colour that passes 4.5:1 on it (checked by script). */
export const ACCENTS = [
  { name: 'apricot', hex: '#E07A45', on: '#10292A' },
  { name: 'lagoon', hex: '#24716F', on: '#FFF2DA' },
  { name: 'rust', hex: '#AB422D', on: '#FFF2DA' },
  { name: 'ochre', hex: '#C39028', on: '#10292A' },
  { name: 'sage', hex: '#6D9C80', on: '#10292A' },
  { name: 'harbour', hex: '#3E6E9E', on: '#FFF2DA' },
  { name: 'plum', hex: '#8A4E6B', on: '#FFF2DA' },
] as const;

/** CSS custom properties for a day's accent. */
export const accentVars = (day: string): Record<string, string> => {
  const a = accentFor(day);
  return { '--accent': a.hex, '--on-accent': a.on };
};

export const accentFor = (day: string) => ACCENTS[((plateNumber(day) % 7) + 7) % 7]!;

/** The coast print is cropped (and mirrored on alternate days) differently per plate. */
export const artFrameFor = (day: string) => {
  const n = plateNumber(day);
  return { mirror: n % 2 === 1, y: ['38%', '62%', '50%'][((n % 3) + 3) % 3]! };
};
