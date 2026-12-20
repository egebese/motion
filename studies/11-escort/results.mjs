// The measured sweep, read from results.json as published. This file only
// lays the numbers out; it derives nothing except counts of the listed rows.
const tr = (value, digits = 1) => value.toLocaleString('tr-TR', {minimumFractionDigits: digits, maximumFractionDigits: digits});
const order = ['raw', 'ratio', 'plain', 'motion'];
const names = {
  raw: ['Sabit 1×', 'klip olduğu gibi'], ratio: ['Tempo oranı', 'alışılmış çözüm'],
  plain: ['A · Bağımsız çözücü', 'kütüphanesiz, baştan'], motion: ['B · Motion ile', 'motion-stride paketi'],
};
const short = {raw: '1×', ratio: 'Oran', plain: 'A', motion: 'B'};
const tempo = {locked: '±%2', standard: '±%20', wide: '±%35'};

export async function showResults(root, sheet, labels, pick) {
  let data;
  try {
    data = await sheet;
  } catch (error) {
    root.innerHTML = `<p class="pending">Sonuçlar okunamadı: ${error.message}</p>`;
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
      <td>${tr(m.medianSlipMm)}<span> mm</span></td><td>${tr(m.maxSlipMm, 0)}<span> mm</span></td>
      <td>${m.medianPaceChangePct === null ? '<span>geçen yok</span>' : `%${tr(m.medianPaceChangePct)}`}</td>
      <td>${coverage[key]}<span> / ${queries}</span></td>
      <td>${m.codeLines === null ? '<span>—</span>' : `${m.codeLines}<span> satır</span>`}</td></tr>`;
  }).join('');

  const split = pairs.onlyPlain || pairs.onlyMotion;
  const duel = `${split
    ? `<b>A ve B ayrışıyor.</b> ${pairs.both} istekte ikisi de geçti, ${pairs.neither} istekte ikisi de kaldı; yalnız A ${pairs.onlyPlain}, yalnız B ${pairs.onlyMotion} istekte geçti.`
    : `<b>A ile B berabere.</b> ${pairs.both} istekte ikisi de geçti, ${pairs.neither} istekte ikisi de kaldı; yalnız birinin geçtiği istek yok. Motion burada bağımsız çözücüden daha iyi ölçmüyor.`}
    Gönderilen kod A’da ${methods.plain.codeLines}, B’de ${methods.motion.codeLines} satır. B hazır paketi kullanır: çözücü mantığı yok olmadı, pakete taşındı.`;

  // The practical question: with clip choice allowed, how many game speeds are served?
  const served = profiles.map(profile => {
    const hit = new Set(rows.filter(row => row.profile === profile && row.motion.accepted).map(row => row.velocity));
    return `<li><b>${hit.size}<span> / ${speeds}</span></b><p><strong>${tempo[profile]} tempo payı</strong>${hit.size === speeds ? 'Her araç hızında' : 'araç hızında'} üç klipten en az biri geçiyor.</p></li>`;
  }).join('');

  const index = new Map();
  const panels = profiles.map(profile => clips.map(id => {
    const list = rows.map((row, i) => [row, i]).filter(([row]) => row.id === id && row.profile === profile).sort((a, b) => a[0].velocity - b[0].velocity);
    index.set(`${id}|${profile}`, list);
    const lines = order.map(key => `<div class="line"><span>${short[key]}</span>${list.map(([row, i]) => {
      const r = row[key], heat = Math.min(1, Math.max(.26, .26 + .74 * Math.log(r.slipMm / 10) / Math.log(60)));
      return `<i data-row="${i}" data-method="${key}" class="${r.accepted ? 'ok' : 'no'}" style="--a:${heat.toFixed(2)}" title="${label(id)} · ${tr(row.velocity, 2)} m/s · ${tempo[profile]} · ${names[key][0]}: ${tr(r.slipMm)} mm, ${r.accepted ? 'geçti' : 'kaldı'}"></i>`;
    }).join('')}</div>`).join('');
    const lo = list[0][0].velocity, hi = list.at(-1)[0].velocity;
    return `<figure><figcaption><b>${label(id)}</b> ${tempo[profile]}<span>${list.filter(([row]) => row.motion.accepted).length} / ${list.length}</span></figcaption>${lines}
      <p class="axis"><span>${tr(lo, 2)}</span><span>araç hızı · m/s</span><span>${tr(hi, 2)}</span></p></figure>`;
  }).join('')).join('');

  root.innerHTML = `
    <div class="ledger"><table>
      <thead><tr><th scope="col">Yöntem</th><th scope="col">Geçen istek</th><th scope="col" title="Kalanlar dahil bütün isteklerde">Ortanca kayma</th><th scope="col">En kötü</th>
        <th scope="col" title="Geçen isteklerde, kaydedilen tempodan sapmanın ortancası">Tempo değişimi</th><th scope="col" title="Hız × tempo payı çiftlerinden, üç klipten en az birinin geçtiği kaç tane var">Klip seçimiyle</th><th scope="col" title="Gönderilen kaynak, yorum ve boş satırlar dahil; paket hariç">Gönderilen kod</th></tr></thead>
      <tbody>${ledger}</tbody></table></div>
    <p class="duel">${duel}</p>
    <ul class="served">${served}</ul>
    <div class="mapHead"><h3>İstek haritası</h3><p class="mapKey"><span><i class="ok"></i>Geçti</span><span><i class="no" style="--a:.3"></i><i class="no" style="--a:.65"></i><i class="no" style="--a:1"></i>Kaldı · koyulaştıkça kayma artar</span><span><i class="now"></i>Sahnedeki istek</span></p></div>
    <div class="maps" style="--cols:${clips.length}">${panels}</div>
    <p class="fine">A ve B, aynı modelin (GPT‑6.3 Astra) aynı görev metniyle çalışan iki bağımsız oturumudur: bir çift uygulama denemesi. ${total} satır ${total} ayrı model çağrısı ya da kullanıcı değildir; aynı iki çözümün ${clips.length} klip × ${speeds} hız × ${profiles.length} tempo payı ızgarasında taranmasıdır. Kayma yalnız ileri yönde ölçülür.</p>`;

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
