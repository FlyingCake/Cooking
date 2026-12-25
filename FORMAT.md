# Recipe format

Every recipe is one Markdown file in `recipes/`, named after the dish in lowercase with hyphens
(`rogan-josh.md`). The file has two parts: a metadata block at the top (between `---` lines) and the
recipe itself. The website, the index and the checker all read these files, so the format matters.

## 1. Metadata (top of the file)

```yaml
---
title: Rogan Josh                 # English / common name
native: रोगन जोश                   # name in the dish's own language and script. No romanization.
description: Kashmiri Lamb Curry With Aromatic Whole Spices   # Title Case, one line
servings: 6–8                     # always present for dishes (use `yield:` instead for sauces, spice blends)
methods: [Stovetop]               # Stovetop, Oven, Pressure Cooker, Slow Cooker, Tagine, Grill, Air Fryer, No-Cook
region: South Asian               # broad region, set by the country (see tools/taxonomy.py)
country: India                    # country most associated with the dish (where it was created)
style: Kashmiri                   # optional: regional style, only where it matters (Sichuan, Cantonese, Punjabi, Cajun, Lombardy)
# influences: [India]            # optional, hybrid dishes only: countries of the cuisines it draws on
# tags: [Curry]                  # main dishes: dish family, shown on the page and in the Tags filter (list below)
type: Dish                        # Dish, Side, Salad, Sauce, Condiment, Dressing, Broth, Base, Spice Blend, Bread, Breakfast, Appetizer, Dessert, Dip
meat: Lamb                        # no longer shown: the site's Protein tags come from the red [protein] ingredient lines
alternative: Goat                 # optional: alternative protein
cut: Lamb Shoulder                # optional: cut used
complete: false                   # true = reviewed, complete recipe (shown as a green Yes)
# photo: <slug>-1.jpg           # optional: header photo from recipes/images/
# header: <slug>-1.jpg 50% 45%  # optional: real photo blurred behind the page header; the two numbers pick the part to show (across, down)
format: current                   # current = follows this guide; legacy = older recipe still to update
status: active                    # active (shown on the site, the default) or inactive (hidden: incomplete or not in use)
variant: Mom's Classic            # optional: when the same dish has several versions (Cajun / Creole, Ttukbaegi / Pan)
---
```

Dish tags (`tags`): one of these for a main dish, two only when both really fit (Boeuf Bourguignon: Stew, Braise). Sides, salads and sauces need none.
Bake, Braise, Curry, Fried, Grill (grilled and barbecued dishes, whatever is in `methods`), Handheld (burgers, sandwiches, tacos, wraps, pizza), Noodles, Pasta, Pie, Rice Dish, Roast (roasts and pulled meat),
Skillet, Stew, Stir-Fry, Tagine. The list is `DISH_TAGS` in `tools/taxonomy.py`; a new tag also needs an icon in `site/icons/`.

Classification rule: `region` > `country` > `style`. Every recipe gets a real country, never "Multiethnic" or "N/A".
A hybrid dish takes the country where it was created and lists its source cuisines in `influences`
(Chicken Tikka Masala: `country: United Kingdom`, `style: Scottish`, `influences: [India]`; Egg Roll Bowl: `country: United States`, `influences: [China]`).
Influences make the dish show up under those countries too. Country names are written out in full (United States, United Kingdom, South Korea). Countries and their regions are listed in `tools/taxonomy.py`;
add a new country there before using it. The checker reports a country that is missing or a region that doesn't match.

Title rule: the page shows `title (native)`, e.g. **Bibimbap (비빔밥)**, **Cuban Picadillo (Picadillo A La Cubana)**.
Leave `native` out when the dish has no separate native name (Hamburger).
When the native name is in the Latin alphabet (Spanish, Italian, Somali, Indonesian, Vietnamese...), the title is the English name alone
and the original name goes only in `native`, so it is not shown twice: **Somali Green Chili Sauce (Basbaas)**, not
`Basbaas (Somali Green Chili Sauce)`. If the original is often typed without accents (Nuoc Cham), add that spelling to `also_known_as`
so links and search still find it. Keep the original as the title only when it is the English name too (Cassoulet, Paella).
When the title itself is a foreign name (Pad Kra Pao, Oi Muchim), put the English translation in
`also_known_as: [Thai Basil Stir-Fry]` so search finds it. Do not add an `English Name:` line to `## Notes`.

## 2. Recipe body

```markdown
## Ingredients

- [protein] Lamb (Shoulder)(2.5 lb / 1.1 kg)(Cut Into 1-Inch Cubes)
- [carb] Basmati Rice (3 Cups)
- [produce] Garlic (6–8 Cloves)(Minced)
- Mustard Oil (⅓ Cup) / Vegetable Oil (⅓ Cup)

### Whole Spices

- Green Cardamom Pods (6)
- Cinnamon Stick (1)

## Instructions

1. Pat the lamb dry and season with salt (2 teaspoons).
2. Heat the oil (⅓ cup) over medium-high heat until it smokes, then lower to medium.

## Notes

- Personal notes go here.

## Sources

- [Video or article title](https://...)
```

### Ingredient colours (shopping categories)

| Tag | Colour | Use for |
|---|---|---|
| `[protein]` | red | meat, fish, seafood, eggs when they are the main protein, tofu |

The Protein filter and column are built from the red lines: every alternative on a line counts
(`Ground Beef (800 g) / Ground Pork (800 g)` gives both Beef and Pork). Tofu is always `[protein]`.
| `[carb]` | orange | rice, noodles, bread, tortillas, pasta, couscous, potatoes when they are the starch |
| `[produce]` | green | fresh vegetables, fresh herbs, fresh fruit, fresh garlic/ginger/chili |
| *(no tag)* | purple | pantry: spices, sauces, oils, stock, dairy, canned goods |

### Ingredient lines

- `Ingredient Name (Quantity)(Preparation)(More Details)`; each piece in its own parentheses.
- Meat and fish: the animal first, then the cut and details in parentheses, then the weight:
  `Lamb (Shoulder)(2.5 lb / 1.1 kg)(Cubed)`, `Chicken (Thigh)(Boneless)(Skinless)(3 lb / 1.4 kg)(Bite-Sized Pieces)`.
- Everything is Capitalized (Title Case), including units.
- Volumes and counts are spelled out in full: `(1 Cup)`, `(2 Tablespoons)`, `(½ Teaspoon)`, `(6 Cloves)`, `(1 Can / 400 ml)`.
- Weights always give pounds then metric, abbreviated: `(3 lb / 1.4 kg)`. Under 1 kg use grams: `(1.5 lb / 680 g)`.
- Use fractions characters: ½ ⅓ ⅔ ¼ ¾ ⅛, never typed `1/2` or `1 1/2` (write `1½`).
- Kitchen measures and counts never use decimals: `(1½ Tablespoons)`, not `(1.5 Tablespoons)`; `2½–3 hours`, not `2.5 to 3 hours`.
  Decimals are only for weights and metric amounts: `(2.5 lb / 1.1 kg)`, `(1.5 kg)`, `(1.2 L)`.
- Mixed amounts have no space: `1½`, not `1 ½`.
- Units are spelled out in full (Cup, Tablespoon, Teaspoon, Clove...), Capitalized in the ingredient list and lowercase in the steps.
  Singular for 1 or less (`1 Cup`, `½ Teaspoon`), plural above 1 (`1½ Cups`, `1–2 Tablespoons`).
- Metric and weight units are abbreviated and lowercase: `lb`, `oz`, `g`, `kg`, `ml`, `cl`; litres are `L`. Never Pound, Ounce, mL, KG or Liters.
- The amount always goes in parentheses after the name: `Mayonnaise (½ Cup)`, not `½ cup mayonnaise`.
- A range is written once with its unit at the end: `(300–500 g)`, `(¼–½ Cup)`, not `(300 g-500 g)` or `(¼ Cup to ½ Cup)`.
- Every range uses an en dash `–` with no spaces, never a hyphen `-`: `(2–3 Cups)`, `(1.5–2 kg)`, `20–35 minutes`, `servings: 6–8`.
  The hyphen is only for joining words: `Bite-Sized`, `2-inch pieces`.
- Alternatives on the same line with ` / ` (it always means OR): `Lamb Stock (2–3 Cups) / Water (2–3 Cups)`.
  Separate lines mean AND.
- An ingredient named like a recipe in the collection (Couscous, Dashi, Chicken Stock) links to that recipe.
  Write `Plain X` when the basic product is meant, not the recipe: `Plain Couscous` is not linked.
- Mark optional or non-traditional items: `(Optional)`, `(Not Traditional)`.
- **Order inside every group: protein (red) first, then carbs (orange), then fresh produce (green), then pantry (purple).**
- Group with `###` subheadings when it helps: Marinade, Sauce, Spices, Toppings, Sides & Garnishes...
  Garnishes, sides and anything served with the dish always go in one group named `### Sides & Garnishes` (never Garnish, Side, Sides or Served With).
- No blank lines between ingredients inside a group.
- Fresh vs dried: the plain name means fresh (`Thyme (3 Sprigs)`, `Ginger (1 Tablespoon)(Grated)`); dried is always
  written `Dried X` (`Dried Oregano (1 Teaspoon)`, `Dried White Beans (500 g)`).
  The site's Herbs filter relies on this: it counts `Thyme` but not `Dried Thyme` (list of herbs: `HERB_WORDS` in `tools/build.py`).
- Singular or plural follows the quantity: `Onion (1)`, `Onions (2)`, `Green Onions` when there is no count.

### Standard names and spelling

- Canadian spelling: colour, flavour.
- Use: Sichuan (not Szechuan), Jalapeño, Gruyère, Napa Cabbage, Makrut Lime Leaves, Sambal Oelek, Avocados, Candlenuts,
  Five-Spice Powder, Green Onions (not scallions), Shaoxing Wine, Doubanjiang (Chili Bean Paste), Garlic (6 Cloves).
- Thai recipes (`country: Thailand`) use `Thai Oyster Sauce`, never plain `Oyster Sauce`.
- Thai recipes name fresh chilies `Thai Red Chilies` or `Thai Green Chilies` (`Thai Red Chili (1)` for one), never plain `Red Chili`,
  `Red Thai Chilies` or a chili without its colour. Dried chilies, flakes, powder and pastes keep their own names.
  `tools/check.py` reports both Thai rules as errors.
- Tamarind is listed the same way in every recipe: the weight of pressed block to use, then its approximate spoon measure
  (about 15 g per packed tablespoon, 5 g per teaspoon), plus `(Optional)` when it is, and nothing else:
  `Tamarind Paste (57 g / 4 Tablespoons)`, `Tamarind Paste (15 g / 1 Tablespoon)(Optional)`. The water, straining and yield go in a `### Tamarind Preparation` group that opens
  the instructions and starts with the same weight; the main steps only add the prepared paste.
  Ratio: 15 g of block and 2 tablespoons of boiling water make about 2 tablespoons of paste. `tools/check.py` reports a different format as an error.
- Ingredients and products that need explaining go in `glossary.md`.

### Ingredient pictures (automatic)

- The site ends a recipe with an "Ingredient Picture" section ("Ingredient Pictures" when there are several) when its
  ingredient list names a product that has a picture in `glossary.md`. Never write this section in the recipe file.
- To add a product: save its picture in `recipes/images/` as `product-<name>.jpg`, then give it a `###` entry in
  `glossary.md` with `![](recipes/images/product-<name>.jpg)` under the heading. The entry's "Used in" list is automatic too.
- An ingredient that has a glossary entry, with or without a picture, also gets a small book tag: hovering it shows the entry, clicking
  it opens the glossary.
- An ingredient matches when it is the entry's title, with or without words before it such as a brand (but not `Dried` or `Ground`;
  a one-word title must be the whole name), or is exactly one of
  the names on its `- Also called:` line or in the title's brackets.
  Add any other name recipes use for the same product there.
- Product pictures are square. To replace one, save it under a new file name (`-2`) so browsers do not keep the old one.

### Instructions

- Numbered, short, in cooking order. No filler, no explanations of basics.
- Every listed ingredient is used in the instructions, and nothing is used that isn't listed.
- Every ingredient mentioned carries its amount, in lowercase: `add the garlic (6 cloves) and ginger (1 tablespoon)`.
- Temperatures: Fahrenheit first, Celsius in brackets, with the degree sign: `375°F (190°C)`, ranges `400–425°F (200–220°C)`.
  Oven temperatures round to the nearest 5°C; internal (meat, fish) temperatures to the nearest degree.
- Give heat level and time where it matters: `over medium heat for 8–10 minutes (until deep golden)`.
- Use `###` subheadings for separate components (`### Raita`, `### Rice`).

### Notes and Sources

- Notes: personal tips, what to change next time, serving ideas. Bulleted.
- Sources: links to the videos or articles the recipe came from.
  Another version worth trying goes under its own `### Alternative Recipe` subheading at the end of Sources.
- Optional extra sections: `## Related Recipes` (other recipes in the collection to serve with it), `## Picture`, `## Cooking Process`.
- `## Cooking Process`: the owner's own photos of the dish being made, step by step, in cooking order. It is always the last section,
  after `## Picture` when the recipe has one (the site also shows it after the automatic ingredient pictures). One picture per line, saved in `recipes/images/` as `<slug>-process-1.jpg`, `<slug>-process-2.jpg`...:
  `![](images/beef-sirloin-in-cream-sauce-process-1.jpg)`. Only the owner's photos go here; leave the section out when there are none.
- A photo taken by someone else needs a free license (CC0, public domain, CC BY or CC BY-SA). For CC BY and CC BY-SA, put the credit under the picture:
  `Photo by [Author](link to the photo page), [CC BY 2.0](link to the license), resized.`
- Link to another recipe in the collection with its file name: `[Oi Muchim (오이무침)](cucumber-salad.md)`.

## 3. Defaults for new recipes

**Most important: the most traditional and authentic version of the dish is always the main preference.**

- Batch size 6–8 servings for dishes (sauces/condiments use `yield:`).
- The most traditional version of the dish; non-traditional additions are marked `(Not Traditional)` or left out.
- Practical kitchen measurements; no unnecessary metric conversions outside meat and fish.
