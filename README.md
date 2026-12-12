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

## Paso 2: conexiones con ficha de justificación

```
python3 -I scripts/build_edges.py cerebro.db
python3 -I scripts/ficha.py cerebro.db Gen.3.15
```

Cada fila de `edges` tiene `type`, `source` (quién la estableció), `evidence` (JSON con la prueba textual) y `certainty` (0 a 1). La tabla `edge_types` describe cada tipo y si es interpretativo.

| Tipo | Cómo se obtiene | Filas |
|---|---|---|
| `cita` | El NT introduce una frase del AT con fórmula ("it is written", "that it might be fulfilled") y comparte palabras con ese pasaje | 109 |
| `alusion` | El NT repite una frase del AT (6+ palabras en la KJV) sin fórmula | 200 |
| `frase_paralela` | Dos versículos usan la misma secuencia de 3 raíces en hebreo o griego | 23.006 |
| `referencia_cruzada` | Votos de lectores (OpenBible.info), con las raíces compartidas (mismo idioma) o las palabras KJV compartidas (AT↔NT) como evidencia | 344.798 (236.622 con evidencia) |

Las conexiones `literal` y `lexica` (misma palabra o misma raíz) no se guardan: se consultan en vivo en `words`. Las temáticas, proféticas, tipológicas y doctrinales no se generan automáticamente; solo entrarán con evidencia textual explícita.

Límites conocidos: la detección de citas se basa en el texto inglés de la KJV, así que pierde citas muy parafraseadas (por ejemplo Rom 4:3 → Gén 15:6) y a veces propone una fuente alternativa incorrecta; por eso cada una lleva certeza y la frase que la respalda.

## Glosas en español para el AT

```
python3 -I scripts/align_es.py cerebro.db
```

Alinea cada raíz hebrea/aramea con las palabras de la RV1909 del mismo versículo (modelo IBM 1 en ambas direcciones y enlace uno a uno). La glosa española de cada palabra es la palabra con que la RV1909 la traduce en ese lugar; prefijos y sufijos (y, el, en, mi, su…) vienen de una tabla fija. Es automático: la mayoría acierta, pero algunas palabras (sobre todo en arameo y en verbos poco frecuentes) pueden quedar mal. Correr antes de `export_web.py`.

## Paso 3: aplicación web (`web/`)

Página privada en claude.ai: red 3D (3d-force-graph 1.80.2, MIT, en `web/vendor/`), ficha de cada versículo (RV1909, KJV, interlineal original, personas y lugares, conexiones con su justificación), ficha de cada palabra original (definición, apariciones, distribución por sección y autor) y ficha de cada persona o lugar (parentescos, menciones).

```
python3 -I scripts/export_web.py cerebro.db web/data
```

Genera ~78 MB de JSON por libro en `web/data/` (no se sube a git). Las referencias cruzadas con menos de 3 votos se omiten en la aplicación.

## Construir

```
python3 -I scripts/build_db.py <dir_raw> cerebro.db
```

`<dir_raw>` contiene `step/` (clon de STEPBible-Data) y `scroll/` (archivos de scrollmapper/bible_databases indicados en el script). Tarda unos 7 segundos.

## Fuentes y licencias

- Hebreo/arameo (TAHOT, códice de Leningrado), griego (TAGNT), léxicos TBESH/TBESG y nombres propios TIPNR: STEPBible.org, CC BY 4.0. De TIPNR solo se toman nombres, referencias y parentescos; no se usan sus resúmenes narrativos.
- KJV y Reina-Valera 1909: dominio público (scrollmapper/bible_databases).
- Referencias cruzadas: OpenBible.info, CC BY. Son votos de lectores, no prueba textual; quedan marcadas así hasta justificarlas.
