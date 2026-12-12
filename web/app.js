{
// ---------- utilidades ----------
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const status = t => { $('#status').textContent = t || ''; };

const TYPES = {
  cita: {n: 'Citación', c: '#ff3b6b', d: 'El NT introduce una frase del AT con fórmula ("escrito está", "para que se cumpliese").'},
  alusion: {n: 'Alusión verbal', c: '#ffb020', d: 'El NT repite una frase del AT sin fórmula de cita.'},
  frase_paralela: {n: 'Frase paralela', c: '#3ad7ff', d: 'Misma secuencia de raíces en hebreo o griego.'},
  referencia_cruzada: {n: 'Referencia cruzada', c: '#7d8bff', d: 'Propuesta por lectores; se muestra la evidencia textual que la respalda.'},
};
const NODE = {centro: '#c9d6ee', AT: '#4cc9f0', NT: '#f72585', palabra: '#ffd166', persona: '#b388ff', lugar: '#ff9e6b'};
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
let GLOSA = 'es'; try { GLOSA = localStorage.getItem('cerebro-glosa') || 'es'; } catch (e) {}
const gloss = w => GLOSA === 'es' ? (w[5] || w[4]) : (w[4] || w[5]);
const eName = e => GLOSA === 'es' ? (e.ne || e.n) : e.n;
const eDesc = e => GLOSA === 'es' ? (e.de || e.d) : e.d;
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

// ---------- grafo: vista Cerebro (3D) ----------
const G = {nodes: [], links: []};
const nodeMap = new Map(), linkSet = new Set();
let minCert = 0.3;
const hidden = new Set();
const graphEl = $('#graph');
// cada tipo de conexión ocupa su propio "lóbulo" alrededor del versículo central
const LOBE = {
  cita: [0, 120, 0], alusion: [110, 60, -20], frase_paralela: [-110, 40, 20], referencia_cruzada: [0, -110, 0],
  palabra: [70, -20, 110], persona: [-70, -20, -110], lugar: [-80, 10, -100], familia: [-70, -20, -110],
};
let FG = null, B = null, haloTex = null, centerHalo = null, idleTimer = null, needFit = false, labelScale = 1;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
let spin = !reduced;
function makeHaloTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.2, 'rgba(255,255,255,.55)');
  r.addColorStop(0.5, 'rgba(255,255,255,.12)'); r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 128, 128);
  return new B.THREE.CanvasTexture(c);
}
function makeNode(n) {
  const {THREE, SpriteText} = B;
  const grp = new THREE.Group();
  const r = n.center ? 3.8 : n.type === 'verso' ? 2.2 : 2.6;
  const core = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 20), new THREE.MeshBasicMaterial({color: n.color}));
  grp.add(core);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({map: haloTex, color: n.color, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, opacity: n.center ? 0.4 : 0.65}));
  halo.scale.setScalar(r * 6); halo.userData.base = r * 6; grp.add(halo);
  if (n.center) centerHalo = halo;
  const t = new SpriteText(nodeTitle(n), (n.center ? 5 : n.type === 'verso' ? 2.6 : 3) * labelScale);
  t.fontFace = "'Noto Serif Hebrew', Inter, sans-serif"; t.fontWeight = n.center ? '600' : '400';
  t.color = n.center ? '#b9c6e2' : 'rgba(205,215,240,.8)'; t.material.depthWrite = false;
  if (n.center) { t.backgroundColor = 'rgba(3,4,10,.75)'; t.padding = 1.2; t.borderRadius = 2; t.borderWidth = 0.15; t.borderColor = 'rgba(130,150,255,.35)'; }
  t.position.y = r + (n.center ? 7 : 4); grp.add(t);
  return grp;
}
function lobeForce() {
  let nodes = [];
  const f = a => { for (const n of nodes) if (n.lobe) { n.vx += (n.lobe[0] - n.x) * 0.05 * a; n.vy += (n.lobe[1] - n.y) * 0.05 * a; n.vz += (n.lobe[2] - n.z) * 0.05 * a; } };
  f.initialize = ns => { nodes = ns; };
  return f;
}
function starfield() {
  const {THREE} = B, N = 1800, pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const r = 500 + Math.random() * 900, th = Math.random() * Math.PI * 2, ph = Math.acos(2 * Math.random() - 1);
    pos.set([r * Math.sin(ph) * Math.cos(th), r * Math.sin(ph) * Math.sin(th), r * Math.cos(ph)], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(g, new THREE.PointsMaterial({color: 0x8ea2ff, size: 1.6, transparent: true, opacity: 0.55, depthWrite: false}));
}
try {
  B = window.Brain; if (!B) throw new Error('biblioteca 3D no cargada');
  haloTex = makeHaloTexture();
  FG = B.ForceGraph3D({controlType: 'orbit'})(graphEl)
    .backgroundColor('#03040a').showNavInfo(false)
    .nodeThreeObject(makeNode)
    .nodeLabel(n => { const [a, b] = tipText(n); return `<div class="tip"><b>${esc(a)}</b>${b ? '<br>' + esc(b) : ''}</div>`; })
    .linkColor(l => l.color).linkOpacity(0.28).linkWidth(l => l.w).linkCurvature(0.18)
    .linkDirectionalParticles(l => l.kind === 'cita' ? 4 : l.kind === 'alusion' ? 3 : 2)
    .linkDirectionalParticleSpeed(l => 0.003 + 0.009 * (l.cert ?? 0.5))
    .linkDirectionalParticleWidth(l => l.kind === 'referencia_cruzada' ? 1.2 : 2)
    .linkDirectionalParticleColor(l => l.color)
    .d3AlphaDecay(0.025).d3VelocityDecay(0.35)
    .onNodeClick(n => { flyTo(n); select(n, true); })
    .onNodeDragEnd(n => { if (!n.center) { n.fx = n.x; n.fy = n.y; n.fz = n.z; } })
    .cooldownTicks(220)
    .onEngineStop(() => { if (needFit) { needFit = false; FG.zoomToFit(700, 40); } })
    .onNodeHover(n => { graphEl.style.cursor = n ? 'pointer' : ''; });
  FG.d3Force('charge').strength(-70);
  FG.d3Force('link').distance(l => 35 + 70 * (1 - (l.cert ?? 0.5)));
  FG.d3Force('lobe', lobeForce());
  FG.scene().add(starfield());
  const bloom = new B.UnrealBloomPass(new B.THREE.Vector2(graphEl.clientWidth || 800, graphEl.clientHeight || 600), 1.1, 0.6, 0.22);
  FG.postProcessingComposer().addPass(bloom);
  const ctl = FG.controls(); ctl.autoRotate = spin; ctl.autoRotateSpeed = 0.5;
  ctl.enableDamping = true; ctl.dampingFactor = 0.12; ctl.screenSpacePanning = true; ctl.zoomSpeed = 0.9;
  ctl.addEventListener('start', () => { ctl.autoRotate = false; needFit = false; clearTimeout(idleTimer); });
  ctl.addEventListener('end', () => { clearTimeout(idleTimer); idleTimer = setTimeout(() => { ctl.autoRotate = spin; }, 12000); });
  const fit = () => FG.width(graphEl.clientWidth).height(graphEl.clientHeight);
  const ro = new ResizeObserver(fit); ro.observe(graphEl);
  const pulse = t => { if (centerHalo) centerHalo.scale.setScalar(centerHalo.userData.base * (1 + 0.08 * Math.sin(t / 420))); requestAnimationFrame(pulse); };
  requestAnimationFrame(pulse);
  FG.cameraPosition({x: 0, y: 40, z: 300});
} catch (err) {
  FG = null; graphEl.innerHTML = '';
  $('#hint').textContent = 'Este navegador no permite gráficos 3D (WebGL). Usa la vista Arco; las fichas funcionan igual.';
  console.warn('Sin WebGL:', err.message);
}
function tipText(n) {
  if (n.type === 'verso') { const v = cachedVerse(n.id); return [refName(n.id), v ? ((GLOSA === 'es' ? v[1] : v[2]) || '').slice(0, 200) : '']; }
  if (n.type === 'palabra') {
    const lx = (LEX && LEX[n.strong]) || [];
    const g = GLOSA === 'es' && lx[6]?.length ? lx[6].slice(0, 3).map(x => x[0]).join(', ') : lx[4];
    return [`${lx[0] || n.strong} (${tr(lx[1])})`, `${n.strong} · ${g || ''}${n.count ? ` · ${n.count} versículos` : ''}`];
  }
  const e = ENT && ENT[n.key]; return e ? [eName(e), eDesc(e)] : [n.label, ''];
}
const nodeTitle = n => n.type === 'persona' || n.type === 'lugar' ? (ENT && ENT[n.key] ? eName(ENT[n.key]) : n.label) : (n.short || n.label);
function flyTo(n) {
  if (!FG || n.x == null) return;
  const d = 90, k = 1 + d / Math.max(1, Math.hypot(n.x, n.y, n.z));
  FG.cameraPosition({x: n.x * k, y: n.y * k, z: n.z * k}, n, 1400);
}

function addNode(id, o) {
  if (nodeMap.has(id)) return nodeMap.get(id);
  const n = Object.assign({id}, o); nodeMap.set(id, n); G.nodes.push(n); return n;
}
function addLink(a, b, kind, color, w, cert) {
  const k = a < b ? a + '|' + b + '|' + kind : b + '|' + a + '|' + kind;
  if (linkSet.has(k) || a === b) return; linkSet.add(k);
  G.links.push({source: a, target: b, kind, color, w, cert});
}
function refresh() { if (FG) FG.graphData({nodes: G.nodes, links: G.links}); if (arcOn) drawArcs(); }
function clearGraph() { G.nodes = []; G.links = []; nodeMap.clear(); linkSet.clear(); centerHalo = null; }

function cachedVerse(id) { const m = verseIdx[bookOf(id)]; return m ? m[id] : null; }
const shortRef = id => refName(id).replace(/^(\d )?(\S{1,4})\S*/, (m, a, b) => (a || '') + b);
function verseNode(id, center, kind) {
  const v = cachedVerse(id);
  const t = BK[bookOf(id)]?.t || 'AT';
  const n = addNode(id, {type: 'verso', label: refName(id), short: center ? refName(id) : shortRef(id),
    sub: v ? (v[1] || '').slice(0, 160) : '', color: center ? NODE.centro : NODE[t], center: !!center,
    lobe: center ? null : LOBE[kind] || null});
  if (center) { n.fx = 0; n.fy = 0; n.fz = 0; }
  return n;
}
async function expandVerse(id, limit = 28) {
  const es = (await edgesOf(id)).filter(e => !hidden.has(e[1]) && e[2] >= minCert);
  const isCenter = nodeMap.get(id)?.center;
  for (const e of es.slice(0, limit)) {
    const o = firstId(e[0]);
    if (!BK[bookOf(o)]) continue;
    verseNode(o, false, isCenter ? e[1] : null);
    addLink(id, o, e[1], TYPES[e[1]].c, e[1] === 'referencia_cruzada' ? 0.25 : 0.7, e[2]);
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
      addNode('w:' + s, {type: 'palabra', strong: s, label: `${lx[0] || w[0]} (${tr(lx[1] || w[1])})`, short: lx[0] || w[0],
        count: n, color: NODE.palabra, lobe: isCenter ? LOBE.palabra : null});
      addLink(id, 'w:' + s, 'palabra', NODE.palabra, 0.35, 0.8);
    }
  }
  if (!hidden.has('persona')) {
    await ents();
    for (const k of ENT_BY_VERSE[id] || []) {
      const e = ENT[k];
      addNode('e:' + k, {type: e.t, key: k, label: e.n, sub: e.d, color: NODE[e.t], lobe: isCenter ? LOBE[e.t] : null});
      addLink(id, 'e:' + k, e.t, NODE[e.t], 0.35, 0.8);
    }
  }
}
async function expandWord(s) {
  const O = await occ(); const list = Array.isArray(O[s]) ? O[s] : [];
  const step = Math.max(1, Math.floor(list.length / 16));
  for (let i = 0; i < list.length && i / step < 16; i += step) {
    verseNode(list[i], false); addLink('w:' + s, list[i], 'palabra', NODE.palabra, 0.35, 0.7);
  }
}
async function expandEntity(k) {
  const e = ENT[k]; const step = Math.max(1, Math.floor(e.m.length / 14));
  for (let i = 0; i < e.m.length && i / step < 14; i += step) {
    verseNode(e.m[i], false); addLink('e:' + k, e.m[i], e.t, NODE[e.t], 0.35, 0.7);
  }
  for (const [rel, other] of e.l) {
    if (!ENT[other]) continue;
    addNode('e:' + other, {type: ENT[other].t, key: other, label: ENT[other].n, sub: ENT[other].d, color: NODE[ENT[other].t]});
    addLink('e:' + k, 'e:' + other, 'familia', NODE.persona, 0.5, 0.9);
  }
}

// ---------- vista Arco: los 66 libros en línea, arcos hacia cada conexión ----------
const arcCv = $('#arcs');
let arcOn = false, ARCS = null, arcHits = [];
const SECTION = [
  ['Ley', 5, '#4cc9f0'], ['Historia', 12, '#4895ef'], ['Poesía', 5, '#7b5cff'], ['Profetas', 17, '#b5179e'],
  ['Evangelios', 4, '#f72585'], ['Hechos', 1, '#ff6d00'], ['Cartas', 21, '#ffb703'], ['Apocalipsis', 1, '#ff4d5a'],
];
function verseOffset() {
  if (verseOffset.m) return verseOffset.m;
  const m = {}; let o = 0;
  for (const b of BOOKS) { m[b.c] = {start: o, ch: []}; let c = 0; for (const n of b.ch) { m[b.c].ch.push(o + c); c += n; } o += c; m[b.c].end = o; }
  m.total = o; verseOffset.m = m; return m;
}
const vIndex = id => { const [b, c, v] = firstId(id).split('.'); const m = verseOffset()[b]; return m ? m.ch[c - 1] + (+v - 1) : 0; };
function sectionColor(i) { let k = 0; for (const [, n, c] of SECTION) { if (i < k + n) return c; k += n; } return '#888'; }
async function drawArcs() {
  if (!arcOn) return;
  if (!ARCS) ARCS = await getJSON('data/arcs.json');
  const dpr = devicePixelRatio || 1, W = arcCv.clientWidth, H = arcCv.clientHeight;
  if (W < 60 || H < 80) return;
  arcCv.width = W * dpr; arcCv.height = H * dpr;
  const g = arcCv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = '#03040a'; g.fillRect(0, 0, W, H);
  const M = verseOffset(), pad = 18, base = H * 0.74, x = i => pad + (W - 2 * pad) * i / M.total;
  // fondo: miles de conexiones resumidas libro a libro
  g.globalCompositeOperation = 'lighter';
  const maxN = Math.max(...ARCS.map(a => a[2]));
  for (const [a, b, n] of ARCS) {
    const xa = x((M[a].start + M[a].end) / 2), xb = x((M[b].start + M[b].end) / 2), r = Math.abs(xb - xa) / 2;
    g.strokeStyle = sectionColor(BOOKS.findIndex(k => k.c === a));
    g.globalAlpha = (current ? 0.015 : 0.04) + (current ? 0.09 : 0.2) * Math.log(1 + n) / Math.log(1 + maxN); g.lineWidth = 1;
    g.beginPath(); g.ellipse((xa + xb) / 2, base, r, Math.max(0, Math.min(r, base - 30)), 0, Math.PI, 2 * Math.PI); g.stroke();
  }
  // libros
  g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
  BOOKS.forEach((b, i) => {
    g.fillStyle = sectionColor(i); g.fillRect(x(M[b.c].start), base + 4, Math.max(1, x(M[b.c].end) - x(M[b.c].start) - 1), 10);
  });
  g.font = '12px Inter, sans-serif'; g.fillStyle = '#9aa7c7'; g.textAlign = 'center';
  let k = 0;
  for (const [name, n] of SECTION) {
    const a = BOOKS[k].c, z = BOOKS[k + n - 1].c; k += n;
    const cx = (x(M[a].start) + x(M[z].end)) / 2;
    g.save(); g.translate(cx, base + 30); if (W < 700) g.rotate(-0.5); g.fillText(name, 0, 0); g.restore();
  }
  // conexiones del versículo actual
  arcHits = [];
  if (!current) return;
  const cx0 = x(vIndex(current));
  const es = (await edgesOf(current)).filter(e => !hidden.has(e[1]) && e[2] >= minCert).slice(0, 220);
  g.globalCompositeOperation = 'lighter';
  for (const e of es.slice().reverse()) {
    const xb = x(vIndex(e[0])), r = Math.abs(xb - cx0) / 2 || 2;
    g.strokeStyle = TYPES[e[1]].c; g.globalAlpha = 0.35 + 0.6 * e[2];
    g.lineWidth = e[1] === 'referencia_cruzada' ? 1.6 : 3; g.shadowColor = TYPES[e[1]].c; g.shadowBlur = 14;
    g.beginPath(); g.ellipse((cx0 + xb) / 2, base, r, Math.max(0, Math.min(r, base - 20)), 0, Math.PI, 2 * Math.PI); g.stroke();
    g.beginPath(); g.arc(xb, base, 2.5, 0, 7); g.fillStyle = TYPES[e[1]].c; g.fill();
    arcHits.push([xb, firstId(e[0])]);
  }
  g.shadowBlur = 16; g.shadowColor = '#fff'; g.globalAlpha = 1; g.fillStyle = '#fff';
  g.beginPath(); g.arc(cx0, base, 5, 0, 7); g.fill(); g.shadowBlur = 0;
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#e9ecf1'; g.font = '600 14px Inter, sans-serif'; g.textAlign = cx0 > W / 2 ? 'right' : 'left';
  g.fillText(refName(current) + ` · ${es.length} conexiones`, cx0 + (cx0 > W / 2 ? -10 : 10), base - 10);
}
arcCv.addEventListener('mousemove', ev => {
  const r = arcCv.getBoundingClientRect(), mx = ev.clientX - r.left;
  const hit = arcHits.reduce((b, h) => Math.abs(h[0] - mx) < Math.abs((b?.[0] ?? 1e9) - mx) ? h : b, null);
  const near = hit && Math.abs(hit[0] - mx) < 6;
  arcCv.style.cursor = near ? 'pointer' : ''; arcCv.title = near ? refName(hit[1]) : '';
});
arcCv.addEventListener('click', ev => {
  const r = arcCv.getBoundingClientRect(), mx = ev.clientX - r.left;
  const hit = arcHits.reduce((b, h) => Math.abs(h[0] - mx) < Math.abs((b?.[0] ?? 1e9) - mx) ? h : b, null);
  if (hit && Math.abs(hit[0] - mx) < 6) goVerse(hit[1]);
});
const arcRo = new ResizeObserver(() => arcOn && drawArcs()); arcRo.observe(arcCv);
// ---------- controles de navegación de la red ----------
function zoomBy(f) {
  if (!FG) return;
  const c = FG.camera().position, t = FG.controls().target;
  FG.cameraPosition({x: t.x + (c.x - t.x) * f, y: t.y + (c.y - t.y) * f, z: t.z + (c.z - t.z) * f}, {x: t.x, y: t.y, z: t.z}, 350);
}
function orbit(dx, dy) {
  if (!FG) return;
  const c = FG.camera().position, t = FG.controls().target;
  const v = [c.x - t.x, c.y - t.y, c.z - t.z], r = Math.hypot(...v);
  let th = Math.atan2(v[0], v[2]) + dx, ph = Math.acos(Math.max(-1, Math.min(1, v[1] / r))) + dy;
  ph = Math.max(0.15, Math.min(Math.PI - 0.15, ph));
  FG.cameraPosition({x: t.x + r * Math.sin(ph) * Math.sin(th), y: t.y + r * Math.cos(ph), z: t.z + r * Math.sin(ph) * Math.cos(th)}, {x: t.x, y: t.y, z: t.z}, 300);
}
function setSpin(on) {
  spin = on; if (FG) FG.controls().autoRotate = on;
  const b = $('#nav-spin'); b.setAttribute('aria-pressed', on); b.title = on ? 'Detener el giro automático (barra espaciadora)' : 'Activar el giro automático (barra espaciadora)';
}
const NAV = {
  fit: () => FG && FG.zoomToFit(600, 40),
  center: () => { const c = G.nodes.find(n => n.center); c ? flyTo(c) : NAV.fit(); },
  zin: () => zoomBy(0.7), zout: () => zoomBy(1.4),
  left: () => orbit(-0.35, 0), right: () => orbit(0.35, 0), up: () => orbit(0, -0.3), down: () => orbit(0, 0.3),
  front: () => FG && FG.cameraPosition({x: 0, y: 30, z: 280}, {x: 0, y: 0, z: 0}, 700),
  top: () => FG && FG.cameraPosition({x: 0, y: 300, z: 1}, {x: 0, y: 0, z: 0}, 700),
  spin: () => setSpin(!spin),
  relax: () => { if (!FG) return; for (const n of G.nodes) if (!n.center) { n.fx = n.fy = n.fz = undefined; } needFit = true; FG.d3ReheatSimulation(); },
  bigger: () => { labelScale = Math.min(2, labelScale + 0.25); FG && FG.nodeThreeObject(makeNode); },
  smaller: () => { labelScale = Math.max(0.5, labelScale - 0.25); FG && FG.nodeThreeObject(makeNode); },
};
$('#nav').addEventListener('click', e => { const b = e.target.closest('[data-nav]'); if (b) { if (b.dataset.nav !== 'spin') setSpin(false); NAV[b.dataset.nav](); } });
$('#gwrap').addEventListener('keydown', e => {
  if (arcOn || e.target.closest('input,select,button')) return;
  const k = {ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', '+': 'zin', '=': 'zin', '-': 'zout',
    f: 'fit', F: 'fit', c: 'center', C: 'center', r: 'relax', R: 'relax', ' ': 'spin'}[e.key];
  if (k) { e.preventDefault(); if (k !== 'spin') setSpin(false); NAV[k](); }
});
if (!FG) $('#nav').hidden = true;
setSpin(spin);

function setView(v) {
  arcOn = v === 'arco';
  arcCv.hidden = !arcOn; graphEl.style.visibility = arcOn ? 'hidden' : '';
  $('#nav').hidden = arcOn || !FG;
  if (FG) FG.pauseAnimation && (arcOn ? FG.pauseAnimation() : FG.resumeAnimation());
  for (const b of document.querySelectorAll('#views button')) b.setAttribute('aria-pressed', b.dataset.view === v);
  $('#hint').textContent = arcOn ? 'Los 66 libros de Génesis a Apocalipsis. Cada arco es una conexión del versículo actual; clic en un extremo para ir a él.'
    : (FG ? 'Clic en un nodo: ficha y conexiones. Arrastrar: girar. Clic derecho y arrastrar: mover. Rueda: acercar. Arrastra un nodo para fijarlo.' : $('#hint').textContent);
  try { localStorage.setItem('cerebro-vista', v); } catch (e) {}
  if (arcOn) drawArcs();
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
const level = c => c >= 0.8 ? ['alta', 'Alta'] : c >= 0.5 ? ['media', 'Media'] : ['baja', 'Baja'];
const f2 = x => (+x).toFixed(2);
// explica de dónde sale la certeza de una conexión concreta
function certReason(t, ev, c) {
  const n = (ev.r || ev.k || []).length;
  if (t === 'cita') return c >= 0.95
    ? `El Nuevo Testamento introduce este pasaje con la fórmula «${ev.f}»${ev.p ? ` y repite la frase «${ev.p}»` : ' y comparte palabras con él'}. Una cita anunciada y verificable en el texto recibe 0.95.`
    : `Es una fuente alternativa posible para esta misma cita: comparte palabras, pero otro pasaje encaja mejor. Por eso recibe ${f2(c)}.`;
  if (t === 'alusion') return c >= 0.85
    ? `Repite una frase larga del Antiguo Testamento («${ev.p}») sin decir que cita. Una coincidencia de 6 palabras o más recibe 0.85.`
    : c >= 0.7 ? `Comparte varias palabras con el pasaje y además lo respalda una referencia cruzada con ${ev.v} votos de lectores. Recibe 0.70.`
    : `Es una fuente alternativa posible para esta misma alusión. Recibe ${f2(c)}.`;
  if (t === 'frase_paralela') return `Ambos versículos usan la misma secuencia de raíces en el idioma original (${n} raíces compartidas). Se parte de 0.50, se suma 0.10 por cada secuencia de 3 raíces que comparten y 0.20 más si solo estos dos versículos de toda la Biblia la tienen; el máximo es 0.90. Resultado: ${f2(c)}.`;
  const v = ev.v ?? 0, b = Math.min(1, Math.max(0, v) / 50);
  return n
    ? `Base por votos de lectores: ${v} votos ÷ 50 = ${f2(b)} (50 votos o más cuentan como 1). Se suma 0.10 por cada palabra o raíz compartida (${n}${n >= 8 ? ' o más' : ''}). Resultado: ${f2(c)}, con un máximo de 1.`
    : `Base por votos de lectores: ${v} votos ÷ 50 = ${f2(b)}. Como el texto no la respalda con ninguna palabra común, se multiplica por 0.6. Resultado: ${f2(c)}.`;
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
    <div class="glosa" role="group" aria-label="Idioma de la traducción"><span>Traducción de cada palabra:</span><button type="button" data-g="es" aria-pressed="${GLOSA === 'es'}">Español</button><button type="button" data-g="en" aria-pressed="${GLOSA === 'en'}">English</button></div>
    <div class="inter ${isHeb ? 'heb' : ''}">${v[3].map((w, i) => `<button class="w" data-s="${esc(w[2])}" type="button"><b>${esc(w[0])}</b><span>${esc(tr(w[1]))}</span><em>${esc(gloss(w))}</em><span>${esc(w[2])}</span></button>`).join('')}</div>
    ${people.length ? `<h3>Personas y lugares nombrados</h3><div class="chips">${people.map(([k, e]) => `<button class="chip" data-e="${esc(k)}" type="button">${esc(eName(e))} · ${e.t}</button>`).join('')}</div>` : ''}
    <h3>Conexiones <small>${es.length} en total <button class="help" type="button" data-help aria-haspopup="dialog">¿Qué es la certeza?</button></small></h3>
    ${Object.keys(TYPES).filter(t => by[t]).map(t => `
      <details ${t !== 'referencia_cruzada' || !by.cita ? 'open' : ''} data-t="${t}">
        <summary><i style="background:${TYPES[t].c}"></i>${TYPES[t].n} <small>${by[t].length} · ${esc(TYPES[t].d)}</small></summary>
        <div class="list"></div>
      </details>`).join('') || '<p class="desc">Este versículo todavía no tiene conexiones.</p>'}
    <p class="note">Traducción de cada palabra: en el AT, el español sale de cómo la traduce la RV1909 en ese versículo (alineación automática, puede fallar en algunas palabras) y el inglés de STEPBible; en el NT ambas son de STEPBible. Texto hebreo: códice de Leningrado; griego: el que siguió la KJV. Toca el nivel de certeza de una conexión para ver cómo se calculó.</p>`;
  for (const d of card.querySelectorAll('details')) {
    const t = d.dataset.t; let shown = 0;
    const list = d.querySelector('.list');
    const more = async () => {
      const chunk = by[t].slice(shown, shown + 15); shown += chunk.length;
      const rows = chunk.map(e => `<div class="conn"><a data-v="${esc(firstId(e[0]))}">${esc(refName(e[0]))}</a> <button class="cert ${level(e[2])[0]}" type="button" aria-expanded="false" title="Ver cómo se calculó">${level(e[2])[1]} · ${f2(e[2])}</button>
          <div class="calc" hidden>${esc(certReason(t, e[3], e[2]))}</div>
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
    <h2 style="font-size:26px">${esc(tr(lx[1]))} — ${esc(GLOSA === 'es' && lx[6]?.length ? lx[6][0][0] : lx[4])}</h2>
    ${lx[6]?.length ? `<h3>Cómo la traduce la Reina-Valera 1909 <small>veces</small></h3><div class="chips">${lx[6].map(([w, n]) => `<span class="chip">${esc(w)} · ${n}</span>`).join('')}</div>` : ''}
    <p class="lbl">En inglés (STEPBible): ${esc(lx[4])}</p>
    <h3>Definición <small>léxico breve (STEPBible), en inglés</small></h3>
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
    <h2>${esc(eName(e))}</h2><p class="desc">${esc(eDesc(e))}</p>
    ${Object.keys(fam).map(r => `<h3>${REL[r]}</h3><div class="chips">${fam[r].map(o => ENT[o] ? `<button class="chip" data-e="${esc(o)}" type="button">${esc(eName(ENT[o]))}</button>` : `<span class="chip">${esc(o.split('@')[0])}</span>`).join('')}</div>`).join('')}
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
      if (!fromGraph) { clearGraph(); needFit = true; await verse(n.id); verseNode(n.id, true); refresh(); }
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
  const cb = ev.target.closest('.cert');
  if (cb) { const c = cb.parentElement.querySelector('.calc'); const open = c.hidden; c.hidden = !open; cb.setAttribute('aria-expanded', open); return; }
  if (ev.target.closest('[data-help]')) { openHelp(); return; }
  const gb = ev.target.closest('[data-g]');
  if (gb) {
    GLOSA = gb.dataset.g; try { localStorage.setItem('cerebro-glosa', GLOSA); } catch (e) {}
    for (const b of card.querySelectorAll('[data-g]')) b.setAttribute('aria-pressed', b.dataset.g === GLOSA);
    const v = cachedVerse(current);
    if (v) card.querySelectorAll('.inter .w em').forEach((em, i) => { em.textContent = gloss(v[3][i]); });
    for (const c of card.querySelectorAll('.chip[data-e]')) { const e = ENT[c.dataset.e]; if (e) c.textContent = `${eName(e)} · ${e.t}`; }
    if (FG) FG.nodeThreeObject(makeNode);
    return;
  }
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
const helpDlg = $('#help');
function openHelp() { try { helpDlg.showModal(); } catch (e) { helpDlg.setAttribute('open', ''); } }
$('#helpbtn').addEventListener('click', openHelp);
helpDlg.addEventListener('click', e => { if (e.target === helpDlg || e.target.closest('[data-close]')) helpDlg.close(); });
// pantalla completa: la red o la ficha ocupan toda el área
function setExpand(which) {
  const m = $('main'), cur = m.dataset.x;
  const next = cur === which ? '' : which;
  if (next) m.dataset.x = next; else delete m.dataset.x;
  for (const b of document.querySelectorAll('.xp')) {
    const on = b.dataset.x === next;
    b.setAttribute('aria-pressed', on); b.textContent = on ? '⤡ Volver a vista dividida' : '⤢ Pantalla completa';
  }
  if (FG) (next === 'panel' ? FG.pauseAnimation() : arcOn || FG.resumeAnimation());
}
for (const b of document.querySelectorAll('.xp')) b.addEventListener('click', () => setExpand(b.dataset.x));
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('main').dataset.x && !helpDlg.open) setExpand($('main').dataset.x); });
$('#views').addEventListener('click', e => { const b = e.target.closest('[data-view]'); if (b) setView(b.dataset.view); });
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
    let v0 = 'cerebro'; try { v0 = localStorage.getItem('cerebro-vista') || (FG ? 'cerebro' : 'arco'); } catch (e) {}
    setView(FG ? v0 : 'arco');
    goVerse(fromHash() || 'Gen.3.15');
  } catch (err) { status('No se pudieron cargar los datos: ' + err.message); }
})();
}
