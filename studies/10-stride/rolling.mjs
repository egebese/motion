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

  const select = el('select', {id: 'rollIndex', title: 'Record'});
  select.setAttribute('aria-label', 'Record');
  trials.forEach(({index, speed}) => select.add(new Option(`Record ${index} · ${fmt(speed, 2)} m/s${index === chosen ? ' · selected test record' : ''}`, index)));
  const quick = (index, label, title) => el('button', {title, onclick: () => show(index)}, label);
  const bars = el('div', {id: 'rollBars', role: 'group'});
  bars.setAttribute('aria-label', 'Smallest error of the joint best switch, by record');
  // One column per record: joint error against the 5 mm line, at a shared scale.
  const ceiling = Math.max(2 * budget, ...trials.map(trial => trial.joint));
  bars.style.setProperty('--n', trials.length);
  bars.style.setProperty('--line', `${100 * budget / ceiling}%`);
  const columns = trials.map(({index, joint, passed, speed}) => {
    const fill = el('i');
    fill.style.height = `${100 * joint / ceiling}%`;
    fill.dataset.pass = passed;
    const button = el('button', {title: `Record ${index} · ${fmt(speed, 2)} m/s · joint best ${fmt(joint, 2)} mm · ${passed ? 'under 5 mm' : 'over 5 mm'}`, onclick: () => show(index)}, fill);
    button.setAttribute('aria-label', button.title);
    bars.append(button);
    return button;
  });
  const table = el('table', {id: 'rollTable'});
  table.append(el('thead', {}, el('tr', {}, ...['Marker choice', 'Smallest error', '', '5 mm'].map((name, i) => { const th = el('th', {scope: 'col'}, name); if (i === 2) th.setAttribute('aria-hidden', 'true'); return th; }))));
  const rows = table.createTBody(), facts = el('dl', {id: 'rollFacts'}), verdict = el('p', {id: 'rollVerdict', role: 'status'});
  const tempoNote = el('p', {id: 'rollTempo'});

  const methods = [
    ['ball', 'Forefoot marker only', 'Before: one forefoot marker (MT1) for the whole stance'],
    ['mid', 'Switch at mid-stance', 'On each foot the heel-to-forefoot switch is fixed at the exact middle sample of the stance'],
    ['joint', 'Joint best switch', 'The switch frames of the two feet are chosen together; every frame between 20% and 80% of the stance is a candidate'],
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
        el('td', {className: ok ? 'ok' : 'bad'}, ok ? 'pass' : 'fail'));
      if (key === 'joint') row.className = 'strict';
      rows.append(row);
    }
    facts.replaceChildren(
      el('dt', {}, 'Treadmill speed'), el('dd', {}, `${fmt(trial.speed, 2)} m/s`),
      el('dt', {}, 'Stride cycle'), el('dd', {}, `${trial.frames} samples · 150 Hz · ${fmt(trial.frames / 150, 3)} s`),
      el('dt', {title: 'The 150 Hz sample index, within each foot’s own stance, at which the heel marker hands over to the forefoot marker'}, 'Switch frames · left / right'), el('dd', {}, `${trial.switches[0]} / ${trial.switches[1]}`),
      el('dt', {title: 'Number of points solved and number of candidate switch schedules. The solves need not be distinct schedules'}, 'Solved / candidate schedules'), el('dd', {}, `${trial.solves} / ${trial.possible.toLocaleString('en-US')}`));
    // A second, separate calculation: the same record with the playback rate
    // free within ±5 %. It never changes the 1× verdict above.
    const same = Math.abs(tempo.playback - 1) < 5e-5, rate = `${fmt(tempo.playback, 4)}×`;
    tempoNote.className = tempo.accepted ? '' : 'bad';
    tempoNote.replaceChildren(el('b', {}, 'Separate calculation · tempo free (±5%): '),
      same ? `no change needed; the smallest error is ${fmt(tempo.error, 2)} mm at 1×.`
        : tempo.accepted ? `played at ${rate}, the clip’s smallest error becomes ${fmt(tempo.error, 2)} mm and the ${budget} mm limit is met.`
          : `even at ${rate} the smallest error is ${fmt(tempo.error, 2)} mm; the ${budget} mm limit is exceeded.`,
      trial.passed || same ? '' : ' The 1× result above does not change: this record fails at the published tempo.');
    const gain = trial.ball - trial.joint;
    verdict.className = trial.passed ? '' : 'bad';
    verdict.textContent = trial.passed
      ? `Record ${index}: the smallest error is ${fmt(trial.ball, 2)} mm with a single forefoot marker and ${fmt(trial.joint, 2)} mm with the joint best switch; under the ${budget} mm limit.`
      : `Record ${index} fails: the joint best switch cuts the error by ${fmt(gain, 2)} mm to ${fmt(trial.joint, 2)} mm, but the ${budget} mm limit is exceeded. The result does not count as accepted.`;
  }
  select.onchange = () => show(Number(select.value));

  const link = (href, label) => el('a', {href, target: '_blank', rel: 'noopener'}, label);
  body.replaceChildren(
    el('p', {}, 'In measured human walking no single foot marker stays in place through the stance: the foot rolls from heel to forefoot. This separate solve, ',
      el('b', {}, 'without discarding any'), ' of the samples the force plate counts as loaded, switches the marker once on each foot from heel to forefoot and chooses the switch frame itself. The numbers are the smallest forward error attainable for that stride cycle at the published treadmill speed; the root limits are 30 mm and 0.30 m/s, the requested tolerance 5 mm.'),
    el('div', {className: 'actions rollPick'}, select,
      quick(chosen, `Selected record · ${chosen}`, 'The record opened by default. All records come from the test set extracted after the rules were frozen'),
      quick(Math.min(failed, trialCount - 1), `Failing example · ${failed}`, 'One of the records that exceed the 5 mm limit')),
    verdict, table, facts, tempoNote,
    el('p', {className: 'eyebrow plotTitle'}, `Joint best switch · ${trialCount} records · line at ${budget} mm`),
    bars,
    el('p', {}, `Records that stay under ${budget} mm: joint best switch ${under('joint')}/${trialCount}, fixed mid-stance switch ${under('mid')}/${trialCount}, single forefoot marker ${under('ball')}/${trialCount}. The remaining records fail and are shown as such. Click a column to open that record.`),
    el('p', {className: 'note'}, 'Neither a body nor footage is animated here; only numbers computed from the measured marker positions are given. They are unrelated to the synthetic walk above. Data: Fukuchi, Fukuchi and Duarte (2018), WBDS v6, ',
      link('../../research/stride-data/README.md', 'CC BY 4.0 · source, conversions and attribution'), ' · ', link('../../research/stride-roll/protocol.md', 'Analysis protocol'), '.'));
  show(current);
  return {show};
}
