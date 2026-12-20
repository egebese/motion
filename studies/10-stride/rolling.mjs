// A small disclosure beside the synthetic instrument: measured treadmill
// strides in which each foot's marker changes once from the heel to the ball.
// Everything shown is read from roll.mjs; nothing is drawn on the 3D stage and
// no body or footage is reconstructed from these numbers.
import {fmt} from '../03-repair/labels.mjs';

const budget = 5;          // mm, the tolerance these fits were asked to meet
const chosen = 14, failed = 22;
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

export async function openRoll(body) {
  const {rollTrial, trialCount, retime} = await import('./roll.mjs');
  const trials = Array.from({length: trialCount}, (_, index) => rollTrial(index));
  const under = key => trials.filter(trial => key === 'joint' ? trial.passed : trial[key] < budget).length;
  let current = Math.min(chosen, trialCount - 1);

  const select = el('select', {id: 'rollIndex', title: 'Kayıt'});
  select.setAttribute('aria-label', 'Kayıt');
  trials.forEach(({index, speed}) => select.add(new Option(`Kayıt ${index} · ${fmt(speed, 2)} m/s${index === chosen ? ' · seçilen sınama kaydı' : ''}`, index)));
  const quick = (index, label, title) => el('button', {title, onclick: () => show(index)}, label);
  const bars = el('div', {id: 'rollBars', role: 'group'});
  bars.setAttribute('aria-label', 'Kayıtlara göre ortak en iyi geçişin en küçük hatası');
  // One column per record: joint error against the 5 mm line, at a shared scale.
  const ceiling = Math.max(2 * budget, ...trials.map(trial => trial.joint));
  bars.style.setProperty('--n', trials.length);
  bars.style.setProperty('--line', `${100 * budget / ceiling}%`);
  const columns = trials.map(({index, joint, passed, speed}) => {
    const fill = el('i');
    fill.style.height = `${100 * joint / ceiling}%`;
    fill.dataset.pass = passed;
    const button = el('button', {title: `Kayıt ${index} · ${fmt(speed, 2)} m/s · ortak en iyi ${fmt(joint, 2)} mm · ${passed ? '5 mm altında' : '5 mm’yi aşıyor'}`, onclick: () => show(index)}, fill);
    button.setAttribute('aria-label', button.title);
    bars.append(button);
    return button;
  });
  const table = el('table', {id: 'rollTable'});
  table.append(el('thead', {}, el('tr', {}, ...['İşaret seçimi', 'En küçük hata', '', '5 mm'].map((name, i) => { const th = el('th', {scope: 'col'}, name); if (i === 2) th.setAttribute('aria-hidden', 'true'); return th; }))));
  const rows = table.createTBody(), facts = el('dl', {id: 'rollFacts'}), verdict = el('p', {id: 'rollVerdict', role: 'status'});
  const tempoNote = el('p', {id: 'rollTempo'});

  const methods = [
    ['ball', 'Yalnız ön ayak işareti', 'Önce: bütün basış boyunca tek ön ayak işareti (MT1)'],
    ['mid', 'Basışın ortasında değişim', 'Her ayakta topuktan ön ayağa geçiş, basışın tam orta örneğinde sabit'],
    ['joint', 'Ortak en iyi değişim', 'İki ayağın değişim kareleri birlikte seçilir; basışın %20–%80 arasındaki her kare adaydır'],
  ];
  function show(index) {
    current = index;
    const trial = trials[index], tempo = retime(index);
    select.value = index;
    columns.forEach((column, i) => column.setAttribute('aria-current', i === index));
    rows.replaceChildren();
    for (const [key, name, tip] of methods) {
      const value = trial[key], ok = key === 'joint' ? trial.passed : value < budget, bar = el('i');
      bar.style.setProperty('--f', Math.min(1, value / ceiling));
      bar.style.setProperty('--line', `${100 * budget / ceiling}%`);
      const row = el('tr', {title: tip}, el('th', {scope: 'row'}, name), el('td', {}, `${fmt(value, 2)} mm`), el('td', {className: 'bar'}, bar),
        el('td', {className: ok ? 'ok' : 'bad'}, ok ? 'geçti' : 'kaldı'));
      if (key === 'joint') row.className = 'strict';
      rows.append(row);
    }
    facts.replaceChildren(
      el('dt', {}, 'Bant hızı'), el('dd', {}, `${fmt(trial.speed, 2)} m/s`),
      el('dt', {}, 'Adım döngüsü'), el('dd', {}, `${trial.frames} örnek · 150 Hz · ${fmt(trial.frames / 150, 3)} s`),
      el('dt', {title: 'Her ayağın kendi basışındaki, topuk işaretinden ön ayak işaretine geçilen 150 Hz örnek dizini'}, 'Değişim kareleri · sol / sağ'), el('dd', {}, `${trial.switches[0]} / ${trial.switches[1]}`),
      el('dt', {title: 'Çözülen nokta sayısı ile aday değişim çizelgelerinin sayısı. Çözümler ayrı çizelgeler olmayabilir'}, 'Çözülen / aday çizelge'), el('dd', {}, `${trial.solves} / ${trial.possible.toLocaleString('tr-TR')}`));
    // A second, separate calculation: the same record with the playback rate
    // free within ±5 %. It never changes the 1× verdict above.
    const same = Math.abs(tempo.playback - 1) < 5e-5, rate = `${fmt(tempo.playback, 4)}×`;
    tempoNote.className = tempo.accepted ? '' : 'bad';
    tempoNote.replaceChildren(el('b', {}, 'Ayrı hesap · tempo serbest (±%5): '),
      same ? `değişiklik gerekmiyor; en küçük hata 1× hızında ${fmt(tempo.error, 2)} mm.`
        : tempo.accepted ? `klip ${rate} oynatılırsa en küçük hata ${fmt(tempo.error, 2)} mm olur ve ${budget} mm sınırı tutulur.`
          : `${rate} hızında bile en küçük hata ${fmt(tempo.error, 2)} mm; ${budget} mm sınırı aşılıyor.`,
      trial.passed || same ? '' : ' Yukarıdaki 1× sonucu değişmez: bu kayıt yayımlanan tempoda başarısızdır.');
    const gain = trial.ball - trial.joint;
    verdict.className = trial.passed ? '' : 'bad';
    verdict.textContent = trial.passed
      ? `Kayıt ${index}: tek ön ayak işaretiyle en küçük hata ${fmt(trial.ball, 2)} mm iken ortak en iyi değişimle ${fmt(trial.joint, 2)} mm; ${budget} mm sınırının altında.`
      : `Kayıt ${index} başarısız: ortak en iyi değişim hatayı ${fmt(gain, 2)} mm azaltıp ${fmt(trial.joint, 2)} mm’ye indiriyor, ama ${budget} mm sınırı aşılıyor. Sonuç kabul sayılmaz.`;
  }
  select.onchange = () => show(Number(select.value));

  const link = (href, label) => el('a', {href, target: '_blank', rel: 'noopener'}, label);
  body.replaceChildren(
    el('p', {}, 'Ölçülmüş insan yürüyüşünde tek bir ayak işareti basış boyunca yerinde durmaz: ayak topuktan ön ayağa yuvarlanır. Bu ayrı çözüm, kuvvet platformunun yüklü saydığı örneklerin ',
      el('b', {}, 'hiçbirini atmadan'), ', her ayakta işareti bir kez topuktan ön ayağa değiştirir ve değişim karesini kendisi seçer. Sayılar, yayımlanan bant hızında o adım döngüsü için erişilebilen en küçük ileri hatadır; kök sınırları 30 mm ve 0,30 m/s, istenen tolerans 5 mm.'),
    el('div', {className: 'actions rollPick'}, select,
      quick(chosen, `Seçilen kayıt · ${chosen}`, 'Varsayılan olarak açılan kayıt. Bütün kayıtlar, kurallar dondurulduktan sonra çıkarılan sınama kümesindendir'),
      quick(Math.min(failed, trialCount - 1), `Başarısız örnek · ${failed}`, '5 mm sınırını aşan kayıtlardan biri')),
    verdict, table, facts, tempoNote,
    el('p', {className: 'eyebrow plotTitle'}, `Ortak en iyi değişim · ${trialCount} kayıt · çizgi ${budget} mm`),
    bars,
    el('p', {}, `${budget} mm’nin altında kalan kayıt sayısı: ortak en iyi değişim ${under('joint')}/${trialCount}, ortadaki sabit değişim ${under('mid')}/${trialCount}, tek ön ayak işareti ${under('ball')}/${trialCount}. Kalan kayıtlar başarısızdır ve öyle gösterilir. Bir sütuna basınca o kayıt açılır.`),
    el('p', {className: 'note'}, 'Burada ne bir beden ne de bir görüntü canlandırılır; yalnız ölçülmüş işaret konumlarından hesaplanan sayılar verilir. Yukarıdaki sentetik yürüyüşle ilgisi yoktur. Veri: Fukuchi, Fukuchi ve Duarte (2018), WBDS v6, ',
      link('../../research/stride-data/README.md', 'CC BY 4.0 · kaynak, dönüşümler ve atıf (EN)'), ' · ', link('../../research/stride-roll/protocol.md', 'Çözümleme protokolü (EN)'), '.'));
  show(current);
  return {show};
}
