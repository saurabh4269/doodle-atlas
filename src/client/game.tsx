import './index.css';

import {
  canRunAsUser,
  showLoginPrompt,
  showShareSheet,
  showToast,
} from '@devvit/web/client';
import {
  StrictMode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import { createRoot } from 'react-dom/client';
import type {
  InitResponse,
  LeaderboardEntry,
  ShareResponse,
  SolveResponse,
} from '../shared/api';
import {
  formatTime,
  isSolved,
  neighbours,
  press,
  prettyDay,
  puzzleFor,
  shareLine,
  type Grid,
} from '../shared/puzzle';
import { api, clock, storage } from './lib';
import { Tile } from './Tile';

const HELP_SEEN_KEY = 'upvote-grid:help-seen';

const useTimer = (running: boolean, startedAt: number | null) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [running]);
  return startedAt ? Math.max(0, Math.floor((now - startedAt) / 1000)) : 0;
};

const Leaderboard = ({
  rows,
  me,
  solvers,
}: {
  rows: LeaderboardEntry[];
  me: string | null;
  solvers: number;
}) => (
  <div className="w-full">
    <div className="flex justify-between text-xs uppercase tracking-widest text-gray-400 mb-2">
      <span>Today’s leaderboard</span>
      <span>{solvers} solved</span>
    </div>
    {rows.length === 0 ? (
      <p className="text-sm text-gray-400">Nobody has solved it yet. Be first!</p>
    ) : (
      <ol className="flex flex-col gap-1">
        {rows.map((r) => (
          <li
            key={r.username}
            className={`flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm ${
              r.username === me ? 'bg-[#ff4500]/20 ring-1 ring-[#ff4500]/60' : 'bg-white/5'
            }`}
          >
            <span className="w-6 text-gray-400 tabular-nums">
              {r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank}
            </span>
            <span className="flex-1 truncate">u/{r.username}</span>
            <span className="tabular-nums text-gray-300">{r.moves} taps</span>
            <span className="tabular-nums text-gray-400 w-12 text-right">
              {formatTime(r.seconds)}
            </span>
          </li>
        ))}
      </ol>
    )}
  </div>
);

const HowToPlay = ({ onClose }: { onClose: () => void }) => {
  const demo: Grid = [true, false, true, true, false, true, true, false, true];
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-sm rounded-2xl bg-[#1a282d] p-5 flex flex-col gap-4 shadow-2xl">
        <h2 className="text-xl font-extrabold">How to play</h2>
        <div className="flex gap-4 items-center">
          <div className="grid grid-cols-3 gap-1 w-20 shrink-0" aria-hidden="true">
            {demo.map((up, i) => (
              <Tile key={i} up={up} small disabled highlight={[1, 3, 4, 5, 7].includes(i)} />
            ))}
          </div>
          <p className="text-sm text-gray-200 leading-relaxed">
            Tapping a tile flips it <b>and</b> the tiles above, below, left and right of it.
            Upvotes become downvotes and back again.
          </p>
        </div>
        <ul className="text-sm text-gray-300 flex flex-col gap-1.5 list-disc pl-5">
          <li>Goal: every tile shows an orange upvote.</li>
          <li>
            <b>Par</b> is the fewest taps that can solve today’s grid. Can you match it?
          </li>
          <li>Fewer taps rank higher; time breaks ties.</li>
          <li>A new grid drops every day at 00:05 UTC. Solve daily to grow your streak 🔥</li>
        </ul>
        <button
          type="button"
          onClick={onClose}
          className="rounded-full bg-[#ff4500] hover:bg-[#e03d00] h-11 font-bold cursor-pointer"
        >
          Let’s flip
        </button>
      </div>
    </div>
  );
};

export const App = () => {
  const [info, setInfo] = useState<InitResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const puzzle = useMemo(() => (info ? puzzleFor(info.dayKey) : null), [info]);

  const [grid, setGrid] = useState<Grid>([]);
  const [moves, setMoves] = useState<number[]>([]);
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [finishedSeconds, setFinishedSeconds] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [result, setResult] = useState<SolveResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmShare, setConfirmShare] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [shared, setShared] = useState(false);
  const [showBoard, setShowBoard] = useState(false);

  const solved = grid.length > 0 && isSolved(grid);
  const resultRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (solved) resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [solved]);
  const elapsed = useTimer(startedAt !== null && !solved, startedAt);
  const seconds = finishedSeconds ?? elapsed;

  const applyInit = useCallback((data: InitResponse) => {
    setInfo(data);
    setShared(data.mine?.shared ?? false);
    setGrid(puzzleFor(data.dayKey).start);
    if (!storage.get(HELP_SEEN_KEY)) setShowHelp(true);
  }, []);
  const failInit = useCallback(
    (e: unknown) => setLoadError(e instanceof Error ? e.message : 'Failed to load'),
    []
  );
  const fetchInit = useCallback(
    () => api<InitResponse>('/api/init').then(applyInit, failInit),
    [applyInit, failInit]
  );

  useEffect(() => {
    void fetchInit();
  }, [fetchInit]);

  const load = () => {
    setLoadError(null);
    void fetchInit();
  };

  const restart = () => {
    if (!puzzle) return;
    setGrid(puzzle.start);
    setMoves([]);
    setStartedAt(null);
    setFinishedSeconds(null);
    setResult(null);
    setSaveError(null);
  };

  const submit = async (finalMoves: number[], secs: number) => {
    if (!info) return;
    if (!info.username) return; // logged out: the result card offers login instead
    setSaving(true);
    setSaveError(null);
    try {
      const res = await api<SolveResponse>('/api/solve', {
        dayKey: info.dayKey,
        moves: finalMoves,
        seconds: secs,
      });
      setResult(res);
      setInfo({ ...info, mine: res.mine, solvers: res.solvers, leaderboard: res.leaderboard, stats: res.stats });
      setShared(res.mine.shared);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save your score');
    } finally {
      setSaving(false);
    }
  };

  const tap = (i: number) => {
    if (solved || !puzzle) return;
    const next = press(grid, i);
    const nextMoves = [...moves, i];
    const start = startedAt ?? clock();
    if (startedAt === null) setStartedAt(start);
    setGrid(next);
    setMoves(nextMoves);
    if (isSolved(next)) {
      const secs = Math.max(1, Math.round((clock() - start) / 1000));
      setFinishedSeconds(secs);
      void submit(nextMoves, secs);
    }
  };

  const undo = () => {
    if (solved || moves.length === 0) return;
    const last = moves[moves.length - 1]!;
    setGrid(press(grid, last));
    setMoves(moves.slice(0, -1));
  };

  const shareText =
    info && puzzle
      ? shareLine(
          puzzle.number,
          puzzle.par,
          info.mine?.moves ?? moves.length,
          info.mine?.seconds ?? seconds
        )
      : '';

  const postComment = async (e: MouseEvent<HTMLButtonElement>) => {
    if (!info) return;
    setSharing(true);
    try {
      // Experimental client check that the user granted the comment scope.
      const allowed = await canRunAsUser(e.nativeEvent).catch(() => true);
      if (!allowed) {
        showToast('Comment permission was not granted, so nothing was posted.');
        return;
      }
      await api<ShareResponse>('/api/share', { dayKey: info.dayKey });
      setShared(true);
      showToast('Posted to the comments!');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not post the comment');
    } finally {
      setSharing(false);
      setConfirmShare(false);
    }
  };

  if (loadError) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-3 bg-[#0b1416] text-white p-6 text-center">
        <p className="text-lg font-bold">The grid didn’t load</p>
        <p className="text-sm text-gray-400">{loadError}</p>
        <button type="button" onClick={load} className="rounded-full bg-[#ff4500] px-6 h-10 font-bold cursor-pointer">
          Try again
        </button>
      </div>
    );
  }

  if (!info || !puzzle) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#0b1416] text-gray-400">
        Shuffling today’s grid…
      </div>
    );
  }

  const highlighted = hover !== null && !solved ? neighbours(hover) : [];
  const downCount = grid.filter((g) => !g).length;
  const delta = moves.length - puzzle.par;

  return (
    <div className="min-h-screen bg-[#0b1416] text-white flex flex-col items-center px-4 py-4 gap-4">
      {showHelp && (
        <HowToPlay
          onClose={() => {
            storage.set(HELP_SEEN_KEY, '1');
            setShowHelp(false);
          }}
        />
      )}

      <header className="w-full max-w-md flex items-start justify-between">
        <div>
          <p className="text-xs uppercase tracking-widest text-[#ff8b60]">
            #{puzzle.number} · {prettyDay(info.dayKey)}
          </p>
          <h1 className="text-2xl font-extrabold leading-tight">Upvote Grid</h1>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setShowBoard((s) => !s)}
            className="rounded-full bg-white/10 hover:bg-white/20 px-3 h-9 text-sm cursor-pointer"
          >
            🏆 {info.solvers}
          </button>
          <button
            type="button"
            aria-label="How to play"
            onClick={() => setShowHelp(true)}
            className="rounded-full bg-white/10 hover:bg-white/20 w-9 h-9 text-sm font-bold cursor-pointer"
          >
            ?
          </button>
        </div>
      </header>

      {!info.isToday && (
        <p className="w-full max-w-md rounded-lg bg-[#7193ff]/15 text-[#b9c9ff] text-xs px-3 py-2">
          This is the grid from {prettyDay(info.dayKey)}. Scores still count on its leaderboard,
          but only today’s grid grows your streak.
        </p>
      )}

      {info.mine && !result && (
        <p className="w-full max-w-md rounded-lg bg-white/5 text-gray-300 text-xs px-3 py-2">
          Your best: <b>{info.mine.moves} taps</b> in {formatTime(info.mine.seconds)} (rank #
          {info.mine.rank}). Play again to beat it.
        </p>
      )}

      <div className="w-full max-w-md grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-white/5 py-2">
          <p className="text-[10px] uppercase tracking-widest text-gray-400">Taps</p>
          <p className={`text-xl font-bold tabular-nums ${delta > 0 ? 'text-[#ff8b60]' : ''}`}>
            {moves.length}
          </p>
        </div>
        <div className="rounded-xl bg-white/5 py-2">
          <p className="text-[10px] uppercase tracking-widest text-gray-400">Par</p>
          <p className="text-xl font-bold tabular-nums">{puzzle.par}</p>
        </div>
        <div className="rounded-xl bg-white/5 py-2">
          <p className="text-[10px] uppercase tracking-widest text-gray-400">Time</p>
          <p className="text-xl font-bold tabular-nums">{formatTime(seconds)}</p>
        </div>
      </div>

      <div
        className="grid grid-cols-5 gap-2 w-full max-w-[22rem]"
        onPointerLeave={() => setHover(null)}
      >
        {grid.map((up, i) => (
          <div key={i} onPointerEnter={(e) => e.pointerType === 'mouse' && setHover(i)}>
            <Tile
              up={up}
              onPress={() => tap(i)}
              disabled={solved}
              highlight={highlighted.includes(i)}
              label={`Row ${Math.floor(i / 5) + 1}, column ${(i % 5) + 1}, ${up ? 'upvote' : 'downvote'}`}
            />
          </div>
        ))}
      </div>

      {!solved && (
        <div className="flex items-center gap-3 text-sm">
          <span className="text-gray-400">
            {downCount} downvote{downCount === 1 ? '' : 's'} left
          </span>
          <button
            type="button"
            onClick={undo}
            disabled={moves.length === 0}
            className="rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 px-4 h-9 cursor-pointer"
          >
            ↶ Undo
          </button>
          <button
            type="button"
            onClick={restart}
            disabled={moves.length === 0}
            className="rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-40 px-4 h-9 cursor-pointer"
          >
            Restart
          </button>
        </div>
      )}

      {solved && (
        <section
          ref={resultRef}
          className="w-full max-w-md rounded-2xl bg-[#1a282d] p-4 flex flex-col gap-3 shadow-xl">
          <div className="text-center">
            <p className="text-3xl">🎉</p>
            <h2 className="text-xl font-extrabold">All upvoted!</h2>
            <p className="text-sm text-gray-300">
              {moves.length} taps in {formatTime(seconds)}.{' '}
              {delta === 0
                ? 'Right on par. Perfect!'
                : delta < 0
                  ? 'Under par?!'
                  : `${delta} over par. The perfect line is out there.`}
            </p>
          </div>

          {!info.username && (
            <button
              type="button"
              onClick={() => showLoginPrompt()}
              className="rounded-full bg-[#ff4500] h-10 font-bold cursor-pointer"
            >
              Log in to save your score
            </button>
          )}
          {saving && <p className="text-center text-sm text-gray-400">Saving your score…</p>}
          {saveError && <p className="text-center text-sm text-[#ff8b60]">{saveError}</p>}

          {result && (
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-white/5 py-2">
                <p className="text-[10px] uppercase tracking-widest text-gray-400">Rank</p>
                <p className="text-lg font-bold">
                  #{result.mine.rank}
                  <span className="text-xs text-gray-400"> / {result.solvers}</span>
                </p>
              </div>
              <div className="rounded-xl bg-white/5 py-2">
                <p className="text-[10px] uppercase tracking-widest text-gray-400">Streak</p>
                <p className="text-lg font-bold">🔥 {result.stats.streak}</p>
              </div>
              <div className="rounded-xl bg-white/5 py-2">
                <p className="text-[10px] uppercase tracking-widest text-gray-400">Solved</p>
                <p className="text-lg font-bold">{result.stats.solvedDays}</p>
              </div>
            </div>
          )}
          {result && !result.improved && (
            <p className="text-center text-xs text-gray-400">
              Your earlier best ({result.mine.moves} taps, {formatTime(result.mine.seconds)}) still stands.
            </p>
          )}

          <div className="flex flex-wrap gap-2 justify-center">
            {info.username && info.mine && !shared && (
              <button
                type="button"
                onClick={() => setConfirmShare(true)}
                className="rounded-full bg-[#ff4500] hover:bg-[#e03d00] px-4 h-10 font-bold cursor-pointer"
              >
                💬 Brag in the comments
              </button>
            )}
            {shared && (
              <span className="rounded-full bg-white/5 px-4 h-10 flex items-center text-sm text-gray-300">
                ✓ Shared in comments
              </span>
            )}
            <button
              type="button"
              onClick={() => void showShareSheet({ text: shareText }).catch(() => undefined)}
              className="rounded-full bg-white/10 hover:bg-white/20 px-4 h-10 cursor-pointer"
            >
              Share link
            </button>
            <button
              type="button"
              onClick={restart}
              className="rounded-full bg-white/10 hover:bg-white/20 px-4 h-10 cursor-pointer"
            >
              Play again
            </button>
          </div>

          <Leaderboard rows={info.leaderboard} me={info.username} solvers={info.solvers} />
        </section>
      )}

      {!solved && showBoard && (
        <section className="w-full max-w-md rounded-2xl bg-[#1a282d] p-4">
          <Leaderboard rows={info.leaderboard} me={info.username} solvers={info.solvers} />
          {info.stats && (
            <p className="mt-3 text-xs text-gray-400">
              Your streak: 🔥 {info.stats.streak} (best {info.stats.bestStreak}) ·{' '}
              {info.stats.solvedDays} grids solved
            </p>
          )}
        </section>
      )}

      {confirmShare && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#1a282d] p-5 flex flex-col gap-3 shadow-2xl">
            <h2 className="text-lg font-extrabold">Post this comment as u/{info.username}?</h2>
            <p className="rounded-lg bg-black/30 p-3 text-sm text-gray-200">{shareText}</p>
            <p className="text-xs text-gray-400">
              It appears under this post from your account. Totally optional.
            </p>
            <div className="flex gap-2 justify-end">
              <button
                type="button"
                onClick={() => setConfirmShare(false)}
                className="rounded-full bg-white/10 hover:bg-white/20 px-4 h-10 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={sharing}
                onClick={(e) => void postComment(e)}
                className="rounded-full bg-[#ff4500] hover:bg-[#e03d00] disabled:opacity-50 px-4 h-10 font-bold cursor-pointer"
              >
                {sharing ? 'Posting…' : 'Post comment'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
