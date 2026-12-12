# Cerebro bíblico

Herramienta personal de estudio bíblico: un grafo de conocimiento de toda la Biblia, a nivel de versículo y de palabra en el idioma original. Toda conexión debe poder justificarse con el propio texto bíblico (sola Scriptura).

## Paso 1: base de datos (`cerebro.db`, SQLite)

| Tabla | Contenido | Filas |
|---|---|---|
| `books` | 66 libros (código, nombre en español e inglés, AT/NT) | 66 |
| `verses` | Todos los versículos, versificación KJV, con texto KJV y Reina-Valera 1909. Columna `rvr1960` reservada para una copia con licencia | 31.102 |
| `words` | Cada palabra hebrea, aramea y griega: forma original, transliteración, número Strong extendido, raíz, morfología, glosa en inglés (y en español en el NT), edición del texto | 447.743 |
| `lexicon` | Léxico breve de Strong extendido (hebreo, arameo y griego) | 22.717 |
| `entities` | Personas y lugares con nombre propio | 4.135 |
| `entity_mentions` | Versículos donde se nombra cada persona o lugar | 33.050 |
| `entity_links` | Parentescos (padres, hermanos, cónyuges, hijos) | 9.470 |
| `edges` | Conexiones entre versículos, con tipo, fuente, evidencia y certeza. Por ahora solo las referencias cruzadas de lectores | 344.798 |

`words.in_kjv_text = 1` marca las palabras del texto que siguieron los traductores de la KJV/Reina-Valera (Textus Receptus en el NT; qere en el AT).

## Construir

```
python3 -I scripts/build_db.py <dir_raw> cerebro.db
```

`<dir_raw>` contiene `step/` (clon de STEPBible-Data) y `scroll/` (archivos de scrollmapper/bible_databases indicados en el script). Tarda unos 7 segundos.

## Fuentes y licencias

- Hebreo/arameo (TAHOT, códice de Leningrado), griego (TAGNT), léxicos TBESH/TBESG y nombres propios TIPNR: STEPBible.org, CC BY 4.0. De TIPNR solo se toman nombres, referencias y parentescos; no se usan sus resúmenes narrativos.
- KJV y Reina-Valera 1909: dominio público (scrollmapper/bible_databases).
- Referencias cruzadas: OpenBible.info, CC BY. Son votos de lectores, no prueba textual; quedan marcadas así hasta justificarlas.
