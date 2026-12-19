"""Cuisine classification: region > country > optional regional style.

Every recipe has `region` and `country`. `style` is optional (Sichuan, Cantonese, Punjabi, Cajun...).
Hybrid dishes take the country where the dish was created and list the source cuisines' countries
in `influences`, so they also show up under those countries on the site.
Add a new country here (under its region) before using it in a recipe.
"""
REGIONS = {
    'East Asian': ['China', 'Taiwan', 'Japan', 'South Korea', 'North Korea'],
    'Southeast Asian': ['Thailand', 'Vietnam', 'Cambodia', 'Laos', 'Malaysia', 'Singapore', 'Indonesia', 'Philippines', 'Myanmar'],
    'South Asian': ['India', 'Pakistan', 'Bangladesh', 'Sri Lanka', 'Nepal'],
    'Central Asian': ['Uzbekistan', 'Kazakhstan', 'Afghanistan'],
    'Middle Eastern': ['Lebanon', 'Syria', 'Palestine', 'Israel', 'Jordan', 'Turkey', 'Iran', 'Iraq', 'Saudi Arabia', 'Yemen'],
    'North African': ['Morocco', 'Algeria', 'Tunisia', 'Libya', 'Egypt'],
    'Sub-Saharan African': ['Somalia', 'Ethiopia', 'Eritrea', 'Kenya', 'Nigeria', 'Ghana', 'Senegal', 'South Africa'],
    'European': ['France', 'Italy', 'Spain', 'Portugal', 'Greece', 'United Kingdom', 'Ireland', 'Germany', 'Austria', 'Switzerland',
                 'Belgium', 'Netherlands', 'Hungary', 'Czechia', 'Poland', 'Serbia', 'Croatia', 'Romania', 'Ukraine', 'Russia',
                 'Sweden', 'Norway', 'Denmark', 'Finland'],
    'North American': ['United States', 'Canada'],
    'Latin American': ['Mexico', 'Guatemala', 'Peru', 'Brazil', 'Argentina', 'Colombia', 'Venezuela', 'Chile'],
    'Caribbean': ['Cuba', 'Puerto Rico', 'Dominican Republic', 'Jamaica', 'Haiti', 'Trinidad and Tobago'],
    'Oceanian': ['Australia', 'New Zealand'],
}
COUNTRY_REGION = {c: r for r, cs in REGIONS.items() for c in cs}
