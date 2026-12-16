# FretHub — remediation report

**Baseline.** Branch `arena/25763996-frethub`, HEAD `c6d7f09` (merge of PR #7), working tree clean apart from the audit report. Toolchain: Node v22.22.3, npm 10.9.8, `node_modules/` installed with `npm ci` (149 packages), Vitest 5.0.5, Vite 8.3.5, TypeScript build mode. The audit's read-only posture was lifted only for the files listed in §6; no unrelated code, dependency, or configuration was touched.

**Source of truth.** Every change below traces to a finding in `docs/audit-report.md` (§3.1–3.6). Findings were re-verified against the current tree before editing; the audit's "not findings" exclusions (bundle size, `MAX_SAFE_INTEGER` search bound, 480 BPM ceiling, defensive owner re-checks) were left untouched.

---

## 1. Summary

| # | Severity | Finding | Disposition |
| --- | --- | --- | --- |
| 1 | MEDIUM | `ownerDraftSafety.test.tsx` waits on storage, then asserts on UI that commits only after the persistence promise resolves; flaky in isolation (reproduces the CI failure). | **Fixed** — test now waits for the committed "Save changes" label before switching owners. |
| 2 | MEDIUM | `LessonChallenge.tsx` can show "Completed" beside "Not quite yet." after a wrong click following a correct answer. | **Fixed** — feedback no longer downgrades a completed challenge. |
| 3 | MEDIUM | `SearchModal.tsx` marks the highlighted row with a CSS class only; no `aria-activedescendant`, no `aria-selected`, no focus containment despite `aria-modal="true"`. | **Fixed** — combobox/listbox semantics, active-descendant wiring, and Tab containment; focus returns to the opener on close. |
| 4 | LOW | `storage.ts` `getTabLibraryOwner()` mutates module state (`tabOwner ??= …`) inside a predicate. | **Investigated — no change justified**; behavior pinned by a new characterization test. |
| 5 | LOW | `mutate()` collapses every rejection reason into one sentinel; callers re-probe. | **Investigated — no change justified**; the re-probe path is already covered by `ownerDraftSafety`. |
| 6 | LOW | Numeral parsing duplicated between `progressions.ts` and `ProgressionsPage.tsx`; page lookup can index `undefined`. | **Partially fixed** — page now delegates to `resolveNumeral` (identical output for valid numerals, one parser). Core fallback and flat-numeral parsing deliberately unchanged (see §7). |
| 7 | LOW | `ProgressionsPage` paces chords with wall-clock `setTimeout`, so audio drifts under throttling and notes overlap by ~0.7 s. | **Fixed** — all chords scheduled up front against the AudioContext clock, preserving 1.8 s note duration and 2.9 s chord spacing. |

No HIGH-severity defect was confirmed in the audit, and none emerged during remediation.

## 2. Baseline re-verification

Before editing, the baseline was re-measured rather than assumed:

- `npx tsc -b --noEmit` → exit 0, no diagnostics.
- `npx vitest run` → 37 files / 422 tests, 421 passed, 1 failed (the known `ownerDraftSafety` line-80 flake), 106.18 s.
- `npx vitest run src/components/ownerDraftSafety.test.tsx`, repeated 10× in isolation → 2 failures, both `1 failed | 12 passed`, always at the `Save changes` lookup.
- `npx vite build` → success; `index-BisPjcSm.js` 541.81 kB (167.01 kB gzip), `index-C-C7CYjI.css` 64.71 kB, Vite's >500 kB chunk warning (pre-existing; excluded from scope).

## 3. Changes

### 3.1 Test synchronization (`src/components/ownerDraftSafety.test.tsx`)

Two tests waited only for `getProgressions()` to reach length 1 and then asserted on a button label. `changeProgression` persists and calls `notify()` before `save()`'s continuation runs, so the row is observable while the builder's `setSavedId` has not yet executed; the page therefore still renders "Save progression". The added `waitFor` on the "Save changes" label asserts the UI state the subsequent click depends on, without weakening any safety assertion:

```tsx
await waitFor(() => expect(getProgressions()).toHaveLength(1));
// The "Save changes" label commits only after the persistence promise
// resolves; waiting on storage alone can observe the pre-commit UI.
await waitFor(() => expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument());
```

The failing test (`keeps a loaded progression tied to its original account even before further edits`) and the latent instance in the adopt-guest-draft test both received the guard. No production code was changed; the ordering of persistence writes and the owner guard were left exactly as-is.

**Verification of the fix:** 10/10 isolated runs green (13 tests each). **Verification of the diagnosis:** with the same two lines removed, 4 of 10 isolated runs failed (`1 failed | 12 passed`), confirming the guard — not chance — is what removes the flake.

### 3.2 Lesson feedback contradiction (`src/components/LessonChallenge.tsx`)

`correct` previously meant only "the last click matched", so any click after a completed challenge rewrote the feedback to "Not quite yet." while the header pill still read "Completed". The feedback expression now distinguishes three states: first-attempt miss (`Not quite yet. <hint>`), correct (`You got it. <explanation>`), and post-completion replay (`You've already completed this challenge. <hint>`). The badge, the sticky `completed` flag, the `role="status"` announcement, and the separate `role="alert"` save-failure line are unchanged; `aria-pressed` still reflects the selected option.

The completed state is deliberately not re-saved on a wrong click — `markLessonComplete` remains the only completion write, and wrong answers still never lock the learner out.

### 3.3 Search palette accessibility (`src/components/SearchModal.tsx`)

The palette now uses the ARIA combobox pattern rather than a bare text input with a visual highlight:

- The input carries `role="combobox"`, `aria-autocomplete="list"`, `aria-expanded` (true only while results exist), `aria-controls="search-results"`, and `aria-activedescendant` pointing at the highlighted row's id.
- The result container is `role="listbox"` (omitted when empty); each row is `role="option"` with `aria-selected` reflecting the highlight and a stable `id` derived from the result key.
- A Tab handler on the dialog container wraps focus between the first and last focusable element and pulls focus back inside if it somehow escapes, mirroring the containment discipline already used by `SaveProgressionDialog.tsx`. Arrow/Enter/Escape handling is unchanged; Enter still opens the highlighted row.
- Focus is now restored to the element that opened the palette when the modal closes (the previous behaviour left focus on `<body>`), and opening resets query/highlight as before.

`aria-label` values, result ordering, the 12-chord / 24-total caps, and the empty state are unchanged. No accessibility library was added; the implementation uses the attributes the component already had the behavior to support.

### 3.4 Owner binding (`src/core/storage.ts`) — investigated, not changed

`canReadLibrary()` calls `boundOwner()`, which binds `tabOwner` on first use. This is deliberate and load-bearing: binding before a lock wait is what prevents a tab from adopting an owner chosen mid-flight, and `switchLibraryOwner` increments `ownerTransitions` synchronously before awaiting, so any probe made while a switch is in flight returns `null` and reads return empty. Splitting binding into a separate explicit step would move the bind point and add a new failure window without changing an observable outcome; the audit's own alternative (document the "may bind" contract) was judged insufficient on its own, so the behavior is instead pinned by a test (§4.3) rather than restructured.

### 3.5 Mutation sentinel (`src/core/storage.ts`) — investigated, not changed

`mutate()` intentionally collapses every rejection into one fail-closed sentinel, and every caller already re-probes `getTabLibraryOwner()` / `libraryReadIssue()` after the await to distinguish "owner changed" from "unavailable". Converting to a discriminated result would change a widely-used internal signature and alter user-facing messages in `ProgressionBuilder` and the favorites/notes hooks; the audit rated the value low until a caller needs the distinction. No caller does today.

### 3.6 Numeral parsing (`src/core/progressions.ts`, `src/pages/ProgressionsPage.tsx`)

The page re-implemented degree resolution with a second `replace(/[^iv]/g, '')` and a zero-based `indexOf` lookup. It now calls the shared `resolveNumeral(numeral, triads, sevenths)`, so "Build your own" chords and template chords come from one parser and cannot drift. For every numeral the picker can emit (`i`…`vii`, plus `7` suffixes) the output is identical — the page's zero-based index and the core's `degree - 1` address the same table slot — and the new test asserts the rendered chords (`ii` → Dm, `V7` → G7 in C).

Deliberately **not** changed: `numeralToDegree`'s fallback to degree 1 for unrecognized input, and any flat/secondary parsing (`bVII`, `V/V`). Supporting those alters music-theory vocabulary and chord spelling, which the remediation scope excludes absent a product requirement; adding a silent alternative would risk emitting a confidently wrong chord. The page's `table[-1]` possibility remains unreachable because the picker only emits diatonic numerals, and `resolveNumeral` is not exported outside the app's progression paths.

### 3.7 Demo playback (`src/pages/ProgressionsPage.tsx`)

The previous helper scheduled chord *n* only after awaiting a 1.1 s wall-clock timer, so background-tab throttling slid the samples relative to the audio clock and consecutive chords overlapped by roughly 0.7 s. All chords are now scheduled in one pass from `audio.currentTime + 0.02`, with each chord start derived as `start + index * 2.9` — the same 2.9 s step the timer produced — and each note still 35 ms apart with `duration: 1.8`. This keeps sample selection, chord ordering, note duration/spacing, and the absence of a stop control identical, while removing the wall-clock dependency. It reuses `playMidi`; no second scheduling system was introduced.

## 4. Tests added

| File | Tests | Purpose |
| --- | --- | --- |
| `src/components/LessonChallenge.test.tsx` | 5 | First-attempt miss; correct completion; miss-then-correct; **post-completion wrong click keeps "Completed" and drops "Not quite yet"**; persisted completion replayed. |
| `src/components/SearchModal.test.tsx` | 6 | Combobox/listbox/active-descendant wiring; arrow-key highlight with `aria-selected`; Enter opens the highlighted row; Tab containment and wrap; Escape closes and restores focus; empty query drops the active-descendant reference; pointer and keyboard selection agree. |
| `src/pages/ProgressionsPage.test.tsx` | 3 | All chords scheduled in one pass against the audio clock (fails if the 1.1 s wall-clock gate returns); custom sequences keep the same spacing; picker numerals render the expected diatonic chords. |
| `src/core/storage.test.ts` (added case) | 1 | Characterizes owner binding: a read binds the tab, reads are blocked mid-switch (`null` owner, empty favorites/lessons), and the tab rebinds to the new owner afterwards. |

Regression validity was checked by temporarily restoring the pre-fix implementations: the playback tests fail 2/3 against the old helper, the contradiction tests fail 2/5 against the old feedback expression, and all six SearchModal tests fail against the old component. `src/app.test.tsx`'s existing global-search test was updated from `getAllByRole('button', …)` to `getAllByRole('option', …)` because result rows now carry the option role; its behavior (search "G7", click, land on the G7 page) is unchanged.

## 5. Validation

| Check | Command | Result |
| --- | --- | --- |
| Isolated ownership spec | `npx vitest run src/components/ownerDraftSafety.test.tsx` ×10 | 10/10 runs, 13/13 tests each |
| Full unit suite | `npx vitest run` | 40 files / 437 tests, all passing (baseline 37 files / 422 tests, 1 known failure) |
| Targeted component set | ProgressionBuilder, components, ownerDraftSafety, LessonChallenge, SearchModal, ProgressionsPage, scales-progressions, progressionAudio | 8 files / 91 tests passing |
| Type checking | `npx tsc -b --noEmit` | exit 0, no diagnostics |
| Production build | `npx vite build` | success; JS 542.71 kB (167.42 kB gzip), CSS 64.71 kB, `index.html` 0.70 kB; the >500 kB chunk warning persists unchanged in kind (541.81 kB before) |
| Playwright / e2e | `npx playwright …` | **Not executed** — no browser binaries are installed in the sandbox (`~/.cache/ms-playwright` absent) and the browser download host is outside the permitted network allowlist. No e2e spec was added or modified. |
| Real-browser keyboard behavior | — | **Not executed** — no live browser available. Keyboard behavior is covered by the jsdom keydown tests above, which exercise the same handlers but not real focus management, screen-reader output, or browser-level Tab order. |

The full suite was run three times during remediation (422 → 436 → 437 tests); every run after the test-sync fix was green.

## 6. Diff summary

Production code (net +102 / −37):

- `src/components/LessonChallenge.tsx` (+10/−2) — feedback states.
- `src/components/SearchModal.tsx` (+70/−12) — combobox/listbox semantics, focus trap, focus restoration.
- `src/pages/ProgressionsPage.tsx` (+20/−23) — shared numeral resolution; upfront audio-clock scheduling.

Tests (+6 in `ownerDraftSafety.test.tsx`, +16/−1 in `storage.test.ts`, 1 line in `app.test.tsx`, plus 242 lines in three new spec files). No dependency, lockfile, configuration, style, or `src/core` production file changed. `dist/` was rebuilt for verification and is gitignored; `node_modules/` remains ignored.

## 7. Remaining risks and limits

- **No live-browser verification.** ARIA wiring is asserted structurally (roles, names, `aria-*` values) and keyboard handlers are exercised in jsdom; actual screen-reader announcements and browser focus behavior were not observed. The Tab-containment handler runs on the dialog container, so it depends on keydown bubbling from the focused element — true for all focusable descendants, but not verified in a real engine.
- **`aria-activedescendant` transient.** When a keystroke shrinks the result set below the current index, one render can occur before the clamp effect runs; the attribute is omitted in that frame rather than pointing at a missing id. Harmless, but it is a one-frame inconsistency.
- **Playback timing is preserved, not improved musically.** The 2.9 s step and 1.8 s ring-out are unchanged by design; the fix removes drift, not the overlap. Chord onsets are now scheduled far in advance, so (as before) playback is not cancellable from the page.
- **Unchanged latent items.** The `mutate` sentinel, the owner-binding side effect, and the core numeral fallback remain as documented in §3.4–3.6; none is reachable from the shipped UI today.
- **Single-tab assumption.** `getTabLibraryOwner` characterization covers one tab; cross-tab behavior is covered by the existing `libraryLock` and `storageSafety` suites, which were run as part of the full suite.

## 8. Conclusion

All three MEDIUM findings are resolved with targeted changes that preserve existing architecture and ownership guarantees; the two LOW items that were actionable were addressed (one fully, one by removing the duplicated parser), and the remaining LOW items were investigated and left unchanged with rationale. The remediation adds regression coverage for every behavioral change, and the previously flaky ownership test now passes ten consecutive isolated runs.
