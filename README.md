# Cubby

A custom skin for the Decent Espresso machine, built on [Decaid](https://github.com/decentespresso/decaid). It includes live shot traces, shot history and ratings, a bean library, and profile favorites.

[![Cubby for Decent Espresso. Follow a shot from warm-up and profile selection to the live graph and saved result.](docs/community/teaser.webp)](https://andreicstoica.github.io/decent-skin/)

[Watch with sound (24 seconds)](https://andreicstoica.github.io/decent-skin/) · [Cubby on Decent Commons](https://decentespresso.com/commons/skins/cubby-skin)

## Install on your tablet

1. Open **Decaid → Launcher → Skins → ⚙ → Install skin → GitHub Release**.
2. Enter `andreicstoica/decent-skin`. If prompted for an asset name, enter `decent-skin.zip`.
3. To update later, use **Skins → ⚙ → Check for updates** or enable automatic updates in Decaid.

For offline installation, download `decent-skin.zip` from [Releases](https://github.com/andreicstoica/decent-skin/releases), copy it to the tablet, and choose **Install skin → ZIP file**. No extraction is needed.

This skin uses Decaid's shared profile library. Profiles already in Decaid are available without reimporting. For profiles from the classic DE1 app, use **Decaid → Data → Import from de1app** first.

## Develop locally

```sh
npm ci
npm run dev
```

Run `npm test` for the fixture tests (Node 22+), and `npm run lint` before submitting changes.

To try the skin without a machine, run `npm run dev:mock`. It simulates Decaid and the DE1, with a Group head button for pulls. See [docs/testing.md](docs/testing.md).

The skin connects to Decaid on port `8080` of the same host. For a development gateway on another host, copy `.env.example` to `.env.local` and set `VITE_GATEWAY_URL`. Leave that override unset when building for distribution.

## Build an installable release

```sh
npm run build
(cd dist && zip -r ../decent-skin.zip .)
```

Attach the ZIP to a new GitHub release, keeping `decent-skin.zip` as the asset name across releases. Update `public/manifest.json` to match the release version.

## Bag photo lookup (optional)

An optional companion Decaid plugin in [plugins/bag-lookup.reaplugin](plugins/bag-lookup.reaplugin/README.md) lets the phone QR flow scan coffee bag photos and enrich roaster/farm notes with Google Gemini. It stays out of `dist/` and `decent-skin.zip`, and Cubby works normally without it. See [docs/bag-photo.md](docs/bag-photo.md).

## License

Copyright (c) 2026 Andrei Stoica. Licensed under the [GNU General Public License v3.0](LICENSE).
