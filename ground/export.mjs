// For the bundled uncompressed GLBs only. Append float channels without
// rebuilding the original mesh, textures, materials or bind matrices.
export function appendAnimation(source) {
  const view=new DataView(source),size=view.getUint32(12,true),bin=20+size;
  if(view.getUint32(0,true)!==0x46546c67||view.getUint32(bin+4,true)!==0x004e4942) throw Error('Expected binary glTF');
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(source,20,size)));
  const parts=[new Uint8Array(source,bin+8,view.getUint32(bin,true))];
  let length=parts[0].byteLength;
  function accessor(data,width,extra={}) {
    const bufferView=doc.bufferViews.push({buffer:0,byteLength:data.byteLength,byteOffset:length})-1;
    length+=data.byteLength;parts.push(new Uint8Array(data.buffer,data.byteOffset,data.byteLength));
    const type=['','SCALAR','','VEC3','VEC4'][width];
    return doc.accessors.push({bufferView,componentType:5126,count:data.length/width,type,...extra})-1;
  }
  return {doc,accessor,finish(){
    doc.buffers[0].byteLength=length;
    const json=new TextEncoder().encode(JSON.stringify(doc)),pad=(4-json.length%4)%4;
    const offset=20+json.length+pad,bytes=new Uint8Array(offset+8+length),out=new DataView(bytes.buffer);
    out.setUint32(0,0x46546c67,true);out.setUint32(4,2,true);out.setUint32(8,bytes.length,true);
    out.setUint32(12,json.length+pad,true);out.setUint32(16,0x4e4f534a,true);
    bytes.set(json,20);bytes.fill(32,20+json.length,offset);
    out.setUint32(offset,length,true);out.setUint32(offset+4,0x004e4942,true);
    let cursor=offset+8;
    for(const p of parts) {bytes.set(p,cursor);cursor+=p.length;}
    return bytes;
  }};
}

export function exportPair(source,take) {
  const {doc,accessor,finish}=appendAnimation(source);
  const {move,actor,tracks,frames,keys,density,duration,travelFactor,segments}=take;
  const nodes=new Map(doc.nodes.map((n,i)=>[n.name.replaceAll('.','_'),i]));
  const clocks=new Map();
  const clock=n=>{
    if(!clocks.has(n)) {
      const times=Float32Array.from({length:n+1},(_,i)=>duration*i/n);
      clocks.set(n,accessor(times,1,{min:[0],max:[times[n]]}));
    }
    return clocks.get(n);
  };
  const movable=new Set(actor.limbs.flat()),shared=new Map();
  const supports=segments.map(({name,bone,local,first,last})=>({name,bone,local:local.toArray(),from:first*duration/frames,to:last*duration/frames}));
  doc.animations=['raw','ground'].map(method=>{
    const channels=[],samplers=[],data=tracks[method];
    function track(name,offset,width,edited) {
      const node=nodes.get(name);
      if(node===undefined) throw Error('Unmapped GAUGE bone '+name);
      const n=edited && method==='ground'?frames:keys;
      let output=shared.get(offset);
      if(output===undefined) {
        const values=new Float32Array((n+1)*width);
        for(let i=0;i<=n;i++) {
          const k=(n===frames?i:i*density)*actor.width+offset;
          let flip=false;
          if(width===4 && i) {
            let dot=0;
            for(let j=0;j<4;j++) dot+=values[(i-1)*4+j]*data[k+j];
            flip=dot<0;
          }
          for(let j=0;j<width;j++) values[i*width+j]=flip?-data[k+j]:data[k+j];
        }
        output=accessor(values,width);
        if(!edited) shared.set(offset,output);
      }
      const sampler=samplers.push({input:clock(n),output,interpolation:'LINEAR'})-1;
      channels.push({sampler,target:{node,path:width===4?'rotation':'translation'}});
    }
    track('Root',0,3,true);track('Pelvis',3,3,false);
    let j=0;
    for(const [name,bone] of actor.bones) track(name,6+4*j++,4,movable.has(bone));
    const auto=method==='ground' && take.detection;
    return {name:`${move.id}-${auto?'auto':method}`,channels,samplers,
      extras:{loop:move.loop,worldTravel:true,travelFactor,...(auto?{detected:take.inferred,referenceSupports:supports}:{supports})}};
  });
  return finish();
}
