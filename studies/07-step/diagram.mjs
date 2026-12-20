import {resize,line,dot,arrow,label,modes,ink,muted,alert,paper,teal,indigo,amber} from '../04-recovery/diagram.mjs';

const idle = '#b5c4c1', ghost = '#8fa3a0', reachable = '#77aa9f';
const colors = {hold:indigo, step:teal};

function diamond(ctx,x,y) {
  ctx.save(); ctx.translate(x,y); ctx.rotate(Math.PI/4);
  ctx.fillStyle = paper; ctx.fillRect(-4,-4,8,8);
  ctx.strokeStyle = amber; ctx.lineWidth = 2; ctx.strokeRect(-4,-4,8,8); ctx.restore();
}
function panel(ctx,width,height,pair,trial,sample,color,time,view) {
  const {options:o,model:m} = pair;
  // Trial A keeps Study 04's samples: one fixed ankle, no second foot.
  const {x,v,xi,cop,mode,ankle=0,swing=null} = sample;
  const stepping = trial===pair.step && !pair.bound.inside;
  const landed = stepping && trial.landing!==null && sample.t>=trial.landing.t;
  const ended = trial.failureTime!==null && time>=trial.failureTime-1e-9;
  const recovered = trial.recoveryTime!==null && time>=trial.recoveryTime-1e-9;
  const heel = -o.sole/3, toe = 2*o.sole/3;
  // Both panels share one window so the same metre has the same length.
  const cx = width/2, floor = height-62, size = Math.min((floor-38)/o.height,cx/view.half);
  const X = u => cx+(u-view.center)*size;
  const top = floor-size*o.height, center = X(x), base = X(ankle), r = Math.min(18,Math.max(10,size*.06));
  const sole = (at,y,stroke,thick) => line(ctx,X(at+heel),y,X(at+toe),y,stroke,thick);
  ctx.font = `600 ${width<225 ? 10 : 12}px ui-monospace, monospace`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineCap = ctx.lineJoin = 'round';
  // The last kinematic state is an event marker, never a post-failure rollout.
  ctx.save();
  ctx.beginPath(); ctx.rect(0,0,width,height); ctx.clip();
  if (ended) ctx.globalAlpha = .52;
  ctx.setLineDash([3,5]);
  line(ctx,8,top,width-8,top,'#a9bcb7');
  line(ctx,center,top,center,floor,muted);
  ctx.setLineDash([]);
  for (let k=14;k<=width-8;k+=8) line(ctx,k,floor+3,k-5,floor+9,'#aabbb7');
  line(ctx,8,floor+3,width-8,floor+3,'#9bafaa',2);
  if (stepping) {
    // Furthest ankle position the single step may command.
    const edge = X(Math.sign(o.impulse)*o.reach);
    line(ctx,edge,floor-13,edge,floor+11,alert,1.5);
    line(ctx,edge-4,floor-13,edge+4,floor-13,alert,1.5);
    if (trial.target!==null && !landed) {
      ctx.lineCap = 'butt'; ctx.setLineDash([4,3]);
      sole(trial.target,floor,ghost,5);
      ctx.setLineDash([]); ctx.lineCap = 'round';
    }
  }
  // After the exchange the first foot carries no load in this model.
  if (landed) sole(0,floor,idle,6);
  sole(ankle,floor,ink,6);
  line(ctx,X(ankle+m.lo),floor,X(ankle+m.hi),floor,reachable,4);
  if (swing) {
    const y = floor-swing.z*size;
    ctx.setLineDash([2,5]); ctx.beginPath();
    for (const s of view.arc) ctx.lineTo(X(s.swing.x),floor-s.swing.z*size);
    ctx.strokeStyle = ghost; ctx.lineWidth = 1.5; ctx.stroke(); ctx.setLineDash([]);
    // Massless swing foot on a prescribed path. It exerts no force.
    line(ctx,center,top,X(swing.x),y,ghost,3);
    sole(swing.x,y,muted,5);
  }
  // A massless telescoping strut, not a rigid link or articulated character.
  line(ctx,base,floor,center,top,paper,13);
  line(ctx,base,floor,center,top,color,9);
  line(ctx,base,floor,center,top,'#ffffff90',3);
  const midX = base+(center-base)*.58, midY = floor+(top-floor)*.58;
  line(ctx,base,floor,midX,midY,ink,14); line(ctx,base,floor,midX,midY,'#ccdad7',11);
  dot(ctx,base,floor,5,ink);
  if (cop!==null) {
    const px = X(cop), cone = Math.min(35,(floor-top)*.22), arm = cone*o.mu;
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
  const room = Math.max(0,(v>0 ? width-center : center)-r-8);
  arrow(ctx,center+Math.sign(v)*r,top,Math.sign(v)*Math.min(Math.abs(v)*size*.6,room),0,amber);
  ctx.restore();
  ctx.fillStyle = ended ? alert : color;
  const state = ended ? `Son · ${sample.t.toFixed(3).replace('.',',')} s` : recovered ? 'Eşik içinde' :
    swing ? 'Savurma' : landed ? 'Yeni destek' : modes[mode];
  ctx.fillText(state,Math.max(62,Math.min(width-62,center)),top-r-12);
  // The capture point sits on the floor axis, pinned to the edge when off-panel.
  const u = Math.max(10,Math.min(width-10,X(xi)));
  const inside = xi>=ankle+m.lo-1e-9 && xi<=ankle+m.hi+1e-9;
  line(ctx,u,floor+5,u,floor+17,amber,1.5);
  diamond(ctx,u,floor+21);
  ctx.fillStyle = inside ? muted : alert;
  ctx.fillText(`ξ ${label(100*xi)} cm · ${width<225 ? '' : 'destek '}${inside ? 'içinde' : 'dışında'}`,cx,floor+45);
}

export function diagrams(canvas,graph) {
  const ctx = canvas.getContext('2d'), pen = graph.getContext('2d');
  const base = document.createElement('canvas'), chart = base.getContext('2d');
  let width, height, w, h, left, right, duration, view;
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
  // Support interval, mass and capture point of one trial over time, with
  // the other trial's capture point for comparison. Positions are absolute.
  function traces(pair,key) {
    const {options:o,model:m,step} = pair;
    const far = step.target ?? 0;
    view = {center:far/2,half:Math.max(.39,Math.abs(far)/2+2*o.sole/3+.14),arc:step.samples.filter(s=>s.swing)};
    if (!w) return;
    duration = o.duration;
    const main = pair[key], rival = key==='step' ? 'hold' : 'step', other = pair[rival];
    let min = Math.min(m.lo,-.02), max = Math.max(m.hi,.02);
    for (const s of main.samples) {
      min = Math.min(min,s.x,s.xi,(s.ankle ?? 0)+m.lo); max = Math.max(max,s.x,s.xi,(s.ankle ?? 0)+m.hi);
    }
    for (const s of other.samples) { min = Math.min(min,s.xi); max = Math.max(max,s.xi); }
    const Y = y => 10+(max-y)/(max-min)*(h-35);
    chart.clearRect(0,0,w,h);
    chart.fillStyle = '#d9e8e1';
    const list = main.samples, ankle = i => list[i].ankle ?? 0;
    for (let i=1,from=0;i<=list.length;i++) {
      if (i<list.length && ankle(i)===ankle(from)) continue;
      const end = X(list[Math.min(i,list.length-1)].t), a = ankle(from);
      chart.fillRect(X(list[from].t),Y(a+m.hi),end-X(list[from].t),Y(a+m.lo)-Y(a+m.hi));
      from = i;
    }
    chart.font = '11px ui-monospace, monospace'; chart.fillStyle = muted;
    chart.textAlign = 'right'; chart.textBaseline = 'middle';
    for (const mark of [max,min]) {
      line(chart,left,Y(mark),right,Y(mark),'#cddbd6');
      chart.fillText(`${label(100*mark)}`,left-6,Y(mark));
    }
    line(chart,left,Y(0),right,Y(0),'#9eafab');
    chart.fillText('cm',left-6,(Y(max)+Y(min))/2);
    const delayX = X(o.delay);
    line(chart,delayX,4,delayX,h-20,'#9a761e',1.5);
    const ticks = w<420 ? 4 : 8;
    for (let i=0;i<=ticks;i++) {
      const t = i*duration/ticks;
      chart.textAlign = i===0 ? 'left' : i===ticks ? 'right' : 'center';
      chart.fillText(`${Number(t.toFixed(3)).toString().replace('.',',')} s`,X(t),h-7);
    }
    const {landing} = main;
    if (landing) {
      // Prescribed swing-foot position between lift-off and touchdown.
      const x = X(landing.t), y = Y(landing.x);
      line(chart,x,4,x,h-20,teal,1.5);
      chart.setLineDash([2,4]); chart.beginPath();
      for (const s of list) if (s.swing) chart.lineTo(X(s.t),Y(s.swing.x));
      chart.lineTo(x,y); chart.strokeStyle = muted; chart.lineWidth = 2; chart.stroke(); chart.setLineDash([]);
      chart.fillStyle = teal; chart.beginPath();
      chart.moveTo(x,y); chart.lineTo(x+9,y-5); chart.lineTo(x+9,y+5); chart.fill();
    }
    function trace(trial,quantity,color,dash) {
      chart.strokeStyle = color; chart.lineWidth = 2; chart.setLineDash(dash);
      chart.beginPath();
      for (const s of trial.samples) chart.lineTo(X(s.t),Y(s[quantity]));
      chart.stroke(); chart.setLineDash([]);
      const end = trial.samples.at(-1);
      if (trial.status==='fail') {
        const x = X(end.t), y = Y(end[quantity]);
        line(chart,x-4,y-4,x+4,y+4,alert,2); line(chart,x+4,y-4,x-4,y+4,alert,2);
      } else if (trial.status==='recovered') {
        const s = trial.samples[Math.round(trial.recoveryTime*o.rate)];
        dot(chart,X(s.t),Y(s[quantity]),3,color);
      }
    }
    trace(other,'xi',colors[rival],[5,4]);
    trace(main,'x',ink,[]);
    trace(main,'xi',amber,[]);
  }
  function draw(pair,a,b,time) {
    if (!width || !height || !w) return;
    ctx.clearRect(0,0,width,height);
    panel(ctx,width/2,height,pair,pair.hold,a,indigo,time,view);
    ctx.save(); ctx.translate(width/2,0);
    panel(ctx,width/2,height,pair,pair.step,b,teal,time,view); ctx.restore();
    pen.clearRect(0,0,w,h); pen.drawImage(base,0,0,w,h);
    const x = X(time);
    line(pen,x,3,x,h-19,ink,1.5);
    pen.fillStyle = ink; pen.beginPath(); pen.moveTo(x-5,0); pen.lineTo(x+5,0); pen.lineTo(x,7); pen.fill();
  }
  return {fit,traces,draw};
}
