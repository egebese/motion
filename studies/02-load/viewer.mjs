import {defaults, limits, run, demand} from './study.mjs';

const $ = id => document.getElementById(id);
function text(id, value) {
  const node = $(id);
  if (node.textContent !== value) node.textContent = value;
}
const fmt = (n, digits = 2) => (Math.abs(n) < .5 * 10**-digits ? 0 : n).toFixed(digits);
const signed = (n, digits = 1) => (n >= .5 * 10**-digits ? '+' : '') + fmt(n, digits);
const frameName = t => String(t).padStart(3, '0');
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const ink = '#18292d', muted = '#53666a', alert = '#aa3518', paper = '#fcfdfb';
const colors = {rear: '#475281', front: '#00675e'};
const sides = ['rear', 'front'];
const states = {
  ok: ['Holds', '#449e8d', 'Pose can be held'],
  ankle: ['Ankle', '#7766ab', 'Ankle limit exceeded'],
  friction: ['Friction', '#ba800d', 'Insufficient friction'],
  support: ['Support', '#df6323', 'Insufficient support'],
  torque: ['Torque', '#ac3346', 'Insufficient torque'],
  unavailable: ['No path', '#a8b7b6', 'Not tested'],
};
const options = {...defaults};
const limitExample = {...defaults, strength: .8, mode: 'adapted'};
let comparePaths = false;
let result, selected = 1, frame = 60, playing, clock, lastTick;
let sample, required, loads, preferMinimum = false, minimum, detail = true;
const current = () => result.cases[selected];

// One physical projection for the entire transfer; forces all share one linear scale.
const canvas = $('overlay'), ctx = canvas.getContext('2d');
let width, height, zoom, ox, oy, pushTip, drag;
const X = x => ox + x * zoom;
const Y = y => oy - y * zoom;
const forceScale = .00055; // metres of drawing per newton
function fit() {
  if (!width || !height) return;
  let left = -options.sole/3, right = options.stride + 2*options.sole/3, top = 0, bottom = 0;
  for (const {pose} of current().samples) {
    left = Math.min(left, pose.hip[0] - .22, pose.rear.knee[0], pose.rear.ankle[0]);
    right = Math.max(right, pose.hip[0] + .22, pose.front.knee[0], pose.front.ankle[0]);
    top = Math.max(top, pose.hip[1] + .65);
    bottom = Math.min(bottom, pose.rear.ankle[1], pose.front.ankle[1]);
  }
  const margin = width < 500 ? 42 : 100;
  const padTop = width < 680 ? 27 : 16;
  const innerHeight = height - padTop - 66;
  zoom = Math.min((width - 2*margin)/(right-left), innerHeight/(top-bottom));
  ox = (width - (left + right)*zoom)/2;
  oy = padTop + (innerHeight + (top + bottom)*zoom)/2;
  $('scaleBar').style.width = `${200*zoom*forceScale}px`;
  text('scaleText', '200 N');
}
function line(x, y, u, v, color, size = 1) {
  ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(u, v);
  ctx.strokeStyle = color; ctx.lineWidth = size; ctx.stroke();
}
function dot(x, y, r, color, fill = paper) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, 2*Math.PI);
  ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.stroke();
}
function label(str, x, y, color, align = 'center') {
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.strokeStyle = '#f6f9f8'; ctx.lineWidth = 4; ctx.strokeText(str, x, y);
  ctx.fillStyle = color; ctx.fillText(str, x, y);
}
function arrow(x, y, dx, dy, color, dashed = false) {
  const len = Math.hypot(dx, dy);
  if (!len) return;
  const head = Math.min(10, len*.75);
  ctx.save(); ctx.translate(x,y); ctx.rotate(Math.atan2(dy,dx));
  line(0,0,len-head/2,0,paper,5);
  if (dashed) ctx.setLineDash([5,4]);
  line(0,0,len-head/2,0,color,2.7);
  ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(len-head, -head*.43); ctx.lineTo(len,0); ctx.lineTo(len-head,head*.43);
  if (dashed) { ctx.lineWidth = 2.2; ctx.stroke(); }
  else { ctx.fillStyle = color; ctx.fill(); }
  ctx.restore();
}
function limb(a,b,color,thickness) {
  const x = X(a[0]), y = Y(a[1]), u = X(b[0]), v = Y(b[1]);
  line(x,y,u,v,paper,thickness+3); line(x,y,u,v,color,thickness);
  line(x,y,u,v,'#ffffff90',1.3);
}
function drawLeg(side) {
  const leg = sample.pose[side], color = colors[side];
  const ax = X(leg.ankle[0]), ay = Y(leg.ankle[1]);
  const tx = X(leg.target[0]), ty = Y(leg.target[1]);
  const size = clamp(.054*zoom, 7, 18);
  limb(leg.hip,leg.knee,color,size); limb(leg.knee,leg.ankle,color,size*.75);
  const torque = loads?.[side].torques;
  for (const joint of ['ankle','knee','hip']) {
    const [x,y] = leg[joint];
    if (torque && Math.abs(torque[joint]) > options.strength*limits[joint] + 1e-6) {
      dot(X(x),Y(y),size*.55+4,alert,'#fff0e7');
    }
  }
  dot(X(leg.knee[0]),Y(leg.knee[1]),size*.54,color);
  if (leg.error > 1e-8) {
    ctx.setLineDash([3,3]); line(ax,ay,tx,ty,alert,2); ctx.setLineDash([]);
    dot(tx,ty,5,alert);
  }
  dot(ax,ay,4.5,color);
  if (!detail || !current().available) return;
  const angle = sample.angles[side], rad = angle*Math.PI/180;
  const r = clamp(.11*zoom, 13, 30), up = -Math.PI/2;
  const stroke = Math.abs(angle) > options.ankleRange + 1e-10 ? alert : color;
  line(ax,ay-6,ax,ay-r-7,muted);
  ctx.beginPath(); ctx.arc(ax,ay,r,up,up+rad,rad<0);
  ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke();
}
function reaction(side, scale) {
  const {normal, shear, cop} = loads[side];
  const [tx,ty] = sample.pose[side].target;
  const x = X(tx+cop), y = Y(ty), dx = shear*scale, dy = -normal*scale;
  const color = colors[side];
  if (detail) {
    const h = Math.min(42, zoom*.15), span = h*options.mu;
    ctx.beginPath(); ctx.moveTo(x,y); ctx.lineTo(x-span,y-h); ctx.lineTo(x+span,y-h);
    ctx.fillStyle = color+'1a'; ctx.fill();
    for (const edge of [-span,span]) line(x,y,x+edge,y-h,color+'88');
  }
  arrow(x,y,dx,dy,color,minimum);
  dot(x,y,3.8,paper,color);
  if (detail) {
    const rear = side === 'rear';
    const xEnd = rear ? Math.max(50, Math.min(x+dx-12, X(tx)-16)) : Math.min(width-50, Math.max(x+dx+12,X(tx)+16));
    const yEnd = Math.min(y+dy, y-15);
    line(x+dx,y+dy,xEnd,yEnd,color+'90');
    label(`${fmt(Math.hypot(normal,shear),0)} N`,xEnd+(rear ? -4 : 4),yEnd,color,rear ? 'right' : 'left');
  }
}
function draw() {
  if (!width || !height) return;
  const {pose,com} = sample, {sole,push,mass} = options;
  const x = X(pose.hip[0]), y = Y(pose.hip[1]);
  const cx = X(com[0]), cy = Y(com[1]);
  const py = Y(pose.hip[1]+.36), scale = forceScale*zoom;
  const size = clamp(zoom*.08, 11, 26);
  ctx.clearRect(0,0,width,height);
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.font = `600 ${width < 500 ? 11 : 12}px ui-monospace, monospace`;
  // Dedicated plates, not an assumed connecting step or collision surface.
  for (const side of sides) {
    const [tx,ty] = pose[side].target, a = X(tx-sole/3), b = X(tx+2*sole/3);
    const level = Y(ty), color = colors[side];
    line(a-9,level+4,b+9,level+4,'#aec1be',3);
    for (let i=a-5; i<=b+9; i+=7) line(i,level+6,i-4,level+10,'#9bafad');
    line(a,level,b,level,color,5);
    const rear = side === 'rear', angle = sample.angles[side];
    const angleText = detail && current().available ? ` ${signed(angle,0)}°` : '';
    const bad = current().available && Math.abs(angle)>options.ankleRange+1e-10;
    label((rear ? 'Rear' : 'Front')+angleText, X(tx)+(rear ? 12 : -12), level+23, bad ? alert : color, rear ? 'right' : 'left');
  }
  ctx.save();
  if (!current().available) ctx.globalAlpha = .6;
  const head = Y(pose.hip[1]+.54);
  line(x,y,x,head,ink,size*.64);
  line(x,y-size*.8,x,py,'#53696a',size*1.52);
  line(x,y-size*.8,x,py,'#d7e2e0',size*1.38);
  dot(x,head,size*1.04,ink,'#e1eae8');
  line(x,head-size*.12,x+size*.83,head-size*.12,ink,size*.29);
  for (const side of sides) drawLeg(side);
  dot(x,y,size*.48,ink);
  ctx.restore();
  pushTip = null;
  if (current().available) {
    const weight = mass*9.81, pushColor = sample.status === 'friction' ? alert : '#ac4b16';
    if (loads) for (const side of sides) reaction(side,scale);
    arrow(cx,cy,0,weight*scale,ink);
    arrow(x,py,push*scale,0,pushColor);
    const tip = x+push*scale;
    pushTip = {x:tip, y:py};
    dot(x,py,2.5,pushColor);
    if (detail || drag) {
      const forward = push >= 0;
      label(`Push ${signed(push,0)} N`,clamp(tip+(forward?12:-12),forward?8:90,forward?width-90:width-8),py,pushColor,forward?'left':'right');
      const weightText = width < 500 ? 'W' : 'Weight';
      label(`${weightText} ${fmt(weight,0)} N`,cx-10,cy+weight*scale*.6,ink,'right');
    }
  }
  dot(cx,cy,6,ink);
  ctx.fillStyle = ink;
  for (const start of [0,Math.PI]) {
    ctx.beginPath(); ctx.moveTo(cx,cy); ctx.arc(cx,cy,6,start,start+Math.PI/2); ctx.fill();
  }
  if (detail) label(width<500?'CoM':'Centre of mass',cx-13,cy,ink,'right');
}

// Solve only the displayed frame's minimum-strength problem, not the whole strip.
function verdict() {
  const {status,pose,angles} = sample, {available,rig} = current();
  const {strength, ankleRange, push, mu, mass} = options;
  const over = status === 'torque';
  const capacity = fmt(mu*mass*9.81,1);
  const need = required && fmt(required.scale, Math.abs(strength-required.scale) < .005 ? 4 : 2);
  const path = options.mode === 'adapted' ? 'Shared curve' : 'Independent';
  text('pathState',available ? `${path} · Valid` : `${path} · No path`);
  const pathNote = available ? `Contact error ${fmt(pose.error*1000,1)} mm` : 'Nominal pose · Drawing only';
  text('pathNote',comparePaths && selected === 2 && frame === 60 ? 'Compare with the Independent path' : pathNote);
  text('holdState',states[status][2]);
  text('holdNote',required ? `Needs ≈ ${need}× · Has ${fmt(strength)}×` : {
    ankle: `Largest tilt ${fmt(Math.max(Math.abs(angles.rear),Math.abs(angles.front)),1)}°`,
    friction: `|Push| ${Math.abs(push)} N · Limit ${capacity} N`,
    support: 'No contact equilibrium', unavailable: 'Needs a kinematic path',
  }[status]);
  $('pathState').classList.toggle('bad',!available);
  $('holdState').classList.toggle('bad',status !== 'ok');
  text('stamp',available ? 'Frozen frame · Dynamic balance not tested' : 'Nominal drawing · Load not tested');
  $('stamp').classList.toggle('bad',!available);
  $('scale').hidden = !available;
  text('where',`${rig.name} · F${frameName(frame)}`);
  $('radius').classList.toggle('bad',!required);
  $('radius').classList.toggle('over',over);
  text('radius',required ? `≈ ${need}×` : available ? states[status][2] : 'No path');
  text('units',required ? `minimum strength · current ${fmt(strength)}×` : '');
  $('meter').hidden = !required;
  if (required) {
    $('meter').classList.toggle('over',over);
    $('have').style.setProperty('--have',strength/3);
    $('need').style.setProperty('--need',Math.min(1,required.scale/3));
  }
  const explanations = {
    ok: 'Both contacts can be kept. The gauge compares the smallest torque multiplier needed (line) with the available capacity (green area).',
    torque: 'Contact equilibrium is possible, but the current torque limits are not enough. The dashed reactions are valid only at the minimum strength needed.',
    ankle: `The shin tilts ${signed(angles.rear)}° from vertical at the rear and ${signed(angles.front)}° at the front. The allowed range is ±${ankleRange}°. The load distribution was not tested.`,
    friction: `The push magnitude is ${Math.abs(push)} N. The combined friction limit of the two soles is ${capacity} N. More torque does not close this gap.`,
    support: 'Even with unlimited torque, no pair of reactions balances the body within the sole, friction and two-foot loading conditions.',
    unavailable: options.mode === 'adapted' ? 'No shared path could be produced for the three skeletons together. Select the Independent path to test this skeleton on its own.' : 'No independent path could be produced for this skeleton. The nominal drawing is not used in the load test.',
  };
  text('explain',explanations[status]);
}

// The rightmost column is always the selected capacity, even for a rejected pose.
const rows = [
  ['normal','Vertical','N'], ['shear','Horizontal','N'], ['cop','Centre of pressure','cm'],
  ['ankle','Ankle','N·m'], ['knee','Knee','N·m'], ['hip','Hip','N·m'],
];
const cells = {};
for (const [key,name,unit] of rows) {
  const row = $('loads').tBodies[0].insertRow();
  const th = document.createElement('th'); th.scope = 'row'; th.textContent = name;
  const units = document.createElement('small'); units.textContent = unit; th.append(units); row.append(th);
  const fields = cells[key] = {};
  for (const side of sides) {
    const cell = row.insertCell(); cell.className = side;
    const value = document.createElement('span'), bar = document.createElement('i');
    if (key === 'cop') bar.className = 'spot';
    cell.append(value,bar); fields[side] = {value,bar};
  }
  fields.limit = row.insertCell();
}
function showLoads() {
  minimum = Boolean(required && (preferMinimum || !sample.loads));
  loads = minimum ? required.loads : sample.loads;
  const rejected = sample.status === 'torque';
  $('feasible').disabled = !sample.loads; $('minimum').disabled = !required;
  $('feasible').setAttribute('aria-pressed',Boolean(loads && !minimum));
  $('minimum').setAttribute('aria-pressed',minimum);
  text('sourceNote',!loads ? 'No contact reaction shown.' : rejected ? 'Hypothetical · Current strength is not enough.' : minimum ? 'Dashed arrows: reactions at minimum strength.' : 'Solid arrows: one possible load distribution.');
  $('sourceNote').classList.toggle('bad',rejected);
  text('loadTag',!loads ? 'Not shown' : rejected ? 'Hypothetical' : minimum ? 'At minimum strength' : 'At current strength');
  $('loadTag').classList.toggle('over',rejected); $('loadTag').classList.toggle('none',!loads);
  for (const [key] of rows) {
    const fields = cells[key], moment = key in limits;
    for (const side of sides) {
      const {value,bar} = fields[side];
      const load = loads?.[side];
      bar.classList.toggle('off',!load);
      if (!load) { value.textContent = '—'; continue; }
      const n = moment ? load.torques[key] : load[key];
      value.textContent = key === 'normal' ? fmt(n,1) : signed(key === 'cop' ? n*100 : n);
      const limit = moment ? limits[key]*options.strength : key === 'normal' ? 9.81*options.mass : options.mu*load.normal;
      const ratio = key === 'cop' ? (options.sole ? n/options.sole+1/3 : 1/3) : limit ? Math.abs(n)/limit : 0;
      bar.style.setProperty('--f',clamp(ratio,0,1));
      bar.classList.toggle('over',moment && Math.abs(n)>limit+1e-6);
    }
  }
  draw();
}

// Each frame occupies a cell. Its centre coincides with the native slider thumb.
const graph = $('graph'), pen = graph.getContext('2d');
const bands = document.createElement('canvas'), chart = bands.getContext('2d');
let w, h, left, right, rowHeight, gap, top;
const timeX = t => left + (right-left)*t/(result.frames-1);
const rowY = i => top + i*(rowHeight+gap);
function traces() {
  if (!w) return;
  chart.clearRect(0,0,w,h);
  result.cases.forEach(({samples,available},i) => {
    const y = rowY(i);
    chart.fillStyle = '#edf2f1'; chart.fillRect(left,y,right-left,rowHeight);
    if (!available) {
      chart.strokeStyle = '#a1b3b0'; chart.beginPath();
      for (let x=left; x<right; x+=6) {
        chart.moveTo(x,y+rowHeight); chart.lineTo(Math.min(x+rowHeight,right),y+Math.max(0,x+rowHeight-right));
      }
      chart.stroke(); return;
    }
    let start = 0;
    for (let t=1; t<=samples.length; t++) {
      const {status} = samples[start];
      if (samples[t]?.status === status) continue;
      const inset = status === 'ok' ? rowHeight*.32 : 2;
      const x = timeX(start-.5);
      chart.fillStyle = states[status][1]; chart.fillRect(x,y+inset,timeX(t-.5)-x,rowHeight-2*inset);
      start = t;
    }
  });
  chart.font = '11px ui-monospace, monospace'; chart.fillStyle = muted;
  const last = result.frames-1;
  for (let t=0; t<=last; t+= w<245 ? result.fps : result.fps/2) {
    chart.textAlign = t===0 ? 'left' : t===last ? 'right' : 'center';
    chart.fillText(`${fmt(t/result.fps,1)} s`,timeX(t),h-2);
  }
}
function cursor() {
  if (!w) return;
  pen.clearRect(0,0,w,h); pen.drawImage(bands,0,0,w,h);
  const x = timeX(frame);
  pen.strokeStyle = ink; pen.lineWidth = 1.3; pen.strokeRect(left-5,rowY(selected),right-left+10,rowHeight);
  pen.fillStyle = ink; pen.fillRect(x-1,4,2,rowY(result.cases.length)-gap);
  pen.beginPath(); pen.moveTo(x-5,0); pen.lineTo(x+5,0); pen.lineTo(x,7); pen.fill();
}
const tabs = [], names = [];
function report() {
  const seen = new Set();
  $('jumps').replaceChildren();
  result.cases.forEach(({samples,rig,available},i) => {
    if (!tabs[i]) {
      const tab = document.createElement('button'); tab.textContent = rig.name;
      tab.onclick = () => select(i); tabs.push(tab); $('rigs').append(tab);
      const name = document.createElement('span'); name.textContent = rig.name;
      names.push(name); $('names').append(name);
    }
    const problems = [];
    let failed = 0;
    samples.forEach(({status},t) => {
      seen.add(status);
      if (!available || status === 'ok') return;
      failed++;
      if (samples[t-1]?.status !== status) problems.push(t);
    });
    const target = document.createElement(failed ? 'button' : 'span');
    if (failed) {
      target.textContent = String(failed);
      const word = document.createElement('span'); word.textContent = 'failed'; target.append(word,' ↗');
      target.title = `${rig.name} · ${failed} failed ${failed === 1 ? 'frame' : 'frames'}. Go to the next failed range`;
      target.setAttribute('aria-label',target.title);
      target.onclick = () => {
        pause(); frame = (i === selected ? problems.find(t => t>frame) : null) ?? problems[0]; select(i);
      };
    } else target.textContent = available ? `${result.frames}/${result.frames}` : 'No path';
    $('jumps').append(target);
  });
  const legend = $('legend'); legend.replaceChildren(legend.firstElementChild);
  for (const [key,[name,color]] of Object.entries(states)) {
    if (!seen.has(key)) continue;
    const entry = document.createElement('span'); entry.className = key; entry.textContent = name;
    entry.style.setProperty('--c',color); legend.append(entry);
  }
  traces();
}
function showFrame() {
  sample = current().samples[frame]; required = demand(sample,result.options);
  text('frame',frameName(frame)); text('seconds',`${fmt(frame/result.fps)} s`);
  $('scrub').value = frame;
  $('scrub').setAttribute('aria-valuetext',`${current().rig.name} · Frame ${frame} · ${states[sample.status][2]}`);
  $('prev').disabled = frame === 0; $('next').disabled = frame === result.frames-1;
  verdict(); showLoads(); cursor();
}
function select(i) {
  selected = i;
  tabs.forEach((tab,j) => { tab.setAttribute('aria-pressed',i===j); names[j].classList.toggle('on',i===j); });
  fit(); showFrame();
}
function pause() {
  if (playing) cancelAnimationFrame(playing);
  playing = null; $('play').classList.remove('playing');
  $('play').setAttribute('aria-label',$('play').title = 'Play');
}
function seek(t) { pause(); frame = clamp(t,0,result.frames-1); showFrame(); }
function tick(now) {
  clock += (now-lastTick)*result.fps*Number($('speed').value)/1000; lastTick = now;
  if (clock>result.frames-1) clock %= result.frames-1;
  const t = Math.round(clock);
  if (t !== frame) { frame = t; showFrame(); }
  playing = requestAnimationFrame(tick);
}
$('play').onclick = () => {
  if (playing) return pause();
  clock = frame; lastTick = performance.now(); $('play').classList.add('playing');
  $('play').setAttribute('aria-label',$('play').title = 'Pause');
  playing = requestAnimationFrame(tick);
};
$('prev').onclick = () => seek(frame-1);
$('next').onclick = () => seek(frame+1);
$('scrub').onpointerdown = e => {
  pause();
  const y = e.clientY - graph.getBoundingClientRect().top;
  const i = Math.floor((y-top)/(rowHeight+gap));
  if (i>=0 && i<tabs.length && y-rowY(i)<=rowHeight) select(i);
};
$('scrub').oninput = e => seek(e.target.valueAsNumber);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
$('detail').onclick = () => { detail = !detail; $('detail').setAttribute('aria-pressed',detail); draw(); };
$('feasible').onclick = () => { preferMinimum = false; showLoads(); };
$('minimum').onclick = () => { preferMinimum = true; showLoads(); };
canvas.onkeydown = e => {
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    e.preventDefault(); seek(frame+(e.key === 'ArrowLeft' ? -1 : 1));
  }
};
const onPush = e => pushTip && Math.hypot(e.offsetX-pushTip.x,e.offsetY-pushTip.y)<20;
canvas.onpointerdown = e => {
  if (drag || e.button !== 0 || !onPush(e)) return;
  pause(); canvas.setPointerCapture(e.pointerId);
  drag = {id:e.pointerId,x:e.clientX,push:options.push,scale:zoom*forceScale};
};
canvas.onpointermove = e => {
  canvas.style.cursor = drag || onPush(e) ? 'ew-resize' : 'default';
  if (e.pointerId !== drag?.id) return;
  const input = $('push');
  input.value = drag.push + (e.clientX-drag.x)/drag.scale;
  if (input.valueAsNumber !== options.push) input.oninput();
};
canvas.onlostpointercapture = () => { drag = null; draw(); };

const fields = [];
function controls(parent, specs) {
  for (const [key,name,min,max,step,format] of specs) {
    const title = document.createElement('span'); title.textContent = name;
    const label = document.createElement('label'); label.className = 'row';
    const input = document.createElement('input'); Object.assign(input,{type:'range',id:key,min,max,step});
    const output = document.createElement('output'); output.htmlFor.add(key);
    input.setAttribute('aria-label',name);
    input.oninput = () => { options[key] = input.valueAsNumber; solve(); };
    label.append(title,input,output); $(parent).append(label);
    fields.push(() => {
      input.value = options[key]; output.value = format(options[key]);
      input.setAttribute('aria-valuetext',output.value);
    });
  }
}
const metres = n => `${fmt(n)} m`;
controls('load',[
  ['push','Horizontal push',-400,400,5,n => `${signed(n,0)} N`],
  ['mass','Mass',40,120,1,n => `${n} kg`],
  ['strength','Torque multiplier',.1,3,.05,n => `${fmt(n)}×`],
]);
controls('contact',[
  ['mu','Friction μ',0,1.2,.01,n => fmt(n)],
  ['sole','Sole length',0,.36,.01,metres],
  ['ankleRange','Ankle limit',0,90,1,n => `±${n}°`],
]);
controls('terrain',[
  ['stride','Target spacing',.25,.85,.01,metres],
  ['rise','Step height',0,.36,.01,metres],
]);
function solve() {
  result = run(options);
  comparePaths = Object.keys(limitExample).every(key => options[key] === limitExample[key]);
  for (const update of fields) update();
  $('path').value = options.mode;
  $('scrub').max = result.frames-1; text('last',frameName(result.frames-1));
  const {strength,mass,sole} = options;
  cells.normal.limit.textContent = `≥${fmt(.02*mass*9.81,1)}`;
  cells.shear.limit.replaceChildren('±μ ×',document.createElement('br'),'Vertical');
  cells.cop.limit.textContent = sole ? `${fmt(-sole*100/3,1)}…` : '0';
  if (sole) cells.cop.limit.append(document.createElement('br'),signed(sole*200/3));
  for (const joint of Object.keys(limits)) cells[joint].limit.textContent = `±${fmt(limits[joint]*strength,2).replace(/\.00$/,'')}`;
  text('caps',`Strength multiplies the torque capacity. At 1×, each leg is limited to ${limits.ankle} N·m at the ankle, ${limits.knee} at the knee and ${limits.hip} at the hip. You can drag the push arrow horizontally.`);
  report(); select(selected);
}
$('path').onchange = e => { options.mode = e.target.value; solve(); };
function reset(example) {
  pause(); Object.assign(options,example ? limitExample : defaults);
  selected = example ? 2 : 1; frame = 60; preferMinimum = false;
  detail = true; $('detail').setAttribute('aria-pressed',true); $('speed').value = '1'; solve();
}
$('example').onclick = () => reset(true);
$('reset').onclick = () => reset(false);
function resize() {
  const ratio = Math.min(2,window.devicePixelRatio || 1);
  width = canvas.clientWidth; height = canvas.clientHeight;
  w = graph.clientWidth; h = graph.clientHeight;
  const style = getComputedStyle(graph);
  left = parseFloat(style.getPropertyValue('--left')); right = w-parseFloat(style.getPropertyValue('--right'));
  top = parseFloat(style.getPropertyValue('--top')); gap = parseFloat(style.getPropertyValue('--gap'));
  rowHeight = parseFloat(style.getPropertyValue('--row'));
  for (const context of [ctx,pen,chart]) {
    context.canvas.width = Math.round((context===ctx ? width : w)*ratio);
    context.canvas.height = Math.round((context===ctx ? height : h)*ratio);
    context.setTransform(ratio,0,0,ratio,0,0);
  }
  fit(); draw(); traces(); cursor();
}
reset(new URLSearchParams(location.search).get('example') === 'limit');
const observer = new ResizeObserver(resize);
observer.observe($('viewport')); observer.observe(graph);
