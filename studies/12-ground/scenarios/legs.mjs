// A second and a third body for the same clip. GAUGE's legs are rebuilt at
// another length: the knee and the ankle joints move along the thigh and the
// shin, the skin of each segment is remodelled to span the new distance, and
// every bind matrix is taken again from the new rest pose. Nothing is scaled
// as a whole: trunk, arms, head, boots and the joints themselves keep their
// size, so a clip played on the result turns the same joints through the same
// angles over legs of another length.
//
// This is the body a game would ship, not a repair. Motion Ground never sees
// this file; it is handed the finished skeleton like any other.
import {Matrix4, Quaternion, Vector3} from 'three';

/** Bones of one leg, by the stem of their name; the side letter follows. */
const UPPER = ['Thigh', 'ThighTwist'], LOWER = ['Shin', 'ShinTwist'], DISTAL = ['Foot', 'Heel', 'Toe', 'Ball'];
// The skin is lengthened between the joints, never across one: metres to keep
// rigid above the ankle (the boot), around the knee, and below the hip.
const BOOT = .19, KNEE = .075, HIP = .1;

/**
 * Where the rest pose puts the hip, the knee and the ankle of the left leg, in
 * metres above the floor. The legs of a readable rig hang straight down at rest.
 */
export function legRest(scene) {
  scene.updateMatrixWorld(true);
  const y = name => new Vector3().setFromMatrixPosition(scene.getObjectByName(name).matrixWorld).y;
  return {hip: y('ThighL'), knee: y('ShinL'), ankle: y('FootL')};
}

/**
 * Rebuilds both legs of `scene` in place: `thigh` and `shin` are the new
 * lengths as ratios of the old. `scene` must be a private copy in its rest
 * pose whose skinned meshes sit unmoved in the world; its geometries and bind
 * matrices are replaced, never edited, so the copy it was cloned from is safe.
 * @returns the old and new joint heights and `lift`, the metres the hip rose
 */
export function reshapeLegs(scene, {thigh = 1, shin = 1} = {}) {
  if (!(thigh > .5 && thigh < 1.6 && shin > .5 && shin < 1.6)) throw new RangeError('Leg ratios outside 0.5 to 1.6');
  const was = legRest(scene), meshes = [], bones = new Map();
  scene.traverse(node => {
    if (node.isBone) bones.set(node.name, node);
    if (node.isSkinnedMesh) meshes.push(node);
  });
  const identity = new Matrix4();
  for (const mesh of meshes) {
    if (!mesh.matrixWorld.equals(identity) || !mesh.bindMatrix.equals(identity)) throw new Error(`Expected ${mesh.name} unmoved at rest`);
  }
  for (const side of 'LR') for (const name of [...UPPER, ...LOWER, ...DISTAL]) if (!bones.has(name + side)) throw new Error(`Missing leg bone ${name}${side}`);

  // How far a point of the leg's skin at height y moves up. Two bands stretch, one per segment; the
  // boot, the knee and the hip between and around them only ride along.
  const bands = [
    {from: was.ankle + BOOT, to: was.knee - KNEE, grow: (was.knee - was.ankle) * (shin - 1)},
    {from: was.knee + KNEE, to: was.hip - HIP, grow: (was.hip - was.knee) * (thigh - 1)},
  ];
  for (const band of bands) if (band.to - band.from + band.grow < .02) throw new RangeError('Leg too short for its joints');
  const lift = bands[0].grow + bands[1].grow;
  const rise = y => bands.reduce((sum, {from, to, grow}) => sum + grow * Math.min(1, Math.max(0, (y - from) / (to - from))), 0);
  // The local stretch along the leg there: what a surface normal is squeezed by.
  const stretch = y => bands.reduce((scale, {from, to, grow}) => y > from && y < to ? 1 + grow / (to - from) : scale, 1);

  const legBone = new Set();
  for (const side of 'LR') for (const name of [...UPPER, ...LOWER, ...DISTAL]) legBone.add(bones.get(name + side));
  const n = new Vector3();
  for (const mesh of meshes) {
    const geometry = mesh.geometry = mesh.geometry.clone();
    const position = geometry.getAttribute('position'), normal = geometry.getAttribute('normal');
    const index = geometry.getAttribute('skinIndex'), weight = geometry.getAttribute('skinWeight');
    const leg = mesh.skeleton.bones.map(bone => legBone.has(bone));
    for (let i = 0; i < position.count; i++) {
      let share = 0, total = 0;
      for (let j = 0; j < 4; j++) {
        const w = weight.getComponent(i, j);
        total += w;
        if (leg[index.getComponent(i, j)]) share += w;
      }
      share = total > 0 ? share / total : 0;
      // Skin of the trunk rises with the hips; skin shared by trunk and thigh takes its share of each.
      const y = position.getY(i);
      position.setY(i, y + share * rise(y) + (1 - share) * lift);
      const scale = 1 + share * (stretch(y) - 1);
      if (normal && scale !== 1) {
        n.fromBufferAttribute(normal, i);
        n.y /= scale;
        n.normalize();
        normal.setXYZ(i, n.x, n.y, n.z);
      }
    }
    position.needsUpdate = true;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
  }

  // The joints: knee and ankle slide along their parent, the twist joints stay at mid-segment, and the pelvis
  // rises by what both segments gained. Every other bone keeps its own offset.
  const pelvis = bones.get('Pelvis'), up = new Vector3(0, lift, 0);
  pelvis.position.add(up.applyQuaternion(pelvis.parent.getWorldQuaternion(new Quaternion()).invert()));
  for (const side of 'LR') {
    bones.get(`Shin${side}`).position.multiplyScalar(thigh);
    bones.get(`ThighTwist${side}`).position.multiplyScalar(thigh);
    bones.get(`Foot${side}`).position.multiplyScalar(shin);
    bones.get(`ShinTwist${side}`).position.multiplyScalar(shin);
  }
  scene.updateMatrixWorld(true);
  // A clone shares its bind matrices with its source, so each skeleton gets its own.
  for (const mesh of meshes) {
    mesh.skeleton.boneInverses = mesh.skeleton.bones.map(bone => new Matrix4().copy(bone.matrixWorld).invert());
  }
  return {was, now: legRest(scene), lift, thigh, shin};
}
