#!/usr/bin/env python3
"""Muestra la ficha de un versículo: texto, palabras originales, personas y lugares,
y sus conexiones con la justificación de cada una.

Uso: python3 -I ficha.py cerebro.db Gen.3.15 [máximo_por_tipo]
"""
import json
import sqlite3
import sys


def main():
    db = sqlite3.connect(sys.argv[1])
    vid = sys.argv[2]
    limit = int(sys.argv[3]) if len(sys.argv) > 3 else 5
    q = lambda s, *a: db.execute(s, a).fetchall()
    v = q("SELECT v.kjv, v.rv1909, b.name_es, v.chapter, v.verse FROM verses v "
          "JOIN books b ON b.code=v.book WHERE v.id=?", vid)
    if not v:
        sys.exit(f"No existe el versículo {vid}")
    kjv, rv, book, ch, vs = v[0]
    print(f"== {book} {ch}:{vs} ==\nRV1909: {rv}\nKJV:    {kjv}\n")
    print("Texto original:")
    for surf, tr, st, gl, es, morph in q(
            "SELECT w.surface, w.translit, w.strong, l.gloss, w.gloss_es, w.morph FROM words w "
            "LEFT JOIN lexicon l ON l.strong=w.strong WHERE w.verse_id=? AND w.in_kjv_text=1 "
            "ORDER BY w.pos", vid):
        print(f"  {surf:<14} {tr:<16} {st or '':<8} {gl or ''}{' / ' + es if es else ''}  [{morph}]")
    ents = q("SELECT DISTINCT e.type, e.name FROM entity_mentions m JOIN entities e ON e.id=m.entity_id "
             "WHERE m.verse_id=?", vid)
    if ents:
        print("\nPersonas y lugares nombrados:", ", ".join(f"{n} ({t})" for t, n in ents))
    names = dict(q("SELECT type, name_es FROM edge_types"))
    print("\nConexiones:")
    for t, n in q("SELECT type, COUNT(*) FROM edges WHERE src=? OR dst=? GROUP BY type "
                  "ORDER BY MIN(CASE type WHEN 'cita' THEN 0 WHEN 'alusion' THEN 1 "
                  "WHEN 'frase_paralela' THEN 2 ELSE 3 END)", vid, vid):
        print(f"\n  {names.get(t, t)} ({n}):")
        for src, dst, dst_end, cert, ev in q(
                "SELECT src, dst, dst_end, certainty, evidence FROM edges WHERE type=? AND (src=? OR dst=?) "
                "ORDER BY certainty DESC LIMIT ?", t, vid, vid, limit):
            other = dst if src == vid else src
            if dst_end and src == vid:
                other += "-" + dst_end.split(".", 1)[1]
            e = json.loads(ev) if ev and ev.startswith("{") else {}
            why = []
            if e.get("formula_introductoria"):
                why.append(f'fórmula "{e["formula_introductoria"]}"')
            if e.get("frase_compartida_kjv"):
                why.append(f'frase "{e["frase_compartida_kjv"]}"')
            if e.get("raices_compartidas"):
                why.append("raíces: " + ", ".join(f'{x["lema"]} {x["strong"]} ({x["glosa"]})'
                                                  for x in e["raices_compartidas"]))
            if e.get("palabras_compartidas_kjv") and not e.get("frase_compartida_kjv"):
                why.append("palabras KJV: " + ", ".join(e["palabras_compartidas_kjv"]))
            if e.get("votos_lectores") is not None:
                why.append(f'{e["votos_lectores"]} votos de lectores')
            print(f"    {other:<16} certeza {cert:.2f}  " + ("; ".join(why) or "sin evidencia textual"))


if __name__ == "__main__":
    main()
