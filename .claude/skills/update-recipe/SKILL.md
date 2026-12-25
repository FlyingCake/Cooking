---
name: update-recipe
description: Bring an older recipe (format legacy) up to the current house format without losing the owner's content. Use when asked to update, clean up or reformat a recipe.
---

# Update an older recipe

1. Read `FORMAT.md` and the recipe file. Also read any file for it in `review/other-versions/`.
2. Keep every ingredient, quantity, step and note the owner wrote. Do not change the cooking unless asked.
3. Fix the format:
   - Add `servings` (ask if it can't be inferred from quantities; dishes default to the amounts as written), `methods`.
   - Rewrite ingredient lines as `Name (Quantity)(Preparation)`, Capitalized, units spelled out. Inside each group order protein, carbs, produce, pantry.
   - Meat as `Animal (Cut)(Details)(lb / kg)(Preparation)`: `Chicken Thighs (2 lb / 900 g)` becomes `Chicken (Thigh)(2 lb / 900 g)`. Grams under 1 kg.
   - Missing quantities: suggest them in your reply, do not silently invent them. List any you added in your reply.
   - Instruction amounts in lowercase; shorten wordy steps.
   - Sections in order: Ingredients, Instructions, Notes, Related Recipes, Sources, Picture, Cooking Process.
4. Set `format: current` once `python tools/check.py <file>` shows no ERROR.
5. Show the owner a short summary of what changed.
