# Forkful: a ReciMe-style recipe app

Forkful is an installable web app (PWA) that copies ReciMe's core features. You can save recipes from social media and websites, cook step by step, plan the week, and shop from a grocery list sorted by aisle. The app runs in the browser and saves recipes on your device. There is no build step or Forkful account. Optional video analysis uses Google Gemini.

## Features

| ReciMe feature | Forkful |
| --- | --- |
| Import from Instagram / TikTok / YouTube / Facebook / Pinterest / websites | Paste a link, use **Paste what you copied**, or share it to the installed app (Android share target). Recipe sites are read from their schema.org data. TikTok captions and YouTube descriptions can be parsed into ingredients and steps. With video imports enabled, YouTube links go directly to the video model. Instagram captions are read from the post's public embed page; public Facebook posts from Facebook's embed page. |
| Videos without captions | Share a public YouTube Short or use **＋ → Analyze video** with a link or clip. Gemini reads the visuals and audio. Review any missing amounts and save the draft. |
| Screenshots of posts | Share a screenshot to the installed app (Android), or pick one under **Scan a screenshot or photo**. Text is read on the device, with dark-mode screenshots inverted first, and social-app clutter ("Liked by…", "View all comments", usernames) is removed before parsing. This works even when a post can't be read from its link. |
| When a link can't be read | The error screen offers **Use the caption we found** (when part of a caption came through), **Scan a screenshot of the caption**, **Find a matching recipe** and **Paste the caption instead**, plus a **Details** list of every attempt that can be copied for troubleshooting. **Find a matching recipe** searches a free recipe database by dish name and shows photos, so you can pick the one that looks like the post. The original link is kept in the recipe's notes. There's also a Google search button and a box to paste the recipe link you find. Search is also available from the ＋ menu as **Find by dish name**. |
| Recipe search | **Search recipes** (＋ menu, or from a Discover search) finds pages on cooking websites, loads each one in the background and shows cards with photo, rating and time; one tap saves the full recipe. Classic recipes from TheMealDB show underneath. In Chrome on Android, **Share → Forkful** on any recipe page saves it too. |
| My Kitchen | Groceries → **My kitchen** keeps what's in the fridge, freezer and pantry. Type items ("2 lb chicken, milk"), tap common staples, or **Put away** checked groceries. Each item gets a guessed location and use-by date (editable), and anything to use soon is flagged. |
| What can I make? | Ranks your recipes, Forkful's and Discover's (plus recipes looked up by your main ingredients) by how much you already have. It shows what's missing and adds it to the shopping list in one tap. "Assume I have the basics" covers salt, pepper, oil, sugar and spices. |
| Plan my meals | Suggests 3, 5 or 7 dinners from your kitchen, using food that's about to go off first and not repeating the same protein. It adds them to the meal plan and the missing ingredients to the list. Also on the Plan tab. |
| Stretch & prep | Use-it-up tips for anything expiring (freeze it, what to cook) and batch-prep projects built from what you have (freezer burritos, soup, fried rice, egg muffins, smoothie packs…) with how long they keep. Save any as a recipe. These are rule-based suggestions. |
| Discover rows | Rows of real recipes (Crock Pot, Italian, Chicken, Mexican, Air fryer, Pasta, Soups and more) that refresh every week, with a "New picks" button. Most come from TheMealDB; Crock Pot, Air fryer, Soups and One-pan search cooking websites and work best with the import server. |
| Import from captions & notes | Paste any text. The parser finds the title, servings, times, ingredients, steps and hashtags, even in one-line captions. |
| Scan recipes from photos | Text is read on the device with Tesseract.js, then parsed the same way as pasted text. |
| Recipe library & cookbooks | Search across titles, ingredients and tags. Sort by recent, A–Z, quickest or most cooked. Includes favorites and custom cookbooks with emoji covers. |
| Recipe page | Change servings, switch between original, US and metric units, tick off ingredients you have, rate the recipe, add notes and log each time you cook it. |
| Cook mode | One step per screen, with swipe and arrow-key navigation. Each step shows the ingredients it uses. Durations in a step become timer buttons. The screen stays awake (Wake Lock). |
| Timers | Several timers can run at once in a floating tray. When one ends you get a sound, vibration and a notification. |
| Nutrition | Uses the source's nutrition data when available. Otherwise it's estimated per serving from the ingredient list. |
| Meal planner | Weekly calendar with breakfast, lunch, dinner and snack slots, plus free-text notes. One tap adds the week's ingredients to the grocery list. |
| Grocery list | Matching items are merged with unit conversion (2 tbsp + 1 cup butter = 1⅛ cups). Items are grouped by aisle or by recipe. You can check items off, share the list and add items by hand. |
| Discover | A built-in feed of recipes with categories and a recipe of the day. |
| Offline & install | A service worker keeps a copy of the app for offline use. It loads fresh files when online, so updates show up right away. It can be installed to the home screen on iOS and Android. |
| Backup | Export or import all data as JSON. Supports light and dark themes. |

## Import YouTube Shorts and saved videos

**With a video connection**, share a public Short to Forkful on Android, paste its link under **＋ → Paste a link**, or choose **＋ → Analyze video**. A connected YouTube import sends the canonical watch URL as video input to Gemini. Forkful requests two frames per second plus audio across the clip. It can miss quick cuts, labels and spoken measurements. Review the ingredient list, times, temperatures and notes before tapping **Save**. If servings are unknown, Forkful scales by batch.

### Connect once on a trusted device

1. Open **Profile → Video imports → Manage** or [open video settings](https://anickerson0321-tech.github.io/forkful/?video=setup).
2. As an eligible adult developer, create a separate Gemini-only key in [Google AI Studio](https://aistudio.google.com/apikey). Use a free-tier project with billing disabled to avoid charges. Google may require verification. See [pricing](https://ai.google.dev/gemini-api/docs/pricing) and [terms](https://ai.google.dev/gemini-api/terms).
3. Paste the key into Forkful. Select **Keep connected on this device** for future Android shares. Otherwise the connection lasts only for this open page. Tap **Connect Gemini**. This checks model access without analyzing a video.
4. **Disconnect** in video settings to clear the connection. Revoke the key in AI Studio if needed.

Forkful sends the key in a request header only to Google's Gemini API. It never belongs in the repository, a link or a recipe backup. The remember option encrypts the key in IndexedDB using a non-exportable browser key. Scripts on the same web origin can still use this connection. Use a separate restricted key on a trusted device and origin. For a shared service, keep operator credentials on an authenticated server.

**For private or unlisted links and other platforms**, select a clip you can share under **＋ → Analyze video → Choose a video file**. Supported clips include MP4, MOV and WebM. Keep clips within 3 minutes and 300 MB. Clips over 14 MB are compressed locally at playback speed on supported browsers. Keep the app open. If your phone cannot shrink the file, use a smaller clip. An Android share temporarily stages the file in the device’s share cache. Forkful clears that entry when it receives the file. Confirm before upload. No clip goes into saved recipes or backups.

Google can review free-tier inputs and outputs to improve its products. Avoid sensitive clips. Link analysis uses Google's [public YouTube preview](https://ai.google.dev/gemini-api/docs/video-understanding#youtube) and depends on access, availability and quota.

**Without a connection**, Forkful still tries the creator's written description through the regular import path. If it lacks ingredients or steps, choose **Analyze the video**. You can also select **Read the written description only** in the video panel. No video analysis uses public HTML relays.

## Plan when to start cooking

Open a recipe and tap **Ready by**, or choose it from a recipe’s menu in **Plan**. Choose a serving date and time. Forkful reads recipe timing and instructions on this device and proposes a schedule. For a slow cooker, switch between available Low and High times. It uses the longer end of ranges and selects High if Low would start in the past. Check the preview, especially for overlapping steps. Missing prep defaults to a labeled 15-minute estimate. Use **Adjust times & reminders** to change any duration or add a check.

For older imports of [Kitchen Momy's shepherd’s pie soup](https://www.kitchenmomy.com/crockpot-shepherds-pie-soup/), missing timing can be filled from the published instructions, including browning and the final High stage.

The timeline shows when to start. You can add a halfway reminder and a named check before cooking ends. **Set reminders** saves one schedule per recipe on this device. Reopen **Ready by** to replace or cancel it.

Keep Forkful open for alerts. Your phone may suspend the app in the background. **Download calendar** creates an .ics file with future reminders. Import it into your calendar and verify its alerts. Changes in Forkful do not update previously imported calendar entries.

## Run it

```bash
# from the repository root
python3 -m http.server 8000
# open http://localhost:8000/
```

The app uses ES modules, so it has to be served over HTTP. Opening `index.html` straight from disk won't work. Every push to `main` publishes it with GitHub Pages (`.github/workflows/pages.yml`) at `https://<user>.github.io/forkful/`.

## Tests

```bash
node --test tests/*.test.mjs
```

The tests cover ingredient parsing, scaling, unit and temperature conversion, durations and timers, caption parsing, schema.org extraction, aisle sorting, grocery merging and the nutrition estimate. Video tests simulate provider responses and verify media requests, output validation, cancellation and handling of missing details.

## Notes and limits

- **Recipe pages with no structured data** are read from common recipe-card markup, and as a last resort through the `r.jina.ai` reader's text version of the page.
- **Link imports need a relay for most sites.** Most sites don't allow a browser page on another domain to read them (CORS), so the app first tries a direct fetch. If that fails, it tries three free public services at the same time (`r.jina.ai`, `api.codetabs.com`, `api.allorigins.win`) and uses whichever answers first. These services only see the link being imported. You can turn this off under **Profile → Import helper**.
- **Facebook and Instagram often hide posts from logged-out visitors**, and the public relays get the login page. The most reliable route for those is a screenshot of the caption. Setting up the optional import server (below) improves link imports.

## Optional: your own import server

`worker/import-server.js` is a small [Cloudflare Worker](https://workers.cloudflare.com/) (the free plan is plenty) that fetches pages for the app. Unlike the browser, it can identify itself the way link-preview crawlers do (which social sites often answer with a public post's caption), follow Facebook share links to the post, and retry as a normal browser. It only accepts requests from the Forkful site.

It also makes recipe-site imports (Allrecipes and similar sites block the free public relays) and recipe search much more reliable.

**One click:** [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/anickerson0321-tech/forkful/tree/main/worker) — sign up or log in, connect GitHub when asked, and deploy. Then paste the worker's address (like `https://forkful-import.yourname.workers.dev`) into Forkful → **Profile → Your import server** and tap **Test**.

**By hand:**
1. Sign up at [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) (free).
2. Go to **Workers & Pages → Create → Create Worker**, give it a name such as `forkful-import`, and click **Deploy**.
3. Click **Edit code**, delete everything, paste in the contents of `worker/import-server.js` (Profile → **Copy server code** copies it), and click **Deploy**.
4. Copy the worker's address into Forkful → **Profile → Your import server** and tap **Test**.

If you host Forkful somewhere other than `anickerson0321-tech.github.io`, add that address to `ALLOWED_ORIGINS` at the top of the worker.
- **Recipe search** uses [TheMealDB](https://www.themealdb.com/)'s free API (about 300 recipes, mostly classic dishes). The public test key is meant for personal and educational use.
- **Photo scanning** loads Tesseract.js from jsDelivr the first time it's used, so the first scan needs a connection.
- **Data lives in `localStorage`** on each device. Use Export/Import backup to move it between devices.

## Code layout

```
forkful/
  index.html            app shell + tab bar
  css/app.css           styles (light/dark tokens)
  js/parse.js           pure parsing/formatting (ingredients, units, captions, schema.org, aisles, nutrition)
  js/store.js           state + localStorage persistence
  js/import.js          link import, OCR, image compression
  js/video*.js          video input, Gemini requests, connection settings and draft review
  js/samples.js         built-in recipes + starter library
  js/kitchen.js         My Kitchen: storage guesses, use-by dates, recipe matching, plan and prep ideas
  js/discover.js        Discover rows (weekly picks) and recipes-by-ingredient lookups
  js/app.js             routing, views, cook mode, timers, sheets
  sw.js                 offline cache + Android share target (links, text, screenshots, videos)
  worker/               optional Cloudflare Worker import server
  manifest.webmanifest  PWA manifest (icons, share target, shortcuts)
  tests/                node:test unit tests
```
