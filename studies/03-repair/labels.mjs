// Turkish number formatting and the shared vocabulary of the instrument.
export const fmt = (n, digits = 2) =>
  (Math.abs(n) < .5 * 10**-digits ? 0 : n).toFixed(digits).replace('.', ',').replace('-', '−');
export const signed = (n, digits = 1) => (n >= .5 * 10**-digits ? '+' : '') + fmt(n, digits);
export const frameName = t => String(t).padStart(3, '0');
export function percent(n) {
  const p = n * 100;
  if (p === 0) return '%0';
  if (p < .01) return '%' + (p < .0001 ? p.toExponential(1) : p.toPrecision(2)).replace('.', ',');
  return `%${fmt(p)}`;
}
export const count = n => n.toLocaleString('tr-TR');

// [strip label, colour, sentence]. `reach` only occurs among rejected candidates.
export const states = {
  ok: ['Tutulur', '#449e8d', 'Poz tutulabilir'],
  ankle: ['Bilek', '#7766ab', 'Bilek sınırı aşıldı'],
  friction: ['Sürtünme', '#ba800d', 'Sürtünme yetersiz'],
  support: ['Destek', '#df6323', 'Destek yetersiz'],
  torque: ['Tork', '#ac3346', 'Tork yetersiz'],
  reach: ['Erişim', '#5d6f8f', 'Ayak hedefe ulaşmıyor'],
  unavailable: ['Yol yok', '#a8b7b6', 'Sınanmadı'],
};

export const paths = {
  baseline: {name: 'Önce', short: 'Önce', color: '#475281'},
  independent: {name: 'Bağımsız', short: 'Bağımsız', color: '#8a651b'},
  repaired: {name: 'Onarılmış', short: 'Onarılan', color: '#00675e'},
};
