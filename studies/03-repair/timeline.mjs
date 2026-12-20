// Pelvis height curves over one status strip per path. The curves are cached;
// while playing only the cursor is redrawn.
import {fmt, signed, states, paths} from './labels.mjs';

// [strip label, colour, sentence] for the moving-trajectory check of the opt-in
// optimizer. `unknown` frames are unscored; they are hatched, never painted as passes.
export const motionStates = {
  ok: ['Passed', states.ok[1], 'Passed with accelerations'],
  unknown: ['Untestable', '#a1b3b0', 'Accelerations untestable'],
  torque: [states.torque[0], states.torque[1], states.torque[2]],
  support: [states.support[0], states.support[1], states.support[2]],
  friction: [states.friction[0], states.friction[1], states.friction[2]],
  liftoff: ['Liftoff', '#2c6fa8', 'Liftoff from the ground'],
  ankle: [states.ankle[0], states.ankle[1], states.ankle[2]],
};

const ink = '#12282c', muted = '#53666a', alert = '#aa3518';
const rowHeight = 9, rowGap = 4, footer = 15;

export function createTimeline(graph) {
  const plot = graph.getContext('2d');
  const cache = document.createElement('canvas'), pen = cache.getContext('2d');
  let w = 0, h = 0, left = 0, right = 0, data = null, frame = 0, scale = null;

  const x = t => left + (right - left) * t / (data.frames - 1);
  const heights = rows => rows.map(row => row.pose.height);
  function line(values, y, color, dash, weight) {
    pen.beginPath();
    values.forEach((value, t) => { if (t) pen.lineTo(x(t), y(value)); else pen.moveTo(x(t), y(value)); });
    pen.setLineDash(dash); pen.strokeStyle = color; pen.lineWidth = weight; pen.stroke(); pen.setLineDash([]);
  }

  function curves() {
    if (!w || !data) return;
    const {rows, events, frames, fps, budget, peak, motion} = data;
    const lanes = rows.length + (motion ? 1 : 0) + (events.length ? 1 : 0);
    const stripsTop = h - footer - lanes * (rowHeight + rowGap);
    const top = 8, bottom = stripsTop - 9;
    const series = Object.fromEntries(rows.filter(r => r.samples).map(r => [r.key, heights(r.samples)]));
    let min = Infinity, max = -Infinity;
    for (const values of Object.values(series)) for (const n of values) { min = Math.min(min, n); max = Math.max(max, n); }
    pen.clearRect(0, 0, w, h);
    pen.font = '11px ui-monospace, monospace';
    pen.textBaseline = 'alphabetic';
    scale = null;
    if (Number.isFinite(min)) {
      const pad = Math.max(.004, (max - min) * .12);
      min = Math.floor((min - pad) * 200) / 200; max = Math.ceil((max + pad) * 200) / 200;
      const y = value => top + (max - value) * (bottom - top) / (max - min);
      scale = {y, series};
      pen.strokeStyle = '#d4dedc'; pen.lineWidth = 1; pen.fillStyle = muted; pen.textAlign = 'right';
      for (const value of [min, max]) {
        pen.fillText(fmt(value, 3), left - 7, y(value) + 4);
        pen.beginPath(); pen.moveTo(left, y(value)); pen.lineTo(right, y(value)); pen.stroke();
      }
      pen.save();
      pen.beginPath(); pen.rect(left, top, right - left, bottom - top); pen.clip();
      const base = series.baseline;
      if (base) {
        // Allowed corridor around the input, and the frames the input cannot hold.
        pen.fillStyle = '#c8ddd596';
        pen.beginPath();
        base.forEach((value, t) => { if (t) pen.lineTo(x(t), y(value + budget)); else pen.moveTo(x(t), y(value + budget)); });
        for (let t = frames - 1; t >= 0; t--) pen.lineTo(x(t), y(base[t] - budget));
        pen.fill();
        pen.fillStyle = '#e45a2d1f';
        const samples = rows.find(r => r.key === 'baseline').samples;
        samples.forEach(({status}, t) => { if (status !== 'ok') pen.fillRect(x(t - .5), top, x(t + .5) - x(t - .5), bottom - top); });
      }
      if (series.independent) line(series.independent, y, paths.independent.color, [2, 3], 1.7);
      if (base) line(base, y, paths.baseline.color, [6, 4], 1.7);
      if (series.repaired) line(series.repaired, y, paths.repaired.color, [], 2.6);
      if (peak !== null && base && series.repaired) {
        pen.strokeStyle = alert; pen.lineWidth = 2;
        pen.beginPath(); pen.moveTo(x(peak), y(base[peak])); pen.lineTo(x(peak), y(series.repaired[peak])); pen.stroke();
      }
      pen.restore();
    } else {
      pen.fillStyle = muted; pen.textAlign = 'center';
      pen.fillText('No path to draw', (left + right) / 2, (top + bottom) / 2);
    }
    pen.strokeStyle = '#d4dedc'; pen.lineWidth = 1; pen.fillStyle = muted;
    const last = frames - 1;
    for (let t = 0; t <= last; t += w < 300 ? fps : fps / 2) {
      pen.textAlign = t === last ? 'right' : 'center';
      pen.fillText(`${fmt(t / fps, 1)} s`, x(t), h - 3);
      pen.beginPath(); pen.moveTo(x(t), top); pen.lineTo(x(t), bottom); pen.stroke();
    }
    const lane = (y, label, bold) => {
      pen.font = `${bold ? '600 ' : ''}11px ui-monospace, monospace`;
      pen.fillStyle = bold ? ink : muted; pen.textAlign = 'right';
      pen.fillText(label, left - 7, y + rowHeight);
      pen.fillStyle = '#edf2f1'; pen.fillRect(left, y, right - left, rowHeight);
    };
    const hatch = (y, from, to) => {
      pen.save(); pen.beginPath(); pen.rect(from, y, to - from, rowHeight); pen.clip();
      pen.strokeStyle = '#a1b3b0'; pen.beginPath();
      for (let s = left - rowHeight; s < to; s += 6) { pen.moveTo(s, y + rowHeight); pen.lineTo(s + rowHeight, y); }
      pen.stroke(); pen.restore();
    };
    // One block per run of equal verdicts; passes are drawn as a thin line.
    const strip = (y, count, statusAt, palette) => {
      let start = 0;
      for (let t = 1; t <= count; t++) {
        const status = statusAt(start);
        if (t < count && statusAt(t) === status) continue;
        const from = Math.max(left, x(start - .5)), to = Math.min(right, x(t - .5));
        start = t;
        if (status === 'unknown') { hatch(y, from, to); continue; }
        const inset = status === 'ok' ? rowHeight * .3 : 0;
        pen.fillStyle = palette[status][1]; pen.fillRect(from, y + inset, to - from, rowHeight - 2 * inset);
      }
    };
    rows.forEach(({label, samples, bold}, i) => {
      const y = stripsTop + i * (rowHeight + rowGap);
      lane(y, label, bold);
      if (samples) strip(y, samples.length, t => samples[t].status, states);
      else hatch(y, left, right);
    });
    if (motion) {
      const y = stripsTop + rows.length * (rowHeight + rowGap);
      lane(y, 'Accelerated', true);
      strip(y, motion.length, t => motion[t], motionStates);
    }
    if (events.length) {
      const y = stripsTop + (rows.length + (motion ? 1 : 0)) * (rowHeight + rowGap);
      pen.font = '11px ui-monospace, monospace';
      pen.fillStyle = muted; pen.textAlign = 'right'; pen.fillText('Events', left - 7, y + rowHeight);
      pen.fillStyle = '#edf2f1'; pen.fillRect(left, y, right - left, rowHeight);
      for (const {from, to, push, payload} of events) {
        const a = Math.max(left, x(from - .5)), b = Math.min(right, x(to + .5));
        pen.fillStyle = payload ? '#c98a2b88' : '#ac4b1677';
        pen.fillRect(a, y, b - a, rowHeight);
        pen.fillStyle = '#3d2a08';
        const note = [push ? `${signed(push, 0)} N` : '', payload ? `${signed(payload, 0)} kg` : ''].filter(Boolean).join(' ');
        if (pen.measureText(note).width < b - a - 6) { pen.textAlign = 'center'; pen.fillText(note, (a + b) / 2, y + rowHeight - .5); }
      }
    }
  }

  function cursor() {
    if (!w || !data) return;
    const at = x(frame);
    plot.clearRect(0, 0, w, h);
    plot.drawImage(cache, 0, 0, w, h);
    plot.fillStyle = ink; plot.fillRect(at - .8, 4, 1.6, h - footer - 6);
    plot.beginPath(); plot.moveTo(at - 5, 1); plot.lineTo(at + 5, 1); plot.lineTo(at, 9); plot.fill();
    if (!scale) return;
    for (const [key, values] of Object.entries(scale.series)) {
      plot.beginPath(); plot.arc(at, scale.y(values[frame]), 3.2, 0, 2 * Math.PI);
      plot.fillStyle = '#fff'; plot.fill();
      plot.strokeStyle = paths[key].color; plot.lineWidth = 2; plot.stroke();
    }
  }

  return {
    set(next) { data = next; curves(); cursor(); },
    seek(t) { frame = t; cursor(); },
    resize() {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = graph.clientWidth; h = graph.clientHeight;
      const style = getComputedStyle(graph);
      left = parseFloat(style.getPropertyValue('--left'));
      right = w - parseFloat(style.getPropertyValue('--right'));
      for (const c of [plot, pen]) {
        c.canvas.width = Math.round(w * dpr); c.canvas.height = Math.round(h * dpr);
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      curves(); cursor();
    },
  };
}
