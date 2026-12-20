// Number formatting shared by the stage labels, the inspector and the corpus
// sheet. A value that would round to zero is shown as a bound, never as 0.
export const methods = ['raw', 'root', 'ik', 'ground'];

export const names = {
  raw: {short: 'Raw', name: 'Raw', plain: 'raw', how: 'Source poses exactly as authored, carried along the game’s world travel. Nothing is corrected.'},
  root: {short: 'Root only', name: 'Root only', plain: 'root only', how: 'One bounded shift of the whole body per frame. Every joint angle stays as authored.'},
  ik: {short: 'IK only', name: 'IK only', plain: 'IK only', how: 'Each planted limb is turned towards its pin with two-link rotations. The body itself is not shifted.'},
  ground: {short: 'Rust', name: 'Motion Ground · Rust', plain: 'Motion Ground', how: 'A bounded shift of the whole body first, then reach-limited two-link rotations for what is left. Bone lengths never change.'},
};

/** The headline figure of a method: worst plant slide with in-between frames included. */
export const score = metric => metric.denseMm ?? metric.slipMm;
/** Two scores closer than this many millimetres are reported as a tie, as in the published summaries. */
export const TIE = .1;

/** Millimetres with as many digits as the size deserves; `<0.01` below half a hundredth. */
export function mm(value) {
  if (!Number.isFinite(value)) return '—';
  const v = Math.abs(value);
  if (v < .005) return '<0.01';
  return v < 9.995 ? v.toFixed(2) : v < 99.95 ? v.toFixed(1) : v.toFixed(0);
}

/** Where Motion Ground gets its contacts. The three controls are always given the author's labels. */
export const contacts = {
  auto: {name: 'Automatic', plain: 'automatic contacts', how: 'Motion Ground finds the plants itself from joint positions and is not given the author’s labels. The labels are used only to measure the result.'},
  labelled: {name: 'Labelled', plain: 'labelled contacts', how: 'Motion Ground is given the author’s contact labels, as the three controls always are.'},
};

/** A share as a percentage. Only an exact 1 reads 100% and only an exact 0 reads 0%. */
export function percent(value) {
  if (!Number.isFinite(value)) return '—';
  if (value >= 1) return '100%';
  if (value <= 0) return '0%';
  return `${Math.min(99.9, Math.max(.1, Math.round(value * 1000) / 10)).toFixed(1)}%`;
}

export const count = value => Number.isFinite(value) ? Math.round(value).toLocaleString('en-US') : '—';
export const seconds = (value, digits = 2) => value.toFixed(digits);

// A movement may mark its own point (a toe tip, a knee, a fist edge); only
// the rig's `Ball` gets a friendlier word.
const parts = {Ball: 'forefoot'};
const spaced = text => text.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
/** `Heel_L` → `Left heel`, `Ball_R` → `Right forefoot`, `ToeTip_L` → `Left toe tip`. */
export function contactName(name) {
  const cut = name.lastIndexOf('_'), side = {L: 'Left', R: 'Right'}[name.slice(cut + 1)];
  if (cut < 1 || !side) return spaced(name).replace(/^./, c => c.toUpperCase());
  const part = name.slice(0, cut);
  return `${side} ${parts[part] ?? spaced(part)}`;
}

export const escape = text => String(text).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

export function median(values) { return quantile(values, .5); }
export function quantile(values, q) {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b), at = (sorted.length - 1) * q, lo = Math.floor(at);
  return sorted[lo] + (sorted[Math.min(lo + 1, sorted.length - 1)] - sorted[lo]) * (at - lo);
}
