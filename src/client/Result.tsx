import { context, navigateTo, showLoginPrompt } from '@devvit/web/client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { AtlasEntry, CrowdResponse, InitResponse, Reveal } from '../shared/api';
import { addDays, puzzleFor, todayKey, tomorrowClue } from '../shared/day';
import { bounds, unpack, unpackTiming, type Shape } from '../shared/geo';
import type { Challenge } from './lib';
import { api } from './lib';
import { Arrow, THIN_CROWD } from './Panels';
import { CountryCard } from './cards';
import * as sfx from './sfx';
import { REPLAY_ON, TARGET, buildTracks, playReplay, replayNote, type ReplayHandle } from './replay';
import { C, comparable, composite, fitRect, fitView, neighbours as drawNeighbours, overlap, pathData, setupCanvas, tracePath, type View } from './render';
import type { RevealData } from './Sheet';

const pct = (n: number) => `${Math.round(n)}%`;

/**
 * "Your Italy": the player's dashed line over the real solid outline, overlap in green, misses
 * hatched, extra tinted. Motion: ink the true path over 480 ms, fills fade in from 340 ms.
 * Reduced motion paints the final frame at once (global CSS rule).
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

const Key = () => (
  <div className="key" aria-hidden="true">
    <span><i className="k-yours" />Your pencil</span>
    <span><i className="k-real" />Real coast</span>
    <span><i className="k-miss" />Missed</span>
    <span><i className="k-extra" />Added</span>
  </div>
);

/** "Reddit's Italy": every real drawing as a translucent acetate layer; darker = more people drew there. */
const CrowdPrint = ({ init, width }: { init: InitResponse; width: number }) => {
  const [data, setData] = useState<CrowdResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(false);
  const handle = useRef<ReplayHandle | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => () => handle.current?.stop(), []);

  useEffect(() => {
    api<CrowdResponse>('/api/crowd?revealed=1').then(setData).catch((e: Error) => setErr(e.message));
  }, [tries]);

  const prepared = useMemo(() => {
    if (!data) return null;
    const cmp = comparable(init.mode, unpack(data.answer), data.drawings.map(unpack));
    const timings = data.drawings.map(unpackTiming);
    const [x0, y0, x1, y1] = bounds(cmp.answer);
    const aspect = (x1 - x0) / Math.max(1, y1 - y0);
    const room = (typeof window === 'undefined' ? 900 : window.innerHeight) - 360; // keep 'Your move' above the fold
    const h = Math.round(Math.max(220, Math.min(width * 1.05, 460, room, Math.max(width * 0.6, width / Math.max(0.4, aspect)))));
    const tracks = buildTracks(cmp.drawings, timings);
    const sped = Math.max(0, ...tracks.map((t) => t.end)) > TARGET;
    // fill mode: the real neighbours, so even one layer sits on a recognisable coast
    const nb = init.mode === 'fill' ? init.neighbours.map((x) => unpack(x.p)) : [];
    return { ...cmp, h, timings, tracks, sped, nb };
  }, [data, init.mode, init.neighbours, width]);

  /** Sea, then the neighbouring land and the real coast, faint, underneath the crowd's layers. */
  const paintRef = (ctx: CanvasRenderingContext2D, v: View) => {
    if (!prepared) return;
    ctx.fillStyle = C.water;
    ctx.fillRect(0, 0, width, prepared.h);
    ctx.save();
    ctx.globalAlpha = 0.7;
    if (prepared.nb.length) drawNeighbours(ctx, prepared.nb, v);
    ctx.globalAlpha = 0.45;
    tracePath(ctx, prepared.answer, v);
    ctx.fillStyle = C.paper;
    ctx.fill('evenodd');
    ctx.globalAlpha = 0.55;
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = C.ink;
    ctx.stroke();
    ctx.restore();
  };

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !prepared || playing) return;
    const ctx = setupCanvas(cv, width, prepared.h);
    const v = fitRect(bounds(prepared.answer), width, prepared.h, 0.1);
    paintRef(ctx, v);
    composite(ctx, prepared.drawings, v, width, { h: prepared.h, acetate: true });
  }, [prepared, width, playing]);

  const watch = () => {
    const cv = ref.current;
    if (!cv || !prepared) return;
    handle.current?.stop();
    const ctx = setupCanvas(cv, width, prepared.h);
    const v = fitRect(bounds(prepared.answer), width, prepared.h, 0.1);
    const base = () => paintRef(ctx, v);
    setPlaying(true);
    handle.current = playReplay(ctx, prepared.tracks, v, base, () => {
      handle.current = null;
      setPlaying(false);
      setPlayed(true);
    });
  };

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
  if (!data || !prepared) return <div className="crowd-empty loading skeleton" style={{ width, height: Math.round(width * 0.8) }} aria-label="Loading Reddit’s drawings" />;
  const n = data.players;
  return (
    <>
      {data.drawings.length > 0 ? (
        <div className="print-wrap bleed">
          <canvas ref={ref} className="crowd-print" role="img" aria-label={`${data.sampled} drawings of ${init.name} stacked`} />
        </div>
      ) : null}
      {data.drawings.length > 0 && REPLAY_ON ? (
        <button className="watch-btn" onClick={playing ? () => handle.current?.stop() : watch} aria-pressed={playing}>
          {playing ? '■ Stop' : played ? '↻ Watch again' : '▶ Watch Reddit draw'}
        </button>
      ) : null}
      {data.drawings.length > 0 ? null : (
        <div className="crowd-empty" style={{ width, height: Math.round(width * 0.6) }}>
          <p>No drawings yet. Be the first layer.</p>
        </div>
      )}
      {REPLAY_ON && (playing || played) && prepared && <p className="small muted replay-note">{replayNote(prepared.drawings.length, prepared.timings.filter(Boolean).length, prepared.sped)}</p>}
      <p className="count-line">
        {n === 0
          ? 'Nobody has drawn it yet.'
          : n < 3
            ? `${n === 1 ? 'Your drawing is the first layer' : 'Only 2 drawings so far'} — the map sharpens as Reddit draws. Dashed line: the real coast.`
            : n < THIN_CROWD
              ? `${n} drawings so far. Every new one adds a layer.`
              : `${n} drawings${data.sampled < n ? ` (${data.sampled} shown)` : ''}. Darker ink means more people drew here.`}
      </p>
    </>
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
  /** The official (counted) play, when known: the hub always leads with it, even after practice. */
  official: Reveal | null;
  commented: boolean;
  challenge: Challenge | null;
  onCrowd: () => void;
  onAtlas: () => void;
  onComment: () => void;
  onPractice: () => void;
  onShare: () => void;
};

/** Story position per result, kept across panel visits for this session. */
const storyAt = new Map<string, number>();
const heard = new Set<string>();
const STEPS = 4; // your map, Reddit's map, your move, tomorrow; then the hub

export const ResultView = (p: ResultProps) => {
  const { init, result, practice, officialScore, challenge } = p;
  // A fresh reveal plays the story; returning players land on the summary.
  // Opening a panel (atlas, crowd) unmounts this view; come back to the same card, not the start.
  const key = `${init.day}:${practice ? "p" : "o"}:${result.drawing}`; // a new practice drawing starts a new story
  const [step, setStep] = useState(() => storyAt.get(key) ?? (p.animate ? 0 : STEPS));
  const go = (s: number) => {
    storyAt.set(key, s);
    setStep(s);
    window.scrollTo({ top: 0 });
  };
  const mine = Math.round(officialScore ?? result.score); // compare what the player sees
  // Sound beats, once per story: the score sweep as the number lands, the paper lift as the card pops.
  useEffect(() => {
    const beat = `${key}:${step}`;
    if (heard.has(beat)) return;
    if (step === 0 && p.animate) {
      heard.add(beat);
      const t = setTimeout(() => sfx.scoreSweep(result.score), 480);
      return () => clearTimeout(t);
    }
    // the card pops (on card 4, or on the summary if the story was skipped or already seen)
    const popped = heard.has(`${key}:3`) || heard.has(`${key}:hub`);
    if (step === 3 || (step >= STEPS && !practice && !popped)) {
      heard.add(step === 3 ? beat : `${key}:hub`);
      sfx.paperLift();
      const t = setTimeout(sfx.landTap, 450);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [key, step, p.animate, result.score, practice]);
  const who = challenge?.from ? `u/${challenge.from}` : 'your friend';
  // The map gives way to the frame height so the next step never falls below the fold (Reddit's expanded view can be ~700px tall).
  const big = Math.max(190, Math.min(p.width, 340, (typeof window === 'undefined' ? 900 : window.innerHeight) - 480));
  const next = puzzleFor(addDays(init.day, 1));
  // On an archive plate, "tomorrow" is already out: point at today's live post instead.
  const live = init.isToday ? null : puzzleFor(todayKey());
  const openLive = () => (init.todayPost ? navigateTo(`https://www.reddit.com/comments/${init.todayPost.replace(/^t3_/, '')}/`) : navigateTo(`https://www.reddit.com/r/${context?.subredditName ?? 'DoodleAtlas'}/`));

  const skip = step < STEPS && (
    <div className="story-top">
      <span className="dots" aria-label={`Step ${step + 1} of ${practice ? 1 : STEPS}`}>
        {Array.from({ length: practice ? 1 : STEPS }, (_, i) => (
          <i key={i} className={i === step ? 'on' : ''} />
        ))}
      </span>
      <button className="link small" onClick={() => go(STEPS)}>
        Skip to summary
      </button>
    </div>
  );

  // 1. The lift-off reveal, big number, one-line verdict.
  const gain = practice && officialScore !== null ? Math.round(result.score) - Math.round(officialScore) : 0;
  if (step === 0)
    return (
      <section className="story" aria-label={`Your ${init.name}`}>
        {skip}
        <p className="eyebrow">{practice ? `Practice · official ${officialScore !== null ? pct(officialScore) : 'saved'}` : 'Your drawing'}</p>
        <h1 className="display">Your {init.name}</h1>
        <div className="story-stage">
          <YourOverlay reveal={p.reveal} size={big} animate={p.animate} />
        </div>
        <div className={`story-score ${p.animate ? 'animate' : ''}`} aria-live="polite">
          <div className="score-line">
            <p className="score">{pct(result.score)}</p>
            {practice && gain > 0 && <span className="gain-stamp">+{gain} on your official</span>}
          </div>
          <p className="verdict">{result.verdict}</p>
        </div>
        <Key />
        {challenge && !practice && (
          <p className="challenge-result">
            {mine > challenge.score
              ? `You beat ${who}’s ${pct(challenge.score)}.`
              : mine === challenge.score
                ? `Dead heat with ${who} at ${pct(challenge.score)}.`
                : `${challenge.from ? `u/${challenge.from}` : 'Your friend'} still leads with ${pct(challenge.score)}.`}
          </p>
        )}
        <div className="story-next">
          {practice ? (
            <>
              <button className="btn outline" onClick={p.onPractice}>
                Practice again
              </button>
              <button className="btn primary grow" onClick={() => go(STEPS)}>
                <span>Done</span>
                <Arrow />
              </button>
            </>
          ) : (
            <button className="btn primary wide" onClick={() => go(1)}>
              <span>See Reddit’s {init.name}</span>
              <Arrow />
            </button>
          )}
        </div>
      </section>
    );

  // 2. Reddit's map, full-bleed, with the honest count.
  if (step === 1)
    return (
      <section className="story" aria-label={`Reddit’s ${init.name}`}>
        {skip}
        <p className="eyebrow">Everyone’s drawings, stacked</p>
        <h1 className="display">Reddit’s {init.name}</h1>
        <CrowdPrint init={init} width={p.width + 40} />
        <div className="story-next">
          <button className="btn primary wide" onClick={() => go(2)}>
            <span>Your move</span>
            <Arrow />
          </button>
        </div>
      </section>
    );

  // 3. The community action: the only two calls to action.
  if (step === 2)
    return (
      <section className="story" aria-label="Your move">
        {skip}
        <p className="eyebrow">Your move</p>
        <h1 className="display">Add a layer.</h1>
        <p className="lede">Send your {pct(mine)} to a friend, or post it in the thread.</p>
        <div className="story-actions">
          <button className="btn primary wide" onClick={p.onShare}>
            <span>Challenge a friend</span>
            <Arrow />
          </button>
          {result.saved ? (
            <button className="btn outline wide" onClick={p.onComment} disabled={p.commented}>
              {p.commented ? 'Commented' : 'Comment my score'}
            </button>
          ) : (
            <button className="btn outline wide" onClick={() => showLoginPrompt()}>
              Sign in to save your drawing
            </button>
          )}
        </div>
        <div className="story-next">
          <button className="link" onClick={() => go(3)}>
            Next: tomorrow’s plate →
          </button>
        </div>
      </section>
    );

  // 4. The plate drops into your atlas; tomorrow is teased, not named.
  if (step === 3) {
    const plate: AtlasEntry = {
      day: init.day,
      id: init.id,
      name: init.name,
      score: officialScore ?? result.score,
      drawing: result.drawing,
      answer: result.answer,
      mode: init.mode,
    };
    return (
      <section className="story" aria-label="Tomorrow">
        {skip}
        <p className="eyebrow">{result.saved ? `Card No. ${init.number} is in your atlas` : 'Sign in and this card is yours'}</p>
        <div className="plate-table">
          <div className="plate-drop">
            <CountryCard e={plate} w={Math.min(220, Math.round(p.width * 0.58))} lift />
          </div>
        </div>
        {live ? (
          <button className="tomorrow-card live-link" onClick={openLive}>
            <p className="eyebrow">Today’s plate is live: No. {live.number} →</p>
            <p className="clue">Draw {live.shape.name} from memory. It counts for your streak.</p>
          </button>
        ) : (
          <div className="tomorrow-card">
            <p className="eyebrow">Tomorrow · No. {next.number}</p>
            <p className="clue">{tomorrowClue(next.shape)}</p>
          </div>
        )}
        <div className="story-next">
          <button className="btn outline" onClick={p.onPractice}>
            Practice
          </button>
          <button className="btn primary grow" onClick={() => go(STEPS)}>
            <span>Done</span>
            <Arrow />
          </button>
        </div>
      </section>
    );
  }

  // Summary hub: the official result and its card always lead; a practice run is a small secondary row.
  const me = result.me ?? p.official?.me ?? null;
  const off = practice ? p.official : result; // the counted play (null only if it predates this client)
  const saved = off ? off.saved : result.saved;
  const card: AtlasEntry = { day: init.day, id: init.id, name: init.name, score: officialScore ?? result.score, drawing: off?.drawing ?? result.drawing, answer: result.answer, mode: init.mode };
  const thumb = 92;
  const offScore = officialScore ?? result.score;
  const diff = Math.round(result.score) - Math.round(offScore);
  return (
    <section className="hub" aria-label="Summary">
      <button className="hub-hero" onClick={saved ? p.onAtlas : () => showLoginPrompt()}>
        <span className="hero-tilt">
          <CountryCard e={card} w={Math.min(300, Math.round(p.width * 0.7))} lift={!practice} />
        </span>
        <span className="hero-caption">
          {saved ? (
            <>
              <b>Card earned</b> · {init.name} No. {init.number} is in your atlas
            </>
          ) : (
            <>
              <b>Sign in</b> to keep this card in your atlas
            </>
          )}
        </span>
      </button>
      <div className="hub-score">
        {!practice && <YourOverlay reveal={p.reveal} size={thumb} animate={false} />}
        <div className="hub-score-text">
          <p className="eyebrow">Your {init.name}{practice ? ' · official' : ''}</p>
          <p className="score-md">{pct(offScore)}</p>
          {(!practice || off) && <p className="small">{practice ? off!.verdict : result.verdict}</p>}
          {!practice && (
            <button className="btn outline sm" onClick={p.onPractice}>
              Practice again
            </button>
          )}
        </div>
      </div>
      {practice && (
        <button className="practice-row" onClick={p.onPractice}>
          <YourOverlay reveal={p.reveal} size={52} animate={false} />
          <span>
            <b>Practice: {pct(result.score)}</b>
            {diff > 0 ? ` · +${diff} on your official` : diff < 0 ? ` · ${diff} on your official` : ' · same as your official'}
          </span>
          <span className="practice-again">Try again →</span>
        </button>
      )}
      {!result.saved && (
        <p className="small">
          <button className="link" onClick={() => showLoginPrompt()}>
            Sign in
          </button>{' '}
          to save today’s drawing to Reddit’s map.
        </p>
      )}
      <nav className="hub-list" aria-label="More">
        <button className="hub-row" onClick={p.onCrowd}>
          <span>
            <b>Reddit’s {init.name}</b>
            <small>Crowd map, gallery and ▶ Watch Reddit draw</small>
          </span>
          <Arrow />
        </button>
        <button className="hub-row" onClick={result.saved ? p.onAtlas : () => showLoginPrompt()}>
          <span>
            <b>Your atlas</b>
            <small>{me ? `${me.played} card${me.played === 1 ? '' : 's'} · ${me.streak}-day streak` : 'Sign in to start collecting cards'}</small>
          </span>
          <Arrow />
        </button>
        {officialScore !== null && (
          <button className="hub-row" onClick={p.onShare}>
            <span>
              <b>Challenge a friend</b>
              <small>Send your {pct(mine)}</small>
            </span>
            <Arrow />
          </button>
        )}
        {saved && officialScore !== null && !p.commented && (
          <button className="hub-row" onClick={p.onComment}>
            <span>
              <b>Comment my score</b>
              <small>Posted as you, after a preview</small>
            </span>
            <Arrow />
          </button>
        )}
      </nav>
      {me && me.played > me.streak && <p className="small muted">Streaks count days drawn on the day; archive days still earn a card.</p>}
      {live ? (
        <button className="link small" onClick={openLive}>
          Today’s plate is live: No. {live.number} {live.shape.name} →
        </button>
      ) : (
        <p className="small muted">
          Tomorrow · No. {next.number}: {tomorrowClue(next.shape)}
        </p>
      )}
    </section>
  );
};

export type { Shape };
