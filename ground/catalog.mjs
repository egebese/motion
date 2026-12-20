import {originals} from './legacy.mjs';
import {moves as ranger} from './moves/ranger.mjs';
import {moves as lowline} from './moves/lowline.mjs';
import {moves as arena} from './moves/arena.mjs';

// Freeze by the stable public id, independent of gallery order and scores.
export function split(id) {
  let h=2166136261;
  for(const ch of id) h=Math.imul(h^ch.charCodeAt(0),16777619);
  return !originals.some(m=>m.id===id) && (h>>>0)%5===0 ? 'holdout':'development';
}
export const moves=[...originals,...ranger,...lowline,...arena];
