import { useState, type CSSProperties } from 'react';
import type { AtlasEntry } from '../shared/api';
import { accentVars, plateNumber } from '../shared/day';
import { PlatePiece } from './Panels';
import mascot from './assets/mascot.webp';

/** The pencil mascot sticker, for the first-time how-to and empty states. */
export const Mascot = ({ size = 64, hidden = false }: { size?: number; hidden?: boolean }) => (
  <img className="mascot" src={mascot} alt="" width={size} height={size} draggable={false} style={hidden ? { visibility: 'hidden' } : undefined} />
);

/**
 * Collectible "country card of the day". Gouache card art (FLUX.2-pro, one per country,
 * see explore/flux-round6/NOTES.md) lives in ./assets/cards/<shape id>.webp and is picked up
 * at build time. The art's own "%"/"No." slots are covered by a label strip drawn in code,
 * so the numbers on a card are always the player's real score and the real plate number.
 * Countries without art get a generic paper frame around the player's own cut-paper plate.
 */
const ART = import.meta.glob('./assets/cards/*.webp', { eager: true, query: '?url', import: 'default' });
export const cardArt = (id: string): string | undefined => ART[`./assets/cards/${id}.webp`];

const pct = (s: number) => `${Math.round(s)}%`; // scores are stored 0–100

export const CountryCard = ({ e, w, score = true, lift = false }: { e: AtlasEntry; w: number; score?: boolean; lift?: boolean }) => {
  const art = cardArt(e.id);
  const number = plateNumber(e.day);
  return (
    <figure className={`country-card${art ? ' has-art' : ''}${lift ? ' lift' : ''}`} style={{ ...accentVars(e.day), width: w, fontSize: w / 16 } as CSSProperties} aria-label={`${e.name} card, No. ${number}${score ? `, ${pct(e.score)}` : ''}`}>
      {art ? (
        <img src={art} alt="" draggable={false} />
      ) : (
        <div className="cc-blank">
          <b className="cc-name">{e.name}</b>
          <div className="cc-sea">
            <PlatePiece e={e} px={Math.round(w * 0.74)} />
          </div>
        </div>
      )}
      <figcaption className="cc-strip">
        <span className="cc-score">{score ? pct(e.score) : e.name}</span>
        <span className="cc-no">No. {number}</span>
      </figcaption>
    </figure>
  );
};

/** Your atlas as a hand of cards: one per day played, newest on top. Tap a card to pull it out. */
export const CardFan = ({ entries, w }: { entries: AtlasEntry[]; w: number }) => {
  const [pick, setPick] = useState<string | null>(null);
  const hand = [...entries].sort((a, b) => (a.day < b.day ? -1 : 1)).slice(-7);
  if (!hand.length) return null;
  const n = hand.length;
  const cw = Math.round(Math.min(150, w * 0.4));
  const spread = Math.min(12, 48 / Math.max(1, n - 1));
  // keep the whole hand (rotated corners included) inside the panel width
  const step = Math.min(cw * 0.55, (w - cw * 1.75) / Math.max(1, n - 1));
  return (
    <div className="card-fan" style={{ height: Math.round(cw * 1.333 + 60) }} role="list" aria-label={`${entries.length} cards collected`}>
      {hand.map((e, i) => {
        const mid = (n - 1) / 2;
        const rot = n === 1 ? -3 : (i - mid) * spread;
        const x = (i - mid) * step;
        const y = Math.abs(i - mid) * Math.abs(i - mid) * 2.2;
        const on = pick === e.day;
        return (
          <button
            key={e.day}
            role="listitem"
            className={`fan-card${on ? ' on' : ''}`}
            style={{ transform: `translateX(calc(-50% + ${x}px)) translateY(${on ? y - 26 : y}px) rotate(${on ? 0 : rot}deg)`, zIndex: on ? 99 : i }}
            onClick={() => setPick(on ? null : e.day)}
          >
            <CountryCard e={e} w={cw} />
          </button>
        );
      })}
    </div>
  );
};
