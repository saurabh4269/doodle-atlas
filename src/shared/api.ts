import type { Mode } from './catalog.gen';

/** Drawings travel packed (see geo.pack): "x,y,x,y;x,y,...". */
export type Packed = string;

export type MeStats = { streak: number; best: number; played: number; avg: number };

export type Reveal = {
  score: number; // 0..100, one decimal
  verdict: string;
  answer: Packed;
  drawing: Packed;
  counted: boolean; // true = this was the player's first play of the day (it counts)
  saved: boolean; // false for logged-out players
  percentile: number | null; // share of players you beat, 0..100
  players: number;
  avg: number | null;
  me: MeStats | null;
};

export type DayHeader = {
  day: string;
  number: number;
  id: string;
  name: string;
  kindLabel: string;
  mode: Mode;
  isToday: boolean;
};

export type YesterdayInfo = DayHeader & {
  players: number;
  avg: number | null;
  answer: Packed;
  drawings: Packed[];
  top: GalleryCard | null;
  shame: GalleryCard | null;
};

export type InitResponse = DayHeader & {
  type: 'init';
  username: string | null;
  isMod: boolean;
  neighbours: { n: string; p: Packed }[];
  players: number;
  avg: number | null;
  mine: Reveal | null;
  me: MeStats | null;
  commented: boolean;
  yesterday: YesterdayInfo | null;
  /** On an archive post: today's live post (its id), so the page can point there instead of "tomorrow". */
  todayPost: string | null;
};

export type CardResponse = DayHeader & {
  type: 'card';
  players: number;
  avg: number | null;
  myScore: number | null;
  yesterday: (DayHeader & { players: number; answer: Packed; drawings: Packed[] }) | null;
};

export type SubmitRequest = { day: string; drawing: number[][]; timing?: number[][] };
/** claim: logged-out only. The server keeps this drawing for 2 days so the player can log in and save it. */
export type SubmitResponse = { type: 'submit'; claim?: string } & Reveal;
export type ClaimRequest = { day: string; claim: string };
export type ClaimResponse = { type: 'claim'; claimed: boolean; mine: Reveal | null };

export type CrowdResponse = {
  type: 'crowd';
  players: number;
  sampled: number;
  avg: number | null;
  answer: Packed;
  drawings: Packed[];
  mine: Packed | null;
};

export type GalleryCard = {
  owner: string; // opaque id
  username: string;
  score: number;
  drawing: Packed;
  lol: number;
  aim: number;
  voted: ('lol' | 'aim')[];
  mine: boolean;
};

export type GalleryResponse = {
  type: 'gallery';
  answer: Packed;
  top: GalleryCard[];
  fresh: GalleryCard[];
  shame: GalleryCard[];
};

export type ReactRequest = { day: string; owner: string; kind: 'lol' | 'aim' };
export type OwnerRequest = { day: string; owner: string };

export type AtlasEntry = { day: string; id: string; name: string; score: number; drawing: Packed; answer?: Packed; mode?: Mode };
export type AtlasResponse = { type: 'atlas'; entries: AtlasEntry[]; me: MeStats | null };

export type CommentRequest = { day: string; message: string };
export type CommentResponse = { type: 'comment'; commentId: string; preview: string };

export type ErrorResponse = { status: 'error'; message: string };
