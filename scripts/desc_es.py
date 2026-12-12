"""Traduce al español las descripciones breves de personas y lugares (TIPNR).

Las descripciones siguen unos pocos patrones ("Man living at the time of the
Patriarchs", "Gibeah= near Jerusalem (...)"), así que se traducen con reglas y un
vocabulario fijo. Lo que no encaja en ningún patrón se deja como está.
"""
import re

ROLES = {
    "Man": "Hombre", "Woman": "Mujer", "Woman (?)": "Mujer (?)", "People": "Pueblo", "King": "Rey",
    "Queen": "Reina", "Priest": "Sacerdote", "High Priest": "Sumo sacerdote", "Prophet": "Profeta",
    "Prophetess": "Profetisa", "Levite": "Levita", "Judge": "Juez", "Warrior": "Guerrero",
    "Warriors": "Guerreros", "Singer": "Cantor", "Governor": "Gobernador", "Ruler": "Gobernante",
    "Prince": "Príncipe", "Pharaoh": "Faraón", "Emperor": "Emperador", "Apostle": "Apóstol",
    "Giant": "Gigante", "Tetrarch": "Tetrarca", "Ethnarch": "Etnarca", "Ammonite": "Amonita",
    "Moabite": "Moabita", "Edomite": "Edomita", "Egyptian": "Egipcio", "Syrian": "Sirio",
    "Canaanite": "Cananeo", "Midianite": "Madianita", "Ishmaelite": "Ismaelita", "Persian": "Persa",
    "Arabian": "Árabe", "Babylonian official": "Funcionario babilonio", "Moabite warrior": "Guerrero moabita",
    "Warrior Ammonite": "Guerrero amonita", "Father of an apostle": "Padre de un apóstol",
}
REL = {
    "adversary": "adversario", "compatriot": "compatriota", "compatriots": "compatriotas", "uncle": "tío",
    "brother": "hermano", "son": "hijo", "daughter": "hija", "father": "padre", "mother": "madre",
    "nephew": "sobrino", "warrior": "guerrero", "wife": "esposa", "husband": "esposo", "relative": "pariente",
    "servant": "siervo", "sister": "hermana",
}
ERAS = {
    "the Patriarchs": "los patriarcas", "Egypt and Wilderness": "Egipto y el desierto",
    "Egypt and Wilderness and Conquest": "Egipto, el desierto y la conquista", "Conquest": "la conquista",
    "United Monarchy": "la monarquía unida", "Divided Monarchy": "el reino dividido",
    "United Monarchyand Divided Monarchy": "la monarquía unida y el reino dividido",
    "Exile and Return": "el exilio y el regreso", "the New Testament": "el Nuevo Testamento",
    "New Testament": "el Nuevo Testamento",
}
WORDS = {
    "Valley": "Valle", "Gate": "Puerta", "Brook": "Arroyo", "Sea": "Mar", "Hall": "Sala", "Tower": "Torre",
    "Mount": "Monte", "Pool": "Estanque", "Wilderness": "Desierto", "Town": "Pueblo", "Region": "Región",
    "River": "Río", "Spring": "Fuente", "Well": "Pozo", "Plain": "Llanura", "Field": "Campo", "Hill": "Collado",
}


def unnamed(s):
    s = s.strip()
    m = re.match(r"unnamed (older |younger )?(father|husband|daughter|wife|son)( of (.+))?$", s)
    if not m:
        return s.replace("daughter of", "hija de")
    rel = {"father": "padre", "husband": "esposo", "daughter": "hija", "wife": "esposa", "son": "hijo"}[m.group(2)]
    age = {"older ": " mayor", "younger ": " menor"}.get(m.group(1) or "", "")
    return f"{rel}{age} sin nombre" + (f" de {m.group(4)}" if m.group(4) else "")


def role_es(r):
    if r in ROLES:
        return ROLES[r]
    m = re.match(r"^(.+?)'s? (\w+)$", r)
    if m and m.group(2) in REL:
        return f"{REL[m.group(2)].capitalize()} de {m.group(1)}"
    return r


def translate(d):
    if not d:
        return d
    m = re.match(r"^(.*?) living at the time of (.*?)(?: +- +(.*))?$", d)
    if m:
        era = ERAS.get(m.group(2).strip(), m.group(2))
        r = role_es(m.group(1))
        verb = "vivieron" if r.split()[0].endswith("s") and r not in ("Mujer (?)",) and not r.startswith(("Faraón", "Rey", "Juez")) and m.group(1).split()[0].endswith("s") and m.group(1) not in ROLES or m.group(1) in ("Warriors", "People") else "vivió"
        out = f"{r} que {verb} en tiempos de {era}".replace(" de el ", " del ")
        return out + (f" ({unnamed(m.group(3))})" if m.group(3) else "")
    m = re.match(r"^(.*?) living before Israel's Monarchy$", d)
    if m:
        return f"{role_es(m.group(1))} que vivió antes de la monarquía de Israel"
    m = re.match(r"^(.*?) living at the time before the Flood$", d)
    if m:
        return f"{role_es(m.group(1))} que vivió antes del diluvio"
    m = re.match(r"^(.*?) living in (.*)$", d)
    if m:
        return f"{role_es(m.group(1))} que vivió en {m.group(2)}"
    m = re.match(r"^(.*?)\s*= (near|in) (.*?)\s*\(.*\)$", d) or re.match(r"^(.*?)\s*= (near|in) (.*)$", d)
    if m:
        return f"{place_es(m.group(1))}, {'cerca de' if m.group(2) == 'near' else 'en'} {place_es(m.group(3))}"
    m = re.match(r"^(.*?) from or of (.*)$", d)
    if m:
        return f"{role_es(m.group(1))} de {m.group(2)}"
    m = re.match(r"^(.*?) from (.*)$", d)
    if m:
        return f"{role_es(m.group(1))} de {m.group(2)}"
    return place_es(d)


def place_es(s):
    s = re.sub(r"_(\d)$", "", s.strip())
    s = re.sub(r"^Mount ", "monte ", s)
    m = re.match(r"^(\w+) of (?:the )?(.+)$", s)
    if m and m.group(1) in WORDS:
        return f"{WORDS[m.group(1)]} de {m.group(2)}"
    m = re.match(r"^(.+)_(\w+)$", s)
    if m and m.group(2) in WORDS:
        return f"{WORDS[m.group(2)]} {m.group(1)}"
    return s
