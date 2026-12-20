// Run from the Study 03 origin with its Three import map. Detached canvases
// keep the measurement independent of the experiment currently on screen.
import {createStage} from '../studies/03-repair/stage.mjs';
import {run} from '../studies/03-repair/study.mjs';

const tick = () => new Promise(resolve => requestAnimationFrame(resolve));
function distribution(values) {
  const sorted = values.sort((a,b) => a-b);
  return {n:sorted.length,p50:sorted[Math.ceil(.50*sorted.length)-1],p95:sorted[Math.ceil(.95*sorted.length)-1]};
}

export async function measure() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2',{alpha:true,antialias:true});
  if (!gl) throw new Error('WebGL2 unavailable');
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const device = gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
  const cpu = [], queries = [], gpu = [];
  try {
    const stage = createStage({clientWidth:960,clientHeight:540},canvas,document.createElement('canvas'));
    const {options,baseline:a,repaired:b} = run();
    stage.show.side = true;
    stage.set({a,b,options});
    stage.resize();
    if (timer) gl.getParameter(timer.GPU_DISJOINT_EXT);
    let disjoint = false;
    for (let frame=0;frame<50;frame++) {
      await tick();
      const sample = frame>=10;
      if (timer && sample) {
        const q = gl.createQuery();
        gl.beginQuery(timer.TIME_ELAPSED_EXT,q);
        queries.push(q);
      }
      const ms = stage.seek(frame+30,[a[frame+30],b[frame+30]],1);
      if (sample) {
        cpu.push(ms);
        if (timer) gl.endQuery(timer.TIME_ELAPSED_EXT);
      }
    }
    if (timer) {
      const deadline = performance.now() + 5000;
      while (!gl.getQueryParameter(queries.at(-1),gl.QUERY_RESULT_AVAILABLE)) {
        if (performance.now()>deadline || gl.isContextLost()) throw new Error('Timer query did not finish');
        await tick();
      }
      disjoint = gl.getParameter(timer.GPU_DISJOINT_EXT);
      if (!disjoint) for (const q of queries) gpu.push(gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6);
    }
    if (gl.isContextLost() || gl.getError() !== gl.NO_ERROR) throw new Error('Invalid WebGL run');
    return {device,pixels:[gl.drawingBufferWidth,gl.drawingBufferHeight],stageSubmissionMs:distribution(cpu),
      timerMs:gpu.length ? distribution(gpu) : null,disjoint,timerAvailable:Boolean(timer)};
  } finally {
    for (const q of queries) gl.deleteQuery(q);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
