import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { bounds, MAX_RINGS, ringArea, SHEET, type Shape } from '../shared/geo';
import { C, neighbours as drawNeighbours, paper, pathData, pencil, setupCanvas, sheetView } from './render';
import { reducedMotion } from './senses';
import * as sfx from './sfx';

export type RevealData = { drawing: Shape; answer: Shape };

type Props = {
  px: number;
  nb: Shape[];
  nbNames?: string[];
  strokes: number[][];
  /** `time` = [down, up] in performance.now() ms for the stroke just added (replay timing). */
  /** `time`: performance.now() of every captured point of the new stroke, aligned with its points. */
  onStrokes: (next: number[][], time?: number[]) => void;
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
  const downAt = useRef(0);
  const ptTimes = useRef<number[]>([]);
  const [lifting, setLifting] = useState(false);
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
    // repaint once DM Sans is ready so the neighbour labels don't use a fallback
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

  const paint = () => {
    const cv = top.current;
    if (!cv) return;
    const ctx = setupCanvas(cv, px);
    const v = sheetView(px);
    ctx.clearRect(0, 0, px, px);
    if (reveal) return; // the reveal is the cut-paper SVG layer below
    const w = Math.max(2.2, px / 140);
    strokes.forEach((r, i) => pencil(ctx, r, v, { close: true, width: w, seed: i + 1 }));
    const p = live.current;
    if (p && p.length >= 4) {
      pencil(ctx, p, v, { width: w });
      // a faint dotted hint of how the line will close, and the pencil's endpoint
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
      ctx.save();
      ctx.fillStyle = C.pencil;
      ctx.strokeStyle = C.paper;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p[p.length - 2]! * v.k, p[p.length - 1]! * v.k, Math.max(3.5, w * 1.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  };

  // repaint when strokes/size change
  useEffect(() => {
    paint();
  });

  // Reveal: the drawing lifts off the printed map as a cut-paper piece (≤1.1 s), the real outline
  // inks in underneath, the piece settles onto it, then the result screen takes over.
  useEffect(() => {
    if (!reveal) return;
    if (instantRef.current || reducedMotion()) {
      stageRef.current?.('stamp');
      return;
    }
    setLifting(true);
    stageRef.current?.('ink');
    const t = window.setTimeout(() => {
      setLifting(false);
      stageRef.current?.('stamp');
    }, 1150);
    return () => window.clearTimeout(t);
  }, [reveal]);

  const toSheet = (e: RPointerEvent<HTMLCanvasElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * SHEET, ((e.clientY - r.top) / r.height) * SHEET];
  };

  const down = (e: RPointerEvent<HTMLCanvasElement>) => {
    if (locked || reveal) return;
    e.preventDefault();
    if (strokes.length >= MAX_RINGS) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    onFirstTouch();
    const p = toSheet(e);
    smooth.current = p;
    live.current = [Math.round(p[0]), Math.round(p[1])];
    downAt.current = performance.now();
    ptTimes.current = [downAt.current];
    lastPx.current = [e.clientX, e.clientY, performance.now()];
    sfx.pencil.start();
    paint();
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
        ptTimes.current.push(ev.timeStamp > 0 ? ev.timeStamp : performance.now());
      }
    }
    if (lastPx.current) {
      const [x, y, t] = lastPx.current;
      const now = performance.now();
      sfx.pencil.update(Math.hypot(e.clientX - x, e.clientY - y) / Math.max(4, now - t)); // CSS px per ms; silent when still
      lastPx.current = [e.clientX, e.clientY, now];
    }
    paint();
  };

  const up = () => {
    const pts = live.current;
    live.current = null;
    smooth.current = null;
    sfx.pencil.stop();
    if (!pts) return;
    if (pts.length >= 8 && ringArea(pts) >= MIN_AREA) {
      sfx.loopClose(); // click + haptic: the loop is closed and kept
      onStrokes([...strokes, pts], ptTimes.current.slice(0, pts.length / 2));
    } else {
      if (pts.length >= 8) onTooSmall();
      paint();
    }
  };

  const piece = lifting && reveal ? pieceGeometry(reveal, px) : null;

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
      {piece && reveal && (
        <>
          <svg className="lift-real" viewBox={`0 0 ${SHEET} ${SHEET}`} width={px} height={px} aria-hidden="true">
            <path d={pathData(reveal.answer)} pathLength={1} strokeWidth={2.4 / piece.k} />
          </svg>
          <svg
            className="lift-piece"
            viewBox={`0 0 ${SHEET} ${SHEET}`}
            width={px}
            height={px}
            style={{ transformOrigin: `${piece.ox}px ${piece.oy}px` }}
            aria-hidden="true"
          >
            <path className="piece-fill" d={piece.d} fillRule="evenodd" />
            <path className="piece-light" d={piece.d} transform={`translate(${-1 / piece.k} ${-1 / piece.k})`} strokeWidth={1.2 / piece.k} />
            <path className="piece-edge" d={piece.d} strokeWidth={1.5 / piece.k} />
          </svg>
        </>
      )}
      {ghost && <Ghost scale={px / 400} />}
    </div>
  );
};

const pieceGeometry = (r: RevealData, px: number) => {
  const [x0, y0, x1, y1] = bounds(r.drawing);
  const k = px / SHEET;
  return { d: pathData(r.drawing), k, ox: ((x0 + x1) / 2) * k, oy: ((y0 + y1) / 2) * k };
};

// A small loop in the middle of the sheet, where the gap is: it shows the gesture, not the shape.
const GHOST_PATH = 'M178,184 C190,166 220,166 228,184 C236,202 230,232 210,238 C190,244 170,232 168,212 C166,200 170,192 178,184 Z';

const Ghost = ({ scale }: { scale: number }) => (
  <div className="ghost" aria-hidden="true" style={{ transform: `scale(${scale})` }}>
    <svg viewBox="0 0 400 400" className="ghost-svg">
      <path d={GHOST_PATH} className="ghost-line" />
    </svg>
    <div className="ghost-pencil" style={{ offsetPath: `path('${GHOST_PATH}')` }}>
      <svg width="34" height="34" viewBox="0 0 34 34">
        <g transform="rotate(-38 17 17)">
          <rect x="14" y="2" width="6" height="22" fill={C.pencil} stroke={C.ink} strokeWidth="0.8" />
          <rect x="14" y="2" width="6" height="4" fill={C.ink} />
          <path d="M14,24 L17,31 L20,24Z" fill={C.paper} stroke={C.ink} strokeWidth="0.8" />
          <path d="M16.2,29 L17,31 L17.8,29Z" fill={C.pencil} />
        </g>
      </svg>
    </div>
  </div>
);
