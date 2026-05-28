Sequence and Graph diagrams in your markdown files!
=========================

`mermaid-filter` is a pandoc filter that adds support for [mermaid](https://github.com/mermaid-js/mermaid) syntax diagrams in markdown.

Write your diagrams in fenced code blocks as usual like this:

    ~~~mermaid
    sequenceDiagram
        Alice->>John: Hello John, how are you?
        John-->>Alice: Great!
    ~~~


and get this in rendered doc <img
src="https://cdn.rawgit.com/raghur/mermaid-filter/master/img/diagram-1.svg"
width="100%"/>

Installation and usage
---------------------

1. `npm install -g https://github.com/jesset/mermaid-filter.git#beautiful-mermaid-integration`
2. To convert your markdown file `something.md` into `something.html`, use `pandoc -t html -F mermaid-filter -o something.html something.md`

**WINDOWS** - you need `mermaid-filter.cmd` in the line above

**Windows 8.1** - On windows 8.1, `mermaid-filter.cmd` fails - apparently due to change in how the CMD.exe works
for subprocesses? - see this [issue thread](https://github.com/jgm/pandoc/issues/3458).
You have to edit the globally installed `mermaid-filter.cmd` located in `c:\users\<username>\AppData\Roaming\npm`
to use `~dp$PATH:0`.
Unfortunately, you will need to do this each time you install/update mermaid-filter since it overwrites the cmd file.

Attributes
--------------------

You have a couple of formatting options via attributes of the fenced code block to control the rendering

Note that to specify options in attribtues, you need to use the curly braces syntax and have the `.mermaid` class attached.
Admittedly, this is uglier than the earlier syntax on top - but that's how Pandoc wants it.

    // saves generated diagram in the img subfolder of the current working dir

    ```{.mermaid loc=img}
    // Your diagram code here
    ```


| Option Name | default value | env var | Notes|
|-------------|---------------|---------|------|
|   `caption` |             | `MERMAID_FILTER_CAPTION`| Sets `alt=` attribute on the image|
| `format`    | png         | `MERMAID_FILTER_FORMAT` | Allowed - `svg`, `ascii`|
| `width`     | 800           | `MERMAID_FILTER_WIDTH`  ||
| `theme`     | default       | `MERMAID_FILTER_THEME`  |Corresponds to `--theme`  flag of mermaid.cli; with `renderer=beautiful`, also accepts [beautiful-mermaid theme names](#beautiful-mermaid-renderer)|
|`background` | `white`       | `MERMAID_FILTER_BACKGROUND` |Correponds to `--backgroundColor` flag of mermaid.cli|
| `filename`  | NA            | `MERMAID_FILTER_FILENAME`| Takes precedence |
| `loc`| `inline` | `MERMAID_FILTER_LOC`| inline - generates a data url; `imgur` - uploads to imgur; `loc=anythingelse` saves images to folder `anythingelse`
| `scale` | 1|`MERMAID_FILTER_SCALE`| |
| `imageclass` ||`MERMAID_FILTER_IMAGECLASS`| |
| `renderer` | `mmdc` | `MERMAID_FILTER_RENDERER`| `mmdc` (default, requires Puppeteer/Chromium) or `beautiful` (pure JS, no browser needed) |
| `font` | `Inter, system-ui, sans-serif` | `MERMAID_FILTER_FONT`| Font family for `renderer=beautiful` SVG output (used by rsvg-convert); must be installed on the system |

### beautiful-mermaid Renderer

Set `renderer=beautiful` to use the [beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid) renderer instead of mmdc. This avoids the Puppeteer/Chromium dependency entirely for supported diagram types.

    ```{.mermaid renderer=beautiful}
    graph TD; A-->B
    ```

**Supported diagram types**: flowchart, stateDiagram, sequenceDiagram, classDiagram, erDiagram, xychart-beta

**Unsupported types** (gantt, pie, mindmap, timeline, gitGraph, etc.) automatically fall back to mmdc.

**Theme mapping**: mmdc theme names are mapped to beautiful-mermaid themes:
- `default` → `zinc-light`
- `dark` → `zinc-dark`
- `forest` → `nord`
- `neutral` → `zinc-light`

You can also use any beautiful-mermaid theme name directly (e.g., `theme=tokyo-night`, `theme=dracula`, `theme=github-dark`).

**Available themes**: `zinc-light`, `zinc-dark`, `tokyo-night`, `tokyo-night-storm`, `tokyo-night-light`, `catppuccin-mocha`, `catppuccin-latte`, `nord`, `nord-light`, `dracula`, `github-light`, `github-dark`, `solarized-light`, `solarized-dark`, `one-dark`

**SVG → PDF workflow**: When `format=svg` and `loc=inline` (default), the filter writes SVG files and converts them to PDF via `rsvg-convert` so that `pandoc` can use `\includegraphics` for LaTeX/PDF output. Install `rsvg-convert` (e.g., `brew install librsvg`) for best results; if unavailable, the SVG file path is used directly (which requires the `svg` LaTeX package).

### ASCII Output

Set `format=ascii` to render diagrams as ASCII/Unicode text instead of images. This requires `renderer=beautiful` (set automatically).

    ```{.mermaid format=ascii}
    graph TD; A-->B
    ```

This outputs a code block with `ascii-mermaid` class, suitable for terminal-friendly documentation.

You can also specify an ID to be applied to the rendered image. This may be useful to use [`pandoc-crossref`](https://github.com/lierdakil/pandoc-crossref) or similar packages to reference your diagrams, for example:

    ```{.mermaid #fig:example}
    // Your diagram code here
    ```

    This text has a reference @fig:example which is automatically inserted.

The `title` attribute is set to `fig:` by if the id specified starts with `fig:`

(Note that `pandoc-crossref` will automatically find and use the `caption=` option. Also note that the order of applying the filters matters - you must apply `mermaid-filter` *before* `pandoc-crossref` so that `pandoc-crossref` can find the images.)

JSON and CSS configuration
---------------------------

Mermaid cli allows you to specify additional options in a json configuration file and a css file. `mermaid-filter`
will look in the current working directory for `.mermaid-config.json` and `.mermaid.css` and if found, pass them in to
mermaid cli.

Puppeteer Configuration - `mermaid-filter` will look in the current working directory for a `.puppeteer.json` and pass it
on to mermaid cli (`-p` option of mmdc)if found
