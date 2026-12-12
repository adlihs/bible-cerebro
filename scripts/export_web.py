#!/usr/bin/env python3
"""Paso 3: exporta cerebro.db a archivos JSON por libro para la aplicación web.

Uso: python3 -I export_web.py cerebro.db <dir_salida>

Genera:
  books.json            libros con nombre y número de versículos por capítulo
  b/<libro>.json        versículos: texto RV1909 y KJV y palabras originales
  e/<libro>.json        conexiones de cada versículo del libro, con su evidencia
  lex.json              léxico: lema, transliteración, glosa, definición breve
  occ.json              apariciones de cada raíz (lista de versículos)
  ent.json              personas y lugares, menciones y parentescos
"""
import collections
import difflib
import unicodedata
import html
import json
import os
import re
import sqlite3
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from desc_es import translate  # noqa: E402

MIN_XREF_VOTES = 3  # referencias cruzadas con menos votos se omiten en la app


def dump(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))


def clean_def(s, n=900):
    s = re.sub(r"<br\s*/?>", "\n", s or "", flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s).replace("__", "")
    s = re.sub(r"[ \t]+", " ", s).strip()
    return s if len(s) <= n else s[:n].rsplit(" ", 1)[0] + "…"


def main():
    db = sqlite3.connect(sys.argv[1])
    out = sys.argv[2]
    q = lambda s, *a: db.execute(s, a).fetchall()

    books = []
    for code, name_es, name_en, test in q("SELECT code,name_es,name_en,testament FROM books ORDER BY ord"):
        chs = q("SELECT chapter, MAX(verse) FROM verses WHERE book=? GROUP BY chapter ORDER BY chapter", code)
        books.append({"c": code, "n": name_es, "en": name_en, "t": test, "ch": [m for _, m in chs]})
    dump(f"{out}/books.json", books)

    words = collections.defaultdict(list)
    for vid, surf, tr, st, morph, ge, gs in q(
            "SELECT verse_id,surface,translit,strong,morph,gloss_en,gloss_es FROM words "
            "WHERE in_kjv_text=1 ORDER BY verse_id,pos"):
        words[vid].append([surf, tr, st or "", morph, ge or "", gs or ""])
    for b in books:
        vs = [[vid, rv, kjv, words.get(vid, [])] for vid, rv, kjv in
              q("SELECT id,rv1909,kjv FROM verses WHERE book=? ORDER BY ord", b["c"])]
        dump(f"{out}/b/{b['c']}.json", vs)

    # conexiones: para cada versículo, lista de [otro, tipo, certeza, evidencia_compacta]
    lemma = {s: (l, g) for s, l, g in q("SELECT strong,lemma,gloss FROM lexicon")}
    ed = collections.defaultdict(list)
    code_of = lambda v: v.split(".")[0]
    for src, dst, dst_end, typ, cert, votes, ev in q(
            "SELECT src,dst,dst_end,type,certainty,votes,evidence FROM edges"):
        if typ == "referencia_cruzada" and (votes or 0) < MIN_XREF_VOTES:
            continue
        e = json.loads(ev) if ev and ev.startswith("{") else {}
        comp = {}
        if e.get("formula_introductoria"):
            comp["f"] = e["formula_introductoria"]
        if e.get("frase_compartida_kjv"):
            comp["p"] = e["frase_compartida_kjv"]
        if e.get("raices_compartidas"):
            comp["r"] = [x["strong"] for x in e["raices_compartidas"]][:8]
        if e.get("palabras_compartidas_kjv") and "p" not in comp:
            comp["k"] = e["palabras_compartidas_kjv"][:8]
        if votes is not None:
            comp["v"] = votes
        tgt = dst + ("-" + dst_end if dst_end and dst_end != dst else "")
        ed[src].append([tgt, typ, round(cert or 0, 2), comp, 1])
        ed[dst].append([src, typ, round(cert or 0, 2), comp, 0])
    per_book = collections.defaultdict(dict)
    for vid, lst in ed.items():
        lst.sort(key=lambda x: -x[2])
        per_book[code_of(vid)][vid] = lst
    for b in books:
        dump(f"{out}/e/{b['c']}.json", per_book.get(b["c"], {}))

    # resumen libro a libro para el fondo de la vista Arco
    pairs = collections.Counter()
    for src, dst, typ, votes in q("SELECT src,dst,type,votes FROM edges"):
        if typ == "referencia_cruzada" and (votes or 0) < 10:
            continue
        a, b = sorted((code_of(src), code_of(dst)))
        if a != b:
            pairs[(a, b)] += 1
    dump(f"{out}/arcs.json", [[a, b, n] for (a, b), n in pairs.items() if n >= 3])

    # cómo traduce la RV1909 cada raíz (glosas españolas sin prefijos ni sufijos)
    affix = {"y", "en", "como", "a", "de", "que", "el", "mi", "tu", "su (de él)", "su (de ella)", "nuestro",
             "vuestro", "su (de ellos)", "su (de ellas)", "me", "te", "lo", "la", "nos", "os", "los", "las"}
    renders = collections.defaultdict(collections.Counter)
    for st, gs, lang in q("SELECT strong, gloss_es, lang FROM words WHERE in_kjv_text=1 AND gloss_es IS NOT NULL"):
        if lang == "grc":
            renders[st][gs] += 1
        else:
            parts = [x.strip() for x in gs.split("/")]
            core = [x for x in parts if x not in affix] or parts[-1:]
            renders[st][core[0]] += 1
    lex = {}
    for s, l, tr, lang, morph, gl, d in q("SELECT strong,lemma,translit,lang,morph,gloss,definition FROM lexicon"):
        es = [[w, n] for w, n in renders.get(s, collections.Counter()).most_common(8)]
        lex[s] = [l, tr, lang, morph, gl, clean_def(d), es]
    dump(f"{out}/lex.json", lex)

    occ = collections.defaultdict(list)
    for st, vid in q("SELECT strong, verse_id FROM words w JOIN verses v ON v.id=w.verse_id "
                     "WHERE in_kjv_text=1 AND strong IS NOT NULL ORDER BY v.ord, w.pos"):
        if not occ[st] or occ[st][-1] != vid:
            occ[st].append(vid)
    # palabras muy frecuentes (artículos, conjunciones): solo el total
    dump(f"{out}/occ.json", {k: (v if len(v) <= 3000 else len(v)) for k, v in occ.items()})

    def similar(a, b):
        f = lambda x: "".join(c for c in unicodedata.normalize("NFD", x.lower()) if c.isalpha())
        return difflib.SequenceMatcher(None, f(a), f(b)).ratio() >= 0.6

    # nombre en español: cómo escribe la RV1909 el nombre (raíz del nombre propio)
    def name_es(eid, name):
        st = eid.split("=")[-1].split("«")[0].strip().upper()
        r = renders.get(st)
        if not r and len(st) > 5:
            r = renders.get(st[:5])
        if r:
            w = r.most_common(1)[0][0].split("/")[-1].strip()
            if w and w[0].isalpha() and " " not in w and similar(w, name):
                return w[:1].upper() + w[1:]
        return name
    ents, en2es = {}, {}
    for eid, typ, name, desc, first in q("SELECT id,type,name,description,first_ref FROM entities"):
        ne = name_es(eid, name)
        en2es.setdefault(name, ne)
        ents[eid] = {"t": typ, "n": name, "ne": ne, "d": desc, "f": first, "m": [], "l": []}
    name_re = re.compile(r"\b(" + "|".join(sorted(map(re.escape, en2es), key=len, reverse=True)) + r")\b")
    for e in ents.values():
        e["de"] = name_re.sub(lambda m: en2es[m.group(1)], translate(e["d"] or ""))
    for eid, vid in q("SELECT DISTINCT entity_id, verse_id FROM entity_mentions m JOIN verses v ON v.id=m.verse_id "
                      "ORDER BY v.ord"):
        ents[eid]["m"].append(vid)
    names = {}
    for e_id, e in ents.items():
        names.setdefault(e_id.split("=")[0], e_id)
    for src, rel, dst in q("SELECT src,rel,dst FROM entity_links"):
        if src in ents:
            ents[src]["l"].append([rel, names.get(dst, dst)])
    dump(f"{out}/ent.json", {k: v for k, v in ents.items() if v["m"]})

    total = sum(os.path.getsize(os.path.join(dp, f)) for dp, _, fs in os.walk(out) for f in fs)
    print("exportado:", round(total / 1e6, 1), "MB")


if __name__ == "__main__":
    main()
