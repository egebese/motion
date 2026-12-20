// Stage props. Plain, obviously fictional training shapes in the mannequin's
// own palette; none is modelled on a real object and none has moving parts.
// The engine never draws these: the page builds one per half and places it
// on the right hand every frame from the posed skeleton and the take's cue.
//
// Prop space: origin at the grip, +Z towards the tip or muzzle, +Y up,
// +X to the holder's left.
import * as THREE from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';

const solid = (color, roughness, metalness = 0, more) => new THREE.MeshStandardMaterial({color, roughness, metalness, ...more});
let paints = null;
function palette() {
  return paints ??= {
    graphite: solid('#262b30', .52, .3), steel: solid('#98a1a6', .34, .85), rubber: solid('#111314', .86),
    ochre: solid('#e7a421', .55, .05), vermilion: solid('#d8401c', .5, .05), ivory: solid('#ece4cc', .5, .05),
    glow: solid('#2a0d05', .4, 0, {emissive: '#ff6a2a', emissiveIntensity: 1.4}),
    cord: solid('#e9e6dc', .8),
  };
}

function kit() {
  const group = new THREE.Group();
  const add = (geometry, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const box = (w, h, d, r = .006) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
  // A cylinder whose axis runs along +Z.
  const rod = (r, length, sides = 20, r2 = r) => new THREE.CylinderGeometry(r2, r, length, sides).rotateX(Math.PI / 2);
  return {group, add, box, rod};
}

const builders = {
  // Two-handed marker carbine. The right wrist sits behind and to the right of
  // the grip; the fore-end is where the left hand of an aimed pose arrives.
  rifle() {
    const {group, add, box, rod} = kit(), p = palette();
    add(box(.034, .1, .044), p.rubber, 0, -.05, -.014, -.24);
    add(box(.05, .078, .34, .012), p.graphite, 0, .03, .07);
    add(box(.04, .058, .2, .01), p.graphite, 0, .024, -.19);
    add(box(.046, .118, .03, .01), p.rubber, 0, .004, -.3);
    add(box(.056, .06, .27, .014), p.ochre, 0, .032, .345);
    add(box(.058, .014, .2, .004), p.graphite, 0, .004, .345);
    add(rod(.012, .21), p.steel, 0, .04, .565);
    add(rod(.019, .055, 20, .017), p.graphite, 0, .04, .69);
    add(box(.02, .012, .3, .003), p.steel, 0, .075, .1);
    add(box(.034, .04, .1, .008), p.graphite, 0, .1, .08);
    add(rod(.013, .004), p.vermilion, 0, .1, .131);
    add(box(.03, .11, .052, .008), p.ivory, 0, -.048, .115, .16);
    return {group, tip: new THREE.Vector3(0, .04, .73), flash: .11, aimed: true};
  },
  pistol() {
    const {group, add, box, rod} = kit(), p = palette();
    add(box(.03, .104, .042), p.rubber, 0, -.046, -.012, -.2);
    add(box(.033, .042, .2, .008), p.graphite, 0, .02, .058);
    add(box(.035, .012, .09, .003), p.ochre, 0, .02, .1);
    add(rod(.009, .02), p.steel, 0, .024, .166);
    add(box(.012, .01, .05, .003), p.graphite, 0, -.012, .05);
    return {group, tip: new THREE.Vector3(0, .024, .185), flash: .075, aimed: true};
  },
  // Blunt practice blade, edge up.
  sword() {
    const {group, add, box, rod} = kit(), p = palette();
    add(rod(.016, .15, 16), p.rubber, 0, 0, 0);
    add(new THREE.SphereGeometry(.024, 20, 14), p.steel, 0, 0, -.09);
    add(box(.026, .17, .02, .008), p.steel, 0, 0, .088);
    add(box(.009, .05, .72, .003), p.ivory, 0, 0, .46);
    add(box(.011, .008, .72, .003), p.vermilion, 0, .026, .46);
    add(new THREE.ConeGeometry(.025, .07, 4).rotateX(Math.PI / 2).scale(.2, 1, 1), p.ivory, 0, 0, .855);
    return {group, tip: new THREE.Vector3(0, 0, .89), flash: .05};
  },
  // Round shield on a centre grip: its face looks where the knuckles point.
  shield() {
    const {group, add, box, rod} = kit(), p = palette();
    add(box(.022, .13, .022, .008), p.rubber, 0, 0, 0);
    add(rod(.3, .018, 56), p.graphite, 0, 0, .062);
    add(new THREE.TorusGeometry(.3, .013, 12, 64), p.steel, 0, 0, .062);
    add(new THREE.TorusGeometry(.19, .012, 10, 56), p.ochre, 0, 0, .072);
    add(new THREE.SphereGeometry(.075, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2), p.steel, 0, 0, .07);
    return {group, tip: new THREE.Vector3(0, 0, .15), flash: .12};
  },
  // Casting staff, held a little behind its middle.
  staff() {
    const {group, add, rod} = kit(), p = palette();
    add(rod(.014, 1.62, 16), p.ivory, 0, 0, .19);
    add(rod(.017, .3, 16), p.rubber, 0, 0, 0);
    add(rod(.02, .05, 16), p.steel, 0, 0, -.63);
    add(new THREE.TorusGeometry(.05, .009, 10, 32), p.ochre, 0, 0, 1.03);
    add(new THREE.SphereGeometry(.036, 24, 16), p.glow, 0, 0, 1.03);
    return {group, tip: new THREE.Vector3(0, 0, 1.03), flash: .2};
  },
  // Recurve bow with a practice arrow on the rest.
  bow() {
    const {group, add, rod} = kit(), p = palette();
    const limb = new THREE.CatmullRomCurve3([[-.66, -.15], [-.52, -.045], [-.3, .02], [-.1, .012], [.1, .012], [.3, .02], [.52, -.045], [.66, -.15]].map(([y, z]) => new THREE.Vector3(0, y, z)));
    add(new THREE.TubeGeometry(limb, 56, .011, 10), p.graphite);
    add(new THREE.CylinderGeometry(.018, .018, .16, 16), p.ochre, 0, 0, .012);
    add(new THREE.CylinderGeometry(.0018, .0018, 1.32, 6), p.cord, 0, 0, -.15);
    add(rod(.0045, .76, 10), p.ivory, 0, .028, .23);
    add(new THREE.ConeGeometry(.011, .05, 10).rotateX(Math.PI / 2), p.vermilion, 0, .028, .632);
    return {group, tip: new THREE.Vector3(0, .028, .66), flash: .05};
  },
};

export const propKinds = Object.keys(builders);
export const propNames = {rifle: 'Marker carbine', pistol: 'Marker sidearm', sword: 'Practice blade', shield: 'Round shield', staff: 'Casting staff', bow: 'Recurve bow'};

const UP = new THREE.Vector3(0, 1, 0);
const wrist = new THREE.Vector3(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3();
const forward = new THREE.Vector3(), left = new THREE.Vector3(), up = new THREE.Vector3(), hint = new THREE.Vector3();

/** Builds one prop, or null for `none` and unknown kinds. `layer` selects the half that draws it. */
export function createProp(kind, layer) {
  const build = builders[kind];
  if (!build) return null;
  const {group, tip, flash, aimed = false} = build();
  const spark = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({color: '#ffd27a', transparent: true, opacity: .92, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false}));
  spark.position.copy(tip);
  spark.visible = false;
  group.add(spark);
  group.matrixAutoUpdate = false;
  group.traverse(node => node.layers.set(layer));

  return {
    group, kind,
    /**
     * `hand` is the posed Hand_R bone, `cue` the result of the same seek.
     * Aimed props take their direction from the cue and sit 4 cm to the
     * holder's left and 5 cm ahead of the right wrist in that frame. Hand
     * props follow the bone: tip along its +Y (towards the fingers), edge
     * towards the thumb, unless the author gave an explicit direction.
     */
    place(hand, cue) {
      hand.matrixWorld.extractBasis(bx, by, bz);
      bx.normalize();
      by.normalize();
      bz.normalize();
      wrist.setFromMatrixPosition(hand.matrixWorld);
      if (aimed || cue.aimed) forward.copy(cue.aim);
      else forward.copy(by);
      if (forward.lengthSq() < 1e-8) forward.set(0, 0, 1);
      forward.normalize();
      if (aimed) hint.copy(UP);
      else hint.copy(bz).negate();
      left.crossVectors(hint, forward);
      if (left.lengthSq() < 1e-6) left.crossVectors(aimed ? bz.negate() : bx, forward);
      if (left.lengthSq() < 1e-6) left.set(1, 0, 0);
      left.normalize();
      up.crossVectors(forward, left);
      if (aimed) wrist.addScaledVector(left, .04).addScaledVector(forward, .05);
      else wrist.addScaledVector(by, .06).addScaledVector(bx, .022);
      group.matrix.makeBasis(left, up, forward).setPosition(wrist);
      group.matrixWorldNeedsUpdate = true;
      const fire = Math.min(1, Math.max(0, cue.fire || 0));
      spark.visible = fire > .02;
      if (spark.visible) {
        const size = flash * (.35 + .65 * fire);
        spark.scale.set(size * .6, size * .6, size * (aimed ? 1.5 : .6));
        spark.material.opacity = .35 + .6 * fire;
      }
    },
  };
}
