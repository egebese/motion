// Colours, labels and drawing primitives are shared with Study 07.
export const ink = '#18292d', muted = '#53666a', alert = '#aa3518', paper = '#fcfdfb';
export const teal = '#00675e', indigo = '#475281', amber = '#a64b13';
export const modes = {fixed:'Sabit', feedback:'Düzeltme', edge:'Tork / taban sınırı', friction:'Sürtünme sınırı'};
export const label = n => n.toFixed(1).replace('.',',');

export function resize(ctx) {
  const canvas = ctx.canvas, ratio = Math.min(2,window.devicePixelRatio || 1);
  canvas.width = Math.round(canvas.clientWidth*ratio);
  canvas.height = Math.round(canvas.clientHeight*ratio);
  ctx.setTransform(ratio,0,0,ratio,0,0);
}
export function line(ctx,x,y,u,v,color,size=1) {
  ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(u,v);
  ctx.strokeStyle = color; ctx.lineWidth = size; ctx.stroke();
}
export function dot(ctx,x,y,r,color,fill=paper) {
  ctx.beginPath(); ctx.arc(x,y,r,0,2*Math.PI);
  ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke();
}
export function arrow(ctx,x,y,dx,dy,color) {
  const length = Math.hypot(dx,dy);
  if (!length) return;
  const head = Math.min(9,length*.7);
  ctx.save(); ctx.translate(x,y); ctx.rotate(Math.atan2(dy,dx));
  line(ctx,0,0,length-head/2,0,paper,5);
  line(ctx,0,0,length-head/2,0,color,2.4);
  ctx.beginPath(); ctx.moveTo(length-head,-head*.48); ctx.lineTo(length,0); ctx.lineTo(length-head,head*.48);
  ctx.fillStyle = color; ctx.fill(); ctx.restore();
}
function panel(ctx,width,height,pair,trial,sample,color,time) {
  const {options:o,model:m} = pair;
  const {x,v,xi,cop,mode} = sample;
  const ended = trial.failureTime !== null && time >= trial.failureTime;
  const recovered = trial.recoveryTime !== null && time >= trial.recoveryTime;
  const heel = -o.sole/3, toe = 2*o.sole/3;
  const cx = width/2, floor = height-100, size = Math.min((floor-38)/o.height,width/.78);
  const top = floor-size*o.height, center = cx+x*size, r = Math.min(18,Math.max(10,size*.06));
  const extent = Math.min(width*.41,Math.max(55,size*.35));
  ctx.font = `600 ${width<225 ? 10 : 12}px ui-monospace, monospace`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineCap = ctx.lineJoin = 'round';
  // The last kinematic state is an event marker, never a post-failure rollout.
  ctx.save();
  if (ended) ctx.globalAlpha = .52;
  ctx.setLineDash([3,5]);
  line(ctx,cx-extent,top,cx+extent,top,'#a9bcb7');
  line(ctx,center,top,center,floor,muted);
  ctx.setLineDash([]);
  for (let k=-extent+7;k<=extent;k+=8) line(ctx,cx+k,floor+3,cx+k-5,floor+9,'#aabbb7');
  line(ctx,cx-extent,floor+3,cx+extent,floor+3,'#9bafaa',2);
  line(ctx,cx+heel*size,floor,cx+toe*size,floor,ink,6);
  line(ctx,cx+m.lo*size,floor,cx+m.hi*size,floor,'#77aa9f',4);
  // A massless telescoping strut, not a rigid link or articulated character.
  line(ctx,cx,floor,center,top,paper,13);
  line(ctx,cx,floor,center,top,color,9);
  line(ctx,cx,floor,center,top,'#ffffff90',3);
  const midX = cx+(center-cx)*.58, midY = floor+(top-floor)*.58;
  line(ctx,cx,floor,midX,midY,ink,14); line(ctx,cx,floor,midX,midY,'#ccdad7',11);
  dot(ctx,cx,floor,5,ink);
  if (cop !== null) {
    const px = cx+cop*size, cone = Math.min(35,(floor-top)*.22), arm = cone*o.mu;
    ctx.beginPath(); ctx.moveTo(px,floor); ctx.lineTo(px-arm,floor-cone); ctx.lineTo(px+arm,floor-cone);
    ctx.fillStyle = '#00675e24'; ctx.fill();
    for (const d of [-arm,arm]) line(ctx,px,floor,px+d,floor-cone,'#458776');
    const factor = m.weight*.00031*size;
    arrow(ctx,px,floor,(x-cop)/o.height*factor,-factor,teal);
    ctx.fillStyle = teal; ctx.fillRect(px-4,floor-4,8,8);
  }
  dot(ctx,center,top,r,color,paper); dot(ctx,center,top,r*.61,color,color);
  ctx.fillStyle = paper; ctx.fillRect(center-r*.61,top-1,r*1.22,2); ctx.fillRect(center-1,top-r*.61,2,r*1.22);
  // Velocity has its own scale; the arrow always starts at the mass.
  const dx = Math.sign(v)*Math.min(Math.abs(v)*size*.6,width*.46-Math.abs(center-cx)-r);
  arrow(ctx,center+Math.sign(v)*r,top,dx,0,amber);
  ctx.restore();
  ctx.fillStyle = ended ? alert : color;
  ctx.fillText(ended ? `Son · ${sample.t.toFixed(3).replace('.',',')} s` : recovered ? 'Eşik içinde' : modes[mode],cx,top-r-12);
  // Separate enlarged horizontal ruler. Different lanes keep coincident markers visible.
  const y = height-45, half = Math.min(width*.40,190);
  const range = Math.max(.10,toe*1.13), plotX = value => cx+half*Math.max(-1,Math.min(1,value/range));
  line(ctx,cx-half,y,cx+half,y,'#b3c4c0');
  line(ctx,plotX(heel),y,plotX(toe),y,'#c3d0ce',9);
  line(ctx,plotX(m.lo),y,plotX(m.hi),y,'#77aa9f',6);
  for (const mark of [-range,0,range]) line(ctx,plotX(mark),y-6,plotX(mark),y+6,muted);
  if (cop !== null) {
    const u = plotX(cop);
    line(ctx,u,y,u,y+14,teal); ctx.fillStyle = teal; ctx.fillRect(u-4,y+10,8,8);
  }
  dot(ctx,plotX(x),y,4,ink);
  const u = plotX(xi);
  line(ctx,u,y-2,u,y-14,amber);
  ctx.save(); ctx.translate(u,y-15); ctx.rotate(Math.PI/4);
  ctx.fillStyle = paper; ctx.fillRect(-4,-4,8,8); ctx.strokeStyle = amber; ctx.lineWidth = 2; ctx.strokeRect(-4,-4,8,8); ctx.restore();
  ctx.fillStyle = Math.abs(xi)>range ? alert : muted;
  ctx.fillText(`ξ ${label(100*xi)} cm${Math.abs(xi)>range ? ' · dışarıda' : ''}`,cx,y+32);
}

export function diagrams(canvas,graph,band) {
  const ctx = canvas.getContext('2d'), pen = graph.getContext('2d');
  const base = document.createElement('canvas'), chart = base.getContext('2d');
  let width, height, w, h, left, right, duration;
  const X = t => left+(right-left)*t/duration;
  function fit() {
    resize(ctx); resize(pen);
    width = canvas.clientWidth; height = canvas.clientHeight;
    w = graph.clientWidth; h = graph.clientHeight;
    base.width = graph.width; base.height = graph.height;
    chart.setTransform(pen.getTransform());
    const style = getComputedStyle(graph);
    left = parseFloat(style.getPropertyValue('--left')); right = w-parseFloat(style.getPropertyValue('--right'));
  }
  function traces(pair,key) {
    if (!w) return;
    duration = pair.options.duration;
    const {lo,hi} = pair.model, position = key==='x';
    const lower = position ? -.01 : lo, upper = position ? .01 : hi;
    band.textContent = position ? '±1 cm' : 'Tork / taban';
    let min = Math.min(lower,-.02), max = Math.max(upper,.02);
    for (const trial of [pair.fixed,pair.feedback]) for (const s of trial.samples) {
      if (s[key] === null) continue;
      min = Math.min(min,s[key]); max = Math.max(max,s[key]);
    }
    const Y = y => 10+(max-y)/(max-min)*(h-35);
    chart.clearRect(0,0,w,h); chart.fillStyle = '#e0ece7';
    chart.fillRect(left,Y(upper),right-left,Y(lower)-Y(upper));
    chart.font = '11px ui-monospace, monospace'; chart.fillStyle = muted;
    chart.textAlign = 'right'; chart.textBaseline = 'middle';
    for (const mark of [max,min]) {
      line(chart,left,Y(mark),right,Y(mark),'#cddbd6');
      chart.fillText(`${label(100*mark)}`,left-6,Y(mark));
    }
    line(chart,left,Y(0),right,Y(0),'#9eafab');
    chart.fillText('cm',left-6,(Y(max)+Y(min))/2);
    const delayX = X(pair.options.delay);
    line(chart,delayX,4,delayX,h-20,'#9a761e',1.5);
    const ticks = w<420 ? 4 : 8;
    for (let i=0;i<=ticks;i++) {
      const t = i*duration/ticks;
      chart.textAlign = i===0 ? 'left' : i===ticks ? 'right' : 'center';
      chart.fillText(`${Number(t.toFixed(3)).toString().replace('.',',')} s`,X(t),h-7);
    }
    for (const trial of [pair.feedback,pair.fixed]) {
      const fixed = trial===pair.fixed;
      chart.strokeStyle = fixed ? indigo : teal; chart.lineWidth = 2;
      if (fixed) chart.setLineDash([5,4]);
      chart.beginPath();
      let previous = null;
      for (const s of trial.samples) {
        if (key==='cop' && previous!==null) chart.lineTo(X(s.t),Y(previous));
        if (s[key]===null) break;
        chart.lineTo(X(s.t),Y(s[key])); previous = s[key];
      }
      chart.stroke(); chart.setLineDash([]);
      if (trial.status==='fail') {
        const x = X(trial.failureTime), y = Y(previous ?? 0);
        if (previous===null) line(chart,x,6,x,h-20,alert,2);
        else {
          line(chart,x-4,y-4,x+4,y+4,alert,2); line(chart,x+4,y-4,x-4,y+4,alert,2);
        }
      } else if (trial.status==='recovered') {
        const s = trial.samples[Math.round(trial.recoveryTime*pair.options.rate)];
        dot(chart,X(s.t),Y(s[key]),3,teal);
      }
    }
  }
  function draw(pair,a,b,time) {
    if (!width || !height || !w) return;
    ctx.clearRect(0,0,width,height);
    panel(ctx,width/2,height,pair,pair.fixed,a,indigo,time);
    ctx.save(); ctx.translate(width/2,0);
    panel(ctx,width/2,height,pair,pair.feedback,b,teal,time); ctx.restore();
    pen.clearRect(0,0,w,h); pen.drawImage(base,0,0,w,h);
    const x = X(time);
    line(pen,x,3,x,h-19,ink,1.5);
    pen.fillStyle = ink; pen.beginPath(); pen.moveTo(x-5,0); pen.lineTo(x+5,0); pen.lineTo(x,7); pen.fill();
  }
  return {fit,traces,draw};
}
