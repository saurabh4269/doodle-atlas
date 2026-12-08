import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { MAX_RINGS, ringArea, SHEET, type Shape } from '../shared/geo';
import { C, inkOn, neighbours as drawNeighbours, overlap, paper, pencil, setupCanvas, sheetView } from './render';
import { buzz, reducedMotion, sound } from './sound';
import { clock } from './lib';

export type RevealData = { drawing: Shape; answer: Shape };

type Props = {
  px: number;
  nb: Shape[];
  nbNames?: string[];
  strokes: number[][];
  onStrokes: (next: number[][]) => void;
  locked: boolean;
  ghost: boolean;
  onFirstTouch: () => void;
  onTooSmall: () => void;
  reveal: RevealData | null;
  /** Skip the reveal animation (already seen it). */
  instant?: boolean;
  onRevealStage?: (stage: 'ink' | 'tint' | 'stamp') => void;
};

const MIN_STEP = 5; // sheet units between kept points
const MIN_AREA = SHEET * SHEET * 0.004;

export const Sheet = ({ px, nb, nbNames, strokes, onStrokes, locked, ghost, onFirstTouch, onTooSmall, reveal, instant, onRevealStage }: Props) => {
  const base = useRef<HTMLCanvasElement>(null);
  const top = useRef<HTMLCanvasElement>(null);
  const live = useRef<number[] | null>(null);
  const smooth = useRef<[number, number] | null>(null);
  const lastPx = useRef<[number, number, number] | null>(null);
  const raf = useRef(0);
  const [revealT, setRevealT] = useState(instant ? 1 : 0);
  const instantRef = useRef(instant);
  const stageRef = useRef(onRevealStage);
  useEffect(() => {
    stageRef.current = onRevealStage;
  }, [onRevealStage]);

  // static layer: paper, graticule, neighbours
  useEffect(() => {
    const cv = base.current;
    if (!cv || px <= 0) return;
    const ctx = setupCanvas(cv, px);
    paper(ctx, px, nb.length === 0);
    if (nb.length) drawNeighbours(ctx, nb, sheetView(px), nbNames, px);
    // repaint once the display font is ready so labels use IM Fell, not a fallback
    let alive = true;
    void document.fonts?.ready.then(() => {
      if (!alive || !nb.length) return;
      const c2 = setupCanvas(cv, px);
      paper(c2, px, false);
      drawNeighbours(c2, nb, sheetView(px), nbNames, px);
    });
    return () => {
      alive = false;
    };
  }, [px, nb, nbNames]);

  const paint = (t: number) => {
    const cv = top.current;
    if (!cv) return;
    const ctx = setupCanvas(cv, px);
    const v = sheetView(px);
    ctx.clearRect(0, 0, px, px);
    if (reveal) {
      // 0..0.45: ink the true outline on; 0.45..0.7 tint overlap; the line stays on top
      overlap(ctx, reveal.drawing, reveal.answer, v, px, Math.max(0, Math.min(1, (t - 0.45) / 0.25)));
      reveal.drawing.forEach((r, i) => pencil(ctx, r, v, { close: true, seed: i + 1 }));
      inkOn(ctx, reveal.answer, v, Math.min(1, t / 0.45), Math.max(1.6, px / 210));
      return;
    }
    strokes.forEach((r, i) => pencil(ctx, r, v, { close: true, seed: i + 1 }));
    if (live.current && live.current.length >= 4) {
      pencil(ctx, live.current, v, { seed: strokes.length + 1 });
      // a faint dotted hint of how the line will close
      const p = live.current;
      ctx.save();
      ctx.setLineDash([2, 5]);
      ctx.strokeStyle = C.pencil;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(p[p.length - 2]! * v.k, p[p.length - 1]! * v.k);
      ctx.lineTo(p[0]! * v.k, p[1]! * v.k);
      ctx.stroke();
      ctx.restore();
    }
  };

  // repaint when strokes/size change
  useEffect(() => {
    paint(reveal && (reducedMotion() || instantRef.current) ? 1 : revealT);
  });

  // reveal timeline
  useEffect(() => {
    if (!reveal) return;
    if (instantRef.current) return;
    if (reducedMotion()) {
      stageRef.current?.('stamp');
      return;
    }
    const start = clock();
    const dur = 2300;
    let stage = 0;
    const tick = () => {
      const t = Math.min(1, (clock() - start) / dur);
      setRevealT(t);
      if (stage === 0 && t > 0.02) { stage = 1; stageRef.current?.('ink'); }
      if (stage === 1 && t > 0.45) { stage = 2; stageRef.current?.('tint'); }
      if (stage === 2 && t > 0.78) { stage = 3; stageRef.current?.('stamp'); }
      if (t < 1) raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reveal]);

  const toSheet = (e: RPointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * SHEET, ((e.clientY - r.top) / r.height) * SHEET];
  };

  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (locked || reveal) return;
    if (strokes.length >= MAX_RINGS) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    onFirstTouch();
    const p = toSheet(e);
    smooth.current = p;
    live.current = [Math.round(p[0]), Math.round(p[1])];
    lastPx.current = [e.clientX, e.clientY, clock()];
    sound.scratchStart();
    paint(0);
  };

  const move = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (!live.current || !smooth.current) return;
    const events = 'getCoalescedEvents' in e.nativeEvent ? e.nativeEvent.getCoalescedEvents() : [];
    const list = events.length ? events : [e.nativeEvent];
    const r = e.currentTarget.getBoundingClientRect();
    for (const ev of list) {
      const raw: [number, number] = [((ev.clientX - r.left) / r.width) * SHEET, ((ev.clientY - r.top) / r.height) * SHEET];
      const s = smooth.current;
      s[0] += (raw[0] - s[0]) * 0.55;
      s[1] += (raw[1] - s[1]) * 0.55;
      const pts = live.current;
      const lx = pts[pts.length - 2]!, ly = pts[pts.length - 1]!;
      if (Math.hypot(s[0] - lx, s[1] - ly) >= MIN_STEP && pts.length < 1200) {
        pts.push(Math.round(Math.max(-20, Math.min(SHEET + 20, s[0]))), Math.round(Math.max(-20, Math.min(SHEET + 20, s[1]))));
      }
    }
    if (lastPx.current) {
      const [x, y] = lastPx.current;
      sound.scratchSpeed(Math.hypot(e.clientX - x, e.clientY - y));
      lastPx.current = [e.clientX, e.clientY, clock()];
    }
    paint(0);
  };

  const up = () => {
    const pts = live.current;
    live.current = null;
    smooth.current = null;
    sound.scratchStop();
    if (!pts) return;
    if (pts.length >= 8 && ringArea(pts) >= MIN_AREA) {
      buzz(8);
      onStrokes([...strokes, pts]);
    } else {
      if (pts.length >= 8) onTooSmall();
      paint(0);
    }
  };

  return (
    <div className="sheet" style={{ width: px, height: px }}>
      <canvas ref={base} className="sheet-layer" aria-hidden="true" />
      <canvas
        ref={top}
        className={`sheet-layer sheet-ink ${locked || reveal ? '' : 'can-draw'}`}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        role="img"
        aria-label="Drawing sheet. Draw the outline with your finger or mouse."
      />
      <div className="sheet-grain" aria-hidden="true" />
      <Compass />
      {ghost && <Ghost scale={px / 400} />}
    </div>
  );
};

export const Compass = ({ size = 38 }: { size?: number }) => (
  <svg className="compass" width={size} height={size} viewBox="-20 -20 40 40" aria-hidden="true">
    <circle r="12.5" fill="none" stroke={C.inkSoft} strokeWidth="0.6" />
    <circle r="10.5" fill="none" stroke={C.inkSoft} strokeWidth="0.3" strokeDasharray="0.8 1.2" />
    <path d="M0,-15 L2.6,0 L0,2 L-2.6,0Z" fill={C.ink} />
    <path d="M0,15 L2.6,0 L0,-2 L-2.6,0Z" fill="none" stroke={C.ink} strokeWidth="0.6" />
    <path d="M-11,0 L0,1.6 L11,0 L0,-1.6Z" fill="none" stroke={C.inkSoft} strokeWidth="0.5" />
    <text y="-15.8" textAnchor="middle" fontSize="6.5" fill={C.ink} fontFamily="IM Fell English, serif">N</text>
  </svg>
);

const GHOST_PATH =
  'M120,150 C150,95 225,90 245,130 C262,165 300,160 292,205 C284,250 240,236 222,275 C204,312 150,300 140,262 C128,220 92,205 120,150 Z';

const Ghost = ({ scale }: { scale: number }) => (
  <div className="ghost" aria-hidden="true" style={{ transform: `scale(${scale})` }}>
    <svg viewBox="0 0 400 400" className="ghost-svg">
      <path d={GHOST_PATH} className="ghost-line" />
    </svg>
    <div className="ghost-pencil" style={{ offsetPath: `path('${GHOST_PATH}')` }}>
      <svg width="34" height="34" viewBox="0 0 34 34">
        <g transform="rotate(-38 17 17)">
          <rect x="14" y="2" width="6" height="22" rx="1" fill={C.gilt} stroke={C.ink} strokeWidth="0.8" />
          <rect x="14" y="2" width="6" height="4" fill={C.inkSoft} />
          <path d="M14,24 L17,31 L20,24Z" fill={C.paperDeep} stroke={C.ink} strokeWidth="0.8" />
          <path d="M16.2,29 L17,31 L17.8,29Z" fill={C.pencil} />
        </g>
      </svg>
    </div>
  </div>
);
