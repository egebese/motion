// Load the actual Blender bake via Three's glTF importer. A channel with the
// right name is insufficient: compare evaluated joint heads at every frame.
import {readFileSync} from 'node:fs';
import {AnimationMixer, LoopOnce, REVISION, Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

const [file, model] = process.argv.slice(2);
const wire = JSON.parse(readFileSync(file, 'utf8'));
if (wire.format !== 'motion.trace/1' || wire.status !== 'ok' || wire.units !== 'm' ||
    wire.basis !== 'X-forward Y-up Z-right' || wire.fps !== 60 || wire.frames.length !== 121) {
  throw new Error('Expected successful Study 03 trace');
}
const bytes = readFileSync(model);
const asset = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
if (asset.animations.length !== 1) throw new Error(`Expected one action, got ${asset.animations.length}`);
const clip = asset.animations[0];
const mixer = new AnimationMixer(asset.scene);
const action = mixer.clipAction(clip);
action.setLoop(LoopOnce,1);
action.clampWhenFinished = true;
action.play();
const roles = new Map(), skins = [];
asset.scene.traverse(obj => {
  if (obj.isBone) roles.set(obj.userData.name,obj);
  if (obj.isSkinnedMesh) skins.push(obj);
});
if (roles.size !== 7 || !skins.length) throw new Error('Invalid character binding');
let clockFrames = 0, endpointMm = 0, directionDeg = 0, meshBelowMm = 0, capsuleBelowMm = 0;
for (const track of clip.tracks) {
  if (track.times.length !== wire.frames.length) throw new Error(`Missing keys: ${track.name}`);
  for (const [i,t] of track.times.entries()) clockFrames = Math.max(clockFrames,Math.abs(i-wire.fps*t));
}
const sides = ['rear','front'];
const v = new Vector3();
function probe(name, xyz) {
  const actual = roles.get(name).getWorldPosition(new Vector3());
  endpointMm = Math.max(endpointMm,1000*actual.distanceTo(v.fromArray(xyz)));
  return actual;
}
// Penetration diagnostics concern the horizontal top faces inside the requested
// sole footprints (not decorative plate markings, risers or self-collisions).
const plates = sides.map(side => wire.frames[0][side].ankle);
for (const [i,f] of wire.frames.entries()) {
  if (f.index !== i || f.contacts.join('/') !== 'rear/front') throw new Error(`Trace discontinuity at ${i}`);
  mixer.setTime(i/wire.fps);
  asset.scene.updateMatrixWorld(true);
  probe('pelvis',f.hip);
  for (const side of sides) {
    const {hip,knee,ankle} = f[side];
    const a = probe(`${side}.thigh`,hip), b = probe(`${side}.shin`,knee), c = probe(`${side}.foot`,ankle);
    for (const [p,q,from,to,radius] of [[a,b,hip,knee,.069],[b,c,knee,ankle,.054]]) {
      const axis = q.clone().sub(p).normalize();
      const target = new Vector3().fromArray(to).sub(v.fromArray(from));
      directionDeg = Math.max(directionDeg,axis.angleTo(target)*180/Math.PI);
      // Independent collision proxy: trimmed capsule, centers one radius from
      // either end. Measure against its own support plane, not the other foot.
      const h = Math.min(p.y,q.y) + radius*Math.abs(axis.y);
      capsuleBelowMm = Math.max(capsuleBelowMm,(ankle[1]+radius-h)*1000);
    }
  }
  for (const skin of skins) {
    skin.skeleton.update();
    const count = skin.geometry.attributes.position.count;
    for (let j=0; j<count; j++) {
      skin.getVertexPosition(j,v).applyMatrix4(skin.matrixWorld);
      for (const [x,y,z] of plates) {
        if (Math.abs(v.z-z) <= .075 && v.x >= x-wire.program.sole/3 && v.x <= x+2*wire.program.sole/3) {
          meshBelowMm = Math.max(meshBelowMm,(y-v.y)*1000);
        }
      }
    }
  }
}
const passed = endpointMm <= 1 && directionDeg <= .1 && clockFrames <= .0001;
console.log(JSON.stringify({three:REVISION,frames:wire.frames.length,endpointMm,directionDeg,clockFrames,
  meshBelowMm,capsuleBelowMm,passed}));
if (!passed) process.exitCode = 1;
