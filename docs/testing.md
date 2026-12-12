# Testing

## Today

- Run `npm test` (`vitest run`, jsdom, config in `vite.config.ts`).
  `npm run build` also typechecks `tests/` through `tsconfig.test.json`.
- Files are `tests/<module>.test.ts`, or `.test.tsx` for hooks, named
  after the module they cover. Use `vitest` for `test`/`describe`/`expect`;
  `node:assert/strict` in older files is fine.
- `tests/setup.ts` restores `fetch` and `WebSocket` and unmounts after each
  test. Tests run with `VITE_GATEWAY_URL=http://gateway.test`, so a local
  `.env.local` can never point a test at the real machine.
- Hooks: render with `renderHook(..., { wrapper: queryWrapper() })` and fake
  the gateway with `tests/support/gateway.ts`:
  - `fakeGateway()` routes `"METHOD /path"` to handlers and records
    `calls` in order. Unrouted requests answer 404. Assert write order
    from `calls` (see `tests/useCleaning.test.tsx`).
  - `fakeSockets()` replaces `WebSocket`; `push(path, frame)` delivers a
    frame (see `tests/useShotFinished.test.tsx`).
- Pure decision logic still goes in its own module (`shotDiscard.ts`,
  `cleaningPlan.ts`) with a plain unit test; the hook test covers wiring.
- Type fixtures with the real types (`const record: CleaningProfileRecord`),
  so a type change breaks the test, not the tablet.
- Machine facts every test of machine flows must respect: the skin never
  starts espresso (the group head controller does), and Decaid does not
  save shots whose profile `beverage_type` is `cleaning`.
- jsdom 31 asks for Node 24.15 or later. It runs on 24.14 with an engine
  warning; upgrade Node before adding CI.

## Try it by hand without a machine

`npm run dev:mock` serves the skin on port 5193 against a simulated Decaid
and DE1 (`src/dev/mockGateway.ts`). A panel at the bottom left has
**Group head** (start or stop a pull of the loaded profile), **3s shot**,
**Speed** (×5 runs cycles faster; stored shot lengths stay real), and
**Reset**. State survives a reload. Like Decaid, the mock answers
`finished` with an id for cleaning pulls but saves no record, and refuses
`PUT /machine/state/espresso`. The build drops this module.

## Next (planned, not built)

Staged from a review of this repo. Each step is its own pull request.

1. Done: Vitest, jsdom, React Testing Library, shared gateway fakes.
2. **CI** (`.github/workflows/ci.yml`): Node 24, `npm ci`, lint, build,
   unit tests. About 40 lines.
3. **Hook tests** with fake timers. Done: `useCleaning`, `useShotFinished`.
   Next: the `/shots/latest` fallback path, `useCountdown`,
   `useJsonSocket` reconnect, and `CleaningWizard` step flow.
4. **Playwright e2e against `vite preview`** of the built `dist`, with a
   mocked gateway in `e2e/gateway/`: typed machine-state scenarios,
   `page.route` REST handlers with per-test state, `page.routeWebSocket`
   for the snapshot, scale, and shotState streams, `page.clock` for
   timers, and a `pressGroupHead()` action. The fixture rejects
   `PUT /machine/state/espresso`. First flows: full clean, light clean,
   cancel mid-cycle, reload mid-clean, short and long shot, flush timer,
   socket reconnect, phone-width smoke. About 500 lines.
5. **Release workflow** on tag `v*`: run the checks, assert the tag equals
   `public/manifest.json`, zip `dist` as `decent-skin.zip`, create a
   **draft** release (Decaid auto-installs published ones).

A simulated Decaid is not practical per pull request: its Docker image is
a build toolchain and its app needs a display. A nightly smoke against a
release build with Decaid's mock devices is possible later.
Playwright runs current Chromium and WebKit; it does not prove Chrome 90
or Safari 14.

## Decaid 0.9.4 compatibility

Cubby subscribes once to `/ws/v1/app/events`. The initial workflow snapshot
disables routine polling; disconnection restores REST reads and polling.
Hosts without the channel continue polling. Reconnection accepts a new
snapshot even if the host restarted and reset its revision. Profile badges
prefer the host's `profileHash`, with content/title fallback on older hosts.

The Settings page sends app-update `check` and `install` commands only after
a button press. Android permission refusals need a fresh Install press after
local approval. The mock updater simulates that refusal without installing
anything. Check app, skin and plugin results at 1280x800 and 402x874, including
long errors, partial failures, an unavailable gateway and both themes.
