// Makes the staged Motion Ground kit stand on its own before it is zipped.
// The kit carries Studies 11 and 12 only, cannot contain its own archive and
// has no site index, so three things are rewritten IN THE STAGED COPY:
//   · the lab's download of the zip becomes the crate and the npm tarball,
//   · Study 11 drops its link to Study 10, which is not in the kit,
//   · the library guide drops the link to the kit's own archive,
//   · both studies' way back leads to a two-entry index written here.
// Safe to run again on an extracted kit: every step checks the end state.
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {join, resolve} from 'node:path';

const escape = text => String(text).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));

/**
 * @param {string} kit absolute path of the staged kit (the folder that will be zipped)
 * @param {string} crate file name of the Rust crate under `exports/`
 * @param {string} tgz file name of the npm tarball under `exports/`
 */
export function localizeKit(kit, crate, tgz) {
  kit = resolve(kit);
  // This file sits in <tree>/workflows; that tree is the live one.
  if (kit === resolve(fileURLToPath(new URL('../', import.meta.url)))) throw new Error('localizeKit rewrites a staged copy, not the tree it runs from');
  for (const name of [crate, tgz]) if (!existsSync(join(kit, 'exports', name))) throw new Error(`Missing in the kit: exports/${name}`);
  const edit = (path, change) => {
    const file = join(kit, path);
    if (!existsSync(file)) throw new Error(`Missing in the kit: ${path}`);
    const before = readFileSync(file, 'utf8'), after = change(before);
    if (after !== before) writeFileSync(file, after);
  };
  const home = html => html.replaceAll('<a class="back" href="../../">', '<a class="back" href="../../index.html">');

  edit('studies/12-ground/index.html', html => {
    const item = (name, note) => `<li data-offline><a href="../../exports/${escape(name)}" download><b>${escape(name)}</b><span>${note}</span></a></li>`;
    const files = indent => [
      item(crate, 'Rust crate: source, tests, examples and the C header'),
      item(tgz, 'npm package: the Wasm build with its JavaScript and Three.js bindings'),
    ].map(line => indent + line + '\n').join('');
    // The zip as published, or the items a previous run put in its place.
    const published = /([ \t]*)<li><a href="\.\.\/\.\.\/exports\/motion-ground\.zip"[^]*?<\/li>\n?/;
    const localized = /([ \t]*)<li data-offline>[^]*?<\/li>\n?(?:[ \t]*<li data-offline>[^]*?<\/li>\n?)*/;
    html = home(html).replace('Experiment index</a>', 'Kit index</a>');
    html = html.replace(published.test(html) ? published : localized, (_, indent) => files(indent));
    for (const name of [crate, tgz]) if (!html.includes(`href="../../exports/${escape(name)}"`)) throw new Error(`The lab's download list has no place for ${name}`);
    if (html.includes('motion-ground.zip')) throw new Error('The lab still links motion-ground.zip');
    return html;
  });

  edit('studies/11-escort/index.html', html => {
    html = home(html).replace(/[ \t]*<li><a href="\.\.\/10-stride\/"[^]*?<\/li>\n?/, '');
    if (html.includes('../10-stride/')) throw new Error('Study 11 still links Study 10');
    return html;
  });
  edit('ground/README.md', text => text.replaceAll('[Download the source kit](../exports/motion-ground.zip) · ', ''));
  for (const path of ['studies/12-ground/index.html', 'studies/11-escort/index.html']) {
    if (!readFileSync(join(kit, path), 'utf8').includes('href="../../index.html"')) throw new Error(`${path} has no way back to the kit index`);
  }

  writeFileSync(join(kit, 'index.html'), index(kit, crate, tgz));
}

// The kit's own front page: the lab's ink-on-paper look with its styles
// inline, so it needs nothing outside this one file. Only files that are
// really in the kit are listed.
function index(kit, crate, tgz) {
  const files = [
    ['ground/README.md', 'README.md', 'What the library is and how to call it'],
    ['ground/RESULTS.md', 'RESULTS.md', 'Results and limitations, written up'],
    ['ground/FIELD.md', 'FIELD.md', 'Three imported characters, scoring protocol and asset licenses'],
    ['research/ground-force/README.md', 'Force plates', 'Six unseen walkers, full-stance measurements and limitations'],
    ['ground/ABI.md', 'ABI.md', 'The C and Wasm interface, field by field'],
    [`exports/${crate}`, crate, 'Rust crate: source, tests, examples and the C header', true],
    [`exports/${tgz}`, tgz, 'npm package: the Wasm build with its JavaScript and Three.js bindings', true],
    ['exports/ground/caution.glb', 'caution.glb', 'Caution, raw and solved, on the skinned model', true],
    ['exports/ground/gauge-ground-v1.blend', 'gauge-ground-v1.blend', 'Raw and solved takes as editable Blender actions', true],
    ['characters/gauge/gauge.blend', 'gauge.blend', 'The mannequin as an editable Blender file', true],
    ['studies/12-ground/results.json', 'results.json', 'Every measured row with hand-labelled contacts, authored and +12% travel'],
    ['studies/12-ground/auto-results.json', 'auto-results.json', 'The same rows with automatic contacts, and the detector’s counts per movement'],
    ['LICENSE', 'LICENSE', 'MIT'],
  ].filter(([path]) => existsSync(join(kit, path)))
    .map(([path, name, note, download]) => `        <li><a href="./${escape(path)}"${download ? ' download' : ''}><b>${escape(name)}</b><span>${note}</span></a></li>`).join('\n');
  const shot = existsSync(join(kit, 'studies/12-ground/gauge-walk.jpg')) ? '<img src="./studies/12-ground/gauge-walk.jpg" alt="" width="518" height="680">' : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Motion Ground · Offline kit</title>
  <meta name="description" content="The foot-plant lab, a page that repairs a clip of your own GLB, the study the lab continues, and the Motion Ground library, served from this folder.">
  <style>
    :root { color-scheme: light; --paper: #f2f1ed; --card: #fbfaf7; --ink: #14171a; --soft: #4b5156; --mute: #62686c; --line: #dbd9d2; --ochre: #e7a421; --umber: #8f5d00;
      --din: "DIN Alternate", Bahnschrift, "Roboto Condensed", "Helvetica Neue", Arial, sans-serif;
      font: 15px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; color: var(--ink); background: var(--paper); -webkit-font-smoothing: antialiased; font-variant-numeric: tabular-nums }
    * { box-sizing: border-box }
    body, h1, h2, p, ul { margin: 0 }
    ul { padding: 0; list-style: none }
    a { color: inherit; text-underline-offset: 3px; text-decoration-thickness: 1px }
    :focus-visible { outline: 2px solid #0a5fd0; outline-offset: 2px }
    .eyebrow { font: 700 11px/1.2 var(--din); letter-spacing: .13em; text-transform: uppercase; color: var(--mute) }
    .mast { display: flex; align-items: center; height: 44px; padding: 0 20px; font-size: 13px; font-weight: 600 }
    .mast b { margin-right: 8px; font: 700 13px var(--din); letter-spacing: .06em; color: var(--umber) }
    main { max-width: 1040px; margin: 0 auto; padding: clamp(20px, 5vh, 56px) 20px 80px }
    h1 { font-size: clamp(28px, 4vw, 42px); line-height: 1.05; letter-spacing: -.035em; font-weight: 640; text-wrap: balance }
    h1 span { color: var(--umber) }
    .lead { max-width: 68ch; margin-top: 12px; color: var(--soft); text-wrap: pretty }
    .lead code { padding: 1px 5px; border-radius: 5px; font-size: 13px; background: rgb(20 23 26 / .07) }
    .entries { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 14px; margin-top: 30px }
    .entry { display: grid; align-content: start; gap: 8px; min-width: 0; padding: 20px; border-radius: 16px; background: var(--card); box-shadow: 0 0 0 1px rgb(0 0 0 / .06), 0 1px 2px rgb(0 0 0 / .05) }
    .entry.lab { grid-template-columns: 150px minmax(0, 1fr); column-gap: 20px; color: #f2f1ed; background: #15181a; box-shadow: none }
    .entry.lab > img { grid-row: 1 / 8; width: 150px; height: 100%; min-height: 190px; border-radius: 10px; object-fit: cover; background: #606060 }
    .entry.lab > :not(img) { grid-column: 2 }
    .entry.lab .eyebrow { color: var(--ochre) }
    .entry.lab p { color: #c5c9c6 }
    .entry.lab p.fact { color: #f2f1ed }
    .entry h2 { font-size: 25px; line-height: 1.1; letter-spacing: -.03em; font-weight: 650 }
    .entry h2 a { text-decoration: none }
    .entry h2 small { margin-left: 8px; padding: 2px 7px; border-radius: 9px; font-size: 11px; font-weight: 500; letter-spacing: 0; vertical-align: 4px; color: var(--mute); box-shadow: inset 0 0 0 1px var(--line) }
    .entry p { font-size: 14px; line-height: 1.5; color: var(--soft); text-wrap: pretty }
    .open { justify-self: start; margin-top: 4px; padding: 8px 14px; border-radius: 9px; font-size: 14.5px; font-weight: 650; text-decoration: none; color: var(--card); background: var(--ink) }
    .entry.lab .open { color: #15181a; background: var(--ochre) }
    .more { display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 13.5px }
    .more span { opacity: .6 }
    @media (hover: hover) { .entry h2 a:hover { text-decoration: underline } .entry.lab .open:hover { background: #f2b53a } .shelf a:hover b { text-decoration: underline } }
    .files { margin-top: 44px }
    .shelf { display: grid; grid-template-columns: repeat(auto-fill, minmax(250px, 1fr)); gap: 0 36px; margin-top: 12px }
    .shelf a { display: grid; gap: 1px; padding: 12px 0; border-top: 1px solid var(--line); text-decoration: none }
    .shelf b { font: 700 15px var(--din); letter-spacing: .02em; overflow-wrap: anywhere }
    .shelf span { font-size: 13px; color: var(--mute) }
    @media (max-width: 760px) { .entries { grid-template-columns: 1fr } }
    @media (max-width: 460px) { .entry.lab { grid-template-columns: 1fr } .entry.lab > img { display: none } .entry.lab > :not(img) { grid-column: 1 } }
  </style>
</head>
<body>
  <header class="mast"><p><b>Motion Ground</b>Offline kit</p></header>
  <main>
    <h1>The foot-plant lab, <span>served from this folder.</span></h1>
    <p class="lead">This kit holds two studies and the library behind them. After <code>npm install --ignore-scripts</code> and <code>npm start</code>, both run from here. The other studies of the Motion series and the kit’s own archive are not part of it.</p>
    <div class="entries">
      <section class="entry lab" aria-labelledby="labTitle">
        ${shot}
        <span class="eyebrow">Study 12 · Interactive lab</span>
        <h2 id="labTitle"><a href="./studies/12-ground/">Ground lab</a></h2>
        <p>Two copies of one mannequin play the same game movement on one clock: the raw clip or a simple control on the left, Motion Ground on the right. It finds the planted feet and hands itself or takes the author’s hand-made labels; pins and trails show how far each of the author’s plants really moves either way.</p>
        <p class="fact" id="measured" hidden></p>
        <p class="fact" id="detected" hidden></p>
        <a class="open" href="./studies/12-ground/">Open the lab <span aria-hidden="true">→</span></a>
        <p class="more"><span>Go straight to</span><a href="./studies/12-ground/?move=caution&amp;auto=1">Caution walk, contacts found automatically</a><a href="./studies/12-ground/?move=caution&amp;auto=0">The same walk with hand-made labels</a><a href="./studies/12-ground/?move=patrol&amp;travel=stress&amp;vs=ik&amp;auto=0">Patrol at +12% travel, against IK only</a></p>
        <p class="more"><span>External rigs</span><a href="./studies/12-ground/field.html">Compare Knight, Cesium Man and Astronaut</a></p>
        <p class="more"><span>Your own character</span><a href="./studies/12-ground/try.html">Repair a clip of a GLB on this computer</a><a href="./studies/12-ground/try.html?example=caution">Run the built-in example</a></p>
      </section>
      <section class="entry" aria-labelledby="escortTitle">
        <span class="eyebrow">Study 11 · Where it started</span>
        <h2 id="escortTitle"><a href="./studies/11-escort/">Escort test</a><small>Archived · Turkish</small></h2>
        <p>A guard escorts a powered cart whose speed the game decides. Joint angles could not change there: one tempo, a bounded body shift and a 10 mm limit. The lab continues from its Caution take.</p>
        <a class="open" href="./studies/11-escort/">Open Study 11 <span aria-hidden="true">→</span></a>
      </section>
    </div>
    <section class="files" aria-labelledby="filesTitle">
      <h2 class="eyebrow" id="filesTitle">In this kit</h2>
      <ul class="shelf">
${files}
      </ul>
    </section>
  </main>
  <script type="module">
    // The figures are read from the rows in this kit, never retyped: one
    // sheet where Motion Ground is given the author's hand-made contact
    // labels, one where it finds the contacts itself.
    const slide = m => m.denseMm ?? m.slipMm;
    const mm = v => v < .005 ? '<0.01' : v < 9.995 ? v.toFixed(2) : v < 99.95 ? v.toFixed(1) : v.toFixed(0);
    const share = v => v >= 1 ? '100%' : \`\${Math.min(99.9, Math.round(v * 1000) / 10).toFixed(1)}%\`;
    const read = async name => {
      const response = await fetch(\`./studies/12-ground/\${name}\`);
      if (!response.ok) throw new Error(String(response.status));
      return (await response.json()).rows;
    };
    try {
      const rows = await read('results.json');
      const raw = Math.max(...rows.map(r => slide(r.raw))), left = Math.max(...rows.map(r => slide(r.ground)));
      const ties = rows.filter(r => Math.abs(slide(r.raw) - slide(r.ground)) <= .1).length, fact = document.getElementById('measured');
      fact.textContent = \`\${rows.length} movements measured. Largest raw slide \${mm(raw)} mm. With hand-labelled contacts, the baseline, the largest slide left by Motion Ground is \${mm(left)} mm; \${ties} were planted already and are reported as ties, not wins.\`;
      fact.hidden = false;
    } catch { /* Without the rows the card makes no claim. */ }
    try {
      const rows = (await read('auto-results.json')).filter(r => r.detection);
      if (!rows.length) throw new Error('no detection rows');
      let tp = 0, fp = 0, fn = 0;
      for (const {detection: d} of rows) {
        tp += d.tp;
        fp += d.fp;
        fn += d.fn;
      }
      const left = Math.max(...rows.map(r => slide(r.ground))), within = rows.filter(r => slide(r.ground) <= 1).length, fact = document.getElementById('detected');
      fact.textContent = \`With automatic contacts and no labels, on the same \${rows.length} movements: the largest slide left on an authored plant is \${mm(left)} mm and \${within} stay within 1 mm. The detector marked \${share(tp / (tp + fn))} of the author’s planted limb-samples; \${share(tp / (tp + fp))} of its own marks were the author’s too. Measured on the rig and the library it was developed on.\`;
      fact.hidden = false;
    } catch { /* Nor about the automatic run. */ }
  </script>
</body>
</html>
`;
}
