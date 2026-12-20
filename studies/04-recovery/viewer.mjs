import {defaults,ranges,run,thresholds} from './study.mjs';
import {diagrams} from './diagram.mjs';

const $ = id => document.getElementById(id);
const graph = diagrams($('overlay'),$('graph'),$('band'));
const fmt = (n,d=2) => (Math.abs(n)<.5*10**-d ? 0 : n).toFixed(d);
const signed = (n,d=1) => (n>=.5*10**-d ? '+' : '')+fmt(n,d);
const seconds = t => `${fmt(t,3)} s`;
const settings = {...defaults};
let pair, frame, playing, clock, lastTick;

function pause() {
  if (playing) cancelAnimationFrame(playing);
  playing = null; $('play').classList.remove('playing');
  $('play').setAttribute('aria-label',$('play').title = 'Play');
}
function seek(k) {
  pause(); frame = Math.max(0,Math.min(pair.frames-1,k)); show();
}
function advance(now) {
  clock += Math.max(0,now-lastTick)*settings.rate*Number($('speed').value)/1000;
  lastTick = now;
  const k = Math.min(pair.frames-1,Math.floor(clock));
  if (k!==frame) { frame = k; show(); }
  if (frame===pair.frames-1) pause();
  else playing = requestAnimationFrame(advance);
}
function play() {
  if (frame===pair.frames-1) seek(0);
  clock = frame; lastTick = performance.now(); $('play').classList.add('playing');
  $('play').setAttribute('aria-label',$('play').title = 'Pause');
  playing = requestAnimationFrame(advance);
}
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

const values = [
  ['Position','cm',s=>signed(s.x*100,2)],
  ['Velocity','cm/s',s=>signed(s.v*100,2)],
  ['Capture ξ','cm',s=>signed(s.xi*100,2)],
  ['Centre of pressure','cm',s=>s.cop===null ? '—' : signed(s.cop*100,2)],
  ['Horizontal reaction','N',s=>s.cop===null ? '—' : signed(pair.model.weight*(s.x-s.cop)/settings.height)],
  ['Ankle moment','N·m',s=>s.cop===null ? '—' : signed(pair.model.weight*s.cop)],
];
const rows = values.map(([name,unit,read])=>{
  const row = $('state').tBodies[0].insertRow();
  const th = document.createElement('th'), small = document.createElement('small');
  th.scope = 'row'; small.textContent = unit; th.append(name,small); row.append(th);
  return {read,a:row.insertCell(),b:row.insertCell()};
});
function show() {
  const time = frame/settings.rate;
  const a = pair.fixed.samples[frame] ?? pair.fixed.samples.at(-1);
  const b = pair.feedback.samples[frame] ?? pair.feedback.samples.at(-1);
  $('frame').textContent = frame; $('seconds').textContent = $('where').textContent = seconds(time);
  $('scrub').value = frame;
  $('scrub').setAttribute('aria-valuetext',`Step ${frame} · ${seconds(time)}`);
  $('prev').disabled = frame===0; $('next').disabled = frame===pair.frames-1;
  // A stopped diagram keeps the terminal event visible. The table only reports
  // actual samples for this time, never a repeated position after failure.
  for (const row of rows) {
    row.a.textContent = a.t<time ? '—' : row.read(a);
    row.b.textContent = b.t<time ? '—' : row.read(b);
  }
  graph.draw(pair,a,b,time);
}
const failure = {capture:'Capture limit exceeded',friction:'Insufficient friction'};
function report(key) {
  const trial = pair[key];
  const label = $(key+'Result'), event = $(key+'Event');
  const t = trial.failureTime ?? trial.recoveryTime ?? settings.duration;
  label.textContent = failure[trial.reason] ?? (trial.status==='recovered' ? 'Recovered' : 'Finite hold');
  label.classList.toggle('bad',trial.status==='fail');
  event.textContent = `${trial.status==='hold' ? 'End ' : ''}${seconds(t)} ↗`;
  event.title = `${key==='fixed' ? 'A' : 'B'} · ${label.textContent} · Go to this moment`;
  event.setAttribute('aria-label',`${event.title} · ${seconds(t)}`);
  event.onclick = () => seek(Math.ceil(t*settings.rate-1e-10));
}
function verdict() {
  const {options:o,bound,model:m,feedback:b} = pair;
  report('fixed'); report('feedback');
  const forward = o.impulse>=0, cap = forward ? bound.forward : -bound.backward;
  $('direction').textContent = forward ? 'Forward' : 'Backward';
  $('radius').classList.toggle('over',!bound.inside);
  $('radius').textContent = `${fmt(cap)} N·s`;
  $('units').textContent = `Impulse ${signed(o.impulse)} N·s`;
  const range = Math.max(1,Math.ceil(Math.max(-bound.backward,bound.forward,Math.abs(o.impulse))));
  const percent = n => `${50+50*n/range}%`;
  $('allowed').hidden = bound.forward===bound.backward;
  $('allowed').style.left = percent(bound.backward);
  $('allowed').style.right = percent(-bound.forward);
  $('actual').style.left = percent(o.impulse);
  $('negative').textContent = `−${range}`; $('positive').textContent = `+${range}`;
  const explanation = !bound.inside ? 'With this delay, even ideal continuous control cannot stop the body without a step.' :
    b.status==='fail' ? 'The impulse is within the limit, but the selected control failed under this condition.' :
    b.status==='hold' ? 'The test did not stop within the duration. Never leaving the threshold, or failing to return in time, does not count as recovery.' :
    'B returned to the starting position and to a low velocity. The limit alone does not guarantee this return.';
  $('explain').textContent = `Green range: ${signed(bound.backward,2)} to ${signed(bound.forward,2)} N·s. Continuous control is assumed after the delay. ${explanation}`;
  $('forces').textContent = `Vertical reaction ${fmt(m.weight,1)} N, horizontal limit ±${fmt(m.weight*o.mu,1)} N. The orange arrow shows the velocity, the green arrow the ground reaction. When the test stops, the drawing stays at the last moment; later steps are left blank.`;
  $('contact').textContent = `Sole measured from the ankle: ${signed(-100*o.sole/3)}…${signed(200*o.sole/3)} cm. Range reachable with torque: ${signed(m.lo*100)}…${signed(m.hi*100)} cm. Friction can narrow it further.`;
  $('criterion').textContent = `Position ±${fmt(thresholds.position*100,0)} cm and velocity ±${fmt(thresholds.speed*100,0)} cm/s. After leaving, the final stretch that stays within both thresholds must last at least ${fmt(thresholds.dwell)} s. The start time of that stretch is reported. A finite hold is not proof of lasting balance.`;
}
function traces() { graph.traces(pair,$('quantity').value); }
$('quantity').onchange = () => { traces(); show(); };

const updates = [];
function slider(input,output,key,step,format) {
  const [min,max] = ranges[key];
  input.min = min; input.max = max;
  const timed = key==='delay' || key==='duration';
  input.oninput = () => {
    settings[key] = timed ? input.valueAsNumber/settings.rate : input.valueAsNumber;
    solve(key==='impulse' ? 0 : frame);
  };
  updates.push(()=>{
    const v = settings[key], index = (v-min)/step;
    if (timed) {
      // Integer ticks keep one arrow-key increment meaningful at every rate.
      input.min = min*settings.rate; input.max = max*settings.rate;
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
  ['controller','delay','Delay',.01,seconds],
  ['controller','gain','Gain',.1,v=>fmt(v,1)],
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
  for (const key of ['delay','duration']) settings[key] = Math.round(settings[key]*settings.rate)/settings.rate;
  solve(Math.round(time*settings.rate));
};
function solve(k,computed=run(settings)) {
  pair = computed;
  for (const update of updates) update();
  const rate = String(settings.rate);
  if (![...$('rate').options].some(opt=>opt.value===rate)) $('rate').add(new Option(`${rate} Hz`,rate));
  $('rate').value = rate;
  $('scrub').max = pair.frames-1; $('last').textContent = pair.frames-1;
  verdict(); traces(); seek(k);
}
function reset(late) {
  Object.assign(settings,defaults);
  if (late) settings.delay = .2;
  $('quantity').value = 'xi'; $('speed').value = '0.5';
  solve(0);
}
$('example').onclick = () => reset(true);
$('reset').onclick = () => reset(false);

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
  Object.assign(settings,next.options); solve(0,next); $('editor').close();
};
function download(script) {
  const next = edited();
  if (!next) return;
  $('invalid').textContent = '';
  const json = JSON.stringify(next.options,null,2);
  const code = script ? `import {run} from './studies/04-recovery/study.mjs';\nconst settings = ${json};\nconst {bound,fixed,feedback} = run(settings);\nconsole.log({bound});\nfor (const [mode,{samples,...result}] of Object.entries({fixed,feedback})) console.log({mode,...result});\n` : json+'\n';
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([code],{type:script ? 'text/javascript' : 'application/json'}));
  link.download = script ? 'recovery.mjs' : 'recovery.json'; link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),1000);
}
$('download').onclick = () => download(false);
$('script').onclick = () => download(true);
reset(new URLSearchParams(location.search).get('example')==='late');
const observer = new ResizeObserver(()=>{ graph.fit(); traces(); show(); });
observer.observe($('viewport')); observer.observe($('graph'));
