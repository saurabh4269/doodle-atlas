import './index.css';

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import type { ClaimResponse, InitResponse, Reveal, SubmitResponse } from '../shared/api';
import { accentVars, stampDay } from '../shared/day';
import { simplifyRing, unpack, type Shape } from '../shared/geo';
import { api, readChallenge, shareChallenge, storage } from './lib';
import { Sheet, type RevealData } from './Sheet';
import { answerOnDrawing } from './render';
import { haptic, isMuted, onMuteChange, setMuted } from './senses';
import * as sfx from './sfx';
import { Arrow, AtlasPanel, CommentSheet, CrowdPanel, GalleryPanel } from './Panels';
import { ResultView } from './Result';
import { Mascot } from './cards';

type Overlay = null | 'crowd' | 'gallery' | 'atlas' | 'comment' | 'confirm';
type Phase = 'loading' | 'error' | 'draw' | 'sending' | 'reveal';

const useSheetSize = () => {
  const calc = () => {
    // clientWidth, not innerWidth: desktop Safari's scrollbar would make the column 15 px too wide.
    const w = Math.min(document.documentElement.clientWidth - 40, 560); // 20 px page margins
    const h = window.innerHeight - 200; // room for header, one line + controls
    return Math.max(260, Math.floor(Math.min(w, Math.max(h, 300))));
  };
  const [px, setPx] = useState(calc);
  useEffect(() => {
    const on = () => setPx(calc());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return px;
};

const pct = (n: number) => `${Math.round(n)}%`;


/**
 * Per-point steps (ms) for a simplified ring, from the times of the captured points: each kept point
 * takes the time at the same share of the stroke's length, so the replay follows the real pencil speed.
 */
const stepsOnto = (orig: number[], times: number[], ring: number[]): number[] => {
  const cum = (r: number[]) => {
    const c = [0];
    for (let i = 2; i < r.length; i += 2) c.push(c[c.length - 1]! + Math.hypot(r[i]! - r[i - 2]!, r[i + 1]! - r[i - 1]!));
    return c;
  };
  const co = cum(orig), cr = cum(ring);
  const lo = co[co.length - 1] || 1, lr = cr[cr.length - 1] || 1;
  const out: number[] = [];
  let k = 0, prev = times[0]!;
  for (let j = 0; j < cr.length; j++) {
    const target = (cr[j]! / lr) * lo;
    while (k < co.length - 2 && co[k + 1]! < target) k++;
    const span = co[k + 1]! - co[k]!;
    const f = span > 0 ? Math.min(1, Math.max(0, (target - co[k]!) / span)) : 0;
    const t = times[k]! + (times[Math.min(k + 1, times.length - 1)]! - times[k]!) * f;
    if (j > 0) out.push(Math.max(0, Math.round(t - prev)));
    prev = t;
  }
  return out;
};

const App = () => {
  const px = useSheetSize();
  const [init, setInit] = useState<InitResponse | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [error, setError] = useState<string | null>(null);
  const [strokes, setStrokes] = useState<number[][]>([]);
  const [result, setResult] = useState<Reveal | null>(null);
  const [stage, setStage] = useState<'ink' | 'tint' | 'stamp' | null>(null);
  const [liveReveal, setLiveReveal] = useState(false);
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [autoWatch, setAutoWatch] = useState(false);
  const savedScroll = useRef(0);
  const [toast, setToast] = useState<string | null>(null);
  const [ghost, setGhost] = useState(() => storage.get('mm:drew') !== '1');
  // Sound is on after the first tap (the engine unlocks itself); the mute choice is remembered.
  const [soundOn, setSoundOn] = useState(() => !isMuted());
  useEffect(() => {
    const wake = () => { if (!isMuted()) sfx.seaWash.start(); };
    const offMute = onMuteChange((m) => { setSoundOn(!m); if (!m) wake(); });
    // the sea is the room tone: start it on the first tap, and again after unmute or coming back to the tab
    const first = () => setTimeout(wake, 0);
    window.addEventListener('pointerup', first, { once: true });
    const vis = () => { if (document.visibilityState === 'visible') setTimeout(wake, 60); };
    document.addEventListener('visibilitychange', vis);
    return () => { offMute(); window.removeEventListener('pointerup', first); document.removeEventListener('visibilitychange', vis); };
  }, []);
  const [practice, setPractice] = useState(false);
  const [commented, setCommented] = useState(false);
  const [firstScore, setFirstScore] = useState<number | null>(null);
  const [howTo, setHowTo] = useState(false);
  const [firstRes, setFirstRes] = useState<Reveal | null>(null); // the official (counted) play from this session

  const load = useCallback(() => {
    api<InitResponse>('/api/init')
      .then(async (data) => {
        // Logged in after playing logged out? Save the drawing the server is holding for us.
        const claimKey = `mm:claim:${data.day}`;
        const claim = storage.get(claimKey);
        if (claim && data.username) {
          storage.set(claimKey, '');
          if (!data.mine) {
            try {
              const res = await api<ClaimResponse>('/api/claim', { day: data.day, claim });
              if (res.mine) {
                data = { ...data, mine: res.mine, me: res.mine.me };
                if (res.claimed) setToast(`Saved. Your ${data.name} is on Reddit's map now.`);
              }
            } catch {
              // The held drawing expired or was already used; just carry on.
            }
          }
        }
        setInit(data);
        setCommented(data.commented);
        if (data.mine) {
          setResult(data.mine);
          setPhase('reveal');
          if (storage.get('mm:intent') === 'watch') {
            storage.set('mm:intent', '');
            setAutoWatch(true);
            setOverlay('crowd');
          }
        } else {
          const saved = storage.get(`mm:strokes:${data.day}`);
          if (saved) {
            try {
              setStrokes(JSON.parse(saved) as number[][]);
            } catch {
              // ignore a corrupt draft
            }
          }
          setPhase('draw');
        }
      })
      .catch((e: Error) => {
        setError(e.message);
        setPhase('error');
      });
  }, []);

  useEffect(load, [load]);
  const retry = () => {
    setPhase('loading');
    load();
  };

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2600);
    return () => clearTimeout(t);
  }, [toast]);

  const nb: Shape[] = useMemo(() => (init?.neighbours ?? []).map((n) => unpack(n.p)), [init]);
  const nbNames = useMemo(() => (init?.neighbours ?? []).map((n) => n.n), [init]);
  // Opened from a friend's "Challenge a friend" link?
  const challenge = useMemo(() => {
    const c = init ? readChallenge(init.day) : null;
    // Your own challenge link is not a challenge.
    return c && c.from && c.from.toLowerCase() === init?.username?.toLowerCase() ? null : c;
  }, [init]);

  const reveal: RevealData | null = useMemo(() => {
    if (!result || !init) return null;
    const drawing = unpack(result.drawing);
    return { drawing, answer: answerOnDrawing(init.mode, unpack(result.answer), drawing) };
  }, [result, init]);

  // Replay timing, aligned with `strokes`: performance.now() of every captured point. Not persisted,
  // so a reloaded drawing simply has no timing (it then replays at a uniform pace).
  const times = useRef<(number[] | null)[]>([]);
  const changeStrokes = (next: number[][], time?: number[]) => {
    times.current = next.length > strokes.length && time ? [...times.current.slice(0, strokes.length), time] : times.current.slice(0, next.length);
    while (times.current.length < next.length) times.current.unshift(null);
    setStrokes(next);
    if (init) storage.set(`mm:strokes:${init.day}`, JSON.stringify(next));
  };

  // The first drawing of the day counts, so ask once before spending it (logged-in, not practice).
  const askSubmit = () => {
    if (!init || !strokes.length) return;
    if (init.username && !init.mine && !practice && firstScore === null) setOverlay('confirm');
    else submit();
  };

  const submit = () => {
    setOverlay(null);
    if (!init || !strokes.length) return;
    haptic(10);
    setPhase('sending');
    const drawing = strokes.map((r) => {
      const pts: [number, number][] = [];
      for (let i = 0; i < r.length; i += 2) pts.push([r[i]!, r[i + 1]!]);
      return simplifyRing(pts);
    });
    const t = times.current;
    const first = t[0]?.[0];
    const timing =
      first !== undefined && t.length === drawing.length && t.every((x, k) => x && x.length === strokes[k]!.length / 2)
        ? t.map((x, k) => [Math.round(x![0]! - first), Math.max(1, Math.round(x![x!.length - 1]! - x![0]!)), ...stepsOnto(strokes[k]!, x!, drawing[k]!)])
        : undefined;
    const send = () => api<SubmitResponse>('/api/submit', { day: init.day, drawing, ...(timing ? { timing } : {}) });
    send()
      .catch(() => send())
      .then((res) => {
        storage.set(`mm:strokes:${init.day}`, '');
        // Keep only the first logged-out drawing of the day: that is the one logging in saves.
        if (res.claim && !storage.get(`mm:claim:${init.day}`)) storage.set(`mm:claim:${init.day}`, res.claim);
        setStage('ink'); // the sheet plays the cut-paper lift, then moves to 'stamp'
        sfx.paperLift();
        setResult(res);
        setLiveReveal(true);
        setPhase('reveal');
        if (res.counted) {
          setPractice(false);
          setFirstScore(res.score);
          setFirstRes(res);
        }
      })
      .catch((e: Error) => {
        setToast(e.message || 'The post office lost your map. Try again.');
        setPhase('draw');
      });
  };

  const onStage = useCallback((s: 'ink' | 'tint' | 'stamp') => {
    setStage(s);
    if (s === 'stamp') {
      sfx.landTap();
      haptic(12);
      window.scrollTo({ top: 0 });
    }
  }, []);

  const open = (o: Overlay) => {
    // Remember where the player was on the result card so closing a panel lands back there.
    if (overlay === null) savedScroll.current = window.scrollY;
    setOverlay(o);
    if (o === null) requestAnimationFrame(() => window.scrollTo({ top: savedScroll.current }));
    else window.scrollTo({ top: 0 });
  };

  const practiceAgain = () => {
    setHowTo(false);
    setPractice(true);
    setResult(null);
    setStage(null);
    setStrokes([]);
    setPhase('draw');
    // Instant, after the draw screen has rendered: a smooth scroll gets cut short by the re-layout.
    requestAnimationFrame(() => window.scrollTo({ top: 0 }));
  };

  if (phase === 'loading' || !init) {
    return (
      <main className="page center">
        {phase === 'error' ? (
          <div className="stack">
            <p className="display-md">The map got soggy.</p>
            <p className="muted">{error}</p>
            <button className="btn primary" onClick={retry}>
              <span>Try again</span>
            </button>
          </div>
        ) : (
          <div className="unfold">
            <div className="unfold-sheet" />
            <p className="muted">Unfolding today’s map…</p>
          </div>
        )}
      </main>
    );
  }

  const showResult = phase === 'reveal' && result && (stage === 'stamp' || stage === null);
  const firstTime = ghost && phase === 'draw' && strokes.length === 0;
  // The how-to row keeps its height for the whole drawing, so the buttons never jump mid-draw.
  const showHowTo = firstTime || (howTo && (phase === 'draw' || phase === 'sending'));
  const officialScore = init.mine?.score ?? firstScore;
  const animateResult = liveReveal;
  const share = () => {
    const score = officialScore ?? result?.score;
    if (score === undefined || score === null) return;
    void shareChallenge({ day: init.day, number: init.number, name: init.name, score, username: init.username }, setToast);
  };

  // Full-screen panels replace the page (one scroll container, no stacked scroll).
  const toastEl = toast && (
    <div className="toast" role="status">
      {toast}
    </div>
  );
  if (overlay === 'crowd' && result) {
    return (
      <>
        <CrowdPanel init={init} px={px} official={officialScore} autoplay={autoWatch} onClose={() => open(null)} onGallery={() => open('gallery')} onShare={share} />
        {toastEl}
      </>
    );
  }
  if (overlay === 'gallery') {
    return (
      <>
        <GalleryPanel init={init} onClose={() => open('crowd')} onToast={setToast} onShare={share} />
        {toastEl}
      </>
    );
  }
  if (overlay === 'atlas') return <AtlasPanel init={init} px={px} onClose={() => open(null)} />;

  return (
    <main className="page" style={accentVars(init.day) as CSSProperties}>
      <header className="masthead">
        <span className="brand">Doodle Atlas</span>
        <span className="date">
          <span className="plate-tag">No. {init.number}</span>
          {stampDay(init.day)}
          {!init.isToday && ' · archive'}
        </span>
        <button
          className="icon-btn"
          aria-label={soundOn ? 'Mute sound' : 'Turn sound on'}
          aria-pressed={!soundOn}
          onClick={() => setMuted(soundOn)}
        >
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2 6h3l4-3v10l-4-3H2z" fill="currentColor" />
            {soundOn ? (
              <path d="M11 5.5c1 .8 1 4.2 0 5M12.8 3.8c2 1.8 2 6.6 0 8.4" stroke="currentColor" fill="none" strokeWidth="1.2" strokeLinecap="round" />
            ) : (
              <path d="M11 6l4 4M15 6l-4 4" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" />
            )}
          </svg>
        </button>
      </header>

      {showResult && result && reveal ? (
        <ResultView
          init={init}
          result={result}
          reveal={reveal}
          width={px}
          animate={animateResult}
          practice={practice && !result.counted}
          officialScore={officialScore}
          official={init.mine ?? firstRes}
          commented={commented}
          challenge={challenge}
          onCrowd={() => open('crowd')}
          onAtlas={() => open('atlas')}
          onComment={() => setOverlay('comment')}
          onPractice={practiceAgain}
          onShare={share}
        />
      ) : (
        <>
          <section className="title-block">
            <h1 className="display-line">
              {practice && <span className="practice-tag">Practice</span>}
              {init.mode === 'fill' ? `Draw ${init.name} in the gap.` : `Draw ${init.name} from memory.`}
            </h1>
          </section>

          {challenge && (
            <p className="challenge" role="note">
              <b>{challenge.from ? `u/${challenge.from}` : 'A friend'}</b> matched <b>{pct(challenge.score)}</b>. Beat it.
            </p>
          )}

          <div className="sheet-wrap" style={{ width: px }}>
            <Sheet
              px={px}
              nb={nb}
              nbNames={nbNames}
              strokes={phase === 'reveal' ? [] : strokes}
              onStrokes={changeStrokes}
              locked={phase !== 'draw'}
              ghost={firstTime}
              onFirstTouch={() => {
                if (ghost) {
                  setHowTo(true);
                  setGhost(false);
                  storage.set('mm:drew', '1');
                }
              }}
              onTooSmall={() => setToast('Bigger! Draw the whole outline in one go.')}
              reveal={phase === 'reveal' ? reveal : null}
              instant={stage === 'stamp'}
              onRevealStage={onStage}
            />
            {phase === 'draw' && strokes.length === 0 && init.mode === 'fill' && <div className="gap-pulse" aria-hidden="true" />}
            {phase === 'sending' && <div className="sending">Checking your outline…</div>}
          </div>

          {(phase === 'draw' || phase === 'sending') && (
            <>
              <p className={`hint${showHowTo ? ' how-to' : ''}`}>
                {showHowTo && <Mascot size={56} hidden={!firstTime} />}
                One stroke for the mainland, one per island.
                {strokes.length > 1 && <span className="muted"> {strokes.length}/8</span>}
              </p>
              <div className="controls">
                <button className="btn outline" disabled={!strokes.length || phase !== 'draw'} onClick={() => changeStrokes(strokes.slice(0, -1))}>
                  Undo
                </button>
                <button className="btn outline" disabled={!strokes.length || phase !== 'draw'} onClick={() => changeStrokes([])}>
                  Clear
                </button>
                <button className="btn primary grow" disabled={!strokes.length || phase !== 'draw'} onClick={askSubmit}>
                  <span>{phase === 'sending' ? 'Checking…' : practice ? 'Check practice' : 'Submit drawing'}</span>
                  <Arrow />
                </button>
              </div>
            </>
          )}

        </>
      )}

      <footer className="colophon">
        Outlines: Natural Earth (public domain). Projection: Web Mercator. Score = overlap (IoU).
      </footer>

      {toastEl}

      {overlay === 'confirm' && (
        <div className="modal-back" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
          <div className="modal">
            <h3 className="display-sm" id="confirm-title">{init.isToday ? 'Count this drawing for today?' : `Count this drawing for Plate No. ${init.number}?`}</h3>
            {!init.isToday && <p className="small"><b>Archive plate:</b> it earns a card, not a streak day.</p>}
            <p className="small">Your first drawing is the one on Reddit’s map. You can practise as much as you like afterwards.</p>
            <div className="btn-row">
              <button className="btn outline" onClick={() => setOverlay(null)}>
                Keep drawing
              </button>
              <button className="btn primary grow" onClick={submit}>
                <span>Count drawing</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {overlay === 'comment' && (
        <CommentSheet
          init={init}
          onClose={() => setOverlay(null)}
          onDone={() => {
            setCommented(true);
            setOverlay(null);
            setToast('Posted. Thanks for adding to the thread!');
          }}
          onToast={setToast}
        />
      )}
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
