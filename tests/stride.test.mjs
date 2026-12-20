import test from 'node:test';
import assert from 'node:assert/strict';
import {compilePace, compileStride, contactLimit, fitStride} from '../runtime/stride.mjs';

const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, `${x} != ${y}`);
const base = {frames: 6, duration: 1, speed: [-2, 5], offset: .35, rate: 2, tolerance: 0};
function alternating(T, a, b) {
  const plant = (name, start) => ({name, start, x: [0,1,2,3].map(i => .2 - a*T*i/6), to: [0,1,2,3].map(i => .6 - b*T*i/6)});
  return {...base, duration: T, contacts: [plant('L',0), plant('R',3)]};
}

test('lost dimension: opposing cuts must preserve the whole zero-width stride family', () => {
  for (let i = 1; i <= 200; i++) {
    const a = .91*i/57, b = 1.1*i/53, T = .8 + i/302;
    const map = compileStride({...alternating(T, a, b), speed: [0, 5]});
    const v = a*.6 + b*.4;
    const [min, max] = map.range(.4);
    near(min, v); near(max, v);
    near(map.at(.4, v).position(3*T), 3*T*v);
    assert.equal(map.at(.4, v + .00001), null);
  }
});

test('two individually free stances jointly fix travel; one missing edge hides any speed mismatch without caps', () => {
  const input = alternating(1,1,1.6);
  for (const contact of input.contacts) assert.deepEqual(contactLimit({...input, contacts: [contact]}).range(.5), base.speed);
  const map = contactLimit(input);
  assert.deepEqual(map.gaps, []);
  const optimal = map.best(.5, 1.5);
  near(optimal.tolerance, .05);
  assert.equal(map.at(.5, 1.5), null);
  near(map.explain(.5,1.5).minTolerance, .05);
  // Frame 3 still has a sample. Only the 2 -> 3 edge loses its coverage.
  input.contacts[0].x.pop(); input.contacts[0].to.pop();
  const open = contactLimit(input);
  assert.deepEqual(open.gaps, [2]);
  for (const v of base.speed) {
    const solution = open.at(.5, v);
    for (const [k,p] of input.contacts.entries()) for (let j = 0; j < p.x.length; j++) {
      near(solution.position((p.start+j)/6) + .5*(p.x[j]+p.to[j]), solution.anchors[k]);
    }
  }
  assert.equal(compileStride(input).at(.5, 5), null);
});

test('closed form across gaps, handoffs, overlap and contacts longer than two periods', () => {
  for (const k of [2,3,4]) for (const h of [1,3,4,5,7,8,9,11]) for (const rate of [.04, .4, 2]) {
    const frames = 12, T = 1.2, offset = .07, step = frames/k;
    const contacts = Array.from({length: k}, (_,i) => ({name:`plant${i}`, start: i*step,
      x: Array.from({length:h+1}, (_,j) => .32-j*T/frames)}));
    const input = {...base, contacts, frames, duration: T, offset, rate};
    const u = (h % step)*T/frames, P = T/k, H = h*T/frames;
    for (const speed of [-.25,.84,1,1.15]) {
      const delta = Math.abs(speed-1), d = Math.min(delta*u, rate*u, rate*(P-u), offset);
      near(fitStride(input,0,speed).tolerance, (delta*H - d)/2);
    }
  }
});

test('real clock cap rejects post-hoc 2x; closest admissible playback is selected', () => {
  const input = {...base, frames:2, rate:.625, contacts:[{name:'lock',start:0,x:[0,-.75,-1]}]};
  const map = compilePace(input,{playback:[.5,2]});
  near(map.speeds[1],1.25);
  assert.equal(map.at(2),null);
  const play = map.at(1.2);
  near(play.playback,1.2);
  near(play.position(-play.duration/2),-.25);
  near(play.position(7.5*play.duration),7.75);
  const constant = compilePace({...input, contacts:[]}, {playback:[1.2,1.4]});
  near(constant.at(-.3).playback, 1.2);
});

test('incompatible simultaneous samples are not a domain error or a dropped marker', () => {
  const input = {...base, tolerance:.01, contacts:[{name:'one',start:0,x:[0,0]},{name:'two',start:0,x:[0,.1]}]};
  const map = compileStride(input);
  assert.equal(map.range(0), null);
  assert.equal(map.explain(0,0).reason,'cycle');
  near(map.best(0,0).tolerance,.025);
  assert.equal(map.explain(0,6).reason,'domain');
  assert.equal(map.best(0,6),null);
  input.contacts[1].x[1] = NaN;
  assert.throws(() => compileStride(input),/Invalid marker/);
});
