// +X forward, +Y up, hinge axes +Z. This model has no ground welds, root
// actuators or tracking constraints. Only physical foot pads can touch a plate.
const radians = Math.PI/180;
export const padRadius=.012;
export const railLimit=450;

function inertial(mass,x,y,inertia) {
  // Only Izz participates in planar motion; choose physical transverse moments.
  return `<inertial mass="${mass}" pos="${x} ${y} 0" diaginertia="${inertia} ${inertia} ${inertia}"/>`;
}

export function modelXML(rig,o,substeps) {
  const {thigh,shin,kneeMax,kneeMin}=rig;
  const {mass,sole,ankleRange,payload,offset,mu,rise}=o;
  const rail=o.objective==='carriage';
  const joint=(name,range,armature)=>`<joint name="${name}" type="hinge" axis="0 0 1" armature="${armature}" ${range ? `range="${range}"` : ''}/>`;
  const rod=(length,share)=>inertial(mass*share,0,-length/2,mass*share*length**2/12);
  function leg(name,mask,z) {
    const pad=x=>`<geom type="sphere" pos="${x} ${padRadius} 0" size="${padRadius}" contype="${mask}" conaffinity="0"/>`;
    return `<body name="${name}-thigh" pos="0 0 ${z}">
      ${joint(name+'-hip',null,.08)} ${rod(thigh,.1)}
      <body name="${name}-shin" pos="0 ${-thigh} 0">
        ${joint(name+'-knee',`${-kneeMax*radians} ${-kneeMin*radians}`,.06)} ${rod(shin,.05)}
        <body name="${name}-foot" pos="0 ${-shin} 0">
          ${joint(name+'-ankle',`${-ankleRange*radians} ${ankleRange*radians}`,.045)}
          ${inertial(.05,sole/6,padRadius,.05*(sole**2+.024**2)/12)}
          ${pad(-sole/3)} ${sole ? pad(2*sole/3) : ''}
          <site name="${name}" type="box" pos="${sole/6} 0 0" size="${sole/2+.03} .05 .05"/>
        </body>
      </body>
    </body>`;
  }
  // A light physical mounting block for the slider. The nominal translating
  // torso and attached cargo retain their original masses and moment arms.
  const torso=.7*mass, upper=torso+payload;
  const upperInertia=torso*(.58**2+.22**2)/12+payload*.18**2/6+torso*payload/upper*(offset**2+.03**2);
  const body=inertial(upper,offset*payload/upper,(torso*.27+payload*.24)/upper,upperInertia);
  const plate=(mask,h)=>`<geom type="plane" zaxis="0 1 0" pos="0 ${h} 0" size="0 0 .1" contype="0" conaffinity="${mask}"/>`;
  return `<mujoco model="Motion 05">
    <compiler angle="radian" autolimits="true"/>
    <option timestep="${1/(60*substeps)}" gravity="0 -9.81 0" integrator="implicitfast" cone="elliptic" impratio="50" solver="Newton" iterations="30" tolerance="1e-10"/>
    <default>
      <geom condim="3" friction="${mu} .001 .001" solref=".0045 1" solimp=".995 .999 .001"/>
      <joint solreflimit=".006 1" solimplimit=".98 .999 .001"/>
    </default>
    <worldbody>
      ${plate(1,0)} ${plate(2,rise)}
      <body name="pelvis">
        <joint type="slide" axis="1 0 0"/><joint type="slide" axis="0 1 0"/>
        <joint type="hinge" axis="0 0 1"/>
        ${rail ? `${inertial(.1,0,0,.001)}<body name="upper"><joint name="rail" type="slide" axis="1 0 0" range="-.18 .18"/>${body}</body>` : body}
        ${leg('rear',1,-.1)} ${leg('front',2,.1)}
      </body>
    </worldbody>
    <sensor>
      <touch name="rearN" site="rear"/><touch name="frontN" site="front"/>
      <subtreelinvel body="pelvis"/>
    </sensor>
  </mujoco>`;
}

// No interpolation or IK in readback: these are the actual integrated DOFs.
export function poseFromState(q,rig,rail) {
  const [x,y,pitch]=q;
  function leg(i,z) {
    const a=pitch+q[i], b=a+q[i+1];
    const knee=[x+rig.thigh*Math.sin(a),y-rig.thigh*Math.cos(a),z];
    const ankle=[knee[0]+rig.shin*Math.sin(b),knee[1]-rig.shin*Math.cos(b),z];
    return {hip:[x,y,z],knee,ankle,foot:b+q[i+2]};
  }
  return {hip:[x,y,0],pitch,carriage:rail?q[3]:0,rear:leg(rail?4:3,-.1),front:leg(rail?7:6,.1)};
}
