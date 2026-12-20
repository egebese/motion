// The two knights of Gate Run and the one place the library is called. This
// module has no page and no renderer in it, so the same code that poses the
// knights on screen is run by the tests against the field study's scorer.
import {AnimationMixer, Group, Vector3} from 'three';
import {clone} from 'three/addons/utils/SkeletonUtils.js';
import {autoRepair} from '../../ground/clip.mjs';
import {cases, trials} from '../../benchmarks/field-protocol.mjs';
import {reference, score} from '../../benchmarks/field-score.mjs';

const KNIGHT = 'knight';
/** The paces, slowest first: each is one movement of the field protocol, at that protocol's game speed. */
export const ladder = [
  {key: 'halt', name: 'Halt', action: 'idle'},
  {key: 'creep', name: 'Creep', action: 'creep'},
  {key: 'walk', name: 'Walk', action: 'walk'},
  {key: 'run', name: 'Run', action: 'run-b'},
];
// Both knights carry one sword and one shield; the file ships every option at once.
const worn = ['1H_Sword', 'Round_Shield'];

/**
 * Repairs one clip per pace: the only calls to the library. `scene` and
 * `clips` are the Knight's file as loaded. For each pace this also runs the
 * field study's scorer on the result, which picks the sole vertex of each
 * foot on the untouched model; the game follows those same vertices.
 * @returns `paces` for the game, `probes[pace][foot]` as `{mesh, vertex}`, the `bakes` themselves and the
 *   milliseconds `spent` inside the library
 */
export async function bake(scene, clips) {
  const rows = cases({id: KNIGHT}).filter(row => row.condition === 'game'), bakes = [], probes = [];
  let spent = 0;
  for (const rung of ladder) {
    const row = rows.find(candidate => candidate.id === `${KNIGHT}-${rung.action}`), clip = clips[row.clipIndex];
    const began = performance.now();
    const made = await autoRepair(scene, clip, {travel: u => row.velocity.map(v => v * clip.duration * u), looped: true});
    spent += performance.now() - began;
    const ref = reference(scene, clip, trials[KNIGHT].carrier, row.windows), bench = score(ref, made, made.stride);
    ref.actor.stop();
    probes.push(ref.probes);
    bakes.push({rung, row, clip, made, bench});
  }
  const paces = bakes.map(({rung, row, clip}) => ({...rung, speed: row.velocity[2], period: clip.duration, windows: row.windows.map(({from, to}) => ({from, to}))}));
  return {paces, probes, bakes, spent};
}

/**
 * Two knights posed from one game state. The first plays the file's own
 * clips and is moved by the game. The second plays the repaired clips, which
 * move their root themselves through each cycle; its carrier supplies the
 * rest of the way, so both stand at the same place on the path.
 */
export function createCast(scene, {paces, probes, bakes}) {
  const dress = root => {
    for (const slot of ['handslotl', 'handslotr']) for (const prop of root.getObjectByName(slot).children) prop.visible = worn.includes(prop.name);
    return root;
  };
  const figure = (root, clips, carrier = null) => {
    const meshes = [], mixer = new AnimationMixer(root);
    root.traverse(node => node.isSkinnedMesh && meshes.push(node));
    return {root, carrier, top: carrier ?? root, meshes, mixer, actions: clips.map(clip => mixer.clipAction(clip).play()), legs: ['Knight_LegLeft', 'Knight_LegRight'].map(name => root.getObjectByName(name))};
  };
  const repaired = dress(clone(bakes[0].made.root));
  const figures = [figure(dress(clone(scene)), bakes.map(item => item.clip)), figure(repaired, bakes.map(item => item.made.clip), new Group().add(repaired))];
  const p = new Vector3();

  /** Puts both knights in the pose of game state `s`. */
  function pose(s) {
    const u = s.cycles % 1, still = s.idle % 1;
    let carried = 0;
    for (let i = 0; i < paces.length; i++) {
      for (const {actions} of figures) {
        actions[i].setEffectiveWeight(s.w[i]);
        actions[i].time = (i ? u : still) * paces[i].period;
      }
      // What the repaired clips already carry: their own travel through the part of the cycle played so far.
      carried += s.w[i] * paces[i].speed * paces[i].period * u;
    }
    figures[0].root.position.z = s.z;
    figures[1].carrier.position.z = s.z - carried;
    for (const {mixer, top} of figures) {
      mixer.update(0);
      top.updateMatrixWorld(true);
    }
  }
  /** World position of the sole vertex of `foot` for `pace` on knight `h`, as posed. */
  function point(h, pace, foot, target) {
    const {mesh, vertex} = probes[pace][foot], skin = figures[h].meshes[mesh];
    return skin.getVertexPosition(vertex, target).applyMatrix4(skin.matrixWorld);
  }
  return {
    figures, paces, pose, point,
    /** Where the sole point of `foot` is on the floor in both knights at a game state: `[x, z, x, z]`, untreated first. */
    sole(s, pace, foot) {
      pose(s);
      const {x, z} = point(0, pace, foot, p), b = point(1, pace, foot, p);
      return [x, z, b.x, b.z];
    },
  };
}
