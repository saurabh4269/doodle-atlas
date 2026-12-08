import data from '../data/shapes.json';
import type { Shape } from '../../shared/geo';

type Entry = { parts: Shape; nb?: { n: string; p: Shape }[] };
const SHAPES = data as unknown as Record<string, Entry>;

/** The answer outline. Server only: it must never reach the client before a submission. */
export const answerFor = (id: string): Shape => SHAPES[id]!.parts;
export const neighboursFor = (id: string): { n: string; p: Shape }[] => SHAPES[id]?.nb ?? [];
