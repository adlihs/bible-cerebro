#!/usr/bin/env python3
"""Glosas en español para el hebreo y el arameo, tomadas de la propia Reina-Valera 1909.

Uso: python3 -I align_es.py cerebro.db

Alinea cada raíz hebrea/aramea (número Strong) con las palabras de la RV1909 en los
mismos versículos (modelo IBM 1, aprendizaje no supervisado). Para cada palabra se
elige la palabra de la RV1909 de ese versículo que mejor le corresponde. Así la glosa
española refleja cómo tradujo la Reina-Valera esa palabra en ese lugar.
Prefijos y sufijos (y, el, en, a, de, mi, tu, su…) se glosan con una tabla fija.
"""
import collections
import re
import sqlite3
import sys
import unicodedata

PRE = {"H9001": "y", "H9002": "y", "H9003": "en", "H9004": "como", "H9005": "a", "H9006": "de",
       "H9007": "que", "H9009": "el", "H9010": "el", "H9011": "a"}
SUF = {"H9020": "mi", "H9021": "tu", "H9022": "tu", "H9023": "su (de él)", "H9024": "su (de ella)",
       "H9025": "nuestro", "H9026": "vuestro", "H9027": "vuestro", "H9028": "su (de ellos)",
       "H9029": "su (de ellas)", "H9030": "me", "H9031": "te", "H9032": "te", "H9033": "lo",
       "H9034": "la", "H9035": "nos", "H9036": "os", "H9037": "os", "H9038": "los", "H9039": "las",
       "H9040": "yo", "H9041": "tú", "H9042": "tú", "H9043": "él", "H9044": "ella", "H9045": "nosotros",
       "H9046": "vosotros", "H9047": "vosotras", "H9048": "ellos", "H9049": "ellas"}
NULL = "<null>"
STOP = set("y de el la los las del a en que se por con para al lo le les un una unos unas su sus mi mis tu tus "
           "me te nos os e é o ó mas pues como".split())


def key(w):
    w = unicodedata.normalize("NFD", w.lower())
    return "".join(c for c in w if unicodedata.category(c) != "Mn")


def toks(text):
    return re.findall(r"[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+", text or "")


def main():
    db = sqlite3.connect(sys.argv[1])
    rv = dict(db.execute("SELECT v.id, v.rv1909 FROM verses v JOIN books b ON b.code=v.book WHERE b.testament='AT'"))
    words = collections.defaultdict(list)
    for wid, vid, st, sa in db.execute("SELECT id, verse_id, strong, strong_all FROM words "
                                       "WHERE lang!='grc' ORDER BY verse_id, pos"):
        words[vid].append((wid, st, sa))
    corpus = []
    for vid, ws in words.items():
        src = [st for _, st, _ in ws if st and int(st[1:5]) < 9000]
        tgt = [k for k in (key(t) for t in toks(rv.get(vid))) if k not in STOP]
        if src and tgt:
            corpus.append((vid, src + [NULL], tgt))
    def ibm1(pairs, iters=6):
        t = collections.defaultdict(lambda: 1.0)
        for it in range(iters):
            count, total = collections.defaultdict(float), collections.defaultdict(float)
            for src, tgt in pairs:
                for x in tgt:
                    z = sum(t[(x, y)] for y in src)
                    for y in src:
                        c = t[(x, y)] / z
                        count[(x, y)] += c
                        total[y] += c
            t = collections.defaultdict(float, {(x, y): c / total[y] for (x, y), c in count.items()})
        return t
    # en las dos direcciones: p(español|hebreo) y p(hebreo|español)
    t_sh = ibm1([(src, tgt) for _, src, tgt in corpus])
    print("dirección hebreo->español lista")
    t_hs = ibm1([(tgt + [NULL], [h for h in src if h != NULL]) for _, src, tgt in corpus])
    print("dirección español->hebreo lista")
    t = collections.defaultdict(float)
    for (x, y), p in t_sh.items():
        if y != NULL:
            t[(x, y)] = p * t_hs.get((y, x), 0.0)
    # forma escrita más común (con acentos) de cada palabra normalizada
    forms = collections.defaultdict(collections.Counter)
    for txt in rv.values():
        for x in toks(txt):
            forms[key(x)][x.lower()] += 1
    form = {k: c.most_common(1)[0][0] for k, c in forms.items()}
    # mejor traducción por raíz (respaldo)
    best = {}
    for (s, h), p in t_sh.items():
        if h != NULL and p > best.get(h, ("", 0))[1]:
            best[h] = (s, p)
    upd, fallback = [], 0
    for vid, src, tgt in corpus:
        surface = {key(x): x.lower() for x in toks(rv.get(vid))}
        # enlace competitivo: cada palabra española del versículo se asigna a una sola raíz
        lemmas = sorted({h for h in src if h != NULL})
        pairs = sorted(((t.get((x, h), 0), x, h) for h in lemmas for x in set(tgt)), reverse=True)
        chosen, used = {}, set()
        for p, x, h in pairs:
            if p <= 0 or h in chosen or x in used:
                continue
            if t_sh.get((x, h), 0) >= 0.01:
                chosen[h] = x
                used.add(x)
        for wid, st, sa in words[vid]:
            parts = (sa or "").split()
            pre = [PRE[p] for p in parts if p in PRE]
            suf = [SUF[p] for p in parts if p in SUF]
            main = ""
            if st and int(st[1:5]) < 9000:
                if st == "H0853":
                    main = ""  # marca de complemento directo: no se traduce
                elif st in chosen:
                    main = surface.get(chosen[st], chosen[st])
                elif st in best:
                    main = form.get(best[st][0], best[st][0])
                    fallback += 1
            elif st in SUF:
                main, suf = SUF[st], [x for x in suf if x != SUF[st]]
            elif st in PRE:
                main, pre = PRE[st], [x for x in pre if x != PRE[st]]
            g = "/ ".join([*pre, main] if main else pre)
            if suf:
                g = (g + "/ " if g else "") + "/ ".join(suf)
            upd.append((g or None, wid))
    db.executemany("UPDATE words SET gloss_es=? WHERE id=?", upd)
    db.commit()
    print("glosas actualizadas:", len(upd), "con respaldo por raíz:", fallback)


if __name__ == "__main__":
    main()
