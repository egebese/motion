import { arch, body, cycle, ease, hand, move, palm, post, seatFoot, sides, trail, travel, wave, world } from './support.mjs';

const seated = (id, title, description, duration, sample, loop) =>
  move('Seated scoot', 'Adventure', id, title, description, duration, sample, loop);
const down = (id, title, description, duration, sample, loop) =>
  move('Self-drag', 'Tactical', id, title, description, duration, sample, loop);

export const drags = [
  seated('scoot-crab', 'Crab retreat', 'Alternating rear posts and opposite feet carry the seat backwards.', 1.65, u => {
    const w = wave(u), load = wave(2 * u);
    const { pose: p } = body(travel(0, -.38, u), .157 + .018 * load, -62, -37, 5 * w, -9 * w, 7 * w, .035 * w);
    p.head = [6, -19 - 8 * w, -3 * w];
    p.hands = sides((s, i) => {
      const a = cycle(u, i * .5, .61, 0, -.38);
      return palm(s, [s * (.295 + .04 * a.lift), -.424 + a.z], s * 68, .096 * a.lift, a.planted);
    });
    p.feet = sides((s, i) => {
      const a = cycle(u, .55 - i * .5, .65, 0, -.38);
      return seatFoot(s, [s * .198, .46 + a.z], -18 * a.lift, s * 13, .09 * a.lift, a.planted);
    });
    return p;
  }, true),

  seated('scoot-hop', 'Two-palm hitch', 'Both hands reset together before a sharp lift pulls two trailing heels back.', 1.52, u => {
    const load = ease(u, .26, .42), hop = ease(u, .4, .77), lift = arch(hop);
    const { pose: p } = body(travel(0, -.245, hop), .132 + .087 * lift, -67, -39 - 20 * lift + 6 * (load - hop));
    p.head = [14 + 19 * (load - hop) - 13 * lift, 8, 0];
    p.hands = sides(s => post(p, s, u, [s * .31, -.34, s * 61], [s * .26, -.579, s * 95], .02, .34, .116, .1));
    p.feet = sides(s => seatFoot(s, [s * .16, .744 + s * .03 + .02 * lift], -52 - 15 * lift, s * 17, .03 * lift));
    return p;
  }),

  seated('scoot-guard', 'Guarded withdrawal', 'A tucked arm stays across the ribs while the other hand and one boot drive a diagonal retreat.', 2.08, u => {
    const push = ease(u, .23, .79), recoil = arch(ease(u, .73, 1));
    const { pose: p, shoulders } = body(travel(-.115, -.213, push), .137 + .029 * arch(push), -66, -41 - 9 * push + 6 * recoil, 4, -11, -9);
    const [x, y, z] = shoulders[0];
    p.head = [3 + 22 * recoil, 33 - 45 * ease(u, .04, .35), -10];
    p.hands = [hand(1, [x - .218, y + .035, z + .185], [-62, -71, 0], .56),
      post(p, -1, u, [-.37, -.534, -88], [-.46, -.755, -66], .78, 1)];
    p.feet = [seatFoot(1, [.16, .787], -64, 30), seatFoot(-1, world(p, -.264, .353), 0, -21, 0, true, .64)];
    return p;
  }),

  seated('scoot-swivel', 'Seat swivel', 'A fixed heel and rear palm form the hinge for a sweeping change of facing.', 1.88, u => {
    const turn = ease(u, .13, .88), sweep = ease(u, .04, .66);
    const { pose: p } = body(travel(.09, -.074, turn), .136 + .02 * arch(turn), -65, -44, 37 * turn, 11 * (sweep - turn), 5 * arch(turn));
    p.head = [6, 58 * ease(u, 0, .54) - 17 * turn, 0];
    p.hands = [post(p, 1, u, [.19, -.425, 88]), post(p, -1, u, [-.255, -.32, -40], [-.448, -.272, -51], .15, .62)];
    p.feet = [seatFoot(1, [.165 + .378 * sweep, .66 - .29 * sweep], -43 - 12 * sweep, 17 + 32 * sweep, .116 * arch(sweep)),
      seatFoot(-1, world(p, -.108, .535), -34, 3, 0, true)];
    return p;
  }),

  seated('scoot-side', 'Sideways scrape', 'A wide hand catch takes the weight while the knees fold to the other side.', 1.95, u => {
    const reach = ease(u, 0, .29), shift = ease(u, .24, .71), close = ease(u, .58, .98);
    const { pose: p } = body(travel(.288, .026, shift), .13 + .033 * arch(shift), -64, -45, -8 * shift, 13 * (reach - close), 11 * (reach - close));
    p.head = [10, 48 * reach - 33 * close, -8 * arch(shift)];
    p.hands = [post(p, 1, u, [.279, -.41, 52], [.509, -.37, 94], 0, .29), post(p, -1, u, [-.267, -.38, -66], [-.043, -.446, -34], .52, .94)];
    const tuck = ease(u, .52, .866);
    p.feet = sides(s => seatFoot(s, [s * .176 - .128 * arch(shift), .517 + .06 * s - .11 * tuck], -23 * (1 - tuck), 12 * s - 19 * shift, 0, tuck === 1, .36 + .6 * s * (1 - 2 * shift)));
    return p;
  }),

  seated('scoot-winch', 'Heel winch', 'Two heels draw the hips forward as the arms peel away from the floor.', 1.81, u => {
    const tuck = ease(u, .17, .8), reach = ease(u, .32, .91);
    const { pose: p, shoulders } = body(travel(.026, .265, tuck), .137, -70 + 34 * tuck, -51 + 58 * reach, 0, 7 * reach);
    p.head = [2 + 23 * arch(tuck), 9, 0];
    p.feet = sides(s => seatFoot(s, world(p, .185 * s, .704 + .04 * s), -28, s * 13, 0, true, .6));
    p.hands = sides((s, i) => {
      const a = ease(u, .12 + i * .11, .77 + i * .11), [x, y, z] = shoulders[i];
      return hand(s, [x + s * (.134 + .105 * arch(a)), y - .241 + .134 * a, z + .026 + .368 * a], [-14 - 59 * a, -s * 13, s * 12], .24 + .36 * a);
    });
    return p;
  }),

  seated('scoot-catch', 'Knockback catch', 'Skidding heels lead a backward slump that stops on spread palms and rebounds.', 1.58, u => {
    const fall = ease(u, .01, .4), bounce = ease(u, .39, .69), sit = ease(u, .66, 1);
    const { pose: p } = body(travel(-.066, -.214, fall), .137, -44 - 32 * fall + 18 * sit, -16 - 56 * fall + 21 * bounce + 20 * sit, 6, -12 * fall, -6 * (fall - sit));
    p.head = [9 - 39 * fall + 51 * bounce - 14 * sit, -22 * fall, -6];
    p.hands = sides((s, i) => {
      const t = ease(u, 0, .345 + i * .045);
      return palm(s, [s * (.349 + .085 * arch(t)), -.167 - .36 * t], s * (19 + 79 * t), .221 * (1 - t), t === 1 && fall === 1);
    });
    p.feet = sides(s => seatFoot(s, [.165 * s, .521 + (.195 + s * .035) * fall - .12 * sit], -51 * fall + 23 * sit, 23 * s, (.068 + s * .04) * arch(fall)));
    return p;
  }),

  seated('scoot-kick', 'Kick clear', 'One knee coils and shoots out, sending the seat back between planted hands.', 1.69, u => {
    const coil = ease(u, .02, .37), kick = ease(u, .38, .56), drop = ease(u, .56, .93), slide = ease(u, .42, .83);
    const { pose: p } = body(travel(.033, -.18, slide), .139 + .024 * (kick - drop), -59, -35 - 18 * (kick - drop), -8 * coil, 12 * (kick - drop), -6 * coil);
    p.head = [10 + 16 * (coil - kick), -11, 4];
    p.hands = sides(s => post(p, s, u, [s * .302, -.508 + s * .031, 76 * s]));
    p.feet = [seatFoot(1, world(p, .197, .42), 0, 19, 0, true), seatFoot(-1, [-.193, .58 - .29 * coil + .428 * kick], -24 - 34 * kick, -5, .19 * coil + .12 * kick - .31 * drop)];
    return p;
  }),

  down('drag-oar', 'Double-arm haul', 'A paired reach opens into a broad pull with both legs trailing behind.', 1.84, u => {
    const a = cycle(u, .024, .67, 0, .336), pull = wave(u - .08);
    const { pose: p, hips } = body(travel(0, .336, u), .151 + .014 * pull, 91, 77 + 8 * pull, 0, 0, 0, 0, .024 * wave(u - .5));
    p.head = [27 + 16 * a.lift, 6, 2];
    p.hands = sides(s => palm(s, [s * (.322 + .115 * a.lift), .801 + a.z], -s * 22, .095 * a.lift, a.planted));
    p.feet = sides((s, i) => trail(hips[i], s, 14 + 8 * i + 4 * wave(u - .19 * i), 0, .01 * a.lift));
    return p;
  }, true),

  down('drag-hook', 'One-arm hook', 'The left arm hooks outward for a crooked pull while the other hangs close to the flank.', 2.23, u => {
    const reach = ease(u, .025, .391), haul = ease(u, .375, .904);
    const { pose: p, hips, shoulders } = body(travel(.147, .192, haul), .15, 90, 81 - 12 * arch(haul), 9 * haul, 8 * (reach - haul), 13 * (reach - .52 * haul));
    const [x, y, z] = shoulders[1];
    p.head = [31 + 21 * arch(reach), 32 * reach - 44 * haul, 7];
    p.hands = [post(p, 1, u, [.3, .621, -15], [.416, .935, -44], .025, .391, .081, .155),
      hand(-1, [x - .06, .073, z - .266 + .058 * arch(haul)], [79, 16, -12], .52, [-1, y * .3, -.6])];
    p.feet = [trail(hips[0], 1, 36 + 21 * arch(haul), 1, .05 * arch(haul)), trail(hips[1], -1, 12, 4)];
    return p;
  }),

  down('drag-corkscrew', 'Corkscrew pull', 'A wide planted hand swings the shoulders around first, then the boots fan out behind.', 2.38, u => {
    const reach = ease(u, 0, .36), pull = ease(u, .21, .87), follow = ease(u, .47, 1);
    const { pose: p, hips } = body(travel(-.138, .144, pull), .162, 92, 75, -28 * pull, -14 * (reach - follow), -10 * arch(pull));
    p.head = [21, -47 * reach + 9 * follow, -4];
    p.hands = [post(p, 1, u, [.242, .76, 11], [-.14, 1.03, -46], .33, .71, .134),
      post(p, -1, u, [-.273, .767, 15], [-.644, .639, -24], 0, .31, .092)];
    p.feet = sides((s, i) => trail(hips[i], s, 18 + (i ? 47 * arch(follow) : 14 * pull), -24 * follow, .055 * i * arch(follow)));
    return p;
  }),

  down('drag-signal', 'Reach for help', 'A short pull stalls as an open hand rises, trembles and falls back to the floor.', 2.57, u => {
    const pull = ease(u, .035, .36), rise = ease(u, .265, .631), fall = ease(u, .765, .94), signal = rise - fall;
    const { pose: p, hips } = body(travel(.027, .174, pull), .149, 90, 78 - 17 * signal, 3, -6 * signal, 14 * signal);
    p.head = [22 - 31 * signal + 27 * fall, -25 * rise + 14 * fall, -6];
    p.hands = [post(p, 1, u, [.359, .865, -17]),
      hand(-1, [-.236 + .06 * signal, .061 + .476 * signal + .018 * wave(4 * u) * signal, .784 + .14 * signal + .114 * fall], [-90 - 40 * signal, 5, 0], .04 + .34 * fall)];
    p.feet = sides((s, i) => trail(hips[i], s, 12 + i * 19 + 10 * fall, 3));
    return p;
  }),

  down('drag-falter', 'Faltering pull', 'A long first pull gives way to a stunted second effort and a bowed head.', 2.8, u => {
    const long = ease(u, .07, .346), short = ease(u, .52, .652), collapse = ease(u, .632, .86);
    const { pose: p, hips } = body(travel(0, .21 * long + .093 * short, 1), .16 - .022 * collapse, 89, 73 - 9 * arch(short) + 17 * collapse, 0, 5 * (long - short), 7 * (short - collapse));
    p.head = [24 + 21 * long - 26 * short + 50 * collapse, -18 * collapse, -8 * collapse];
    p.hands = [post(p, 1, u, [.327, .929, -14], [.41, 1.036, 38], .63, .85, .049),
      post(p, -1, u, [-.248, .704, 23], [-.341, 1.105, 17], .296, .522, .117)];
    p.feet = sides((s, i) => trail(hips[i], s, 11 + 31 * i + 11 * arch(long) - 9 * collapse, 0, .026 * arch(short), 139));
    return p;
  }),

  down('drag-cast', 'Lateral cast', 'A far palm catches a sideways slide while a folded leg swings wide for balance.', 1.96, u => {
    const cast = ease(u, .03, .32), move = ease(u, .255, .76), recover = ease(u, .565, 1);
    const { pose: p, hips } = body(travel(.347, .011, move), .158, 91, 78 - 8 * arch(move), -4 * move, 11 * (cast - recover), 14 * (cast - recover));
    p.head = [18, 53 * cast - 48 * recover, 6 * arch(move)];
    p.hands = [post(p, 1, u, [.302, .752, 9], [.609, .639, 72], .03, .32, .087),
      post(p, -1, u, [-.268, .757, 16], [.097, .906, 49], .31, .73, .104, .024)];
    p.feet = [trail(hips[0], 1, 30 + 42 * (cast - recover), 0, .09 * arch(move), 129), trail(hips[1], -1, 21, -13 * arch(move))];
    return p;
  }),

  down('drag-rebuff', 'Rebuffed reach', 'A reach stops short and both hands shove the body back farther than it came.', 2.11, u => {
    const reach = ease(u, .025, .44), back = ease(u, .489, .827);
    const { pose: p, hips } = body(travel(0, .164 * reach - .318 * back, 1), .156 + .043 * arch(back), 90, 81 - 23 * arch(back), 0, 0, -6 * arch(reach));
    p.head = [31 + 20 * reach - 41 * back, 13 - 36 * back, 0];
    p.hands = sides((s, i) => post(p, s, u, [s * .258, .873, s * -13], [s * .329, .746, s * 18], .22 + i * .105, .395 + i * .1, .087));
    p.feet = sides((s, i) => trail(hips[i], s, 28 + 12 * s * reach + 26 * back, 0, .04 * arch(back), 132));
    return p;
  }),

  down('drag-prop', 'Pull to a prop', 'A low drag ends in an uneven press with one knee gathered alongside the waist.', 2.34, u => {
    const pull = ease(u, .09, .47), knee = ease(u, .3, .68), press = ease(u, .565, .923);
    const { pose: p, hips } = body(travel(-.041, .221, pull), .152 + .124 * press, 91 - 9 * press, 82 - 25 * press, -4, 10 * press, 7 * knee);
    p.head = [33 - 24 * press, -17 + 38 * press, -5];
    p.hands = [post(p, 1, u, [.263, .917, -9], [.265, .755, 34], .42, .631), post(p, -1, u, [-.34, .851, 34])];
    p.feet = [trail(hips[0], 1, 21 + 59 * knee, -4, .078 * arch(knee), 140 - 24 * knee), trail(hips[1], -1, 14, -4, .038 * press)];
    return p;
  })
];
