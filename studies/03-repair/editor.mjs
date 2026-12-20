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
    list.replaceChildren(new Option('Yerel kayıt aç…', ''));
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
    if (!confirm(`“${title}” kaydı bu tarayıcıdan silinsin mi?`)) return;
    if (!remove(title)) throw new Error('Tarayıcıdaki kayıt silinemedi.');
    refresh(); report('Kayıt silindi. Düzenleyicideki metin korundu.');
  });
  function save(fork) {
    const options = draft();
    let title = name.value.trim();
    if (fork) title = forkName(title || 'Program');
    if (!title) throw new Error('Kaydetmek için bir ad girin.');
    if (title !== list.value && saved().some(e => e.name === title) && !confirm(`“${title}” kaydının üzerine yazılsın mı?`)) return;
    if (!store(title, options)) throw new Error('Yerel depolamaya yazılamadı. Programı dosya olarak indirebilirsiniz.');
    load(options, title, 'saved'); refresh(title);
    report(`“${title}” kaydedildi. Sahneye aktarmak için Uygula’yı seçin.`);
  }
  action('save', () => save(false)); action('fork', () => save(true));
  action('apply', () => { apply(draft(), name.value.trim() || 'Adsız'); dialog.close(); });
  action('download', () => download('motion-program.json', format(draft()) + '\n'));
  action('trace', async () => {
    const wire = await exportTrace(draft());
    download('motion-trace.json', JSON.stringify(wire) + '\n');
    // A complete joint track is not a passed motion check: say how many frames
    // failed it, or that none could be scored at all.
    const verdicts = wire.movement?.statuses;
    const failed = verdicts?.filter(status => status !== 'ok' && status !== 'unknown').length;
    const checked = !verdicts ? '' : failed ? ` İvmeli sınamada ${failed} kare başarısız; izdeki movement alanında kare kare yazılı.`
      : verdicts.every(status => status === 'unknown') ? ' İvmeli sınamada sınanabilen kare yok; hareket olarak sınanmadı.' : '';
    report(wire.status !== 'ok' ? 'Onarım reddedildi. İz dosyasında ret nedeni var, kare yok.' : `${wire.frames.length} karelik iz hazır.${checked}`);
  });
  action('share', async () => {
    const url = new URL(location.href);
    url.search = ''; url.hash = toHash(draft(), current().frame);
    try { await navigator.clipboard.writeText(url.href); report('Program ve kare bağlantısı kopyalandı.'); }
    catch {
      const field = document.createElement('input');
      field.type = 'text'; field.readOnly = true; field.value = url.href;
      field.setAttribute('aria-label', 'Program bağlantısı');
      report('Panoya erişilemedi. Bağlantıyı kopyalayın: ');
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
      report(`${doc.source === 'trace' ? 'İzdeki program' : 'Program'} açıldı. Sahneye aktarmak için Uygula’yı seçin.`);
    } catch (err) { error(err.message); }
  };
  return open;
}
