import { drags } from './lowline/drags.mjs';
import { crawls } from './lowline/crawls.mjs';
import { sights } from './lowline/sights.mjs';

export const moves = [...drags, ...crawls, ...sights];
