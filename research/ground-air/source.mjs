import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {clone} from 'three/addons/utils/SkeletonUtils.js';

const selection = [['falling', 'flight'], ['walk', 'gait'], ['run', 'gait']];

export async function captures() {
  const bytes = await readFile(new URL('./player.glb', import.meta.url));
  if (createHash('sha256').update(bytes).digest('hex') !== '2c7e11f0d7e84bac8a45d724eab05d664a0a4ba41360ff2641e73635e2b5acf6')
    throw Error('Godot source mismatch');
  const {scene, animations} = await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
  return selection.map(([name, expected], index) => {
    const clip = animations.find(a => a.name === name);
    if (!clip) throw new Error(`Missing Godot platformer clip: ${name}`);
    return {id: `godot-${name}`, scene: index ? clone(scene) : scene, clip, expected};
  });
}
