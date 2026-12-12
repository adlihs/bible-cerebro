{
// ---------- utilidades ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const status = t => { $('#status').textContent = t || ''; };

const TYPES = {
  cita: {n: 'Citación', c: '#ff4d5a', d: 'El NT introduce una frase del AT con fórmula ("escrito está", "para que se cumpliese").'},
  alusion: {n: 'Alusión verbal', c: '#ff9f43', d: 'El NT repite una frase del AT sin fórmula de cita.'},
  frase_paralela: {n: 'Frase paralela', c: '#4aa3ff', d: 'Misma secuencia de raíces en hebreo o griego.'},
  referencia_cruzada: {n: 'Referencia cruzada', c: '#8a96a3', d: 'Propuesta por lectores; se muestra la evidencia textual que la respalda.'},
};
const NODE = {centro: '#ffffff', AT: '#5b9bd5', NT: '#e05a5a', palabra: '#ffc23d', persona: '#c08cf0', lugar: '#d9a066'};
const GROUPS = [
  ['Ley', ['Gen','Exo','Lev','Num','Deu']],
  ['Historia', ['Jos','Jdg','Rut','1Sa','2Sa','1Ki','2Ki','1Ch','2Ch','Ezr','Neh','Est']],
  ['Poesía y sabiduría', ['Job','Psa','Pro','Ecc','Sng']],
  ['Profetas', ['Isa','Jer','Lam','Ezk','Dan','Hos','Jol','Amo','Oba','Jon','Mic','Nam','Hab','Zep','Hag','Zec','Mal']],
  ['Mateo', ['Mat']], ['Marcos', ['Mrk']], ['Lucas (Lc, Hch)', ['Luk','Act']],
  ['Juan (Jn, 1-3 Jn, Ap)', ['Jhn','1Jn','2Jn','3Jn','Rev']],
  ['Pablo (Ro a Flm)', ['Rom','1Co','2Co','Gal','Eph','Php','Col','1Th','2Th','1Ti','2Ti','Tit','Phm']],
  ['Hebreos', ['Heb']], ['Santiago', ['Jas']], ['Pedro', ['1Pe','2Pe']], ['Judas', ['Jud']],
];
const REL = {padre_madre: 'Padres', hermano: 'Hermanos', conyuge: 'Cónyuges', hijo: 'Hijos'};

// ---------- carga de datos ----------
const cache = {};
async function getJSON(path, label) {
  if (cache[path]) return cache[path];
  cache[path] = (async () => {
    const r = await fetch(path);
    if (!r.ok) throw new Error(path + ': ' + r.status);
    const rd = r.body.getReader(); const parts = []; let got = 0;
    for (;;) {
      const {done, value} = await rd.read(); if (done) break;
      parts.push(value); got += value.length;
      if (label) status(`Cargando ${label}… ${(got / 1e6).toFixed(1)} MB`);
    }
    const buf = new Uint8Array(got); let o = 0; for (const p of parts) { buf.set(p, o); o += p.length; }
    if (label) status('');
    return JSON.parse(new TextDecoder().decode(buf));
  })();
  return cache[path];
}
let BOOKS = [], BK = {}, LEX = null, OCC = null, ENT = null, ENT_BY_VERSE = null;
const verseIdx = {};   // libro -> {id: [id, rv, kjv, words]}
const edgeIdx = {};    // libro -> {id: [[otro,tipo,cert,ev,dir]]}
const bookOf = id => id.split('.')[0];
async function loadBook(code) {
  if (!verseIdx[code]) {
    const vs = await getJSON(`data/b/${code}.json`, BK[code].n);
    const m = {}; for (const v of vs) m[v[0]] = v; verseIdx[code] = m;
  }
  return verseIdx[code];
}
async function loadEdges(code) {
  if (!edgeIdx[code]) edgeIdx[code] = await getJSON(`data/e/${code}.json`, 'conexiones de ' + BK[code].n);
  return edgeIdx[code];
}
async function verse(id) { const b = bookOf(id); return BK[b] ? (await loadBook(b))[id] : null; }
async function edgesOf(id) { const b = bookOf(id); return BK[b] ? ((await loadEdges(b))[id] || []) : []; }
async function lex() { if (!LEX) LEX = await getJSON('data/lex.json', 'léxico'); return LEX; }
async function occ() { if (!OCC) OCC = await getJSON('data/occ.json', 'concordancia'); return OCC; }
async function ents() {
  if (!ENT) {
    ENT = await getJSON('data/ent.json', 'personas y lugares');
    ENT_BY_VERSE = {};
    for (const [k, e] of Object.entries(ENT)) for (const v of e.m) (ENT_BY_VERSE[v] ||= []).push(k);
  }
  return ENT;
}
const refName = id => {
  const [b, rest] = [bookOf(id), id.slice(id.indexOf('.') + 1)];
  const [a, z] = rest.split('-');
  const f = s => s.replace('.', ':');
  return `${BK[b] ? BK[b].n : b} ${f(a)}${z ? '–' + f(z.split('.').slice(-2).join('.')) : ''}`;
};
const firstId = id => id.split('-')[0];
const tr = s => String(s || '').replace(/[./]/g, '');

// ---------- búsqueda de referencias ----------
function parseQuery(s) {
  const t = s.trim();
  if (/^[hg]\s*\d+[a-z]?$/i.test(t)) {
    const m = t.toUpperCase().replace(/\s/g, '').match(/^([HG])(\d+)([A-Z]?)$/);
    return {strong: m[1] + m[2].padStart(4, '0') + m[3]};
  }
  const m = norm(t).match(/^([1-3]?\s*[a-z]+)\.?\s*(\d+)?(?:[\s:.,]+(\d+))?$/);
  if (!m) return null;
  const key = m[1].replace(/\s/g, '');
  const b = BOOKS.find(b => norm(b.c) === key) || BOOKS.find(b => norm(b.n).replace(/\s/g, '').startsWith(key))
    || BOOKS.find(b => norm(b.en).replace(/\s|of john/g, '').replace(/^iii/, '3').replace(/^ii/, '2').replace(/^i(?=[a-z])/, '1').startsWith(key));
  if (!b) return null;
  const ch = Math.min(+m[2] || 1, b.ch.length), v = Math.min(+m[3] || 1, b.ch[ch - 1]);
  return {verse: `${b.c}.${ch}.${v}`};
}

// ---------- grafo ----------
const G = {nodes: [], links: []};
const nodeMap = new Map(), linkSet = new Set();
let minCert = 0.3;
const hidden = new Set();
const graphEl = $('#graph');
let FG = null;
try {
  FG = ForceGraph3D()(graphEl)
    .backgroundColor('#0f1217')
    .nodeLabel(n => `<div style="font:13px Inter,sans-serif;background:#0f1217ee;color:#e9ecf1;padding:6px 8px;border-radius:6px;max-width:320px">${esc(n.label)}${n.sub ? '<br><span style="color:#9aa3b2">' + esc(n.sub) + '</span>' : ''}</div>`)
    .nodeColor(n => n.color).nodeVal(n => n.size).nodeOpacity(0.92).nodeResolution(12)
    .linkColor(l => l.color).linkWidth(l => l.w).linkOpacity(0.55)
    .linkDirectionalParticles(l => l.kind === 'cita' ? 2 : 0).linkDirectionalParticleWidth(2)
    .cooldownTicks(150).warmupTicks(10)
    .onNodeClick(n => select(n, true));
  const fit = () => FG.width(graphEl.clientWidth).height(graphEl.clientHeight);
  const ro = new ResizeObserver(fit); ro.observe(graphEl);
} catch (err) {
  FG = null; graphEl.innerHTML = '';
  $('#hint').textContent = 'Este navegador no permite gráficos 3D (WebGL), así que la red no se puede dibujar. Las fichas funcionan igual.';
  console.warn('Sin WebGL:', err.message);
}

function addNode(id, o) {
  if (nodeMap.has(id)) return nodeMap.get(id);
  const n = Object.assign({id}, o); nodeMap.set(id, n); G.nodes.push(n); return n;
}
function addLink(a, b, kind, color, w) {
  const k = a < b ? a + '|' + b + '|' + kind : b + '|' + a + '|' + kind;
  if (linkSet.has(k) || a === b) return; linkSet.add(k);
  G.links.push({source: a, target: b, kind, color, w});
}
function refresh() { if (FG) FG.graphData({nodes: G.nodes, links: G.links}); }
function clearGraph() { G.nodes = []; G.links = []; nodeMap.clear(); linkSet.clear(); }

function cachedVerse(id) { const m = verseIdx[bookOf(id)]; return m ? m[id] : null; }
function verseNode(id, center) {
  const v = cachedVerse(id);
  const t = BK[bookOf(id)]?.t || 'AT';
  return addNode(id, {type: 'verso', label: refName(id), sub: v ? (v[1] || '').slice(0, 140) : '',
    color: center ? NODE.centro : NODE[t], size: center ? 14 : 4});
}
async function expandVerse(id, limit = 28) {
  const es = (await edgesOf(id)).filter(e => !hidden.has(e[1]) && e[2] >= minCert);
  for (const e of es.slice(0, limit)) {
    const o = firstId(e[0]);
    if (!BK[bookOf(o)]) continue;
    verseNode(o, false);
    addLink(id, o, e[1], TYPES[e[1]].c, e[1] === 'referencia_cruzada' ? 0.6 : 1.6);
  }
  // palabras originales poco frecuentes y personas/lugares nombrados
  const v = await verse(id);
  if (v && !hidden.has('palabra')) {
    const [L, O] = [await lex(), await occ()];
    const seen = new Set();
    for (const w of v[3]) {
      const s = w[2]; if (!s || seen.has(s) || +s.slice(1, 5) >= 9000) continue; seen.add(s);
      const n = Array.isArray(O[s]) ? O[s].length : 99999;
      if (n > 400 || n < 2) continue;
      const lx = L[s] || [];
      addNode('w:' + s, {type: 'palabra', strong: s, label: `${lx[0] || w[0]} (${tr(lx[1] || w[1])})`,
        sub: `${s} · ${lx[4] || w[4]} · ${n} versículos`, color: NODE.palabra, size: 3 + Math.min(6, 60 / n)});
      addLink(id, 'w:' + s, 'palabra', '#ffc23d', 0.8);
    }
  }
  if (!hidden.has('persona')) {
    await ents();
    for (const k of ENT_BY_VERSE[id] || []) {
      const e = ENT[k];
      addNode('e:' + k, {type: e.t, key: k, label: e.n, sub: e.d, color: NODE[e.t], size: 5});
      addLink(id, 'e:' + k, e.t, NODE[e.t], 0.8);
    }
  }
}
async function expandWord(s) {
  const O = await occ(); const list = Array.isArray(O[s]) ? O[s] : [];
  const step = Math.max(1, Math.floor(list.length / 14));
  for (let i = 0; i < list.length && i / step < 14; i += step) {
    verseNode(list[i], false); addLink('w:' + s, list[i], 'palabra', '#ffc23d', 0.8);
  }
}
async function expandEntity(k) {
  const e = ENT[k]; const step = Math.max(1, Math.floor(e.m.length / 12));
  for (let i = 0; i < e.m.length && i / step < 12; i += step) {
    verseNode(e.m[i], false); addLink('e:' + k, e.m[i], e.t, NODE[e.t], 0.8);
  }
  for (const [rel, other] of e.l) {
    if (!ENT[other]) continue;
    addNode('e:' + other, {type: ENT[other].t, key: other, label: ENT[other].n, sub: ENT[other].d, color: NODE[ENT[other].t], size: 5});
    addLink('e:' + k, 'e:' + other, 'familia', '#c08cf0', 1.2);
  }
}

// ---------- fichas ----------
// rellena los textos de vista previa sin bloquear la página: un libro a la vez
let fillGen = 0;
async function fillPreviews(root) {
  const gen = ++fillGen;
  for (const el of root.querySelectorAll('.prev[data-p]:empty')) {
    if (gen !== fillGen || !el.isConnected) return;
    const v = await verse(el.dataset.p).catch(() => null);
    el.textContent = v ? v[1] : '';
    const f = el.parentElement.querySelector('small[data-f]');
    if (f && v) { const w = v[3].find(w => w[2] === f.dataset.f); if (w) f.textContent = `${w[0]} · ${w[3]}`; }
  }
}
const card = $('#card');
function bars(counts, total) {
  const max = Math.max(1, ...counts.map(c => c[1]));
  return '<div class="rows">' + counts.filter(c => c[1]).map(([k, n]) =>
    `<div class="row"><span>${esc(k)}</span><div><s style="width:${(100 * n / max).toFixed(1)}%"></s></div><b>${n}</b></div>`).join('') + '</div>';
}
function distribution(ids) {
  const per = {}; for (const id of ids) { const b = bookOf(id); per[b] = (per[b] || 0) + 1; }
  return GROUPS.map(([g, bs]) => [g, bs.reduce((a, b) => a + (per[b] || 0), 0)]);
}
function whyText(t, ev, L) {
  const out = [];
  if (ev.f) out.push(`fórmula «${ev.f}»`);
  if (ev.p) out.push(`frase compartida (KJV): «${ev.p}»`);
  if (ev.r) out.push('raíces compartidas: ' + ev.r.map(s => `${(L && L[s] ? L[s][0] + ' ' : '')}${s}${L && L[s] ? ' (' + L[s][4] + ')' : ''}`).join(', '));
  if (ev.k) out.push('palabras compartidas (KJV): ' + ev.k.join(', '));
  if (ev.v != null) out.push(`${ev.v} votos de lectores`);
  if (!ev.f && !ev.p && !ev.r && !ev.k) out.push('sin evidencia textual: solo votos de lectores');
  return out.join(' · ');
}
async function showVerse(id) {
  const v = await verse(id); if (!v) { status('No encontré ese versículo.'); return; }
  const [L] = [await lex()]; await ents();
  const isHeb = BK[bookOf(id)].t === 'AT';
  const es = await edgesOf(id);
  const by = {}; for (const e of es) (by[e[1]] ||= []).push(e);
  const people = (ENT_BY_VERSE[id] || []).map(k => [k, ENT[k]]);
  card.innerHTML = `
    <h2>${esc(refName(id))}</h2>
    <p class="txt">${esc(v[1])}</p>
    <p class="txt en">${esc(v[2])}</p>
    <h3>Texto original <small>${isHeb ? 'hebreo / arameo · se lee de derecha a izquierda' : 'griego koiné'}</small></h3>
    <div class="inter ${isHeb ? 'heb' : ''}">${v[3].map((w, i) => `<button class="w" data-s="${esc(w[2])}" type="button"><b>${esc(w[0])}</b><span>${esc(tr(w[1]))}</span><em>${esc(w[4])}</em><span>${esc(w[2])}</span></button>`).join('')}</div>
    ${people.length ? `<h3>Personas y lugares nombrados</h3><div class="chips">${people.map(([k, e]) => `<button class="chip" data-e="${esc(k)}" type="button">${esc(e.n)} · ${e.t}</button>`).join('')}</div>` : ''}
    <h3>Conexiones <small>${es.length} en total</small></h3>
    ${Object.keys(TYPES).filter(t => by[t]).map(t => `
      <details ${t !== 'referencia_cruzada' || !by.cita ? 'open' : ''} data-t="${t}">
        <summary><i style="background:${TYPES[t].c}"></i>${TYPES[t].n} <small>${by[t].length} · ${esc(TYPES[t].d)}</small></summary>
        <div class="list"></div>
      </details>`).join('') || '<p class="desc">Este versículo todavía no tiene conexiones.</p>'}
    <p class="note">Glosas: español en el NT, inglés en el AT (STEPBible). Texto hebreo: códice de Leningrado; griego: el que siguió la KJV. Certeza: 1 es máxima; las referencias cruzadas sin evidencia textual quedan bajas.</p>`;
  for (const d of card.querySelectorAll('details')) {
    const t = d.dataset.t; let shown = 0;
    const list = d.querySelector('.list');
    const more = async () => {
      const chunk = by[t].slice(shown, shown + 15); shown += chunk.length;
      const rows = chunk.map(e => `<div class="conn"><a data-v="${esc(firstId(e[0]))}">${esc(refName(e[0]))}</a> <span class="bar" title="certeza ${e[2]}"><s style="width:${e[2] * 100}%"></s></span><small>${e[2].toFixed(2)}</small>
          <div class="prev" data-p="${esc(firstId(e[0]))}"></div><div class="why">${esc(whyText(t, e[3], L))}</div></div>`);
      list.querySelector('.more')?.remove();
      list.insertAdjacentHTML('beforeend', rows.join('') + (shown < by[t].length ? `<button class="more" type="button">Ver ${Math.min(15, by[t].length - shown)} más</button>` : ''));
      list.querySelector('.more')?.addEventListener('click', more);
      fillPreviews(list);
    };
    if (d.open) more(); else d.addEventListener('toggle', () => { if (d.open && !shown) more(); }, {once: true});
  }
}
async function showWord(s) {
  const [L, O] = [await lex(), await occ()];
  const lx = L[s] || L[s.slice(0, 5)] || ['?', '', '', '', '', ''];
  const list = Array.isArray(O[s]) ? O[s] : [];
  const total = Array.isArray(O[s]) ? list.length : O[s];
  const lang = {heb: 'Hebreo bíblico', arc: 'Arameo bíblico', grc: 'Griego koiné'}[lx[2]] || '';
  const related = Object.keys(L).filter(k => k !== s && k.slice(0, 5) === s.slice(0, 5));
  card.innerHTML = `
    <p class="lbl">${esc(lang)} · ${esc(lx[3])} · ${esc(s)}</p>
    <div class="big" lang="${lx[2] === 'grc' ? 'el' : 'he'}">${esc(lx[0])}</div>
    <h2 style="font-size:26px">${esc(tr(lx[1]))} — ${esc(lx[4])}</h2>
    <h3>Definición <small>léxico breve (STEPBible)</small></h3>
    <div class="def">${esc(lx[5])}</div>
    ${related.length ? `<h3>Otros sentidos con el mismo número</h3><div class="chips">${related.map(k => `<button class="chip" data-s="${esc(k)}" type="button">${esc(k)} · ${esc(L[k][4])}</button>`).join('')}</div>` : ''}
    <h3>Dónde aparece <small>${total || 0} versículos</small></h3>
    ${list.length ? bars(distribution(list)) : '<p class="desc">Palabra muy frecuente: no se lista cada aparición.</p>'}
    <div class="list"></div>`;
  let shown = 0; const box = card.querySelector('.list');
  const more = async () => {
    const chunk = list.slice(shown, shown + 20); shown += chunk.length;
    const rows = chunk.map(id => `<div class="conn"><a data-v="${esc(id)}">${esc(refName(id))}</a> <small data-f="${esc(s)}"></small><div class="prev" data-p="${esc(id)}"></div></div>`);
    box.querySelector('.more')?.remove();
    box.insertAdjacentHTML('beforeend', rows.join('') + (shown < list.length ? `<button class="more" type="button">Ver ${Math.min(20, list.length - shown)} más</button>` : ''));
    box.querySelector('.more')?.addEventListener('click', more);
    fillPreviews(box);
  };
  if (list.length) more();
}
async function showEntity(k) {
  await ents(); const e = ENT[k];
  const fam = {}; for (const [r, o] of e.l) (fam[r] ||= []).push(o);
  card.innerHTML = `
    <p class="lbl">${e.t === 'persona' ? 'Persona' : 'Lugar'} · primera mención ${esc(e.f ? refName(e.f) : '')}</p>
    <h2>${esc(e.n)}</h2><p class="desc">${esc(e.d)}</p>
    ${Object.keys(fam).map(r => `<h3>${REL[r]}</h3><div class="chips">${fam[r].map(o => ENT[o] ? `<button class="chip" data-e="${esc(o)}" type="button">${esc(ENT[o].n)}</button>` : `<span class="chip">${esc(o.split('@')[0])}</span>`).join('')}</div>`).join('')}
    <h3>Dónde se nombra <small>${e.m.length} versículos</small></h3>
    ${bars(distribution(e.m))}
    <div class="list"></div>`;
  let shown = 0; const box = card.querySelector('.list');
  const more = async () => {
    const chunk = e.m.slice(shown, shown + 20); shown += chunk.length;
    const rows = chunk.map(id => `<div class="conn"><a data-v="${esc(id)}">${esc(refName(id))}</a><div class="prev" data-p="${esc(id)}"></div></div>`);
    box.querySelector('.more')?.remove();
    box.insertAdjacentHTML('beforeend', rows.join('') + (shown < e.m.length ? `<button class="more" type="button">Ver ${Math.min(20, e.m.length - shown)} más</button>` : ''));
    box.querySelector('.more')?.addEventListener('click', more);
    fillPreviews(box);
  };
  more();
}

// ---------- navegación ----------
let current = null;
async function select(n, fromGraph) {
  try {
    if (n.type === 'verso') {
      current = n.id;
      if (!fromGraph) { clearGraph(); await verse(n.id); verseNode(n.id, true); refresh(); }
      setPickers(n.id);
      await Promise.all([showVerse(n.id), expandVerse(n.id, fromGraph ? 12 : 28).then(refresh)]);
      if (!fromGraph) history.replaceState(null, '', '#' + n.id.replace(/\./g, '-'));
    } else if (n.type === 'palabra') { await Promise.all([showWord(n.strong), expandWord(n.strong).then(refresh)]); }
    else { await ents(); await Promise.all([showEntity(n.key), expandEntity(n.key).then(refresh)]); }
    status('');
    $('#panel').scrollTop = 0;
  } catch (err) { status('Error: ' + err.message); console.error(err); }
}
function goVerse(id) { current = id; select({type: 'verso', id}, false); }
async function goWord(s) {
  clearGraph(); await lex(); const lx = LEX[s] || [];
  addNode('w:' + s, {type: 'palabra', strong: s, label: `${lx[0] || s}`, sub: s, color: NODE.palabra, size: 12});
  select({type: 'palabra', strong: s}, true);
}
function goEntity(k) {
  clearGraph(); const e = ENT[k];
  addNode('e:' + k, {type: e.t, key: k, label: e.n, sub: e.d, color: NODE[e.t], size: 12});
  select({type: e.t, key: k}, true);
}
card.addEventListener('click', ev => {
  const a = ev.target.closest('[data-v],[data-s],[data-e]'); if (!a) return;
  if (a.dataset.v) goVerse(a.dataset.v);
  else if (a.dataset.s) { if (a.dataset.s) goWord(a.dataset.s); }
  else if (a.dataset.e) goEntity(a.dataset.e);
});

// selectores libro / capítulo / versículo
const bk = $('#bk'), cp = $('#cp'), vs = $('#vs');
function fillCh() { const b = BK[bk.value]; cp.innerHTML = b.ch.map((_, i) => `<option>${i + 1}</option>`).join(''); fillVs(); }
function fillVs() { const b = BK[bk.value]; vs.innerHTML = Array.from({length: b.ch[cp.value - 1]}, (_, i) => `<option>${i + 1}</option>`).join(''); }
function setPickers(id) { const [b, c, v] = id.split('.'); bk.value = b; fillCh(); cp.value = c; fillVs(); vs.value = v; }
bk.addEventListener('change', () => { fillCh(); goVerse(`${bk.value}.1.1`); });
cp.addEventListener('change', () => { fillVs(); goVerse(`${bk.value}.${cp.value}.1`); });
vs.addEventListener('change', () => goVerse(`${bk.value}.${cp.value}.${vs.value}`));
$('#f').addEventListener('submit', ev => {
  ev.preventDefault();
  const r = parseQuery($('#q').value);
  if (!r) { status('No entendí la búsqueda. Prueba "Juan 3:16" o "H2617".'); return; }
  if (r.verse) goVerse(r.verse); else goWord(r.strong);
});
$('#reset').addEventListener('click', () => current && goVerse(current));
$('#minc').addEventListener('input', e => { minCert = +e.target.value; $('#mincv').textContent = minCert.toFixed(1); });
$('#minc').addEventListener('change', () => current && goVerse(current));

// leyenda con filtros
const LEG = [...Object.entries(TYPES).map(([k, t]) => [k, t.n, t.c]), ['palabra', 'Palabras originales', NODE.palabra], ['persona', 'Personas y lugares', NODE.persona]];
$('#legend').innerHTML = LEG.map(([k, n, c]) => `<label><input type="checkbox" data-k="${k}" checked><i style="background:${c}"></i>${n}</label>`).join('')
  + `<label><i style="background:${NODE.AT}"></i>AT</label><label><i style="background:${NODE.NT}"></i>NT</label>`;
$('#legend').addEventListener('change', e => {
  const k = e.target.dataset.k; if (!k) return;
  e.target.checked ? hidden.delete(k) : hidden.add(k);
  if (current) goVerse(current);
});

function fromHash() {
  const h = location.hash.slice(1);
  const id = h.replace(/-(\d+)-(\d+)$/, '.$1.$2');
  return /^[1-3A-Za-z]{3}\.\d+\.\d+$/.test(id) && BK[id.split('.')[0]] ? id : null;
}
window.addEventListener('hashchange', () => { const id = fromHash(); if (id && id !== current) goVerse(id); });

(async () => {
  try {
    BOOKS = await getJSON('data/books.json');
    for (const b of BOOKS) BK[b.c] = b;
    bk.innerHTML = BOOKS.map(b => `<option value="${b.c}">${esc(b.n)}</option>`).join('');
    goVerse(fromHash() || 'Gen.3.15');
  } catch (err) { status('No se pudieron cargar los datos: ' + err.message); }
})();
}
