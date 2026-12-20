// Windows are inclusive phases in 32nds, read from uncorrected FK on a
// neutral actor, before comparing any repaired tracks. They never reach IK.
// A plant spanning a seam is scored through it on the next translated lap.
export const trials = {
  knight: {
    carrier:'hips', markers:['toesl','toesr'],
    actions:[
      ['walk',72,'Walk A',[0,0,1],[4,14],[20,30]],
      ['walk-b',73,'Walk B',[0,0,1],[4,14],[20,30]],
      ['reverse',74,'Backpedal',[0,0,-1],[18,28],[2,12]],
      ['creep',75,'Slow walk',[0,0,.65],[4,14],[20,30]],
      ['run',48,'Run A',[0,0,4],[6,8],[22,24]],
      ['run-b',49,'Run B',[0,0,2.5],[4,8],[20,24]],
      ['left',50,'Strafe left',[3.5,0,2],[6,8],[22,24]],
      ['right',51,'Strafe right',[-3.5,0,2],[6,8],[22,24]],
      ['idle',36,'Idle',[0,0,0],[0,32],[0,32]]
    ],negative:[40]
  },
  walker: {
    carrier:'Skeleton_torso_joint_1',markers:['leg_joint_L_5','leg_joint_R_5'],
    actions:[['walk',0,'Walking cycle',[0,0,1],[15,20],[31,36]]],negative:[]
  },
  astronaut: {
    carrier:'mixamorigHips',markers:['mixamorigLeftToeBase','mixamorigRightToeBase'],
    actions:[['walk',1,'Walk',[0,0,1.2],[13,19],[29,35]],['run',2,'Run',[0,0,3.75],[14,17],[30,33]],
      ['idle',0,'Idle',[0,0,0],[0,32],[0,32]]],negative:[4]
  }
};

export function cases(model) {
  const {markers,actions}=trials[model.id];
  return actions.flatMap(([key,clipIndex,title,velocity,...ranges])=>{
    const windows=ranges.map(([a,b],i)=>({marker:markers[i],from:a/32,to:b/32}));
    const base={model:model.id,clipIndex,title,looped:true,windows};
    const id=model.id+'-'+key;
    const rows=[{...base,id,condition:'game',velocity}];
    if(velocity.some(Boolean)) rows.push({...base,id:id+'-stress',condition:'stress',velocity:velocity.map(v=>v*1.12)});
    return rows;
  });
}
