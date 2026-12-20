import {defaults,ranges,run,thresholds} from './study.mjs';
import {diagrams} from './diagram.mjs';

const $ = id => document.getElementById(id);
const graph = diagrams($('overlay'),$('graph'));
const fmt = (n,d=2) => (Math.abs(n)<.5*10**-d ? 0 : n).toFixed(d).replace('.',',');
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
  $('play').setAttribute('aria-label',$('play').title = 'Oynat');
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
  $('play').setAttribute('aria-label',$('play').title = 'Duraklat');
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
const commands = {fixed:'Sabit', feedback:'Düzeltme', edge:'Sınırda', friction:'Sürtünme'};
const rows = table('state',[
  ['Konum','cm',s=>signed(s.x*100,2)],
  ['Hız','cm/s',s=>signed(s.v*100,2)],
  ['Yakalama ξ','cm',s=>signed(s.xi*100,2)],
  ['Basınç merkezi','cm',s=>s.cop===null ? none : signed(s.cop*100,2)],
  ['Destek bileği','cm',s=>signed((s.ankle ?? 0)*100,1)],
  ['Savrulan ayak','cm',s=>s.swing ? signed(s.swing.x*100,1) : none],
  ['Ayak yüksekliği','cm',s=>s.swing ? fmt(s.swing.z*100,1) : none],
  ['Yatay tepki','N',s=>s.cop===null ? none : signed(pair.model.weight*(s.x-s.cop)/settings.height)],
  ['Bilek momenti','N·m',s=>s.cop===null ? none : signed(pair.model.weight*(s.cop-(s.ankle ?? 0)))],
  ['Evre','',s=>s.swing ? 'Savurma' : commands[s.mode] ?? none],
]);
const brief = {fail:'Durdu', hold:'Sonlu tutuş', recovered:'Toparlandı'};
const ended = trial => trial.failureTime ?? trial.recoveryTime ?? settings.duration;
const totals = table('summary',[
  ['Sonuç','',trial=>brief[trial.status]],
  ['Olay anı','s',trial=>fmt(ended(trial),3)],
  ['En büyük yer değiştirme','cm',trial=>fmt(100*trial.peakDisplacement,1)],
  ['En büyük bilek momenti','N·m',trial=>fmt(trial.peakTorque,1)],
  ['En büyük sürtünme oranı','',trial=>fmt(trial.peakMu)],
]);
function show() {
  const time = frame/settings.rate;
  const a = at(pair.hold,time), b = at(pair.step,time);
  $('frame').textContent = frame; $('seconds').textContent = $('where').textContent = seconds(time);
  $('scrub').value = frame;
  $('scrub').setAttribute('aria-valuetext',`${frame}. adım · ${seconds(time)}`);
  $('prev').disabled = frame===0; $('next').disabled = frame===frames-1;
  // A stopped diagram keeps the terminal event visible. The table only reports
  // actual samples for this time, never a repeated position after failure.
  for (const row of rows) {
    row.a.textContent = a.t<time-1e-9 ? none : row.read(a);
    row.b.textContent = b.t<time-1e-9 ? none : row.read(b);
  }
  graph.draw(pair,a,b,time);
}
const failure = {capture:'Yakalama sınırı aşıldı', friction:'Sürtünme yetersiz', reach:'Erişim yetersiz', late:'Adım yetişmiyor'};
const outcome = trial => failure[trial.reason] ??
  (trial.status==='hold' ? 'Sonlu tutuş' : trial.landing ? 'Adımla toparlandı' : 'Toparlandı');
function report(key) {
  const trial = pair[key];
  const label = $(key+'Result'), event = $(key+'Event');
  const t = ended(trial);
  label.textContent = outcome(trial);
  label.classList.toggle('bad',trial.status==='fail');
  event.textContent = `${trial.status==='hold' ? 'Son ' : ''}${seconds(t)} ↗`;
  event.title = `${letters[key]} · ${label.textContent} · Bu ana git`;
  event.setAttribute('aria-label',`${event.title} · ${seconds(t)}`);
  event.onclick = () => jump(t);
}
const why = {
  capture:'Ayak kondu ama yakalama noktası yeni tabanın erişilebilir aralığından çıktı.',
  friction:'Zemin gereken yatay kuvveti taşıyamıyor: gecikme sırasında, savurma boyunca ya da konma anında uygun bir basınç noktası kalmıyor. Kayma sonrası hareket modellenmez.',
  reach:'Gecikme dolduğunda bile gereken adım erişim sınırının ötesinde. Plan karar anında reddedildi; savurma ne kadar hızlı olursa olsun tek adım yetmez.',
  late:'Karar anında adım erişim içindeydi, ama savurma bitene kadar gereken adım erişim sınırını aşıyor. Plan reddedildi; daha kısa savurma veya daha uzun erişim gerekir.',
};
function fact(name,value,time) {
  const dt = document.createElement('dt'), dd = document.createElement('dd');
  dt.textContent = name;
  if (time===undefined) dd.textContent = value;
  else {
    const button = document.createElement('button');
    button.textContent = `${value} ↗`; button.title = `${name} · Bu ana git`;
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
  $('direction').textContent = forward ? 'İleri' : 'Geri';
  const text = target===null;
  $('radius').className = text ? bound.inside ? 'plain' : 'bad' : '';
  $('radius').textContent = bound.inside ? 'Adım gerekmiyor' : text ? 'Adım atılmadı' : cm(target);
  $('units').textContent = bound.inside ? `İtki ${signed(o.impulse)} N·s` :
    `${text ? '' : 'adım · '}en az ${required===null ? none : cm(required)} · erişim ${cm(side*o.reach,0)}`;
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
  const cap = `Adımsız sınır ${signed(bound.backward)} ile ${signed(bound.forward)} N·s.`;
  $('explain').textContent = bound.inside ?
    `${cap} İtki bu aralıkta olduğu için B adım atmaz ve A ile aynı izi verir: ${outcome(hold).toLocaleLowerCase('tr')}.` :
    `${cap} İtki bunun dışında. ${feasible ?
      `Yeşil aralık, öngörülen en küçük adımdan erişimin ve konma sürtünmesinin izin verdiği en uzak konmaya kadar olan bilek konumlarıdır${text ? '' : '; turuncu çizgi seçilen hedeftir'}. Bu aralık gerekli koşulları gösterir, toparlanmayı garanti etmez. ` :
      previewed ? `Yeşil aralık yok: izin verilen en uzak konma (${cm(maxLanding)}) gereken en küçük adımdan (${cm(required)}) kısa. ` : ''}${
      step.status==='fail' ? why[step.reason] :
      step.status==='hold' ? 'Ayak kondu ama süre içinde toparlanma ölçütü sağlanmadı. Sonlu tutuş kalıcı denge kanıtı değildir.' :
      `B ${seconds(landing.t)} anında ${cm(landing.x)} konumuna bastı ve yeni tabanda ${seconds(step.recoveryTime)} anında eşiklerin içine girdi.`} A: ${outcome(hold).toLocaleLowerCase('tr')}.`;
  $('facts').replaceChildren();
  fact('Adımsız itki sınırı',`${signed(bound.backward)} … ${signed(bound.forward)} N·s`);
  fact('Gereken en küçük adım',required===null ? none : cm(required));
  fact('Erişim sınırı',`±${fmt(100*o.reach,0)} cm`);
  fact('En uzak uygun konma',maxLanding===null ? none : cm(maxLanding));
  fact('Konma hedefi',target===null ? none : cm(target));
  if (liftoff===null) fact('Kalkış',none); else fact('Kalkış',seconds(liftoff),liftoff);
  if (landing===null) fact('Konma',none);
  else {
    fact('Konma',seconds(landing.t),landing.t);
    const {xi} = at(step,landing.t);
    fact('Konmada ξ',cm(xi));
    fact('Yeni tabanda ξ payı',`${fmt(100*Math.min(xi-landing.x-m.lo,landing.x+m.hi-xi),1)} cm`);
  }
  $('limits').textContent = `Sınırlar: bilek ±${fmt(o.torque,0)} N·m (kullanılabilir taban ${signed(m.lo*100)}…${signed(m.hi*100)} cm), sürtünme oranı ${fmt(o.mu)}, erişim ${fmt(100*o.reach,0)} cm, kalkıştan konmaya ${seconds(o.swing)}. Gereken en küçük adım, sürekli frenleme için gerekli koşuldur. En uzak uygun konma, erişim sınırı ile konma anında sürtünme konisine sığan en uzak bileğin küçüğüdür; düşük sürtünmede erişimden kısa kalır. İkisinin arası yalnızca gerekli bir aralıktır; örneklenmiş kontrolün toparlanacağını garanti etmez. Pay, ξ’nin yeni tabanın erişilebilir kenarına uzaklığıdır.`;
  $('forces').textContent = `Dikey tepki ${fmt(m.weight,1)} N, yatay sınır ±${fmt(m.weight*o.mu,1)} N. Turuncu ok hızı, yeşil ok zemin tepkisini gösterir. Sınama durunca çizim son anda kalır; sonraki adımlar boş bırakılır.`;
  $('contact').textContent = `Bilekten ölçülen taban: ${signed(-100*o.sole/3)}…${signed(200*o.sole/3)} cm. Torkla erişilebilir aralık: ${signed(m.lo*100)}…${signed(m.hi*100)} cm. Konmadan sonra aynı aralık yeni bileğe taşınır. Sürtünme bunu daha da daraltabilir.`;
  $('criterion').textContent = `Etkin destek bileğine göre konum ±${fmt(thresholds.position*100,0)} cm ve hız ±${fmt(thresholds.speed*100,0)} cm/s. Dışarı çıktıktan sonra her iki eşiğin de içinde kalan son kesit en az ${fmt(thresholds.dwell)} s sürmeli. Bu kesitin başlangıç zamanı raporlanır. Sonlu tutuş, kalıcı denge kanıtı değildir.`;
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
  ['stepping','delay','Gecikme',.01,seconds],
  ['stepping','swing','Savurma süresi',.01,seconds],
  ['stepping','reach','Erişim',.01,v=>`${fmt(100*v,0)} cm`],
  ['stepping','gain','Kazanç',.1,v=>fmt(v,1)],
  ['body','mass','Kütle',1,v=>`${v} kg`],
  ['body','height','KM yüksekliği',.01,v=>`${fmt(v)} m`],
  ['body','sole','Taban boyu',.01,v=>`${fmt(100*v,0)} cm`],
  ['body','torque','Bilek sınırı',1,v=>`${v} N·m`],
  ['body','mu','Sürtünme μ',.01,v=>fmt(v)],
  ['window','duration','Süre',.1,seconds],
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
    $('invalid').textContent = error instanceof SyntaxError ? 'Geçersiz JSON. Anahtarları, virgülleri ve ondalık noktalarını kontrol edin.' : error.message;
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
