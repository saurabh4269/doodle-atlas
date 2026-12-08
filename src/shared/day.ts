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

export const MODE_LABEL: Record<Mode, { title: string; blurb: string }> = {
  fill: { title: 'Fill the gap', blurb: 'Neighbours are drawn. Draw it in place.' },
  blank: { title: 'Blank page', blurb: 'Just the name. Shape counts, position doesn’t.' },
  boss: { title: 'Sunday boss', blurb: 'A notorious outline. Blank page.' },
};

export const kindLabel = (s: ShapeInfo): string =>
  s.kind === 'state' ? 'a US state' : `a country in ${s.region}`;
