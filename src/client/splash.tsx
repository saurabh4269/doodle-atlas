import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { InitResponse } from '../shared/api';
import { formatTime, isDayKey, prettyDay, puzzleFor, todayKey } from '../shared/puzzle';
import { api } from './lib';
import { Tile } from './Tile';

const postDay = (): string => {
  const data = context?.postData as { dayKey?: unknown } | undefined;
  return isDayKey(data?.dayKey) ? data.dayKey : todayKey();
};

export const Splash = () => {
  const day = postDay();
  const puzzle = puzzleFor(day);
  const [info, setInfo] = useState<InitResponse | null>(null);

  useEffect(() => {
    api<InitResponse>('/api/init').then(setInfo).catch(() => setInfo(null));
  }, []);

  const play = (e: MouseEvent<HTMLButtonElement>) => requestExpandedMode(e.nativeEvent, 'game');

  return (
    <div className="flex flex-col items-center justify-center min-h-screen gap-3 px-4 py-3 bg-[#0b1416] text-white">
      <div className="flex items-center gap-4 w-full max-w-sm">
        <div className="grid grid-cols-5 gap-[3px] w-24 shrink-0" aria-hidden="true">
          {puzzle.start.map((up, i) => (
            <Tile key={i} up={up} small disabled />
          ))}
        </div>
        <div className="flex flex-col gap-1 min-w-0">
          <p className="text-xs uppercase tracking-widest text-[#ff8b60]">
            Daily puzzle #{puzzle.number} · {prettyDay(day)}
          </p>
          <h1 className="text-2xl font-extrabold leading-tight">Upvote Grid</h1>
          <p className="text-sm text-gray-300 leading-snug">
            Tap a tile to flip it and its neighbours. Turn every tile into an upvote.
          </p>
        </div>
      </div>

      <div className="flex gap-2 text-xs text-gray-300">
        <span className="rounded-full bg-white/10 px-3 py-1">Par {puzzle.par}</span>
        <span className="rounded-full bg-white/10 px-3 py-1">
          {info ? `${info.solvers} solved` : '…'}
        </span>
        {info?.leaderboard[0] && (
          <span className="rounded-full bg-white/10 px-3 py-1 truncate max-w-[45%]">
            🥇 u/{info.leaderboard[0].username}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={play}
        className="rounded-full bg-[#ff4500] hover:bg-[#e03d00] active:scale-95 transition px-8 h-11 font-bold text-base cursor-pointer"
      >
        {info?.mine
          ? `Solved in ${info.mine.moves} · ${formatTime(info.mine.seconds)} · Play again`
          : 'Play today’s grid'}
      </button>
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
