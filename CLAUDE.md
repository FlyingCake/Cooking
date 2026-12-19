# Recipe collection

Personal recipe collection. One Markdown file per recipe in `recipes/`; the website is built from them.

- **Format rules: read `FORMAT.md` before writing or editing any recipe.** It wins over anything else.
- New recipe: follow `.claude/skills/new-recipe/SKILL.md`.
- Update an old (`format: legacy`) recipe: follow `.claude/skills/update-recipe/SKILL.md`.
- After any change: `python tools/check.py <file>` must report no ERROR, then `python tools/build.py`.
- Never invent personal notes. Notes the owner wrote are kept word for word (spelling fixes only).
- Images live in `recipes/images/` (JPEG, max 1400 px).
- Not recipes: `glossary.md` (ingredient and product definitions), `to-try.md` (dishes on the to-do list),
  `notes/` (kitchen notes such as the cast iron seasoning log). They show as their own pages on the site.
- Several versions of one dish are separate files with a `variant:` label (e.g. jambalaya-cajun / jambalaya-creole).
