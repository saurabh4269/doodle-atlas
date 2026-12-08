import { showLoginPrompt } from '@devvit/web/client';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type {
  AtlasEntry,
  AtlasResponse,
  CommentResponse,
  CrowdResponse,
  GalleryCard,
  GalleryResponse,
  InitResponse,
  Packed,
} from '../shared/api';
import type { Mode } from '../shared/catalog.gen';
import { SHAPES } from '../shared/catalog.gen';
import { accentFor, prettyDay } from '../shared/day';
import { alignTo, mapShape, shapeArea, shapeCentroid, unpack, unpackTiming, type Shape } from '../shared/geo';
import { api } from './lib';
import { CardFan, Mascot } from './cards';
import { REPLAY_ON, TARGET, buildTracks, playReplay, replayNote, type ReplayHandle } from './replay';
import {
  answerOnDrawing,
  C,
  comparable,
  composite,
  fitView,
  frameFor,
  inkOn,
  neighbours as drawNeighbours,
  paper,
  pencil,
  setupCanvas,
  sheetView,
  tracePath,
  type View,
} from './render';

const pct = (n: number) => `${Math.round(n)}%`;

/** A long thin arrow, drawn (no glyph fallback differences between fonts). */
export const Arrow = ({ back = false }: { back?: boolean }) => (
  <svg className="arrow" width="22" height="12" viewBox="0 0 22 12" aria-hidden="true" style={back ? { transform: 'scaleX(-1)' } : undefined}>
    <path d="M0 6h20M15 1l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.6" />
  </svg>
);

export const crowdCaption = (players: number, sampled: number, saved = true): string =>
  players === 0
    ? saved
      ? 'No drawings yet. Be the first mapmaker.'
      : 'No saved drawings yet. Sign in and yours becomes the first layer.'
    : players === 1
      ? saved
        ? 'Yours is the first drawing. Every new one adds a layer.'
        : '1 drawing so far. Every new one adds a layer.'
      : players < THIN_CROWD
        ? `${players} drawings so far. Every new one adds a layer.`
        : `${players} drawings${sampled < players ? ` (${sampled} shown)` : ''}. Darker areas mean more agreement.`;

/** Below this many players the crowd map is honest but thin, so we ask for more drawings. */
export const THIN_CROWD = 10;
/** The gallery ranks (Sharpest / Hall of Shame) only from this many drawings. */
export const GALLERY_RANKED = 5;

const Panel = ({ title, onClose, children, back = 'Back' }: { title: ReactNode; onClose: () => void; children: ReactNode; back?: string }) => {
  useEffect(() => {
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [onClose]);
  return (
    <div className="panel" role="dialog" aria-modal="true">
      <div className="panel-inner">
        <header className="panel-head">
          <button className="back-btn" onClick={onClose}>
            <Arrow back />
            {back}
          </button>
        </header>
        <h2 className="display-md panel-title">{title}</h2>
        {children}
      </div>
    </div>
  );
};

// ---------- small canvases ----------

export const MiniSheet = ({ px, mode, answer, drawing }: { px: number; mode: Mode; answer: Packed; drawing: Packed }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = setupCanvas(cv, px);
    paper(ctx, px, false);
    const d = unpack(drawing);
    const a = answerOnDrawing(mode, unpack(answer), d);
    const v = mode === 'fill' ? fitView(boundsOf([a, d]), px, 0.08) : fitView(boundsOf([a, d]), px, 0.08);
    inkOn(ctx, a, v, 1, Math.max(1, px / 120));
    d.forEach((r, i) => pencil(ctx, r, v, { close: true, width: Math.max(1.4, px / 80), seed: i + 3 }));
  }, [px, mode, answer, drawing]);
  return <canvas ref={ref} className="mini" aria-hidden="true" />;
};

const boundsOf = (shapes: Shape[]): [number, number, number, number] => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes) for (const r of s) for (let i = 0; i < r.length; i += 2) {
    x0 = Math.min(x0, r[i]!); x1 = Math.max(x1, r[i]!); y0 = Math.min(y0, r[i + 1]!); y1 = Math.max(y1, r[i + 1]!);
  }
  return [x0, y0, x1, y1];
};

export const MiniComposite = ({ px, mode, answer, drawings }: { px: number; mode: Mode; answer: Packed; drawings: Packed[] }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const ctx = setupCanvas(cv, px);
    paper(ctx, px, false);
    const cmp = comparable(mode, unpack(answer), drawings.map(unpack));
    const v = fitView(boundsOf([cmp.answer]), px, 0.16);
    composite(ctx, cmp.drawings, v, px, { res: 64, consensus: false });
  }, [px, mode, answer, drawings]);
  return <canvas ref={ref} className="mini" aria-hidden="true" />;
};

// ---------- crowd composite ----------

export const CrowdPanel = ({ init, px, official, autoplay = false, onClose, onGallery, onShare }: { init: InitResponse; px: number; official: number | null; autoplay?: boolean; onClose: () => void; onGallery: () => void; onShare?: () => void }) => {
  const [data, setData] = useState<CrowdResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [played, setPlayed] = useState(false);
  const handle = useRef<ReplayHandle | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const size = Math.min(px, 560);
  useEffect(() => () => handle.current?.stop(), []);

  useEffect(() => {
    api<CrowdResponse>('/api/crowd?revealed=1').then(setData).catch((e: Error) => setErr(e.message));
  }, []);

  const prepared = useMemo(() => {
    if (!data) return null;
    const cmp = comparable(init.mode, unpack(data.answer), data.drawings.map(unpack));
    const mine = data.mine ? comparable(init.mode, unpack(data.answer), [unpack(data.mine)]).drawings[0]! : null;
    const nb = init.mode === 'fill' ? init.neighbours.map((n) => unpack(n.p)) : [];
    const timings = data.drawings.map(unpackTiming);
    const tracks = buildTracks(cmp.drawings, timings);
    const sped = Math.max(0, ...tracks.map((t) => t.end)) > TARGET;
    return { ...cmp, mine, nb, timings, tracks, sped };
  }, [data, init]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !prepared || playing) return;
    const ctx = setupCanvas(cv, size);
    const v: View = frameFor(init.mode, prepared.answer, size);
    paintBase(ctx);
    composite(ctx, prepared.drawings, v, size, { acetate: true });
    // real coast dotted, so it never reads as the crowd's solid "half agree" line
    ctx.save();
    tracePath(ctx, prepared.answer, v);
    ctx.setLineDash([2, 4]);
    ctx.lineCap = 'round';
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = C.ink;
    ctx.stroke();
    ctx.restore();
    if (prepared.mine) prepared.mine.forEach((r, i) => pencil(ctx, r, v, { close: true, width: 2.2, dash: [7, 5], seed: i + 1 }));
  }, [prepared, size, init.mode, playing]);

  function paintBase(ctx: CanvasRenderingContext2D) {
    paper(ctx, size, init.mode !== 'fill');
    if (prepared?.nb.length) drawNeighbours(ctx, prepared.nb, sheetView(size), init.neighbours.map((n) => n.n), size);
  }
  const watch = () => {
    const cv = ref.current;
    if (!cv || !prepared) return;
    handle.current?.stop();
    const ctx = setupCanvas(cv, size);
    setPlaying(true);
    handle.current = playReplay(ctx, prepared.tracks, frameFor(init.mode, prepared.answer, size), () => paintBase(ctx), () => {
      handle.current = null;
      setPlaying(false);
      setPlayed(true);
    });
  };

  // Opened from the feed card's "Watch Reddit draw": play once the drawings are in.
  const auto = useRef(autoplay);
  const autoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(autoTimer.current), []);
  useEffect(() => {
    if (auto.current && prepared && REPLAY_ON && prepared.drawings.length) {
      auto.current = false;
      autoTimer.current = setTimeout(watch, 350);
    }
  });

  return (
    <Panel title={<>Reddit’s {init.name}</>} onClose={onClose}>
      {err && <p className="muted">Couldn’t load the crowd map. {err}</p>}
      {!data && !err && <p className="muted">Gathering today’s drawings…</p>}
      {data && (
        <>
          <p className="lede">{crowdCaption(data.players, data.sampled)}</p>
          <div className="sheet crowd-sheet" style={{ width: size, height: size }}>
            <canvas ref={ref} className="sheet-layer" role="img" aria-label={`Composite of ${data.sampled} drawings of ${init.name}`} />
          </div>
          {REPLAY_ON && data.drawings.length > 0 && (
            <button className="watch-btn" onClick={playing ? () => handle.current?.stop() : watch} aria-pressed={playing}>
              {playing ? '■ Stop' : played ? '↻ Watch again' : '▶ Watch Reddit draw'}
            </button>
          )}
          {REPLAY_ON && (playing || played) && prepared && <p className="small muted replay-note">{replayNote(prepared.drawings.length, prepared.timings.filter(Boolean).length, prepared.sped)}</p>}
          <p className="map-legend" aria-label="Map key">
            <span><i className="sw sw-wash" />Crowd</span>
            {data.players >= 2 && <span><i className="sw sw-edge" />Half agree</span>}
            <span><i className="sw sw-coast" />Real coast</span>
            {prepared?.mine && <span><i className="sw sw-pencil" />{official !== null ? `Yours · ${pct(official)}` : 'Yours'}</span>}
          </p>
          <p className="small muted">
            Darker ink means more people drew there.
            {prepared?.mine && official !== null ? ` Includes your official ${pct(official)} drawing.` : ''}
          </p>
          {data.avg !== null && (
            <p className="small">
              Reddit’s average: <b>{pct(data.avg)}</b> from {data.players} mapmaker{data.players === 1 ? '' : 's'}
            </p>
          )}
          <button className="btn primary wide" onClick={onGallery}>
            <span>{data.players >= GALLERY_RANKED ? 'Gallery and Hall of Shame' : 'See the gallery'}</span>
            <Arrow />
          </button>
          {data.players < 10 && onShare && (
            <button className="btn outline wide" onClick={onShare}>
              Thin crowd: challenge a friend →
            </button>
          )}
        </>
      )}
    </Panel>
  );
};

// ---------- gallery ----------

export const GalleryPanel = ({ init, onClose, onToast, onShare }: { init: InitResponse; onClose: () => void; onToast: (m: string) => void; onShare?: () => void }) => {
  const [data, setData] = useState<GalleryResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api<GalleryResponse>('/api/gallery?revealed=1').then(setData).catch((e: Error) => setErr(e.message));
  }, []);

  const patch = (owner: string, f: (c: GalleryCard) => GalleryCard) =>
    setData((d) =>
      d && { ...d, top: d.top.map((c) => (c.owner === owner ? f(c) : c)), fresh: d.fresh.map((c) => (c.owner === owner ? f(c) : c)), shame: d.shame.map((c) => (c.owner === owner ? f(c) : c)) }
    );
  const drop = (owner: string) =>
    setData((d) => d && { ...d, top: d.top.filter((c) => c.owner !== owner), fresh: d.fresh.filter((c) => c.owner !== owner), shame: d.shame.filter((c) => c.owner !== owner) });

  const reactTo = (c: GalleryCard, kind: 'lol' | 'aim') => {
    if (!init.username) return showLoginPrompt();
    if (c.voted.includes(kind) || c.mine) return;
    patch(c.owner, (x) => ({ ...x, [kind]: x[kind] + 1, voted: [...x.voted, kind] }));
    api('/api/react', { day: init.day, owner: c.owner, kind }).catch((e: Error) => onToast(e.message));
  };
  const reportIt = (c: GalleryCard) => {
    if (!init.username) return showLoginPrompt();
    drop(c.owner);
    api('/api/report', { day: init.day, owner: c.owner })
      .then(() => onToast('Reported. Thanks, the mods will take a look.'))
      .catch((e: Error) => onToast(e.message));
  };
  const removeIt = (c: GalleryCard) => {
    drop(c.owner);
    api('/api/remove', { day: init.day, owner: c.owner })
      .then(() => onToast(`Removed u/${c.username}'s drawing.`))
      .catch((e: Error) => onToast(e.message));
  };

  const section = (title: string, note: string, cards: GalleryCard[]) =>
    cards.length > 0 && (
      <section className="gallery-section">
        <h3 className="display-sm">{title}</h3>
        <p className="muted small">{note}</p>
        <div className="gallery-grid">
          {cards.map((c) => (
            <article key={c.owner} className={`g-card ${c.mine ? 'is-mine' : ''}`}>
              <MiniSheet px={148} mode={init.mode} answer={data!.answer} drawing={c.drawing} />
              <div className="g-meta">
                <span className="g-user">u/{c.username}</span>
                <span className="g-score">{pct(c.score)}</span>
              </div>
              <div className="g-actions">
                <button aria-pressed={c.voted.includes('aim')} disabled={c.mine} onClick={() => reactTo(c, 'aim')}>
                  Spot on{c.aim ? ` ${c.aim}` : ''}
                </button>
                <button aria-pressed={c.voted.includes('lol')} disabled={c.mine} onClick={() => reactTo(c, 'lol')}>
                  Funny{c.lol ? ` ${c.lol}` : ''}
                </button>
              </div>
              {!c.mine && (
                <div className="g-mod">
                  <button className="g-flag" onClick={() => reportIt(c)} aria-label="Report drawing">
                    Report
                  </button>
                  {init.isMod && (
                    <button className="g-flag" onClick={() => removeIt(c)} aria-label="Remove drawing (moderator)">
                      Remove
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      </section>
    );

  return (
    <Panel title={<>The {init.name} gallery</>} onClose={onClose} back="Crowd map">
      {err && <p className="muted">{err}</p>}
      {!data && !err && <p className="muted">Pinning drawings to the wall…</p>}
      {data &&
        (() => {
          const all = [...data.top, ...data.fresh, ...data.shame].filter((c, i, a) => a.findIndex((x) => x.owner === c.owner) === i);
          if (!all.length) return <p className="lede empty-line"><Mascot size={64} />No drawings on the wall yet.</p>;
          // Rankings only mean something with a crowd; until then, show the wall as it is.
          if (all.length < GALLERY_RANKED)
            return (
              <>
                <div className={all.length === 1 ? 'gallery-solo' : ''}>{section(all.length === 1 ? 'The first drawing' : 'Every drawing so far', `${all.length} on the wall. Rankings start at ${GALLERY_RANKED}.`, all)}</div>
                <div className="ghost-wall" aria-label={`${GALLERY_RANKED - all.length} empty frames until rankings start`}>
                  {Array.from({ length: GALLERY_RANKED - all.length }, (_, i) => (
                    <div key={i} className="ghost-frame">
                      <b>#{all.length + i + 1}</b>
                      <span>{i === 0 ? 'Your friend here?' : 'Empty frame'}</span>
                    </div>
                  ))}
                </div>
                {onShare && (
                  <button className="btn primary wide" onClick={onShare}>
                    <span>{all.length === 1 ? 'Challenge a friend to draw #2' : 'Challenge a friend to add one'}</span>
                    <Arrow />
                  </button>
                )}
              </>
            );
          return (
            <>
              {section('Sharpest pencils', 'The closest drawings today.', data.top)}
              {section('Hall of Shame', 'Low scores, ranked by Funny votes.', data.shame)}
              {section('Fresh ink', 'The latest drawings.', data.fresh)}
            </>
          );
        })()}
    </Panel>
  );
};

// ---------- personal atlas ----------

/** One day's plate: your drawing as a cut-paper piece in that day's accent, over the real outline. */
export const PlatePiece = ({ e, px }: { e: AtlasEntry; px: number }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv || !e.answer) return;
    const ctx = setupCanvas(cv, px);
    ctx.fillStyle = C.paper;
    ctx.fillRect(0, 0, px, px);
    const d = unpack(e.drawing);
    const a = answerOnDrawing(e.mode ?? 'fill', unpack(e.answer), d);
    const v = fitView(boundsOf([a, d]), px, 0.12);
    // soft shadow tinted by the sea, then the piece, then its thin cut edge
    ctx.save();
    ctx.shadowColor = 'rgba(23, 63, 64, 0.28)';
    ctx.shadowBlur = 5;
    ctx.shadowOffsetY = 2;
    tracePath(ctx, d, v);
    ctx.fillStyle = accentFor(e.day).hex;
    ctx.fill('evenodd');
    ctx.restore();
    ctx.save();
    tracePath(ctx, d, v);
    ctx.strokeStyle = 'rgba(23, 63, 64, 0.55)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    inkOn(ctx, a, v, 1, 1);
  }, [e, px]);
  return <canvas ref={ref} className="plate-canvas" aria-hidden="true" />;
};


const mercY = (lat: number) => -(Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) * 180) / Math.PI;

type Placed = { e: AtlasEntry; answer: Shape; drawing: Shape };

const place = (e: AtlasEntry): Placed | null => {
  const info = SHAPES[e.id];
  if (!info || !e.answer) return null;
  const ans = unpack(e.answer);
  const [cx, cy] = shapeCentroid(ans);
  const k = Math.sqrt(info.area / Math.max(1e-6, shapeArea(ans)));
  const T = (s: Shape) => mapShape(s, (x, y) => [info.cx + (x - cx) * k, info.cy + (y - cy) * k]);
  const answer = T(ans);
  const drawing = e.mode === 'fill' ? T(unpack(e.drawing)) : alignTo(unpack(e.drawing), answer);
  return { e, answer, drawing };
};

const tint = (score: number) => (score >= 80 ? C.wash : score >= 50 ? C.ink : C.pencil);

export const AtlasPanel = ({ init, px, onClose }: { init: InitResponse; px: number; onClose: () => void }) => {
  const [data, setData] = useState<AtlasResponse | null>(null);
  const [sel, setSel] = useState<AtlasEntry | null>(null);
  const ref = useRef<HTMLCanvasElement>(null);
  const w = Math.min(px, 560);
  const h = Math.round(w * 0.72);

  useEffect(() => {
    api<AtlasResponse>('/api/atlas').then(setData).catch(() => setData({ type: 'atlas', entries: [], me: null }));
  }, []);

  const placed = useMemo(() => (data?.entries ?? []).map(place).filter((p): p is Placed => !!p), [data]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv || !data) return;
    const dpr = Math.min(2.5, window.devicePixelRatio || 1);
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(h * dpr);
    cv.style.width = `${w}px`;
    cv.style.height = `${h}px`;
    const ctx = cv.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = C.water;
    ctx.fillRect(0, 0, w, h);

    // frame: all your places, at least ~70° wide so a single place sits on an open world
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of placed) for (const r of p.answer) for (let i = 0; i < r.length; i += 2) {
      x0 = Math.min(x0, r[i]!); x1 = Math.max(x1, r[i]!); y0 = Math.min(y0, r[i + 1]!); y1 = Math.max(y1, r[i + 1]!);
    }
    if (!placed.length) { x0 = -30; x1 = 50; y0 = -70; y1 = -20; }
    const cxv = (x0 + x1) / 2, cyv = (y0 + y1) / 2;
    const sx = Math.max(x1 - x0, 70) * 1.25;
    const sy = Math.max(y1 - y0, 40) * 1.25;
    const spanX = sx / sy > w / h ? sx : (sy * w) / h;
    const k = w / spanX;
    const v: View = { k, ox: w / 2 - cxv * k, oy: h / 2 - cyv * k };

    // graticule
    ctx.save();
    ctx.strokeStyle = C.border;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 0.6;
    ctx.setLineDash([1.5, 4]);
    for (let lon = -180; lon <= 180; lon += 15) {
      const X = lon * k + v.ox;
      if (X < 0 || X > w) continue;
      ctx.beginPath(); ctx.moveTo(X, 0); ctx.lineTo(X, h); ctx.stroke();
    }
    for (let lat = -75; lat <= 75; lat += 15) {
      const Y = mercY(lat) * k + v.oy;
      if (Y < 0 || Y > h) continue;
      ctx.globalAlpha = lat === 0 ? 0.9 : 0.5;
      ctx.beginPath(); ctx.moveTo(0, Y); ctx.lineTo(w, Y); ctx.stroke();
    }
    ctx.restore();

    for (const p of placed) {
      // small places get a minimum size so they don't vanish
      const [ax0, ay0, ax1, ay1] = boundsOf([p.answer]);
      const sizePx = Math.max(ax1 - ax0, ay1 - ay0) * k;
      const boost = sizePx < 26 ? 26 / Math.max(1, sizePx) : 1;
      const [ccx, ccy] = shapeCentroid(p.answer);
      const B = (s: Shape) => (boost === 1 ? s : mapShape(s, (x, y) => [ccx + (x - ccx) * boost, ccy + (y - ccy) * boost]));
      const a = B(p.answer), d = B(p.drawing);
      ctx.save();
      tracePath(ctx, a, v);
      ctx.fillStyle = C.land;
      ctx.fill('evenodd');
      ctx.strokeStyle = C.border;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
      d.forEach((r, i) => pencil(ctx, r, v, { close: true, color: tint(p.e.score), width: sel?.day === p.e.day ? 3 : 2, seed: i + 5 }));
      const [lx, ly] = shapeCentroid(a);
      ctx.save();
      ctx.font = `600 ${Math.max(10, Math.min(13, w / 36))}px "DM Sans Variable", system-ui, sans-serif`;
      ctx.fillStyle = C.ink;
      ctx.textAlign = 'center';
      const [, , , by1] = boundsOf([a]);
      ctx.fillText(p.e.name, lx * k + v.ox, Math.min(h - 6, by1 * k + v.oy + 13));
      ctx.restore();
      void ly;
    }
  }, [data, placed, w, h, sel]);

  const me = data?.me;
  return (
    <Panel title={<>Your atlas</>} onClose={onClose}>
      {!init.username ? (
        <p className="lede empty-line">
          <Mascot size={64} />
          <span><button className="link" onClick={() => showLoginPrompt()}>Sign in</button> and every day you draw earns a country card.</span>
        </p>
      ) : (
        <>
          <p className="lede">
            {placed.length <= 1
              ? 'The world, as only you have drawn it. Your map grows by one place a day.'
              : `You've drawn ${placed.length} places${me ? ` · average ${pct(me.avg)} · ${me.streak}-day streak` : ''}.`}
          </p>
          <CardFan entries={data?.entries ?? []} w={w} />
          {(data?.entries.length ?? 0) > 0 && <p className="small muted fan-note">{data!.entries.length} card{data!.entries.length === 1 ? '' : 's'} in your hand. One more for every day you draw.</p>}
          <h3 className="display-sm atlas-sub">Your world</h3>
          <div className="atlas" style={{ width: w, height: h }}>
            <canvas ref={ref} role="img" aria-label={`Your map of ${placed.length} drawn places`} />
          </div>
          <div className="atlas-key small">
            <span><i className="sw" style={{ background: C.wash }} />80%+</span>
            <span><i className="sw" style={{ background: C.ink }} />50–79%</span>
            <span><i className="sw" style={{ background: C.pencil }} />under 50%</span>
          </div>
          <ul className="atlas-list">
            {[...placed].reverse().map((p) => (
              <li key={p.e.day}>
                <button className={sel?.day === p.e.day ? 'on' : ''} onClick={() => setSel(sel?.day === p.e.day ? null : p.e)}>
                  <span>{prettyDay(p.e.day)}</span>
                  <em>{p.e.name}</em>
                  <b style={{ color: tint(p.e.score) }}>{pct(p.e.score)}</b>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Panel>
  );
};

// ---------- comment my score ----------

export const CommentSheet = ({ init, onClose, onDone, onToast }: { init: InitResponse; onClose: () => void; onDone: () => void; onToast: (m: string) => void }) => {
  const [line, setLine] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ line: string }>('/api/comment-preview').then((r) => setLine(r.line)).catch((e: Error) => onToast(e.message));
  }, [onToast]);

  const post = () => {
    setBusy(true);
    api<CommentResponse>('/api/comment', { day: init.day, message })
      .then(onDone)
      .catch((e: Error) => {
        onToast(e.message);
        setBusy(false);
      });
  };

  const trimmed = message.trim();
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="Comment my score">
      <div className="modal">
        <h3 className="display-sm">Comment my score</h3>
        <p className="small muted">
          Posted as you, u/{init.username}.{' '}
          {trimmed ? 'With a message, it goes in the main thread.' : 'Score-only comments go under the pinned “Show us your…” comment.'}
        </p>
        <textarea
          maxLength={500}
          rows={3}
          placeholder="Optional: which bit did you get horribly wrong?"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <div className="preview">
          <span className="small muted">Preview</span>
          {trimmed && <p>{trimmed}</p>}
          <p>{line ? line.replace(/\*\*/g, '') : '…'}</p>
        </div>
        <div className="btn-row">
          <button className="btn outline" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary grow" onClick={post} disabled={busy || !line}>
            {busy ? 'Posting…' : 'Post comment'}
          </button>
        </div>
      </div>
    </div>
  );
};
