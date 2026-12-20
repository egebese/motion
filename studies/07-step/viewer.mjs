import {defaults,ranges,run,thresholds} from './study.mjs';
import {diagrams} from './diagram.mjs';

const $ = id => document.getElementById(id);
const graph = diagrams($('overlay'),$('graph'));
const fmt = (n,d=2) => (Math.abs(n)<.5*10**-d ? 0 : n).toFixed(d);
const signed = (n,d=1) => (n>=.5*10**-d ? '+' : '')+fmt(n,d);
const seconds = t => `${fmt(t,3)} s`;
const cm = (x,d=1) => `${signed(100*x,d)} cm`;
const settings = {...defaults};
// Each example changes one or two defaults to reach a different limit.
const examples = {light:{impulse:12}, back:{impulse:-36}, short:{reach:.05}, slow:{swing:.6}, slick:{mu:.01}};
const letters = {hold:'A', step:'B'};
let pair, frames, frame, playing, clock, lastTick;

function pause() {
  if (playing) cancelAnimationFrame(playing);
  playing = null; $('play').classList.remove('playing');
  $('play').setAttribute('aria-label',$('play').title = 'Play');
}
function seek(k) {
  pause(); frame = Math.max(0,Math.min(frames-1,k)); show();
}
function advance(now) {
  clock += Math.max(0,now-lastTick)*settings.rate*Number($('speed').value)/1000;
  lastTick = now;
  const k = Math.min(frames-1,Math.floor(clock));
  if (k!==frame) { frame = k; show(); }
  if (frame===frames-1) pause();
  else playing = requestAnimationFrame(advance);
}
function play() {
  if (frame===frames-1) seek(0);
  clock = frame; lastTick = performance.now(); $('play').classList.add('playing');
  $('play').setAttribute('aria-label',$('play').title = 'Pause');
  playing = requestAnimationFrame(advance);
}
const jump = t => seek(Math.ceil(t*settings.rate-1e-10));
$('kick').onclick = () => { seek(0); play(); };
$('play').onclick = () => playing ? pause() : play();
$('prev').onclick = () => seek(frame-1);
$('next').onclick = () => seek(frame+1);
$('scrub').onpointerdown = pause;
$('scrub').oninput = e => seek(e.target.valueAsNumber);
$('overlay').onkeydown = e => {
  if (e.key==='ArrowLeft' || e.key==='ArrowRight') {
    e.preventDefault(); seek(frame+(e.key==='ArrowLeft' ? -1 : 1));
  }
};
document.addEventListener('visibilitychange',()=>{ if (document.hidden) pause(); });

// A stopped trial ends with one off-grid event sample, so look up by time.
function at(trial,time) {
  const list = trial.samples;
  let lo = 0, hi = list.length-1;
  while (lo<hi) {
    const mid = (lo+hi+1)>>1;
    if (list[mid].t<=time+1e-9) lo = mid;
    else hi = mid-1;
  }
  return list[lo];
}
function table(id,values) {
  return values.map(([name,unit,read])=>{
    const row = $(id).tBodies[0].insertRow();
    const th = document.createElement('th'), small = document.createElement('small');
    th.scope = 'row'; small.textContent = unit; th.append(name,small); row.append(th);
    return {read,a:row.insertCell(),b:row.insertCell()};
  });
}
const none = '—';
// Short names for the pressure command; the diagram carries the full label.
const commands = {fixed:'Fixed', feedback:'Correction', edge:'At limit', friction:'Friction'};
const rows = table('state',[
  ['Position','cm',s=>signed(s.x*100,2)],
  ['Velocity','cm/s',s=>signed(s.v*100,2)],
  ['Capture point ξ','cm',s=>signed(s.xi*100,2)],
  ['Centre of pressure','cm',s=>s.cop===null ? none : signed(s.cop*100,2)],
  ['Support ankle','cm',s=>signed((s.ankle ?? 0)*100,1)],
  ['Swing foot','cm',s=>s.swing ? signed(s.swing.x*100,1) : none],
  ['Foot height','cm',s=>s.swing ? fmt(s.swing.z*100,1) : none],
  ['Horizontal reaction','N',s=>s.cop===null ? none : signed(pair.model.weight*(s.x-s.cop)/settings.height)],
  ['Ankle moment','N·m',s=>s.cop===null ? none : signed(pair.model.weight*(s.cop-(s.ankle ?? 0)))],
  ['Phase','',s=>s.swing ? 'Swing' : commands[s.mode] ?? none],
]);
const brief = {fail:'Stopped', hold:'Finite hold', recovered:'Recovered'};
const ended = trial => trial.failureTime ?? trial.recoveryTime ?? settings.duration;
const totals = table('summary',[
  ['Outcome','',trial=>brief[trial.status]],
  ['Event time','s',trial=>fmt(ended(trial),3)],
  ['Peak displacement','cm',trial=>fmt(100*trial.peakDisplacement,1)],
  ['Peak ankle moment','N·m',trial=>fmt(trial.peakTorque,1)],
  ['Peak friction ratio','',trial=>fmt(trial.peakMu)],
]);
function show() {
  const time = frame/settings.rate;
  const a = at(pair.hold,time), b = at(pair.step,time);
  $('frame').textContent = frame; $('seconds').textContent = $('where').textContent = seconds(time);
  $('scrub').value = frame;
  $('scrub').setAttribute('aria-valuetext',`Step ${frame} · ${seconds(time)}`);
  $('prev').disabled = frame===0; $('next').disabled = frame===frames-1;
  // A stopped diagram keeps the terminal event visible. The table only reports
  // actual samples for this time, never a repeated position after failure.
  for (const row of rows) {
    row.a.textContent = a.t<time-1e-9 ? none : row.read(a);
    row.b.textContent = b.t<time-1e-9 ? none : row.read(b);
  }
  graph.draw(pair,a,b,time);
}
const failure = {capture:'Capture limit exceeded', friction:'Insufficient friction', reach:'Insufficient reach', late:'Step too late'};
const outcome = trial => failure[trial.reason] ??
  (trial.status==='hold' ? 'Finite hold' : trial.landing ? 'Recovered with a step' : 'Recovered');
function report(key) {
  const trial = pair[key];
  const label = $(key+'Result'), event = $(key+'Event');
  const t = ended(trial);
  label.textContent = outcome(trial);
  label.classList.toggle('bad',trial.status==='fail');
  event.textContent = `${trial.status==='hold' ? 'End ' : ''}${seconds(t)} ↗`;
  event.title = `${letters[key]} · ${label.textContent} · Go to this instant`;
  event.setAttribute('aria-label',`${event.title} · ${seconds(t)}`);
  event.onclick = () => jump(t);
}
const why = {
  capture:'The foot landed, but the capture point left the reachable interval of the new sole.',
  friction:'The ground cannot carry the required horizontal force: during the delay, throughout the swing or at touchdown no admissible pressure point remains. Motion after slipping is not modelled.',
  reach:'Already when the delay expires the required step is beyond the reach limit. The plan was rejected at the decision instant; however fast the swing, one step is not enough.',
  late:'At the decision instant the step was within reach, but by the end of the swing the required step exceeds the reach limit. The plan was rejected; a shorter swing or a longer reach is needed.',
};
function fact(name,value,time) {
  const dt = document.createElement('dt'), dd = document.createElement('dd');
  dt.textContent = name;
  if (time===undefined) dd.textContent = value;
  else {
    const button = document.createElement('button');
    button.textContent = `${value} ↗`; button.title = `${name} · Go to this instant`;
    button.onclick = () => jump(time); dd.append(button);
  }
  $('facts').append(dt,dd);
}
function verdict() {
  const {options:o,bound,model:m,hold,step} = pair;
  report('hold'); report('step');
  for (const row of totals) { row.a.textContent = row.read(hold); row.b.textContent = row.read(step); }
  const forward = o.impulse>=0, side = forward ? 1 : -1;
  const {target,required,landing,liftoff,maxLanding} = step;
  $('direction').textContent = forward ? 'Forward' : 'Backward';
  const text = target===null;
  $('radius').className = text ? bound.inside ? 'plain' : 'bad' : '';
  $('radius').textContent = bound.inside ? 'No step needed' : text ? 'No step taken' : cm(target);
  $('units').textContent = bound.inside ? `Impulse ${signed(o.impulse)} N·s` :
    `${text ? '' : 'step · '}at least ${required===null ? none : cm(required)} · reach ${cm(side*o.reach,0)}`;
  // Ankle positions that pass the study's necessary tests: from the least
  // braking step to the furthest landing that reach and touchdown friction allow.
  const range = Math.max(.1,o.reach,Math.abs(target ?? 0),Math.abs(required ?? 0));
  const percent = x => `${50+50*x/range}%`;
  const previewed = required!==null && maxLanding!==null;
  const feasible = previewed && side*maxLanding>=side*required-1e-12;
  $('allowed').hidden = !feasible;
  if (feasible) {
    const lo = Math.min(required,maxLanding), hi = Math.max(required,maxLanding);
    $('allowed').style.left = percent(lo); $('allowed').style.right = percent(-hi);
  }
  $('actual').hidden = text;
  if (!text) $('actual').style.left = percent(target);
  $('negative').textContent = `−${fmt(100*range,0)} cm`; $('positive').textContent = `+${fmt(100*range,0)} cm`;
  const cap = `No-step limit: ${signed(bound.backward)} to ${signed(bound.forward)} N·s.`;
  $('explain').textContent = bound.inside ?
    `${cap} The impulse is within this range, so B takes no step and gives the same trace as A: ${outcome(hold).toLowerCase()}.` :
    `${cap} The impulse is outside it. ${feasible ?
      `The green band covers the ankle positions from the smallest predicted step to the furthest landing that reach and touchdown friction allow${text ? '' : '; the orange line is the chosen target'}. The band shows necessary conditions; it does not guarantee recovery. ` :
      previewed ? `No green band: the furthest allowed landing (${cm(maxLanding)}) is shorter than the smallest required step (${cm(required)}). ` : ''}${
      step.status==='fail' ? why[step.reason] :
      step.status==='hold' ? 'The foot landed, but the recovery criterion was not met within the trial. A finite hold is not proof of lasting balance.' :
      `B landed at ${cm(landing.x)} at ${seconds(landing.t)} and came within the thresholds on the new sole at ${seconds(step.recoveryTime)}.`} A: ${outcome(hold).toLowerCase()}.`;
  $('facts').replaceChildren();
  fact('No-step impulse limit',`${signed(bound.backward)} … ${signed(bound.forward)} N·s`);
  fact('Smallest required step',required===null ? none : cm(required));
  fact('Reach limit',`±${fmt(100*o.reach,0)} cm`);
  fact('Furthest feasible landing',maxLanding===null ? none : cm(maxLanding));
  fact('Landing target',target===null ? none : cm(target));
  if (liftoff===null) fact('Lift-off',none); else fact('Lift-off',seconds(liftoff),liftoff);
  if (landing===null) fact('Touchdown',none);
  else {
    fact('Touchdown',seconds(landing.t),landing.t);
    const {xi} = at(step,landing.t);
    fact('ξ at touchdown',cm(xi));
    fact('ξ margin on the new sole',`${fmt(100*Math.min(xi-landing.x-m.lo,landing.x+m.hi-xi),1)} cm`);
  }
  $('limits').textContent = `Limits: ankle ±${fmt(o.torque,0)} N·m (usable sole ${signed(m.lo*100)}…${signed(m.hi*100)} cm), friction ratio ${fmt(o.mu)}, reach ${fmt(100*o.reach,0)} cm, lift-off to touchdown ${seconds(o.swing)}. The smallest required step is the necessary condition for continuous braking. The furthest feasible landing is the smaller of the reach limit and the furthest ankle that fits inside the friction cone at touchdown; with low friction it falls short of the reach. The span between the two is only a necessary range; it does not guarantee that sampled control will recover. The margin is the distance of ξ from the reachable edge of the new sole.`;
  $('forces').textContent = `Vertical reaction ${fmt(m.weight,1)} N, horizontal limit ±${fmt(m.weight*o.mu,1)} N. The orange arrow shows velocity, the green arrow the ground reaction. Once the test stops the drawing stays at the last instant; later steps are left blank.`;
  $('contact').textContent = `Sole measured from the ankle: ${signed(-100*o.sole/3)}…${signed(200*o.sole/3)} cm. Interval reachable by torque: ${signed(m.lo*100)}…${signed(m.hi*100)} cm. After touchdown the same interval moves to the new ankle. Friction can narrow it further.`;
  $('criterion').textContent = `Relative to the active support ankle: position within ±${fmt(thresholds.position*100,0)} cm and velocity within ±${fmt(thresholds.speed*100,0)} cm/s. After any excursion, the final stretch inside both thresholds must last at least ${fmt(thresholds.dwell)} s. The start time of that stretch is reported. A finite hold is not proof of lasting balance.`;
}
function traces() {
  const key = $('quantity').value, rival = key==='step' ? 'hold' : 'step';
  $('rival').textContent = `${letters[rival]} ξ`; $('rival').className = rival;
  graph.traces(pair,key);
}
$('quantity').onchange = () => { traces(); show(); };

const timed = ['delay','swing','duration'];
const ticks = key => Math.round(settings[key]*settings.rate);
const updates = [];
function slider(input,output,key,step,format) {
  const [min,max] = ranges[key];
  input.min = min; input.max = max;
  const whole = timed.includes(key);
  input.oninput = () => {
    let value = input.valueAsNumber;
    if (whole) {
      // The landing must come at least one tick before the end of the trial.
      if (key==='duration') value = Math.max(value,ticks('delay')+ticks('swing')+1);
      else value = Math.min(value,ticks('duration')-ticks(key==='delay' ? 'swing' : 'delay')-1);
      value /= settings.rate;
    }
    settings[key] = value; $('example').value = 'custom';
    solve(key==='impulse' ? 0 : frame);
  };
  updates.push(()=>{
    const v = settings[key], index = (v-min)/step;
    if (whole) {
      // Integer ticks keep one arrow-key increment meaningful at every rate.
      input.min = Math.ceil(min*settings.rate-1e-9); input.max = Math.floor(max*settings.rate+1e-9);
      input.step = 1; input.value = Math.round(v*settings.rate);
    } else {
      input.step = Math.abs(index-Math.round(index))>1e-8 ? 'any' : step;
      input.value = v;
    }
    output.value = format(v);
    input.setAttribute('aria-valuetext',output.value);
  });
}
slider($('impulse'),$('push'),'impulse',.5,v=>`${signed(v)} N·s`);
for (const [section,key,name,step,format] of [
  ['stepping','delay','Delay',.01,seconds],
  ['stepping','swing','Swing time',.01,seconds],
  ['stepping','reach','Reach',.01,v=>`${fmt(100*v,0)} cm`],
  ['stepping','gain','Gain',.1,v=>fmt(v,1)],
  ['body','mass','Mass',1,v=>`${v} kg`],
  ['body','height','CoM height',.01,v=>`${fmt(v)} m`],
  ['body','sole','Sole length',.01,v=>`${fmt(100*v,0)} cm`],
  ['body','torque','Ankle limit',1,v=>`${v} N·m`],
  ['body','mu','Friction μ',.01,v=>fmt(v)],
  ['window','duration','Duration',.1,seconds],
]) {
  const label = document.createElement('label'), title = document.createElement('span');
  label.className = 'row'; title.textContent = name;
  const input = document.createElement('input'), output = document.createElement('output');
  input.type = 'range'; input.id = key; output.htmlFor.add(key); input.setAttribute('aria-label',name);
  label.append(title,input,output); $(section).append(label);
  slider(input,output,key,step,format);
}
$('rate').onchange = e => {
  const time = frame/settings.rate;
  settings.rate = Number(e.target.value);
  for (const key of timed) settings[key] = Math.round(settings[key]*settings.rate)/settings.rate;
  if (ticks('delay')+ticks('swing')>=ticks('duration')) settings.duration = (ticks('delay')+ticks('swing')+1)/settings.rate;
  $('example').value = 'custom';
  solve(Math.round(time*settings.rate));
};
function solve(k,computed=run(settings)) {
  pair = computed; frames = Math.round(settings.rate*settings.duration)+1;
  for (const update of updates) update();
  const rate = String(settings.rate);
  if (![...$('rate').options].some(opt=>opt.value===rate)) $('rate').add(new Option(`${rate} Hz`,rate));
  $('rate').value = rate;
  $('scrub').max = frames-1; $('last').textContent = frames-1;
  verdict(); traces(); seek(k);
}
function reset(name) {
  const example = Object.hasOwn(examples,name) ? name : '';
  Object.assign(settings,defaults,examples[example]);
  $('example').value = example; $('quantity').value = 'step'; $('speed').value = '0.5';
  solve(0);
}
$('example').onchange = e => reset(e.target.value);
$('reset').onclick = () => reset('');

$('json').onclick = () => {
  pause(); $('data').value = JSON.stringify(settings,null,2); $('invalid').textContent = '';
  $('editor').showModal();
};
function edited() {
  try { return run(JSON.parse($('data').value)); }
  catch (error) {
    if (!(error instanceof SyntaxError || error instanceof TypeError || error instanceof RangeError)) throw error;
    $('invalid').textContent = error instanceof SyntaxError ? 'Invalid JSON. Check the keys, commas and decimal points.' : error.message;
  }
}
$('apply').onclick = () => {
  const next = edited();
  if (!next) return;
  Object.assign(settings,next.options); $('example').value = 'custom';
  solve(0,next); $('editor').close();
};
function download(script) {
  const next = edited();
  if (!next) return;
  $('invalid').textContent = '';
  const json = JSON.stringify(next.options,null,2);
  const code = script ? `import {run} from './studies/07-step/study.mjs';\nconst settings = ${json};\nconst {bound,hold,step} = run(settings);\nconsole.log({bound});\nfor (const [mode,{samples,...result}] of Object.entries({hold,step})) console.log({mode,...result});\n` : json+'\n';
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([code],{type:script ? 'text/javascript' : 'application/json'}));
  link.download = script ? 'step.mjs' : 'step.json'; link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
$('download').onclick = () => download(false);
$('script').onclick = () => download(true);
reset(new URLSearchParams(location.search).get('example'));
const observer = new ResizeObserver(()=>{ graph.fit(); traces(); show(); });
observer.observe($('viewport')); observer.observe($('graph'));
