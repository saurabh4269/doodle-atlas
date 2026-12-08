import { showLoginPrompt } from '@devvit/web/client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CrowdResponse, InitResponse, Reveal } from '../shared/api';
import { addDays, kindLabel, MODE_LABEL, puzzleFor } from '../shared/day';
import { bounds, unpack, type Shape } from '../shared/geo';
import type { Challenge } from './lib';
import { api } from './lib';
import { Arrow, crowdCaption, THIN_CROWD } from './Panels';
import { C, comparable, composite, fitRect, fitView, overlap, pathData, setupCanvas, type View } from './render';
import type { RevealData } from './Sheet';

const pct = (n: number) => `${Math.round(n)}%`;

/**
 * "Your Italy": the player's dashed line over the real solid outline, overlap in green, misses
 * hatched. Motion (from the build sheet): ink the true path over 480 ms, fill overlap and hatch over
 * 160 ms from 340 ms. Reduced motion paints the final frame at once (global CSS rule).
 */
const YourOverlay = ({ reveal, size, animate }: { reveal: RevealData; size: number; animate: boolean }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const v: View = useMemo(() => fitView(bounds(reveal.answer, reveal.drawing), size, 0.07), [reveal, size]);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = setupCanvas(cv, size);
    overlap(ctx, reveal.drawing, reveal.answer, v, size, 1);
  }, [reveal, size, v]);
  const vb = `${-v.ox / v.k} ${-v.oy / v.k} ${size / v.k} ${size / v.k}`;
  const dash = `${7 / v.k} ${5 / v.k}`;
  return (
    <div className={`overlay ${animate ? 'animate' : ''}`} style={{ width: size, height: size }} role="img" aria-label="Your drawing over the real outline">
      <canvas ref={ref} className="ov-fill" />
      <svg className="ov-lines" viewBox={vb} width={size} height={size} aria-hidden="true">
        <path className="ov-real" d={pathData(reveal.answer)} pathLength={1} strokeWidth={1.8 / v.k} />
        <path className="ov-yours" d={pathData(reveal.drawing)} strokeDasharray={dash} strokeWidth={2.2 / v.k} />
      </svg>
    </div>
  );
};

/** "Reddit's Italy": the real crowd density print, with honest small-sample copy. */
const CrowdPrint = ({ init, width, saved, onShare }: { init: InitResponse; width: number; saved: boolean; onShare?: (() => void) | undefined }) => {
  const [data, setData] = useState<CrowdResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    api<CrowdResponse>('/api/crowd?revealed=1').then(setData).catch((e: Error) => setErr(e.message));
  }, [tries]);

  const prepared = useMemo(() => {
    if (!data) return null;
    const cmp = comparable(init.mode, unpack(data.answer), data.drawings.map(unpack));
    const [x0, y0, x1, y1] = bounds(cmp.answer);
    const aspect = (x1 - x0) / Math.max(1, y1 - y0);
    const h = Math.round(Math.min(width * 0.75, 380, Math.max(width * 0.39, (width * 0.5) / Math.max(0.4, aspect))));
    return { ...cmp, h };
  }, [data, init.mode, width]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !prepared) return;
    const ctx = setupCanvas(cv, width, prepared.h);
    ctx.fillStyle = C.water;
    ctx.fillRect(0, 0, width, prepared.h);
    const v = fitRect(bounds(prepared.answer), width, prepared.h, 0.1);
    composite(ctx, prepared.drawings, v, width, { h: prepared.h });
  }, [prepared, width]);

  if (err)
    return (
      <div className="crowd-empty" style={{ width }}>
        <p>Couldn’t load the crowd map.</p>
        <button
          className="btn outline"
          onClick={() => {
            setErr(null);
            setTries((t) => t + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  if (!data || !prepared)
    return (
      <div className="crowd-empty loading" style={{ width }}>
        <p>Gathering today’s drawings…</p>
      </div>
    );
  return (
    <>
      <p className="lede">{crowdCaption(data.players, data.sampled, saved)}</p>
      {data.drawings.length > 0 ? (
        <canvas ref={ref} className="crowd-print" role="img" aria-label={`Density map of ${data.sampled} drawings of ${init.name}`} />
      ) : (
        <div className="crowd-empty" style={{ width, height: Math.round(width * 0.39) }}>
          <p>No drawings yet. Be the first mapmaker.</p>
        </div>
      )}
      {data.drawings.length >= 2 && <p className="small muted">Ink line = at least half the drawings</p>}
      {onShare && data.players < THIN_CROWD && (
        <button className="link thin-ask" onClick={onShare}>
          Challenge a friend to add a layer
        </button>
      )}
    </>
  );
};

/** A teaser for the next plate: the kind of place and the mode, never the name. */
const Tomorrow = ({ day }: { day: string }) => {
  const next = puzzleFor(addDays(day, 1));
  return (
    <p className="tomorrow">
      <span className="eyebrow">Tomorrow · No. {next.number}</span>
      <span>
        {kindLabel(next.shape).replace(/^a /, 'A ')}. {MODE_LABEL[next.mode].title}.
      </span>
    </p>
  );
};

type ResultProps = {
  init: InitResponse;
  result: Reveal;
  reveal: RevealData;
  width: number;
  animate: boolean;
  practice: boolean;
  officialScore: number | null;
  commented: boolean;
  challenge: Challenge | null;
  onCrowd: () => void;
  onAtlas: () => void;
  onComment: () => void;
  onPractice: () => void;
  onShare: () => void;
};

export const ResultView = (p: ResultProps) => {
  const { init, result, practice, officialScore, challenge } = p;
  const me = result.me;
  const ovSize = Math.max(132, Math.min(190, Math.round(p.width * 0.45)));
  const mine = Math.round(officialScore ?? result.score); // compare what the player sees
  const who = challenge?.from ? `u/${challenge.from}` : 'your friend';
  return (
    <>
      <section className="result-your" aria-label={`Your ${init.name}`}>
        <h1 className="display">Your {init.name}</h1>
        <div className="your-row">
          <YourOverlay reveal={p.reveal} size={ovSize} animate={p.animate} />
          <div className={`score-col ${p.animate ? 'animate' : ''}`} aria-live="polite">
            <p className="score">{pct(result.score)}</p>
            <p className="eyebrow">{practice ? 'Practice · outline overlap' : 'Outline overlap'}</p>
            <p className="verdict">{result.verdict}</p>
          </div>
        </div>
        <div className="key" aria-hidden="true">
          <span><i className="k-yours" />Yours</span>
          <span><i className="k-real" />Real</span>
          <span><i className="k-miss" />Missed</span>
        </div>

        {/* The next move sits right under the score, above the fold at 390 px. */}
        <div className="act-row">
          {!practice && (
            <button className="btn outline" onClick={p.onShare}>
              Challenge a friend
            </button>
          )}
          {result.saved && !practice && (
            <button className="btn outline" onClick={p.onComment} disabled={p.commented}>
              {p.commented ? 'Commented' : 'Comment score'}
            </button>
          )}
          {practice ? (
            <button className="btn outline" onClick={p.onPractice}>
              Practice again
            </button>
          ) : (
            <button className="btn outline icon-only" onClick={p.onPractice} aria-label="Practice again" title="Practice again">
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true">
                <path d="M15.5 6.5A6.5 6.5 0 1 0 16.5 12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
                <path d="M16.5 2.5v4.5H12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" />
              </svg>
            </button>
          )}
        </div>

        <div className="progress">
          {practice ? (
            <p>Practice drawing. Your first try{officialScore !== null ? ` (${pct(officialScore)})` : ''} is the one that counts.</p>
          ) : !result.saved ? (
            <p>
              <button className="link" onClick={() => showLoginPrompt()}>
                Sign in to save to your atlas
              </button>
              . Your first drawing today is kept, so you’ll see where you rank.
            </p>
          ) : result.players <= 1 ? (
            <p>You’re the first mapmaker today.</p>
          ) : (
            <p>
              Better than <b>{result.percentile ?? 0}%</b> of {result.players} mapmakers
              {result.avg !== null ? ` · Reddit’s average ${pct(result.avg)}` : ''}.
            </p>
          )}
          {challenge && !practice && (
            <p className="challenge-result">
              {mine > challenge.score
                ? `You beat ${who}’s ${pct(challenge.score)}. Send it back.`
                : mine === challenge.score
                  ? `Dead heat with ${who} at ${pct(challenge.score)}.`
                  : `${challenge.from ? `u/${challenge.from}` : 'Your friend'} still leads with ${pct(challenge.score)}.`}
            </p>
          )}
          {me && (
            <p className="stats">
              <span><b>{me.streak}</b> day streak</span>
              <span><b>{me.played}</b> places drawn</span>
              <span><b>{pct(me.avg)}</b> your average</span>
            </p>
          )}
        </div>
      </section>

      <section className="result-crowd" aria-label={`Reddit’s ${init.name}`}>
        <h2 className="display">Reddit’s {init.name}</h2>
        <CrowdPrint init={init} width={p.width} saved={result.saved} onShare={practice ? undefined : p.onShare} />
        <button className="btn primary wide" onClick={p.onCrowd}>
          <span>Explore the crowd map</span>
          <Arrow />
        </button>
        <Tomorrow day={init.day} />
        <div className="link-row">
          {result.saved ? (
            <button className="link" onClick={p.onAtlas}>
              Open your atlas
            </button>
          ) : (
            <button className="link" onClick={() => showLoginPrompt()}>
              Sign in to save to your atlas
            </button>
          )}
          <button className="link" onClick={p.onPractice}>
            Practice again
          </button>
        </div>
      </section>
    </>
  );
};

export type { Shape };
