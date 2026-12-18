# Bynder Image Settings

Written by **Anthony Smith**. Owned by **Capgemini**.

# OVERVIEW

Contentstack custom field for Bynder Universal Compact View. An author picks an asset, places a focal point, and can mirror the image left to right. The field saves one JSON object: the chosen render profile as a snapshot, plus each asset. The website reads that object from the entry and builds Bynder DAT URLs from it.

Use it when image crops should be fixed by a profile (aspect, format, quality) while authors place the focal point and can mirror an image left to right. **Fill** is the only transform. The site chooses the widths. Delivery caps each request so neither side passes `maxDimension` (2000 unless App Configuration sets another limit).

The official Bynder Marketplace app is not required, and this field does not read a sibling Bynder field. App Configuration is not available to the website, so each entry stores the profile it used.

A hosted build is already available at [https://asmith-lyonscg.github.io/contentstack-bynder-app](https://asmith-lyonscg.github.io/contentstack-bynder-app) (no trailing slash). [INSTALLATION](#installation) connects a stack to it. [APP SETTINGS](#app-settings) is the portal and the profile library. [CUSTOM FIELD CONFIGS](#custom-field-configs) is the per-field Config Parameter. [DELIVERY](#delivery) is how a site renders the saved object.

# INSTALLATION

Create a private app in Developer Hub and point it at this app. The sections below are the Developer Hub settings. After the app is installed, set the portal and profiles in [APP SETTINGS](#app-settings), then add the JSON field and an optional [CUSTOM FIELD CONFIGS](#custom-field-configs) parameter.

1. Open **Developer Hub** and create a Standard / private app, or open an existing one.
2. Open **Settings → Basic Information** and set:

   | Field | Value |
   |---|---|
   | Name | `Bynder + Focal Point` |
   | Description | Companion custom field for Bynder fields which lets authors set a focal point and mirror an image left to right, and live-previews the transformed image. |
3. Open **Hosting → Custom Hosting**.
4. Set **App URL** to the hosted build, with no trailing slash:

   `https://asmith-lyonscg.github.io/contentstack-bynder-app`

   A local or self-hosted URL is covered under [Run it locally](#run-it-locally) and [Host on GitHub Pages](#host-on-github-pages). The UI locations stay the same.
5. Add **UI Locations**:

   | Location | Name (suggestion) | Path | Data type |
   |---|---|---|---|
   | Custom Field | Bynder Asset Settings | `/custom-field` | **JSON** |
   | App Configuration | (default) | `/app-configuration` | — |
   | Content Type Sidebar | Bynder field setup | `/content-type-sidebar` | — |
   | JSON RTE | Bynder | `/json-rte.js` | — |

6. Install the app on the stack.
7. Open **App Configuration** and enter the Bynder portal host, then use Contentstack’s **Save**. See [APP SETTINGS](#app-settings).
8. On a content type, add this app’s JSON custom field. Paste a Config Parameter on the field when that field should differ from the app defaults. See [CUSTOM FIELD CONFIGS](#custom-field-configs).
9. On the content type, edit the JSON Rich Text Editor field and choose this app’s plugin, the same way a field selects any other JSON RTE plugin. The toolbar button is titled **Bynder**. The location path is `/json-rte.js`. Opening that URL shows the SystemJS plugin (`System.register`). Enabling the location in App Configuration makes the plugin available to the field. The field still has to select it. The toolbar overflow menu (Divider) is the built-in insert list.

### Open the field guide

The Content Type Sidebar is the field-config guide (examples and the key table). It opens from the content type editor. See [Content Type Sidebar Location](https://www.contentstack.com/docs/developer-hub/content-type-sidebar-location).

1. Open the content type. On the right edge, select the **Apps** icon.

   <img src="assets/content-type-sidebar-location1.jpg" alt="Apps icon on the right edge of the content type" width="50%" />

2. In **Apps**, select this app.

   <img src="assets/content-type-sidebar-location2.jpg" alt="Select the app in the Apps panel" width="50%" />

3. The field guide opens in that panel. The same material is in [CUSTOM FIELD CONFIGS](#custom-field-configs).

   <img src="assets/content-type-sidebar-location3.jpg" alt="Field guide open beside the content type" width="50%" />

Authors sign into Bynder inside Compact View. The field stores one JSON object (`v`, `profile`, `assets`). The Delivery API returns that object on the field’s UID. See [DELIVERY](#delivery).

### Run it locally

Use this while changing the app code. Do not point a production Contentstack app at `localhost` for real authors.

Node.js **22+**, this repo, and Developer Hub access.

```bash
npm install
npm run dev
```

The app is usually at `http://localhost:3000`. In **Hosting → Custom Hosting**, set **App URL** to that URL with no trailing slash. Keep the UI location paths from the table above. Reload the entry editor. The iframe runs this build.

```bash
npm test
npm run typecheck
npm run build
```

`npm run build` writes `dist/` (`404.html`, `.nojekyll`, HTML shells for `/custom-field`, `/app-configuration`, `/content-type-sidebar`, and `/picker`, and `json-rte.js` for the JSON RTE plugin).

```
samples/payload/                 Sample payloads (saved field JSON)
samples/react-handler/           Sample React handler
samples/html-output/             Sample HTML output
src/locations/CustomField/        Custom Field UI
src/locations/AppConfig/          Portal URL, max dimension, render profiles
src/locations/ContentTypeSidebar/ Field Config Parameter guide
src/components/                   Compact picker, crop editor, transform form
src/lib/bynder/                   Parse Compact View JSON and compose DAT URLs
src/delivery/                     Website helper
```

Built from the [Marketplace App Boilerplate](https://github.com/contentstack/marketplace-app-boilerplate) (Vite, React, `@contentstack/app-sdk` ^2.4, `@bynder/compact-view`).

### Host on GitHub Pages

Use this for your own public App URL. Push the repo, then **Settings → Pages → Build and deployment → Source: GitHub Actions**. A push to `main` runs `.github/workflows/pages.yml` and publishes `dist`.

The project site is `https://<user>.github.io/<repo>`. This repo is [https://asmith-lyonscg.github.io/contentstack-bynder-app](https://asmith-lyonscg.github.io/contentstack-bynder-app). Set that as **App URL** with no trailing slash. Contentstack then loads paths such as `https://asmith-lyonscg.github.io/contentstack-bynder-app/custom-field`.

To preview the Pages base locally:

```bash
npm run build:pages
```

```powershell
$env:VITE_BASE_PATH="/contentstack-bynder-app/"; npm run preview
```

Open `/contentstack-bynder-app/`. A custom domain can use base `/` again (leave `VITE_BASE_PATH` unset). GitHub Pages can be iframed by Contentstack. Bitbucket `*.bitbucket.io` sends `X-Frame-Options: DENY` and cannot.

# APP SETTINGS

Open **App Configuration** after the app is installed on the stack. Contentstack’s **Save** stores it. The form sends the configuration as you edit, so there is no second save button inside the form. Per-field overrides, including locking a profile or limiting file types, are [CUSTOM FIELD CONFIGS](#custom-field-configs). A field key replaces the same key from here.

### Bynder portal

**Bynder portal URL** is the portal host, with no `https://`. Example: `acme.getbynder.com`. Saved as `bynderPortalUrl`. Required for Compact View. A field Config Parameter can set the same key for that field only.

### Bynder max dimension

**Bynder max dimension** is `maxDimension` (default `2000`). Bynder returns the original file when a DAT transform is larger than the account limit on either side. Set this to that account limit. The site chooses the request widths. Delivery shrinks any step, keeping its aspect ratio, so neither side passes `maxDimension`. The value is written onto a profile snapshot only when it is not 2000.

### Render profiles

**Render profiles** is a JSON object of named profiles. There is no built-in profile. With none, each asset keeps the aspect ratio of its original pixels (`origWidth` / `origHeight`, reduced, so `4000×3000` becomes `4:3`).

```json
{
  "hero": {
    "name": "Hero",
    "desktop": "16:9",
    "mobile": "4:3",
    "quality": 80,
    "format": "webp"
  },
  "largeHero": {
    "name": "Hero Large",
    "desktop": "21:9",
    "mobile": "4:5"
  }
}
```

- Every profile needs `desktop` and `mobile` aspect ratios (`"W:H"`).
- `name` is optional. It is the label in the dropdown and the crop header, such as `"Hero Large"`. The object key is the id stored on the entry (`profile.id`) and the value used by `profile`, `profiles`, and `defaultProfile`. Without `name`, authors see the key.
- `quality` (1–100) defaults to `80`. `format` (`webp`, `avif`, `jpg`, `png`) defaults to `webp`.
- Keys must be unique, start with a letter, and use letters, numbers, `_`, or `-`. The key `custom` is reserved. Display names must be unique.
- The editor validates as you type and will not save invalid JSON, a duplicate key, a duplicate display name, or an invalid profile.

### Shared profiles asset

Optional. Keep render profiles in one Contentstack JSON asset so every field in the stack reads them from one place. Set **Profiles asset UID** in App Configuration to that asset's UID.

1. In Contentstack, open **Assets** and upload a JSON file, such as `profiles.json`. Use the same object shape as **Render profiles** above.
2. Open the asset and copy its **UID**. Paste it into **Profiles asset UID** on the App Configuration screen, click **Validate**, then **Save**.
3. To change profiles, replace the file on the same asset so its UID stays the same. Then reload the entry. Fields read the asset when the app loads.

Asset profiles merge over the inline **Render profiles**. If a key exists in both, the asset wins. A missing or unreadable asset does not break the field. It keeps the inline profiles and shows a warning. Validate reports why the asset did not load: no UID, a failed lookup, a failed download (including the HTTP status), invalid JSON, or no profiles. The browser must be able to download the file, so check that the asset is publicly downloadable.

> **Example — shared hero profile with a local override:** The asset `profiles.json` holds `{ "hero": { "name": "Hero", "desktop": "16:9", "mobile": "4:3" } }`. Inline App Configuration holds `"largeHero"` plus a `"hero"` with `"desktop": "2:1"`. The app uses the asset's `hero` (16:9) and the inline `largeHero`, because the asset wins on matching keys.

Authors do not type a width, height, aspect, format, or quality. The profile locks aspect, format, and quality. Authors set the focal point. The entry stores `profile.id` (the key) plus `profile.settings`, because the website cannot read App Configuration. `name` is not saved. Editing a profile here updates that snapshot the next time an entry that uses it is opened. The field then shows **Unsaved changes** until the entry is saved. If a profile is removed entirely, an entry that already saved it keeps the old snapshot and shows a warning until the author picks another profile.

# CUSTOM FIELD CONFIGS

Each JSON custom field has its own **Config Parameter** (the field’s advanced settings). It wins over [APP SETTINGS](#app-settings) and over `compactViewConfig.assetTypes`. The Content Type Sidebar shows two examples and a short key table. This section is the full reference.

Add one JSON custom field. A Group around it is optional.

### Examples

**Locked to one profile.** Authors do not get a dropdown. Every asset uses it.

```json
{ "profile": "hero" }
```

**A common image field.** Up to four images. The dropdown starts on the profile whose key is `tileImage`. If that profile sets `"name": "Tile Image"`, that is the label authors see.

> **Scenario — Choosing from a curated list of profiles:** A flexible promo card can render as either a square tile or a wide banner depending on the campaign, and there is no separate layout field on the entry. Limiting `profiles` to `["tileImage", "heroLarge"]` gives authors only the two crops that component supports—so they cannot accidentally pick an unrelated profile—while `defaultProfile` sets the sensible starting choice.

```json
{
  "type": ["image"],
  "maxNumberOfAssets": 4,
  "profiles": ["tileImage", "heroLarge"],
  "defaultProfile": "tileImage"
}
```

**Profile driven by another entry field.** Watch a top-level Select field and switch the active profile whenever its value changes.

> **Scenario — Syncing the crop to a layout variant:** A Hero entry has a **Hero Variant** Select (`full`, `split`, `compact`) that controls the page layout, text placement, and image aspect ratio. Pointing `profile.listenTo` at `hero_variant` with `mapValToProfile` automatically switches the Bynder field to the matching crop (`largeHero`, `splitLeftRight`, or `tileCard`) whenever an author changes the variant. The Render profile dropdown stays available if an author needs a one-off override, and the next variant change re-applies the mapped profile.

```json
{
  "profile": {
    "listenTo": "hero_variant",
    "lockProfile": true,
    "mapValToProfile": {
      "full": "largeHero",
      "split": "splitLeftRight",
      "compact": "tileCard"
    }
  },
  "defaultProfile": "largeHero"
}
```

`listenTo` names a field UID in the same entry (use a dot path such as `"banner.hero_variant"` when the field is inside a Group). `mapValToProfile` maps each Select value to a profile key from App Configuration or `fieldProfiles`. Unless `profiles` is set, the Render profile dropdown offers only the mapped profiles (plus `defaultProfile`). If `profiles` is also set, every mapped profile must be in `profiles`. Empty or unmapped values fall back to `defaultProfile` (or Original aspect ratio when omitted). Single-select string values are matched directly (multi-select arrays use their first item); the field reacts while the entry editor is open, and existing focal points carry over when the aspect ratio changes.

Add `"lockProfile": true` to lock the dropdown while a mapped value is selected. The dropdown is disabled and shows the mapped profile. Choosing an unmapped value unlocks it, and the value's own mapping is re-applied. If an entry loads with a saved profile that conflicts with the lock, the field does not overwrite it. A red error explains the mismatch until the variant changes. `lockProfile` must be `true` or `false` (omit it or set `false` to leave the dropdown editable).

> **Scenario — Locking the crop to a variant:** Same Hero entry as above, with `"lockProfile": true`. Choosing **full** locks the Bynder field to `largeHero` and disables the Render profile dropdown. Authors cannot change the crop without changing the variant first.

**Hero banner: two app profiles, up to 3 assets**

```json
{
  "desktopMobileMode": true,
  "maxNumberOfAssets": 3,
  "profiles": ["hero", "largeHero"],
  "defaultProfile": "hero"
}
```

**Images only**

```json
{ "type": ["image"], "desktopMobileMode": true }
```

**Video only.** Playback options. Desktop/mobile may use separate video files; there is still no crop.

```json
{
  "type": ["video"],
  "desktopMobileMode": true,
  "video": {
    "autoplay": true,
    "muted": true,
    "controls": true,
    "loop": false
  }
}
```

**A profile defined on this field**, offered next to an App Configuration profile. **Customize** (a dragged ratio, saved as `profile.id` `"custom"`) is included.

```json
{
  "fieldProfiles": {
    "banner": { "name": "Banner", "desktop": "21:9", "mobile": "4:3" }
  },
  "profiles": ["banner", "hero"],
  "allowCustomAspect": true
}
```

**Extra author fields**

```json
{
  "type": ["image", "video"],
  "desktopMobileMode": true,
  "additionalFields": [
    { "property": "uniqueId", "type": "boolean", "label": "Unique ID" },
    { "property": "caption", "type": "string", "label": "Caption" },
    { "property": "rank", "type": "number", "label": "Rank" },
    {
      "property": "tier",
      "type": "enum",
      "label": "Tier",
      "options": [
        { "value": 1, "label": "One", "isDefault": true },
        { "value": 2, "label": "Two" },
        { "value": 3, "label": "Three" }
      ],
      "showInSummary": true,
      "required": true,
      "unique": true
    },
    { "property": "layout", "type": "enum", "label": "Layout", "options": ["full", "split"] }
  ]
}
```

Author values save on each asset under `additional`.

- **`enum`**: `options` is a non-empty array of all strings, all numbers, or `{ "value", "label", "isDefault?" }` objects (values still all strings or all numbers). Plain string/number options use the value as the label. At most one `isDefault`; that value is seeded on new assets (see `required` + `unique` below).
- **`showInSummary`**: when `true`, the list row gets a column for this field immediately to the right of the thumbnails (enum cells show the option label).
- **`required`**: author must set a value on every asset. Required fields render at the top of the crop/settings editor, above Desktop/Mobile, at the same control width as the other editor fields. Boolean `false` counts as set; empty string / missing enum does not.
- **`unique`**: values must differ across assets in the field (blank values are ignored for uniqueness). Choosing an enum value that another asset already has swaps the two values. When an enum is both `required` and `unique`, the first new asset seeds `isDefault` when set, and later assets seed the next unused option in config order.

**Minimum and maximum asset count**

> **Scenario — Enforcing an exact or minimum set of images:** A collection search card requires two images—one for the Kitchen tile and one for the Bathroom tile—or a comparison carousel breaks with fewer than two slides. Setting `minNumberOfAssets` alongside `maxNumberOfAssets` (for example `2` and `2`, or `2` and `4`) prevents authors from saving an entry with too few assets while still capping the upper bound.

```json
{
  "type": ["image"],
  "minNumberOfAssets": 2,
  "maxNumberOfAssets": 4
}
```

`maxNumberOfAssets` caps how many assets the field keeps (default `1`). Compact View has no official selection-cap prop, so the picker host clamps MultiSelect picks to that limit and still slices on confirm. `minNumberOfAssets` is optional; when set, the field is invalid until at least that many assets are present. A min above the max is capped at the max.

**PDF / documents**

```json
{ "type": ["pdf"], "desktopMobileMode": false, "maxNumberOfAssets": 1 }
```

Documents save identity, a view `url`, a `downloadUrl` (`url` with `download=true`), and a `thumbnail` when Bynder’s `/asset/{id}/{file}` preview can be built. No crop, DAT, alt, or desktop/mobile pair. The site chooses a thumbnail, a text link, or a direct download. In the field, the copy icon on a document lists those three URLs. The saved shape is [`sample-payload-document.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-document.json). A video’s saved `video` object is [`sample-payload-video.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-video.json).

**Images and videos, metadata stripped so a large list can stay under 10KB**

```json
{
  "type": ["image", "video"],
  "desktopMobileMode": true,
  "suppressMetadata": true,
  "maxNumberOfAssets": 5
}
```

**One crop for every viewport, one profile**

```json
{
  "desktopMobileMode": false,
  "maxNumberOfAssets": 1,
  "profiles": ["card"]
}
```

**Images only, Compact View options passed through**

```json
{
  "type": ["image"],
  "desktopMobileMode": false,
  "maxNumberOfAssets": 1,
  "compactViewConfig": { "hideLimitedUse": true }
}
```

**Square profile with optional Fit (letterbox) vs Fill**

```json
{
  "type": ["image"],
  "profile": "square",
  "fieldProfiles": {
    "square": { "name": "Square", "desktop": "1:1", "mobile": "1:1" }
  },
  "allowFit": true,
  "maxNumberOfAssets": 1
}
```

`allowFit` is off by default. When true, Transform type offers Fill or Fit; Fit adds Letterbox fill (auto / transparent / Neutral `#F2F1EF` / white / custom).

**Image editor defaults** (new picks only) live under nested `defaults`, the same idea as nested `video` for playback. Field `defaults` keys win over App Config. Example:

```json
{
  "allowFit": true,
  "defaults": {
    "operation": "fit",
    "extendBackground": "neutral",
    "mirror": false,
    "focalPoint": { "x": 0.5, "y": 0.5 }
  },
  "video": {
    "autoplay": true,
    "muted": true,
    "controls": true,
    "loop": false
  }
}
```

`defaults.operation` is `"fill"` or `"fit"`. Setting it to `"fit"` also turns on Fit (same as `allowFit: true`) so the default is not coerced to Fill. `extendBackground` is `"auto"`, `"transparent"`, `"neutral"` (`#F2F1EF`), `"white"`, or `"custom"`; with `"custom"`, set `extendBackgroundColor` (e.g. `"#1a2b3c"`). These seed newly selected images only — they do not rewrite existing saved crops. Set `allowFit: false` explicitly if you need to block Fit even when a Fit default is present.

`"profile": "hero"` locks the field. Omit `profile` and the **Render profile** dropdown stays, including after a profile is selected. `profiles` limits that dropdown. With no list, the dropdown offers every App Configuration profile and every `fieldProfiles` name. Unknown names are ignored. `defaultProfile` is the starting profile and makes a profile required. With neither `profile` nor `defaultProfile`, new entries keep the original aspect ratio, and the dropdown also offers **Original aspect ratio**.

`fieldProfiles` uses the same shape as App Configuration `profiles`. A matching name replaces the app profile on this field only. Do not name a profile `custom`.

`type` is `"image"`, `"video"`, and/or `"pdf"`. Omit it and the field allows images and videos. `"desktopMobileMode": false` turns off the desktop/mobile split and uses the profile’s desktop values. `"suppressMetadata": true` stores `id`, asset `type`, and `transformBaseUrl`, plus crop fields, alt, video playback, and `additional`.

Until an asset is chosen, the field shows **+ Choose Asset(s)**. A selected row uses **Change Asset(s)**. **Add Asset(s)** stays under the list until `maxNumberOfAssets` is reached. When `minNumberOfAssets` is set and the count is still below that floor, the field shows an error and marks itself invalid for save (when the host supports field validity). Closing Compact View without confirming leaves the current assets in place. A newly added asset uses the same file for desktop and mobile until the author picks a different mobile file. Images and videos may each have a separate mobile file of the same kind. Documents may not. Videos still have no crop, focal point, mirror, or DAT URL.

`compactViewConfig` passes [Universal Compact View](https://developers.bynder.com/universal-compact-view) props through. `assetTypes` there applies only when `type` is omitted. This app does not set `assetFilter.predefinedAssetType` by default: Bynder hides search and filters when `assetFilter` is present unless `showToolbar` is true. `custom_settings.compact_view_options` is still accepted as an alias of `compactViewConfig`.

### Keys

Field **Config Parameter** unless the row says App Config. A field key replaces the same key from [APP SETTINGS](#app-settings).

| Key | Type | Default | Alias | Description |
|---|---|---|---|------|
| `bynderPortalUrl` | `string` | required | | Portal host. Field config overrides App Configuration. Example: `"acme.getbynder.com"` |
| `maxDimension` (App Config) | `number` | `2000` | | Bynder’s limit on either side of a transformed image. The site chooses the widths, and delivery shrinks any step that would pass this. Example: `4000` |
| `profiles` (App Config) | `object` | none | | Render profiles keyed by id. Optional `name` is the authoring label (`"Hero Large"`). The key is saved as `profile.id`. See [APP SETTINGS](#app-settings). |
| `profilesAssetUid` (App Config) | `string` | none | | UID of a Contentstack JSON asset with shared profiles (same shape as `profiles`). Its profiles merge over `profiles`, and asset keys win. See [Shared profiles asset](#shared-profiles-asset). |
| `profile` (field) | `string` or `{ listenTo, mapValToProfile, lockProfile? }` | none | | String locks this field to one profile (no dropdown). Object watches a top-level field UID (`listenTo`) and maps its values to profile keys (`mapValToProfile`) while keeping the dropdown open. `lockProfile: true` disables the dropdown while a mapped value is selected. Example: `"hero"` |
| `fieldProfiles` (field) | `object` | none | | Profiles defined on this field, same shape as App Config `profiles`, including optional `name`. Offered with the App Config profiles unless `profiles` lists a smaller set. A matching key replaces the App Config profile on this field. Example: `{ "banner": { "name": "Banner", "desktop": "21:9", "mobile": "4:3" } }` |
| `profiles` (field) | `string[]` or comma-separated `string` | every App Config profile and every `fieldProfiles` name | | Profiles this field allows, in dropdown order. Names may be App Config profiles or `fieldProfiles` keys. Ignored when `profile` names a real profile. Example: `["banner","hero"]` |
| `defaultProfile` | `string` | none (original aspect ratio) | | Profile for new entries, and for entries whose saved profile this field no longer allows. Setting it makes a profile required. Ignored when `profile` is set. Example: `"hero"` |
| `allowCustomAspect` (field) | `boolean` | `false` | | Offer **Customize**, the dragged aspect ratio. Off unless this field sets it. Example: `true` |
| `type` | `("image" \| "video" \| "pdf")[]` | images and videos | | Files Compact View can select. Field config wins over App Configuration and over `compactViewConfig.assetTypes`. Example: `["image", "video"]` |
| `desktopMobileMode` | `boolean` | `true` | | Dual desktop/mobile crops. `false` = one crop per asset; the UI never says desktop or mobile. Example: `false` |
| `suppressMetadata` | `boolean` | `false` | | Drop `name` and `webImage` from the saved JSON. Keeps `id`, `type`, `transformBaseUrl`, crop fields, and alt text. Use this when an entry will not save because the JSON field is over 10KB. Example: `true` |
| `maxNumberOfAssets` | `number` | `1` | `advanced.max_limit` | Cap on selected assets. `1` is Single Select. Values above 1 use Multi Select. Example: `3` |
| `minNumberOfAssets` | `number` | none (no minimum) | `minAssets`, `minLimit` | Minimum assets required for the field to be valid. Capped at `maxNumberOfAssets`. Example: `2` |
| `compactLanguage` | `string` | `en_US` | | Compact View locale. Example: `"en_US"` |
| `video` | `object` | autoplay, mute, and controls on; loop off | `videoAutoplay`, `videoMuted`, `videoControls`, `videoLoop` | Defaults for Autoplay, Mute, Controls, and Loop. Those flags save on the asset as `video`. Example: `{ "controls": true, "loop": false }` |
| `allowFit` | `boolean` | `false` | | When true, authors may choose **Fit** (whole image letterboxed via Bynder `transform:extend`) instead of **Fill**, plus a letterbox color (auto / transparent / Neutral `#F2F1EF` / white / custom). Off by default. |
| `defaults` | `object` | Fill, center focal, mirror off | | New-image editor defaults: `operation`, `extendBackground`, `extendBackgroundColor`, `mirror`, `focalPoint`. Field keys win over App Config. Does not rewrite existing assets. See example above. |
| `additionalFields` | `additionalField[]` | none | | Extra author inputs. Each item is `{ "property", "type", "label" }` with `type` `"string"`, `"number"`, `"boolean"`, or `"enum"`. Enum fields need `"options"` (strings, numbers, or `{ value, label, isDefault? }`). Optional flags: `showInSummary`, `required`, `unique`. Values save under `additional`. An invalid list replaces the custom field with a red error. |
| `compactViewConfig` | `object` | images and videos | `custom_settings.compact_view_options` | [Universal Compact View](https://developers.bynder.com/universal-compact-view) props we pass through. Portal URL, callbacks, and `mode` are not taken from here. |
| `custom_settings.dat_settings` | `object` | omitted | | Marketplace DAT presets. `default` becomes Compact View `defaultImageDerivativeName`. |
| `advanced.max_limit` | `number` | `1` | | Same as `maxNumberOfAssets`. Example: `4` |

### In the entry editor

DAT is used when the selected asset has `transformBaseUrl`. Compact View selects the asset, not a derivative file. Videos never get DAT. With no `transformBaseUrl`, the entry keeps `webImage` and the site uses CSS `object-fit` / `object-position` from `focalPoint`.

The list shows desktop and mobile thumbs unless `desktopMobileMode` is false. Each image thumb uses that viewport’s profile aspect. Video thumbs always use the file’s natural aspect (`origWidth` / `origHeight`). A separate mobile video uses that file’s own aspect. Documents use a letter-shaped frame. Crop, focal, mirror, and render-profile controls appear only while a Bynder image thumbnail is selected. Videos open playback settings and a **Use a different video asset for mobile** switch. Desktop/Mobile tabs appear for a video only after that switch is on. Presentation and Initial Playback Settings can differ per viewport only when a separate mobile video file is assigned. Bynder documents stay in the list and are not selectable.

Under **Choose / Add Asset(s)**, a quiet right-aligned **Or add by URL** link (with an info tooltip) links media that is not picked from Compact View. A **Paste value** control next to it pastes a **Copy value** payload from another Bynder asset field (one asset row, or a full `{ v, assets }` blob trimmed to this field’s limit). **Copy value** on each row copies that saved asset (crop, mobile pair, alt, etc.) so authors can move one image from a multi-asset field into a single-asset field without reopening Compact View. It is separate from **Copy URL**, which still copies the delivery URL only.

**Or add by URL** accepts a direct http(s) file URL. Files on `assets.deltafaucet.com` (`/asset/{id}/…` or `/transform/{id}/…`) are promoted immediately to a Compact-like asset: images get a real id and `transformBaseUrl` (DAT crop), documents get `url` / `downloadUrl` / `thumbnail`, videos get playback settings. Other image and document URLs save `source: "url"` (no Bynder crop). Videos may also be a YouTube or Vimeo link or embed (`source: "url"`, normalized watch URL on `webImage.url`, **no** Presentation / Initial Playback Settings and **no** alt). List thumbs for non-Bynder URL images use the file’s natural aspect; when that ratio cannot be measured or does not match the profile, the editor warns that the site may crop edges. Measured pixel size is `origWidth` / `origHeight` when known. **Use a different … for mobile** opens Bynder by default; the same quiet **Or add by URL** link sits under the mobile chooser. Desktop and mobile do not have to come from the same place. The same URL and copy/paste rules apply in the JSON RTE Bynder dialog. See the `sample-payload-url-*.json` files.

The **Render profile** dropdown is hidden when `"profile"` is set. Otherwise it stays visible after a selection. **Original aspect ratio** is a choice when the field sets no `defaultProfile`. **Customize** is a choice only when `allowCustomAspect` is true. It starts each viewport at that file’s own ratio. Dragging the right edge of the preview sets a new ratio. The choice applies to every asset in the field.

The crop header shows **Image Profile:** and the assigned name, or **Original aspect ratio**, then **Aspect Ratio:** for the viewport being edited. The link between the desktop and mobile thumbnails means those viewports are the same asset with the same crop. A profile with different desktop and mobile aspects shows no link. **Match desktop** and **Match mobile** copy the focal point and mirror across and hide once the two already match. **Reset center** hides at 50%, 50%. **Mirror** flips that viewport left to right. A different mobile asset hides the link and both match actions. Picking the desktop file again for mobile, with the same crop and alt text, removes `mobile` from the saved JSON.

Hovering a thumbnail shows the aspect ratio and file type, for example `16:9 · WebP`, or `16:9 · JPG · 2.1 MB` when the file has no transform URL. **Edit** opens the crop editor. **Copy URL** under each image or video thumb (and under the crop editor) copies the delivery URL for that viewport. For images it is the largest DAT step at the profile aspect, capped so neither side passes `maxDimension` or the asset’s base DAT size (otherwise Bynder returns the uncropped original). For videos it is that file’s `webImage.url`. Click or drag the red dot to set the focal point. **Mirror** flips the preview left to right. The same editor is the JSON RTE image-properties dialog.

On load, the field normalizes the stored value the same way a save does and compares the result, ignoring key order. When nothing differs, opening the entry leaves it clean. When something differs, the field writes the updated value and shows **Unsaved changes** until the entry is saved. That happens when the entry’s profile changed in App Configuration, the saved profile left this field’s `profiles` list, `desktopMobileMode` turned off, `suppressMetadata` turned on, a new boolean `additionalFields` item added its `false` default, or original pixel size was filled in because `origWidth` and `origHeight` were missing.

# DELIVERY

Read the custom field from the entry. Its UID is the one on the content type. The Delivery API returns the object below (`v`, `profile`, `assets`). When a client gives you a string, parse it once.

The entry stores no DAT URLs. It stores the profile snapshot and each asset’s focal point, Fill, and mirror. The site composes every URL. **Fill** is `io=transform:fill,width:W,height:H&focuspoint=x,y`. Each request is capped so neither side passes `maxDimension` or the asset’s base DAT size (the original fitted into `maxDimension`). A request larger than that base returns the uncropped original from Bynder. When `mirror` is true the site adds `&io=transform:mirror` after the fill and before the focus point, so the focal point still refers to the original file and the cropped result is flipped left to right. A missing focal point is the center, `0.5,0.5`. A missing `mirror` is off.

`profile` is `{ id, settings }`. `id` is the profile name. `settings.desktop` and `settings.mobile` are aspect-ratio strings. `settings` also has `quality` and `format`. **Customize** saves `id: "custom"`. With no profile, `id`, `desktop`, and `mobile` are omitted and the site uses `origWidth` / `origHeight`. `maxDimension` is on the snapshot only when it is not 2000.

Each asset has `id`, `name`, `type`, `transformBaseUrl`, `alt`, `origWidth`, `origHeight`, and `operation` (`"fill"`). `focalPoint` is saved only when it is not `0.5`, `0.5`. `mirror` is saved only when it is true. Those pixels are the Bynder original. Videos and documents have no mirror. A video also stores `video` (`autoplay`, `muted`, `controls`, `loop`) and no focal point, mirror, or DAT URL. Play `webImage.url` when it is present and leave that URL unchanged. A separate mobile video is `assets[n].mobile` with its own `id`, `webImage`, `origWidth`, and `origHeight`. When that file is present, mobile playback is `assets[n].mobile.video` with the same keys; otherwise the site uses the desktop `video` object. See [`sample-payload-video.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-video.json). A document stores `url` (open in the browser), `downloadUrl` (the same file with `download=true`), and `thumbnail` when the preview URL can be built. See [`sample-payload-document.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-document.json). `webImage` is saved only when an image has no `transformBaseUrl`. Configured `additionalFields` values are on `additional`.

Manually linked assets set `source: "url"`. Images store the file on `webImage.url`; documents store it on `url` (no auto Bynder `downloadUrl` / thumbnail). YouTube/Vimeo videos store the normalized watch URL on `webImage.url` with **no** `video` playback object and **no** `alt` — the site embeds with an iframe. There is no `transformBaseUrl`, crop, focal point, or profile Fill on a URL file. A separate mobile file is `assets[n].mobile` with its own identity and URL; it may also set `source: "url"`, or be a normal Bynder pick while desktop is a URL (or the reverse). Optional `alt` and measured `origWidth` / `origHeight` (images and documents). Videos never store `alt`. Pasting `assets.deltafaucet.com/asset/{id}/…` or `/transform/{id}/…` (image, document, or video) produces a normal Bynder asset (same shape as Compact View), not `source: "url"`—promotion runs as soon as the URL or pasted field value is applied. See [`sample-payload-url-image.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-url-image.json), [`sample-payload-url-video.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-url-video.json), [`sample-payload-url-document.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-url-document.json), and [`sample-payload-url-mixed.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-url-mixed.json) (Bynder desktop + URL mobile).

Mobile that still matches desktop is omitted. A mobile with its own focal point, its own mirror, or a different file, is `assets[n].mobile`. A different file also has its own `id`, `transformBaseUrl` or `webImage`, `origWidth`, `origHeight`, and `alt`.

```json
{
  "v": 2,
  "profile": {
    "id": "hero",
    "settings": {
      "desktop": "16:9",
      "mobile": "4:3",
      "quality": 80,
      "format": "webp"
    }
  },
  "assets": [
    {
      "id": "2DC52E62-5FB1-4938-BF689857EF9B51E2",
      "name": "Earth",
      "type": "IMAGE",
      "alt": "The Earth from space",
      "transformBaseUrl": "https://portal.bynder.com/transform/earth.jpg",
      "origWidth": 4000,
      "origHeight": 2667,
      "focalPoint": { "x": 0.35, "y": 0.42 },
      "operation": "fill",
      "mobile": { "focalPoint": { "x": 0.6, "y": 0.4 }, "operation": "fill" }
    }
  ]
}
```

### Sample files

The image samples are the same two Bynder files under three profiles. The video, document, and manual-URL samples are separate files. A sample payload is the field value (`v`, `profile`, `assets`), not a full entry. The sample React handler turns a Bynder DAT image payload into a `<picture>`. Video, document, and `source: "url"` HTML are not produced by that handler.

#### Sample payload

| File | Saved as |
|---|---|
| [`sample-payload-large-hero.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-large-hero.json) | `largeHero`, desktop `16:9` with `mirror: true`, mobile `5:3` unmirrored |
| [`sample-payload-split-left-right.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-split-left-right.json) | `splitLeftRight`, desktop `7:4`, mobile `16:9` |
| [`sample-payload-custom.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-custom.json) | `id` `"custom"`, desktop `2:1`, mobile `3:2` |
| [`sample-payload-video.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-video.json) | No crop. Separate mobile video. Desktop: controls on, loop off. Mobile: controls off, loop on |
| [`sample-payload-url-image.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-url-image.json) | `source: "url"` image. Desktop + mobile URLs, alt, measured size. No DAT or crop |
| [`sample-payload-url-video.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-url-video.json) | `source: "url"` YouTube desktop + Vimeo mobile. No playback flags |
| [`sample-payload-url-document.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-url-document.json) | `source: "url"` document. Desktop + mobile `url` and alt. No Bynder download/thumbnail |
| [`sample-payload-url-mixed.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-url-mixed.json) | Bynder DAT desktop + `source: "url"` mobile image |
| [`sample-payload-document.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-document.json) | Browser `url`, direct `downloadUrl`, and `thumbnail`. The site chooses which to render |
| [`sample-payload-rte.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-rte.json) | One largeHero asset inside a `bynder` RTE node, with `display` width, height, float left, caption, and link |

#### Sample React handler

| File | What it does |
|---|---|
| [`sample-react-bynder-picture.tsx`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/react-handler/sample-react-bynder-picture.tsx) | React `<picture>` that calls `buildBynderSources`. The default `value` is the largeHero sample payload. Copy it and point the import at your copy of `src/delivery`. |

A centered focal point is omitted in the payload and requested as `focuspoint=0.5,0.5`. `mirror` is omitted when it is off. The largeHero sample turns it on for the desktop file only, so that picture shows both URL shapes.

#### Sample HTML output

| File | Slot |
|---|---|
| [`sample-html-large-hero.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-large-hero.html) | `sizes="100vw"`, desktop `img` 2000×1125 |
| [`sample-html-split-left-right.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-split-left-right.html) | `sizes="40vw"`, desktop `img` 1280×731 |
| [`sample-html-custom.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-custom.html) | `sizes="100vw"`, desktop `img` 2000×1000 |
| [`sample-html-video.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-video.html) | Desktop and mobile `<video>` elements for the video payload. No DAT URL |
| [`sample-html-document.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-document.html) | One option: a thumbnail linked to `url`. `downloadUrl` is there for a direct download |
| [`sample-html-url-image.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-url-image.html) | Desktop and mobile `<img>` for a `source: "url"` image. No DAT or `<picture>` |
| [`sample-html-url-video.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-url-video.html) | Desktop and mobile `<iframe>` embeds for a `source: "url"` YouTube/Vimeo video |
| [`sample-html-url-document.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-url-document.html) | Desktop and mobile links for a `source: "url"` document |
| [`sample-html-url-mixed.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-url-mixed.html) | Bynder DAT desktop `<img>` + plain mobile `<img>` for a URL file |
| [`sample-html-rte.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-rte.html) | The largeHero picture at `display` 276×155, floated left, with a caption and link |

Copy these and keep the layout so the imports still resolve:

```
delivery/index.ts                    ← src/delivery/index.ts
delivery/composeBynderImageUrl.ts    ← src/delivery/composeBynderImageUrl.ts
lib/types.ts                         ← src/lib/types.ts
lib/profiles.ts                      ← src/lib/profiles.ts
lib/bynder/composeDatUrl.ts          ← src/lib/bynder/composeDatUrl.ts
```

```tsx
import { BynderPicture } from "./sample-react-bynder-picture";

const value = entry.hero_image_settings;

export function Hero() {
  const firstId = value?.assets?.[0]?.id;
  return <BynderPicture value={value} assetId={firstId} sizes="100vw" />;
}
```

`hero_image_settings` is only an example UID. Render one picture per image and pass that asset’s `id` as `assetId` when the field holds more than one. `BynderPicture` requests both viewports. An asset with no `mobile` object uses the same file for both, and the mobile source uses `profile.settings.mobile`.

```ts
import { buildBynderSources, composeBynderImageUrl } from "./delivery";

const value = entry.hero_image_settings;
const desktop = buildBynderSources(value, { widths: [640, 960, 1280, 1600, 1920, 2560, 3200, 3840] });
const mobile = buildBynderSources(value, { viewport: "mobile", widths: [640, 960, 1280, 1600, 1920, 2560, 3200, 3840] });
// desktop.src             → the largest step that still fits maxDimension
// desktop.srcset          → width descriptors for the requested steps
// desktop.width / height  → that step, for the <img> width and height
// desktop.objectPosition  → "50% 50%" when the JSON omits focalPoint

const thumb = composeBynderImageUrl(value, { width: 400 });
```

`sizes` is the CSS width of the slot (`"100vw"` for a full-bleed hero, `"40vw"` for a split column). `widths` is the file widths to request. The default list is 640, 960, 1280, 1600, 1920, 2560, 3200, 3840. A narrower slot passes a shorter list. Leave `maxDimension` unset: the helper reads `profile.settings.maxDimension`, or 2000 when the snapshot omits it, and drops any step that would make either side larger. `src` and the `img` `width` / `height` are the largest remaining desktop step.

`alt` is `assets[].alt`. An empty string stays empty. Set CSS `object-position` from `objectPosition`. When `mirror` is true the helper flips the horizontal percentage, so a further CSS crop matches the flipped file. A centered point stays `50% 50%`. With no `transformBaseUrl`, `buildBynderSources` returns `src` and `objectPosition` only. Without a profile, the image uses `origWidth` / `origHeight`. When those pixels were never recorded, the helper requests `io=transform:scale,width:W` and, when mirrored, `io=transform:mirror`. It returns no `height`.

A JSON RTE Bynder node is one field payload plus `display`. Pass `v`, `profile`, and `assets` to the same helper. `display.fullWidth` (desktop, default `false`) and `display.mobile.fullWidth` (mobile, default `true`) control the **Full-Width?** checkbox per viewport. For example, an asset can float right on desktop while going full-width on mobile. When full-width is on for a viewport, render it at `width: 100%` with `height: auto` and `sizes="100vw"` (or your column width); pixel size, alignment, and inline are dropped for that viewport and the editor hides the drag handles. `display.width` and `display.height` are the author-set pixel size. Dragging either edge on the desktop image writes that pair, and the mobile image uses the same width until the author scales the mobile image. `display.mobile.width` and `display.mobile.height` are that separate mobile size. `display.alignment` is `left`, `center`, `right`, `floatLeft`, or `floatRight`. A float is inline, with text wrapping on that side. `display.inline` without a float sits in the line. Alignment and inline follow desktop until the author changes them on the Mobile tab, which stores `display.mobile.alignment` and `display.mobile.inline`. Turning off “Use a different asset for mobile” removes those two mobile keys and leaves a separate mobile scale in place. `display.caption` and `display.link` wrap the asset when they are set. `display.linkNewTab` opens that link in a new tab. Alt text is `assets[0].alt`. See [`sample-payload-rte.json`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/payload/sample-payload-rte.json) and [`sample-html-rte.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-rte.html). The sample omits `display.mobile` because that asset’s scale, alignment, and inline are still shared.

Use the helper for `type: "IMAGE"` when that viewport has Bynder DAT (`transformBaseUrl`). When that viewport’s file has `source: "url"`, use `webImage.url` (or document `url`) as-is — no DAT. Per-viewport source can differ: Bynder desktop + URL mobile is valid (see [`sample-html-url-mixed.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-url-mixed.html)). Both-URL image, video, and document examples: [`sample-html-url-image.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-url-image.html), [`sample-html-url-video.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-url-video.html), [`sample-html-url-document.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-url-document.html). For a Bynder video (Compact View or `assets.deltafaucet.com`), play that viewport’s `webImage.url` with that viewport’s playback flags (`video` or `mobile.video`) and do not build a DAT URL. When `assets[n].mobile` is present, use that file on mobile. See [`sample-html-video.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-video.html). For a YouTube/Vimeo `source: "url"` video, embed `webImage.url` in an iframe (no playback object). See [`sample-html-url-video.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-url-video.html). For a Bynder document, the site chooses a thumbnail linked to `url`, a text link to `url`, or `downloadUrl` for a direct download. See [`sample-html-document.html`](https://github.com/asmith-lyonscg/contentstack-bynder-app/blob/main/samples/html-output/sample-html-document.html).
