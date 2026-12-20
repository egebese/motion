import {cases} from './conditions.mjs';

export async function calibration(record) {
  for (const [set,condition,settings] of cases()) {
    for (const objective of ['motion','carriage']) await record(set,condition,{...settings,objective});
  }
  for (const [condition,program] of [['short',{objective:'motion',rig:0,strength:1}],['tall',{objective:'carriage'}]]) {
    for (const substeps of [8,16,32]) for (const kick of [-120,-30,0,30,120]) {
      await record('sensitivity',condition,program,{kick,substeps});
    }
  }
  // These proportions were inspected during development, unlike challenge.
  const bodies=[{thigh:.39,shin:.46,kneeMax:117},{thigh:.49,shin:.44,kneeMax:101},{thigh:.51,shin:.57,kneeMax:94}];
  for (const objective of ['motion','carriage']) for (const [stride,rise] of [[.35,.025],[.54,.085]]) {
    for (const [condition,push] of [['forward',42],['backward',-34]]) for (let rig=0;rig<3;rig++) {
      const program={rig,bodies,stride,rise,push,strength:1,objective};
      for (const kick of [0,-30,30]) await record('transfer',condition,program,{kick});
    }
  }
}
export async function challenge(record) {
  // Held out for Study 05 only. Its failures informed Study 06.
  const bodies=[{thigh:.41,shin:.425,kneeMax:121},{thigh:.475,shin:.49,kneeMax:109},{thigh:.535,shin:.555,kneeMax:90}];
  const schedules={
    steady:{push:37,mass:72},
    windows:{push:-28,mass:79,payload:3,offset:.12,events:[{from:16,to:63,push:30},{from:51,to:83,push:-17}]},
  };
  for (const objective of ['motion','carriage']) for (const [stride,rise] of [[.33,.012],[.47,.045],[.58,.075]]) {
    for (const [condition,schedule] of Object.entries(schedules)) for (let rig=0;rig<3;rig++) {
      const program={rig,bodies,stride,rise,strength:1,objective,...schedule};
      for (const kick of [0,-30,30]) await record('challenge',condition,program,{kick});
    }
  }
}
