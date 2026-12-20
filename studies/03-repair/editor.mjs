import {validated, examples, parse, format, saved, store, remove, forkName, readFile, download, toHash} from './library.mjs';

const $ = id => document.getElementById(id);
const report = message => { $('storage').textContent = message; };
const error = message => { $('invalid').textContent = message; };
const clear = () => { error(''); report(''); };
const draft = () => validated(parse($('data').value).program);

export function bindEditor({current, apply, exportTrace}) {
  const dialog = $('editor'), list = $('saved'), name = $('programName'), data = $('data');
  let records;
  function refresh(selected = '') {
    records = saved();
    list.replaceChildren(new Option('Open a local save…', ''));
    for (const e of records) list.add(new Option(e.name, e.name));
    list.value = records.some(e => e.name === selected) ? selected : '';
    $('remove').disabled = !list.value;
  }
  function load(program, title, source) {
    data.value = format(program); name.value = title.slice(0, 80);
    data.scrollTop = 0;
    if (source !== 'example') $('examples').value = '';
    if (source !== 'saved') { list.value = ''; $('remove').disabled = true; }
    clear();
  }
  function open(events) {
    const {settings, title} = current();
    load(settings, title, 'current'); refresh(title);
    dialog.showModal();
    if (events) {
      const at = data.value.indexOf('"events"');
      data.focus(); data.setSelectionRange(at, at + 8);
      data.scrollTop = Math.max(0, (data.value.slice(0, at).split('\n').length - 4) * parseFloat(getComputedStyle(data).lineHeight));
    }
  }
  $('closeEditor').onclick = () => dialog.close();
  data.oninput = name.oninput = clear;
  for (const e of examples) $('examples').add(new Option(e.name, e.key));
  $('examples').onchange = e => {
    const example = examples.find(item => item.key === e.target.value);
    if (example) load(validated(example.program), example.name, 'example');
  };
  list.onchange = () => {
    $('remove').disabled = !list.value;
    const record = records.find(e => e.name === list.value);
    if (record) load(record.program, record.name, 'saved');
  };
  function action(id, handler) {
    const button = $(id);
    button.onclick = async () => {
      clear(); button.disabled = true;
      try { await handler(); }
      catch (err) { error(err.message); }
      finally { button.disabled = id === 'remove' && !list.value; }
    };
  }
  action('remove', () => {
    const title = list.value;
    if (!confirm(`Delete the save “${title}” from this browser?`)) return;
    if (!remove(title)) throw new Error('Could not delete the save in this browser.');
    refresh(); report('Save deleted. The text in the editor was kept.');
  });
  function save(fork) {
    const options = draft();
    let title = name.value.trim();
    if (fork) title = forkName(title || 'Program');
    if (!title) throw new Error('Enter a name to save.');
    if (title !== list.value && saved().some(e => e.name === title) && !confirm(`Overwrite the save “${title}”?`)) return;
    if (!store(title, options)) throw new Error('Could not write to local storage. You can download the program as a file.');
    load(options, title, 'saved'); refresh(title);
    report(`Saved “${title}”. Choose Apply to send it to the stage.`);
  }
  action('save', () => save(false)); action('fork', () => save(true));
  action('apply', () => { apply(draft(), name.value.trim() || 'Untitled'); dialog.close(); });
  action('download', () => download('motion-program.json', format(draft()) + '\n'));
  action('trace', async () => {
    const wire = await exportTrace(draft());
    download('motion-trace.json', JSON.stringify(wire) + '\n');
    // A complete joint track is not a passed motion check: say how many frames
    // failed it, or that none could be scored at all.
    const verdicts = wire.movement?.statuses;
    const failed = verdicts?.filter(status => status !== 'ok' && status !== 'unknown').length;
    const checked = !verdicts ? '' : failed ? ` Frames that failed the acceleration test: ${failed}; the movement field of the trace lists them frame by frame.`
      : verdicts.every(status => status === 'unknown') ? ' The acceleration test has no testable frame; it was not tested as motion.' : '';
    report(wire.status !== 'ok' ? 'Repair refused. The trace file holds the reason for refusal and no frames.' : `A ${wire.frames.length}-frame trace is ready.${checked}`);
  });
  action('share', async () => {
    const url = new URL(location.href);
    url.search = ''; url.hash = toHash(draft(), current().frame);
    try { await navigator.clipboard.writeText(url.href); report('Link to the program and frame copied.'); }
    catch {
      const field = document.createElement('input');
      field.type = 'text'; field.readOnly = true; field.value = url.href;
      field.setAttribute('aria-label', 'Program link');
      report('Could not reach the clipboard. Copy the link: ');
      $('storage').append(field); field.focus(); field.select();
    }
  });
  $('import').onclick = () => $('file').click();
  $('file').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = ''; clear();
    try {
      const doc = await readFile(file);
      load(validated(doc.program), doc.file.replace(/\.json$/i, ''), 'file');
      report(`${doc.source === 'trace' ? 'The program in the trace' : 'The program'} was opened. Choose Apply to send it to the stage.`);
    } catch (err) { error(err.message); }
  };
  return open;
}
