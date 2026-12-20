import { powers } from './arena/powers.mjs';
import { melee, fighting } from './arena/duel.mjs';
import { sport } from './arena/sport.mjs';
import { dance } from './arena/dance.mjs';
import { adventure } from './arena/adventure.mjs';

export const moves = [...powers, ...melee, ...fighting, ...sport, ...dance, ...adventure];
