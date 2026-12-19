# Recipes

My recipe collection: one Markdown file per recipe in `recipes/`, published as a website.

| | |
|---|---|
| Add a recipe | Ask Claude Code: "add Massaman Curry" (uses `.claude/skills/new-recipe`) |
| Update an old recipe | "update jambalaya to the current format" |
| Format rules | [`FORMAT.md`](FORMAT.md) |
| Check formatting | `python tools/check.py` (`--all` lists every old-format recipe) |
| Build the site | `python tools/build.py` then open `dist/index.html` through a local server: `python -m http.server -d dist` |
| Publish | push to `main`; GitHub Actions builds and deploys to GitHub Pages |

`tools/import_docx.py` was the one-time import from the Google Docs exports and the Dish Summary sheet.
The site also writes `dish-summary.csv`, a spreadsheet version of the index generated from the recipe files.
