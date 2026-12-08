import type { AtlasEntry } from '../shared/api';
import { PlatePiece } from './Panels';

/**
 * Collectible "country card of the day". Card art (gouache, one per country) is
 * dropped into ./assets/cards/<shape id>.webp and picked up at build time.
 * Days without art get a paper card built from the player's own plate, so every
 * play still earns a card.
 */
const ART = import.meta.glob('./assets/cards/*.webp', { eager: true, query: '?url', import: 'default' });
export const cardArt = (id: string): string | undefined => ART[`./assets/cards/${id}.webp`];

export const CountryCard = ({ e, number, w }: { e: AtlasEntry; number: number; w: number }) => {
  const art = cardArt(e.id);
  return (
    <figure className="country-card" style={{ width: w }}>
      {art ? <img src={art} alt="" /> : <PlatePiece e={e} px={w - 16} />}
      <figcaption>
        <b>{e.name}</b>
        <span>No. {number}</span>
      </figcaption>
    </figure>
  );
};
