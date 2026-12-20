import {Vector3} from 'three';

// Match suffixes so that namespaces, armature prefixes and Three's stripped
// punctuation don't matter. Long forms precede their suffixes (UpLeg vs Leg).
const roles={
  thigh:'upperleg|upleg|thigh|femur|hip',shin:'lowerleg|calf|shin|knee|leg',foot:'rearfoot|foot|ankle',
  arm:'upperarm|uparm|arm',forearm:'lowerarm|forearm|elbow',hand:'hand|wrist',
  heel:'heel',ball:'ball',toe:'toebase|toes|toe',middle:'middle0?1|middleproximal|middle'
};
const suffix=new RegExp(`(left|right|l|r)?(${Object.entries(roles).map(([k,v])=>`(?<${k}>${v})`).join('|')})(left|right|l|r)?$`);
export function identify(node) {
  // Portuguese E/D (esquerda/direita) must not be interpreted on English
  // names such as RigLegEnd. Require a complete role and side token.
  const pt=/(?:^|[_.-])(coxa|canela|p[eé])[_.-](e|d|esquerd[ao]|direit[ao])$/i.exec(node.name);
  if(pt) {
    const part=pt[1].toLowerCase();
    return {role:part==='coxa'?'thigh':part==='canela'?'shin':'foot',side:/^e/i.test(pt[2])?'l':'r'};
  }
  const match=suffix.exec(node.name.toLowerCase().replace(/[._]\d+$/,'').replace(/[^a-z0-9]/g,''));
  if(!match) return {};
  const role=Object.keys(match.groups).find(k=>match.groups[k]);
  return {role,side:(match.at(-1)||match[1])?.[0],token:match[2]};
}

function markers(joints,side,arm) {
  const end=joints[2],found={};
  end.traverse(node=>{
    const id=identify(node);
    if(arm ? id.role!=='middle'||node.parent!==end : !['heel','ball','toe'].includes(id.role)) return;
    if(found[id.role] || id.side && id.side!==side) throw Error(`Ambiguous ${id.role} under ${end.name}`);
    found[id.role]=node;
  });
  if(arm) {
    // Estimate a material point inside the hand, not a moving finger joint.
    const offset=found.middle?.position.clone().multiplyScalar(.79);
    return {joints,kind:2,primary:end,secondary:end,offset};
  }
  if(found.heel && found.ball) return {joints,kind:0,primary:found.heel,secondary:found.ball};
  const primary=found.ball??found.toe??end;
  return {joints,kind:primary===end?3:1,primary,secondary:primary};
}

// Some exporters number a whole leg branch instead of naming its joints.
// Infer roles from parent order and proportions, not the actual indices.
// Reject branches with twist/intermediate joints rather than guessing.
function numberedLegs(root,rig) {
  const pattern=/leg[._-]?(?:joint[._-]?)?(left|right|l|r)[._-]?(\d+)$/i;
  root.traverse(upper=>{
    const id=pattern.exec(upper.name);
    if(!id || !upper.parent || pattern.test(upper.parent.name)) return;
    const branch=[upper];
    let last=+id[2];
    for(let i=0;i<4;i++) {
      const next=branch[i].children.filter(b=>pattern.test(b.name));
      if(!next.length) break;
      if(next.length!==1) return;
      const match=pattern.exec(next[0].name);
      if(match[1].toLowerCase()!==id[1].toLowerCase() || +match[2]<=last) return;
      branch.push(next[0]);last=+match[2];
    }
    if(branch.length!==4) return;
    const [,shin,foot,toe]=branch;
    const a=shin.position.length(),b=foot.position.length(),c=toe.position.length();
    if(!(a>0 && b>.5*a && b<2*a && c>.05*b && c<.95*b)) return;
    const slot=id[1][0].toLowerCase()==='l'?0:1;
    if(rig[slot]) throw Error(`Ambiguous numbered leg at ${upper.name}`);
    rig[slot]={joints:[upper,shin,foot],kind:1,primary:toe,secondary:toe};
  });
}

// A caller can supply the two leg chains when names do not encode roles.
// Resolve once and retain the original clip bindings, including toe tracks.
export function mappedLegs(root,legs) {
  if(!Array.isArray(legs) || legs.length!==2) throw Error('Expected two leg maps, left then right');
  const nodes=new Map();
  root.traverse(node=>{if(node.name) nodes.set(node.name,nodes.has(node.name)?null:node);});
  return legs.map(names=>{
    if(!Array.isArray(names) || ![3,4].includes(names.length)) throw Error('Expected hip, knee, foot and optional toe names');
    const [hip,knee,foot,tip]=names.map(name=>{
      const node=nodes.get(name);
      if(!node) throw Error(`Missing or ambiguous joint: ${name}`);
      return node;
    });
    if(knee.parent!==hip || foot.parent!==knee || tip && tip.parent!==foot)
      throw Error('Expected direct hip → knee → foot → optional toe links');
    return {joints:[hip,knee,foot],kind:tip?1:3,primary:tip??foot,secondary:tip??foot};
  });
}

// Require a bilateral pair. An unlabelled interior joint is safe only when
// both the end effector and another role agree on the consecutive chain.
export function discoverRig(root) {
  const rig=[],names=new Set(),duplicates=new Set();
  root.traverse(end=>{
    if(names.has(end.name)) duplicates.add(end.name);
    names.add(end.name);
    const id=identify(end),arm=id.role==='hand';
    if(!arm && id.role!=='foot') return;
    let middle=end.parent,upper=middle?.parent;
    if(!upper?.parent) return;
    let a=identify(upper),b=identify(middle);
    // A named knee followed by a short articulated shin: rotate the
    // entire knee-to-foot vector and keep the internal shin pose intact.
    if(!arm && a.token==='knee' && b.token==='shin') {
      if(!a.side || b.side!==a.side || id.side!==a.side ||
          middle.position.length()>=.5*Math.min(upper.position.length(),end.position.length())) return;
      middle=upper;upper=upper.parent;
      b=a;a=identify(upper);
      if(!upper.parent || a.role!=='thigh' || a.side!==b.side) return;
    }
    // 'Leg' is normally a shin (UpLeg/Leg), except in a complete
    // Leg/LowerLeg chain with three concordant side labels.
    if(!arm && a.token==='leg' && b.token==='lowerleg' && id.side && a.side===id.side && b.side===id.side)
      a.role='thigh';
    if(!a.role && !b.role || a.role && a.role!==(arm?'arm':'thigh') || b.role && b.role!==(arm?'forearm':'shin')) return;
    const side=id.side??b.side??a.side;
    if(!side) return;
    if(a.side && a.side!==side || b.side && b.side!==side) throw Error(`Inconsistent limb sides at ${end.name}`);
    const slot=(arm?2:0)+(side==='r'?1:0);
    if(rig[slot]) throw Error(`Ambiguous limb: ${rig[slot].joints[2].name} and ${end.name}`);
    rig[slot]=markers([upper,middle,end],side,arm);
  });
  if(!rig[0] && !rig[1]) numberedLegs(root,rig);
  if(!rig[0]||!rig[1]) throw Error('Unsupported rig: expected left and right hip–knee–foot chains');
  if(rig.length>2 && (!rig[2]||!rig[3])) throw Error('Unsupported rig: incomplete arm pair');
  const used=new Set();
  for(const limb of rig) for(const node of limb.joints) {
    if(!node.name || duplicates.has(node.name) || used.has(node)) throw Error(`Ambiguous joint: ${node.name}`);
    used.add(node);
  }
  return rig;
}

// The caller updates world matrices once per pose. No animation channels,
// user data, support callbacks or prior detector outputs enter this sample.
const point=new Vector3();
export function observeRig(rig,rows,frame) {
  for(let i=0;i<rig.length;i++) {
    const {joints,kind,primary,secondary,offset}=rig[i],r=(frame*rig.length+i)*32;
    for(let j=0;j<3;j++) point.setFromMatrixPosition(joints[j].matrixWorld).toArray(rows,r+j*3);
    if(offset) point.copy(offset).applyMatrix4(primary.matrixWorld);
    else point.setFromMatrixPosition(primary.matrixWorld);
    point.toArray(rows,r+9);
    if(secondary!==primary) point.setFromMatrixPosition(secondary.matrixWorld);
    point.toArray(rows,r+13);
    rows[r+16]=kind;
  }
}
