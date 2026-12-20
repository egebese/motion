// Paired Study 02/03 stress grid. Do not select only the successful inputs.
export const terrains = [[.32,0],[.56,.12],[.68,.06],[.56,.24]];
export const variants = {
  reference: {}, gravity: {push:0}, reverse: {push:-65}, slippery: {mu:.06},
  strong: {strength:1.5}, weak: {strength:.65}, halfSole: {sole:.12},
  point: {sole:0}, stiff: {ankleRange:35}, heavy: {mass:100},
};

export function* cases() {
  for (const [stride,rise] of terrains) for (const [condition,variant] of Object.entries(variants)) {
    for (let rig=0;rig<3;rig++) yield ['paired',condition,{rig,stride,rise,strength:1,...variant}];
  }
  // Deliberately disjoint body proportions and placements; never tune on frame indices.
  for (const [stride,rise] of [[.38,.04],[.52,.09],[.61,.03]]) for (let rig=0;rig<3;rig++) {
    const bodies = [{thigh:.42,shin:.40,kneeMax:118},{thigh:.46,shin:.51,kneeMax:100},{thigh:.56,shin:.53,kneeMax:85}];
    for (const [condition,v] of Object.entries({carry:{payload:10,offset:.16},
      pulse:{push:0,events:[{from:28,to:66,push:80,payload:8},{from:58,to:92,push:-55}]},
      back:{push:-55,payload:6,offset:-.18}})) {
      yield ['holdout',condition,{rig,bodies,stride,rise,...v}];
    }
  }
  for (const step of [.005,.0025,.00125]) for (const budget of [0,.005,.01,.02,.04,.06]) {
    yield ['resolution','limit',{budget,step}];
  }
}
