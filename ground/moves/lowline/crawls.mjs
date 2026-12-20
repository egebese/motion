import { arch, body, brace, cycle, ease, hand, kneel, move, palm, post, sides, trail, travel, wave, world } from './support.mjs';

const knees = (id, title, description, duration, sample, loop) =>
  move('Hands and knees', 'Adventure', id, title, description, duration, sample, loop);
const crawl = (id, title, description, duration, sample, loop) =>
  move('Low crawl', 'Stealth', id, title, description, duration, sample, loop);

export const crawls = [
  knees('crawl-diagonal', 'Diagonal trot', 'Opposing hands and knees exchange the weight beneath a level back.', 1.28, u => {
    const sway = wave(u), load = wave(2 * u);
    const { pose: p, hips } = body(travel(0, .446, u), .49 + .006 * load, 91, 87, 3 * sway, -6 * sway, 6 * sway, .031 * sway);
    p.head = [32 - 6 * load, 4 * sway, -2 * sway];
    p.hands = sides((s, i) => {
      const a = cycle(u, .5 * i, .594, 0, .446);
      return palm(s, [s * (.238 + .03 * a.lift), .603 + a.z], 9 * s, .12 * a.lift, a.planted);
    });
    p.feet = sides((s, i) => {
      const k = cycle(u, .55 - .5 * i, .592, 0, .446);
      return kneel(hips[i], s, s * (.066 + .113 * k.lift) - p.pelvis[0], .053 + k.z, .097 * k.lift, 8 * s * k.lift);
    });
    return p;
  }, true),

  knees('crawl-backout', 'Blind backout', 'A backward step opens the knees and folds both elbows as the head checks behind.', 2.19, u => {
    const look = ease(u, .02, .309), back = ease(u, .171, .829), reset = ease(u, .674, 1);
    const { pose: p, hips } = body(travel(-.051, -.297, back), .487, 90, 90 + 15 * arch(back), 5, -12 * (look - reset), -7 * arch(back));
    p.head = [32 - 13 * look + 18 * reset, -66 * look + 49 * reset, -13 * (look - reset)];
    p.hands = [post(p, 1, u, [.246, .532, 21], [.181, .274, 47], .448, .798), post(p, -1, u, [-.277, .57, -6], [-.361, .202, -57], .138, .51)];
    p.feet = sides((s, i) => {
      const step = ease(u, .106 + i * .333, .48 + i * .369);
      return kneel(hips[i], s, s * (.056 + .12 * step), .097 + .257 * (back - step), .132 * arch(step), -19 * s * step);
    });
    return p;
  }),

  knees('crawl-step-together', 'Step together', 'The leading palm reaches across the lane and the trailing knee gathers underneath.', 1.75, u => {
    const shift = wave(u - .25), gather = wave(2 * u);
    const { pose: p, hips } = body(travel(.318, .044, u), .49 + .007 * gather, 92, 85, 0, 5 * shift, 8 * shift, .028 * shift);
    p.head = [26, 43 + 4 * gather, 4];
    p.hands = sides((s, i) => {
      const a = cycle(u, .47 * i, .69, .318, .044);
      return palm(s, [s * .254 + a.x, .605 + a.z + (.115 - .173 * i) * a.lift], 26 + s * 12, (.132 - .053 * i) * a.lift, a.planted);
    });
    p.feet = sides((s, i) => {
      const a = cycle(u, .19 + .51 * i, .638, .318, .044);
      return kneel(hips[i], s, .087 * s + a.x - p.pelvis[0], .047 + a.z + .16 * a.lift, .054 * a.lift, 16 * a.lift);
    });
    return p;
  }, true),

  knees('crawl-sill', 'Over the sill', 'A lifted palm clears a high lip before a knee sweeps around it and lands.', 2.28, u => {
    const lead = ease(u, .06, .382), cross = ease(u, .213, .784), knee = ease(u, .497, .903);
    const { pose: p, hips } = body(travel(.032, .358, cross), .485, 90, 89 + 6 * arch(cross), 2, 6 * (lead - knee), 11 * arch(lead) - 7 * arch(knee));
    p.head = [49 - 29 * knee, 21 * (lead - knee), -7];
    p.hands = [post(p, 1, u, [.276, .541, 19], [.257, .931, 1], .06, .382, .253, .096),
      post(p, -1, u, [-.244, .646, -4], [-.198, 1.048, -20], .488, .817, .213, .078)];
    p.feet = [kneel(hips[0], 1, .085 + .187 * arch(knee), .06 + .187 * (knee - cross), .194 * arch(knee), 22 * arch(knee)),
      kneel(hips[1], -1, -.055, .074 + .303 * (ease(u, .126, .606) - cross), .147 * arch(cross))];
    return p;
  }),

  knees('crawl-swing-gate', 'Swing gate', 'The left hand stays down while the knees wheel around it into a new heading.', 2.16, u => {
    const turn = ease(u, .1, .879), step = ease(u, .21, .672);
    const { pose: p, hips } = body(travel(-.309, .17, turn), .487, 92, 87, 33 * turn, 8 * (step - turn), -5 * arch(turn));
    p.head = [29, 49 * ease(u, 0, .53) - 12 * turn, 2];
    p.hands = [post(p, 1, u, [.209, .572, 34]), post(p, -1, u, [-.296, .561, -3], [-.212, .842, 21], .21, .672, .176, .131)];
    p.feet = sides((s, i) => {
      const step = ease(u, .031 + i * .392, .487 + i * .409);
      return kneel(hips[i], s, .069 * s + .22 * (turn - step), .043 + .106 * step, .15 * arch(step), 36 * step);
    });
    return p;
  }),

  knees('crawl-fold', 'Fold under', 'The back drops between braced hands and the knees flare into a low sprawl.', 1.61, u => {
    const drop = ease(u, .125, .491), spread = ease(u, .232, .766), glance = ease(u, .603, 1);
    const { pose: p, hips } = body(travel(0, .092, drop), .483 - .309 * spread, 92, 87 + 27 * (drop - spread) - 9 * spread, 0, 0, 5 * glance);
    p.head = [27 + 32 * drop - 43 * glance, 32 * glance, 6 * glance];
    p.hands = sides(s => post(p, s, u, [s * .301, .69 + s * .029, s * 21]));
    p.feet = sides((s, i) => trail(hips[i], s, 91 - (42 - i * 19) * spread, 0, .049 * arch(spread), 138, 8 + 14 * spread));
    return p;
  }),

  knees('crawl-hush', 'Hush signal', 'The hips rock back over the shins as a hand rises beside the face with one finger extended.', 2.39, u => {
    const rock = ease(u, .095, .535) - ease(u, .716, .985), sign = ease(u, .154, .41) - ease(u, .701, .949);
    const { pose: p, hips, shoulders } = body(travel(0, -.139, rock), .489 - .072 * rock, 92 - 7 * rock, 89 - 19 * rock, 0, 4 * rock, -7 * rock);
    p.head = [31 - 17 * rock, 35 * sign, -5 * sign];
    const [x, y, z] = shoulders[1];
    p.hands = [post(p, 1, u, [.266, .533, 21]),
      hand(-1, [x + .116 * sign, y - .344 + .414 * sign, z + .099 + .117 * sign], [-47 - 124 * sign, 14, 0], [.65, .04, .89, .93, .93])];
    p.feet = sides((s, i) => kneel(hips[i], s, s * (.075 + .056 * rock), .05 + .169 * rock, .017 * rock, s * 8));
    return p;
  }),

  knees('crawl-bound', 'Bound and gather', 'A double hand throw stretches the back long before both knees spring forward together.', 1.44, u => {
    const reach = ease(u, .054, .351), surge = ease(u, .243, .709), gather = ease(u, .409, .84);
    const { pose: p, hips } = body(travel(0, .358, surge), .492 + .061 * arch(gather), 95, 91 + 14 * arch(gather), 0, 0, 0, 0, .046 * (reach - gather));
    p.head = [21 + 31 * arch(gather), 0, 0];
    p.hands = sides(s => post(p, s, u, [s * .206, .533, 3 * s], [s * .329, .899, 24 * s], .054, .351, .158, .068));
    p.feet = sides((s, i) => kneel(hips[i], s, s * (.062 + .052 * arch(gather)), .062 + .322 * (gather - surge), .198 * arch(gather), -s * 8));
    return p;
  }),

  crawl('creep-spider', 'Spider crawl', 'Wide alternate knee folds drive a continuous reach just above the floor.', 1.76, u => {
    const sway = wave(u), lift = wave(2 * u);
    const { pose: p, hips } = body(travel(0, .454, u), .203 + .018 * lift, 91, 76 - 4 * lift, -6 * sway, 12 * sway, 8 * sway, .041 * sway);
    p.head = [20 - 6 * lift, 3 * sway, 0];
    p.hands = sides((s, i) => {
      const a = cycle(u, .5 * i, .567, 0, .454);
      return palm(s, [s * (.307 + .107 * a.lift), .762 + a.z], -18 * s, .112 * a.lift, a.planted);
    });
    p.feet = sides((s, i) => {
      const a = cycle(u, .54 - .5 * i, .548, 0, .454);
      return brace(hips[i], s, [s * (.247 + .113 * a.lift), -.572 + a.z], 14 * s, 116 + 12 * a.lift, .092 * a.lift, a.planted);
    });
    return p;
  }, true),

  crawl('creep-inchworm', 'Inchworm', 'The toes draw forward, the hips arch up and a paired reach unfolds the body.', 1.94, u => {
    const draw = ease(u, .041, .316), archUp = ease(u, .142, .435), press = ease(u, .46, .844);
    const h = archUp - press;
    const { pose: p, hips } = body(travel(0, .252, press), .172 + .153 * h, 90 + 16 * h, 76 + 21 * h);
    p.head = [24 + 24 * h, 0, 0];
    p.hands = sides(s => post(p, s, u, [s * .319, .743, -11 * s], [s * .233, 1.043, 13 * s], .451, .765, .085, .098));
    p.feet = sides((s, i) => brace(hips[i], s, world(p, s * .197, -.706 + .252 * draw), 9 * s, 121, .089 * arch(draw), draw === 0 || draw === 1));
    return p;
  }),

  crawl('creep-freeze', 'Freeze mid-reach', 'A lifted hand stops in the air as the head turns, then lands to start a sudden dash.', 2.66, u => {
    const start = ease(u, .03, .226), listen = ease(u, .204, .385) - ease(u, .533, .679), go = ease(u, .619, .843), end = ease(u, .738, .988);
    const { pose: p, hips } = body(travel(.047 * end, .084 * start + .248 * go, 1), .219 - .046 * listen, 89, 80 + 6 * listen - 10 * arch(go), 0, 4 * listen, -11 * (start - go));
    p.head = [17 + 8 * listen, -57 * listen + 16 * go, 4];
    p.hands = [palm(1, world(p, .293 + .074 * (start - go), .647 + .184 * start + .141 * go), 13 - 38 * start, .122 * (start - go), start === 0 || go === 1),
      post(p, -1, u, [-.29, .859, 23], [-.252, 1.17, 7], .761, .957, .146)];
    p.feet = [trail(hips[0], 1, 21 + 48 * end, 2, .092 * arch(end)), trail(hips[1], -1, 49 + 21 * start - 46 * go, 0, .083 * arch(start), 124)];
    return p;
  }),

  crawl('creep-slalom', 'Slalom crawl', 'Hips and shoulders trace opposing curves while the palms weave through a narrow channel.', 2.47, u => {
    const sway = wave(u), counter = wave(u - .19);
    const { pose: p, hips } = body(travel(0, .383, u), .169, 91, 80, -13 * counter, 19 * counter - 9 * sway, 12 * sway, .111 * sway);
    p.head = [23, -18 * counter, -4 * sway];
    p.hands = sides((s, i) => {
      const a = cycle(u, .158 + .5 * i, .586, 0, .383);
      return palm(s, [s * (.204 + .171 * a.lift), .807 + a.z - .062 * a.lift], -s * 28, .094 * a.lift, a.planted);
    });
    p.feet = sides((s, i) => trail(hips[i], s, 31 + 21 * s * counter, 11 * sway, .043 * (1 - s * sway), 134, 12 + 15 * s * sway));
    return p;
  }, true),

  crawl('creep-reverse', 'Reverse scuttle', 'Quick tucked toe steps alternate with backward palm sweeps beneath the chest.', 1.63, u => {
    const sway = wave(u + .173);
    const { pose: p, hips } = body(travel(-.139, -.349, u), .251 + .019 * wave(2 * u), 94, 81, -6 * sway, 5, -9 * sway);
    p.head = [38 + 9 * sway, -24, 3];
    p.hands = sides((s, i) => {
      const a = cycle(u, .24 + .5 * i, .622, -.139, -.349);
      return palm(s, [s * .357 + a.x, .658 + a.z], s * 36, .088 * a.lift, a.planted);
    });
    p.feet = sides((s, i) => {
      const a = cycle(u, .5 * i, .607, -.139, -.349);
      return brace(hips[i], s, [s * (.208 + .14 * a.lift) + a.x, -.474 + a.z], 15 * s, 112, .098 * a.lift, a.planted);
    });
    return p;
  }, true),

  crawl('creep-sidle', 'Underpass sidle', 'A single tucked knee stays wide as the torso travels sideways under an overhang.', 2.45, u => {
    const open = ease(u, .02, .271), shift = ease(u, .193, .806), close = ease(u, .633, .98);
    const { pose: p, hips } = body(travel(-.407, .012, shift), .159, 89, 84, -5 * shift, 7 * close, -8 * (open - close));
    p.head = [33, -47 * open + 29 * close, 6];
    p.hands = [post(p, 1, u, [.279, .674, -15], [-.141, .806, -37], .352, .739, .066, -.071),
      post(p, -1, u, [-.332, .67, -29], [-.681, .719, -56], .032, .376, .079)];
    p.feet = [brace(hips[0], 1, world(p, .193 - .407 * close, -.569), 5, 122, .078 * arch(close), close === 0 || close === 1),
      trail(hips[1], -1, 46 + 33 * (open - close), -4, .061 * arch(open), 122, 34)];
    return p;
  }),

  crawl('creep-kneel', 'Gather to all fours', 'One knee slides up, the chest rises and the trailing leg folds in beneath the hips.', 2.42, u => {
    const tuck = ease(u, .04, .392), push = ease(u, .31, .825), finish = ease(u, .592, .96);
    const { pose: p, hips } = body(travel(0, .149, push), .17 + .313 * push, 89, 79 + 9 * push, 0, 4 * (tuck - finish), 8 * (tuck - finish));
    p.head = [28 + 20 * arch(push) - 7 * finish, 16 * tuck - 24 * finish, 3];
    p.hands = [post(p, 1, u, [.305, .802, -14], [.24, .709, 8], .098, .308), post(p, -1, u, [-.286, .771, -3])];
    p.feet = [trail(hips[0], 1, 29 + 87 * tuck, 0, .091 * arch(tuck), 133, 8), trail(hips[1], -1, 15 + 98 * finish, 0, .133 * arch(finish), 138, 5)];
    return p;
  }),

  crawl('creep-dip', 'Duck through', 'The chest sinks first, the hips follow through the gap and the body unfolds on the far side.', 2.51, u => {
    const duck = ease(u, .02, .256), flatten = ease(u, .148, .431), out = ease(u, .597, .86), rise = ease(u, .716, .978), cross = ease(u, .12, .923);
    const { pose: p, hips } = body(travel(0, .503, cross), .336 - .182 * (flatten - rise), 92, 78 + 22 * (duck - flatten) + 7 * (flatten - out) - 16 * (out - rise), 0, 0, 4 * wave(u));
    p.head = [18 + 34 * (duck - out), 19 * (flatten - out), -7 * (duck - out)];
    p.hands = [post(p, 1, u, [.301, .697, 19], [.221, 1.178, -11], .171, .492, .061), post(p, -1, u, [-.262, .822, 5], [-.316, 1.224, -21], .526, .873, .145)];
    p.feet = sides((s, i) => trail(hips[i], s, 68 - (36 + 12 * s) * (flatten - rise), 0, .119 * arch(ease(u, .317 + i * .243, .663 + i * .287)), 124, 19));
    return p;
  })
];
