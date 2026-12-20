import { arch, body, brace, cycle, ease, hand, move, offset, palm, post, rad, sides, trail, travel, wave, world } from './support.mjs';

const sight = (id, title, description, duration, sample, loop) =>
  move('Prone aim', 'FPS', id, title, description, duration, sample, loop, 'rifle');
const traverse = (id, title, description, duration, sample, loop) =>
  move('Prone traverse', 'Tactical', id, title, description, duration, sample, loop, 'rifle');

// Both wrists share the same sight line. The forehand rides the prop unless
// the action explicitly peels it off for a signal or a weight-bearing post.
function sightLine(rig, yaw, elevation, depth = .153, height = 0, cant = 0) {
  const { pose: p, shoulders: [l, r] } = rig;
  const up = Math.sin(elevation * rad), forward = Math.cos(elevation * rad);
  const [dx, dz] = offset(0, forward, yaw);
  p.aim = [dx, up, dz];
  p.head = [14 - elevation * .68, yaw, cant * .44 - 6];
  const [x, z] = offset(-.118, depth * forward, yaw);
  const grip = [(l[0] + r[0]) * .5 + x, .5 * (l[1] + r[1]) + .022 + depth * up + height, .5 * (l[2] + r[2]) + z];
  const [mx, mz] = offset(.09, .22 * forward, yaw);
  const under = [grip[0] + mx, grip[1] + .22 * up, grip[2] + mz];
  p.hands = [hand(1, under, [-90 - elevation, yaw, cant], .69, [1, -.21, -.47]),
    hand(-1, grip, [-85 - elevation, yaw, cant], [.91, .42, .94, .94, .89], [-1, -.22, -.45])];
  return p;
}

// Carry the free hand into or away from its grip on a curved path.
function release(p, target, amount) {
  const fore = p.hands[0];
  if (amount === 1) { p.hands[0] = target; return; }
  for (const key of ['p', 'rot', 'pole']) {
    for (let i = 0; i < 3; i++) fore[key][i] += (target[key][i] - fore[key][i]) * amount;
  }
  fore.p[0] += .096 * arch(amount);
  fore.p[1] += .042 * arch(amount);
  fore.curl += (target.curl - fore.curl) * amount;
}

export const sights = [
  sight('prone-arc', 'Watch arc', 'A long sweep lingers at each edge while the chest rolls between splayed boots.', 3.84, u => {
    const scan = wave(u - .25), shift = wave(u - .333);
    const rig = body([0, 0, 0], .16, 90, 75 + 3 * wave(u * 2), 7 * shift, 13 * scan, -9 * shift, .042 * shift);
    const p = sightLine(rig, 32 * scan, 3 * wave(u * 2), .153, 0, 9 * shift);
    p.feet = sides((s, i) => brace(rig.hips[i], s, [s * .262, -.649 + s * .081], s * 17));
    return p;
  }, true),

  sight('prone-climb', 'Rising target', 'A steep upward track lifts the shoulders and draws a knee up alongside the body.', 2.45, u => {
    const track = ease(u, .07, .82), rise = ease(u, .27, .91), knee = ease(u, .09, .56);
    const rig = body([0, 0, 0], .153 + .038 * rise, 91, 82 - 25 * rise, -4, 12 * track, 8 * knee);
    const p = sightLine(rig, -19 + 39 * track, -4 + 39 * track - 4 * rise, .165 - .064 * rise, -.035 * rise, 11 * rise);
    p.feet = [trail(rig.hips[0], 1, 21 + 51 * knee, -4, .11 * arch(knee), 139 - 23 * knee), brace(rig.hips[1], -1, [-.223, -.71], -9)];
    return p;
  }),

  sight('prone-decline', 'Below the ledge', 'The torso inches forward over fixed toes and tips the sight line downward in two stages.', 2.23, u => {
    const creep = ease(u, .02, .625), dip = ease(u, .129, .429), follow = ease(u, .589, .941);
    const rig = body(travel(.028, .131, creep), .17 + .031 * creep, 88, 65 + 6 * dip - 7 * follow, 3, 5 * follow, -7 * dip);
    const p = sightLine(rig, 9 + 12 * follow, 4 - 15 * dip - 17 * follow, .133 + .043 * creep, .047 * follow, -8 * dip);
    p.feet = sides((s, i) => brace(rig.hips[i], s, world(p, s * .23, -.546 + s * .037), s * 13, 114));
    return p;
  }),

  sight('prone-switch', 'Double take', 'A false start to the right breaks into a sharp left snap with a small overshoot.', 1.81, u => {
    const fake = ease(u, .014, .264), snap = ease(u, .323, .542), settle = ease(u, .55, .829), shift = ease(u, .383, .763);
    const rig = body(travel(.075, -.044, shift), .159, 89, 76 - 9 * arch(snap), -7 * fake + 18 * shift, -5 * fake + 14 * snap, 12 * fake - 21 * shift);
    const p = sightLine(rig, -24 * fake + 62 * snap - 12 * settle, 4 - 7 * arch(snap), .163 - .069 * arch(snap), .039 * arch(snap), -9 * shift);
    p.feet = [brace(rig.hips[0], 1, world(p, .173, -.707), 8), trail(rig.hips[1], -1, 39 + 23 * fake - 37 * shift, -8, .075 * arch(shift))];
    return p;
  }),

  sight('prone-pulse', 'Pulse recoil', 'A single flash kicks the shoulders back before a dipping barrel settles on line.', 1.67, u => {
    const kick = ease(u, .32, .385), returnToLine = ease(u, .391, .741), recoil = kick - returnToLine, dip = arch(ease(u, .483, .955));
    const rig = body([0, 0, 0], .153 + .013 * recoil, 90, 77 - 7 * recoil + 4 * dip, -3, 6 - 4 * recoil, -6 - 8 * recoil, 0, -.048 * recoil);
    const p = sightLine(rig, 4 - 5 * recoil + dip, 2 + 14 * recoil - 4 * dip, .154 - .053 * recoil, 0, -6 * recoil);
    p.fire = 1 - ease(u, .33, .408);
    if (u < .32) p.fire = 0;
    p.head[0] += 9 * recoil;
    p.feet = [brace(rig.hips[0], 1, [.302, -.497], 21), trail(rig.hips[1], -1, 15 + 6 * recoil, 0, .031 * recoil)];
    return p;
  }),

  sight('prone-check-six', 'Over-shoulder check', 'The free palm presses down and one shoulder rolls up for a glance backward.', 2.61, u => {
    const postHand = ease(u, .038, .269) - ease(u, .763, .962), turn = ease(u, .184, .472) - ease(u, .607, .893);
    const rig = body([0, 0, 0], .16 + .039 * turn, 90, 78 - 17 * turn, -6 * turn, -14 * turn, 23 * turn);
    const p = sightLine(rig, -4 - 23 * turn, 1 + 6 * turn, .156 + .065 * turn, -.082 * turn, -26 * turn);
    p.head = [16 - 14 * turn, -4 - 82 * turn, -6 - 17 * turn];
    release(p, palm(1, [.306, .666], 23), postHand);
    p.feet = [brace(rig.hips[0], 1, [.241, -.621], 12), trail(rig.hips[1], -1, 29 + 37 * turn, -6, .067 * arch(turn), 125)];
    return p;
  }),

  sight('prone-mark', 'Mark the flank', 'An outstretched finger traces a separate direction while the rifle tips across the other shoulder.', 2.13, u => {
    const open = ease(u, .051, .351) - ease(u, .699, .928), point = ease(u, .156, .494) - ease(u, .591, .833);
    const rig = body([0, 0, 0], .154, 90, 77 - 11 * open, 0, 7 * open, -11 * open);
    const p = sightLine(rig, -5 - 17 * open, 3 + 9 * open, .159 + .028 * open, -.071 * open, -21 * open);
    const [x, y, z] = rig.shoulders[0];
    release(p, hand(1, [x + .316 * point, y + .091 * point, z + .302 + .069 * point], [-96, 38 + 19 * point, 0], .87), open);
    p.hands[0].curl = [.48, .63 * (1 - open), .82, .92, .92];
    p.head[1] += 81 * point;
    p.feet = sides((s, i) => brace(rig.hips[i], s, [s * .2, -.654 + s * .087], s * 12));
    return p;
  }),

  sight('prone-shoulder', 'Shoulder from rest', 'A low one-handed carry rises into a two-handed sight picture as the loose boot plants.', 1.95, u => {
    const set = ease(u, .052, .439), grip = ease(u, .306, .648), draw = ease(u, .482, .93);
    const rig = body(travel(-.038, .045, set), .149, 90, 83 - 13 * grip + 6 * draw, -4, 12 * draw, 11 - 17 * draw);
    const p = sightLine(rig, -23 + 31 * draw, 16 - 15 * draw, .288 - .143 * draw, -.114 + .123 * draw, -34 + 32 * draw);
    p.head = [36 - 21 * draw, 9, -6 * draw];
    release(p, post(p, 1, u, [.355, .73, 21]), 1 - grip);
    p.feet = [brace(rig.hips[0], 1, world(p, .223, -.686), 13), brace(rig.hips[1], -1, world(p, -.167 - .162 * set, -.697 + .203 * set), -8 - 13 * set, 132 - 19 * set, .122 * arch(set), set === 1)];
    return p;
  }),

  traverse('prone-compass', 'Compass pivot', 'The chest stays near one point as the hips arc around and the legs swing to a new bearing.', 2.64, u => {
    const turn = ease(u, .077, .821), boot = ease(u, .257, .809), gather = ease(u, .607, .957);
    const yaw = 41 * turn, [x, z] = offset(0, -.502, yaw);
    const rig = body([x, 0, .502 + z], .167, 90, 73, yaw, 7 * (turn - gather), 11 * arch(turn));
    const p = sightLine(rig, 49 * turn - 8 * gather, 3 - 6 * arch(turn), .14, 0, 9 * arch(turn));
    p.feet = [brace(rig.hips[0], 1, world(p, .197 - .632 * gather, -.56 - .095 * gather), 19 + 38 * gather, 119, .108 * arch(gather), gather === 0 || gather === 1),
      trail(rig.hips[1], -1, 34 + 29 * arch(boot), 41 * boot, .095 * arch(boot), 134)];
    return p;
  }),

  traverse('prone-toe-drive', 'Toe drive', 'Two alternating toe pushes move the hips forward while the sight line stays level.', 2.08, u => {
    const sway = wave(u), load = wave(u * 2);
    const rig = body(travel(0, .303, u), .176 + .014 * load, 91, 75 + 3 * load, -6 * sway, 6 * sway, 7 * sway, .031 * sway, .017 * load);
    const p = sightLine(rig, 2, 1, .155 - .015 * load, -.008 * load, -4 * sway);
    p.feet = sides((s, i) => {
      const a = cycle(u, i * .5, .664, 0, .303);
      return brace(rig.hips[i], s, [s * (.251 + .079 * a.lift), -.572 + a.z], s * 16, 113 + 18 * a.lift, .111 * a.lift, a.planted);
    });
    return p;
  }, true),

  traverse('prone-ratchet', 'Palm ratchet', 'A wide left reach ratchets the body forward as the rifle rides high on the far side.', 1.87, u => {
    const swing = cycle(u, .043, .671, 0, .297), boot = cycle(u, .502, .588, 0, .297);
    const rig = body(travel(0, .297, u), .163, 91, 77 - 6 * wave(u), 3 * wave(u), 6 * wave(u - .29), 11 - 14 * swing.lift);
    const p = sightLine(rig, -13 + 6 * wave(u), 10 - 7 * swing.lift, .231 + .041 * wave(u), -.022, -21);
    p.head = [21 + 11 * swing.lift, 5, 3];
    p.hands[0] = palm(1, [.311 + .142 * swing.lift, .825 + swing.z], -29, .137 * swing.lift, swing.planted);
    p.feet = [trail(rig.hips[0], 1, 13 + 14 * swing.lift), brace(rig.hips[1], -1, [-.29, -.569 + boot.z], -14, 115, .107 * boot.lift, boot.planted)];
    return p;
  }, true),

  traverse('prone-push-away', 'Push away', 'A released hand plants beside the chest and shoves the body backwards before rejoining the grip.', 2.36, u => {
    const open = ease(u, .03, .252) - ease(u, .742, .984), shove = ease(u, .27, .709);
    const rig = body(travel(.036, -.297, shove), .165 + .066 * arch(shove), 90, 77 - 14 * arch(shove), 0, 6 * open, 7 * open);
    const p = sightLine(rig, 7 - 14 * open, 3 + 12 * arch(shove), .15 + .106 * open, -.068 * open, -15 * open);
    release(p, post(p, 1, u, [.318, .627, 23]), open);
    p.feet = [trail(rig.hips[0], 1, 34 + 27 * shove, 0, .081 * arch(shove)), brace(rig.hips[1], -1, world(p, -.224, -.714), -10)];
    return p;
  }),

  traverse('prone-parallax', 'Parallax slide', 'A lateral shuffle offsets the shoulders while the rifle gradually swings back across the path.', 2.54, u => {
    const shift = ease(u, .131, .846), lead = ease(u, .036, .387), follow = ease(u, .557, .932);
    const rig = body(travel(.314, -.018, shift), .175, 90, 75, 4 - 11 * shift, 6 - 13 * follow, 12 * (lead - follow));
    const p = sightLine(rig, 17 - 39 * shift, 1 + 4 * arch(shift), .15, 0, -12 * (lead - follow));
    p.feet = sides((s, i) => {
      const step = i ? follow : lead;
      return brace(rig.hips[i], s, world(p, s * .226 + .314 * step, -.568 - .018 * step + s * .094 * arch(step)), 17 * s, 119, .085 * arch(step), step === 0 || step === 1);
    });
    return p;
  }),

  traverse('prone-dogleg', 'Dogleg advance', 'A diagonal push checks abruptly, then a short crossing step redirects the torso and rifle.', 2.87, u => {
    const first = ease(u, .047, .413), cut = ease(u, .394, .61), second = ease(u, .548, .956);
    const rig = body([-.154 * first + .176 * second, 0, .184 * first + .123 * second], .172 + .033 * arch(cut), 90, 76, -9 * first + 19 * second, -6 * first + 16 * cut, -11 * (first - cut) + 8 * (cut - second));
    const p = sightLine(rig, -23 * first + 51 * cut, 3 + 9 * arch(cut), .15 - .043 * arch(cut), 0, 7 * cut);
    p.feet = [brace(rig.hips[0], 1, world(p, .168 - .094 * cut, -.451 + .182 * cut), 11, 124, .085 * arch(cut), cut === 0 || cut === 1),
      brace(rig.hips[1], -1, world(p, -.226 - .136 * first, -.53 + .258 * first), -14, 117, .101 * arch(first), first === 0 || first === 1)];
    return p;
  }),

  traverse('prone-vanish', 'Flatten and slip', 'A sudden duck hides the head between the shoulders before a sideways slip and a cautious rise.', 2.73, u => {
    const duck = ease(u, .055, .221), slide = ease(u, .31, .676), rise = ease(u, .632, .978), low = duck - rise;
    const rig = body(travel(-.238, -.067, slide), .184 - .042 * low, 90, 66 + 22 * low, -9 * slide, 8 * rise, -13 * low);
    const p = sightLine(rig, 6 - 24 * duck + 12 * rise, 1 + 9 * low, .152 + .124 * low, -.037 * low, -33 * low);
    p.head = [15 + 47 * low, -29 * low, -11 * low];
    release(p, post(p, 1, u, [.276, .752, -13], [.068, .663, -49], .347, .604, .059), low);
    p.feet = [brace(rig.hips[0], 1, world(p, .177, -.612), 13), trail(rig.hips[1], -1, 42 - 29 * duck + 41 * rise, -8, .112 * arch(slide))];
    return p;
  }),

  traverse('prone-settle', 'Settle from a crawl', 'A supporting hand takes the descent from a gathered crawl before sliding under the rifle.', 2.42, u => {
    const slide = ease(u, .066, .56), lower = ease(u, .148, .739), ready = ease(u, .691, .95);
    const rig = body(travel(.058, .246, slide), .408 - .251 * lower, 93 - 3 * lower, 91 - 15 * lower, 5, -9 + 12 * ready, -7 + 11 * lower);
    const p = sightLine(rig, -24 + 33 * ready, 19 - 17 * ready, .241 - .092 * ready, -.121 + .125 * ready, -29 + 27 * ready);
    p.head = [38 - 22 * lower, 12, -6 * lower];
    release(p, post(p, 1, u, [.411, .824, 12]), 1 - ready);
    p.feet = sides((s, i) => trail(rig.hips[i], s, 91 - (63 + s * 11) * lower, 5, .101 * arch(ease(u, .082 + i * .257, .528 + i * .237)), 137, 12));
    return p;
  })
];
