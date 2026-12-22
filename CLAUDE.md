# Recipe collection

Personal recipe collection. One Markdown file per recipe in `recipes/`; the website is built from them.

- **New recipes are always the most traditional, authentic version of the dish** (regional ingredients and technique; non-traditional items marked `(Not Traditional)`).
- **Format rules: read `FORMAT.md` before writing or editing any recipe.** It wins over anything else.
- New recipe: follow `.claude/skills/new-recipe/SKILL.md`.
- Update an old (`format: legacy`) recipe: follow `.claude/skills/update-recipe/SKILL.md`.
- After any change: `python tools/check.py <file>` must report no ERROR, then `python tools/build.py`.
- Never invent personal notes. Notes the owner wrote are kept word for word (spelling fixes only).
- Images live in `recipes/images/` (JPEG, max 1400 px).
- Not recipes: `glossary.md` (ingredient and product definitions), `to-do.md` (the To Do page: dishes still to write up),
  `notes/` (kitchen notes such as the cast iron seasoning log, hidden on the site for now).
- A glossary entry with a picture is shown automatically on every recipe that lists it ("Ingredient Picture", see `FORMAT.md`). Never write that section in a recipe.
- Several versions of one dish are separate files with a `variant:` label (e.g. jambalaya-cajun / jambalaya-creole).
