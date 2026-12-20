// Number formatting and the shared vocabulary of the instrument.
export const fmt = (n, digits = 2) =>
  (Math.abs(n) < .5 * 10**-digits ? 0 : n).toFixed(digits).replace('-', '−');
export const signed = (n, digits = 1) => (n >= .5 * 10**-digits ? '+' : '') + fmt(n, digits);
export const frameName = t => String(t).padStart(3, '0');
export function percent(n) {
  const p = n * 100;
  if (p === 0) return '0%';
  if (p < .01) return `${p < .0001 ? p.toExponential(1) : p.toPrecision(2)}%`;
  return `${fmt(p)}%`;
}
export const count = n => n.toLocaleString('en-US');

// [strip label, colour, sentence]. `reach` only occurs among rejected candidates.
export const states = {
  ok: ['Holds', '#449e8d', 'Pose can be held'],
  ankle: ['Ankle', '#7766ab', 'Ankle limit exceeded'],
  friction: ['Friction', '#ba800d', 'Insufficient friction'],
  support: ['Support', '#df6323', 'Insufficient support'],
  torque: ['Torque', '#ac3346', 'Insufficient torque'],
  reach: ['Reach', '#5d6f8f', 'Foot does not reach the target'],
  unavailable: ['No path', '#a8b7b6', 'Not tested'],
};

export const paths = {
  baseline: {name: 'Before', short: 'Before', color: '#475281'},
  independent: {name: 'Independent', short: 'Independent', color: '#8a651b'},
  repaired: {name: 'Repaired', short: 'Repaired', color: '#00675e'},
};
