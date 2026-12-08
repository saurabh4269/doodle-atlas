import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState, type CSSProperties, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { CardResponse } from '../shared/api';
import { accentVars, artFrameFor, isDayKey, MODE_LABEL, puzzleFor, stampDay, todayKey } from '../shared/day';
import art from './assets/cut-paper.webp';
import { api, readChallenge } from './lib';
import { cardArt } from './cards';
import { Arrow, MiniComposite } from './Panels';

// Where to look inside each card's painting (background-position): a landmark-rich patch inside the land.
const FOCUS: Record<string, string> = { france: '52% 50%', italy: '42% 30%', texas: '48% 44%' };
const focusFor = (id: string) => FOCUS[id] ?? '50% 45%';

const postDay = (): string => {
  const data = context?.postData as { day?: unknown } | undefined;
  return isDayKey(data?.day) ? data.day : todayKey();
};

// The inline feed card: no drawing and no scrolling here (scroll-trap guidance). One action opens the game.
const Splash = () => {
  const p = puzzleFor(postDay());
  const [card, setCard] = useState<CardResponse | null>(null);
  // Arrived from a friend's challenge link (and it isn't your own)?
  const [challenge] = useState(() => {
    const c = readChallenge(p.day);
    return c && c.from && c.from.toLowerCase() === context?.username?.toLowerCase() ? null : c;
  });

  useEffect(() => {
    api<CardResponse>('/api/card').then(setCard).catch(() => setCard(null));
  }, []);

  const play = (e: MouseEvent<HTMLButtonElement>) => requestExpandedMode(e.nativeEvent, 'game');
  // Open straight onto the crowd map and play the replay (the game reads this once).
  const watch = (e: MouseEvent<HTMLButtonElement>) => {
    try {
      localStorage.setItem('mm:intent', 'watch');
    } catch {
      // storage blocked: the game just opens normally
    }
    requestExpandedMode(e.nativeEvent, 'game');
  };
  const y = card?.yesterday;
  const played = card?.myScore != null;
  const archive = p.day !== todayKey();
  const frame = artFrameFor(p.day);
  const cover = cardArt(p.id);

  const yesterday = (where: 'below' | 'beside') =>
    y && y.players > 0 && y.drawings.length > 0 && (
        <div className={`card-yesterday y-${where}`}>
          <MiniComposite px={46} mode={y.mode} answer={y.answer} drawings={y.drawings} />
          <div>
            <span className="eyebrow-sm">Yesterday’s crowd drawing</span>
            <span className="y-name">
              Reddit’s {y.name} <small className="y-count">· {y.players === 1 ? '1 drawing' : `${y.players} drawings`}</small>
            </span>
          </div>
        </div>
      );

  return (
    <main className="card" style={accentVars(p.day) as CSSProperties}>
      <header className="masthead">
        <span className="brand">Doodle Atlas</span>
        <span className="date">
          <span className="plate-tag">
            No. {p.number}
          </span>
          <span className="stamp">
            {stampDay(p.day)}
            {archive && <small className="arch">archive</small>}
          </span>
        </span>
      </header>

      <div className="card-main">
        <div className="card-art">
          {cover ? (
            // the day's country card, zoomed into its painted interior: landmarks and texture, never the outline
            <div className="cover-crop" role="img" aria-label={`${p.shape.name} card art`} style={{ backgroundImage: `url(${cover})`, backgroundPosition: focusFor(p.id) }} />
          ) : (
            <img src={art} alt="" draggable={false} style={{ objectPosition: `50% ${frame.y}`, transform: frame.mirror ? 'scaleX(-1)' : undefined }} />
          )}
        </div>
        <div className="card-copy">
          <h1 className="display">
            Draw {p.shape.name}
            <br />
            from memory.
          </h1>
          <p className="card-mode">{MODE_LABEL[p.mode].feed}</p>
          {challenge && !played ? (
            <p className="card-challenge">
              <b>{challenge.from ? `u/${challenge.from}` : 'A friend'}</b> matched <b>{challenge.score}%</b>. Beat it?
            </p>
          ) : (
            card && (
              <p className="card-meta">
                {card.players === 0
                  ? 'Nobody has drawn it yet.'
                  : `${card.players} drew it${card.avg !== null ? ` · average ${Math.round(card.avg)}%` : ''}${played ? '' : '. Draw yours, then watch Reddit draw it.'}`}
              </p>
            )
          )}
          {yesterday('beside')}
        </div>
      </div>

      {/* Only when yesterday has real drawings; otherwise the slot doesn't exist. Desktop shows it in the text column. */}
      {yesterday('below')}

      <button className="btn primary wide cta" onClick={play}>
        <span className="cta-label">{played ? `${Math.round(card!.myScore!)}% · See Reddit’s ${p.shape.name}` : `Draw ${p.shape.name}`}</span>
        <Arrow />
      </button>
      {played && card && card.players > 0 && (
        <button className="btn outline wide cta-watch" onClick={watch}>
          ▶ Watch Reddit draw ({card.players})
        </button>
      )}
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
