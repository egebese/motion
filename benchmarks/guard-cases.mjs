import {calibration,challenge} from './forward-cases.mjs';

// Evaluated once at 0.4 degrees, then replayed after the 480 Hz sensitivity
// correction. Different timing from 05, not a blind test of the final gain.
async function timing(record) {
  const bodies=[{thigh:.40,shin:.455,kneeMax:115},{thigh:.505,shin:.47,kneeMax:104},{thigh:.555,shin:.515,kneeMax:88}];
  const schedules={steady:{push:46,mass:70},load:{push:-31,mass:77,payload:4,offset:.10,
    events:[{from:24,to:54,push:49},{from:66,to:77,push:-9}]}};
  for (const objective of ['motion','carriage']) for (const [stride,rise] of [[.36,.018],[.49,.055],[.57,.081]]) {
    for (const [condition,schedule] of Object.entries(schedules)) for (let rig=0;rig<3;rig++) {
      const p={rig,bodies,stride,rise,strength:1,objective,...schedule};
      await record('timing',condition,p);
      for (const sign of [-1,1]) {
        await record('timing',condition,p,{kick:45*sign,start:22,stop:26});
        await record('timing',condition,p,{kick:22.5*sign,start:73,stop:81});
      }
    }
  }
}

// Previously unseen at 0.8 degrees. Replayed after geometry scaling.
async function transfer(record) {
  const bodies=[{thigh:.415,shin:.44,kneeMax:119},{thigh:.47,shin:.485,kneeMax:102},{thigh:.54,shin:.545,kneeMax:87}];
  for (const objective of ['motion','carriage']) for (const [stride,rise] of [[.37,.03],[.51,.06],[.59,.07]]) {
    for (let rig=0;rig<3;rig++) {
      const p={rig,bodies,stride,rise,mass:74,push:41,strength:1,objective};
      for (const start of [39,83]) for (const kick of [-36,36]) {
        await record('phase',start===39?'approach':'return',p,{kick,start,stop:start+5});
      }
    }
  }
}

export async function scheduleCases(record) {
  await calibration(record);
  await challenge(record);
  await timing(record);
  await transfer(record);
  // Final matched replication: another anatomy, a longer impulse and a fixed
  // mass offset. Retain every request, including planning refusals.
  const bodies=[{thigh:.38,shin:.465,kneeMax:120},{thigh:.50,shin:.455,kneeMax:108},{thigh:.565,shin:.51,kneeMax:91}];
  for (const objective of ['motion','carriage']) for (const [stride,rise] of [[.34,.02],[.48,.05],[.575,.08]]) {
    for (let rig=0;rig<3;rig++) for (const kick of [-20,20]) {
      const p={rig,bodies,stride,rise,mass:71,payload:2,offset:.09,push:32,strength:1,objective};
      await record('replication','offset',p,{kick,start:56,stop:65});
    }
  }
}
