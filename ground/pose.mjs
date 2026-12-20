// Authored trajectories in metres and degrees -> a concrete GAUGE pose.
// This is the source animator, not the skating correction. No score input.
import {Vector3,Quaternion,Euler,MathUtils} from 'three';
const X=new Vector3(1,0,0), DOWN=new Vector3(0,-1,0), UP=new Vector3(0,1,0);
const DEG=MathUtils.DEG2RAD;
const vec=a=>new Vector3().fromArray(a);
const turn=([x,y,z]=[0,0,0])=>new Quaternion().setFromEuler(new Euler(x*DEG,y*DEG,z*DEG,'YXZ'));
const fingers=['Thumb','Index','Middle','Ring','Pinky'];
const sides=['L','R'];
const plus=(p,q,v)=>v.applyQuaternion(q).add(p);
function joints({pelvis,hip,chest}) {
  const h=turn(hip), c=turn(chest), p=vec(pelvis);
  const spine=h.clone().slerp(c,.34), ribs=h.clone().slerp(c,.70);
  const neck=plus(plus(plus(p,h,new Vector3(0,.115,0)),spine,new Vector3(0,.130,0)),ribs,new Vector3(0,.130,0));
  return {h,c,spine,ribs,p,neck};
}
function pair(p,q,x,y) {return [x,-x].map(s=>plus(p,q,new Vector3(s,y,0)).toArray());}
export function shoulders(pose) {const {neck,c}=joints(pose);return pair(neck,c,.216,.155);}
export function hips(pose) {return pair(vec(pose.pelvis),turn(pose.hip),.105,0);}

function bend(a,target,hint,upper,lower) {
  const line=target.clone().sub(a), d=MathUtils.clamp(line.length(),Math.abs(upper-lower)+.0001,upper+lower-.0001);
  if (line.lengthSq()<1e-14) line.copy(DOWN);
  line.normalize();
  const along=(upper*upper-lower*lower+d*d)/(2*d);
  let pole=vec(hint);
  pole.addScaledVector(line,-pole.dot(line));
  if (pole.lengthSq()<1e-10) pole=new Vector3().crossVectors(line,Math.abs(line.x)<.9?X:UP);
  const middle=a.clone().addScaledVector(line,along).addScaledVector(pole.normalize(),Math.sqrt(Math.max(0,upper*upper-along*along)));
  return [middle,a.clone().addScaledVector(line,d)];
}

export function director(bones) {
  const rest=new Map(),lengths=new Map(),bind=new Map();
  const world=new Map();
  for(const [name,b] of bones) {
    rest.set(name,b.getWorldQuaternion(new Quaternion()).normalize());
    world.set(b,new Quaternion());
    bind.set(b,b.quaternion.clone());
    lengths.set(name,b.position.length());
  }
  const pelvis=bones.get('Pelvis'), parent=pelvis.parent.getWorldQuaternion(new Quaternion()).invert();
  const direction=name=>UP.clone().applyQuaternion(rest.get(name));
  function set(name,deflection) {
    const b=bones.get(name),absolute=world.get(b);
    absolute.multiplyQuaternions(deflection,rest.get(name));
    b.quaternion.copy(world.get(b.parent)).invert().multiply(absolute).normalize();
  }
  function point(name,a,b) {
    set(name,new Quaternion().setFromUnitVectors(direction(name),b.clone().sub(a).normalize()));
  }
  world.get(pelvis.parent).copy(parent).invert();
  return pose=>{
    const {p,neck,h,c,spine,ribs}=joints(pose), head=turn(pose.head??pose.chest);
    pelvis.position.copy(p).applyQuaternion(parent);
    set('Pelvis',h);set('Spine',spine);set('Spine2',ribs);set('Chest',c);
    set('Neck',c.clone().slerp(head,.55));set('Head',head);
    for (const [i,s] of sides.entries()) {
      const sign=i===0?1:-1, k='_'+s;
      set('Clavicle'+k,c);
      const hip=plus(p,h,new Vector3(.105*sign,0,0));
      const shoulder=plus(neck,c,new Vector3(.216*sign,.155,0));
      const foot=pose.feet[i];
      const [knee,ankle]=bend(hip,vec(foot.p),foot.pole??[sign*.08,0,1],lengths.get('Shin'+k),lengths.get('Foot'+k));
      point('Thigh'+k,hip,knee);point('Shin'+k,knee,ankle);
      set('Foot'+k,turn(foot.rot));set('Toe'+k,turn(foot.toeRot??foot.rot));
      const hand=pose.hands?.[i]??{p:shoulder.clone().add(new Vector3(.075*sign,-.55,.09)).toArray()};
      const [elbow,wrist]=bend(shoulder,vec(hand.p),hand.pole??[.35*sign,-.55,-1],lengths.get('Forearm'+k),lengths.get('Hand'+k));
      point('Arm'+k,shoulder,elbow);point('Forearm'+k,elbow,wrist);
      const handBase=new Quaternion().setFromUnitVectors(direction('Hand'+k),DOWN);
      set('Hand'+k,turn(hand.rot).multiply(handBase));
      for(const [digit,name] of fingers.entries()) {
        const grip=(Array.isArray(hand.curl)?hand.curl[digit]:hand.curl)??.28;
        for (let j=0;j<3;j++) {
          const angle=(digit===0?[18,24,27]:[59,73,43])[j]*DEG*grip;
          const b=bones.get(name+(j+1)+k);
          b.quaternion.copy(bind.get(b)).multiply(new Quaternion().setFromAxisAngle(X,-angle));
          if(digit===0 && j===0) b.quaternion.multiply(turn([0,0,26*sign*grip]));
        }
      }
    }
  };
}
