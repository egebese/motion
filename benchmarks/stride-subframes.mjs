// An independent, denser clock. Not a continuous-time upper bound.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Vector3} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {compileClip} from '../integrations/three/stride.mjs';

const path = process.env.STRIDE_WALK_GLB;
if (!path) throw new Error('Set STRIDE_WALK_GLB; see integrations/three/stride.md');
const bytes = readFileSync(path);
if (createHash('sha256').update(bytes).digest('hex') !== '69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997')
  throw new Error('Expected the pinned UAL1 Standard file');
const {scene,animations} = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),'');
const clip = animations.find(c => c.name === 'Walk_Loop');
const points = [{name:'L',node:'ball_l',start:5,end:20},{name:'R',node:'ball_r',start:25,end:40}];
const marker = new Vector3();
console.log('intervals,speed,playback,gridMm,auditMm');
for (const n of [1,2,4,8]) {
  const contacts = points.map(p => ({...p,start:p.start*n,end:p.end*n}));
  const map = compileClip({scene,clip,axis:[0,0,1],frames:40*n,speed:[0,3],tolerance:.004,offset:.045,rate:.6,contacts});
  for (const [speed,actor] of [[1.04,map.player(0,1.04)],[1.30,map.pace({playback:[.8,1.25]}).player(1.30)]]) {
    let peak = 0, grid = 0;
    for (const [k,p] of points.entries()) {
      const bone = actor.scene.getObjectByName(p.node);
      for (let f = p.start*32; f <= p.end*32; f++) {
        actor.seek(f * clip.duration / (1280 * actor.playback));
        const d = Math.abs(bone.getWorldPosition(marker).z - actor.solution.anchors[k]);
        peak = Math.max(peak,d);
        if (f % (32/n) === 0) grid = Math.max(grid,d);
      }
    }
    console.log([n*40,speed,actor.playback,grid*1000,peak*1000].join(','));
  }
}
