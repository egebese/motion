// The three games of the scenarios page, as data: which movements of the
// catalogue each one plays and how fast the game carries them, what stands
// along its lane, and how its auto-demo decides. Speeds are not written here:
// a pace is a catalogue movement and a factor on that movement's own travel,
// so its game speed is read off the baked clip.
//
// The movements are the lab's own, authored on GAUGE for this project. Nothing
// here is taken from a published game: the courses, their rules and their
// names were made for this page.
import {BODY, EASE_IN, seconds, sensor, travel} from './logic.mjs';

const items = (rules, kind) => rules.course.items.filter(item => item.kind === kind);

export const specs = [
  {
    id: 'action', genre: 'Third-person action', name: 'Sightline', prop: 'rifle', blend: .3, first: 1,
    claim: 'The game changes the speed, never the tempo.',
    brief: 'One aim walk and one crouch from the catalogue, each carried at three game speeds while its clip keeps its own tempo. Stay crouched under the beam, slow to a steady aim to paint the three marks, and reach the pad before the clock runs out.',
    stances: [{key: 'aim', name: 'Aim walk'}, {key: 'crouch', name: 'Crouch'}],
    paces: [
      {key: 'steady', name: 'Steady', stance: 'aim', move: 'ranger-rail', factor: .6, aims: true},
      {key: 'walk', name: 'Walk', stance: 'aim', move: 'ranger-rail', factor: 1, aims: true},
      {key: 'push', name: 'Push', stance: 'aim', move: 'ranger-rail', factor: 1.6, aims: true},
      {key: 'creep', name: 'Creep', stance: 'crouch', move: 'ranger-sentry', factor: .7, low: true},
      {key: 'crouch', name: 'Crouch', stance: 'crouch', move: 'ranger-sentry', factor: 1, low: true},
      {key: 'scurry', name: 'Scurry', stance: 'crouch', move: 'ranger-sentry', factor: 1.8, low: true},
    ],
    actions: [],
    builds: [{key: 'standard', name: 'GAUGE', legs: 1}],
    course: {
      length: 10.5, limit: 26, medals: {gold: 19.5, silver: 22.5},
      items: [
        {kind: 'low', from: 2.2, to: 4.4, height: 1.36, name: 'Beam'},
        {kind: 'mark', z: 5.8, max: .45},
        {kind: 'mark', z: 6.7, max: .45},
        {kind: 'mark', z: 7.6, max: .45},
      ],
    },
    goals: {
      low: 'Stay crouched under the beam',
      marks: 'Paint the marks at a steady aim',
      time: 'Reach the pad in time',
    },
    ends: {
      seen: ['Seen', 'The beam crosses the lane at chest height. Be in a crouch before the first line and stay in one to the last.'],
      late: ['Out of time', 'Push between the beam and the marks: the clock is short.'],
    },
    keys: 'W S or ↑ ↓ change speed · C or Space crouches and stands · 1 to 6 pick a pace',
    touch: 'Tap a pace below. The top row stands and aims, the bottom row crouches.',
    // Crouch a blend ahead of the beam, steady a blend ahead of the first mark, push everywhere else.
    pilot(rules, s) {
      const [low] = items(rules, 'low'), marks = items(rules, 'mark'), pace = key => rules.paces.findIndex(p => p.key === key);
      if (s.z > low.from - .7 && s.z < low.to + .12) return {pace: pace('scurry')};
      if (s.z > marks[0].z - .8 && s.z < marks.at(-1).z + .04) return {pace: pace('steady')};
      return {pace: pace('push')};
    },
  },
  {
    id: 'rpg', genre: 'Action RPG', name: 'Three Builds', prop: 'sword', blend: .3, first: 0,
    claim: 'One clip, three bodies: only the legs differ.',
    brief: 'Pick a build. The thigh and the shin of each are a different length, joints and skin rebuilt, while trunk, arms and boots stay the same; every build plays the same walk, march and lunge, joint angle for joint angle, at the same game speed. Break the three wards with a lunge and reach the pad.',
    stances: [{key: 'travel', name: 'Travel'}],
    paces: [
      {key: 'patrol', name: 'Patrol', stance: 'travel', move: 'patrol', native: 1.1},
      {key: 'march', name: 'March', stance: 'travel', move: 'march', native: 1.6},
    ],
    actions: [{key: 'lunge', name: 'Lunge', move: 'needle-lunge', hit: .5, strikes: true}],
    builds: [
      {key: 'short', name: 'Short legs', legs: .84},
      {key: 'standard', name: 'As authored', legs: 1},
      {key: 'tall', name: 'Long legs', legs: 1.18},
    ],
    build: 'tall',
    course: {
      length: 12, limit: 24, medals: {gold: 13.5, silver: 17},
      items: [
        {kind: 'ward', z: 3, near: .15, far: .6},
        {kind: 'ward', z: 6.5, near: .15, far: .6},
        {kind: 'ward', z: 10, near: .15, far: .6},
      ],
    },
    goals: {
      wards: 'Break the wards with a lunge',
      time: 'Reach the pad in time',
    },
    ends: {
      ward: ['Stopped by a ward', 'A ward stands until the blade reaches it. Lunge when the character is on the band painted before it.'],
      late: ['Out of time', 'March between the wards: the clock is short.'],
    },
    keys: 'Space lunges · W S or ↑ ↓ change pace · 1 and 2 pick one',
    touch: 'Tap Lunge on the painted band before each ward. Tap a pace to change it.',
    // March, and lunge so that the blade is a hand's depth into the ward when it lands.
    pilot(rules, s) {
      const k = rules.actions.findIndex(a => a.key === 'lunge'), action = rules.actions[k], pace = rules.paces.findIndex(p => p.key === 'march');
      const ward = rules.course.items.find((item, i) => item.kind === 'ward' && !s.done[i]);
      if (!ward || s.act >= 0) return {pace};
      const lands = s.z + travel(rules, k, action.hit) + s.v * EASE_IN / 2 + action.reach;
      return lands >= ward.z + (ward.far - ward.near) / 2 - .12 ? {pace, act: k} : {pace};
    },
  },
  {
    id: 'tactical', genre: 'Tactical', name: 'Low Line', prop: 'none', blend: .45, first: 1, floor: true,
    claim: 'Hands and feet on the floor, at the speed the game asks for.',
    brief: 'A low crawl with four contacts, both palms and both forefeet, carried at three game speeds, and a hands-and-knees crawl at the speed it was authored for. Stay under the bar, crawl quietly while the sensor listens, then get up on hands and knees on the pad and kneel back to signal.',
    stances: [{key: 'low', name: 'Low crawl'}, {key: 'knees', name: 'Hands and knees'}],
    paces: [
      {key: 'inch', name: 'Inch', stance: 'low', move: 'creep-spider', factor: .7, low: true},
      {key: 'crawl', name: 'Crawl', stance: 'low', move: 'creep-spider', factor: 1, low: true},
      {key: 'scramble', name: 'Scramble', stance: 'low', move: 'creep-spider', factor: 1.6, low: true},
      {key: 'knees', name: 'Hands and knees', stance: 'knees', move: 'crawl-diagonal', factor: 1},
    ],
    actions: [{key: 'signal', name: 'Kneel and signal', move: 'crawl-hush', needs: 'knees', signal: true, ease: .3}],
    builds: [{key: 'standard', name: 'GAUGE', legs: 1}],
    course: {
      length: 5, limit: 34, medals: {gold: 19, silver: 25},
      pad: {from: 3.8},
      listen: {period: 6.5, from: 3.6, length: 1.8, warn: .7, max: .27},
      items: [{kind: 'low', from: 1, to: 2.6, height: .58, name: 'Bar'}],
    },
    goals: {
      low: 'Stay flat under the bar',
      quiet: 'Crawl quietly while the sensor listens',
      signal: 'Kneel and signal on the pad',
      time: 'Finish in time',
    },
    ends: {
      seen: ['Caught on the bar', 'Only the low crawl fits under the bar. Hands and knees is for after it.'],
      heard: ['Heard', 'While the lamp is red, Scramble and Hands and knees are too loud: Crawl or Inch.'],
      overrun: ['Past the pad', 'The signal is given on the pad: get on hands and knees there and kneel back.'],
      late: ['Out of time', 'Scramble whenever the sensor is not listening.'],
    },
    keys: 'W S or ↑ ↓ change speed · C rises to hands and knees and drops back · Space kneels and signals · 1 to 4 pick a pace',
    touch: 'Tap a pace below. On the pad, tap Hands and knees, then Kneel and signal.',
    // Scramble, drop to a crawl before the sensor listens, rise on the pad and signal as soon as it is allowed.
    pilot(rules, s) {
      const {course} = rules, t = seconds(s), pace = key => rules.paces.findIndex(p => p.key === key), k = rules.actions.findIndex(a => a.key === 'signal');
      const [low] = items(rules, 'low'), hush = sensor(course, t) === 'listen' || sensor(course, t + rules.blend + .12) === 'listen';
      if (s.act >= 0) return {pace: pace('knees')};
      if (s.z >= course.pad.from + .05) return hush && s.w[pace('knees')] < 1 ? {pace: pace('crawl')} : {pace: pace('knees'), act: k};
      if (hush) return {pace: pace('crawl')};
      return {pace: pace(s.z < low.to + .1 ? 'scramble' : 'knees')};
    },
  },
];

/** The limbs a contact can belong to, in the order of the rig's chains. */
export const limbs = ['Left foot', 'Right foot', 'Left hand', 'Right hand'];
/** Metres a ward's strike band starts before it and how long it is, for a lunge with this `reach` and travel to its hit. */
export function strikeBand(ward, reach, lead) {
  return {from: ward.z - ward.near - reach - lead - .05, to: Math.min(ward.z - BODY - .05, ward.z + ward.far - reach - lead)};
}
