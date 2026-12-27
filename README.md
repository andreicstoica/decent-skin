# Bag Lookup (`bag-lookup.reaplugin`)

Optional Decaid plugin for Cubby's phone photo bag scanner. It keeps your Google AI Studio Gemini API key in Decaid's secure settings and exposes `/api/v1/plugins/bag-lookup.reaplugin/{status,read,lookup}` on the local gateway.

## Install in Decaid

- **GitHub Branch:** **Decaid → Plugins → ⚙ → Install plugin → GitHub Branch** using `andreicstoica/decent-skin` and branch `plugin-dist` (published separately from Cubby's skin releases so `decent-skin.zip` remains the sole release ZIP).
- **Local ZIP / Folder:** Zip `manifest.json` and `plugin.js` inside a `bag-lookup.reaplugin/` directory and install via **ZIP file** or **Folder snapshot**.
- **Development push:** Push local edits straight to a running Decaid instance:

```sh
node scripts/push-plugin.mjs
# Optional overrides:
# DECAID_URL=http://192.168.1.42:8080 DECAID_EXTENSIONS_TOKEN=... node scripts/push-plugin.mjs
```

## Configure

1. Open **Decaid → Plugins → Bag Lookup → Settings**.
2. Paste your **Gemini API key** from Google AI Studio and save.
3. Optionally adjust **Gemini model** (defaults to `gemini-helium`; also works with `gemini-4-hydrogen` and `gemini-3.8-flash`) or **Daily request limit** (defaults to `20` calls per UTC day).

See [docs/bag-photo.md](../../docs/bag-photo.md) for the full architecture and LAN security notes.
