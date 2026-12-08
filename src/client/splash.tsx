import './index.css';

import { context, requestExpandedMode } from '@devvit/web/client';
import { StrictMode, useEffect, useState, type MouseEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { CardResponse } from '../shared/api';
import { isDayKey, kindLabel, MODE_LABEL, prettyDay, puzzleFor, todayKey } from '../shared/day';
import { api, readChallenge } from './lib';
import { MiniComposite } from './Panels';
import { Compass } from './Sheet';

const postDay = (): string => {
  const data = context?.postData as { day?: unknown } | undefined;
  return isDayKey(data?.day) ? data.day : todayKey();
};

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
  const y = card?.yesterday;

  return (
    <main className="card">
      <header className="masthead">
        <span className="brand">Doodle Atlas</span>
        <span className="plate">
          No. {p.number} · {prettyDay(p.day)}
        </span>
      </header>

      <div className="card-body">
        <div className="card-frame" aria-hidden="true">
          <Compass size={34} />
          <span className="frame-q">?</span>
        </div>
        <div className="card-copy">
          <h1 className="display">
            Draw <em>{p.shape.name}</em> from memory
          </h1>
          <p className="small muted">
            {kindLabel(p.shape)} · <span className={`chip chip-${p.mode}`}>{MODE_LABEL[p.mode].title}</span>
          </p>
          {challenge && card?.myScore == null && (
            <p className="small challenge">
              <b>{challenge.from ? `u/${challenge.from}` : 'A friend'}</b> matched <b>{challenge.score}%</b>. Beat it?
            </p>
          )}
          <p className="small">
            {!card
              ? ' '
              : card.players === 0
                ? 'Nobody has drawn it yet. Be the first.'
                : `${card.players} drew it${card.avg !== null ? ` · Reddit's average ${Math.round(card.avg)}%` : ''}`}
          </p>
        </div>
      </div>

      <button className="btn primary wide" onClick={play}>
        {card?.myScore != null ? `You: ${Math.round(card.myScore)}% · See Reddit's ${p.shape.name} →` : 'Draw it →'}
      </button>

      {y && y.players > 0 && (
        <div className="card-yesterday">
          <MiniComposite px={56} mode={y.mode} answer={y.answer} drawings={y.drawings} />
          <p className="small muted">
            Yesterday, {y.players} of you drew <em>{y.name}</em> like this.
          </p>
        </div>
      )}
    </main>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Splash />
  </StrictMode>
);
