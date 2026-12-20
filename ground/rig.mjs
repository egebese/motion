// Any rigid Three.js skeleton. Supply a neutral, unscaled world parent for
// the actor. One call per frame before the offline solve, one during bake.
import {Vector3,Quaternion,Matrix4} from 'three';

export function bindRig(pivot,chains) {
  if(!chains.length || chains.length>8) throw new RangeError('Expected 1–8 limb chains');
  const unique=new Set();
  for(const [a,b,c] of chains) {
    if(b.parent!==a || (c.parent!==b && c.parent?.parent!==b) || !a.parent)
      throw Error('Expected upper, lower and distal joints with at most one intervening shin');
    for(const node of c.parent===b?[a,b,c]:[a,b,c.parent,c]) {
      if(unique.has(node)) throw Error('Limb chains must be disjoint');
      unique.add(node);
    }
  }
  const ap=new Vector3(),bp=new Vector3(),cp=new Vector3(),root=new Vector3();
  const mid=new Vector3(),end=new Vector3(),from=new Vector3(),to=new Vector3();
  const parent=new Quaternion(),upper=new Quaternion(),lower=new Quaternion(),old=new Quaternion();
  const basis=new Matrix4();
  const rotation=(node,target)=>target.setFromRotationMatrix(basis.extractRotation(node.matrixWorld)).normalize();
  function pose(row,base,index) {
    const [a,b,c]=chains[index];
    ap.setFromMatrixPosition(a.matrixWorld).toArray(row,base);
    bp.setFromMatrixPosition(b.matrixWorld).toArray(row,base+3);
    cp.setFromMatrixPosition(c.matrixWorld).toArray(row,base+6);
  }
  function capture(rows,frame,supports) {
    pivot.updateWorldMatrix(true,true);
    for(let i=0;i<chains.length;i++) {
      const r=(frame*chains.length+i)*32,s=supports[i];
      pose(rows,r,i);
      rows[r+12]=s?1:0;
      if(s) {
        s.point.toArray(rows,r+9);
        (s.previous??s.point).toArray(rows,r+13);
        rows[r+16]=s.height??0;
      }
    }
  }
  function apply(solution,frame) {
    // Input pose has already been restored for this frame. Keep the original
    // world matrices frozen until every branch has been rotated.
    const k=frame*chains.length*32;
    root.fromArray(solution,k+17);
    pivot.position.add(root);
    for(let i=0;i<chains.length;i++) {
      const r=k+i*32;
      if(solution[r+30]===0) continue;
      const [a,b,c]=chains[i];
      ap.fromArray(solution,r);bp.fromArray(solution,r+3);cp.fromArray(solution,r+6);
      mid.fromArray(solution,r+20);end.fromArray(solution,r+23);
      upper.setFromUnitVectors(from.subVectors(bp,ap).normalize(),to.subVectors(mid,ap).sub(root).normalize()).multiply(rotation(a,old));
      lower.setFromUnitVectors(from.subVectors(cp,bp).normalize(),to.subVectors(end,mid).normalize()).multiply(rotation(b,old));
      a.quaternion.copy(rotation(a.parent,parent).invert().multiply(upper)).normalize();
      b.quaternion.copy(upper.invert().multiply(lower)).normalize();
      if(c.parent!==b) {
        // Frozen world matrices: the lower-link swing also carries the
        // unedited intermediate bone. Undo its new world rotation, not
        // just the knee's, when restoring the distal orientation.
        lower.multiply(rotation(b,old).invert()).multiply(rotation(c.parent,parent));
      }
      c.quaternion.copy(lower.invert().multiply(rotation(c,old))).normalize();
    }
  }
  return {pose,capture,apply};
}
