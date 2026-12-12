#!/usr/bin/env python3
"""Construye la base de datos del Cerebro bíblico (SQLite).

Uso: python3 -I build_db.py <dir_raw> <salida.db>

<dir_raw> debe contener:
  step/    clon de github.com/STEPBible/STEPBible-Data (CC BY 4.0)
  scroll/  archivos de github.com/scrollmapper/bible_databases:
           formats/csv/KJV.csv, formats/csv/SpaRV.csv (Reina-Valera 1909),
           sources/extras/cross_references.txt (OpenBible.info, CC BY)
"""
import csv
import glob
import os
import re
import sqlite3
import sys

csv.field_size_limit(10**8)

# (código STEP, nombre en inglés de scrollmapper, código OpenBible, nombre en español, testamento)
BOOKS = [
    ("Gen", "Genesis", "Gen", "Génesis", "AT"), ("Exo", "Exodus", "Exod", "Éxodo", "AT"),
    ("Lev", "Leviticus", "Lev", "Levítico", "AT"), ("Num", "Numbers", "Num", "Números", "AT"),
    ("Deu", "Deuteronomy", "Deut", "Deuteronomio", "AT"), ("Jos", "Joshua", "Josh", "Josué", "AT"),
    ("Jdg", "Judges", "Judg", "Jueces", "AT"), ("Rut", "Ruth", "Ruth", "Rut", "AT"),
    ("1Sa", "I Samuel", "1Sam", "1 Samuel", "AT"), ("2Sa", "II Samuel", "2Sam", "2 Samuel", "AT"),
    ("1Ki", "I Kings", "1Kgs", "1 Reyes", "AT"), ("2Ki", "II Kings", "2Kgs", "2 Reyes", "AT"),
    ("1Ch", "I Chronicles", "1Chr", "1 Crónicas", "AT"), ("2Ch", "II Chronicles", "2Chr", "2 Crónicas", "AT"),
    ("Ezr", "Ezra", "Ezra", "Esdras", "AT"), ("Neh", "Nehemiah", "Neh", "Nehemías", "AT"),
    ("Est", "Esther", "Esth", "Ester", "AT"), ("Job", "Job", "Job", "Job", "AT"),
    ("Psa", "Psalms", "Ps", "Salmos", "AT"), ("Pro", "Proverbs", "Prov", "Proverbios", "AT"),
    ("Ecc", "Ecclesiastes", "Eccl", "Eclesiastés", "AT"), ("Sng", "Song of Solomon", "Song", "Cantares", "AT"),
    ("Isa", "Isaiah", "Isa", "Isaías", "AT"), ("Jer", "Jeremiah", "Jer", "Jeremías", "AT"),
    ("Lam", "Lamentations", "Lam", "Lamentaciones", "AT"), ("Ezk", "Ezekiel", "Ezek", "Ezequiel", "AT"),
    ("Dan", "Daniel", "Dan", "Daniel", "AT"), ("Hos", "Hosea", "Hos", "Oseas", "AT"),
    ("Jol", "Joel", "Joel", "Joel", "AT"), ("Amo", "Amos", "Amos", "Amós", "AT"),
    ("Oba", "Obadiah", "Obad", "Abdías", "AT"), ("Jon", "Jonah", "Jonah", "Jonás", "AT"),
    ("Mic", "Micah", "Mic", "Miqueas", "AT"), ("Nam", "Nahum", "Nah", "Nahúm", "AT"),
    ("Hab", "Habakkuk", "Hab", "Habacuc", "AT"), ("Zep", "Zephaniah", "Zeph", "Sofonías", "AT"),
    ("Hag", "Haggai", "Hag", "Hageo", "AT"), ("Zec", "Zechariah", "Zech", "Zacarías", "AT"),
    ("Mal", "Malachi", "Mal", "Malaquías", "AT"),
    ("Mat", "Matthew", "Matt", "Mateo", "NT"), ("Mrk", "Mark", "Mark", "Marcos", "NT"),
    ("Luk", "Luke", "Luke", "Lucas", "NT"), ("Jhn", "John", "John", "Juan", "NT"),
    ("Act", "Acts", "Acts", "Hechos", "NT"), ("Rom", "Romans", "Rom", "Romanos", "NT"),
    ("1Co", "I Corinthians", "1Cor", "1 Corintios", "NT"), ("2Co", "II Corinthians", "2Cor", "2 Corintios", "NT"),
    ("Gal", "Galatians", "Gal", "Gálatas", "NT"), ("Eph", "Ephesians", "Eph", "Efesios", "NT"),
    ("Php", "Philippians", "Phil", "Filipenses", "NT"), ("Col", "Colossians", "Col", "Colosenses", "NT"),
    ("1Th", "I Thessalonians", "1Thess", "1 Tesalonicenses", "NT"),
    ("2Th", "II Thessalonians", "2Thess", "2 Tesalonicenses", "NT"),
    ("1Ti", "I Timothy", "1Tim", "1 Timoteo", "NT"), ("2Ti", "II Timothy", "2Tim", "2 Timoteo", "NT"),
    ("Tit", "Titus", "Titus", "Tito", "NT"), ("Phm", "Philemon", "Phlm", "Filemón", "NT"),
    ("Heb", "Hebrews", "Heb", "Hebreos", "NT"), ("Jas", "James", "Jas", "Santiago", "NT"),
    ("1Pe", "I Peter", "1Pet", "1 Pedro", "NT"), ("2Pe", "II Peter", "2Pet", "2 Pedro", "NT"),
    ("1Jn", "I John", "1John", "1 Juan", "NT"), ("2Jn", "II John", "2John", "2 Juan", "NT"),
    ("3Jn", "III John", "3John", "3 Juan", "NT"), ("Jud", "Jude", "Jude", "Judas", "NT"),
    ("Rev", "Revelation of John", "Rev", "Apocalipsis", "NT"),
]
EN2STEP = {b[1]: b[0] for b in BOOKS}
OB2STEP = {b[2]: b[0] for b in BOOKS}
STEP_CODES = {b[0] for b in BOOKS}

SCHEMA = """
CREATE TABLE books(code TEXT PRIMARY KEY, ord INT, name_es TEXT, name_en TEXT, testament TEXT);
CREATE TABLE verses(id TEXT PRIMARY KEY, book TEXT, chapter INT, verse INT, ord INT,
                    kjv TEXT, rv1909 TEXT, rvr1960 TEXT);
CREATE TABLE words(id INTEGER PRIMARY KEY, verse_id TEXT, pos INT, lang TEXT,
                   surface TEXT, translit TEXT, strong TEXT, strong_all TEXT, morph TEXT,
                   gloss_en TEXT, gloss_es TEXT, root TEXT, editions TEXT, in_kjv_text INT);
CREATE TABLE lexicon(strong TEXT PRIMARY KEY, base TEXT, lemma TEXT, translit TEXT, lang TEXT,
                     morph TEXT, gloss TEXT, definition TEXT);
CREATE TABLE entities(id TEXT PRIMARY KEY, type TEXT, name TEXT, description TEXT,
                      strongs TEXT, first_ref TEXT);
CREATE TABLE entity_mentions(entity_id TEXT, verse_id TEXT, name_form TEXT, strong TEXT);
CREATE TABLE entity_links(src TEXT, rel TEXT, dst TEXT);
CREATE TABLE edges(id INTEGER PRIMARY KEY, src TEXT, dst TEXT, dst_end TEXT, type TEXT,
                   source TEXT, evidence TEXT, certainty REAL, votes INT);
"""
INDEXES = """
CREATE INDEX w_verse ON words(verse_id);
CREATE INDEX w_strong ON words(strong);
CREATE INDEX w_root ON words(root);
CREATE INDEX em_ent ON entity_mentions(entity_id);
CREATE INDEX em_verse ON entity_mentions(verse_id);
CREATE INDEX el_src ON entity_links(src);
CREATE INDEX e_src ON edges(src);
CREATE INDEX e_dst ON edges(dst);
CREATE INDEX e_type ON edges(type);
"""


def norm_strong(s):
    s = s.strip().upper()
    m = re.match(r"([HG])0*(\d+)([A-Z]?)$", s)
    if not m:
        return s
    return f"{m.group(1)}{int(m.group(2)):04d}{m.group(3)}"


def base_strong(s):
    m = re.match(r"([HG]\d{4})", s)
    return m.group(1) if m else s


def load_texts(db, raw):
    order = {b[0]: i for i, b in enumerate(BOOKS)}
    for i, b in enumerate(BOOKS):
        db.execute("INSERT INTO books VALUES(?,?,?,?,?)", (b[0], i + 1, b[3], b[1], b[4]))
    texts = {}
    for col, fn in (("kjv", "KJV.csv"), ("rv1909", "SpaRV.csv")):
        with open(os.path.join(raw, "scroll/formats/csv", fn), encoding="utf-8") as f:
            for row in csv.DictReader(f):
                code = EN2STEP[row["Book"]]
                vid = f"{code}.{int(row['Chapter'])}.{int(row['Verse'])}"
                texts.setdefault(vid, {"book": code, "ch": int(row["Chapter"]), "v": int(row["Verse"])})
                texts[vid][col] = row["Text"].strip()
    rows = []
    for vid, t in texts.items():
        ordv = order[t["book"]] * 1_000_000 + t["ch"] * 1000 + t["v"]
        rows.append((vid, t["book"], t["ch"], t["v"], ordv, t.get("kjv"), t.get("rv1909"), None))
    db.executemany("INSERT INTO verses VALUES(?,?,?,?,?,?,?,?)", rows)
    return set(texts)


REF_RE = re.compile(r"^([1-3A-Za-z]{3})\.(\d+)\.(\d+)")


def english_ref(field, nt):
    """Devuelve la referencia en versificación KJV."""
    head = field.split("#")[0]
    m = REF_RE.match(head)
    if not m:
        return None
    book, ch, v = m.group(1), int(m.group(2)), int(m.group(3))
    if nt:  # TAGNT: NRSV primero; la KJV va entre corchetes [c.v]
        k = re.search(r"\[(\d+)\.(\d+)\]", head)
        if k:
            ch, v = int(k.group(1)), int(k.group(2))
    if v == 0:  # títulos de los salmos: la KJV los imprime antes del v.1
        v = 1
    return f"{book}.{ch}.{v}"


def load_hebrew(db, raw, verse_ids):
    files = sorted(glob.glob(os.path.join(raw, "step/Translators Amalgamated OT+NT/TAHOT *.txt")))
    rows, missing, pos = [], set(), {}
    for fn in files:
        with open(fn, encoding="utf-8") as f:
            for line in f:
                if not re.match(r"^[1-3A-Za-z]{3}\.\d+\.\d+[^\t]*#\d+", line):
                    continue
                c = line.rstrip("\n").split("\t")
                vid = english_ref(c[0], nt=False)
                if vid not in verse_ids:
                    missing.add(vid)
                    continue
                kind = c[0].split("=")[-1] if "=" in c[0] else ""
                pos[vid] = pos.get(vid, 0) + 1
                dstr = c[4] if len(c) > 4 else ""
                main = re.search(r"\{([HG]\d+[A-Za-z]?)\}", dstr)
                main_s = norm_strong(main.group(1)) if main else None
                allst = [norm_strong(x) for x in re.findall(r"H\d+[A-Za-z]?", dstr)]
                if not main_s and allst:
                    main_s = next((s for s in allst if int(s[1:5]) < 9000), allst[0])
                morph = c[5] if len(c) > 5 else ""
                lang = "arc" if morph.startswith("A") else "heb"
                root = c[8].split("_")[0] if len(c) > 8 and c[8] else (main_s or "")
                rows.append((vid, pos[vid], lang, c[1].replace("/", "").replace("\\", ""), c[2],
                             main_s, " ".join(allst), morph, c[3], None, norm_strong(root) if root else None,
                             kind, 1 if kind.startswith(("L", "Q", "R")) else 0))
    db.executemany("INSERT INTO words(verse_id,pos,lang,surface,translit,strong,strong_all,morph,"
                   "gloss_en,gloss_es,root,editions,in_kjv_text) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
    return len(rows), missing


def load_greek(db, raw, verse_ids):
    files = sorted(glob.glob(os.path.join(raw, "step/Translators Amalgamated OT+NT/TAGNT *.txt")))
    rows, missing, pos = [], set(), {}
    for fn in files:
        with open(fn, encoding="utf-8") as f:
            for line in f:
                if not re.match(r"^[1-3A-Za-z]{3}\.\d+\.\d+[^\t]*#\d+", line):
                    continue
                c = line.rstrip("\n").split("\t")
                vid = english_ref(c[0], nt=True)
                if vid not in verse_ids:
                    missing.add(vid)
                    continue
                kind = c[0].split("=")[-1]
                gm = re.match(r"(.*?)\s*\((.*)\)\s*$", c[1])
                surface, translit = (gm.group(1), gm.group(2)) if gm else (c[1], "")
                sg = c[3].split("=", 1)
                strong = norm_strong(sg[0]) if sg else None
                morph = sg[1] if len(sg) > 1 else ""
                pos[vid] = pos.get(vid, 0) + 1
                in_kjv = 1 if "K" in kind.upper() else 0
                rows.append((vid, pos[vid], "grc", surface, translit, strong, strong, morph, c[2],
                             c[8] if len(c) > 8 else None, strong, kind, in_kjv))
    db.executemany("INSERT INTO words(verse_id,pos,lang,surface,translit,strong,strong_all,morph,"
                   "gloss_en,gloss_es,root,editions,in_kjv_text) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)", rows)
    return len(rows), missing


def load_lexicons(db, raw):
    n = 0
    for fn, lang in (("TBESH", "heb"), ("TBESG", "grc")):
        path = glob.glob(os.path.join(raw, f"step/Lexicons/{fn} *.txt"))[0]
        with open(path, encoding="utf-8") as f:
            for line in f:
                if not re.match(r"^[HG]\d{4}", line):
                    continue
                c = line.rstrip("\n").split("\t")
                if len(c) < 8:
                    continue
                key = norm_strong(c[1].split("=")[0])
                lg = "arc" if c[5].startswith("A:") else lang
                db.execute("INSERT OR IGNORE INTO lexicon VALUES(?,?,?,?,?,?,?,?)",
                           (key, base_strong(key), c[3], c[4], lg, c[5], c[6], c[7]))
                n += 1
    return n


def load_proper_names(db, raw, verse_ids):
    path = glob.glob(os.path.join(raw, "step/Proper Nouns/TIPNR *.txt"))[0]
    etype, cur = None, None
    ents = mentions = links = 0
    with open(path, encoding="utf-8") as f:
        lines = f.read().split("\n")
    started = False
    for line in lines:
        line = line.rstrip("\r")
        if line.startswith("$=========="):
            started = True
            t = line.split("\t")[0]
            etype = "persona" if "PERSON" in t else "lugar" if "PLACE" in t else "otro"
            cur = None
            continue
        if not started or not line.strip():
            continue
        c = line.split("\t")
        if re.match(r"^[^\s–@$][^\t]*@[1-3A-Za-z]{3}\.\d+\.\d+[^\t]*=", c[0]) and etype in ("persona", "lugar"):
            uid = c[0].strip()
            name = uid.split("@")[0]
            first = REF_RE.match(uid.split("@")[1])
            desc = c[1].strip() if len(c) > 1 else ""
            strongs = uid.split("=")[-1]
            db.execute("INSERT OR IGNORE INTO entities VALUES(?,?,?,?,?,?)",
                       (uid, etype, name, desc, strongs,
                        f"{first.group(1)}.{first.group(2)}.{first.group(3)}" if first else None))
            cur = uid
            ents += 1
            if etype == "persona":
                for idx, rel in ((2, "padre_madre"), (3, "hermano"), (4, "conyuge"), (5, "hijo")):
                    if len(c) > idx:
                        for d in re.findall(r"[^,+]+@[1-3A-Za-z]{3}\.\d+\.\d+-?[1-3A-Za-z]{0,3}", c[idx]):
                            db.execute("INSERT INTO entity_links VALUES(?,?,?)", (uid, rel, d.strip()))
                            links += 1
            continue
        if cur and c[0].startswith("–") and len(c) > 4:
            sig = c[0].lstrip("– ").strip()
            if sig in ("Total",):
                continue
            form = c[3].strip()
            strong = norm_strong(re.split(r"[«=]", c[2])[0]) if c[2] else None
            refcol = next((x for x in c[4:6] if REF_RE.match(x.strip())), "")
            for r in refcol.split(";"):
                m = REF_RE.match(r.strip())
                if not m:
                    continue
                vid = f"{m.group(1)}.{int(m.group(2))}.{int(m.group(3)) or 1}"
                if vid in verse_ids:
                    db.execute("INSERT INTO entity_mentions VALUES(?,?,?,?)", (cur, vid, form, strong))
                    mentions += 1
    return ents, mentions, links


def parse_ob(ref):
    m = re.match(r"^([1-3]?[A-Za-z]+)\.(\d+)\.(\d+)$", ref)
    if not m or m.group(1) not in OB2STEP:
        return None
    return f"{OB2STEP[m.group(1)]}.{int(m.group(2))}.{int(m.group(3))}"


def load_xrefs(db, raw, verse_ids):
    path = os.path.join(raw, "scroll/sources/extras/cross_references.txt")
    rows = []
    with open(path, encoding="utf-8") as f:
        next(f)
        for line in f:
            c = line.rstrip("\n").split("\t")
            if len(c) < 3:
                continue
            src = parse_ob(c[0])
            parts = c[1].split("-")
            dst = parse_ob(parts[0])
            dst_end = parse_ob(parts[1]) if len(parts) > 1 else None
            if src not in verse_ids or dst not in verse_ids:
                continue
            votes = int(c[2])
            # certeza orientativa: votos comunitarios, no prueba textual
            cert = max(0.0, min(1.0, votes / 50.0))
            rows.append((src, dst, dst_end, "referencia_cruzada",
                         "OpenBible.info (votos de lectores; CC BY)",
                         "Referencia cruzada propuesta por lectores; sin justificación textual todavía",
                         round(cert, 3), votes))
    db.executemany("INSERT INTO edges(src,dst,dst_end,type,source,evidence,certainty,votes) "
                   "VALUES(?,?,?,?,?,?,?,?)", rows)
    return len(rows)


def main():
    raw, out = sys.argv[1], sys.argv[2]
    if os.path.exists(out):
        os.remove(out)
    db = sqlite3.connect(out)
    db.executescript(SCHEMA)
    verse_ids = load_texts(db, raw)
    print("versículos:", len(verse_ids))
    n, miss = load_hebrew(db, raw, verse_ids)
    print("palabras hebreo/arameo:", n, "refs sin versículo KJV:", len(miss), sorted(miss)[:10])
    n, miss = load_greek(db, raw, verse_ids)
    print("palabras griego:", n, "refs sin versículo KJV:", len(miss), sorted(miss)[:10])
    print("entradas de léxico:", load_lexicons(db, raw))
    print("personas/lugares, menciones, vínculos:", load_proper_names(db, raw, verse_ids))
    print("referencias cruzadas:", load_xrefs(db, raw, verse_ids))
    db.executescript(INDEXES)
    db.commit()
    db.execute("VACUUM")
    db.close()


if __name__ == "__main__":
    main()
