# Testing

## Today

- Run `npm test` (`node --experimental-strip-types --test tests/*`).
- `npm run build` runs `tsc -b`, which typechecks `tests/` through
  `tsconfig.test.json`. A test with a wrong fixture shape fails the build.
- Every test is `tests/<module>.test.ts`, named after the module it covers,
  using `node:test` and `node:assert/strict`.
- Test pure modules: `src/api/flushPresets.ts`, `shotBean.ts`,
  `shotDiscard.ts`, `cleaningPlan.ts`, `src/components/shotGraph.ts`.
  Anything that imports `src/api/gateway.ts` cannot load under node,
  because that module reads `window` and `import.meta.env`. Put decision
  logic in a pure module and keep the hook thin.
- Type fixtures with the real types (`const record: CleaningProfileRecord`),
  so a type change breaks the test, not the tablet.
- Stub `globalThis.fetch` per test and restore it in `afterEach` (see
  `tests/shotBean.test.ts`).
- Machine facts every test of machine flows must respect: the skin never
  starts espresso (the group head controller does), and Decaid does not
  save shots whose profile `beverage_type` is `cleaning`.

## Next (planned, not built)

Staged from a review of this repo. Each step is its own pull request.

1. **Vitest, jsdom, React Testing Library.** Reuses `vite.config.ts`.
   `gateway.ts` loads unchanged under jsdom. Add `tests/setup.ts` that
   stubs `fetch` and `WebSocket` on the `/api/v1/` path and pins
   `VITE_GATEWAY_URL`. Switch the five current files from `node:test` to
   `vitest` imports. Vitest 5.1 accepts Vite 8 as a peer. About 100 lines.
2. **CI** (`.github/workflows/ci.yml`): Node 24, `npm ci`, lint, build,
   unit tests. About 40 lines.
3. **Hook tests** with fake timers: `useShotFinished`, `useCleaning`,
   `useCountdown`, `useJsonSocket` reconnect. About 300 lines.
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
