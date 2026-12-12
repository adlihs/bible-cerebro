#!/usr/bin/env python3
"""Paso 2: genera conexiones verificables entre versículos, cada una con su ficha.

Uso: python3 -I build_edges.py cerebro.db

Solo crea conexiones que se pueden comprobar en el propio texto bíblico:
  cita           el NT introduce una frase del AT con fórmula ("it is written", "fulfilled")
  alusion        el NT repite una frase del AT sin fórmula
  frase_paralela dos versículos comparten una secuencia de raíces en el idioma original
  referencia_cruzada (ya existente) se le añade la lista de palabras originales compartidas

Ninguna conexión temática, tipológica, profética o doctrinal se genera aquí: esas
requieren evidencia textual explícita y se añadirán aparte, marcadas como tales.
"""
import collections
import json
import re
import sqlite3
import sys

MAX_LEMMA_FREQ = 1200      # raíces más frecuentes que esto se tratan como palabras funcionales
MAX_NGRAM_VERSES = 12      # una frase compartida por más versículos es una fórmula común
FORMULA = re.compile(
    r"\b(it is written|it was written|as it is written|which is written|is written in|"
    r"spoken (?:of|by) (?:the lord by )?the prophet|that it might be fulfilled|then was fulfilled|"
    r"(?:the )?scripture (?:saith|said|was fulfilled)|saith the scripture|as saith|"
    r"have ye not read|did ye never read|david (?:himself )?(?:saith|said|spake)|"
    r"moses (?:said|wrote|saith)|esaias|isaiah|jeremy|jeremias|daniel the prophet|"
    r"by the mouth of|in the book of|the law saith|written in the law|written in the prophets|"
    r"as he saith|he saith also|it is said|for he saith)\b")

SCHEMA = """
CREATE TABLE IF NOT EXISTS edge_types(type TEXT PRIMARY KEY, name_es TEXT, description TEXT,
                                      interpretive INT);
"""
TYPES = [
    ("cita", "Citación", "El NT reproduce las palabras de un pasaje del AT.", 0),
    ("frase_paralela", "Frase paralela (léxica)",
     "Ambos versículos usan la misma secuencia de raíces en hebreo/arameo o griego.", 0),
    ("referencia_cruzada", "Referencia cruzada",
     "Propuesta por lectores (OpenBible.info). Se muestra la evidencia textual que la respalda, si existe.", 0),
    ("literal", "Literal", "Una misma palabra aparece en varios pasajes (se consulta en vivo).", 0),
    ("lexica", "Léxica", "Dos pasajes comparten una misma raíz (se consulta en vivo).", 0),
    ("tematica", "Temática", "Pasajes que desarrollan un mismo tema. Requiere evidencia explícita.", 1),
    ("historica", "Histórica", "Un pasaje menciona un acontecimiento anterior.", 0),
    ("profetica", "Profética", "Profecía y cumplimiento declarado por el propio texto.", 1),
    ("tipologica", "Tipológica", "Un hecho anticipa otro según una lectura que el texto declara o sugiere.", 1),
    ("doctrinal", "Doctrinal", "Pasajes que contribuyen a una misma enseñanza.", 1),
    ("narrativa", "Narrativa", "Dos hechos forman parte de la misma historia.", 0),
    ("alusion", "Alusión verbal",
     "El NT repite una frase del AT sin fórmula de cita. Se muestra la frase compartida.", 0),
]


def tokens(text):
    return re.findall(r"[a-z]+", text.lower())


def main():
    db = sqlite3.connect(sys.argv[1])
    db.executescript(SCHEMA)
    db.executemany("INSERT OR REPLACE INTO edge_types VALUES(?,?,?,?)", TYPES)
    db.execute("DELETE FROM edges WHERE type IN ('cita','alusion','frase_paralela')")

    verses = db.execute("SELECT id, book, ord, kjv FROM verses ORDER BY ord").fetchall()
    testament = dict(db.execute("SELECT code, testament FROM books"))
    vt = {v[0]: testament[v[1]] for v in verses}
    kjv = {v[0]: v[3] or "" for v in verses}
    order = [v[0] for v in verses]
    prev = {order[i]: order[i - 1] for i in range(1, len(order))}

    # ---- 1. Citas NT -> AT por frases compartidas en la KJV ----
    def grams(vid, n):
        t = tokens(kjv[vid])
        return {" ".join(t[i:i + n]) for i in range(len(t) - n + 1)}

    N = 4
    df = collections.Counter()
    vg = {}
    for vid in order:
        g = grams(vid, N)
        vg[vid] = g
        df.update(g)
    ot_index = collections.defaultdict(list)
    for vid in order:
        if vt[vid] == "AT":
            for g in vg[vid]:
                if df[g] <= MAX_NGRAM_VERSES:
                    ot_index[g].append(vid)
    cand = set()
    for vid in order:
        if vt[vid] != "NT":
            continue
        for g in vg[vid]:
            if df[g] <= MAX_NGRAM_VERSES:
                for ot in ot_index.get(g, ()):
                    cand.add((vid, ot))
    # referencias cruzadas NT<->AT (en cualquier dirección) como segunda vía de candidatos
    xref_votes = {}
    for a, b, v in db.execute("SELECT src, dst, votes FROM edges WHERE type='referencia_cruzada'"):
        if vt[a] != vt[b]:
            key = (a, b) if vt[a] == "NT" else (b, a)
            xref_votes[key] = max(xref_votes.get(key, -999), v)
    cand |= set(xref_votes)

    scored = collections.defaultdict(list)
    for nt, ot in cand:
        nt_t, ot_t = tokens(kjv[nt]), tokens(kjv[ot])
        run = longest_common_run(nt_t, ot_t)
        run_content = [w for w in run if w not in STOP]
        overlap = sorted({stem(w) for w in nt_t if w not in STOP} & {stem(w) for w in ot_t if w not in STOP})
        ctx = (kjv.get(prev.get(nt, ""), "") + " " + kjv[nt]).lower()
        formula = FORMULA.search(ctx)
        votes = xref_votes.get((nt, ot))
        has_xref = votes is not None and votes > 0
        score = 2 * len(run_content) + len(overlap) + (min(votes, 100) / 25 if has_xref else 0)
        if formula and has_xref and len(run_content) >= 2 and len(overlap) >= 3:
            cert, kind = 0.95, "explícita (fórmula introductoria + frase compartida)"
        elif len(run) >= 6 and len(run_content) >= 3 and (has_xref or len(run) >= 9):
            cert, kind = 0.85, "frase compartida extensa"
        elif has_xref and votes >= 20 and len(run_content) >= 2 and len(overlap) >= 4:
            cert, kind = 0.7, "palabras compartidas + referencia cruzada fuerte"
        else:
            continue
        scored[nt].append((score, cert, kind, ot, run, overlap, formula, votes))
    rows = []
    for nt, cands in scored.items():
        cands.sort(reverse=True)
        best = cands[0][0]
        for rank, (score, cert, kind, ot, run, overlap, formula, votes) in enumerate(cands):
            if rank > 0 and score < 0.75 * best:
                continue  # candidato claramente más débil que la fuente principal
            if rank > 0 and cert > 0.7:
                cert, kind = 0.6, kind + "; fuente alternativa posible"
            ev = {"tipo_de_cita": kind,
                  "frase_compartida_kjv": " ".join(run) if len(run) >= 2 else None,
                  "palabras_compartidas_kjv": overlap,
                  "formula_introductoria": formula.group(0) if formula else None,
                  "votos_referencia_cruzada": votes,
                  "metodo": "automático sobre el texto KJV; verificar leyendo ambos pasajes"}
            etype = "cita" if formula and cert >= 0.95 else "alusion"
            rows.append((nt, ot, None, etype, "Detección automática (texto KJV)",
                         json.dumps(ev, ensure_ascii=False), cert, votes))
    db.executemany("INSERT INTO edges(src,dst,dst_end,type,source,evidence,certainty,votes) "
                   "VALUES(?,?,?,?,?,?,?,?)", rows)
    print("citas explícitas NT->AT:", sum(1 for r in rows if r[3] == "cita"),
          "alusiones verbales:", sum(1 for r in rows if r[3] == "alusion"))

    # ---- 2. Frases paralelas en el idioma original (secuencias de 3 raíces) ----
    freq = collections.Counter(s for (s,) in db.execute(
        "SELECT strong FROM words WHERE in_kjv_text=1 AND strong IS NOT NULL"))
    seqs = collections.defaultdict(list)
    lemma = dict(db.execute("SELECT strong, lemma FROM lexicon"))
    gloss = dict(db.execute("SELECT strong, gloss FROM lexicon"))
    for vid, s in db.execute("SELECT verse_id, strong FROM words WHERE in_kjv_text=1 "
                             "AND strong IS NOT NULL ORDER BY verse_id, pos"):
        if freq[s] <= MAX_LEMMA_FREQ and int(s[1:5]) < 9000:
            seqs[vid].append(s)
    tri_df = collections.defaultdict(set)
    for vid, ss in seqs.items():
        for i in range(len(ss) - 2):
            tri_df[tuple(ss[i:i + 3])].add(vid)
    pairs = collections.defaultdict(set)
    for tri, vs in tri_df.items():
        if 2 <= len(vs) <= MAX_NGRAM_VERSES:
            vs = sorted(vs)
            for i in range(len(vs)):
                for j in range(i + 1, len(vs)):
                    pairs[(vs[i], vs[j])].add(tri)
    rows = []
    for (a, b), tris in pairs.items():
        strongs = sorted({s for t in tris for s in t})
        rarity = min(len(tri_df[t]) for t in tris)
        cert = min(0.9, 0.5 + 0.1 * len(tris) + (0.2 if rarity == 2 else 0))
        ev = {"raices_compartidas": [{"strong": s, "lema": lemma.get(s), "glosa": gloss.get(s)}
                                     for s in strongs],
              "secuencias": [" ".join(t) for t in sorted(tris)],
              "versiculos_con_la_frase": rarity,
              "metodo": "automático: misma secuencia de 3 raíces en el texto original"}
        rows.append((a, b, None, "frase_paralela", "Detección automática (texto original)",
                     json.dumps(ev, ensure_ascii=False), round(cert, 2), None))
    db.executemany("INSERT INTO edges(src,dst,dst_end,type,source,evidence,certainty,votes) "
                   "VALUES(?,?,?,?,?,?,?,?)", rows)
    print("frases paralelas:", len(rows))

    # ---- 3. Evidencia para las referencias cruzadas: raíces compartidas ----
    vset = collections.defaultdict(set)
    for vid, s in db.execute("SELECT verse_id, strong FROM words WHERE in_kjv_text=1 AND strong IS NOT NULL"):
        if freq[s] <= MAX_LEMMA_FREQ and int(s[1:5]) < 9000:
            vset[vid].add(s)
    ids = {v: i for i, v in enumerate(order)}
    upd, with_ev = [], 0
    for eid, src, dst, dst_end, votes in db.execute(
            "SELECT id, src, dst, dst_end, votes FROM edges WHERE type='referencia_cruzada'").fetchall():
        rng = order[ids[dst]: ids[dst_end] + 1] if dst_end and dst_end in ids and ids[dst_end] >= ids[dst] else [dst]
        tgt = set().union(*(vset[v] for v in rng[:30]))
        shared = sorted(vset[src] & tgt)
        same_lang = vt[src] == vt[dst]
        ev = {"votos_lectores": votes,
              "raices_compartidas": [{"strong": s, "lema": lemma.get(s), "glosa": gloss.get(s)} for s in shared]}
        if not same_lang:
            # hebreo y griego no comparten raíces: se usa la KJV, traducida de forma consistente
            kw = lambda v: {stem(w) for w in tokens(kjv[v]) if w not in STOP and len(w) > 2}
            kshared = sorted(kw(src) & set().union(*(kw(v) for v in rng[:30])))
            ev["palabras_compartidas_kjv"] = kshared
            ev["nota"] = "AT y NT: la comparación se hace con las palabras de la KJV"
            n_ev = len(kshared)
        else:
            n_ev = len(shared)
        cert = max(0.0, min(1.0, votes / 50.0)) * (0.6 if not n_ev else 1.0)
        if n_ev:
            with_ev += 1
            cert = min(1.0, cert + 0.1 * n_ev)
        upd.append((json.dumps(ev, ensure_ascii=False), round(cert, 3), eid))
    db.executemany("UPDATE edges SET evidence=?, certainty=? WHERE id=?", upd)
    print("referencias cruzadas con palabras compartidas:", with_ev, "de", len(upd))
    db.commit()


STOP = set("the and of to in that he it is was for unto i his a be they them shall with not "
           "all thou thy thee ye you which him as but have will by this are from my were me "
           "so their there then upon also when what hath or an at on said saith her she we us our "
           "your its who whom these those into out no nor came come went".split())


def stem(w):
    for suf in ("eth", "est", "ing", "ed", "es", "s"):
        if w.endswith(suf) and len(w) - len(suf) >= 3:
            return w[: -len(suf)]
    return w


def longest_common_run(a, b):
    best, best_i = 0, 0
    prevrow = [0] * (len(b) + 1)
    for i in range(1, len(a) + 1):
        row = [0] * (len(b) + 1)
        for j in range(1, len(b) + 1):
            if a[i - 1] == b[j - 1]:
                row[j] = prevrow[j - 1] + 1
                if row[j] > best:
                    best, best_i = row[j], i
        prevrow = row
    return a[best_i - best: best_i]


if __name__ == "__main__":
    main()
