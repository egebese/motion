// The measured corpus, read from the two published sheets: results.json, where
// Motion Ground is given the author's contact labels, and auto-results.json,
// where it finds the contacts itself. This file lays the rows out; it derives
// nothing except counts, sums, ranks and percentiles of the listed rows. The
// headline figure of a row is its sub-frame slide.
import {methods, names, contacts, mm, count, percent, escape, median, quantile, score, TIE} from './format.mjs';

const controls = ['raw', 'root', 'ik'];
const parts = {all: 'All', development: 'Development', holdout: 'Held out'};
const splits = {all: 'All', development: 'Development split', holdout: 'Held-out split'};
// The partition was made for the labelled solver. Two of its held-out rows
// were inspected while the detector was improved, so with automatic contacts
// it is shown as the original split and never as blind evidence.
const inspected = ['hurdle-flight', 'ranger-chase'];
const original = 'Held out in the original split, made for the labelled solver. Rows of this group were inspected while the detector was improved, so it is not blind evidence for automatic contacts.';
const height = metric => metric.denseHeightMm ?? metric.heightMm;
const twin = {short: 'Labelled', name: 'Motion Ground · labelled', plain: 'its own labelled run', how: 'The same solver given the author’s contact labels: the rows of results.json.'};
const blind = {short: 'Automatic', name: 'Motion Ground · automatic', plain: 'Motion Ground with automatic contacts', how: 'Finds the plants itself from joint positions, then runs the same solve. It is not given the author’s labels.'};

/**
 * @param published `{labelled, auto}`: promises of the two sheets
 * @param automatic which of the two to show first, if it could be read
 */
export async function showCorpus(root, published, moves, pick, automatic) {
  const books = {};
  for (const key of ['labelled', 'auto']) books[key] = await published[key].catch(error => error);
  const rowsOf = (key, travel) => books[key] instanceof Error ? [] : books[key][travel === 'authored' ? 'rows' : 'stress'] ?? [];
  const has = key => rowsOf(key, 'authored').length + rowsOf(key, 'stress').length > 0;
  if (!has('labelled') && !has('auto')) {
    const error = books.labelled instanceof Error ? books.labelled : books.auto;
    root.innerHTML = `<p class="pending">Results could not be read${error instanceof Error ? `: ${escape(error.message)}` : '.'}</p>`;
    return null;
  }
  const view = {contacts: has('auto') && (automatic || !has('labelled')) ? 'auto' : 'labelled', travel: 'authored', part: 'all'};
  let current = null, factor = 1.12;
  const title = id => moves.get(id)?.title ?? id;
  const kind = r => [moves.get(r.id)?.genre ?? r.genre, moves.get(r.id)?.family ?? r.family].filter(Boolean).join(' · ');
  const held = r => r.split === 'holdout' ? ` <abbr title="${view.contacts === 'auto' ? original : 'Held out: never used while tuning the solver'}">H</abbr>` : '';
  const open = (r, method, text) => pick && moves.has(r.id) ? `<button type="button" data-id="${escape(r.id)}" data-method="${method}">${text}</button>` : text;

  function render() {
    const data = books[view.contacts], blindly = view.contacts === 'auto';
    const sets = {authored: rowsOf(view.contacts, 'authored'), stress: rowsOf(view.contacts, 'stress')};
    factor = data.stressFactor ?? 1.12;
    const extra = `+${Math.round((factor - 1) * 100)}%`, travelName = {authored: 'Authored travel', stress: `${extra} world travel`};
    const all = sets[view.travel], list = view.part === 'all' ? all : all.filter(r => r.split === view.part), n = list.length;
    const sizes = {all: all.length, development: all.filter(r => r.split === 'development').length, holdout: all.filter(r => r.split === 'holdout').length};
    const choose = `<div class="filters">
        <div class="seg" role="group" aria-label="Where Motion Ground gets its contacts">${Object.entries(contacts).map(([key, c]) => `<button type="button" data-contacts="${key}" aria-pressed="${key === view.contacts}" title="${escape(c.how)}"${has(key) ? '' : ' disabled'}>${c.name}<small>contacts</small></button>`).join('')}</div>
        <div class="seg" role="group" aria-label="World travel of the rows">${Object.entries(travelName).map(([key, name]) => `<button type="button" data-travel="${key}" aria-pressed="${key === view.travel}"${sets[key].length ? '' : ' disabled'}>${name}</button>`).join('')}</div>
        <div class="seg" role="group" aria-label="${blindly ? 'Original partition, made for the labelled solver' : 'Partition'}">${Object.entries(parts).map(([key, name]) => `<button type="button" data-part="${key}" aria-pressed="${key === view.part}"${blindly && key !== 'all' ? ` title="${key === 'holdout' ? original : 'Development rows of the original split, made for the labelled solver.'}"` : ''}${sizes[key] ? '' : ' disabled'}>${blindly ? splits[key] : name}<small>${sizes[key]}</small></button>`).join('')}</div>
      </div>`;
    if (!n) {
      root.innerHTML = `${choose}<p class="pending">No rows are published for ${travelName[view.travel].toLowerCase()} with ${contacts[view.contacts].plain}.</p>`;
      return;
    }

    // With automatic contacts, the labelled run of the same movement is one
    // more column to read against, joined by the public id.
    const labelled = blindly ? new Map(rowsOf('labelled', view.travel).map(r => [r.id, r.ground])) : null;
    const joined = blindly && list.every(r => labelled.has(r.id));
    const cols = joined ? [...controls, 'labelled', 'ground'] : methods;
    const at = (r, key) => key === 'labelled' ? labelled.get(r.id) : r[key];
    const label = key => key === 'labelled' ? twin : key === 'ground' ? (blindly ? blind : names.ground)
      : blindly && key !== 'raw' ? {...names[key], how: `${names[key].how} It is given the author’s contact labels.`} : names[key];
    const subject = blindly ? 'Motion Ground with automatic contacts' : 'Motion Ground';

    function summary(rows, key) {
      const values = rows.map(r => score(at(r, key)));
      let worst = rows[0];
      for (const r of rows) if (score(at(r, key)) > score(at(worst, key))) worst = r;
      const delta = rows.map(r => score(at(r, key)) - score(r.ground));
      return {
        median: median(values), high: quantile(values, .95), worst, within: values.filter(v => v <= 1).length,
        height: Math.max(...rows.map(r => height(at(r, key)))), clamped: rows.reduce((sum, r) => sum + at(r, key).clamped, 0),
        better: delta.filter(d => d > TIE).length, ties: delta.filter(d => Math.abs(d) <= TIE).length, worse: delta.filter(d => d < -TIE).length,
      };
    }
    // Summed limb-sample counts of the detector; the two shares divide the sums.
    function tally(rows) {
      const sum = {movements: 0, tp: 0, fp: 0, fn: 0, exact: 0};
      for (const {detection: d} of rows) {
        if (!d) continue;
        sum.movements++;
        sum.tp += d.tp;
        sum.fp += d.fp;
        sum.fn += d.fn;
        if (!d.fp && !d.fn) sum.exact++;
      }
      return {...sum, recall: sum.tp / (sum.tp + sum.fn), precision: sum.tp / (sum.tp + sum.fp)};
    }

    function ranked(rows, key, limit) {
      return [...rows].sort((a, b) => score(b[key]) - score(a[key])).slice(0, limit).map((r, i) => `<tr>
        <td class="rank">${i + 1}</td><th scope="row">${open(r, 'raw', escape(title(r.id)))}${held(r)}<small>${escape(kind(r))}</small></th>
        ${cols.map(m => `<td class="${score(at(r, m)) <= 1 ? 'ok' : 'bad'}">${mm(score(at(r, m)))}</td>`).join('')}
        <td>${mm(height(r.ground))}</td><td>${count(r.ground.clamped)}</td></tr>`).join('');
    }
    const table = (heading, note, head, body) => `<div class="board"><h3>${heading}</h3><p>${note}</p><div class="scroll"><table class="rankTable">
      <thead><tr><th scope="col"></th><th scope="col">Movement</th>${head}</tr></thead>
      <tbody>${body}</tbody></table></div></div>`;
    const board = (heading, note, body) => table(heading, note, `${cols.map(m => `<th scope="col">${label(m).short}</th>`).join('')}<th scope="col" title="Largest vertical distance of a planted point from the ground, ${subject}">Height</th><th scope="col" title="Chain-frames where ${subject} reached a correction limit">Clamped</th>`, body);

    const stats = Object.fromEntries(cols.map(key => [key, summary(list, key)])), g = stats.ground;
    const tile = ([figure, name, note]) => `<li><b>${figure}</b><p><strong>${name}</strong>${note}</p></li>`;
    const tiles = [
      [n, `movements measured${data.total && data.total !== all.length ? ` of ${data.total}` : ''}`, `One row each at ${travelName[view.travel].toLowerCase()}. ${sizes.development} development, ${sizes.holdout} held out${blindly ? ' in the original split' : ''}.`],
      [stats.raw.within, 'already planted when raw', `Their worst plant moves 1 mm or less before any correction. The other ${n - stats.raw.within} slide.`],
      [`${mm(score(stats.raw.worst.raw))}<span> mm</span>`, 'largest raw slide', escape(title(stats.raw.worst.id))],
      [`${mm(score(g.worst.ground))}<span> mm</span>`, blindly ? 'largest slide left with automatic contacts' : 'largest slide left by Motion Ground', escape(title(g.worst.id))],
    ].map(tile).join('');

    // What the detector marked, against the author's labels it never reads.
    let found = '', hardest = '';
    const seen = blindly ? tally(list) : null;
    if (seen?.movements) {
      const versus = joined ? stats.labelled : null, some = seen.movements === n ? '' : ` Counted on the ${seen.movements} rows that carry a detection report.`;
      found = `<ul class="served found">${[
        [percent(seen.recall), 'recall, pooled', `${count(seen.tp)} of the ${count(seen.tp + seen.fn)} limb-samples the author marked as planted were also marked by the detector. ${count(seen.fn)} were missed.${some}`],
        [percent(seen.precision), 'precision, pooled', `${count(seen.tp)} of the ${count(seen.tp + seen.fp)} limb-samples the detector marked were marked by the author too. ${count(seen.fp)} were extra.`],
        [seen.exact, 'matched sample for sample', `Movements with no missed and no extra limb-sample. The other ${seen.movements - seen.exact} differ from the labels somewhere.`],
        versus
          ? [versus.worse, 'end above their labelled run', `Movements whose worst authored plant slides more than ${TIE} mm farther than with the labels. ${versus.ties} are within ${TIE} mm of it, ${versus.better} are lower.`]
          : [n - g.within, 'still above 1 mm', 'Movements whose worst authored plant moves more than 1 mm after the automatic repair.'],
      ].map(tile).join('')}</ul>`;
      const apart = ({detection: d}) => (d.fn + d.fp) / (d.tp + d.fn + d.fp);
      const weak = list.filter(r => r.detection && (r.detection.fn || r.detection.fp)).sort((a, b) => apart(b) - apart(a)).slice(0, 8);
      hardest = table('Where detector and labels disagree most', weak.length ? 'Ranked by the share of limb-samples that only one of the two marked as planted. A limb-sample is one limb at one stored sample. Slide is the worst authored plant after the automatic repair, in millimetres.' : 'Every listed movement was matched sample for sample; there is nothing to rank.',
        '<th scope="col" title="Share of the authored limb-samples the detector also marked">Recall</th><th scope="col" title="Share of the detected limb-samples the author marked too">Precision</th><th scope="col" title="Authored limb-samples the detector did not mark">Missed</th><th scope="col" title="Limb-samples the detector marked and the author did not">Extra</th><th scope="col" title="Separate plants the detector reported">Spans</th><th scope="col" title="Worst authored-plant slide with automatic contacts, sub-frames included">Slide</th>',
        weak.map((r, i) => `<tr><td class="rank">${i + 1}</td><th scope="row">${open(r, 'raw', escape(title(r.id)))}${held(r)}<small>${escape(kind(r))}</small></th>
          <td>${percent(r.detection.recall)}</td><td>${percent(r.detection.precision)}</td><td>${count(r.detection.fn)}</td><td>${count(r.detection.fp)}</td><td>${count(r.detection.spans)}</td>
          <td class="${score(r.ground) <= 1 ? 'ok' : 'bad'}">${mm(score(r.ground))}</td></tr>`).join(''));
    }

    const ledger = cols.map(key => {
      const s = stats[key], versus = key === 'ground' ? '<span>—</span>'
        : `<span class="vs"><b>${s.better}</b> lower · <b>${s.ties}</b> tie · <b>${s.worse}</b> higher</span>`;
      return `<tr class="${key}"><th scope="row">${label(key).name}<small>${escape(label(key).how)}</small></th>
        <td>${mm(s.median)}<span> mm</span></td><td>${mm(s.high)}<span> mm</span></td>
        <td>${open(s.worst, key, `${mm(score(at(s.worst, key)))}<span> mm</span>`)}<small>${escape(title(s.worst.id))}</small></td>
        <td class="passes"><b>${s.within}</b><span> / ${n}</span><i style="--f:${s.within / n}"></i></td>
        <td>${versus}</td><td>${mm(s.height)}<span> mm</span></td><td>${count(s.clamped)}</td></tr>`;
    }).join('');

    // What the comparisons say, in words, ties included.
    const line = key => {
      const s = stats[key];
      if (s.ties === n) return `<b>${label(key).name} and ${subject} tie on all ${n}.</b>`;
      return `Against <b>${label(key).plain}</b>, ${subject} is lower on ${s.better}, ties on ${s.ties} and is higher on ${s.worse}.`;
    };
    const tail = blindly
      ? ' Root only and IK only are given the author’s contact labels and the automatic run is not, so those two lines compare unequal information.'
      : stats.ik.ties === n ? ' In this set, limb rotation alone already holds every marked plant; the shared body shift adds no measurable reduction.' : '';
    const duel = `${cols.filter(key => key !== 'ground').map(line).join(' ')} A tie is a difference of ${TIE} mm or less in the sub-frame slide.${tail}`;

    const order = [...list].sort((a, b) => score(a.raw) - score(b.raw));
    const lines = cols.map(key => `<div class="line"><span>${label(key).short}</span>${order.map(r => {
      const v = score(at(r, key)), heat = Math.min(1, Math.max(.24, .24 + .76 * Math.log(Math.max(v, 1)) / Math.log(100)));
      return `<i data-id="${escape(r.id)}" data-method="${key}" class="${v <= 1 ? 'ok' : 'no'}" style="--a:${heat.toFixed(2)}" title="${escape(title(r.id))} · ${label(key).name}: ${mm(v)} mm"></i>`;
    }).join('')}</div>`).join('');
    const marks = `<div class="line held" aria-hidden="true"><span>Held out</span>${order.map(r => `<i class="${r.split === 'holdout' ? 'h' : ''}"></i>`).join('')}</div>`;

    const out = all.filter(r => r.split === 'holdout'), outStats = out.length ? {raw: summary(out, 'raw'), ground: summary(out, 'ground')} : null, outSeen = blindly ? tally(out) : null;
    const origin = blindly
      ? `<b>For automatic contacts this group is the original split only, not blind evidence.</b> ${out.length} of the ${all.length} movements were set aside by a fixed hash of their public id when the limits of the labelled solver were tuned. Two automatic failures among them, ${inspected.map(id => escape(title(id))).join(' and ')}, were then inspected to improve the detector. The labels are still withheld from it at solve time, but the group is no longer an untouched holdout.`
      : `${out.length} of the ${all.length} movements were set aside by a fixed hash of their public id, as a control the solver’s limits were not tuned on.`;
    const holdout = outStats ? `<p>${origin} At ${travelName[view.travel].toLowerCase()} their median worst-plant slide is <b>${mm(outStats.raw.median)} mm raw</b> and <b>${mm(outStats.ground.median)} mm with ${subject}</b>; the largest is ${mm(score(outStats.raw.worst.raw))} mm raw (${escape(title(outStats.raw.worst.id))}) and ${mm(score(outStats.ground.worst.ground))} mm corrected (${escape(title(outStats.ground.worst.id))}). ${outStats.raw.within} of the ${out.length} are already within 1 mm when raw.${outSeen?.movements ? ` On these rows the detector reaches ${percent(outSeen.recall)} recall and ${percent(outSeen.precision)} precision, pooled over limb-samples.` : ''}</p>
      <ul class="chips">${[...out].sort((a, b) => score(b.raw) - score(a.raw)).map(r => `<li>${open(r, 'raw', `${escape(title(r.id))}<small>${mm(score(r.raw))} → ${mm(score(r.ground))}</small>`)}</li>`).join('')}</ul>`
      : '<p>No held-out rows are published.</p>';

    root.innerHTML = `${choose}
      <ul class="served">${tiles}</ul>${found}
      <div class="ledger"><table>
        <thead><tr><th scope="col">Method</th><th scope="col" title="Median over the listed movements of the worst plant slide, sub-frames included">Median slide</th><th scope="col">95th percentile</th><th scope="col">Worst</th>
          <th scope="col" title="Movements whose worst plant moves 1 mm or less">Within 1 mm</th><th scope="col" title="Movements where ${subject} slides less, the same within ${TIE} mm, or more than this method">${blindly ? 'Automatic' : 'Motion Ground'} against it</th>
          <th scope="col" title="Largest vertical distance of a planted point from the ground">Worst height</th><th scope="col" title="Chain-frames where a correction limit was reached, summed over the listed movements">Clamped</th></tr></thead>
        <tbody>${ledger}</tbody></table></div>
      <p class="duel">${duel}</p>
      <div class="mapHead"><h3>Every movement, ${cols.length === 4 ? 'four' : 'five'} methods</h3><p class="mapKey"><span><i class="ok"></i>1 mm or less</span><span><i class="no" style="--a:.3"></i><i class="no" style="--a:.65"></i><i class="no" style="--a:1"></i>more, darker towards 100 mm</span><span><i class="now"></i>On the stage</span></p></div>
      <div class="scroll"><div class="map${pick ? ' linked' : ''}" style="--n:${n}">${lines}${marks}
        <p class="axis"><span>least raw slide</span><span>${n} movements, ordered by raw slide</span><span>most raw slide</span></p></div></div>
      <div class="boards" id="worst">
        ${board(blindly ? 'Largest slide left with automatic contacts' : 'Largest slide left by Motion Ground', 'The hardest rows for the solver, worst first. Millimetres, sub-frames included.', ranked(list, 'ground', 8))}
        ${hardest || board('Largest raw slide', 'Where there was most to correct. Open one to watch it side by side.', ranked(list, 'raw', 8))}
      </div>
      <div class="heldOut" id="holdout"><h3>${blindly ? 'Original held-out split' : 'Held-out sample'}</h3>${holdout}</div>
      <p class="fine">Slide is the largest horizontal distance between any two positions of one marked contact point while it is planted, taken over the worst plant of the movement and measured on the posed skeleton, not on the solver’s targets. The headline figures also include the poses between stored samples${data.density && data.subdivisions ? `: movements are stored at ${60 * data.density} Hz and measured at ${60 * data.density * data.subdivisions} Hz` : ''}. ${extra} world travel moves the gameplay pivot ${extra.slice(1)} farther over the same source poses, for every method alike. Each movement is one row.${blindly ? ' With automatic contacts every slide is still measured on the author’s plants, including those the detector missed; its own spans are never the yardstick. Recall and precision count limb-samples, one limb at one stored sample, against the author’s label for it; the pooled figures divide summed counts and are not averages of per-movement percentages.' : ''}</p>`;
    paint();
  }

  function paint() {
    for (const cell of root.querySelectorAll('.map i.now')) cell.classList.remove('now');
    if (!current || current.travel !== view.travel || current.contacts !== view.contacts) return;
    for (const cell of root.querySelectorAll('.map i[data-id]')) if (cell.dataset.id === current.id) cell.classList.add('now');
  }

  root.addEventListener('click', event => {
    const choice = event.target.closest('button[data-contacts], button[data-travel], button[data-part]');
    if (choice && !choice.disabled) {
      const key = ['contacts', 'travel', 'part'].find(name => choice.dataset[name]);
      view[key] = choice.dataset[key];
      render();
      root.querySelector(`button[data-${key}][aria-pressed=true]`)?.focus();
      return;
    }
    const target = event.target.closest('[data-id][data-method]');
    if (!target || !pick || !moves.has(target.dataset.id)) return;
    // A cell of the labelled column opens the labelled run; every other cell opens the sheet that is showing.
    pick({id: target.dataset.id, method: target.dataset.method, travel: view.travel === 'stress' ? factor : 1, auto: view.contacts === 'auto' && target.dataset.method !== 'labelled'});
  });
  render();

  return {
    /** Follows the stage: the sheet shows the contacts and the travel that are playing and rings the movement. */
    mark({id, travel, auto}) {
      current = {id, travel: travel === 1 ? 'authored' : 'stress', contacts: auto ? 'auto' : 'labelled'};
      const before = `${view.contacts}|${view.travel}`;
      if (has(current.contacts)) view.contacts = current.contacts;
      if (rowsOf(view.contacts, current.travel).length) view.travel = current.travel;
      if (before !== `${view.contacts}|${view.travel}`) render();
      else paint();
    },
  };
}
