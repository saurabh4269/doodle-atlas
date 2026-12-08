import './index.css';

import { StrictMode, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import type { ClaimResponse, InitResponse, Reveal, SubmitResponse } from '../shared/api';
import { accentVars, MODE_LABEL, stampDay } from '../shared/day';
import { simplifyRing, unpack, type Shape } from '../shared/geo';
import { api, readChallenge, shareChallenge, storage } from './lib';
import { Sheet, type RevealData } from './Sheet';
import { answerOnDrawing } from './render';
import { buzz, sound } from './sound';
import { Arrow, AtlasPanel, CommentSheet, CrowdPanel, GalleryPanel, MiniComposite, MiniSheet } from './Panels';
import { ResultView } from './Result';

type Overlay = null | 'crowd' | 'gallery' | 'atlas' | 'comment' | 'confirm';
type Phase = 'loading' | 'error' | 'draw' | 'sending' | 'reveal';

const useSheetSize = () => {
  const calc = () => {
    // clientWidth, not innerWidth: desktop Safari's scrollbar would make the column 15 px too wide.
    const w = Math.min(document.documentElement.clientWidth - 40, 560); // 20 px page margins
    const h = window.innerHeight - 280; // room for header, prompt + controls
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
  const savedScroll = useRef(0);
  const [toast, setToast] = useState<string | null>(null);
  const [ghost, setGhost] = useState(() => storage.get('mm:drew') !== '1');
  const [soundOn, setSoundOn] = useState(sound.on);
  const [practice, setPractice] = useState(false);
  const [commented, setCommented] = useState(false);
  const [firstScore, setFirstScore] = useState<number | null>(null);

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

  // Replay timing, aligned with `strokes`: [down, up] in performance.now() ms. Not persisted, so a
  // reloaded drawing simply has no timing (it then replays at a uniform pace).
  const times = useRef<([number, number] | null)[]>([]);
  const changeStrokes = (next: number[][], time?: [number, number]) => {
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
    sound.tock();
    buzz(10);
    setPhase('sending');
    const drawing = strokes.map((r) => {
      const pts: [number, number][] = [];
      for (let i = 0; i < r.length; i += 2) pts.push([r[i]!, r[i + 1]!]);
      return simplifyRing(pts);
    });
    const t = times.current;
    const first = t[0]?.[0];
    const timing =
      first !== undefined && t.length === drawing.length && t.every(Boolean)
        ? t.map((x) => [Math.round(x![0] - first), Math.round(x![1] - x![0])] as [number, number])
        : undefined;
    const send = () => api<SubmitResponse>('/api/submit', { day: init.day, drawing, ...(timing ? { timing } : {}) });
    send()
      .catch(() => send())
      .then((res) => {
        storage.set(`mm:strokes:${init.day}`, '');
        // Keep only the first logged-out drawing of the day: that is the one logging in saves.
        if (res.claim && !storage.get(`mm:claim:${init.day}`)) storage.set(`mm:claim:${init.day}`, res.claim);
        setStage('ink'); // the sheet plays the cut-paper lift, then moves to 'stamp'
        setResult(res);
        setLiveReveal(true);
        setPhase('reveal');
        if (res.counted) {
          setPractice(false);
          setFirstScore(res.score);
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
      sound.stamp();
      buzz([12, 40, 18]);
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

  const mode = MODE_LABEL[init.mode];
  const showResult = phase === 'reveal' && result && (stage === 'stamp' || stage === null);
  const firstTime = ghost && phase === 'draw' && strokes.length === 0;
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
        <CrowdPanel init={init} px={px} onClose={() => open(null)} onGallery={() => open('gallery')} onShare={share} />
        {toastEl}
      </>
    );
  }
  if (overlay === 'gallery') {
    return (
      <>
        <GalleryPanel init={init} onClose={() => open('crowd')} onToast={setToast} />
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
          aria-label={soundOn ? 'Sound on' : 'Sound off'}
          aria-pressed={soundOn}
          onClick={() => setSoundOn(sound.toggle())}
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
            <p className="eyebrow">{practice ? 'Practice round · it won’t count' : mode.title}</p>
            <h1 className="display">Draw {init.name}</h1>
            <p className="lede">{mode.instruction}</p>
          </section>

          {challenge && (
            <p className="challenge" role="note">
              <b>{challenge.from ? `u/${challenge.from}` : 'A friend'}</b> says they matched <b>{pct(challenge.score)}</b> of the
              real {init.name}. Can you beat it?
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
                  setGhost(false);
                  storage.set('mm:drew', '1');
                }
              }}
              onTooSmall={() => setToast('Bigger! Draw the whole outline in one go.')}
              reveal={phase === 'reveal' ? reveal : null}
              instant={stage === 'stamp'}
              onRevealStage={onStage}
            />
            {firstTime && <p className="hint-first">Draw the outline in one go. Lift to close it.</p>}
            {phase === 'sending' && <div className="sending">Checking your outline…</div>}
          </div>

          {(phase === 'draw' || phase === 'sending') && (
            <>
              <p className="hint">
                Lift to close. Add a stroke for each island.
                {strokes.length > 1 && <span className="muted"> {strokes.length} of 8 strokes.</span>}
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
              <p className="fineprint">No peeking: the real outline only comes back after you submit.</p>
            </>
          )}

          {phase !== 'reveal' && init.yesterday && init.yesterday.players > 0 && init.yesterday.drawings.length > 0 && (
            <section className="yesterday">
              <p className="eyebrow">Yesterday’s crowd drawing</p>
              <h2 className="display-sm">Reddit’s {init.yesterday.name}</h2>
              <div className="yesterday-row">
                <MiniComposite
                  px={112}
                  mode={init.yesterday.mode}
                  answer={init.yesterday.answer}
                  drawings={init.yesterday.drawings}
                />
                <div className="stack-sm">
                  <p className="small">
                    {init.yesterday.players} drawing{init.yesterday.players === 1 ? '' : 's'}
                    {init.yesterday.avg !== null ? ` · average ${pct(init.yesterday.avg)}` : ''}.
                  </p>
                  {init.yesterday.top && (
                    <p className="small">
                      Sharpest pencil: <b>u/{init.yesterday.top.username}</b> ({pct(init.yesterday.top.score)})
                    </p>
                  )}
                  {init.yesterday.shame && init.yesterday.shame.owner !== init.yesterday.top?.owner && (
                    <div className="shame-peek">
                      <MiniSheet px={52} mode={init.yesterday.mode} answer={init.yesterday.answer} drawing={init.yesterday.shame.drawing} />
                      <p className="small">
                        Hall of Shame: u/{init.yesterday.shame.username} ({pct(init.yesterday.shame.score)})
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </section>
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
            <h3 className="display-sm" id="confirm-title">Count this drawing for today?</h3>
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
