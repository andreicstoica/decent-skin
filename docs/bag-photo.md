# Add a bag from a photo (issue #8)

The phone opens Cubby's **Add bag** form through the LAN QR link (`?tab=beans&add=1`).
Cubby itself remains a static skin with zero AI dependencies or credentials. Manual bag
entry always works offline without any plugin installed.

## Architecture

A companion Decaid plugin ([`bag-lookup.reaplugin`](../plugins/bag-lookup.reaplugin/))
runs inside Decaid on the tablet, stores the user's Google AI Studio Gemini API key in
Decaid's native `secure: true` plugin settings, and exposes three local HTTP endpoints on
Decaid's port `8080`:

- `GET /api/v1/plugins/bag-lookup.reaplugin/status` — reports protocol version, key
  readiness (`configured`), active model, and daily usage count without returning secrets.
- `POST /api/v1/plugins/bag-lookup.reaplugin/read` — accepts 1–2 resized JPEG photos
  (base64), calls Gemini (`gemini-4-hydrogen` by default) **without** web search, and returns structured label fields.
- `POST /api/v1/plugins/bag-lookup.reaplugin/lookup` — accepts only text identity fields
  (roaster, coffee, origin), calls Gemini with Google Search grounding, and returns
  roaster product page links, rich origin/farm context, and structured brew notes.

### Decaid v0.9.3 runtime limits

- **1 MiB request cap:** Decaid rejects plugin HTTP bodies over 1 MiB (`413`). Cubby
  re-encodes up to 2 photos via `<canvas>` to JPEG `<= 340 KB` each (aiming for `1600px`
  long edge first, stepping quality down and falling back to `1200px`), keeping the JSON
  request safely under 1 MiB while stripping EXIF/GPS metadata.
- **30 s timeouts:** Decaid enforces a 30 s endpoint timeout and 30 s per outbound
  plugin `fetch()` call (no streaming). Splitting `/read` (label vision) from `/lookup`
  (Search grounding) keeps each stage comfortably within 30 s and preserves label reads if
  web search fails or times out.
- **Restricted `flutter_js` sandbox:** Decaid plugins share one JS runtime without DOM
  APIs, Node modules, `Blob`, `FormData`, `FileReader`, `URL`, `atob`, or
  `AbortController`. `plugin.js` is plain ES2020 JavaScript using only `fetch`, `JSON`,
  and `host.log`.

## Flow

1. In **Add bag**, Cubby checks `GET .../status`. When the plugin is missing, photo controls
   stay hidden and manual entry works as before. When unconfigured, Cubby points to
   **Decaid → Settings → Plugins → Bag Lookup**.
2. The user attaches up to two photos via **Take photo** (`<input type="file"
   accept="image/*" capture="environment">` for 1-tap rear camera on phones) or **Photo
   library** (`<input type="file" accept="image/*" multiple>` to pick 1 or 2 photos at once),
   and can tap any thumbnail to replace or remove it. Both options work over plain LAN HTTP.
3. Tapping **Scan bag** calls `/read` and immediately populates untouched fields in the
   editor, then automatically calls `/lookup` when roaster or coffee name is present. The
   user can also edit the roaster/coffee name and tap **Search web** to re-run `/lookup`.
4. **Precedence rules:**
   - User-edited (touched) fields—including fields explicitly cleared by the user—are never
     overwritten by `/read` or `/lookup`.
   - Printed bag values win over web results for harvest, process, variety, and altitude.
   - Roast date and bag weight come only from the bag label or user input, never from web
     search; if `/read` cannot find a roast date on an untouched bag, the date clears to
     blank instead of pretending today's date was read.
   - If the scanned roaster + coffee already exists in the library, Cubby offers **Add as
     new roast** to attach a new batch rather than duplicating the bean.
5. Nothing is written to Decaid until the user reviews the editor and taps **Save & load
   bag**. Reload resilience keeps `?tab=beans&add=1` and a text-only `sessionStorage` draft
   (never storing photos) alive until the modal closes or saves.

## Storage model

Cubby writes strictly to Decaid's native `/api/v1/beans` and `/api/v1/beans/:id/batches`
schemas (no `/store/decent-skin` sidecar copy):

- **Bean fields:** `roaster`, `name`, `country`, `region`, `producer`, `processing`,
  `variety`, `altitude` (`[min, max]` in metres), `species`, `decaf`, `decafProcess`, and
  concise `notes` (tasting notes).
- **Rich dossier (`bean.extras.cubby`):** `{ schema: 1, lookedUpAt, model, farmStory,
  producerNotes, roasterRecipe, sources, fieldSources }` stored via read-merge-write so
  unrelated keys in `bean.extras` are preserved.
- **Lot/batch fields (`BeanBatch`):** `roastDate`, `roastLevel`, `harvestDate`, `weight`,
  and `frozen`, keeping per-harvest data scoped to each roast batch for Milestone 2 shot
  recommendations.

## Home-LAN security & privacy

- **Disclosure:** Cubby states `"Photos are sent to Google Gemini · Review before saving."`
  beside the scan button; nothing is sent automatically on file selection.
- **Credential storage:** The Gemini API key lives only in Decaid's `secure: true` plugin
  setting and is passed via the `x-goog-api-key` header solely to
  `generativelanguage.googleapis.com`. Neither keys nor photo data are ever logged or
  stored by the plugin or Cubby's `sessionStorage` draft.
- **Spend & concurrency guards:** The plugin serializes requests (one in flight at a
  time), enforces a configurable UTC daily call cap (default `20`), validates JPEG/base64
  inputs, sanitizes returned URLs (`https://` only, no credentials/private hosts), and
  treats bag text and web pages strictly as untrusted data. Set a quota/budget alert in
  Google AI Studio / Cloud Console as a backstop.
- **LAN trust model:** Decaid's LAN REST API and plugin endpoints are unauthenticated HTTP
  and run only on a trusted home Wi-Fi network. Note that Decaid ships with **Settings →
  Security → Require authorization for extension management** OFF by default; turning that
  setting ON blocks arbitrary LAN clients from overwriting plugin source (`PUT
  /api/v1/plugins/:id/source`) to read secure settings, at the trade-off of updating Cubby
  from Decaid's launcher instead of Cubby's Settings screen.

## Distribution

- **Never attach a second `.zip` to Cubby's GitHub Release:** Decaid's GitHub Release skin
  installer refuses releases with multiple `.zip` assets. `dist/` and `decent-skin.zip`
  never include `plugins/`.
- Publish `plugins/bag-lookup.reaplugin/` separately (e.g., to an orphan `plugin-dist`
  branch for Decaid's **GitHub Branch** installer, or as a standalone ZIP), or push during
  development with `node scripts/push-plugin.mjs`.
