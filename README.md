# Lewis & Hayley's Kitchen 🍲

Our weekly meal plan and a recipe catalogue that grows over time. It's a static site (plain HTML, CSS and JavaScript, with no build step), hosted on GitHub Pages.

- **This week** (`#/`): the week that contains today, with today's dinner at the top and today highlighted. It moves on by itself every day, and switches to the new week on Sunday.
- **Any week** (`#/week/<date>`): previous and next weeks, through the links under the plan
- **All recipes** (`#/recipes`): every recipe we've ever added, with search
- **Recipe** (`#/recipe/<slug>`): ingredients with tick boxes, the method and notes
- **Cook mode** (`#/cook/<slug>`): one step at a time in big text, timers, and the screen kept awake

Light and dark mode follow your phone or computer's setting.

## Run locally

```sh
python3 -m http.server
```

Then open <http://localhost:8000>. Opening `index.html` directly from your files won't work, because the browser blocks loading the JSON that way.

## Deploy (GitHub Pages)

1. Push to `main`.
2. Go to the repo's **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, then **`main`** and **`/ (root)`**, and click Save.
4. The site goes live at `https://<user>.github.io/<repo>/` within a minute or two.

The empty `.nojekyll` file tells GitHub to serve the files as they are.

## Planning a new week

All the content is data, so you don't need to touch any code. You can add next week's plan as early as you like: the site keeps showing the current week until Sunday.

### 1. Add any new recipes to `data/recipes.json`

**Never delete recipes.** This file is the catalogue: old recipes stay so they can be reused. Add new ones to the end of the list (watch the commas between entries):

```json
{
  "slug": "beef-lasagne",
  "title": "Beef lasagne",
  "emoji": "🍝",
  "description": "One-line summary.",
  "servings": 4,
  "time_minutes": 60,
  "ingredients": [
    { "item": "Beef mince", "qty": "500g" }
  ],
  "steps": [
    { "text": "Brown the mince for 5 minutes.", "timer_seconds": 300 },
    { "text": "A step with no timer." }
  ],
  "notes": ["Anything worth remembering."]
}
```

- `slug` is the recipe's ID and appears in its link: lowercase words joined with hyphens, and unique.
- `timer_seconds` is optional. Steps that have one get a timer button in cook mode.
- Optionally add `"hue": 200` (a number from 0 to 359) to choose the card colour. Otherwise a colour is picked from the slug.

### 2. Add a new file `data/weeks/<sunday>.json`

Name the file after the Sunday the week starts, e.g. `data/weeks/2026-12-20.json`. **Don't edit or delete old week files.** They're the archive, and the site uses the date to choose which one to show.

```json
{
  "week_of": "2026-12-13",
  "prep_notes": ["Batch-cook reminders, freezer/defrost tips…"],
  "days": [
    { "date": "2026-12-13", "dinner": "beef-lasagne", "dinner_label": null, "lunch": null, "note": null },
    { "date": "2026-12-14", "dinner": null, "dinner_label": "🍕 Takeaway", "lunch": "Lasagne (leftovers)", "lewis_lunch": "Chicken wrap", "note": "Hayley working" }
  ]
}
```

- Weeks run Sunday to Saturday. `week_of` and the file name are both that Sunday's date, in the format `YYYY-MM-DD`.
- `dinner` is a recipe slug, or `null` for a night with no recipe (then `dinner_label` is shown instead).
- `lunch` is Hayley's work lunch, or `null` on her days off.
- `lewis_lunch` (optional) is Lewis's lunch, or `null`/left out on days he doesn't need one.
- If a `dinner` slug isn't in `recipes.json` yet, the card shows a ⚠️ warning so you notice.

Ingredient tick boxes reset automatically when a new week starts.

## Good to know

- **Ingredient ticks** are saved in each browser (phone and laptop keep their own). They reset each Sunday, or when you tap *Untick all*.
- **Timers** keep running when you change step or leave cook mode. Running timers show in a small tray at the bottom of the screen, and survive a page refresh. When a timer finishes, the site beeps and the phone vibrates where supported (iPhones don't support vibration from websites). Keep the phone's silent switch off to hear the beep.
- **Keeping the screen on** uses the Screen Wake Lock API (iOS Safari 16.4+ and Chrome). In browsers without it, the screen simply sleeps as normal.
- **Offline:** a small service worker (`sw.js`) caches the site after your first visit. It always tries the network first, so changes show up straight away.
- **Add to Home Screen:** in Safari, tap Share, then *Add to Home Screen*, to open the site like an app.

## Files

```
index.html          page shell
css/styles.css      all styling (light and dark)
js/app.js           data loading, router, the week, catalogue and recipe pages
js/cook-mode.js     cook mode, timers, wake lock
js/shared.js        shared helpers (ingredient ticks, formatting)
data/recipes.json   recipe catalogue (only ever add to it)
data/weeks/*.json   one plan per week, named after its Sunday (only ever add to it)
sw.js               offline cache
.nojekyll           tells GitHub Pages to serve the files as they are
```
