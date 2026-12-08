import './index.css';

import { showLoginPrompt } from '@devvit/web/client';
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ClaimResponse, InitResponse, Reveal, SubmitResponse } from '../shared/api';
import { MODE_LABEL, prettyDay, puzzleFor } from '../shared/day';
import { simplifyRing, unpack, type Shape } from '../shared/geo';
import { api, readChallenge, shareChallenge, storage, type Challenge } from './lib';
import { Sheet, type RevealData } from './Sheet';
import { answerOnDrawing } from './render';
import { buzz, sound } from './sound';
import { AtlasPanel, CommentSheet, CrowdPanel, GalleryPanel, MiniComposite, MiniSheet } from './Panels';

type Overlay = null | 'crowd' | 'gallery' | 'atlas' | 'comment';
type Phase = 'loading' | 'error' | 'draw' | 'sending' | 'reveal';

const useSheetSize = () => {
  const calc = () => {
    const w = Math.min(window.innerWidth - 24, 560);
    const h = window.innerHeight - 250; // room for header + controls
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

  const changeStrokes = (next: number[][]) => {
    setStrokes(next);
    if (init) storage.set(`mm:strokes:${init.day}`, JSON.stringify(next));
  };

  const submit = () => {
    if (!init || !strokes.length) return;
    sound.tock();
    buzz(10);
    setPhase('sending');
    const drawing = strokes.map((r) => {
      const pts: [number, number][] = [];
      for (let i = 0; i < r.length; i += 2) pts.push([r[i]!, r[i + 1]!]);
      return simplifyRing(pts);
    });
    const send = () => api<SubmitResponse>('/api/submit', { day: init.day, drawing });
    send()
      .catch(() => send())
      .then((res) => {
        storage.set(`mm:strokes:${init.day}`, '');
        // Keep only the first logged-out drawing of the day: that is the one logging in saves.
        if (res.claim && !storage.get(`mm:claim:${init.day}`)) storage.set(`mm:claim:${init.day}`, res.claim);
        setStage(null);
        setResult(res);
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
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (phase === 'loading' || !init) {
    return (
      <main className="page center">
        {phase === 'error' ? (
          <div className="stack center-text">
            <p className="display-md">The map got soggy.</p>
            <p className="muted">{error}</p>
            <button className="btn primary" onClick={retry}>
              Try again
            </button>
          </div>
        ) : (
          <div className="unfold">
            <div className="unfold-sheet" />
            <p className="muted italic">Unfolding the map…</p>
          </div>
        )}
      </main>
    );
  }

  const mode = MODE_LABEL[init.mode];
  const showResult = phase === 'reveal' && result && (stage === 'stamp' || stage === null);
  const firstTime = ghost && phase === 'draw' && strokes.length === 0;
  const officialScore = init.mine?.score ?? firstScore;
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
    <main className="page">
      <header className="masthead">
        <span className="brand">Doodle Atlas</span>
        <span className="plate">
          No. {init.number} · {prettyDay(init.day)}
          {!init.isToday && <em> · archive</em>}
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

      <section className="title-block">
        <h1 className="display">
          {phase === 'reveal' ? 'This is' : 'Draw'} <em>{init.name}</em>
          {phase === 'reveal' ? '' : ' from memory'}
        </h1>
        <p className="sub">
          <span className={`chip chip-${init.mode}`}>{mode.title}</span>
          <span className="muted">{practice ? 'Practice round: it won’t count.' : mode.blurb}</span>
        </p>
      </section>

      {challenge && phase !== 'reveal' && (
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
        {phase === 'reveal' && result && (stage === 'stamp' || stage === null) && (
          <div className={`stamp ${result.score >= 80 ? 'gilt' : ''}`} aria-live="polite">
            <span className="stamp-num">{pct(result.score)}</span>
            <span className="stamp-cap">{result.counted || init.mine || !result.saved ? 'match' : 'practice'}</span>
          </div>
        )}
        {phase === 'reveal' && (stage === 'tint' || stage === 'stamp' || stage === null) && (
          <div className="legend" aria-hidden="true">
            <span><i className="sw sw-pencil" />your line</span>
            <span><i className="sw sw-ink" />the real {init.name}</span>
            <span><i className="sw sw-miss" />missed</span>
          </div>
        )}
        {phase === 'reveal' && init.mode === 'fill' && (stage === 'stamp' || stage === null) && (
          <ScaleBar px={px} km={puzzleFor(init.day).shape.km} />
        )}
        {firstTime && <p className="hint first">Draw the outline in one go. Lift to close it.</p>}
        {phase === 'sending' && <div className="sending">Inking…</div>}
      </div>

      {(phase === 'draw' || phase === 'sending') && (
        <>
          <div className="controls">
            <button className="btn ghost-btn" disabled={!strokes.length || phase !== 'draw'} onClick={() => changeStrokes(strokes.slice(0, -1))}>
              Undo
            </button>
            <button className="btn ghost-btn" disabled={!strokes.length || phase !== 'draw'} onClick={() => changeStrokes([])}>
              Clear
            </button>
            <button className="btn primary grow" disabled={!strokes.length || phase !== 'draw'} onClick={submit}>
              {phase === 'sending' ? 'Inking…' : practice ? 'Check practice' : 'Submit drawing'}
            </button>
          </div>
          <p className="hint">
            {strokes.length === 0
              ? `No peeking: the real outline only comes back after you submit.`
              : `Islands? Add another stroke (${strokes.length}/8). Happy? Submit.`}
          </p>
        </>
      )}

      {showResult && result && (
        <ResultCard
          init={init}
          result={result}
          practice={!result.counted && !init.mine && result.saved}
          officialScore={officialScore}
          commented={commented}
          onCrowd={() => open('crowd')}
          onAtlas={() => open('atlas')}
          onComment={() => setOverlay('comment')}
          onPractice={practiceAgain}
          challenge={challenge}
          onShare={share}
        />
      )}

      {phase !== 'reveal' && init.yesterday && init.yesterday.players > 0 && (
        <section className="yesterday">
          <h2 className="section-title">
            Yesterday: <em>{init.yesterday.name}</em>
          </h2>
          <div className="yesterday-row">
            <MiniComposite
              px={128}
              mode={init.yesterday.mode}
              answer={init.yesterday.answer}
              drawings={init.yesterday.drawings}
            />
            <div className="stack-sm">
              <p className="small">
                Reddit's {init.yesterday.name}, from {init.yesterday.players} drawing
                {init.yesterday.players === 1 ? '' : 's'}
                {init.yesterday.avg !== null ? ` · average ${pct(init.yesterday.avg)}` : ''}.
              </p>
              {init.yesterday.top && (
                <p className="small">
                  Sharpest pencil: <b>u/{init.yesterday.top.username}</b> ({pct(init.yesterday.top.score)})
                </p>
              )}
              {init.yesterday.shame && init.yesterday.shame.owner !== init.yesterday.top?.owner && (
                <div className="shame-peek">
                  <MiniSheet px={56} mode={init.yesterday.mode} answer={init.yesterday.answer} drawing={init.yesterday.shame.drawing} />
                  <p className="small">
                    Hall of Shame: u/{init.yesterday.shame.username} ({pct(init.yesterday.shame.score)})
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      <footer className="colophon">
        Outlines: Natural Earth (public domain). Projection: Web Mercator. Score = overlap (IoU).
      </footer>

      {toastEl}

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

/** A real scale bar: kilometres come from the shape's framing at build time. */
const ScaleBar = ({ px, km }: { px: number; km: number }) => {
  const target = km / 5;
  const nice = [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000].reduce((b, n) => (Math.abs(n - target) < Math.abs(b - target) ? n : b));
  const w = (nice / km) * px;
  return (
    <div className="scalebar" aria-label={`Scale: ${nice} kilometres`}>
      <div className="scalebar-bar" style={{ width: w }}>
        <i />
        <i />
      </div>
      <span>{nice} km</span>
    </div>
  );
};

type ResultProps = {
  init: InitResponse;
  result: Reveal;
  practice: boolean;
  officialScore: number | null;
  commented: boolean;
  onCrowd: () => void;
  onAtlas: () => void;
  onComment: () => void;
  onPractice: () => void;
  challenge: Challenge | null;
  onShare: () => void;
};

const ResultCard = ({ init, result, practice, officialScore, commented, onCrowd, onAtlas, onComment, onPractice, challenge, onShare }: ResultProps) => {
  const me = result.me;
  return (
    <section className="result-card" aria-label="Your result">
      <p className="verdict">“{result.verdict}”</p>
      {practice ? (
        <p className="result-line">
          Practice round. Your first try{officialScore !== null ? ` (${pct(officialScore)})` : ''} is the one that counts.
        </p>
      ) : !result.saved ? (
        <p className="result-line">
          You're not logged in, so this drawing isn't on Reddit's map yet.{' '}
          <button className="link" onClick={() => showLoginPrompt()}>
            Log in to save it
          </button>{' '}
          (your first drawing today is kept), see where you rank and start a streak.
        </p>
      ) : result.players <= 1 ? (
        <p className="result-line">You're the first mapmaker today. The crowd map fills in as Reddit plays, so check back tonight.</p>
      ) : (
        <p className="result-line">
          Better than <b>{result.percentile ?? 0}%</b> of {result.players} mapmakers
          {result.avg !== null ? ` · Reddit's average ${pct(result.avg)}` : ''}.
        </p>
      )}
      {challenge && !practice && (() => {
        const mine = Math.round(officialScore ?? result.score); // compare what the player sees
        const who = challenge.from ? `u/${challenge.from}` : 'your friend';
        return (
          <p className="result-line challenge-result">
            {mine > challenge.score
              ? `You beat ${who}'s ${pct(challenge.score)}. Send it back.`
              : mine === challenge.score
                ? `Dead heat with ${who} at ${pct(challenge.score)}.`
                : `${challenge.from ? `u/${challenge.from}` : 'Your friend'} still leads with ${pct(challenge.score)}.`}
          </p>
        );
      })()}
      {me && (
        <div className="stats-row">
          <div><b>{me.streak}</b><span>day streak</span></div>
          <div><b>{me.played}</b><span>places drawn</span></div>
          <div><b>{pct(me.avg)}</b><span>your average</span></div>
        </div>
      )}
      <button className="btn primary wide" onClick={onCrowd}>
        See Reddit's {init.name} →
      </button>
      <div className="secondary-row">
        {result.saved && !practice && (
          <button className="btn ghost-btn" onClick={onComment} disabled={commented}>
            {commented ? 'Commented ✓' : 'Comment my score'}
          </button>
        )}
        {result.saved && (
          <button className="btn ghost-btn" onClick={onAtlas}>
            Your map
          </button>
        )}
        {!practice && (
          <button className="btn ghost-btn" onClick={onShare}>
            Challenge a friend
          </button>
        )}
        <button className="btn ghost-btn" onClick={onPractice}>
          Practice again
        </button>
      </div>
    </section>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
