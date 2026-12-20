// The compiled speed × anatomy region as a plot one can point at. Two views of
// the same polygon: 'box' shows the whole search box at true proportions,
// 'band' subtracts the polygon's own centre line from the speed axis so that a
// thin, slanted region opens up. Dragging or clicking either one moves the query.
import {fmt, signed} from '../03-repair/labels.mjs';

const dim = '#53666a', line = '#d5dfde', teal = '#00675e', red = '#aa3518', paper = '#fcfdfb';
const pad = {left: 46, right: 10, top: 9, bottom: 20};

export function createRegion(canvas, mode, onpick) {
  const g = canvas.getContext('2d');
  let width = 0, height = 0, data = null, frame = null;
  const region = {};

  // Centre line of the polygon between its two extreme anatomies, and the
  // largest half width around it.
  function shape({vertices}) {
    if (!vertices.length) return null;
    let low = vertices[0], high = vertices[0];
    for (const p of vertices) { if (p.blend < low.blend) low = p; if (p.blend > high.blend) high = p; }
    const mean = blend => {
      let sum = 0, count = 0;
      for (const p of vertices) if (Math.abs(p.blend - blend) <= 1e-9) { sum += p.speed; count++; }
      return sum / count;
    };
    const from = mean(low.blend), slope = high.blend - low.blend > 1e-9 ? (mean(high.blend) - from) / (high.blend - low.blend) : 0;
    const mid = blend => from + slope * (blend - low.blend);
    let half = 0;
    for (const p of vertices) half = Math.max(half, Math.abs(p.speed - mid(p.blend)));
    return {mid, half};
  }
  function layout() {
    const centre = mode === 'band' ? shape(data) : null;
    if (mode === 'band' && !centre) return null;
    const mid = centre ? centre.mid : () => 0;
    const span = centre ? Math.max(2.3 * centre.half, .004) : 0;
    const [low, high] = centre ? [-span, span] : data.box;
    const x0 = pad.left, x1 = width - pad.right, y0 = height - pad.bottom, y1 = pad.top;
    return {mid, low, high, x0, x1, y0, y1,
      x: blend => x0 + (x1 - x0) * blend,
      y: (blend, speed) => y0 + (y1 - y0) * (speed - mid(blend) - low) / (high - low)};
  }
  const steps = span => { const raw = span / 3, unit = 10 ** Math.floor(Math.log10(raw)); return [1, 2, 5, 10].map(m => m * unit).find(s => s >= raw); };

  function draw() {
    if (!width || !height) return;
    g.clearRect(0, 0, width, height);
    frame = data && layout();
    g.font = '600 10px ui-monospace, monospace';
    g.textBaseline = 'middle';
    g.lineJoin = g.lineCap = 'round';
    if (!frame) {
      g.fillStyle = dim; g.textAlign = 'center';
      g.fillText(data ? 'Region empty: no band to magnify' : '', width / 2, height / 2);
      return;
    }
    const {x, y, x0, x1, y0, y1, low, high, mid} = frame;
    g.fillStyle = paper; g.fillRect(x0, y1, x1 - x0, y0 - y1);
    // Axes: anatomy along the bottom, speed (or its offset from the centre line) up.
    g.strokeStyle = line; g.lineWidth = 1; g.fillStyle = dim;
    for (const blend of [0, .25, .5, .75, 1]) {
      g.beginPath(); g.moveTo(x(blend), y0); g.lineTo(x(blend), y1); g.stroke();
      g.textAlign = blend === 0 ? 'left' : blend === 1 ? 'right' : 'center';
      g.fillText(blend === 0 ? 'short 0' : blend === 1 ? '1 tall' : fmt(blend, 2), x(blend), y0 + 11);
    }
    const step = steps(high - low), digits = Math.max(0, Math.min(3, -Math.floor(Math.log10(step) + 1e-9)));
    g.textAlign = 'right';
    for (let k = Math.ceil(low / step - 1e-9); k * step <= high + 1e-9; k++) {
      const at = y0 + (y1 - y0) * (k * step - low) / (high - low);
      g.beginPath(); g.moveTo(x0, at); g.lineTo(x1, at); g.stroke();
      g.fillText(mode === 'band' ? (k === 0 ? '0' : signed(k * step, digits)) : fmt(k * step, digits), x0 - 5, at);
    }
    g.save();
    g.beginPath(); g.rect(x0, y1, x1 - x0, y0 - y1); g.clip();
    const {vertices, query, range, near, accepted, cuts} = data;
    if (vertices.length) {
      g.beginPath();
      vertices.forEach((p, i) => { const at = [x(p.blend), y(p.blend, p.speed)]; if (i) g.lineTo(...at); else g.moveTo(...at); });
      g.closePath();
      g.fillStyle = '#00675e33'; g.fill();
      g.strokeStyle = teal; g.lineWidth = 1.6; g.stroke();
    }
    // A limiting cycle is one straight edge: c + b·blend + v·speed = 0.
    for (const {cut, color} of cuts) {
      const ends = Math.abs(cut.v) > 1e-12
        ? [0, 1].map(blend => [x(blend), y(blend, -(cut.c + cut.b * blend) / cut.v)])
        : [y0, y1].map(at => [x(-cut.c / cut.b), at]);
      g.beginPath(); g.moveTo(...ends[0]); g.lineTo(...ends[1]);
      g.setLineDash([5, 4]); g.strokeStyle = color; g.lineWidth = 1.5; g.stroke(); g.setLineDash([]);
    }
    // The query's anatomy, the speeds admitted there, and the query itself.
    const qx = x(query.blend);
    g.strokeStyle = '#18292d55'; g.lineWidth = 1; g.setLineDash([2, 3]);
    g.beginPath(); g.moveTo(qx, y0); g.lineTo(qx, y1); g.stroke(); g.setLineDash([]);
    if (range) {
      g.strokeStyle = teal; g.lineWidth = 4;
      g.beginPath(); g.moveTo(qx, y(query.blend, range[0])); g.lineTo(qx, y(query.blend, range[1])); g.stroke();
    }
    const raw = y(query.blend, query.speed), qy = Math.min(y0 - 5, Math.max(y1 + 5, raw)), color = accepted ? teal : red;
    if (near) {
      const at = [x(near.blend), Math.min(y0 - 5, Math.max(y1 + 5, y(near.blend, near.speed)))];
      g.strokeStyle = teal; g.lineWidth = 1.2; g.setLineDash([3, 3]);
      g.beginPath(); g.moveTo(qx, qy); g.lineTo(...at); g.stroke(); g.setLineDash([]);
      g.beginPath(); g.arc(...at, 4.5, 0, 2 * Math.PI); g.fillStyle = paper; g.fill(); g.lineWidth = 1.8; g.stroke();
    }
    g.restore();
    g.beginPath();
    if (raw !== qy) { // off this view: an arrowhead on the edge it left through
      const s = raw < qy ? -1 : 1;
      g.moveTo(qx, qy + 5 * s); g.lineTo(qx - 5, qy - 4 * s); g.lineTo(qx + 5, qy - 4 * s); g.closePath();
    } else g.arc(qx, qy, 5.5, 0, 2 * Math.PI);
    g.fillStyle = color; g.fill(); g.strokeStyle = paper; g.lineWidth = 2; g.stroke();
    if (raw !== qy) {
      g.fillStyle = color; g.textAlign = qx > (x0 + x1) / 2 ? 'right' : 'left';
      g.fillText(`${signed(query.speed - mid(query.blend), 3)} m/s`, qx + (qx > (x0 + x1) / 2 ? -9 : 9), qy);
    }
    if (document.activeElement === canvas) { g.strokeStyle = '#006ec1'; g.lineWidth = 2; g.strokeRect(x0 + 1, y1 + 1, x1 - x0 - 2, y0 - y1 - 2); }
  }

  // `next`: {vertices, box: [low, high], query: {blend, speed}, accepted, range,
  // near, cuts: [{cut, color}]}, or null.
  region.set = next => { data = next; draw(); };
  region.resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    width = canvas.clientWidth; height = canvas.clientHeight;
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  };

  const bound = (value, low, high) => Math.min(high, Math.max(low, value));
  function pick(e) {
    if (!frame) return;
    const box = canvas.getBoundingClientRect(), {x0, x1, y0, y1, low, high, mid} = frame;
    const blend = bound((e.clientX - box.left - x0) / (x1 - x0), 0, 1);
    const value = low + (high - low) * bound((e.clientY - box.top - y0) / (y1 - y0), 0, 1);
    onpick(blend, bound(value + mid(blend), ...data.box));
  }
  let held = null;
  canvas.onpointerdown = e => {
    if (e.button !== 0 || !frame) return;
    canvas.setPointerCapture(e.pointerId); held = e.pointerId; pick(e);
  };
  canvas.onpointermove = e => { if (e.pointerId === held) pick(e); };
  canvas.onlostpointercapture = () => { held = null; };
  canvas.onkeydown = e => {
    if (!frame) return;
    const dx = (e.key === 'ArrowRight') - (e.key === 'ArrowLeft'), dy = (e.key === 'ArrowUp') - (e.key === 'ArrowDown');
    if (!dx && !dy) return;
    e.preventDefault();
    const fineStep = (frame.high - frame.low) / (e.shiftKey ? 400 : 80), {blend, speed} = data.query;
    const next = bound(blend + dx * (e.shiftKey ? .002 : .01), 0, 1);
    // Sideways the query keeps its place in the band, not its absolute speed.
    onpick(next, bound(speed + frame.mid(next) - frame.mid(blend) + dy * fineStep, ...data.box));
  };
  canvas.onfocus = canvas.onblur = draw;
  return region;
}
