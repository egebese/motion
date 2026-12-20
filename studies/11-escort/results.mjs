// The measured sweep, read from results.json as published. This file only
// lays the numbers out; it derives nothing except counts of the listed rows.
const num = (value, digits = 1) => value.toLocaleString('en-US', {minimumFractionDigits: digits, maximumFractionDigits: digits});
const order = ['raw', 'ratio', 'plain', 'motion'];
const names = {
  raw: ['Fixed 1×', 'clip as is'], ratio: ['Tempo ratio', 'the usual fix'],
  plain: ['A · Independent solver', 'from scratch, no library'], motion: ['B · With Motion', 'motion-stride package'],
};
const short = {raw: '1×', ratio: 'Ratio', plain: 'A', motion: 'B'};
const tempo = {locked: '±2%', standard: '±20%', wide: '±35%'};

export async function showResults(root, sheet, labels, pick) {
  let data;
  try {
    data = await sheet;
  } catch (error) {
    root.innerHTML = `<p class="pending">The results could not be read: ${error.message}</p>`;
    return;
  }
  const {total, methods, pairs, coverage, rows} = data, label = id => labels.get(id) ?? id;
  const profiles = Object.keys(tempo).filter(key => rows.some(row => row.profile === key));
  const clips = [...new Set(rows.map(row => row.id))];
  const speeds = new Set(rows.map(row => row.velocity)).size, queries = speeds * profiles.length;

  const ledger = order.map(key => {
    const m = methods[key], [name, note] = names[key];
    return `<tr class="${key}"><th scope="row">${name}<small>${note}</small></th>
      <td class="passes"><b>${m.passes}</b><span>/ ${total}</span><i style="--f:${m.passes / total}"></i></td>
      <td>${num(m.medianSlipMm)}<span> mm</span></td><td>${num(m.maxSlipMm, 0)}<span> mm</span></td>
      <td>${m.medianPaceChangePct === null ? '<span>none pass</span>' : `${num(m.medianPaceChangePct)}%`}</td>
      <td>${coverage[key]}<span> / ${queries}</span></td>
      <td>${m.codeLines === null ? '<span>—</span>' : `${m.codeLines}<span> lines</span>`}</td></tr>`;
  }).join('');

  const split = pairs.onlyPlain || pairs.onlyMotion;
  const duel = `${split
    ? `<b>A and B diverge.</b> Both passed on ${pairs.both} requests and both failed on ${pairs.neither}; A alone passed on ${pairs.onlyPlain}, B alone on ${pairs.onlyMotion}.`
    : `<b>A and B tie.</b> Both passed on ${pairs.both} requests and both failed on ${pairs.neither}; there is no request that only one of them passed. Motion does not measure better than the independent solver here.`}
    The submitted code is ${methods.plain.codeLines} lines for A and ${methods.motion.codeLines} for B. B uses the ready-made package: the solver logic did not disappear, it moved into the package.`;

  // The practical question: with clip choice allowed, how many game speeds are served?
  const served = profiles.map(profile => {
    const hit = new Set(rows.filter(row => row.profile === profile && row.motion.accepted).map(row => row.velocity));
    return `<li><b>${hit.size}<span> / ${speeds}</span></b><p><strong>${tempo[profile]} tempo allowance</strong>${hit.size === speeds ? 'At every cart speed' : 'cart speeds where'} at least one of the three clips passes.</p></li>`;
  }).join('');

  const index = new Map();
  const panels = profiles.map(profile => clips.map(id => {
    const list = rows.map((row, i) => [row, i]).filter(([row]) => row.id === id && row.profile === profile).sort((a, b) => a[0].velocity - b[0].velocity);
    index.set(`${id}|${profile}`, list);
    const lines = order.map(key => `<div class="line"><span>${short[key]}</span>${list.map(([row, i]) => {
      const r = row[key], heat = Math.min(1, Math.max(.26, .26 + .74 * Math.log(r.slipMm / 10) / Math.log(60)));
      return `<i data-row="${i}" data-method="${key}" class="${r.accepted ? 'ok' : 'no'}" style="--a:${heat.toFixed(2)}" title="${label(id)} · ${num(row.velocity, 2)} m/s · ${tempo[profile]} · ${names[key][0]}: ${num(r.slipMm)} mm, ${r.accepted ? 'pass' : 'fail'}"></i>`;
    }).join('')}</div>`).join('');
    const lo = list[0][0].velocity, hi = list.at(-1)[0].velocity;
    return `<figure><figcaption><b>${label(id)}</b> ${tempo[profile]}<span>${list.filter(([row]) => row.motion.accepted).length} / ${list.length}</span></figcaption>${lines}
      <p class="axis"><span>${num(lo, 2)}</span><span>cart speed · m/s</span><span>${num(hi, 2)}</span></p></figure>`;
  }).join('')).join('');

  root.innerHTML = `
    <div class="ledger"><table>
      <thead><tr><th scope="col">Method</th><th scope="col">Requests passed</th><th scope="col" title="Over all requests, failures included">Median slip</th><th scope="col">Worst</th>
        <th scope="col" title="Median deviation from the recorded tempo, over the requests that pass">Tempo change</th><th scope="col" title="How many of the speed × tempo-allowance pairs have at least one of the three clips passing">With clip choice</th><th scope="col" title="Submitted source, including comments and blank lines; excluding the package">Submitted code</th></tr></thead>
      <tbody>${ledger}</tbody></table></div>
    <p class="duel">${duel}</p>
    <ul class="served">${served}</ul>
    <div class="mapHead"><h3>Request map</h3><p class="mapKey"><span><i class="ok"></i>Pass</span><span><i class="no" style="--a:.3"></i><i class="no" style="--a:.65"></i><i class="no" style="--a:1"></i>Fail · darker means more slip</span><span><i class="now"></i>Request on stage</span></p></div>
    <div class="maps" style="--cols:${clips.length}">${panels}</div>
    <p class="fine">A and B are two independent sessions of the same model (GPT‑6.3 Astra) working from the same task text: one pair of implementation attempts. The ${total} rows are not ${total} separate model calls or users; they are the same two solutions swept over a grid of ${clips.length} clips × ${speeds} speeds × ${profiles.length} tempo allowances. Slip is measured in the forward direction only.</p>`;

  root.addEventListener('click', event => {
    const cell = event.target.closest('i[data-row]');
    if (cell && pick) pick({...rows[cell.dataset.row], method: cell.dataset.method});
  });
  root.classList.toggle('linked', Boolean(pick));

  const mark = ({id, velocity, profile}) => {
    for (const cell of root.querySelectorAll('i.now[data-row]')) cell.classList.remove('now');
    const hit = index.get(`${id}|${profile}`)?.find(([row]) => Math.abs(row.velocity - velocity) < 1e-5);
    if (hit) for (const cell of root.querySelectorAll(`i[data-row="${hit[1]}"]`)) cell.classList.add('now');
  };
  document.addEventListener('escort:request', event => mark(event.detail));
  const now = new URLSearchParams(location.search);
  if (now.has('clip')) mark({id: now.get('clip'), velocity: Number(now.get('v')), profile: now.get('tempo')});
}
