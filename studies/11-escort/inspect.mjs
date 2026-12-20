// Rig bench, separate from the benchmark: a third copy of the same model
// playing its Grip clip in place, with the real skeleton drawn over the skin.
import * as THREE from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

const $ = id => document.getElementById(id);
const tr = (value, digits) => value.toLocaleString('tr-TR', {minimumFractionDigits: digits, maximumFractionDigits: digits});

export function showRig(lab, still) {
  const canvas = $('rig'), bench = canvas.parentElement;
  const renderer = new THREE.WebGLRenderer({canvas, antialias: true});
  renderer.shadowMap.enabled = true;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new THREE.Scene(), ground = '#e9e8e3';
  scene.background = new THREE.Color(ground);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), .035).texture;
  scene.environmentIntensity = .7;
  pmrem.dispose();

  const key = new THREE.DirectionalLight('#fff3e0', 2.4), rim = new THREE.DirectionalLight('#d8e6ff', 1.6);
  key.position.set(2.2, 4.2, 3.2);
  key.target.position.set(.15, 1, .2);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, {left: -1.6, right: 1.6, top: 2.2, bottom: -.4, near: .5, far: 12});
  key.shadow.bias = -.0002;
  key.shadow.normalBias = .012;
  key.shadow.radius = 5;
  rim.position.set(-3, 2.6, -3.4);
  scene.add(key, key.target, rim, new THREE.HemisphereLight('#ffffff', '#d2d0c8', .5));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(6, 64).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({opacity: .22}));
  floor.receiveShadow = true;
  const circle = new THREE.Mesh(new THREE.RingGeometry(.598, .602, 96).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({color: '#15181a', transparent: true, opacity: .28}));
  circle.position.y = .001;
  scene.add(floor, circle);

  // Own materials: the skin is ghosted here without touching the benchmark actors.
  const actor = lab.create(), skins = [];
  actor.scene.traverse(node => {
    if (!node.isSkinnedMesh) return;
    node.material = Array.isArray(node.material) ? node.material.map(m => m.clone()) : node.material.clone();
    skins.push(node);
  });
  scene.add(actor.root);
  actor.grip(0);

  const bones = new THREE.SkeletonHelper(actor.scene);
  bones.setColors(new THREE.Color('#15181a'), new THREE.Color('#15181a'));
  bones.material.depthTest = false;
  bones.material.transparent = true;
  bones.renderOrder = 5;
  const joints = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({color: '#15181a', size: 5, sizeAttenuation: false, depthTest: false, transparent: true}));
  const list = [...actor.bones.values()], spots = new Float32Array(list.length * 3), at = new THREE.Vector3();
  joints.geometry.setAttribute('position', new THREE.BufferAttribute(spots, 3));
  joints.frustumCulled = false;
  joints.renderOrder = 6;
  scene.add(bones, joints);

  const camera = new THREE.PerspectiveCamera(24, 1, .05, 60), controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.zoomSpeed = .6;
  let phase = .5, playing = !still, visible = false, dirty = true, last = performance.now();

  function look(name) {
    if (name === 'hand') {
      actor.grip(.5);
      actor.marker('Hand_L', at);
      controls.target.set(at.x + .005, at.y + .03, at.z + .105);
      camera.position.set(at.x + .6, at.y + .24, at.z + .44);
      controls.minDistance = .22;
      controls.maxDistance = 1.6;
    } else {
      controls.target.set(0, .9, .05);
      camera.position.set(2.7, 1.42, 4.9);
      controls.minDistance = 1.2;
      controls.maxDistance = 9;
    }
    controls.update();
    for (const button of $('rigView').children) button.setAttribute('aria-pressed', String(button.dataset.look === name));
    dirty = true;
  }

  function layer(name) {
    for (const skin of skins) {
      for (const material of [skin.material].flat()) {
        material.transparent = name === 'bones';
        material.opacity = name === 'bones' ? .14 : 1;
        material.depthWrite = name !== 'bones';
        material.needsUpdate = true;
      }
      skin.castShadow = name !== 'bones';
    }
    bones.visible = joints.visible = name !== 'skin';
    for (const button of $('rigLayer').children) button.setAttribute('aria-pressed', String(button.dataset.layer === name));
    dirty = true;
  }

  function resize() {
    const w = Math.max(1, bench.clientWidth), h = Math.max(1, bench.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    dirty = true;
  }

  function play(on) {
    playing = on;
    $('gripPlay').classList.toggle('playing', on);
    $('gripPlay').setAttribute('aria-label', on ? 'Kavramayı duraklat' : 'Kavramayı oynat');
  }

  function tick(now) {
    const dt = Math.min((now - last) / 1000, .1);
    last = now;
    if (visible) {
      if (playing) phase = (phase + dt / lab.inspectClip) % 1;
      if (controls.update() || playing || dirty) {
        dirty = false;
        actor.grip(phase);
        list.forEach((bone, i) => at.setFromMatrixPosition(bone.matrixWorld).toArray(spots, i * 3));
        joints.geometry.attributes.position.needsUpdate = true;
        renderer.render(scene, camera);
        $('grip').value = phase;
        $('gripValue').textContent = `${tr(phase * lab.inspectClip, 2)} / ${tr(lab.inspectClip, 2)} sn`;
      }
    }
    requestAnimationFrame(tick);
  }

  $('rigView').addEventListener('click', event => event.target.dataset.look && look(event.target.dataset.look));
  $('rigLayer').addEventListener('click', event => event.target.dataset.layer && layer(event.target.dataset.layer));
  $('gripPlay').addEventListener('click', () => play(!playing));
  $('grip').addEventListener('input', event => {
    play(false);
    phase = Math.min(.999, Number(event.target.value));
    dirty = true;
  });
  controls.addEventListener('change', () => { dirty = true; });
  new ResizeObserver(resize).observe(bench);
  new IntersectionObserver(entries => { visible = entries.at(-1).isIntersecting; dirty = true; }).observe(bench);

  $('rigFacts').innerHTML = `<div><dt>Kemik</dt><dd>${lab.rig.bones}</dd></div><div><dt>Parmak kemiği</dt><dd>${lab.rig.digits}</dd></div><div><dt>Kavrama döngüsü</dt><dd>${tr(lab.inspectClip, 1)} sn</dd></div>`;
  $('rigStatus').textContent = '';
  resize();
  play(playing);
  layer('both');
  look('hand');
  requestAnimationFrame(tick);
}
