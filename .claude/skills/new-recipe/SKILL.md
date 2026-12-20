---
name: new-recipe
description: Draft a new recipe for the collection in the house format. Use when asked to add, write or generate a new recipe or dish.
---

# New recipe

**Main rule: always the most traditional, authentic version of the dish** — the way it is cooked in its
region of origin, with its characteristic ingredients and technique. No modern shortcuts, fusion twists or
"easy" adaptations. Anything non-traditional is either left out or marked `(Not Traditional)`; variations go in Notes.

1. Read `FORMAT.md`. Look at 2 recent `format: current` recipes of the same cuisine in `recipes/` for tone and amounts.
2. Check the dish is not already in `recipes/` (search titles, `native` and `also_known_as`). If it is, say so and stop.
3. Research the most traditional version of the dish (regional origin, characteristic ingredients and technique).
   Prefer sources from the cuisine itself. Keep the source links for `## Sources`.
4. Write `recipes/<slug>.md` from `templates/recipe.md`:
   - `title` in English (or the name it is known by) + `native` in the native script, no romanization.
     If the title is a foreign name (Pad Kra Pao), add `also_known_as: [English Name]` and make the first Notes line `- English Name: ...`.
   - Meat as `Animal (Cut)(Details)(lb / kg)(Preparation)`, e.g. `Chicken (Thigh)(Boneless)(3 lb / 1.4 kg)(Diced)`; grams under 1 kg.
   - `servings: 6-8` for dishes unless the dish is naturally single-serve; scale everything to it.
   - `status: active`, `format: current`, fill every metadata field you can (`meat`, `cut`, `methods`, `region` and `country` from `tools/taxonomy.py`, `style` when the dish belongs to a regional style, `influences` for hybrid dishes).
   - Ingredients grouped (main, marinade, sauce, spices, garnish, served with...), each tagged `[protein]`, `[carb]`, `[produce]` or untagged pantry. Inside each group: protein first, then carbs, then produce, then pantry.
   - Instructions: numbered, short, no filler; heat level and time, temperatures as `375°F (190°C)`; every ingredient with its amount in lowercase.
   - Non-traditional items marked `(Not Traditional)`; optional items `(Optional)`.
   - `## Notes`: no empty bullets (the owner adds notes from the site editor). You may add one line on traditional variations only if useful.
5. Run `python tools/check.py recipes/<slug>.md` and fix every ERROR and warning that applies.
6. Run `python tools/build.py`. Report the file path and anything you were unsure about (amounts, authenticity choices).
