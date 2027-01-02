# Mobile browser stability investigation (4.82)

Reported symptom: repeated automatic reloads ending in a browser “a problem repeatedly occurred” message. The actual affected device and browser version have not yet been provided; no Safari crash log is available. Renderer termination on that device has therefore not been reproduced or conclusively attributed.

A measurable rendering regression was found in the new night photograph: animating `background-position` on a full-screen photograph while multiple overlapping cards, fixed navigation and header applied backdrop blur. This incurred continual full-screen paint work. The photograph now moves with a transform on one bounded pseudo-element; mobile backdrop blur is removed. The photograph and slow movement remain. Background movement pauses while the page is hidden.

Chromium, viewport 390 × 844, device scale 3, guest home, same 12-second idle observation:

| Metric | Before | After |
| --- | ---: | ---: |
| Renderer process CPU seconds | 11.69 | 1.88 |
| Style recalculations | 741 | 371 |
| JS heap used, bytes | 4,528,712 | 4,572,000 |

These single-run measurements include startup and are evidence of reduced load, not proof of Safari crash resolution or a universal performance guarantee.

Additional changes: hidden party/battle update loops skip work, shop images decode lazily, and full backups capture vocabulary once instead of twice. Draft capture no longer serializes and parses freshly constructed master/progress objects again. No learning data is removed and save cadence is unchanged.

Validation: `node --test tests/*.test.cjs`, `node tests/site-stability.smoke.cjs`, and shop/profile/library/flashcard browser regressions. The stability smoke checks 200 tab changes over 40 seconds, browser errors/crashes, post-GC heap growth, one background instance and compositor animation configuration. Shop tests also verify one vocabulary capture per backup and purchase/equipment save/load.

## Follow-up: product management (4.92)

The user narrowed the symptom to opening product management, before choosing any photograph. The previous idle-home test did not cover this path adequately.

The authentication handler was rebuilding the entire hidden vocabulary list before opening administration. This unrelated work is removed from both password-overlay and prompt authentication paths. The admin-specific tests assert zero vocabulary renders on authentication.

Administration also previously rendered every product image and recreated the screen after a fetch, even if there were no catalogue changes. Management and shop views now show at most eight products per page. Previews are generated at 64 pixels and cached in a bounded 24-entry cache, rather than displaying full-size product images. Photo decoding is serialized, uses resized ImageBitmap decoding where supported, avoids a second original-file base64 copy, and releases bitmaps, object URLs and canvas buffers. Stale queued requests are skipped. New products save their small previews alongside the full artwork.

Repeated catalogue reads are coalesced for 60 seconds; changing admin tabs/pages does not refetch all artwork. Fetch completion only redraws the current, unchanged management session when the catalogue changed and no editor is open. Pending updates cannot recreate a screen the user left. Background movement pauses in administration.

`tests/shop-admin-stability.smoke.cjs` exercises 40 distinct 2048-pixel photographs, bounded pagination, 30 editor opens/closes, post-GC JS heap growth and one catalogue fetch. This is synthetic Chromium coverage, not reproduction of the affected browser's termination. At the time of the investigation a read-only query of the live product collection returned zero products, so large live catalogue images alone cannot be established as the cause of this user's report.

## Follow-up: password screen itself (5.02)

The user clarified that the crash occurs every time while the password screen is open, before successful authentication. The earlier management tests primarily passed through this screen quickly and did not model remaining in it.

The password overlay still contained an inline full-screen `backdrop-filter:blur(8px)` and a glowing game card. This overlay was missed by the prior mobile blur selectors. Opening it also immediately focused a 14-pixel password input, which can activate the mobile keyboard and automatic viewport zoom at the same time as the overlay appears. These are concrete rendering hazards; the actual Safari termination has not been reproduced.

The screen is now an opaque, static surface without backdrop filters or game effects. Background panels are hidden and animations pause while it is open. The input is 16 pixels and no longer receives automatic focus. Password input events do not mark learning data dirty, and pending background snapshots defer until the prompt closes; pending learning changes are retained and saving resumes afterward. Closing clears and blurs the password field. The visibility state class does not use an `admin-` prefix, avoiding false matches in legacy role detectors.

Coverage includes 31 password prompt opens, wrong-password/cancel paths, a 10-second dwell, simulated viewport shrink, no automatic focus, paused background movement, and deferred save/resume. Unit tests cover password events not scheduling snapshots. Safari/WebKit installation was attempted, but browser downloads were blocked with HTTP 403 “Domain forbidden”; these checks therefore ran in Chromium and cannot certify real-device Safari behavior.

## Authentication isolation (5.12)

The user reports continued termination while entering the password, so reducing overlay effects has not resolved their case. Authentication is now a standalone static document (`admin-access.html` / `admin-access.js`), reached with `location.replace` so the old application page is not retained as a history entry. It loads none of the main app scripts, Firebase, data collectors, DOM watchers, timers, animated backgrounds or catalogue images.

There are no native input or editable elements on that document. Password entry uses an on-screen keyboard with a masked output and optional physical-keyboard events. This removes the native secure-input/autofill/software-keyboard/viewport-resize path rather than making another rendering adjustment to it. Input is bounded to 64 characters. No password is persisted. Existing administrator passwords are checked in the isolated document as before; the app's existing client-side administrator gate has not been converted to server authentication.

A short-lived, owner-scoped, one-use session ticket returns the user to product management after application reload. Pending saves are recorded locally and rescheduled on return. Learning records and owned products are neither cleared nor reset. The standalone test checks incorrect entry repeatedly, on-screen entry, returning to the management UI, ticket consumption and retention of an actual vocabulary-progress key and owned-product key. Component management tests now exercise ticket restoration independently of standalone keyboard tests.

Actual real-device Safari termination remains unavailable for reproduction in this environment. This design removes both the application's active input-time workload and the native password-field path implicated by the user's latest report; passing Chromium tests does not establish that every possible browser/device crash is eliminated.

## iPhone home-screen app and continuous DOM feedback (5.22)

The user has now identified the affected client as an iPhone 16 running the Safari-installed home-screen app, at `https://gentoopeng.github.io/AIglish-study-English/index.html`. The latest report covers multiple operations since the home redesign, not just authentication. Main already contains the previous 5.12 fixes. The earlier authentication-focused hypothesis does not explain this broader report.

A deterministic bug was reproduced in `applyPartyUnifyPatch`: it observes `#ptyList` recursively, then on every notification deletes/recreates sorting controls, replaces stat markup and appends all cards. Those writes notify the same observer again after 40 ms. With one unchanged card, an isolated browser fixture recorded 250 child-list mutations over two seconds. After the fix, the unchanged fixture records zero mutations during the equivalent idle interval; changing enhancement level still updates the stats. The observer disconnects during its own writes, sorting/stats are idempotent, hidden party views do not render, and the newer catalogue retains ownership of its own controls. Older catalogue renderers no longer compete with the current `gm-active` renderer. Enhancement watchers only respond to catalogue/modal changes, rather than rescanning all app buttons whenever the study timer or home profile changes.

These are reproduced application bugs and unnecessary workload; the isolated feedback loop is **not proof** that it caused this particular device's process termination. The current main renderer can supersede that legacy list, and the pre-fix guest idle profile did not exhibit the same continuous loop.

`rendering-safety.js` runs before styling/application startup and selects a stable rendering mode on iPhone/iPad, including installed home-screen apps. The mode retains the night photograph as a single static background, stops decorative animation/transition effects, removes backdrop captures/filters, and releases permanent `will-change` promotion. Functional flashcard transforms remain enabled. A CSS cascade layer makes these important rules win over later injected legacy styles, including the previously missed full-screen battle background. Locked shop previews remain obscured with a static opaque cover. Other platforms retain the animated night photo. No learning, study, inventory, ownership, deletion, save or cloud storage data is reset or cleared.

Validation:

- All 68 data/model tests pass, including preservation after crashes, stale loads, deletion races and purchase restore.
- `ios-rendering-stability.smoke.cjs` reproduces the original feedback condition, checks that changed stats still render and hidden cards stay idle, then exercises the iOS/PWA feature branch with owned inventory, 144 tab changes, six profile saves and reload. It checks retained learning/owned-product keys, scoped enhancement/modal behavior, bounded post-GC heap growth and no visible animation/filter/backdrop surfaces.
- Standard mobile rendering: 200 tab changes over 40 seconds, no renderer/page errors and 471,784 bytes of post-GC heap growth in this run.
- Product administration: 40 synthetic 2048-pixel photo products, 30 editor opens, pagination, 64-pixel thumbnails, one catalogue read and no renderer/page errors; approximately 1 MB post-GC heap growth in both ordinary and iOS-feature-branch runs (`TEST_IOS=1`).
- Standalone administrator authentication, catalogue creation/purchase/cloud restore, profile photo/settings persistence and flashcard navigation regressions pass.

The iOS user agent and `navigator.standalone` are emulated in Chromium; this is not a Safari-engine or physical-device test. WebKit installation and access to the live Pages URL remain blocked by HTTP 403 domain restrictions in this environment. Real-device termination remains unverified. Avoid reporting these tests as a guarantee that the user's crash is resolved. GitHub API access is also forbidden; the feature branch can be pushed, but opening the review uses the compare URL when PR creation is unavailable.

## Native password keyboard and responsive product editing (5.32)

The user requests the ordinary device keyboard, no login-page transition after authentication, feedback when product saving appears to freeze, and a compact editor with a readable selling checkbox. This revision supersedes the custom keyboard / whole-document navigation described under 5.12.

Authentication still runs in the static `admin-access.html` document, now with a native 16-pixel password input. The main application embeds it in a small opaque modal iframe rather than replacing the page. Completion/cancellation uses same-origin messages checked against the iframe's window and the pending nonce; the existing owner-scoped, one-use ticket is then validated by the shop. Application memory, login state and in-progress learning remain in place. No restart/bootstrap/cloud reload or login screen is involved. A valid ten-minute admin session opens management directly. The iframe URL includes the application version to invalidate cached authentication markup. Background effects pause and pending learning snapshots resume on closing the prompt.

Product submission previously awaited Firestore write and verification without a progress label or wait limit, leaving a disabled button indefinitely when a connection stalled. It now shows saving/verification states immediately. A 12-second deadline exposes a confirmation action while retaining the pending request and submitted fields; confirming waits on the same request rather than submitting another write. A late server-verified success updates the catalogue and closes the current editor. Offline and rejected operations retain input and report the failure. Verification uses `getDocFromServer` when the actual Firebase SDK is present; synthetic test adapters use their mocked read. No cached-only read is used to declare a live product successfully saved. Existing catalogue entries retain their positions, and new saves return to the page containing the saved item.

Photos retain transparent PNG format for frames; backgrounds use JPEG. Artwork exceeding the existing 600,000-character storage limit is resized before submission instead of silently getting stuck behind an invalid save. Product form changes do not trigger unrelated personal-learning backups.

Modals follow Safari VisualViewport resize/scroll events so native keyboard visibility moves the form into the visible area; listeners are released on close. The editor has a compact photo row, two-column kind/price fields, 16-pixel native inputs, an explicitly sized 18-pixel checkbox and a nonwrapping selling label. Management shows four products per page. Tested sizes are 393 × 852, 360 × 640 and 393 × 430 (keyboard-height simulation); the editor has no internal overflow, and the ordinary mobile management page stays above bottom navigation.

Validation: 69 model/data tests; native password typing, wrong/cancel paths, message-source checks, no main-document navigation, retained runtime/learning/purchases; stalled write/deadline/single-write confirmation/late success; permission denial, offline input retention and retry; bounded large PNG import; price/image/publication changes and purchase/cloud restore; 40 photo products and 30 edit-dialog opens; profile and flashcard regressions. Browser coverage uses Chromium with iOS feature detection emulation, not physical-device Safari. No production cloud data was written by these tests.

## Save-time quiz and lower input/rendering workload (5.42)

The latest report is an unresponsive product-save button and renderer termination while typing product names; lower artwork quality is acceptable. A deterministic error was found during retry testing: `showPenguinLoading()` called `__updatePenguinText()` when an overlay was already visible, but that function had no definition anywhere in the application. Consecutive saves could therefore throw before submission. The missing updater now changes the existing label with `textContent`, and loader setup runs inside the submission error handler.

Product saving immediately shows the existing configured loading quiz in a separate native top-layer dialog, above the product editor. The first paint happens before artwork conversion and cloud work. Returning to editing or dismissing with Escape closes the quiz view while the authorized save continues; the existing status/deadline handles the result. Offline errors, denied writes, verified success and the 12-second deadline release this dialog. Confirmation waits on the same operation, including artwork conversion, rather than issuing a second write. Quiz answers use the existing canonical progress-saving path. The shared loading counter is released once, never forcibly reset.

The previous VisualViewport scroll handler measured and repositioned the focused dialog on every keyboard scroll notification. It now ignores scroll notifications, coalesces resize notifications once per animation frame and fixes the modal at a 12-pixel top inset while an input/iframe owns focus, with no geometry reads in that path. The editor hides the underlying application surfaces behind an opaque backdrop. The legacy whole-body contrast scan skips product editing. These remove avoidable input-time work; they do not establish a reproduced real-device Safari crash root cause.

Imported and edited artwork is resized before saving: transparent frame PNGs to 240 pixels (160 if still larger than 175,000 characters), background JPEGs to 400 pixels at quality 0.45, and previews to 48 pixels. Existing unsaved catalogue entries and purchased items are not rewritten or reset. Artwork is processed serially and decoded resources are released as before.

Validation includes 500 synthetic viewport-scroll/composition events and 100 resize events while focused, with zero dialog geometry reads; a visible save-time quiz and retained answer after timeout; one-write confirmation; denied/offline retries; smaller PNG import; late responses not replacing a newer editor; authentication without login/navigation; purchase/ownership restoration; bounded 40-photo catalogue editing; mobile layout; profile and flashcard regressions, plus 69 model/data tests. Browser checks use Chromium with iOS feature detection, not the actual Safari engine. Tests use mocked cloud writes and do not alter production data.

## Inactive screen work and large vocabulary books (5.52)

The user reports termination across vocabulary/ranking screens and device heat. Instrumented idle runs reproduced permanent game/UI polling on unrelated screens: the enemy-ring interval ran 50 times in five seconds, the battle optimizer 17 times, the party/modal watchdogs 20 times each, and the legacy bridge 42 times. The whole-body contrast TreeWalker also ran repeatedly. This workload was present even with no active battle and no changing inventory.

`view-work.js` owns presentation intervals by visible tab. Permanent polls in multi/gacha/addon stop their native timers outside party/game (gacha uses party only), on document hiding, and during password/product editing. They resume once on return. The header keeps one slower visible-page poll. Transient restoration watchers, save-button binding, learning/count synchronization and autosaves retain their existing paths. The bridge polls once per second, the login recovery observer is confined to its gate, the obsolete full-body contrast scan is removed, and game-effect observers skip unrelated views before inspecting added nodes.

A 2,000-word book formerly mounted all 2,000 full cards, including hidden editing fields. The list now mounts 40 cards per page (98% fewer cards in this fixture) using a document fragment. Search/range/understanding filtering still examines the complete book. Rating a word retains the current page; changing book/filter resets it. The full in-memory vocabulary and canonical learning storage remain intact.

Ranking avatars and frame artwork use serially generated 64-pixel PNG previews with a bounded 12-entry shared cache. Podium shape comparisons retain references in memory rather than serializing full base64 photos into repeated DOM attributes. Study displays only write changed text; unchanged ledgers skip redundant serialization/local storage writes. Study timing still samples every 500 ms and retains its local persistence/visibility/pagehide and cloud-save behavior. Weekly chart refresh is confined to the study screen and throttled during live counting; explicit edits/week selection still redraw immediately.

Validation: 69 model/data tests; a 2,000-word mobile fixture verifies the 40-card bound, navigation, page-local ratings and full-book search; inactive timers stop/resume, hidden screens suspend presentation work, idle study DOM has zero mutations, and podium photos are 64 pixels. Existing daily/total ranking, study accuracy/pause/calendar edit/reload/multiple-tab ownership, vocabulary/POS/deletion, flashcard, product saving, and 144-tab-change/six-profile-save preservation checks passed. Tests use mocked external services. Real iPhone temperature and WebKit renderer termination cannot be verified with Chromium; these results demonstrate removal of measured workload, not a guarantee against every device crash. No learning, study-time, purchase or catalogue records are reset by this revision.

## Isolated product UI and functional flashcard motion (5.62)

The user still reports termination on entering product management. The product list and editor now live in `product-admin.html`, a minimal same-origin iframe document with inline styles, no scripts, no external fonts, no SDKs and no application/game DOM observers. Parent-owned event handlers retain the existing authentication checks, confirmed cloud writes, purchase state and save-time quiz. This isolates the UI and its input mutations; it does not unload the parent application or create a separate guaranteed WebKit process. Authentication retains the native password field and returns directly without page navigation or a login screen.

Management mounts four text-only product rows per page. Opening existing products does not decode their artwork, including thumbnails. Changing only a name, price or selling flag preserves the image bytes rather than recompressing them. Explicit photo imports still run the bounded serial compression path and show only a small generated preview. Queued home-preview decoding stops during management; unrelated presentation polling stays suspended and the application surfaces are hidden behind an opaque native dialog. Closing releases the iframe and its viewport listeners and resumes pending personal saves. Keyboard resize handling only coalesces viewport-height changes; it never measures the focused editor or handles viewport scroll events. A load label, return button and bounded load error avoid leaving an empty locked screen if the static document cannot load.

Two independent flashcard regressions were reproduced. The iOS stability CSS suppressed both decoration and action feedback. Narrow exceptions now restore float, flip, swipe departure and short disappearance effects, while the photographic background remains static, dragging does not run the float effect, and reduced-motion preferences remain respected. A legacy battle MutationObserver also treated flashcard disappearance particles as unwanted battle explosions and deleted them immediately. That cleanup now runs only during an actually visible multiplayer battle and explicitly excludes the flashcard stage/effects.

Validation: native authentication and failed product-document loading recover without navigating, losing runtime state or losing stored learning/purchases; product saving retains denied/offline inputs, confirms a single pending write, displays the loading quiz, compresses explicit uploads and preserves existing photo bytes on metadata edits; catalogue purchase/cloud restore passes. The iOS-feature stress fixture opens 40 large-photo products and 30 editors with no artwork decoded, no page/renderer errors, bounded heap growth and no leaked viewport listeners. The flashcard fixture verifies interpolated flip motion, swipe transitions, live disappearance particles, effect removal and reduced-motion behavior. Existing 69 data/model tests and large-vocabulary/inactive-polling regressions also pass.

These browser tests run in Chromium, including emulated iOS feature detection, with mocked cloud services. Physical iPhone Safari termination remains unverified; this revision removes measured work and isolates the reported UI without claiming that a device crash has been reproduced or universally eliminated. No learning, study, inventory, purchase or existing catalogue data is reset.

## Remove the home/shop runtime; sidebar identity only (5.72)

The user explicitly requests deleting the home contents and their related code instead of another shop-crash mitigation. The home tab and its startup routes are removed; login and startup now select vocabulary. Home announcements, hero/profile renderers, shop/catalogue/purchases UI, product administration/authentication documents, appearance settings, decorative starfield creation and their styles/listeners are deleted, including the legacy home study-display injection loop. The old shop and appearance scripts are no longer shipped or referenced. Ranking avatars retain ordinary photos, bounded thumbnail generation and multiline names, with no purchased-frame or name-color application. The shared background is a single static night photograph. Flashcard action animation fixes remain.

`profile.js` provides one inline hamburger-menu form with name and photo fields only. Explicit icon imports use the bounded serial 240-pixel JPEG path and release decoded resources. Identity stores locally before displaying success and retries cloud transactions after failures; transaction writes merge into the existing user document. Newer local settings survive older cloud/backup records, and account checks prevent delayed work from updating another account. The vocabulary loading quiz and pin controls move to `loading-quiz.js`, independently of the deleted home UI.

Deleting a feature does not delete stored learning, study, inventory or historical purchase/settings records. Existing appearance values remain archived in backup storage but are neither presented nor rendered. The backup sanitizer retains newer identity records and unions archived ownership IDs; full saves retain their ordinary learning and inventory paths. No production data is reset or cloud documents deleted.

Validation: 64 current model/data tests pass after replacing tests for the removed shop with identity preservation tests. Browser checks cover the absent home/shop/admin documents and requests, startup on vocabulary, sidebar name/photo save and reload, icon compression, older-backup protection, offline profile retry, retained learning/purchases and independent loading quizzes. Existing people, three-metric ranking and retry/profile-detail sync, public vocabulary, workbooks, study timing/calendar, large-vocabulary/polling suspension, iOS rendering/tab-change/identity-save/reload and flashcard motion/settings checks pass. Browser tests use Chromium with mocked cloud services and emulated iOS feature detection; real iPhone Safari termination is not verified.

## Startup script warnings and diagnosable errors (5.82)

The user reports an intermittent script-error warning on opening the application and cannot provide its exact text. A browser-executed external classic script was still fetched from `unpkg.com/lucide@latest`, without a version pin or same-origin delivery. Browser errors from classic cross-origin code can be reduced to the unhelpful `Script error.` message. This is an identified dependency/diagnostic risk, not a reproduced cause of the user's warning.

The ISC-licensed Lucide 0.468.0 UMD bundle and license are now shipped under `vendor/lucide`; the browser no longer requests unpkg or follows a changing latest build. All statically referenced icon names exist in this version. Actual icon creation now runs in the network-blocked smoke fixtures, where earlier tests aborted the external script and consequently skipped that runtime path.

Error collection moves out of late-loaded multiplayer code into `runtime-errors.js`, before application scripts. It captures real script errors with source filename/line and promise rejection locations from browser stacks. A single visible warning surface shows these details. The last eight records remain in memory via `AppErrors.snapshot()`; query parameters and stacks are not retained or sent to a service, and no application/learning records are modified. Errors remain reported, rather than being suppressed.

Validation: startup with a saved session, three reloads and tab navigation work with external networking blocked and the real local icon library active; saved learning records remain unchanged. A real same-origin script that throws before the main app loads produces a warning with its original file and line. A real rejected promise retains its script location. Synthetic repeated errors keep eight records, strip source query parameters and create no duplicate toast/listeners. Sidebar photo/name persistence, flashcard settings/motion, vocabulary/POS/deletion and current 64 model/data tests pass; mobile-workload and iOS rendering/tab/profile preservation regressions also pass. Tests use Chromium with mocked external services, not physical Safari. The user's specific warning remains unreproduced; this revision removes the external unpinned script path and makes a remaining failure attributable.

## Reproduced local-storage quota failure and durable large-value storage (5.92)

The screenshot provides the exact failure: `The quota has been exceeded. (study-time.js:130)`. That line wrote the timer's four display/statistics keys directly to localStorage without handling an exhausted quota. The canonical ledger had its own catch, but this subsequent throw interrupted the interval before the display refreshed. Book masters, duplicate caches, artwork and whole saves also occupied the same small origin-local quota. This identifies a real storage failure; it does not establish that every reported WebKit process termination has the same cause.

`app-storage.js` retains the application's synchronous storage read/key-enumeration interface while moving large values (at least 65,536 characters) and writes that exceed native quota into IndexedDB. Startup first restores these values, then migrates large legacy records in the application's own namespaces. Native copies are removed only after a successful durable transaction, and changed native copies are not removed. No record is pruned; retired catalogue values and old snapshots remain retrievable. Records belonging to other apps on the shared GitHub Pages origin are not migrated. Smaller normal writes stay native; failed native writes are coalesced in a bounded-by-keys pending map and queued to IndexedDB at the end of the current task. On persistence failure the pending data remains in memory, failure is reported once, and retries back off; this is not misrepresented as durable success.

`app-loader.js` restores the storage view before any application module reads startup state, then loads preloaded scripts in their original order. Core initialization waits for every module, avoiding the previous assumption that all deferred scripts precede startup. If storage restoration fails, startup stops with a visible message rather than initializing empty learning records. Buttons remain disabled until the modules are available. Full-save and profile success labels wait for `AppStorage.flush()` to complete. Pagehide/visibility changes also flush pending requests. IndexedDB-backed changes notify other current-version tabs through BroadcastChannel. Fallback study-tab leases use native coordination only; a failed lease cannot grant both tabs ownership. Timer display writes have a catch and do not abort the interval.

Validation uses real browser storage filled to its native quota, with the screenshot's timer-key write failing as `QuotaExceededError` before the adapter loads. After migration a 2,000-word book opens with 40 mounted cards; a new understanding record is saved; forcing continuing quota failures does not stop the live study timer; reload retains understanding, workbook, historical purchase and saved-snapshot values. Latest-write/deletion ordering and cross-tab updates pass. Aborted migration preserves the original native record and blocks unsafe startup. The integrated full-save reports success only after a durable transaction, rejects an aborted write and retains pending data for retry. Another app's native record remains unchanged.

Existing 64 model/data tests, normal startup/error diagnostics, sidebar identity, library/public sharing/POS/deletion, workbooks, shared notes, study accuracy/calendar/multiple-tab ownership, ranking retries, flashcard motion/settings, large-book workload and iOS-feature tab/profile/reload checks pass. External services are mocked; no production cloud records are reset or deleted. Tests run in Chromium, including the iOS feature branch; physical-device Safari process termination remains unverified. IndexedDB uses browser-managed device storage and cannot guarantee persistence when that storage itself is unavailable or the user clears site data.

### 6.02: interrupted rating writes and storage recovery

The 5.92 adapter could read an older IndexedDB value ahead of a newer surviving native value. A browser regression now reproduces this with quota-triggered migration followed by an older app/tab writing native storage: the old adapter returns `bad` and drops the second rated word, while the corrected adapter returns both saved `ok` ratings after reload. Startup reconciles surviving native records before modules read them.

Understanding snapshots retain their synchronous native working copy when capacity allows and also commit an IndexedDB mirror. Native quota fallback queues a progress value and its paired `__ts` together, so a newer edit date cannot precede its overflow data. An aborted mirror transaction leaves the native rating available on restart. Confirmed IndexedDB broadcasts update other tabs' native rating copies; native removal during migration is not treated as a logical deletion. Explicit rating resets remain supported.

Closing flashcards and capturing full drafts preserve canonical saved ratings instead of overwriting them from an older displayed list. Full backups no longer include a second `vocabList` copy alongside `vocabMaster` and `vocabProgress`. Whole-account autosaves coalesce for 15 seconds; local ratings are still written per answer and the IndexedDB queue is explicitly flushed every fifth flashcard swipe. This reduces repeated large serialization without postponing the ordinary synchronous rating write.

Validation: 66 model tests; real Chromium quota/abort/reload/two-tab regressions, startup diagnostics, 2,000-word mobile workload, study calendar/pause/restart, flash animation and library management. Existing saved records, purchases and workbooks are not reset. These checks do not prove that physical iPhone Safari/WebKit renderer termination has ceased, and cannot establish whether records already overwritten on the user's device can be recovered.

### 6.12: block saves during hydration and protect answers from full-save restore

An actual 6.02 browser regression reproduces rated words becoming `none` after startup: a full save created at 2,000 ms contains default/empty progress, while canonical answers were last edited at 1,000 ms. Restoring by the newer full-save timestamp overwrites the answers. The same baseline fails in Chromium and WebKit. This confirms a separate loss path that the 6.02 storage quota tests did not cover.

Startup now awaits the selected textbook before running post-load hooks, invokes pre-load hooks once, and gates autosaves, full saves, draft capture and rating updates during hydration. Book loads use request sequencing and account/book checks before applying a loaded list. A save that cannot proceed does not clear its pending autosave marker or report success.

`learning-data.js` separates explicit answers from snapshot restoration. Explicit answers carry per-word edit timestamps; a legacy full save's newer backup date cannot downgrade existing answers. Explicit user resets remain supported. A separate recovery ledger is updated from actual answers and safely merged recovered ratings, and survives an empty/deleted primary snapshot. Startup also checks canonical understanding archived inside full saves, instead of ignoring that potential recovery source. Empty/default cached drafts now allow a cloud progress read; a newer but empty local timestamp cannot exclude an older nonempty cloud record. Flashcards and loading quizzes update only answered words, retaining words outside the displayed list. Permanent book deletion removes its recovery record too.

Compatibility tradeoff: legacy remote records without per-word edit timestamps can fill missing/default local words but cannot replace established local answers; other devices should use 6.12 for explicit timestamped changes. No learning data reset or browser-storage wipe is performed. Recovery requires some remaining valid record on the device or in an accessible backup; this environment cannot establish whether a particular user's lost records are still available.

Validation: 75 model tests passed. The new empty-save/load-time/repeated-reload/recovery regression passed in both actual Chromium and Playwright WebKit 26.5; the 6.02 baseline failed in both. WebKit quota, library management and study-time tests passed. Chromium storage/recovery/startup, library, flashcards and mobile-workload checks passed. Two additional Chromium-oriented tests did not pass unchanged in WebKit: the flip transform stayed identity in the headless animation check, and a 180 ms presentation-interval assertion failed. These results are not treated as passes or proof of full Safari/iPhone stability. Physical iPhone/PWA testing and production account recovery remain unverified.

### 6.22: responsive ranking loads and quiz feedback

Leaderboard reads no longer wait for the player's cloud synchronization transaction. Production Firestore queries order by document ID and request 50 users per page. Conversion yields to the event loop every eight records and between pages. Cached rows keep only names/counts and podium-candidate photos, dropping obsolete profile appearance payloads and noncandidate photos. This reduces peak snapshot size, retained image data and long uninterrupted parsing work. It does not create a server summary collection or change learning counter semantics.

First loads and manual refreshes use the existing delayed loading quiz. Fast reads complete before its 280 ms display delay; normal background refreshes leave a previously loaded podium visible. Reads have a 15-second deadline, restore the refresh button and remove this request's loader reference on failure, and ignore late results. Navigation releases the loader reference without disturbing other loading operations. Temporary tab listeners are removed on completion. Details open immediately from cached values and refresh in place, with an independent five-second deadline.

Quiz finalization now commits each answered word explicitly; passing a null word number would preserve canonical ratings but omit new quiz answers after 6.12. Quiz source responses also check that their overlay is still current, and answers are not applied to a different account after an identity change.

Validation: 75 model tests; ranking responsiveness/quiz tests in Chromium and actual Playwright WebKit 26.5 with a blocked synchronization transaction, 120 users in three pages, event-loop turns, deferred quiz answers, immediate detail display, stable background refresh, timeout/late response handling and listener cleanup. Existing ranking synchronization, three-metric layout, flashcard settings and empty-save understanding regression checks passed; the understanding regression also passed in WebKit. Tests mock Firestore and do not modify production accounts. Physical iPhone/PWA memory-pressure crashes and production network timings remain unverified.

### 6.32: static photo background in the hamburger menu

The sidebar offers the existing background or an imported photograph, plus a horizontal focus slider for landscape images on portrait phones. One fixed `cover` layer preserves aspect ratio without animation, transforms or filters. Body isolation prevents its negative-z-index layer from disappearing behind the body's solid fill. Imported photos reuse the serialized profile image pipeline, producing a JPEG with its longest side at most 1,280 pixels at 0.65 quality. Input files over 12 MiB and output data URLs over 1,000,000 characters are rejected.

Selection, compressed photo and focus position use a per-account `aiglish_app_background_` record. Save confirmation waits for `AppStorage.flush()`; full backups already include this namespace, and restore now retains newer local background settings. Rapid toggles cannot apply a stale UI selection when persistence completes out of order. The background code does not write learning records. The conversation's classroom photograph was visible but its source file was unavailable in the workspace; it is not bundled as a preset. Users can select that photo from their device using the new menu.

Validation: 75 model/data tests passed. The new background smoke test passed in Chromium and actual Playwright WebKit 26.5: landscape compression/aspect ratio, static cover positioning, repeated and out-of-order toggles, reload persistence, account isolation, retained understanding, no horizontal overflow and no runtime errors. Closed-menu mobile screenshots were inspected. Existing sidebar identity, understanding boot/save/recovery, ranking responsiveness and flashcard settings checks passed in Chromium. External services are mocked; physical iPhone/PWA behavior and the unavailable original classroom file are not directly verified.

### 6.42: bounded directory reads, PWA restart fallback and consistent surfaces

Two remaining user-list paths fetched the whole Firestore `users` collection at once: today's study podium and the people directory. The directory retained complete documents, including obsolete profile appearance payloads, and decoded every listed avatar. This is a concrete source of peak snapshot memory and long-lived unused data; it does not prove the cause of a particular physical iPhone renderer termination. `UserDirectory.scan` now reads ten documents per page, yields after every document, serializes the study/directory scans, checks account/tab/visibility changes, and bounds network reads with a 15-second deadline. The separate total-ranking reader also reduces its pages from 50 to ten. Firestore query helpers are available in production; the unpaged compatibility path is used only when those helpers are unavailable, including older mocks.

Today's podium retains only three candidates with their ledgers/learning counter metadata, and caches successful reads for one minute; explicit refresh bypasses that cache. The directory retains active users and explicit friends with compact names/activity/goals. Current compressed avatars under 48,000 characters remain visible; oversized historical photos use initials in the list and are fetched for a requested detail instead. Detail documents are no longer written back into the directory's long-lived cache. No cloud/user record, learning counter or saved rating is deleted or reset.

The 6.32 body-wide isolation stacking context is removed. The single fixed photo now sits at z-index zero beneath the content container, with one constant dark overlay. Common cards across tabs use the same 0.93-opacity surface, and conflicting inline important backgrounds are removed. A priority cascade layer also covers late styles. Understanding gradients on `.word-row-container` remain unchanged. Background position is committed on slider change rather than repainting the complete photo on every input event.

The background import/focus controls move to a lazily mounted native dialog in the administrator menu. The existing application's password gate and native keyboard are reused; authentication does not navigate to login. The dialog's controls are removed from the document when closed, and upload handlers require the same account's current open administrator session. This is the existing client-side UI password model, not new server role authorization. Normal sidebar controls still switch previously configured backgrounds. Password/admin draft input no longer marks unrelated whole-account backups dirty; a successful setting change still saves and queues its backup.

For iOS/PWA, a small foreground heartbeat identifies a recent unclean restart. That next startup temporarily suppresses photo decoding/rendering through CSS; saved photos and all learning remain untouched. The menu explains the fallback and an explicit background selection can re-enable it. Ordinary visibility changes/pagehide mark a clean suspension. The diagnostic marker is excluded from whole-account backups. This is a conservative fallback that can also activate after a foreground task kill; it cannot detect every platform crash or guarantee against operating-system memory pressure.

Validation: 75 model/data tests passed. Chromium and actual Playwright WebKit 26.5 passed the DPR3 iOS/PWA regression with 65 profiles containing large unused appearance/statistics values, bounded ten-row queries, event-loop turns, correct daily/total podiums and recent-user lists, a 2,000-word paged book, distinct understanding gradients, consistent card surfaces, repeated navigation and simulated unclean-restart photo suppression without losing saved photos/ratings. Both engines passed the administrator password/import/save/reload background test and ten-row ranking/quiz test. Chromium additionally passed understanding boot/save/recovery, study-time/calendar/multiple-tab ownership, people details, ranking sync/details, sidebar identity, flashcard settings and the mobile-workload test. A separate 40-second/200-tab-switch workload reported 318,928 bytes of retained JS heap growth and 0.5 CPU seconds, without renderer failure. External services are mocked; physical iPhone16 installed-PWA crashes and real production snapshot/network costs remain unverified.

### 6.52: retire login popups and reduce cold-start work

Removed all three login-bonus implementations (the gacha implementation and two late patches), their polling/delayed modal paths, bonus configuration and obsolete bonus-dot styles. The first-login three-step tutorial, its generated styles and its separate IndexedDB flag/polling/restoration subsystem are also removed. Old completion/login-history keys remain ordinary preserved data; they are no longer required to suppress a popup. Existing gold, tickets, learning and game inventory are not reset, and login no longer grants new bonus rewards.

Both legacy definitions of `preloadAllTextbooksAndVocab` now synchronize the book index only. Unopened shared book masters are no longer downloaded, parsed and retained at every saved-session startup. Existing selected-book/cloud/local loaders remain responsible for the requested book. After successful full-save restoration, the global transient `__pendingGameSaveMemory` reference is cleared. Persistent backups, canonical ratings and the working drafts stay intact; on a restore failure the transient reference remains available.

Gacha content is built only after opening the party tab; the closed pool does not populate every character's artwork, and closing it or leaving the party tab removes its artwork nodes. Rebuilding its root now installs the delegated click handler once per page, preventing repeated handlers from toggling a pool twice or executing duplicate actions. iOS skips the three external font injection paths and uses existing device fallback fonts; the unconditional CSS font import is removed. Desktop font loading still uses the existing bundled-family stylesheet. This changes iOS typography to the system fallbacks, retaining Japanese/Latin text and existing understanding colors.

The hidden `introVideo` element and unused base video playback path are removed. The actual game runtime already overrides intro playback to start battles directly, so the video was unused while still presenting a browser resource-loading path. WebKit requested it even with the intermediate `preload="none"` mitigation; removing the element avoids that request. Compatibility entry points still start the battle. The old video file remains archived in the repository.

Validation: 75 model/data tests passed. The new Chromium and actual Playwright WebKit 26.5 iOS/PWA startup regression deliberately does not seed a tutorial-completion or bonus-suppression flag. It verifies no bonus/tutorial DOM or flag database/watchers, unchanged 321 gold/4 character tickets/5 item tickets, retained saved understanding, released transient backup, index-only sync with zero master fetches, zero iOS font/video requests, game/pool operation after rebuilding without duplicate toggles, battle-start compatibility, and three reloads preserving the data. Understanding boot/save/recovery checks passed in both engines. Chromium iOS rendering/polling/inventory/144-tab-change regression and flashcard settings passed; the existing mobile-workload and 40-second stability checks were also run. Physical iPhone16/PWA process termination and production network behavior remain unverified; these are concrete removed resource/polling/retention paths, not evidence that every reported physical crash has the same cause.

### 6.62: header background picker with portrait previews

Background selection moves from the hamburger menu to a small picture icon immediately left of the study clock. It opens a centered native dialog with horizontal scroll snapping, phone-viewport-ratio photo crops, selected borders and an explicit close button. Existing common overlay/card contrast and understanding gradients are unchanged. Both picker and admin dialogs mount only on demand; closing the picker removes all thumbnail nodes. No polling, automatic slideshow, backdrop blur or continuous animation is added.

The existing password-gated administrator menu registers named photographs, adjusts horizontal focus and removes artwork. The gate remains the application's existing client-side UI gate, not new server authorization. The gallery extends the existing per-account background feature; it is not a new globally published photo catalogue. Imported images remain bounded to 1,280 pixels/JPEG 0.65; previews are generated from the compressed result at 640 pixels/JPEG 0.55, with lazy decoding. Registration is limited to 12 photos and four million combined data-URL characters. The old single-photo record is read without startup writes and migrates after an explicit selection or edit.

Image catalogue data and small selection preferences are separate `aiglish_app_background_` records, retaining the existing IndexedDB-backed persistence/full-backup namespace and newer-local-record protection on restore. Switching does not serialize/rewrite the image catalogue. Reopening menus reuses normalized settings when stored records have not changed. Success waits for durable flush; stale completion messages cannot supersede newer selections. No understanding, inventory, balance or game record is written by this module.

Validation: 75 model/data tests; Chromium and actual Playwright WebKit 26.5 gallery smoke checks cover two-photo registration, incorrect/correct password paths, bounded image dimensions, portrait crop ratio, horizontal overflow confined to the slider, header controls without overlap at 393/320px, small preference writes, focus adjustment, rapid out-of-order save completion, reload/account isolation, legacy migration, background deletion and released preview nodes. Existing empty-save understanding/recovery and DPR3 iOS/PWA directory/contrast/understanding-gradient regressions pass in both engines. Chromium flashcard settings/version checks pass. External services are mocked; physical iPhone16/PWA behavior and production cloud persistence remain unverified.

### 6.72: explicit registration, bounded photo resources and startup-write ordering

Removed the photograph name field and gallery captions. Administrators choose a file and explicitly press **登録する**. Merely choosing a file does not decode or save it. During processing the button reads **登録中…** and disables duplicate clicks; successful IndexedDB completion reports the registered photo count. Failed confirmation can be retried without creating duplicate entries, and a cancelled upload cannot update a subsequently reopened administrator dialog. Registration adds a photo without repainting the active page background behind the native editor. The picture icon increases from 19px to 24px, retaining non-overlapping controls at 320/393px.

The prior `loading="lazy"` gallery did not bound decoding to visible photos: a controlled 12-photo gallery on a 393×852 viewport decoded 10/13 images in Chromium and 8/13 in WebKit after one second, including the default full-resolution PNG. The picker now assigns sources to at most three visible cards, clears offscreen sources, and revokes photo object URLs on removal/close. The active background also uses one revocable object URL instead of accumulating distinct base64 image URL sources; it releases that URL on switches and page suspension and restores the selected photo on foreground return. Background selection and stored JPEG data remain separate. Newly registered photos are bounded to 960px/JPEG 0.6, with 320px/JPEG 0.5 previews; previously saved photos remain intact and missing legacy previews are generated on demand. The same older-gallery fixture now decodes only three images in both engines. This is evidence of a removed resource path, not direct proof of why a particular physical iPhone process terminated.

Derived assets replace the default background PNG and the two small persistent header badge PNGs at their rendering paths. The default 2,013,396-byte PNG becomes a 61,398-byte WebP with a separate 4,210-byte preview; the header badge derivatives total 6,986 bytes. Original assets remain in the repository. Photo import now checks dimensions from at most 512 KiB of headers before invoking a browser decoder. JPEG, PNG, WebP, GIF and HEIC/AVIF `ispe` properties are inspected; unknown headers and photos above 13 million pixels or an 8,192px side are rejected with actionable feedback. A small compressed file can still expand to hundreds of megabytes, so a file-size check alone was insufficient. Profile icon import uses the same serialized preflight/decoder pipeline.

Full automatic backups defer while a native dialog is open, during five seconds after focusing/typing in a text field, and while the page is hidden. An idle focused field cannot defer backups indefinitely. Canonical understanding writes and `AppStorage` durability on page hide remain active. The existing pending-backup marker is retained; closing/blurring the editor or returning to the foreground schedules a retry. Opening the save panel reads its small metadata first and avoids parsing the complete backup just to display a date. A detected unclean-restart recovery session continues with a solid background across clean reloads until an explicit background choice; it does not overwrite the stored selection, photos or learning records.

The real native-quota regression exposed an additional startup race: an early rendering diagnostic overflow scheduled an IndexedDB write before the database opened, producing a false storage failure. Scheduled writes now wait for opening, explicit early `flush()` waits for hydration, and pending early values are excluded from the older-native-value migration. Dedicated real-browser tests seed conflicting old native/IndexedDB understanding and timestamps, write newer overflowing values immediately after loading the storage module, and verify both durability and reload preservation without false errors. Failed opening/migration still blocks application startup and preserves the original native data.

Validation: 85 model/data tests. Chromium and actual Playwright WebKit 26.5 pass the gallery resource workload at DPR3: explicit registration and pending acknowledgement, oversized-photo rejection before decode, failed-confirmation retry without duplicates, cancelled decode/reopened administrator, 12-photo gallery with 36 switches/12 administrator opens/60 tab changes, at most three preview sources and four live photo object URLs, zero live photo URLs while hidden, durable recovery across two reloads, explicit resumption, and retained understanding. Retained Chromium JS heap growth in the most recent workload was 315,604 bytes; WebKit does not expose the equivalent CDP heap metric. A separate 40-second/200-tab-switch workload measured 235,660 bytes of heap growth and 0.48 CPU seconds with no renderer crash. Both engines pass early-storage writes, normal understanding restore/save-race tests, PWA directory/contrast/understanding-color checks and the updated 320/393px sidebar gallery test. Chromium also passes native-quota/IDB-abort/cross-tab preservation, sidebar identity and flashcard settings. Browser network services are mocked; physical iPhone16/PWA termination, production cloud behavior and operating-system memory pressure remain unverified.

### 6.82: translucent shared surfaces and compact navigation

The common card surface opacity changes from 0.93 to 0.68 so the study-time and long-text reader cards reveal the selected photograph. The same surface rule still applies across tabs; word-row understanding gradients remain separate. No image decoding, animation, timer or persistence path is added. Vocabulary selection's three actions stay in one row with responsive spacing/type at narrow phone widths. Only the party navigation button is hidden; the party view, implementation and saved inventory remain intact.

Validation: existing DPR3 iOS/PWA directory/contrast/2,000-word understanding-color regression passes in Chromium and actual Playwright WebKit 26.5. An additional manual layout probe in both engines at 320px/393px verifies equal button top coordinates, no clipped button content, hidden party navigation and retained party-view content. WebKit screenshots were inspected for the toolbar and translucent study cards. Chromium flashcard settings/version regression passes. No physical-iPhone crash claim is made for this styling-only change.

### 10.10.00.25: durable background metadata and catalogue recovery

Version labels and asset cache keys now use the release time in Asia/Tokyo as `month.day.hour.minute`, replacing the prior decimal increment convention.

The previous storage facade returned after a successful first native write of a small value, without mirroring it to IndexedDB. Background selection preferences and small photo catalogues could therefore lack a confirmed IDB copy even after the background UI awaited `flush()`. The gallery reader also returned an empty gallery whenever its separate preference record was missing, even if the photo catalogue was intact. The extended browser regression fails against the previous storage module with `Missing durable background record: aiglish_app_background_GUEST-000`.

Background preferences now have a synchronous native copy plus an IDB mirror; catalogues of any size are mirrored, while large photo catalogues continue to bypass native storage. Existing native records migrate during hydration. A newer confirmed background record takes precedence over an older surviving native record by `updatedAt`. The gallery can read an orphan catalogue without writing an empty replacement. Catalogue mutations also retain a fallback mode/selection snapshot; switching still writes only the small preference and does not reserialize all photographs. Registration success still waits for confirmed IDB completion, and failure/retry/resource limits are unchanged. Existing full-backup inclusion and newer-local restore guards remain in place.

Validation: 85 model tests; Chromium/WebKit gallery checks confirm IDB copies for actual registration and selection, recovery after removing the native preference, rejection of an older native selection, and visibility/selection from a standalone recovered catalogue. Both engines pass the 12-photo/36-switch/12-admin/60-tab resource workload and early-storage-write preservation. Chromium storage recovery, real quota/aborted migration, understanding load/save race and flashcard/version checks pass. No production user records were accessed; this recovers surviving browser records, not photographs already absent from all local/cloud copies. Physical iPhone termination remains unverified.

### 10.10.10.29: shared application background in flashcards

Flashcard play uses the same selected photo URL, dark overlay, cover crop and horizontal focus as the application background. Its fixed fullscreen surface masks unrelated game content behind it. Settings no longer load the separate `sinkai.png` artwork and inherit their existing dialog surface. The iOS recovery rule suppresses photos on both application and flashcard surfaces. No storage writes, new image URL, polling or animation is introduced; existing swipe/flip feedback is retained.

Validation: Chromium/WebKit phone-sized manual probes select a saved photo, open settings/start flashcards, compare the background URL/overlay/position with the app, verify no `sinkai.png` request, swipe and return with the selection intact. WebKit screenshots were inspected. Chromium flashcard animation and settings/version smoke checks pass; git diff --check passes. External services are blocked for these checks.

### 10.10.10.44: lighter analysis and study surfaces

Shared card opacity decreases from 0.68 to 0.42, keeping the existing uniform surface treatment across tabs and the independent understanding colors. Large reader analysis inputs use a 0.35 dark surface rather than solid navy, allowing the photograph to show through the form. Text colors, photo overlay/crop, storage and animations are unchanged.

Validation: Chromium/WebKit PWA directory/shared-surface/understanding-color regressions pass. WebKit phone screenshots of reader input and study cards were inspected, and typed input remains visible. Chromium flashcard/settings/version check and git diff --check pass.

### 10.10.10.54: readable flashcard settings and colored rims

Flashcard settings stay inside their centered dialog rather than inheriting the fullscreen play geometry. The dialog uses a 0.72 dark surface and its inner card remains transparent, avoiding stacked card opacity. Safari's native textbook select explicitly uses a dark color scheme so its white label remains visible. Both card faces receive a 2px colored outline (cyan front, lilac back); using an outline preserves history-driven backgrounds and works even when an unanswered card's inline style removes its border. No storage or animation logic changes.

Validation: Chromium/WebKit phone probes confirm contained settings geometry, translucent dialog color, both face outline colors/widths, shared selected photo and retained selection after swipe/return. WebKit screenshots of settings and play were inspected. Chromium flashcard settings/version and animation/reduced-motion checks pass; git diff --check passes.

### 10.10.11.09: administrator backgrounds shared across users

A versioned catalogue at Firestore `shared/backgrounds` replaces personal-only publishing. Each committed generation has bounded 280,000-character parts, length/checksum validation and an optimistic transaction on its manifest. Conflicting publishers reread and apply their individual upserts/deletions to the latest catalogue. Registration is acknowledged after reading the committed manifest/content and confirming the local IDB cache. Shared artwork remains limited to 12 photos/four million image characters; existing image compression, lazy previews and object-URL release remain in place.

The common catalogue cache (`aiglish_shared_background_catalog`) is durably mirrored by AppStorage and excluded from both personal backup collection and restore. Small per-user background selections remain separate. Deleted shared IDs are retained in `knownIds`, so an older personal catalogue cannot resurrect a globally deleted photograph. Existing personal photographs remain intact; opening the administrator menu with the existing password publishes previously registered photos. Old single-photo IDs are namespaced by owner to avoid collisions between administrators. Closing/reopening during migration invalidates stale UI callbacks. The existing client-side password gate is unchanged; this does not introduce Firebase Authentication or new server security rules.

Startup shows the local cache and fetches shared metadata asynchronously. Picker opening checks the current manifest; unchanged generations do not download image parts again. Foreground refreshes have a one-minute successful-read throttle and read failures have a 30-second backoff. Failed reads preserve the cache; incomplete generations fail validation without replacing it. Photo choices do not write the shared catalogue or change other users' selection.

Validation: 85 model tests. Chromium and WebKit use three independent browser contexts against an isolated Firestore double to cover password-gated legacy publication, new registration, common visibility/independent choices, permission-denied publication/retry, global deletion without resurrection, offline cache/choice after reload, optimistic concurrent additions, multi-part photos, rejected incomplete parts and exclusion from personal backups. Both engines pass updated sidebar/durability tests and the 12-photo/36-switch/12-admin/60-tab resource workload; Chromium retained heap growth was 334,744 bytes in that workload. PWA directory/understanding-color regressions pass in both engines. Chromium understanding load/save-race and flashcard/version checks pass.

A read-only REST check of the production shared catalogue returned HTTP 429 `RESOURCE_EXHAUSTED` on October 10 (Asia/Tokyo). No production documents were written. Consequently live production publication and server-rule access are unverified, and production sharing needs the existing Firebase quota failure resolved. The UI reports publication failure rather than presenting a local-only registration as shared success.

### 10.10.11.28: vocabulary master recovery and understanding rims

The index-only startup no longer leaves an uncached shared book empty: opening the book fetches its `shared/vocab_<id>` master on demand. A newer empty draft without explicit deletion intent cannot hide a nonempty personal draft, custom/master cache, or full-save snapshot. Empty/corrupt master entries in integrated saves are rejected before replacing local copies. This also protects metadata-only edits of a personal book whose words survive only in its draft.

`vocab-master.js` separates missing/failed loads from deliberate last-word deletion or an explicit empty import. Confirmed empty content is carried through per-book cloud chunks and full saves. Failed cloud reads leave the LearningData loading gate closed; empty transient displays cannot capture or upload a replacement master. The selection screen reports a failed read and allows another attempt. No preload of all books, new animation, polling, or duplicate master backups was added. Deletion tombstones and partial deliberate deletions remain authoritative.

Both flashcard faces now use the same rim color as the selected meaning's understanding/history, including status-only and unrated entries. The active implementation in `vocab_ui.js` previously overrode the meaning-specific implementation in `app.js`; it now honors meaning IDs and word numbers rather than combining unrelated meanings.

Validation: 89 Node tests; Chromium and WebKit vocabulary recovery and loading/save race tests; Chromium flashcard settings and animation tests. The new recovery test fails against the preceding app/multi/vocab_ui sources and passes after the change. Fixtures use Japan-history words and cover cold/empty caches, larger backup recovery, network failure/retry, empty-display save rejection, deliberate deletions and meaning-specific rims. WebKit runs in the cloud, not on the user's physical iPhone. These tests establish recovery behavior for surviving copies; they do not establish that the user's production Japanese-history data has been restored. No production data was changed.

### 10.10.13.52: ship sunset classroom as a static asset

The supplied ZIP's 1672×940 PNG (1,990,919 bytes) is optimized into `assets/background-classroom.webp` (1280×720, 77,434 bytes) and a 320×180 WebP preview (8,700 bytes). The original upload and ZIP metadata are not committed. `bundled-classroom` is included in every account's photo slider alongside the existing default and registered backgrounds. It uses the existing `cover` layout and 30% horizontal focus to retain the sunset on a portrait phone; it remains static and uses the same background across tabs.

The bundled image and preview load directly from GitHub Pages, without data-URL decoding, image blobs, Firestore image documents, or a catalogue-write requirement. Only the user's existing small selected-ID preferences are saved. The initial default remains selected, and legacy selected photos remain authoritative. Static entries are excluded from administrator upload/migration/delete lists and from the 12-upload/4-million-character budget. They survive a shared catalogue refresh without being uploaded back into Firestore. Existing registered photos and choices are retained. Opening the selector respects the catalogue's passive refresh interval.

Validation: 89 Node tests; bundled-background test in Chromium and WebKit with independent browsers, simulated Firestore quota errors, selection/reload, preserved understanding, portrait previews and all-tab rendering. Tests confirm zero shared-image writes and no bundled asset migration. Existing shared-background and sidebar persistence regressions succeed; the resource budget covers the extra static slider entry as well as twelve registered photos. The background does not depend on Firestore quota recovery; it still requires the deployed static asset to be downloadable from GitHub Pages. Physical iPhone and offline-first PWA navigation are not claimed as tested.

### 10.10.14.08: three more bundled backgrounds

The additional ZIP contains three 1448×1086 PNGs: a mountain lake, winter terrace, and nighttime cafe. Their optimized 1280×960 WebP assets total 280,022 bytes (69,982 / 129,318 / 80,722); 320×240 previews total 25,390 bytes. Only these optimized images are committed. All four bundled photos, including the classroom, are available in the existing nameless portrait slider, using static cover rendering with individual horizontal focus. Existing default and user selections are preserved.

The same direct static-asset path avoids Firestore image reads/writes and data-URL/blob decoding. Bundled assets stay excluded from administrator migration and upload limits. Gallery regressions cover all four photos in independent contexts, successful full-image decoding, per-photo persisted selection and unchanged understanding; resource limits include the three additional entries. WebKit testing runs in the cloud rather than on a physical iPhone.

Validation: 89 Node tests; all four bundled-background checks pass in Chromium and WebKit. Chromium shared-catalogue, sidebar persistence and flashcard/version regressions pass. The DPR3 PWA resource workload with seventeen slider entries retains at most three active preview sources; heap growth after collection was 315,176 bytes across 36 selections, 12 administrator openings and 60 tab changes. Its deferred-flush fixture now waits for the asynchronous flush to start before completing it. No production Firebase data was changed.

### 10.10.14.39: retire background administration UI

Remove the sidebar administrator entry, password/register/delete/focus dialog, its application handlers and styles. The bundled gallery and default remain selectable. Existing shared and personal photo catalogues remain readable without deleting any cached photograph or selection, and background choices continue to save small preferences. Background additions now use repository assets. `BackgroundCatalog` compatibility remains for old catalogues; the UI no longer publishes/migrates images. Legacy rendering/resource release and learning-data persistence remain intact.

Validation: 89 Node tests; Chromium/WebKit bundled selection/reload, ratings preservation, existing shared photo and IDB recovery, independent accounts and absent administration UI. Existing catalogue backend coverage is retained using isolated stored-photo fixtures instead of the removed registration UI. Chromium verifies shared deletion history, offline cache, the seventeen-entry rendering resource workload and flashcard/version display. A production read-only request still returns HTTP429 RESOURCE_EXHAUSTED; no production data or settings were changed. PR119's directory read reduction remains a separate unmerged change.

### 10.10.16.02: retire party, character and multiplayer modules

Remove `multi.js`, `gacha.js`, `gacha.css` and `addon.js`, party navigation/content, multiplayer screens and launch handlers, equipment selectors/settings behavior, character/enemy/gacha presentation and their exclusive artwork/video. The guide no longer announces these features. Retired battle/party selectors, input hooks, observers and animation rules are removed. The tower's scenic page and existing stored floor records remain; its old START button called the removed multiplayer flow and is removed with that flow.

Do not discard the learning infrastructure previously mixed into those files: save/restore, latest-local-understanding merges, vocabulary draft recovery, loading gates, backup checksums and cloud chunks move to `save-system.js`; statistics UI refresh, write throttling and save coordination move to `save-coordinator.js`; word-only long press and offline/subtle feedback move to `learning-feedback.js`. Existing local/Firebase keys and generic backup APIs remain compatible; no production records, legacy inventory/purchases, balances, ratings, notes, book/workbook masters or study ledgers are deleted. Deprecated character assignments are no longer executed. The total JavaScript served for the five changed original modules versus their replacements is reduced by 657,173 bytes.

Validation: 89 Node model tests; Chromium and WebKit learning-load/save races, empty-backup rejection, repeated save/reload, Japan-history master recovery and startup with real saved profiles/ratings/balances. Chromium flashcard settings/version/float/flip/swipe animations, workbook operations, public notes, native-quota overflow/recovery, study-time pause/edit/reload and tower-record preservation, ranking sync retries, and iOS/PWA repeated-tab/profile/heap workload pass. WebKit DPR3 PWA large-directory reads with two-thousand-word understanding colors and bounded repeated navigation pass; static bundled photo persistence passes. Source-reading save tests target the extracted save module. Two older reload fixtures now wait for the learning boot gate (or its defined window property), rather than editing test data during asynchronous restoration. The physical iPhone is untested; these checks do not guarantee that every device crash is eliminated.

### 10.10.16.41: supplied UI and flashcard sounds

Add seven user-supplied sounds as static mono MP3s (99,676 bytes total, converted from 154,243 bytes of supplied audio). Event delegation covers ordinary buttons, confirmation/registration, tabs/backgrounds, close/back, menus/details, and pointerdown-only understanding controls without duplicating their click sound. Valid flashcard swipes play distinct left/right sounds; upward skips and card flips also play. Sound calls are optional, synchronous requests and never delay rating updates or saving.

`sound-effects.js` allocates one media element and one AudioContext/GainNode only after interaction; this gain provides software volume where iOS ignores HTMLMediaElement.volume. It fetches only the requested static sound, limits bursts to one per 70ms, interrupts the preceding effect rather than layering/queuing, suspends on end/error/hidden/pagehide, and handles rejected playback without an application warning. Sidebar mute/volume defaults to enabled at 30%, persists in the existing durable storage shim and restores after learning-data boot. Muted startup allocates no player/context. Replace the unused oscillator helpers with aliases to this same bounded player. No cloud audio reads/writes, timers, polling, eager seven-file download, BGM or loops are introduced.

Validation: 89 Node tests; Chromium/WebKit trusted input and actual decode/playing events for all seven MP3s, zero startup audio requests, one player/context through 100-call bursts, software gain, mute/volume reload, left/right/up flashcards with preserved understanding, hidden-page resource release and rejected-play isolation. Chromium flashcard/version/animation, loading-save race and sidebar-profile checks pass. WebKit requires permission to create its GStreamer media temp files under `/var/tmp` in this cloud sandbox; the initial MediaError was that environment restriction rather than an MP3 format failure. Tests use cloud WebKit rather than a physical iPhone, and do not assert hardware speaker/ringer behavior.

### 10.10.17.18: supplied selectable background music and short menu cue

Add all seven audio variants from the four supplied music ZIPs as static stereo 128 kbps MP3s. Sidebar BGM enable, volume and track selection persist through the existing storage/save mechanism; defaults are off and 20%. A saved enabled choice waits for a user gesture after startup. Only the selected track is loaded into one reusable looping media element. Effects and music share one lazy AudioContext, with independent GainNodes and mute settings; an effect ending or being muted cannot suspend playing music. Hidden/pagehide releases sources and suspends both channels. No cloud audio storage, eager track downloads, polling or full-song decoded buffers. The hamburger menu uses a generated 150 ms decaying sine “pon” instead of the longer opening sound.

Validation: 89 Node tests; Chromium and cloud WebKit verify actual decoding/playing of seven tracks, zero startup allocation/requests, two bounded media elements and one context, independent mute/gain, native looping, saved choices restored without autoplay, next-click restart, pagehide suspension and isolated rejected playback. WebKit loop coverage uses byte-range responses to match GitHub Pages; the local Python server does not support MP3 seek ranges. Existing UI sound and flashcard/version regressions pass. No physical iPhone speaker testing or production-data changes.

### 10.10.18.04: compact sidebar and profile/settings dialogs; retire labyrinth

Replace the sidebar's inline editors and labyrinth entry with ordered Profile, Settings, Usage Guide, Logout and Version. Native centered dialogs reuse the existing profile/audio/API controls and IDs instead of duplicating their storage handlers. Profile supports photo, name and safely validated hexadecimal name color; frame is a disabled future placeholder. Color is persisted in the existing profile JSON/transaction and honored by shared ranking/people name presentation. Existing archived frame/purchase/quiz fields are retained. Settings contains BGM, sound effects and API key, with explicit API-key save feedback. Escape, outside-click and close restore focus to the menu trigger. Short entry animation respects reduced motion; no new timers or blur layers.

Remove the labyrinth start screen, link, exclusive title/scroll CSS, obsolete start-screen toggles and 1.55 MB tower image. Remove its guide advertisement; preserve flashcard setup, study animations, swipes, autosave and existing stored historical records. Guide content remains available for future redesign. Version metadata and script/style cache queries are updated together.

Validation: 89 Node tests; Chromium/cloud WebKit compact-menu ordering, centered dialogs, name/color persistence, future frame placeholder, API-key save/reload, guide and 15 repeated open/close cycles. Chromium profile-photo compression/reload, retained learning/purchases, stale backups/offline cloud retry; flashcard settings/version and swipe sounds; books/public deletion, people and ranking sync; study timer/reload and stored historical records. WebKit BGM seven-track decode/play/loop and saved settings after moving controls pass. iOS/PWA Chromium workload verifies 144 tab changes, six profile saves/reload and bounded heap with retained learning/purchases. Browser fixtures target open dialogs now that profile/settings use reusable native dialogs. No production user data was edited; physical iPhone remains untested.

### 10.12.22.35: reduce textbook selection allocation and duplicate work

Opening a saved textbook repeatedly serialized and parsed its entire master when merging progress or caching a draft. Draft envelopes now copy without cloning the read-only master; displayed words remain separate objects. Recovery checks fallback masters lazily, retaining the same preference order, explicit deletion and backup rules. Unchanged drafts render once even when no answers have been recorded. Persistent master/progress backups remain in place.

Selection coalesces duplicate taps, closes the learning save gate before yielding, removes the previous page before processing the next book, and shows loading feedback. A newer loader request supersedes an older request even in an A→B→A sequence. Superseded personal-book reads stop before decoding or fetching subsequent chunks. Failed reads still leave the save gate closed and preserve saved data.

Validation: 133 Node tests; Chromium and cloud WebKit open 3,000-word books repeatedly with 40 displayed cards, preserve ratings/notes/stickies, avoid whole-draft serialization, coalesce duplicate taps, render unanswered drafts once, keep canonical masters separate, and reject stale A→B→A cloud responses. Existing cold/cache/full-backup recovery, failed-load gate, explicit deletion and flashcard rims pass in both engines. Chromium edit/restart/POS, deletion-backup cleanup and flashcard settings/version checks pass. The edit/restart fixture now waits for asynchronous textbook selection and flashcard display completion. No production data writes; the reported physical-device crash was not reproduced, so these checks do not prove every iPhone PWA restart is resolved.

## Battle callouts and feedback (10.21.10.00)

Battle events were easy to miss: a one-line strip announced them, and the only explanation was in the room settings. When an event starts, a callout now appears over the upper middle of the screen. It shows the event name, a one-line headline of what to do (`hint` in `WordDuelModel.eventCatalog`) and the full rule with the room's configured event points substituted. It fades after 2.4 seconds. The strip below the score keeps the name, headline, remaining seconds and a draining bar, colored by event group, and shows `まもなく` before the event starts. The start countdown (3, 2, 1, スタート！), every fifth combo and the last 10 seconds also get short callouts, ordered by priority so an event start is never overwritten. Score changes float up from each player's score (opponents included), wrong answers shake the question card, and the current leader is marked with a crown.

Callouts are `pointer-events: none` and never block answer buttons. They are single short-lived elements animated with the Web Animations API, using transform and opacity only, so they keep working under the iOS stable-rendering layer that switches off CSS animation, without adding filters or long-running effects. Reduced-motion users get a plain fade and no movement. Validation: `tests/word-duel.smoke.cjs` checks the event callout text, the configured points, the strip headline and tone, that the callout does not take pointer input, and the leader mark on another player's screen.

The strip below the score also shows what the running event means for this player: whether a ranking event applies to them (based on the standings just before it started, as scoring does), or their progress in a challenge (for example `連続正解 2 / 3`). It also shows the full rule with points, so no tap is needed. When an event ends, a summary shows the challenge outcome and the points gained during the event. Each player shows a correct-answer badge, and an opponent's icon lights up when they answer correctly. A new sole leader triggers a `逆転！` callout. The combo line changes color at 5, 10 and 20 combos. The end of the time shows `そこまで！`; results appear from last place to first, then the player's own place, a crown for first place, and a short confetti burst of 28 pieces that removes itself. Under reduced motion, score pop-ups only fade, and the confetti and the results sequence are skipped.

The scoreboard is a podium: from the left, second, first, third and fourth place, each on a step whose height and color follow the rank (ties share a step), with the score on the step. When the order changes, players slide to their new places with a small hop (FLIP: measured before and after reordering with CSS `order`), and steps grow or shrink. The event callouts carry the effect, not the event name, as their large text. At an event start, the large line is the effect, or for a ranking event what it means for this player. At the end, it is the challenge outcome or the points gained, and the event name moves to the small label. Correctly answering 「選択肢の中にはない」 when the meaning is missing from the choices now scores double. The doubling applies after the combo calculation (and to 得点固定), with event multipliers on top. Every client and the settlement use the same `WordDuelModel.replay`. The battle smoke test records which answers were none-of-the-above, because room seeds are random.

After a miss (or 「わからない」), the correct meaning appears as a card in the middle of the screen with the 3-second countdown and the next-question button, instead of under the choices. 「わからない」 sits below 「選択肢の中にはない」 and is recorded as choice 10 (`WordDuelModel.pass`). It has no penalty and none of the miss effects of events, but the combo breaks, it counts as not-correct for challenges, the 3-second wait applies, it earns no per-answer bonus (so it cannot be repeated for points), and the word is marked × in the understanding record. Older apps reject choice 10, so new rooms are version 10, and the button appears only in version 10 rooms and in solo play. Older apps refuse version 10 rooms with the existing "update the app" message.

On the results screen, the finished room stays watched. `再戦（ルールそのまま）` creates a version 10 room with the same rules, the same words and a new seed (questions in a different order), sized to the players who stayed. It writes the new room code into the finished room as `rematch` in the same transaction, and joins an existing rematch room instead of making a second one. The other players see an invitation with a join button. `ルールを選んで再戦` opens the settings screen filled from the previous room (`BattleLobby.apply`) and sends the invitation once the room is created. Solo results offer `もう一度（ルールそのまま）`.

## Word pronunciation (10.21.18.00)

`pronounce.js` reads English words with the browser's built-in speech (Web Speech API). It needs no server or API key, and each utterance is a short `SpeechSynthesisUtterance`. A voice for the chosen accent that ships with the device is preferred (`localService`), with any English voice as a fallback. Speaker buttons are `.pronounce-button[data-say]`, handled by one delegated capture-phase listener that stops the event, so a tap never also flips, rates or opens what the button sits on. They appear in these places:
- the flashcard and warm-up screens, beside the card opposite the info button (not on the card, so taps and swipes are untouched)
- every word-list row (also used in the flashcard word details)
- the battle's correct-answer card, which now also shows the English word

Settings live in the settings dialog under 単語の発音: on/off, automatic reading (off by default), speed (0.6–1.2×) and American or British English, stored in `aiglish_pronounce_settings`. With automatic reading on, a card is read when it appears (English first) or when it is turned over (Japanese first), and the battle's correct-answer card is read when it appears. Browsers may require one tap before the first automatic reading (iOS). When the feature is off or unsupported, every speaker button is hidden. Validation: `tests/pronounce.smoke.cjs` stubs the speech engine and checks:
- the flashcard speaker reads without flipping the card
- accent and speed reach the utterance
- automatic reading happens on show and on flip
- the word-list speaker reads an escaped word correctly
- turning the feature off hides the buttons

## Hands-free flashcards (10.21.22.00)

`hands-free.js` adds a headphones button to the flashcard screen.

**While it is on:**
- **Media buttons:** earphone and lock-screen buttons rate the card through the same path as a swipe:
  - one press (play/pause): ○
  - two presses (next track): ×
  - three presses (previous track): △
  
  A second action within 0.6 s is ignored, so one gesture never rates two cards.
- **Reading:** the visible side is read. After the delay set under 単語の発音 → 「ハンズフリーで答えを読む」 (off, or 1–10 s; stored in `aiglish_handsfree_settings`), the card turns and the other side is read in its language (the Japanese meaning uses a ja-JP voice).
- **Holding the media buttons:** browsers deliver media buttons only to a page that is playing audio, so the mode loops a 2-second 8 kHz silent WAV and re-asserts playback after effect sounds.
- **Wake lock:** the screen wake lock is held when available.

**Pocket mode** is a black, touch-proof cover over everything; a 2-second hold removes it.

**Ending:** hands-free mode stops, releasing the buttons, the wake lock and the audio, when the deck ends or the session is paused. It is not shown on the warm-up screen.

**Keyboards and presentation clickers** work on the card screen at any time: → or PageDown ○, ← or PageUp ×, ↑ △, Space or Enter turns the card.

**Limitation:** iOS suspends web pages when the screen is locked, so reading and buttons are not guaranteed with the screen off. The supported use is the screen on, with pocket mode.

**Validation:** `tests/hands-free.smoke.cjs` checks ○/×/△ from media actions, the double-press guard, the answer read after the delay, the wake lock held and released, keyboard shortcuts, and the pocket cover.

The fix for the ten stale smoke tests also found two app issues:
- `onAppLoaded` wrappers now keep the handler's name.
- On iOS, the warm-up START card had stopped playing its opening animation, because the floating-card rule gained specificity when `:not(.is-settling)` was added; the START card is now excluded from the floating rule.

## Battle answers and understanding (10.21.23.00)

A battle can be won by guessing among choices, so it is weaker evidence than a self-rated card. Battle answers now change the understanding record only when a meaning rated ○ is answered wrong: it drops to × (`WordDuelProgress.apply(..., {onlyDowngrade: true})`). Correct answers, and misses on meanings that are not ○, leave the record and its history as they are. The ranking's studied-word count still counts the answer. 「わからない」 is the player's own statement and still records ×. Warm-up and weak review keep recording every rating.

## Word numbers, inserting and units (10.21.30.00)

`num` remains each word's permanent identity. Understanding records, notes, signatures, battle references, study points and flash resume all use it, so it never changes. The number shown and used for ranges is a separate display number, `no`, which defaults to `num` (`vocab-order.js`). Placing a word at a number that is in use moves only the unbroken run of following numbers down by one. A free number absorbs the run, so books whose numbers follow a printed book, gaps included, keep their numbers.

**Adding and moving words**
- The add form's 単語番号 field uses a free number as is.
- A used number is refused unless 「差し込む」 is ticked. Then the word takes that number (2と3の間 → 3) and the following run moves down.
- Changing the number in a word's edit form moves it the same way, after a confirmation when the target number is in use.
- `stripVocabProgressFromWords` keeps `no` (only when it differs from `num`) and `unit`, so both survive every save path. Copying a public book numbers words in display order and keeps their units.

**Units**
- A unit (単元, up to 60 characters) can be set when adding a word or in its edit form, or for a range of numbers from the word list.
- The word list shows a table of contents: one chip per unit, with its number range, size and share of ○. Choosing a chip filters the list.
- The flashcard settings and the battle lobby (with one book selected) can narrow questions to a unit.

**Display numbers everywhere a number is shown or chosen:** the word list (order, badges, range), flashcard ranges and card badges, the battle range, the missing-number search and the bulk-delete list. The bulk-delete list now also escapes the word.

**Validation:** `tests/vocab-order.test.cjs` and the new `tests/vocab-units-order.smoke.cjs` check:
- inserting between #2 and #3, with consent needed for a used number
- records staying with their word
- units by range, and the filtering contents list
- moving by number
- that numbers and units survive a restart
- the flashcard unit filter and display numbers
- the battle unit choice

## Follow-up: 用語・年号モード (10.21.31)

A book can now be switched to 用語・年号モード in the book editor. Each entry (headword plus description lines) then gives several questions:
- the whole description → answer the headword
- each line without its leading year → type the year (digits only; full-width digits and 年 are normalised)
- each line with one 「」 term blanked → answer that term (one question per 「」)

The year is stored as the start of the line text, so no save path changes. Per-question results live in their own store (`core_v4_term_progress_<owner>_<book>`), which is included in book deletion and the full backup, because whole-word saves replace a word's understanding record. Each question also rates the line it came from, so existing word-level understanding, dots and weak review keep working.

The word list shows a light gradient marker on each year and 「」 term, coloured on the same green → yellow → red scale as the card backgrounds; tapping one shows its history. The add form shows the digits-only year box only for books in this mode. Battle support follows separately.

**Validation:** `tests/term-questions.test.cjs` and `tests/term-mode.smoke.cjs` (question generation, digits-only year box, typed years right and wrong, per-question results, line ratings, coloured markers).

## Follow-up: 用語・年号モードのバトル (10.21.32)

Books in 用語・年号モード now give their generated questions in battles:
- **Whole description:** answer the headword. The choices are other headwords.
- **Blank:** answer the 「」 term. The choices are other terms.
- **Year:** typed. Digits only; full-width digits are accepted and leading zeros ignored. 「わからない」 is still available.

Pool items carry a `kind`, and the answer only needs to be distinct within its kind. Year questions are told apart by their prompt, so two events in the same year are both kept. A room needs at least ten distinct answer texts, so distractors always exist; same-kind texts are used first.

Rooms with term questions are version 11. Their answer records hold `typed` digits instead of a `choice` for year questions; validation refuses a choice on a year question and typed text on a choice question. Rooms without term questions stay at version 10, so older apps can still join them.

Results follow the battle rule for words: only a ○ answered wrong drops to ×, and 「わからない」 records ×. This applies both to the question's own record and to the line it came from.

**Validation:** `tests/term-battle.test.cjs` covers pools, same-kind choices, typed scoring and validation, and version 11. `tests/term-battle.smoke.cjs` plays a solo battle on a term-mode book.

## Follow-up: 年代並べ替え (10.21.32)

Books in 用語・年号モード have a 「年代並べ替え」 entry in their study menu. Each line with a year is an event. A round shows three or four events with different years, never already in order. The player taps them oldest first; tapping a numbered event again takes it back, along with every one after it. The result shows the correct order with years, marking each position right or wrong. A session is ten rounds, ending with a score.

It is practice only and writes no understanding record. Events whose year question was answered × (or △) come up more often.

**Validation:** `tests/term-order.test.cjs` covers events, rounds, checking and weighting. `tests/term-order.smoke.cjs` checks the menu entry for term-mode books only, tapping and taking back, judging, and ten rounds with a score.

## Follow-up: flashcard corner buttons (10.21.33)

On iOS, the icons of the hands-free and speaker buttons sat near the top of their circles. The icons in the bottom card buttons are now positioned absolutely at the circle's centre, so they no longer depend on the button's grid centring.

## Follow-up: battle display and event interval (10.21.34)

**Event interval.** Events now come every 30 seconds by default instead of every 15. The interval is a room setting (15, 30, 45 or 60 seconds). Rooms without the setting keep 15 seconds, so older rooms replay the same. A room with any other interval is version 11, because older apps would place the events every 15 seconds.

**Event bar.** The bar shows one line with what the event does, plus a badge with the seconds left (「N秒後」 before it starts). A personal line (whether the player is targeted, challenge progress) appears only when there is one. The event name and the long description are gone from the bar; they remain on the rules screen. The start and end callouts no longer repeat the name.

**Solo result.** The result is a single card with:
- the score
- correct answers
- the answer bonus
- 「もう一度」 and 「閉じる」

The clock row, scoreboard, time bar, combo line and event bar are hidden, so the buttons no longer overlap the clock.

**Correct answer card.** The card is opaque, so the question and combo line behind it no longer show through. Wide buttons (「選択肢の中にはない」 and 「わからない」) no longer shrink when chosen.

## Follow-up: battle speaker button (10.21.36)

In the correct-answer card, the generic card-button rule (11px padding) was more specific than the round speaker button's `padding:0`, so the icon sat off centre. The speaker button now has a more specific rule, and its icon is pinned to the centre.

## Follow-up: menu cleanup and group talk (10.21.37)

**Menu and saving**
- The sidebar no longer links to 起動診断. The page still exists at `startup-diagnostics.html`.
- 「通信量と保存先」 is now 「データとバックアップ」, with:
  - a note that saving is automatic, and the last cloud save
  - the file backup, moved here from the save panel
  - today's traffic estimate, folded away
- The long storage table and notes are gone.
- The header save button is removed. The full save already runs automatically when a study session ends and when the app goes to the background.

**Group talk**
- **Read marks:** the group document keeps `chatRead.{member}`, the newest message time each member has seen with the talk on screen. One merge write happens per new message from others, never for one's own messages. Own messages show 「既読」 (one other member) or 「既読 N」.
- **Unread in the list:** sending stamps every member's group entry with `chatAt`/`chatBy`. The group list compares this with when this device last saw the talk, and shows a green dot and 「新しいメッセージ」 until the talk is opened.
- **Achievements in the talk:** achievements (100語・30分ごと, group goals) are posted in the talk with a 👏 いいね button, instead of under the member list. Achievements from the last seven days are shown, matching the talk's retention.
- **Online:** people active in the last 15 minutes get a small green dot on their avatar, in the users list and the member list.
- **Layout:** the input is one line and as tall as the send button, growing with the text. The talk screen is opaque.

## Follow-up: read-aloud once, icon badge, lock-screen answer (10.21.38)

**Doubled reading.** Each flashcard was drawn twice, so auto-reading cancelled and restarted the same text at once. With hands-free on, it was read four times. On iOS this came out as a half-read, doubled sentence, most noticeable with long Japanese.
- `Pronounce.speak` now lets a request for the same text, made while that text is still being read, join the reading in progress instead of restarting it.
- A reading cut off by a newer one no longer runs the "finished" callback, which hands-free uses to read the answer.
- Auto-reading leaves the card to hands-free mode while that mode is on.
- `tests/pronounce-once.smoke.cjs` counts the readings; it fails on the old code.

**App icon badge.** A new setting, 「アイコンに未読数」, shows the number of group talks with unread messages on the home-screen icon. It uses `navigator.setAppBadge`. Turning it on asks for notification permission, which iOS requires for badges. The number is updated whenever the group list is read and when the app goes to the background; the list is refreshed when the app comes back to the foreground, at most once a minute.

**Lock screen.** In hands-free mode, the now-playing card shows the word, then its answer once the answer is read out.

## Follow-up: study tools in the group talk (10.21.39)

**Word quiz (`talk-tools.js`).** The Q button next to the input sends a quiz from one of the sender's word books.
- The quiz is the word plus four meanings. Weak words (× or △) are picked more often.
- The message keeps `quiz` (word, options, correct choice, and the book entry reference) and `answers.{member}`.
- Members tap an answer and see right or wrong, plus how many answered correctly. The sender sees the tally.
- A member who has the same book gets the answer recorded under the battle rule (only a ○ answered wrong drops). The signature check refuses a changed entry.

**Tappable English words.** English words in messages are underlined. Tapping one opens a sheet that:
- reads the word aloud
- shows meanings from the word books already on the device (no download)
- offers 「トークの単語」に追加, which opens the word book editor with the word filled in, for one tap to save

**Studying now (`group-study.js`).** After 15 s of a flashcard round, a battle or a weak-word review, each of the member's groups gets `studying.{member} = { at, kind }`; it is cleared when the study ends or the page is hidden. The talk shows 「◯◯さんが単語カード中 · N分」 above the messages, for postings within the last 90 minutes. That is two writes per study session per group.

**Everyone's weak words.**
- Each device keeps a short list of words it recently missed, with their book references: flashcards rated × and wrong battle answers.
- At the full save, each member shares their top 8 from the last 30 days as `weak.{member}`; the group publish compares it, so an unchanged list writes nothing.
- The members tab lists the words with how many members miss each one.
- 「苦手単語でグループバトル」 opens the group battle with these words as the pool instead of a book choice. It needs ten different meanings.

## Follow-up: 声で答える (10.21.40)

In hands-free flashcards, the 🎤 button in the hands-free bar turns on voice answers; the setting is remembered. After the card is read, the app listens once (up to 6 s) with the browser's speech recognition, in the answer's language.

**Judging (`voice-answer.js`, tested in `tests/voice-answer.test.cjs`)**
- A meaning such as 「①〜に従う②〜に続く」 is split into its parts. Notes in brackets, the 〜 placeholder and the particle after it are dropped.
- The spoken text and the parts are compared after:
  - NFKC
  - katakana → hiragana
  - removing spaces and punctuation
- Any recognizer alternative may match, by:
  - equality
  - containment
  - another inflected form of the same verb or adjective (従う → 従います, but not 食べる → 食器)
  - close bigram similarity
- English answers also accept a leading to/a/the and near spellings.
- Saying 「わからない」 or 「パス」 counts as a wrong answer.

**Rating**
- **Right:** the card turns over, shows what was heard with ○, and is rated ○.
- **Wrong:** the right answer is read out, then the card is rated ×.
- **Nothing heard:** hands-free falls back to reading the answer after the set delay and waiting for an earphone button.
- A card drawn twice listens once.

**Devices without speech recognition.** The button reads 「🎤 非対応」 and explains on tap. Home-screen apps on iOS may lack speech recognition that Safari has.

`tests/voice-answer.smoke.cjs` replaces speech and recognition with scripts to check right, wrong and silent answers.

## Follow-up: larger word entry form (10.21.41)

The word entry sheet is now:
- wider: up to 560 px, 8 px from the screen edges
- solid, so nothing shows through it
- built from larger fields: 52 px tall, 17 px text

The meaning field takes the full width. The part of speech (or the year, in 用語・年号モード) and the remove button sit on the line under it. Before, they squeezed the meaning to about 170 px, and in term mode the year sat in the wide column.

## Follow-up: long words in the word list (10.21.42)

A word card's title row reserved 76 px on the right, but the sticky-note, edit and delete buttons take about 120 px. A long word such as 「港川人・山下町第一洞人」 wrapped under them, and its speaker button overlapped the sticky note. The row now reserves 128 px when the book is editable (48 px otherwise, for the sticky note alone). The word wraps within that space, and the speaker button stays beside it.

## Follow-up: matching card buttons and years in the inline editor (10.21.43)

**Buttons.** The sticky-note button now matches the edit and delete buttons: 44 × 47 px, with a 24 px icon in the same colour. Before, it was a 32 px circle with a 13 px icon. The title row reserves room for the wider buttons.

**Inline editor.** In 用語・年号モード, the pencil editor shows a digits-only year box before each line, filled from the year at the start of the line. The line's text is shown without the year. Saving puts the year back at the start of the line, as the add form does. `tests/term-mode.smoke.cjs` edits a year this way.

## Follow-up: year answer panel styling (10.21.44)

On the flashcard screen, the year answer panel's grid column took the input's intrinsic width (about 445 px). This pushed the 答える button off the right edge on phones. The panel now:
- sizes its column with `minmax(0,1fr)`, and the input shrinks to fit
- uses the same frosted dark glass as the card screen's round buttons
- shows a 48 px number field and an indigo answer button in one row, under a small centred label

## Follow-up: protecting PINs, names and keys (10.21.45)

See `docs/security.md`.
- PINs are now stored as salted PBKDF2 digests, with a one-time migration of the old list and documents.
- The shared account list carries no real names or ages, and the login confirmation no longer shows them.
- The Gemini key and the cached account list are left out of cloud saves.
- The admin password is checked against digests instead of appearing in the source.
- `tests/login-flow.smoke.cjs` covers digest logins, migration and sign-up. `tests/login-identity.test.cjs` covers the digest functions.

## Follow-up: app-styled messages instead of alert() (10.21.46)

`app-dialog.js`, loaded first, replaces `window.alert` with the app's own dialog:
- dark card, indigo OK button
- line breaks kept
- several messages queue one after another
- Escape closes it

It no longer blocks the page, and it looks like the rest of the app instead of the phone's system popup. All 68 alert() calls get it with no change at their call sites. confirm() still uses the browser's dialog, because its callers wait for the answer. `tests/app-dialog.smoke.cjs` checks it.

## Follow-up: lighter images and proper app icons (10.21.47)

**Background pictures.** The tango, friend, utyuusen, haikei, kekka and stone pictures are now WebP, 0.1–0.2 MB each. As PNGs they were 0.1–3.7 MB each, about 11 MB in all. The images in the repository root went from 18 MB to about 0.8 MB.

**Removed images.** Six root images that nothing used are gone: Header, dojo, gachatike, gold, tyoubun and sinkai.

**App icons.** The icon (`aiglish.png`, 1536 × 1024 and 2.2 MB) was declared as square 192/512 icons. It is replaced by square icons on the app's dark blue: `icon-192.png`, `icon-512.png` and `apple-touch-icon.png`, 12–66 KB each.

**App name.** The page title and home-screen name were 「Core System V4」 / 「Core V4」. They are now 「TangoLabo」, as in the logo and the backup file names.

## Follow-up: 本名・年齢・目標 retired (10.21.48)

These fields did nothing, so they are gone.
- Sign-up no longer asks for a real name or age.
- The admin editor only edits the nickname.
- Profiles no longer show 目標.

The account write guard removes `realName`, `age` and `userTarget` from every write to an account document. On merge writes, it deletes them where they are present (`deleteField`, newly exposed as `window.fbDeleteField`). Existing accounts therefore lose these fields at their next profile save.

## Follow-up: plainer messages (10.21.49)

The look stays as it is. Only messages changed:
- Pop-up messages and login errors no longer start with emoji (🎉 ✅ 💾 ⚠️ 🎴) or end with 「！」; they end with 「。」.
- System words are gone. 「修行者」 is now 「プレイヤー」, 「認証確認」 is 「ログインの確認」, and 「以下のプロファイルで…」 is 「このアカウントで…」.
- Messages that named Firebase now say 「サーバー」 or 「通信」.

Exclamations that belong to the game stay: 「正解！」, 「スタート！」, 「ラスト10秒！」, 「準備完了！」.

## Follow-up: layout guard at 320 px

`tests/layout-overflow.smoke.cjs` opens the main screens on a 320 × 568 phone:
- login and home
- the word book editor, list and entry form
- the study menu, flashcard settings and play
- the reader and users tabs
- the battle entry and settings
- the menu

It fails if any visible element sticks out past the screen's left or right edge. Elements clipped by a scrolling parent, and the closed sidebar, are not counted. All screens pass today.

## Follow-up: bookshelf and English analysis (10.21.50)

- **Folders work.** Saving to the bookshelf now offers the admin shelves, 未分類 and the user's own folders, including a new one. The shelf shows each folder as a 📁 row, and opens it. An empty folder can be deleted. Before, the folder was saved but never shown, so every text landed in 未分類.
- **Opening from history no longer asks the AI again.** History and the shelf reuse the saved analysis. The history 「開く」 button also had a second listener from an old patch that ran the analysis twice; it is marked so the patch skips it.
- **Missing API key is explained.** Without a Gemini key, the result starts with a notice and a button to open the settings, instead of a silent 「和訳未取得」.
- **Model names.** The reader and the workbook explanation call `gemini-flash-latest`, and fall back to `gemini-2.5-flash` when a model returns 404.

`tests/reader-bookshelf.smoke.cjs` covers these steps.

## Follow-up: reader looks like the word book list (10.21.51)

**Bookshelf** (`reader-shelf.js`)
- It uses the word book list's parts: a BOOKSHELF heading with a toolbar (＋ フォルダを作る, 英文を解析する), then rows with a cover, the name and one line about the contents.
- Each folder row shows how many texts it has and the newest title. Inside a folder, each text shows its sentence count, whether the analysis is saved, and the date.
- The whole row opens it. ⋯ opens the actions: rename or delete a folder (its texts move to 未分類); open, move or delete a text. Deleting asks first.
- Saving opens the same dialog style as the word book editor.

**Analysis input**
- Shorter labels, and a larger English box.
- A count of sentences and words under the box, plus 貼り付け and クリア buttons.
- The manual translation is folded away under 「和訳を自分で入れる（任意）」.
- The 和訳 → 意味 relabelling no longer touches the reader.
- History rows use the same list style, and ⋯ saves an entry to the bookshelf.

**Result**
- The summary comes first.
- The title line shows the sentence count and how to open grammar notes. The save button no longer puts the text into an attribute.

**Loading screen during analysis**
- **Real progress.** The analysis streams (`streamGenerateContent?alt=sse`), and the bar follows the sentences translated so far (「和訳と文法を作っています（2 / 4文）」). Before the first one, it creeps up slowly. The timeout is now 45 seconds without any data, rather than 45 seconds in total.
- **The quiz matches the flashcards.** It uses the flashcard's round card and its side labels (覚えていない / 覚えた, 上: あいまい), with the ×△○ buttons of the warm-up. A tap flips the card; a swipe or a button answers. A counter shows how many words were answered and the ○△× totals.

## Follow-up: Gemini errors in plain Japanese (10.21.52)

A user saw 「Gemini APIエラー（503）: This model is currently experiencing high demand…」. 10.21.50 made two changes that led to it:
- It put `gemini-flash-latest` first. That alias points to the newest Flash model, which is often busy.
- It only tried the other model when a model returned 404.

So a busy newest model ended the analysis, even though `gemini-2.5-flash` (used before 10.21.50) would have answered.

Now:
- **Model order.** `gemini-2.5-flash` is tried first, then `gemini-flash-latest`.
- **Busy (500/502/503/504).** The model is asked once more after 2 seconds. If it is still busy, the other model is tried.
- **Used up (429) or retired (404).** The other model is tried.
- **Explaining the failure.** The reader shows what happened in Japanese, with a 「もう一度解析する」 button, instead of a pop-up with Google's English message. `window.describeGeminiError` builds the message:
  - busy: 「AI（Gemini）が混み合っています… アプリやAPIキーの問題ではありません」
  - quota: 「利用回数の上限」
  - key: 「APIキーが使えません」
  - also covered: too long, model missing, timeout, offline, unreadable answer
- **Error code.** It stays in brackets at the end, e.g. （エラーコード 503）.
- **Workbook.** The 解説 button follows the same order and uses the same messages.

`tests/reader-errors.smoke.cjs` covers these cases.

## Follow-up: reader word marks, word details and grammar (10.21.53)

- **Polysemous words.** The request now lists the word-book entries that appear in the text, with their registered meanings. Each sentence returns `vocab`: the entries used there in one of those meanings, and which meaning.
  - Only those words are marked. "like" is plain when the book has only 〜のような and the text means 好む.
  - Without that check (analyses saved earlier, or no key), every match is marked as before.
  - `updateReaderWordColors` skips words left plain (`data-vocab-skip`).
- **Word details.** A marked word opens the same card as the flashcard's ⓘ (`openVocabDetailsSheet`, shared with `openFlashcardWordDetails`). A line on top says which meaning this sentence uses (「この文での意味：①りんご」). Closing the sheet refreshes the reader's colours.
- **Grammar points.** They were being returned but were invisible: an old rule set `.grammar-span { border-bottom: none !important }`, and nothing added the colour classes it expected.
  - They now have a purple underline.
  - A tap on any word inside one opens the explanation (before, word boxes swallowed the tap). The popup's heading shows the point's name (`label`).
  - `findGrammarPhrase` finds the phrase even when the AI writes 〜, ..., S V or different quotes, matching whole words only.
  - The request asks for exact phrases and uses a `responseSchema`. If a model rejects the schema (400), the request is sent again without it.
- **Spacing.** Words were drawn with the space inside each inline-block box, where it was dropped, so the words ran together. The space now sits between the boxes.
- **Inflected forms.** `findVocabByToken` also matches plain inflections the stem rules missed: apples, studies, chatted, making, tried.

`tests/reader-vocab-grammar.smoke.cjs` covers these.

## Follow-up: reader word books, meaning colours, shelf editing (10.21.54)

**Word books for the reader** (`reader-vocab.js`)
- 「参照する単語帳」 in the analysis card picks one or more word books. It is saved per account; when nothing is picked, the open book is used. The open book always comes first.
- The words of these books are read, with this account's understanding merged in, and found with their inflections.
- In the request, each book has a letter, so an entry reads `[A261] ready: ①用意ができた`. The AI's keys are mapped back to `{ book, num, meaning }`, and `vocabBooks` records which books were checked.
- Words of books added later are marked without the check.
- A word from a book that is not open opens its card read-only (no rating or editing), saying which book it belongs to.

**Colours by the meaning used**
- A marked word takes the understanding of the meaning the sentence uses. For example, run used as ②経営する is red when ② is rated ×, even if ① was never answered.
- Without a meaning from the AI, the colour comes from the word as a whole, as before.
- `updateReaderWordColors` repaints from the stored book, number and meaning.

**Bookshelf**
- Each text's ⋯ menu has 「名前・本文を編集」.
- A changed text loses its saved analysis, and the next opening analyses it again. Any shelf text without an analysis keeps the next successful one.
- 「並べ替え」 shows ▲▼ on the rows, for folders on the shelf and for texts in a folder. 「完了」, or leaving the view, ends it.

`tests/reader-books.smoke.cjs` covers these.

## Follow-up: bookshelf texts lost on restart (10.21.55)

Texts saved to the bookshelf could disappear after the app was closed and opened again.
- **The cause.** The bookshelf, folders and history go into device keys right away (`myBookshelf`, `myFolders`, `textHistory`). At startup, though, `applySavedMemory` replaced them with the last full backup. Full backups run only at boundaries, such as closing the result screen or leaving a tab. So a text saved just before the app was closed was gone at the next start.
- **Changes are stamped.** Each change to the bookshelf or history now stamps the device copy for that account (`aiglish_reader_local`).
- **Restore keeps the newer copy.** If that account's stamp is newer than the backup being restored, the restore keeps the device copy. The device keys are shared by every account on the device, so another account's stamp never counts. Restoring a backup file still replaces everything.
- **Backup after changes.** A bookshelf change now starts a backup 1.5 seconds later (`saveAfterStudy("reader-shelf")`).

`tests/reader-save.smoke.cjs` reproduces the loss and covers the fix.

## Follow-up: broken bookshelf entries no longer stop the start (10.21.56)

Some stored bookshelf or history data held entries that could not be used: `null`, a number, or an object where a list was expected. When the shelf or history drew such data, it threw an error. The app then showed the red error notice (e.g. 「Cannot read properties of null (reading 'bookId')（reader-shelf.js:19）」), and `loadLocalState` failed partway through the start.

`reader-shelf.js` now tidies the three lists before every use:
- texts without a string `text` are dropped
- folder names that are not strings are dropped
- a value that is not a list becomes an empty list

`tests/reader-save.smoke.cjs` restarts the app with such entries and checks that no error is shown.

## Follow-up: warm-up opening (10.21.57)

The warm-up now opens with a short scene instead of a card appearing at once. It uses the START card's look: a ring, the number of words in italic Georgia, then 「WORDS」 and 「単語スタート」.
- After 1.5 seconds it fades, and the flashcard screen fades in.
- A tap skips the scene.
- With reduced motion, the scene has no animation and lasts 0.5 seconds.

## Follow-up: editing shared word books (10.21.58)

The words of shared (distributed) books could not be edited at all. Admin rights (`window.isAdmin`) were switched off whenever the admin tools dialog closed, and the edit controls need those rights.

**For everyone: 「自分用にコピーして編集」**
- This new item in a shared book's ⋯ menu copies the book into the user's own books as 「名前（自分用）」. The copy keeps the words and the understanding so far (progress and its recovery copy), and the copy opens editable.
- 「元の単語帳を一覧から外す」 is ticked by default. The original comes back through 「非表示の自分の単語帳」.

**For the administrator: 「配信中の単語帳を編集する」**
- This button in the admin tools keeps admin rights on after the dialog closes. A banner at the top of the word book screen says so (「変更は全員に反映」), and 「終了」 ends it, as does a reload.
- While the mode is on, a word edit to a shared book is published at once (`saveVocabMasterToStorage` → `shared/vocab_<id>`) instead of waiting for the next flush.

`tests/shared-book-editing.smoke.cjs` covers both.

## Follow-up: poker for points (10.21.59)

The battle tab's lower card (ガチ, which had only shown 「準備中」) now opens **ポーカー**: Texas Hold'em played for study points.

**Rules** (`poker-model.js`, no screen or network)
- Covers the deck, the best five of seven cards with Japanese names, and blinds (heads-up: the dealer posts the small blind).
- The action order keeps the big blind's option. A raise reopens the action, and the minimum raise is tracked.
- All-ins create side pots. In a split pot, the odd chip goes to the first winner after the dealer. Leaving folds at once.
- Every function returns a new hand, so all devices reach the same table.
- `tests/poker-model.test.cjs` covers these.

**Table** (`poker.js`, `poker.css`)
- A table is one document, `pokerRooms/{4-digit number}`, found by its number like a battle room.
- Its maker sets the buy-in (20–100,000 pt, at least 10 big blinds), the blinds (1/2 up to 50/100), the seat count (2–6) and the time to act (15–60 s).
- Every move is a transaction through the model.
- The maker's device deals. It shuffles with `crypto.getRandomValues` and seals each player's two cards for that player alone (ECDH P-256 + AES-GCM, one key pair per table and account, kept on the device). It also turns over the board and the showdown, handles running out of time (check if possible, otherwise fold), and starts the next hand 5 seconds after one ends, moving the dealer button.
- Players who join during a hand play from the next one. A player without chips can add the buy-in again.

**Points**
- When a hand ends, each player adds their own result to their wallet (`users/{id}/learningPoints/main`, plus the public `studyPoints`). This happens once per table and hand: the result is keyed and recorded both in the wallet and on the device. The local wallet is then updated through `StudyPoints.restore`.
- An unfinished hand changes nothing.
- Leaving during a hand loses the chips already in the pot. That loss is settled when the player leaves.
- Joining needs at least the buy-in in points.

**Limits**
- The maker's device knows every card it deals, and the table stops if the maker leaves.
- As with the rest of the app, the checks run on the devices (see `docs/security.md`).

`tests/poker.smoke.cjs` plays two hands between two devices; `tests/casual-lobby.smoke.cjs` opens poker from the battle tab.

### Poker practice against the computer, and the how-to (10.21.60.00)

**Practice** (`poker.js`, `poker-bot.js`)
- 「コンピュータと練習」 in the poker lobby starts a table against 1–5 computer players (やさしい / ふつう / つよい). It uses 100 chips and blinds of 1/2.
- No points are staked, so it also works for guests and offline. The table exists only on this device: moves go through the same model as online tables, but they are not written to Firestore and the cards are not sealed.
- The game ends when the player, or every computer, runs out of chips. 「もう一度」 starts again with the same settings.
- A computer acts after a short pause (0.7–1.6 s). It estimates its chance of winning by dealing out the unknown cards many times, then weighs that against the price of calling, with some noise, bluffing and, at つよい, reading a bet against it as strength. If its move fails, it checks or folds.
- Levels were tuned against a simulated casual player heads-up: the player wins about 60% of games against やさしい, 40% against ふつう and 34% against つよい.

**How-to** (`poker-tutorial.js`)
- Seven short animated scenes: the two hole cards, the five board cards, the best five of seven, hand ranks, the four moves, blinds and the dealer, and how a hand is won. It honours reduced motion.
- It opens by itself on the first visit to poker (`aiglish_poker_tutorial_seen`) and from 「遊び方を見る」 in the lobby. Its last button starts practice.

`tests/poker-bot.test.cjs` checks the computer's moves; `tests/poker-practice.smoke.cjs` covers the how-to, a practice game to its end and 「もう一度」.

### Study points: every way of answering a word pays the same (10.21.61.00)

- Answering a word pays **2 points**, whichever way it was answered: a flashcard rating, a correct battle answer (or a talk quiz), or a correct weak-word review. A workbook problem recorded on its own also pays 2. Study time stays at 1 point a minute.
- Before, the rates were 1 (card), 3 (battle) and 10 (weak review), so a weak review earned ten times what a card did for the same step.
- The once-a-day rule is unchanged: one word in one book earns once per Japanese calendar day, whatever the method or the number of meanings.
- Records made at the old rates (1, 3, 10) are still accepted, so answers waiting to sync when the app updates are paid as earned (`StudyPointPolicy.allowed`). Any other amount is refused.
- `tests/study-points.test.cjs` keeps the settlement tests on distinct tiers and adds a test for the even rates and an old pending record.

### Motion on iPhone, the warm-up opening, and poker motion (10.21.61.00)

**iPhone**
- On iPhone and iPad (`html.ios-stable-rendering`), `style.css` turned off every animation and transition page-wide. This is why the warm-up opening and the poker how-to did not move there.
- They are now exempt: `.warmup-intro`, `.poker-screen` and `.pk-tutorial` with their contents. These only animate transform and opacity.
- Blur, filters and backdrop captures stay off everywhere, and motion stays off on the rest of the page.

**Warm-up opening** (`learning-sessions.js`)
- A ring draws itself while the count runs up to the number of words, the letters of WORDS fall in, and sparks burst when the count lands. Then it zooms away to the first card, in about 2.3 s; a tap skips it.
- It waits for frames to be drawn before it starts. The warm-up often opens while the app is still starting, and timers would otherwise run ahead of an animation nobody saw.
- The card screen is hidden at once (no fade-out) while it plays, so the first card no longer shows through first.

**Poker motion** (`poker-fx.js`)
- The table is rebuilt on every change. `PokerFX.decorate` compares the new state with the last one drawn and animates only what changed:
  - cards dealt from the middle;
  - the board turned over;
  - chips thrown in and swept to the pot;
  - a word over each player who moves;
  - folded cards sliding away;
  - the pot flying to the winner, and sparks for the player's win;
  - confetti when a practice game is won.
- Start times are kept, so a redraw mid-animation resumes it with a negative delay instead of cutting it off.
- Lobby panels and action buttons rise in, and the player to act has a pulsing ring.
- Board cards and name plates are slightly smaller, so side seats no longer cover the board at a full table.

### Poker in everyday words, hand help and the ranks sheet (10.21.61.00)

**Words**
- The buttons say what they do: 降りる (fold), 様子見 (check), 同じだけ出す N (call), 上乗せする / 賭ける (raise / bet).
- The log and the words over the seats use the same terms, and "pot" is 場のチップ.
- The how-to gives the poker term in brackets.

**Choosing an amount**
- The player types the number of chips to put in, or nudges it with − / ＋, the slider, or 少しだけ / 場の半分 / 場と同じ / 全部.
- It shows how much of the stack this is and the minimum. The button reads 「N 出す」 (全部賭ける at the maximum).
- The hand help steps aside while it is open, so the buttons stay on screen.

**Hand help** (`poker-hint.js`)
- Under the player's cards: the hand made now, in a name and plain words. The cards that make it glow on the table and in the hand.
- Up to three better hands the next card could bring, each with the cards that do it and the chance of the next card being one of them. This is counted exactly over the unseen cards.
- A pair that lands on the board by itself is not counted, since it is for everyone.
- Before the flop, a tip about the two cards.

**Ranks sheet** (「役の一覧」)
- All hands from strongest to weakest, with an example and plain words.
- The hand held now is marked 今の役, and hands one card away are marked あと1枚.

**Results**
- Each seat shows what that player gained or lost in the hand (+9 / −9), not the pot taken. This matches how points move at a real table.

**Fix**
- The table effects no longer fail while a table waits for its first hand. This failure had stopped the waiting room from drawing.
- `tests/poker-hint.test.cjs` covers the hand help.

### Cleaning out retired and replaced code, a new study tab and users tab (10.21.62.00)

**How the code was chosen** (nothing was removed by guesswork)
- V8 coverage was recorded over all 97 browser tests.
- A JavaScript parser (acorn) found:
  - `window.NAME` functions that a later statement or a later-loaded script replaces before anything stores, passes or calls the old one;
  - functions whose name appears nowhere else (no script, test or `index.html`);
  - local helpers nothing calls.
- Each pass was repeated until nothing more qualified. A parser check also confirms that no identifier is left undefined.
- `app.js` went from 553 KB to about 380 KB; `fix.js` from 113 KB to 28 KB.

**What went**
- Retired titles and their XP bonuses. The old function names stay as no-ops for compatibility, and `totalExp` is still carried in saves.
- `fix.js`'s admin data panel: the title editor, wipe-all and selective-wipe screens. Its entry button had been disabled, but a 0.3 s timer still checked for it. The account sync, study sync and the receivers for old reset flags stay.
- Four to five overwritten versions each of `saveUserStats`, `loadUserStats`, the vocab-progress loaders, the friend list, leaderboards, the loading-quiz functions and the penguin overlay.
- Unreferenced season, leaderboard and admin helpers, and 32 "patch applied" console messages.

**Loading overlay CSS**
- It used to be injected at runtime by patches 4, 5, 6 and 8. It now lives in one block in `style.css`, with rules for markup that no longer exists dropped.
- Screenshots of the overlay with animations frozen were compared before and after: they are pixel-identical apart from the quiz word.

**Study tab** (`study-time.js`)
- Summary tiles under today's time: this week, the daily average, the streak (days in a row with a minute or more) and the total.
- The calendar is a heat map (1, 15, 45 and 90 minutes or more) with "1:05" / "12分" labels and a legend. A detail row shows the selected day.
- The week chart puts each value on its bar, draws a dashed line at the week's average, and shows the range as 「10月19日〜25日」.

**Users tab** (`people.js`)
- A name search and a count.
- Sections for online (active in the last 15 minutes) and recent users.
- Each row shows how long ago the person was active, today's study time and a friend mark.

**Poker**
- The practice test's long waits were the test's own doing: lowering the computer's stack in place could be undone before the next hand, so a game ran past the loop's 100 s budget. The stack is now set again after every hand, and the loop waits by time.
- The dealer loop also gets two safeguards. A step that never finishes is released after 15 s. A computer turn that has not moved for 20 s checks or folds.

**Further cleanup (same release)**
- Removed:
  - the old study-time editor and graph patches (5–10, 15–17). Each returned early when `StudyTime` exists, yet still ran timers every second or every five seconds.
  - the old community-ranking patches (13–14) and two reader patches (vocab trainer, open-button rebinding). The current screens already avoid what they fixed.
  - the retired admin panels for books, shelves, user repair and missing-number search. Their anchors are gone from the page; the six names still called from shared code are no-ops.
  - the intermediate wrappers in the hide-loading chain, which finished the loading quiz up to four times.
- Moved the usage guide overlay from app.js into `usage-guide.js` and `usage-guide.css`. Its sections and tips come from `usage-guide-content.js`, as before.
- app.js no longer injects any CSS. Every injected sheet now sits in a stylesheet in the same cascade position.
- Screenshots of the vocabulary, reader, battle and ranking tabs, the sidebar and the usage guide are pixel-identical before and after.
- app.js is now about 230 KB (from 553 KB).


### A moment for each start and result (10.21.63.00)

**The shared frame** (`ceremony.js`, `ceremony.css`)
- `Ceremony.play` gives every moment the same frame: a number counting up, a word falling in letter by letter, a line under it, and a zoom away.
- Each moment has its own picture (`style`):
  - `ring`: the first ten words. The ring draws itself and sparks burst.
  - `deck`: flashcards. Seven cards fan out and gather into one deck.
  - `stars`: results. Up to three stars light (one per third of the score) and a bar fills to the score.
  - `focus`: weak-word review. Target rings close in on the number, with a crosshair.
  - `flame`: streaks. A flickering flame, and the last seven days light one by one.
  - `trophy`: reached group goals. A cup rises in front of turning rays, with confetti.
  - `chips`: a practice poker win. Chips rain down into stacks.
  - `fold`: a practice poker loss. Two cards turn face down and drift away.
- It never stands in the way: the first touch anywhere ends it and still reaches the screen underneath (a card flips, a button presses).
- It sits in the top open modal dialog (or the page). It waits for frames before it starts, and it is exempt from the iPhone motion kill.

**Where it plays**
- First ten words: `ring`.
- Flashcard start: `deck`. Flashcard end: `stars`, with the words learned out of the total. This replaces the old `alert`.
- Weak-word review start: `focus`. Weak-word review end: `stars`, with the points earned, and PERFECT at full marks.
- Study tab: `flame`. Opening it on a day that extends a streak of two days or more shows the streak, once a day.
- Groups: `trophy`, for a reached goal, once per device.
- Practice poker: `chips` for a win, `fold` for a loss.

`tests/ceremony.smoke.cjs` covers the count, score, touch-through, dialog host, the flashcard ending without an alert, the stars and streak days, every style, and reduced motion.

## A casino tab and plainer words (10.21.64.00)

A seventh tab, カジノ, with a poker-chip icon. It shows the balance as a chip and four tables: poker (moved here from the battle tab), and three house games, blackjack, roulette and dice poker. The rules live in `casino-model.js` with unit tests (`tests/casino-model.test.cjs`); the screen is `casino.js` and `casino.css`.

Money: signed in with the cloud reachable, a round takes its bet when it starts and pays the bet back plus winnings when it ends, each through `Poker.settle` under its own round key, so a round left half way still costs its bet and nothing is paid twice. A bet is at most 1,000pt and never more than the balance. Guests and offline play use 1,000 practice chips kept on the device. Roulette keeps a single-zero wheel's edge (1/37), blackjack pays 3:2 with the dealer standing on 17, dice poker is even money against a dealer who plays a fixed way.

The battle tab lost its two background photographs (`assets/battle/` is gone) and is one plain card. Motion in the casino is one-shot (deal, roll, wheel) and is exempted from the iOS animation kill like the poker table.

Wording: stiff or slogan-like labels were made plain (ログイン, ゲストで試す, 表示名, 要約を作っています…, 全文の和訳, 単語・意味で探す), decorative emoji in dialogs and toasts were dropped, and the usage guide lost sentences that described implementation history rather than use.

Validation: `node --test tests/*.test.cjs`, `node tests/casino.smoke.cjs`, the full smoke suite.

## Rare casino wins and clearer help (10.21.65.00)

A natural blackjack, a single-number roulette hit, and a dice-poker win with four or five of a kind play the chips moment over the game screen; ordinary rounds stay quiet. The points help explains that casino and poker change the balance directly and are not in the earned history. The usage guide's first steps match the current sign-up (a display name and a PIN), and the menu edge is a thin ivory line instead of a cyan glow.

## Today's casino total and a quieter flashcard setup (10.21.66.00)

The casino header shows today's running total (Japan time), kept on the device separately for points and practice chips. The flashcard settings dialog uses the ivory accent for its labels, the selected mode and the start button instead of alternating cyan and purple neon, and the word-book details button lost its chart emoji.

## Help for beginners at the tables (10.21.67.00)

Blackjack suggests a move each turn (the button glows, with one line on why, from a simple basic strategy). Dice poker lights the dice worth keeping and offers one tap to keep them. A win pops with a small burst of chips, and the balance runs to its new value with a short flash. The casino tables rise in one after another when the tab opens. English eyebrow labels over Japanese headings (VOCABULARY, LIBRARY, CASINO, TEXAS HOLD'EM, HOW TO PLAY, HOW TO USE, MY VOCABULARY) are gone.

## Word battle in the users tab; a roulette table like the felt (10.21.68.00)

The 単語バトル tab is gone: word battle is the third segment of the users tab (ユーザー・グループ・単語バトル), so the bar has six tabs. Roulette now fits on one phone screen without scrolling. The wheel sits beside the last result and the last eight numbers, and the table is laid out as on felt: 0 on the left, three rows of twelve with 3 … 36 on top, the row bets (列, pays 3×) on the right, the dozens and the even-money bets underneath, each with what it pays.

## Dice poker against a friend (10.21.69.00)

Dice poker has a second mode, フレンドとタイマン: one player makes a table with a bet and gets a 4-digit number, the friend enters it, and the round starts. Both bets leave the wallets once per round, each player rolls their own dice (two re-rolls, kept on the device so a reload cannot roll again), and the other player's dice stay hidden until both have stood. The better hand's owner pays themselves both bets; a tie gives each their bet back; every wallet is moved only by its owner, once per round key. Both must agree to a rematch. If a player leaves mid-round, the one who stays gets their bet back. The table is stored with the poker tables (marked `kind: "dice"`), so it needs no new cloud rules, and poker refuses a dice table's number.

## Poker settings by tapping, play on after losing, casino at the right (10.21.70.00)

The poker lobby has two tabs, コンピュータと and みんなと, and every setting is a row of buttons instead of a drop-down. Practice can now set the starting chips (50–500) and the blinds (1/2 up to 10/20). Creating a table shows a live check of the entry and blinds, with quick amounts. Running out of chips no longer means setting up again: in practice, チップを足して続ける tops up and plays on against the same computers, and at a real table a rebuy restarts play by itself instead of waiting for the host. The flashcard start no longer plays the deck animation (the end result stays), and the casino tab is the rightmost tab.

## The friend lobby fits the phone (10.21.71.00)

The 4-digit number box's natural width pushed the friend lobby wider than an iPhone screen, which cut off the bet amount, the last chips and the buttons. Bet bars now use a single `minmax(0, 1fr)` column and the box fills its row, and the smoke test checks that nothing in the lobby passes the screen edge. The mode reads フレンドとタイマン.

## Lending points between users (10.21.72.00)

ポイントの貸し借り opens from the points dialog or from another user's profile (貸す / 借りたいと頼む). Per person it shows where the two stand, requests waiting for an answer (貸す・払う / 断る), the actions (貸す, 返す up to what is owed, 借りたいと頼む, 返してと請求 up to what is lent) and the shared history, newest first. The rules are in `point-loans-model.js` with unit tests; `point-loans.js` moves the points inside one transaction with the record and collects anything sent to this account once, when the app starts (one inbox read) and when the screen opens. See docs/security.md for the storage.

## The lending screen in the points dialog's frame (10.21.73.00)

On an iPhone the lending screen showed only its title: its body was a flex item growing from zero inside a dialog without a fixed height, which Safari left at zero. The screen now uses the points dialog's own frame (`.study-points-dialog`): the dialog scrolls as a whole, and its buttons, borders, gold numbers and type match the points screen it opens from. Names in the title keep their case.

## Blackjack and roulette with friends (10.21.74.00)

Blackjack and roulette have a second mode, フレンドと一緒に: up to six people at a 4-digit table, all playing the house rather than each other. Roulette: each places their own chips and confirms (the bet leaves their wallet then), the table's maker spins, and each device pays its own owner what their bets won; the table still fits one screen, with everyone's bets listed beside the wheel. Blackjack: each joins the game with their own amount, the maker deals one shared dealer and a hand per player (`tableDeal` in `casino-model.js`, with unit tests), players act in turn (the maker can skip someone who is away), the dealer draws to 17 last, and each settles their own hand. Every move of points is keyed per table, round and part, so a redraw never pays twice. A player leaving before play gets their bet back; leaving mid-hand drops their hand; the maker leaving closes the table and returns every unsettled bet. The roulette board, chip picker and wheel are now shared helpers used by both modes.

## Together and one-against-one everywhere it makes sense (10.21.75.00)

Each house game's switch now reads ひとりで / 一緒に / タイマン (roulette, which has no opponent, keeps ひとりで / 一緒に; poker is already a friends' table, and two seats under みんなと make it one-against-one). New: dice poker together (kind `dice-together`: each joins with a bet, rolls their own dice, and once all have stood the maker's device rolls for the dealer with `diceDealer`; the maker can go on without someone who is away) and blackjack one-against-one (kind `blackjack-duel`: the maker deals two hands with `duelDeal`, both draw at once, the other's cards past the first stay face down until both stand, `duelCompare` decides, and the winner takes both bets). The dice duel's lobby, rematch and refund are shared with it; a round left open is refunded when the other leaves, using the same per-round keys.

## Making a table: feedback and readable errors (10.21.76.00)

Reported: pressing テーブルを作る seemed to do nothing. Creating a table is a cloud transaction that can take seconds on a phone, the button gave no sign of it, the poker lobby's message sat below the how-to button, cloud errors arrived as English codes, and a failed table listener was silent. Now the create and join buttons in the poker, dice, blackjack and roulette lobbies read 作っています… / 入っています… until the cloud answers; `Poker.message` turns cloud error codes (permission-denied, unavailable, deadline-exceeded, resource-exhausted, aborted) into plain Japanese and keeps an unknown code in brackets; the message sits right under the buttons; a table listener error returns to the lobby with its message; and the friends' tables say which of login, connection or the cloud limit is missing.

## Blackjack like a casino table, with split and double; chinchiro (10.21.77.00)

Blackjack is one table model for alone and together (`tableDeal` … `tableOutcome` in `casino-model.js`; alone is a table with one seat). The dealer, the computer, starts with one card (the European rule) and turns the rest after everyone has played, drawing to 17; cards come out one at a time in dealing order (round the table, the dealer's card between) and the dealer's last. The moves are ヒット・スタンド・ダブル・スプリット, each with a plain sub-label and the usual move marked: double on a hand's first two cards, split a pair of the same value up to four hands, split aces take one card each, and 21 after a split pays even money. Each extra bet (a double, a split) is its own points key — the old solo double reused the round's bet key, so when signed in the extra was ignored by the once-per-key wallet. Chinchiro is new, with all three ways to play: the computer parent rolls first and settles at once on a decisive hand; children roll up to three times; multiples follow the hand (ピンゾロ 5×, ゾロ目 3×, シゴロ 2×, ヒフミ pays 2×; a bigger loss is capped at the balance). One against one is even money, stronger hand wins.

## Chinchiro against the house: about 4 wins in 10 (10.21.78.00)

Players won 47% of rounds against the computer parent (expected value about −0.6% of the bet), which felt too easy. Three house rules used at real tables now apply when playing the computer (alone and together): a child throws at most twice while the parent throws three times, ties go to the parent, and a parent with no hand (目なし) is no longer an automatic loss for the parent. A simulation in the unit tests checks that a child wins about 40% of rounds. One against one stays even between the two players.

## お知らせボックス, daily login bonus, thrown dice (10.21.79.00)

A bell at the top right of the header opens the お知らせボックス: today's login bonus first, then notices from the team, newest first, with 新着 on the ones this device has not seen. The bell's red badge counts unseen notices plus a bonus not yet taken today. Notices live in one document, `shared/notices` (`{ items }`, the latest 30), read when a signed-in account opens the app (at most every 30 minutes, the last copy kept on the device for the badge) and whenever the box opens; the admin tools have お知らせを配信 to post one (title up to 60 characters, body up to 1000) and 取り下げる to take one down, both as transactions on that document.

The login bonus is a wheel of six prizes (10, 50, 100, 200, 500, 1000pt) spun once per day in Japan time, for signed-in accounts. The prize is drawn inside the transaction that reads and writes `users/{id}/learningPoints/bonus` (`{ day, prize, at }`) and adds the prize to the wallet, so a second tap or another device that day gets the earlier result and nothing more. The bonus has its own document because the points sync rewrites the wallet document whole. Odds are 45% / 30% / 15% / 7% / 2.5% / 0.5% from 10 up to 1000 (66pt a day on average); they are shown under the wheel and are set in `notices-model.js`. A 500 or 1000 gets the chip ceremony.

Dice in the casino (dice poker, chinchiro, alone, together and one-against-one) are thrown rather than placed: each tumbles through random faces for about 0.65 s, the chinchiro bowl shakes, and they land one after another with a bounce on the numbers rolled. The hand's name, the hint and the result stay hidden until the dice have landed. With reduced motion the dice show their numbers at once.

Tests: `tests/notices-model.test.cjs` (prize weights, Japan day boundary, wheel stop angle, notice list) and `tests/notices.smoke.cjs` (bell placement, admin post and take-down, badge, wheel pays once into the wallet, second device refused, guest message, dice tumble and land on their numbers).

## The bonus wheel in 50 segments (10.21.80.00)

The login bonus wheel has 50 equal segments instead of six, and how often a prize comes up is how many segments it has: 1000pt 1, 500pt 2, 200pt 4, 100pt 8, 50pt 15, 10pt 20 (2% / 4% / 8% / 16% / 30% / 40%, about 91pt a day on average). Each prize's segments are spread evenly round the wheel, rarest first, so no two of the rare ones sit side by side; each prize has its own colour, brighter the rarer (1000pt red, 500pt gold). The transaction draws a segment, every one equally likely, and records it with the prize in `users/{id}/learningPoints/bonus`; the wheel stops on that segment. The odds under the wheel list the chance and the segment count. The counts are `COUNTS` in `notices-model.js`; the tests check that the slice under the pointer after the spin is the one paid.

## The bonus wheel turns on iPhones (10.21.81.00)

Reported: the login bonus wheel did not turn; it showed the result at once. On iPhones the stable-rendering rule turns off transitions and animations outside a short list of screens built for motion, and the notice box was not on it, so the wheel's CSS transition never ran. The box is now on the list, and the wheel no longer relies on a transition: it is driven frame by frame. It starts turning at the tap, speeds up, keeps running at full speed while the prize is drawn (no stop and restart when the answer arrives), then slows the way a real wheel does (an ease-out that begins at the speed it was turning, at least three more turns) onto the drawn segment. The pointer flicks back as each segment's edge passes, hard when the wheel is slow and only a tremble at speed. With reduced motion it goes straight to the segment. The smoke test spins it on a page marked as an iPhone and checks it turns and stops on the slice that is paid.

## Dice without a throwing animation (10.21.82.00)

On request the dice animation is gone: the tumbling, the shaking bowl and the landing added in 10.21.79.00, and also the earlier drop-in roll. Dice in dice poker and chinchiro (all modes) show their numbers at once, and the hand's name, the hint and the result show with them. The smoke test checks that thrown dice have no animation.

## Poker against the computer for points, one strength (10.21.83.00)

The poker lobby's computer table (now コンピュータと対戦) has no strength to choose: the computer always plays at the old ふつう, which was tuned so a simulated casual player wins about 40% of games heads-up. Signed in and online, the starting chips (50 / 100 / 200 / 500) are points: a game needs that many in the wallet, each finished hand's result is settled into the wallet once (the same `Poker.settle` keys as a real table, `practice:<createdAt>:<hand>`), and チップを足して続ける needs the buy-in again. Leaving in the middle of a hand (やめる, ×, or the screen closing) loses the chips that hand already took, so walking away from a bad hand does not undo it. A guest or an offline device still plays with practice chips. With more computers the table is harder to win outright, as before.

Test: `tests/poker-computer-points.smoke.cjs` (no strength choice, buy-in in points and refused above the balance, each hand settled into the wallet, leaving mid-hand loses the chips in it).

## Bookshelf texts lost at the next start (10.21.84.00)

Reported: texts saved to the bookshelf were gone. At start the app restores the last full backup in two steps: first the device keys stored in the backup (`restoreSaveStorage`), then the in-memory data (`applySavedMemory`). The second step keeps the reader's shelf, folders and history when this device changed them after the backup (the `aiglish_reader_local` mark), but the first step had already written the backup's old `myBookshelf`, `textHistory` and `myFolders` over the device copies, and the backup's old change mark over the new one. So a text saved after the last backup (one that had not been backed up yet, for example when the app was closed within a few seconds, offline, or while a study screen deferred the backup) was dropped at the next start. Now the first step skips those three keys when the device copy is newer, and never restores the change mark, which belongs to the device. Restoring a backup file still replaces the device copies (the mark is cleared before the keys are written). `tests/reader-save.smoke.cjs` now uses a backup that holds the device keys as a real one does; it failed before the fix.

## The warm-up's i, and the sticky note in the word sheet (10.21.85.00)

The first-ten warm-up's i opened a small box with only the word and its extra note. It now opens the same sheet as the regular flashcards' i: the word book's card for that word (meanings, ratings, note, 付箋, pronunciation). The sheet is placed inside the warm-up dialog (`openVocabDetailsSheet` takes `options.host`), since anything outside an open modal dialog sits behind it, and it closes with the warm-up. A word from another book than the open one is shown without its controls.

Reported: after i on a flashcard, the sticky note button did not respond. It changed the word and redrew the word list, but the card in the sheet is not part of the list, so the button never showed the change. The button and the card now show it themselves.

Test: `tests/warmup-details.smoke.cjs`.

## Word card titles split inside the word (10.21.86.00)

Reported: on a phone, a word card in an editable book showed "disregar / d". The title row leaves room on the right for the 付箋, edit and delete buttons, which on a narrow phone left the word about 40px, and the word was allowed to break anywhere (`overflow-wrap: anywhere`). The word and its speaker are now one group (`.word-title`) that breaks only between words, or inside one only when it cannot fit a whole line. On phones (430px wide or less) with the edit buttons, the number sits on the buttons' line and the word with its speaker takes the full next line. Test: `tests/vocab-card-wrap.smoke.cjs` (308, 375 and 430px).

## Sending an admin's own copy back to the distributed book (10.21.87.00)

An administrator can copy a distributed word book for themselves to change it freely or to turn on 用語・年号モード (a setting only own books had a switch for), and now send it back. In the admin editing mode (配信中の単語帳を編集する), an own book's ⋯ menu has 配信中の単語帳に反映: choose the distributed book (the one it was copied from is preselected; copies now record `copiedFrom`, and older copies are matched by name without 「（自分用）」), tick 用語・年号モード or not, and 全員に反映. One transaction replaces the book's words in `shared/vocab_<id>` and sets or clears `termMode` on its entry in `shared/textbooks_index`, which is where everyone's app reads the mode from. Word numbers are kept, so everyone's ratings stay on their words. This device's cache of the distributed book is updated at once. Test: `tests/shared-book-editing.smoke.cjs`.

## Copies follow the distributed book (10.21.88.00)

Every user's own copy of a distributed word book now follows the admin's changes to it, words and 用語・年号モード alike. Whenever the distributed book changes (the admin editing mode's save, or 配信中の単語帳に反映), its entry in `shared/textbooks_index` gets a new `updatedAt` (`window.__touchSharedBook`). Each device reads that index at start anyway; for each own book copied from a distributed one (`copiedFrom`; copies made earlier are matched once by name without 「（自分用）」), it sets the copy's `termMode` to the book's, and when the book's `updatedAt` is newer than the copy's `sourceSyncedAt` it reads `shared/vocab_<id>` once and replaces the copy's words (device caches, the draft that the backup sends, and the open list if the copy is open and no study screen is). Ratings, notes and sticky notes are stored by word number and stay; a word the user changed in their copy takes the distributed version. An unchanged book costs no reads. Test: `tests/shared-book-follow.smoke.cjs`.

## The word stays beside its number (10.21.89.00)

Reported after 10.21.86.00: on a phone the word had moved to its own line under the number. It is back beside the number. On phones (430px wide or less) with the edit buttons, the 付箋, edit and delete buttons are smaller instead (30px wide, 18px icons), which leaves the title row about 50px more; the speaker moves under the word when the row is still short. A word too long for the space beside the number (such as "responsibility" on a 308px-wide screen) moves down whole rather than splitting. `tests/vocab-card-wrap.smoke.cjs` checks this at 308, 375 and 430px.

## Distributing a private book of the admin's own (10.21.90.00)

The admin editing mode's action on an own book is now 全員に配信・反映, and it works for any own book, also one kept 自分だけ that was never copied from a distributed book: its target list ends with ＋ 新しく配信する (preselected when the book is not linked to a distributed one). That adds a new entry (`shared_<uuid>`, the book's name without 「（自分用）」, its cover, 用語・年号モード) to `shared/textbooks_index` and writes its words, in the same transaction as before; the own book is linked to it (`copiedFrom`), so later edits go out with the same action, and the new distributed book stays out of the admin's own list. Everyone else's ratings, notes and sticky notes are kept by word number whenever a distributed book's words are replaced. Test: `tests/shared-book-editing.smoke.cjs`.

Also: closing the warm-up closed the word sheet even when it had been opened afterwards outside the warm-up (the warm-up's close event can come after its exit animation). It now closes the sheet only when the sheet is inside the warm-up.

## Units: separate runs, 目次, editing (10.21.91.00)

Reported: two units with the same name in different places were shown as one unit spanning everything between them. A unit is now an unbroken run of numbers with one name (`VocabOrder.units`); the same name further on, or after a word without a unit, is a separate unit with its own `key` (name and first number). The list's chips, the flashcard settings and the battle's unit choice all pick a run by key and filter by its words, and the choices show each run's range.

目次 (the first chip) opens the units like a book's contents: each with its range, size and share of ○, opening its words. In an editable book each has 編集 for its name and range (`VocabOrder.editUnit`: the unit's words lose it, then the new range gets it, taking those words from any other unit) and 単元を外す. Units are part of the book's words (`unit`, kept by `stripVocabProgressFromWords`), so on a distributed book a changed unit reaches everyone and their copies the same way as changed words. Tests: `tests/vocab-order.test.cjs`, `tests/vocab-units-order.smoke.cjs`, `tests/shared-book-follow.smoke.cjs`.

## Seldom-used meanings (10.21.92.00)

A meaning can be marked あまり使わない意味 (`minor: true` on the meaning): a checkbox under each meaning in the add form and the word's edit form, or 「［まれ］」 at the start of a meaning in a pasted list. On the word card the main meanings come first, then a small heading and the seldom-used ones in smaller text. Each still has its own rating, gets its own flashcard (labelled あまり使わない意味 under the card) and its own questions in battles, like any meaning. The flag is part of the book's words (`stripVocabProgressFromWords` keeps it, and the merges of ratings into words keep it), so it is saved, backed up and reaches everyone with a distributed book; it is not part of the word's signature, so marking a meaning keeps its rating. Test: `tests/minor-meanings.smoke.cjs`.

## 用語・年号モード: no 「」 on cards, questions without odd line breaks (10.21.93.00)

On the word card of a 用語・年号モード book the 「」 around a term are no longer shown: the term is the marker itself (coloured by its results, or a thin gold underline before it has any). The text stays as typed, with the 「」, in the edit form, since they mark the terms.

Question text on flashcards and in battles (`TermQuestions.show`) keeps the headword (when short), a year ("1582年"), the blank "（＿＿）" and "（何年？）" whole on one line, puts each description line of the whole-entry question on its own line, and uses strict line breaking so a line does not start with a closing bracket or small kana. Before, the card text could break anywhere, including inside the year or the blank, and the whole-entry question's lines ran together. Test: `tests/term-mode.smoke.cjs`.

## Ratings kept when a word's meanings change; hidden distributed books come back (10.21.94.00)

A rating record is matched to its word by a signature (number::headword::meanings). Any change to a meaning's text, such as the admin correcting a distributed book or adding 「」, made the record not match, so that word's ratings showed as unrated (notes and sticky notes, kept separately, stayed) and were lost at the next save. Records now stay with a word while its number and headword are the same (`window.sameWordSignature`, used where records are read back: opening a book, the other-book merge, battles, the weak-word review, the reader's colours and the warm-up queue). Ratings are per meaning id, and meaning ids stay when meanings are edited or pushed from a copy. A different word in that number still starts afresh.

A distributed book taken off the list (by default when copying it for oneself) can now be brought back: 非表示の単語帳 (renamed from 非表示の自分の単語帳) lists hidden distributed books, marked 配信中, with 一覧に戻す. Before, the list showed only one's own books, and an unhidden distributed book only reappeared after the index was read again. Tests: `tests/shared-book-follow.smoke.cjs`, `tests/shared-book-editing.smoke.cjs`.

## 用語・年号モード on a distributed book itself (10.21.95.00)

In the admin editing mode, a distributed book's ⋯ menu has 用語・年号モードにする / 用語・年号モードをオフにする: a transaction sets or clears `termMode` on its entry in `shared/textbooks_index` (where everyone's app reads it) and stamps `updatedAt`, so copies follow. Units already worked on the original in this mode (the unit form and 目次 save through the admin's direct publish of the book's words, which also stamps the index); the test now covers both. So the original can be edited with units and 「」 terms without copying it first. Test: `tests/shared-book-editing.smoke.cjs`.

## Devices pick up the admin's changes to a distributed book (10.21.96.00)

Reported (and confirmed): a device that had opened a distributed book once kept reading its own copy (`VocabMaster.resolve` prefers the local draft, the user copy and the cache), so later changes by the admin never reached it; only devices opening the book for the first time read `shared/vocab_<id>`. Now each change to a distributed book stamps its index entry's `updatedAt` (the admin editing mode's save, 全員に配信・反映, the mode switch), and a device compares that with the time it last read the book (`core_v4_shared_synced_<id>`): when the book is newer, opening it (and, at start, the book that is open) reads its words once and replaces the device copy, the cache and the master of the local draft. Ratings, notes and sticky notes are stored apart and stay (with 10.21.94.00, also when meanings changed). An unchanged book costs no read, and the admin's own device is stamped by its own save. Guests get it too. Test: `tests/shared-book-refresh.smoke.cjs`.

## 用語・年号モード flashcards follow the chosen direction (10.21.97.00)

Reported: in an English book with 用語・年号モード, choosing 和訳 (英→日) still showed the Japanese first. The mode forced every card question-first, and the whole-entry card's question is the meanings, so the word came second. The whole-entry card (the word and its meanings) now follows the chosen direction like any card: 英→日 shows the word first, 日→英 the meanings. Blank and year cards are questions with one answer and still show the question first (`questionFirst` on the card). Test: `tests/term-mode.smoke.cjs`.

## Casino tables with friends no longer stall (10.21.98.00)

Reported: at タイマン and 一緒に tables, buttons sometimes did nothing and cards were sometimes never dealt, so the game could not go on. Found and fixed:

- **Blackjack タイマン never dealt the second round.** The deal flag stayed set after the first deal, so after もう一勝負 the table sat on 「カードを配っています…」. The deal now happens once per round, from either player's phone (the cloud keeps only the first), and a 「もう一度配る」 button appears while waiting.
- **Chinchiro tables could never send a hand.** Each throw was stored as a list inside a list, which Firestore refuses, so starting a 一緒に chinchiro table and sending a finished タイマン hand always failed silently. Throws now travel as `"3,5,5"` (`chinUp` / `chinDown`). A finished hand that did not get through is sent again automatically, with a 「結果を送る」 button.
- **Dice 一緒に waited on the maker's screen.** Only the table maker's device rolled for the dealer. Now any device that sees every hand in rolls it (the transaction keeps one roll), and a 「ディーラーを振る」 button is there too. A player passed over by 待たずに進める gets their bet back.
- **Buttons failed silently.** Every table button now goes through `send()`: it shows 「送っています…」, explains a slow answer after 8 seconds, and shows the reason under the button when the cloud refuses, then works again. A bet the table holds is taken from the snapshot too, so a lost answer cannot leave it unpaid.
- **Play waited on the maker.** 「次へ」, 「次のゲーム」 and 「〜さんを飛ばす」 can be pressed by anyone at the table.

The fake clouds in the casino and poker smoke tests now refuse nested lists and `undefined` like Firestore does. New checks: a blackjack duel deals round 2, the group dice dealer is rolled by a non-maker while the maker's phone is quiet, and a chinchiro hand that failed to send is shown and resent.

## Chinchiro less plain, dice still without animation (10.21.99.00)

Reported: チンチロ felt too plain. The dice stay as asked in 10.21.82.00: they show their numbers at once and do not move. The look carries the game instead:

- The table is a lacquered red, and the bowl is deeper, with an indigo rim.
- The three dice lie slightly turned where they fell, not in a neat row.
- The hand is stamped across the bowl, pressed down briefly on a fresh throw. Rarer hands get louder stamps: 役なし and 目なし grey, a point in gold on black, ヒフミ blue, シゴロ red, ゾロ目 and ピンゾロ gold with a glow.
- On シゴロ or better the seat glows once.
- Earlier throws show as small dice instead of text.

The motion is skipped when the device asks for reduced motion. The notices smoke test still checks that thrown dice have no animation.

## 苦手復習 no longer cut short by a word with many meanings (10.22.00.00)

Reported: a word test (苦手復習) showed only about five questions. `reviewPlan` never put the same word twice in a row, and it stopped as soon as only one word had meanings left. That word's other weak meanings were dropped from the round. A word with six weak meanings gave one question, and four on one word plus one on another gave three questions out of five. Now another word still comes between two meanings of one word whenever there is one. Once only one word is left, its remaining meanings come one after another, up to the 20 questions of a round.

Which meanings count is unchanged: those marked × or △ before today. A meaning first marked today comes the next day.

Test: `tests/weak-review-model.test.cjs` (a dominant word keeps all its meanings, a single word gives every meaning oldest first, a round stops at 20).

## 用語・年号モード cards filtered by understanding go by the list's ratings (10.22.01.00)

Reported: with a distributed book in 用語・年号モード, narrowing 単語カード by understanding (for example × only) gave about five cards. In this mode every question keeps its own record. A question not yet answered in the mode counted as 未学習, even when its meaning showed × or △ in the word list. So ratings made before the admin turned the mode on were ignored by the filter, and only the few questions answered since remained. Now a question with no record of its own goes by its meaning's rating (`getFlashcardMeaningStatus`). A question's own record still wins. 単語バトル's status filter applies the same rule.

Test: `tests/term-flashcard-filter.smoke.cjs` (× only: questions without a record follow their meaning's ×, one answered ○ is left out; the old code gave an empty deck).

## 用語・年号モード: one card per meaning (10.22.02.00)

Reported: in 用語・年号モード a word set up with one card per meaning came out as a single card. The whole-entry question joined every line of an entry into one card, which suits a history entry but folded a word's separate meanings together, so a narrowed range gave far fewer cards than in the normal mode. Now each line (meaning) gives its own whole question: that line shown, the headword answered. This is one card per meaning, as in the normal mode. Year and 「」 questions are unchanged. An entry with one line keeps the key `w`, so its record stays. Entries with several lines use `w:<meaning id>`, and until they are answered they follow their meaning's rating (10.22.01.00).

Tests: `tests/term-questions.test.cjs` (one whole question per line, single-line key kept) and `tests/term-flashcard-filter.smoke.cjs` (a two-meaning word gives two cards, each showing its own meaning).

## Meanings can take line breaks (10.22.03.00)

Reported: meanings that put a phrase and its Japanese together (「A be followed by B」Aの次にBが続く) wrapped mid-phrase and were hard to read. A meaning's box, in the add dialog and in the inline editor, is now a text area: Enter adds a line break, and the box grows with its text. Each line is trimmed and empty lines are dropped (`cleanMeaningText`). The word list (`.vocab-meaning-text`) and flashcard faces show the breaks with `white-space: pre-line`. In 用語・年号モード questions already break at a newline (`TermQuestions.show`). The line-based paste import is unchanged: one line is one word.

Test: `tests/term-mode.smoke.cjs` (Enter twice and trailing spaces are saved as one break, the box grows, the list shows two lines).

## 総獲得ポイント and its ranking (10.22.04.00)

Requested: a total of points ever earned, with a ranking. The wallet (`users/{id}/learningPoints/main`) gains `earned`, and the user document gains `earnedPoints`, written in the same transaction as the balance.

What counts:
- Study awards (in `StudyPoints.flush`) and the daily bonus (`notices.js`) add to it.
- Casino and poker results (`Poker.settle`) and point loans do not, so it never goes down and shows how much someone has studied.

The total did not exist before, so `backfillEarned` adds up every study award once from the per-day award records (`reviewPointDays`) before the first flush that counts. Until then the transaction leaves `earned` unset, so nothing is counted twice or lost. A device that finds the wallet already counted takes its total and reads no records. Daily bonuses from before are not in those records and are not included. A guest's total is kept on the device.

The study flush wrote the wallet without merge, which dropped the `poker` map of settled casino and poker keys; that map is now carried over.

Screens:
- The points dialog shows 総獲得ポイント under the balance.
- The ranking's ポイント mode has a second podium, 総獲得ポイント (`earnedPoints` is in the projected fields).
- The detail dialog lists it too.

Tests: `tests/study-points.test.cjs` checks the one-time count from the records, growth with later awards, the poker keys being kept, and a second device taking the cloud total without reading. `tests/notices.smoke.cjs` checks that the bonus adds to the total. The ranking smoke tests check the second podium.

## 「」 cards: the term alone, the rest behind (10.22.05.00)

Requested: a 用語・年号モード card made from a 「」 term shows only the term; turned over, the headword and, on the next line, the rest of that meaning without the term. For 「A be followed by B」 + Aの次にBが続く under follow: front "A be followed by B", back "follow" / "Aの次にBが続く". Blank questions gain `front` and `back`, which 単語カード uses. Other 「」 terms in the line are shown plain, and the year stays with the headword. 単語バトル keeps the blanked sentence and the term as before, so its same-kind choices are unchanged.

Tests: `tests/term-questions.test.cjs` (the user's example; only the asked term is taken out) and `tests/term-mode.smoke.cjs` (card fronts and backs).

## 「」の問題だけ出す, chosen per meaning (10.22.06.00)

Reported: in 用語・年号モード a line such as 「following」 次の under follow gave a "which headword?" card (front: follow, back: 「following」 次の), which is not one-to-one because the 「」 is a different phrase. When adding or editing a word in this mode, each line now has a checkbox, 「」の問題だけ出す, stored as `blankOnly: true` on the meaning:
- With it, the line gives no whole question, only its 「」 cards (and its year card, if any).
- A line without any 「」 is unaffected, so it still gets its whole card.
- Without it, the line works as before, for books where the 「」 is just part of the description.

The flag is kept wherever meanings are copied: the master, progress merges, shared and copied books, and the add form.

Tests: `tests/term-questions.test.cjs` (no whole question for a flagged line that has a term) and `tests/term-mode.smoke.cjs` (checkbox in the editor, the flag kept in the saved words, the questions without the whole card).

## 「」 cards follow the card direction (10.22.07.00)

Reported: with 「」の問題だけ, the cards came out the wrong way round. In 表：英単語を先に the card still started from the 「」 phrase, which is part of the meaning. 「」 cards no longer always show their question first. They follow the chosen direction like the whole-entry card:
- 英単語を先に: the headword and the rest of the line in front, the 「」 term behind.
- 意味を先に: the term alone in front, the headword and the rest behind.

Year cards are typed, so they still show the question first.

Test: `tests/term-mode.smoke.cjs` (a 「」 card's front in each direction).

## 「」 cards: the term on the English side (10.22.08.00)

Reported: 10.22.07.00 had the two sides the wrong way round. The 「」 term is the English, so 英単語を先に now shows it alone in front, with the headword and the rest of the line behind (A be followed by B → follow / Aの次にBが続く). 意味を先に shows the other way round.

Test: `tests/term-mode.smoke.cjs`.

## Part of speech per meaning in every book; links between words (10.22.09.00)

Requested: a part of speech for each meaning, and links to other words (synonyms and the like).

**Part of speech.** Each meaning already had a part-of-speech select, but 用語・年号モード hid it in the add dialog and the editor. It is shown there now; in the editor the description takes its own line. The word list shows a meaning's part of speech as a small label before its text (`.vocab-meaning-pos`, from `getFlashcardPartOfSpeech`).

**Links.**
- A word keeps `links: [{ num, kind }]`, where kind is `syn` (同義語), `ant` (反意語) or `rel` (関連), up to 20.
- **Adding:** in the editor, under 関連する単語, pick the kind and type the other word's headword or number. A word not in the book, or the word itself, is refused in plain words.
- **Both ways:** saving puts the same link on the other word, and taking one off removes it there too.
- **On the card:** links show as buttons grouped by kind; tapping one opens that word's card in the detail sheet, where its own links work the same way.
- **Kept:**
  - Links point at the permanent `num`, so they survive edits and renumbering.
  - `stripVocabProgressFromWords` keeps them.
  - Copying a book (自分用に追加) maps them to the copy's new numbers.
  - They are not part of the word signature, so ratings stay matched.

Test: `tests/word-links.smoke.cjs`.

## Phrase lines: one card each way, no settings (10.22.10.00)

Reported: a 「」 marking one word inside a pattern (consider: + A + 「as」 B / AをBとみなす) became a card showing "as" alone. Setting each meaning by hand (「」の問題だけ出す) was also a chore.

A **phrase line** is now recognised automatically: English with its 「」 on the first line and Japanese on the next, or a leading 「…」 directly followed by Japanese (「following」次の). A line whose 「」 is Japanese, as in history books, is not one. A phrase line gives one card (key `t:<meaning>:0`, so its record stays) and no "which headword?" card:
- **英単語を先に:** the English line in full, with the headword added when the line does not contain it → the Japanese.
- **意味を先に:** the headword, the English with its 「」 blanked (left out when the 「」 is the whole English) and the Japanese → the 「」 and the English line. These are the card's `reverse` fields.

So "as" is never asked alone, and 「following」 / 次の works in both directions. Other 「」 lines keep their earlier behaviour. 単語バトル still uses the blanked sentence and the term.

Test: `tests/term-questions.test.cjs`, with the user's examples.

## A simpler add-word form (10.22.11.00)

Requested: the add form asked for too much setting and too much thinking. Each meaning is now a numbered box, and:
- **Part of speech:** one-tap chips (名 動 形 副 前 接; tap again to clear) instead of a list. The other parts of speech are in the word's editor.
- **あまり使わない:** a まれ chip instead of a checkbox.
- **Year:** written at the start of the line (1192 「鎌倉幕府」を開いた). The separate year box is gone; the line was already stored that way.
- **「」の問題だけ出す:** the checkbox is gone. Phrase lines decide their cards automatically (10.22.10.00), and the editor still has the checkbox for other lines.
- **「」で囲む:** in 用語・年号モード this button wraps the selected words in 「」, or puts 「」 at the cursor.
- **Preview:** under each meaning, the cards it will make are shown as typed (front → back), taken from the same `TermQuestions.questions` as the cards.
- **Duplicates:** a word already in the book is pointed out with its number. Adding it again is still allowed.
- **続けて追加する:** remembered per account.

Tests: `vocab-entry`, `minor-meanings` and `term-mode` smoke tests use the chips, the まれ chip and 「」で囲む, and check the preview.

## メモ and the rating history on one line (10.22.12.00)

Requested: put the rating history to the right of メモ to make cards more compact. The history (`[data-vocab-history]`) now sits in a `.vocab-note-head` row with the メモ button at the foot of each word card. The memo text and its editor still open full width below. The history keeps its element, so updates after a rating work as before. The card loses a separate row and a dashed rule.

## "+" patterns join the headword; the headword in bold (10.22.13.00)

Requested: expect with + to V showed "expect" and "+ to V" on two lines; it should read "expect to V". The headword should also be bold.
- **Joined patterns:** a phrase line whose English starts with "+" now joins onto the headword without the plus signs, on one line. + to V → expect to V; + A + 「as」 B → consider A as B. This applies to both sides of the card and to the blanked form (consider A （＿＿） B).
- **Bold headword:** on 用語・年号モード cards the headword is bold wherever it stands as a whole word (`TermQuestions.show(node, text, head)`), and the rest of the text is normal weight so it stands out.

Test: `tests/term-questions.test.cjs` (consider A as B, expect to V).

## Derived words without the headword above them (10.22.14.00)

Reported: a phrase card for increasingly (under increase) showed "increase" above "increasingly". The headword was added whenever the English line did not contain it exactly. Lines written with "+" now join onto the headword (10.22.13.00), so the 英単語を先に side shows the English line as it is. The 意味を先に side still starts with the headword. Test: `tests/term-questions.test.cjs`.

## English over Japanese is a phrase line even without 「」 (10.22.15.00)

Reported: consider's line "considering / Vしようかと思う" still gave a "which headword?" card (consider → considering Vしようかと思う). That line had no 「」, so it was not a phrase line. A first line of English with no Japanese, above Japanese, is now a phrase line on its own: the whole English line is what is asked (considering ↔ Vしようかと思う), and there is no headword card. 「」 is needed only to ask for part of the English (+ A + 「as」 B). A Japanese-only line such as 〜を考慮する keeps its headword card. Test: `tests/term-questions.test.cjs`.

## A Gemini prompt for English word books, and an import that merges (10.22.16.00)

Requested: a prompt for Gemini that turns a photo of the word book into the format the cards use, since doing it by hand does not scale.

**The prompt.** The word-book editor has a second prompt button: 英単語帳（熟語・派生語・語法を意味ごとのカードに）用. The prompt asks for `{"words":[{num, word, meanings:[{text, pos, minor}], sub}]}`, with these rules:
- One meaning per card. The headword's own meanings are in Japanese only.
- Phrases, derivatives and patterns are English over Japanese.
- 「」 marks only the part to ask; patterns start with "+"; ( ) is written out.
- `pos` is one character per meaning.
- Notes (★ cautions, MINIMAL PHRASES, examples) go to `sub` without repeating the cards.

The prompt ends with a follow / consider example taken from the user's page.

**The import.** `parseVocabImport` accepts that object, even inside a code block, through `importAiWords`:
- Each meaning gets an id (`num-k`), its part of speech, its line breaks and まれ.
- Only the numbers given are added or replaced; a replaced word keeps its unit, display number and links.
- Unreadable JSON is refused in plain words.

A JSON array is still a full replacement (a backup restore).

Test: `tests/ai-import.smoke.cjs`.

## Poker: any buy-in and blinds (10.22.17.00)

Requested: poker stakes should be freely settable.

- Computer table: the buy-in buttons (50–1,000) now have a number box below them for any amount from 20 to 100,000. It must also be at least 10× the big blind. A typed amount matching a button lights that button.
- Blinds on both the computer and friends tables: a 「自由」 choice opens a box for the big blind (2–10,000); the small blind is half of it. The friends table's live check shows any problem before 「テーブルを作る」.
- Points rules are unchanged: a staked buy-in still cannot exceed the balance.

Test: `tests/poker-practice.smoke.cjs` types 333 chips and a 自由 big blind of 8, then checks the table settings are 333 / 4 / 8.

## Casino: すごろくビンゴ (10.22.18.00)

Requested: a long-running medal-game style game with jackpots, played with points (no medals).

- `sugoroku-model.js` holds the rules with no screen, and every number lives in `RULES` so amounts and the line-up can be tuned later.
  - A roll costs 10, 50 or 100. The piece goes round a 24-square ring, the square's number is marked on a 5×5 card (the middle is free), and the square's effect happens: points, a free roll, more squares, or one random number marked.
  - A new line spins a 10-slot roulette. Its prizes are multiples of what was bet since the last line; several lines at once share it.
  - One slot leads to the JACKPOT CHANCE roulette, which has the jackpot and a slot leading to the SUPER JACKPOT CHANCE roulette.
  - The two jackpots are the player's own pools. 3% and 1% of each bet go into them, and a win resets the pool to its seed (100 / 1,000).
  - A full card starts a new one.
- Measured over 2 million rolls: about 92% of the bet comes back.
  - A line comes about every 4.3 rolls and a card is done in about 51 rolls.
  - A jackpot comes about every 360 rolls and a super jackpot about every 4,000.
- `sugoroku.js` draws it in the casino screen and uses the casino wallet (points, or practice chips for guests).
  - A roll is worked out, saved and paid before the board plays it, so closing half way loses nothing.
  - Progress is kept on the device and, with points, in `users/{id}/sync/sugoroku`. The copy with more rolls wins.
  - Tapping the board fast-forwards.

Tests: `tests/sugoroku-model.test.cjs` (moves, squares, laps, line base, jackpot reset, return rate) and `tests/sugoroku.smoke.cjs` (board, rolls pay and save, resume, a line spins the roulette).

## すごろくビンゴ: preview on practice chips only (10.22.19.00)

The game will be shown to everyone as a preview before its design is settled, so it must not change anyone's points. `real()` in casino.js is false while すごろくビンゴ is open. Its bets, payouts, balance and saving then use practice chips on the device, even when signed in; the other casino games are unchanged. `tests/casino.smoke.cjs` rolls while signed in and checks the wallet stays at 240pt.

## すごろくビンゴ, second design, and the casino's shared jackpots (10.22.20.00)

Rebuilt from the agreed design. Every amount is in `RULES` in `sugoroku-model.js`.

**The board** has 50 squares: START, normal, 6 event and 5 accident.
- **Normal:** a 24-slot wheel of ×3 / ×2 / ×1.5 / ×1.25 / ×0.75 / ×0.5 / ×0.25 / ×0.1 / ×0 and ball slots.
  - The die is the same for every bet. A bigger bet only gets a different wheel with more ball slots: 1, 2 or 3 of 24.
- **Event:** blackjack, dice poker, chinchiro or a sure ball.
  - A game is played once for the bet, with the existing CasinoModel rules and small tables on this screen.
  - A win pays bet × (1 + the game's multiple) and gives a ball. A push gives the bet back, and a loss gives half back.
  - A sure ball pays ×1.5.
  - The game's round is saved in `state.pending` after every move, so leaving does not re-deal it.
- **Accident:** lose 0–2× the bet, or go back to START. In the preview it takes at most the chips there are, so there is no debt.

**Laps and the card**
- A lap gives a ball and a prize that does not depend on the bet: min(20, 5 + ⌊√laps / 2⌋).
- A ball opens one closed number on a 7×7 card (48 numbers and FREE, 16 lines).
- A new line spins the bingo wheel (20 slots) on what was bet since the last line.
- Its two JP CHANCE slots lead to the jackpot wheel: 2 JACKPOT, 2 SJP CHANCE, 16 multiples. The SJP wheel has 2 SUPER JACKPOT slots. Every chance is one in ten, as asked.

**Simulation** (1M rolls per bet, event games played the plain way):
- Return about 95.5–96% for each bet.
- Bingo about every 20 / 17 / 14 rolls and a JACKPOT about every 2,100 / 1,700 / 1,350 rolls at 10 / 50 / 100.

**Shared jackpots** (`casino-jackpot.js`)
- Every point bet in the casino goes through `Poker.settle`. Its negative moves are added to `shared/casino_jackpot.bet`.
- Each device sums them and sends about once a minute; the total is read at most once a minute.
- JACKPOT = 1,000 + 3% and SUPER JACKPOT = 10,000 + 1% of the total since each was last won.
- Both are shown at the top of the casino tab and on the game.
- In the preview a jackpot only plays its effect; nothing is paid or reset.

**The screen**
- Calm by default: dark felt, ivory serif figures, one gold line.
- Darker and gold only for BINGO, the jackpot wheels and a jackpot.
- The wheels are round SVG wheels. The track is a strip that keeps the piece in the middle.

Tests:
- `tests/sugoroku-model.test.cjs`: shape, each square, lap, line base, jackpot chain, return under 100%.
- `tests/sugoroku.smoke.cjs`: card, track and jackpots; pay and save; resume; an event game kept and settled; a line spins BINGO.
- `tests/casino.smoke.cjs`: a 60pt blackjack bet adds 60 to the shared total.

## すごろくビンゴ: livelier, one screen, harder laps (10.22.21.00)

Feedback on the second design: the wheels clumped the same values together, the screen was too plain, the die needed a full animation, laps came too easily, and the game did not fit one screen.

- **Wheels.** `spread()` in the model lays every wheel out so the same slot is spread round it instead of side by side; the model test checks no normal slot sits next to its twin.
- **Colour.** Each slot is coloured by worth:
  - gold ×3, champagne ×2, emerald ×1.25–1.5, dark green ×0.5–0.75, charcoal ×0.1–0.25, wine ×0, ivory for a ball
  - each event game has its own colour
  - The rim has 24 lamps that run while the wheel turns and flash on the result.
  - The result pops in its slot's colour.
- **Board.**
  - Card numbers are round chips; opened ones are ivory and a finished line is gold.
  - Squares are tinted by kind (★ event, ! accident).
  - A brass piece hops along the strip.
  - The jackpot plates get a slow shine.
- **Die.** A 3D cube with pips tumbles about two turns, is tossed up and lands on its number.
- **Harder laps.**
  - The ring is now 80 squares (9 events, 7 accidents), about 23 rolls a lap.
  - The accident wheel adds "3マス戻る".
  - The normal wheels were re-tuned so each bet still returns about 96% (1M-roll simulation: 96.2 / 95.8 / 95.6%).
- **One screen.**
  - The card takes the height that is left (100dvh − 350px), the rules moved behind a "?" button, and the counts are one line.
  - The roll button sits inside 375×667, 375×740 and 390×844; the smoke test checks it.
  - The counts line is `.sg-status`, because style.css forces every class containing "info" into a column.

## すごろくビンゴ: START gives only a ball (10.22.22.00)

As asked, the lap prize is gone. Passing START now gives one ball and nothing else, and the "◯周目" count is no longer shown.

Without the lap prize, 10-chip rolls dropped to about 88%. The 10 and 50 normal wheels were re-tuned to make up for it. A 1M-roll simulation now gives 96.5 / 96.7 / 95.1% for 10 / 50 / 100.

## 「」の問題だけ in ordinary word books (10.22.23.00)

Reported: a meaning set to 「」の問題だけ (「consideration」 / 考慮、思いやり under consider) still came up as an ordinary card, with the headword "consider" on the front.

The setting and the 「」 cards were only used in 用語・年号モード. In an ordinary book every meaning became a headword card.

Now `startFlashcardSession` in an ordinary book handles a meaning with `blankOnly` like 用語・年号モード does:
- It gives the same 「」 cards (`TermQuestions.questions`, kind "blank").
- Each card carries `termCard` for the bold-headword display and the 意味を先に side, but no `termKey`, so its ○△× is recorded on that meaning as usual.
- A meaning without the setting, or without a 「」, stays an ordinary card.

Test: `tests/blank-only-flashcard.smoke.cjs`.

## すごろくビンゴ: balls drawn from 1–100 (10.22.24.00)

As asked, a ball no longer always lands on the card.

**The card and the draw**
- The card holds 48 different numbers from 1–100.
- A ball is drawn from 1–100 and rolls in on screen. If its number is on the card and still closed, it flies into that square.
- Otherwise (not on the card, or already open) it greys out and pays 1.5× the bet (`RULES.missPay`), with nothing else.

**Re-tuning**
- With the miss payout the return went to 115–122%. A normal wheel's ball slot now gives only the ball (it no longer pays the bet back too), and the normal wheels were lowered.
- 1M-roll simulation: 97.4 / 96.6 / 95.6% for 10 / 50 / 100.

**Cost of the change:** lines are much rarer, so the jackpot chances are rarer too.
- Bingo comes about every 210 / 170 / 140 rolls and a JACKPOT about every 22,000 / 14,000 / 16,000 rolls.
- `RULES.numbers`, `missPay` and the ball slots are the levers if this is too slow.

**Tests**
- The model tests draw exact numbers: hit, off the card, already open, the 1.5× on a missed event ball.
- The smoke test fixes the next crypto values to check a miss paying 75 on a 50 bet and a hit completing a line.

## English-over-Japanese meanings in ordinary word books (10.22.25.00)

Reported after 10.22.23.00: the card asking "as" for consider's "+ A + 「as」 B / AをBとみなす" did not come up.

In an ordinary book only meanings set to 「」の問題だけ got 「」 cards. A meaning written as an English line over a Japanese line still came up as a headword card ("consider" → the explanation). That is the format the guide says becomes its own card with no setting.

Now `startFlashcardSession` gives such a meaning its card in ordinary books too, exactly as 用語・年号モード does:
- It recognises a `TermQuestions` card that has a `reverse` side.
- 英単語を先に: "consider A as B" → AをBとみなす.
- 意味を先に: "consider A （＿＿） B / AをBとみなす" → as.

Other meanings, including a 「」 inside an ordinary explanation without the setting, stay ordinary cards. Every rating still goes to the meaning.

Test: `tests/blank-only-flashcard.smoke.cjs` now covers these cards and the 意味を先に side.

## 英単語を先に also asks the hidden word (10.22.26.00)

Asked: the hidden-word question (+ A + 「as」 B → as) should also come in 英単語を先に, as well as the plain English card.

When the direction is 英単語を先に, a card whose English line has only part of it in 「」 now comes as two cards:
- The English → the Japanese, as before.
- "consider A （＿＿） B / AをBとみなす" → "as / consider A as B". This is `hiddenTwin` in `startFlashcardSession`, using the card's `reverse` side as a question-first card.

This applies in 用語・年号モード and in ordinary books, and both cards are rated on the same meaning. A whole-line 「」 (「consideration」) or a bare English line still gives one card, and 意味を先に is unchanged.

Test: `tests/blank-only-flashcard.smoke.cjs`.

## すごろくビンゴ: one card for everyone, balls by player (10.22.27.00)

**The shared card.** The bingo card is shared by every signed-in player: `shared/sugoroku_card` = { cells, owners, people }.
- `owners[i]` is the id of whoever's ball opened cell i.
- `people[id]` is that player's name and a 40px icon shrunk from their avatar, kept only for ids still on the card.
- Each roll or event settles inside one Firestore transaction on the card, so two players never take the same cell.
- Other players' balls arrive through `onSnapshot` while the screen is open.
- A guest or a device off the cloud plays on a card of its own. The player's own progress (place, stake, counts) stays per player; an old save keeps its place and counts through `S.upgrade`.

**Balls.** Each ball shows its owner's icon, or their initial on a colour of their own, with the number on a small badge. The player's own balls have a gold ring.

**A line.**
- It pays on the completing player's own stake since their last line.
- n lines at once pay (n + 1)×, and a line made only of the player's own balls pays `soloBonus` (1.5)× more.
- The finished lines' numbers are then drawn afresh and their balls cleared (`reset` event).
- A full card no longer happens.

**Balance.** The bingo wheel was lowered a little for the bonuses. Simulation: about 100% playing alone (every line is your own) and 93–95% with five players.

**Jackpots.** Raised to 5,000 + 5% (JACKPOT) and 50,000 + 2% (SUPER JACKPOT) of the casino's bets since each was last won.

**Tests**
- `tests/sugoroku-model.test.cjs`: shared card, owners, reset, (n + 1)×, solo bonus, several players under 100%.
- `tests/sugoroku.smoke.cjs`: other players' balls by name, own ring, a solo line resets its row.
- `tests/casino.smoke.cjs`: a signed-in ball written to the shared card and seen by another player.

## すごろくビンゴ: one fixed bet (10.22.28.00)

Reported: the bet and the game were not tied together and would skew play.

They were. Money returned the same share at every bet, but the shared jackpots are fixed amounts, while ball slots grew only 1 → 2 → 3 for bets 10 → 50 → 100. Per chip spent, a 10 bet reached bingo and the jackpot chance about 7 times as often as a 100 bet.

As agreed, the bet is now one fixed amount for everybody, 100 (`RULES.costs = [100]`):
- The bet buttons became a "1回 100枚" label, and the 10 and 50 wheels are gone.
- The normal wheel was lowered one slot (×0.75 → ×0.5).
- Simulation: about 99% playing alone and 93% with five players.

With only 10 rolls in 1,000 practice chips, running out now turns the roll button into "練習チップを1,000枚に戻す" (practice chips only; `resetPractice` passed from casino.js).

Since a ball slot now pays ×0 too, the tests pick a ×0 slot that is not a ball.

## すごろくビンゴ: new bingo wheels and mini games (10.22.29.00)

The bingo rewards were rebuilt as specified.

**A line.** It pays the bingo prize (3× the bet = 300) and spins a 10-slot wheel:
- bet × 5 / × 10 / × 20
- the mini games: 10秒ぴったり, 連打, サイコロ, 暗算
- ハズレ (the prize alone), JACKPOT, and SUPER JACKPOT CHANCE

**SUPER JACKPOT CHANCE** is a 5-slot wheel: SUPER JACKPOT, JACKPOT ×2, 連打EX, and もう一回 (the bingo wheel again).

**Bonuses.** n lines at once ×(n + 1) and the solo ×1.5 apply to the prize, the multiples and the mini-game points, not to the jackpots.

**Mini games** (`RULES.games`, `gameScore`) are played over the board:
- 10秒ぴったり: the time hides after 3 s; 1,000 less 5 per 0.01 s off.
- 連打: taps in 10 s × 10 (EX × 50).
- サイコロ: the face × 100.
- 暗算: a middle-school sum (`S.sum`, whole answers, negatives and brackets) on an on-screen keypad in 15 s; 500 if right.
- Each waits in `state.bonus` and blocks rolling. Starting is saved first, so a game left half way scores 0 when reopened.

**Measured.** Fixed bet 100; 2M rolls alone and 400k with five players; mini games played fairly well:

| per roll | alone | 5 players |
|---|---|---|
| a ball | 1 in 5 | 1 in 5 |
| a ball that opens a cell | 1 in 25 | 1 in 25 |
| a bingo | 1 in 179 | 1 in 181 |
| a mini game | 1 in 423 | 1 in 424 |
| SUPER JACKPOT CHANCE | 1 in 1,726 | 1 in 1,674 |
| JACKPOT | 1 in 1,244 | 1 in 1,231 |
| SUPER JACKPOT | 1 in 8,000 | 1 in ~10,000 |
| return without jackpots | 90.8% | 87.6% |

**Before points are used.** The jackpots are now about 10× more frequent than before. Their seeds (5,000 / 50,000) would create points out of nothing at that rate, so they need revisiting before the game moves to real points. In the preview a jackpot is only shown.

## Insert a word between two cards (10.22.30.00)

Asked: in an editable word book, a small add button between word cards that adds a word right there.

Where words can be added (`VocabWordEntry.canAdd()`, the same check as the 「＋ 追加」 button), `renderVocabList` puts a small ＋ (a hairline with a 22px dot) after each word card.

It opens the add form with `openVocabWordEntry({ after: word })`:
- The title reads 単語を差し込む and a line says where the word goes.
- The number is that word's number + 1, with 差し込む already checked and the same unit filled in.
- After adding, the list re-renders in place instead of searching for the new word.
- 続けて追加する goes on inserting right after the word just added.

The existing `VocabOrder.place` moves the later numbers down. Numbers are display numbers, so every record stays with its word.

Test: `tests/vocab-insert.smoke.cjs`.

## 「」 cards: the back reads as a sentence (10.22.31.00)

Reported with a screenshot: in a 用語・年号モード history book, the 「大連」 card of 蘇我馬子 showed "大連" on the front and on the back "大臣の官職につきの官職であった物部守屋を滅ぼした人物".

The back was the line with the asked term cut out. That breaks any sentence whose 「」 sits mid-sentence.

The back now shows the headword and the whole line, with the asked term kept in its place in 「」 and any other terms plain: "蘇我馬子 / 大臣の官職につき「大連」の官職であった物部守屋を滅ぼした人物". The front is unchanged.

Test: `tests/term-questions.test.cjs`.

## 「」 cards in a Japanese line: the question first (10.22.32.00)

The user's answer to 10.22.31.00: "逆！！". Showing "大連" alone on the front asked nothing; the card must be the other way round.

A 「」 in a Japanese line (history terms and so on) now gives its card as the question it always was in battles: the headword, the year and the line with that term blanked on the front ("蘇我馬子　大臣の官職につき（＿＿）の官職であった…"), the term behind. It shows the question first in either direction, like a year card. English phrase lines (English over Japanese) keep their own two-sided cards.

Tests: `tests/term-questions.test.cjs`, `tests/term-mode.smoke.cjs`.

## すごろくビンゴ: balance, sharing, records and safety (10.22.33.00)

Asked for: everything from the improvement list except the "today's total" display, with the balance and the system kept from breaking.

**Balance.** With the jackpots counted, a roll paid back about 104–108% of its bet. Seeds of 5,000 and 50,000 plus 5% and 2% of every bet came to about 17% on their own. Two changes bring it under 100%:

- The shares are now 1% (JACKPOT) and 0.5% (SUPER JACKPOT). The seeds stay.
- One ×1.25 slot of the normal wheel became ×0.25. The wheel still has every multiple from ×3 to ×0.

Simulated with the pot fed only by すごろくビンゴ's bets (scratchpad sim5.cjs, 1–4 million rolls):

| Players | Without jackpots | Jackpots | Total |
| ---: | ---: | ---: | ---: |
| 1 | 87.6% | 10.6% | about 98% |
| 5 | 84.5% | 10.9% | about 95.4% |
| 30 | 84.4% | 11.6% | about 96% |

A JACKPOT comes about once in 1,250–1,300 rolls (typically about 6,000pt). A SUPER JACKPOT comes about once in 8,000–10,000 rolls (typically about 55,000pt). Bets in the other casino games add to the pots on top of this.

**A line is shared.** The bingo prize is split by the balls on the finished lines. Other players' parts wait in `owed` on the shared card and are collected (`SugorokuModel.collect`) the next time they roll, once. The wheel and its mini game stay with the finisher. The total paid is unchanged.

**Tapping.** Taps count up to 120 per game, and only trusted (real) presses count. A tapping tool or a script gains nothing past what a finger can do.

**Jackpot payment.** A jackpot waits in `state.jpWait` until it is paid:

- With points, `CasinoJackpot.win(kind, who)` takes the pot and resets it in one transaction, with this device's unsent bets counted. Two winners at the same moment each get what was there in turn.
- If the network fails, the jackpot stays waiting and is paid the next time the game opens.
- In the preview it is only shown, as before.

**Debt.** With points, an accident that takes more than the wallet holds turns the rest into a debt to the casino (`PointLoans.owe`). This is a loan already spent (it is never added to the wallet) with one 請求 for everything owed. On the casino's page the 請求 can only be paid: there is no decline, lend or 請求 button. On practice chips the take stops at 0, as before.

**Failed writes.** Whether a session uses the shared card is decided when the game opens:

- If a write to the shared card fails, nothing is charged or saved, and the player is asked to roll again. The game no longer quietly falls back to a card of its own.
- If an event game's ending fails to save, the game stays on screen, so つづける can be pressed again.
- Off the cloud, the status line says the card is the player's own.

**Untrusted data.** Everything read back from the shared card is checked:

- Numbers must be 1–100, once each, with 0 in the middle; "*" may appear only in the middle.
- Ids must be a sane length.
- Amounts owed must be whole numbers.
- Names are cut to 24 characters.
- An icon must be a small inline image (before this, an icon string went into a CSS `url()` as it was).
- The log keeps only well-formed entries.

The jackpot totals are read as whole numbers in range. A rules draft and what real protection needs are in docs/casino-firestore-rules.md.

**Reach.** The status line shows the numbers the reach lines wait on. The card glows warmer with more reaches. A ball for a reach number glows and takes its time, and a new reach is called out.

**Records.** The 記録 sheet shows:

- the player's own numbers: rolls, bet, returned, net, balls, lines, best single payout, shares received and jackpots;
- the latest 30 lines and jackpots of everybody, written into the shared card's log with each line.

Another player's line arriving by snapshot is called out on the screen.

**早送り.** A remembered toggle. The die, the steps and the normal, event and accident wheels take a quarter of the time. A reach ball, a line, its wheels and a jackpot keep their full time.

Tests:

- `tests/sugoroku-model.test.cjs`: sharing, collecting, the tap cap, card checks, counters and jackpot waiting.
- `tests/sugoroku-shared.smoke.cjs`: shared card, failed write, collection, log, records, 早送り, script taps and the jackpot win transaction.
- `tests/point-loans.smoke.cjs`: debt to the casino.
- `tests/sugoroku.smoke.cjs` and `tests/casino.smoke.cjs`: updated.

## すごろくビンゴ: おまかせ, old shares, the casino tab notice (10.22.34.00)

These are the follow-ups that can be done without a server.

- **おまかせ.** In a ★ event game, おまかせ plays the round with a plain strategy and presses つづける by itself:
  - blackjack: draw below 17;
  - dice poker: keep what the dealer would (`CasinoModel.dealerKeeps`), at most three throws;
  - chinchiro: throw until done.

  In 早送り it starts on its own. While it plays, the other buttons are off.
- **Old shares go.** A part of someone else's line is stamped when it grows (`owedAt`). A part not collected within 30 days is dropped, and the card keeps at most the 200 newest parts (`SugorokuModel.tidyOwed`, run with every change), so the shared card cannot grow without end. A part on an older card without a stamp starts counting from its first change.
- **Casino tab.** The すごろくビンゴ tile shows 「分け前 N 届いています」 when a part waits for this player. The shared card is read at most every five minutes for this, and the notice is cleared once the part is collected.
- **A crowded card.** A failed write to the shared card is tried once more after a short pause before the player is asked to roll again.
- **Jackpot shares.** Only points bet against the house feed the jackpots. Poker and one-to-one duels between players have no house share to pay for them, so they no longer add to the pots (before, they created points).
- **Mini games.** The 10秒ぴったり button and the 暗算 keypad only take real presses, as the tapping game already did. This stops a script on the page. A player can still play the result in another way, which only a server can prevent.

Tests:

- `tests/sugoroku-model.test.cjs`: stamping, expiry and the cap.
- `tests/sugoroku.smoke.cjs`: おまかせ through a blackjack round, and a script press ignored by the timer.
- `tests/sugoroku-shared.smoke.cjs`: `owedAt` written, and the casino tab notice for the other player.
- `tests/casino.smoke.cjs`: a poker hand does not feed the jackpots.

## すごろくビンゴ: from preview to points (10.22.35.00)

Asked for: the full version, with a check that the balance and the rest hold up.

- **On points.** Signed in and online, すごろくビンゴ now stakes points like the other house games (casino.js `PREVIEW` is empty). A guest, or a device off the cloud, still plays on practice chips and a card of its own, where a jackpot is only shown.
- **A fresh shared card.** The live card is `shared/sugoroku_live`. The preview's `shared/sugoroku_card`, with its practice-chip shares, is left behind, so no practice-chip share is ever paid as points. Saves are separate too: `aiglish_sugoroku_<id>` for points and `…_practice` for chips, so everybody starts the points game fresh.
- **Fewer cloud writes.** A roll used to move the wallet two or three times: the bet, the payout and a collected share. Each move is a wallet transaction with two writes. Now a roll, an event game's end or a mini game is one move: what came back less the bet (`round().net`). The bet is still counted for the jackpots (`Poker.settle(key, delta, feed)`), and a roll that breaks even writes nothing to the wallet.

  The game's own cloud copy is written at once only when an event game, a mini game or a jackpot starts or ends, so none can be played twice from two devices. Otherwise it is written at most every 30 seconds and when the page is hidden.

  A plain roll is now about 2 writes (it was about 5–7).
- **Debt.** An accident that takes more than the wallet holds stops the wallet at 0. The rest goes to `PointLoans.owe` as a 請求 from the casino.
- **Balance.** Unchanged from 10.22.33.00: about 98% back over time for one player and about 95–96% for several, jackpots included.

  For scale, a word earns 2pt a day, so one roll (100pt) is worth about 50 words. A JACKPOT is typically about 6,000pt and a SUPER JACKPOT about 55,000pt.
- **Still open.** Results are worked out on the player's device, as in the casino's other games. The Firestore rules in docs/casino-firestore-rules.md are not applied yet. Both are needed to stop a determined cheat.

Tests:

- `tests/casino.smoke.cjs`: a roll on points is one wallet move, keyed `casino:sugoroku:…:net`, and its bet feeds the jackpots.
- `tests/sugoroku-shared.smoke.cjs`: now on points. It checks the wallet after a collected share, an accident past the wallet becoming a casino debt, and the cloud copy.

## Jackpots sized to what is bet, and won more often (10.22.36.00)

The user found the jackpots too large for what the casino takes in. A word earns 2pt and a roll costs 100pt, but the SUPER JACKPOT stood at 50,000 before anything was bet: about 90% of a typical SUPER JACKPOT was seed. The user also allowed the jackpots to come more often.

- **Pots are mostly real bets.**
  - JACKPOT = 1,000 + 3% of what was bet since it was last won, up to 10,000.
  - SUPER JACKPOT = 5,000 + 2%, up to 100,000.
  - What the JACKPOT would hold past its cap goes to the SUPER JACKPOT. It is kept in `spill` once the JACKPOT is won, until the SUPER JACKPOT is won.
  - `CasinoJackpot.win` keeps all of this in its one transaction.
- **More often.** The bingo wheel's ハズレ became a second JACKPOT slot. The SUPER JACKPOT CHANCE wheel now has the SUPER JACKPOT twice and the JACKPOT once.
- **Balance kept.** The normal wheel's second ×1.25 slot came back (it had been made ×0.25 in 10.22.33.00).

Simulated with the pot fed only by すごろくビンゴ (sim6.cjs, 1.5 million rolls, cap and spill modelled):

| | 1 player | 5 players |
| --- | ---: | ---: |
| Without jackpots | 91% | 87.8% |
| Jackpots | 7.4% | 7.4% |
| Total | about 98.4% | about 95.2% |
| JACKPOT | once in about 800 rolls, typically about 3,350pt | same |
| SUPER JACKPOT | once in about 4,200–4,500 rolls, typically about 14,000pt | same |

Tests:

- `tests/sugoroku-model.test.cjs`: the wheels.
- `tests/sugoroku-shared.smoke.cjs`: the cap, the spill carried into the SUPER JACKPOT, and every pot starting again.
- `tests/casino.smoke.cjs`, `tests/sugoroku.smoke.cjs`: the new amounts.

## すごろくビンゴ: more for the balls on a line, and rolls without waiting (10.22.37.00)

The user asked for a bigger share of a line for the players whose balls filled it. They also found rolling and the other moves slow.

**Sharing.**

- The bingo prize was already split by the balls on the finished lines.
- Now 30% of what the bingo wheel's ×5 / ×10 / ×20 pays is split the same way (`RULES.wheelShare`). The finisher keeps the rest, the mini game and any jackpot.
- The wheel and the message show what went to everybody else (「（みんなに N）」).
- A waiting part is taken as soon as it is seen: on opening the game, or when the shared card changes while it is open. Before, it waited for the player's next ball.
- The total paid out is unchanged, so the balance is too.

**Speed.** Every roll used to wait for a transaction on the shared card (a read and a write over the network) before the die moved.

- The die now shakes from the moment of the press.
- A roll is first worked out on the card as last seen, recording each raw draw. Only a roll that draws a ball, or that finds a part waiting for the player, goes to the cloud. There the same draws are played again on the newest card, so the die and the wheels come out the same (`recorder`/`replay`).
- About four rolls in five draw no ball, so they no longer wait for the network at all. The end of an event game works the same way: a loss or a push needs no round trip.
- With the one-write wallet move from 10.22.35.00, an everyday roll costs about one wallet transaction and nothing else.

Tests:

- `tests/sugoroku-model.test.cjs`: the wheel's share.
- `tests/sugoroku-shared.smoke.cjs`:
  - a part taken on opening;
  - a ball roll refused when the cloud fails;
  - a roll without a ball going through even then;
  - the shares of a line.

## すごろくビンゴ: quick games on normal squares, more for the roller (10.22.38.00)

The user found that the player who rolls gains too rarely, and asked for mini games on normal squares too, to keep it from getting dull.

A simulation (sim7.cjs, 5 players) showed the problem before this change. 34% of rolls came out ahead, but only 25% of players were ahead after 30 rolls and 14% after 100. Most of what pays came in rare big wins, and the shared lines had moved part of the finisher's prize to the other balls.

- **Two quick games on the normal wheel.** These are a STOP slot and an H&L slot among the 24, so about one roll in fifteen. Both are paid in multiples of the bet.
  - ストップ: stop a light running along a bar. The gold middle (±5%) pays ×2.5, the silver (±20%) ×1, outside 0. The position comes from the clock, not the screen, and only a real press counts.
  - ハイ＆ロー: is the next card (A–K) higher or lower? A right guess pays ×1.5, the same card ×1, a wrong one 0.
  - Skill pays: a player who stops in the gold half the time gets more back than one who plays at random.
  - In 早送り they are not played and pay ×0.5. Playing is always worth more on average.
- **The finisher keeps half the bingo prize.** `prizeShare` is 0.5, so half is shared by the balls on the line, the finisher's own included. Before, all of it was shared. The bingo wheel's ×5 / ×10 / ×20 share stays at 30%.
- **The normal wheel.** It now has ×3, ×2, ×1.5, ×1.25 ×2, ×0.75 ×2, ×0.5 ×3, ×0.25 ×5, ×0.1 ×2, ×0 ×2, three ball slots and the two games.
- **soloBonus 1.5 → 1.25.** With the finisher's bigger part, a player alone would otherwise get more than 100% back.

Simulated with the jackpots (sim6.cjs; the quick games are played by an average player who stops in the gold a quarter of the time, and ハイ＆ロー is guessed the sensible way):

| | Before | Now |
| --- | ---: | ---: |
| Return, 1 player | about 98.4% | about 100% |
| Return, 5 players | about 95.2% | about 98.5% |
| Players ahead after 30 rolls | 25% | 30% |
| Players ahead after 100 rolls | 14% | 22% |

Tests:

- `tests/sugoroku-model.test.cjs`: the games on the wheel and their pay, and the prize share.
- `tests/sugoroku.smoke.cjs`: ストップ and ハイ＆ロー played and paid, and 早送り paying ×0.5 without playing.
- `tests/sugoroku-shared.smoke.cjs`: the new shares.

## すごろくビンゴ: opens at once, more games on normal squares, wider swings (10.22.39.00)

The user found three things: opening the game took long, rolling felt like a chore, and the normal wheel leaned so far to the minus side that a roll rarely felt worth it. They asked for more mini games (チンチロ, ブラックジャック and ダイスポーカー among them), and for bigger wins up to ×10 in exchange for bigger losses.

**Opening.** The screen waited for three things before it showed anything:

- the game's cloud copy;
- the shared card;
- the player's icon, loaded and shrunk on every opening (an image that never answered held it up for good).

Now the screen comes up at once from what this device kept: the game, the card as last seen and the icon. The icon is now made once and kept for the picture it came from, and shrinking gives up after 3 seconds. The cloud copies come in behind it:

- The card arrives through its listener, or one read where there is no listener.
- A game played further on another device takes over when nothing is going on.
- Only what this device has never seen is waited for.

**A lost-save bug.** A save whose 戻った合計 (`won`) had gone below 0 failed `SugorokuModel.valid` and was thrown away as if broken. An accident could already do this, and the new minus slots make it common. `won` may now be any finite number.

**The normal wheel** has 40 slots:

| Slots | What they do |
| --- | --- |
| ×10, ×5, ×2, ×1.5, ×1.25 | win |
| ×0.75, ×0.5 ×3, ×0.25 ×3 | part of the bet back |
| ×0 ×15 | nothing back |
| −×0.5 ×2, −×1 ×2 | take that much more than the bet |
| 4 ball slots | a ball |
| ストップ, ハイ＆ロー | the quick games |
| ブラックジャック, ダイスポーカー, チンチロ | played as on an event square (a win pays and gives a ball, a loss gives back half; おまかせ works) |

A ×5 or ×10 lights the room like a jackpot wheel.

Simulated with the jackpots (sim6/sim7.cjs):

| | Before | Now |
| --- | ---: | ---: |
| Return, 1 player | about 100% | about 100% |
| Return, 5 players | about 98.5% | about 98.3% |
| Rolls that come out ahead | 37% | 29% (bigger swings) |
| Players ahead after 30 rolls | 30% | 35% |
| Players ahead after 100 rolls | 22% | 30% |
| Players ahead after 300 rolls | 11% | 20% |

Tests:

- `tests/sugoroku-model.test.cjs`: the wheel, the minus slots, event games from a normal square, and a save with negative returns.
- `tests/sugoroku-shared.smoke.cjs`: opening while every cloud read takes 4 seconds comes up within 2 seconds.
- `tests/sugoroku.smoke.cjs`: plays the normal squares' games when a random roll lands on one.

## Lending: opens at once, interest, a simpler form (10.22.40.00)

The user found the profile and the lending screens slow to open, asked for interest on loans between users, and found the lending screen hard to use.

**Why it was slow.**

- A profile waited for the person's cloud document, and for this player also for a ranking sync, before showing anything.
- The lending list first collected anything sent to this player: one transaction per changed pair. Then it read the list again and each pair's record one after another.
- A person's screen claimed incoming points (a transaction) and then read the record before drawing.

**Now:**

- **Profiles.** A profile comes up at once from the user list's copy, with "…" for what is not known yet. The latest copy and the ranking sync are fetched together and fill it in, if it is still open.
- **The lending list.** It comes up at once from the list kept on this device and the records seen before. The list and every pair's record are read side by side. Collecting runs afterwards, reusing the list just read.
- **A person's screen.** It comes up from the record as last seen, marked 「最新の記録を確かめています…」. It is drawn again with the cloud's copy, and claims only when something is waiting. Every send, request, answer and claim keeps the record it wrote, so the redraw after an action is immediate.
- **Measured.** A test makes every cloud read take 3 seconds. The list, a person and a profile all still come up within 1.5 seconds.

**Interest.**

- A loan can carry one-time interest of 0, 5, 10, 20 or 30% (`PointLoansModel.RATES`). The loan entry keeps `rate`, and `due`: the amount plus its interest, rounded to whole points.
- What is owed counts `due` for a loan, so repayment and 請求 limits include the interest. Older entries without `due` count their amount.
- A borrow request is answered with 「条件を決めて貸す」: the form opens with the amount filled in, so the lender can choose the interest. It shows 「返してもらう額 110pt（利子 10pt）」 before lending.

**The form.**

- One form, with tabs for 貸す / 返す / 借りる / 請求. 返す needs a debt and 請求 needs a loan; the casino only offers 返す.
- The amount field shows its unit, with quick amounts including 全部.
- The interest chips appear for a loan.
- A line under the form says what will happen: what comes back, what is left, or who decides the interest.
- One large button names the action.

Tests:

- `tests/point-loans-model.test.cjs`: interest, rounding, the allowed rates, and older entries.
- `tests/point-loans.smoke.cjs`: the tabs, a loan at 10% against a request and its full repayment, and opening with a slow cloud.

## Study time pays 5pt a minute; bigger bingos (10.22.41.00)

The user found 1pt a minute of study too little, and the bingo payouts too small.

**Study time.** Measured study time now pays 5pt a minute for days from 2026-11-02 (Japan time) on (`StudyPointPolicy.timePoints`).

- Days before keep paying 1pt a minute. A day's time points are a level that is only ever raised, and it is worked out again whenever its records merge on another device. Multiplying every day would have paid all past study time again, five times over.
- `timeRate(day)` decides by the day the time belongs to, everywhere a time amount is worked out: the day's own collection, merging, and the cloud claim.

**Bingo.**

| | Before | Now |
| --- | ---: | ---: |
| Bingo prize | 3× the bet (300) | 10× (1,000) |
| Bingo wheel multiples | ×5 / ×10 / ×20 | ×10 / ×20 / ×50 |
| Bingo wheel mini games | their points | 3× their points (`bingoGameBoost`) |

The shares to the other balls on the line are unchanged in proportion: half the prize, and 30% of the wheel's multiples.

To pay for it, everyday play gives back a little less:

- A ball off the card gives the bet back (`missPay` 1.5 → 1).
- The normal wheel's ×2 slot became ×0.
- A line of only one's own balls pays ×1.1 (was ×1.25). The bigger prizes would otherwise give a lone player more than 100%.

Simulated with the jackpots (sim6/sim7.cjs):

| | Result |
| --- | ---: |
| Return, 1 player | about 98.8% |
| Return, 5 players | about 97.3% |
| Players ahead after 30 rolls | 32% |
| Players ahead after 100 rolls | 30% |
| Players ahead after 300 rolls | 23% |

Tests:

- `tests/study-point-policy.test.cjs`: the rate by day.
- `tests/sugoroku-model.test.cjs`: the new payouts, and the plain-play return test now collecting shares and playing the quick games.
- `tests/sugoroku.smoke.cjs`, `tests/sugoroku-shared.smoke.cjs`: updated amounts.

## すごろくビンゴ: more back from everyday squares, bigger jackpots (10.22.42.00)

The user sent their record after the change above: 154 rolls, 15,150pt bet, 9,261pt back (61%), no line and no share yet. They asked for more back from everyday play and bigger jackpots.

That result is within what the game allows. Most of what pays comes with lines and jackpots, and a run of 154 rolls has, on average, less than one line. But it showed how little the everyday squares gave back on their own.

- **Normal wheel.** One ×0 became ×1, so the bet comes back.
- **Bingo wheel.** Its mini games score 2× their points (was 3×).
- **Jackpots.** The pots start higher and grow from a smaller share:
  - JACKPOT = 3,000 + 1.5% of the bets since it was won, up to 20,000. It was 1,000 + 3%, up to 10,000.
  - SUPER JACKPOT = 12,000 + 1%, up to 150,000. It was 5,000 + 2%, up to 100,000.

Simulated with the jackpots (sim6/sim7.cjs):

| | Result |
| --- | ---: |
| Return, 5 players | about 99.5–100% |
| Return, 1 player | about 101% |
| Typical JACKPOT | about 4,100pt (once in about 770 rolls) |
| Typical SUPER JACKPOT | about 16,000pt (once in about 4,000 rolls) |
| Players ahead after 30 rolls | 33% |
| Players ahead after 100 rolls | 29% |
| Players ahead after 300 rolls | 23% |

The game now pays back about what it takes over time. Raising it further would let points grow without study.

Tests: the wheel and mini-game boost in `tests/sugoroku-model.test.cjs`; the new pots, cap and spill in `tests/sugoroku-shared.smoke.cjs`, `tests/sugoroku.smoke.cjs` and `tests/casino.smoke.cjs`.

## A person opens as a talk; points from the 運営 (10.22.43.00)

The user asked for a LINE-like talk screen when opening a user, and for a way for the 運営 to send points.

**Talk.** Opening another player now opens a talk with them (`PointLoans.person`). This applies from the user list, a study group, or the profile's 「トーク」. It has:

- **A header:** back to the list, their icon and name, 「プロフィール」 (the old profile dialog, now `People.open(id, { profile: true })`), and close.
- **A standing bar:** where the two players stand.
- **The talk:** messages and every loan, repayment, request and gift, oldest first, with a line for each day. Messages are bubbles (mine green on the right). Points and requests are cards, and a request waiting for my answer carries its buttons (払う / 断る / 条件を決めて貸す).
- **The line to talk,** with a ＋ that opens the points form from 10.22.40.00 over it.

The talk follows the record live while it is open (`fbOnSnapshot`, or one read where there is none). This player, a guest, or a profile asked for opens the profile as before. The list of talks shows each one's last line.

**Messages** are entries in the pair's record (`PointLoansModel.say`, kind `message`, up to 500 characters). A record holds up to 400 entries. When it is full, the oldest messages go first (at most 150 are kept), then finished requests. A long talk never pushes a debt out of the record, which would have erased it.

**Points from the 運営.**

- 管理者ツール → a player → ポイントを送る (1–100,000pt, with an optional note).
- This writes a gift (`PointLoansModel.gift`, kind `gift`, owed by nobody) into the record between `ADMIN` (「運営」) and the player, and a line in the player's list of talks (`PointLoans.grant`).
- The player's device collects it into the wallet once, as with any points sent, and says 「運営から 500pt 届きました」.
- The talk with 運営 shows the gift with its note. It has no line to type in and no points form.

Tests:

- `tests/point-loans-model.test.cjs`: messages, gifts, trimming that keeps debts.
- `tests/point-loans.smoke.cjs`:
  - the talk, bubbles and cards in order;
  - the ＋ form;
  - a message seen by the other side and in the list;
  - a gift collected once.
- `tests/admin-players.smoke.cjs`: sending points from the admin tool.

## Fewer cloud writes from すごろくビンゴ; talks and groups open from what was seen (10.22.44.00)

The user found talks and groups very slow to load, and could not create a casino table for friends.

**The likely cause: the cloud's daily limits.**

- On points, every すごろくビンゴ roll was a wallet transaction: two writes (the wallet and the profile's point total). With 早送り a player rolls about 40 times a minute, so an hour of play came to several thousand writes. The free plan allows 20,000 writes a day for the whole app.
- When a limit is hit, every write and read fails with `resource-exhausted`. `FirestoreReadGuard` then pauses all cloud use for five minutes.
- During the pause, loading stalls or fails and new tables cannot be made. The casino says 「クラウドの利用上限に達しています」.

**Fix.**

- すごろくビンゴ's wallet moves are added up on the device and written as one move at most every 20 seconds, and also when the page is hidden, the game closes or the app starts. They are kept in `aiglish_casino_batch_<id>`.
- Each batch keeps its key until the wallet has it (`Poker.settle` now resolves `true`/`false`), so a refused write is retried later and never paid twice.
- The balance shown includes what is waiting.
- A long session now writes about 3 times a minute instead of about 80.

**Opening faster.**

- A group shows its last copy seen on this device (`aiglish_group_seen_…`) while the cloud's copy comes in, marked 「最新の内容を確かめています…」.
- The last 30 talk records are kept on the device too (`aiglish_loans_record_…`), so a talk opened after a restart shows at once.

**Casino tables.**

- A table number can be used again when its casino table was left behind for six hours, for example by players who shut the app without closing it. Before, an abandoned table kept its number for good.
- Poker tables (which have no `kind`) are never reused this way.

Tests:

- `tests/casino.smoke.cjs`: a roll's move waits and is written on closing, as one batch.
- `tests/sugoroku-shared.smoke.cjs`: a batch refused by the cloud stays and is written once later.
- Groups, talks and casino tables: `tests/study-groups-sessions.smoke.cjs`, `tests/point-loans.smoke.cjs`, `tests/casino-group.smoke.cjs`.

## Fix: the list of talks stopped with an error (10.22.45.00)

The user reported 「undefined is not an object (evaluating 'last[key]') (point-loans.js:312)」 in 10.22.43.00.

**Cause.** The list's rows marked a talk 「新着」 by comparing its time with `last`, the times this player last looked. In 10.22.43.00 a variable for each row's last line was also named `last`, inside the loop. It hid the outer one, so `last[key]` read the row's last line instead. The first drawing of the list uses the copy kept on the device. Any pair whose record this device had not read yet (as after a restart) had no last line, and `last[key]` threw.

**Fix.** The row's line has its own name, `line`.

**Check.** `tests/point-loans.smoke.cjs` now opens the list with a kept pair whose record was never read. It fails on 10.22.43.00 and passes now.

Points sent from the 運営 were not affected: they are collected when the app starts, apart from drawing the list.

## Fix: points sent to a player were not collected (10.22.46.00)

The user reported that points sent from the 運営 did not arrive.

**Cause.** Points sent to a player (loans, repayments and gifts from the 運営) were collected once, 1.5 seconds after the app loaded. If the player was still signing in at that moment, the collection saw a guest, did nothing, and never ran again.

- A loan or a repayment still arrived when its talk was opened.
- A gift from the 運営 stayed waiting until the player opened the 運営 talk, which nothing prompts them to do.

**Fix.** Collection now runs:

- as soon as the player is signed in after start (checked every 5 seconds for up to 10 minutes);
- every 10 minutes;
- when the app comes back to the front (at most every 2 minutes).

Each run is one read of the player's list, plus a claim only for pairs that changed. Gifts already sent arrive the next time the player opens the app (10.22.46.00 or later).

**Check.** `tests/point-loans.smoke.cjs` has a player sign in 3 seconds after the app loaded, with a gift already waiting. The gift reaches the wallet on its own. On 10.22.45.00 the wallet stays at 0.

## Casino tables with friends answer at once (10.22.47.00)

The user found the 一緒に (and タイマン) tables laggy.

**Cause.** Every button at a friends' table writes the table in a transaction: one round trip to read it and one to commit. A transaction gets no early local copy the way a plain write does, so the screen then waited for the listener to bring the table back, a third trip. On a phone that is one to two seconds after each press.

**Fix.**

- Every table write counts up a `rev`.
- When a transaction commits, the table is drawn at once from what was written (`showWritten`), unless the listener has already shown a later `rev`.
- The listeners pass over a copy older than the one shown, so a late echo cannot roll the table back.
- Tables written before this have no `rev` and count as 0.

**Check.** `tests/casino-group.smoke.cjs` makes the listener 3 seconds late. A confirmed roulette bet still shows within 1.5 seconds. On 10.22.46.00 it does not.

## The 運営 can add and take back points, and see whether each has arrived (10.22.48.00)

The user said points from the 運営 still had not arrived, and asked to be able to change a player's points.

**Changing points.** 管理者ツール → a player → 「ポイントを操作」.

- 増やす sends a gift. 減らす sends a charge (`PointLoansModel.gift` with kind `charge`).
- Both go into the record between 運営 and the player (`PointLoans.grant`).
- The player's own device applies them when it collects: a gift adds, a charge takes away, never below 0. The player is told (「運営から 100pt 引かれました」) and the 運営 talk keeps the line.
- A wallet is still only ever written by its owner's device. If the administrator wrote it directly, the player's device could later write its own copy over the change.

**Seeing whether it arrived.** The same section shows:

- the player's points as their device last saved them;
- every gift and charge from the 運営, each marked 反映済み (the player's device has taken it in) or まだ (`PointLoans.adminLedger`).

A gift still marked まだ means the player's device has not collected since it was sent. Collection runs on 10.22.46.00 and later, when the player is signed in. A phone that keeps the app open for days without reloading can still be running an older version.

Tests:

- `tests/point-loans-model.test.cjs`: a charge.
- `tests/point-loans.smoke.cjs`: a charge taken once; the administrator's view showing both as taken, with the balance.
- `tests/admin-players.smoke.cjs`: 増やす and 減らす, with the list and its まだ.

## The 運営's send history (10.22.49.00)

管理者ツール now has 「運営からの送信履歴」: everything the 運営 has given or taken back, for every player, newest first. Each line shows:

- the player, the amount (+ or −) and the note;
- the time;
- whether the player's device has taken it in (反映済み / まだ).

The totals given and taken are shown above. It is one query over the 運営's records (`pointLoans` where `people` contains `ADMIN`, at most 100 records; `PointLoans.adminHistory`).

Test: `tests/admin-players.smoke.cjs` opens the history after a gift and a charge.

## Deleting a player: no step blocks the rest, and newer data is cleaned up (10.22.50.00)

The user found that deleting a player did not seem to work.

**Likely cause.** The deletion looked for the player's group chat lines with one query across every group's messages: a collection-group query filtered on `ownerId`. Such a query needs a collection-group index, which has to be created in the Firebase console, and this project has none. Without it the query fails every time. The deletion stopped there as 「完全削除が未完了」, and running it again failed at the same place.

**Fix.**

- The player's chat lines are found group by group, inside the groups that already list the player (`retainedMemberIds`). A query on one group's messages needs no extra index.
- Every clean-up runs as its own step. One that fails no longer stops the others: the deletion goes on, names the failed steps, and leaves the account `pending`. Running it again repeats only what is safe to repeat.

**Newer data now cleaned up too.**

- Talks and lending: the player's list of talks (`pointLoanInbox/<id>`) is deleted.
- In each pair kept for the other side, the player's messages are removed, their notes cleared and their name set to 削除済み. The money history stays for the other player.
- すごろくビンゴ's shared card: the player's balls, part and name, and their lines in its log, are removed.
- The casino's jackpot winners: the player's name is shown as 削除済み.

Test: `tests/admin-players.smoke.cjs` now has data in all of these, and checks each after a deletion that was interrupted once and then run again.

## すごろくビンゴ: the die lands at once when a ball comes out, a missed ball pays 2×, more games on normal squares (10.22.51.00)

The user found that the die kept shaking for a long time whenever a ball came out. They also asked for a missed ball to pay 200, and for more mini games on the normal wheel.

**The die.** A roll that touches the shared card waits for the cloud's answer, and the whole show used to wait with it. Now the roll is worked out on the device first. The die, the walk and the wheel play right away, up to the ball. The ball and what follows play once the cloud has answered. If the cloud fails, nothing is charged and the piece goes back.

**Payouts.**

- A ball that misses the card (or lands on a taken number) pays 2× the bet: 200.
- Event squares: a loss gives back a quarter of the bet, and 確定 gives the bet back with a ball.
- Quick games: ストップ pays 2× (perfect) or 0.75× (good); ハイ＆ロー pays 1.25× on a win.

**More games on the normal wheel.** ストップ and ハイ＆ロー now have two slots each, and ブラックジャック, ダイス and チンチロ also have two each: 10 game slots in all, up from 5. A game started on a normal square is a plain bet: a win pays the bet back plus the win, with no ball, and a loss pays nothing.

**Balance.** The normal wheel is now ×10, ×5, ×1.5, ×1, ×0.25, ×0, −0.5 and −1. In simulation, the return is about 99–101% with the jackpots counted. A bingo comes once in about 225 rolls.

Tests: `tests/sugoroku-model.test.cjs` and `tests/sugoroku.smoke.cjs` check the new payouts, the plain games and the wheel.

## すごろくビンゴ: つづける tapped many times pays a won game once (10.22.52.00)

The user found that after winning a game in すごろくビンゴ (チンチロ and the others), tapping つづける over and over on a slow connection paid the win again and again.

**Cause.** つづける settles the game and then waits for the shared card to be written. While it waited, the game was still marked as waiting to be settled. Each extra tap settled it again from the same state and paid again.

**Fix.** Only one settle runs at a time. The button turns off while it runs, and taps during the wait are ignored. Once the game is settled it is no longer waiting, so a late tap has nothing to pay. If the cloud cannot be reached, the button comes back so the player can try again.

Test: `tests/sugoroku.smoke.cjs` taps つづける six times in a row and checks the chips went up by exactly what the saved record shows. Without the fix it fails.

## すごろくビンゴ: other players' balls no longer go missing during a roll (10.22.53.00)

The user found that balls on the bingo card sometimes did not show, and then appeared later.

**Cause.** The screen listens to the shared card. A change that arrived while a roll or a game was being shown was skipped, so the card would not change under the show. That change was then gone for good. Firestore only sends a card again when it changes, so another player's ball stayed hidden until somebody's next ball. While a player kept rolling, most changes arrived during a show, so this happened often.

The repeated つづける bug fixed in 10.22.52.00 was not the cause. A second settle of the same game drew the same number. It found the player's own ball already there and counted as a miss, so no extra balls were placed.

**Fix.** A change that arrives during a show is marked as waiting. When the screen is free again, the card is read once more and shown. One extra read happens only when a change was skipped.

Test: `tests/sugoroku-shared.smoke.cjs` puts another player's ball on the card while a roll is being shown, and checks that it shows once the roll ends. Without the fix it fails.

## すごろくビンゴ: no つづける, the other side's dice shown throw by throw, fewer throws for the player (10.22.54.00)

The user asked whether the つづける button was needed at all. They also found that チンチロ and ダイスポーカー seemed to give the other side absurdly strong hands. They suggested that both sides roll by plain chance and that the player gets fewer throws than the other side, to keep the balance.

**The dice were not rigged.** Both sides already rolled fair dice (`crypto.getRandomValues`, each face 1 in 6). The strong hands came from the rules:

- In ダイスポーカー the dealer throws up to three times and keeps its pairs. In a simulation of 200,000 rounds, the dealer ended with a フルハウス about 33% of the time, フォーダイス 15% and ファイブダイス 3%.
- In チンチロ the parent throws up to three times. About 10% of the time it makes ゾロ目 or シゴロ and wins at once.
- Only the dealer's final dice were shown, so a strong hand seemed to come from nowhere.

**Changes.**

- **No つづける.** The result of an event game shows for a moment (1.4 seconds; 0.5 in 早送り), then the board goes on by itself. The same goes for the mini games (1.6 seconds). If the cloud cannot be reached, a 「もう一度送る」 button appears. Only one settle runs at a time, as before.
- **The other side's throws are shown one by one.** The dealer's dice-poker throws and the parent's チンチロ throws now appear one at a time, each with its number (「2投目」). A round reopened later shows them all at once.
- **Fewer throws for the player.**
  - ダイスポーカー: the player now has 2 throws in all (one re-roll), the dealer up to 3. The player's chance of winning falls from about 50% to 36%, so a win pays 1.5 times the bet. `CasinoModel.diceStart` takes the number of throws as `most`. The casino's own dice poker still uses 3, and so do rounds saved before this change.
  - チンチロ was already 3 throws for the parent and 2 for the player. The screen now says so.

**Balance.** In simulation (sim6, 400,000 rolls), the whole すごろくビンゴ returns about 98.5–99.4%, jackpots included. It was 99.6% before.

Tests:

- `tests/casino-model.test.cjs`: a round with `most: 2` allows only one re-roll, and an old round keeps three throws.
- `tests/sugoroku.smoke.cjs`: there is no つづける. The dealer's throws show with their number, and a dice-poker win on a 50 bet gives back 125 (the bet plus 1.5 times it). A チンチロ round shows the parent's throws, lets the player throw, and ends by itself. The mini games close by themselves.

## すごろくビンゴ: who else is playing is shown above the card (10.22.55.00)

The user asked what happens when several players play すごろくビンゴ at once, and asked for a sign that others are playing.

**What already happens.** Everyone shares one bingo card. Each player's piece, wallet and wheels are their own. A ball goes onto the shared card in a transaction, so two players never take the same number. Other players' balls come in through the card's listener (since 10.22.53.00 also while a roll is shown). Their BINGOs and jackpots are announced on the screen.

**New.** A small line above the card reads 「いっしょにプレイ中」 and lists, with their icons, the other players who rolled in the last two minutes (up to 5, then 「ほかN人」).

- Kept in a separate document, `shared/sugoroku_here`, as `{ [id]: { n, at } }`. A player is marked when the screen opens, and then with their rolls at most every 45 seconds. That is about 80 writes an hour for one player who keeps rolling, and none while idle.
- Nobody has to write to leave the list: someone who stops rolling drops off after two minutes. The screen redraws the list every 20 seconds.
- Entries older than a day are deleted by whoever writes next.
- Everything read back is checked like the card: ids, names cut to 24 characters, numeric times.

Test: `tests/sugoroku-shared.smoke.cjs` checks:

- opening the screen marks the player;
- a player who rolled just now is listed;
- a player from five minutes ago is not listed;
- the player themself is not listed.

## The points history includes the casino (10.22.56.00)

The user asked for the points history to include the casino.

**Before.** The history listed only points earned by studying. Casino and poker wins and losses changed the balance but appeared nowhere.

**Now.** Every casino and poker result that reaches the wallet (`Poker.settle`) is added to a short record, `casinoLog`, in the wallet document (`users/<id>/learningPoints/main`).

- **Format.** `[{ g, d, n, at }]`: the game, the net points, how many results, and the time.
- **Grouping.** Results of the same game within 30 minutes are added to one line, so a long run of すごろくビンゴ rolls stays one line. The record keeps the newest 100 lines.
- **No extra writes.** It is written inside the same transaction as the wallet move, so it follows the player to other devices.
- **On the device.** It is also kept locally (`aiglish_casino_log_<id>`), and 「クラウドから更新」 reads it again.
- **Not wiped.** StudyPoints' own wallet write (which replaces the document) now keeps `casinoLog`, the same way it keeps `poker`.

**The points screen.**

- The tab 「獲得履歴」 is now 「履歴」.
- The casino lines are mixed in by time, newest first: the game's name, 「カジノ · N回分」, and the net points, with a loss shown in red.
- 総獲得ポイント is unchanged (study only).
- The 「獲得方法」 text now says that the casino appears in the history. It also gives the study-time rate as 5pt per minute (it still said 1pt).

Results from before this change are not in the record.

Test: `tests/casino.smoke.cjs` plays blackjack (−60), two poker hands (−10, +10) and a すごろくビンゴ roll (−100). It checks the wallet's record (three lines; the poker hands make one line of ±0, 2回分) and the rows on the points screen.

## すごろくビンゴ: mini games are not multiplied by the lines, 連打EX 25 a tap (10.22.57.00)

The user asked what a bingo can pay and whether anything breaks the balance. Two things could pay far more than the rest:

- **連打EX.** On the SUPER JACKPOT CHANCE wheel, 120 taps × 50 × 2 = 12,000. It depends only on tapping speed, so a tapping app on a phone or PC, which sends real taps, could take the full amount every time.
- **Line multipliers on mini games.** The line multipliers (two lines 3×, three lines 4×, solo 1.1×) also applied to the mini games. 連打EX on a triple line could pay 48,000.

**Changes (as the user chose).**

- A bingo wheel's mini game is multiplied only by `bingoGameBoost` (2), never by the lines or the solo bonus. The lines still multiply the bingo prize and ×10 / ×20 / ×50. They never multiplied the jackpots.
- 連打EX is now 25 points a tap: at most 120 × 25 × 2 = 6,000.

**Balance.** In simulation (400,000 rolls), すごろくビンゴ returns about 97.5–99.2% with jackpots. It was about 98.5–99.4% before. Simulation noise is about ±1%.

Tests: `tests/sugoroku-model.test.cjs` checks that:

- 70 taps of 連打EX score 1,750;
- the cap is 120 × 25;
- a double line landing on a mini game queues it at 2×, not 6×.

## Casino: points can be bet only after studying, 100pt a minute (10.22.58.00)

The user found that points had become steady enough that the casino was taking the place of studying. They chose this rule: points can be bet only after studying, 100pt for each minute studied today.

**The rule.** Each day, the total a player can bet with points is the minutes measured by the study timer today × 100, less what they have already bet today.

- **What counts as study.** Only time measured by the timer, from all devices in the merged study ledger, counts: the day's `sources`, without the old `legacy` total and without edits typed in. Today's time counts at once, although its points are paid the next day.
- **What uses it up.** Every stake counts:
  - house games (blackjack, roulette, dice poker, chinchiro);
  - すごろくビンゴ rolls (100 each);
  - tables with friends and duels;
  - poker buy-ins and chip top-ups with points.

  A loss beyond the bet (chinchiro's extra, keys ending in `:extra`) does not count, and neither do payouts.
- **Practice chips** (guests, offline) are not limited.
- **The count of today's bets** is kept on the device (`aiglish_casino_staked_<id>`, reset when the date changes). Two devices each keep their own count, so this is a nudge, not a lock.

**On screen.**

- The casino tab shows 「今日あと N pt 賭けられます（今日の勉強 M 分）」.
- At a table, the bet stops at the allowance. Under the bet, either the allowance is shown, or 「あと N 分勉強すると賭けられます」.
- すごろくビンゴ shows how many rolls are left. When less than one roll is left, the button reads 「勉強すると振れます」.
- Duels, friends' tables and poker refuse a stake above the allowance, with the same message.

Tests:

- `tests/casino.smoke.cjs`:
  - with no study, 配る is disabled and the hint asks for 1 minute;
  - with 1 minute, the allowance is 100;
  - a 60 bet comes off the allowance.
- `tests/sugoroku-shared.smoke.cjs`: with less than one roll left, the roll button asks for study.
- The other casino and poker tests now record ten hours of study before betting.

## Casino tab: the study allowance line no longer runs off the card (10.22.59.00)

The user sent a screenshot from an iPhone: the line 「今日あと 0pt 賭けられます（今日の勉強 0分）」 ran off the right edge of the balance card.

**Cause.** In 10.22.58.00 the allowance text was added to the 「今日 ±N」 line. That line sits beside the balance and does not wrap (`white-space: nowrap`).

**Fix.** The allowance now has its own line (`.casino-allow`), across the full width at the bottom of the balance card. It can wrap on narrow screens. When nothing is left to bet, it is shown in gold.

Test: `tests/casino.smoke.cjs` checks the text of the new line and, at 320px wide, that it stays inside the card and does not overflow.

## Users tab: loads fast, shows at once, and never stays stuck (10.22.60.00)

The user found that the users tab was slow to load and asked for other awkward parts of the UI to be fixed.

**Why it was slow.**

1. The list read every user document in full, 10 at a time, one page after another. That included every saved field, even though the tab shows only a name, a photo, when the user was last active and today's study time. It also read players who had not been seen for months.
2. Nothing was kept between launches, so every launch started from 「読み込み中…」 and waited for the whole scan.
3. A bug could stop loading for the rest of the session. If the tab was opened before the cloud was ready (offline, or before sign-in finished), the load ended without waiting. It then cleared its "loading" flag *before* the flag had been set. The flag stayed set, and every later load returned the finished one, including the 更新 button.

**Fixes.**

- **Projected query.** `UserDirectory.recent()` reads players active in the last 7 days with one REST `runQuery`, the same way the ranking does. It filters on `lastActiveAt` and fetches 50 a page. It selects only the fields the list needs: name, photo, profile look, active times, the deleted flag, and the study-time ledger for 「今日 N分」.
- **Quiet friends.** Friends who were quiet for longer come in one `batchGet`, with the same fields.
- **Fallback.** Without the REST endpoint, the old scan is still used.
- **Kept on the device.** The list is saved (`aiglish_people_list_<id>`, photos dropped if the copy grows past 1.5 MB). The tab shows it at once on the next launch, with 「更新しています…」 while the fresh list loads. An admin deletion clears the saved copy.
- **The loading flag** is now cleared when the load has really finished, so a load that ended early no longer blocks the next one.
- **No more endless 「読み込み中…」.** A guest now sees 「ログインすると、ほかのユーザーが表示されます。」. A device off the cloud is told to use 更新 once it is connected.

Test: `tests/people-recent.smoke.cjs` checks:

- a guest is told to sign in;
- after signing in, the list loads with one projected query (the filter, 50 a page, no heavy fields), and the quiet friend comes from one batch read;
- the old scan is not used;
- on the next launch the kept list (2 people) shows while the cloud has not answered yet.

`tests/people.smoke.cjs` (the scan fallback) still passes.

## Points history: every day kept, study time included (10.22.61.00)

The user asked whether points for study time were being paid, and asked for the history to keep everything.

**Study-time points.** They are paid. Measured minutes become points the next day (after 0:06 Japan time), when the app starts, a session ends or a save runs. They pay 5pt a minute from 2026-11-02 and 1pt before that. The trouble was the history:

- It kept only the newest 100 award lines, one per word.
- A day of word cards fills that in a day or two, and older lines drop off.
- The study-time line is dated the day before, so it was usually among the first to go.

The points had been added; only the line had disappeared.

**Now.** The wallet document keeps a per-day record, `daily`: `{ "YYYY-MM-DD": { kind: { n, p } } }`.

- **Kinds.** Word cards, battle answers, weak-word review and workbook are counted by words or problems. Study time is counted in minutes. The login bonus and lending (including gifts from 運営 and charges) are recorded as points.
- **Written with the credit.** Each line is written in the same transaction that credits the points, from the same "credited now" amount, so nothing is counted twice. That transaction is the study award sync, the login-bonus draw, or the lending write.
- **Merging copies.** Two copies of the record are merged by taking the fuller line for each day and kind.
- **Length.** The newest 400 days are kept.
- **Past days.** The record is filled once per account from the award records the cloud already holds (`reviewPointDays`). Those reads are shared with the one-time "total earned" count, and a second device takes the filled record from the cloud. Login bonuses and lending from before this change are not in those records, so they cannot be filled in.

**The points screen.** The history is now one block per day, newest first:

- the date and the day's total;
- then each kind, for example 「勉強時間 120分 +600pt」 or 「単語カード 48語 +96pt」;
- the casino lines for that day.

30 days show at first, and 「もっと前を見る」 adds 30 more. The per-word lines are gone: the day totals replace them, and they no longer push anything out.

Tests:

- `tests/study-points.test.cjs`:
  - today's two words (one answered twice) make 2 words and 4pt;
  - the past card and study-time days are filled in, with one read for both one-time fills;
  - a second sync adds nothing twice;
  - another device reads the filled record instead of the award records;
  - 400 days are kept.
- `tests/weak-review.smoke.cjs` and `tests/casino.smoke.cjs` check the new day blocks.

## Points: giving and receiving, and a talk closer to LINE (10.22.62.00)

**What the user saw.** Points between players could only be lent, repaid, asked for (借りる) or claimed back (請求). There was no way to simply give points, or to ask for them. The points form hid behind text tabs, and there was no sign that the other side had read a line.

**Now.**

- **あげる.** A new entry kind `give`: the points leave the giver's wallet at once, in the same transaction that writes the record, and reach the receiver's wallet once when their device collects them (the same `claimed` mark as a loan). It is owed by nobody: no debt, no interest, and it does not count as a repayment.
- **もらう.** A new request kind `ask-give`. The one asked sees 「あげる」 and 「断る」. 「あげる」 sends a give for exactly the asked amount and closes the request in the same write.
- **Requests are matched to the move that answers them.** Before, any open request id closed with any move. Now a lend answers only an ask-lend, a repay only an ask-repay, a give only an ask-give, between the same two people (a give also for the same amount), otherwise 「この頼みには応えられません。」.
- **Nothing for the casino or the 運営.** A give or ask-give to either is refused (it would never be collected or answered).
- **Full records.** When a record is over its limit, collected gives and gifts go before the rest, and `claimed` is cut to the ids still in the record, so it no longer grows without end.
- **The points menu.** The ＋ opens six icon buttons (貸す 返す あげる 借りる 請求 もらう) like a LINE menu; the form for the chosen one opens under them. 返す and 請求 stay greyed out when there is nothing owed or lent. The profile has あげる and もらいたいと頼む too.
- **Cards.** Points lines are cards with the amount big (the words still read "50pt 貸した" for screen readers).
- **既読.** `record.read[id]` is the time of the newest line from the other side that `id` has seen. A talk that is open writes it with one merged write, only when a newer line has come and the page is visible; the time written is the line's own, not the device's clock. The write that comes back through the live record ends it, so there is no loop. 既読 shows under my newest line the other has seen.
- **The list.** Each person shows the last line, its time (or date), and a count of new lines from the other side.
- **History line.** Gives and receipts are counted in the points history's 「ポイントの貸し借り」 line, as loans and gifts already were.

**Checked, not changed.** `sugoroku.js` and `people.js` do not branch on entry kinds; the admin deletion and the 運営 ledger only read gift/charge in 運営 pairs, so player gives stay out of them.

Tests:

- `tests/point-loans-model.test.cjs`:
  - a give is owed by nobody and collected once; it is not a repayment and takes no interest;
  - an ask-give is answered only by a give of the same amount between the same two (wrong kind, direction, amount and unknown ids refused), and can be declined;
  - a full record keeps debts and drops collected gives first; `claimed` is cut to what remains.
- `tests/point-loans.smoke.cjs`:
  - the six buttons; a give from 貸し借りなし with the preview, note and big amount;
  - the receiver collects it once, and the 既読 mark is written once and not again on a second look;
  - 既読 shows on the giver's side under the give;
  - もらう is asked, answered with あげる, and cannot be answered twice from a stale screen;
  - a give or ask-give to the casino or the 運営 is refused.

## Points: a full record refuses a new transfer instead of dropping uncollected points (10.22.63.00)

**What could happen.** Found by the Codex review of 10.22.62.00. When a pair's record already held 400 entries that were all points waiting to be collected (a give, a loan, a repayment, a gift), adding one more cut the oldest entry off the record. The sender had already paid for it, so the receiver could never collect those points.

**Now.** When making room would drop points the receiver has not collected, the new line is refused with 「記録がいっぱいです。相手が受け取るまで、新しく送れません。」 and nothing is written (the refusal comes before the sender's wallet is touched, inside the same transaction). Once the receiver's device collects, the oldest collected entry goes as before. Messages and finished requests still go first.

Tests:

- `tests/point-loans-model.test.cjs`:
  - 400 uncollected gives: the next give and a message are refused and the oldest stays;
  - after the oldest is collected there is room again, and it is the one that goes;
  - the older cap test now collects each loan as it comes.

## Points: repayments to the casino never count as waiting to be collected (10.22.64.00)

**What could happen.** Found by the Codex review of 10.22.63.00. That version refuses a new line when making room would drop points the receiver has not collected. The casino never collects what a player sends it, so on a casino record with 400 entries a player's repayment looked "waiting" for ever, and the next repayment was refused: the player could not pay down the casino debt.

**Now.** Entries sent to the casino or the 運営 are never counted as waiting to be collected (neither collects anything), so a full record still takes them and drops the oldest as before. Entries sent to a player are guarded as in 10.22.63.00.

Tests:

- `tests/point-loans-model.test.cjs`: 401 repayments to the casino, or to the 運営, are trimmed to the limit without a refusal; the same entries sent to a player are refused.

## Points: what is owed no longer changes when old entries are cut (10.22.65.00)

**What could happen.** Found by the Codex review of 10.22.64.00 (the third finding in a row with the same root). Who owes whom was worked out from the entries still in the record. A record is capped at 400 entries, so when an old loan or repayment had to go, the number changed: dropping a repayment raised the debt (a second repayment was needed), dropping a loan erased it.

**Now.** The record has a `carry` field, `{ id: points that person is owed by the other }` (the two values are opposite). Each time the cap removes a loan or repayment, its worth (a loan with interest counts for what is due) is added to `carry`, so what is owed stays the same. Messages, finished requests and collected gives are not money owed and never touch `carry`.

- `net` and `owedBy` take the record (a bare list of entries still works). `send` (the limit on a repayment), `ask` (the limit on a 請求), the casino's 請求 and the screens all pass the record.
- Only whole numbers in `carry` count, since the database rules are open.
- `carry` is written by the same transactions that write the record, and every one of them keeps the whole record, so it persists.
- Pairs that lost entries before this version cannot be put right: the entries are gone.

Tests:

- `tests/point-loans-model.test.cjs`: a full record with a 1,000pt loan at 10% (1,100 to repay) and 399 repayments; five more repayments push the loan out; the amount owed falls by exactly what was paid; the limits on repaying and on a 請求 follow it; a message does not change `carry`; a tampered `carry` is ignored.

## Word book: reorder by dragging or with ▲▼ (10.22.66.00)

**What the user saw.** The only way to move a word was to open it, type a new number and save, with a confirmation when the number was taken. Moving a word far, or several words, took many steps.

**Now.** The word list has a 「並び替え」 button (for whoever may edit the book). The list becomes one short row per word: a grip, the number, the word and its first meaning, ▲ and ▼.

- **Drag.** The grip is held with a finger or the mouse; a line shows where the word will go, and the list scrolls when the finger is near the top or bottom edge. Dropping where the word already is changes nothing.
- **▲▼ and keys.** One place at a time; ArrowUp and ArrowDown on the grip do the same. The same button keeps the focus for the next move.
- **Undo.** The last move can be undone; each move is saved at once (the same save as the number box).
- **Filters stay.** The range, the unit, the search and the rating filters still apply, and a move jumps over the hidden words.
- **Numbers.** `VocabOrder.move(words, num, toIndex)` hands the display numbers (`no`) on: the words between the old and the new place shift one place and take the numbers next to them. A book whose numbers have gaps (a printed book's numbers) keeps the same set of numbers. The identity number `num`, and so records, notes, ratings, stickies and battle references, never changes.
- The number box in the word's editor still works as before.

Tests:

- `tests/vocab-order.test.cjs`: `move` up, down, to the first place and in place; numbers with gaps; the input is not changed; a default number leaves no field; unknown word or place is refused.
- `tests/vocab-reorder.smoke.cjs`: the mode and the cards coming back; ▲▼ disabled at the ends; one place down and up; focus stays; undo; drag with the mouse; dropping in place; keys; the rating and note on a moved word; the order is still there after a reload.

## お知らせボックス: points that come in from elsewhere are told there (10.22.67.00)

**What the user saw.** A share of someone else's line in すごろくビンゴ was only shown for a moment on the game's screen, and a day's study time (counted after 0:06 the next day) appeared only as a changed number and a line in the points history. Nothing said it had come, or when.

**Now.** The お知らせボックス has a 「あなたへ」 list above 「運営から」 for notices for this player. `personal-notices.js` keeps them in this device's storage per account (`aiglish_personal_notices_<id>`, the read time in `aiglish_personal_notices_seen_<id>`), newest first, at most 50. A notice with an id that is already there replaces it.

- **Bingo shares.** `pay()` in `sugoroku.js`, which every roll and the share taken on opening go through, adds 「ほかの人のビンゴの分け前 +Npt」 when real points (not practice chips) came in from other players' lines.
- **Study time.** `collectTime()` in `study-points.js` adds 「M月D日の勉強時間 +Npt」 (minutes and the rate in the text) when a day's points are counted for the first time or counted again with more. The id is `time:<day>`, so a day is one notice with its latest total.
- **Bell.** The badge counts the new notices with the team's and the login bonus (`personal-notices-changed` makes it redraw at once). Opening the box marks them read; the new ones keep their mark for that look.

**Kept on this device only.** The notices are not in the cloud: a second device does not show them, and they are not backed up. The points themselves are unchanged (wallet, history and ranking work as before).

Tests:

- `tests/personal-notices.test.cjs`: per account, newest first, unread until seen, replace by id, capped at 50, bad input refused, damaged storage read as empty.
- `tests/study-points.test.cjs`: a counted study day adds one notice with the day, minutes and points; counting again adds none; with more minutes it is the same notice with the new total; another account has none.
- `tests/personal-notices.smoke.cjs`: the bell badge, the 「あなたへ」 list with new ones marked, read once opened, a re-counted day shown again as new.
- `tests/sugoroku-shared.smoke.cjs`: the 120pt share taken on opening makes one notice.

## Reorder: undo is only for the same set of words (10.22.68.00)

**What could happen.** Found by the Codex review of 10.22.66.00. After a move, adding a word (with a number of its own) and then pressing 「元に戻す」 restored the numbers from before the move and deleted the number of the word that was not in that snapshot, so the new word could change its shown number, or share one with another.

**Now.** The undo keeps the set of words the book had when the move was made. If a word has been added or taken out since, the 「元に戻す」 button is not shown, and pressing it (from an old screen) says 「単語が追加・削除されたため、元に戻せません。」 without changing anything. Nothing about the other words or the added word's number is touched.

Tests:

- `tests/vocab-reorder.smoke.cjs`: after a move, a word added with its own number removes the undo button and keeps its number.

## 用語・年号モード: centuries and eras at the start of a line (10.22.69.00)

**What the user saw.** A line of a word could start with a year only (1192). History books also use centuries (12世紀, 紀元前3世紀) and eras (平安時代), which could not be asked or put in order.

**Now.** A line may start with one of three "whens"; `TermQuestions.parseLine` returns it as `when` (`year` stays as before, for a year only):

- **Year.** As before: 1582, 1582年, １５８２. A year question (typed digits) and 年代並べ替え.
- **Century.** `12世紀`, `紀元前3世紀` (also `前3世紀`), one or two digits. A question 「（何世紀？）」/「（紀元前何世紀？）」 answered by typing the number (key `c:<meaning id>`, kind `year`, so the typed answer, the word battle and the flashcard box work as for a year). The flashcard box says 「世紀を入力」 and takes two digits; a wrong answer says 「正解は 12 世紀」.
- **Era.** One of 縄文・弥生・古墳・飛鳥・奈良・平安・鎌倉・室町・安土桃山・江戸・明治・大正・昭和・平成・令和 followed by `時代`. A card 「（何時代？）」 → the era (key `e:<meaning id>`, kind `era`, rated by the player, not typed; in the word battle it is an ordinary question). The 時代 is required, so a line that only starts with an era's name (明治維新…) is not taken for an era.
- **Questions.** The whole-entry card shows the line with its "when" in front; a 「」 question shows it after the headword; the question text keeps the "when" and the 「（何…？）」 in one piece.
- **年代並べ替え.** Events are the lines with a "when". A round uses one kind only (years with years, centuries with centuries, eras with eras: a century and a year inside it cannot be told apart). A century or an era is ordered by when it began; a kind needs three different values to be played. The message when nothing can be played now says 「年・世紀・時代の入った説明が足りません」.
- **Word list.** The "when" carries the same light marker as a year, coloured by its question's results (keys `y:`, `c:`, `e:`).
- **Edit box.** The box of a line in the word editor takes 1582, 12世紀 or 平安時代 (「平安」 is said back as 平安時代, 「前3世紀」 as 紀元前3世紀) when it is left; anything else is marked red and the save is refused before anything is changed. It no longer cuts the text to digits as it is typed.
- **Add form.** The hint says a year, a century or an era can start a line; the cards it makes show before the word is added. (Write it at the start of the line, as for a year.)

Stored text is unchanged: the "when" is the start of the line, as a year always was, so old books read the same.

Tests:

- `tests/term-questions.test.cjs`: parsing a year, a century, a BC century, an era, a name that only starts like an era, "0世紀"; the questions and their keys; typed century answers; the box text (`whenText`); the pieces kept whole.
- `tests/term-order.test.cjs`: events of the three kinds with their start values and keys; one kind per round; only kinds with three different values are played; a BC century comes before the others.
- `tests/term-when.smoke.cjs`: the add form's hint and cards; the century card typed (box label, two digits, the right answer shown) and an era card (no box); the word list's markers; the edit box saying 平安 as 平安時代, refusing "abc" without changing anything.
- `tests/term-mode.smoke.cjs`: the edit box takes 「１５８３年」 and leaves it as 1583 on leaving it.

## お知らせボックス: a re-counted study day is labelled as the day's total (10.22.70.00)

**What the user saw.** Found by the Codex review of 10.22.67.00. When a day's study time was counted again with more minutes, its notice was replaced with the new total under the title 「…の勉強時間 +350pt」, as if 350pt had just come in, when only the difference (for example 50pt) had been added.

**Now.** The title is always the day's total: 「M月D日の勉強時間 合計 350pt」. The first time the body says 「勉強時間 70分（1分5pt）。所持ポイントに加わりました。」; when the same day is counted again it says 「…。あとから +50pt 加わりました。」 with the difference that was credited this time. The notice is still one per day.

Tests:

- `tests/study-points.test.cjs`: the first notice says the total and that it was added; counting again with more minutes keeps one notice with the new total and says what was added.
- `tests/personal-notices.smoke.cjs`: the texts shown in the box.

## ランキング: a カジノ sub-tab with lifetime totals per game (10.22.71.00)

**What the user saw.** The ランキング tab had 学習 and ポイント. There was no record of how much a player had bet, won or played in each casino game.

**Now.** A third sub-tab, カジノ, right of ポイント. For each game, one row of podiums that scrolls sideways (the page does not):

- ポーカー, ブラックジャック, ルーレット, ダイスポーカー, チンチロ: 累計賭け額 (points bet), 累計得額 (points back less points bet; below zero too, and ranked as it is), プレイ回数.
- すごろくビンゴ: the same three, and ビンゴ回数 (lines), JP回数, SJP回数, ボール排出回数.
- A player is on a game's podiums once they have played it. Tapping a podium opens that player's totals for the game; under each panel the player's own place is shown (from this device).

**How it is counted** (`casino-stats.js`, pure):

- The five games are counted in `Poker.settle`, inside the wallet transaction and after the key check, so a result is counted once even if it is settled again (retries). `net` adds every amount that reaches the wallet; a stake (not the `:extra` loss past the bet) adds to the bet, and the first stake of a round (key ends `:bet`) is a play. Poker adds the pot it was in (`hand.total`) as the bet and one play per hand (leaving or giving up a hand uses the same key, so it counts once). The group dice table (`dice-together`) is dice; タイマン (duel) and the すごろくビンゴ jackpot payouts are not counted. Practice chips never reach the wallet, so they are not counted.
- すごろくビンゴ keeps its lifetime totals in its own save (bet, won, rolls, balls, bingos, jackpots). `Sugoroku.stats()` reads the save of real play (never the practice one) and the casino passes it to `settle` with each sugoroku batch, and publishes it once at the start when it changed (`Poker.publishStats`); it replaces the entry and never with lower numbers, so an older save cannot take the totals back.
- Kept in `users/{id}/learningPoints/main.casinoStats` (the copy that counts), copied into `users/{id}.casinoStatsV1` for the ranking to read, and on this device (`aiglish_casino_stats_<id>`). The study points' full wallet write keeps `casinoStats` (as it does `poker` and `casinoLog`).
- No past results can be counted for the five games: they start with this version. The screen says so (すごろくビンゴ starts from its saved totals, but only once that device has opened the app or played with this version).

**The ranking** reads one more field only (`casinoStatsV1`; no new index, the same one-month filter). The rules are open, so what is read is checked: only known games, whole numbers, a game needs a play, and a total that cannot be true (lost more than was bet, or won more than 100 times the bet plus 1,000,000) is not shown. Mode switches read nothing; the update button reads, as for the other modes.

Tests:

- `tests/casino-stats.test.cjs`: which key is which game; a round's bet, play and net; すごろくビンゴ totals replacing and never lowering; wrong and made-up numbers; the metrics and labels.
- `tests/casino.smoke.cjs`: a lost blackjack round, the poker lines and すごろくビンゴ in the wallet document, copied to the player's own document and kept on the device; a poker hand settled twice counts once; the group dice table is dice and a duel is not counted.
- `tests/study-points.test.cjs`: the full wallet write keeps `casinoStats`.
- `tests/ranking-query.test.cjs`: the casino group reads only its field.
- `tests/casino-ranking.smoke.cjs`: six games with 3 and 7 panels; the orders (net below zero too); a made-up total not shown; only players who played; own row; detail; sideways scrolling and no sideways scrolling of the page; switching modes does not read.

## Two review fixes: era questions in a duel, and "counted again" for study time (10.22.72.00)

**Found by the Codex reviews of 10.22.69.00 and 10.22.70.00.**

- **Era questions in a word duel.** The new `era` question kind (「平安時代」 as an answer) was not in the duel model's kinds, so an era question was treated as an ordinary one: its prompt was cut at 160 characters instead of 400 (the 「（何時代？）」 at its end could go) and its choices were not taken from other eras first. `era` is now one of the kinds, with the room checks of the others (a room of version 11; older versions refuse it). Only a few eras can be answers, but the choices fall back to other terms when the book has too few, as for a 「」 term.
- **"Counted again" for study time.** The notice for a day's study time said 「あとから +Npt 加わりました」 only when the first notice was still in this device's list. It now follows the credit: counted again exactly when what is added now is less than the day's total (part of it was credited before, on this or another device, and whether or not a notice is still kept).
- **Tests that depended on the date.** Four study-points tests took "two days ago" for a day to count; after 2026-11-02 that day was paid at the new 5pt a minute and they failed on the old amounts. They use a fixed day in October.

Tests:

- `tests/term-battle.test.cjs`: era questions keep their kind in a pool, with the long prompt, with era choices, in a valid room of version 11 and not of version 10.
- `tests/study-points.test.cjs`: with the first notice cleared, a day counted again says what was added; the date-dependent tests use a fixed day.

## 年・世紀の入力: the question stays in view while typing (10.22.73.00)

**What the user saw.** On an iPhone, tapping the box of a year (or century) question opened the keyboard, and the phone moved the whole screen up to keep the box above it. The top of the question (the headword and the start of the sentence) went off the top of the screen, so it could not be read while answering.

**Cause.** The answer panel sat in the lower half of the flashcard screen, under where the keyboard comes up. The keyboard covers the lower half, so the page was moved up to keep the box in view.

**Now.** While the box has focus, the panel moves to the top of the flashcard screen (where nothing has to move) and carries the question in it, as the card shows it, with the headword in bold and the year or blank kept whole. A long question scrolls inside it. The panel goes back to the bottom a moment after the box loses focus (so that a tap on 答える, which takes the focus away first, is not lost to the panel moving under the finger), and at once with the next card. After an answer the question stays in the panel with 「正解！」 or the right answer, until the next card.

Tests:

- `tests/term-when.smoke.cjs`: focusing the box puts the panel at the top with the question in it; leaving it moves the panel back after a moment; the question stays with a wrong answer's text; the next card starts with the panel back. (The phone's keyboard itself cannot be run in the test: what is checked is that the box and the question are above the middle of the screen, where the phone has no need to move the page.)

## ランキング › カジノ: one game at a time, on one screen (10.22.74.00)

**What the user saw.** 10.22.71.00 listed all six games one under the other, each in a row of panels that scrolled sideways, so the ranking had to be scrolled both ways and a game's panels were never seen together.

**Now.** Choosing カジノ shows six buttons (ポーカー, ブラックジャック, ルーレット, ダイスポーカー, チンチロ, すごろくビンゴ) in two rows, and the panels of the chosen game only:

- Five games: the three panels (累計賭け額, 累計得額, プレイ回数) in a column, as the three 学習 panels are, filling the screen.
- すごろくビンゴ: the seven panels in two columns of four rows (the last row has one panel), with smaller podiums.
- Nothing scrolls, in the list or the page, at 393×852 and at 320×668. The game chosen is kept while the screen is open; choosing a game reads nothing (every game's totals come with the one read of the update button).
- The note under the panels is one short line; the hint about sideways scrolling is gone.

Nothing else changes: how the totals are counted, stored and read is as in 10.22.71.00.

Tests:

- `tests/casino-ranking.smoke.cjs`: the six buttons; each game shows 3 (すごろくビンゴ 7) panels; no scroll in the list or the page and every panel inside it, for each game at 393×852 and 320×668; choosing a game does not read; the orders, own row, tampered totals and detail as before.

## Review fixes for the カジノ ranking and the typing panel (10.22.75.00)

**Found by the Codex reviews of 10.22.71.00 and 10.22.73.00.**

- **A loss past the bet is true.** The ranking hid a game's whole record when its net was below minus the bet. But an accident in すごろくビンゴ or the 「:extra」 loss in チンチロ takes more than the stake, so real records were hidden. The bound is now the same both ways: a net further than 100 times the bet plus 1,000,000 from zero is not shown.
- **Jackpots count in すごろくビンゴ's net.** A jackpot is paid on its own (key `casino:sugoroku-jackpot:…:pay`) and is not in the save's `won`. `Poker.settle` adds it to a field `jw` of the すごろくビンゴ entry of `casinoStats`; a snapshot from the save keeps `jw` and never lowers anything; the ranking shows `n + jw` (bounded like the rest). `jw` is not a panel of its own.
- **A zero-net batch still counts.** A batch of すごろくビンゴ rolls that nets to exactly zero was dropped without a write, so its rolls were missing from the ranking until the next one. It now publishes the totals (`Poker.publishStats`, which writes only if something changed).
- **The question stays while an answer is on show.** On a phone a tap on 答える does not focus the button, so the box lost focus with nothing in the panel focused, and 0.4 seconds later the question was hidden and the panel moved back down while the result was still shown. The panel now stays as it is while an answer is on show (`data-result` is set), until the next card.

Tests:

- `tests/casino-stats.test.cjs`: a loss past the bet is shown, a boundless one is not; jackpot payouts add to `jw`, survive a newer snapshot, never go back with an older one, are bounded; the jackpot key.
- `tests/casino.smoke.cjs`: a jackpot paid with its own key goes to `jw`, not to the plays.
- `tests/term-when.smoke.cjs`: with the focus taken out of the panel, the question and the panel stay while the answer is shown.

## Betting allowance: what is not used carries into the next day (10.22.76.00)

**What the user saw.** Points can be bet only after studying: 100pt for each minute measured that day, for all the casino games together. What was not used was gone when the day changed.

**Now.** What is left of a day's allowance carries into the next day and ends there:

- Each day has its own allowance (the minutes measured that day × 100). What carries into today is what was left of **yesterday's own** allowance, after yesterday spent what had carried into it first (so a day's leftover is never carried twice, and the day before yesterday's leftover ends with yesterday).
- Today's allowance is that carry plus today's own, less what was bet today (the carried part is used first). The casino tab says 「今日あと Npt 賭けられます（今日の勉強 M分・昨日の使い残し Kpt を含む）」, with the carried part still unused (the part after 「・」 is left out when there is none). The hint when it is used up says that yesterday's leftover can be used until the end of today.
- Bets are kept per day on this device (`aiglish_casino_staked_<id>`: `{ days: { "YYYY-MM-DD": amount } }`, the last four days); the older form (one day, `{ day, amount }`) is still read. The study minutes of past days come from the study ledger. Looking back is three days at most.
- Practice chips have no allowance, as before. Nothing changes for the amount a game accepts (`stakeRoom`, `allowance` keep their names); only what `allowance()` returns is larger when something carries.

Tests:

- `tests/casino-carryover.smoke.cjs`: the day before yesterday's leftover does not reach today; yesterday's does; yesterday's bets use what had carried into it first; the carried part is used first today; the text with and without 「昨日の使い残し」; used up: no more, and the hint; the older record form; four days kept.

## Settings screens: tidier, and each on one screen (10.22.77.00)

**What the user saw.** The settings were crowded: the app's 設定 dialog was a tall stack of separate cards, with the Gemini key at the bottom, and needed scrolling even on a tall phone (804px for 852px of screen, 854px of content); the card study settings had numbered titles (①②③) and a book picker that repeated the dialog's title; the add-word form grew past a phone screen as soon as its extra settings were opened.

**Now.** On a phone 390×740, none of the three scrolls.

- **設定 (the app's).** Three groups with a small title each: サウンド (BGM and 効果音 in one card, with a line between them; the track beside its label), 単語の読み上げ (the pronunciation switch, 自動で読む, 速さ, 発音 with 試す, ハンズフリー), and AI取り込み (the Gemini key and its save button on one line). 658px, from 804px. Every control keeps its id. The 「アイコンに未読数」 card, which was meant to be hidden where the phone cannot show a badge, is hidden there now (a style was overriding `hidden`).
- **カード学習設定.** No numbering. In a column: 最初に出す面 (two buttons), 出題範囲 (two numbers and 〜), 単元 (when the book has units), 出す理解度 (○△×ー and what is chosen), then カードを開始する and 戻る. The book is the dialog's title, so the 教材 picker is kept for the code but not shown there. 466px, from 587px.
- **単語を追加.** Smaller fields and chips (the parts of speech on one row), tighter spacing, and 単元 beside 単語番号 in the extra settings. 380px from 537px closed; with the extra settings open 633px (from 966px), and with a second meaning open the form is just within the screen.

Tests:

- `tests/settings-fit.smoke.cjs`: at 390×740 the app settings (three groups, every id, the key beside its button), the card study settings (no ①②③, the fields, the book's title, the direction buttons), and the add-word form (also with the extra settings open, 単元 beside 単語番号, and a second meaning) fit without scrolling.

## Two review fixes: a zero-net batch kept until published, and carrying on past three days (10.22.77.00)

**Found by the Codex reviews of 10.22.75.00 and 10.22.76.00.**

- **A zero-net batch is kept until published.** A batch of すごろくビンゴ rolls that nets to exactly zero is removed after its totals are published (`Poker.publishStats`); if that write fails (offline), it stays and is tried again, and its share for the jackpots is added once, after it succeeds. Before, it was removed even when the publish failed, so the rolls stayed out of the ranking until a later write. A batch with no save of すごろくビンゴ to publish is removed as before.
- **The carry-over keeps a run of days whole.** The betting allowance carries what was left of yesterday's own allowance, after yesterday had spent what had carried into it first. A player who studies a minute and bets 100 every day therefore keeps 100 carrying on every day. The calculation looked back only three days and took what carried into the oldest day as zero, which made such a run collapse to nothing. What had carried into a day is now kept on this device when it is worked out (`aiglish_casino_staked_<id>`, `carried`, the last four days), never lowered (the study record can still be arriving from another device), and used as the base of the look back. A run stays whole as long as the app is used on the days; where days were skipped it is rebuilt from what is kept and the study record, never made up.

Tests:

- `tests/casino.smoke.cjs`: a zero-net batch stays while the write fails, and goes once it works.
- `tests/casino-carryover.smoke.cjs`: a run of days each studied 1 minute and bet 100: nothing is made up without what was kept; with the base kept, 100 carries into today (the text says so), today's is kept and not lowered by a later bet.

## Betting allowance: the carry-over fades, and starts from 2026-11-04 (10.22.78.00)

**What the user saw.** With 10.22.76.00 and 10.22.77.00 the casino said 「今日あと 13,700pt 賭けられます（…昨日の使い残し 12,800pt を含む）」. That 12,800pt was yesterday's whole unused allowance: 140 minutes studied × 100pt, less a little bet. It was far more than was meant. (It came from the study done the day before the update.)

**Now.**

- **It fades.** What is not used of a day's allowance (its own minutes × 100) carries on worth less each day: all of it the next day, then half (2 days old), a quarter (3), an eighth (4), a sixteenth (5), and nothing from 6 days on. Whole points, rounded down.
- **The oldest first.** What is bet takes the oldest allowance that is still worth something first (it fades soonest). It is worked out day by day over the last five days from the study record and the bets of each day (kept on this device, the last six days), so no state is kept between days, and the result does not depend on when the app was open.
- **Only from 2026-11-04.** A day's allowance carries only if the day is 2026-11-04 or later. Study done before this began (the day before, with its 140 minutes) is not carried. Today's own allowance is counted every day as before.
- The casino tab says 「今日あと Npt 賭けられます（今日の勉強 M分・持ち越し Kpt を含む）」 (K: the carried part not yet used today), and the hint when it is used up says that what is left carries on and halves from two days on.
- Replaces the carry of 10.22.76.00 (one day) and the kept `carried` values of 10.22.77.00 (which are no longer written or read).

Tests:

- `tests/casino-carryover.smoke.cjs` (the clock is fixed): all of yesterday, half of two days ago, a quarter, a sixteenth, nothing from six days; bets take the oldest first, today's and yesterday's; a run of days each with 1 minute studied and 100 bet; on 2026-11-04 the 140 minutes of the day before carry nothing, on the 5th the 4th carries and the 3rd does not; the older record forms; six days kept.

## Settings on a short phone, with the badge card shown (10.22.78.00)

**Found by the Codex review of 10.22.77.00.** The 「アイコンに未読数」 card is shown where the phone can show an app badge (an installed app). The fit of 10.22.77.00 was checked at 390×740, where the settings with that card are 656px (within 692px), but on a phone 667px high they were 671px against 619px, so they scrolled; the add-word form with its extra settings open was 12px over.

**Now.** Below 700px of height, the app settings (dialog, group titles, cards, rows, the badge note, the key row) and the add-word form (padding, labels, the sub-info box, buttons) are tighter: the settings are 547px at 375×667, and the form with its extra settings open 636px of the 649px there is. (A phone 568px high, the oldest small ones, still scrolls.)

Tests:

- `tests/settings-fit.smoke.cjs`: at 375×667, with the badge card shown (asserted visible), the app settings, the card study settings and the add-word form with its extra settings fit without scrolling.

## The talk: my open request no longer breaks its amount (10.22.79.00)

**What the user saw.** In the points talk, a request of mine that was waiting for an answer (「もらいたいと頼んだ・返事待ち」, 「借りたいと頼んだ」, 「請求した」) showed its amount broken in two lines, "50" and "0pt" for 500pt, with the 「取り消す」 button squeezed to two lines beside it.

**Cause.** The old style of a waiting request of mine (`.loans-request.is-mine`, from before the talk had cards) lays its content out in a row. In a card that put the 取り消す button beside the words, which left too little width, and the amount broke where it could.

**Now.** The card of such a request is a block: the amount and its icon on one line (the amount never breaks), the words under them, and 取り消す under the words at the right (also on one line). The answer buttons of a request waiting for my answer (断る, 貸す, 払う, あげる) stay in their own row and do not break either.

Tests:

- `tests/point-loans.smoke.cjs`: my waiting request is a block, its 取り消す is under the words, and the amount cannot break (no wrapping).

## 10.22.80.00 カジノランキングの「すごろく」を2タブに分けた

**What the user saw.** In the カジノ ranking, すごろくビンゴ showed seven panels on one screen, each too small to read.

**Cause.** One game with seven numbers (賭け額・得額・プレイ回数・ビンゴ・JP・SJP・ボール) was squeezed into a 2-column grid.

**Fix.** The game chips now have two for it: 「すごろく基本」 (賭け額・得額・プレイ回数, three panels like the other games) and 「すごろく記録」 (ビンゴ回数・JP回数・SJP回数・ボール排出回数, a 2x2 grid). Only the view changes; nothing is read again and the stored numbers are the same.

Tests:

- `tests/casino-ranking.smoke.cjs`: seven chips, 3 panels for 基本 and 4 for 記録, both fit on 393x852 and 320x668 without scrolling, and the counts still read from `sugoroku:g/j/s/l`.

## 10.22.81.00 すごろくビンゴ: 1周100マスと「確変」ルーレット

**What the user asked.** Make a lap 100 squares, and, in exchange, add a rare flashy chance to the normal wheel that leads to a 確変 wheel (a run of balls, or the bingo wheels), without breaking the balance. The owner then asked for the flashy chance to come fairly often.

**What changed.**
- The ring is 100 squares (`RULES.board`). A lap ball now comes about every 29 rolls instead of 23; the lap ball was only about 2% of all balls, so this barely moves the game. The positions of the event and accident squares move for an existing save, but the save format (v3, `pos`) is the same and every `pos` of 0–79 is still valid.
- In the normal wheel the four top slots (×10, ×5, ×1.5, ×1) are now four 確変 slots (1 in 10 spins). A 確変 slot spins the 確変 wheel (`RULES.kakuhen`, 12 slots): ×2, ×3, ×4, ×5 (five slots), ×10 (two slots) and 2 balls drawn one after another (two slots). Balls are drawn like any ball, so a line made leads to the bingo wheels as usual.
- The multiples that used to be on the normal wheel moved into the 確変 wheel, so the normal wheel pays what it did: the plain-play return measured by Monte Carlo (3 players, jackpots excluded) is about 0.86 before and after, and the balls drawn per roll are the same (0.146 vs 0.148). A first version with 3 to 10 balls on the 確変 wheel gave the same return but 47% more balls, hence more bingos and jackpot wins (each win puts a fresh seed into the pot), so the 確変 wheel keeps its balls at two, pays more in multiples, and the normal wheel has one ball slot fewer (an Opus review of the balance).

**Screen.** `kakuhen` wheel: the room dims like the bingo wheel, gold/ball colours, labels 確変 and ●×n, 「確変チャンス！」 on the normal wheel and 「ボール n連続！」 on the 確変 wheel.

Tests:

- `tests/sugoroku-model.test.cjs`: 100 squares, four 確変 slots, the 確変 wheel's shape, a ×10 result pays 1,000, a run of two balls draws two balls (and pays 2× for each that misses).
- `tests/sugoroku.smoke.cjs`: 100 squares, the 確変 wheel comes up on a 確変 slot and its ×10 pays 1,000.

**Also in 10.22.81.00 (a Codex finding on #356).** The betting allowance's carry replayed only the last five days, so once the 2026-11-04 start was more than five days back, a bet five days ago was charged to that day's own allowance instead of the older (six-day-old) one it could still have used first, and the carry was half what it should be. The replay now starts `REPLAY_DAYS` (10) back and the bets of the last eleven days are kept (`casino.js`). Test: `tests/casino-carryover.smoke.cjs` (six and five days ago 100 minutes each, 5,000 bet five days ago: 625 carries, not 312).

## 10.22.82.00 すごろくの説明文を確変ルーレットに合わせた（Codexの指摘）

**What the user saw.** The in-game rules (「?」) still said the normal wheel pays ×10 to ×0, though the top slots became 確変 slots and their multiples moved to the 確変 wheel, so the text contradicted the payouts and never said how to reach them.

**Fix.** `RULES_TEXT` in `sugoroku.js` now says ×0.25 to ×0, explains the 確変 slot (about 1 spin in 10) and the 確変 wheel (×2 to ×10, or two balls in a row, then the bingo wheel if a line is made), and that START after a 100-square lap gives a ball.

**Not changed (a Codex finding, kept on purpose).** The betting allowance's carry replays the last 10 days. An allowance 15 days old could in theory still have paid a bet 10 days ago; with, say, 1,440 minutes studied on three separate days and bets of 144,000pt the difference is 35pt. A perfect answer needs the whole history, so the 10-day replay is kept as a close estimate.

Tests: `tests/sugoroku.smoke.cjs` opens the rules and checks they mention 確変.

## 10.22.83.00 用語・年号モード: 1つの問題に○を付けると、同じ行のほかの問題が出なくなる

**What the user saw.** In 用語・年号モード flashcards, the 「」 blank questions did not come up, and the same questions kept coming back. (The lines start with a year.)

**Cause.** One line makes up to three questions (the whole entry, the year, each 「」). A question not answered yet goes by its meaning's rating, but answering any one of them (the year, ○) set that meaning's rating to ○. With ○ left out of the filter, the line's other questions, never answered, were hidden as well, so only the questions answered × (which have their own record) stayed, again and again.

**Fix.** Before the first answer to a meaning in this mode, its rating is kept as `m:<meaning id>` (`{ base }`) in the term progress (`TermProgress.noteBase`, called by the swipe wrapper). A question without a record of its own goes by that kept rating (`TermProgress.fallback`), in 単語カード (`game_core.js`) and in the duel lobby (`duel-lobby.js`). Records made before this change have no kept rating and behave as before. The extra key is not a question, and every reader looks questions up by key.

Tests:

- `tests/term-sibling-status.smoke.cjs` (new): with ○ left out, a ○ on word 1's year question hides only that question; its whole question and 「」 blank are still asked; the kept rating is stored.
- `tests/term-flashcard-filter.smoke.cjs`, `term-mode`, `term-battle`, `term-when` still pass.

## 10.22.84.00 用語・年号モード: 対戦の最初の間違いでも、答える前の理解度を控える（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.22.83.00. If a battle was the first thing to touch a meaning rated ○ and the answer was wrong, the battle lowered the meaning to × before any rating was kept, so the line's other (unanswered) questions were counted as × and dropped from a ○ filter.

**Fix.** The battle (`word-duel.js`) keeps the meaning's rating first (`TermProgress.noteBaseFor`, read from the learning data) when an answer can lower it (a wrong or skipped answer).

Tests: `tests/term-sibling-status.smoke.cjs` — a ○ meaning lowered to × by a wrong battle answer keeps `{ base: "ok" }` and the fallback stays ○.

## 10.22.85.00 用語・年号モード: 引き継いだ○の問題を対戦で間違えたら×にする（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.22.84.00. A question with no record of its own goes by its meaning's rating (○). A wrong battle answer on it was only recorded when the question had its own ○ record, so it stayed ○ (inherited) and a filter that leaves ○ out hid the question the player had just missed.

**Fix.** `TermProgress.noteBaseFor` returns the rating the question inherits, and `TermProgress.battle` takes it as `inherited` and treats it as the previous rating when the question has no record of its own: a wrong answer then records ×.

Tests: `tests/term-sibling-status.smoke.cjs` — an inherited ○ question answered wrong in a battle becomes ×; `tests/term-battle.smoke.cjs` still passes.

## 10.22.86.00 単語カードは答えるたびにポイント／すごろくの「確変」の表示をやめて ×0 の枠に見せる

**What the owner asked.** (1) Review matters, so a flashcard answer should earn every time, not once per word a day. (2) In すごろくビンゴ, do not write 確変; the bonus slots should read ×0 and play a 激アツ effect when the wheel stops on one.

**Points.** `study-points.js`: for the `card` source only, the first answer of a word in a day keeps its plain token `[day, book, num]` (so a battle or review done before it still blocks nothing, and a card answered first still blocks them, as before); each repeat gets its own token `num#<device>-<k>` (device = first six characters of `aiglish_study_device`, so two devices never claim the same token). Limits, so the day's records stay small and swipe-back-swipe cannot farm: 10 paid answers of one word a day and 500 paid repeats a day in all (over the limit pays 0, no error). Past days' repeat tokens are dropped locally at the next award (the cloud keeps them, and its idempotence is by token). The daily history counts answers, so its label reads 「n回」. Battle, review and work are unchanged (once per word a day). An Opus review of the design found: no double credit in retries/offline/two devices, a device tag needed, and a cap needed (casino bets use the study-time allowance, not points, so betting is not raised; points, earned and the rankings are).

**すごろくビンゴ.** The four hidden slots are drawn and labelled ×0, same colour as a real ×0 slot. When the wheel stops on one, the result reads ×0 for a moment, then the room goes gold and shakes (激アツ！！) and the 激アツルーレット (×2 to ×10, or two balls in a row) spins. The word 確変 no longer appears on screen (the rules text and the usage guide say 激アツ). Odds, pay and balance are unchanged.

Tests:

- `tests/study-points.test.cjs`: a card answer earns every time (10 for one word, then 0); the plain token and `#device-k` tokens; a card after a battle earns, a battle after a card does not; two devices offline each get their repeats credited once; past repeats are dropped; the existing tier / history tests follow the new rule.
- `tests/sugoroku.smoke.cjs`: the title and rules say 激アツ and not 確変.

## 10.22.87.00 すごろくのボーナス枠を 40回に1回ほどにし、「激アツ」の文字をやめた

**What the owner said.** The bonus slot came up too often, and the word 激アツ on screen was uncool.

**Odds.** One hidden slot in 40 (2.5%, about once in 40 normal-square spins) instead of four (10%). To keep the game's balance the 12-slot bonus wheel pays more: ×10, ×12, ×15, ×20, ×25 (two), ×30, ×40 (two), and five balls in a row (three slots). Monte Carlo (3 players, jackpots excluded, 900,000 rolls each): return 0.856–0.859 (before this change 0.86), balls per roll 0.144 (0.146 before), so bingos and jackpots stay at their old rate. The other ×0 slots became 19 plain and 3 "blank" ones (same pay, a second kind so no two equal slots stand side by side).

**Words.** The bonus wheel is titled BONUS and the effect reads CHANCE (the screen's other wheels are in English too: EVENT, ACCIDENT, BINGO). 確変 and 激アツ appear nowhere on screen; the rules text and the usage guide describe it as a ×0 slot that lights the room gold, then the BONUS wheel.

Tests:

- `tests/sugoroku-model.test.cjs`: one bonus slot in the normal wheel, the bonus wheel holds ×10 and ×40 and a five-ball run (five balls are drawn), a ×10 result pays 1,000.
- `tests/sugoroku.smoke.cjs`: the BONUS wheel comes up and pays 1,000; the rules text says BONUS and neither 確変 nor 激アツ.

## 10.22.88.00 単語カードのポイント: 先にバトルで取った単語でも、カードは10回入る（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.22.86.00. When a battle or review had already taken a word's plain receipt that day, the card started at the second slot and could pay only 9 times (the cap counted that receipt as a card answer).

**Fix.** The plain receipt counts as one of the card's 10 only if a card answer made it (the points history says which, and a missing record counts as a card); otherwise the card has all 10 of its own (`cardNum` in `study-points.js`). Test: `tests/study-points.test.cjs` (a word taken by a battle first: the card pays 10 times, then 0).

**Not changed (a Codex finding, kept on purpose).** The 500 repeats a day is counted on each device from its own record. It is there to keep a device's storage small (and to stop swipe-back-swipe farming); counting across devices exactly would need a cloud read for every answer. Two devices can therefore pay up to 500 each.

## 10.22.89.00 単語カードのポイント: 履歴から消えた記録でも、カードの回数を少なく数えない（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.22.88.00. Whether the plain receipt of a word came from a card answer is read from the points history, which keeps only the latest 100 entries (with heavy card use that is quickly full). A receipt taken by a battle or review that had fallen out of it was counted as a card answer, so the card paid 9 times, not 10.

**Fix.** A receipt counts as a card answer only if the history says so (`cardNum` in `study-points.js`). When it no longer says, the card may get one answer more than the limit, never one less. The limit is a soft one (it is there to keep storage small), so one over is harmless. Test: `tests/study-points.test.cjs` still passes (a battle first, card 10 times; a card first, 10).

## 10.22.90.00 自分用にした単語帳が、原本の変更を単語ごとに自動で取り込む

**What the owner asked.** When the original of a book I made my own (a distributed book, or a public book from みんなの単語帳) changes, the changes should be saved into my copy automatically; replace only the words the original changed and keep the words I changed myself.

**How it works.** `copy-follow.js` (pure) keeps, for each copy, a base: a fingerprint of every word of the original as the copy last caught up (`fp`, by the original's number) and, for a copy that numbers its words afresh, where each sits in the copy (`map`). It is kept in `aiglish_copy_base_<owner>_<book>` (on the device; it goes into the full save like the other keys; deleted with the book). A change of the original is then told word by word: a word the original changed is replaced only if the player has not changed it; a new word is added; a dropped word is dropped only if the player has not changed it. Words the player changed, added or deleted stay theirs. A replaced word keeps its number, so ratings, notes and sticky notes stay.
- Distributed book copies (`library.js` `followSharedBooks`): as before, on the next start after the admin's change (the shared index's `updatedAt`). A copy with no base yet: one behind its original takes the original whole once (as it always did), one up to date gets a base from the original and keeps all its words.
- Copies of a public book (new `followPublicCopies`): the copy remembers the public book (`copiedFromPublic`, `sourceSyncedAt`); at most every 6 hours it reads the public document once and merges the same way. Copies made before this have no link and are not followed.
- New copies get their base when they are made (`copyBook`, "自分用に追加").
- Safety found by an Opus review before shipping: a copy made now carries `followBase: 1` on its catalog record (which does sync across devices), so on another device where the base has not arrived it keeps all its words and starts a new base instead of being replaced whole (only copies made before this, without the mark, are replaced once when behind); what a follow finds out (`sourceSyncedAt`, the mode) is put on the catalog as it is at the end, not the copy read before the network waits (which would overwrite a rename or hide made meanwhile); the open book is skipped while a game is on and captured first otherwise; the words are stored before the base moves on (a full storage retries next time); a new word of the original whose number the player already uses goes to a number of its own; a replaced word keeps the player's order (`no`) and links.

Tests:

- `tests/copy-follow.test.cjs` (new): fingerprints, replace / add / drop, the player's own words stay (changed, deleted, added, a number clash), a copy that numbers afresh, nothing changed.
- `tests/copy-follow.smoke.cjs` (new): a distributed copy and a public copy follow their originals word by word and keep the player's edit; the public book is read once and not again within the hours.
- `tests/shared-book-follow.smoke.cjs`, `shared-book-editing`, `library-management` still pass.

## 10.22.91.00 自分用にした単語帳の追従: 読み込まれていないコピーに触らない／空の公開本／新しい単語へのリンク（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.22.90.00.
- A copy synced from another device whose words are not loaded here yet (`copyMaster()` is null) was replaced whole by the original even with `followBase` set, which a later save could use to overwrite the player's edits. Now such a copy is not touched at all (no base, no mark moved) until its words are on this device.
- A public book whose owner replaced its words with an empty list was skipped, so copies kept all their old words. An empty list is now applied: the words the player did not change go, theirs stay.
- A public update that added words linked to other new words lost the links (the numbers were not given out yet). Links of made words are now put on after the merge, from the final map; a word that already has the player's own links keeps them.

Tests: `tests/copy-follow.smoke.cjs` — an unloaded copy is left alone (no words, no base, its time unchanged); a new word's link points at the copy's number; an emptied public book removes only unedited words.

## 10.22.92.00 自分用にした単語帳: 空にされたコピーを「空で確定」にする（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.22.91.00. When a public book's owner emptied it and the copy had none of the player's own words left, the merge produced an empty list, but `setCopyMaster` stored it as `emptyConfirmed: false`, which `VocabMaster.resolve` does not take as a valid empty draft. The copy could resolve to an old backup, and the base and `sourceSyncedAt` had already moved on, so it was never retried.

**Fix.** `setCopyMaster` stores an empty list as `emptyConfirmed: true` and tells `VocabMaster.confirmEmpty` (an empty list the original chose, not a failed load). Test: `tests/copy-follow.smoke.cjs` — a second public copy with only unedited words, emptied by its owner, resolves to an empty confirmed list and its `sourceSyncedAt` moves on.

## 10.22.93.00 カジノのランキング: 名前が見えない／選択ボタンを小さく1行に／下の文章を消した

**What the user saw.** In ランキング › カジノ, a player's name under the avatar was invisible; the game buttons were big, in three rows (すごろく基本 and すごろく記録 each wrapped to a row of their own), and two lines of text sat under the podiums.

**Cause.** A name set in a very dark colour (the profile's name colour) was drawn dark on the dark ranking; its text stroke (`.2px` from the page) was too thin to show. Three rows of big buttons also left the podiums little room.

**Fix.**
- `ranking.js` `name()`: a dark colour gets a wider light stroke and a light halo, a light colour a dark shadow, so any name colour reads.
- The game buttons are one slim rounded bar of seven small buttons: ポーカー, BJ, ルーレット, ダイス, チンチロ, and すごろく + 記録 joined as one pair (full names stay in `aria-label`). The gold-lined pill marks the chosen one; the font and paddings scale with the width (also at 320px).
- The footer lines (「表彰台をタップして…」 and the 累計 note) are hidden in カジノ and the note's element is removed; the podiums get the room.

Tests: `tests/casino-ranking.smoke.cjs` — the seven buttons are on one row, none cut off, the bar is under 40px, at 393 and 320px wide; no footer in カジノ (it is back in ポイント); a name in a dark colour carries the halo.

## 10.22.94.00 単語の追加を1つに／「…」メニューを揃える／配信された本にも「編集」

**What the owner asked.** The ＋ at the top right and the ＋ between words looked different; distributed books and added books had different "…" menus and settings; and a plain edit button was wanted so a user can edit a distributed book for themselves. (When both changed the same word, merge them, the distributed one first: see 10.22.95.00.)

**Changes.**
- `vocab-entry.js`: the ＋ at the top is the between-words form with the last word as the one it follows (same title 「単語を差し込む」, the note 「#N「…」の次（#M）に入ります」, 差し込む pre-ticked, unit taken from that word); a word added there still lands at the end and the list still jumps to it. In 続けて追加する the note now names the word just added (it kept the first anchor before).
- `library.js`: one 編集 button for every book in the "…" menu (own book: its editor, as 名前・表紙を編集 / 単語を追加 before; distributed book: edit as your own copy: the copy you already made is opened, else the dialog 「編集」 makes it, the original staying listed unless the box is ticked), then 一覧から外す, 単語帳を完全削除 (one label for both kinds), plus the admin's own buttons. The word list has the same 編集 pill (`#vocabEditBook`, next to ＋ 追加) on a distributed book a user may not change.
- The copy keeps following the original (10.22.90.00): words the user did not change come in on their own.

Tests: `tests/vocab-entry.smoke.cjs` (the top ＋ shows the insert note and 差し込む ticked; unticked, a used number is refused), `tests/shared-book-editing.smoke.cjs` (a distributed book shows 編集 and no ＋ 追加; the menu buttons are the same list; 編集 → 編集する makes the copy), `tests/library-management.smoke.cjs` (the new labels).

## 10.22.95.00 自分用の単語帳: 両方が直した単語は、部分ごとに混ぜる（配信を優先）

**What the owner asked.** When a copy and its original both changed a word, merge them (折衷), the distributed one first. (Before this, the player's word was kept whole, and the original's change was dropped.)

**How.** `copy-follow.js` keeps, besides the fingerprint of each word of the original, a short hash of each part (`pf`: headword, first meaning, sub line, unit, and each meaning row). A word only the original changed is replaced; one only the player changed stays; one both changed is mixed part by part (`mixWords`): a part the original changed is the original's, any other part is the player's, and where both changed the same part the original's wins. A meaning row is matched by its place; a row the original added comes in, a row it dropped goes unless the player changed it, the player's own extra rows stay. The player's order (`no`) and links stay with the word. A base made before this has no parts: a word both changed is then taken whole from the original (it fills the parts in at the same time, so the next time it is mixed by part). `report.mixed` counts them.

Tests: `tests/copy-follow.test.cjs` (a sub line and a meaning row by the player and a meaning by the original are both kept; both changed one row: the original's; a row added by the original comes in; an older base: the original's word whole; the older expectations follow the new rule), `tests/copy-follow.smoke.cjs` (a distributed copy and a public copy: the player's sub line stays beside the original's new meaning; the same meaning changed by both: the original's).

## 10.22.96.00 自分用の単語帳の折衷: 全体の「意味」を行に合わせる／同時に足した行を両方残す（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.22.95.00.
- For a word with several meaning rows the word's own `meaning` text is made of its rows (①…②…); the mix copied the original's whole text even when the rows kept the player's edit, so the search (which reads `meaning`) could miss the player's text. The mixed word's `meaning` is now made from the mixed rows the same way the editor makes it.
- When the copy and the original each added a meaning row at the same place, the original's replaced the player's. Both stay now (the original's first; the same row added by both is not doubled), each with an id of its own.

Tests: `tests/copy-follow.test.cjs` — the mixed word's `meaning` follows its rows; both added rows stay with different ids.

## 10.22.97.00 すごろく: 通常ルーレットに「×1以上」の枠を戻した（当たりが見えなくなっていた）

**What the user saw.** 「意味わからんくらい確率減ってない？」 The normal wheel was almost all ×0 (23 of 40 slots read ×0), and no slot that was shown paid the bet back or more.

**Cause.** In 10.22.87.00 (the bonus slot made rarer: 1 in 40) the four top slots (×10, ×5, ×1.5, ×1) were all taken into the one hidden bonus slot. The return and the balls per roll were kept, but 0 of the 40 slots shown paid ×1 or more, and the bonus came about once in 40 spins: the average was right, the chance of a win was not.

**Fix.** ×5, ×1.5 and ×1 are on the normal wheel again (3 slots of 40 that pay the bet back or more, besides the games and events), and the bonus wheel pays less for it: ×5, ×8, ×10, ×12, ×15 (two), ×18, ×20, ×25 and five balls in a row (three slots). The hidden bonus slot is still 1 in 40. Monte Carlo (3 players, jackpots excluded, 900,000 rolls each): return 0.854–0.862 (0.86 at the start), balls per roll 0.144 (0.146).

Tests: `tests/sugoroku-model.test.cjs` — the normal wheel has ×5, ×1.5, ×1 and at least three slots paying ×1 or more beside the hidden one; the bonus wheel holds ×10 and ×25 and a five-ball run.

## 10.22.98.00 チンチロとダイスポーカーを公平なルールに

**What the owner said.** 「ダイス系の確率おかしい」「普通に確率通りにしてほしい」 (the dice themselves are fair: 3,000,000 throws, each face 16.7%, checked; the rules around them were not).

**What was uneven.**
- チンチロ: the parent threw up to 3 times, a child only 2, and ties went to the parent: a child won about 39% and lost 61% (casino and すごろくビンゴ alike).
- ダイスポーカー in すごろくビンゴ: the player threw twice (one re-roll) against the dealer's three, with a win paying 1.5× to make up. (The casino's own ダイスポーカー already gave both sides three throws: the same strategy wins 49.6% and loses 49.7%.)

**Now.**
- `casino-model.js`: `CHILD_THROWS` is 3 (as the parent). A tie (the same point, or no hand against no hand) is a draw; the hands pay the same whichever side makes them. Measured with the shipped rules: a child wins 44.4%, loses 45.2%, draws 10.5% (net −2.5% of the bet: the parent's decisive hand is settled first, as at a real table).
- すごろくビンゴ: its ダイスポーカー gives the player three throws like the dealer and pays the bet (not 1.5×); its チンチロ follows the casino's rule. The 「負けると4分の1が戻る」 on an EVENT square (made to offset the uneven games) is gone: a lost game gives nothing back (`eventPay.lose` 0). Monte Carlo with a sensible strategy for every game (3 players, jackpots excluded, 900,000 rolls each): return 0.920 before, 0.930 now (0.940 if the refund were kept); balls per roll 0.1533 → 0.1554.
- Texts: the rules in the game and the usage guide say the new rules.

Tests: `tests/casino-model.test.cjs` (ties are draws; three child throws; a child wins and loses about as often; dice poker with the same strategy for both sides wins about as often as it loses), `tests/sugoroku-model.test.cjs` (a lost event game pays nothing), `tests/sugoroku.smoke.cjs` (three throws each, no 1.5×).

## 10.22.99.00 チンチロの説明に、古い「親の勝ち」が残っていた（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.22.98.00. The casino's チンチロ rules (`CHIN_RULES` in `casino.js`) still said the child throws twice and that the same point goes to the parent, and the usage guide still said 「同じ目は親の勝ちです」 right after saying a tie is a draw.

**Fix.** Both say: parent and child throw up to three times, the same point (or no hand against no hand) is a draw and the bet comes back. Test: `tests/casino.smoke.cjs` reads the open チンチロ screen's rules text.

## 10.23.00.00 すごろく: 「何も戻らない」が増えていたので、×0 を減らして ×0.5 の枠を足した

**What the user saw.** 「体感当たりにくくなった気がする ×0おおすぎん？」

**What the numbers said** (plain play, 3 players, jackpots excluded, 600,000 rolls: the share of rolls that returned nothing at all). Before today's changes (10.22.56-): 58.8% nothing, 10.2% a little back, 31.0% the bet or more. After the even dice rules (no 1/4 refund on a lost event game) and the bonus slot moved out of the wheel: 64.2% nothing, 5.8% a little back, 29.9% the bet or more. The return rate was higher, not lower (0.92 → 0.93): the money had moved into the rare bonus.

**Fix.** On the normal wheel 4 of the ×0 slots became ×0.5 (×0 is 15 of 40 now, 20 of 40 with the hidden bonus slot counted before). To keep the return, the bonus wheel pays less: ×5, ×6, ×8, ×9, ×11, ×13, ×15, ×17, ×19 and five balls in a row (three slots); it is still 1 in 40. Measured now: 56.4% nothing, 13.6% a little back, 29.9% the bet or more; return 0.930 (as before this change), balls per roll 0.155.

Tests: `tests/sugoroku-model.test.cjs` (×0.5 is on the wheel; the bonus wheel holds ×5, ×11, ×19 and a five-ball run; ×11 pays 1,100), `tests/sugoroku.smoke.cjs` (the bonus wheel's ×11 pays 1,100).

## 10.23.01.00 すごろくビンゴのリーチとビンゴを「あなたへ」のお知らせに出す

**What the owner said.** 「リーチやビンゴなどをお知らせに出してください。今何リーチ中とか、〜がビンゴとか」

**Now.** In the shared すごろくビンゴ (`sugoroku.js`, `notify()`), while the card is open or after a roll:
- 「いま N 本リーチ中」 with the numbers still needed. One notice that replaces itself (id `sugoroku:reach`); it is written only when the reach count or the needed numbers change (stamp in localStorage), so it does not repeat.
- Another player's bingo / jackpot in the shared log becomes 「〇〇さんが DOUBLE BINGO」 (at most 5 per time, own entries skipped). The first visit only records the latest log time, so old entries are not replayed.

Tests: `tests/sugoroku-shared.smoke.cjs` (exactly one reach notice; another player's bingo gives one notice).

## 10.23.02.00 使い方ガイドを短く書き直した

**What the owner said.** 「使い方ガイドを読みやすく、簡潔にしてください。全体的にほんとにいらない情報が多すぎる」

**Before.** 18 sections, about 60,000 characters: internal mechanics (storage, sync intervals, cache), repeated points, old-version wording, and one 2,500-character bullet for すごろくビンゴ.

**Now.** `usage-guide-content.js` has 18 short sections (about 9,000 characters): what a player does, in plain words. Sections: 単語帳, 単語カード, ワーク, 長文リーダー, 単語バトル, バトルのイベント (still read from `WordDuelModel.eventCatalog`), 勉強時間, ランキング, ポイント, お知らせ (including the すごろくビンゴ リーチ / ビンゴ notices), ユーザー・グループ, ポーカー, カジノ, すごろくビンゴ, プロフィール・設定, 保存・バックアップ, 管理者ツール. Tips shortened.

Tests: the whole suite (the guide is only checked for opening in `tests/compact-sidebar.smoke.cjs`).

## 10.23.03.00 すごろく: リーチが無くなったあとも「N 本リーチ中」の通知が残っていた（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.23.01.00. When a roll completed the last reach, no new notice was written, so the old 「いま N 本リーチ中」 stayed in the お知らせ box.

**Fix.** `notify()` in `sugoroku.js`: when the reaches go from some to none, the same notice (id `sugoroku:reach`) is replaced by 「いまリーチ中のラインはありません」. Nothing is written if there were none before.

## 10.23.04.00 アプリ内の長い説明を短くした／ガイドの単語カードの上限を正した（Codexの指摘）

**What the owner said.** 「AI特有の無駄な文や記述を消してください」「いらない情報が多すぎる」

**Now.**
- すごろくビンゴのルール (`RULES_TEXT` in `sugoroku.js`): 12 long lines became 9 short ones (the ×0〜×5 wheel, ★ and ！ squares, the shared card, how the prize is split). Jackpot formulas, the 120-tap note and the autoplay detail are gone.
- 「編集」ダイアログ (`openCopyBook` in `library.js`): the hint is two sentences (it is a personal copy; the original does not change; words the player did not change follow the original).
- Usage guide: Codex (review of 10.23.02.00) was right that the card reward is also capped at 10 answers per word per day (`CARD_PER_WORD`) besides 500 a day; the guide now says both.

Tests: the whole suite (no test reads these texts).

## 10.23.05.00 ガイド: 単語カードの上限は「この端末で」と書いた（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.23.04.00. The guide said a word earns points up to 10 times a day (500 in all), but both limits are counted per device (`StudyPoints.cardNum()` uses the device-local ledger), so another device counts on its own. The cross-device cap was left as it is on purpose (documented under 10.22.x: it protects storage).

**Fix.** `usage-guide-content.js` says 「この端末では、…」. No code change.

## 10.24.00.00 ランキングのタイトルから全順位／貸す利子は自由設定で相手が受けて成立／プロフィールの貸し借りを削除

**What the owner said.** 「ランキングの4位以下も見れるように（タイトルを押したら）」「双六ビンゴ2個目のランキングが2行になってるのも嫌だ」「トークでポイントを貸した時に強制的に利子つけれるとやばくない？」「利子も自由設定できるように」「プロフィール開いた時のポイント貸し借り系は消す」

**Ranking** (`ranking.js`, `style.css`): every podium title (学習 / ポイント / カジノ panels) is a button that opens the whole list, 1st place down, 4th and below too (up to 200); a row opens that person's record. すごろくビンゴの「記録」 shows its four podiums one under another in the scrolling list (like the points ranking) instead of a 2×2 grid.

**Interest** (`point-loans-model.js`, `point-loans.js`):
- Before: a lender picked 5/10/20/30% and the borrower owed it at once, without being asked.
- Now: the lender can type any whole percent 0-100 (quick buttons stay). A loan WITH interest is an offer: a new entry kind `lend-offer` (`status: "open"`), so an old copy of the app, which does not know the kind, never treats it as a loan (found in the Opus review: with the same kind an old app would have let the borrower collect before accepting). The lender's points are taken out at once (held); nothing is owed and the borrower cannot collect. The borrower sees 「貸してくれる（利子…・返す額…）」 with 「断る」 / 「この条件で借りる」. On accept (`accept()`) the offer is `done` and a real `lend` entry (`<id>-ok`, same amount, rate, due) is added, owed and collected like any loan. On decline or when the lender takes it back, the lender's device puts the points back (`unclaimed()` includes a refused offer for the lender; `claimed[id]` makes it once; the lender's own 取り消す takes them back at once; toast 「…戻りました」). A loan without interest is instant as before. Old records (rate/due without an offer) count as before.
- `trim()` / `waiting()` never cut an open offer or an unrefunded refused one off the record. Known, left as is: an old app that trims a full record could drop a refused offer before the lender has the points back (needs 400 entries in one pair).

**Profile** (`people.js`): the 貸す/あげる/トーク buttons are gone from the profile. Tapping a user in the list still opens the talk.

Tests: `tests/point-loans-model.test.cjs` (offer rules, free percent, refund once, trim), `tests/point-loans.smoke.cjs` (offer, free percent, accept, decline and cancel give the points back, no buttons in the profile), `tests/casino-ranking.smoke.cjs` (title opens the full list; 記録 scrolls).

## 10.25.00.00 大富豪を追加した（カジノタブ）

**What the owner said.** 「大富豪を追加したい。賭け額は自由設定で、ルールは日本大富豪連盟のルールブックに基づいて。最初に賭けるのではなく、あとで引き落とす。足りなければカジノからの借金で。UIは凝りまくって」

**Rules** (`daifugo-model.js`, pure; `docs/daifugo-rules.md` lists them): 3-5 players (4 is the official game; 3 and 5 are the 準公式 ones, with 3 suits for 3 players), 革命, 8切り, スペ3返し, 縛り, 階段 (with a joker anywhere, 最強階段), the joker, 反則上がり, 都落ち (an option), and the card exchange (大貧民 ↔ 大富豪 two cards, 貧民 ↔ 富豪 one, the lower gives the strongest cards). A set is 4 games (6/4/2/0 points, +2 for the best of the last game). 11バック is not in the official rules and is not there. Where the rule book is silent: 縛り starts when the same suits come twice in a row (no joker), a single joker is not an 8切り.

**Table** (`daifugo-table.js`): a document `pokerRooms/{4 digits}` with `kind: "daifugo"` (the same numbers and expiry as the other tables; poker refuses a kinded room). The creator's device is the dealer: it keeps every hand in localStorage, applies each player's move (`room.moves[uid]`) and writes only the public state (field, counts, turn, lock, revolution) plus each player's hand sealed for that player (ECDH + AES-GCM, as in poker). A timer plays for a silent player; a computer plays for players who left. A table against the computer runs on the device only, with no points.

**Points** (the owner's rule: settle afterwards): nothing is taken at the start. When the game (or the set) ends, `room.final.pay` says who pays whom: the worst pays the best the stake, the second worst pays the second best half (3 players: only first and last). Each payer's own device calls `PointLoans.pay()` (new): in one transaction it takes the amount from the wallet and, when the wallet is short, borrows the rest from the casino (a loan spent at once, with one 請求 for everything owed, as in すごろくビンゴ); the payment is a `give` in the pair's record with a fixed id, so it happens once; the winner's device collects it like a gift. A list kept on the device (`aiglish_df_due_<uid>`) lets a device settle a finished table after the app was closed. If the dealer leaves in the middle of a game the table is closed and nothing moves. No daily bet allowance is used (nothing is staked).

**Screen** (`daifugo.js`, `daifugo.css`): a felt table with the others' card backs and a timer under the one in turn, the field with the last play thrown to the centre, banners for 革命 / 8切り / スペ3返し / 最強階段 / 上がり / 反則上がり, a red table while a revolution lasts, cards that cannot be played dimmed, one tap on a pair/triple answering a pair/triple, おすすめ, results with rank medals and payouts. Casino tab: a new tile; usage guide: a new section.

Tests: `tests/daifugo-model.test.cjs` (every rule above, the payouts add up to 0, 400 games against the computer for 3-5 players: they end, every card is accounted for), `tests/daifugo.smoke.cjs` (practice game; three players at a table played through the screens: sealed hands, the last pays the first once, the short wallet borrows from the casino, a second payment with the same id does nothing), `tests/point-loans.smoke.cjs` (`pay`).

**Review (Opus) and what was changed because of it.** The settlement does not trust the shared document: each device keeps what it agreed to when it sat down (the stake and when the table was made, in `aiglish_df_due_<uid>`), takes the order the table ended in the first time it sees it, works out who pays whom itself (`DaifugoTable.payments`), makes the payment ids itself, and pays a table only once. The dealer plays by the settings it started with and the public keys it saw then, ignores a move stamped in the future, writes to the table before it saves its own state, and a reloaded dealer is the dealer again. A finished table cannot be taken over for a day.

**Known limits (they are in the guide).** Anyone at the table can still write to the shared document (the Firestore rules are open), so a player who wants to cheat can post moves for another player, and the dealer can fake a result; a player who never opens the app again is never made to pay. Points are not moved when the dealer leaves in the middle of a game. This is a game among friends: like the poker table, it rests on the dealer's device.

## 10.25.01.00 大富豪: 待っている間に抜けた人が名簿に残っていた（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.25.00.00. A player who left a waiting table stayed in `room.players` marked `left`; the start button counted only the others, but the seat order (`seatOrder`) included the one who had left, so the dealer played a hand for them and they were ranked and paid.

**Fix.** `leave()` on a waiting table deletes the player's entry; `start()` also drops anyone still marked `left` and closes the seats up (0, 1, 2 …). Test: `tests/daifugo.smoke.cjs` (a player who joins and leaves is gone from the document; the game then starts with the three who stayed).

**Not changed (Codex also said the first deal should start from the spade-3 holder).** The rule book's 「スペードの席」 is the first seat (each seat has a suit), not the holder of the spade 3. The first game starts from the first seat (the player who made the table); later games from the 大貧民 of the game before. The wording in `docs/daifugo-rules.md` is clearer now.

## 10.25.02.00 大富豪: 開始の瞬間に抜けた人が「いる」ままになっていた（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.25.01.00. If a player pressed 「テーブルを出る」 at the very moment the host started the table, the leave step (decided from the screen's last copy of the table, which still said waiting) found the table already playing and did nothing, so the player stayed "present" and the dealer waited the full think time on each of their turns.

**Fix.** `leave()` decides inside the transaction: waiting → the seat is given up; playing → the player is marked left (the dealer plays on for them quickly); otherwise nothing.

## 10.26.00.00 大富豪の画面を整え、文言を減らした

**What the owner said.** 「UIが終わってます。おしゃれにしてください。いらない文言が多い」

**Now** (`daifugo.js`, `daifugo.css`; the game and the points are not touched):
- Lobby: a crown mark and the name; 「ひとりで練習」 is one line (3/4/5 and a button); the stake is a large number with − / + and quick values, with the payout shown as two small tags; the options are rows of pill choices (人数 / ゲーム / 時間 / 都落ち); joining is one line with the four digits. The rule list and the long notes are gone from the page: the rules are behind the ? button (six short lines).
- Waiting room: the table number large, the settings as small tags, the seats; no notes.
- Table: the card count is a badge on the fan (no 「13枚」 text), the player's own bar shows only the name and 「あなたの番」, the hints under the hand are gone (only a reason when a play is refused, and the exchange); the field says 「名前　ペア」 and no longer 「1枚」.
- Results: 「結果 1/4」 and the ranking; the final screen lists the payments and says 「支払い済み」; no explanations.

Tests: `tests/daifugo.smoke.cjs` (the same flows through the new screens).

## 10.26.01.00 大富豪のロビーが狭い画面ではみ出していた（Codexの指摘）

**What the user saw.** Nothing yet; found in review of 10.26.00.00. The practice and join rows were set not to wrap, so on a phone narrower than about 340px their buttons ran past the panel.

**Fix.** `daifugo.css`: the rows wrap again (one line when there is room, as on a 393px phone; the button drops below on 320px). Checked on 320x568 and 393x852.

## 10.27.00.00 すごろくビンゴ: カードを2枚にして外れをなくし、当たり外れを大きくした（改良1/3）

**What the owner said.** 「ボールの外れが多すぎる → ビンゴカードを2枚にしてスワイプで切り替え。1〜99を全部埋めるように49+49と、あまりの1は特別な数字（出た瞬間に何か起こる。ルーレットで決めればいい）。すでに出た数字は今までどおり200pt」「当たり外れが地味 → ハイリスクハイリターンにして均衡をとる」「ビンゴしたときの他の人への配当が少なすぎる → 7割」。アイテム（2回目）と賭け額（3回目）はあとの回。

**Why the balls missed.** The card held 48 of 100 numbers, so 52% of balls fell on no cell and only paid twice the bet.

**Now** (`sugoroku-model.js`, `sugoroku.js`, `sugoroku.css`):
- Two 7×7 cards (98 cells, no free cell), numbers 1-99 in random places; the 99th number is the special one (`card.special`, shown as ★ n). Balls draw 1-99: a closed cell opens; a number already open pays 2× the bet; the special number spins the special wheel (×10 … ×50 of the bet, or three more balls) and opens no cell. When a line is made its balls are removed and the numbers stay.
- The shared document is now `shared/sugoroku_live2` = `{ v: 2, cells[98], owners[98], special, owed, owedAt, people, log }`. It is made (in one transaction, when the first player opens the screen or rolls) from the old `shared/sugoroku_live`: new cards, and the old document's sane `owed`/`owedAt` parts, people and log. A new document, not a changed one, because an old copy of the app (a tab opened before the update) would read the new format as invalid and overwrite it with a 49-cell card, losing what is owed (found in the Opus review); old copies keep using the old document and never touch the new one. The admin tool's player deletion clears both documents.
- Screen: both cards side by side (scroll-snap swipe) with tabs that show the reaches on each card, the special number, the view turns to the card a ball lands on; the rules text is shorter.
- High risk, high return: the normal wheel is −5× (4 slots of 40), −2× (3), −1× (2), 0 (7), +0.5 (2), +1 (2), +2 (2), +3, +5 (3), +7.
- Others on the line: 70% of the bingo prize (was 50%) and 50% of the bingo wheel's multiples (was 30%) go to the players whose balls are on the line.
- Re-tuned by Monte Carlo (300,000 rolls, 3 and 5 players; `scratchpad` scripts, not kept in the repo): with two cards a bingo came about every 115 rolls (twice as often), which pushed the return to 0.994. Bingo prize 10→5, bingo wheel ×10/20/50 → ×8/15/25/35 (and one jackpot slot instead of two, so the JP rate stays about 1.0 per 1,000 rolls), special wheel without a jackpot. Return without jackpots 0.90-0.92 (was 0.93); with the jackpots paid from the pots it is about 1.0 as before.

Tests: `tests/sugoroku-model.test.cjs` (cards, special number, line and shares, wheels, validation, 80,000-roll return between 0.8 and 1), `tests/sugoroku.smoke.cjs` (98 cells, two tabs, ★ number, the special wheel pays ×10, an open number pays 2×), `tests/sugoroku-shared.smoke.cjs` (an old 49-cell card is replaced and its owed part collected).

**Known and kept.** A roll on the new normal wheel can lose up to 5 bets on top of the bet (−5× on 4 of 40 slots, as asked). If the wallet is short the rest is a casino loan, as for an accident (the rules text says so). Players still on an old copy of the app share nothing with the new card until they reload; the balls they place there stay on the old document.

## 10.28.00.00 すごろくビンゴ: アイテムを入れた（改良2/3）

**What the owner said.** 「双六が単調すぎる、運依存すぎる → 桃鉄の急行カードみたいに、サイコロが増えたり、ぴったりが出たり、赤マスを無効にしたり。アイテムマスではなく、通常ルーレットの「アイテム」の項目から出たらルーレット。ポイントでも購入できるように」

**Now** (`sugoroku-model.js`, `sugoroku.js`, `sugoroku.css`):
- A player holds up to 3 items (`state.items`, and `state.guard` for ガード). Two of the 40 slots of the normal wheel are 「ITEM」: they spin the item wheel (`RULES.itemWheel`: ダブルダイス ×3, ぴったり ×2, ガード ×2, ボール券 ×1, 倍がけ ×2 of 10 slots). With the bag full, half the item's price is paid in cash instead.
- Items are used before a roll (tap one in the bag; `S.roll(..., use)` with `use = { items, face }`): ダブルダイス throws two dice (two events, the sum moves the piece); ぴったり picks the face 1-6 (the roll button waits for a face); ガード makes accident squares do nothing for this and the next two rolls; ボール券 draws one ball; 倍がけ doubles what the normal wheel pays or takes (kept in the bag when the roll does not land on a normal square). The roll is replayed in the card transaction with the same `use`, so both runs agree.
- Shop (`ショップ` button): ダブルダイス 150, ぴったり 250, ガード 100, ボール券 400, 倍がけ 80 points (chips in the preview). A purchase is one wallet move (`round("sugoroku-shop").net(-price, 0)`: no bet, no allowance, no jackpot feed) and the bag is saved at once (the cloud save gate now includes the items).
- Balance: the two item slots took two ×0 slots of the normal wheel. An item is worth about 60 points on average (a ball ≈ 230, ぴったり ≈ 80, ダブルダイス / ガード ≈ 40-50), about 2.4% of the return; the return without jackpots is 0.89 without counting items and about 0.92 with them. The shop prices are well above what an item is worth, so buying is a cost, not a way to win.

Tests: `tests/sugoroku-model.test.cjs` (the item wheel, a full bag, every item's effect, refused uses, buying, old saves), `tests/sugoroku.smoke.cjs` (three bag slots, the shop buys for 150 and the bag is saved, ダブルダイス moves 3+4, ぴったり waits for a face and moves exactly 5, an ITEM slot fills the bag).

**Review (Opus) and what was changed because of it.** (1) A bought item is not lost when another device takes over: which copy of the game is "further on" is now `revOf(state)` (a counter raised by every roll and every purchase; an old save counts its rolls), not only the number of rolls. (2) Built-in names (`constructor`, `__proto__`…) are no longer accepted as items (`hasOwnProperty`). (3) Two of a kind in the bag: only the first lights up; the shop button is off while a roll runs. **Known limits:** the same item can still be used on two devices that were both open before it was used (the last save wins, as with a game waiting in the same way); a full bag paying half the price adds about 1-2% to the return when players hold items without using them; shop purchases are not bets (no allowance, no jackpot feed).

## 10.29.00.00 すごろくビンゴのアイテム: 絵を付け、トリプルダイスを足し、ボール券をやめた

**What the owner said.** 「この画像を使ってください。ボール確定のアイテムはなしで、ダブルサイコロ、トリプルサイコロはいい感じにサイコロを重ねて」

**Now** (`sugoroku-model.js`, `sugoroku.js`, `sugoroku.css`, `assets/sugoroku/`):
- The four pictures of the owner's image were cut out of the one sheet (transparent, 192px, `die.png`, `die-gold.png`, `shield.png`, `potion.png`): the white die is ダブルダイス (two of them, a little turned and overlapping) and トリプルダイス (three, piled up), the gold die is ぴったり, the shield is ガード, the potion is 倍がけ. They show in the bag, the shop (larger) and nowhere else.
- New item トリプルダイス (three dice, the sum moves the piece; 250). Item wheel: ダブルダイス ×3, トリプルダイス ×1, ぴったり ×2, ガード ×2, 倍がけ ×2 of 10 slots.
- ボール券 is no longer on the item wheel or in the shop (`RULES.items.ball.retired`); one that a player already holds can still be used. Without it an item is worth about 50 points on average (before 59), so the return stays about 0.92.

Tests: `tests/sugoroku-model.test.cjs` (トリプルダイス, the wheel without ボール券, a retired item cannot be bought), `tests/sugoroku.smoke.cjs` (the shop lists five items).

## 10.30.00.00 すごろくビンゴ: 賭け額を50・100・200から選べるようにした（改良3/3）

**What the owner said.** 「100pt固定じゃなくする → バランスがかなり変わりそうだから要検討」（ご提案の方向で、50・100・200にした。500は、ジャックポットの確率との釣り合いが取りにくいので見送り）

**Now** (`sugoroku-model.js`, `sugoroku.js`, `sugoroku.css`):
- `RULES.costs = [50, 100, 200]`; three buttons under the board choose the bet of the next roll (kept in `aiglish_sugoroku_cost`, 100 by default; off while a roll or an event game is going on). The normal wheel and everything else already paid multiples of the bet.
- A line is worth the bets of its balls: the shared card keeps `bets[98]` (the bet of the roll that opened each cell; zero again when the line resets), and the line's base is their average rounded to 50 / 100 / 200 (a ball with no bet counts as 100). So laying cheap balls and finishing with a 200 roll does not pay a 200 prize.
- The bingo wheel is made for that base (`bingoWheel(base)`): the eight other slots twice, and `round(2 × base / 100)` places each for the jackpot and for the super-jackpot chance (1 / 2 / 4). The other slots' multiples and the mini games' boost are scaled by (wheel size / 20), so what a point of bet is worth outside the jackpot is the same at every size.
- Mini games: a game waiting in `state.bonus` carries the bet (`bet`) and its own `mult`; `gameScore(game, done, bet)` scales the points by bet / 100. A game saved before this change has no `bet` and scores as for 100. The bet buttons are off while a game is waiting.
- Monte Carlo (3 players, 300,000 rolls each, same bet for all): return without jackpots 0.916 / 0.918 / 0.914 at 50 / 100 / 200; jackpot rolls per 1,000 rolls 0.54 / 1.05 / 1.78, i.e. about the same per point bet (0.0108 / 0.0105 / 0.0089).

Tests: `tests/sugoroku-model.test.cjs` (every payout scales, the bingo prize follows the balls' bets, mini-game scores, the jackpot share per bet, an old waiting game), `tests/sugoroku.smoke.cjs` (three buttons, 100 by default, a roll at 200 takes 200 and a ×5 slot pays 1,000).

## 10.31.00.00 すごろくビンゴ: クラウドとの照合が終わる前にサイコロを振れないようにした（Codexの指摘）

**What the user saw.** Nothing yet; found by the Codex review of #390. With a local save on this device and an item just bought on another, a roll could start before the cloud copy (`cloudGame`) came back. The takeover was skipped because the screen was busy, and the roll saved a stale state whose `rev` could equal the purchase's, so the bought item was lost.

**Now** (`sugoroku.js`): while the cloud copy is being compared (`view.syncing`), the roll button stays off; it is released as soon as the load ends (also when it fails or returns nothing).

Tests: `tests/sugoroku.smoke.cjs`, `tests/casino.smoke.cjs` (the existing flows still roll after the load).

## 10.32.00.00 すごろくビンゴ: ボールの分け前を、そのボールの賭け額に比例させた

**What the owner said.** 「ラインの賭け額の平均になるなら、他の人が低い賭けでやって自分が100でやっていたら損するだけ」

**Cause.** In 10.30 the line's base was the average bet of its balls, but the shared part of the prize and of the wheel was still split by the number of balls. A player who laid balls at 100 next to someone's balls at 50 got the same share per ball from a smaller prize.

**Now** (`sugoroku-model.js`): the shared parts are split by the bets of the balls (a ball with no bet recorded counts as 100), so a ball earns by its own bet whoever else is on the line. The line's base is the average bet, but never more than the finishing roll's own bet (so cheap balls finished by a big roll do not pay big); the wheel is the one nearest to it (50 / 100 / 200). Monte Carlo (same bet for all, 200,000 rolls): return without jackpots 0.913 / 0.908 at 50 / 200.

Tests: `tests/sugoroku-model.test.cjs` (a line worth the average, cheap balls finished by a bigger roll, bob's share = his balls' bets / all bets).

## 10.33.00.00 すごろくビンゴ: 揃えた人の取り分を、その人のサイコロの賭け額で決めるようにした

**What the owner said.** 「当たりそうなときだけ高くすればよくなるやん」「低い配当でビンゴしまくればルーレット回しまくれるやん」

**Checked.** Raising the bet only when lines are close does not pay (3 players, 900,000 rolls, the others at 100, without jackpots: flat 100 → 0.93, 200 only with 3+ reaches → 0.88). But a player who differs from the table was paid unevenly: in 10.32 the finisher's side of the line was capped at the average of the balls, so a bet above the table's was partly wasted (200 → 0.88 against a table of 100) and a bet below it was not (50 → 0.95).

**Now** (`sugoroku-model.js`, `spinLine`): the part the balls share (`prizeShare` of the prize, `wheelShare` of the wheel's ×) is worth the average bet of the balls and is split by the balls' bets; the part the finisher keeps is worth the finishing roll's own bet; the bingo wheel is the one for that roll's bet. So every payout follows its own bet. Result (same test, others at 100): 50 → 0.96–0.98, 100 → 0.93, 200 → 0.91–0.93. 50 is still a few points ahead when the table bets more; the cause is not found yet (all stay below 1, and a table betting alike is level at about 0.91).

Tests: `tests/sugoroku-model.test.cjs` (balls' part by the average, the finisher's part by her own roll, bob's share by his balls' bets, cheap balls finished by a roll of 200).

## 10.34.00.00 すごろくビンゴ: 賭け額を100だけに戻した

**What the owner said.** 「だったら100のみでいいわ」（賭け額を選べるようにすると、平均や取り分の食い違いが次々に出て、釣り合いを取りきれなかったため）

**Now** (`sugoroku-model.js`, `sugoroku.js`, `sugoroku.css`): `RULES.costs = [100]`; the three buttons and the saved choice (`aiglish_sugoroku_cost`) are gone, and the screen shows the fixed "1回 100" again. The shared card may still carry `bets`, and the shares are still split by them (all 100 now), so nothing needs to be migrated; a game saved with a bet of 50 or 200 can still be settled. The usage guide and the rules text no longer mention a choice.

Tests: `tests/sugoroku-model.test.cjs`, `tests/sugoroku.smoke.cjs` (no bet buttons, "1回 100枚", the line prize on 100).

## 10.35.00.00 すごろくビンゴ: 使われなくなったボール券のコードを消した

**What the owner said.** 「画面の改良といらない文言やコードの削除」（お昼寝前の依頼の続き）

**Now** (`sugoroku-model.js`, `sugoroku.js`): the retired item ボール券 (not on the item wheel or in the shop since 10.29) is removed: its entry in `RULES.items`, its use in `roll()`, its picture/description entry and the `retired` checks. An item id the game does not know is dropped from a bag as before, so a ボール券 still held in a bag from 10.28 simply disappears. The casino rule texts were read and left as they are (short and accurate).

Tests: `tests/sugoroku-model.test.cjs` (the item list without it; unknown ids in a bag), `tests/sugoroku.smoke.cjs`.

## 10.36.00.00 すごろくビンゴ: アイテムを強くして値段を下げ、カードのボールを全部消せるようにした

**What the owner said.** 「アイテムのポイントバランスとか大丈夫か確認してほしい／双六のボールのリセットをできるようにしてほしい／全体的なバランスを確認してほしい／この双六のよくない点を挙げてください」（リセットは「カード全体」、アイテムは「効果を強くする」を選んだ）

**Checked** (Monte Carlo, 100-point bets, a fresh card per roll; a ball is worth about 233 points, almost all of it the 200 a ball on an open cell pays). What one item was worth when used: ダブルダイス +9, トリプルダイス +16, ぴったり +10, ガード (3 rolls) +11.5, 倍がけ +8.5 points, against prices of 150 / 250 / 250 / 100 / 80, and a full bag paid back half the price in cash. So the best play was to keep the bag full and never use anything. The whole game (3 players, 90,000 rolls): about 0.92 back without jackpots (about 1.0 with them); 59% of the balls land on open cells; one line per 144 rolls (all players together); 100-roll sessions swing about ±5,600 points (33% lose more than 2,000).

**Items** (`sugoroku-model.js`): 倍がけ now counts the whole roll's pay or take twice on any square (by at most `x2Cap` = 10 × the bet; not what is owed to others, jackpots, or an event game settled later; an `x2` event shows the extra); ガード lasts `guardRolls` = 5 rolls (a saved state keeps up to 5); prices are 20 / 30 / 25 / 30 / 100 (a full bag pays half). The dice items stay small on purpose: their only value is the squares they move (about 2.3 points a square, a lap's ball).

**Wiping the card** (`resetState`, `resetCard`, `sugoroku.js` `resetBalls`, a panel in 記録): any player can clear every ball of the shared card when it is at least `resetOpen` = 65% full and not within `resetEvery` = 1 hour of the last wipe; the numbers and `owed` stay, nothing is refunded. The time of the last wipe is in its own document `shared/sugoroku_reset` (an old tab that rewrites the card cannot undo the wait), read inside the same transaction that clears the card. Offline and on a card of one's own it is not offered. It is a valve, not a cure: in the simulation, wiping whenever allowed at 50% made lines far rarer (one per 2,500 rolls) and cut the return by about 30 points, because lines and the 200-point misses both come from balls piling up; at 65% it is allowed about 3% of the time. `admin-players.js` also clears a deleted player's `bets` now.

Tests: `tests/sugoroku-model.test.cjs` (x2 on any square and its cap, ガード 5 rolls, prices, the wipe's conditions), `tests/casino.smoke.cjs` (the wipe through the 記録 sheet).

## 10.37.00.00 すごろくビンゴ: ボールのリセットを、プレイヤーのボタンから運営の操作に変えた

**What the owner said.** 「そうじゃなくて運営がリセットできるようにってこと。変更前のやつが残ってるから」

**Cause.** 10.36 gave every player a button in 記録 that wiped the shared card. The owner wanted the operator to clear the balls left over from before the changes, not players.

**Now** (`admin-players.js`): the player's button, `resetBalls`, `shared/sugoroku_reset` and `S.resetState/resetCard` are removed. The admin tools have 「すごろくビンゴのボールをリセット」: two presses clear `owners`, `bets` and `people` of `shared/sugoroku_live2` in one transaction; the numbers, `owed`, and the log stay.

Tests: `tests/admin-players.smoke.cjs` (two presses; owners, bets cleared; cells and owed kept).

## 10.38.00.00 すごろくビンゴ: アクシデントの振れ幅、ビンゴの報酬、アイテムの数え方、ミニゲームを変えた

**What the owner said.** 「アクシデントルーレットの−が弱い、もっと強くする代わりに+も大きくすべき／ビンゴの報酬も弱い／ビンゴルーレットのダイスは3ダイスくらいでいい／計算も難易度選択（3つ）／アイテムルーレットはかなり−よりだから+100ptに加えて／袋が満タンとかじゃなくて×○（個）で表記」

**Now** (`sugoroku-model.js`, `sugoroku.js`, `sugoroku.css`):
- **Accident wheel** (10 slots): −6 / −4 / −3 / −2 times the bet, +1 / +3 / +6 times the bet, 3 squares back, back to START, nothing. The average stays about −50 as before, so only the spread grew. ガード now cancels the bad slots only (the wheel still spins and a + slot pays).
- **Bingo**: the prize is 8 × the bet (was 5); the bingo wheel's multiples are ×12 / ×20 / ×32 / ×50 (were ×8 / ×15 / ×25 / ×35). To keep the whole game at about 0.92 back (3 players, 300,000 rolls, without jackpots): a ball on an open number pays 1.5 × the bet (was 2), the 確変 wheel is ×4 … ×15 (was ×5 … ×19), and one normal-wheel ×5 slot is ×4.
- **Bingo wheel mini games**: サイコロ throws three dice and scores the sum × 50 (3 to 18, so 150 to 900; a saved game with one die scores as the sum it has). 暗算 asks for the level first: かんたん (one step, two-digit numbers, 300 points, 15 s), ふつう (as before, 600, 15 s), むずかしい (bigger numbers, 2–3 steps, 1,200, 20 s); a game saved before the levels, answered right, still pays 500.
- **Items**: kept as a count (×n, `itemMax` = 99), not three slots; every spin of the item wheel pays 100 (`itemCash` × the bet) besides the item; no more "full bag pays half the price" (at the top count the item is skipped and the 100 still pays). The bag shows 「ダブルダイス ×2」; the shop says 「持っているもの N個」.

Measured (3 players, 300,000 rolls, 100 bets): return without jackpots 0.9175 (the accident wheel +0.009, bingo +0.05, the item cash +0.04, offset by the lower miss pay, 確変 and one normal slot).

Tests: `tests/sugoroku-model.test.cjs` (new wheel numbers, guard with a + slot, items ×n and the 100, math levels and the dice sum), `tests/sugoroku.smoke.cjs` (three dice, the math level buttons and a right answer).

## 10.39.00.00 すごろくビンゴ: ビンゴ賞金を700（ボール1個につき100）にし、全額をボールで分けるようにした

**What the owner said.** 「ビンゴ賞金700にすればちょうど1個につき100ptだから良さそう」

**Now** (`sugoroku-model.js`): `bingoPrize` = 7 (was 8) and `prizeShare` = 1 (was 0.7), so the prize of a line (7 balls at 100 each) is 700 and every ball gets 100; the finisher keeps no extra share of the prize (the wheel's × multiples are still shared 50% by the balls, and mini games, jackpots stay with the finisher). Several lines at once still multiply it by (lines + 1), and a line of one's own balls by 1.1. Return without jackpots: 0.9078 (3 players, 300,000 rolls; was 0.9175).

Tests: `tests/sugoroku-model.test.cjs`, `tests/sugoroku.smoke.cjs`, `tests/sugoroku-shared.smoke.cjs` (100 for each ball).

## 10.40.00.00 すごろくビンゴ: イベントゲームの前に「戻る額の一覧」を出し、1個だけのボールの枠を目立たせた

**What the owner said.** 「ブラックジャックとか当てた時に、額が書いてある額と違って混乱する人が出そう。当てた時に専用ポップで、その場合の配分額を分かりやすくリスト化しよう／1個だけのあたりのボールが主張弱いのでなんとかして」

**Cause.** The wheel only says "BJ"; the game then pays by its own results (a win gives the bet back twice, a blackjack 2.5×, a draw the bet, a loss nothing; chinchiro up to 6×), none of it written anywhere. And the normal wheel's single-ball slot read "×0 +0pt BALL" when it stopped, like a blank.

**Now** (`sugoroku-model.js` `payTable`, `sugoroku.js`, `sugoroku.css`):
- Before an event game (from the ★ square or a normal wheel's BJ / DICE / チンチロ slot) a pop-up lists every result with what comes back and the difference to the bet (the bet was taken when the die was rolled): ブラックジャック 250 (+150) / 勝ち 200 (+100) / 引き分け 100 (±0) / 負け 0 (−100); ダイスポーカー: 勝ち / 引き分け / 負け; チンチロ: ピンゾロ 600 / ゾロ目 400 / シゴロ 300 / 勝ち 200 / 引き分け 100 / 負け 0. It also says whether a win gives a ball (the ★ square) or not (a normal square's game). A game already begun, and 早送り, skip it. `payTable` is tested against what `settle` pays.
- The single-ball slot is labelled ●×1 (like ●×5), glows on the wheel, and its result reads 「ボール ●1個ゲット！」 in gold with a pop and the stronger wheel effect, instead of "×0 +0pt".

Tests: `tests/sugoroku-model.test.cjs` (the table and settle agree), `tests/sugoroku.smoke.cjs` (the list before dice poker and chinchiro; the games begin from the button).

## 10.41.00.00 すごろくビンゴ: 「戻る額の一覧」をやめ、ビンゴを当てたときの「分け前の表」に変えた

**What the owner said.** 「そういうポップじゃなくて、当てた時の分配のポップ」

**Cause.** 10.40 answered 「ブラックジャックとか当てた時に額が書いてある額と違って混乱する」 with a list for the event games. The owner meant the bingo: the wheel says "×20 = 2,000" but part of it goes to the other players, so less comes in than is written.

**Now** (`sugoroku-model.js` `bingoSplit`, `sugoroku.js` `splitSheet`, `sugoroku.css`): the list before blackjack / dice poker / chinchiro is removed (`payTable`, its pop-up, its test). After a roll that made a line, when someone besides the finisher had a ball on it, a pop-up 「ビンゴの分け前」 shows the prize and the wheel's multiple and, per player, the balls on the line, the part of the prize, the part of the wheel and the total (あなた first), and notes that the others' parts arrive when they next play and that mini games and jackpots are the finisher's alone. It is skipped in 早送り and when everything was the player's own. The single-ball slot's brighter look from 10.40 stays.

Tests: `tests/sugoroku-model.test.cjs` (`bingoSplit` adds up to prize + wheel), `tests/sugoroku-shared.smoke.cjs` (the pop-up's rows and note), `tests/sugoroku.smoke.cjs` (it comes before the mini game).

## 10.42.00.00 いらない文言を短くした（すごろくビンゴのルール、使い方ガイド、ポイント・ポーカー・ワークなどの説明）

**What the owner said.** 「いらない文言は直しまくってください」

**Now.** Only the wording changed; no rule or number did.
- `sugoroku.js` the rules sheet: 11 items → 10, each shorter, and the numbers brought up to date (1.5× for an open number, the prize 700, items ×n with 100 more, the other players' parts of a bingo kept 30 days — said once). `usage-guide-content.js` the すごろくビンゴ section: 9 items, shorter, with the new bingo split, the math levels and the three dice mentioned once.
- `study-points-ui.js` (the bet limit, the study-time points, the word points), `poker-tutorial.js` (the end of a hand, the blinds, the four moves), `reader.js` (the busy message), `workbook.js` (the line format, the delete note), `save-system.js` (the auto-save note), `usage-guide.js` (the login steps): sentences that said a thing twice or described what the screen already shows are cut.
- `tests/sugoroku.smoke.cjs`: practice chips stop at 0, so the balance is compared with `max(0, …)` (the bigger accident slots can take more than is left).

Tests: the whole suite.

## 10.43.00.00 すごろくビンゴ: マップをスクロールでき、マスを押すと「あと何マス」が出る。周回数をランキングに入れた

**What the owner said.** 「双六のマップをスクロールして他のマスが見れるように／マスを押した時に後何マスかわかるように／周回数を今からカウントでいいのでカウントして、ランキングにも反映させて（双六2の方から）」

**Now** (`sugoroku.js`, `sugoroku.css`, `casino-stats.js`, `ranking.js`):
- The track was `overflow:hidden` and moved only by the game (`place`). It is now `overflow-x:auto` (swipe sideways, no scroll bar); the game still brings the piece back into view after a roll.
- Tapping a square (or Enter) shows a note over it: 「あと7マス」 or 「いまここ」, and the kind (START / 通常 / ★イベント / ！アクシデント). One note at a time, gone after 2.6 s; not during a roll (a tap there still skips it).
- Laps: `state.laps` (every pass over START) already existed in the save, so the count is the lifetime one, not only from now. `Sugoroku.stats` sends it as `r`; `casino-stats.js` has 周回数 as a new metric of すごろくビンゴ; the second ranking tab (「すごろく記録」: ビンゴ回数, JP回数, SJP回数, ボール排出回数) now has 周回数 as a fifth panel (the tab stacks its panels and scrolls inside, so five fit). A player shows up there once their next すごろくビンゴ roll has published the new total.

Tests: `tests/casino-stats.test.cjs` (r is kept, cleaned and flat-listed), `tests/casino-ranking.smoke.cjs` (five panels), `tests/sugoroku.smoke.cjs` (the track scrolls, 「あと7マス」 / 「いまここ」).

## 10.44.00.00 ぴったりとガードの値段を上げ、ぴったりが出る回数を減らした

**What the owner said.** 「ぴったりサイコロ強すぎると思う。25ptは安すぎない？」

**Checked** (Monte Carlo, 100-point bets, a fresh card each roll). In 10.36 ぴったり was valued at +10 points using a poor choice of face. Choosing the best face of six (the average over all 100 squares; ★ event squares are worth the most, ！ accident squares the least): about +42 points counting cash only, about +82 with a ball valued at 120 points and about +119 at 233 points; so 25 points was far too cheap. ガード changed with the new accident wheel (−6 … −2 and +1 … +6): cancelling the bad slots for five rolls is worth about +70 points (it was about 19), against a price of 30.

**Now** (`sugoroku-model.js`): ぴったり costs 120 (was 25) and is 1 slot of 10 on the item wheel (was 2; ダブルダイス has 4); ガード costs 80 (was 30). Prices are now ダブルダイス 20, トリプルダイス 30, ぴったり 120, ガード 80, 倍がけ 100. ダブルダイス / トリプルダイス stay cheap because they are worth about 9 and 16 points.

Tests: `tests/sugoroku-model.test.cjs` (the item wheel's slots).

## 10.45.00.00 CHANCE（確変）を半分の頻度にして、そのぶん当たりを倍にした

**What the owner said.** 「Chanceの確率高すぎん？w」（前の問い合わせ「×0に乗ると確定でチャンスになる」も、頻度の感じ方の話だった）

**Checked.** The hidden 確変 slot is one of 40 on the normal wheel and a normal square is 80% of the board: CHANCE came once in 50 rolls (20 in 1,000), and it carried 0.139 of the 0.908 the game gives back. A plain ×0 slot never starts it (6 slots read ×0, 1 of them is the hidden one, so 1 in 6 of the ×0 landings).

**Now** (`sugoroku-model.js`, `sugoroku.js`): the hidden slot starts the 確変 wheel on a draw of 0 out of `chanceOdds` = 2; otherwise it pays ×0 like the plain ones and the event says `chance: false` (the screen shows no CHANCE then). CHANCE is now once in about 100 rolls. To keep the return, the 確変 wheel pays double: ×8 … ×30 (was ×4 … ×15) and the ball runs are 10 balls (was 5). Return without jackpots: 0.9118 (3 players, 300,000 rolls; was 0.9078).

Tests: `tests/sugoroku-model.test.cjs` (the extra draw; a draw of 1 pays ×0 with `chance: false`; ×20 and ten balls), `tests/sugoroku.smoke.cjs`.

## 10.46.00.00 CHANCE（確変）を、×0に乗ったうち25回に1回くらいにした

**What the owner said.** 「ただ0の時の1/25くらいでいいと思ってる」（隠しの枠が目立ちすぎないように。見分けられるようにするのは面白くないので、見た目は変えない）

**Checked.** After 10.45 the hidden slot started the bonus on 1 draw in 2, so of the landings that read ×0 (6 of 40 slots) it was 1 in 12.

**Now** (`sugoroku-model.js`): `chanceOdds` = 4, so 1 in 24 of the landings that read ×0 (about 1 in 200 rolls). To keep the return, the 確変 wheel pays ×16 … ×60 (was ×8 … ×30) and the ball runs are 15 balls (was 10). Return without jackpots: 0.9116 (3 players, 400,000 rolls). The look of the slot is unchanged.

Tests: `tests/sugoroku-model.test.cjs`, `tests/sugoroku.smoke.cjs` (×40 = 4,000 back; fifteen balls).

## 10.47.00.00 すごろくビンゴを一時的に「調整中」にでき、今日の賭け済み額を運営が0に戻せる

**What the owner said.** 「一回テスト版にしてほしい／変更している時にプレイして異常に−や＋になったプレイヤーがいるので、勉強時間に応じてのカジノ回数をリセットするやつを追加してほしい」（答え：双六ビンゴを一時的に遊べなくする／今日の賭け済み額を0に戻す）

**Now.**
- すごろくビンゴ (`sugoroku.js` `gateOpen`): for points play the game is **closed until the operator opens it**: it shows 「調整中」 instead of the board. The state is `shared/sugoroku_status` `{ open }` (missing or a failed read = closed); an "open" answer is kept on the device for five minutes so opening the game does not wait for the network. Practice chips (guest, offline) are never closed. A device marked as a tester (`aiglish_sugoroku_tester`) plays while it is closed.
- Admin tools (`admin-players.js`): 「すごろくビンゴの公開を切り替える」 (open / close), 「この端末だけ、閉じていても遊べるようにする」 (the tester mark), 「全員の今日の賭け済み額を0に戻す」 and, in a player's page, 「このプレイヤーの今日の賭け済み額を0に戻す」 (two presses each).
- The bets of a day are kept on each player's device (`aiglish_casino_staked_<id>`), so the operator cannot clear them directly: the tool writes `shared/casino_reset` (`all` / `players[id]` = `{ at, day }`) and `casino.js` (`applyAdminReset`, at the most every five minutes, when the casino tab opens) clears that day on the device once for each newer entry. The study allowance of that day comes back; the carry-over of earlier days is not touched.

**After this release the game is closed** (there is no `shared/sugoroku_status` yet): the operator opens it from the admin tools when ready.

Tests: `tests/casino.smoke.cjs` (the notice while closed, then open; the reset is taken once, also for one player), `tests/sugoroku-shared.smoke.cjs` (opened status), `tests/admin-players.smoke.cjs` (the buttons write the documents).

## 10.48.00.00 ポイント履歴のカジノを、ゲームごと・日ごとに1行にまとめた

**What the owner said.** 「ポイントの履歴からカジノの双六ビンゴって項目があるけど、列挙されるのではなく重なって表記されてほしい」

**Cause.** The casino lines of the history were joined only when the same game was played again within 30 minutes of the last line (`Poker.addLog`), so a day of すごろくビンゴ with pauses or other games in between made a long list of lines.

**Now** (`study-points-ui.js`): when the history is drawn, the casino lines of a day are added up per game: one line each, with the plays (「カジノ · N回分」) and the points together (the newest game stays on top). The record itself is unchanged. The explanation in the points dialog says so.

Tests: `tests/casino.smoke.cjs` (すごろくビンゴ lines split by a ルーレット line become one line of 7 plays, −280pt).

## 10.49.00.00 閉じているすごろくビンゴを「テスト版」として遊べるようにした

**What the owner said.** 「テスト版でできるようにしてください」

**Cause.** 10.47 closed the game with only a notice, so nobody could try the changes.

**Now** (`sugoroku.js`, `casino.js`): while the game is not open (`shared/sugoroku_status` missing or `open` not true) it opens as a **test version**: the `PREVIEW` set of `casino.js` (a game in it is on practice chips, so it cannot move points) gets the game through `api.preview(true)`, the screen shows 「テスト版（調整中）　練習チップで遊べます。ポイントは動きません。」, and the bingo card is the device's own (`testMode` makes `shared()` false), so nothing is read from or written to the shared card, the jackpot or the notices. Practice chips are the same 1,000 as the guest's. Opening the game again judges the account afresh; closing it takes the game out of `PREVIEW`. When the operator opens the game, points play as before. The tester mark (「この端末だけ…」) still plays for points while it is closed.

Tests: `tests/casino.smoke.cjs` (the banner, chips, and no change to the wallet or the shared card in the test version; no banner and points once opened).

## 10.50.00.00 アイテムを同時に使うと止まる不具合を直し、アイテムの値段を上げ、通常ルーレットのプラスを下げた

**What the owner said.** 「アイテムを同時に使うと進まなくなります／アイテムの値段が安すぎます（ぴったりとかを使うとほぼ確定で★にいけちゃう）／通常ルーレットの+も高い気がする」

**Cause of the stuck game.** The rules refuse any two of ダブルダイス, トリプルダイス and ぴったり at once (`two kinds of dice`), but the screen only kept ダブルダイス and ぴったり apart. Choosing トリプルダイス with ぴったり (or ダブルとトリプル) made the roll throw after the game had been set busy, and it never came back.

**Now.**
- `sugoroku.js`: choosing one of the three ways of moving lets go of the other two; and a roll that the rules refuse is stopped before anything is spent or locked, with the message 「そのアイテムの組み合わせでは振れません。選び直してください」.
- `sugoroku-model.js` prices: ダブルダイス 40, トリプルダイス 80, ぴったり 300, ガード 150, 倍がけ 200 (were 20 / 30 / 120 / 80 / 100). ★ squares come every 9 squares, so ぴったり reaches one 2 times in 3.
- The normal wheel's good slots are lower: the top is ×5 (the ×7 is gone), ×4 twice, ×3, ×2 twice, ×1 three times, ×0.5 three times; the bad ones are −5 three times (was four), −2 twice (was three), −1 twice; ×0 six times. Return without jackpots: 0.9131 (3 players, 400,000 rolls; was 0.9118).

Tests: `tests/sugoroku-model.test.cjs` (two ways of moving are refused; with ガード and 倍がけ it rolls; the x2 cap on a ×60 bonus), `tests/sugoroku.smoke.cjs` (choosing three ways of moving keeps the last; a roll with ガード and 倍がけ moves).

## 10.51.00.00 アイテムの販売（ショップ）をなくした

**What the owner said.** 「アイテムの販売は無しでいきましょう」

**Now** (`sugoroku.js`, `sugoroku-model.js`, `sugoroku.css`): the ショップ button, the shop sheet, buying (`buyItem`, `S.buy`, the `sugoroku-shop` round that took the price from the wallet), the `price` of every item and the shop's styles are removed. Items come only from the ITEM roulette (one item and 100 points each time). The rules sheet and the usage guide no longer mention buying.

Tests: `tests/sugoroku-model.test.cjs` (the buying checks are gone), `tests/sugoroku.smoke.cjs` (no ショップ button; the bag is given an item by the save instead).

## 10.52.00.00 アイテムの絵が盤面いっぱいに大きく出る表示崩れを直した

**What the owner saw.** A screenshot of すごろくビンゴ (the test version) with three huge dice pictures covering the bingo card, and the bag's chips pushed out of place.

**Cause.** 10.51 removed the shop's styles with a pattern that cut a line from the first `.sg-shop` it found to the end of that line. That also cut the main rule of the bag's chips (`.sg-item,.sg-shop{…}`, leaving `.sg-item,` joined to the next rule) and left half a selector (`.sg-sheet .sg-sheet `) that swallowed the next rule, the base rule of the item pictures (`.sg-ico{position:relative;…}`). The pictures are laid out as absolute, so with no positioned parent they filled the whole screen.

**Now** (`sugoroku.css`): rebuilt from the file before 10.51 with only the shop's own rules taken out (the bag's chip rule is `.sg-item{…}` again, the picture rule is back).

Tests: `tests/sugoroku.smoke.cjs` measures every picture in the bag (40 pixels at most; it fails on the broken file with a picture of 312×473) and the height of a chip.

## 10.53.00.00 すごろくビンゴのブラックジャック・ダイスポーカー・チンチロをカジノと同じルールにした（チンチロは親が決めても子が振る）

**What the owner said.** 「ミニゲームのダイスポーカーとかチンチロとかブラックジャックは他のやつと同様のルールにしてください。今は簡易版だけど通常通りにしたい／相手が456で終わるんじゃなくて、こっちも振りたい（ゾロ目とか出るかもだし）／ヒフミとか出した時には、こっちも−100じゃなくて−200になるように」（チンチロは、カジノのも双六のも両方変える、と答えた）

**Now.**
- すごろくビンゴ (`sugoroku.js`): ブラックジャックにカジノと同じ「ダブル」と「スプリット」が付き（手が2つになったら両方の手を表示し、遊んでいる手を枠で示す）。チンチロは親の出目に関わらず子が必ず振る。ダイスポーカーは元からカジノと同じ（3回振る、ディーラーは同じ数だけ振る）。
- 負けの精算 (`sugoroku-model.js` `settle`): 負けは `bet × (1 + m)` が戻る（ダブルの負け、ヒフミ、親のゾロ目などの倍率ぶん、賭けた額に加えて取られる）。賭け額は振ったときに引き済みなので、倍率2の負けは −100 が戻る（合計 −200）、3倍の負けは −200（合計 −300）。ポイントが足りない分は、これまでの「賭け額を超える負け」と同じ扱い。結果の表示は、賭けを含めた増減（勝ち +200 / 引き分け ±0 / 負け −200）。
- チンチロ (`casino-model.js` `chinSettle`, `casino.js`): `chinParentDecides`（親のシゴロ・ゾロ目・ピンゾロ・ヒフミで即決着）をやめた。親も子も振り、役の強いほうが勝つ（ピンゾロ > ゾロ目 > シゴロ > 目 > 目なし > ヒフミ。同じ役は引き分け）。勝ったほうが、2つの役のうち大きい倍率で払われる（子のゾロ目がシゴロの親に勝てば ×3。親のピンゾロには子のシゴロでも −5）。ヒフミを出した側は ×2（相手がもっと強ければその倍率）、親のヒフミに勝つと少なくとも ×2。カジノの「ひとりで」「一緒に」のチンチロに同じルールを使う（「タイマン」は元から1対1の比べっこ）。説明文も直した。
- シミュレーション（子の勝ち44.7%、負け44.4%、1回あたり約0）では、チンチロの胴元の取り分はほぼ0になった（以前は親が先に決めるぶん、親に少し有利だった）。

Tests: `tests/casino-model.test.cjs` (the new settle; a simulation that is even), `tests/sugoroku-model.test.cjs` (a loss of ×2 / ×3 comes back −100 / −200 and the result's `net`), `tests/sugoroku.smoke.cjs` (the child throws against a シゴロ, a ゾロ目 wins ×3, a ヒフミ loses −100 more; ダブル/スプリット; two hands), `tests/casino.smoke.cjs`, `tests/casino-group.smoke.cjs`.

## 10.54.00.00 すごろくビンゴのブラックジャック・ダイスポーカー・チンチロをカジノと同じ画面にした

**What the owner said.** 「ゲームのUIとかルールは準拠してってことね」（10.53でルールは合わせたが、画面は簡易版のままだった）。

**Now** (`casino.js`, `sugoroku.js`): `casino.js` の卓の描画（`bjFelt`・`bjActions`・`bjResultLine`・`diceFelt`・`chinSide`・`chinWords`・`result`・`rules`、遊び方の文章 `BJ_RULES`/`DICE_RULES`/`CHIN_RULES`）を `window.CasinoUI` として出し、すごろくビンゴのイベントゲームがそれをそのまま使う。カードの配り方、ダイスのキープ表示とおすすめ、チンチロのどんぶり、結果の表示、遊び方の説明がカジノと同じになった。お金はカジノの財布ではなくすごろくのカードで精算する（ブラックジャックのダブル／スプリットの追加分は `bjActions` の `free` で財布の残高チェックを外し、結果から引く）。ディーラー・親の出目は1回で表示（カジノと同じ）。`data-sg-game` は残してあるので、おまかせ・早送りは今まで通り動く。

Tests: `tests/sugoroku.smoke.cjs`（カジノの卓の部品を使っているか、ダイスのキープ、チンチロの親表示、スプリットで手が2つ）。

## 10.55.00.00 すごろくビンゴの通常ルーレット：×1の枠3つをITEMに替えた（ITEMが2つ→5つ）

**What the owner said.** 「ルーレットのアイテム項目が少ない気がする／×1の代わりにしてほしい」

**Now** (`sugoroku-model.js` `RULES.normal`): ×1 の3枠を ITEM に替えた（ITEM 2枠 → 5枠、全体の枠数は同じ）。ITEM は元から「アイテム1個＋賭け額の1倍（`itemCash`）」を払うので、現金の戻りは ×1 だった頃と同じで、アイテムが1個ふえる分だけ得になる。シミュレーション（30万回）で、アイテムの価値を除いた戻り率は 0.906 → 0.905 で変わらず。アイテムの価値（1個あたり賭け額の0.1〜1.2倍、平均で約0.4倍）を入れると、全体は 3/42 × 0.4 ≒ +3% ほど上がる。

Tests: `tests/sugoroku-model.test.cjs`（ITEM 5枠、×1の枠はなくなった）。

## 10.56.00.00 アイテムをゲットしたときの表示が画面からはみ出るのを直した

**What the owner saw.** アイテムをゲットした時、「○○ をゲット！　+100pt」の文字が画面の左右にはみ出した。

**Cause.** 盤面に出る大きな通知（`.sg-say.is-hot`）は26pxの文字・字間広め・折り返さない設定で、長い文（アイテム名＋ポイント）が幅375pxの画面で左右に約90pxずつはみ出していた。

**Now** (`sugoroku.css`, `sugoroku.js`): 通知は文字の大きさを画面幅に合わせ（17〜26px）、字間をせまくし、幅を盤面の中に収める。アイテムの通知は「名前をゲット！」と「+ポイント」の2行にした。

Tests: `tests/sugoroku.smoke.cjs`（幅375pxで通知が盤面の中に収まる。旧CSSでは左右−90pxで失敗することを確認）。

## 10.57.00.00 ガードを強くした（通常ルーレットのマイナスにも効く。5回→3回）

**What the owner said.** 「ガードが弱い気がします」

**Cause.** ガードはアクシデントのマス（全100マス中9マス）のマイナスにしか効かなかった。止まるマスの約8割は通常ルーレットなのに、そこのマイナス枠（−5が3つ、−2が2つ、−1が2つ。1回あたり平均 −0.5倍）は防げなかった。5回使っても、効く場面がほとんど来なかった。

**Now** (`sugoroku-model.js` `RULES.guardRolls`, `roll`): ガード中は通常ルーレットのマイナス枠も0になる（`guarded` の通知が出る。プラスの枠はそのまま入る）。アクシデントのマイナスはこれまで通り無効。その代わり、効く回数を5回から3回にした。1個の価値は、賭け額の約0.7倍（旧）から約1.7倍（新）の見込み（1回あたり 約0.57倍 × 3回）。

Tests: `tests/sugoroku-model.test.cjs`（マイナス枠が0になる、ガードなしなら −500、プラス枠は入る）。

## 10.58.00.00 すごろくビンゴ：おまかせ・ミニゲームの自動払いをやめた／ガード中の表示／ハイ＆ロー ぴったり×10／アイテムは絵だけ／アクシデントの＋をなくす／ITEMに「2個」の枠

**What the owner said.**
- 「ミニゲームのおまかせ、早送り機能を無くしましょう」
- 「ガード発動中はわかるようにしてください」
- 「ハイアンドローはビタ当てで×10になるようにして」
- 「アイテムはアイコンだけでいいです 変に改行しないでください」
- 「アクシデントマスの+は意味わからんのでその分ルーレットに回してください」
- 「アイテムマスの中に2つアイテムもらえるのを追加する」

**Now.**
- おまかせ（`sugoroku.js` `game()`）: ブラックジャック・ダイスポーカー・チンチロの「おまかせ」ボタンと、早送り中の自動プレイをなくした。STOP と H&L も、早送りで半額を自動で払うのをやめ、自分で遊ぶ（`QUICK_GAMES` は単位の表示にだけ使う）。盤面の「早送り」ボタンは残す。
- ガード中の表示（`paintItems`）: 盤面の下に「ガード発動中　あとn回」（盾の絵つき）の行が出て、盤面のふちが水色に光る。
- ハイ＆ロー（`sugoroku-model.js` `RULES.games.hilo`）: 同じ数（ぴったり）は賭けの10倍（`tie: 10`）。当たり1.25倍、外れ0は変更なし。
- アイテム: バッグは絵と「×個数」だけ（名前は `aria-label` と長押し／マウスオーバー）。1行で折り返さない。ゲットの通知も1行（「名前　+100pt」）。
- アクシデント（`RULES.accident`）: +1／+3／+6倍の枠をなくし、「セーフ」にした（10枠のまま、セーフ4枠）。ガードの判定は変えない。
- 戻り率の調整: アクシデントの＋をなくすと、1回あたりの戻りが約 −0.095 下がる。ハイ＆ローのぴったり×10は +0.028 上がる。差し引きの −0.07 を通常ルーレットに戻した（×0.5 が3枠と ×2 が2枠を、×1.5 が2枠と ×2 が3枠に）。30万×2回のシミュレーションで、アイテムの価値を除いた戻り率は、変更前（ハイ＆ローを実際の確率で数えて）0.8915 → 0.8890。
- ITEM ルーレット（`RULES.itemWheel`, `spinItem`）: 「2個」の枠を1つ追加（11枠）。アイテムを2個（ほかの枠から1個ずつ引く）と、100ptは1回だけ。イベント `itemGet` に `twice` がつく。アイテムの価値の分だけ戻り率が少し上がる（約 +0.4% 見込み）。

Tests: `tests/sugoroku-model.test.cjs`（アクシデントに＋の枠がない、セーフは「防いだ」ではない、2個の枠、ハイ＆ローぴったり1000）, `tests/sugoroku.smoke.cjs`（おまかせなしで手で遊ぶ、早送りでも自動払いなし、バッグは「×1」だけ、ガード中の行、通知が1行で盤面に収まる）。

## 10.59.00.00 すごろくビンゴ：ボーナス（確変）のボール連続を15→8個、スペシャルボールの連続を3→6個、ITEMルーレットを絵に

**What the owner said.** 「chanceの時のボール15個は多い気がする／ただ1/100のボールのやつはボール3つは少ないかな／その辺バランス見直してほしい／アイテムマスのルーレットは文字じゃなくイラストで」

**Now.**
- ボーナス（BONUS、隠れ確変）ホイール（`RULES.kakuhen`）: 「ボール連続」の3枠を15個→8個に。減った分（ボール1個は賭けの約2.3倍）を、倍率の9枠を各 +5 に上げて戻した（×16〜×60 → ×21〜×65）。ホイールの平均は約36倍のまま。
- スペシャルボール（★の数字のホイール、`RULES.special`）: ボール連続の2枠を3個→6個に（約7倍 → 約14倍。ほかの枠は×10〜×50）。出る回数がとても少ない（1000回に1.5回）ので、全体への影響は小さい。
- 全体の戻り率: 30万×5回のシミュレーションで、アイテムの価値を除いた戻り率は 0.8917（直前 0.8890。誤差の範囲）。
- ITEMルーレット（`sugoroku.js` `wheelSvg`）: スライスの文字をやめ、アイテムの絵にした。ダブルダイスは2個、トリプルダイスは3個のサイコロを、スライスの中を中心から外へ並べて描く。「2個」の枠は金のサイコロと薬。名前は絵の `title`（長押し／マウスオーバー）と、止まったあとの結果表示で分かる。

Tests: `tests/sugoroku-model.test.cjs`（新しい倍率・ボール数）, `tests/sugoroku.smoke.cjs`（ITEMルーレットに絵があり、アイテム名の文字がない。確変の払いは4,100）。

## 10.60.00.00 すごろくビンゴ：どの画面の大きさでも1画面にぴったり収める／早送りボタンをなくした

**What the owner said.** 「1画面に完璧におさまるようにしてください／早送りは消してください？」

**Cause.** カードの大きさは「画面の高さ − 425px」という決め打ちで、最小幅も240pxだった。ガードの行やアイテム（2段になることがあった）、出目の選択の行がふえると足りなくなり、幅360px・高さ640pxのような画面でスクロールが出た。

**Now.**
- `fitCard()`（`sugoroku.js`）: 盤面のほかの部分の高さをはかり、残った高さにちょうど合うようにカードの幅をその場で決め直す（画面の大きさが変わったとき、ガードやアイテム、出目の選択の行が出入りしたとき）。最小は150px。高さ620px未満の画面では、すき間もつめる（`is-tight`）。
- 「1回 100枚」の行をボタンの左に並べ、アイテムは1行（最大5種類）にして、縦の場所を節約した。
- 測定（320×568、360×640、375×667、375×740、390×844、412×915、430×932）で、アイテム5種類・ガード中・出目の選択を開いた最悪の状態でも、スクロールが出ない。
- 早送り: ボタン、保存（`aiglish_sugoroku_quick`）、早送り用の速さ・待ち時間の切り替えをすべてなくした。盤面のタップで、その回の演出を飛ばせるのは今まで通り。

Tests: `tests/sugoroku.smoke.cjs`（4つの画面サイズで最悪の状態でもスクロールなし。早送りボタンがない）, `tests/sugoroku-shared.smoke.cjs`（早送りボタンがない）。

## 10.61.00.00 すごろくビンゴ：「1回 100枚」の表示をなくし、ビンゴカードを小さくしないで場所をあけた

**What the owner said.** 「1回100枚はいらんと思う／ビンゴのところ消さなくても、消すじゃなくて小さくしなくても」（1画面に収めるためにカードが小さくなっていた）。

**Now** (`sugoroku.js`, `sugoroku.css`): 次の3つで縦の場所をあけて、カードを大きくした。
- 「1回 100枚」の枠をなくした（賭けは100の1種類だけ。説明の「?」には書いてある）。
- アイテムを持っていないときは、バッグの行そのものを出さない（以前は「アイテムなし」の枠が1行ぶん場所をとっていた）。
- ガード中の表示を、リーチ・ビンゴの行の右側に置いた（「ガード中 あとn回」）。別の行を使わない。
カードの幅は、今までどおり残りの高さにぴったり合わせて決める（`fitCard`）。360×640の最悪の状態（アイテム5種類・ガード中・出目の選択を開いた）で、カードの幅は186px → 220px。

Tests: `tests/sugoroku.smoke.cjs`（賭けの枠がない、アイテムなしの行が出ない、ガード中の表示、4つの画面サイズで1画面）。

## 10.62.00.00 すごろくビンゴ：スーパーアクシデントのマスとヘルモード／アクシデントを重く／通常ルーレットのプラスを約2倍／ジャックポットの当たりやすさ

**What the owner said.** 「アクシデントのsafeは1つにして、ルーレットの増えるのを少し大きくする代わりにアクシデントを少し重くしてもいいかも／スーパーアクシデントの項目を1つ追加し、踏んだらルーレット10項目で ×−10, −15, −20, −25, −30／ボールリセット（自分のみ）／アイテムリセット／セーフ／ラッキー（×0で出るchanceのルーレット）／ヘルモード（3周するまで、普通のルーレットマスがアクシデントマスに、アクシデントマスが普通のマスに、ラッキーマス（★）はルーレットマスに）」「その代わりにジャックポットのオッズを上げていいかも」。戻り率が大きく下がるとシミュレーションで見せたうえで、「仕様どおり＋ルーレットのプラスを約2倍」を選んだ。

**Now** (`sugoroku-model.js`, `sugoroku.js`, `sugoroku.css`).
- スーパーアクシデントのマス（`RULES.board` の `X`、50番に1つ。赤い「!!」）。踏むと10項目のルーレット（`RULES.superAccident`）：−10／−15／−20／−25／−30倍、ボールリセット（自分のボールだけをカードから外す。ほかの人のは残る）、アイテムリセット（バッグを空にする。ガードの残り回数は残る）、セーフ、ラッキー（確変のルーレットを回す、`spinKakuhen`）、ヘルモード。
- ヘルモード（`state.hell`）：盤面を3周する分の進んだマス数（300マス。戻ったり STARTに飛ばされても延びない）。その間、通常マス → アクシデント、アクシデント → 通常マス、★イベント → 通常マスになる（START とスーパーアクシデントはそのまま）。見た目も入れ替わり（`paintKinds`）、リーチ・ビンゴの行に「ヘルモード あとn周」、盤面のふちが赤くなる。
- ガードは、スーパーアクシデントの悪い枠（マイナス・ボール/アイテムのリセット・ヘルモード）も防ぐ。セーフとラッキーはそのまま。
- アクシデントのルーレット（`RULES.accident`）：セーフは4枠 → 1枠。空いた3枠は −3／−3／−2倍の枠にして、少し重くした。
- 通常ルーレット：プラスの枠を約2倍（×1.5×2・×2×3・×3・×4×2・×5 → ×3×2・×4×3・×5・×8×2・×8。最大 ×8）。
- ジャックポット：ビンゴルーレットのジャックポットとスーパーチャンスの枠を2つずつ → 3つずつ（20枠 → 22枠。ほかの枠の倍率は変えず、そのぶん少し当たりにくくなる）。ジャックポットが出る確率は約1.4倍。中身は、みんなの賭けから貯まる決まりのままなので、当たる回数がふえると1回の額が少し減る。
- 戻り率：30万×6回の測り（アイテムとジャックポットを除く）で、スーパーアクシデントとヘルモードを入れただけだと 0.49（ヘルモードだけで約 −0.18）。ルーレットのプラスを約2倍にして 0.90（変更前 0.89）に戻した。
- 古い保存データは `hell: 0` から始まる。

Tests: `tests/sugoroku-model.test.cjs`（マスの種類の入れ替え、スーパーの各項目、ガードで防ぐ、ヘルモードの進み方と終わり、アクシデントのセーフが1枠、ビンゴルーレットの枠数）, `tests/sugoroku.smoke.cjs`（!! のマスが1つ、ヘルモードで盤面が入れ替わり「あと2周」が出る）。

## 10.63.00.00 すごろくビンゴ：スーパーアクシデントを、アクシデントのルーレットの1項目にも入れた（盤面の「!!」と両方）

**What the owner said.** 「アクシデントルーレットの中の1項目にスーパーアクシデントを入れるって話ね？別に50でもいいけど」「どっちもにしよう」

**Now** (`sugoroku-model.js` `RULES.accident`, `spinSuper`): アクシデントのルーレットが11枠になり、1枠が「!!」（スーパーアクシデントのルーレットに続く）。10.62 の50番のマスもそのまま。スーパーの処理を `spinSuper` にまとめ、マスからも枠からも同じように回る。ガードはどちらから来ても、悪い枠を防ぐ。ヘルモード中はアクシデントのマスが通常マスになるので、枠のほうは踏めず、50番のマスだけが踏める。

**戻り率.** スーパーが出る回数がほぼ倍になるので、アイテム・ジャックポット抜きの戻り率は 0.90 → 0.48 に下がった（200万回の測り）。通常ルーレットのプラスをさらに上げて、0.897 に戻した（×3×2・×4×3・×5・×8×2・×8 → ×5×2・×7×3・×8・×11×2・×13。最大は ×8 → ×13）。

Tests: `tests/sugoroku-model.test.cjs`（アクシデントの枠から続くスーパー、ガードが効く）。

## 10.64.00.00 すごろくビンゴ：ハイ＆ローの説明の改行／通常ルーレットの大きい当たりをさらに大きく

**What the owner said.** 「ハイアンドローチャレンジの文言が変に改行されてる／通常ルーレットの増加をもっと大きくしてもいいかも」

**Now.**
- ミニゲームの説明（`.sg-game-rule`）: 「10／倍」のように数字と単位の間で改行されていた。ハイ＆ローの説明を3行（「めくったカードより」／「次のカードが大きいか小さいかを当てます。」／「当たり ×1.25　ぴったり ×10　はずれ 0」）に分け、説明の段落全体を `text-wrap: balance`・`line-break: strict`・`white-space: pre-line` にして、行の長さをそろえ、「倍」だけが次の行に落ちないようにした。
- 通常ルーレット（`RULES.normal`）: プラスの枠の合計は変えず、大きい当たりをさらに大きくした（×5×2・×7×3・×8・×11×2・×13 → ×4×2・×5×3・×6・×12×2・×21。最大 ×13 → ×21）。アイテム・ジャックポット抜きの戻り率は 0.897 → 0.897（200万回の測り）。

Tests: `tests/sugoroku-model.test.cjs`（新しい倍率）。

## 10.65.00.00 すごろくビンゴ：ガードを「マイナスが出たとき、1回だけ使う」に変更／カードがはみ出る不具合／!!マスの詳細を出さない／余分な日本語を削った

**What the owner said.** 「ぴったりサイコロの選んでる時UIがバグる（ビンゴカードが細くなって右がはみ出す）／ガードの仕様を少し変えて、防ぎたいマイナスの時に1度だけ使えるように／スーパーアクシデントマスを押した時に詳細が出ないでほしい／無駄な日本語を消してほしい」

**Now.**
- ガード（`sugoroku-model.js`, `sugoroku.js`）：振る前に押して3回効く、をやめた。バッグに持っていて、マイナスが出たときに「ガードを使う？（−500）」と聞かれ、「使う」を選ぶとそのマイナスだけを防ぐ（1個減る）。マイナスが出なければ減らない。対象は、通常ルーレットのマイナス枠、アクシデントの −倍・3マス戻る・STARTに戻る、スーパーアクシデントの悪い枠（−倍・ボールリセット・アイテムリセット・ヘルモード）。1回の振りで防げるのは最初のマイナス1つだけ。
  - しくみ：モデルは悪い枠が出ると `minus` イベントを出す。画面は、ルーレットが止まるところまで見せてから聞く。「使う」なら同じ乱数で振りをやり直し（`use.guard: true`）、マイナスの前までは同じ結果になる。ボールが先に出る場合（ほぼない）は、演出の前に聞く。
  - 古い保存データの「効いている回数」は、バッグのガード1個になる。状態の `guard` と `RULES.guardRolls` はなくした。ガードのチップは押せず、押すと説明が出る。「ガード中」の表示もなくした。
- カードの不具合（`sugoroku.css`, `fitCard`）：カードの幅を縮めたとき、盤面のマスが元の大きさのまま右がはみ出す不具合。列の幅を `minmax(0, 1fr)`、マスの最小を0にし、カードの高さと幅の比を測らず1（正方形）で計算するようにした。スライダーとカードの幅も固定。
- `!!` マス（`KIND_NAMES`）：押したときの説明は「！！マス」だけにした（中身は出さない）。
- 余分な日本語：「？」の遊び方、アイテムとミニゲームの説明、テスト版の帯、状態の行、使い方ページを短くした（意味は変えていない）。
- ハイ＆ローの「ぴったり」は、同じ数が出たときに自動で10倍（数字を選ぶ操作はない）。

Tests: `tests/sugoroku-model.test.cjs`（ガードの新しい決まり：聞かれる・使うと消える・マイナスがなければ減らない・ボール／アイテム／ヘルモードにも効く・古い保存データ）, `tests/sugoroku.smoke.cjs`（ガードの質問で「使う」「使わない」、ガードは振る前に押せない）。

## 10.66.00.00 すごろくビンゴ：ITEMルーレットの「2個」の枠は、絵に出ている2つ（ガードと倍がけ）をそのまま出す

**What the owner said.** 「アイテム2個は表示してあるやつ出そうよ」（絵はガードと倍がけなのに、中身はランダムな2つだった）。

**Now** (`sugoroku-model.js` `RULES.itemWheel`, `spinItem`; `sugoroku.js` `wheelSvg`): 「2個」の枠を `{ twice: true, items: ["guard", "x2"] }` にして、ガードと倍がけの2つを必ず出す（100ptは1回だけ）。ルーレットの絵と、止まったあとの文字（「ガードと倍がけ！」）も、この2つから作る。ランダムな2個だったときより、価値の平均が少し高い（約 +0.6% の見込み）。

Tests: `tests/sugoroku-model.test.cjs`（「2個」の枠が、ガードと倍がけを出す）。

## 10.67.00.00 すごろくビンゴ：通常ルーレットのマイナスを重く／倍がけをゲームの結果にも反映

**What the owner said.** 「通常マスの−が軽すぎる／×−2じゃ響かない／倍がけはミニゲームの結果に反映させて」

**Now.**
- 通常ルーレット（`RULES.normal`）：マイナスの枠を重くした（−5×3・−2×2・−1×2 → −10・−8・−6・−5×2・−4・−3。いちばん軽くても −3）。プラスの枠も、戻り率をそろえるために大きくした（×5×2・×6×3・×8・×14×2・×29。最大 ×21 → ×29）。アイテム・ジャックポット抜きの戻り率は 0.896（直前 0.897）。
- 倍がけ（`sugoroku-model.js`）：その回にゲーム（STOP・H&L などのミニゲーム、ブラックジャック・ダイスポーカー・チンチロ）が始まったら、そのゲームの結果も2倍になる。ミニゲームは払いが2倍（`bonusGain`、増える分は賭け額の10倍まで）、イベントゲームは勝ち負けの差額が2倍（`settle`、同じく10倍まで）。ゲームの画面の題に「倍がけ×2」が出て、倍がけを使った回の知らせは「ゲームの結果が2倍」になる。
- ルール・使い方ページの数字と説明を直した。

Tests: `tests/sugoroku-model.test.cjs`（新しい倍率、倍がけがミニゲームとイベントゲームの結果を2倍にする、増える分の上限）。

## 10.68.00.00 すごろくビンゴ：通常ルーレットの大きい当たりを小さくし、中くらいの当たりを増やした（最大 ×29 → ×18）

**What the owner said.** 「通常ルーレットの＋でかすぎん？ +10000ptまでふつうにいったよ？？」

**Cause.** 10.67 でマイナスを重くしたぶん、戻り率をそろえるために、プラスの枠の合計を大きくした。枠の数は少ないままだったので、いちばん大きい枠（×29）がとても大きくなっていた。通常ルーレット1回の最大は ×29（2,900pt。倍がけで +1,000 まで足されて 3,900pt）。1万ptまで行くのは、ボーナス（確変、×21〜×65 と8個のボール連続）や、ビンゴの賞金・ボールの重なり、倍がけとの組み合わせ。

**Now** (`RULES.normal`): プラスの合計は変えず、数を増やして1つ1つを小さくした。0の枠を6つ → 2つにして、4つをプラスに回した。×5×2・×6×3・×8・×14×2・×29 → ×3×3・×5×3・×7×3・×9×2・×12・×18。最大は ×18（1,800pt）。アイテム・ジャックポット抜きの戻り率は 0.898（直前 0.896）。
- あわせて、テストの「0の枠」を探す条件を、アイテムとボーナスの枠を除くようにした（枠の並びが変わっても動く）。

Tests: `tests/sugoroku-model.test.cjs`（新しい倍率）, `tests/sugoroku.smoke.cjs`（START通過の賞金の下限をマイナス10倍まで広げた）。

## 10.69.00.00 すごろくビンゴ：通常ルーレットのマイナスを大きく（−5〜−20倍）、全体の戻り率をガードを使った場合で測り直した

**What the owner said.** 「異様に×7とか×11になります／スーパーアクシデントがあってもガードがあるので、結局かなりプラスになる。だから普通のルーレットも、マイナスをかなり大きくしていいと思う」

**Cause.** これまでの戻り率の測り（アイテム・ジャックポット抜き 0.90）は、ガードを一度も使わない前提だった。ガードは、マイナスが出るたびに聞かれて使えるので、持っているときは大きいマイナスを防げる。測り直し（ガードを持っていれば、賭けの5倍以上のマイナス、ボール・アイテムのリセット、ヘルモードで使う）では、0.90 ではなく **1.23** だった（ジャックポットとアイテムの価値は別）。プレイヤーに大きく有利になっていた。

**Now** (`RULES.normal`): 通常ルーレットのマイナスを大きくした（−3〜−10倍 → −5・−6・−8・−10・−12・−15・−20倍の7枠）。プラスは数を保ったまま小さくした（×3×3・×5×3・×7×3・×9×2・×12・×18 → ×4×3・×6×3・×8×3・×10×2・×14・×18。13枠）。ガードを使った場合の戻り率（アイテム・ジャックポット抜き）は **0.85**（ガードを一度も使わない場合は 0.54）。ジャックポットの分とアイテムの価値を足すと、全体でだいたい 100% 前後になる見込み。
- 全体の戻り率を確かめるテストを、画面と同じ動き（ガードを持っていれば、大きいマイナスで使う。同じ乱数でやり直す）で測るようにした。
- 動きの確かめ（スモークテスト）で、ランダムに振る部分の練習チップを多めにした（−20倍が出ても、チップが空にならないように）。

Tests: `tests/sugoroku-model.test.cjs`（新しい倍率。全体の戻り率が 0.8〜1.0）, `tests/sugoroku.smoke.cjs`。

## 10.70.00.00 すごろくビンゴ：1回の増減を最大でも賭けの5倍（500pt）までにして、全体を見直した

**What the owner said.** 「通常ルーレットの振れ幅が大きすぎます。そもそもジャックポットで3000とかなのに、−1800とか動くのはやりすぎなので、最大でも500までにしましょう。全体的に見直してください」

**Cause.** 10.65〜10.69 で、アクシデント・スーパーアクシデント・ヘルモードの痛みを払うために、通常ルーレットのプラスを大きくし（最大 ×29）、マイナスも −20倍まで広げていた。ジャックポット（3,000pt〜）より1回の動きのほうが大きいことがあった。

**Now** (`RULES`):
- 通常ルーレット：マイナスは −5×2・−4・−3×2・−2×2（7枠）、プラスは ×3×4・×4×4・×5×5（13枠）。最大は ±5倍（500pt）。0の枠は2つ。
- アクシデント：−6 → −5 倍が最大（−5・−4・−3・−3・−3・−2・−2、3マス戻る、START、セーフ1、スーパー1）。
- スーパーアクシデント：−3・−4・−5×3、ボールリセット、アイテムリセット、セーフ、ラッキー、ヘルモード（−10〜−30倍をやめた）。
- 倍がけの増える分の上限（`x2Cap`）：賭けの10倍 → 5倍。
- ジャックポット（3,000pt）より大きくならないように、ほかの大きい当たりも上限を ×30 にした：ボーナス（確変）のホイール（×21〜×65 → ×8〜×30）、スペシャルボールのホイール（×50・×40 → ×30）、ビンゴルーレット（×50・×32 → ×30・×25）。
- 戻り率（アイテム・ジャックポット抜き、30万×5回の測り）：ガードを大きいマイナス（4倍以上）で使うとき **0.87**、一度も使わないとき 0.66。ジャックポットとアイテムの価値を足すと全体で 100% 前後になる見込み。

Tests: `tests/sugoroku-model.test.cjs`（新しい倍率と上限、全体の戻り率 0.7〜1.0）, `tests/sugoroku.smoke.cjs`（確変の払い 3,000、ビンゴの賞金の下限）。

## 10.71.00.00 ポーカーのコンピュータ戦では、ポイントを賭けられないようにした

**What the owner said.** 「ポーカーのコンピュータ戦はポイント掛けれないようにしてください」

**Before.** ログインしていてオンラインのとき、「コンピュータと対戦」は、はじめのチップが参加費（ポイント）で、1ハンドごとに勝ち負けがポイントへ反映された。

**Now** (`poker.js` `canStake`): コンピュータ戦は、ログインしていても、いつも練習チップで遊ぶ（ポイントは動かない）。ロビーは「練習チップで遊びます（ポイントは賭けません）。」「練習を始める」、卓の表示は「練習（ポイントは賭けません）」。ポイントが少なくても始められる。人どうしのテーブル（4桁の番号の卓）は今までどおりポイントを賭ける。

Tests: `tests/poker-computer-points.smoke.cjs`（ログインしていても練習チップ、ポイントが動かない、途中でやめてもポイントはそのまま、ポイントが少なくても始められる）。

## 10.72.00.00 すごろくビンゴ：ボーナス（chance／確変）を稼ぎすぎないように下げた

**What the owner said.** 「双六のバランスを調整してください。ジャックポットの難易度の割に chance は稼げすぎるし、バランスが崩れてます」

**Cause.** ボーナス（隠れた確変の枠から出る chance）は、1000回に約5回出るのに、1回の平均が約18倍（ボール8個の連続も含む）で、1回の平均がジャックポット（3,000pt〜）と同じ桁だった。ジャックポットは、ビンゴを作って、さらにルーレットで当てる必要があり、1000回に約1回しか出ない。

**Now** (`RULES.kakuhen`, `RULES.normal`): 確変のホイールを小さくした（×8〜×30・ボール8個の連続 → ×4〜×20・ボール4個の連続）。chance 1回の平均は、約18倍 → 約10倍（約1,000pt）。出る頻度は変えていない。戻り率（アイテム・ジャックポット抜き、ガードを使うとき）への寄与は 0.098 → 0.055。下がった分のうち 0.04 を、通常ルーレットのプラスの枠に戻した（×3×3・×4×4・×5×6 → ×3×2・×4×5・×5×6）。戻り率は 0.87 → 0.86（ガードを使わないとき 0.63）。LUCKY（スーパーアクシデントから出る確変）も同じ表を使うので、あわせて下がる。

Tests: `tests/sugoroku-model.test.cjs`（確変の倍率とボール4個の連続）, `tests/sugoroku.smoke.cjs`（確変の払い 2,000）。

## 10.73.00.00 すごろくビンゴ：全体のバランスの見直し（ヘルモードを1周に、通常ルーレットのプラスを下げる、連打ゲームの上限）

**What the owner said.** 「他のバランスも調整してください」

**What I looked at.** 戻り率（アイテム・ジャックポット抜き、ガードを使うとき）の内訳（1回あたり、賭けを1として）：通常ルーレット +0.63、アクシデント −0.41（その大半がヘルモード）、イベントゲーム +0.17、ミニゲーム +0.11、ボール（開いた番号）+0.10、アイテムの100pt +0.09、chance +0.055、そのほか。

**Problem.** ヘルモード（3周）が、全体の約19%の時間を占め（出ると平均62回続く）、その間は1回あたり −143pt、ふだんは +89pt という、極端な上下になっていた。ヘルモード1回の平均の損は約 −8,800pt（ジャックポットの3,000ptを大きく超える）。そのぶんを通常ルーレットのプラスで払っていた。

**Now.**
- ヘルモード（`RULES.hellLaps`）：3周 → 1周。時間の約5%、1回の平均の損は約 −3,900pt。
- 通常ルーレットのプラス（`RULES.normal`）：×3×2・×4×5・×5×6 → ×2×3・×3×5・×4×4・×5（合計 56 → 42）。マイナスはそのまま（−2〜−5倍）。最大は ±5倍のまま。
- 連打ゲーム（`RULES.games`）：連打は最大100回（1,000点）、連打EX は1回15点・最大100回（1,500点。以前は 3,000点。ビンゴルーレットの ×2 を入れても、ジャックポットの3,000ptを超えない）。
- 戻り率：ガードを使うとき 0.86（変わらず）、使わないとき 0.63 → 0.70。ふだんと事故の差が小さくなった。
- そのほか（イベントゲーム、ボールの払い、アイテム、ミニゲーム）は、内訳が小さいので、そのまま。

Tests: `tests/sugoroku-model.test.cjs`（ヘルモードの長さ、連打EXの点数）, `tests/sugoroku.smoke.cjs`（ヘルモードの表示は「あと1周」）。

## 10.74.00.00 すごろくビンゴ：ヘルモードを計算に入れずに、通常ルーレットを調整し直した

**What the owner said.** 「ヘルモードを加味しない形で調整してください」

**Why.** これまで通常ルーレットのプラスは、ヘルモードの損も払えるように大きくしてあった（そのぶん、ふだんは稼ぎやすく、ヘルモードで大きく減る）。ヘルモードは、おまけの罰として、計算に入れないことにした。

**Now** (`RULES.normal`): ヘルモードがない前提で、戻り率（アイテム・ジャックポット抜き、ガードを使うとき）が 0.84 になるように、プラスの枠を下げた（×2×3・×3×5・×4×4・×5 → ×2×6・×3×4・×4×3。合計 42 → 36）。マイナス（−2〜−5倍）のほうがプラス（+2〜+4倍）より強い。ヘルモード（1周）が加わると、実際の戻り率は 0.75 まで下がる（ガードを使わないときは 0.72 → 約 0.62）。ヘルモードの1周やほかの数字は、そのまま。

Tests: `tests/sugoroku-model.test.cjs`（新しい倍率。全体の戻り率の下限を 0.6 に）。

## 10.75.00.00 年代並べ替えで範囲（番号）を選べるように／単語カードの品詞の見つけ方を広げた

**What the owner said.** 「単語カードの動詞とか名詞が出なくなったらしい／年代別の並べ替えは範囲を指定できるように」

**年代並べ替え** (`term-order.js`): 開いたあと、最初に「範囲を選ぶ」の画面が出る。出題範囲（番号）を開始〜終了で選べる（はじめは単語帳の全部。前回選んだ範囲は、その単語帳のために端末へ覚える `aiglish_term_order_range_<単語帳>`）。「この範囲：n件（年・世紀・時代）」が出て、同じ種類で違うものが3つ以上ないと「並べ替えができません」と出て、はじめられない。終わったあとの結果の画面にも「範囲を変える」がある。モデルは `bounds`・`inRange`・`counts` を追加。

**品詞が出ない件 (単語カード)**: 手元では、品詞を持つ単語は今のコードで正しく出ることを確かめた（保存・読み込み・単語カードの描画、表と言い換え両方向）。直近の変更（用語モードや単語の入力フォーム）で品詞のコードは変わっていない。再現できなかったので、原因はまだ特定できていない。念のため、品詞の見つけ方を広げた（`game_core.js` `getFlashcardPartOfSpeech`）：「(動)」「【名詞】」「〔形〕」「動詞:」「v.t.」のように、かっこ・コロン・ドットがついていても見つける。`;` `；` 区切りも。

Tests: `tests/term-order.test.cjs`（範囲の関数）, `tests/term-order.smoke.cjs`（範囲の画面、開始できない範囲、範囲を変える、覚えている範囲）, `tests/pos-label.test.cjs`（品詞の書き方いろいろ）。

## 10.76.00.00 年代並べ替え：番号の範囲に加えて、年の範囲も選べるように

**What the owner said.** 「範囲はどちらもほしい（番号も年代も）」

**Now** (`term-order.js`): 「範囲を選ぶ」の画面に、番号の範囲のほかに、年の範囲（開始年〜終了年）を足した。年は、年そのもの、世紀・時代の場合は、そのはじまりの年で数える。はじめは、単語帳の全部（番号 最小〜最大、年 最小〜最大）。両方を使うと、両方に入るものだけが出る。「この範囲：n件」と、はじめられるかの判定は、両方を合わせたもので出す。選んだ範囲は、番号と年の両方を端末に覚える。モデルは `yearBounds`・`inYears` を追加。

Tests: `tests/term-order.test.cjs`（年の範囲の関数、両方の範囲を合わせる）, `tests/term-order.smoke.cjs`（年の入力の初期値、年で絞った件数、はじめられない年の範囲）。

## 10.77.00.00 単語帳：作成者の変更を、開いている人にも自動で届ける／追加した単語帳の形を初めからある単語帳に揃える

**What the owner said.** 「単語帳が2種類あります（初めからあるやつと追加するやつ）。仕様が変わるので初めからあるやつに揃えてください。単語帳の作成者が変更した内容は自動で他の人に反映させてください」

**Cause.** 配信された単語帳の変更は、アプリを開いたときにしか確認していなかった（開きっぱなしの人には届かない）。「みんなの単語帳」から追加したコピーの確認も6時間に1回だった。また、配信の単語帳を管理者が編集モードで保存した場合の `publishVocabEntryMaster` は、単語は書くが一覧の「更新印」を付けておらず、コピーを持つ人に気づかれないことがあった。公開単語帳から追加したコピーは、単語に直接つく品詞を捨てていて、配信の単語帳と形が違っていた。

**Now** (`library.js`): 開いている間、10分おきと、アプリが前面に戻ったとき、通信が戻ったときに、配信の一覧（1回の読み取り）と公開元の変更を確認する（コピーごとの公開元の確認は30分おき）。ゲスト、非表示中、オフライン、ゲーム中、クラウド上限での停止中は何も読まない。管理者の配信単語帳の保存でも更新印を付ける。公開単語帳から追加したコピーも、単語の品詞を配信の単語帳と同じ形で持つ。

Tests: `tests/shared-book-auto-refresh.smoke.cjs`（ゲスト・早すぎ・前面復帰・ゲーム中・停止中は読まない、更新印）, 既存の `shared-book-refresh` / `copy-follow` / `firestore-read-budget`。

## 10.78.00.00 すごろく ハイ＆ロー：「ぴったり」は予想した人だけの当たりに

**What the owner said.** 「ハイアンドローはぴったりになるかハイかローかを予想するんだよ？ ぴったりになったら確定で1000ちゃうわ」

**Cause.** 同じ数が出ると、HIGH・LOWどちらを選んでいても ×10（1000）が出ていた。予想の選択肢が2つしかなく、「ぴったり」を予想する場面がなかった。

**Now** (`sugoroku.js`): ボタンを HIGH / ぴったり / LOW の3つにした。HIGH・LOW は大小が当たれば ×1.25、同じ数が出たらはずれ。ぴったりは同じ数なら ×10、違えばはずれ。説明文と使い方ガイドも直した。払い戻しの数字（`sugoroku-model.js`）は変えていない。

Tests: `tests/sugoroku.smoke.cjs`（同じ数でHIGH＝はずれ、ぴったりで同じ数＝1000、ぴったりで違う数＝はずれ）。

## 10.79.00.00 すごろくビンゴ：ジャックポットを厚く、当たりやすく

**What the owner said.** 「ジャックポットの価値が薄い気がする。普段のルーレットが多すぎて、インフレしている。初めのポットを5000にしてオッズをあげるくらいでもいいかも？」

**Cause.** ジャックポットは最初が3000点で、ビンゴが揃ったときのルーレットの ×30（3000点）にビンゴ賞（700点）を足した額（3700点）より低く、当たってもうれしくなかった。当たる枠もルーレットの中で3/22で、1700回に1回ほどしか出なかった。

**Now**: JACKPOT の最初の額を 3,000 → 5,000 に（`casino-jackpot.js`）。ビンゴのルーレットのジャックポットと SUPER の枠を 3 → 4 に（`sugoroku-model.js`）。JACKPOT は約1700回に1回から約1200回に1回になる。ルーレットの ×12〜30 などの額は変えていない（全体の戻りは、ジャックポットを除いて約0.66）。

Tests: `tests/sugoroku-model.test.cjs`（枠の数）, `tests/casino.smoke.cjs`（最初の額）。

## 10.80.00.00 すごろくビンゴ：ふだんの払い戻し率を約0.9に整える

**What the owner said.** 「最後に全ての双六ビンゴのバランスをものすごく丁寧に確認してください。ヘルモードなどの低確率イベントを除いて、普段の賭けだと0.9くらいの変換率にしてください」

**Measured** (シミュレーション。3人が1枚のカードを共有し、1回100pt、1人あたり6万回。ガードはマイナスが賭けの4倍以上のときだけ使う。ミニゲームは普通の腕前、ハイ＆ローは当たりやすいほうを選ぶ（同じ数ははずれ）、イベントのカードゲームは簡単な方針。ヘルモードとジャックポットは除く): 直す前は **約0.745**。内訳（賭け1あたり）: ふつうのルーレットのプラス +0.70 / マイナス −0.40、アクシデント −0.20、ITEM の100pt +0.10、開いている番号のボール +0.087、確変 +0.053、イベントゲーム 約 +0.19、ミニゲーム 約 +0.10、ビンゴ 約 +0.08。ヘルモードがあると約0.09〜0.11低くなる。

**Changed** (`sugoroku-model.js`): ① ふつうのルーレット: ×2 を2枠減らして ×3 に、×3 を1枠減らして ×4 に（×2 が4枠、×3 が5枠、×4 が4枠。いちばん大きいプラスは今までと同じ ×4。マイナスの枠は変えていない）。② ITEM のルーレットのお金: 100pt → 150pt（説明文と使い方ガイドも直した）。開いている番号のボール（1.5倍）は、遊ぶ人数で大きく変わるので、今回は変えていない。

**After** (3人): ヘルモード・ジャックポットを除いて **約0.85**、ヘルモードを含めて約0.76。1人で遊ぶと約0.77、10人で約0.89。これは「ガードを大きいマイナスだけに使い、倍がけ・サイコロのアイテムを使わない」遊び方での数字。点検（Opus）の結果、倍がけを使うと +0.02〜0.03、カードを共有する人数が多いと +0.03 ほど上がり、ガードを全部のマイナスに使うと −0.04 になるので、実際の遊びでは約0.88〜0.93になる見込み。ジャックポットは別に、全員の賭けのポットから払われる。

**Known**: 倍がけを付けると、×4 の枠は 800pt（×4 の2倍）まで動く（倍がけは今までも、増減を2倍にして最大 賭けの5倍分を足す約束）。ビンゴルーレットの ×30 を2列同時に出すと 9000pt になり、ジャックポット（5000pt〜）より大きい。どちらも今回より前からのこと。

Tests: `tests/sugoroku-model.test.cjs`, `tests/sugoroku.smoke.cjs`（ITEM の払い戻し額）。

## 10.81.00.00 すごろくビンゴ：ビンゴしたあとのルーレットを2つに分ける

**What the owner said.** 「ビンゴルーレットの報酬は配分するみたいになってるけど、配分するものとしないもので2つルーレットを回しましょう。1つ目はビンゴしたことで回せるルーレット。700×○倍で1〜5倍のランダム。ボールの回数分分配するため、2倍が出たらボール1つにつき200ptってこと。2個目はビンゴボーナスルーレット。ジャックポット×2、スーパージャックポットチャンス、などなど10項目。列のボーナスは前者のみに影響。バランスはそんな調整しなくてもいいけど、なんかあれば調整して」

**Before.** 1列そろうと、ビンゴ賞金（700）が決まった額で配られ、そのあとに1つのルーレット（24枠）。このルーレットの倍率は半分だけ配られ、半分は揃えた人のものだった。2列同時・自分のボールだけの列のボーナスは、賞金とルーレットの倍率の両方にかかっていた。

**Now** (`sugoroku-model.js`, `sugoroku.js`): 1列そろうと、ルーレットが2回まわる。
1. **ビンゴルーレット（配る）**: 10枠、×1〜×5（×1 が6枠、×2・×3・×4・×5 が1枠ずつ）。ビンゴ賞金（700）にこの倍率をかけて、その列のボールの持ち主に、ボール1個につき 100×倍 ずつ（賭け額に応じて）配る。2列同時・自分のボールだけの列のボーナスは、この1つ目だけにかかる。
2. **ビンゴボーナス（揃えた人だけ）**: 10枠、ジャックポット×2（2回分）・ジャックポット・スーパージャックポットチャンス・ミニゲーム（10秒・連打・サイコロ・暗算）・×5・×10・×15。配らない。列のボーナスはかからない。ミニゲームの倍率は 2 → 1.5。スーパージャックポットチャンスの先のルーレット（もう一回で、このボーナスに戻る）は今まで通り。

**Balance** (測り方は 10.80.00.00 と同じ): 1列あたりの払い戻しが、これまでより約2割増えるので、ルーレットの倍率の偏り（×1 を多く）と、ボーナスの ×5/10/15・ミニゲーム 1.5倍で合わせた。ヘルモード・ジャックポットを除いた払い戻し率は、3人で約 0.86（直す前は約 0.85）。ジャックポットは、1列あたり約0.22回から約0.38回に増え（約1200回に1回 → 約680回に1回）、スーパージャックポットは約0.06回から約0.04回に減る（約4000回に1回 → 約6400回に1回）。

Tests: `tests/sugoroku-model.test.cjs`（2つのルーレットの枠、倍率ごとの配分、列のボーナスが1つ目だけ、ジャックポット×2）, `tests/sugoroku.smoke.cjs`, `tests/sugoroku-shared.smoke.cjs`（分け前の表、届く額）。

## 10.82.00.00 すごろくビンゴ：ビンゴボーナスの直し（ジャックポットは2枠、倍率を大きく）

**What the owner said.** 「ジャックポット×2は2回ってことじゃないです。2個作るってこと」「普通のルーレット（マス）で×4（400）もらえる時あるのにビンゴして500はしょぼくない？」

**Cause.** 10.81 で、「ジャックポット×2」を「ジャックポットを2回分もらう1枠」にしていた（本当は、ジャックポットの枠を2つ作る意味）。また、ビンゴボーナスの ×5 / ×10 / ×15 は、ふつうのマスの最大（×4）とほとんど変わらず、ビンゴのごほうびとして小さかった。

**Now** (`sugoroku-model.js`): ビンゴボーナスの10枠を、ジャックポット（2枠）・スーパージャックポットチャンス・ミニゲーム4種・×10 / ×20 / ×30 にした。「2回分」の仕組みは外した。ジャックポットは約1200回に1回（10.81 の前と同じ）、スーパージャックポットは約5600回に1回。払い戻し率（ヘルモード・ジャックポットを除く、3人）は約0.87（10.81 は約0.86）。

Tests: `tests/sugoroku-model.test.cjs`（ジャックポットが2枠、×10/20/30、列のボーナスは1つ目だけ）。

## 10.83.00.00 すごろくビンゴ：ふつうのマスのマイナスを最大 −4 に

**What the owner said.** 「双六ビンゴの−デカくない？」（どこが大きいかを聞いたところ、ふつうのマスの −4・−5。最大 −5 → −4 にする案を選んだ）

**Before.** ふつうのマスのルーレットは、−5 が2枠、−4 が1枠、−3 が2枠、−2 が2枠。1回で −500、倍がけを付けると −1000 まで動いた。

**Now** (`sugoroku-model.js`): −5 をなくして −4 を3枠にした（−4 が3枠、−3 が2枠、−2 が2枠）。マイナスが軽くなったぶん、プラスの ×4 を4枠から2枠に減らして ×3 に替え、払い戻し率を保った（ヘルモード・ジャックポットを除く、3人で約0.87のまま）。アクシデントのマスとスーパーアクシデントは変えていない（最大 −5 のまま）。ふつうのマスの説明を「−4〜+4倍」に直した。

Tests: `tests/sugoroku-model.test.cjs`。

## 10.84.00.00 すごろくビンゴ：ふつうのマスのルーレット1回の払い戻しを約0.95に

**What the owner said.** 「毎回バランス調整してるけど上手くいってない。普通のマス止まったところのルーレットだけで0.95くらいになるように調整してよ？」

**Measured** (ふつうのマスのルーレット1回分の平均。ガード・アイテムは使わない。3人が1枚のカードを共有するシミュレーション、8万回×3人): ボール1個の値打ちは 賭けの約1.6倍（開いている番号の1.5倍＋揃ったときの賞金・ルーレットを、ボール1個あたりに直したもの）。1回あたりの値打ち（賭けの何倍か）: ふつうの×の枠 −4×3・−3×2・−2×2・0×2・×2×4・×3×7・×4×2、ITEM×5（itemCash 1.5）、ボール×2（1.6）、STOP×2（0.75）、ハイ＆ロー×2（0.9）、ブラックジャック×2（0.93）、役のサイコロ×2（0.33）、チンチロ×2（1.02）、確変×1（2.5）。合計は **約0.907**。

**Changed** (`sugoroku-model.js`): ×2 を1枠 ×3 に、×3 を1枠 ×4 に（×2 が3枠、×3 が7枠、×4 が3枠）。マイナスの枠は変えていない。これで、ふつうのマスのルーレット1回は **約0.955**（シミュレーション4回で 0.948〜0.958）。

**Whole game** (3人、ガードはマイナスが賭けの4倍以上のときだけ使う): ヘルモード・ジャックポットを除いて約0.91、ヘルモードを含めて約0.80。ガードを使わないと、ヘルモードを含めた全体は約0.61まで下がる（ガードは1回あたり約0.15ぶん守っている）。

Tests: `tests/sugoroku-model.test.cjs`（「ふつうのマスのルーレットは単独で約0.95」の確認を追加。ふつうの×の枠を変えると、ここで外れに気づける）。

## 10.85.00.00 すごろくビンゴ：ふつうのマスのルーレットの ± を最大200（×2）に

**What the owner said.** 「普通のルーレットマスの＋−は多くて200くらいになるようにしましょう」

**Before.** ふつうのマスのルーレットは −4〜+4（最大400）。

**Now** (`sugoroku-model.js`): ふつうの×の枠（22枠）を −2 が4枠、−1 が1枠、0 が2枠、+1 が2枠、+1.5 が4枠、+2 が9枠にした。どの枠も ±2 より大きく動かない（倍がけでも ±400まで）。ITEM、ボール、STOP、ハイ＆ロー、カードゲーム、確変の枠は今まで通り（確変・ゲーム・ボールは大きく動く）。ルーレット全体の払い戻しは、前回と同じく **約0.95**（測り直し 0.952〜0.957）になるように組んだ。範囲を ±2 に絞ると、プラスの枠が多くなる（プラス15枠、マイナス5枠）。

**Whole game** (3人、ガードあり): ヘルモード・ジャックポットを除いて約0.92、ヘルモードを含めて約0.87。ふつうのマスの最大のマイナスが −2 になり、ガードが「賭けの4倍以上」のアクシデントなどに回るので、前回（約0.91）より少し高い。

Tests: `tests/sugoroku-model.test.cjs`（ふつうの枠が ±2 まで、ふつうのマスのルーレットが約0.95）, `tests/sugoroku.smoke.cjs`（ガードの確認額）。

## 10.86.00.00 すごろくビンゴ：ビンゴカードの大きさが変わらないように

**What the owner said.** 「ビンゴのカードの大きさが何故か変わる時があります」

**Cause.** カードの幅は、画面の高さからカードの下の部分（アイテムの列、出目（ぴったり）を選ぶ列、いっしょに遊んでいる人、勉強のヒント、ヘルモードの札）の高さを引いた残りで決めていて、画面を更新するたびに測り直していた。そのため、これらの列が出たり消えたりするたびに、カードが大きくなったり小さくなったりした（たとえば「ぴったり」を押すと出目の列が出て、カードが縮んだ）。

**Now** (`sugoroku.js`): カードの大きさを測るとき、出たり消えたりする列を「全部出ているもの」として数える（描かれる前に戻すので、見た目には出ない）。列が空のときも、そこが使う高さ（アイテム30px、出目30px、人の列2行、ヒント1行、ヘルモードの札）を確保して測る。これでカードの大きさは、今出ている列に関係なく一定になり、画面の大きさを変えたとき（回転など）だけ変わる。そのぶん、カードは前より少し小さくなる（出目の列などのぶん）。

Tests: `tests/sugoroku-card-size.smoke.cjs`（アイテム・出目の列・ヘルモードの札が出入りしてもカードの幅が同じ、画面が低くなると小さくなり、はみ出さない）, 既存の `tests/sugoroku.smoke.cjs`（1画面に収まる確認）。

## 10.87.00.00 すごろくビンゴ：カードの下半分が欠けてマスがつぶれる（スマホ）

**What the owner said.** （スクリーンショット）「こうなってる」 — カードの縦が半分ほどに切れて、数字のマスが重なり、下に何もない空きができている（iPhone）。

**Cause (not reproduced here).** 手元の Chromium では、同じ大きさの画面（393×852）でカードは正方形で崩れなかった。スマホの Safari では、カードの高さを「マスの縦横比（aspect-ratio）と、高さを決めない行」から出していたので、カードの幅を後から変えたとき（画面を開いたあとに大きさを合わせ直すとき）に、行の高さを計算し直し損ねて、行が半分ほどに縮み、はみ出た下半分がスライダーで切れた、と考えている。

**Now** (`sugoroku.css`): カードの高さを、マスではなく **カード自身の縦横比（正方形）** で決めた（`aspect-ratio: 1/1`）。行は `repeat(7, minmax(0,1fr))` で、カードの高さを7等分する。スライダーも正方形にして、カードが全部見えるようにした。マスは縦横比に頼らず、行・列の大きさに合わせて丸くなる。これで、カードの高さは幅だけで決まり、行の計算に左右されない。

**Also.** 10.86 のとおり、カードの大きさは、アイテムの列・出目の列・いっしょに遊んでいる人・勉強のヒント・ヘルモードの札が出入りしても変わらない。そのぶん、背の低い画面（iPhone SE など）では、いつもその列の分を空けるので、カードは前より小さくなる（375×667 で 188px）。背の高い画面（393×852 など）は、カードの幅いっぱい（361px）で、影響はない。

Tests: `tests/sugoroku-card-size.smoke.cjs`（カードは正方形、スライダーも同じ高さ、マスは丸い、最後の行がカードの中にある）。

## 10.88.00.00 カジノ：勉強で賭けられるポイントを 1分100pt → 1分60pt（1秒1pt）に

**What the owner said.** 「勉強によるカジノのできるポイントを1分100から1分60ptに下げましょう（1秒1pt）」

**Before.** その日に測った勉強時間（手入力は除く）の「分」ごとに100pt（全ゲーム合計）まで賭けられた。秒は切り捨てで、59秒では0pt。

**Now** (`casino.js`): 勉強時間の「秒」ごとに1pt（1分で60pt）まで賭けられる。秒まで数えるので、90秒の勉強なら90pt、59秒なら59pt。持ち越し（次の日は全部、2日前は半分、…5日で消える）、古い日から使う順番、カジノ・ポーカー共通の上限は今まで通り。画面の説明は「勉強1秒につき1pt（1分で60pt）まで」、「あとN分勉強すると賭けられます」は、足りない分を60pt/分で数える（すごろくの1回100ptなら、まったく勉強していないと「あと2分」）。「ポイントの説明」（`study-points-ui.js`）と使い方ガイドも直した。

Tests: `tests/casino-carryover.smoke.cjs`（60pt/分で持ち越しの計算を全部やり直し、90秒＝90pt・59秒＝59pt を追加）, `tests/casino.smoke.cjs`, `tests/sugoroku-shared.smoke.cjs`。

## 10.89.00.00 ユーザー一覧とポイントの貸し借りを、開いている間はリアルタイムに

**What the owner said.** 「フレンドとのトークとか変更がリアルタイムでできるようにして」（調べたあと、「フレンド一覧と『いまオンライン』」「ポイントの貸し借りの一覧」「ユーザーとのトーク画面」をリアルタイムに、と選んだ）

**Before.** グループのトークは、もともとリアルタイム。ユーザー一覧（フレンドと「オンライン」）は、5分に1回の更新で、ポイントの貸し借りの一覧（相手からの依頼・返済・トークの新しい発言）は10分に1回しか確認していなかった。開いている1対1のトーク画面は、もともと開いている間はリアルタイム。

**Now** (`people.js`, `point-loans.js`): (1) ユーザータブを表示している間だけ、直近20分以内に更新した人（最大40人）をリスナーで見て、オンラインの人が増える・名前や画像が変わる・退会するのを、そのまま画面に反映する（「オンライン」「N分前」は30秒ごとに描き直す）。タブを離れる・アプリが背面に行く・クラウド上限で停止中は止める。アプリを前面に戻したときは、すぐ「最後に見た時刻」を書き込む（5分に1回まで）。(2) ポイントの貸し借りの一覧（自分用の1文書）を、アプリが前面にある間リスナーで見て、変更が来たら、その内容から受け取りを進める（追加の読取なし。2つの変更が重なっても順番に1つずつ）。10分ごとの確認は予備として残す。読取の考え方は `docs/firestore-read-budget.md` に追記した。

**Not changed.** フレンドとの1対1のチャット画面は、今のアプリには無いので、作っていない（グループのトークとポイントの貸し借りのトークが、それにあたる）。オンラインの目安（5分ごとの更新、15分以内）はそのまま。

Tests: `tests/live-updates.smoke.cjs`（一覧を見ている間だけ追いかける、人が出たら「オンライン」にすぐ出る、離れると止まる、貸し借りの変更で追加の読取なしに受け取りが進む、背面では止まる）, 既存の `people`, `people-recent`, `point-loans`, `firestore-read-budget`。

## 10.90.00.00 トークの新着を、どの画面にいても小さなお知らせで出す

**What the owner said.** 「フレンドとの1対1チャットあるくね」→「リアルタイムにしてほしい」（10.89 では、1対1のチャット＝ユーザーを押して開くトーク画面は無い、と取り違えていた。トーク画面はもともとあり、開いている間はリアルタイム。足りなかったのは、別の画面にいるときの新着の知らせ）

**Before.** 10.89 で、トークの新着はアプリが前面にある間すぐ届くようになったが、画面に出るお知らせはポイントの受け取りだけで、メッセージやお願いだけが来たときは、一覧の「新着」の印が出るだけだった。

**Now** (`point-loans.js`): 相手のメッセージ・お願い（借りたい・もらいたい・返してほしい）・貸し出しの提案が届くと、どの画面にいても小さなお知らせが出る（「エーさん：こんにちは」「エーさんから お願いが届きました」「エーさんから 貸し出しの提案が届きました」）。その相手のトーク画面を開いているときは、画面に出ているので、お知らせは出さない。古いものは出さない（前回見た時刻、または10分前より新しいものだけ。起動直後に昔のトークが全部出ない）。1回に出るのは最新の3件まで。お知らせのための追加の読取はない（受け取りの処理が、もともとその記録を読んでいる）。

Tests: `tests/live-updates.smoke.cjs`（相手のメッセージで「エーさん：こんにちは」が出る、開いているトークの相手には出ない）。

## 10.91.00.00 すごろくビンゴ：まとめて振るボタン

**What the owner said.** 「双六ビンゴで一回一回ルーレット、サイコロ振るのがめんどくさいらしいのでまとめてボタンを追加します。1〜○回を選択で振れてミニゲームなどの選択系は溜めて連続でできるようにしてください」

**Now** (`sugoroku.js`, `sugoroku-model.js`): サイコロの横に「まとめて」ボタン。押すと回数を選ぶ画面（−/＋、スライダー、5・10・最大）が出て、2〜20回（持っているポイントと、今日の勉強で賭けられる分までに限る）をまとめて振る。1回ごとに今まで通り賭けを払い、保存する。サイコロとルーレットは素早く進み、ビンゴ・ジャックポットが出た回だけ、ふつうの速さで見せる。アイテムは使わない。ガードは、賭けの4倍以上のマイナス、ボールやアイテムが消える、ヘルモードのときだけ、聞かずに自動で使う（小さいマイナスには使わない）。ミニゲームは今まで通り順番に並び（`state.bonus`）、イベントのカードゲーム（ブラックジャック・サイコロ・チンチロ）は、新しい待ち行列（`state.queue`）に入れ、振り終わったあとに、1つずつ続けて遊ぶ。振り終わると、合計・ビンゴ・ジャックポット・待っているゲームの数を見せる。

**Safety.** (Opus の点検から) 待ち行列は、閉じても残り（クラウドにもすぐ保存。`gate` に入れた）、次に開いたときに続きから遊ぶ。待っている間は、まとめてでない1回も振れない（ゲームを飛ばして損を止めることはできない）。まとめて振る途中は、1回ごとに残りを見直し、待っているゲーム1つにつき賭けの2倍を取っておく（ダブルやゾロ目で賭け以上に失うため）。ジャックポットの受け取りを待っているときは、そこで止める。読み込んだ待ち行列は、知っているゲームと整数の賭けだけに掃除する（`upgrade`）。

Tests: `tests/sugoroku-model.test.cjs`（まとめて振る：ミニゲームが待っていても振れる、カードゲームは待ち行列へ、順番に出す、決済は自分の賭けで、読み込んだ行列の掃除）, `tests/sugoroku-batch.smoke.cjs`（回数の選択、3回振る、待ち行列、閉じても続く、ポイントで回数が決まる）。

## 10.92.00.00 すごろくビンゴ：カードの大きさを前の（大きい）ほうに戻す

**What the owner said.** （スクリーンショット）「前のビンゴカードサイズにしてください。カード小さいです」

**Cause.** 10.86 で、カードの大きさを一定にするために、出たり消えたりする列（アイテム・出目・いっしょに遊んでいる人・勉強のヒント・ヘルモードの札）を、いつも空けて測っていた。そのぶんカードが小さくなり、画面の下に使っていない空きができた（375×667 で 188px）。

**Now** (`sugoroku.js`): カードの大きさは、その時に出ている列だけを数えて、画面が許す限り大きくする（10.86 より前と同じ）。375×667 で 328px、393×852 で 361px（幅いっぱい）。10.87 の「カードの高さを幅だけで決める」（スマホでマスがつぶれる件）は、そのまま残してある。

Tests: `tests/sugoroku-card-size.smoke.cjs`（背の高い画面で幅いっぱい、出目の列・ヘルモード中も正方形のまま、低い画面で小さくなってはみ出さない）。

## 10.93.00.00 トークのスタンプ（作る・売る・買う・使う）と、トークの見た目をLINE風に

**What the owner said.** 「トークで使うスタンプを追加したい。画像を追加したら使えるように。スタンプの追加は誰でもできて、販売もできる。値段の設定は作った人ができる。運営は販売の停止、削除ができる。買った人はいつでもトークで使える。LINEみたいなUIに。トークの背景もアプリの背景に準じて」（作り方は「1つの画像＝1つのスタンプ」「運営が止めたスタンプは、買った人は使い続けられる／削除は使えなくなる」「まず1対1のトーク」とした。変えたいときは言ってほしい）

**Data** (`stamps-model.js`, `stamps.js`, `point-loans.js`): `stamps/{id}` = 名前・値段・作った人・状態（on 販売中 / paused 作った人が休止 / stopped 運営が停止 / deleted 削除）・売れた数（画像は入れない）。`stampImages/{id}` = 画像（192px以内、36,000文字以内のデータURL。`<img>` にだけ使う）。`users/{id}/stampBox/main` = 使えるスタンプのid。トークの1行は `{kind:"stamp", stamp:id}`（画像は入れない。1行は小さいまま。メッセージと同じ150件の枠に数える）。

**Buying** (`PointLoans.buyStamp`) は1つの取引: スタンプ・買う人のポイントと箱・作った人のアカウント・2人の記録を読み、ポイントは買う人の財布から出て、作った人への「あげる」（メモ「スタンプ「名前」」）として記録に入る（作った人は、ふつうの「あげる」と同じく、自分で受け取る＝他人の財布は書かない）。箱にスタンプが入り、売れた数が1増える。値段が見せた額から変わっていたら断る。自分のスタンプ・持っているもの・販売中でないもの・作った人のアカウントが無いものは買えない。0ptは「あげる」を作らず、箱に入れるだけ。ポイントが増える仕組みではない（買う人から作った人へ動くだけ）。

**Making and managing.** 画像を選ぶ→名前・値段（0〜10,000の整数）・「自分で作った画像（または使っていい画像）です」にチェック。WebP→（できなければPNG）→小さく→JPEG の順で、36,000文字以内に収める。1分に1個まで、1人20個まで。作った人は、値段を変える・販売をやめる／再開ができる（運営が止めたものは変えられない）。運営（管理者パスワードのあとの `window.isAdmin`）は、停止／再開／削除ができる。削除は、状態を deleted にして画像を消す。**払われたポイントは戻らない**（他人の財布は書けないため）。戻したいときは、運営の手作業（運営からの「引く」`grant(...,"charge")`）になる。通報ボタンは `stampReports/{id}` に記録し、運営のストアに「通報 n件」と出る。

**Talk UI** (`study-points.css`): 入力欄に「☺」（持っているスタンプの一覧と「ストア」）。相手の最初の1行の横に相手のアイコン（LINEと同じ）。トークの背景は、アプリの背景画像（`--app-background-image`）を暗くしたもの。ヘッダーと入力欄は半透明。一覧の最後の行は「スタンプ」と出る。`stamp` の行は、お知らせ（「エーさん：スタンプ」）と一覧の「新着」にも数える。

**Reads.** ストアの1ページは20件（メタデータだけ。画像は見えたときに1件ずつ）。画像は端末に最大40枚、スタンプのデータは10分、持っているスタンプの一覧は5分、使い回す。トークのスタンプは、10分ごとに状態（削除されていないか）を見直す。

**Account deletion** (`admin-players.js`): 作ったスタンプを deleted にして画像を消し、箱を消し、トークの相手側に残る本人のスタンプの行も消す。

**Known.** 古いバージョンのアプリは、スタンプの行を「0pt」のカードとして出す。画像の使用権の確認は、自己申告（チェック）と通報・運営の削除による。Firestore のルールは開いているので、これらの確認は端末側のものになる。

Tests: `tests/stamps-model.test.cjs`（作る・掃除する・id と画像の安全・買える条件と理由・スタンプの行とメッセージの枠・ポイントの記録が押し出されない）, `tests/stamps.smoke.cjs`（作る・画像は別の文書・値段が変わると断る・2回押しても1回・作った人が1度だけ受け取る・トークで送って相手に見える・値段を変える・運営だけが止める・止めても買った人は使える・削除で画像が消え使えない・通報）。

## 10.94.00.00 スタンプ：運営の許可・費用（値段と同額）・編集・文字ツール

**What the owner said.** 「販売前に運営からの許可を取得するのと、許可された後に製作者に指定した販売額と同額を費用として請求してほしい。作ったスタンプを作者は編集できるように、システムで文字を入れれるようにしてほしい（フォント、色、配置を自由に作れる）」

**Approval** (`stamps-model.js`, `stamps.js`, `point-loans.js`): 新しいスタンプは `pending`（審査待ち）で始まり、作った人と運営にだけ見える（ほかの人のストア・トレイ・トークには出ない。トークの行は「使えません」）。運営は「承認」か「却下（理由つき）」。作った人は「取り下げ」もできる。運営の「販売を再開」は、止めたものを戻すだけで、承認の代わりにはならない（`moderate` は pending を `on` にできない。`change` も承認前は on/paused に切り替えられない）。（10.101 から、運営は自分で作ったスタンプも承認できる。）

**Fee: 後ではなく、出すときに預かる。** 「承認のあとに請求」だと、請求の前にポイントを使い切られて取りっぱぐれる（運営側からは相手の財布を直接引けない）。そこで、審査に出す時に、作った人の端末で、1つの取引として値段と同額を財布から引き、運営あての「あげる」（誰も受け取らない種類）として記録し、スタンプに `feeHeld` を持つ。承認すると `feePaid` になって費用として確定。却下・取り下げ・削除では `feeHeld` を運営からの「もらった」（gift）として1回だけ返す。承認のときにポイントは動かない。足りないとき・記録がいっぱいのときは、その場でわかるメッセージで断る。

**Edit.** 名前の変更と「払った額以下の値段」は、すぐ反映・費用なし（値段を下げても `feePaid` は下がらないので、払った額まで戻すのは無料）。画像・文字を変える、または払った額より高い値段にすると、もう一度審査（`review: "pending"`）。差額だけ預かる。確認中も、承認済みの内容（今の値段・画像）で販売を続ける。新しい画像は `stampDrafts/{id}`（画像・土台・文字の設計）に置き、承認のときに `stampImages/{id}` へ移して `imageV` を1上げる（端末の画像キャッシュは `imageV` が違えば読み直す）。確認中は、変更も二重の取り下げ以外できない。運営が止めた・削除したスタンプは編集できない。

**Old stamps.** この版より前に作った（販売中・休止・停止の）スタンプは、`feePaid` が無いので、今の値段を払い済みとみなす（`clean()`）。なので、既存のスタンプの値段を下げて戻すのも、上げなければ無料。

**Text editor** (`stamp-editor.js`): 192px のキャンバスに、土台の画像（なくてもよい）＋背景色＋文字3つまで。フォントは `stamps-model.js` の `FONTS`（ゴシック・明朝・丸ゴシック・ふとい・手書き風・等幅。端末にある字体なのでオフラインでも使える）から選ぶだけ。色・ふちの色は `#rrggbb` のみ、大きさ10〜96、ふち0〜12、かたむき±180、位置0〜1。`cleanDesign()` が読み込み・保存の両方でこの範囲に直す（編集で開き直せるように、設計と土台の画像は別に保存。トークが読むのは完成した画像だけ）。書き出しは WebP→PNG→JPEG（背景は白）で、36,000文字に収まるまで小さくする。

**Admin** : ストアの上に「審査待ち N件」（`status == pending` と `review == pending` の2つの問い合わせ。新しいスタンプに埋もれない）。アカウント削除（`admin-players.js`）は、下書きも消す。預かっていた費用は、本人のアカウントがもう無いので返さない。

Tests: `tests/stamps-model.test.cjs`（pending の見え方・費用の計算・編集の計画・文字の設計の範囲）, `tests/stamps.smoke.cjs`（文字つきで作る→費用が引かれる→ほかの人に見えない・買えない→作った人も承認できない→運営が承認で画像が移る→2回承認しても何も起きない→却下で費用が1回だけ戻る→高い値段は差額を預かって旧値段で販売→確認中は変えられない→下げるのは無料）。

**Known.** Firestore のルールは開いているので、承認・費用はこの端末側のチェックによる（運営の画面からしか承認できないが、改造した端末なら破れる）。

## 10.95.00.00 トーク：送信取り消し

**What the owner said.** 「送信取り消しも欲しい」

**Now.** 自分が送ったメッセージ・スタンプをタップ →「送信を取り消す」→ 確認 → 中身（文章・スタンプのid）を消して、同じ場所に `unsent` の行だけ残す（自分には「送信を取り消しました」、相手には「相手が送信を取り消しました」。一覧の最後の行も同じ）。`PointLoansModel.unsend`（自分の行だけ。ポイントの記録・頼みごと・相手の行は取り消せない。2回目は何も起きない）と `PointLoans.unsend`（1つの取引。2人の受信箱にも知らせる）。`unsent` は通知の対象外で、メッセージの枠（150）に数える。取り消しの時間制限は付けていない。

**Known.** 相手がすでに画面で読んだり、通知を見たりしたものは、見られている。相手の端末の画面は、次に記録を読み込んだ時（トークを開いている間は、いつもの更新の時）に変わる。

Tests: `tests/stamps-model.test.cjs`（自分の行だけ・中身が残らない・お金は不可・元の記録を変えない）, `tests/stamps.smoke.cjs`（タップ→確認→取り消し、相手に表示、相手は取り消せない）。

## 10.96.00.00 スタンプ：編集画面を使いやすく／長方形の画像が縮まない／作る費用の表示

**What the owner said.** 「スタンプの編集画面が使いにくい。画像の形が長方形だと縮んで見える。作る費用として販売価格を支払う形でお願いします」

**Editor** (`stamp-editor.js`, `study-points.css`): プレビューを画面の上に固定（スマホで下の設定を触っても絵が見える。透明な所は市松模様）。編集中の文字には点線の枠。順番は「文字 → 絵と背景 → 名前と値段」。よく使う設定（文字・フォント・色・大きさ）だけを出し、ふち・かたむき・位置は「くわしく」に畳んだ。ボタン・スライダーを指で押しやすい大きさに。

**Shape.** 絵は、土台の画像と同じ縦横の比（長い辺が192px。細長すぎるものは1:3まで）で作る。以前は192×192の正方形に収めていたので、長方形の画像は小さく縮み、上下か左右に余白ができていた。画像がなければ正方形。トークでは、縦横の比のまま表示する（`.talk-stamp img` は幅・高さを自動に）。文字の位置は縦横の割合で持つので、前に作った設計はそのまま開ける。

**Fee wording.** 動きは10.94のまま（審査に出す時に値段と同額を引き、承認で費用として確定、却下・取り下げで全額戻る）。画面の文は「作る費用として、販売価格と同じ ○pt を支払います（今すぐ引かれます）」にした。

Tests: `tests/stamps.smoke.cjs`（縦横の比の計算：200×100→192×96、100×300→64×192、正方形、なし）。

## 10.97.00.00 スタンプ：編集した文字が、ほかの人にいつ見えるかをはっきりさせる

**What the owner said.** 「他のユーザーに編集した文字とかが反映されてないかも」

**Checked.** 取引の流れ自体は正しい（承認で新しい絵が `stampImages` に入り `imageV` が上がる。ほかの人は `imageV` が変わると読み直す）。テストで確認: 承認前は、ほかの人は承認済みの絵のまま／承認後に新しい絵になる。見えなかった理由は2つ。(1) 絵・文字の変更は運営の承認が要り、承認まで、ほかの人には今までの絵が見える（作った人だけ、審査中の絵を自分の画面で見るので、反映されたように見える）。(2) 承認のあとも、ほかの人の端末はスタンプのデータを10分間使い回していた。

**Now.** スタンプのデータの使い回しを10分→2分に短縮（承認された絵・名前が2分以内に届く）。ストアのカードと、編集後の画面に「承認されるまで、ほかの人には今までの絵・値段のまま見えます」と出す。トークでは、審査中の絵を見ている作った人のスタンプに説明（title）を付けた。

Tests: `tests/stamps.smoke.cjs`（承認前は承認済みの絵のまま・画像の文書は変わらない／承認後に新しい絵・`imageV` 2）。

## 10.98.00.00 スタンプ：買ったのに使えない人がいる件（読み込みの失敗で消えない・読み込み直す）

**What the owner said.** 「スタンプ買ったけど反映されないユーザーもいるらしい」

**Checked.** 買う取引（財布・箱・作った人への記録・売れた数）は1つの取引で、途中まで進むことはない。見えなくなりうる所は読み込みの側にあった。(1) トレイは、持っているスタンプごとにデータを読み、**1回でも読み込みに失敗する（電波・クラウドの上限・一瞬の不調）と、そのスタンプをトレイから黙って外していた**。(2) 画像が「なかった」という結果を、アプリを開き直すまで覚えていた。同じ状況を、買ったスタンプのデータの読み込みを失敗させるテストで確認。

**Now** (`stamps.js`): データを読めなかったスタンプも、トレイには出す（自分の持ち物なので、削除済みかどうかが分からなくても隠さない。絵は別に読む）。画像が無かった結果は1分で忘れて読み直す。トレイに「読み込み直す」ボタン（端末にある、スタンプのデータ・画像・持っている一覧を消して、最初から読む）。

**Known.** アプリが古いままの端末（古い版が残っている）では、新しい動きにならない。アプリを開き直す／更新すると直る。原因がこれらで無い場合は、ユーザーとスタンプを教えてもらえれば調べる。

Tests: `tests/stamps.smoke.cjs`（データの読み込みが失敗しても買ったスタンプがトレイに出る／「読み込み直す」で絵が出る）。

## 10.99.00.00 スタンプ：運営が、ほかの人のスタンプを見て承認できない

**What the owner said.** 「運営からの許可の、他の人のスタンプが見れない」

**Cause.** 運営の権限（`window.isAdmin`）は、管理者ツールのダイアログを開いている間（と、単語帳の編集モード中）だけ有効で、閉じると false に戻る。スタンプのストアは、トークの「☺ → ストア」から開くので、その時の運営は、ふつうのユーザーと同じ扱いになり、審査待ち・承認・却下・停止・削除が出なかった。

**Now** (`admin-players.js`): 管理者ツールに「スタンプの審査・管理」ボタン。押すと、管理者ツールを開いたまま（権限が有効なまま）ストアが開き、上に「審査待ち N件」、各カードに「承認／却下（理由つき）／停止／削除」が出る。トークから開くストアは、これまでどおりふつうのユーザーの見え方。

**Known.** 権限は管理者ツールを閉じると切れる（ほかの運営操作と同じ）。承認・却下のあとは、ストアが開き直って一覧が更新される。

Tests: `tests/admin-players.smoke.cjs`（ボタンを押すと、権限が有効な状態でストアが開く）。

## 10.100.00.00 トーク：送ったあとに最新の行から外れる件／スタンプの作成・審査の画面

**What the owner said.** 「トークで何か送った後に最新のところからスクロールが外れるのを直してほしい。スタンプ作成、承認のUIを改良してほしい」

**Scroll** (`point-loans.js`). 原因: 送ったあとに、スタンプの絵が遅れて読み込まれたり、スタンプの一覧や「＋」が閉じて、トークの長さが変わると、最新の行が画面の外になる（その場で一度だけ下に動かすだけだった）。今: 一番下にいる間は、絵の読み込み・一覧が閉じる・キーボードで長さが変わるたびに、下に追いかける。メッセージ・スタンプを送ったときは、必ず一番下へ。読んでいる人が自分で上にスクロールしたら（指・ホイール・キー）、追いかけるのをやめる（ページ側の動きや、ブラウザが勝手にずらした動きでは、その状態を変えない）。Test: `tests/stamps.smoke.cjs`（長いトークでメッセージを送る→スタンプを送って絵が読み込まれても、一番下との差が4px以内）。

**Store** (`stamps.js`). タブ: 「ストア」（ほかの人が売っているもの。販売中が8件出るまで、ページを続けて読む。新しい20件が審査待ちばかりでも埋もれない）／「自分のスタンプ」（自分のものを、状態つきで。審査待ち・却下・販売中が、「審査に出す → 運営が確認 → 販売中」の3段で見える）／運営だけ「審査待ち（N）」（入ると最初に開く）。作った直後は「自分のスタンプ」が開く。

**Review screen** (運営). 1件ずつ大きく: 絵（透明は市松）・名前・作った人・値段（変更なら「50pt → 80pt」）・預かっている費用・新規か変更か・通報の数。「承認する」「却下する（費用は返します）」と、却下の理由の選択肢（ほかの人の絵・不適切・文字が読めない・迷惑）＋自由入力。終わると次の1件へ、全部終わるとストアにもどる。「あとで（次へ）」「一覧にもどる」。以前の、一覧のボタン＋入力ダイアログは、「確認する（運営）」に置き換え。

**Editor** (`stamp-editor.js`). 「トークでの見え方」の小さなプレビュー、文字のスタイル5種のワンタップ（フォント・色・ふちをまとめて）。ボタン・入力欄の色を、画面に合わせた（以前は白いまま）。

Tests: `tests/stamps.smoke.cjs`（タブ・自分のスタンプの3段・審査待ちタブから確認画面→承認→「全部確認しました」）。

## 10.101.00.00 スタンプ：運営が、自分で作ったスタンプを承認できない

**What the owner said.** 「あと自分で作ったスタンプ承認できん」

**Cause.** 10.94 で「自分のスタンプは承認できない」の決まりを入れていた（運営が自分のものを通さないため）。運営ご本人がスタンプを作る使い方だと、誰も承認できなくなっていた。

**Now** (`point-loans.js`). 運営の権限があれば、自分のスタンプも承認できる（権限の確認は、これまでどおり）。費用は、ふつうの人と同じく、審査に出す時に引かれる。

Tests: `tests/stamps.smoke.cjs`（運営が自分のスタンプを作って承認 → 販売中）。

## 10.102.00.00 ホーム：「今日の学習」カード（続きから／苦手復習へ1回で）

**What the owner and I decided.** 提案（「今日の勉強の次の一手ボタン」と「間違えた単語の自動復習」）のうち、調べたところ、苦手復習（前の日までに×・△を付けた意味を4択で出し直す）と、単語カードの途中から再開は、すでにあった。ただ入口が、単語帳 → 本をタップ → 学習方法、の奥にあり、再開は単語カードの設定画面の中だった。そこで、新しい復習を作るのではなく、入口をホームに出した。

**Now** (`today-study.js`, `style.css`, `learning-sessions.js`). 単語帳一覧の上に「今日の学習」カード（いま使っている単語帳の名前つき）: ①「単語カードを続きから（i / n）」（途中の記録があるとき。なければ「単語カードを始める」で、従来の設定画面）②「苦手復習（N）」（Nは、この端末に保存された理解度から数えた、今日の対象の意味の数。0なら押せず「今日はありません」。読み込み中は「読み込み中…」）③「ほかの勉強方法」（従来の学習方法の一覧）。単語帳を使っていない／一覧に無いときは出さない。`window.FlashResume`（`info`・`resume`）を learning-sessions.js に出した。新しい保存データ・クラウドの読み取りは無い（端末の保存だけを読む）。

**Known.** Nは端末の保存から数えるので、単語帳の中身が編集されて単語の署名が変わった単語などは、開くと数が少なくなることがある（そのときは、苦手復習の画面が「今日はありません」と案内する）。

Tests: `tests/today-study.smoke.cjs`（カードの表示・苦手復習の数が3・苦手復習が開く・ほかの勉強方法が開く・途中の記録で「続きから（2 / 4）」・0件で押せない・単語帳が無ければ出ない）。

## 10.103.00.00 UI：押しにくい小さなボタンを、指で押せる大きさに

**What the owner said.** 「UIの改善をしてください」

**Checked.** 主な6つのタブ（単語帳・リーダー・ユーザー・勉強時間・ランキング・カジノ）を 320px と 390px 幅で撮影し、ボタン・リンクの大きさとはみ出しを機械的に調べた。横にはみ出す所と、ブラウザ標準の白いボタンは無かった。一方、押しにくい小さな操作が見つかった: 上のポイント表示（高さ28px）、ランキングの「学習／ポイント／カジノ」の切替（26px）、ランキング更新（28px）、勉強時間の「更新」（24px）・「この日の時間を編集」（24px）、ランキングの見出し（「全順位を見る」、12px）、単語帳・リーダーのボタン（32〜33px）。（カジノのルール説明は、すでに各ゲームの下に「〜の遊び方」としてあった。）

**Now** (`style.css` の末尾). それぞれ高さ 36〜40px 程度に（見出しは、余白で押せる範囲を広げ、見た目の位置はほぼ同じ）。レイアウトは崩れない（撮影で確認）。ランキングの、カジノのゲーム切替（ポーカー…）は、「1画面に収める」作りなので、わざと細いままにした（`tests/casino-ranking.smoke.cjs` が守っている）。

Tests: `tests/tap-targets.smoke.cjs`（320・390px で、これらのボタンが小さくなっていないこと、横スクロールが出ないこと）。

## 10.104.00.00 スタンプ：購入がうまくいかない件（反映前のポイント・混み合い・分かりにくい失敗の表示）

**What the owner said.** 「スタンプの購入がうまくいかないらしい」（具体的な画面の文言は、まだ聞けていない）

**Checked.** 購入は1つの取引で、途中までは進まない。失敗しうる所を調べた。(1) **勉強で得たポイントは、まず端末に「未同期」として記録され、あとでクラウドに反映される。購入はクラウドの所持ポイントを見るので、反映前だと、表示より少なく見えて「ポイントが足りません」になる**（`StudyPoints.flush` が購入の前に呼ばれていなかった）。(2) 人気のスタンプを何人かが同時に買うと、取引が「aborted」で終わることがある（Firestore が自動で数回やり直すが、それでも失敗する時がある）。(3) 失敗の表示がコード（`aborted` など）や英語のままのことがある。(4) 「もう一度押すと買う」の2回目の押し直しが、4秒で元に戻っていた（ゆっくり押すと、いつまでも買えない）。

**Now** (`point-loans.js`, `stamps.js`). 値段が0より大きいとき、購入の前に `StudyPoints.flush`（最大6秒待つ。失敗しても進む）で、未反映のポイントを送る。「aborted」は最大2回、間をあけてやり直す。失敗は、日本語で次の行動が分かる文に直す（混み合い／通信できない／許可されていない／クラウドの利用上限）。2回目の押し直しを、10秒まで待つようにし、1回目を押したときに「○○を △pt で買います。もう一度押すと買えます。」と出す。

**Known.** 本当の原因が上のどれでもないときは、画面に出た文言か、ユーザーとスタンプが分かれば調べられる。

Tests: `tests/stamps.smoke.cjs`（クラウドが10ptでも、購入前の反映で買える／混み合い1回で1度やり直して買えた／通信エラーの文言）。

## 10.105.00.00 リーダーの本棚が保存されていない件（容量がいっぱいのときに黙って失敗していた）

**What the owner said.** 「本棚が保存されてないです」（どの操作のあとか、どの端末かは、まだ聞けていない）

**Checked.** リーダーの「本棚」は、端末の保存（`myBookshelf`・`myFolders`）と、全体のバックアップ（ログイン中は、変更の1.5秒後）に入る。再起動や別端末での復元は、`tests/reader-save.smoke.cjs` が守っている。見つけたのは、保存の書き込み（`persist()`）が、端末の容量がいっぱいで失敗しても、**何も言わずに握りつぶし、画面は「保存しました」と出していた**こと。解析結果（`aiAnalysisData`）は大きく、本棚が増えると容量を使う。また、10.93 で入れたスタンプの画像キャッシュ（端末に最大40枚、約1.4MB）も、同じ端末の容量を使っていた。

**Now** (`reader-shelf.js`, `stamps.js`). 書き込みに失敗したら、(1) 端末に残していたスタンプの画像キャッシュを手放して、もう一度書く（スタンプは、また必要な時にクラウドから読み直す）。(2) それでも入らなければ、解析結果をのぞいて文章だけを保存し、「解析結果は、端末の容量がいっぱいで保存できませんでした」と知らせる（メモリとクラウドのバックアップには、解析結果のまま残る）。(3) 文章も入らなければ、「端末には保存できませんでした。ログインしていれば、クラウドのバックアップには保存します」と出し、「保存しました」とは出さない。スタンプの画像キャッシュは、最大40枚→24枚（約0.9MB）に減らした。

**Known.** 「本棚が保存されない」の原因が、容量以外（別のアカウントでの復元など）のときは、この変更では直らない。そのときは、どの操作のあとか（保存した直後に無い／アプリを開き直すと無い／別の端末で無い）が分かれば、調べられる。

Tests: `tests/reader-shelf-full.smoke.cjs`（容量がいっぱいを再現: 小さい文章は全部保存／大きな解析は文章だけ＋説明／スタンプの画像を手放すと入る／全く入らないときは「保存しました」と出さない）。

## 10.106.00.00 カジノ：落ち着いた、おしゃれな動き（アニメーション）

**What the owner said.** 「カジノ内のゲームやあらゆる動作にアニメーションをつけてください。素朴なやつじゃなくておしゃれで大人な感じ」

**Before.** 動きはあったが、「ポンと弾む」作り（`cubic-bezier(.2,1.5,.4,1)` の行き過ぎ、スケールの飛び出し、丸い粒の放射）。ダイスポーカーのダイスには、動きがまったく無かった（`is-rolling` のCSSが無い）。

**Now** (`casino-motion.css`, `casino-motion.js`。カジノ・ポーカー・大富豪・すごろくの CSS の後に読む。動きは `prefers-reduced-motion: no-preference` の時だけ。変化は transform / opacity / filter のみ)。決まり: ゆっくり止まる曲線・行き過ぎない・ぼかし→くっきりの登場・金色の光が通り過ぎる・ひとつずつ時間差で。
- **画面**: カジノ・ポーカー・大富豪の画面が、暗がりからせり上がる（ぼかし→くっきり）。ヘッダーの下に金色の細い線が左から引かれる。
- **ロビー**: ゲームのカードが、1枚ずつ時間差で現れる。カードは、触れると少し浮き、金色の光が一度通る（押すと沈む）。ジャックポットの数字に、9秒に一度、光が流れる。
- **ボタン**: 押すと沈み、色や光がなめらかに変わる。主ボタンに、6.5秒に一度、薄い光が通る。
- **カード**: 山から滑ってきて、静かに止まり、面に光が一度走る。
- **ダイス**: 放り上げ→回って→静かに止まる（1つずつ時間差）。おすすめのダイスは、そのあとに淡く光る。
- **結果**: 勝ちの行に金色の光が横切り、小さな金の粒が舞う（弾むスケールは無し）。負けは静かに現れる。
- **所持チップ**: 数字は今までどおり変わる（光るだけ。弾まない）。変化の量が、数字のそばに「+250」（金）「−100」（くすんだ赤）と浮かんで消える。数字の文字は書き換えない（`casino-motion.js` は表示を足すだけ）。
- **ルーレット**: 回転の止まり方を、本物のように、長く減速するカーブに。
- 既存のキーフレームのうち、行き過ぎのあるもの（`cs-deal` `cs-win` `cs-burst` `pkPop` `pkBump` `pktPop` `sg-pop` `sg-ballpop` `df-rise` ほか）は、同じ名前で、弾まない形に描き直した。

**Known.** 閉じる時の動きは付けていない（閉じると、すぐに消える。テストが「すぐ消える」ことを前提にしているため）。ポーカー・大富豪・すごろくは、画面が上がる動きと、上の「弾まない」描き直しまで（ゲームごとの細かい動きは、これからの調整）。

**Changed on purpose.** 以前は「チンチロ／ダイスに、投げるアニメーションは付けない（数字をすぐ見せる）」と決めていて、`tests/notices.smoke.cjs` がそれを確かめていた。今回の「あらゆる動作にアニメーション」のご要望に合わせて、動きを付けた（出目は最初から正しく、動きは見た目だけ）。そのテストは、新しい方針に更新した。

Tests: `tests/casino-motion.smoke.cjs`（ロビーのカードが時間差で現れる／画面が上がる／ダイスが転がる／変化量が浮かぶ／数字の文字は数字のまま／「動きを減らす」設定では、これらが一切動かない）。

## 10.107.00.00 すごろくビンゴ：ふつうのマスのルーレットで「勝てすぎる」件（戻り 0.95 → 0.90）

**What the owner said.** 「普通のマスのルーレットの+-の数は同じにしてください。勝てすぎます」

**Checked.** ふつうのマスのルーレット（40マス）のうち、ふつうの倍率のマスは22個: プラス15個（+1が2・+1.5が4・+2が9）、マイナス5個（−2が4・−1が1）、0が2個。残り18個は、ボール・アイテム・ミニゲーム・確変など、何かが始まるマス（その価値の合計は 21.06）。ふつうのマスの倍率の合計は +17、全体で 38.06 / 40 = 0.95。

**Why not the same number of + and −.** プラスとマイナスを同じ数（10個ずつ）にすると、倍率の合計が 17 から 3〜8 に下がり、ルーレットの戻りが約 0.95 → 0.62〜0.73 まで落ちる（始まるマスの価値だけでは 0.53）。オーナーに聞いたところ、数は同じにしない（今のままの数で、勝てすぎる分を直す）ことになった。

**Now** (`sugoroku-model.js`). プラスの +2 のマス 9個 → 5個、+1.5 のマス 4個 → 8個（マス数は同じ。+2 を 4つ、+1.5 に）。倍率の合計 17 → 15、ルーレットの戻り 0.95 → **約 0.90**（36.06 / 40 = 0.9015）。マイナスのマスは変えていない。ふつうのマスの最大（±2倍）も同じ。

**Known.** ゲーム全体の戻り（ボール・ビンゴ・ジャックポットを含む）は、これに応じて、同じ割合ほど下がる。強すぎ・弱すぎのときは、`N(2, 5)` と `N(1.5, 8)` の数で調整できる（1個動かすと約0.0125）。

Tests: `tests/sugoroku-model.test.cjs`（ふつうのマスのルーレットが 0.88〜0.92 の戻り）。

## 10.108.00.00 アプリ全体の動き（第1段階）: 動きの仕組みと、触ったときの反応

**What the owner said.** 「あらゆる動作（ボタンとかメニュー開くのとか）に、おしゃれなWebサイトにあるアニメーションをつけてください。計画を立てて、なるべく高品質に」 → 計画は `docs/ui-motion-plan.md`（Opus のレビューを反映）。5段階で、順に出す。これは第1段階。

**Mode** (`index.html` の head の小さなスクリプト, `app-motion.js`). `<html data-motion>`: `full`（おしゃれ・標準）／`calm`（控えめ: 時間が短く、光なし）／`off`／`test`。最初の描画の前に決める。端末の「動きを減らす」がオンなら、選んでいても必ず `off`（設定は押せない）。選ばなければ `full`。**自動操作のブラウザ（Playwright）は、頼まなければ `test`（動きなし）**: 位置や大きさを測るテストが、動いている最中の値を拾わないため。動きを確かめるテストは `localStorage.aiglish_motion = "full"` で頼む。設定は、サイドバーのメニューの「画面の動き：○○」（押すたびに、おしゃれ→控えめ→なし。設定の画面は、1画面に収める作りで、行を足せなかったため、メニューに置いた）。`aiglish_motion` に保存。`full` / `calm` 以外では、カジノの動きの層（`casino-motion.css`）も止める（リンクを無効化）。

**Touch feedback** (`app-motion.css`, `full` / `calm` のときだけ). 個別のプロパティ（`scale` / `translate`）を使うので、自分の `transform` を持つボタン（中央寄せ・回転など）を乱さない。
- すべてのボタン: 押すと少し沈む（`scale: .968`）。触れると、少し明るくなる（`full`・マウスのとき）。ヘッダーのボタンは、淡く光る。キーボードのフォーカスの輪が、なめらかに出る。
- 入力欄: フォーカスで、枠が温まり、柔らかい光が広がる（`full`）。
- カード・リスト（`.card` `.textbook-list-item` `.stamps-card` ほか）: マウスを乗せると、少し浮く（`translate`）。
- 既存のクラスにある `transition` は、そのまま（こちらは、より弱い優先度）。

**Not done yet.** 画面の切り替え・下のナビ・サイドバーの暗幕（第2段階）、ダイアログ・トースト（第3段階）、リストの登場・読み込み中（第4段階）、仕上げ（第5段階）。

Tests: `tests/app-motion.smoke.cjs`（頼まなければ test でカジノの層も止まる／full で触った反応が付く／calm・off の設定が変わって保存され、再起動後も残る／端末の「動きを減らす」で、full を選んでいても off で、設定は押せない）。`tests/casino-motion.smoke.cjs` は、`full` を頼むように直した。

## 10.109.00.00 アプリ全体の動き（第2段階）: 画面の切り替え・下のナビ・サイドバー

**What the owner said.** 「計画通りにお願いします」（`docs/ui-motion-plan.md` の第2段階）

**Now** (`app-motion.css`, `app-motion.js`。`full` / `calm` のときだけ。`off`・`test` では、従来どおり)。
- **タブの切り替え**: 新しい画面が、透明度だけでふわっと現れる（画面全体に transform / filter を付けると、中の `position:fixed` の要素がいっしょに動くため、画面そのものは opacity のみ。`fill-mode: backwards` で、終わったあとは何も残らない）。最初の6つのブロックは、少しずつ時間差で、右から左へ（並びの前後に合わせて、`data-am-dir` = next / prev）、少し上がりながら現れる。カジノのタブ（`#view-casino`）は、固定の画面で、自分のブロックを動かしているので、対象外。同じタブを押し直しても、動きは再開しない。
- **下のナビ**: 選ばれた項目の下に、柔らかい光のピルが滑って移る（1つの要素を `transform` だけで動かす。位置は、切り替えのとき、ウィンドウが変わったときに1回だけ測る）。選ばれたアイコンは、少し持ち上がる（`full` では淡く光る）。最初の位置は、すぐに置き、滑りは2回目から。
- **サイドバー**: 暗幕が、なめらかに現れて消える（アプリは暗幕の `display` を直接切り替えるので、`toggleSidebar` を包んで `<body>` に `am-sidebar-open` を付け、CSS で `opacity` / `visibility` を動かす）。メニューの項目が、上から順に時間差で入ってくる。`calm` では、暗幕のぼかしを外す。

**Not done yet.** ダイアログ・トースト（第3段階）、リストの登場・読み込み中（第4段階）、仕上げ（第5段階）。

Tests: `tests/app-motion.smoke.cjs` に追加（画面の切り替えの向きと動き・カジノのタブは対象外・ピルが項目に合わせて動く・暗幕のクラスと透明度と見え方・項目の動き・`off` では従来どおり暗幕を `display` で切り替え、タブの動きは無い）。

## 10.110.00.00 アプリ全体の動き（第3段階）: ダイアログ・トースト・ポイント表示

**What the owner said.** 「寝るので計画通り進めてください。めっちゃハイクオリティにお願いします」（`docs/ui-motion-plan.md` の第3段階）

**Now** (`app-motion.css`, `app-motion.js`。`full` / `calm` のときだけ)。
- **ダイアログの登場**: 暗がりからせり上がる（透明度と、わずかな大きさ `scale .955 → 1`。大きなものにぼかしは付けない。中央寄せの `margin:auto` のダイアログに `translate` は付けない）。対象は、`menu-dialog`（プロフィール・設定）・`library-editor-dialog`・`app-alert`・`book-study-menu`・`background-picker-dialog`・`book-flashcard-dialog`・`study-points-dialog`（ポイント・お知らせ・トーク）・`stamps-dialog`・`weak-review-screen`。以前から動きのあった2つ（`menu-dialog` `library-editor-dialog`）も、同じ動きに揃えた。画面の下から出る `talk-sheet` は、下から滑り上がる。暗幕（`::backdrop`）は、透明度だけで、なじむ（ぼかしは動かさない）。`fill-mode: backwards` なので、終わったあとに `scale` が残らない（残ると、中の固定表示を巻き込む）。**閉じる動きは付けない**（閉じた直後に消すコードが多いため）。
- **トースト**: アプリのトーストはインラインのスタイルで、CSS では動かせないので、`full` / `calm` の間は `app-motion.js` が、クラス（`am-toast`）で描く。同じ置き場所（`#toastHost`）・同じ色・同じ2.2秒、同時に最大3つ。ぼかしの中から滑り降りて現れ、下の細い線が残り時間を数え、上へ溶けて消える（`animationend`、念のためタイマーでも片づく）。`off` / `test` では、従来のトースト。
- **ヘッダーのポイント**: 増えると金色に淡く光り、減るとくすむ（`full`）。数字の文字は書き換えず、クラスだけ付ける。

**Not done yet.** リスト・カードの登場、読み込み中の表示（第4段階）、仕上げ（第5段階）。

Tests: `tests/app-motion.smoke.cjs` に追加（`app-alert` と設定のダイアログの登場と暗幕の動き／終わったあとに `scale` が残らない／トーストが3つまで・クラス・自然に消える／ポイントの増減でクラスが付き、数字は変わらない／`off` では従来のトースト）。

## 10.111.00.00 アプリ全体の動き（第4段階）: リストの登場・読み込み中・進捗バー

**What the owner said.** 「寝るので計画通り進めてください。めっちゃハイクオリティにお願いします」（`docs/ui-motion-plan.md` の第4段階）

**Now** (`app-motion.css`, `app-motion.js`。`full` / `calm` のときだけ。「読み込み中」の光は `full` だけ)。
- **リスト・カードの登場**（ユーザー一覧 `.people-row`・グループ `.group-list-row`・ポイントの記録の相手 `.loans-person`・スタンプ `.stamps-card`）: **どこかへ行った直後**（タブの切り替え・ダイアログが開いた直後の0.9秒）に出た行だけが、画面に入ったところから、1行ずつ時間差（最大8行、45msずつ）で、少し上がりながら現れる（`IntersectionObserver`。画面の外の行は、スクロールで見えるまで待つ。4秒たっても見られなければ、そのまま出す）。**ほかのとき（クラウドの更新で一覧が描き直されたとき）は、動かさない**（数秒ごとに繰り返されないように）。行の `am-wait`（隠す）→ `am-go`（動き）→ 終わったら何も残らない（キーフレームに `to` が無いので、薄く表示している行も、そのまま薄い）。単語帳の行（`.textbook-list-item`）は、もとの動きがあるので対象外。
- **読み込み中**（「読み込み中」「確かめています」「取得しています」「準備しています」ほか、短い文字だけの行）: 文字に、ゆっくり光が流れる（文字そのものは書き換えない。文が変わったら止まる。画面が隠れている間は止める）。
- **進捗バー**（単語帳の理解度のバー）: 左から、なめらかに伸びる。

**Not done yet.** 仕上げ（第5段階: 全体の見直し・軽さ・ガイド）。

Tests: `tests/app-motion.smoke.cjs` に追加（タブを移った直後に出した行が、画面の外のものは待ち、見えたものは動く／1秒あとに出した行は動かさない／読み込み中の行に光が付き、文が変わると消える／進捗バーの動き／`off` では光なし）。

## 10.112.00.00 アプリ全体の動き（第5段階）: 仕上げ — 控えめの見直し・自動の控えめ・軽さ

**What the owner said.** 「寝るので計画通り進めてください。めっちゃハイクオリティにお願いします」（`docs/ui-motion-plan.md` の最後の段階）

**Now** (`app-motion.css`, `app-motion.js`, `casino-motion.css`)。
- **画面いっぱいの要素にぼかしを付けない**: カジノ・ポーカー・大富豪の画面の登場（`cm-screen-in`）から、ぼかしを外した（画面と同じ大きさの要素に `filter: blur` の動きを付けると、古い端末で重い）。ぼかしは、小さな要素（カード・数字・トースト）だけ。
- **「控えめ」は、同じ動きを、ぼかしと光なしで**: カジノのロビーのカード・ヘッダー、カードの配られ方、勝ちの行、トーストが、ぼかし無しの版（`cm-reveal-calm` `cs-deal-calm` `cs-rise-calm` `am-toast-in-calm`）になり、光が通る動き（カードのハイライト・勝ちの行の光・主ボタンの光・ジャックポットの光）はなくなる。
- **ずっと続く光は、画面が隠れたら止める**（ジャックポットの数字・主ボタンの光・トーストの細い線。`html.am-hidden`）。
- **端末が重いと、自動で「控えめ」に**（`app-motion.js`）: アプリを開いてから最初の数回の画面移動・ダイアログの登場のあいだ、フレームの長さを見る。遅いフレーム（48ms超）が4割を超える窓が2回続いたら、その日（そのセッション）は「控えめ」で続ける。**保存はしない**（選んだ設定は変えない）。**自分で「おしゃれ」を選んだ人には、何もしない**。
- 使い方ガイド: 「画面の動き」に、自動の控えめの説明を足した。計画書（`docs/ui-motion-plan.md`）に、進み具合と、計画から変えたところを書いた。

**Known.** 動きの速さ・光の強さは、`app-motion.css` の上の変数（`--am-fast` `--am-base` `--am-slow`）と、各キーフレームで調整できる。ダイアログの閉じる動きは付けていない（閉じた直後に消すコードが多いため）。

Tests: `tests/app-motion.smoke.cjs` に追加（画面の登場にぼかしがない／控えめの版の動き名と光の `display: none`／CPUを40倍遅くすると、何も選んでいない人は「控えめ」になり保存は変わらない／「おしゃれ」を選んだ人は変わらない）。

## 10.113.00.00 緊急: 単語帳の単語と意味が見えない（動きの「読み込み中の光」が文字を透明にしたまま）

**What the owner said.** （単語帳の画面のスクリーンショット）「みえねぇよ」 — 単語（follow）・意味・ボタンの文字が、暗くぼやけて、ほとんど読めない。

**Cause.** 10.111 で入れた「読み込み中の光」（`.am-loading`）は、文字を透明（`-webkit-text-fill-color: transparent`）にして、背景のグラデーションを文字の形に切り抜いて流す作り。単語帳の中身の入れ物（`word-row-container`）には、最初に「読み込み中…」の文字があり、光が付いた。そのあと、入れ物の中に単語のカードが描かれても（文字ではなく要素が追加された）、光が外れなかった。透明の指定は、子の要素に引き継がれるので、中の単語・意味の文字が全部、透明になり、影（`text-shadow`）だけが残って、暗くぼやけて見えた。標準の動き（`full`）は、ほとんどの人の既定なので、広く起きていた。

**Now** (`app-motion.js`, `app-motion.css`). (1) 光が付いている要素に、何かが追加・削除されたら、すぐ判定し直す（中身が入ったら、すぐ外す）。(2) 念のため、光の中の要素は、自分の色（`currentColor`）で描く（`.am-loading *`）ので、たとえ光が残っても、文字は透明にならない。

**反省.** 10.111 のテストは、光の付け外しだけを見ていて、単語帳の実際の画面で、文字が読めるかは見ていなかった。今回、実際の単語帳の画面で「文字が透明でない」ことを確かめるテストを足した。

Tests: `tests/app-motion.smoke.cjs`（「読み込み中」の箱に中身が入ったら光が外れ、中の文字の色が白のまま／光を無理に付けても中は透明にならない／動きを `full` にした単語帳の画面で、光が付いた要素も透明な文字も無く、単語が3つ出ている）。

## 10.114.00.00 スタンプ：購入できない件（原因が画面に出るように）

**What the owner said.** 「スタンプ購入できない」（画面に出た文言は、まだ聞けていない）

**Checked.** 動きの層（10.108〜10.113）を「動きあり（`full`）」にした状態で、購入のテスト（別のユーザーが買う → ポイントが動く → 箱に入る → 二重に買えない）を通して確かめた。通る。手元（Chromium）では再現しない。iPhone（WebKit）や、クラウドの状態（利用上限・通信）による可能性があるが、画面の文言が無いと決められない。

**Now** (`point-loans.js`, `stamps.js`). (1) 失敗の文の最後に、原因のコードを付ける（例: 「…もう一度お試しください。（コード: aborted）」）。ユーザーの報告から、本当の原因が分かるように。(2) 失敗の内容は、この端末にも残す（`localStorage.aiglish_last_stamp_error` = 時刻・コード・メッセージ・画面に出した文）。(3) 2回目の押下のあと、「購入しています…（数秒かかることがあります）」と出す（購入前に、未反映のポイントを送るので、数秒かかることがあり、何も起きないように見えていた可能性がある）。

**Known.** 原因が確定したら、その原因を直す。クラウドの利用上限（`resource-exhausted`）なら、購入だけでなく、ほかのクラウドへの保存も止まるので、別の対応（読み取りの削減）が必要。

Tests: `tests/stamps.smoke.cjs`（失敗の文が通信エラーの案内を含む。コードは、文の最後に付く）。


## 10.115.00.00 すごろくビンゴ：ミニゲームを勝率6.5割で数え直し、ふつうのマスのルーレットを下げた

**What the owner said.** 「すごろくビンゴのミニゲームは勝率6.5割と換算してルーレットマスのルーレットの調整しよう／勝てすぎる」

**Cause.** ルーレットの払い戻し（約0.90）は、ミニゲームの枠を「シミュレーションのボットの成績」（STOP 0.75、ハイ＆ロー 0.9、ブラックジャック 0.93、役のサイコロ 0.33、チンチロ 1.02）で数えていた。実際のプレイヤーはもっと勝つので、ゲームの枠は数えていたより多く払っていた。

**Now** (`sugoroku-model.js`): ゲームの枠を勝率65%で数える（STOP：勝ちは ×2 か ×0.75 の中間 1.375 → 0.89、ハイ＆ロー：×1.25 → 0.81、カードゲーム3種：勝ちは ×2 → 1.3）。この数え方だとルーレットは約0.985になるので、ふつうの ×1.5 の枠を1つ −2 にした（−2 が5枠、×1.5 が7枠）。ルーレット全体は約 **0.898** に戻る。1枠動かすと約0.0125（0.5 刻みなら約0.006）動く。

**Not changed.** ミニゲーム自体の配当（STOP、ハイ＆ロー、カードゲーム）と、ボール・ITEM・確変の枠。勝率65%は数え方の約束で、ゲームの勝ちやすさは変えていない。

Tests: `tests/sugoroku-model.test.cjs`（ふつうのマスのルーレットが0.88〜0.92。ゲームの枠は勝率65%で数える）。

## 10.116.00.00 画面の動き：端末の「動きを減らす」でも、控えめな動きは出す

**What the owner said.** 「アニメーションがないです。タブ開いたりボタン押したり。簡潔なアニメーションでオシャレになるようにしてください」

**Cause (likely, not seen on the device).** 10.108 から、端末の「動きを減らす」がオンだと、画面の動きは必ず「なし」になり、設定も押せなかった。この設定をオンにしている端末では、タブやボタンの動きがまったく出ていなかった。

**Now** (`index.html` の head, `app-motion.js`). 動きを選んでいなければ、「動きを減らす」の端末は **「控えめ」**（短く、ぼかしと光なしの、静かな動き）になる。サイドバーの「画面の動き」はロックせず、「なし」を選べば止められる。「おしゃれ」を選んだ人は、端末の設定にかかわらず「おしゃれ」。カジノの層は今まで通り、端末の「動きを減らす」では動かない。

**Not changed.** 「なし」を選んだ人は動かないまま。自動操作のブラウザは今まで通り「test」。

Tests: `tests/app-motion.smoke.cjs`（動きを減らす端末は、選ぶまで「控えめ」で押せる／「なし」を選べば止まる／「おしゃれ」を選べばおしゃれ）。

## 10.117.00.00 背景：運営が追加・削除できる（管理者ツール）

**What the owner said.** 「今までは背景を元々入れてたけど管理者権限で追加、削除できるようにしたいです。元々あるやつは任せる」

**Before.** アプリに入っている背景（`assets/` の画像9枚）しかなく、増やすにはコードを変えるしかなかった。みんなで共有する背景の仕組み（`BackgroundCatalog`、Firestore の `shared/backgrounds`）は残っていたが、運営が使う画面がなかった（以前の画面は取り除かれていた）。

**Now** (`admin-players.js`, `style.css`). 管理者ツールに **「背景の追加・削除」** のボタンを足した。押すと、共有の背景の一覧（小さな写真と削除ボタン）と「背景を追加」ボタンが出る。写真を選ぶと（複数可）、長辺1400px・JPEG に縮め（1MBを超えるときは1100px まで下げる）、一覧用の小さな画像と一緒に `BackgroundCatalog.publish` で登録する。登録した背景は、全員の背景の選択に出る。削除は2回押す（1回目は確認）で、全員から消える。最大12枚（今までの上限のまま）。アプリに入っている背景（元からあるもの）は、この画面には出さず、変えない。管理者の権利は管理者ツールを開いている間だけなので、この画面もそこから開き、管理者ツールを閉じると一緒に閉じる。権利がないときは、登録も削除も断る。

**Not changed.** 選ぶ側の画面、各自の選択の保存、`BackgroundCatalog` の中身（取り合い対策、削除の記録）。

Tests: `tests/admin-backgrounds.smoke.cjs`（パスワード前はボタンなし／写真2枚の追加／削除は2回押し／管理者ツールを閉じると閉じる／権利がないと断る）。登録・削除の通信そのものは既存の `tests/shared-backgrounds.smoke.cjs`。

## 10.118.00.00 長文解析：「問題を追加」で、英文に基づいて問題を解いて解説する

**What the owner said.** 「長文解析の機能に問題をつけたら、長文に基づいて解いて解説してくれる機能をつけてほしい。問題を追加というボタンを長文貼り付けの下に追加して、貼り付けたら解いてもらえるように。解析後の画面のUIは任せます。全体的にUIは周りに馴染む感じで」

**Now** (`index.html`, `reader-questions.js` 新規, `reader.js`, `app.js`, `style.css`).
- **入力**: 英文の貼り付け欄のすぐ下に「問題を追加」のボタン。押すと問題を貼り付ける欄（選択肢もいっしょに）が開く。「解析する」を押すと、英文の解析のあとに、問題を解く。貼り付けた問題は、押したあと欄を空にして閉じる（次の英文に前の問題が付かないように）。「クリア」でも空になる。
- **解く**（`ReaderQuestions.solve`）: 英文と問題を Gemini（今までと同じ `gemini-2.5-flash` → `gemini-flash-latest`、混み合い・上限・失敗の言葉も今までと同じ）に渡す。決まりは「答えは英文に書かれていることだけで決める。英文から決められないときは、そう書く」。問題ごとに、答え（選択肢の記号）、理由、本文の根拠（英文からそのまま抜き出した部分と和訳）、すべての選択肢の○×と理由を返す。1回の通信で、最大20問、問題の文字は6000字まで。
- **出す**: 解析した画面の、英文の下（全文の和訳の上）に「問題の解説」のカード。答えは目立つ枠、根拠は左線つきの引用、選択肢は○（緑）×（赤）。既存のカード・紫の枠・文字の色に合わせた。問題がない英文には、同じカードに「問題を貼り付けると解説します」と入力欄（あとから追加できる）。失敗したときは理由と「もう一度解く」。「問題を入れ直す」「問題を消す」もある。
- **残す**: 問題と解説は、この端末の `aiglish_reader_questions` に、英文ごとに最大30件。履歴・本棚から同じ英文を開くと、AIに聞き直さずにそのまま出る。バックアップ（クラウドの保存）には、まだ含めていない（別の端末には出ない）。

**Not changed.** 英文の解析そのもの、本棚・履歴の保存の形。

Tests: `tests/reader-questions.smoke.cjs`（ボタンが英文と「解析する」の間／問題が解析のあとに解かれ、答え・根拠・選択肢の○×が出る／入力欄が空になる／同じ英文はAIに聞き直さない／別の英文であとから追加／失敗の表示と再試行／問題を消す）。

## 10.119.00.00 長文解析：「問題を追加」を、解析と同じ1回の通信で解く

**What the owner said.** 「一度の解析でやり切ることはできたりしない？ 使用量抑えたいから」

**Before.** 問題を付けて解析すると、Gemini への通信が2回かかった（英文の解析、そのあと問題を解く別の通信）。Geminiの無料枠は回数に上限があるので、1回で足りるならそのほうがよい。

**Now** (`reader.js`, `reader-questions.js`, `app.js`). 問題があるときは、解析の通信に問題も入れて、同じ返事の中の `questionAnswers` に答え・理由・本文の根拠・選択肢の○×を返してもらう（返事の形も、解く決まりの文も、別の通信のときと同じものを使う）。答えは解析の結果とは別に、英文ごとの保存（`aiglish_reader_questions`）へ移し、履歴や本棚の解析結果（`aiAnalysisData`）には入れない。**問題を付けた解析は、1回の通信で終わる。**
- 返事に答えが入っていなかったとき（AIが飛ばしたとき）だけ、これまでどおり別の通信で解く。
- 解析がうまくいかなかったときは、解析の通信が失敗しているので、問題は別の通信で解く（今までどおり）。
- 解析した画面の下から、あとで問題を足すときは、解析は済んでいるので、問題を解く1回だけ。
- 同じ英文を開き直したとき、解説は保存したものを出す（問題のほうは聞き直さない）。

**Cost.** 1回の返事は少し長くなる（解説のぶん）が、通信の回数は2回 → 1回。

Tests: `tests/reader-questions.smoke.cjs`（問題つきの解析は1回の通信で、解析の返事に答えが入る／解析の結果に答えが混ざらない／答えがなかったときだけ別の通信／ほかは前と同じ）。

## 10.120.00.00 本棚：検索・最初の1行・印（UI）と、今の仕様のまとめ

**What the owner said.** 「今の本棚の仕様教えてください。共有されるかとか。あと本棚のUIを工夫してください」

**Spec (as of now).**
- 持ち物: `myBookshelf`（長文: id・フォルダ・タイトル・英文・解析結果）、`myFolders`、`textHistory`（最近の解析、画面には10件）。端末の localStorage にあり、64KB以上は IndexedDB（`app-storage.js`）。容量がいっぱいのときは、スタンプの画像を手放し、それでも足りなければ解析結果を外して文章だけ保存し、そのことを知らせる。
- 共有: **共有されない**。ほかのユーザーに見えるものはない。クラウドには、自分のアカウントのバックアップ（`users/{uid}/saves/main` と `saveEntries`、本人だけ）として入り、機種変更や再インストールで戻る。端末のファイルのバックアップ（JSON、20MBまで）にも入る。公開の共有の仕組みは、単語帳（`publicTextbooks`）のもので、長文にはない。運営の「教材」（`shared/bookshelf_index`）は読むだけ。
- 操作: 保存（同じ英文は重複を断る）、フォルダの作成・名前変更・削除（中身は「未分類」へ）、長文の名前・本文の編集（編集すると解析結果は消える）、移動、本棚から削除（履歴は残る）、並べ替え（▲▼）。
- 問題と解説（10.118〜）は、`aiglish_reader_questions` に別に残り、クラウドのバックアップには入らない。

**Now** (`reader-shelf.js`, `style.css`).
- **検索欄**: 本棚の一覧では、全フォルダの長文を、タイトルと英文で探す（結果にはフォルダ名も出る）。フォルダの中（4本より多いとき）でも、そのフォルダの中で探せる。合うものがなければそう言う。検索中は並べ替えを出さない。
- **長文の行**: 「n文 · 解析済み · 日付」の下に、**英文の最初の1行**（70字まで）と、**印**（「解析済み」、問題を解いたものは「問題○問」）。
- **見出し**: 本棚の一覧に「全○本の長文」。
- 並べ替え、管理、保存の動きは変えていない。

Tests: `tests/reader-shelf-ui.smoke.cjs`（本数／英文での検索・タイトルでの検索・該当なし・消すと戻る／フォルダの中の最初の1行と印）。既存の本棚のテスト（`reader-bookshelf`, `reader-books`, `reader-shelf-full`, `reader-save`）は、そのまま通る。

## 10.121.00.00 長文解析：画像の問題に対応

**What the owner said.** 「問題の件だと、画像問題に対応できなそう」

**Before.** 問題は文字で貼り付けるだけだった。写真やスクリーンショットの問題（問題集を撮ったもの、図や表のある問題）は使えなかった。

**Now** (`reader-questions.js`, `reader.js`, `app.js`, `index.html`, `style.css`).
- 「問題を追加」の欄（解析した画面の下の追加欄も）に **「画像を追加」**。写真やスクリーンショットを最大4枚まで付けられ、小さな画像で見えて、×で外せる。文字は貼らなくてもよい（文字と画像のどちらか、または両方）。
- 画像は、長辺1400pxのJPEGに縮めて、Gemini に **画像として**送る（`inlineData`）。プロンプトには「添付の画像は問題の写真。文字を読み取って解く。question には読み取った問題文を書く。図や表も手がかりにする」と書く。問題つきの解析は、画像があっても **1回の通信**（10.119 のまま）。
- 画像は **端末にもクラウドにも残さない**（送るだけ）。残るのは答えと解説だけ（`aiglish_reader_questions`）。読み取った問題文は、解説のカードの問題文として出る。
- 失敗して「もう一度解く」を押したときは、この画面のあいだは同じ画像でもう一度送る。画面を読み込み直したあとは、画像がないので、選び直してもらう。

**Not changed.** 英文は文字のまま（画像の英文には対応していない）。

Tests: `tests/reader-questions.smoke.cjs`（画像だけの問題で、画像つきの1回の通信／添付の言葉／使ったあと欄が空になる／保存に画像が入らない）。

## 10.122.00.00 長文解析：画像の問題の図・表を切り抜いて、解説に表示する

**What the owner said.** 「画像貼ったら図表問題もいい感じに切り抜かれる？」→（切り抜きはしていないと答えたうえで）「1〜4の案で進めて」

**Before (10.121).** 画像は丸ごと Gemini に送るだけで、解説には図や表が出なかった。

**Now** (`reader-questions.js`, `style.css`).
1. **位置を返してもらう**: 解く決まり（`RULES`）と返事の形（`SCHEMA`）に `figures` を足した。画像つきの問題で、解くのに必要な図・表・グラフ・地図・イラストがあるときだけ、`image`（何枚目か）・`box`（[上, 左, 下, 右]、左上を(0,0)・右下を(1000,1000)とした整数）・`caption`（「表1」など）を、1問に最大2つ。解析と同じ1回の通信の返事に入る（通信の回数は増えない）。
2. **切り抜く** (`cropFigures`): 送った画像から、その枠を（まわりに2%の余白をつけて）canvas で切り抜く。長辺は640pxまで、JPEG（画質0.7）。枠が画像の外にはみ出す・小さすぎる（24px未満）・画像ほぼ全体（96%以上）のときは、切り抜かない。失敗しても、解説はそのまま出る。画像がない問題の `figures` は空にする。
3. **解説に表示**: 各問題の問題文の下に、切り抜いた図とその名前。通信の返事のあと、切り抜きができたところで、カードが更新される。
4. **残す・外す**: 切り抜き（小さな画像）だけを、解説といっしょに端末に残す（`aiglish_reader_questions`）。元の画像は残さない。開き直しても図つきで見られる。各図に「図を外す」ボタン（外した状態も保存）。端末がいっぱいのときは、古い英文の図から先に手放す。クラウドのバックアップには、問題と解説と同様、まだ含めない。

**Not changed.** 英文は文字のまま。画像の読み取りと解く決まり、1回の通信。

Tests: `tests/reader-questions.smoke.cjs`（画像の問題で、AIが示した枠が切り抜かれて図として出る／大きさが枠に合う／名前が出る／保存は小さい／図を外すと保存からも消える／画像のない問題には図が出ない）。

## 10.123.00.00 長文解析：解説をクラウドに共有して、ほかの人にも見えるように

**What the owner said.** 「問題をクラウドの方に保存するのはなし？ 他の人もみえてほしいんだけど。使用量もあるからいいかんじに」

**Review (Opus).** 先に設計を見てもらい、次を取り入れた: 黙って使わず「だれの解説か」と「AIが作ったもので未確認」と「自分で解き直す」を必ず出す／読み取りは押したときだけ（`limit` つき）で6時間端末に残す／戻ってきた中身は型・長さ・「正解は1つ」を確かめ、`data:`・`http` を弾く／正規化したキー（`n1` つき）／本文の引用は200字まで／図と写真は送らない／教材の著作権の注意を出す／削除は本人が共有した分だけ。取り入れなかったもの: 規則（rules）は、このリポジトリでは変えられない（開いたまま）ので、`docs/security.md` に、使うときの規則の案を書いた。

**Now** (`reader-shared.js` 新規, `reader-questions.js`, `app.js`, `account-write-guard.js`, `index.html`, `style.css`).
- **置き場所**: `readerExplanations/{英文のキー}/sets/{問題のキー}`。英文そのものは送らない（正規化した英文のSHA-256の先頭24桁）。1件 = `{v, by, name, at, inputKey, questions}`。図・写真は送らない。本文の引用は200字まで。200KBを超えるものは送らない。
- **書く**: 問題を解いたあと（ログイン済み・共有オン・端末に同じ分が未共有）、「なければ作る」トランザクションで1回だけ。ほかの人の解説は上書きしない。削除済みアカウントは書けない（`account-write-guard.js`）。
- **読む**:
  - 問題の文字を貼って解析するとき、同じ問題（同じ文字）の解説があれば、それを使い、AIには問題を送らない（1回の読み取り、最大1件）。画面には「みんなの解説（○○さん）」「AIが作った解説で、確認されていません」「自分でAIに解かせる」が出る。
  - 問題のない英文では「みんなの解説を見る」を押したときだけ、最新5件を読む。6時間は端末に残す（15英文まで）。見える／見えなくする／この解説を使う／（自分の分は）共有をやめる。
  - 写真だけの問題は、読み取りが毎回少し違うので、探さない（解いたあとの共有だけ）。
- **スイッチ**: 問題の欄に「解いた解説を、みんなにも見せる」（端末ごと、はじめはオン）。オフのときは、読みも書きもしない。ゲストは使えない。
- **名前**: 今の表示名（ニックネーム）が付く。

**Cost.** 読み取り: 問題の文字を貼ったとき1回、または「みんなの解説を見る」を押したとき1回（最大5件）。書き込み: 解いたとき1回（読み取り1回つき）。自動の更新・購読・再試行はなし。

**Not changed.** 端末に残る解説（`aiglish_reader_questions`）の形、画像の問題、図の切り抜き。

Tests: `tests/reader-shared.smoke.cjs`（解いた解説が1回だけ書かれ、図が入らない／別の人が同じ問題を貼るとAIを使わず「だれの解説か」が出る／再解答／ボタンを押すまで読まない・6時間は読み直さない／不正な中身は出ない／オフでは読み書きしない／本人が共有をやめられる）。

## 10.124.00.00 本棚：本文を読む・みんなの長文（保存した長文を全員に見せる）

**What the owner said.** 「本棚で本文みれる？」→「他の人も」→（聞き返して）「本棚に保存した長文、問題は全員に見えてほしい」

**Now** (`reader-shared.js`, `reader-shelf.js`, `account-write-guard.js`, `style.css`).
- **本文を読む**（自分の長文）: 長文の「⋯」に「本文を読む」。解析せず、段落ごとに全文を表示する。ここから「解析する」もできる（解析済みならその結果を使う）。
- **公開**: 本棚に保存するとき「みんなの長文にも公開する」のスイッチ（はじめはオン、押した状態を次回も覚える。ログインしていて接続があるときだけ出る）。オンで保存すると、`sharedReaderTexts/{英文のキー}` に `{v:1, by, name, title, text, at}` を1回だけ作る（なければ作る。すでに誰かが同じ英文を公開していれば作らない）。英文は2万字まで。キーは、解説の共有（10.123）と同じ英文のキーなので、その英文の問題の解説は「みんなの解説を見る」で見つかる。すでに本棚にある長文も、「⋯」の「みんなの長文に公開する」／「公開をやめる」で切り替えられる。
- **みんなの長文**（本棚の一覧の最後の行、ログイン中のみ）: 開いても、「みんなの長文を読み込む」を押すまで読まない。10件ずつ（新しい順）、「もっと見る」でさらに10件。読んだ分は、この画面のあいだ10分は読み直さない（本文を読んで戻っても、再読み込みしない）。1件を押すと本文が読め、「解析する」（自分のAPIキーで）／「自分の本棚に入れる」／「見えなくする」（この端末で）／（自分の分は）「公開をやめる」。
- **安全側の扱い**: 戻ってきた中身は型と長さを確かめて（本文20字以上、2万字まで、タイトル80字、`data:`・`http` で始まる題は「無題」に）、`textContent` で表示する。削除済みアカウントは書けない。
- **問題**: 問題と解説は、10.123 の共有のまま（同じ英文の問題の解説が、英文のキーでつながる）。

**Cost.** 読み取り: 「みんなの長文を読み込む」で10件、「もっと見る」でさらに10件（押したときだけ、自動の更新なし）。書き込み: 公開1回（読み取り1件つき）。

**Not changed.** 自分だけの本棚（公開しない長文は本人だけ）、解析・保存の動き、解析結果は共有しない（読む人が自分で解析する）。

**Limits.** 規則は開いたままなので、書き換え・荒らしは、直接Firestoreを呼べば可能（`docs/security.md`）。著作権のある教材は、本人の判断（スイッチの横に注意を出している）。運営が他人の公開を消すには、今はFirebaseコンソールで行う。

Tests: `tests/reader-shared-texts.smoke.cjs`（ゲストには出ない／保存で公開される・同じ英文は2回作らない／本文を読む／押すまで読まない・10件ずつ／新しい順／自分の本棚に入れる／見えなくする／再描画で読み直さない／本人が公開をやめる）。既存の本棚のテストはそのまま通る。

## 10.125.00.00 みんなの長文：解析結果も共有する（APIキーがない人も読める）

**What the owner said.** 「解析したやつを保存してほしいかも？ できない人もいるから」（解析するためのAPIキーがない、または使い切った人がいる）

**Now** (`reader-shared.js`, `reader-shelf.js`, `app.js`).
- **共有する**: 公開した長文（本棚の保存で公開、または「⋯」から公開）に解析結果があれば、`sharedReaderAnalyses/{英文のキー}` に1回だけ作る（なければ作る）。公開した長文の解析が終わったとき（あとから解析した場合も）にも作る。みんなの長文から開いた長文を、自分のAPIキーで解析したときも作る（まだなければ）。同じトランザクションで、長文の側に `hasAnalysis: true` の印をつける。
- **入れるもの・入れないもの**: 要約、1文ごとの英文・和訳・文法のポイントだけ。**単語帳の部分（vocab）は入れない**（人ごとに単語帳が違い、意味の番号が合わないため）。読む人の画面では、その人の単語帳の色分けになる（AIの判定なしで、最初に合うもの）。すべての文字は長さを切り、`<` と `>` を取り除く。700KBまで、400文まで。失敗した解析（`analysisError`）は共有しない。
- **読む**: みんなの長文の一覧に、解析が共有されている長文は「解析あり」。本文の画面に「みんなの解析で開く」が出て、押すと **1回の読み取り** で解析の画面が開く（AIは使わない、APIキーも要らない）。開いた解析は、その人の履歴にも入る。「解析する」で自分で解析もできる。
- **安全**: 共有された解析は、確かめてから使う。あわせて、全文の和訳の表示（`summaryJaContainer`）が、AIの文字をそのまま HTML として入れていたため、記号を無害にする（もともとの穴）。

**Cost.** 書き込み: 公開した長文ごとに1回（読み取り2件つき、すでにあれば書かない。端末で済みの印を残す）。読み取り: 「みんなの解析で開く」で1回。

**Not changed.** 公開していない長文の解析は、自分の端末とバックアップだけ。問題の解説の共有（10.123）。

Tests: `tests/reader-shared-analysis.smoke.cjs`（公開と同時に解析が1回作られる／単語帳の部分と `<` `>` が入らない／「解析あり」が出る／1回の読み取り・AIなしで開く／仕込んだタグが実行されない）。

## 10.126.00.00 画像の問題：準備中に解析を押しても画像が抜けない／解説は問題番号の順に

**What the owner said.** 「画像のやつがうまくいかない」→（聞き返して）「画像追加しても解析されない。また、問題の大問1・2を写真で、3を文字で添付した時に、順番どおりにしてほしい」

**Cause (likely, not seen on the device).** 画像は、選んだあと、端末で縮める（長辺1400px）ので、スマホの写真では数秒かかる。そのあいだは小さな画像がまだ出ておらず、「解析する」を押すと、画像なしで解析が始まり、問題は解かれなかった（問題が空のまま、解説が出ない）。手元の自動テストでは、縮めるのが一瞬なので、起きなかった。順番は、AIが「画像の問題を先に、文字の問題をあとに」返すことがあり、番号の順になっていなかった。

**Now** (`reader-questions.js`, `reader.js`).
- **準備中は解析を始めない**: 画像を準備している間は、「画像を準備しています…（終わるまで「解析する」は押せません）」と出て、「解析する」を押しても、「問題の画像を準備しています。少し待ってから、もう一度押してください。」と知らせるだけで、何も送らない。解析後に問題を足す欄の「解いて解説する」も同じ。
- **番号の順**: AIへの指示に「問題番号の順に（文字と画像が混ざっていても、番号の順。重なるときは画像、文字の順。「大問1」「問2」ならその番号）」を足し、文字の問題と画像の問題が混ざっているときは、その旨も書く。さらにアプリ側で、返ってきた問題を、番号（`1`、`大問2`、`3(1)`、全角の数字も）の順に並べ直す。番号のない問題があるときは、返ってきた順のまま。共有された解説にも同じ並びを使う。

**Not changed.** 画像の送り方、図の切り抜き、1回の通信。

Tests: `tests/reader-questions.smoke.cjs`（番号の順に並ぶ／番号がないときはそのまま／画像の準備中は何も送らず、準備が終わってから押すと画像つきで1回の通信）。

## 10.127.00.00 本棚：保存した長文が消え、消した長文が戻る（バックアップと「丸ごと入れ替え」していた）

**What the owner said.** 「本棚に保存したはずの文が消えてて、消したはずの文が復活してます」

**Cause (from the code; not seen on the device).** 起動時、本棚は「端末のコピー」と「バックアップのコピー」のどちらか新しいほうで **丸ごと** 入れ替えていた（`newerReaderData`）。古いほうのコピーが「新しい」と判定されると、保存した長文が消え、消した長文が戻る。そう判定される道が2つあった。
1. **端末に書けなかったのに、印だけ付いた**: 端末の容量がいっぱいで本棚を書けなかったとき（`persist()` の "failed"）も、「端末のほうが新しい」の印（`aiglish_reader_local`）を付けていた。次の起動で、古い端末の本棚がバックアップ（こちらは正しい）より優先された。以前の「本棚が保存されてないです」と同じ根。
2. **古いコピーを持つタブ・端末が、あとから印を付けた**: 長文を開くだけで印が付くので、古い本棚を持ったままの画面が「新しい」になり、そのままバックアップされた。

**Review (Opus).** 計画を見てもらい、1 の道（こちらのほうがありそう）、墓標は時計に関係なく必ず勝たせること、古い版が触ったコピーの見分け方（id の一覧）、順番だけの違いでバックアップを繰り返さないこと、メモリ側のコピーを使うこと、を取り入れた。

**Now** (`reader-shelf-merge.js` 新規, `reader-shelf.js`, `save-system.js`, `index.html`).
- **合わせる（マージ）**: 起動時、端末とバックアップの本棚を id で合わせる。どちらかにある長文は残る。本棚から外した長文は **墓標**（`aiglish_shelf_deleted` = `[{id, at}]`、180日・500件まで）を残し、墓標のある id は必ず消えたまま（端末の時計がずれていても戻らない。同じ文をもう一度保存すれば新しい id になる）。同じ id が両方にあるときは、あとで編集・移動したほう（`updatedAt`）。同じ文が同じ場所に2つあれば1つに（古い id、解析はあるほうを残す）。フォルダは、名前ごとに最後にしたこと（作った／消した、`aiglish_shelf_folder_ops`）で決める。順番は、あとで変えた側の順。
- **使える条件**: 両方のコピーが新しい形のときだけ（保存のたびに書く id の一覧 `aiglish_shelf_meta` が、本棚の id と合っている）。古い版が書いたコピー、ほかのアカウントの端末コピーは、今までどおりの決まり（新しいほう）で扱う。ファイルからの復元は、今までどおり置き換え。
- **書けなかったときは印を付けない**: 端末に書けなかったら「端末のほうが新しい」の印を付けない（バックアップは出す。メモリの本棚が入っている）。バックアップ側は、メモリのコピーを本棚として使う。
- **1件だけ消す**: 「本棚から削除」は、その1件だけを消す（同じ id の別の長文を巻き込まない）。
- **ほかのタブ**: 別のタブが本棚を変えたら、このタブも読み直す。
- **合わせた結果**がバックアップと違う（順番以外）ときだけ、1回バックアップを出す。
- **問題と解説**（`aiglish_reader_questions`）: 復元で丸ごと上書きされていたので、英文ごとに新しいほうを残す。（10.118 で「クラウドのバックアップには入らない」と書いたのは誤りで、ほかの端末のキーと同じくバックアップに入っている。）

**Not fixed here.** 2台の端末を行き来するとき、端末は自分の最後のバックアップしか読まない作り（`autoLoadOnce` は、端末のセーブがあるとクラウドを読まない）。そのため、別の端末で保存した長文は、この端末には出てこない。これは本棚に限らない今の作りで、今回は変えていない。すでに消えた長文は、バックアップにも端末にも残っていなければ戻せない（「最近の解析」の履歴に残っていれば、そこから保存し直せる）。

Tests: `tests/reader-shelf-merge.test.cjs`（報告の状況／墓標は必ず勝つ／編集の新しいほう・解析を失わない／同じ文の重複／同じ id の別の文／2回合わせても変わらない／フォルダ／新しい形の判定／墓標の上限）, `tests/reader-shelf-sync.smoke.cjs`（端末に書けなかったあとの起動／古いコピーが「新しい」とされたときの起動／両方の長文が残る／削除で墓標と id 一覧／書けなかったときに印が付かない）。既存の `reader-save`（古い形のバックアップは今までどおり）も通る。

## 10.128.00.00 本棚：またリセットされた（古い形のバックアップ・別アカウントの端末コピー）／外れた長文を戻せるように

**What the owner said.** 「本棚がまたリセットされてる。一応、共有したところにはあったけど」（10.127 のあと）

**Not reproduced.** 端末だけの流れ（保存 → バックアップ → 再起動、削除 → 再起動、6万字を超える大きな本棚でも）は、手元で 10.127 のまま正しく動いた。残る道を、コードから2つ見つけて塞いだ。どちらが起きたかは、まだ分からない。
1. **古い形のバックアップが、本棚を丸ごと置き換える**: 10.127 のマージは、両方が新しい形のときだけだった。クラウドのバックアップが、この版で本棚を保存したことのない別の端末（本棚が空、または古い）から出ていて、こちらより新しいと、今までの決まりで **その本棚で丸ごと置き換え** られた（空なら、空になる）。
2. **同じ端末で別のアカウントに入る**: 本棚のキーは端末ごとで、アカウントごとではない。別のアカウントに入ると、そのアカウントのバックアップの本棚（空のことが多い）に置き換わる。共有の確認のために別のアカウントで入ると、「リセットされた」ように見える（元のアカウントに戻れば、そのバックアップから戻る）。10.127 のマージは、端末のコピーがどのアカウントのものかを id の一覧に持っていなかったので、印（`aiglish_reader_local`）が前のアカウントのままだと、別のアカウントの長文が混ざる道もあった。

**Now** (`save-system.js`, `reader-shelf-merge.js`, `reader-shelf.js`, `style.css`).
- **古い形のバックアップは、この端末の長文を消さない**: 端末のコピーが新しい形で、このアカウントのものなら、古い形のバックアップとも合わせる（バックアップの長文は足す。この端末で消したものは、この端末の墓標で消えたまま）。
- **端末のコピーの持ち主**: id の一覧（`aiglish_shelf_meta`）に `owner` を入れ、このアカウントのものでなければ合わせない（今までの決まり）。
- **外れた長文を取っておく**: 起動のとき、このアカウントの端末の本棚にあって、復元のあとの本棚になく、削除の記録もない長文は、`aiglish_shelf_lost`（文章だけ、30本まで、端末だけ）に取っておく。本棚の一覧に「起動のときに本棚から外れた長文が○本あります。確認して戻す」が出て、1本ずつ／すべて戻せる（捨てることもできる）。これで、原因が残っていても、黙って消えることはなくなり、次に起きたときに分かる。

**Not changed.** 本棚は端末ごとに1つ（アカウントごとに分けるのは、保存の形を変える大きな変更なので、今回はしていない）。端末は自分の最後のバックアップを読む作り。

Tests: `tests/reader-shelf-sync.smoke.cjs`（新しい・古い形の空のバックアップでも本棚が残る／別のアカウントの端末コピーは合わせず、外れた長文を取っておく／本棚から戻せる）。

## 10.129.00.00 本棚が「だいぶ前」に戻る：全体バックアップが端末に書けないと、本棚の書き込みも止まっていた

**What the owner said.** （1台・1アカウントで）「本棚がまたリセットされてる」「前の状態（だいぶ前）」

**Cause (reproduced).** 大きな値（6万字以上。本棚、全体バックアップなど）は IndexedDB に書く（`app-storage.js`）。書き込みは、待っている値を **全部まとめて1回の処理** で行う。全体バックアップ（`save_studio_…`、本棚が2重に入るので本棚の倍以上）が、端末の残りに収まらなくなると、その処理が失敗する。失敗した値は待ち行列に残り、**その後の本棚の書き込みも、同じまとめの中で一緒に失敗し続ける**（10秒ごとにやり直して、毎回失敗）。画面の上では保存できているが、端末には届いていない。再起動すると、端末の本棚は最後に書けたときのもの（だいぶ前）で、しかも「端末のほうが新しい」の印は付いているので、それが使われた。解析や図で本棚と全体バックアップが大きくなった最近、起きやすくなっていた。
手元で、IndexedDB が大きな値を断るようにして再現した（1回目の保存は残り、バックアップが失敗したあとの保存は、再起動で消える）。

**Now.**
- `app-storage.js`: まとめての書き込みが失敗したら、**値を1つずつ** 書く。書けない値が1つあっても、ほかの値（本棚など）は端末に届く。`AppStorage.discard(key)`（書けなかった値を待ち行列から外し、端末にある値に戻す）、`AppStorage.stored(key)`（端末に届いたか）を足した。警告（「端末への保存を確認できません」）は10分に1回まで。
- `save-system.js`: 全体バックアップが端末に書けなかったら、待ち行列に残さない（クラウドの保存がバックアップになる）。全体バックアップから、取り直せる写し（共有の解説の写し、スタンプの画像の写し、取っておいた長文）を外して小さくした。
- `reader-shelf.js`: 本棚を書いたあと、**端末に届いたことを確かめてから**「端末のほうが新しい」の印を付ける。届かなければ、文章だけ（解析なし）で書き直す。それも届かなければ、知らせて、印は付けない。

**Not changed.** 全体バックアップの形（本棚が2重に入るのはそのまま）。

Tests: `tests/reader-shelf-device-full.smoke.cjs`（全体バックアップが断られても、その前後の本棚の保存が再起動で残る／待ち行列に残らない／本棚が入らないときは文章だけ書く／何も書けないときは印を付けない）。

## 10.130.00.00 英文解析：解析結果を編集できるように

**What the owner said.** 「英文解析の解析結果を編集できるように」

**Now** (`reader-edit.js` 新規, `reader-shelf.js`, `index.html`, `style.css`).
- 解析した画面のタイトルの行に **「解析を編集」**。押すと編集の印が出る（もう一度押す＝「編集を終わる」で消える。別の長文を開くと自動で消える）。ふだんの画面は変えない。
- 各文に「✎ 編集」: その文の **和訳** と **文法のポイント**（英文の中の語句・名前・説明を変える、追加する、削除する）を直せる。語句は下線を引く場所になるので、その英文の中に見つからないときは保存せず、そう知らせる。ポイントは1文に8つまで。
- 要約にも「✎ 編集」。
- **残し方**: 直した解析は、履歴のその長文と、本棚の同じ英文の長文（すべて）に入る（`edited: true`、本棚の長文は `updatedAt` を更新するので、起動時のマージでも新しいほうとして残る）。次に履歴・本棚から開くと、そのまま出る（AIは使わない）。
- 解析の前に手で入れた和訳（「和訳を自分で入れる」）は、最初に編集を保存した時点で解析の中に取り込み、入力欄は空にする（入力欄の行が、直した和訳を隠さないように）。
- 英文そのものは、ここでは直さない（本棚の「名前・本文を編集」。その場合は解析し直しになる）。

**Not changed.** 解析の作り方。みんなの長文に共有済みの解析は、作ったときのまま（共有は1回だけ作る作りなので、直した内容は自分の端末とバックアップだけ）。失敗した解析（エラー表示）には「解析を編集」を出さない。

Tests: `tests/reader-edit.smoke.cjs`（押すまで印が出ない／和訳・ポイントの変更と追加・英文にない語句は断る／要約／ポイントの削除／履歴と本棚に残る／本棚から開き直すとAIなしで出る・印は消えている）。

## 10.131.00.00 グループのトーク：勉強の記録を小さく、まとめて

**What the owner said.** （スクリーンショット: 「Merchant · 1680分勉強」「2800語の理解度を記録」「ここぺん · 1500分勉強」…の箱が5つ並び、画面のほとんどを占めている）「トークのこれ邪魔だから、もっと小さくするか、まとめるか、なくして」

**Before.** 記録（30分ごと・100語ごと）は、1つずつ、枠つき・2行の箱で出ていた。数字は積み上げなので、同じ人の「1680分」「1710分」が続けて並んでいた。

**Now** (`group-chat.js`, `style.css`).
- **小さく**: 枠と背景をやめ、1行（名前・記録 ／ 時刻 ／ 👏）の小さな文字にした（高さは、前の箱の3分の1ほど）。長い名前は「…」で切る。
- **まとめる**: メッセージとメッセージの間では、同じ人の同じ種類の記録は **いちばん新しい1つだけ** 出す（「1680分」のあとに「1710分」が来たら、前のは出さない）。だれかが 👏 を押した記録は、消さずに残す。メッセージをはさむと、数え直す。
- 記録そのもの（保存されるデータ、👏）は変えていない。

Tests: `tests/study-groups-sessions.smoke.cjs`（記録が1行の高さ／同じ種類は新しい1つだけ・メッセージで区切る・👏 のある記録は残る）。

## 10.132.00.00 大富豪：ローカルルールを選べるように

**What the owner said.** 「大富豪にローカルルールを追加して、カスタマイズできるようにしてください」

**Before.** ルールは公式（日本大富豪連盟）のものに固定で、選べるのは都落ちだけだった。

**Now** (`daifugo-model.js`, `daifugo-table.js`, `daifugo.js`, `daifugo.css`, `docs/daifugo-rules.md`).
- **選べるルール**（`DaifugoModel.RULES`）:
  - 基本のルール（既定: あり。なしにできる）: 革命・8切り・縛り・階段・スペ3返し・反則上がり。
  - 追加のルール（既定: なし）: 都落ち・11バック・5飛ばし・7渡し・10捨て・9リバース。細かい決めは `docs/daifugo-rules.md`。
- **選ぶ場所**: ロビーのいちばん上に「ローカルルール」（閉じているときは、標準と違うところを1行で。開くと、説明つきのボタン12個と「標準に戻す」）。選んだルールは端末に覚え、「ひとりで練習」と「テーブルを作る」の両方に使う。
- **共有**: テーブルのルールは、作った人のもの（`room.settings.rules`）。親（ディーラー）の端末が、始めたときのルールでゲームを進める（途中で書き換えられても変わらない）。待合室の札と、「?」のルール表（「このテーブルのルール」）に出る。ルールのないテーブル（前の版で作ったもの）と、進行中のゲームは、標準で続く。
- **7渡し・10捨て**: 出したあと、その人の番のまま「渡す（0/2）」「捨てる（0/1）」のボタンになり、手札から選んで決める（パスは押せない）。ほかの人には「○○が渡すカードを選んでいます…」。時間切れとCPUは、弱いカードから。渡した・捨てたカードが何かは、ほかの人には送らない（枚数だけ）。
- **表示**: 「11バック中」「逆回り」の札、「11バック」「9リバース」「5飛ばし」「A → B 2枚」「A 1枚捨てた」の演出。
- **CPU・おすすめ・出せるカードの光り方**: ルールの判定（`resolve`・`plays`・`choose`）が、そのゲームのルールで動くので、そのまま合う。
- **精算**: 変えていない（順位だけで決まる）。

**Review (Opus, before shipping).** 順番・流れ・終了の不具合は見つからなかった（ランダムな対戦6000ゲームで、番が上がった人に行かない／止まらない／CPUの手が断られない、を確認）。直したもの: 8切りなしのとき、6枚出しの流れが「8切り」と記録されていた／記録の件数（`seq`）が60で止まり、長いゲームで演出と画面の更新が止まる（前からあり、新しい記録で起きやすくなる）→ 増え続ける番号に／10捨てのカードが全員に送られていた → 枚数だけに。決めとして残したもの: 7渡し・10捨てで手札がなくなる上がりは、反則にしない。

Tests: `tests/daifugo-model.test.cjs`（既定と札／基本のルールを切ったとき／11バック／5飛ばし／9リバース／7渡し／10捨て／すべてのルールでの通し対戦／端の場合と、前の版の状態）, `tests/daifugo-rules.smoke.cjs`（ロビーで選ぶ・覚える・ルール表／練習に配られる／7渡し・10捨てを画面で選ぶ／3ゲームを最後まで／標準に戻す）, 既存の `tests/daifugo.smoke.cjs`（練習と3人のテーブル）。

## 10.133.00.00 大富豪：ルール表を図と表に／7渡し・10捨ての上がりは反則

**What the owner said.** 「ルールが長いので、図とか表とかで簡略化して書いてください。また、10捨てとか7渡しは反則」

**Now** (`daifugo.js`, `daifugo.css`, `daifugo-model.js`, `docs/daifugo-rules.md`).
- **ルール表（「?」）**: 長い6行の文をやめ、1行の説明、**カードの強さの図**（3 4 5 … K A 2 🃏 を並べたもの）、**出し方の表**、**特別なカードの表**（そのテーブルで「あり」のルールだけ。8切りを切っていれば 8 は出ない、7渡しを入れていれば 7 が出る）、**反則上がりの札**、精算の表にした。最後に、標準と違うルールを1行で。
- **ルールのボタンの説明**: 1行に収まる短さにした（「8で場が流れる」など）。
- **反則上がり**: 7渡しが「あり」のとき、7 を最後に出す、または渡して手札がなくなるのは反則上がり。10捨ても同じ（10.132 では、渡して・捨ててなくなるのは上がりにしていた）。反則上がりを「なし」にしていれば、反則にならない。CPUと「おすすめ」は、7・10 を出すと手札が出した枚数以下しか残らない手（必ず反則になる手）を避け、反則の手しかないときは、場があればパスする。

Tests: `tests/daifugo-model.test.cjs`（7・10 の最後出し／渡して・捨ててなくなる／反則上がりなしでは上がり／CPUが避ける）, `tests/daifugo-rules.smoke.cjs`（ルール表が図と表で、選んだルールに合う）。

## 10.134.00.00 用語・年号モード／「」の問題：「続きから」で、ふつうの単語カードに戻っていた

**What the owner said.** 「年号、「」モードがうまく機能してない気がする」

**Cause (reproduced).** 単語カードを中断すると、並びを「単語の番号と意味の番号」だけで端末に残し、「続きから」のときに、その単語から **ふつうのカード（単語 → 意味）** を作り直していた（`learning-sessions.js`）。用語・年号モードの問題（年号を入力する問題、「」の穴埋め、時代）や、「」の問題だけの設定、英文の「」のカードは、作り直すと全部ふつうのカードになる。年号の入力欄が出ず、穴埋めにならず、同じ項目の問題が全部同じカードになり、問題ごとの記録も付かない。意味の番号がない問題（項目全体の問題）は、「教材の内容が変わっています」と出て再開できないこともあった。「続きから」をホームと学習方法の画面に出した（10.9x）あと、通りやすくなっていた。

**Now.** 中断のとき、ふつうの単語カードでない問題は、作ったときの形のまま残す（`card`）。「続きから」は、それをそのまま使う。ふつうの単語カードは、今までどおり単語から作り直す（余分なものは残さない）。前の版で中断したものは、形が残っていないので、今回だけはふつうのカードで再開される（新しく始めれば直る）。

**Checked, not changed.** 既存のテスト（用語・年号モードの出題・入力・記録、「」の問題だけ、バトル、年代並べ替え）は、どれも通っていて、新しく始めた学習は正しく動く。気づいた決めごと（変えていない）: 年号として読むのは、行の先頭の1〜4桁の数字（「2種類の…」も年号になる）／「前221年」「紀元前221年」は年号として読まない（世紀だけ「前3世紀」が使える）／『』は「」として扱わない。

Tests: `tests/term-resume.smoke.cjs`（用語・年号モードの問題が、中断 → 続きから のあとも同じ形・年号の入力つき／ふつうの単語帳は今までどおりで、余分なものを残さない。直す前のコードでは失敗することを確認）。

## 10.135.00.00 用語・年号モード：追加・差し込みに年号の欄／年号の範囲（1467〜1477）

**What the owner said.** 「単語の差し込みでも年号などが入力できるように。年号は範囲をつけれるように」

**Before.** 年・世紀・時代の欄があるのは、単語リストの鉛筆（その場で直す欄）だけだった。追加と差し込み（同じ画面 `vocab-entry.js`）には欄がなく、説明の行の先頭に「1582 …」と自分で書く必要があった。年号は1つの年だけで、「1467〜1477」は先頭の1467だけが年号になり、残りは説明に入っていた。

**Now** (`term-questions.js`, `vocab-entry.js`, `duel-lobby.js`, `style.css`).
- **追加・差し込みの欄**: 用語・年号モードの単語帳では、説明の行ごとに「年・世紀・時代」の欄（行の上）。1582、12世紀、紀元前3世紀、平安（時代）、1467〜1477 を受け付け、保存のとき行の先頭に書く。行の先頭にも年を書いていたら、欄のほうを使う。読めないものは赤い枠になり、追加を押すと理由を出して止める。下のカードの見本も、欄の内容で変わる。
- **年号の範囲**: 行の先頭の「1467〜1477」（`〜 ~ ～ - － – —`、全角の数字、それぞれに「年」があってもよい）を、範囲の年号として読む（`when.range`、`value` = 始まり、`end` = 終わり、表示は「1467〜1477年」、書き方は「1467〜1477」にそろえる）。2つ目が1つ目より後でないもの（「1582-3 人が」など）は範囲にせず、今までどおり先頭の年だけ。
- **問題**: 「…（何年から何年？）」。単語カードでは、始まりと終わりを2つの欄に入力し、両方合って正解（4桁入れると次の欄へ移る）。年代並べ替えは、始まりの年で並べる。バトルは欄が1つなので、問題を「何年から？」にして、始まりの年を答える。
- 鉛筆の欄も同じ判定なので、範囲を入れられる（欄を少し広げた）。

**Not changed.** 1つの年・世紀・時代の読み方と判定。「前221年」のような紀元前の年は、まだ年号として読まない。

Tests: `tests/term-questions.test.cjs`（範囲の読み方・書き方の違い・範囲でないもの・問題と答え・判定・欄の判定）, `tests/term-year-range.smoke.cjs`（差し込みの欄で範囲を入れる／読めないものは止める／追加の欄で世紀／カードで2つの欄・片方だけでは不可・両方で正解／1つの年は欄が1つ）。

## 10.136.00.00 — すごろくビンゴ: ビンゴの取り分を平均2,000pt・最低1,000ptに

**What the user saw.** ビンゴしたのに800ptしかもらえなかった人がいた（賭け100pt）。

**Cause.** そろえた人の取り分は「ビンゴルーレット（700ptの1〜5倍を列のボールで分ける）」＋「ビンゴボーナス」。ボールの多くがほかの人のものだと1つ目はほとんど残らず、2つ目でミニゲームに当たって失敗する（計算を間違える、サイコロが小さい、タイマーが大きくずれる）と、合計が数百ptで終わることがあった。ミニゲームは得点×1.5で、下限がなかった。

**Fix.** ビンゴボーナスのミニゲーム（タイマー・連打・サイコロ・計算、スーパーチャンスの連打）は得点×2（`bingoGameBoost` 1.5→2）にし、最低でも賭けの10倍（`bingoGameMin`、100ptなら1,000pt。失敗・途中で閉じた場合も）を払う。ふつうのマスのSTOP・ハイ＆ローには下限なし。×10・×20・×30とJP・SJPはそのまま。ミニゲームの画面に「最低でも 1,000点」を出す。計算の「かんたん」（300×2＝600）は下限に届かないので、正解でも1,000pt（ふつう1,200・むずかしい2,400）。

賭け100ptで、ボーナスのJP以外の平均はふつうに遊んで約1,650pt（すべて失敗でも約1,430pt）、最低1,000pt。ビンゴルーレットの自分の分（平均1,400ptをボールの数で分けた分）を足して、そろえた人の平均はおよそ2,000pt、最低は1,000pt。ビンゴはまれなので、全体の戻り（3人で8万回ずつ振るシミュレーション）は 0.788 → 0.797 で、1を下回ったまま。

Tests: `tests/sugoroku-model.test.cjs`（ミニゲームの×2・下限1,000・賭けに比例・倍がけ・STOP/ハイ＆ローは下限なし・全体の戻り）, `tests/sugoroku.smoke.cjs`・`tests/sugoroku-shared.smoke.cjs`（画面の点数と下限）。

## 10.137.00.00 — すごろくビンゴ: 全体の戻りを約0.95に（ビンゴの当たり枠を大きく、計算「むずかしい」を難しく）

**What the user saw.** オーナーの感覚で「ポイントが減りすぎる」。ふつうのマスの額はちょうどいいので、ビンゴの当たり枠を大きくしてほしい。計算の「むずかしい」はかなり難しくしてよい。

**Cause.** 3人で8万回ずつ振るシミュレーション（ジャックポットは含まない）で戻りは約0.79、うちビンゴは約0.165。ジャックポット（JPは約730回に1回で最低約6,100pt、SJPは約3,700回に1回で最低約15,700pt）を足すと、実際の戻りは約0.91だった。

**Fix.** 目標は「ジャックポット込みで約0.95」にした（ジャックポット抜きで0.95にすると、込みで約1.07になり、平均でポイントが増え続けるため）。ふつうのマスは変えていない。
- ビンゴルーレットを ×1×6・2・3・4・5（平均2）から ×1×5・2・2・3・5・10（平均2.7）にした。
- ビンゴボーナスの ×10・×20・×30 を ×10・×30・×50 にした。
- 1つ目の倍率×列のボーナス（2列同時・自分のボールだけ）は `prizeCap` 30 まで（100ptで最大21,000pt、JPの上限くらい）。×10が4列同時に出ると385倍になってしまうため（レビューの指摘）。
- 計算の賞金を、かんたん300→600、ふつう600→1,000、むずかしい1,200→3,000（30秒）にした（ミニゲームは×2、最低1,000）。「むずかしい」は2桁×2桁を2つ、3桁の数、4段の式などにした。「かんたん」も正解なら1,200で、失敗の1,000より多くなる。

ジャックポット抜きの戻りは 0.79 → 約0.84（シード3つで0.83〜0.84）。込みでは約0.95〜0.96。ジャックポットはほかのカジノゲームの賭けでも育つので、これは低めの見積もり。電卓を使って毎回「むずかしい」を正解する人は、+0.03ほど多くなる。

Tests: `tests/sugoroku-model.test.cjs`（ルーレットの枠・×10/×30/×50・上限30・計算の賞金と「むずかしい」の式）, `tests/sugoroku.smoke.cjs`（計算のボタンの点数）。

## 10.138.00.00 — ポイントの動きのグラフ（自分とほかの人）

**What the user saw.** 自分のポイントの増減と、ほかの人のポイントの増減をグラフで見たい。

**Cause.** 残高の推移はどこにも残っていなかった。手がかりは2つだけだった。
- `users/{id}.studyPoints`：今の残高だけ。
- 財布の `daily`・`casinoLog`：学習・ボーナス・貸し借りの日ごとの記録と、カジノの最近100件だけ。スタンプなどの支払いは入っておらず、ほかの人の財布は読まない。

これでは過去の残高は正しく組み立てられない。

**Fix.**
- **新しい記録** `users/{id}.pointTrend { "YYYY-MM-DD": その日の終わりの残高 }`（日本の日付）。
  - studyPoints を書く4か所（カジノの精算 `poker.js`、学習ポイントの同期 `study-points.js`、ログインボーナス `notices.js`、貸し借り `point-loans.js`）の同じ書き込みに `PointTrend.entry(balance)` で足す。書き込みの回数は増えない。
  - 120日より前の日は、書くたびに 120〜179日前の60日分を `deleteField` で消す。ポイントが動いた日に1回書くだけなので、2か月以上あけて戻った人の古い日だけが残る（読むときは無視する）。
  - 財布からの読み直し（`study-points.js` の照合）で studyPoints を書くときにも同じく足す。
  - 端末にも自分の分を `aiglish_point_trend_<id>` に残し、クラウドの自分の分とまとめる。
- **グラフ**（ポイント画面の「グラフ」タブ、`point-trend.js`、SVGの折れ線）。
  - 「残高」と「1日の増減」を切り替えられる。期間は7日・30日・90日。
  - 初めは、自分と、ポイントの多い上位3人を出す。「くらべる人を選ぶ」で7人まで選べる（端末に記憶する）。
  - グラフをタップすると、その日の数字が出る。
  - 記録のない日は前の日の残高を引き継ぐ。記録が始まる前の日には線を引かない。今日は今の残高を使う。
- **読み込み**。ほかの人は `UserDirectory.recent`（直近30日のプレイヤー）で、名前・残高・pointTrend だけを読む（新しい `fields` オプション）。タブを開いたときだけ読み、5分は覚えておく。この読み方の行はアイコンを持たないので、プロフィールのキャッシュには入れない（入れると、ほかの画面でアイコンが消える。レビューの指摘）。

**Not changed.** 過去の日の残高は作らない。記録は10.138から始まる。

Tests: `tests/point-trend.test.cjs`（日付・消す日・読み戻し・引き継ぎ・増減・目盛り）, `tests/point-trend.smoke.cjs`（狭い読み方はプロフィールのキャッシュに入れない・タブ・上位3人・増減・期間・人の選択の記憶・タップ・読めないとき・スマホ幅）, `tests/point-loans.smoke.cjs`（貸し借りの書き込みに今日の残高）。

## 10.139.00.00 — 用語・年号モードの理解度ゲージを問題の数で

**What the user saw.** 用語・年号モードの単語帳では、学習は問題（年号・「」・用語）ごとなのに、単語帳を選ぶ画面の○△×ーのゲージは単語（意味の行）ごとだった。年号に○をつけても、ゲージが動かなかったり、動き方が合わなかったりした。

**Cause.** `getTextbookMasteryStats`（app.js）は、意味の行の理解度（`core_v4_user_vocab_progress_…` の meanings）を数えていた。問題ごとの結果（`core_v4_term_progress_…`、termKey ごと）を見ていなかった。

**Fix.**
- `TermProgress.tally(book, words, meaningStatus, wordStatus)`（term-questions.js）を足した。
  - 単語ごとに `TermQuestions.questions(word)` の全問（どれ？・年号・世紀・時代・「」ひとつずつ）を数える。
  - 答えた問題は、その問題の記録で数える。まだ答えていない問題は、`fallback`（最初に答える前の行の理解度、なければ今の行の理解度）で数える。
  - 問題が出ない単語（説明が空など）は、今までどおり意味の行で数える。
- 用語・年号モードの単語帳では、ゲージ（app.js）と理解度の推移グラフの毎日の記録（learning-sessions.js）が、これを使う。ふつうの単語帳は変わらない。

**Not changed.** ふつうの単語帳の数え方。推移グラフの過去の日は作り直さないので、切り替えた日に、数え方の違いで段差ができる。

Tests: `tests/term-gauge.smoke.cjs`（問題の数え方・記録とfallback・空の行・ふつうの単語帳・一覧の表示）。

## 10.140.00.00 — ログイン画面を一新（起動アニメーションと自分の背景）、最初の10単語をオフに

**What the user saw.**
- 開くたびに、ログイン画面（ID と暗証番号の欄）が見えていた。iPhone の保存したパスワードで自動入力するだけの画面になっていた。
- 「最初の10単語」（ログイン時のウォームアップ）を止められなかった。

**Cause.**
- `#auth-gate-screen` は最初から表示されていた。ログイン済みでも、スクリプトを読み込んで `loadLocalState` が隠すまでフォームが見えていた。
- ウォームアップ（learning-sessions.js の `welcome`）には、自動で出さない設定がなかった。中断のあとの24時間だけは出ない。

**Fix.**
- **起動スプラッシュ** `#appSplash`（index.html の先頭）。
  - 最初の描画の前に、端末にログイン中のIDがあるか（`html.signed-in`）と、この端末で最後に使った背景（`aiglish_splash_background`：同梱の画像のパス、または写真の小さなコピー。60KB未満の JPEG）を読む。
  - TangoLabo の文字が1つずつ浮かび、金の線が伸びる。
  - 消えるときは app-splash.js が決める。ログインしていなければ、スクリプトの読み込みが済んだとき。ログイン済みなら、ログイン画面が閉じたとき（最長5秒）。どちらも、動きが「ふつう」のときは文字が出そろう1.7秒は待つ。
  - 読み込みに失敗したときは、すぐ消す（エラーと再読み込みボタンを見せる）。どんな場合も9秒で消える。
  - ログイン済みの端末（`html.signed-in`）では、アプリが決めるまでログインフォームを隠す（`visibility:hidden`）。スプラッシュが先に消えても（通信が遅いときなど）、フォームは出ない。保存したIDが消えたとき（削除されたアカウント。`AdminPlayers.canStart` が消す）や、ログイン画面が開かれたとき（`display:flex`）にクラスを外して、フォームを出す。レビューの指摘で、最初の「スプラッシュの間だけ隠す・5秒で出す」を直した（通信が遅いと、ログイン済みでもフォームが見えた）。
  - タップはスプラッシュの下に通る（`pointer-events:none`）。動きが「おだやか・オフ」や自動テストでは、アニメーションなしで、待たない。
- **ログイン画面**。背景は上と同じ自分の背景、TangoLabo のロゴ、ガラスのカード、金色のログインボタンにした。
  - ID・入力欄・ボタンはそのまま。`autocomplete` もそのままなので、保存したパスワードの自動入力は今までどおり使える。
- **背景の記録**。`app-background.js` の `showBackground` が、背景を出すたびに `aiglish_splash_background` を更新する。写真は 540px の JPEG にしてから入れる。写真のコピーは選んだ写真ごとに1回だけ作り、あとから始まった表示を優先する（古い読み込みで上書きしない）。端末ごとの記録なので、1台を何人かで使うと、前の人の背景が出る。
- **最初の10単語のオフ**。設定の「起動・サウンド」に「ログイン時の最初の10単語」を足した（設定画面がスクロールなしで収まるよう、サウンドと同じカードに入れた）。
  - `UserProfile.loginWarmup = false` で、自動のウォームアップを出さない。プロフィールと一緒に同期する。
  - ゲストは変えられない。

**Not changed.** ログインのしくみ（ID と暗証番号の確認）。手動の `LoginWarmup.open()`。

Tests: `tests/login-splash.smoke.cjs`（最初の描画のスプラッシュ・ログアウト時はフォーム・ログイン済みはフォームを出さない（決まるまで）・削除されたアカウントはフォーム・背景の記録と読み戻し・写真の小さなコピー・おかしな値は使わない・最初の10単語のスイッチ）, `tests/settings-fit.smoke.cjs`（設定に1行足しても収まる）。

## 10.141.00.00 — iPhone で起動画面とログイン画面の「TangoLabo」の文字が出ない

**What the user saw.** iPhone で開くと、起動画面（とログイン画面）に TangoLabo の文字が出なかった。背景だけが見えていた。

**Cause.**
- iPhone では、描画を安定させるために `html.ios-stable-rendering`（rendering-safety.js）が、ページ全体のアニメーションを `animation:none!important` で止めている。
- 10.140 の文字は、ふだんの見た目を「透明・ぼかし・下にずれた状態」にして、アニメーションで見える状態にしていた。アニメーションが止まると、透明のまま残った。
- パソコンの Chromium のテストでは、このクラスが付かないので見つからなかった。

**Fix.**
- 文字と金の線は、ふだんの見た目を「見える状態」にして、アニメーションの `from` で隠れた状態から始めるようにした（`animation-fill-mode: both`）。どこでアニメーションが止まっても、文字は出る。
- 起動画面とログイン画面（`.app-splash`・`.auth-gate`）は、ウォームアップやポーカーと同じく、iPhone でもアニメーションしてよい画面に足した。動かすのは transform と opacity だけ（ぼかしは iPhone では元から止めている）。除外の一覧には ID ではなくクラスで足した（ID だとそのルールの強さが上がり、後ろにある「カードのアニメーションは動かす」などの例外に勝ってしまった。テストで見つけて直した）。

Tests: `tests/login-splash.smoke.cjs` に、iPhone のユーザーエージェントで、動き「ふつう」と「オフ」の両方で、起動画面とログイン画面の文字が見えること（opacity）を足した。直す前は opacity 0 で落ちる。

## 10.142.00.00 — 用語・年号モード用の AI プロンプト

**What the user saw.** 単語帳の取り込み画面には、「写真から抽出する」プロンプトと「英単語帳」用のプロンプトしかなかった。用語・年号モード（年号と「」から問題を作る）に合った形でAIに出させるプロンプトがなかった。

**Fix.**
- `term-prompt.js` に、用語・年号モード用のプロンプト（`TermPrompt.text`）を作った。単語帳の作成・編集画面に「用語・年号モード（日本史・用語集など。年号と「」の問題に）用プロンプトをコピー」ボタンを足した（library.js）。
- プロンプトは term-questions.js の読み方に合わせて、次のことを指示する。
  - 1行に1つの事実を書く。行の中に見出しの言葉を書かない（「どれ？」の問題の答えが見えるため）。
  - 年号は行の先頭に1つ書く。年（半角数字）・期間（1467〜1477）・世紀（12世紀、紀元前3世紀）・時代（縄文〜令和＋時代）のどれか。
  - 紀元前の年と和暦は、文の中に書く（先頭では読めないため）。
  - 覚える語を「」で囲む（1行に0〜3個）。数字だけや見出しそのものは「」にしない。
  - 見出しが1つに決まらない行には `"blankOnly":true` を付ける。
  - あまり出ない行には `"minor":true` を付ける。行は年代順に並べる。
  - 背景・因果は `sub` に書く。
- 出力は英単語帳用と同じ `{"words":[…]}` で、同じ欄に貼れる。`importAiWords`（vocab_ui.js）は `blankOnly` を捨てていたので、残すようにした。

Tests: `tests/term-prompt.smoke.cjs`。ボタンでコピーできること、主な決まりが入っていることを確かめる。プロンプトの例そのものを（コードブロックごと）取り込んで、次の問題ができることも確かめる。
- 年号：1560・1575・1582、期間：1467〜1477
- 「」の穴埋め
- 世紀と時代の問題
- blankOnly が残ること
- どの行にも見出しの言葉がないこと（作ったときの例が、この決まりを破っていたのをテストで見つけて直した）

## 10.143.00.00 — 英単語帳のプロンプト：例文ではなく前置詞や文型を問題に

**What the user saw.** 英単語帳を AI プロンプトで取り込んだ。すると「provide him with information で彼に情報を与える」「continue to grow fast で急速に成長し続ける」のような本の例文が、そのまま意味の行に入った。英語全体を答える問題になった（「」がない英語の行は、英語全体が答えになる）。前置詞や文型を答えさせたかった。

**Cause.** 英単語帳用プロンプトは「MINIMAL PHRASES の例は sub へ」と書いていたが、短すぎて AI が守らなかった。具体的な例文を、どんな型に書き直すのかも示していなかった。用語・年号モード用プロンプトには、英単語についての決まりがなかった。

**Fix.** 両方のプロンプトに、次のことをはっきり書いた（英単語帳用は library.js、用語・年号モード用は term-prompt.js の【英単語帳に使うとき】）。
- him・information のような具体的な語が入ったフレーズ・例文は meanings に入れず、sub の「フレーズ・…」に書く。
- その中の型を A・B・V・Ving で書いて meanings に入れ、前置詞・to V・Ving など答えさせたい所を「」で囲む。例：`+ A 「with」 B` / AにBを与える、`+ 「to V」` / Vし続ける。
- 「」のない英語の行は、派生語と決まった形の短い熟語だけにする。

英単語帳用プロンプトの例に provide（`+ A 「with」 B`、`+ B 「for」 A`、provision、フレーズは sub）を足した。

**Not changed.** すでに取り込んだ単語帳。プロンプトでもう一度取り込むと、同じ番号の単語が置き換わる。

Tests: `tests/term-prompt.smoke.cjs` に次のことを足した。
- 両方のプロンプトに、この決まりが入っていること。
- 英単語帳用プロンプトの例を取り込むと、provide の穴埋めが with・for・provision になり、例文は sub に入ること。
- 例のどの行にも、him・information などの具体的な語を含む英語の行がないこと。

## 10.144.00.00 — AI の取り込みで、①②の別の意味が1枚のカードになる

**What the user saw.** 英単語帳をプロンプトで取り込むと、「①発達する、〜を発達させる②〜を開発する」が1つの意味の枠（1枚のカード）に入った。

**Cause.**
- 英単語帳用プロンプトの「1. 見出し語そのものの意味（①②など）」が、①②を1つの text に並べてよいとも読める書き方だった。
- AI の出力を取り込む `importAiWords`（vocab_ui.js）は、`meanings` の要素をそのまま1枚にしていた。手で入力する「番号:単語:①…②…」の形は①②で分けるのに、こちらは分けていなかった。

**Fix.**
- `importAiWords` は、1行で①から始まり、途中にも②などがある text を、記号ごとに別の意味に分ける。品詞・minor・blankOnly はそれぞれに引き継ぐ。英語と日本語の2行の行は分けない。
- 英単語帳用プロンプトに「本の①②③は1つずつ別の meanings の要素にする（1つの text に①②を並べない。記号も書かない）」と例を足した。用語・年号モード用プロンプトにも同じことを書いた。

**Not changed.** すでに取り込んだ単語帳。その単語をもう一度プロンプトで取り込むと、同じ番号の単語が置き換わって分かれる。

Tests: `tests/term-prompt.smoke.cjs`。両方のプロンプトに決まりがあることを確かめる。①②を1つにした text が2枚に分かれて品詞・minor を引き継ぎ、番号の振り直し（6-0〜6-3）があることも確かめる。2行の英語の行と、ふつうの1つの意味はそのまま残ることも確かめる。

## 10.145.00.00 — すごろくビンゴ：「ボール消」がほかの人のカードに反映されない

**What the user saw.** スーパーアクシデントの「ボール消」で自分のボールが全部消えたのに、ほかの人のカードにはボールが残っていた。

**Cause.** 遅れではなく、書き込んでいなかった。
- 1回の振りは、まず手元のカードで計算する。共有カード（`shared/sugoroku_live2`）に書くのは、ボールを引いた回（`ball` の出来事）か、自分の分け前が残っている回だけだった。
- 「ボール消」はボールを引かずにカードを変えるので、手元のカードからは消えても、クラウドには書かれなかった。
- ほかの人の画面は共有カードを見ているので、ボールは残ったままだった。開き直すと、本人の画面にも戻っていた。

**Fix.**
- `SugorokuModel.cardTouched(before, after)` を足した。owners・bets・owed のどれかが変わったかを見る。
- 振りを共有カードに書く条件に、`reset` の出来事と「カードが変わった」を足した（sugoroku.js の `touches`）。
- 書き込みはこれまでのボールと同じトランザクションで、最新の共有カードの上で同じ振りをやり直す。そのとき自分のボールを外す。「まとめて」振るときも同じ道を通る。

**Not changed.** これまでに「ボール消」が出て、共有カードに残ったままのボールは、自動では消えない（ポイントには関係しない）。

Tests:
- `tests/sugoroku-model.test.cjs`：ボール消の振りは `cardTouched` が true、SAFE は false。
- `tests/sugoroku-shared.smoke.cjs`：A のボールを2つ共有カードに置き、スーパーアクシデントのマスでボール消を出す。共有カードから A のボールが消えることを確かめる。直す前のコードでは、この確認で落ちる。

## 10.146.00.00 — 消えたはずのボールを、プレイヤーごとに消せるように（管理者ツール）

**What the user saw.** 「ボール消」が出たのに、あとでボールが元に戻った（消える前に戻った）。

**Cause.** 10.145 より前のアプリでは、「ボール消」が共有カードに書かれていなかった（10.145 の項を参照）。消えたのはその人の画面の中だけで、共有カードを読み直すと、ボールは元のとおりに出た。10.145 で、これから出る「ボール消」は共有カードに書かれる。ただし、アプリを開き直して新しい版になった端末からだけ。前に出て残ったボールは、だれのものか記録がないので、自動では直せない。

**Fix.** 管理者ツールのプレイヤーの画面に「このプレイヤーのすごろくビンゴのボールを消す」を足した（2回押し）。
- 共有カード（`shared/sugoroku_live2`）から、その人のボールだけを1回のトランザクションで外す（掛け金 bets も 0）。
- 名前の欄（people）からも外す。ほかの人のボールと、もらえる分け前（owed）は残す。
- その人のボールがないときは「このプレイヤーのボールはカードにありません。」と出す。
- 開いている画面は、カードの変更を受け取ってすぐ反映する。

Tests: `tests/admin-players.smoke.cjs`。1回目は聞くだけで、2回目で消すことを確かめる。その人のボール2つだけが消えて、ほかの人のボールと掛け金・名前・分け前が残ることも確かめる。もう一度押すと「ありません」と出ることも確かめる。

## 10.147.00.00 — 管理者ツール：すごろくビンゴのボールをプレイヤーごとにリセット

**What the user saw.** ボールのリセットは全員分しかできなかった。10.146 でプレイヤーごとに消すボタンは足したが、プレイヤーを開いた画面の奥にあり、全員リセットの近くにはなかった。

**Fix.** 管理者ツールの最初の画面で、「すごろくビンゴのボールをリセット」（全員分）の隣に「すごろくビンゴのボールをプレイヤーごとに消す」を足した。
- 押すと共有カードを読む。ボールがある人を、名前・ID・ボールの数で、多い順に並べる。
- 「この人のボールを消す」を2回押すと、その人のボールだけが消えて、一覧からも外れる。
- 消し方は、10.146 のプレイヤー画面のボタンと同じ `clearBalls`（1回のトランザクション。掛け金 0、名前を外す。ほかの人のボールと分け前は残す）。

Tests: `tests/admin-players.smoke.cjs`。一覧がボールの数の多い順に「名前（ID）　ボールN個」で出ることを確かめる。1人を消すと、その人のボールだけが消えて一覧から外れることも確かめる。

## 10.148.00.00 — すごろくビンゴ：ヘルモードなどの進み具合が消える

**What the user saw.** ヘルモード（や位置・アイテム）が、いつの間にか消えていることがある。

**Cause.** 保存とクラウドのしくみを全部見直して、次の4つが見つかった。
1. **保存先が途中で入れ替わる。** すごろくの保存は、ポイントで遊ぶ本番（`aiglish_sugoroku_<id>`）と練習（`…_practice`）で別々。どちらに書くかを、保存のたびに `api.real()` で決めていた。`api.real()` は、クラウドの利用上限で読み取りが5分止まると false になり、5分たつと true に戻る。
   - 遊んでいる途中で止まると、本番の進み具合が練習の保存に書かれ、本番の保存は古いままになった（ヘルモードなどが消える）。
   - 練習で開いた画面のまま止まりが解けると、練習の状態が本番の保存とクラウドを上書きした。
   - 支払い（`pay`・ジャックポット）もその時点の `real()` で動くので、練習の結果が本物のポイントで払われることもありえた。
2. **ヘルモードがすぐにはクラウドに書かれない。** クラウドのコピーは、ゲーム・ミニゲーム・ジャックポット・アイテムが変わったときだけすぐ書き、ほかは最大30秒ごとだった。ヘルモードは入っていなかった。その間にほかの端末で続けると、ヘルモードのない状態から始まった。
3. **公開状態の確認に失敗すると練習版で開く。** すごろくを公開しているかを読めないとき（通信の失敗）、黙ってテスト版（練習チップ）で開いた。自分のすごろくが消えたように見えた。
4. **端末どうしの新旧の判断（rev）が上がらない操作がある。** ゲームの精算・ミニゲームの精算・ジャックポットの受け取りでは rev が上がらなかった。また開いたときに、この端末の古いコピーに待ちのゲームがあると、ほかの端末の新しいコピーを取らなかった。待ちのゲームも、比べる前に始まった。そのため、ほかの端末で済んだゲームを、もう一度遊べる（払われる）ことがあった。

**Fix.**
- 開いたときに、保存先・本番かどうか・アカウントを `bound` に決める。保存はずっとそこに書く。
- 開いたあとで本番かどうかやアカウントが変わったら（`sameMode()` が false）、画面を止める（`freeze`）。振る・保存・支払い・ジャックポットを、それ以上しない。メッセージで開き直しを頼む。クラウドの上限の知らせ（`cloud-quota-paused`）でもすぐ止める。
- 上限のため練習チップで開いたときは、「自分のすごろく（位置・ヘルモード・アイテム）は消えていません」と出す。
- ヘルモードの始まりと終わりを、すぐにクラウドに書く対象（gate）に足した。
- 公開状態を読めないときは、最後に読めた答え（`aiglish_sugoroku_open_known`。まだなければ前に見た「公開中」の記録）を使う。
- `settle`・`settleBonus` で rev を上げる。保存のたびに、gate（ゲーム・ミニゲーム・ジャックポット・アイテム・ヘルモード）が前の保存と違えば、rev を前より大きくする。
- 開いたときは、ほかの端末のコピーの rev が大きければ、この端末に待ちのゲームがあってもそちらを取る。待ちのゲーム・ミニゲーム・ジャックポットは、クラウドのコピーと比べ終わってから（最長8秒）始める。

**Not changed.**
- 2台で同じ rev から同時に遊んだときは、あとで開いたほうがそのまま残る（自動では合わせない）。
- これまでに消えた進み具合は、記録がないので戻せない。

Tests:
- `tests/sugoroku-model.test.cjs`：ゲームの精算とミニゲームの精算で rev が上がる。
- `tests/sugoroku-shared.smoke.cjs`：
  - ヘルモードが始まるとすぐクラウドのコピーに入る。
  - 開いている途中で上限の止まりが来ると止まり、本番の保存は変わらず、練習の保存にも書かれない。
  - 止まっている間に開くと練習チップで、その旨が出る。止まりが解けても練習の状態で本番を上書きしない。開き直すとヘルモードのある本番に戻る。
  - 公開状態を読めなくてもテスト版にならない。
  - ほかの端末の新しいコピー（待ちのゲームを済ませたもの）を、待ちのゲームより先に取る。
  - 直す前のコードでは、このテストの最初の確認で落ちる。

## 10.149.00.00 — 起動画面をタイトル画面のように（ゲージ・バージョン・設定）

**What the user saw.** 起動のアニメーションをもっとおしゃれにしてほしい。ゲームのタイトル画面のように、バージョンと設定を置き、読み込み中はゲージを出してほしい。

**Fix.**
- **演出**（index.html の `#appSplash`、style.css）。
  - 背景がゆっくり寄りながら明るくなる。光の粒が下から昇る。
  - TangoLabo の文字が1文字ずつ起き上がる。そのあと光が1回、文字の形の中だけを走る（`data-text` の重ね文字に `background-clip:text`）。
  - 金の線と「ことばを、毎日すこしずつ。」が出る。消えるときは少し寄りながら薄くなる。
  - 動きが「ふつう」のときは、ページの始まりから2.3秒は見せる（app-splash.js）。
  - 「おだやか・オフ」や自動テストでは、動きを止めて全部を最初から見せる。iPhone でも動く（`.app-splash` は iOS のアニメーション停止の対象外）。
- **ゲージ**。
  - app-loader.js が、保存データを読む（5%）、アプリの各スクリプトを読む（12〜85%）、と進める。
  - app-splash.js が「ログインしています…」（88%）、ログイン画面が閉じたら「準備ができました」（100%）にする。
  - ゲージは戻らない。読み込みが長いときも、15秒までは起動画面を出しておく。
  - 起動中は上の「保存データを読み込んでいます…」を隠す。エラーのときだけ出す。
- **右上の歯車と右下のバージョン**（`#appCorner`）。起動画面とログイン画面にだけ出し、アプリの上には出さない（`html.gate-open`）。
  - 歯車の中身：アニメーション（ふつう・おだやか・オフ。`aiglish_motion` に保存し、すぐ反映）、最新の状態に読み込み直す、起動の診断を開く。
  - アプリのスクリプトより前に動くので、起動が止まったときにも使える。

Tests: `tests/login-splash.smoke.cjs` に次のことを足した。
- ゲージの最後が「100%・準備ができました」になる。
- ログイン画面にバージョン（meta と同じ）と歯車が出る。
- 歯車で設定を開ける。「おだやか」を押すと保存されてすぐ反映され、選んだ印が付く。診断へのリンクがある。閉じられる。
- アプリの上では、歯車とバージョンが消える。

## 10.150.00.00 — ポイントのグラフ：今日を30分・1時間ごとに

**What the user saw.** 1日のポイントの動き（増減）のグラフがうまくいかない。24時間を1時間か30分ごとに区切って見たい。

**Cause.** ポイントのグラフ（10.138）は、1日の終わりの残高（`pointTrend`）しか記録していなかった。1日の中の動きは描けず、「1日の増減」も前の日との差だけだった。

**Fix.**
- 新しい記録 `users/{id}.pointHours { "YYYY-MM-DD": { "HHMM": 残高 } }`（日本時間。HHMM はその30分の始まり）。
  - `PointTrend.entry` が `pointTrend` と同じ書き込みで足す（書き込みの回数は増えない）。
  - 今日と昨日の分を残し、それより前の日（2〜11日前）は `deleteField` で消す。
  - 端末にも `aiglish_point_hours_<id>` で残す。
- グラフの期間に「今日」を足し、「30分ごと」「1時間ごと」を選べるようにした。
  - 各区切りの値は、その区切りの終わりの残高。記録のない区切りは前の残高のまま。今の区切りは今の残高。これからの区切りは線なし。
  - 0時は、昨日の最後の30分（なければ、それより前の日の終わり）の残高から始まる。
  - 「増減」は区切りごとの差になる。
  - 横軸は 00:00・12:00・23:30（23:00）。タップすると「13:30〜　自分 1,200pt…」と出る。
- 「1日の増減」ボタンは、日・時間の両方で使えるよう「増減」にした。
- ほかの人の分も、同じ読み込み（`fields` に `pointHours` を足した）で出る。

**Not changed.** 10.150 より前の、1日の中の動きは記録がないので出ない。

Tests:
- `tests/point-trend.test.cjs`：30分の区切り（`slot`）、書き込みの中身（今日の30分、昨日は残す、その前は消す）、30分・1時間の並び、前の残高を引き継ぐこと、昨日の終わりから始まること、今の区切り、これからは null、区切りごとの増減、読み戻しのチェック。
- `tests/point-trend.smoke.cjs`：「今日」で30分ごと（48以下の点）と1時間ごと（24以下）を切り替えられ、横軸に 00:00 と 23:00 が出る。

## 10.151.00.00 — 古いバージョンのままでは使えないように（更新の画面）

**What the user saw.** 最新版になっていない人が、古いバージョンのまま使い続けている。ログイン（TangoLabo の起動画面）のところで止めて、更新してもらいたい。

**Cause.** 新しい版が出ても、開いている版を確かめるしくみがなかった。iPhone のホーム画面アプリは、閉じずに裏から戻ることが多く、その間ずっと古い版のままだった。

**Fix.**
- index.html に `#appUpdate`（更新の画面）と、その前に動く小さなスクリプトを足した。
- 確かめ方。
  - 起動のときと、10分以上たってアプリに戻ったときに、サーバーの index.html（`?version-check=`、キャッシュなし、先頭4KB）を読み、`application-version` を比べる。
  - サーバーのほうが新しいときだけ、更新の画面が起動画面・ログイン画面・アプリの上をすべて覆う。「ver いまの版 → ver 新しい版」と出る。
  - 同じか古い版のとき、オフラインのときは、何もしない。
- 「更新する」を押すと、保存を書き出してから `?update=<新しい版>` を付けて開き直す。
- 押したのに、まだ古い版が届いたとき（2分以内）は「まだ前の版が届いています。少し待ってから、もう一度押してください」と出す。自動で開き直し続けることはしない。

**Not changed.** このしくみは 10.151 から入るので、10.150 以前のまま開いている端末は、一度開き直すまで止まらない。

Tests: `tests/app-update.smoke.cjs`
- 同じ版なら何も出ない。
- 版の比べ方。
- 新しい版があると更新の画面が出て、ログインのボタンがその下に隠れる。
- 「更新する」で `?update=` 付きで開き直し、まだ古いときは案内が出る。
- 古い版や応答なしでは何も出ない。
- アプリに戻ったときの確認でも出る。

## 10.152.00.00 — 起動のゲージが88%で止まり、ログインできない

**What the user saw.**
- 起動画面のゲージが88%から動かない。
- 動いても（起動画面が消えても）ログインできない。
- TangoLabo の下の文字（ことばを、毎日すこしずつ。）はいらない。

**Cause.**
- この端末でログインしている人は、`loadLocalState` が保存してあるアカウントでアプリを開き、ログイン画面を閉じるまで、起動画面が待つ（10.140）。
- その前に、起動前の処理がいくつもクラウドを読む（削除されたアカウントかの確認、ライブラリの削除履歴、クラウドの全体セーブ、リセットの世代）。どれも時間の上限がなく、通信が遅いと長く止まる。
- 10.140 より前は、その間ずっとログイン画面が見えていた。皆それに保存したパスワードを入れてログインし直していた（「毎回iPhoneのパスワードを自動入力している」のはこのため）。
- 10.140 からは、ログイン済みの端末ではフォームを隠したので、その逃げ道がなかった。ゲージは88%で止まった。15秒で起動画面が消えても、フォームは隠れたままで、押せるものが何もなかった。

**Fix.**
- ゲージが起動の段階（StartupMonitor の mark）に合わせて進み、何をしているかを出す：「アカウントを確認中…」89% →「記録を読み込み中…」91% →「単語帳を準備中…」93% →「記録を戻しています…」95% → … → 100%。
- 8秒たっても開かないときは、起動画面に「読み込みに時間がかかっています」と「ログイン画面を出す」「読み込み直す」を出す。
- 45秒たっても開かないときは、ログイン画面が自分から出る。
- 起動画面が勝手に消えるのは60秒にした（消えたときに何もない画面にはならない）。
- 起動画面とログイン画面の、TangoLabo の下の文字を消した。

**Not changed.** 起動前のクラウドの読み込みそのものは、待つ順番も時間も変えていない（全体セーブを戻す前にアプリを開くと、記録が混ざるおそれがあるため）。遅いときにどの段階で止まっているかは、歯車の「起動の診断」で見られる。

Tests: `tests/login-splash.smoke.cjs` に次のことを足した。
- 起動前の処理が終わらないとき、8秒で案内が出て、ゲージに段階の文字が出る。
- 「ログイン画面を出す」でフォームが出て、ゲストで試すを押せる。
- 下の文字がない。

## 10.153.00.00 — 同義語・反義語：ジャンプしない関連語、ほかの単語帳へのリンク、全単語帳で探す

**What the user saw.**
- 同義語・反義語は、その単語帳に登録された単語にしか付けられなかった。単語帳にない単語は、サブ情報に書くしかなく、開かないと見えなかった。
- ジャンプできる単語とできない単語を、カードで見分けたい。単語帳にない単語をジャンプの欄に入れたときの警告は、今までどおり欲しい。
- 一斉登録でも登録したい。
- ほかの単語帳にもジャンプしたい。
- この単語が使われているところを、全部の単語帳から探したい。

**Fix.**
- **データ**（`word-relations.js`）。
  - `links` はジャンプできる単語。同じ単語帳の単語は `{num, kind}` で、今までどおり両方向。ほかの単語帳の単語は `{num, kind, book, word}` で、一方向（その単語帳は自分のものとは限らないため）。
  - 新しく `related` を足した。ジャンプしない関連語で `{text, kind}`。
  - kind は syn 同義語・ant 反意語・rel 関連。どちらも20個まで。
  - 保存（`stripVocabProgressFromWords`）で両方を残す。本の id が読めない「ほかの単語帳へのリンク」は捨てる（同じ単語帳の同じ番号の単語と取り違えない）。
- **編集**（単語カードの編集）。欄を2つに分けた。
  - 上は「ジャンプできる単語」。この単語帳になければ、自分のほかの単語帳から同じ単語を探して候補を出し、選ぶとリンクになる。どこにもなければ「どの単語帳にも…見つかりません（単語帳にないです）。ジャンプしない関連語なら、下の欄に…」と出す。
  - 下は「ジャンプしない関連語」で、何でも入れられる。
- **カード**。
  - ジャンプできる単語は ↗ 付きのボタン。ほかの単語帳の単語には、その単語帳の名前が付く。
  - ジャンプしない単語は点線の枠の文字で、押しても何も開かない。
  - 「全単語帳で探す」を置いた。
- **ほかの単語帳へのジャンプ**（`jumpToBookWord`）。その単語帳に切り替えて、その単語のカードを開く。
  - 学習中（カードの学習・ゲーム）は移らない。
  - 編集中は「編集中の内容は保存されません。…移りますか？」と確かめる。
  - 移る前に手入力の下書きを残す。
- **全単語帳で探す**（`openWordUses` と `findUses`）。
  - 全部の単語帳の単語・意味・補足から、その単語が使われているものを並べる。英単語は単語として探す（go で good は出ない）。日本語は文字の一部として探す。
  - 押すとそこへ移る。
  - ほかの単語帳の単語は5分のあいだ覚えておき、探すたびに読み直さない。
- **一斉登録**。
  - 行の5つ目に「同=obey,comply 反=lead 関=leader」を付ける（`番号:単語:意味:サブ情報:同=…`。サブ情報がなければ「::」）。4つ目のサブ情報が「同=」で始まっても、サブ情報のまま。
  - AI の JSON（`{"words":[…]}`）では `"links":[{"word":"obey","kind":"syn"}]` か `"related"` で付ける。英単語帳用プロンプトにも書いた。
  - どちらも、全部の行を入れたあとで、その単語帳にある単語はジャンプできるリンク（両方向）、ない単語はジャンプしない関連語にする。
  - 一斉登録で同じ番号を置き換えたとき、その単語の番号・単元・リンク・関連語を残す（前は消えていた）。
- **コピーと公開**。
  - 「自分用に追加」でコピーするとき、ほかの単語帳へのリンクは持っていかない（コピーの番号に読み替えると別の単語を指すため）。関連語は持っていく。
  - 元の単語帳に合わせる（copy-follow）とき、関連語は元の単語に合わせる。ほかの単語帳へのリンクは残す。
  - 公開するときは、自分のほかの単語帳へのリンクを外す。

Tests:
- `tests/word-relations.test.cjs`：リンクと関連語の整え方（読めない本の id は捨てる）、行の関連の読み方、名前からリンクか関連語かを決める、使われている単語の探し方。
- `tests/word-relations.smoke.cjs`：一斉登録の行から、両方向のリンクと関連語ができる。「同=」で始まるサブ情報はサブ情報のまま。カードで見分けられる。編集の2つの欄。ほかの単語帳の単語を選んでリンクする。どこにもない単語は断る。保存される。ほかの単語帳へジャンプする。全単語帳で探して移る。
- `tests/word-links.smoke.cjs`：今までのリンクがそのまま動く。

## 10.154.00.00 — 取り込んだ同義語が、ほかの単語帳の見出し語ならジャンプできるように

**What the user saw.** AI や一斉登録で入れた同義語が、ほかの単語帳の見出し語にある単語でも、ジャンプしない関連語になっていた。そういう単語はジャンプできるほうがいい。

**Fix.** `WordRelationsUi.promote(words, book, before)`（vocab_ui.js）を足した。
- 一斉登録（`handleBulkWordImport`）と、単語帳の作成・編集の取り込み（library.js）のあとで動く。
- その取り込みで新しく入った関連語のうち、自分のほかの単語帳の見出し語と同じもの（大文字・小文字は区別しない。最初に見つかった単語帳）を、その単語へのリンク（`{num, kind, book, word}`）に変える。
- 自分で「ジャンプしない関連語」に入れたものと、取り込み前からあった関連語は変えない。
- ほかの単語帳の単語は、10.153 と同じく5分のあいだ覚えておく。

Tests: `tests/word-relations.smoke.cjs`（「同=obey,comply,heed」で、obey はこの単語帳のリンク、comply は関連B のリンク、heed は関連語になる。カードには comply が関連B の名前つきで出る）。

## 10.155.00.00 — AI用プロンプトを同義語・関連語に対応

What the user saw: 同義語・反意語を自動でリンクにする仕組み（10.153・10.154）に合うプロンプトがほしい。関連語の欄に意味などの余計な情報が入らず、それはサブ情報に入ってほしい。

Cause: 英単語帳用プロンプトの links の説明が短く、単語だけを書くとは言っていなかった。写真用と用語・年号モード用のプロンプトは、関連語の書き方に触れていなかった。AI が「obey（〜に従う）」と書くと、そのまま関連語になり、見出し語と一致しないのでリンクにもならない。

Fix:
- 英単語帳用プロンプト: links には辞書の見出しの形の単語だけを書く（良い例・悪い例つき）。意味や使い分けは sub の「同義語・…／反意語・…」に書く。本にない基本的な同義語・反意語は3個まで足してよい。例にも links を入れた。
- 写真用プロンプト: 5つ目の「同=… 反=… 関=…」の書き方を足した。例の1行目にも付けた。
- 用語・年号モード用プロンプト: links（関係の深い人物・出来事・用語）を足した。例にも入れた。
- 3つとも「meanings と links に入らない情報はすべて sub」と書いた。
- `WordRelations.cleanName`: AI が名前に付けてきた意味やかっこ書き（「obey（〜に従う）」「obey: 従う」「heed 注意する」「山名持豊（宗全）」）を切り離す。単語だけを関連語やリンクにし、切り離した部分は補足に「同義語・obey 〜に従う」の形で足す。補足にすでにあれば足さない。一斉登録の5つ目と AI の JSON の両方に効く。

Tests: `tests/word-relations.test.cjs`（cleanName と、補足への追加・重複なし）、`tests/term-prompt.smoke.cjs`（3つのプロンプトの文言、例を貼り戻すと関連語が単語だけで入ること）。

## 10.156.00.00 — ステータスのタブ（アプリを開いて最初に出る画面）

What the user saw: 単語帳のさらに左に新しいタブを作り、開いたときに自分のステータス（アイコン・名前・フレーム・勉強時間・ポイント・単語帳の理解度など）を凝ったデザインで見たい。

Fix:
- 下のタブのいちばん左に「ステータス」を追加し、起動時はこの画面を開く（`#view-status` が最初から active、`currentActiveTabId` の初期値も status）。単語帳のタブは今までどおり。
- `status-board.js`（`window.StatusBoard = {collect, render}`）と `status-board.css`。表示はこの端末にあるデータだけで作る（Firestore の読み取りなし）:
  - プレイヤーカード: アイコンとフレーム（RankingVisuals.avatar）、名前（名前の色つき）、称号、ランク（フレームと同じ勉強時間の8段階。色もランクごと）と次のランクまでのバー。
  - ポイント: 所持ポイント（カウントアップ）、14日間の線グラフ（`aiglish_point_trend_<id>` と今の残高）、7日間の増減、総獲得。「くわしく」で `openStudyPoints`。
  - 勉強時間: 今日・今週・合計・連続日数、14日間の棒グラフ、勉強した日数・1日の最高・平均・よく勉強する曜日。
  - 単語帳の理解度: 全単語帳の ○△×ー のリング、単語帳数・問題数・理解度を付けた数・フラッシュ回数、単語帳ごとの積み上げバー（押すとその単語帳を開く）。
- 動きは `from` のキーフレームだけで、止まった状態でも全部見える。data-motion の off/test と reduced-motion では動かない。iOS の安定表示でも動かせるよう `.status-board` を例外に足した（クラスで）。
- 読み込みが終わる前から、この端末にあるデータですぐ描く（最初の画面が空にならない）。`learning-data-ready` とタブを開いたときに描き直す。開いている間は、アカウント・単語帳の数・勉強時間（5分単位）・理解度を付けた数・フラッシュ回数・ポイントの記録が変わったら描き直す（1.5秒ごとに文字列だけ比べる。ウォームアップで理解度を付けたあとも反映）。今日の時間のタイルは30秒ごとに userStats から更新。
- 読むだけ: StudyTime.snapshot は呼ばない（今ログインしている人に台帳の持ち主を切り替える副作用があるため）。userStats に写された台帳から、合計時間・ランク・装備中のフレームを出す。
- 自分の写真は元の画像のまま大きく表示（共有のアイコンは data: 画像を64pxに縮めるため）。
- iPhone の安定表示では、入ってくるときの短い動きだけ。回り続ける光・オーラ・炎は止める。描画の復旧モードでは動きなし。color-mix を使わない古い Safari 向けに、ふつうの色の指定を先に書いた。
- autosave.js は変えない: ステータスを離れても保存は始めない。ウォームアップで付けた理解度は、ウォームアップの終わり（warmup-end）で保存される。ファイルからの復元は自分で単語帳に切り替えるが、その復元は端末の中だけで済ませる（tests/file-backups）。前回から残った保存待ちは、勉強のタブを離れたとき・スリープ・ログアウトなど今までどおりの所で送る。
- app-motion.js のタブの順番に status を足した。

Tests: `tests/status-board.smoke.cjs`（ログイン前から描かれる、最初のタブで起動時に開く、ランク・残り時間、ポイントの線・総獲得、今日/連続/14本の棒、理解度の割合と数、理解度のある単語帳だけの行と押すと開く、名前・称号がタグとして動かない、横にはみ出さない、タブを行き来・理解度が増えると描き直す、iPhone の安定表示で止まった状態が全部見えてループしない、クラウドを読まない）、`tests/autosave.test.cjs`（ステータスを離れてもクラウド保存は始めない）。テストの前提を新しい起動画面と7つのタブに合わせた: casino・idle-sleep（ガイドの項目数）・sidebar-profile・copy-follow・storage-quota・learning-ranking（単語帳から始める）。

## 10.157.00.00 — ステータスの文字を減らし、背景をより透かす

What the user saw: ステータスの画面に余計な日本語が多い。カードの背景が濃く、明るい背景になじまない。

Fix:
- 文字を減らした:
  - あいさつ（こんにちは など）、フレームのチップ、連続日数の下の一言、空のときの説明文、理解度リングの中の「○ 覚えた」をなくした。
  - ラベルを短くした: 「所持ポイント」→ POINTS、「「ダイヤ」まで あと…」→「NEXT ダイヤ　…」、「総獲得」→ 累計、「くわしく ›」→ ›、「単語帳の理解度」→ 理解度、凡例は ○ △ × ー だけ、小さな数字は 冊・問題・評価・フラッシュ、まとめは 日数・最高・平均・曜日、日付は 11/18 水。
- 背景を透かした:
  - カード 0.78 → 0.4、プレイヤーカードの地の色 不透明 → 0.42〜0.5、ランク欄 0.28 → 0.18。
  - 明るい背景でも読めるよう、文字に薄い影を付けた（グラデーションの文字は影なし）。

Tests: `tests/status-board.smoke.cjs` の文言を新しい表示に合わせた。

## 10.158.00.00 — ステータスで下のタブが画面の途中に止まる（iPhone）

What the user saw: iPhone でステータスを下までスクロールしていると、下のタブバー（と上のヘッダー、背景）が画面の途中に止まり、その下に中身が続いて見えた。

Cause (likely): ステータスは、新しいデータが来るたび（1.5秒ごとの確認で変化があったとき）に中身を全部入れ替えて描き直していた。入れ替えの一瞬だけページの高さが縮み、スクロールしている途中だと、iPhone では固定表示（タブバー・ヘッダー・背景）の位置が更新されずに取り残されることがある。描き直しのたびに入ってくる動きとカウントアップもやり直していた。

Fix:
- 描き直しの間はカードの高さを保つ（`min-height` を一時的に付ける）。
- 開いている間の描き直しは静かに行う（入ってくる動き・カウントアップなし）。
- スクロールしている最中は描き直さず、止まってから行う。

Tests: `tests/status-board.smoke.cjs`（下までスクロールした状態で新しいデータが来ても、位置と高さが変わらず、静かに描き直され、タブバーが画面の下にある）。

## 10.159.00.00 — ステータスで、スクロールすると下のタブがついてくる（iPhone）

What the user saw: 10.158 のあとも、ステータスをスクロールすると下のタブ（とヘッダー・背景）がページといっしょに動いた。

Cause: 10.158 の「描き直しで高さが縮む」は原因ではなかった（または一部だけだった）。ステータスだけはページ全体をスクロールする作りだった。この作りだと iPhone で固定表示がページといっしょに動くことがある。ほかの画面は、ページ全体ではなく中の枠でスクロールするものが多い（ユーザーなど）。ブラウザのテストでは iPhone の動きを再現できず、正確な引き金までは確かめられていない。

Fix:
- ステータスを、ヘッダー（上56px）とタブ（下60px）の間に固定した枠にした。中だけがスクロールし、ページ自体はスクロールしない（ユーザーのタブと同じ作り）。固定表示が動く余地をなくした。
- スクロール中に描き直さない判定と、読み込み後の静かな描き直しの判定を、この枠のスクロールで見るようにした。

Tests: `tests/status-board.smoke.cjs`（ページがスクロールしない、枠がヘッダーとタブの間にある、枠を下までスクロールしてデータが来ても位置が変わらず静かに描き直す、横にはみ出さない）。

## 10.160.00.00 — 勉強時間の不正を防ぐ（「開始」ボタンをなくし、手での編集は減らすだけに）

What the user saw: 勉強時間を不正に増やせないようにしたい（勉強時間タブの「開始」など）。

Cause:
- 「開始」を押すと、実際に勉強していなくても、アプリが表示されている間ずっと時間とポイントが増えた（止まるのは5分操作がないときのスリープだけ）。
- カレンダーの日の編集で、0〜1440分の好きな値にできた。ランキング・フレーム・ステータス・グループの合計に入る（ポイントには入らない）。

Fix:
- 「開始」ボタンをなくした（`#studyTimerToggle` と処理）。時間は今までの自動計測だけ。単語帳・問題集を開いている、リーダー、カード、バトル、苦手復習、ウォームアップのときだけ増える。カードの下に一言の説明を出す。
- 手での編集は減らすだけ。`StudyTimeModel.editLimit(day)` = 計測した時間（各端末の計測の合計。手の編集は除く）と今の表示の、少ないほう。入力の上限をこれにし、保存時にも確かめる（「今の N分 より多くはできません」）。スリープが引いた5分を手で戻すこともできない（設計の見直しで指摘）。
- 今までに手で増やされた記録は、そのまま（自動で減らさない）。さらに増やすことはできない。
- ポイントの付き方は変えていない（ポイントは実際の計測からだけ。編集はもともと入らない）。

Notes (残る抜け道、ここでは閉じていない):
- 単語帳や本文を開いたまま放置すると、5分のスリープまでは時間が増える。マウスを動かし続ける道具を使えば続く。
- 古い版を開いたままの端末なら増やす編集ができるが、10.151 の更新の強制で古い版はログインできない。
- データは端末側で守っているだけ（Firestore のルールは開いている）なので、開発者ツールでの書き換えは防げない。

Tests: `tests/study-time.test.cjs`（編集の上限: 計測した分、スリープで引いた分は戻せない、そのあとの勉強で上限が増える、昔の増やす編集はそれ以上増やせない）、`tests/study-time.smoke.cjs`（開始ボタンがない、学習画面で時間が進む、編集は上限まで・超えると断る、2つのタブで二重に数えない）、`tests/idle-sleep.smoke.cjs`（開始ボタンの代わりに学習画面で時間を進める）。

## 10.161.00.00 — スタンプストアはお互いのフレンドだけ、アップデートのお知らせ、🔔の並び

What the user saw:
- ストアで知らない人のスタンプが買えるのは気まずい。お互いにフレンドの人のスタンプだけにしたい。
- アップデートのたびに、内容をとても短くまとめてお知らせに流したい。
- 🔔でお知らせがいちばん下にあり、見つけにくい。

Fix:
- スタンプストア:
  - プレイヤーのストアには、お互いにフレンドの人（自分のフレンド一覧にいて、その人の一覧にも自分がいる）のスタンプだけを並べる。運営は今までどおり全部をページごとに見る。
  - 相手のフレンド一覧は、その項目だけを10分に1回読む（`UserDirectory.byIds`、REST の batchGet と項目の指定）。使えないときは文書を1件ずつ読む。
  - スタンプは `ownerId in [30人ずつ]` で読む（並べ替えは端末で行うので、複合インデックスはいらない）。
  - 判定は `StampsModel.mutualFriends`。もう買ったスタンプは今までどおり使える。
- アップデートのお知らせ:
  - `release-notes.js`（ReleaseNotes）に版ごとのとても短い要約を入れ、🔔のお知らせに運営のお知らせと並べて新しい順に出す。見出しは「アップデート 10.161」。
  - 未読の数に入るのは1週間以内のものだけ。新しい端末（まだ何も見ていない）では、使い始める前の更新は数えない。
  - CLAUDE.md の出荷手順に「release-notes.js の先頭に1件足す」を加えた。Firestore には書かない（本番のデータには触れない）。
- 🔔の並び: お知らせ（見出し「運営から」。運営とアップデート）をいちばん上にした。その下にログインボーナス、あなたへ。

Tests:
- `tests/stamps.smoke.cjs`: お互いのフレンドの C には並ぶ。片方だけフレンドの D には並ばず、案内が出る。
- `tests/stamps-model.test.cjs`: mutualFriends。
- `tests/notices.smoke.cjs`:
  - お知らせが先で、ボーナスはその下。アップデートの項目が出る。
  - 前に見たことのある端末には新しい更新が1件の未読として出て、開くと既読になる。

## 10.162.00.00 — プロフィールからフレンドに追加・外す

What the user saw: フレンド登録をどこでするのか分からない。

Cause: フレンドを追加する処理（`searchAndAddFriend`）は残っていたが、IDを入れる欄（`#friendSearchInput`）が前のアップデートで画面から消えていた。新しくフレンドになる方法がなかった。10.161 でスタンプストアをお互いのフレンドだけにしたので、ストアが空になる人が多かった。

Fix:
- people.js: 他の人のプロフィールに、フレンドの欄を付けた（ゲストと自分には出さない）。
  - 状態: 「お互いにフレンドです」「フレンドです（相手はまだ追加していません）」「相手はあなたをフレンドに追加しています」。
  - ボタン: 「フレンドに追加」「フレンドを外す」（外すときは確認する）。
- 保存は今までの追加・削除と同じ。`core_v4_friend_list`、`queueBackgroundSave`、`userStats.friends_count`、`saveUserStats`。ユーザー文書の friendList も、ここから保存される。
- `friends-changed` イベントを出す。スタンプストアは、これでお互いのフレンドの覚えを捨てて読み直す。

Tests: `tests/people-friends.smoke.cjs`（ゲストや自分には出ない、相手が追加済みと分かる、追加でお互いになり保存される、外せる）。

## 10.163.00.00 — 予定のカレンダー（週・月、計画の割り振り、やることリスト、AIで計画）

What the user saw (要望): カレンダーに自由に書き込みたい。
- テストの日を決めたら、それに合わせた勉強の計画と予定を分かりやすく出したい。
- 1週間と1か月を切り替えたい。
- 単語帳やワークの「この日までにこの番号の問題を解く」を毎日に割り振り、やることリスト（TODO）にしたい。
- AIに計画を投げて、まとめて取り込めるプロンプトがほしい。
- 場所はいちばん左のタブ（ステータス）のプロフィールの下。

Fix:
- `planner-model.js`（`PlannerModel`、画面なし、Node でテストできる）:
  - データ: events（テスト・予定・メモ）、plans（教材・番号の範囲・期間）、checks（日ごとのチェック）。
  - それぞれに更新時刻 `at` を持ち、2台の端末は項目ごとに新しいほうで合わせる。消したものは `deleted` で90日残し、消したことも相手の端末に届く。チェックを外すのも `{done:false}` として残す。
  - 計画は毎日ほぼ同じ量に分ける（`split`。はじめの日が1つ多い）。終わっていない前の日（14日まで）は今日に出す（`overdue`）。
  - AIの答えの取り込み: `importAi`。教材名はそのまま、または空白・大文字を無視して合わせる。ない名前は自由な計画にし、だめな行は理由つきで飛ばす。メモは改行を残す。
- `planner.js`（`Planner`）:
  - ステータスのプロフィールの下に、ずっと同じカードとして置く。ボードが描き直しても、選んだ日や週/月はそのまま。
  - 次のテストまで「あと◯日」を出す。ワークの「テスト日」も、読むだけのテストとして出す（ワーク側に残す）。
  - やることは、手でチェックするほか、単語帳・ワークはその日の範囲を全部評価すると自動で終わりになる。範囲が0件なら終わりにしない。端末に単語の一覧がない本は分からない扱い。
  - 「開く」: 単語帳はカードの設定をその範囲で開く（単元の選択は外す）。ワークは新しい `openWorkbookRange` でその範囲を開く。ワークは `workbookList()`（`load()`）から読む。
  - 「AIで計画」: 教材の一覧・今日の日付・決まっているテストを入れたプロンプトをコピーし、答えを貼って取り込む。
- 保存:
  - `aiglish_planner_<id>` を全体のクラウド保存に入れる。ほかのアカウントやゲストのキーは送らない。
  - 復元では、自分のキーだけを項目ごとに合わせる。合わせた結果がバックアップより多ければ、次の保存で送る。
  - ファイルのバックアップにも入れた。
  - 書き換えたあと、ステータスを離れるとクラウドに保存する（`saveAfterStudy("planner-end")`）。
  - planner-model.js は save-system の復元より前に読み込む。
- 設計の見直しで指摘された点を直した（描き直しでカードが消える、ほかのアカウントの予定が混ざる、全体での新しいほう勝ち、空の範囲が終わり扱い、改行が消える）。
- 最後の確認で指摘された点を直した:
  - 消した項目が上限に数えられて、生きている予定が押し出されていた。生きているものと消したものを別々に上限にし、いっぱいのときは知らせる。
  - 手で外したチェックが自動でまた付いた。手のチェックを優先する。ワークは計画の始めの日以降の評価だけを数える。用語・年号の本は自動では数えない。
  - 1回の描画で、本ごとの単語と評価を何度も読んでいた。1回だけにした。
  - 単語帳の範囲が0から始まると、カードがはじまらなかった。1以上にした。
  - ステータスにいるままアプリを閉じても保存されなかった。画面が隠れたときにも保存する。
  - 同じAIの答えを2回取り込むと増えた。同じものは足さない。
  - 消した計画のチェックを捨てる。復元で予定が変わったら描き直す。入ってくる動きの順番を直した。

Tests:
- `tests/planner-model.test.cjs`: 日付、割り振り、整理と上限、2台の合わせ方と消したもの、日ごとの中身、遅れ、AIの取り込み、idのない新しい項目。
- `tests/planner.smoke.cjs`:
  - 書く、週と月、計画を作る、評価で自動完了、手のチェック、描き直しで状態が残る、遅れが今日に出る。
  - プロンプトと取り込み、自分のキーだけ保存、復元の合わせ方、ワークを範囲で開く。

## 10.164.00.00 — 予定のカレンダーのマスに予定の名前を表示

What the user saw (要望): 予定のカレンダーが見にくい・使いにくい。
- 月表示のマスは日付と小さい点だけで、予定の名前はその日を押さないと分からなかった。
- 週表示も「◯件」と件数だけで、中身が見えなかった。

Fix:
- `planner-model.js`: 範囲内の日ごとの中身（種類と名前）を返す `details` を追加。予定は種類つき（テストが先）、計画のその日の分は「やること」として計画の名前で1つ。
- `planner.js`: 点をやめて、マスの中に名前のラベルを色分けで出す（テスト=赤、予定=黄、メモ=灰、やること=緑）。月は2つまで、週は3つまで、入りきらない分は「+◯」。マスも少し高くした（月 42px→62px、週 64px→98px）。
- 使い方ガイドの「予定（カレンダー）」に、マスに名前が出ることを書いた。

Tests:
- `tests/planner-model.test.cjs`: `details` の中身（テスト→メモ→やることの順、範囲外は出ない）を追加。
- `tests/planner.smoke.cjs`: 月表示でテストのマスに名前のラベルが出ることを追加。

## 10.165.00.00 — カウントダウンは3つまで、マスにやることは出さない

What the user saw (要望): あと◯日のカウントダウンを1つではなくいくつも出したい。マスの中の「範囲の単語帳」のやることがいっぱいでいらない。
- 10.164 でマスに名前を出すようにしたら、計画のやること（毎日の分）が全てのマスを埋めて、予定が見えにくくなった。

Fix:
- `planner.js`: カウントダウンを、今日以降のテストを近い順に3つまで並べて出すようにした（`upcomingTests`。計画を作るときの「次のテスト」は今まで通り1つ目を使う）。
- マスのラベルから、計画のやることを外した。予定（テスト・予定・メモ）だけを出す。やることは今まで通り下のリストに出る。
- 使い方ガイドの「予定（カレンダー）」を今の動きに合わせた。

Tests:
- `tests/planner.smoke.cjs`: カウントダウンが2つ並ぶこと（近い順）、やることがマスに出ないことを追加。

## 10.166.00.00 — 「あと◯日」に出すテストを選べる

What the user saw (要望): あと◯日のカウントダウンは、近い順に自動で出るのではなく、自分で選んだテストを出したい。

Fix:
- `planner-model.js`: データに `pinned`（カウントダウンに出すテストの id の並び）を追加。clean で整え、merge では両方の和集合にする（ピンは時計を持たないため）。ワークのテスト日（id が `work-test-…`）も選べる。
- `planner.js`: カウントダウンは、選ばれているテストだけを近い順に出す。何も選ばれていないときは今まで通り近い順に3つ。日のリストで、テストの行に📌ボタンを付けた（押すたびに出す・出さないが切り替わる。色が付いているのが出している方）。
- 使い方ガイドの「予定（カレンダー）」に📌の説明を追加。

Tests:
- `tests/planner-model.test.cjs`: pinned が clean で重複なしに残り、merge で和集合になることを追加。
- `tests/planner.smoke.cjs`: 📌で1つに絞れること、ワークのテストも選べることを追加。

## 10.167.00.00 — カレンダーを一番下へ、ステータスの再表示を止める

What the user saw (要望): 予定のカレンダーはステータスの一番下に移してほしい（「あと◯日」は今の場所のまま）。それと、ステータスのタブで画面が更新されるような動きがあるので直してほしい。
- 再表示の原因: 本が裏で読み終わるたびに `learning-data-ready` が飛び、ステータスのカードが（スクロール位置が上のときは）入場アニメーション付きで描き直されていた。本が何冊も届く間、画面が何度も更新されるように見えた。

Fix:
- `planner.js`: カウントダウンをカレンダーのカードから分け、専用のカード（`Planner.countdown()`）にした。描き直しは今まで通り planner が両方を見る。
- `status-board.js`: カードの並びを「頭・プロフィール・カウントダウン・ポイント・勉強時間・定着・カレンダー」にした。`learning-data-ready` では、表示内容の署名が変わったときだけ、静かに（入場なしで）描き直す。

Tests:
- `tests/planner.smoke.cjs`: カウントダウンがカレンダーのカードの外にあること、カレンダーがボードの最後のカードであることを追加。

## 10.169.00.00 — フレンド追加をフレンド画面に集約、ワークのAI解説を保存

What the user saw (要望): フレンド追加などがわかりにくい構造。ワークのAI解説は閉じたら消えないように（保存して）してほしい。

Fix:
- フレンド画面の先頭に「フレンドを追加」（ID検索→相手を確認して追加、`People.addFriend`）と「あなたを追加した人」（ユーザータブの読み込み済み一覧から、相手の friendList に自分がいて未追加の人。`people.js` の makePerson が `addedMe` を持つようにした）を追加。追加の入口が1画面に集まった。
- ワークのAI解説を問題（unit）自体に保存（`unit.ai = {text, q, ans, at}`、`cleanUnit`/`cleanAi` で検証、公開コピーには含めない）。開くと保存分を即表示し、Gemini は呼ばない。問題文・答えが変わっていたらその旨を表示。「作り直す」「解説を消す」ボタン付き。生成が終われば、ダイアログを閉じたあとでも保存される。保存済みの問題はAIボタンに緑の点が付く。

Tests:
- `tests/workbook-model.test.cjs`: ai が cleanUnit を生き残ること、壊れた値・長すぎる値は落ちること、公開コピーに含まれないこと。
- `tests/workbook-explanation-save.smoke.cjs`: モックGeminiで生成→保存→再表示は再リクエストなし→作り直し→削除。

## 10.168.00.00 — メニュー整理とショップ、フレンド画面、賭けられる額

What the user saw (要望): 上のポイントの下に賭けられる額も出してほしい。ハンバーガーメニューを整理してほしい（画面の動きとデータは設定に集約、ログアウトは消す）。メニューにショップを追加してスタンプショップを表示してほしい（販売はフレンドのみ）。フレンド機能でやれることを増やしてほしい（案から 1・2・3・5・7）。もともとある UI も強化できるなら。

Fix:
- ヘッダー: ポイントを2段組にし、下に「賭け あと◯pt」（カジノの今日の残り、30秒ごとに更新）。`study-points-ui.js` が `Casino.allowance()` を読む。
- メニュー: 「画面の動き」と「データとバックアップ」を設定ダイアログの中へ移し（動きのボタンは同じ id のまま）、「ログアウト」を外した。「ショップ」（スタンプストア）と「フレンド」を追加。販売がお互いフレンドのみなのは今まで通り。
- フレンド画面（`friends.js` / `friends.css`）: 今週の勉強ランキング（フレンド内、自分含む）、フレンド一覧（勉強中＝15分以内にアクティブで今日勉強した人、オンライン、お互いフレンドの印、今日・今週・合計、対戦成績）。プロフィールにも対戦成績が出る。
- 対戦成績: カジノの対戦（ダイス・ブラックジャック・チンチロ）の精算 `duelMove` で、お金が動くときに端末へ記録（`DuelRecords`、ラウンドキーで二重に数えない）。
- スタンプのプレゼント: ストアの「贈る」から、お互いフレンドに買って贈れる（`PointLoans.giftStamp`、購入と同じ取引で相手の箱へ。作った人へ代金が届く）。届いた側はストアを開くと🎁の知らせが出る（`stampGifts`、ベストエフォート）。

Tests:
- `tests/friends-model.test.cjs`: 対戦記録の二重防止と合計、勉強中の判定、ランキングの並び。
- `tests/stamps-model.test.cjs`: checkGift の条件（相手が持っている・作った人・残高など）。
- `tests/friends.smoke.cjs`: メニューの中身、設定への移設、ヘッダーの2段目、ゲストのフレンド画面。

## 10.170.00.00 — 単語帳を紙に印刷（隠す色を選べる）

What the user saw (要望): 単語帳の内容を紙に出力できるようにしてほしい。色を付けられて（オレンジペンで隠せるように）選べるようにしてほしい。

Fix:
- `book-print.js` / `book-print.css` を追加。単語帳の画面（単語一覧の上）に「🖨 紙に印刷」ボタンを出し、設定ダイアログで選べる: 隠すところ（意味／単語）、隠す色（オレンジ #ff7a00 が初期値、赤・ピンク・青・緑・紫・黒）、範囲（全部／番号／単元）、サブ情報の有無。選んだ設定は端末に覚える。
- 印刷面は専用の表（☐・No.・単語・意味）だけを @media print で出し、隠す側だけ選んだ色で印刷する。`print-color-adjust: exact` で色がそのまま紙に出る。オレンジ・赤は赤シート／暗記ペンで隠れる色。
- 純粋な部分（色・行・絞り込み・シートHTML）は `BookPrint` として切り出し、テスト可能にした。

Tests:
- `tests/book-print.test.cjs`: 色の初期値、範囲・単元の絞り込み、意味の行分け、隠す側だけに色が付くこと、HTMLエスケープ。

## 10.171.00.00 — 単語帳の印刷が無反応だったのを修正

What the user saw: 単語帳で「印刷する」を押しても何もならない。

Cause: 10.170 はアプリのページ自体に window.print() を呼んでいた。ホーム画面アプリや一部のスマホブラウザではそれが無反応で、印刷シートも画面に出ないため、押しても何も起きなかった。実機相当の確認でも、ダイアログは開くが印刷は始まらなかった。

Fix:
- 印刷シートを独立した印刷用ページとして新しいタブで開く方式に変更（`BookPrint.sheetDocumentHtml`）。ページ内に「🖨 印刷する」ボタンを持ち、読み込み後に自動でも印刷を試みる。ブラウザの共有→プリントでも印刷できる。
- タブが開けなかった場合は、アプリ内にプレビュー（印刷・閉じるボタン付き）を出すフォールバックを追加し、押したら必ず何か起きるようにした。
- 色・範囲などの印刷仕様は 10.170 のまま。

Tests:
- `tests/book-print.test.cjs`: 印刷用ページ全体（doctype・印刷ボタン・色・print-color-adjust）の確認を追加。全6件合格。

## 10.172.00.00 — 単語帳の印刷: 表の崩れと設定の追加

What the user saw: 印刷した表の一部が崩れている。色は意味と単語の両方に付けられるようにしてほしい。この画面から戻れるようにしてほしい。ページのプレビューがほしい。文字のサイズ、チェックボックスの有無、列の数（1か2）など、色々設定できるようにしてほしい。

Fix:
- 表組み: 1枚の長い表をやめ、ページサイズの塊ごとに表を分けた（`BookPrint.sheetHtml` が .bp-page を生成）。`table-layout: fixed` と列幅の固定、行の途中での改ページを避ける塊分けで、スマホ印刷でのセルのずれ・崩れを防ぐ。1ページの行数は文字サイズごとに決まる（小34／ふつう26／大20／特大16、2列はその2倍）。
- 色: 単語の色と意味の色を別々に選べるようにした（初期値: 単語くろ、意味オレンジ）。旧設定（隠す側＋色）は normalizeOptions で読み替える。
- 設定追加: 文字の大きさ（小／ふつう／大／特大）、列の数（1／2）、チェックボックス（☐）の有無。範囲とサブ情報は従来通り。設定は端末に保存。
- プレビュー: 設定ダイアログに1ページ目のライブプレビューと「○語／約○ページ」の目安を追加。印刷用ページ自体もページ単位の紙プレビュー表示になった。
- 戻る: 印刷用ページとアプリ内プレビューに「← アプリに戻る」ボタンを追加（タブを閉じる／プレビューを閉じる）。

Tests:
- `tests/book-print.test.cjs`: 両側の色、旧形式の読み替え、チェック欄の有無、文字サイズ、ページ分割と2列、戻るボタン。全8件合格。

## 10.173.00.00 — フレンド追加を名前でも（入力で候補）

What the user saw (要望): フレンド追加を名前でできるようにしてほしい。入力したら候補も出るようにしてほしい。

Fix:
- フレンド画面の追加欄を「名前かIDを入力」に変更。入力中（200msデバウンス）に、ユーザータブと同じ名簿（最近1週間遊んだ人＋フレンド、`People.list()`）から名前で候補を出し、その場で「フレンドに追加」できる。名簿が未読込なら一度だけ `People.refresh()` で読みに行く。
- 候補の並びは純関数 `FriendsModel.nameCandidates`: 完全一致→前方一致→部分一致→ID一致→ID前方一致（3文字以上）、同順位は最近遊んだ順、自分と重複は除き最大8件。空白は無視する。
- 「探す」ボタンと Enter は、候補があれば候補を、なければ従来通りIDとして直接照会する（名簿にいない人もIDで追加できる）。候補行には ID と「あなたを追加しています」、追加済みなら「フレンド済み」が出る。

Tests:
- `tests/friends-model.test.cjs`: 候補の並び・空白無視・ID一致・上限・自分除外を追加。全4件合格。

## 10.174.00.00 — 一緒に勉強中の表示・他人の単語帳の進行度・スワイプ修正

What the user saw (要望と不具合): (1) 一緒に勉強しているユーザーがいるなら、上の勉強時間の下に表示してほしい。(2) 他の人の単語帳の進行度も見えるようにしてほしい。(3) フラッシュ単語のスワイプがうまくいかないことがある。画像みたいになるのがうざい。

Fix:
- 一緒に勉強中バー: friends.js が1分ごとにフレンドの状態を確認し、勉強中（15分以内に活動＋今日の勉強あり）のフレンドがいるとヘッダー直下に固定バー「📚 一緒に勉強中＋顔と名前」を出す。タップでフレンド画面。いなければバーを消し、本文の余白も戻す（body.has-studying-bar）。
- 他人の進行度: 単語ごとの評価は本人の vocabProgress に残したまま、本ごとの要約（名前・語数・覚えた数・%）だけを本人のユーザードキュメントへ bookProgressJson として公開する（新ファイル book-progress.js、評価の保存に連動して最大1分間隔で更新）。「覚えた」は全ての意味が○の単語。フレンド画面の各行（最新に触った本）とプロフィール（全冊バー表示）で見られる。
- スワイプ: カード本体（.flashcard-wrapper-3d）に touch-action: none と -webkit-user-drag: none を持たせ、中の要素のドラッグも禁止。セッション画面の外にある予習カード・読み込みクイズでもブラウザにジェスチャを奪われない。3つのスワイプ面すべてで pointerdown の preventDefault と、カード内 dragstart の抑止（game_core.js）を追加。

Tests:
- `tests/book-progress.test.cjs` 新規3件＋ `tests/friends-model.test.cjs` 4件、全7件合格。ブラウザスモークはこの環境で Chromium が起動しないため未実施。

## 10.175.00.00 — 単語帳を開いた時にみんなの進み具合／表示を収める

What the user saw: 他の人の単語帳の理解度が見えない。単語帳を開いた時に見えるようにしてほしい。項目が多すぎるのでもっと収めてほしい（「○ 定着」を「○」のみにするなど）。

Fix:
- 単語帳を開いた時: book-progress.js が単語リストの上に「みんなの進み具合」の帯を出す。本人＋その本（同じ本ID）をやっているフレンドを、%の高い順にチップ表示（名前・バー・%）。フレンドの要約は60秒キャッシュ、本の切り替えと30秒ごとの再描画で追従する。
- 公開の確実さ: 帯の描画時に自分の要約の公開も促し（publish の60秒ガード内）、learning-data-ready でも再公開を予約するようにした。なお要約は相手が新バージョンでアプリを開いて勉強した分から反映される。
- 表示を収める: 理解度の文字ラベルを記号のみにした。単語帳の統計ポップアップの凡例（⚪︎ 定着／△ 曖昧／✕ 不可／未学習 → ○／△／✕／ー）、ワークブックの絞り込みピル（記号のみ、読み上げ用ラベルは保持）、一括変更の選択肢（○／△／✕／ー リセット）。

Tests:
- `tests/book-progress.test.cjs` 3件＋ `tests/friends-model.test.cjs` 4件、全7件合格。

## 10.176.00.00 — みんなの進み具合は詳細の円グラフ比較へ／絞り込みを記号のみに

What the user saw: 単語リスト上の帯のUIが変。選択肢（○定着など）が直っていない。みんなの進度は単語帳の「詳細」からでいい。自分の円グラフみたいに表示してほしい（比較も）。

Fix:
- 帯（10.175）を撤去し、単語帳の詳細ポップアップ（showVocabStatsPopup）に「みんなの進み具合」を追加: 自分＋その本をやっているフレンド全員の円グラフ（○緑・△黄・✕赤・ー灰、中心に○率）を○率の高い順に並べ、各行に ○n △n ✕n ーn も併記。フレンドがいなければその旨を小さく出す。
- 公開要約に counts（意味単位の ○/△/✕/ー 内訳と意味総数）を追加（book-progress.js summarizeBook/parse）。旧要約（counts なし）は比較に出さない。
- 単語帳画面の絞り込みボタン（index.html の静的ボタン）を記号のみにした: filter-ok ○、filter-so △、filter-bad ✕、filter-none ー（aria-label に元の名前を保持）。メモ・付箋はそのまま。

Tests:
- `tests/book-progress.test.cjs` に counts の検証を追加。全8件合格（friends-model 4件と合わせて）。

## 10.177.00.00 — 絞り込みを1列に／印刷は名前の右へ／カード固まり対策

What the user saw: ○などのボタンを小さくして6個1列に。印刷ボタンは単語帳名の右に。別件で、フラッシュ単語がドラッグ途中の姿勢（赤い縁の光と色付き）のまま固まることがたまにある、というスクリーンショットも届いた。

Fix:
- 絞り込み: 単語帳の filter-scroller に vocab-filter-scroller クラスを付け、グリッドを6列にして ○△✕ー・メモ・付箋 が1列に並ぶようにした。
- 印刷: book-print.js のボタンを単語リスト上の帯から、単語帳ヘッダー行（追加・編集と同じ vocab-add-word スタイル、プリンターアイコン＋「印刷」）へ移動。ヘッダーが見つからない場合のみ従来の帯にフォールバックする。
- カード固まり: スワイプ成立時に縁の光（clearEdges）を消し忘れていたのを修正。pointer capture が不意に外れた場合（lostpointercapture）もドラッグ状態を解除して中央へ戻すようにした。

Tests:
- 単体テスト対象の変更なし（既存スイートは前版で全8件合格）。ブラウザスモークはこの環境では Chromium が起動せず未実施。

## 10.178.00.00 — 詳細ボタンの形／お知らせを畳む／メニューのアイコン色を統一

What the user asked: 詳細ボタンも編集などと同じ形に。お知らせは直近のものだけ表示して他は展開式に（ログインボーナスが常に見えるくらい）。ハンバーガーメニューのアイコンは一部だけ色が付いていて変なので、全部付けるか全部付けないかはっきりさせる。

Fix:
- 詳細: vocab_ui.js の注入ボタンを vocab-add-word クラス（追加・編集・印刷と同じ形）にし、グラフのアイコン＋「詳細」にした。
- お知らせ: notices.js の描画を組み替え、ログインボーナスを最上部へ。各欄（運営から／あなたへ）は直近1件だけ表示し、残りは「以前のお知らせ（n件）を見る」で展開（状態はモジュール変数で保持、再描画でも維持）。
- メニューアイコン: 全項目に色を付けた（プロフィール=水色、ポイント=金、ショップ=ピンク、フレンド=緑、設定=紫、ガイド=橙、管理者=赤）。矢印（chevron）は一律で淡色にした。

Tests:
- 単体テスト対象の変更なし。ブラウザスモークはこの環境では Chromium が起動せず未実施。

## 10.179.00.00 — 見出しのボタンをアイコンのみに、単語帳に暗記モード（隠す）

What the user asked: 印刷・編集などの文字はいらないので綺麗に収めてほしい。モード選択を追加して、単語帳内で単語を隠す・意味を隠せるように（タップで表示）。

Fix:
- 見出し行の4ボタン（追加・編集・詳細・印刷）から文字を外し、40px四方のアイコンボタンに統一（aria-label は残した）。詳細ボタンには aria-label を追加。
- 暗記モード: 検索欄の下に「通常／単語を隠す／意味を隠す」の切替を追加。隠した側はぼかし表示になり、タップした1件だけ表示（もう一度タップで再び隠れる）。選択は端末に保存。マスクは一覧コンテナのクラスで効かせ、詳細シートなど他の場所のカードには影響しない。

Tests:
- 変換後の vocab_ui.js / book-print.js は node --check を通過。ブラウザスモークはこの環境では Chromium が起動せず未実施。

## 10.180.00.00 — 詳細ボタンの整列、隠しモードは完全に見えなく

What the user saw: 詳細（📈）ボタンが上にずれていて気になる。単語を隠すのは薄くするんじゃなく、見えないようにしてほしい。

Fix:
- 詳細ボタンはタイトル内の div に入っていたため、他のボタンと基準が違って上に見えた。見出し行（.vocab-book-heading）の直接の子として「追加」の前に移し、追加・編集・印刷と同じ flex 行で中央揃えにした。
- 隠しモードのマスクをぼかし＋半透明から opacity:0（完全に見えない）に変更。場所はそのまま残り、タップで表示・もう一度タップで再び見えなくなる動きは同じ。

Tests:
- 変換後の vocab_ui.js は node --check を通過。ブラウザスモークはこの環境では Chromium が起動せず未実施。

## 10.181.00.00 — 単語帳の並び替え、理解度グラフの単語選択

What the user asked: 単語帳の並びを並び替えられるように。理解度グラフに反映させる単語を選べるように（数は無制限、選んだ単語のみでグラフを作る）。

Fix:
- 単語帳の並び替え: 教材選択画面に「並び替え」ボタンを追加。モード中は各単語帳に ↑↓ が出て、表示順を入れ替えられる。並びは端末に保存（aiglish_book_order_<uid>）し、refreshPool が安定ソートで適用するので、選択画面・切り替えなどプールを使う場所すべてに効く。新しい単語帳は末尾に付く。
- 理解度グラフの単語選択: ステータスの理解度カードに「単語を選ぶ」を追加。単語帳を切り替えながら検索してチェック（全選択・全解除あり、件数無制限、端末に保存 aiglish_mastery_selection_<uid>）。選択がある間は、円グラフ・件数・本ごとのバーを選んだ単語だけで集計（getTextbookMasteryStats に onlyNums 引数を追加）。カードに「選んだ単語のみ（N語）」と解除ボタンを表示。

Tests:
- 変換後の app.js / library.js / status-board.js は node --check を通過。ブラウザスモークはこの環境では Chromium が起動せず未実施。

## 10.182.00.00 — 起動画面に常時表示のログイン入口

What the user approved: ログイン入口を追加する（先日の本番チェックで、ゲスト状態からログイン画面にたどり着けないことが分かったため）。

Fix:
- 起動スプラッシュのゲージの下に「ログイン画面を出す」ボタンを常時表示（data-splash-login-always）。従来は読み込みが8秒止まったときだけ出る案内の中にしかなかった。
- 押したときの動作は従来ボタンと同じ（signed-in を外してスプラッシュを閉じ、ログイン画面を出す）。ゲストの流れ・止まったときの案内・45秒の自動表示はそのまま。
- 使い方ガイドの起動画面の説明も合わせて更新。

Tests:
- 変換後の app-splash.js / usage-guide-content.js は node --check を通過。ブラウザスモークはこの環境では Chromium が起動せず未実施。

## 10.183.00.00 — 単語カードの単元を複数選べるように

What the user asked: 複数単元をまとめて単語カードできるように、チェックボックス式で選べるようにしてほしい。

Fix:
- 単語カード設定の単元は単一選択のプルダウンだったのを、チェックボックスのリストに変更（#flashcardUnitSelect → #flashcardUnitList）。いくつでも選べて、選んだ単元の単語を全部まとめて出題する。何も選ばなければ「すべての単元を出題」（従来のすべての単元と同じ）。選択中の件数は下に表示。
- 出題時の絞り込みは、選んだ単元すべての番号の和集合に変更（VocabOrder.findUnit を単元ごとに合算）。
- 予定（プランナー）から設定を開いたときのリセットも、新しいチェックボックス方式に合わせて resetFlashcardUnits() に変更。

Tests:
- 変換後の game_core.js / planner.js は node --check を通過。flashcard-settings のスモークは単元セレクトへの参照なし（今回の変更で壊れない）。ブラウザスモークはこの環境では Chromium が起動せず未実施。

## 10.184.00.00 — フレンドの進度は単語帳の詳細で見る

What the user asked: 他の人の単語帳の進度はフレンド画面じゃなくて、単語帳を開いて詳細からグラフが出るところに、他の人も同じように表示してほしい。

Fix:
- 詳細ポップアップの「みんなの進み具合」は本の id が完全一致したフレンドしか出ず、コピーした本など id が違うと同じ本でも出なかった。id で見つからなければ名前でも照合するようにし、古い形式（○△✕ーの内訳なし）の公開データでも、覚えた語数から円グラフを出せるようにした。
- フレンド画面の一覧に出ていた「一番進んでいる単語帳＋バー」と、プロフィールの「単語帳の進行度」を削除。進度は本の詳細で見る形に一本化した。

Tests:
- 変換後の vocab_ui.js / friends.js / people.js は node --check を通過。ブラウザスモークはこの環境では Chromium が起動せず未実施。

## 10.185.00.00 — 詳細の比較はフレンド／全ユーザーを選択

What the user asked: フレンドだけじゃなくて全ユーザーでいいかも（選択）。

Fix:
- 単語帳の詳細「みんなの進み具合」に範囲の切替（フレンド／全ユーザー）を追加。選択は端末に保存（aiglish_stats_peer_scope）。
- 全ユーザーは BookProgress.everyone()：最近30日に活動したプレイヤーを、フレンドと同じ小さなフィールドマスク（UserDirectory.recent）で読み、同じ本（id、なければ名前）をやっている人を並べる。REST が使えない環境では時間制限つき scan にフォールバック。表示は○率順に30人まで。
- ゲストでは全ユーザーは空（従来どおり）。

Tests:
- 変換後の book-progress.js / vocab_ui.js は node --check を通過。ブラウザスモークはこの環境では Chromium が起動せず未実施。

## 10.186.00.00 — カジノの賭け記録をクラウドにも同期

What the user asked: 「今日あと何ポイント賭けれる」が端末を変えると戻るのでは、という指摘から、賭け記録のクラウド同期を希望。

Fix:
- 賭けた量の日別記録（従来は端末の localStorage のみ）を、本人のユーザードキュメントの casinoStakedJson にも保存するようにした（casino.js）。
- セッションで最初に賭け可能量を計算するときに1回だけ読み、端末の記録と日ごとに大きい方を採用して統合。賭けるたびに（6秒デバウンス＋15秒間隔）書き戻し、画面を閉じるときにも書き出す。
- 運営リセット（shared/casino_reset）を適用済みの端末では、リセットより前に書かれたクラウド記録は統合しない（消した日が復活しないように）。リセット適用時も即座に書き出す。

Tests:
- 変換後の casino.js は node --check を通過。単体テスト全件パス。ブラウザスモークはこの環境では Chromium が起動せず未実施。

## 10.187.00.00 — 単語カードの形式（円形／長文）と、隠す表示の白マーカー化

What the user asked: 単語カードの形式を選べるように。長い文では円だと読みにくいので、問題を横長に表示し、答えは押すまで見えない画面も選べるように。あわせて単語帳の「隠す」がどこを押せば見えるか分かりにくいので白マーカー風に。

Fix:
- カード学習設定に「カードの形式」を追加（円形（今まで通り）／長文（横長））。選択は端末に保存（aiglish_flashcard_layout）。
- 長文形式（game_core.js renderFlashcardWide）：問題は横幅いっぱいのパネル（長い文はその中でスクロール）、答えは大きな丸い「答え」ボタンを押すまで非表示。押すと答えのパネルと判定ボタン（✕ わからない／△ あいまい／○ わかった）が出て、パネルへのスワイプでも今まで通り判定できる。判定・履歴・進み具合は円形と同じ処理（swipeFlashcard）を共用。
- 単語帳の隠す表示（style.css）：透明（opacity:0）から白マーカー風に変更。隠れている部分が白い帯として見えるので、押す場所が分かる。タップで表示の動きは今まで通り。

Tests:
- 変換後の game_core.js は node --check を通過。ブラウザスモークはこの環境では Chromium が起動せず未実施（実機確認待ち）。

## 10.188.00.00 — SUPER JACKPOT の額を引き上げ

What the user asked: スーパージャックポットの額をもっと上げていいかも。ユーザー平均で -20,000 くらいだから厳しくないか。

Fix:
- casino-jackpot.js の SUPER JACKPOT の計算を引き上げ：種銭 12,000 → 30,000、貯まる割合 賭けの 1% → 2%、上限 150,000 → 300,000。
- 平均的なユーザーの収支（約 -20,000pt）でも、当たれば取り返して余る額にした。通常の JACKPOT は今まで通り。
- すでに貯まっている分（sjpFrom 以降の賭け）にも新しい割合がそのまま効くので、次に表示される額から増える。

Tests:
- 変換後の casino-jackpot.js は node --check を通過。RULE の値を参照する単体テストはなし（統計テストの 12000 は集計サンプルで無関係）。

## 10.189.00.00 — 白マーカーの下から文字が透けるのを修正

What the user asked: スクショで「この場合は文字消してね？？」（単語を隠すで #2 氷河時代 の字が白マーカーの下に読めてしまう）。

Fix:
- 原因はカード全体の text-shadow（.word-row-container）。文字色を透明にしても影が字の形に残り、透けて読めていた。
- style.css の隠す表示ルールを :not(.is-revealed) に限定し直し、text-shadow:none !important と -webkit-text-fill-color:transparent を追加（子要素にも同じ指定）。白い帯だけが残り、字は完全に消える。タップで表示したときは今まで通り影も戻る。

Tests:
- CSS のみの変更。ブラウザスモークはこの環境では Chromium が起動せず未実施（実機確認待ち）。

## 10.190.00.00 — 白マーカーの白さを弱めた

What the user asked: 白の色強すぎるかも。

Fix:
- style.css の隠す表示（白マーカー）の帯を、純白グラデーション（#fff→#e9e9e9）から、少し透ける淡いグレー（rgba(226,232,240,.82)→rgba(203,213,225,.82)）に変更し、影も弱めた。文字自体は透明＋影なしで消えているので、帯を薄くしても字が透けることはない。

Tests:
- CSS のみの変更。ブラウザスモークはこの環境では Chromium が起動せず未実施（実機確認待ち）。

## 10.191.00.00 — 長文形式で端の判定チップがパネルに重なるのを修正

What the user asked: スクショで「重なってる」（長文形式で、答えパネルの左右に円形カード用の ✕覚えていない／✓覚えた の端チップが重なっている）。

Fix:
- 長文形式の表示中は、プレイ画面に fc-wide-active を付け、円形カード用の端チップ（#fcEdgeRippleLeft / Right / Top）を CSS で隠す。判定はボタンとパネルのスワイプでできるので、チップは不要。
- 円形形式に戻るとクラスが外れてチップも戻る。

Tests:
- 変換後の game_core.js は node --check を通過。ブラウザスモークはこの環境では Chromium が起動せず未実施（実機確認待ち）。

## 10.192.00.00 — 単語帳で理解度をつけると1pt

What the user asked: 単語帳で理解度つけたら1pt足そう。単語カードはそのまま2pt。

Fix:
- ポイントの獲得方法に「vocab」（単語帳の理解度）を追加：study-point-policy.js の rates に vocab: 1、DAILY_SOURCES にも追加し、ポイント履歴の表示名は「単語帳の理解度」。
- 単語帳の一覧（とポップオーバー）で ○／△／✕ を付けたとき、保存の直後に StudyPoints.reward('vocab', …) を呼ぶ。ー（未判定）では付かない。
- 1単語につき1日1回まで（他の獲得方法と共通の日別トークン）：その日に単語カードで2ptもらった単語は、理解度を付けても増えない。逆に理解度で1ptもらった単語をカードで答えると、カード分は今まで通り別枠で2pt入る。

Tests:
- 変換後の各JSは node --check を通過。変換後の study-point-policy.js を Node で読み、allowed('vocab', 1) = true / allowed('vocab', 2) = false / DAILY_SOURCES に vocab を含むことを確認。単体テストの study-points は獲得方法を列挙していないため影響なし。ブラウザスモークはこの環境では未実施。

## 10.193.00.00 — 理解度の1ptは「1単語」ではなく「1意味」ごとに

What the user asked: 1単語1ptじゃなくて1意味1ptね（10.192 への訂正）。

Fix:
- vocab_ui.js の reward 呼び出しで、対象を単語番号ではなく「単語番号:意味ID」にした。その意味につき1日1回まで1pt。意味が3つある単語なら、全部に理解度をつければ3pt。
- カードの2pt（単語単位）とは別の対象なので、同じ単語でも両方もらえる。
- ポイント履歴の「単語帳の理解度」の件数表示を「語」から「件」に変更（数えるのは意味の数になったため）。

Tests:
- 変換後の各JSは node --check を通過。ブラウザスモークはこの環境では未実施。

## 10.194.00.00 — お知らせは一度見たら消える／表紙の写真で失敗が見えるように

What the user asked: (1) 本棚に写真追加できなくなってるからできるようにして (2) 一回見たらお知らせは消えるようにしてほしい。

Notices (notices.js):
- お知らせボックスは、開いた時点でまだ見ていなかったものだけを表示するようにした。開いた時に既読化する仕組みは今まで通りで、次に開いたときには前回見たものは出てこない（運営から・更新内容・あなたへの全て）。開いている間の再描画で消えないよう、既読時刻は開いた瞬間の値で固定する。
- セクションが空の時は「新しいお知らせはありません。」と表示。展開ボタンの文言は「ほかのお知らせ（N件）を見る」に変更。

Book cover photos (library.js):
- ゲストの新規作成・編集では再現しなかったため、端末側で失敗しても無言にならないよう堅牢化した。単語帳エディタのフォームにエラーメッセージ欄（.library-editor-error）が無く、失敗時の catch 自体が例外になって理由が一切表示されなかったのが第一の問題。エラー欄を追加し、catch 側もガードした。
- 写真の読み込みに失敗しても保存全体は止めない（await coverReady を握りつぶし、今の表紙のまま保存できる。理由は写真を選んだ時点でエラー欄に出る）。
- ファイルの種類が空で返る端末（HEIC 等）でも読み込みを試みるよう、type が空なら種類チェックをスキップ。

Tests:
- 変換後の各JSは node --check を通過。ブラウザスモークはこの環境では未実施。

## 10.195.00.00 — 横長カードの端チップ重なり、今度こそ修正／判定ボタンは記号のみに

What the user said: 重なるの治ってない！／わからない とかの日本語もいらん（スクショ付き）。

Root cause of the failed 10.191 fix: the edge chips (#fcEdgeRippleLeft/Right/Top)
are appended to document.body when a session starts, NOT inside
#flashcard-play-screen — so the 10.191 rule
`.flashcard-session-screen.fc-wide-active #fcEdgeRipple…` (a descendant selector)
could never match them, and they kept painting over the wide answer panel.

Fix:
- renderFlashcardWide now hides the chips directly (inline display:none, marked
  with data-fc-wide-hidden) and sets fc-wide-active on <body>; the CSS rule was
  retargeted to `body.fc-wide-active #fcEdgeRipple…`. The chips' drag feedback
  only writes opacity/transform, which display:none overrides, so nothing can
  re-show them mid-session. The round-card path restores them (class removed,
  inline display cleared for chips it hid), and session finish removes the body
  class too.
- The wide layout's grade buttons are symbol-only now (✕／△／○, Japanese kept in
  aria-labels), drawn larger (20px), and the hint line under them is gone.

Tests:
- 変換後の各JSは node --check を通過。ブラウザスモークはこの環境では未実施。

## 10.196.00.00 — 理解度で絞った一覧で、付け替えても単語が消えない

What the user said: 単語帳で理解度で絞った時に理解度押すとその単語が消えます（見た目だけ）。

Cause: the list filter keeps a word only while one of its meanings still has a
filtered status; rating that last matching meaning re-rendered the list without
the word. The rating itself was saved fine — the word only vanished from view.

Fix (vocab_ui.js renderVocabList): words shown under the current filter
conditions stay shown. A sticky set of word numbers is kept alongside the
existing page signature (book, range, search, filter, unit); the signature
changing clears it. A word in the set passes the filter, and every word the
filter shows joins the set — so rating no longer makes a row disappear, while
changing any filter condition still re-filters from scratch.

Tests:
- 変換後のJSは node --check を通過。ブラウザスモークはこの環境では未実施。

## 10.197.00.00 — 横長モードではスワイプのヒント自体を消す

What the user said: あと治ってません／このモードの場合はスワイプのやつは（覚えているってやつたち）消してください。

The real culprits, at last: the overlapping ✕覚えていない／✓覚えた／↑上:スキップ
are NOT the #fcEdgeRipple drag glows that 10.191 and 10.195 chased — they are
three static hint divs written directly in index.html inside
#flashcard-play-screen (absolute-positioned at the stage's left/right, plus the
top skip hint). In the round layout they sit beside the card; in the wide
layout the full-width panel runs underneath them.

Fix: the three divs gained class="fc-swipe-hint", and style.css hides
.fc-swipe-hint while body.fc-wide-active is set (the class the wide renderer
already toggles since 10.195). The round layout keeps its hints. The 10.195
chip hiding stays — the drag glows should not paint over the panel either.

Tests:
- 変換後のJSは node --check を通過。ブラウザスモークはこの環境では未実施。

## 10.198.00.00 — 英文解析：熟語（複数語の見出し）も反映されるように

What the user said: 英文解析の単語帳が一部しか反映されないです。

Cause: the reader matched book entries token by token, so a multi-word
headword (熟語・フレーズ) could never be found — neither as an AI candidate
nor when painting the result. Only single-word entries ever reflected. The
candidate list was also capped at 150 entries per analysis.

Fix:
- reader-vocab.js: load() now builds a phrase list from headwords containing a
  space (a lone capital letter such as A or B in the headword is a placeholder
  matching any one word). New matchPhraseAt(tokens, i), longest first.
  candidates() runs phrase matching before single words, and the cap is raised
  150 → 250. find() also tries the -es plural (watches → watch).
- app.js (analysis rendering): each sentence's tokens are phrase-matched the
  same way; a phrase the AI confirmed (or the first match for unchecked books)
  marks its first token with the phrase entry, so it is coloured and tappable
  like any other book word.

Tests:
- 変換後の各JSは node --check を通過。ブラウザスモークはこの環境では未実施。

## 10.199.00.00 - Reader book picker lists every book

- The reader's 「参照する単語帳」 picker (and the candidate loading behind it) filtered the book pool with `!b.termMode`, which hid the shared English textbook システム英単語 from the picker for every user because its shared-index entry carries the term-mode flag, and hid any term-mode book (such as an idiom book) as well. reader-vocab.js `usable()` no longer excludes term-mode books: a Japanese term book's headwords never match English text, so including them cannot affect analysis, and every book in the pool can now be chosen. Hidden and deleted books stay excluded through the pool itself.

## 10.200.00.00 - Reader analysis survives a slow or stalled AI

- The Gemini inactivity timeout in reader.js callGeminiAnalyzer rose from 45s to 90s, so a busy model's slow first token no longer kills the analysis as often.
- While no sentence has been translated yet, the progress label now counts the elapsed wait (「AIの応答を待っています（◯秒）」), so a working wait is distinguishable from a failure.
- If nothing arrives and the request times out, the analysis retries once automatically with the other model first, saying so in the progress label.
- If the stream stalls mid-answer, the complete sentences that already arrived are salvaged (salvageSentences scans the partial JSON) and shown with their real translations, marked 「途中まで解析できました」; only the remaining sentences fall back to the placeholder. Partial results keep analysisError: true, so they are never cached as a finished analysis.

## 10.201.00.00 - Bookshelf folders can have a cover photo

- A bookshelf folder's ⋯ (フォルダの管理) dialog gained 写真を変更 / 写真を消す: the photo is shrunk like a book cover (240px JPEG) and shown in place of the 📁 in the shelf list. Renaming a folder carries its photo over; deleting the folder drops it.
- Photos live in a new device key aiglish_shelf_folder_covers ({ name: { image, at } }) and ride the shelf merge: reader-shelf-merge sides gain `covers` (newest per name wins; covers for folders that no longer exist are dropped; signature() includes them so a photo-only change still counts as a change), and save-system.js routes the key through localReaderSide / savedReaderSide / writeReaderShelf / mergeReaderMemory and the restore shelfKeys list.

## 10.202.00.00 - Filed texts no longer fall out of their folder at start

- Reproduced with a browser harness against the live build: when the device and the backup hold the same text with equal stamps (no updatedAt -- the normal state of a text saved straight into a folder) and the backup is the merge's first side (its savedAt is newer than the device mark), the backup's unfiled copy won the tie, so the text fell back to 未分類 while the text itself stayed -- the user's "folders disappear, the texts remain". Which side is first depends on unrelated saves, so it looked random.
- reader-shelf-merge.js: on a stamp tie the filed copy (folder or shelf book) now beats the unfiled one, like the existing analysed-copy rule; and the merged folder list keeps every name a surviving text still uses, even when a newer delete op for that name won the ops merge.

## 10.203.00.00 - A kill mid-save no longer rolls the bookshelf back

- Reproduced with a browser harness: when the app is killed after a shelf edit's small keys (myFolders, aiglish_shelf_meta) are written but before the shelf itself (a large value) reaches IndexedDB, the meta describes a newer shelf than storage holds. At the next start, mergeReaderShelf's isNew gate failed on that mismatch and returned null; with the change mark also older than the newest backup, the restore then replaced the whole shelf with the backup -- the user's "rolls back to quite old data" (folders and already-stored texts alike).
- mergeReaderShelf now rebuilds the device meta from the device shelf itself in that case (the mark's owner and a present tombstone list still prove the copy is this account's, in the new form; an old version's copy has no tombstones and still returns null), so the merge runs and the stored shelf survives. Only the edit that never reached storage is lost, as it must be.

## 10.204.00.00 - Read-aloud: sentences, shadowing, loops, word pronunciation

- New reader-speech.js (browser speech synthesis; no API key): each rendered sentence gets a speaker button (app.js decorate hook), and a player bar is mounted above the sentences with through / shadowing / loop modes and 0.75/1/1.25 speeds (kept on the device). Shadowing waits about as long as the sentence took to say; loop repeats each sentence 3 times (a tapped sentence loops until stopped). The sentence being read is highlighted; closing the reader stops playback.
- The word detail sheet (game_core.js openVocabDetailsSheet, shared by the wordbook, the reader and flashcards) gained a 発音を聞く button; Japanese headwords are read as Japanese.

## 10.205.00.00 - Edit a single sentence; restore decisions recorded

- The reader's sentences gained a pencil button: it edits just that sentence (the rest of the text is untouched), shelf copies of the text follow the edit with a fresh updatedAt, and only the edited sentence's translation/grammar/vocab is cleared. Re-rendering reuses the kept analysis, so no new AI call is made.
- The bookshelf rollback reported again after 10.203 could not be reproduced from the code paths left; the restore now records its decision (window.__restoreDiag: which save was chosen, the change mark, whether the shelf merge ran or why it did not) and the startup monitor includes it in its snapshot, so the diagnostics page shows it after a bad start.

## 10.206.00.00 - The bookshelf writes to storage first, ahead of the full backup

- The shelf rollback kept recurring on a device whose full backup is ~17MB (the whole store is ~37MB, and a write was still pending minutes into a session): every shelf save waited in the same IndexedDB queue as the giant backup, so closing the app could leave the shelf itself unwritten while its small keys (folders, meta, the change mark) were already through -- the next start then had only older copies to merge.
- app-storage.js gained AppStorage.flushKey(key) (one row, same commit bookkeeping as flush); reader-shelf.js shelfStored() now settles the shelf through it, falling back to the full flush. The merge/restore logic is unchanged.

## 10.207.00.00 - A renamed player keeps one name everywhere

- The display name lives in two places (the profile's nickname and the account document's playerName, which the ranking reads), and they could disagree with the pre-rename name sticking around: restoring a backup overwrote the device's profile copy with the backup's older one, and the boot-time profile merge was only queued for a periodic sync that end-only cloud saves disable, so a lagging playerName was never healed.
- restoreSaveStorage no longer restores core_v4_profile_customization_* from a backup (profile.js owns that copy and its sync, like the reader shelf). profile.js now force-syncs at boot when the merged nickname differs from the document's playerName (or the profile itself differs), so the document -- and with it the ranking -- converges to the current name.

## 10.208.00.00 - When the cloud backup is restored, the device save's shelf joins the merge

- Diagnostics from the healing launch (10.207) showed src: local, merge: ok, while the bad launch just before it was no longer recorded -- so the bad launch must have restored the other backup (the cloud one, chosen when its marker is newer), whose shelf was older, while the save on the device held the current shelf all along.
- autoLoadOnce now keeps the device save aside (window.__altLocalSave) when the cloud backup is chosen, and mergeReaderShelf merges its shelf in as a third side (an old-format device save contributes its texts only, like the existing old-format rule). The restore diagnostics also record the shelf sizes (backup / device / merged) and the device save's time when it joined, so a bad launch explains itself.

## 10.209.00.00 - A restore never unmakes a folder this device still has

- Adding a folder could make the previous folders vanish (only the new one stayed): a folder with no texts lives only in the folder list, and the restore merge could drop it on a backup's folder operations, while the newest folder -- present in every copy -- survived.
- mergeReaderShelf and mergeReaderMemory now always keep the folder names the device side currently lists (deleting a folder on this device removes it from that list first, so real deletions still stick). The restore diagnostics also record folder counts (backup / device / merged) alongside the shelf counts.

## 10.210.00.00 - A backup restore no longer overwrites this device's own shelf records

- A folder deleted on the device came back (it showed in the save dialog again): when the shelf merge could not run for a launch, the restore replaced ALL shelf keys wholesale from the backup -- including the folder operations and tombstones the merge relies on -- so the backup's older copies resurrected the folder and destroyed the record of its deletion.
- restoreSaveStorage now always skips the shelf keys when the device shelf belongs to this account (its change mark or meta says so), merged or not, and applySavedMemory falls back to the device shelf in that case. A manual file restore still replaces the shelf (it removes the change mark first), and another account's device shelf is still not kept. The 10.209 folder rescue is also refined: a delete recorded after the device's last change mark still wins over the device list.

## 10.211.00.00 - Folder rescue: only the device's own delete record holds a folder back

- The 10.210 rescue refinement compared the backup's delete time with the device change mark, but on a slow device the mark can lag the folder operations, so a re-created folder could be held back by a backup's older delete after all. The rule is now simply: a name in the device folder list is kept unless this device's own folder operations record its deletion.

## 10.212.00.00 - A rescued folder records its own keep so later merges keep it too

- The 10.211 rescue rule (keep a listed folder unless the device ops record its deletion) undid itself: the first restore wrote the merged ops -- including the backup's stale delete record -- back to the device, so the second restore of the same launch read that record as the device's own and dropped the folder again. A rescue now stamps a fresh not-deleted operation for the folder, so every later merge keeps it on the strength of that record; a real later deletion is newer still and wins as before.

## 10.213.00.00 - Startup: the shelf tab patch waits for the bookshelf renderer

- The user sent a splash-screen error from a slow launch: TypeError: window.renderBookshelf is not a function (app.js:3713). The shelf tab patch booted on a fixed 400ms timer, but on a slow device reader-shelf.js -- which defines window.renderBookshelf -- has not executed yet at that point, so the boot step died with the error on screen. The boot now retries until the renderer exists (up to about 9 seconds) instead of throwing, and the other unguarded renderBookshelf calls in app.js check typeof first, like the existing guarded call sites.

## 10.214.00.00 - Flashcards: choose which term-mode question kinds to include

- At the user's request, the card start screen gained a question-kind setting for term-mode books: まるごと (whole entry), 何年？ (year/century, typed), 何時代？ (era) and 「」穴埋め (blanks) can each be toggled off. The field shows only for term-mode books, the choice is kept on the device (aiglish_flashcard_kinds), and starting with nothing selected is refused like the status filters. startFlashcardSession's term branch now skips unselected kinds (hidden twin cards follow their parent question).

## 10.215.00.00 - A deleted folder no longer comes back through its texts

- Reproduced in the harness: the shelf merge deliberately lets a surviving filed text revive its folder name, so when a backup still held a text filed under a folder this device had deleted (the backup's folder operations had lost the deletion), the folder returned with the text inside -- which is what the user kept seeing in the save dialog. The restore now honours this device's own deletion records: when the device ops record a folder as deleted and the device list does not contain it, texts the merge brought in under that name are moved to 未分類, the name stays out of the folder list, and the delete record is refreshed so it keeps winning. Folders the device lists (including re-created ones, 10.209) are untouched, and the merge module's own rule is unchanged.

## 10.216.00.00 - A reader change counts at once, not only once its write lands

- Reproduced in the harness: the bookshelf's confirmed change mark (aiglish_reader_local) is stamped only after the shelf value itself has been written, which on a slow device lags seconds behind the change, and the full backup follows 1500ms later still. A backup saved in between therefore looked newer than the change, and closing the app inside that window let the next start restore the backup over the device (the reader history rolled back in the harness scenario). markReaderDataChanged now also records the change immediately in a small synchronous key (aiglish_reader_changed); mergeReaderShelf's newer-side choice and newerReaderData honour it, and a restore never overwrites this device's change marks. The confirmed mark still waits for the write itself, as designed. Leaving the app (hidden / pagehide) now re-settles a shelf write still in flight and stamps the mark if it has landed, and app.js's direct shelf writes (attaching an analysis) use the same confirmed marking instead of stamping at once.

## 10.217.00.00 - App motion reaches the everyday screens, iPhone included

- The motion layer (app-motion.js/css) existed, but on Apple touch devices the rendering-safety layer in style.css turned animation off page-wide outside a few game screens, so on an iPhone the everyday UI never moved. The entrances that move only transform/opacity are now allowed back under the same data-motion gate (a new restore block in the rendering-safety layer): tab fade/rise, native dialog and backdrop entrances, list row entrances, progress-bar growth, the sidebar veil and entries, the bottom-nav pill, the points glow, and the two plain-div overlay cards (sentence editor, login confirm). Blur, filters and backdrop captures stay off, and the player's "オフ" choice and the device's reduce-motion setting still stop everything.
- Coverage extended to the lists people actually open: the reveal set in app-motion.js now includes word rows, shelf entries and library book entries, capped at the first 14 rows of a batch so a whole word book cannot bury a slow phone in observers and timers.
- New: when the header points go up, the gain itself floats up from the number (+N, full mode only). The observer reads the number through a clone with the float removed, so the float's own digits never corrupt the next reading.
- Verified in the harness with an iPhone user agent (ios-stable-rendering, motion full): tab view and children animate (am-tab-in / am-tab-child), the library dialog enters (am-dialog-in), sidebar entries enter (am-side-in) with the veil fading, the points float shows the right gain twice in a row and removes itself, revealed rows stagger and settle, the 14-row cap holds, and there are no page errors. Unit tests: 516/517 (tests/flashcard-pos.test.cjs fails the same way on the previous version; unrelated).

## 10.218.00.00 - Button haptics: an iPhone switch tick, real vibration on Android

- New haptics.js. WebKit has never shipped the Vibration API, so on iPhone a transparent <label> wired to a native <input type="checkbox" switch> is laid inside each button (the technique the ios-haptics library uses): the player's own tap toggles the switch and iOS plays its system tick. A scripted click no longer fires it since iOS 26.5, which is fine — a button press is a real tap. The switch is a 1px hidden point, never under the finger, so scrolls starting on a button still scroll, and its forwarded click is stopped so the button's handlers still fire exactly once. On Android Chrome the same taps call navigator.vibrate(8) from a click listener instead.
- Skipped on purpose: buttons inside a <form> (a tap on a label runs the label's activation instead of the button's, so a submit button wearing the overlay would never submit — reproduced in the harness before this rule), buttons holding their own input/label/link, disabled buttons, and anything inside the word list (#vocabListContainer).
- Setting: the settings dialog gains a 触感 row under 画面の動き; localStorage aiglish_haptics = "on" | "off", default on. Turning it off removes every overlay at once. window.AppHaptics = { on, set }.
- A MutationObserver lays overlays on buttons created later and heals any a re-render wipes. Verified in the harness (iPhone user agent): overlays on the bottom nav, a tap switches tab exactly once and toggles the switch, the settings row turns haptics off (all overlays removed) and back on (persisted), a later-created button gains an overlay and fires once, a form submit button stays bare and submits once, no overlays inside the word list, and no page errors. The tick itself can only be felt on a real iPhone; everything else is harness-verified. Unit tests: only the pre-existing tests/flashcard-pos.test.cjs failure, as on 10.217.

## 10.219.00.00 - Word-card layout: action buttons move into the links row

- In createVocabCard (vocab_ui.js) the sticky-note, edit and delete buttons no longer sit at the card's top right. They ride at the right end of the links row, just left of 全単語帳で探す, inside a new .vocab-card-tail span. The word line's reserved right padding is gone (style.css pins padding-right:0 on .word-main-line), so a long word — in the history book the definition sentence itself — uses the full card width and wraps less.
- The number badge shows the plain number; the '#' is dropped.
- The loading-quiz pin used to append into .vocab-word-markers; that span is no longer created, and the pin's built-in fallback (append to the row, float right) takes over.
- Verified in the harness (iPhone user agent, seeded personal book): badge text is the bare number, no .vocab-word-markers in the card, the four tail buttons share one row in sticky / edit / delete / search order, the sticky toggle flips and persists through the re-render, the edit button opens the inline form, link chips coexist with the tail, and no page errors. Unit tests: only the pre-existing tests/flashcard-pos.test.cjs failure, as on 10.218.

## 10.220.00.00 - Word-card links row: icons left, search right

- Follow-up to 10.219 at the owner's request: the sticky / edit / delete cluster (.vocab-card-tail) no longer sits beside 全単語帳で探す at the right end of the links row. The icons now sit at the row's left end and 全単語帳で探す keeps the right end via its own margin-left:auto, so the row reads balanced. No other layout changed.
- Verified in the harness (iPhone user agent, seeded personal book): the three icons measure at the card's left padding edge, 全単語帳で探す at the right padding edge, all on one row; the sticky toggle and the inline edit form still work; no page errors.

## 10.221.00.00 - Word-card buttons get their own row under the link chips

- Follow-up to 10.219/10.220 at the owner's report: when a word has related-word chips, the chips wrap inside .vocab-word-links and the sticky / edit / delete buttons flowed after them, so their position shifted with the chip layout. The buttons and 全単語帳で探す now live in a .vocab-card-actions-row (flex:1 1 100%) appended after the chips: always one full-width row of its own, icons at the left end, search at the right, whatever the chips do.
- Verified in the harness (iPhone user agent, seeded personal book): a card with 6 chips wrapping over multiple lines keeps its actions row below the last chip with icons at the left padding edge and 全単語帳で探す at the right padding edge on the same line; a card without links is unchanged; the sticky toggle and the inline edit form still work; no page errors.

## 10.222.00.00 - Rating under an understanding filter no longer dismisses the card

- Owner report: with the list filtered by understanding (e.g. ✖), grading a meaning ⚪︎ made the whole word vanish, which is painful for multi-meaning words. The 10.196 stickiness protected list re-renders, but updateMeaningStatus also calls updateVocabCardUi (app.js), which faded out and removed any card failing vocabCardMatchesFilter — and that matcher still used the pre-pills scalar vocabFilter semantics: it compared each meaning's status against the pills' JSON filter string, which never matches, so under ANY active pill filter EVERY rating dismissed its card.
- Fix in app.js only: updateVocabCardUi no longer dismisses a listed card on a rating (the list's own re-render, with stickiness, owns membership), and vocabCardMatchesFilter now parses the JSON filter form and tests membership in the selected status set (scalar fallback kept).
- Verified in the harness (iPhone user agent, seeded personal book): ✖ filter shows the two ✖ words; grading one's last ✖ meaning to ⚪︎ keeps its card (rating saved); grading the other keeps it too; toggling the filter off and on re-filters normally (both words now absent). No page errors. Unit tests: only the pre-existing flashcard-pos failure.

## 10.223.00.00 - The shelf merge decides a text's place by its own clock (folderAt)

- Owner re-report (2026-12-01): the bookshelf bug is still live; what rolls back is the folder assignments (folders and texts themselves stay). Mechanism identified in reader-shelf-merge.js: one stamp (`updatedAt`) decided the WHOLE item, place included, and every edit moves it. A session that starts from an older shelf copy (its boot restore won) and edits a text re-stamps that copy — old folder included — with a fresh updatedAt; from then on that copy beats the device copy that holds the newer filing, and the assignment rolls back while the edit itself survives, exactly as reported.
- Fix: the place now has its own clock. Items carry `folderAt`, stamped only when a text is filed or moved (reader-shelf.js move / rename / delete re-files, new saves, restores; the 10.215 未分類 re-file in save-system.js stamps it too). merge() still decides the content by updatedAt, then overlays the place from whichever copy has the later folderAt. Items written before folderAt fall back to updatedAt, i.e. unchanged behaviour.
- Verified: a new merge unit test (stale-session edit cannot drag the folder back, both side orders; a genuinely later move still wins; legacy items unchanged) failed before the fix and passes after; the full unit suite passes (517, only the pre-existing flashcard-pos failure). A boot-level harness with the poisoned backup seeded (fresh edit + old folder in the save, newer filing on the device) merges to the device's folder with the backup's edited text, and the merged shelf is what gets written back. The cloud restore path itself is still not exercisable in the offline harness, and the on-device verdict is still outstanding.

## 10.224.00.00 - Study sheets (暗記シート) in the Text tab

- Owner request, spec settled with the owner the same day: a red-sheet style memorisation feature, but prompt-based (no in-app API key, mirroring the wordbook creation flow) and text-based (no photo processing). The reader tab is renamed to テキスト and gains a third sub-tab next to 解析 / 本棚.
- New files study-sheet.js / study-sheet.css, styled from the site's existing parts (sub-tab buttons, library dialogs, the reader's status colours) so it reads as a native screen. The sheet prompt asks an external AI for the passage with test-likely words wrapped in 「」 plus a タイトル line; pasting the output creates a sheet. Wrapped words render as black-marker masks; tap toggles each one, with 全部隠す / 全部出す and a per-sheet open-state saved on the device.
- Words are matched live against every usable book in textbooksPool (the open book wins ties). A revealed registered word can be graded ⚪︎△✕ from the sheet; per the owner's choice the grade is written to ALL meanings of the word through the same progress path as updateMeaningStatus (LearningData.commit, progress key + __ts, dirty mark, ranked/points hooks), and the live list is updated when the book is open. Unregistered words are listed separately with a copy button, so a book of just those words can be made with the usual prompt; matching is live, so they link automatically once the book exists.
- Sheets live in their own device key (aiglish_study_sheets_<uid>), separate from the analysis bookshelf as the owner asked; the key rides along in full saves like other device keys. Sub-tab plumbing: app.js initReaderSubTabStructure builds the third button/section, switchReaderSubTab handles 'sheet', and the sub-tab swipe is disabled while the sheet is active.
- Verified in the harness (seeded personal term book): nav label reads テキスト, three sub-tabs, empty state, create via the paste dialog (title auto-filled from the タイトル line), 4 masks with 2 matched, opening a matched mask shows the rating bar, grading ⚪︎ writes both meanings ok into the book's progress, unregistered words listed (2), 全部出す/全部隠す counts, list row meta. The rating bar's first layout squeezed the word vertically; restructured to two rows and re-verified (bar height 110px, word on one line). No page errors. Unit tests: 517 pass, only the pre-existing flashcard-pos failure.

## 10.225.00.00 - Study sheets: quiz mode with AI-made choices, English support

- Owner follow-up to 10.224: English materials (auxiliaries and other test-likely grammar points) should work too, sheets should offer multiple choice, and a graded test mode should exist as an option. Owner picks: the choices are made by the AI at sheet-creation time (similar, easily confused words, stored with the sheet, hidden outside test mode); grading reflects into the wordbook (correct = ok, wrong = bad, all meanings as in 10.224); the test opens as its own view from a button on the sheet.
- Prompt v2 (in study-sheet.js): the output gains a choices section after the passage - one line per wrapped word, "word :: distractor / ..." with 5 confusable distractors - and an English rule (auxiliaries, perfect tenses, subjunctive, relatives, comparisons, idiom key words). parseInput splits the section off the body into sheet.choices; old sheets without it fall back to distractors drawn from the sheet's own words and the matched book.
- Test view: unique words in text order, the first line containing the word as context with the word blanked, options = the answer plus (count-1) distractors (AI list first, shuffled; count selectable 2-6, persisted in aiglish_sheet_quiz_count). Grading shows the score and per-question marks, locks the answers, and writes ok/bad through the same rateWord path as manual grading. Retake reshuffles.
- English matching: buildIndex also indexes lowercased headwords and stems; lookupWord tries exact, lowercase, stemWord, then inflection stripping (mirroring reader-vocab's find), so "finished" grades the "finish" entry.
- Verified in the harness (Japanese history book + English book seeded): choices parsed for all 4 words and kept out of the normal view, 4 questions at 4 options with AI distractors used, mixed correct/wrong answers grade to 3/4 with progress written (both meanings ok for the correct multi-meaning word, bad for the wrong one, ok for must and for finish via "finished"), option count switches to 2. No page errors. Unit tests: 517 pass, only the pre-existing flashcard-pos failure.

## 10.226.00.00 - Sugoroku hell-mode badge counts squares left, not laps

- Owner request: the hell badge showed laps left, which reads as "あと1周" for the whole mode because hell is counted in squares moved (hellLaps 1 x board SIZE 100, counted down per square moved in sugoroku-model.js; a trip back does not extend it). The badge in sugoroku.js now shows the squares left directly. The usage guide's mention of the badge text follows; the start announcement and the help line ("1周の間") are unchanged.
- Verified in the harness: a seeded guest sugoroku state with hell 37 renders the badge as 37 squares left, no page errors. Unit tests: 517 pass, only the pre-existing flashcard-pos failure.

## 10.227.00.00 - The wide flashcard reveal button wears the word's understanding colour

- Owner request: the big round reveal button in the wide flashcard layout was always the same cyan. It now takes the asked word's understanding colour. vocab_ui.js gains window.flashcardWordStatus (the asked meaning's status first, then the word's overall status, then wordMemory - the same resolution as the round card's rim fallback in getFlashcardStyleByHistory); renderFlashcardWide in game_core.js tags the button fc-reveal-ok/so/bad; style.css colours it with the --word-ok/so/bad palette in the button's existing gradient shape. Unrated words keep the cyan default. The round layout has no reveal button (its rim already reflects history/status) and is unchanged.
- Verified in the harness: a seeded guest book with ok/so/bad/unrated words in the wide layout renders green/amber/red/default borders on the reveal button, no page errors. Unit tests: 517 pass, only the pre-existing flashcard-pos failure.

## 10.228.00.00 - Flashcard part of speech also reads the sub's POS segment

- Report (via a friend of the owner): no part-of-speech label on a flashcard (consider, wide layout). Narrowed down in the harness: the label mechanism is sound - a meaning or word carrying pos shows it in both layouts - but getFlashcardPartOfSpeech only ever looked at meaning.partOfSpeech/pos and word.partOfSpeech/pos. Books pasted in the text format have nowhere else to keep it: the app's own photo prompt writes the part of speech into the sub, which the flashcard never read.
- Fix (game_core.js only): getFlashcardPartOfSpeech gains a last-resort candidate - the first POS segment of the word's sub, split on the fullwidth slash. Priority is unchanged (asked meaning, then the word's own field, then the sub), so a meaning with its own pos is never overridden by the sub.
- Verified in the harness: five seeded words resolve as meaning pos / word pos / sub POS segment / meaning pos beats a conflicting sub / no data stays hidden, no page errors. Unit tests: 517 pass, only the pre-existing flashcard-pos failure. Caveat: a book that records the part of speech nowhere still shows nothing.

## 10.229.00.00 - The flashcard no longer drifts and wobbles at idle

- Owner report: a mysterious shifting animation when the flashcard opens. It was the idle decoration: .flashcard-wrapper-3d ran bubbleFloatAnim (a 4s infinite bob: translateY/scale/rotate) and the faces ran bubbleReshape (a 6s infinite border-radius morph), so the card never sat still; the iOS rendering-safety layer even re-enabled the float with !important.
- Fix (style.css only): both animation declarations removed, and the two iOS-layer lines that re-enabled/paused the float removed. The now-unused keyframes stay defined but nothing applies them. Drag/settle suppression rules, the flip, the swipe ghost and the iOS flat-face reveal fade (fcFlatReveal, a 0.18s opacity fade, not a positional shift) are unchanged.
- Verified in the harness in desktop and iPhone-UA contexts: the card's computed animation is none and its transform stays identity across samples, the faces no longer reshape, flip and swipe still work, no page errors. Unit tests: 517 pass, only the pre-existing flashcard-pos failure.

## 10.230.00.00 - Duel: the next-question button can no longer be frozen by a scoring fault

- Owner report (room battle): after a miss, pressing 次の問題 did nothing, then the next question suddenly appeared about 10 seconds later. Solo play was unaffected.
- Mechanism: tick() (100ms) updated the event banner and event/score rendering BEFORE the next-button state and the finish check. That rendering replays every player's answers (eventLine -> scoresAt -> roomScores -> replay), and replay throws on any answer record it cannot validate - e.g. one written by another app version in the same room. While a rank event was active (eventSeconds, ~8-10s), every tick threw before reaching the button update, so the button stayed on its あと3秒 penalty display, disabled, until the event ended and ticks recovered.
- Reproduced in the harness by fault injection (WordDuelModel.eventAt throwing): the button stayed disabled at あと3秒 indefinitely with an error every tick; after the fix the countdown runs down and the button enables on time with no page errors.
- Fix (word-duel.js tick() only): the next-button update and the finish check now run BEFORE the event/score rendering, and that rendering is wrapped in try/catch (it is cosmetic; the scoreboard also refreshes from snapshots and answers). No scoring semantics changed; replay validation is untouched.
- Verified: fault-injection harness PASS, normal duel flow harness (iPhone UA, 2 miss->next cycles) PASS, unit tests 517 pass + the pre-existing flashcard-pos failure.

## 10.231.00.00 - Settings: UI font choice (standard / maru / mincho)

- Owner request: フォント変えれるようにして欲しい. New フォント row in the settings dialog (under 触感), cycling 標準 -> まるみ -> 明朝 on each tap, following the haptics.js pattern (own file font-setting.js, window.AppFont, localStorage aiglish_font).
- Application: a pre-paint script in index.html sets <html data-font> from localStorage before the first paint (same pattern as data-motion); style.css defines --app-font per choice (system fonts only: Tsukushi A Round Gothic / Hiragino Maru Gothic ProN for maru, Hiragino Mincho ProN / YuMincho / Noto Serif JP for mincho) and applies it to body + form controls (which do not inherit the body font). Elements with a deliberate font of their own (reader English text, duel numerals) are untouched.
- Verified in the harness: the row cycles all three states with label/attribute/storage in sync, computed font-family of body and a button follow the choice, the choice survives a reload and is applied pre-paint, no page errors. Unit tests: 517 pass, only the pre-existing flashcard-pos failure.

## 10.232.00.00 - Vocab list resumes at the last-viewed word per book

- Owner request: 単語帳を閉じて開き直したら前回閉じたところの単語から再開してほしい (the list always reopened at the top of the first 40-word page). vocab_ui.js now keeps the topmost visible word's num per book on this device (localStorage aiglish_vocab_resume_<uid>_<bookId>, updated on scroll via rAF throttle and on pagehide). renderVocabList detects a book opening (the rendered book changed) and, when a saved word exists in the filtered list, opens its page (40/page) and scrolls the card to the top. Filter/search changes within a book do not trigger the jump.
- Companion fix in app.js loadCurrentTextbookData: applyVocabMaxRange now runs BEFORE renderVocabList. Previously the first render after a book switch still used the previous book's range end (the inputs are only re-read on render, and the programmatic value set fires no input event), so switching from a smaller book back to a bigger one showed a truncated list until some later re-render; it also would have hidden the resume target.
- Verified in the harness: 100-word book, page 2, scroll to word 55 (saved), switch to another book and back -> page 41-80 with word 55 at the top; cold boot with a saved position also opens on the saved page. Unit tests: 517 pass, only the pre-existing flashcard-pos failure.

## 10.233.00.00 - Vocab resume: also restore on same-book reopen

- Owner report: できてない (the 10.232 resume did not fire for them). Gap found: 10.232 only restored when the rendered book CHANGED (or at boot). Reopening the SAME book from the library list kept the in-memory page but never restored the scroll position (hiding the contents resets the window scroll), so a reader partway through a page landed back at that page's top — and any background render of the same book also consumed the one-shot restore.
- Fix: selectVocabLibraryBook now marks window.__vocabResumeBook with the selected id; renderVocabList treats a matching mark as an opening (page jump + scroll to the saved word) and consumes it at the pagination step. Book switches and cold boot behave as in 10.232.
- Verified in the harness (iPhone UA): mid-page-1 scroll to word 25, back to the library, reopen the same book -> word 25 at the top (previously page top); the 10.232 flows (book switch, tab switch, cold boot) still pass. Unit tests: 517 pass, only the pre-existing flashcard-pos failure.

## 10.234.00.00 - Term mode: year questions only for years set at a line's start

- Owner report: 年号モードで文章の数字を拾って意味の分からない「〜年？」を聞いてくる. Cause: term-questions.js splitWhen treated ANY 1-4 digit number at a line start as a year, so counts in a sentence (2枚の薄い膜, 6歳以上, 100種類, 2代将軍, 3年間) produced year questions (and the whole-question prompt dropped the number and prefixed a fake year label).
- Fix: splitWhen now post-validates a year lead (yearLeadOk). A lead counts as a set year only when it carries 年 (not 年間, a duration), is a span, is followed by a separator (space, 、, or end of line — the forms a set year is written in), or is a 3-4 digit number whose next character is not a counter/unit (枚・代・歳・戸・冊・次・つ・個・人・本・回・種・倍・割・円・字・行・名・匹・台・条・項・頁・月・日・時・分・秒). Centuries (N世紀) and eras are explicit and unchanged. Data files and stored texts are untouched; the same generator serves flashcards, duels and tallies.
- Verified against the owner's history book data (1,812 words): when-questions 865 -> 834; every removed one was a count line (2代/6歳/5戸/1冊/2次…), every real year kept (57、/ 794、/ 710に / 1938制定 / spans / centuries). Unit tests: 517 pass, only the pre-existing flashcard-pos failure.

## 10.235.00.00 - Per-word importance (1-5 stars)

- Owner request: 単語の重要度を設定できるように (5段階). Words carry an optional importance (integer 1-5, absent = unset). The word editor gains a 重要度 star row (tap a star to set, tap the same star again to clear; the value is written on 保存する), and a set level shows as amber stars at the card's top right.
- Persistence: stripVocabProgressFromWords keeps importance on the master word (the load path rebuilds words field by field — without this the value silently dropped, caught by the harness); the library rebuilders keep it; the AI JSON import accepts "importance": 1-5 and keeps an editor-set value when a paste does not set one.
- Verified in the harness: a preset level 4 renders ★★★★☆, setting 3 in the editor saves to storage and renders ★★★☆☆, tapping the same star clears it. Unit tests: 517 pass, only the pre-existing flashcard-pos failure.

## 10.236.00.00 - Fixed tab bar paints late while scrolling the word list

- Owner report (screenshot): the bottom tab bar (and the scroll-to-top button) appeared mid-screen when scrolling up in the word list. No code moves the bar; the likely cause is paint lag — since 10.232 the resume feature read card rects on every scroll frame, keeping the main thread busy so iOS painted the fixed chrome at a stale offset.
- Fix: the resume position is now measured only once scrolling settles (180ms debounce) and on pagehide, with live rects at that moment. (An intermediate cached-positions version was dropped: positions measured at render time drifted from the real layout and saved a word a few cards early.) The nav bar also gets its own compositor layer (transform: translateZ(0); will-change: transform) so it repaints with the viewport.
- Verified in the harness: resume saves the exact word at the settled position (55, not a few cards early); flows A/B/E (book switch, same-book reopen, tab switch, mid-page reopen) and the importance test pass. Unit tests: 517 pass, only the pre-existing flashcard-pos failure. On-device feel is the remaining check.

## 10.237.00.00 - Duel: scoring replay can no longer eat taps or kill finish()

- Owner re-report (2026-12-04): word battle still broken after 10.230. 10.230 protected tick() only. The same failure class remained wherever the session score replay (liveScores/roomScores -> replay(), which throws on any record it cannot validate) ran unguarded on the play path: answer() computed liveScores BEFORE pushing the record, so a throw ate the tap entirely (the answer was never recorded); finish()'s room path computed the answer-bonus line via roomScores outside its try/finally, so a throw left `finishing` stuck true with the timer dead and every control (including 終了する) disabled; result() called roomScores per player unguarded while building the results board.
- Fix (word-duel.js only): answer() records the answer first and treats the score replay as display-only (falls back to no delta / combo 0 on throw; the scoreboard refresh is skipped); finish() computes the bonus line in a try/catch and skips the line on throw, so the publish/settle flow always runs; result() falls back to the answered count per player on throw. Scoring semantics and replay validation are unchanged.
- Note: a poisoned room *document* cannot reach the session (validRoom() itself replays and rejects it at the snapshot gate); the exposure is the live session replay combining the player's own fresh records with the room state. Verified with a new harness (duel_room_poison_test.cjs): a 2-player room match where session-shaped roomScores calls throw — pre-fix the host's tap never registers; post-fix the answer records, time-up finish completes and the results render. duel_flow/duel_fault regressions pass. Unit tests: 517 pass, only the pre-existing flashcard-pos failure. On-device verdict outstanding.

## 10.238.00.00 - Settings: Discord account linking by 6-digit code

- What the user sees: a new 「Discord連携」 section in the settings dialog. The Discord bot's /link command issues a 6-digit code (stored by the bot in the discordLinkCodes collection, valid 10 minutes); the player pastes it here and taps 「連携する」.
- Implementation (new discord-link.js, loaded like font-setting.js): the code document discordLinkCodes/{code} is read with the app's existing Firebase SDK handles (window.fb*). Missing code, used code and expired code each stop with their own plain Japanese message. On success the player's own users/{id} document gains discordUserId / discordUsername / discordLinkedAt (merge write) and the code document is marked used with tangoUserId recorded. When the user document already has discordUserId, the section only shows 「連携中： <name> さん」 (no unlink in this version). UI reuses the settings dialog's existing .settings-api card / .search-input / .modern-btn components (same as the Gemini API key row), so no new styles or colours were added.
- Tests: local Playwright harness with a mocked Firestore layer (production Firestore untouched): valid code -> success message, the user document gains the three fields and the code is marked used with tangoUserId; expired code -> expiry message and no writes; used code -> already-used message and no writes. Unit tests: 517 pass, only the pre-existing flashcard-pos failure.

## 10.239.00.00 - Site search in the sidebar: every book, one tap to the word

- Owner request: a search box at the very top of the hamburger menu (under their own icon) that finds words across all their vocab books and jumps to the book.
- Implementation (new site-search.js; index.html gains the box under .sidebar-identity and one script tag; style.css gains the sidebar-search rules in the sidebar's existing colours/components, the input reuses .search-input): the search reuses the word-relations data layer (WordRelationsUi.booksHere / wordsOf — the same resolution behind 全単語帳で探す, with its five-minute cache of other books). Headword substring matches rank above meaning-text matches; results are capped at 30 and show headword + meaning excerpt + book name and number. Empty input collapses the results; no hits shows a short not-found note. Input is debounced (180ms) and stale runs are discarded by token.
- Jump: a tap closes the sidebar, points the book's resume key (aiglish_vocab_resume_<uid>_<bookId>) at the word, clears the in-book search/range inputs that would filter the word out, then opens the book through the single opening path (selectVocabLibraryBook) so the existing resume restore pages and scrolls to the word; the card is then outlined (.site-search-flash, a static outline, no animation) for ~2.6s. The resume feature itself is untouched.
- Verified in the harness (new site_search_test.cjs, all https blocked, two seeded books): the box is the sidebar's first block under the identity; a headword hit in another book and a meaning hit in the current book both surface with book names; tapping the meaning hit closes the sidebar, opens the book on page 41-80 with word 55 in view and flashing; a cross-book tap switches books; no-hit note and empty-collapse behave. Regression harnesses (resume, resume flows, discord link, importance, font) pass. Unit tests: 517 pass, only the pre-existing flashcard-pos failure.

## 10.240.00.00 - Flashcard: rim no longer stays behind when the card is dragged (iOS)

- Owner report (2026-12-06): thin light lines stayed visible above and below the round flashcard ("something is left over"; the owner confirmed the lines at the card's top and bottom). Photo analysis: the marks are 2px-thick arcs in the rim colour #94a3b8 lying exactly on the circle the card occupies at rest, showing at the top, bottom and right of that circle while the card itself sits dragged sideways (the photo's card is at drag offset -105/+12 px, rotated -5.25 degrees).
- Cause: the status rim around both card faces was drawn with CSS outline (style.css: outline 2px solid var(--flashcard-rim-color, #94a3b8), outline-offset 1px). On iOS Safari the outline is painted in its own pass at the card's layout position and does not follow the drag transform, so the rim stayed behind at the rest position while the card moved. Evidence: the photo's line colour (147/162/183) matches #94a3b8 (148/163/184) exactly, the band is 2px like the outline, and it lies on the rest-position rim circle; the face border is translucent white and composites to a different colour, and no other element in the app draws a ring in this colour. Desktop Chromium and desktop WebKit do not reproduce the leak (drag harness run in both), so the identification rests on the photo evidence plus elimination of every other candidate.
- Fix (style.css only, one rule): the rim is now an ::after ring on each face (inset -3px, 2px border in the same var(--flashcard-rim-color), border-radius 50%), which paints as part of the face itself and follows the card. The band geometry matches the old outline (offset 1px + 2px width). Card size, swipe, flip, the wide layout and the rim-colour logic are untouched.
- Tests: new harness flashcard_rim_test.cjs - before: computed outline 2px solid rgb(148,163,184) on the face and no ::after ring; after: outline none, the ::after ring present with the same colour and geometry, and a pixel scan of the card's bottom edge in the rest screenshot shows the rim band at the identical position and colour before and after. Flip and drag flows run with no page errors. Regression harnesses (font, resume, resume flows, importance, site search, discord link) pass. Unit tests: 517 pass, only the pre-existing flashcard-pos failure. On-device verdict outstanding (the leak is iOS-only).

## 10.241.00.00 - Header rework: bigger frameless timer, background moves to settings, friends retired

- Owner requests (2026-12-06): (1) move the background photo setting from the header into the settings inside the hamburger menu; (2) remove the study timer's outer frame and make it bigger; (3) points and the bettable amount should update in real time (owner chose same-device scope: casino settlement and other-tab changes reflect immediately, other-device live reflection not required); (4) replace the friends display with online users (owner chose: the studying-together bar covers all users); (5) remove the friend feature (owner approved: entrances and screens go, data and base code stay, so it is reversible); (6) the stamp store shows every user's stamps (owner's choice).
- Background: the header button is removed from index.html; the settings dialog's 画面の動き・データ group gains a 背景 nav-row (backgroundMenuButton / backgroundMenuValue, same shape as the font row). app-background.js: the picker-opening body became a named openPicker() (also window.openBackgroundPicker), wired to the settings row; apply() no longer touches the removed header button unconditionally (that call would have thrown on every apply) and instead keeps the settings row's current-choice label in sync. Storage keys and the picker itself are unchanged.
- Timer: style.css drops the border/border-radius on .header-study-time and raises the size in all three rules that decide it (base 13px -> 18px, header override 12px -> 18px, <=360px 11px -> 16px), with padding tightened; the width freed by the removed background button is the budget.
- Real-time points/bettable (same device): study-points-ui.js now also listens for storage events on the wallet key (AppStorage relays other tabs' commits as synthetic storage events) and repaints the header; casino.js saveStaked() dispatches casino-allowance-changed after every stake-record write, and study-time.js tick() dispatches it when today's studied minutes change; the UI repaints the bettable amount on that event. The 30s interval remains only as a backstop. Poker settlement already returns through StudyPoints.restore() -> write() -> study-points-changed (verified by code inspection), so it repaints immediately with no change needed.
- Friends removal (UI only): the sidebar friend entrance is gone (Friends.open is unreachable; friends.js stays loaded for the studying bar and duel records). people.js: the フレンド row badge and the profile friend add/remove box are removed, and makePerson no longer keeps quiet friends listed - everyone uses the same active-this-week rule; refresh() no longer force-includes friend ids in the directory read. The studying bar (friends.js) now reads recently active users via UserDirectory.recent (scan fallback) and shows anyone online within 15 minutes who has studied today, excluding self; tapping it opens the user tab instead of the friends screen. vocab_ui.js: the book-progress comparison loses the フレンド/全ユーザー toggle and always uses BookProgress.everyone(). stamps.js: the store's non-admin branch (mutual friends only) is removed so everyone gets the same paged all-users store, and the gift picker picks recipients from the people directory instead of mutual friends; PointLoans.giftStamp and its safety flow are unchanged. Untouched on purpose: core_v4_friend_list, the user doc friendList field, save/restore paths, userStats.friends_count and title conditions.
- Guide: usage-guide-content.js updated (background from 設定， no friend registration, studying bar covers everyone, store lists everyone's stamps, gift recipients from the user tab). The two background smoke tests now open the picker through the settings row.
- Tests: new harness header_friends_test.cjs (all https blocked); unit tests and regression harnesses as recorded in the ship report. On-device verdict outstanding.
## 10.242.00.00 - Flashcard: rim residue at the rest position, second fix (iOS)

- Owner re-report (2026-12-06, on 10.241): the thin lines are "still slightly there". New photo analysis (device px / 3 = CSS px): three faint rim-coloured marks - a short arc above the rest circle, one below it, and a short vertical segment to its right - fit ONE circle exactly: centre (196.5, 448.4) CSS px (the screen centre), radius 120.75 for a 240px card; the right segment's x (317.2) equals centre+radius and its y-centre (448.7) equals the circle centre (448.4). The dragged card in the same photo carries its rim correctly (edge sample rgb 234,89,58). So the rim was painted twice: once moving with the card, once at the rest position.
- Full audit: the only paint in the app using --flashcard-rim-color was the faces' ::after ring (style.css, added in 10.240); no other element, pseudo-element, box-shadow or border uses the rim colour (all CSS files and the style generators in vocab_ui.js checked). The swipe ghost (#flashcardGhost) clones a face but is created only on release, is fixed at the release rect, scales to 0 and is removed within 850ms, so it cannot draw a rest-position circle during a held drag; the vanish ring is white, and the edge ripples are straight screen-edge gradients whose geometry does not match the fitted circle. The orphaned declaration block after .flashcard-wrapper-3d * (the lost position/width/perspective declarations) paints nothing and holds no rim colour; restoring it would change the wrapper's layout and re-enable perspective, so it is unrelated to the residue and is left as-is (recorded here as a separate finding).
- Cause: like the outline before it (10.240), the ::after ring overhangs the face's border-box (inset -3px). iOS Safari paints that overhanging decoration a second time at the card's untransformed layout position during drags, while the face's own in-box paint (background gradient, border, text) follows the transform correctly and leaves no residue - the rest circle's interior in the photo is clean background. The leak is iOS-only; Chromium and desktop WebKit do not reproduce it, so the identification rests on the photo geometry (an exact circle fit) plus the audit above.
- Fix: the ::after ring is gone. The rim is now an inset box-shadow of the face itself (inset 0 0 0 2px var(--flashcard-rim-color)) - part of the face's own paint, entirely inside the border-box, so there is no separate ring layer to leave behind. Applied in the base face rule, in the iOS rendering-safety layer's face shadow (which replaces the shadow list on iOS), and in the lq glow rules; the no-history style generator in vocab_ui.js now emits that inset shadow instead of box-shadow:none. Rim-colour logic unchanged; the visible band is the same 2px in the same colour, sitting just inside the face's white border instead of just outside it. Card size, swipe, flip and the wide layout are untouched.
- Tests: harness flashcard_rim_test.cjs rewritten for the new mechanism - computed outline none, ::after content none, the face's computed box-shadow is the rim colour inset (both the no-history inline path and, via a probe element, the history path through the stylesheet/iOS layer); a pixel scan of the rest screenshot finds the 2px rim band just inside the face edge and no rim-coloured pixels outside the face; flip and drag flows pass with no page errors (the drag rect, including its base-transform scale, is identical to the pre-fix run). Regression harnesses (font, resume, resume flows, importance, site search, discord link, header/friends) pass. Unit tests: 517 pass, only the pre-existing flashcard-pos failure. On-device verdict outstanding (the leak is iOS-only).

## 10.243.00.00 - Studying bar: swipe up to fold it into a thin strip

- Owner report (2026-12-06, on 10.241): the "一緒に勉強中" bar is in the way - it half-covers the sub-tab chips under the header (screenshot: the ranking view's 学習/ポイント/カジノ switch) and eats their taps. The owner's chosen remedy: "swipe it up to make it small".
- Cause: the bar is a fixed strip at top:56px with z-index 999. Flow content clears it via body.has-studying-bar .container padding-top, but #view-titles is itself fixed at top:56px (outside the container flow), so its ranking-header chips (66-102px) sat under the expanded bar (56-93px) and were mostly unclickable.
- Fix (friends.js / friends.css): the bar now folds. An upward swipe on the bar itself (vertical travel >= 24px, vertical beating horizontal, judged from touchstart/touchend so it works on iOS Safari) collapses it to a 22px strip showing only the label, the studying headcount and a ▾ hint; a tap on the strip or a downward swipe unfolds it. The click that trails a swipe is swallowed (600ms guard plus touchend preventDefault) so folding never also navigates. The fold state is stored per player in localStorage (aiglish_studying_bar_collapsed_<uid>) and is read at every render, so the once-a-minute poll and restarts keep it. The fold toggles instantly with no transition: the iOS rendering-safety layer kills transitions page-wide, and an animated height would fight it. Expanded behaviour is unchanged (faces + names, tap opens the user tab). The chevron hint (▴ expanded / ▾ collapsed) sits at the bar's right edge.
- The ranking view now starts below the bar instead of under it: body.has-studying-bar #view-titles { top: 93px }, folded { top: 78px }; the container padding for the folded state drops to 99px (the strip is 15px shorter than the full bar). Other fixed views (#view-status, #view-community) keep their previous position under the bar, unchanged.
- Tests: new harness studying_bar_collapse_test.cjs - bar appears expanded (37px) with the studying fixture user; expanded tap opens the user tab; on the ranking view the chips clear the bar in both states (expanded chip top 103 vs bar bottom 93; folded 88 vs 78) and elementFromPoint at the chip centre is the chip, and a real click on the ポイント chip registers (aria-pressed). Swipe up folds to 22px (label + "1人" + ▾, names hidden, stored "1", no navigation); the synthetic trailing click is swallowed; strip tap and swipe down unfold (stored "0"); a sideways swipe does nothing; after a reload the bar comes back folded. Regression harnesses (header/friends, site search, discord link, font, resume, importance) pass. Unit tests: 517 pass, only the pre-existing flashcard-pos failure. On-device verdict outstanding.

## 10.244.00.00 — コードの点検（10.163〜10.243 の変更）と直し

What the user saw: 別のAI（Muse）で進めた変更のコードの質を見て、問題があれば直してほしい。

What was found:
- テストが長いあいだ通っていなかった:
  - `tests/flashcard-pos.test.cjs` は 10.174 から失敗。game_core.js の先頭に `document` を使う処理が入り、テストが読む範囲で落ちていた。
  - `tests/planner.smoke.cjs` は 10.167 から、定義されていない `inDays` を使っていた。
  - `tests/stamps.smoke.cjs` は 10.241 でストアが全員のスタンプになったのに、フレンドだけの前提のままだった。
  - 全部の画面テストがブラウザの場所を `/usr/bin/chromium` に決め打ちしていて、その場所にない環境では全部失敗していた。
- コードの不具合（レビューで見つけたもの）:
  - 本棚: 前に消したフォルダを、ほかの端末で同じ名前で作り直しても、復元のときにまた消していた。中の文章も未分類に移していた。
  - カジノ: 新しい端末で、クラウドの賭けた額の記録を読む前に、空の記録で上書きすることがあった（使える額が戻ってしまう）。
  - Discord連携: コードの確認と「使用済み」の書き込みが別々だった。2人が同じコードを使えたり、途中で失敗するとコードが使えるまま残ったりした。
  - 予定: 「あと◯日」の📌を外しても、ほかの端末や古いバックアップと合わせると戻った（ピンに時刻がなかった）。
  - 本棚: 消したフォルダの表紙写真が、同期でよみがえった。
  - スタンプ: プレゼントが20件を超えると、新しいプレゼントのお知らせが出なくなった。
  - サイト内検索: 理解度の絞り込み中に結果を押すと、その単語が出ず何も起きなかった。
  - 小さなもの: 単語バトルの得点の表示が大きく出すぎることがあった。自分のスタンプを自分で贈れる道が関数に残っていた。

Fix:
- game_core.js: `dragstart` の登録は `document` があるときだけにした。
- save-system.js（`mergeReaderShelf` と `mergeReaderMemory`）: この端末の「フォルダを消した」記録より新しく作り直されたフォルダは消さない。消した記録の時刻は元のまま残す。
- casino.js: クラウドの記録を一度読んで合わせるまで、賭けた額の記録を送らない（`stakedSynced`）。読めなかったときは次の確認でもう一度読む。
- discord-link.js: コードの確認・アカウントへの書き込み・コードの使用済みを、1つのトランザクションにした。
- planner-model.js: ピンを `pins: { id: { on, at } }` にした。外すのも時刻つきで残し、新しいほうが勝つ。前の形（ID の一覧）も読める。
- reader-shelf.js / reader-shelf-merge.js: 表紙を消すときは `{ image: "", at }` を残し、合わせるときは新しいほうが勝つ。
- stamps.js: お知らせは、まだ見ていないプレゼント（`seen == false`）だけを読む。
- site-search.js: 結果を開くときに理解度の絞り込みを外す。
- word-duel.js: 前の得点が分からないときは、増えた分を出さない。stamps-model.js: 作った人は自分のスタンプを贈れない。
- テスト: ブラウザは `/usr/bin/chromium` があればそれを使い、なければ Playwright の標準のものを使う（159ファイル）。planner・stamps のテストを今の動きに合わせた。

Tests:
- `tests/planner-model.test.cjs`: ピンを外すのが合わせても戻らない、前の形を読める。
- `tests/reader-shelf-merge.test.cjs`: 消した表紙が古い写しと合わせても戻らない。
- `tests/stamps-model.test.cjs`: 自分のスタンプは贈れない。
- `/usr/bin/chromium` がない環境で全部のテストを回した。今回の変更とは別に、main の時点で29件の画面テストが失敗している（ヘッダーの作り直し・フレンド機能の廃止などのあと、テストが直されていない。中に本当の不具合が混じっている可能性がある）。次に1件ずつ確かめる。

## 10.245.00.00 — 暗記シートのテスト：下を見れば答えが分かる、問題文が長すぎる

What the user saw: 暗記シートのテストで、下の問題を見ればすぐ答えが分かる。問題文が長すぎる。

Cause: 問題文は、その語がある行（段落まるごと）の「」を外して、その語だけを ＿＿ にしたものだった。
- 同じ行にある、ほかの問題の答え（ほかの「」の語）がそのまま見えていた。だから次の問題の文に、前の問題の答えが書いてあった。
- 段落がまるごと出るので、問題文が長かった。

Fix (study-sheet.js `quizContext`):
- 問題文は、その語がある1文だけにした（。．！？ と英語のピリオドで区切る）。60字をこえるときは、空欄の前後26字ずつに切って「…」を付ける。
- その文の中のほかの「」の語は ■■ で隠す。カッコなしで書かれた答えの語（その問題の答えも、ほかの問題の答えも）も隠す。英語は単語まるごとのときだけ、2文字未満の語は隠さない。
- 空欄は「（　　）」。

Tests: `tests/study-sheet-quiz.test.cjs`（その文だけ、ほかの答えが見えない、長い文は空欄のまわりに切る、英語はピリオドで区切り単語まるごと）。画面で、3問の文にほかの答えが出ないことを確かめた。

## 10.246.00.00 — 暗記シートのテスト：■■だらけで文が分からない → 1問ずつにした

What the user saw: 10.245 のあと、1つの文に答えがたくさんある教材では「（　　）は■■の■■に影響を受けて、■■に…」となり、何を聞かれているか分からない。

Cause: 10.245 は「下の問題を見れば答えが分かる」を、文の中のほかの答えを全部 ■■ にして防いだ。答えが多い文では、文として読めなくなった。

Fix (study-sheet.js):
- 問題は1問ずつ出す。下にほかの問題がないので、ほかの問題から答えを読み取れない。
- そのため、文の中のほかの語はそのまま見せる（■■ にしない）。隠すのは、その問題の答えがカッコなしでもう一度書かれているところだけ。
- 選ぶとすぐに ○/× と正しい答えを出し（文の空欄にも答えを入れる）、「次へ」で進む。最後に「結果を見る」で、スコアと全問のふりかえりを出す。単語帳への反映（○/✕）は答えたときに行う。
- 同じ文から出る問題は続けて出さない（`spread`。直前と違う文のうち、残りの問題がいちばん多い文から次を選ぶ）。問題の順番は毎回シャッフルする。
- 1文だけにする・長い文は空欄のまわりに切る、は 10.245 のまま。

Tests: `tests/study-sheet-quiz.test.cjs`（ほかの語は読める、答えの重ね書きは隠す、長い文は切る、英語、同じ文の問題は続かない）。

## 10.247.00.00 — 暗記シートをほかの人に共有（みんなの暗記シート）

What the user saw (要望): 暗記シートをほかの人に共有したい。

Fix:
- 新しい study-sheet-share.js（`StudySheetShare`）。みんなの長文（sharedReaderTexts）と同じ形にした。
  - 保存先は `sharedStudySheets/{自分のID}__{シートID}`。中身は `{ v, by, name, title, text, choices, at }`。
  - 共有し直すと上書き（最新の内容になる）。やめると消す。ほかの人がもう追加したコピーは残る。
  - 自分が共有したシートは `aiglish_sheet_shared_<id>` に覚える。
  - 一覧は開いたときだけ読む（新しい順に20件ずつ。この画面の中で10分は読み直さない）。
  - 読んだものは、形と長さを確かめて使う（本文20000文字、選択肢は1語8つまで）。名前・題名は文字として出す。
- study-sheet.js:
  - シートの画面に「みんなに共有」を足した。共有中は「共有中」と出て、「今の内容で出し直す」「共有をやめる」ができる。
  - 一覧に「みんなの暗記シート」を足した。題名・名前・重要語の数・日付が出て、押すと最初の数行（重要語に色）を見られる。「自分のシートに追加」でコピーし、そのまま開く。同じシートをもう一度追加すると、前のコピーを開く。
  - ゲストや通信できないときは、その旨を出す。
  - メモリの中のシート一覧は、アカウントごとに読むようにした（別のアカウントのシートを使わない）。
- account-write-guard.js: 削除済みアカウントの書き込みを止める確認に、`sharedStudySheets` を足した。
- study-sheet.css: ボタンが縦に詰まらないよう折り返すようにした。「もっと見る」は、続きがないときは出さない。

Tests: `tests/study-sheet-share.smoke.cjs`（ゲストは案内が出る、A が共有して内容と名前が保存される、B が一覧で見て下見して追加、2回目は同じコピーを開く、A が出し直すと新しい内容、やめると消えて B のコピーは残る、名前・題名はタグとして動かない）。

## 10.248.00.00 — 暗記シートのテスト：選択肢の質を上げる（プロンプトと、AIの選択肢がないときの選び方）

What the user saw: テストの選択肢の質が悪い（例：「田沼意次」の問題に「新思潮」が混ざる）。

Cause:
- プロンプトの選択肢のルールが「間違えやすいものを5つ」程度で、種類（人物・地名・作品…）をそろえる指示がなかった。
- AIの選択肢がない、または足りないシートでは、シートとその単語帳の語をでたらめに選んでいた。

Fix (study-sheet.js):
- プロンプト（`SHEET_PROMPT`）の【選択肢のルール】を書き直した。
  - 5つとも正解と同じ種類にする（人物なら人物、法令なら法令…）。
  - できるだけ同じ時代・分野・単元から選ぶ。字数・書き方・終わり方（〜の乱、〜条約…）を正解に近づける。
  - 文に入れるとまちがいになる語だけにする（別名・言いかえ・正解を含む語は入れない）。ページの重要語を5つ全部に使わない。
  - 英語は同じ品詞・同じ文法の役割の語にする。でたらめな語で数を合わせない。
  - 例を付けた（田沼意次、寛政の改革、could）。
- AIの選択肢が足りないときは、答えに見た目が近い語から選ぶようにした（`likeness`）。
  - 同じ書き方（漢字・カタカナ・ひらがな・英語）、近い字数、同じ終わり方（最後の1〜3字）、英語は同じ語数を高く見る。
  - シートの語を先に、その次に単語帳の語を使う。
  - 答えを含む語・答えに含まれる語（鉄砲 / 鉄砲伝来）は、AIの選択肢でも使わない。

Tests: `tests/study-sheet-quiz.test.cjs`（寛政の改革 → 享保の改革、田沼意次 → 松平定信、could → would が先に来る。答えを含む語は選ばない）。

## 10.249.00.00 — ゲストで入るとログイン画面に戻れない

What the user saw: まちがえてゲストで入った人が、ログイン画面に戻れなくなった。

Cause: 10.168 でメニューの「ログアウト」を外した（依頼による）。ほかにログイン画面へ戻る場所がなく、ゲストの ID が端末に残るので、開き直してもゲストのまま入ってしまう。ログインしている人も、ログアウトする方法がなかった。

Fix:
- 新しい account-exit.js（`AccountExit`）。
  - ゲストのときだけ、メニューのいちばん上に「ログイン・新規登録」を出す。
  - 設定のいちばん下に「アカウント」を足した。ゲストは「ログイン画面に戻る」（今はゲストで使っている、と一言出す）、ログイン中は「ログアウト」。
  - どちらも、押すと確認を出してから `logoutToGate` を呼ぶ。ゲストには「記録はアカウントに引き継げない」、ログイン中には「記録はアカウントに保存されている」と伝える。
  - メニューと設定を開くたびに、今の状態に合わせて出し分ける。
- メニューからログアウトを外した判断はそのまま残し、ログアウトは設定の奥に置いた。

Tests: `tests/account-exit.smoke.cjs`（ゲストにはメニューに出る、設定の表示、キャンセルでは何もしない、決定でログイン画面に戻り開き直してもそのまま、ログイン中はメニューに出ず設定は「ログアウト」）。

## 10.250.00.00 — 暗記シート：隠しを控えめに、勉強時間に数える、フォルダ

What the user saw:
- 暗記シートの隠し（黒い帯）が目立ちすぎる。
- 暗記シートを使っている間、勉強時間が増えない。
- 本棚のように、暗記シートもフォルダに分けたい。

Cause:
- 隠しは `#05070c`（ほぼ黒）の帯だった。
- 勉強時間は、テキストのタブでは本文の画面（`text-reader-view`）が出ているときだけ数えていた。暗記シートは数えていなかった。

Fix:
- study-sheet.css: 隠れた語は、うすい灰色の帯と、水色の点線の下線にした。黒の後ろに隠れていた文字の影が透けないよう、影も消した。
- study-time.js（`eligible`）: テキストのタブで、暗記シートを開いている（本文かテストが出ている）間も勉強時間に数える。一覧だけのときは数えない。
- study-sheet.js: フォルダ。
  - 一覧のいちばん上に「フォルダを作る」とフォルダ（📁名前・枚数）。その下に、フォルダに入っていないシート。
  - シートの📁ボタンで、フォルダを選んで入れる（その場で新しいフォルダも作れる）。
  - フォルダを開くと中のシートが出る。「…」で名前の変更と削除ができる。削除しても、中のシートは消えず「未分類」に戻る。フォルダの中でシートを作ると、そのフォルダに入る。
  - シートには `folder` を持たせ、フォルダの名前の一覧は `aiglish_study_sheet_folders_<id>` に置く（全体のクラウド保存に入る）。
  - 新しいフォルダの選択肢の目印に NUL 文字を使うと、ブラウザが別の文字に置きかえて選べなかった。ふつうの文字列にした。

Tests: `tests/study-sheet-folders.smoke.cjs`（フォルダを作る・入れる・その場で新しく作る・開く・名前を変える・消すとシートは未分類に戻る、隠しの色が黒でない、シートを開いている間は勉強時間が増え、一覧だけでは増えない）。

## 10.251.00.00 — 暗記シート：フォルダごとの共有と、シートごとの理解度

What the user saw:
- 暗記シートをフォルダごと共有したい。あとから入れたシートも、フォローした人が見て勉強できるようにしたい。
- シートごとに、単語帳のような理解度（⚪︎△✕）を付けたい。

Cause:
- 共有は1枚ずつ（`sharedStudySheets`、10.247）で、フォルダの単位がなかった。
- ⚪︎△✕は単語帳にある語だけが単語帳側に付き、シートには何も残っていなかった。

Fix:
- study-sheet.js: シートごとの理解度。
  - シートに `marks = { 語: { s: "ok"|"so"|"bad", at } }` を持たせる。隠れた語は、単語帳にない語でも⚪︎△✕を付けられる。テストの正解・不正解も付く。
  - `__proto__` などの語はキーに使わない（オブジェクトを壊さないため）。
  - 一覧・フォルダ・シートの上に、⚪︎△✕・未の割合のゲージ。ポイントは増えない（ポイントは今まで通り、単語帳の語の評価だけ）。
- study-sheet-follow.js（新規）: フォルダ共有。
  - クラウドは `sharedSheetFolders/{fid}`（フォルダの要約：名前・シートの一覧と更新時刻）と `sharedSheetFolders/{fid}/sheets/{id}`（1枚ずつ）。`fid` は `<id>__<ランダム>` で、名前を変えても同じ。
  - 持ち主の変更（作る・入れる・出す・消す・名前の変更）は、送る変更（put / remove）として端末にためて、数秒後にトランザクションで送る。失敗したら次の起動で送り直す。クラウドの方が新しいシートは上書きしない。端末が知らないシートを消さない（一覧を作り直さない）。アカウントが変わったら送らない。
  - フォローした人は、開いたとき（30秒に1回まで）と「更新」で読み直す。読むのは要約1件と、更新時刻が変わったシートだけ。読んだ分は端末だけのコピー（`aiglish_sheetcache_<id>`、クラウド保存に入れない）。
  - フォローした人の⚪︎△✕と開いた語は、自分の側（`aiglish_sheet_follow_state_<id>`）にだけ残る。持ち主のシートやクラウドには書かない。本文が変わると、開いた語だけ戻す。
  - 共有をやめると、フォローした人には「共有が終わりました」と出て、読んであった分はそのまま使える。「自分のシートにコピー」もできる。
  - 読んだデータは確かめてから使う：要約の `by` がフォルダの持ち主か、シートの `by` も同じか、`__proto__` のような id は捨てる、長さの上限。
- account-write-guard.js: 削除済みアカウントは、ふつうの書き込み（`fbSetDoc`）でも `sharedStudySheets` / `sharedSheetFolders` に書けない。
- save-system.js: 暗記シートの鍵は、このアカウントの分だけクラウドに保存する（同じ端末のほかのアカウントの分や、フォローしたフォルダのコピーは入れない）。共有中のフォルダの印と、まだ送っていない変更も端末だけに置く（古いクラウド保存が戻ると、送り済みの変更をもう一度送ったり、やめた共有が戻ったりするため）。テストの択の数（`aiglish_sheet_quiz_count`）は今まで通り保存する。
- 送るときに要約がクラウドに無く、「共有する」からでもなければ、共有はほかで止められたとみなし、何も書かずに印を外す。何も変わっていなければ要約を書き直さない（一覧の順が動かない）。
- フォローしたフォルダを読み直す途中で失敗しても、読めた分は残す（次は残りだけ読む）。使えないシートは、変わるまで読み直さない。一覧を描くたびに端末のコピーを何度も読み直さないようにした。
- 共有中のフォルダは、ほかのフォルダと同じ名前に変えられない（まとまると、片方の共有にシートが届かなくなるため）。

選択肢の種類（同じ版）:
- What the user saw: 正解が人物名なのに、選択肢に出来事や制度が混ざる。
- Cause: AIが選択肢を付けなかった語（や足りない分）は、アプリがシートのほかの語・単語帳の語から「見た目の近さ」（字の種類・長さ・終わり方）だけで選んでいた。語の種類は見ていなかった。
- Fix (study-sheet.js):
  - 語の種類を決める：AIが付けた [人物] などの印 → 終わり方（〜の乱・〜令・〜天皇・〜藩 など）→ 終わり方で決まらない漢字の名前は、文の中で「…」は／が と主語になっていれば人物。
  - 正解と種類がはっきり違う語は、選択肢にしない（AIの選択肢も同じ）。同じ種類の語を先に使う。種類が分からない語は、そのあと。
  - プロンプト：【選択肢】の行を「語 [種類] :: …」にして、まず種類を決めさせ、人物の問題には人物名だけ、書いたあと見直す、と足した。[種類] はシートに `kinds` として残す（無くても動く）。
- Tests: `tests/study-sheet-quiz.test.cjs`（種類の判定、人物には人物だけ、[種類] の読み取り）。

Tests: `tests/study-sheet-follow.smoke.cjs`（途中で失敗した読み直し、止めた共有が古い印で戻らない、Aがフォルダを共有、Bがフォロー、Bの⚪︎はBの側だけでポイントも増えない、フォローしたシートは名前変更・共有ができない、Aが足したシートと新しい名前がBに届く（読むのは変わった分だけ）、古い端末が新しいシートを上書きしない、悪いデータを捨てる、共有をやめても読んだ分は残る、コピーとフォロー解除、クラウド保存に入る鍵）、`tests/account-write-guard.test.cjs`（削除済みアカウントは共有できない）。

## 10.252.00.00 — 曲と背景の追加・削除（運営）

What the user saw:
- 曲（BGM）と背景を追加・削除できるようにしたい（運営がみんな用に。アプリに入っている曲・背景も一覧から消せるように）。

Cause:
- 曲はアプリに入っている7曲だけで、一覧は index.html と sound-effects.js に書き込まれていた。追加・削除の仕組みがなかった。
- 背景は、運営がみんな用の写真（最大12枚）を足し引きできたが、アプリに入っている9枚は変えられなかった。

Fix:
- media-catalog.js（新規）: 運営が足した曲。
  - クラウドは `shared/media`（曲の一覧、隠したアプリの曲、消し残しの部品）と `shared/media/tracks/{id}_p{i}`（曲の中身を base64 で 900,000 文字ずつ）。
  - 10曲まで、1曲4MBまで、mp3 / m4a だけ。読み戻した一覧は確かめて切り詰める（部品の数・大きさ・形式、題名は文字として表示）。ファイルの形式はクラウドの値を使わない。
  - 曲を読むのは、BGM をオンにしてその曲を選んだ人だけ。部品は1つずつ読み、大きさと checksum を確かめてから端末（Cache Storage、id と checksum の名前）に残す。2回目からはクラウドを読まない。
  - 読めなかった曲は、1日は読み直さない（無料枠を使い切ると、アプリ全体のクラウドが止まるため）。
  - 一覧は1回の起動につき1回（10分に1回まで）、1件だけ読む。
  - 追加は、部品を全部書いてから一覧に足す（失敗したら書いた部品を消す）。削除は一覧から外してから部品を消す。消せなかった部品は一覧に残し、次に管理画面を開いたときに消す。
- sound-effects.js:
  - 選べる曲 = アプリの曲（隠したものを除く）＋足した曲。選んだ曲の保存は変えない（隠した曲は、戻すとまた選ばれる。足した曲を選んでいても、一覧を読む前に最初の曲に戻されない）。今の一覧に無いときだけ、最初の曲を鳴らす。
  - クラウドの曲は読み込んでから鳴らす。読み込み中はタップしても何も鳴らさない（前の曲が鳴ってしまっていた）。iPhone などで再生が止められたとき（NotAllowedError）だけ「タップで再生します」と出し、次のタップで鳴らす。曲の切り替えで前の再生が中断されたときは出さない。
  - 足した直後に一覧を読み直せなくても、曲の部品は消さない（一覧に入っていないと確かめられたときだけ消す）。通信の遅れや切断では、1日待ちにしない（中身が無い・合わないときだけ）。
- background-catalog.js / app-background.js: 隠したアプリの背景の一覧を、共有背景の目次（`shared/backgrounds`）に持たせた。写真の部品は書き直さないので、みんなが写真を読み直すこともない。隠した背景は選べなくなり、選んでいた人はいつもの背景になる（戻せばまた出る）。
- admin-players.js: 管理者ツールに「曲の追加・削除」。「背景の追加・削除」に「アプリに入っている背景」の 消す／戻す。消すときは2回押す。

Tests: `tests/media-catalog.smoke.cjs`（読み込み中のタップで前の曲が鳴らない、足したあと一覧を読めなくても部品が残る、曲を足す・部品に分かれる・1回だけ読み同じ中身・2回目は端末から、壊れた曲は鳴らさず1日読まない、書きかえられた一覧を切り詰める、アプリの曲を隠しても選んだ曲は残る、削除で部品も消える、アプリの背景を隠す・戻す（写真の部品は書かない）、共有写真を足しても隠した一覧は残る）。

## 10.253.00.00 — 暗記シートのテスト：中断と再開、結果、記録とグラフ

What the user saw:
- テストを中断したら、途中から始められるようにしたい。
- 解き終わったときに、正答率と間違えた問題を出してほしい。
- 2回目からは、前回までの得点率と比べられるように記録を残し、グラフも見たい。

Cause:
- テストはその場だけ（`quiz`）で、「やめる」やアプリを閉じると消えていた。結果も記録していなかった。

Fix (study-sheet.js):
- 記録は `aiglish_sheet_tests_<id>` に、シートごとに置く（全体のクラウド保存に入る）。途中のテスト（問題・選択肢・答え・何問目か・かかった時間）と、結果（日時・正解数・正答率・時間・間違えた語）を最大30回分。シートは最大200枚分（古いものから消す）。
- 答えるたび・次へ進むたびに途中を保存する。「中断」（今までの「やめる」）でも残る。シートに「続きから（3/20問目）」と「最初から」が出る。本文を変えたシートは、続きからにしない（本文のハッシュで確かめる）。
- 結果：正答率を大きく、正解数とかかった時間。前回（全問のテスト）との差、自己ベスト。間違えた問題を先に出し、「全問を見る」で全部。2回目からは正答率のグラフ。
- 「間違えた問題だけ」：間違えた語だけでもう一度（選択肢はシート全体から）。この結果は記録に残すが、比べるのは全問のテストどうしだけ。
- シートの「記録」：回数・最高・平均・前回、正答率のグラフ（最近20回）、よく間違える語（最近10回）、最近の結果。
- かかった時間は答えている間だけ数え、3分より長い間は3分として数える。

Tests: `tests/study-sheet-tests.smoke.cjs`（中断して続きから・再読み込み後も、結果の正答率と間違えた問題、全問を見る、間違えた問題だけ、2回目の比較・自己ベスト・グラフ、記録の画面、本文を変えたら続きからにしない、記録の保存先）。

## 10.254.00.00 — 画面の乱れの修正と、古くなっていたテストの直し

What the user saw:
- 画面の乱れが多い（オーナーからの依頼）。スマホの幅（320px・390px）で各タブを確かめて見つけたもの：
  - ランキング：上の「学習・ポイント・カジノ」と更新ボタンが、下の表彰台のカードにかぶり、「カジノ」が欠けていた。
  - 下のタブ：「カジノ」だけアイコンが小さく（18px、ほかは24px）、文字が上にずれていた。
  - ステータス：ランク名（ビギナー）がほとんど読めない色だった。「NEXT 木　10分」が分かりにくかった。
  - 単語帳（細い画面）：単語帳の名前が「とても…」まで切れていた（一覧でも）。「番号範囲:」が2行に割れていた。「並び替え」だけが2行目に1つ落ちていた。
  - 上のポイント表示の押せる高さが28pxしかなかった。
  - 単語カードの「読み込みクイズ」の印が、10.219でカードの右上のボタンがなくなってから、カードのいちばん下に落ちていた。
  - 背景の選択を閉じてすぐ開き直すと、中身が空になることがあった。

Cause / Fix:
- style.css: ランキングの見出しの高さを中身に合わせ、下に間をあけた。単語帳の名前は2行まで出す（見出しと一覧）。説明の1行は省略表示。「番号範囲:」は折り返さない。「並び替え」は同じ行の自分の幅の列に（「並び替えを終わる」は1行使う）。
- index.html: カジノのアイコンを24pxに。
- status-board.css / .js: ランク「なし」の色を明るく。「次の「木」まで あと10分」。
- study-points.css: ポイント表示の押せる高さを36pxに（上下の余白を同じだけ戻して、見た目の位置は変えない）。
- loading-quiz.js: 印の置き場（`.vocab-word-markers`）が無いカードでは、題の行に作って置く。題が印にかぶらないよう右をあける。
- app-background.js: 閉じたあとに遅れて届く close の処理が、開き直した選択画面を空にしていた。開いているときは何もしない。

Tests（古くなっていたもの。どれも意図した変更のあとで直していなかった）:
- settings-fit（設定の項目が増えて縦に動くようになった・カードの形式）、compact-sidebar（メニューの項目）、vocab-card-wrap / vocab-notes-sticky（10.219 で右上のボタンが下へ）、flashcard-animation（10.229 でカードのゆれをやめた）、vocab-units-order（10.219 で番号の「#」をやめた・10.183 で単元はチェックボックス）、app-motion（長い一覧は最初の14行だけ動かす）、bundled-background / shared-backgrounds / sidebar-background / sound-effects（10.241 でヘッダーの背景ボタンがなくなった）、status-board（ランクの文）、admin-backgrounds。
- tap-targets・sidebar-background は、アプリ側を直して通るようにした。

## 10.255.00.00 — 通信の量を減らす（勉強中の書き込み・読み込み、「一緒に勉強中」）と、カジノのランキングのボタン

What the user saw:
- 目に見える不具合ではないが、無料枠（読み込み 1日5万件）を使い切ると、アプリ全体の保存・読み込みが止まる。テスト（end-only-save・learning-sync-budget・battle-save-quiet・casino-ranking）で、勉強中に余分な通信が見つかった。
- 320px の画面で、カジノのランキングのゲームのボタン（「ルーレット」など）が欠けていた。

Cause:
- book-progress.js: 単語帳の進み具合を、勉強中も1〜1分半ごとにクラウドに書いていた（10.175）。
- casino.js: 賭けた額の同期（10.244）が、上の「賭け あと○pt」を描くたびに最初の1回クラウドを読みに行き、何も賭けていなくても空の記録を書いていた。
- autosave.js: 対戦のあと「20秒静かになってから」保存するのを2秒ごとの見回りで決めていたので、最大2秒早く始まることがあった（次の対戦と重なりうる）。
- friends.js: 「一緒に勉強中」のバー（10.241）が、開いている全員の端末から1分ごとに「20分以内に動いた全員」を読んでいた。読み込みは返ってきた人数ぶん数えるので、同時に20人いれば1時間で約2万4千件になりうる（推定。実際の人数は見ていない）。

Fix:
- book-progress.js: 勉強中（`in-game-active`）は書かず、終わってから・アプリを閉じたときに書く。
- casino.js: 他の端末で賭けた額は、カジノのタブを開いたとき（か賭けたとき）に読む。クラウドに無く、ここでも賭けていなければ書かない。
- autosave.js: 対戦の画面やゲームが閉じた瞬間を（クラスの変化で）すぐ記録し、そこから20秒数える。
- friends.js: 「一緒に勉強中」の確認は3分ごと（最初は起動の30秒後）、ゲーム中・対戦中は確かめない。
- style.css: カジノのランキングのボタンは自分の幅を保ち、細い画面では間と余白を詰める。

Tests: end-only-save・learning-sync-budget・battle-save-quiet・casino-ranking が通るようになった。

## 10.256.00.00 — ステータスの名前、プロフィールとポイントの見た目、古くなっていたテスト

What the user saw:
- ステータスの名前が「プレイヤー1」になっていることがあった（ゲストで入った直後など）。
- プロフィールの「アイコンの写真」がブラウザそのままの灰色のボタン、「名前の文字色」が横いっぱいの白い棒だった。
- 細い画面で、ポイントの「獲得方法」のタブが2行に割れていた。

Cause:
- status-board.js: ステータスは、名前（`myName`）が入る前に描かれることがあり、描き直す条件に名前が入っていなかった。

Fix:
- status-board.js: 名前が変わったら（静かに）描き直す。
- style.css: 写真の選択ボタンをアプリの色に、文字色は色見本の形に。ポイントのタブは細い画面で1行に。

Tests（意図した変更のあとで古くなっていたもの）:
- casino / sugoroku / sugoroku-shared（10.188 で SUPER JACKPOT が 30,000 から・2%）、sugoroku（10.226 で「あと◯マス」）、notices / personal-notices（10.178 でボーナスが上、10.194 でお知らせは1回だけ）、people / pwa-directory-background（10.241 でフレンドをやめた：昔のフレンドは一覧に残らない）、vocab-master-recovery（10.242 でカードのふちの描き方）、cloud-usage-admin（データとバックアップは設定に移った）。
- まだ通らないもの：friends / people-friends / people-recent（10.241 でなくなったフレンドの画面のテスト。消すかどうかはオーナーに確認）、reader-shelf-sync（同じ端末にほかのアカウントの本棚があるときの扱い。以前から）、daifugo（時間切れ。以前から）、reader-questions・term-battle（main でもときどき落ちる）。

## 10.257.00.00 — 自分の名前を、どこでも最新に

What the user saw:
- 自分の名前が、場所によって違っていた（メニュー・ステータス・ユーザー一覧・ランキング・グループなど）。

Cause:
- 名前の出どころが3つあった。端末のプロフィール（`nickname`、いちばん新しい）、クラウドの `playerName`（同期が済むまで古い。ほかの端末で変えた分はまだ読んでいないことも）、一覧を読んだときのコピー（プロフィールの写真・名前のキャッシュ、グループの参加者の名前など、その時の名前を持ったまま）。
- メニューとステータスは端末の名前を、ユーザー一覧・ランキング・「一緒に勉強中」・グループはクラウドやコピーの名前を使っていた。
- 古いクラウド保存を戻すと、そこに入っていた名前（`myName`）がいったん使われていた。

Fix:
- profile.js: `SelfIdentity.patch(id, data)` を追加。自分の行だけ、名前・名前の色・フレーム・写真をこの端末の今のものに置きかえる（ほかの人はそのまま）。`SelfIdentity.name(id, 名前)` はグループの参加者の名前用。
- 自分の行が入ってくる所で使う：user-directory.js（scan / recent / byIds）、ranking-query.js、people.js（一覧と、いま勉強中の人のライブ更新）、friends.js（「一緒に勉強中」）、ranking.js、profile-identity-cache.js（自分は常に今の名前）、group-chat.js、study-groups.js。
- save-system.js: クラウド保存を戻したあと、プロフィールの名前（時刻つき）を当て直す。
- status-board.js は 10.256 で名前の変化で描き直すようにしてある。

Tests: `tests/self-name.smoke.cjs`（クラウドに古い名前が残っていても、メニュー・ステータス・ユーザー一覧・名前のキャッシュ・グループの参加者で新しい名前、ほかの人の名前は変わらない）。ranking-sync（自分の行は端末の名前）を合わせた。

## 10.258.00.00 — 暗記シートの並び替えと編集

What the user saw:
- 暗記シートの順番や名前を変えたい、中身も編集したい。名前はタイトルを押すと変えられたが、順番と中身は変えられなかった。

Fix (study-sheet.js / study-sheet.css):
- 並び替え：一覧（フォルダの中も）に「並び替え」。押すと各シートに↑↓が出て、順番を動かせる。順番はシートの `pos` に残る（全体のクラウド保存に入る）。動かしたことのないシート（新しく作ったもの）は上に、新しい順。
- 編集：シートの「編集」で、タイトル・本文・選択肢（最後の【選択肢】の行。種類 [人物] なども）をまとめて直せる。「」が無ければ保存しない。本文を変えたら、残った語の⚪︎△✕はそのまま、消えた語の分は消し、表示中の語は隠し直す（位置がずれるため）。途中のテストは本文のハッシュが変わるので続きからにならない。`updatedAt` を進め、共有中のフォルダにも届く。1枚ずつの共有（みんなの暗記シート）は「共有中」から出し直すと反映（その旨を出す）。フォローしたシートには出さない。

Tests: `tests/study-sheet-edit.smoke.cjs`（並び替えと再読み込み後、新しいシートは上、編集画面の中身、「」なしは保存しない、保存後のタイトル・本文・選択肢・⚪︎△✕・表示中の語）。

## 10.259.00.00 — 暗記シートのテスト：前の文を出す／問題文に出ている語を選択肢にしない

What the user saw:
- 問題文が「これを（　　）という。」だけのカードがあり、何を聞かれているか分からなかった（シート1「アニミズム」）。「岡山県の（　　）はその代表例である」も、前の文が無いと「その」が何を指すか分からない（シート2「楯築墳丘墓」）。
- 選択肢に、問題文の中にすでに印刷されている語が入っていた（シート1「尖頭器」の問題で、文中の「ナイフ形石器」「石槍」が選択肢に出た）。シート側の【選択肢】に同文の語が含まれていると、そのまま出てしまっていた。

Cause:
- quizContext は、その語のある1文だけを問題文にしていた。前の文を指すだけの短い文では、意味が通じない。
- buildOptions は、AIの選択肢を種類と形だけで確かめていて、その語の文の中に出てくる語かどうかを見ていなかった。

Fix:
- study-sheet.js quizContext: 問題文の文が前の文を指すだけのとき（「これ・それ・あれ」で始まる、「その代表例」のような言い方、12字未満の断片）は、前の文も一緒に問題文にする（最大2文までさかのぼる。前の行の最後の文も使う）。主語と述語のある文（「松平定信が寛政の改革を行った」）は短くても今まで通り1文だけ。
- buildOptions: その語の文（「」を外した形）の中に出てくる語は、AIの選択肢からも補充の候補からも外す。足りない分は、今まで通り同じ種類の語から補う。
- SHEET_PROMPT にも同じルールを足した（その語が出てくる文の中に書かれている語は、選択肢に入れない）。

Tests: `tests/study-sheet-quiz.test.cjs`（前の文を出す2例、自立した文は変えない、文中の語が選択肢から外れること）。実際のシート（1・2）でも確かめた：アニミズムは前の文つき、尖頭器の選択肢からナイフ形石器と石槍が消え、楯築墳丘墓は前の文つきになった。

## 10.260.00.00 — ノート（Wordのような自由なメモ）

What the user saw:
- ユーザーから「メモ機能がほしい。北条氏が多すぎるから一覧表を作って軽くまとめたい（源氏とか平氏とか）」。オーナーから「表や文字色を変えられる Word のような感じで、単語帳にジャンプなどこのアプリならではの機能も」。

Fix:
- study-notes.js（新規・データ）: ノートの一覧 `aiglish_notes_<id>`（タイトル・日時）と、1冊ずつの本文 `aiglish_note_<ノートid>_<id>`（HTML、10万文字まで、200冊まで）。1冊ずつ別のキーなので、クラウド保存は書きかえたノートだけを送る。
  - 本文は読むときも保存するときも、許可したタグ（段落・太字・下線・見出し・箇条書き・表など）と、色・背景色・太字・下線のスタイルだけを残す。script・画像・iframe・イベント属性・リンク先（href）は残さない。単語のリンクは `a.note-word[data-book][data-num]` だけ。
  - Markdown の表（| 区切り）・見出し（##）・箇条書き（-）・**太字** を、表や書式に直す（AIの出力の貼り付け用）。
  - ノート → 暗記シートの本文：太字・マーカー（背景色）の語を「…」に、表は1行ずつ「｜」でつなぐ（空のマスは飛ばす）。
- study-notes-ui.js（新規・画面）: テキスト → ノート。一覧（新しいノート・AIで表を作る・削除）と、編集画面（タイトル、書式ボタン：太字・下線・文字色・マーカー・見出し・箇条書き・表（入れる・行や列を足す・消す）・単語帳にリンク）。
  - 打つと0.6秒後に保存。「一覧」・アプリを閉じる・入力欄から離れるときにも保存。
  - 語を選んで📖：全部の単語帳から見出し語が同じ（なければ含む）語を探してリンク。リンクを押すと「単語帳で開く」「リンクを外す」。
  - 貼り付け：表や **太字** を含むテキストは表・書式に、ほかのページからのHTMLは掃除してから入れる。
  - 「…」→「暗記シートにする」（太字・マーカーが無いと作らない）。
- app.js: テキストのサブタブに「ノート」（4つ目）。ノートのときは左右スワイプで切りかえない（文字の選択とぶつかるため）。
- study-sheet.js: `StudySheetsApi.create(title, text)`（ノートから暗記シートを作って開く）。
- save-system.js: `aiglish_notes_` / `aiglish_note_` は、このアカウントの分だけクラウド保存に入れる。
- study-time.js: ノートを開いている間は勉強時間に数える。
- 細い画面でもサブタブ4つが1行に収まるように詰めた。

Tests: `tests/study-notes.smoke.cjs`（作る・タイトル・再読み込み後も残る、Markdownの表の貼り付けとそのあとの入力、太字、行と列を足す、暗記シートにする、単語帳にリンクして開く、危ないHTMLを掃除、保存のキーとクラウド保存に入るのは自分の分だけ）。

同じ版で直したこと（ノートの確認で見つかった点と、共有の名前）:
- ノート：
  - マーカーを「なし」にした語や、ページから貼った白い背景の文字が、暗記シートで隠れていた。白・透明の背景はマーカーとして残さないようにした。
  - Google ドキュメントからの貼り付けが全部太字になっていた。`font-weight:normal` の `<b>` は太字にしない。
  - 書いてすぐ画面が描き直されると、書いた分が消えることがあった。描き直す前に保存する。
  - 文字色の「標準」が太字やマーカーまで消していた。ふつうの文字色に戻すだけにした。
  - 別のタブで作ったノートが一覧から落ちることがあった。ほかのタブで一覧が変わったら読み直す。
  - 区切り線だけの表を貼ると止まっていた。
  - 長すぎるノートは途中で切らず、保存しないで知らせる。ノート全体は100万文字まで。
- 共有の名前（オーナーの報告「名前一致してない」）：
  - 共有したフォルダやシートには、共有したときの名前が残っていて、名前を変えても古いまま出ていた。
  - みんなの暗記シート・フォルダ・解析の共有では、自分の分を今の名前で出す（10.257 の `SelfIdentity.name`）。
  - 名前を変えたら（プロフィールを保存したとき・次に開いたとき）、共有中のフォルダとシートの名前をクラウドに書き直す。名前が同じなら何も読まず、何も書かない。

Tests: study-notes（白い背景・Docsの太字・区切り線だけの表・すぐ描き直しても消えない）、study-sheet-follow（名前を変えると共有フォルダの名前が書き直される）。

## 10.261.00.00 — 本棚が消したはずの古い内容に戻る

What the user saw:
- 本棚が、過去の（消したはずのデータが入った）内容に置き換わってしまう（オーナーの報告）。

Cause:
- fix.js の `loadMyData`（古いしくみ）が、起動のたび・アカウントが変わったときに、アカウントの記録（`users/{id}`）の `myBookshelf` / `myFolders` / `textHistory`、なければ端末の古い箱のキーを読んで、本棚・フォルダ・解析の履歴を**まるごと置きかえていた**。
- その記録は、全体のバックアップに切りかわってから（`endOnlyCloudSaves`）もう書かれていないので、昔のまま止まっている。置きかえはバックアップの復元（合わせ方と消した印つき）のあとに来るので、合わせた結果も上書きしていた。そのあと保存されると、古い本棚が正しいものとして残る。

Fix:
- fix.js: 本棚・フォルダ・解析の履歴は、ここから読まない・書かない。復元（save-system.js の合わせ方）だけが元になる。ここで入れた名前のあとに、プロフィールの名前（時刻つき）を当て直す。
- reader-shelf.js / reader-shelf-merge.js: id の無い古い長文を消したときも、合わせ方が付ける id で消した印を残す（古い写しから戻らない）。消した印は10年残す（数の上限 500 はそのまま）。
- save-system.js: 端末の本棚がこのアカウントのものかは、本棚の持ち主の印（`aiglish_shelf_meta.owner`）があればそれで決める（同じ端末のほかのアカウントの本棚を残さない）。前から落ちていた reader-shelf-sync が通るようになった。

まだ残ること：
- 2台目の端末が、ほかの端末で消した長文をまだ知らずに全体のバックアップを上書きすると、その端末の消した印は残るが、ほかの端末の消した印がクラウドから落ちることがある（保存のたびにクラウドと合わせるしくみが要る。読み込みが増えるので、別に検討）。

Tests: `tests/shelf-no-rollback.smoke.cjs`（アカウントの記録と古い箱に昔の本棚があっても、消した長文は戻らず、あとで保存した長文は残る。直す前のコードでは落ちることを確かめた）。

あわせて（テストの整理）:
- friends / people-friends のテストを消した（10.241 でなくなったフレンドの画面のテスト。開く入口がもう無い）。people-recent は、フレンドの部分だけ今の仕様に合わせて残した。

## 10.262.00.00 — すごろくビンゴの作り直し（マスの種類・ボール・アイテム・STOP）

What the user saw (オーナーの依頼):
- すごろくビンゴのゲームの種類を足し、バランスを変えてほしい（桃鉄の青マス・赤マスのような細かい金額、STOPの難しさの段階、倍がけの倍率、ガードの当たり外れ、ボールゲージ、演出のスキップなど）。
- 右上の「記録」の収支に、ジャックポットで受け取った分が入っていないように見える。

Cause（記録の収支）:
- ジャックポットは、まわしたあとにカジノの貯まりから受け取る（`payJackpots`）。受け取った額はお財布に入るが、セーブの `won`（戻った合計）には足していなかった。

Fix（sugoroku-model.js のルール）:
- 盤面 100マス：START 1、ルーレットマス 30、★（ラッキールーレット）5、！（赤ルーレット）14、！！ 1、＋（青）28、−（赤）20、↩（STARTに戻る）1。STARTを通るたびに、並びを入れかえる（1回の抽選をたねにして並べる。セーブの `layout`）。
- ＋マスは 100〜500、−マスは 50〜150（賭け100のとき、1刻み）。−マスはガードできる。↩マスはガード不可で、周回にならない（ボールも出ず、並びもそのまま）。
- ボール：1個出るごとに賭けの1倍（100）。もう開いている番号ならゲージ +1、10たまると次のボールは必ず空いている番号（`gauge`）。
- STARTを通ると「START BALL」ルーレットで 1〜5個（重み 8・6・4・1・1）。
- ルーレットマス：ブラックジャックとハイ＆ローを外し、×1 と ×0.5 に。STOP の段階を止まったときに決める（1回 70%・2回連続 25%・5回連続 5%、成功で 125・200・1,000）。
- 倍がけ：振ったときに ×2/×3/×5/×10（80/13/5/2%）。この回の増減（ボール分を除く）に掛け、上乗せの上限は賭けの 5/8/12/20 倍、マイナスの増え方は 5 倍まで。あとで遊ぶゲームにも同じ倍率（`xm`）。ボールとアイテムは2倍出る。ほかのアイテムとガードとはいっしょに使えない（ルールでも拒む）。
- ガード：使うと 75% で防ぐ、24% で効かない（1個減る）、1% でスーパーガード（防いで、BONUS ルーレットがまわる）。
- アイテムルーレットにハズレ 3枠（アイテムも150も無し）。
- 暗算を外し、ビンゴボーナスのジャックポット枠を1つずつ減らしてハズレに。ヘルモードは −10倍 に（古いセーブのヘルモードは止める）。
- 払い戻し（4人・20万回・ジャックポットは 8,000 / 60,000 として、イベントの勝ち 48%、STOP 成功 80/55/15%）：約 0.87（前は 0.895）。1人なら約 0.72（前は 0.64）。

Fix（sugoroku.js の画面）:
- 新しいマスの色と記号、STARTを通ったときの並べ替え、＋/−のリール、START BALL のルーレット、倍がけの倍率、ガード失敗・スーパーガード、アイテムのハズレを見せる。
- 盤面の下に「自分のボール n個　ゲージ n/10」。
- 「スキップ ▶▶」ボタン（盤面のタップと同じ。結果は変わらない）。
- STOP：1回は今までの棒、2回連続は棒→円、5回連続は棒（金色が真ん中でないことも）か円を4回のあと、とても速い棒。1回でも外すと0。
- 倍がけを選ぶとほかのアイテムは外れ、ほかを選ぶと倍がけが外れる。倍がけの回はガードを聞かない。
- ジャックポットで受け取った額を `won` と「1回の最高」に入れる（ポイントのときだけ。練習チップは演出のみのため）。
- 遊び方（?）とお知らせは、細かい確率や金額を書きすぎないようにした（オーナーの希望）。

出す前の見直しで直したこと:
- ガードを使うと、ガードの当たり外れの抽選は、使わないときの抽選の記録（テープ）の後ろに来る。画面とクラウドで別々の抽選をしてしまい、「ガードで無効」と見せて実際はマイナスを払うことがありえた。→ 使うときの抽選もテープに足し、クラウドでも同じものを使う（sugoroku.js `extend`）。
- ！！マスのスーパーガードの BONUS ルーレットの払いが、`gain += spinSuper(...)` の書き方のせいで消えていた（ボールはカードに入るのに、お金は0）。→ 結果を受けてから足す。
- 倍がけのとき、BONUS ルーレットのボールが倍率で掛けられ、2倍出ていなかった。→ ほかのボールと同じく2倍出し、倍率は掛けない。
- セーブの `xm` / `level` に "constructor" などが入っていると、払いが NaN になり、そのセーブが読めなくなった。→ ルールにある値だけ残す（`okXm` / `okLevel`）。
- 倍がけで始まったカードゲームに勝つと、ボールが2個出る。まとめて振ったときの倍がけの表示も「ゲームの結果が◯倍」に。

Tests:
- sugoroku-model.test：盤面の数と並べ替え、＋/−のリール（範囲・ガード 75/24/1）、ボール 100・ゲージ・必ず空き番号、START BALL、STOP の段階と払い、倍がけの倍率・上限・単独・ボールとアイテムの2倍・あとのゲーム、アイテムのハズレ、−10倍、ゲーム全体の払い戻し（4人・20万回・0.75〜0.97）。
- sugoroku / sugoroku-batch / sugoroku-shared（画面）：新しい数のマス、ゲージの表示、倍がけは単独、ITEM のハズレ、STOP 5連続の時間切れ、ガードの確認文、ボール 100。

## 10.263.00.00 — すごろくビンゴの＋マスが大きく出すぎる

What the user saw:
- ＋（青）マスで +400 前後がふつうに出て、プラスに偏る（オーナーの報告「バランスブレーカー」）。

Cause:
- 10.262 の＋マスは +100〜500 を同じ確率で出していた（平均 +300、+400 以上が 4回に1回）。28マスあるので、これだけで1回あたり約 +84 になっていた。

Fix:
- sugoroku-model.js: `RULES.blue.curve = 2`。1回の抽選 u（0〜1）を2乗して刻みを選ぶ。+100 寄りになり、+500 に近いほど出にくい。平均 +233、半分は +200 未満、+400 以上は約 14%。範囲（+100〜500）と1刻みはそのまま。抽選は1回のままなので、ガードやクラウドでの再計算もずれない。
- 払い戻し（4人・20万回・ジャックポット込み）：約 0.87 → 約 0.67。1人なら約 0.75 → 約 0.56。オーナーが3つの案から「中くらい」を選んだ。

Tests: sugoroku-model.test（＋マスの割合：+200 未満が約半分、+400 以上が約 14%、端は +100 と +500。ゲーム全体の払い戻しの幅を 0.58〜0.78 に、ジャックポットなしの幅を 0.48〜0.7 に）。

## 10.264.00.00 — すごろくビンゴの「スキップ」が、いま回っているルーレットを止めない

What the user saw:
- ルーレットや＋/−のリールが回っている最中に「スキップ」を押しても、その演出は最後まで続き、次からが速くなるだけだった（Codex のレビュー、PR #624）。

Cause:
- スキップは `view.fast` を立てるだけだった。いま進んでいる待ち（`wait`）は押す前の速さで時間を決めていて、途中で止めるしくみが無かった。回転の CSS の動きもそのまま続いた。

Fix:
- sugoroku.js: 待ちをすべて覚えておき、スキップ（ボタンでも盤面のタップでも）でいま待っているものを全部すぐ終える（`skipNow`）。
- `is-skip` のあいだは、ルーレット・リール・サイコロ・コマの動きの CSS を止め、止まる位置をすぐ見せる。次に振るときに外す。
- 結果（払い）は変わらない。

Tests: `tests/sugoroku-skip.smoke.cjs`（＋のリールが回っている最中にスキップ → 1.2秒以内に終わり、+331 が払われ、次の回はふつうの速さ）。直す前のコードでは約2秒かかって落ちることを確かめた。

## 10.265.00.00 — 単語バトルが固まる／すごろくビンゴの★のブラックジャックをストップ5連続に

What the user saw:
- 単語バトルで、次の問題に進まなくなる（オーナーの報告「次の問題へが固まります」）。
- すごろくビンゴの★マスのブラックジャックを、ストップの5連続（③）にしてほしい（オーナーの依頼）。

Cause（単語バトル）:
- word-duel.js の `answer()`：10.237 で答える前の得点を `previous` から `before` に変えたとき、コンボの知らせの行だけ `previous.combo` のまま残った。
- 5問続けて正解した（5コンボの知らせを出す）ところで、その名前が無いためにエラーになっていた。次の問題を出す準備（`answering` と 180ms 後の `question()`）より前で止まるので、画面がそのまま固まる。
- term-battle のテストが main でも落ちていたのは、これが原因だった。

Fix:
- word-duel.js: 答える前のコンボ（`beforeCombo`）を得点と一緒に取っておき、それで比べる。
- sugoroku-model.js: ★のルーレット（`RULES.events`）のブラックジャックの枠を `stop5` に。止まると、ストップ5連続（成功で賭けの10倍、外すと0）がミニゲームとして始まる（倍がけのときは、その倍率も引きつぐ）。前のセーブで待っているブラックジャックは、そのまま遊べる。
- sugoroku.js: ルーレットの表示は「STOP×5」、結果は「ストップ 5連続チャレンジ」。遊び方の★の説明と、使い方ガイドを直した。

Tests:
- term-battle（直す前は5コンボのところで固まって落ちていた。直したあとは通る）。
- sugoroku-model.test（★の最初の枠でストップ5連続が待ち、成功で 1,000、外すと 0。まとめて振ったときの順番）。

注意: 開いたままの PR #176（単語バトルのイベント表示。10月から止まっている）も word-duel.js を触っている。今回の変更は1行の名前の直しだけ。

## 10.266.00.00 — 単語バトルが「次の問題へ進めなくなる」を根本から防ぐ

What the user saw:
- 単語バトルで次の問題へ進めなくなる（オーナー「絶対なおしてほしい」）。10.265 で、5問連続正解のときに固まる原因は直した。

Cause（ほかにも残っていた止まり方）:
- `answer()` は、答えを記録したあと、コンボの表示・音・アニメーション・理解度とポイントの保存などを行ってから、次の問題の準備（正解なら180ms後に次の問題、まちがいなら3秒の待ちと「次の問題」ボタン）をしていた。途中のどれか1つでもエラーになると、次の問題の準備まで届かず、画面がそのまま止まる（10.265 の `previous` の件もこの形）。
- まちがえたときの読み上げ（`Pronounce.auto`）が「次の問題」ボタンを出す前にあり、読み上げがエラーになるとボタンが出なかった。
- `question()` も、問題を作るところや表示するところでエラーになると、何も出ないまま止まった。

Fix（word-duel.js）:
- 答えたあとの表示や保存はまとめて try で囲む。エラーになっても、そのあとの「次の問題へ進む準備」は必ず行う。
- まちがえたときは、先に「次の問題」ボタンを出してから、正解や読み上げを出す（失敗しても止まらない）。
- `question()`：問題を作れないときは、そのことを画面に出す（何もせずに止まらない）。表示に失敗したときは、文字だけで出す。
- 安全網（`tick`、0.1秒ごと）：正解のあと1.5秒たっても次の問題が出ていなければ出す。答えたのに問題が入れかわっていなければ出し直す。まちがいの表示中は「次の問題」ボタンが必ず見えるようにする。

Tests: `tests/duel-never-stuck.smoke.cjs`。答えたあとの音・保存・ポイント・読み上げなどをわざと全部エラーにしたうえで、7問連続正解（5コンボの知らせを含む）→まちがい（3秒後に「次の問題」）→わからない→正解2問と進み、第12問になる（飛ばしも二重もない）。10.265 のコードでは止まって落ちることを確かめた。

## 10.267.00.00 — 単語バトルの通信が安定しない

What the user saw:
- 単語バトル（対戦）の通信が安定しない（オーナーの報告）。

Cause:
- 部屋は全員で1つの記録（`wordDuelRooms/{code}`）で、答えるたびに 0.25秒後、その記録をトランザクションで書いていた。Firestore は1つの記録への書き込みが1秒に1回くらいまでなので、何人もがどんどん答えると書き込みがぶつかって失敗した。
- 失敗しても送り直さなかった（次に答えたときにまとめて送るだけ）。最後のほうの答えは、終わるまで相手に届かなかった。
- 部屋の変化を受け取る仕組み（`fbOnSnapshot`）がエラーで止まると、「接続できません」と出すだけで、つなぎ直さなかった。相手の点数がそのまま止まった。

Fix（word-duel.js）:
- 答えは、前に送ってから 1.2秒以上あけて、それまでの答えをまとめて送る（`schedulePush`）。毎回全部の答えを送るので、遅れても送り直しても抜けない。
- 送れなかったときは、1・2・4…秒（最大15秒）あけて自動で送り直す。そのあいだは「通信が不安定です。答えを送り直しています…」と出し、送れたら消す。
- 部屋の変化の受け取りがエラーで止まったら、1・2・4…秒（最大15秒）あけて自動でつなぎ直す。そのあいだは「通信が切れました。つなぎ直しています…」と出し、受け取れたら消す。
- 電波が戻ったとき（`online`）は、すぐつなぎ直して、まだ送っていない答えを送る。
- 送るまでの待ちは 1.2秒より長くしない（端末の時計が戻ったときや、前の対戦の時刻が残っていたときに、送るのが止まらないように）。

あわせて（オーナーの報告「次の問題へもうまくいかん」）:
- 再現はできなかった。イベントありの2人対戦で、まちがい→3秒→「次の問題」を約30問くり返しても止まらない。
- ただ `tick()`（0.1秒ごと）では、「次の問題」ボタンを押せるように戻す処理が、時計とカウントダウンの知らせのあとにあった。そこでエラーになると、ボタンは「あと3秒」のまま戻らない。
- 対策：ボタンを戻す処理・終わりの確認・安全網を `tick()` の最初に置き、それぞれ単独で動かす（`try`）。時計・知らせ・イベント表示は、そのあとに `tickView()` として動かす。
- アプリは起動したときに新しいバージョンを確かめる。開いたままだと古いコードのまま動くことがあるので、オーナーにはバージョン（右下）を見てもらう。
- オーナーの答え：10.266 以降で、「次の問題」と出ていて押せるのに、押しても何も起きない。
  - ボタンの上に重なっているものは無い（`duel-announce` などは `pointer-events:none`）。
  - 一方で `tick()` は、変わっていなくても 0.1秒ごとにボタンの文字と押せる状態を書き直していた。スマホでは、指で押している最中にボタンの中身が入れかわると、そのタップが消えることがある。
  - 対策：文字と状態は、変わったときだけ書く。ボタンは click に加えて、指を離したとき（`pointerup`、タッチのみ）にも進む。まちがいの表示中で3秒たったときだけ進むので、二重には進まない。

Tests:
- `tests/duel-never-stuck.smoke.cjs` に追加：押せるようになった「次の問題」の文字が書き直されないこと、指のタップ（pointerup）で進むこと。直す前のコードでは落ちることを確かめた。
- `tests/duel-network.smoke.cjs`（2人の対戦）：5問をすばやく答えても送るのは少ない。わざと2回失敗させても自動で送り直し、相手に ✓5 が届く。相手側の受け取りをわざとエラーにすると「通信が切れました」と出て、自動でつなぎ直し、次の答え（✓6）が届く。直す前のコードでは落ちることを確かめた。
- word-duel / term-battle / duel-never-stuck なども通る。

## 10.268.00.00 — 単語バトルの答えの送り方（Codex のレビュー、PR #629）

What the review said:
- 送るのが 1.2秒以上かかると、そのあいだに予約された送信が、終わったあとに続けて走ることがある（書き込みが重なり、ぶつかる原因に戻る）。
- 1.2秒の間隔は端末ごとなので、4人いると部屋全体ではまだ1秒に約3回書いている。

Fix（word-duel.js）:
- 送るのは1つずつ（`pushing`）。送っているあいだに答えたら、終わったあとに、間隔をあけて残りをまとめて送る。`publish()` の中ですぐ送り直す処理はやめた。
- 間隔は部屋の人数に合わせる（1人1秒、最低1.2秒。2人なら2秒、4人なら4秒）。部屋全体でだいたい1秒に1回になる。端末どうしが同じ瞬間に書かないよう、0〜0.25秒ずらす。
- 4人のときは、相手の点数が動くのが最大4秒くらい遅れる。そのかわり、書き込みがぶつかりにくくなる。

Tests: `tests/duel-network.smoke.cjs` に追加：送るのに3秒かかる状態で答え続けても、同時に送るのは1つだけで、答えは全部相手に届く（✓10）。直す前のコードでは落ちることを確かめた。

## 10.269.00.00 — 単語バトル：前の対戦の送信中に次の対戦を始めたとき（Codex のレビュー、PR #630）

What the review said:
- 送信中に対戦を閉じ、その送信が終わる前に次の対戦を始めると、「送っている最中」の印（`pushing`、全体で1つ）のせいで、次の対戦の送信予約が断られる。前の送信が終わっても、`session !== target` で何もしないので、次の対戦の答えは、次に答えるか終わるまで送られない。前の送信が `published` を書きかえるので、次の対戦の答えを「送り済み」と思いこむこともある。

Fix（word-duel.js）:
- 送信が終わったときに、ほかの対戦が始まっていて、まだ送っていない答えがあれば、その対戦の送信を予約する。
- `published`（どこまで送ったか）は、いまの対戦の送信が終わったときだけ書きかえる。

Tests: 対戦のテスト（duel-network / word-duel / duel-never-stuck / term-battle / casino-duel / duel-diagnostics / battle-save-quiet）が通る。この重なり方は、時計を止めたテストでは起こしにくいので、新しいテストは作っていない（コードを読んで確かめた）。

## 10.270.00.00 — すごろくビンゴ：ルーレットマスにマイナスなし、アイテムをルーレットに、連打、ビンゴのハズレなし

What the owner asked:
- ルーレットマス：マイナスと ×0・×1 をなくす。アイテムルーレットは別にせず、ルーレットの中に入れる（アイテムごとに2マス、×1と×2を1つずつ）。連打を追加する（10秒連打して、連打数 × ルーレットの倍率 1〜5）。
- ストップ5連続の最後がむずかしすぎる。
- 青マスの最低を 200 に。
- マスの色を変える（ルーレットマスが地味）。
- ビンゴのルーレットのハズレとミニゲーム（連打など）をなくし、かわりに ×〜pt。

Balance（オーナーが選んだもの）:
- 言われたとおりにすると、払い戻しは4人で 1.07・1人で 0.94。賭けたより増えてしまう。
- 案を3つ出し（赤 −100〜300 で 0.87 / −100〜250 で 0.92 / そのままで 1.07）、オーナーは赤を **−100〜250** にした。4人で約 0.92、1人で約 0.79（ジャックポット込み）。

Fix（sugoroku-model.js）:
- ルーレット（35枠）：×1.5 が7、×2 が5、×0.5 が2、アイテム10（ダブル・トリプル・ぴったり・ガード・倍がけを、それぞれ ×1 と ×2 で）、ボール2、ストップ2、連打2、DICE2、チンチロ2、BONUS1。マイナス・×0・×1 だけの枠は無し。
  - 隠し BONUS の枠は ×0 に見せていたので、×1.5 に見せて ×1.5 を払う（4回に1回 BONUS ルーレット）。
- アイテムの枠（`give`）：アイテムが入り、賭け × x を払う。倍がけのときは2個。前のアイテムルーレット（`spinItem`）は、古いセーブのために残した。
- 連打（`rush`）：止まったときに倍率（×1〜×5、同じ確率）を決める（`rate`）。払いは 連打数（100回まで）× 倍率 × 賭け/100。セーブの `rate` はルールにある値だけ残す。
- 青 +200〜500（+200 寄り、2乗のまま）、赤 −100〜250。
- ビンゴボーナス：ハズレとミニゲームをなくし、×10・×10・×15・×15・×20・×20・×30・×50 とジャックポット・スーパーチャンスの10枠（10枠のままなので、ジャックポットは前と同じ10回に1回）。スーパーチャンス：SUPER・JACKPOT・×20・×30・もう一回。前のセーブにあるミニゲームは、そのまま遊べる。

- 出す前の見直し（Opus）で直したこと：
  - ハズレを消しただけだと9枠になり、ジャックポットが約11%出やすくなるので、×20を1つ足して10枠に戻した。
  - セーブの `mult`・`bet` が確かめられていなかった（例えば `mult: 1000000` で100万倍払う）。ルールの値（mult 1・1.5・2、bet 50・100・200）でなければ戻す。
  - 古い版（10.269以前）の端末が、連打の入ったセーブを開くと、遊べない画面になる。起動時のバージョン確認で更新されるので、それで足りるとした。

Fix（sugoroku.js / sugoroku.css）:
- ルーレットの文字：アイテムは「ガード×2」など。BONUS の枠は「×1.5」。連打は始まる前に「連打 RATE」のルーレットを回し、そのあと10秒連打（「5回 × 3 → 15枚」）。
- ストップ5連続の最後の棒：0.52秒で往復 → 0.85秒に。
- STARTを通ったときのルーレット（START BALL）：20の細い枠に「●×1」が8回並んでいて見づらかった（オーナー「1周した時のルーレットのuiが変」）。同じ数の枠は1つの大きな枠にまとめ（1個・2個・3個・4個・5個、大きさは出やすさのとおり）、色も数ごとに変えた。止まる位置と出方は変わらない。
- ルーレットマス：明るい緑と金のふちにし、マークも明るくした。
- 遊び方（?）と使い方ガイドを新しいルールに直した。

Tests:
- sugoroku-model.test：
  - ルーレットにマイナス・×0 が無いこと、アイテムの枠（10）、連打（倍率・払い・上限・セーブ）。
  - ビンゴのルーレットにハズレとミニゲームが無いこと。
  - 青・赤の範囲。
  - 払い戻し：ルーレット単体で約1.8、ゲーム全体（4人）で 0.82〜1、ジャックポット無しで 0.72〜0.94。
- 画面のテスト（sugoroku / sugoroku-batch / sugoroku-shared / sugoroku-skip / casino）：
  - ×0 の枠を ×0.5 にした分（+50）を直した。
  - アイテムの枠とガードの確認は − マスで行うようにした。
  - 前のセーブにある 10秒ぴったり がまだ遊べること。
  - 連打（倍率 ×3、5回で 15枚）。
  - START BALL のルーレットが5つの枠（1個〜5個）で出ること。

## 10.271.00.00 — 暗記シート：共有元が変わると、共有先も自動で変わる

What the owner asked:
- 暗記カード（暗記シート）の共有元に変更があったら、共有先も自動で変わるようにしてほしい。

How it was before:
- 「みんなに共有」は、押したときの内容の写しを `sharedStudySheets/{by}__{id}` に置くだけだった。編集しても、「共有中」から出し直さないと変わらない（保存のときに案内を出すだけ）。
- 「自分のシートに追加」は写し（`from` に元の印あり）で、そのあと元のシートとはつながっていなかった。
- フォルダごとの共有（フォロー）は、前からフォルダを開いたときに新しい内容を読んでいる（30秒に1回まで）。今回は変えていない。

Fix:
- 共有元：共有中のシートを編集・名前変更すると、自動で出し直す（`republishShared`）。長すぎて出せないときや失敗したときは知らせる。
- 共有先（追加した写し）：
  - 元のシートを読みに行くタイミング：写しを開いたとき（2分に1回まで）と、一覧を出したとき（1枚につき1時間に1回、1回に5枚まで）。読み方は `StudySheetShare.fetchOne`。
  - 元が新しければ、本文・選択肢・タイトルを入れかえる。まだ本文にある語の ○✕ は残し、なくなった語の分は消す（編集のときと同じ）。
  - 共有先が自分で編集した写しは、自動では変えない（`from.local`）。かわりに「元のシートの新しい内容にする」ボタンを出す。名前だけ変えた写しは、名前を残して本文はついていく（`from.ownTitle`）。
  - 元の共有が終わっていたら「共有は終わりました」と出し、写しはそのまま残す。
  - 写しの上には、だれの共有シートで、自動で変わるかどうかを出す。

Tests: `tests/study-sheet-share.smoke.cjs` に追加：
- A が編集すると自動で出し直す。
- B が写しを開くと新しい本文になり、残った語の ○ は残り、消えた語の ✕ は消える。
- B が編集した写しは元が変わっても変わらず、ボタンで元の内容にできる。
- 直す前のコードでは落ちることを確かめた。暗記シートとノートのほかのテストも通る。
- 全部のテストで見つかったこと：一覧を出すたびに、写しが無くてもシートを保存していた（無いアカウントに「[]」を書く）。study-sheet-follow と storage-quota が落ちた。写しを読んだときだけ保存するようにした。

## 10.272.00.00 — 暗記シートの自動反映（Codex のレビュー、PR #633）

What the review said:
- 写しが共有フォルダに入っていて、元のシートを読んでいるあいだに削除すると、遅れて届いた「変更」が「削除」を打ち消す。そのため、フォローしている人に、消したはずのシートが残る。
- クラウドが使えない（`share()` が "off"）とき、共有中の内容は古いままなのに「保存しました。みんなの暗記シートにも反映します。」としか出なかった。

Fix（study-sheet.js）:
- 元のシートを読み終わったときに、写しがまだ一覧にあるかを確かめる。消えていたら何もしない（ボタンで取りこむときも同じ）。
- 出し直しが "ok" 以外（"off" など）なら、「みんなの暗記シートには反映できませんでした。通信を確かめて、「共有中」から出し直してください。」と出す。

Tests: `tests/study-sheet-share.smoke.cjs` に追加：クラウドが無いときに編集すると、ここでは保存されて、反映できなかったと知らされる。共有中の内容は変わらない。直す前のコードでは落ちることを確かめた。削除と重なる場合は、時間の重なりを作りにくいので、コードを読んで確かめた。

## 10.273.00.00 — 暗記シートが消える（10.271 の不具合）

What the user saw:
- 自分で作った暗記シートが消えた。みんなの暗記シートへの共有は残っているのに、自分の一覧に出ない（オーナーの報告）。

Cause:
- study-sheet.js は、シートの一覧をメモリに持っていた（`loadSheets`）。端末の写しが下から書きかわっても、読み直さなかった。
- クラウドのバックアップを戻す処理（save-system.js `restoreSaveStorage`）がシートのキーを書きかえても、メモリには前の一覧（空のことも）が残る。
- 10.271 は、一覧を出すたびにシートを保存していた（`syncCopies` の最後の `saveSheets()`）。そのため、前の一覧が、戻したばかりのシートの上に書きもどされた。
- それが自動のバックアップでクラウドへ送られ、ほかの端末でも、戻すときに消えた。
- 10.271 より前も、戻したあとに最初にした保存（○✕を付けるなど）で、同じことが起こりえた。10.271 で、一覧を出すだけで起きるようになった。

Fix:
- 保存は、写しを読んだときだけにした（10.272）。
- メモリの一覧は、次のときに捨てて読み直す（`StudySheetsApi.reload`）。毎回読み比べるのは、大きい一覧だと重いのでやめた。
  - バックアップを戻したとき（`restoreSaveStorage` の最後から呼ぶ）。
  - ほかのタブがシートを書いたとき（`storage` イベント）。
- 削除したシートは「削除した印」を残す（`aiglish_sheet_deleted_<uid>`）。次の更新で、写しを合わせるときに使う。
- 削除したシートが共有中なら、共有もやめる。前は、みんなの暗記シートに残っていた。

まだ残ること（次の 10.274）:
- すでに消えたシートを戻す。共有していたシートは、みんなの暗記シートの写しから戻せる。見つかったものを並べて、選んで戻す形にする（自動で戻すと、自分で消したシートまで戻るので）。
- バックアップを戻すとき、シートを丸ごと置きかえずに合わせる（削除した印を使う）。

Tests:
- `tests/study-sheet-restore.smoke.cjs`：
  - 空の一覧を表示したあとにバックアップから2枚戻し、一覧を出してから新しいシートを作っても、戻した2枚が残る。
  - ほかのタブの変更も読まれる。
  - 共有中のシートを削除すると共有もやめ、削除した印が残る。
  - 10.271 のコードでは落ちることを確かめた。
- 保存・同期・本棚・暗記シートまわりのテスト32本と、node --test の537件が通る。

## 10.274.00.00 — 消えた暗記シートを戻す・バックアップと合わせる

What the user saw:
- 10.271 の不具合で、自分の暗記シートが消えた（10.273 で原因は直した）。

Fix:
- 消えたシートを戻す（study-sheet.js `findLost` / `recoverDialog`）：
  - 一覧を出したとき（アカウントごとに1回。読めなかったら1分あけて、また試す）に、クラウドから自分のシートを探す。探す先は、みんなに共有したシート（`StudySheetShare.mineInCloud`、by == 自分）と、共有フォルダの中身（`StudySheetFollow.ownSheetsInCloud`）。この端末に無く、削除した印も無いものが対象。
  - 見つかったら「共有していたシートが N 枚見つかりました」と出し、チェックで選んで戻す。自動では戻さない。10.273 より前に自分で消したシートは印が無いので、混ざることがあるため。
  - チェックを外したものは、二度と出さない（`aiglish_sheet_recover_skip_<uid>`）。
  - 戻したシートは同じ id のまま。共有フォルダのものは、そのフォルダに入る。○✕ の記録は戻らない（クラウドに無い）。
  - 共有していなかったシートは、クラウドに写しが無いので戻せない。
- バックアップを戻すとき（save-system.js `mergeStudySheets`）、シートを丸ごと置きかえずに合わせる：
  - 同じ id のシートが両方にあれば、新しく変えたほう（`updatedAt`、なければ `createdAt`）を残す。同じ時刻なら、あとで保存したほう（バックアップの時刻と、この端末の最後の保存 `aiglish_sheet_saved_at_<uid>`）を残す。
  - 片方にしか無いシートは、削除した印が無ければ残す。
  - 削除した印と「出さない」の印は、両方の分を合わせる（1年で消す）。バックアップでなくなることはない。
  - バックアップの写しが壊れているときや、容量がいっぱいのときは、この端末の一覧に手を触れない。
  - 合わせた結果がバックアップとちがえば、クラウドに保存し直す。
- 一覧の読み直しは、バックアップを戻したときに限ってクラウドを探し直す。ほかのタブの保存のたびには探さない。

承知のうえで残すこと:
- 10.273 より前にほかの端末で消したシートは、削除した印が無い。そのシートを持っている端末と合わせると、戻ってくることがある（消えるよりはよいとした）。

Opus の見直し（計画と出す前）で直したこと:
- 自動で戻すのはやめて、選んで戻す形にした。
- 同じ時刻のときの決め方。
- 壊れた写しや容量不足のときに、置きかえの道が残っていた。
- 印をバックアップで消さない。
- 何度も探しに行かない。フォルダの中身は、読めた分だけ出す。

Tests: `tests/study-sheet-restore.smoke.cjs`：
- 空のバックアップでは何も消えない。削除した印のあるシートは戻らない。
- 同じ時刻なら、あとで保存したほうが残る。
- 壊れた写しは何も変えない。印は消えない。
- 見つかった3枚（共有2・フォルダ1、削除した1枚と他人の1枚は出ない）から2枚を選んで戻すと、フォルダもつき、外した1枚は二度と出ない。
- 保存・同期・本棚・暗記シートまわりのテスト31本、node --test の537件が通る。

## 10.275.00.00 — 暗記シートの読み直しと共有の取りやめ（Codex のレビュー、PR #634）

What the review said:
- ほかのタブが一覧を変えたとき、10.273 はメモリの一覧を捨てていた。開いているシートの画面は前のシートの物を持ったままなので、そこに付けた○✕や編集は、新しく読んだ一覧を保存するときに消えてしまう。
- 通信できないときに共有中のシートを削除すると、共有をやめるのに失敗しても知らせず、シートは消える。みんなの暗記シートに写しが残り、やめ直す手段もない。

Fix（study-sheet.js）:
- 読み直しは、その場で中身を入れかえる。すでに持っているシートの物はそのまま使い、中身だけを保存されたものにする。ほかのタブが変えたときは、画面も描き直す。
- 共有をやめるのに失敗したら知らせ、やめる予定のリスト（`aiglish_sheet_unshare_pending_<uid>`）に入れる。通信できるときに一覧を出すと、もう一度やめる。
- （PR #635 のレビュー）バックアップにシートのキーが無いとき（シートができる前のバックアップなど）は、この端末のシートを残すだけで、クラウドに送っていなかった。この端末にシートがあれば、保存を予約して送る（save-system.js）。

Tests: `tests/study-sheet-restore.smoke.cjs` に追加：
- ほかのタブの変更のあとも、持っているシートの物が同じで、中身は新しい。
- 通信できないときに削除すると、やめる予定に入り、通信が戻って一覧を出すと共有がやめられる。
- 直す前のコードでは落ちることを確かめた。保存・同期・暗記シートまわりの31本と、node --test が通る。

## 10.276.00.00 — 共有をやめる予定が、バックアップで消える（Codex のレビュー、PR #636）

What the review said:
- 一覧を出すたびに `retryUnshares()` が「共有をやめる予定」（`aiglish_sheet_unshare_pending_<uid>`）に、何も無くても `[]` を書いていた。それがバックアップに入る。
- 通信できないときに削除した端末が、ほかの端末の `[]` 入りのバックアップを戻すと、予定が空になる。共有をやめる処理が二度と行われず、消したシートが共有されたまま残る。

Fix:
- study-sheet.js：変えるものが無いときは、読むだけで書かない。
- save-system.js：この予定は端末ごとのものとして、バックアップを戻しても置きかえない。

Tests: `tests/study-sheet-restore.smoke.cjs` に追加：空の予定が入ったバックアップを戻しても、予定が残る。直す前のコードでは落ちることを確かめた。

## 10.277.00.00 — 暗記シート：「わからない」・問題文の単語帳リンク・安全コピー・ファイルのバックアップ

What the owner asked / reported:
- 暗記シートの○✕が一部消えた（1台だけで使用）。消えた○✕は戻せなかった。シートの中に入っていて、10.271 の上書きと一緒にクラウドからも消え、クラウドは古い版を残さないため。
- テストの選択肢に「わからない」を足して、✕にしてほしい。
- 問題文の中に単語帳にある語句があれば、下線を引いて、押すと単語帳へ移れると分かるようにしてほしい（「おすすめで」）。

Found on the way:
- 「ファイルにバックアップ・復元」のファイルに、暗記シート（○✕を含む）とノートが入っていなかった（file-backups.js の許可リストに無かった）。

Fix:
- テスト（study-sheet.js）：
  - 「わからない」を足した。押すとまちがいと同じ扱い（シートは✕、単語帳の語なら単語帳も✕）。結果には「× わからない」と出る。
  - 問題文の語のうち単語帳にあるもの（日本語は見出し語そのまま、長いほうを優先。英語は活用形も `lookupWord` で探す）に下線を引く。押すとテストを保存して単語帳で開く。戻ると「続きから」で続く。答えの語（空欄）にはつけない。
- 安全コピー（study-sheet.js）：
  - 保存でシートの枚数が減るとき、または○✕が5個以上かつ3割以上減るときは、その前の一覧を取っておく（`aiglish_safety_sheets_<uid>`。この端末だけで、クラウドには送らない。最新3つ、14日間）。自分でシートを削除したときは取らない。
  - 一覧に「前の状態から戻す（シート N 枚・○✕ M 個）」を出す。押すと、いま無いシートと、いま付いていない○✕だけを戻す。いまの分は消さない。
- ファイルのバックアップ：シート・フォルダ・テストの記録・フォロー・削除の印・共有の印・ノートを入れた。安全コピーは入れない。

Tests:
- `tests/study-sheet-quiz-extras.smoke.cjs`：
  - 下線の付く語。「わからない」で✕。押すと単語帳へ移る。
  - 一覧が空で保存されると安全コピーができ、「前の状態から戻す」で2枚と○✕が戻る（いまの分は残る）。
  - ファイルのバックアップに入るキーと入らないキー。
- study-sheet-tests ほか暗記シートのテストが通る。

## 10.278.00.00 — a note starting with "[" or "{" stopped the file backup

What the user would see:
- 「ファイルにバックアップ・復元」で書き出すと、「読み取れない保存記録があります」と出て、全部の記録が書き出せないことがある（ノートの文が「[」や「{」で始まっているとき）。Codex のレビュー（PR #638）で見つかった。

Cause:
- 10.277 でノートの本文（`aiglish_note_<id>_<uid>`）をファイルのバックアップに入れたが、「[」「{」で始まる値は保存用の JSON として読みにいくため、ふつうの文だと読めずにエラーになり、書き出し全体が止まっていた。

Fix:
- file-backups.js：ノートの本文は JSON として読まず、そのままの文として入れる（`noteBody`）。ほかの記録の扱いは変えていない。

Tests:
- `tests/study-sheet-quiz-extras.smoke.cjs`：「[メモ] …」や壊れた JSON のような文のノートが、そのまま残ってエラーにならない。

## 10.279.00.00 — a jump to the word book landed on the wrong page, and there was no way back

What the user saw:
- 暗記シートのテストで下線の語を押して単語帳へ移ると、その語が見えず、自分でスクロールして探す必要があった。戻るにはテキストタブ→暗記シート→シート→「続きから」とたどる必要があった。下線の水色が目立ちすぎた。

Cause:
- 単語帳は40語ずつのページ。開いていた本と同じ本だと、続きの位置（resume）が使われず1ページ目が出ていた。さらに、本を開いた直後にしぼり込みを「すべて」に戻すと一覧が描き直され、ページが1ページ目に戻っていた。サイト内検索からのジャンプも同じだった。
- 見つかったときも、語を画面のいちばん上に合わせていたため、上の固定ヘッダーに隠れていた。

Fix:
- vocab_ui.js：`window.__vocabFocus = { book, num }` を受け取ると、その語のページを出し、語を画面の真ん中に合わせる。本の読み込み中や描き直しのため、語が見つかってから1.5秒は保つ。
- site-search.js：ジャンプで `__vocabFocus` を使い、真ん中に合わせる。
- study-sheet.js：単語帳への移動はサイト内検索と同じ道を使う。画面の下に「テストに戻る」（テスト以外からは「暗記シートに戻る」）を出し、押すと元の画面とスクロール位置に戻る。ほかのタブへ移ると消える。
- 下線は灰色の細い線にした。

Tests:
- `tests/study-sheet-quiz-extras.smoke.cjs`：100語の本で85番目の語（3ページ目）が、ヘッダーとタブバーの間に見える。「テストに戻る」でテストに戻り、ボタンが消える。ほかのタブへ移るとボタンが消える。

## 10.280.00.00 — a jump to a word book that did not load showed nothing

What the user would see:
- 暗記シートの下線の語を押したとき、単語帳の読み込みに失敗すると、単語帳は開いても語は出ず、何も起きないように見える。Codex のレビュー（PR #640）で見つかった。

Cause:
- `selectVocabLibraryBook` は読み込みの失敗を自分で受け止めて、ふつうに終わる。そのため、10.279 の「失敗したら語のカードを出す」が呼ばれず、語を探す処理も、見つからないまま黙って終わっていた。

Fix:
- study-sheet.js：`centerCard(num, missing)` は、約2秒探しても語が出なければ `missing` を呼ぶ。そこで語のカード（`openWordPopoverFromVocab`）を出す。

Tests:
- `tests/study-sheet-quiz-extras.smoke.cjs`：単語帳に語が出ないときに、語のカードが出る。

## 10.281.00.00 — the word's card could open over the test after going back

What the user would see:
- 暗記シートの下線から単語帳へ移り、語が出る前に「テストに戻る」やほかのタブへ移ると、2秒ほどあとで、関係のない画面の上に語のカードが出ることがある。Codex のレビュー（PR #641）で見つかった。

Cause:
- 10.280 の「語が出なければ語のカードを出す」は、画面を離れても探し続けていた。

Fix:
- study-sheet.js：ジャンプごとに番号（`jumpSeq`）を付ける。「戻る」やほかのタブへの移動で番号を進め、古いジャンプの探し直しとカードは止める。単語帳が画面に出ているときだけカードを出す（`jumpLive`）。

Tests:
- `tests/study-sheet-quiz-extras.smoke.cjs`：語が出る前に「テストに戻る」を押すと、3秒待っても語のカードは出ない。

## 10.282.00.00 — 連打 without the 100 cap, and the most taps in the ranking

What the user asked:
- すごろくビンゴの連打の上限（100回）はいらない（おもしろくない）。連打数のランキングもカジノにほしい。

Change:
- sugoroku-model.js：連打（tap・tapex・rush）の上限を100から400にした。人には届かない数（1秒に40回）で、押してくれる道具の対策として残す。10秒の連打の最多を `state.taps` に残す（本番のゲームのみ。練習は別の保存）。読み込むときは0〜400にそろえる。
- sugoroku.js：説明から「（100回まで）」を消した。記録に「連打の最高」を出す。ランキング用の集計（`stats`）に `t` を足した。
- casino-stats.js・ranking.js：すごろくビンゴの「記録」タブに「連打の最高」を足した。400回を超える値は出さない（データベースのルールは開いているので）。

Points:
- 払い出しの式は変わらない（連打の数 × 倍率、tapは1回10点・tapexは15点）。100回を超えて押せる人だけ、その分が増える。10秒で100回を超えるのはかなり速い人なので、全体の増え方は小さい見込み。

Tests:
- `tests/sugoroku-model.test.cjs`：100回を超えて払われる、400回で止まる。最多の記録は、低い回数では下がらない、放置では変わらない、連打以外では変わらない、壊れた値は0〜400にそろう。
- `tests/casino-stats.test.cjs`：`t` が集計に入り、400を超える値は出ない。
- `tests/casino-ranking.smoke.cjs`：記録タブに「連打の最高」が出て、999回は出ない。

## 10.283.00.00 — メンテナンス中の画面

What the owner asked:
- ガチャ・新しいカード・画面の作り直しを始めるあいだ、ログインできないように「メンテナンス中」にしてほしい。管理パスワードを入れれば入れるようにしてほしい。

Change:
- maintenance.js（新規、index.html のいちばん最初に読み込む）：`ON = true` のあいだ、画面全体に「メンテナンス中」を出して、アプリを使えなくする。キー入力も下には届かない。
- 「管理者の方はこちら」から管理パスワードを入れると、その端末では入れる（`aiglish_maintenance_pass`）。パスワードの確かめ方は app.js の `verifyAdminPassword` と同じ（同じハッシュ、ブラウザの SHA-256）。
- アプリ自体は下で起動を続ける（保存済みのログインや保存の流れは変えない）。データベースのルールは開いているので、ふつうの利用を止めるためのもので、ページを書き換える人までは止められない。
- 終わったら `ON = false` にして出す。
- ローカルのテスト用サーバー（localhost・127.0.0.1）では、`?maintenance=1` を付けたときだけ出る（ほかのスモークテストはそのまま動く）。

Tests:
- `tests/maintenance.smoke.cjs`：ふだんのローカルでは出ない。`?maintenance=1` で出て、ログインのボタンが押せない。違うパスワードは断る。入れた端末は次から止めない。

## 10.284.00.00 — 勉強時間 › いま勉強中

What the owner asked:
- 今日の勉強時間は自分のカードに移るので消して、そこに「いま勉強中」の人を、鉛筆のタンゴンで出してほしい。カレンダーと推移はそのまま。表彰台はランキングに移す（ランキングの作り直しまでは今の場所）。

Change:
- index.html：`.study-live-card`（今日の大きな時計）を消し、`.study-now-card`（#studyNowList）を置いた。今週・1日平均・連続・これまでの4つは、カレンダーのカードの下に移した（ID はそのまま）。今日の時間は画面上のヘッダーに残る。
- study-now.js（新規）：いま勉強中の人を、机で勉強するタンゴン（assets/tangon/study.webp）と名前・今日の時間で並べる。自分の時間を数えているときは「あなた」を先頭に出す。だれもいないときはそう出す。
- friends.js：ヘッダー下の「一緒に勉強中」の帯が読んだ一覧を、イベント（`aiglish-studying-now`）と `window.StudyingNow` で渡す。この画面は自分では読まない（帯が3分に1回、自分で読み直す）。タブを開いても読まない（daily-ranking-loading の「開いても読まない」を守る）。
- study-time.js：`StudyTime.active()` を出した（自分の時間を数えているか）。
- assets/tangon/：タンゴンの絵（勉強中・眠たそう・寝ている・椅子・スマホ・読書・手を振る・コーヒー・ばんざい・登校・話す）を、背景を透明にした軽い WebP で入れた（このあとのカードで使う）。

Tests:
- 新規 `tests/study-now.smoke.cjs`：今日の時計がない、4つのまとめがカレンダーの下、開いても読まない、空のとき、帯の一覧が絵と時間つきで並ぶ、数えている自分が先頭。
- `tests/study-time.smoke.cjs`：先頭のカードが `study-now-card`、今日の時間はヘッダーで確かめる。

## 10.285.00.00 — ステータス › 自分のカード（タンゴン付き）

What the owner asked:
- ステータスの上半分に、ほかの人にも見えるカード（アイコン・名前・称号・今日・連続・合計・ポイント・収集・バッジ・タンゴンとひと言）を出したい。タンゴンは時間で切り替わる（0〜6時は寝ている、8:00〜8:40と16:30〜18:00は登校、20時からは眠たそう、ほかはランダム、話すときは話す絵）。

Change:
- tangon.js（新規）：日本時間で絵を決める（`timePose`・`pose`）。設定で固定した絵があればそれ（設定の画面は後の版）。ひと言は、時間・今日の勉強・連続日数に合うものから11秒ごとに選ぶ。寝ている時間は寝言だけ。
- profile-card.js / profile-card.css（新規）：カード。11秒のうち4秒は話す絵になる（寝ている時間は別）。まだ無いもの（ガチャの称号、収集、バッジ、総合順位）は出さない。今までの称号（称号リストで選んだもの）は、カードの称号の欄に出す。
- status-board.js：いちばん上の大きなカードを、このカードに変えた。勉強時間で決まるランク（フレーム）と次までの時間は、カードの下に残した（`rankStrip`）。読み込みは増えない（この端末のデータだけ）。

Tests:
- 新規 `tests/tangon.test.cjs`：時間の境目、固定の絵、寝ている時間の言葉、連続日数の言葉。
- `tests/status-board.smoke.cjs`：カードの中身（4つの数字、タンゴンの絵、ひと言）とランクの帯。今までの称号はカードに出る。

## 10.286.00.00 — ランキング › 横にめくるページ・総合

What the owner asked:
- ランキングは横にめくるページにして（今日の表彰台・総合・総勉強時間・ポイント・カジノ累計増減・連打の最高）。今日の表彰台は勉強時間の画面からランキングへ移す。総合は勉強時間50%・単語理解25%・ポイント15%・コレクション10%。

Change:
- ranking-pages.js / ranking-pages.css（新規）：ページの組み立て。1ページが1画面に収まり、上位3人と4〜7位、いちばん下に自分の順位。総合は各記録の順位を0〜100点にして重みを掛けて足す（コレクションはまだ無いので全員同じ）。カジノはゲームごとの増減（`*:n`）の合計で、遊んだことがある人だけ。
- ranking-query.js：新しい `all` グループは、1回の読み込みで勉強のまとめ・ポイント・カジノの記録をまとめて取る（今までの3つのグループに分けて読まない）。
- ranking.js：`all` のときはページで描く。↻ は見ているページだけ更新（今日の表彰台は今までの更新ボタン）。`LearningRanking.overallPlace()` を出し、ステータスのカードに「総合N位」を出す。
- index.html / study-time.js：今日の表彰台をランキングの最初のページへ移した。表彰台の読み込みは、ランキングを開いたときだけ（勉強時間の画面を開いても読まない）。

Tests:
- 新規 `tests/ranking-pages.test.cjs`（点の付け方・カジノの合計・自分の順位）と `tests/ranking-pages.smoke.cjs`（1回の読み込みで全ページ、表彰台の移動、1画面、詳細、カードの総合順位）。古い `tests/casino-ranking.smoke.cjs` は、カジノのページの確認に置き換えて消した。
- 表彰台・ランキングの既存テストを新しい場所に合わせた。

## 10.287.00.00 — Codex の指摘（10.283〜10.285）

What the user saw:
- 勉強時間の「いま勉強中」の自分の時間と、ステータスのカードの「今日」が、勉強を続けても止まったまま。
- ポイントが読めないとき、カードに 0 と出た（ポイントの欄は —）。
- パソコンでは、メンテナンス中の画面の裏のボタンに Tab で移り、Enter で押せてしまうことがあった。

Cause / fix:
- study-now.js：開いている間、30秒ごとに自分の時間だけ書き換える（数え終わったら一覧を描き直す）。
- status-board.js / profile-card.js：30秒ごとの更新でカードの「今日」も書き換える（`data-pc-stat="today"`）。読めないポイントは「—」。
- maintenance.js：画面の外へのキーは止めて既定の動きもさせない。フォーカスが外へ出たら画面のボタンへ戻し、Tab は画面の中だけを回る。

Tests:
- `tests/maintenance.smoke.cjs`：Tab を8回押してもフォーカスは画面の中、裏のボタンへフォーカスしても戻り、Enter でログインしない。

## 10.288.00.00 — カジノ › ガチャ（引くところまで）

What the owner asked:
- カジノの上1/3にガチャ、真ん中にすごろくビンゴ、下に横スワイプのミニゲーム。ガチャは1回100pt・10回1000pt、C/UC/R/SR = 60/30/9/1%、10連はUC以上確定、天井なし。かぶったらそのレア度のカケラ、10個で「そのレア度以上で、まだ持っていないもの」が出るチケット。C は称号、UC は背景と称号、R はエフェクト・背景・称号、SR は称号・背景・エフェクト。ガチャ専用の画面（封蝋のカード、めくる演出、10連は縦2×5、背景やエフェクトは見た目を確かめられる、提供割合は小さなリンクの中）。

Change:
- gacha-model.js（新規）：出るもの（称号の前後 996 語、UC 背景 120、R 背景 34・エフェクト 10、SR 背景 10・エフェクト 3）と、引き方・カケラ・チケット・レベル（10分／1時間／3時間／5時間／10時間）・セット（同じレア度・同じ番号の前と後）の決まり。画面も通信もない。
- gacha-words.js（新規）：称号の言葉。gacha-art.js（新規）：見本ページの背景・エフェクト・セットの光を、画像を使わず CSS と SVG で描く（初めて必要になったときに1回だけ作る、約20ms）。
- gacha-screen.js（新規、昔の gacha.js とは別のもの）：引く処理と画面。ポイント（users/{uid}/learningPoints/main）とコレクション（users/{uid}/collection/main、新規）を1つのトランザクションで読んで書く。残高は中で確かめ、足りなければ何も書かない。引く前に、この端末でたまっているポイントを送る（最大6秒、失敗しても中で本当の残高を確かめる）。
  - 二重に引かれない：1回ごとに鍵を作り、結果が返るまでこの端末に残す（`aiglish_gacha_inflight_<uid>`）。通信が切れたあとにもう一度押すと、同じ鍵で読み、もう引けていればその結果を出す。
  - 引いた記録（新しい30回分）は、ドキュメントごと書き直して古いものを本当に消す（merge だと消えない）。
  - 別のボタン（たとえば前に失敗した10回のあとに1回）を押したときは、新しい鍵で引く。ただし同じトランザクションで前の鍵も調べ、前の回が引けていたらその結果を出して、今回は引かない（前の回の分を今回のボタンで払わせない）。前の回の結果を出したときは、この端末の残高をクラウドから読み直す。
  - 引いた記録を整理するとき、いま書く回は必ず残す（ほかの端末の時計がずれていても）。
  - ポーカーの卓にいるとき・大富豪を開いているとき（ポイントが終わりに精算される）、ゲスト、オフラインでは引けない。
  - ポイントの履歴に「ガチャ」の行（回数とマイナスのポイント）を足した（study-point-policy.js の `gacha`、study-points-ui.js の表示）。
  - コレクションのこの端末の写し（`aiglish_collection_<uid>`）と引きかけの鍵は、クラウド保存の対象から外した（save-system.js）。
- casino.js / gacha-screen.css（新規）：カジノの並びを、ガチャ → 残高とジャックポット → すごろくビンゴ（大きく1枚）→ ミニゲーム（横にスワイプ）にした。
- まだないもの（次の版）：カバン（持っているものを見る・着ける・称号のレベル）、カードへの反映。

Tests:
- 新規 `tests/gacha-model.test.cjs`：出る数、確率、10連の確定、カケラ→チケット、チケットは持っていないものだけ、記録の整理、レベルとセット。
- 新規 `tests/gacha.smoke.cjs`：カジノの並び、ゲスト不可、10連で1000pt と10枚（2列、ボタンより上）と履歴、クラウドの残高不足は何も引かない、返事が消えても1回分だけ（次に押すと同じ回）、前の10回が届いていなければ1回のボタンで1回分だけ・届いていればその結果だけ（残高を読み直す）、チケットで残りの1つ（ポイントなし）と見た目、ポーカー中は引けない。
- `tests/casino.smoke.cjs`：ゲームの並び（すごろくビンゴが先）。`tests/casino-motion.smoke.cjs`：横の列も順に出る。`tests/idle-sleep.smoke.cjs`：使い方の項目が1つ増えた（22）。
- 名前：昔のガチャ（`gacha.js`、消したもの）と混ざらないよう、ファイルは `gacha-screen.js` / `gacha-screen.css`。

## 10.289.00.00 — Codex の指摘（10.286・10.287）

What the user saw:
- ランキングの「カジノ」「連打の最高」で名前を押すと、勉強の記録が出ていた。
- 「いま勉強中」を開いたまま勉強を始めると、自分の行が次に一覧が届くまで出なかった。

Fix:
- ranking.js `showDetail`：「カジノ」は「カジノの記録」で、全体の増減とゲームごとの増減を出す。「連打の最高」はすごろくビンゴの記録（`sugoroku:t` を含む）を出す。
- study-now.js：30秒ごとの確認で、自分の時間が数えられているのに行がないときは描き直す。

Tests:
- `tests/ranking-pages.smoke.cjs`：カジノと連打のページで名前を押すと、カジノの記録が出る（勉強の記録は出ない）。

## 10.290.00.00 — カバン（持ち物・着せ替え・称号のレベル）

What the owner asked:
- ハンバーガーメニューにカバン（持っているもの・レベル・装備）。称号は前と後ろの言葉で、言葉ごとにレベル（つけて勉強した時間：10分／1時間／3時間／5時間／10時間）。枠はレベルで豪華に。決まった前後の組み合わせでセット効果（C 淡い光・UC 波紋・R 金の輝き・SR 虹の輪）と「セット完成」。ヒントはなし。

Change:
- bag.js（新規）：メニューの「カバン」。上に自分のカード（つけたもので）、下に「称号／背景／エフェクト」のタブで持っているもの（レア度の高い順、称号は前→後）。押すとつける、もう一度で外す。集めた数を出す。
  - つけるのは1つのトランザクション：コレクションを読んで、持っているもので種類が合うときだけ `equipped` を書き、同時にほかの人が読むカード `users/{uid}.profileCardV1`（称号の言葉とレベル・背景・エフェクト・セット・持っている数）を書く。
  - 称号のレベル：15秒ごとに、勉強時間を計っていて画面が前にあるときだけ、つけている前後の言葉に時間を足す（1回に最大30秒）。3分たまるか画面が後ろに回ったら、`increment` でクラウドへ送る（2台で使っても上書きし合わない）。レベルが変わったら公開カードも書き直す。送れなかった分は次に送る。
- index.html：Firestore の `increment` を `window.fbIncrement` に出した。メニューに「カバン」。
- profile-card.js：つけた背景・エフェクト・セットの光をカードに描く（gacha-art.js）。「セット完成」は称号の横。status-board.js：カードの中身（`memberData`）を、カバンのプレビューと共通にした。ガチャの称号をつけていればそれ、なければ今までの称号。
- gacha-screen.js：結果のあとに「カバンを見る」。引いたあと公開カードの持っている数を書き直す。
- 出荷前の確認で直したこと：まだ送っていない時間はアカウントごと（切り替えたら0から、ほかのアカウントの言葉に足さない）。送る途中に別の送信が来たら待つ。つけ替えは送信が終わってからで、公開カードはクラウドの時間だけで書く（古い言葉の時間を新しい言葉に足さない）。この端末の写しに時間を足すのは、写しがその間にクラウドから読み直されていないときだけ（二重に数えない）。画面が後ろに回るときは、最後の確認からの時間も数える。ほかの人のカードを読むとき（`look`）は、セットを言葉から計算し直し、ない言葉・おかしな数は捨てる。
- Codex の指摘（#649）：10連の結果は、背の低い画面（スマホを横）ではボタンの上でスクロールする。引いた記録は300回分残す（ほかの端末で30回以上引いたあとに、返事が消えた回をやり直しても二重にならない）。

Tests:
- 新規 `tests/bag.smoke.cjs`：メニューから開く、ゲスト不可、タブごとの持ち物、前後をつけてセット完成（カードと公開カード）、背景をつけて外す、持っていないものは不可、勉強時間を計っていないときは育たない・計っているときは前後とも同じだけ（経った時間以下）・つけていない言葉は育たない・公開カードのレベルが上がる、ステータスのカードに出る。アカウントを切り替えても前のアカウントの時間は渡らない。ほかの人のカードの偽の中身（合わないセット、ない言葉、おかしな数）は出ない。
- `tests/gacha.smoke.cjs`：横向きの短い画面で10連の結果がスクロールし、ボタンに重ならない。`tests/gacha-model.test.cjs`：残す記録は300。`tests/compact-sidebar.smoke.cjs`：メニューに「カバン」。`tests/idle-sleep.smoke.cjs`：使い方の項目は23。

## 10.291.00.00 — バッジ・設定のタンゴン・ほかの人のカード

What the owner asked:
- 統計から豪華なバッジ（銅・銀・金・白金・黒金）。ハンバーガーメニューに一覧、設定でカードに出す3つを選ぶ。設定で、ほかの人に見えるタンゴン（自動か固定）。ほかの人をタップすると新しいカード。

Change:
- badges.js（新規）：見本と同じメダル（SVG）。勉強時間（ステータスと同じ合計）・連続日数・わかる単語・単語バトルの勝ち（対戦記録の合計）・カジノの累計（増減）・ビンゴ・ジャックポット・連打の最高。この端末の記録から出す（読み込みなし）。メニューの「バッジ」で一覧（届いた段は明るく、まだの段は暗く）。暗記シートの○は、合計を数える記録がまだないので次の版。
- 設定に「カード」：ほかの人に見えるタンゴン（8つから。プロフィール `profileCustomizationJson.tangon` に保存されクラウドへ）と、カードに出すバッジ（持っているものから3つまで、選ばないときは高い順）。選んだバッジは公開カード（`profileCardV1.badges`）にも書く。
- people.js：ほかの人のプロフィールの上を、その人のカード（つけている称号・背景・エフェクト・セット、バッジ、タンゴン、今日・連続・合計・ポイント・収集、オンライン）にした。読み込みは今までの1回のまま。下の記録（ポイント・ID・最終アクティブ…）はそのまま。公開カードの中身は確かめる（ないバッジ・ありえない段は出さない）。
- tangon.js：設定の選択肢と `valid`。タンゴンを固定した人は、夜でも寝言を言わない（`line` の `awake`）。
- status-board.js：自分のカードにバッジ。
- 出荷前の確認で直したこと：公開カードのバッジは、カードを描くたびには書かない（起動直後の記録が読み終わる前に書かない）。起動から2分後と、そのあと2分ごとに、変わっていたら書く（設定で選んだときはすぐ）。書けたときだけ「書いた中身」を端末に残すので、失敗したら次の回にもう一度書く。ガチャやつけ替えで書いたときも残す。バッジの名前は決まった表だけを見る（`__proto__` などでカードが壊れない）。タンゴンを選んだら、プロフィールをすぐクラウドへ送る。
- Codex の指摘（#651）：称号を替えるときに時間が送れなかったら、替えずに知らせる（その時間を失わない・新しい言葉に足さない）。時間は送れて公開カードだけ書けなかったときに、時間をもう一度送らない（二重に数えない）。

Tests:
- 新規 `tests/badges.smoke.cjs`：一覧の明るい段・暗い段、設定のタンゴン（保存）とバッジ（持っているものだけ、外すと公開カードも変わる）、ステータスのカードのバッジ、ほかの人のカード（称号・セット・背景・バッジ1つだけ・ポイント・タンゴン・オンライン）。
- `tests/tangon.test.cjs`：固定したタンゴンは夜も起きている、選択肢の確認。
- `tests/bag.smoke.cjs`：時間が送れないときの称号の付け替えは断り、時間は残る。`tests/badges.smoke.cjs`：書いた中身を端末に残し、変わらなければ書かない、`__proto__` のバッジは出ない。`tests/compact-sidebar.smoke.cjs`・`tests/settings-fit.smoke.cjs`・`tests/idle-sleep.smoke.cjs`：メニューのバッジ、設定の「カード」、使い方の項目24。

## 10.292.00.00 — ランキング › コレクション

What the owner asked:
- ランキングにコレクションのページ（あとで）。総合の10%はコレクション。

Change:
- ranking-query.js：`all` の読み込みに、公開カードの持っている数だけ（`profileCardV1.n`）を足した（読む回数は同じ）。
- ranking.js：各行に `collection`（0〜100000に収める）。自分の行はカバンの数。
- ranking-pages.js：「コレクション」のページ（ガチャで集めた数、持っている人だけ）。総合の10%が、全員同じではなくこの数の順位になった。

Tests:
- `tests/ranking-pages.smoke.cjs`：コレクションのページ、総合の点（コレクション込み）、読み込みの模擬は入れ子のフィールド（`profileCardV1.n`）も返す。

## 10.293.00.00 — Codex の指摘（10.291）：バッジだけを書く

What could happen:
- まだガチャのコレクションを読んでいない端末（新しい端末など）でバッジが変わると、公開カードを空の写しから書き直して、ほかの人に見える称号・背景・エフェクト・集めた数が消えることがあった。

Fix:
- badges.js `sync`：公開カードのうちバッジ（`profileCardV1.badges`）だけを merge で書く。ほかの欄はそのまま。書けたら「書いた中身」を端末に残す。

Tests:
- `tests/badges.smoke.cjs`：バッジの書き込みは `badges` だけ。

## 10.294.00.00 — Codex の指摘（10.292）：自分のコレクションの数

What the user saw:
- 新しい端末（コレクションをまだ読んでいない）でランキングを開くと、自分のコレクションが0で、コレクションと総合の順位がずれた（カバンかガチャを開くまで）。

Fix:
- ranking.js：読み込んだ行の中の自分の行（`profileCardV1.n`）の数を覚えておき、自分の行（この端末のもの）では、この端末の数とクラウドの数の多いほうを使う。

Tests:
- `tests/ranking-pages.smoke.cjs`：クラウドの自分の行の数（5個）がコレクションのページと総合に出る。

## 10.295.00.00 — タンゴン・ランクの枠・バッジ・ランキング自動更新・カジノ表示・ガチャ演出

What the owner asked:
- ステータスのタンゴンが切り替わる時、読み込めないと壊れた画像（◇）が出る。切り替わりも早すぎる。
- ステータスの「RANK 金、あと〜」の文字を消し、枠の色だけでランクが分かるように。
- 持っていないバッジは出さない。ステータスでバッジを押すと、何のバッジかと今の記録が出るように。
- ランキングの手動更新をやめ、開いた時に自動で更新。カジノの「現在のポイント」表示を消す（ヘッダーで分かる）。
- ガシャの演出がしょぼいので良くする。

Change:
- profile-card.js / profile-card.css / tangon.js：タンゴンは2枚重ね。次の絵を先に読み込み、読み終わってから0.7秒でクロスフェードする（読み込めなければ今の絵のまま、次の切り替えで再試行）。姿勢・言葉・話す絵は30秒ごとの同じ拍にそろえた（話すのは最初の5秒）。`data-motion="off"` と端末の「動きを減らす」ではフェードなしの即時切り替え。
- status-board.js / status-board.css：ランクの文字帯（RANK・次のランクまで・進み具合の棒）を消し、カードの枠をランク色の全周グラデーション（2px、左上が明るい）に強めた。ランクは枠の色だけ。
- badges.js / gacha-screen.css：バッジ一覧は手に入れた段だけ（持っていない種類は出さない）。ステータスと一覧のバッジはボタンになり、押すと名前・条件・金属と、自分のものなら今の記録と次のバッジが出る。ほかの人のカードでは名前・条件だけ（記録はこの端末のものなので出さない）。
- ranking.js / study-time.js / ranking-pages.js / index.html：更新ボタン（↻と「更新」）を撤去。ランキングを開く／切り替えると自動で読み込む。ただし20秒以内に読み込んだものはそのまま出す（開き直しの連打で読み込みを増やさない）。失敗・時間切れの文は「開き直すと再取得します」。
- casino.js / casino.css：カジノタブの所持ポイント表示を消した。練習チップ（ゲスト・オフライン）のときだけ残す（ほかに出る所がないため）。今日の増減と賭けられる残りはそのまま。ゲーム中の残高表示もそのまま。
- gacha-screen.js / gacha-screen.css / style.css：いちばん大きい原因は、ガチャ画面が iOS のモーション安全レイヤーの例外に入っておらず、iPhone では演出のアニメーション・トランジションが全部止まっていたこと。`.gacha-screen` を例外に足した。その上でレア度ごとの溜めを作った：カードが上がってレア度の色に光り（UC以上）、震え（フルモーションのみ）、封が脈打って割れ、開くときに光の輪が広がる。R以上は後ろに放射状の光と火花（R 10・SR 18、SRは光が大きく濃い）。レア度の文字は開いたあとに判子のように出て、NEW は跳ねて出る。10連はレアなカードが開く直前に光って震え、開くときに輪と火花。`data-motion="calm"` は短く静かに（震え・光なし、約0.55倍の時間）、`off` と端末の「動きを減らす」では即時開封（スキップボタンも出ない）。動くのは transform / opacity 中心。背景・エフェクトのカード（`role="button"`）は app-motion のボタン用トランジションがめくりを上書きしていたので、セレクタを強めて直した。
- usage-guide-content.js：ステータス（枠の色がランク）・バッジ（持っているものだけ、押すと記録）・ランキング（開くと自動で最新）の説明を合わせた。

Tests:
- ユニット：`node --test tests/*.test.cjs` 548 pass / 0 fail（変更前と同じ）。
- スモーク：全177本。並行実行（4本同時）で168 pass、落ちた9本（app-motion・background-music・bundled-background・daifugo・daifugo-rules・group-chat-retention・icon-frames・sound-effects・word-duel）は1本ずつ再実行して全部通った（background-music・icon-frames・bundled-background・sound-effects は検証用コピーに assets が無かったため main から取ってきて再実行。daifugo 6分48秒・daifugo-rules 3分50秒で、並行実行の180秒制限を超えていた）。手動更新ボタン前提だったテスト（daily-ranking-loading・ranking-loading・ranking-pages・learning-ranking・study-time・tap-targets・word-duel・pwa-directory-background）は「開くと自動で読む」前提に書き換えた。status-board（ランク文字なし・枠のクラス）・badges（持っている段だけ）・casino（実ポイントでは残高を出さない、練習チップは出す）・gacha（フルモーションでスキップ、SRの光）も合わせた。
- 専用ハーネス（Playwright、モックのみ・本番Firestoreは読んでいない）：タンゴンの絵を1.4〜1.8秒遅らせても壊れた画像は出ず、前の絵が残ってから0.7秒でフェード。姿勢・言葉は30秒保持。ステータスに RANK の文字なし、金の枠（conic-gradient、2px）。バッジは2種類3段だけ、押すと「勉強時間 50時間（銀）／今の記録 60時間／次は「100時間」（金）」。カジノタブに残高なし。SRチケットで `ios-stable-rendering` を付けた状態でも光・震え・封の脈打ち・めくり（transform 0.8s）が動き、火花18。`data-motion="off"` では即時開封でスキップ・光なし。スクリーンショットで目視確認。
- 未確認（実機のみ）：iPhone での見た目・タップ感、ガチャ演出の実機での動き、タンゴンのフェードの実機での見え方。

## 10.296.00.00 — カジノのパネル削除・タンゴンの即時表示と静けさ・プロフィールの重複削除

What the owner asked:
- カジノのガチャの下の「今日あと〜pt賭けられます（今日の勉強〜・持ち越し〜を含む）」のパネルを消す（ヘッダーの「賭け あと〜pt」は残す）。
- ステータスのタンゴンの切り替わりを今の半分の速さに。開いた瞬間に表示されないのも直す。
- フレンド（ほかの人）を開いたとき、カードにある情報は下の一覧に書かなくていい。
- キャラの動きが多すぎるので何とかする。
- メンテナンス画面は外さない（明示指示。触っていない）。

Cause:
- カジノのパネルは casino.js の `.casino-head`（今日の増減＋賭けられる残り）。10.295で残高を消したあとも実ポイント時にこの2行だけが残っていた。
- タンゴンの絵はアニメーションWebP（8〜24コマ、無限ループ、90〜270KB）で、カードが出ている間ずっと動いていた。開いた瞬間に空白なのは、カードを描き直すたびに絵が空の img から始まり、読み込み完了後に0.7秒フェードで出ていたため（キャッシュ済みでも非同期）。

Change:
- casino.js / casino.css：「賭けられる残り」の行を削除し、`.casino-head` は練習チップ（ゲスト・オフライン）のときだけ出す（練習チップの残高と今日の増減はそこにしか出ないため残した）。実ポイント時はガチャの直下がJACKPOTになる。賭けられる残りはヘッダーの「賭け あと〜pt」とゲーム画面の案内で分かる。
- tangon.js / profile-card.js / profile-card.css / assets/tangon/still/*.webp：姿勢・言葉・話す絵の拍を30秒→60秒（話すのは最初の5秒）。ふだんは静止画（アニメーションの1コマ目、11〜17KB）を出し、動く絵は話す5秒だけ。`data-motion="calm"`・`off`・端末の「動きを減らす」では常に静止画。一度読み込んだ絵は覚えておき、カードを描き直したら即座に（フェードなしで）出す。最初の1枚もフェードなしで出す。ほかの静止画と話す絵は少し遅らせて裏で読み込んでおく。壊れた画像を出さない10.295の先読み方式は維持。
- people.js：ほかの人のプロフィールで、カードが出ているときは下の一覧から「ポイント」と「合計勉強時間」を消した（カードのポイント・合計と重複）。ID・最終アクティブ・理解度の記録・フラッシュ・対戦成績はそのまま。カードが作れなかったときは一覧に残す。
- usage-guide-content.js：タンゴンの説明を「1分ごとにゆっくり、ふだんは静かに」に合わせた。

Tests:
- ユニット：`node --test tests/*.test.cjs` 548 pass / 0 fail（変更前と同じ）。tangon.test に静止画のパスと60秒保持を追加。
- 専用ハーネス（Playwright、モックのみ・本番Firestoreは読んでいない）：静止画を1.5秒遅らせても壊れた画像は出ず、読み終わるとフェードなしで表示。2枚目のカードは同期的に即表示（opacity 1）。`data-motion="calm"` では静止画。カジノは実ポイントでパネルなし・`.casino-head` 非表示・JACKPOTあり・ヘッダーの「賭け あと0pt」あり。スクリーンショットで目視確認。
- スモーク：全177本を6本並行で実行し165 pass、落ちた12本（admin-players・app-motion・duel-network・flashcard-animation・flashcard-gesture・group-chat-retention・learning-sync-budget・planner・settings-fit・vocab-master-recovery・warmup-flick・word-duel）は1本ずつ再実行して11本通過。app-motion だけ単独でも落ちる（CPUを40倍遅くしたときの自動calm判定）が、変更前の10.295のコードでも同じく落ちることを確認済みで、今回の変更とは無関係。casino・casino-carryover（賭けられる残りはヘッダー表示で確認する形に書き換え）・badges（プロフィール一覧にポイント・合計勉強時間なし、最終アクティブあり）・status-board（静止画パスを許容）・people・people-recent は通過。
- 未確認（実機のみ）：iPhoneでのタンゴンの静けさ・即時表示の見え方、カジノとプロフィールの見た目。

## 10.297.00.00 (2026-12-13) タンゴンは動いて切り替えは3分ごと・ガチャ高速化と演出強化・10連は1枚ずつ

User report (実機フィードバック):
- タンゴンのアニメーションは動いて欲しいけど、めっちゃゆっくり切り替わるようにして欲しい。
- ガチャは引いてからの出るまでが遅い。演出もしょぼい。
- 10連した時に1枚ずつめくってから最後に10枚一覧的な感じがいい。その時にも演出ほしい。
- メンテナンス画面は外さない（明示指示。触っていない）。

Cause:
- 10.296でタンゴンを静止画化しすぎた。切り替えは60秒でもまだ速く感じられた。
- ついでに根本原因が判明：tangon.js の姿勢ハッシュ `(slot * 2654435761) >>> 0` のあと `a ^= a >>> 15` で符号付き32bitになり、約4割の時間帯で `RANDOM[負数]` = undefined になっていた。その間は `assets/tangon/still/undefined.webp` を読みに行って404になり、カードのタンゴンが空白だった（10.296の「開いた瞬間表示されない」の一因。話す5秒だけ talk が出る）。
- ガチャは、引いてから通信（ポイント送信＋トランザクション）が終わるまで画面が静止したままなうえ、結果後の溜めが単発で1.7〜2.05秒あった。10連はグリッドの中で順に開くだけで、1枚ごとの見せ場がなかった。

Change:
- tangon.js：姿勢・言葉の保持を60秒→180秒（3分）。ハッシュを `Math.imul` ＋符号なし化して undefined 姿勢をなくした。
- profile-card.js：ふだんもアニメーションWebPを出す（`data-motion="calm"`・`off`・端末の「動きを減らす」では静止画のまま）。話すのは3分の拍の最初の5秒。動く絵（90〜270KB）がまだ無いときは静止画（11〜17KB）を即座に出し、読み込めたら0.7秒でフェードインするので、開いた瞬間の空白も壊れた画像（◇）も出ない。裏読みは静止画を先に、動く絵は2.5秒間隔でゆっくり。
- gacha-screen.js / gacha-screen.css：引いた瞬間にカードが浮かんで光り封が脈打つ待ち演出を始める（通信中も画面が動く）。結果後の溜めを圧縮：単発は C 約0.6秒・UC 約0.76秒・R 約1.04秒・SR 約1.32秒で開く（従来1.7／2.05秒）。めくりも0.8→0.6秒。演出強化：放射光を濃く、火花を大きく多く、SRは開く瞬間に画面全体の閃光＋二重の光の輪＋大きな火花26個で別格に。10連は1枚ずつ大きくめくる流れにした（レア度に応じた溜め・光・火花、n / 10 表示、タップで次へ、スキップで一覧へ）。最後に10枚一覧グリッド（表向きで配られる。配るアニメーションがめくりを上書きして裏面のままになる問題も修正）。`calm` は約0.55倍で短く静かに（震え・放射光なし）、`off`・「動きを減らす」は即一覧／即開封でスキップも出ない。抽選ロジック・確率・ポイント消費は無変更。
- usage-guide-content.js：タンゴンの説明を「3分ごとにゆっくり別のことをしています。ときどき話しかけてきます」に、ガチャに10連の流れを追記。

Tests:
- ユニット：`node --test tests/*.test.cjs` 549 pass / 0 fail（変更前548＋姿勢が常に実在するテスト1件追加）。tangon.test の保持を3分に更新。
- 専用ハーネス（Playwright、モックのみ・本番Firestoreは読んでいない）：動く絵を6秒遅らせても静止画が即表示され、読み込み後にアニメーションへ切り替わる。calm では静止画。単発は通信1.2秒の間も待ちカードが55msで出て、通信なしでは UC が約0.86秒で開く（従来約1.7秒）。10連は1/10〜10/10と1枚ずつ進んで最後に10枚一覧（全体約8秒、mostly C）、スキップで即一覧、calm 約5.4秒、off は即一覧でスキップなし。`ios-stable-rendering` を付けても演出のアニメーションが動くことを確認。スクリーンショットで目視確認（1枚ずつ・一覧・単発）。
- スモーク：全177本を6本並行で実行し165 pass、落ちた12本（app-motion・daily-ranking-loading・duel-network・flashcard-animation・flashcard-gesture・group-chat-retention・learning-sync-budget・vocab-master-recovery・warmup-flick・word-duel・daifugo・daifugo-rules）は1本ずつ再実行して通過（daifugo系は並行時の240秒制限超過、単独では通過。app-motion も単独で通過）。gacha（10連の新しい流れに書き換え）・status-board・badges・casino は通過。
- 未確認（実機のみ）：iPhoneでのタンゴンの動き・切り替えの遅さの感じ、ガチャの速さと演出の見え方、10連のテンポ。

## 10.298.00.00 (2026-12-13) タンゴンは往復再生・10連はタップで次へ・ガチャも賭け残りと同期

User report (実機フィードバック):
- タンゴンのアニメーションは、再生したら逆再生するようにしてほしい。そうしたら上手く繋がるはず。
- ガチャ10連はタップで次のやつにいくようにしてほしい。
- ガチャも「賭け あと〜pt」のやつと同期して減るようにしてほしい。
- メンテナンス画面は外さない（明示指示。触っていない）。

Cause:
- タンゴンのアニメーションWebPは順再生の無限ループで、末尾から先頭へ飛ぶため繋ぎ目が不自然だった。
- 10連は10.297で1枚ずつめくる流れにしたが、開いたあと自動で次へ進んでいた（タップでも進めた）。
- ガチャの消費は所持ポイントには反映されていた（StudyPoints.restore が study-points-changed を出し、ヘッダーが描き直される）が、賭けられる残り（Casino.allowance：勉強時間で増え、賭けた分だけ減る）には数えられていなかった。そのためヘッダーの「賭け あと〜pt」はガチャを引いても減らなかった。

Change:
- assets/tangon/*.webp（11枚全部）：順再生のあと逆再生して戻る往復（ピンポン）式に作り直した。フレームは [0..n-1, n-2..1] の 2n-2 枚で、両端は1回だけ出すので折り返しもループの繋ぎ目も通常の1コマ分の動きになる。1コマの表示時間は従来通り。生成は PIL で全フレームをデコードして quality 80 で再エンコード（部分矩形＋合成フラグ付きのため、チャンクの逆順複製では合成が合わない）。サイズは合計 1.72MB → 3.13MB（1.82倍、各ファイル1.71〜1.89倍）。静止画（assets/tangon/still/、即時表示と calm/off 用）はそのまま。切替3分・即時表示・◇を出さない先読みは維持。
- gacha-screen.js / gacha-screen.css：10連の自動送りをやめた。カードは開いたあとタップするまで止まる。めくり演出の途中でタップしたらそのカードをすぐ開き、もう一度タップで次へ（10枚目の次は一覧）。カードの下に「タップで次へ」を出す。スキップ（一覧へ）はそのまま。calm は短く静かに（タップ送りは同じ）、off は即一覧のまま。
- gacha-screen.js：ガチャで実際にポイントが引かれたとき（チケットや、前に引いた回の再表示では数えない）、賭けたときと同じ Casino.addStaked(消費額) を通すようにした。賭けられる残りからも消費分が引かれ、casino-allowance-changed でヘッダーの「賭け あと〜pt」がその場で描き直される。抽選ロジック・確率・消費額は無変更。なお賭けられる残りが0でもガチャ自体は引ける（残りは0で止まり、その日の残りはガチャ分だけ先に使われる）。
- usage-guide-content.js：ガチャの10連を「勝手に進まないので押して進む」に合わせ、ガチャ分が「賭け あと○pt」からも引かれることを追記。

Tests:
- ユニット：`node --test tests/*.test.cjs` 549 pass / 0 fail（ベースラインと同じ）。
- 往復アニメーション：生成後に全11枚でフレーム数（2n-2）と1コマの表示時間が想定通りか再読込して確認。順再生部分が元の絵とほぼ同じ（アルファ込みの平均差約0.4、アルファは完全一致）ことと、目視（コーヒーのコマ並べ）で劣化がないことを確認。
- 専用ハーネス（Playwright、モックのみ・本番Firestoreは読んでいない）：今日30分勉強（賭け残り1,800pt）・所持1,500ptで10連を引き、1枚目は演出中のタップで開いて止まり、2秒待っても進まず、タップで次へ。2〜10枚目も開いたあと待っても進まず、タップで進んで最後に10枚一覧。ヘッダーは所持1,500→500pt、「賭け あと1,800pt」→「賭け あと800pt」に同期して減った。ステータスのタンゴン表示もスクリーンショットで確認。
- スモーク：全177本を6本並行で実行し164 pass、落ちた13本（app-motion・daifugo・daifugo-rules・daily-ranking-loading・duel-network・flashcard-animation・gacha・group-chat-retention・learning-sync-budget・textbook-files・vocab-master-recovery・warmup-flick・word-duel）は1本ずつ再実行して全部通過（並行時の負荷・daifugo系は240秒制限超過）。gacha は10連タップ送り・自動で進まない・ヘッダー同期の確認に書き換え済み。casino・casino-carryover・status-board・badges も通過。
- 未確認（実機のみ）：iPhoneでのタンゴンの往復の繋ぎ目の見え方、10連のタップ操作感、ヘッダーの減り方。

## 10.299.00.00 (2026-12-13) 公開：メンテナンス画面を外した

User report:
- 改築が終わったので公開してほしい（メンテナンス画面を外して出荷、と明示指示）。

Cause:
- 10.283で入れたメンテナンス画面（maintenance.js）が ON のままで、管理パスワードを通した端末以外はアプリを使えなかった。

Change:
- maintenance.js を削除し、index.html の読み込みタグも外した。管理パスワード入場の仕組みも一緒に消えた（window.Maintenance を読むコードは他に無かった）。tests/maintenance.smoke.cjs も削除。
- 単語帳・ワーク等のデータ、友達機能のデータ／保存経路は無変更。

Tests:
- ユニット：`node --test tests/*.test.cjs` 549 pass / 0 fail（ベースラインと同じ）。
- 専用ハーネス（Playwright、モックのみ・本番Firestoreは読んでいない）：パスワード入力なしでゲスト入場から通常UI（ステータス）まで起動。#maintenanceScreen なし、window.Maintenance なし、maintenance.js のリクエストなし。旧仕様で強制表示になる ?maintenance=1 を付けても画面は出ない。スクリーンショットで目視確認。
- スモーク：全176本（maintenance削除で177→176）を6本並行で実行し164 pass、落ちた12本は1本ずつ再実行して11本通過。app-motion だけ単独でも落ちる（CPUを40倍遅くしたときの自動calm判定が発動しない）が、変更前の10.298のコードでも同じ箇所で3回連続落ちることを確認済みで、今回の変更とは無関係。
- 未確認（実機のみ）：iPhoneでメンテナンス画面が出ずにそのまま入れること。

## 10.300.00.00 (2026-12-13) ほかの人のプロフィール：読み込み中はその人の名前、0のカードを出さない

User report (実機フィードバック):
- 「他の人のカードって他の人がカード作ったらできる？」「他の人押しても前のまま」。

Cause:
- ユーザー一覧は各人の最終アクティブ時刻しか持っていない（makePerson が doc を {lastActiveAt} に絞る）のに、プロフィールは開いた瞬間にその doc でカードを描いていた。そのため、相手のドキュメントが届くまで全員が同じ「今日0:00・連続0日・合計0時間・ポイント—・称号/バッジ/背景なし」のカードになり、読み込みが遅い・失敗するとそのままだった。名前だけが違うので、ほかの人を押しても前のままに見えた。
- ついでに、存在しないドキュメントの答えも5分間キャッシュされていたため、一度「見つかりません」になると開き直しても5分間そのままだった。

Change:
- people.js：プロフィールを開いたとき、直近に読んだコピーがあるときはそれをすぐ出し、ないときはその人の名前・アイコンと「読み込み中…」を出す（0のカードは出さない）。届いたらその人のカードに差し替える。読み込み失敗・ドキュメントなしのときは、その人の名前の下に「読み込めませんでした。開き直すと再取得します。」「このユーザーの記録が見つかりませんでした。」と出し、前の人のカードや0のカードは残さない。一覧の下の数字も、届く前は「…」、失敗時は「—」で、0とは書かない。
- people.js：プロフィールの世代番号を持ち、最後に開いた人の読み込みだけが画面に反映されるようにした（前の人の遅い読み込みが、今見ている人に上書きされない）。
- people.js：存在しないドキュメントの答えはキャッシュしない（開き直すと読み直す）。
- profile-card.css：読み込み中・失敗時の注記の見た目。
- usage-guide-content.js：ほかの人のカードは本人が作らなくても自動でできること、読み込み中は名前が出ることを追記。
- なお、ほかの人のカード自体は自動生成：名前・数字はその人のドキュメントから描き、称号・背景・エフェクト・バッジ・コレクション数（profileCardV1）は、その人がアプリを使う中で自動で書かれる（バッジは起動2分後から2分ごと、カバンでつけたとき・ガチャのあと）。本人が「カードを作る」操作はない。まだ新しい版を開いていない人・ガチャを引いていない人は、装飾なしのカードになる。

Tests:
- ユニット：`node --test tests/*.test.cjs` 549 pass / 0 fail（ベースラインと同じ）。
- 新規スモーク `tests/people-profile-switch.smoke.cjs`：読み込みが遅いときはその人の名前＋「読み込み中…」で0のカードが出ない／届いたらその人のカードと数字／人を切り替えるとカードも切り替わる／読み込み失敗ではその人の名前＋注記で前の人は出ない／ドキュメントなしでは注記、現れたら開き直しでカードが出る／前の人の遅い読み込みが今の人を上書きしない。旧コードでは読み込み中の0のカードで落ちることを確認済み。
- スモーク：全177本（新規1本含む）を6本並行で163 pass、落ちた14本（admin-players・app-motion・daifugo・daifugo-rules・daily-ranking-loading・duel-network・flashcard-gesture・gacha・group-chat-retention・learning-sync-budget・planner・vocab-master-recovery・warmup-flick・word-duel）は1本ずつ再実行して全部通過（並行時の負荷、daifugo系は時間がかかる）。people・people-recent・badges・status-board も通過。
- 未確認（実機のみ）：iPhoneでほかの人を押したときの切り替わりの見え方。

## 10.301.00.00 (2026-12-13) ガチャは賭け残りを減らさない・プロフィールカードを大きく

User report (実機フィードバック):
- 「かけ額減らなくてよくしよう」（10.298で入れた「ガチャ消費で賭け残りも減る」を戻してほしい）。
- 「プロフィールカードもっと大きく」。

Change:
- gacha-screen.js：ガチャでポイントが引かれたときに Casino.addStaked(消費額) を通すのをやめた。ガチャを引いても「賭け あと○pt」は減らない（カジノで賭けた分だけが減る、従来通り）。所持ポイントの即時同期（StudyPoints.restore でヘッダーの残高がその場で減る）はそのまま。
- profile-card.css：カードを大きくした。高さ236→296px、アイコン48→62px、名前17→21px、数字15→19px（幅で調整）、タンゴン88→114px、バッジ32×35→40×44px、称号・総合順位・吹き出しも一回り大きく。カード下段は吹き出しの下にバッジを置く形にして、スマホ幅でも言葉の場所を確保した。360px以下の画面では一回り小さい寸法（高さ264px）に切り替わり、はみ出さない。ステータスの自分のカード、ほかの人のプロフィール、カバンのプレビュー（216→276px）に共通。
- usage-guide-content.js：ガチャ分は「賭け あと○pt」から引かれない、に合わせた。
- tests/gacha.smoke.cjs：10連で残高は減るが賭け残り（Casino.allowance とヘッダー表示）は変わらない、という期待に書き換えた。

Tests:
- ユニット：`node --test tests/*.test.cjs` 549 pass / 0 fail（ベースラインと同じ）。
- ハーネス（Playwright、モックのみ）：ステータスとほかの人のプロフィールを393px幅と320px幅でスクリーンショット目視。カードは393pxで325×296（ステータス）／305×296（プロフィール）、320pxで232×264、どちらも横はみ出しなし、文字・バッジの崩れなし（320pxで「ポイント」のラベルが折り返していたので折り返し禁止にした）。
- スモーク：全177本を6本並行で165 pass、落ちた12本（app-motion・daifugo・daifugo-rules・duel-network・flashcard-animation・gacha・group-chat-retention・learning-sync-budget・shared-book-follow・vocab-master-recovery・warmup-flick・word-duel）は1本ずつ再実行して全部通過。gacha・casino・casino-carryover は単独でも通過（賭けたときに賭け残りが減る従来動作も確認）。
- 未確認（実機のみ）：iPhoneでのカードの大きさの感じ、ガチャ後のヘッダー表示。

## 10.302.00.00 (2026-12-13) 勉強しても「賭け あと○pt」が増えないのを直す

User report (実機フィードバック):
- 「かけ額増えない」→「勉強しても」。

Cause:
- 賭け残りは「持ち越し＋今日の勉強秒数×1pt−今日賭けた分」。10.298ではガチャ消費も「賭けた分」に記録され、残りが0でもガチャは引けたため、記録がその日の枠を超えた分だけ“借金”になっていた。10.301でガチャ分は引かれなくなったが、記録済みの借金は残り、勉強しても相殺されて表示が増えなかった。
- ついでに、ヘッダーの再描画は勉強の「分」が変わったとき＋30秒間隔だけだったので、勉強中の1秒ごとの増加が見えなかった（最大約1分遅れ）。

Change:
- casino.js：その日の「賭けた分」がその日の枠（持ち越し＋今日の勉強分）を超えている分は、初めて見たときに超過分として記録し（aiglish_casino_staked_offset_<id>）、記録から差し引く。残りは0に戻り、それ以降は勉強1秒ごとに1ptずつ増える。カジノで賭けた分は従来通り減り、残りを超えて賭けることはできないので新たな借金は生まれない。ガチャで減らない10.301の仕様は維持。賭けた分の記録自体（クラウドの casinoStakedJson の days）は書き換えず、超過分は同じ記録に offsets として一緒に運ぶので、ほかの端末でも同じだけ差し引かれる。管理者のリセットでその日の記録が0に戻るときは、超過分も一緒に消す。持ち越しの再生（carryLeft）も超過分を差し引いた記録で計算する。
- study-time.js：勉強時間の「秒」が変わったら casino-allowance-changed を出し、ヘッダーの「賭け あと○pt」が勉強中1秒ごとに増えて見えるようにした。
- usage-guide-content.js：「賭け あと○pt」は勉強中1秒ごとに増えることを追記。
- tests/casino-carryover.smoke.cjs：借金状態（3分勉強・1,000pt記録）で残り0→2分勉強して120pt→20pt賭けて100pt、のシナリオを追加。記録を直接書き換える既存のセットアップでは超過分の記録も消すようにした。

Tests:
- ユニット：`node --test tests/*.test.cjs` 549 pass / 0 fail（ベースラインと同じ）。
- ハーネス（Playwright、モックのみ）：3分勉強・4,153pt記録で残り0、超過分3,973ptが記録される／2分勉強して残り120pt／1秒勉強して casino-allowance-changed が飛び残り121pt、ヘッダー表示「賭け あと121pt」をスクリーンショット目視。
- スモーク：全177本を6本並行で165 pass、落ちた12本（app-motion・daifugo・daifugo-rules・daily-ranking-loading・duel-network・flashcard-animation・flashcard-gesture・group-chat-retention・learning-sync-budget・vocab-master-recovery・warmup-flick・word-duel）は1本ずつ再実行して全部通過。casino・casino-carryover・gacha は単独でも通過（ガチャで減らない・賭けると減る従来動作も確認）。
- 未確認（実機のみ）：iPhoneで勉強中に「賭け あと○pt」が1秒ごとに増える見え方。

## 10.303.00.00 (2026-12-13) ほかの人の勉強時間がランキングに更新されない／ランキングでもカード表示

User report (実機スクショ付き):
- 「他人の勉強時間などが反映されてなさそうです」「他の人の勉強時間などのデータがランキングなどにこうしんされません」
- 「この画面でもカードが表示されるように」「このuiいらん」（ランキングで人を押したときの「学習記録」ダイアログ）

Cause (書き込み側が主因):
- ランキングの集計（rankingLearningSummaryV1：勉強時間・単語・フラッシュ）と studyLedgerJson は、保存の境界（勉強画面を離れる・フラッシュ終了・アプリを閉じる等、saveAfterStudy → save-system）でしかユーザードキュメントへ書かれていなかった（10.255の通信量削減で「勉強中は公開しない」設計）。5分ごとの在席通知（people.js heartbeat）は lastActiveAt だけを書いていた。つまり勉強を続けている人は、セッションが終わるまで他人のランキングでは止まって見えた。自分の行は端末の記録で描くので自分だけ最新に見える。
- 読み取り側にも古さがあった：プロフィールは開き直しても5分間は保持したコピーが最終回答になっていた（detailSnapshot のキャッシュ）。ランキングを開いたまま眺めていても再取得しなかった（開いたとき＋20秒キャッシュのみ）。

Change:
- people.js：5分ごとの在席通知の成功後に、ランキング集計の公開（LearningRanking.sync）とポイント残高の反映（StudyPoints.publish）も行う。どちらも「前回から変わっていなければ書かない」ガード付き（集計は fingerprint、ポイントは publishedRevision）。クラウド利用上限で止まっている間は公開しない。これで勉強中の人の勉強時間・単語・フラッシュは最大約5分遅れで他人のランキングに反映される。ポイント残高そのものの確定（wallet への flush）は従来通り保存の境界で、公開はその反映だけ。
- people.js：プロフィールを開くたびに最新ドキュメントを読む（保持コピーは最初の表示だけ）。総獲得ポイント（カードには残高しかない）をプロフィール下の一覧に追加。ランキングから渡される順位行（合計勉強時間 · 3位）と追加行（カジノ記録）を表示できるようにした。ユーザー一覧にいない人でも、ランキングが知っている名前・アイコンで読み込み中を表示する。
- ranking.js / study-time.js：ランキングのどのページ（総合・総勉強時間・ポイント・カジノ・コレクション・連打・今日の表彰台）で人を押しても、ユーザー一覧と同じプロフィールカードを開く。「学習記録／カジノの記録」ダイアログは撤去。カジノ・連打ではカジノ記録をカードの下の一覧に残し、順位行も出す。カードと重なる数字は書かない。
- ranking.js / study-time.js：ランキングを開いている間、1分ごとに裏で再取得する（今日の表彰台も同じ）。
- usage-guide-content.js：ランキングは開いている間も1分ごとに新しくなること、ほかの人の勉強時間は5分ごとに反映されること、名前を押すとカードが出ることを追記。
- tests：ranking-pages / ranking-sync / ranking-loading / learning-ranking をカード表示に書き換え。people は「開くたびに読む」期待値に更新。

Tests:
- ユニット：`node --test tests/*.test.cjs` 549 pass / 0 fail（ベースラインと同じ）。
- 専用ハーネス（Playwright、モックのみ）：集計公開で summary がドキュメントに入ること、ランキングのタップでカード＋順位行＋総獲得ポイントが出て「学習記録」が出ないこと、5分以内に開き直しても新しい数字になることを確認。スクリーンショット目視。
- スモーク：全177本を6本並行で166 pass、落ちた11本は1本ずつ再実行して10本通過（daifugo系は240秒制限超過で単独通過）。app-motion だけ単独でも落ちる（CPUを遅くしたときの自動calm判定）が、10.295〜10.302でも同じ箇所で落ちる既知の環境フレーク。ranking-pages・ranking-sync・ranking-loading・daily-ranking-loading・learning-ranking・people・people-profile-switch・people-recent・ranking-publish-budget は通過。
- 未確認（実機のみ）：iPhoneでほかの人の勉強時間が5分ごとに増えて見えること、カードの見え方。

## 10.304.00.00 — 暗記シートの○△✕が消える

What the user saw (owner からの転送、プレイヤーの報告):
- 暗記シート「鎌倉仏教」で○をつけたあと、開き直すと0%に戻っていた（ほかのシートは93%のまま）。暗記でもらったはずのポイントもなくなった気がする。

Cause:
- 起動時にクラウドの保存が端末より新しいと、シートの一覧を端末の分と合わせる（save-system.js `mergeStudySheets`）。同じシートが両方にあると、シート1枚まるごと「updatedAt が新しいほう」、同じなら「あとで保存されたほう」を選んでいた。○△✕をつけても updatedAt は変わらない（study-sheet.js `setMark`）ので、ほかの所（別の端末、ブラウザとホーム画面のアプリなど）があとで保存した、○のないコピーが選ばれ、この端末の○△✕がシートごと消えた。ローカルで再現した（○2つ → 復元後 marks なし）。
- フォローしているフォルダのシートの○△✕（`aiglish_sheet_follow_state_<uid>`）は、合わせずにクラウドの分で置き換えていた。
- ポイントは別の記録（StudyPoints、エントリーごとに合わせる）で、この経路では消えない。暗記シートの○でもらえるのは、単語帳にもある語の1日1pt（語の意味ごと）だけ。報告の「ポイントがなくなった」は確認できていない。

Fix:
- save-system.js：どちらのシートを選んでも、○△✕は語ごとに合わせる（`mergeSheetMarks`：語ごとに、あとでつけたほうを残す）。フォローしているシートの状態も同じように合わせる（`mergeFollowState`、開いた語は同じ文なら両方）。
- study-sheet.js / study-sheet-follow.js：○△✕を外したときは、消さずに `{ s: "none", at }` で残す（古いコピーの○が戻ってこないように）。○✕の数え方（安全コピーとの比較）は「なし」を数えない。
- study-sheet.js：自分のシートを保存したら、クラウドへの保存も予約する（今まではほかの保存のついでだけだった）。
- 出荷前の確認で直したこと：文を直して消えた語の印も `none` で残す（古いコピーの印が戻らないように）。共有元の確認で何も変わらなかったときは、クラウドへの保存を予約しない。

Tests:
- `tests/study-sheet-restore.smoke.cjs`：あとで保存された○のないバックアップで、端末の○は残る・外した印は戻らない・バックアップにだけある語は入る・フォローしているシートも合わさる。ほかの暗記シートのテスト（tests・follow・edit・share・folders）も通る。edit と share は、消えた語の印が `none` で残る形に合わせた。

## 10.305.00.00 — Codex の指摘（10.304）：合わせたフォロー状態もクラウドへ

What could happen:
- 起動時にフォローしているフォルダのシートの状態（○△✕・開いた語）をクラウドの分と合わせたあと、合わせた結果をクラウドへ送る予約をしていなかった。ほかの端末は、次の保存までクラウドの古い状態を受け取り続けた。

Fix:
- save-system.js：合わせた結果がバックアップと違うときは、クラウドへの保存を予約する（自分のシートの合わせ方と同じ）。同じなら予約しない。

Tests:
- `tests/study-sheet-restore.smoke.cjs`：同じ状態のバックアップでは予約が増えず、端末にだけある状態があると1つ増える。

## 10.306.00.00 — 「賭け あと○pt」がカジノを開くまで多すぎる

What the user saw (プレイヤーの報告):
- 単語をやり終えてヘッダーを見ると「賭け あと」が18,000くらい。すごろく（カジノ）を開き直すと、本来の7,000くらいに戻った。

Cause:
- 今日までに賭けた額の記録（`aiglish_casino_staked_<uid>`、帳消し分 `aiglish_casino_staked_offset_<uid>`）は、クラウド保存の対象だが、起動時の復元では合わせずにバックアップの分で置き換えていた。あとで保存された古いバックアップ（別の端末・ブラウザとホーム画面のアプリなど）だと、この端末で賭けた分が消え、ヘッダーはそれを引かずに多く出した。カジノを開くとクラウドの記録（`casinoStakedJson`、日ごとに大きいほう）を読み直すので戻っていた。ローカルで再現（賭け11,000 → 復元後0）。
- 暗記シート（10.304）と同じ種類の問題。

Fix:
- save-system.js：復元のとき、賭けた額と帳消し分は日ごとに大きいほうで合わせる（`mergeCasinoDays`、カジノがクラウドと合わせるのと同じ決まり）。管理者のリセットをこの端末が適用したあとなら、それより前のバックアップの賭け額は戻さない。リセットの印は新しいほう。
- 出荷前の確認で直したこと：バックアップのほうが新しいリセットを適用済みなら、その記録を丸ごと使う（この端末の古い賭けでリセットが消えないように）。古い形の記録（`{ day, amount }`）も読んで合わせる。

Tests:
- `tests/casino-carryover.smoke.cjs`：あとで保存された賭けの少ないバックアップでも、この端末の賭け額は残り、バックアップにだけある日は入る。賭けられる額は復元で増えない。リセット前のバックアップは賭け額を戻さない。リセット済みのバックアップは丸ごと使う。古い形の記録も残る。

## 10.307.00.00 — Codex の指摘（10.306）：リセットした日だけを戻さない

What could happen:
- 10.306 では、この端末が管理者のリセットを適用したあとに、それより前のバックアップが来ると、そのバックアップの賭け記録を丸ごと使わなかった。リセットは1日分だけなので、ほかの日の正しい賭け額まで捨てて、持ち越しが多く出ることがあった。

Fix:
- casino.js：リセットを適用したら、その日と時刻を記録する（`aiglish_casino_reset_days_<uid>`、新しい30件）。
- save-system.js：リセット前のバックアップからは、それ以降にリセットされた日だけを除いて、ほかの日は日ごとに大きいほうで合わせる。どの日がリセットされたか分からない端末（この版より前に適用したもの）は、今まで通り自分の記録のまま。リセットした日の記録も両方を合わせる。

Tests:
- `tests/casino-carryover.smoke.cjs`：リセットした日は戻らず、ほかの日は入る。リセットを適用するとその日が記録される。

## 10.308.00.00 — 称号のレベルが上がらない・戻る

What the owner/players saw:
- 称号のレベルが上がっている気がしない。リセットされるという報告もある。

Cause:
- レベルは言葉ごと（前・後ろそれぞれ）にクラウド（users/{uid}/collection/main の items.<id>.ms）で数えている。ただ、どれをつけているかと各言葉の時間は、端末の写し（`aiglish_collection_<uid>`）から読み、その写しはカバンかガチャを開いたときにしかクラウドから読み直さなかった。
  - ほかの端末（またはブラウザとホーム画面のアプリ）でつけた称号は、この端末が知らないので、ここで勉強しても時間が足されなかった（上がらない）。
  - ほかの端末で育ったレベルは、この端末の古い写しのままの低いレベルで出た（戻ったように見える）。
- 仕様どおりの点（説明済み）：時間は勉強時間を計っている間だけ。新しい言葉は0から。カードの枠は前と後ろの低いほうのレベル。

Fix:
- bag.js：そのセッションで初めて勉強時間が計られたとき、コレクションをクラウドから1回だけ読む（失敗したら5分後にもう一度）。つけているもの・各言葉の時間が新しくなり、ここでの勉強も足される。読み込みは勉強する人だけ、セッションに1回。
- gacha-screen.js：読み込み済みかを `Gacha.loaded()` で出す。

Tests:
- `tests/bag.smoke.cjs`：ほかの端末でつけた（この端末の写しは空）場合、勉強時間が計られるとコレクションを1回読み、時間が足され、クラウドのレベル（Lv2）がここでも出る。

## 10.309.00.00 — 称号のレベルが外すと0に戻る／すごろく「アイテム×2」で1個しかもらえない

What the owner/players saw:
- 称号のレベルが、外すとリセットされる。上がっている気がしない。進み具合も残してほしい。
- すごろくビンゴのルーレットの「ガード×2」などで、アイテムが1個しかもらえない。

Cause (称号):
- 本番では、プレイヤー自身のデータへの `fbSetDoc` はすべて account-write-guard.js を通り、中身を `__sanitizeForFirestore`（app.js）で掃除してから書く。この掃除が Firestore の特別な値（`increment()` などの FieldValue）を普通のオブジェクトに作り直していたため、言葉の時間（items.<id>.ms）は `increment` ではなく「map」として書かれ、読むと0になった。時間を送るのは3分ごとと、称号を外すとき（その時点の分を送る）なので、外すとレベルが0に戻った。テストは書き込みを模型に差し替えていて、この掃除を通っていなかった。

Fix (称号):
- app.js `__sanitizeForFirestore`：Firestore の値（`_methodName` を持つ FieldValue、Timestamp、ドキュメント参照）はそのまま通す。
- gacha-model.js `clean`：もう map で書かれてしまった時間は、その中の数（最後に送った分）を読む（0にしない）。
- gacha-screen.js `load`：map の時間を見つけたら、先にその数で書き戻す（map に increment をすると足す分だけに置き換わるため）。それまでに失われた時間は戻せない。
- 出荷前の確認で直したこと：時間はコレクションを読み終わってから（書き戻しも済んでから）しか送らない（bag.js `sendTime`、つけ替えのときは先に読む）。読み込みが遅いうちに送って map を足す分で置き換えないように。

Fix (すごろく):
- sugoroku-model.js：ルーレットのアイテムの枠は、×の数だけアイテムを渡す（×2は2個、倍がけ中はさらに倍）。賭けの×倍の支払いはそのまま。持ちきれない分は今まで通り「持ちきれません」。
- sugoroku.js / usage-guide-content.js：説明を「×1はアイテム1個と賭けの1倍、×2はアイテム2個と賭けの2倍」に。止まったときの表示も「ガード ×2 ゲット！」。称号は言葉ごとにレベルと進み具合が残ることを追記。

Tests:
- `tests/bag.smoke.cjs`：increment が掃除をそのまま通る（古い掃除では落ちる）。map になった時間は読み込みで数に書き戻される。
- `tests/gacha-model.test.cjs`：map の時間は中の数として読む。
- `tests/sugoroku-model.test.cjs`：×2でアイテム2個、×1で1個、上限の1つ手前では1個目だけ入る。`tests/sugoroku.smoke.cjs`：ガード×2で2個。

## 10.310.00.00 — 称号のセットのエフェクトを強く

What the owner asked:
- 称号のセットを当てた（揃えた）ときのエフェクトをめっちゃ強くしてほしい。

Change:
- gacha-art.js：セットの光を作り直した（`set-c` / `set-uc` / `set-r` / `set-sr`）。縁を走る光、カードを横切る光の帯、広がる波紋の輪、舞い上がる粉、きらめきを、レア度が上がるほど多く・強く（C 白、UC 青白、R 金の2本の縁と金の粉、SR 虹の2本の縁・ホロ・虹の帯と輪）。
- gacha-screen.css / profile-card.js：セットのカード（`is-set is-set-<レア度>`）は、称号の枠と「✦ セット完成」の印がレア度の色で光る。SRの文字は読めるよう、切り抜きのグラデーションをやめて明るい文字＋虹の光に（カバンの一覧の SR の言葉も）。
- bag.js：カバンでセットができた瞬間、画面が暗くなって光り、大きく「セット完成」と光の名前、きらめきが飛び散る（2.6秒）。同じレア度の別のセットに替えたときも出る。動きを減らす設定では一瞬だけ。

Tests:
- `tests/bag.smoke.cjs`：セットを揃えると「セット完成 波紋（UC）」が出て、カードが光り（`is-set-uc`）、波紋の輪がある。

## 10.311.00.00 — 称号の図鑑（入手・未入手と、達成したセット）

What the owner asked:
- 称号を図鑑みたいにして、入手・未入手が分かるように。セットしたことがあるならそれが分かるように。（全部の言葉にセットがある：各レア度で前と後ろが1対1、全部で498組。）

Change:
- gacha-model.js：コレクションに `sets`（一度でも揃えたセット：`"<レア度の字><番号>": 最初の時刻`）。`clean` で残し（ガチャのトランザクションで丸ごと書いても消えない）、`setKey(front, back)` を出す。
- bag.js：つけ替えのトランザクションで、初めて揃えたセットを `sets` に書く。この版より前から揃えていたセットは、カバンを開いてコレクションを読んだあと1回だけ書く。
- bag.js / gacha-screen.css：カバンに「図鑑」タブ。上に「称号 n / 996　セット m / 498」。「達成したセット」（新しい順、前後の言葉と光の名前）。レア度ごと（SR・R・UC・C）に「前の言葉」「後ろの言葉」を別の一覧で、持っている言葉は読み順に色つき（レベルと、セット達成なら ✦）、まだの言葉は「？？？」。前と後ろを同じ順に並べると位置から組が分かってしまうので、それぞれ読み順にした（ヒントなしで探す遊びを守る）。
- usage-guide-content.js：図鑑の説明。

Tests:
- `tests/bag.smoke.cjs`：セットを揃えると `sets.u4` が書かれる。図鑑の数（称号 3 / 996・セット 1 / 498）、達成したセット1組、UC の前後 1 / 150、✦ が2つ、？？？ が298。
- `tests/gacha-model.test.cjs`：`setKey`、`sets` の clean（おかしな鍵・0 は捨てる）。

## 10.312.00.00 — Codex の指摘（10.309・10.310）

What could happen:
- （#670）2台が同じ古い（map になった）時間を読むと、書き戻しがあとから届いたとき、もう片方が直して足した新しい時間を古い数で上書きすることがあった。
- （#671）「画面の動き：なし」でも、セット完成の全画面の演出（暗くなって2.6秒）が出た。

Fix:
- gacha-screen.js `load`：書き戻しはトランザクションで読み直し、まだ map のままの時間だけを書く。読み直した中身をこの端末の写しにする。
- bag.js `celebrate`：`data-motion="off"` のときは出さない（カードの光はそのまま）。

Tests:
- `tests/bag.smoke.cjs`：動きなしでセットを揃えても演出は出ず、カードは光る。map の書き戻しは今まで通り。

## 10.313.00.00 — 読み込み画面にカード背景、カードの枠をなくして大きく

What the owner asked:
- アプリを開いたときの読み込み画面（TangoLabo の文字の画面）に、自分がつけているカード背景を出したい。
- プロフィールカードの縁をなくして、カードをもっと大きくしたい。

Cause / how it was:
- 読み込み画面は、スクリプトより前に動く index.html の小さな script が `aiglish_splash_background`（アプリの背景）だけを見ていた。ガチャのカード背景は gacha-art.js が作る CSS で、その時点ではまだ読み込まれていない。
- カードは金の細い線（`box-shadow`）と内側の線（`::after`）、ステータスではその外にランク色の枠（10.295、`.sb-hero::before`）と余白があった。

Fix:
- gacha-screen.js `keep`：コレクションをこの端末に写すたびに、つけている背景の CSS を `aiglish_splash_card`（`{uid, bg, css, anim}`）に書く（いちばん大きい背景で約90KB、12万字を超えるものは書かない）。背景を外すと、その人の分は消す。
- index.html の起動 script：`aiglish_splash_card` の uid が `core_v4_userId` と同じときだけ、`.splash-bg` の背景にする（ほかのアカウントやゲストでは今まで通り）。
- profile-card.css：枠線と内側の線を消し、高さ 296→350px（狭い画面 264→310px）、アイコン・名前・称号・数字・タンゴン・バッジを大きく。status-board.css：自分のカードのまわりのランク枠・余白・影を消した（ランクは合計の勉強時間で上がるのは同じ）。
- usage-guide-content.js：枠の色でランクが分かる説明を直し、読み込み画面の背景の説明を足した。

Tests:
- `tests/login-splash.smoke.cjs`：自分の uid のカード背景が次の起動の最初の描画で出る。別の uid のものは出ない。
- `tests/bag.smoke.cjs`：背景をつけると `aiglish_splash_card` に uid・id・CSS が入り、外すと消える。
- `tests/status-board.smoke.cjs`：カードのまわりの余白0・枠なし・影なし・内側の線なし、高さ350px。

## 10.314.00.00 — タスクキルすると記録が少し消える

What the player saw:
- アプリをスワイプで終了（タスクキル）して開き直すと、最近やった分の記録が少し前に戻る。開いたままバックグラウンドにしただけなら戻らない。

Cause:
- save-system.js `autoLoadOnce` は、ログイン中の起動のたびに、この端末の「最後の全体セーブ」（`save_studio_<uid>_main`、学習の終わり・手動セーブ・ログアウトのときだけ作られる）を端末の今のデータの上に書き戻していた。`restoreSaveStorage` は個別の合わせ方がないキーをそのまま上書きし、`applySavedMemory` は経験値・単語の記憶・統計・友だち・名前・今の単語帳などを古い値に戻していた。
- アプリが生きている間は起動し直さないので戻らない。タスクキルのあとだけ、最後の全体セーブより後の変更が消えていた（暗記シート・カジノ・ポイントなど、これまで個別に直したものはその一部）。

Fix:
- `aiglish_live_owner`：この端末のデータが、どのアカウントの起動から続いているかの印。書き戻しの直前に消し、終わったら uid を入れる。ログアウト、ログインでアカウントが変わったとき、管理画面でアカウントが削除されたときにも消す（小さい値なので app-storage.js がすぐ端末に書く）。
- 起動時、使うセーブがこの端末自身の全体セーブで、印が同じアカウントなら「端末優先」：端末にすでにあるキーは書き戻さず、端末にないキーだけ戻す（本棚・フォルダ・履歴は今までどおり本棚自身の印で決める）。メモリの値も、端末にキーがあるもの（経験値・名前・目標・称号・友だち・統計・単語の記憶・今の単語帳・今日と週の勉強時間）は端末の値を使う。
- それ以外（初めての起動・別のアカウントのあと・クラウドのセーブを使うとき・ファイルからの復元）は今までどおり全部書き戻す。
- 変更前に Opus のレビュー：別アカウントのデータが残る道はなし。今日の勉強時間の対応漏れ、管理画面での削除とログイン切り替えでの印の消し忘れを指摘され、直した。

Tests:
- `tests/restart-keeps-device.smoke.cjs`（新規）：初めての起動は全体セーブを戻す → 変更してから起動し直すと端末の新しい値が残り、端末にないキーは戻る → 印が別のアカウントなら全体セーブを戻す。前の動きではこのテストが落ちる（戻ってしまう）ことを確認。
- `tests/reader-save.smoke.cjs`：本棚の扱いは今までどおり。

## 10.315.00.00 — カバンのカードがずれる

What the owner saw:
- カバンの上のカードで、タンゴンが「今日」「連続」の数字に重なり、金のアイコン枠が名前にかかっていた。

Cause:
- 10.313 でカードを大きく（高さ350px、中身も大きく）したが、カバンのプレビューだけ `.bag-preview .pc-card{height:276px}` が残り、中身が入りきらずタンゴンが上にずれた。
- アイコンの枠の絵はアイコンより18%外へはみ出す（style.css `.icon-frame-art{inset:-18%}`）。アイコンを74pxにしたため、はみ出しが約13pxになり、名前との間（15px）がほぼなくなった。

Fix:
- gacha-screen.css：プレビューの高さの上書きを消し、ステータスと同じカードにした。
- profile-card.css：アイコンと名前の間を 15→28px（狭い画面は24px）。

Tests:
- `tests/bag.smoke.cjs`：プレビューのカードの高さが300px以上で、タンゴンの段が数字の下にある。

## 10.316.00.00 — 読み込み画面がカード背景にならない

What the owner saw:
- 10.313 のあとも、アプリを開いたときの読み込み画面が、カード背景ではなくアプリの背景（夜の山）のままだった。

Cause:
- 読み込み画面のためにカード背景を `aiglish_splash_card` に残しているが、app-storage.js は 64KB 以上の値をブラウザの localStorage ではなく IndexedDB にだけ書く。星空・街の灯・書斎・竹林・銀河・天の川と鳥居の6つはこれを超える（約66〜90KB）。
- 読み込み画面の script は、IndexedDB の読み込みが終わる前に動く。パソコンでは間に合うことがあるが、iPhone では間に合わず、値が見つからなかった。

Fix:
- app-storage.js：`aiglish_splash_card` を、大きくても localStorage にそのまま書くキーにした（単語の理解度などと同じ扱い）。
- gacha-screen.js：保存の形に `v: 2` を足し、前の形のものは一度書き直す（IndexedDB にだけある古い分が localStorage に移る）。

Tests:
- `tests/splash-card-large.smoke.cjs`（新規）：66KB の「星空」をつけると、ブラウザの localStorage そのものに入り、開き直した読み込み画面に出る。古い形は書き直される。前のコードでは落ちることを確認。

## 10.317.00.00 — Codex の指摘（10.314）：統計の回数

What could happen:
- （#675）回数（単語登録・カードのスワイプなど）はメモリで先に増え、端末の統計のキーに書かれる前に全体セーブに入ることがある。10.314 の「端末優先」は統計を端末のキーで丸ごと置き換えるので、全体セーブのほうが多い回数が少なく戻りうる。

Fix:
- save-system.js `liveMemory`：統計は端末のものを土台に、回数（`__STATS_COUNTER_KEYS`）はそれぞれ大きいほう、シーズン称号の一覧は両方を合わせ、全体セーブの勉強時間の記録も study-time に合わせる（各記録の大きいほうが残る）。

Tests:
- `tests/restart-keeps-device.smoke.cjs`：端末の統計の回数が全体セーブより少ないとき、起動し直すと大きいほうになり、シーズン称号は両方残る。合わせないと落ちることを確認。

## 10.318.00.00 — Codex の指摘（10.316・10.317）

What could happen:
- （#677）10.316 より前に IndexedDB にだけ入った大きいカード背景は、ガチャやカバンでコレクションを読むまで書き直されず、それまでの起動では読み込み画面がアプリの背景のままだった。
- （#678）端末優先の起動で、統計の回数を全部「大きいほう」にしていたが、単語の登録数・覚えた数・友だちの数・レベルは「今あるもの」から数える値なので、消したあとに古い大きい数へ戻りうる。シーズン称号の一覧も両方を合わせていたので、シーズンのリセットで消した称号が戻りうる。

Fix:
- gacha-screen.js：このファイルが読み込まれたとき（アプリの保存場所が開いたあと）に、古い形の `aiglish_splash_card` を一度書き直す。次の起動から読み込み画面に出る。
- save-system.js `liveMemory`：大きいほうを取るのは、増えるだけの回数（テスト・最大コンボ・最高点・ミス・削除・リーダー・スワイプ・使ったゴールド）だけ。ほかの統計とシーズン称号の一覧は端末のまま。

Tests:
- `tests/splash-card-large.smoke.cjs`：IndexedDB にだけある古い形のものが、次の起動でブラウザの保存場所へ移り、その次の読み込み画面に出る。書き直しがないと落ちることを確認。
- `tests/restart-keeps-device.smoke.cjs`：シーズンのリセットで空になった一覧は空のまま。回数は大きいほう。

## 10.319.00.00 — 「スクリプトを読み込めませんでした：copy-follow.js」で止まる

What the owner saw:
- 起動の途中で「スクリプトを読み込めませんでした：copy-follow.js」と「再読み込み」だけが出て止まった（1:19、日本時間）。

Cause:
- その時刻は 10.318 の公開中だった（GitHub Pages の公開完了が 16:19:11 UTC）。公開の切り替えの間は、ファイルが一瞬取れないことがある。copy-follow.js 自体は変わっておらず、あとで取ると正常に返る。
- app-loader.js は失敗すると1回だけ自動で読み込み直すが、すぐに読み込み直していたので、同じ公開の最中にもう一度失敗し、ボタンだけが残った。

Fix:
- app-loader.js：自動の読み込み直しを2回にし、1回目は3秒後、2回目は8秒後にした。それでも失敗するときだけ、エラーと「再読み込み」ボタンを出す（ループはしない）。

Tests:
- `tests/loader-retry.smoke.cjs`（新規）：2回失敗するファイルは、3秒後・8秒後の読み込み直しで起動できる。ずっと失敗するときは3回で止まり、ボタンが出る。
- `tests/script-load-retry.smoke.cjs`：自動の読み込み直しの回数を2回に合わせた。

## 10.320.00.00 — 読み込み画面がまだカード背景にならない

What the owner saw:
- 10.316・10.318 のあとも、iPhone の読み込み画面が夜の山のままだった。

Cause (推定):
- 読み込み画面のためのカード背景は、CSS ごと（最大 約90KB）ブラウザの保存場所に書いていた。保存データが多い端末では、その保存場所（iPhone で約5MB）が足りず、書けないことがある（app-storage.js は書けない値を IndexedDB に回すが、読み込み画面はそこを読めない）。保存場所の残りは、ほかのテストでも足りなくなることが確かめられている（storage-quota.smoke）。
- 本番の端末のデータは見ていないので、これが原因だと確定はしていない。

Fix:
- gacha-screen.js：CSS とは別に、背景の id だけ（数十バイト）を `aiglish_splash_card_id`（`{uid, bg}`）に書く。外したら消す。
- index.html の起動 script：CSS が読めないときは、id がこのアカウントのものなら gacha-art.js をその場で読み込み、id から背景を描く（アプリもあとで同じファイルを読むので、2回目はキャッシュ）。

Tests:
- `tests/splash-card-large.smoke.cjs`：id が書かれる。CSS がなく id だけのとき、読み込み画面が gacha-art.js で背景を描く。

## 10.321.00.00 — Codex の指摘（10.320）：付け替えたあとの古い背景

What could happen:
- （#681）保存場所が足りずに新しい背景の CSS が書けないと、id は新しいのに古い CSS が残り、読み込み画面は id を見ずに古い背景を出した。

Fix:
- index.html の起動 script：残っている CSS は、id の背景と同じときだけ使う。違うときは id から描く。
- gacha-screen.js：新しい CSS が書けなかったとき（大きすぎるときも）、そのアカウントの古い CSS を消す。

Tests:
- `tests/splash-card-large.smoke.cjs`：古い CSS と新しい id が残っているとき、読み込み画面は id の背景を出す。直す前は落ちることを確認。

## 10.322.00.00 — 配信の単語帳の「編集」で、見えないコピーが開く

What the owner saw:
- 単語帳一覧で配信の単語帳（システム英単語）の「…」→「編集」を押すと、「システム英単語（自分用）を開きました」と出て、見出しが「共通単語帳」の単語帳（2211語）が開いた。一覧に「自分用」は増えず、「非表示の単語帳」からも戻せなかった。ほかの単語帳を開くと、中身が入れ替わったように見えた。

Cause:
- library.js `editLibraryBook`：その配信の単語帳の自分用コピーがすでにあれば、作り直さずにそれを開く。そのとき、コピーが一覧から外されている（`hidden`）かを見ていなかった。外されたコピーは `textbooksPool` に入らないので、名前が見つからず「共通単語帳」と出て、一覧にも出ない。中身は前に作ったコピーのもの。

Fix:
- 外されていたコピーは、一覧に戻して（`setHidden(..., false)`）から開く。お知らせも「一覧に戻して開きました」にする。
- usage-guide-content.js：コピーがあればそれが開くこと、外していたコピーは一覧に戻ることを書いた。

Not fixed here:
- 別の単語帳を開いた直後、見出しだけ先に変わり、少しの間だけ前の単語帳の単語が出ることがある（スクショ4枚目）。読み込みが終われば正しい中身になる。

Tests:
- `tests/library-edit-hidden-copy.smoke.cjs`（新規）：外したコピーがある配信の単語帳で「編集」を押すと、コピーが一覧に戻り、名前で開く（「共通単語帳」にならない）。直す前は落ちることを確認。

## 10.323.00.00 — 単語帳を切り替えた直後に前の単語帳の単語が出る

What the owner saw:
- 古文単語315からシステム英単語に切り替えた直後、見出しは「システム英単語」なのに、古文単語315の単語（見る・1–40 / 315）が出た（10.322 の報告のスクショ）。

Cause:
- `selectVocabLibraryBook` は、`currentTextbook` を先に新しい単語帳にして、単語の読み込み（`loadCurrentTextbookData`）を待つ。その間 `vocabList` はまだ前の単語帳の単語のまま。読み込み中にほかの処理が一覧を描き直すと、前の単語が新しい見出しの下に出た。

Fix:
- app.js：`vocabList` に単語を入れたとき、どの単語帳の単語かを `__vocabListBook` に残す。
- vocab_ui.js `renderVocabList`：単語帳を開いている途中で、`vocabList` が今の単語帳のものでなければ、「単語を読み込んでいます…」だけを出す。

Tests:
- `tests/book-switch-no-stale.smoke.cjs`（新規）：B の読み込み中に一覧を描き直しても A の単語は出ず、読み込み中の表示になる。読み込みが終わると B の単語が出る。直す前は落ちることを確認。

## 10.324.00.00 — カバンの称号タブを使いやすく

What the owner said:
- カバンの称号まわりが使いづらい（前と後ろの言葉が2列のマスに混ざって並び、数百あると探せない）。

Change:
- bag.js `titles`：称号タブの上に「前の言葉 n」「後ろの言葉 n」の切り替え、「言葉で探す」と並べ方（レア度順・レベル順・あいうえお順）。言葉は1列の細い行（レア度・言葉・Lv・進みの線）。つけている言葉はいちばん上に「つけている」の印つきで出る。選んだ側・並べ方・探す言葉は、カバンを開いている間そのまま。
- gacha-screen.css：上の部品と行の見た目。
- usage-guide-content.js：称号タブの使い方。

Tests:
- `tests/bag.smoke.cjs`：前の言葉だけが出る（前 2・後ろ 1）、探すと絞られ、ないと「見つかりません。」、レベル順で育った言葉が先、つけた言葉が先頭で「つけている」、後ろの言葉に切り替えてつける、選んだ側が残る。

## 10.325.00.00 — 暗記シートの一覧に取り組んだ回数

What the owner asked:
- 暗記シートに何回取り組んだかを、一覧でぱっと見て分かるようにしたい。

Change:
- study-sheet.js：シートごとのテストの記録（`aiglish_sheet_tests_<id>`）に `done`（最後までしたテストの回数。30件で切れる履歴とは別に数える。前からの記録は履歴の数から始める）、`practice`（シートを開いて○△✕をつけた回数。1回開くごとに1回）、`last`（前回の時刻）を足した。テストの採点で付く○✕は練習に数えない（テストは終わったときに1回）。
- 一覧の各シートの右に「N 回」と「前回 M/D」を大きく出す（0回は薄く）。
- usage-guide-content.js：回数の数え方を書いた。

Tests:
- `tests/study-sheet-tries.smoke.cjs`（新規）：前の記録2件で「2 回 前回 12/12」、開いて○と△をつけると1回増える、もう一度開いてつけるとまた1回、つけずに開いただけでは増えない。
- `tests/study-sheet-tests.smoke.cjs`：テストを最後までしたら `done` 1・`practice` 0。

## 10.326.00.00 — ログインの読み込みが88〜89%で止まる

What the owner saw:
- ログインしている端末でアプリを開くと、ほぼ毎回、読み込みが88〜89%（「ログインしています…」）で止まり、読み込み直さないと進まなかった。

Cause:
- 認証画面は、起動前の処理（`onBeforeAppLoad`）が全部終わってから閉じる（app.js `loadLocalState`）。その中で2つのクラウドの読み込みを、時間の上限なしに待っていた。
  - save-system.js `autoLoadOnce` の `LibraryState.loadCloud`（消した単語帳の記録 `users/<id>/libraryDeletions`）
  - app.js の管理者リセットの確認 `rrFetchCloudGen`（`shared/app_settings`）
- スマホでは Firestore の読み込みが返ってこないことがあり、そのとき起動がずっと止まった（アカウント確認 `canStart` には4秒の上限があった）。

Fix:
- 消した単語帳の記録は最大5秒、リセットの確認は最大4秒で先に進む。読めなかった分は次の起動で読み直す（あとから返ってきた記録はそのまま合わせる）。

Tests:
- `tests/startup-slow-reads.smoke.cjs`（新規）：ログイン済みで、この2つの読み込みが返らなくても、認証画面が閉じてアプリが開く（約9秒）。前のコードでは開かないことを確認。

## 10.327.00.00 — UIの見直し（言葉・見た目・重複）

What the owner asked:
- 全体のUIを見直して、使いにくいところとAIっぽいところを消す。

Change:
- 言葉：「接続後に再試行してください」「取得できませんでした」「利用上限に達しています」などの作る側の言い方を、「つながってから、もう一度試してください」「読み込めませんでした」「今はクラウドが混み合っています」などに変えた（19ファイル）。バッジとカジノの長いかっこ書きを短くした。
- ステータス：見出しの英語「POINTS」を「ポイント」、「▲ +○ 7d」を「7日で +○」に。勉強時間の欄の絵文字つきタイル（今日・今週・合計・連続）は、上のカードと同じ数字の繰り返しだったので消し、見出しの右に「今週 ○分」だけを出す。
- 使い方ガイド：光る文字・グラデーション・浮かぶ粒・見出しのアイコンをやめ、落ち着いた見た目に。「機能別ガイド」を「機能ごとの使い方」、「知っておくと得する Tips」を「ちょっとしたコツ」に。
- 設定：オン・オフの四角いチェックをスイッチに。ファイルを選ぶボタンをアプリの見た目に。
- 閉じるボタン：バッジの✕を右端に、ショップの✕をほかの画面と同じ丸いボタンに。
- 小さすぎた説明文（9〜10px）を11.5pxに（ランキング・バトル・共有メモなどの説明）。
- usage-guide-content.js：ステータスの勉強時間の説明を直した。

Not changed:
- カジノの「JACKPOT」などのゲームの言葉（ゲームの雰囲気として残した）、曲名（曲の名前そのもの）。
- 勉強時間タブの「週のグラフが下のメニューに隠れる」は、画面全体を撮ったときの写り方で、実際の画面では隠れていなかった。

Tests:
- `tests/status-board.smoke.cjs`：タイルがなく「今週 ○」が出る。`tests/ranking-loading.smoke.cjs`・`tests/firestore-read-guard.test.cjs`・`tests/firestore-read-budget.smoke.cjs`・`tests/file-backups.smoke.cjs`：新しい言い方に合わせた。
- `tests/reader-questions.smoke.cjs` は main でも落ちる（この変更とは別）。

## 10.328.00.00 — 単語帳の画面を詰める（無駄をなくす）

What the owner asked:
- もっと使いやすく、無駄をなくして、UIを洗練させてほしい。

Change:
- index.html / style.css：開いた単語帳の上の「番号範囲」の箱（漏斗のアイコン・「番号範囲:」の文字つき）と検索を1行に（検索が広く、右に小さく「1 〜 120」）。暗記モード・○△✕のボタン・ページ送りを少し低く。1件目の単語が 78px 上に来る（390px 幅で 348 → 270px）。
- vocab_ui.js：単語カードの「付箋・編集のボタンと全単語帳で探す」の行を「メモ」の行にまとめた（履歴の印は右端、長いときは下に折り返す）。カード1枚が約 40px 短い。リンクがないカードでは、空の行を入れない。

Tests:
- `tests/word-links.smoke.cjs`：全単語帳で探すがメモの行にある。（このテストは main でもときどき落ちる：前の手順の詳細シートが開いたまま次のボタンを押すことがある）
- `tests/reader-questions.smoke.cjs`：別に頼む解説のリクエストを待ってから確かめる（タイミングで通ったり落ちたりしていた）。

## 10.329.00.00 — 空の画面・ゲストの画面の無駄を減らす

Change:
- ランキング（ゲスト）：表彰台の読み込みエラー（ゲストは読みに行かない）と、ページのいちばん下の「ログインすると表彰台に参加できます」をやめ、表彰台の中に「ログインすると、ランキングに参加できます。」だけを出す（study-time.js・ranking.js）。ログインしている人の空の表彰台は「今日5分以上勉強した人が、ここに出ます。」。
- ユーザー（ゲスト）：使えない名前の検索と更新ボタンを出さない（people.js）。
- 勉強時間：「いま勉強中の人はいません。」だけに（言わなくても分かる後半を削った）。
- カジノ：「ミニゲーム」の見出しの「横にスワイプ」を消した（カードが右にはみ出していて分かる）。

Tests:
- 全体のテストで確認。

## 10.330.00.00 — 正答率で絞る・単語カードの設定を引き継ぐ

What the owner asked:
- 単語帳の絞り込みが、いまの○△✕（最新）しか見ていない。これまでの正答率で「何%以上」のように絞りたい。
- 単語カードを同じ設定でもう一度やるとき、毎回設定し直すのが面倒。

Change:
- vocab_ui.js / index.html / style.css：一覧の絞り込みの列に「正答率」（90%以上・70%以上・50%以上・50%未満・30%未満）。正答率は、その単語の意味ごとに残っている○△✕の記録（各20件まで）のうち○の割合（△と✕は正解にしない）。一度も付けていない単語は、絞っている間は出ない。絞っている間はカードに「正答率 ○%」。○△✕ー・メモ・付箋と組み合わせられる。
- game_core.js：単語カードを始めたときの設定（表裏の向き・出す理解度・単元・番号の範囲）を、アカウントと単語帳ごとに `aiglish_flash_setup_<id>_<本>` に残し、その単語帳の設定を次に開いたときに戻す（範囲は単語帳の番号の中にあるときだけ）。
- usage-guide-content.js：どちらも書いた。

Tests:
- `tests/term-sibling-status.smoke.cjs`：前回の設定が残るので、○は付いているときだけ外す。
- `tests/vocab-rate-and-flash-setup.smoke.cjs`（新規）：75%・33%・50%・記録なしの単語で 70%以上 / 50%以上 / 50%未満 / 解除、カードの正答率の表示。単語カードの向き・○を外す・範囲 2〜4 で始めて、開き直すと同じ。戻さないと落ちることを確認。

## 10.331.00.00 — 開き直すと単語帳の中身が別の単語帳になる（再発）

What the owner saw:
- 単語帳の中身が別の単語帳の中身に変わる現象が、また起きた。

Cause:
- 10.314 の「端末優先」の起動で、開いている単語帳（`currentTextbook`）は端末の値（本B）にしたが、単語のリスト（`vocabList`）は最後の全体セーブの値（そのとき開いていた本A）のままだった（`applySavedMemory` の `memory.vocabList`、`restorePendingSaveMemory` の `vocabMaster`）。全体セーブのあとに別の単語帳を開いていると、起動し直したとき本Bの見出しで本Aの単語が出た。さらに、本Aの理解度が本Bの単語に当てられ（○✕が消えて見える）、この状態で保存が動くと本Aの単語を本Bとして書くおそれがあった。
- 10.314 の前は、開いている単語帳も全体セーブの値だったので、食い違わなかった。

Fix:
- save-system.js：端末で開いている単語帳が全体セーブのときと違えば、セーブの単語リストを戻さない（`liveMemory`）。`restorePendingSaveMemory` は、セーブの単語帳が開いている単語帳のときだけ、その単語と理解度をメモリに入れる（違う単語帳の分は、その単語帳の保存場所にだけ書く）。
- 単語リストそのものに「どの単語帳の単語か」の印（数えない・保存しない属性 `__vocabBook`、app.js `markVocabListBook`）を、読み込み・復元で入れ替えるときにつける（理解度を当て直すときも引き継ぐ）。印のないリスト（テストや古い道で直接入れたもの）はこれまで通り。違う単語帳の単語は、`__captureManualVocabDraft`・`saveVocabMasterToStorage`（自分の単語帳用の library.js の上書きも）で保存しない。一覧は、違う単語帳の単語を描かず「読み込んでいます…」か「読み込めませんでした。開き直してください」を出す。
- 出す前に Opus のレビュー：自分の単語帳の保存が別の道を通っていて守られていない点と、理解度の当て違いを指摘され、直した。

Tests:
- planner と daifugo は main でも落ちる（この変更とは別。planner は日付によるもの）。
- `tests/restart-other-book.smoke.cjs`（新規）：本Aを開いた状態の全体セーブ → 本Bを開いて○を付ける → 起動し直すと、本Bは本Bの単語で、○も残る。本Bの保存は書き換わらない。本Bに単語を足すと本Bとして保存される。メモリが本Aのときの保存は本Bに書かれない。前のコードでは本Bに本Aの単語が出ることを確認。

## 10.332.00.00 — 配信の単語帳に入ってしまった別の単語帳の中身を戻す

What the owner saw:
- 何もしていないのに、システム英単語にシステム英熟語の単語が入っていた（グラフ・○✕はシステム英単語のもの）。

Cause:
- 10.314〜10.330 の起動の食い違い（10.331 で直した）で、別の単語帳の単語が、この端末のシステム英単語の保存（単語帳の写し・下書き）に書かれた。10.331 はこれ以上書かれるのを止めたが、すでに書かれた分は残っていた。○✕・メモ・付箋は別の場所（理解度の記録）にあるので無事。

Fix:
- app.js / library.js `repairSharedBook`：配信の単語帳を開いたとき、○✕の記録（どの単語に付けたかの印つき）が10件以上あるのに3割も今の単語に合わなければ、別の単語帳の中身とみなす（ふだんは通信しない）。そのときだけ、表示したあとに配信元（`shared/vocab_<本>`、最大4秒）を読み、見出し語が半分も重ならなければ端末の写し・下書きを配信元の単語に戻して開き直す。下書きは次の保存でクラウドにも送る。管理者は自動では行わない。合っていたときは1日読み直さない。
- 単語帳の「…」に「配信元の内容に戻す」（いつでも・管理者も）。
- usage-guide-content.js：書いた。
- 出す前に Opus のレビュー：管理者の未配信の編集・写しのない単語帳・記録のキーにアカウントがない・二重読みを指摘され、直した。最初の版は開くたびに通信を待っていたので（テストで分かった）、○✕が合わないときだけ裏で読む形に変えた。

Tests:
- `tests/shared-book-editing.smoke.cjs`：「…」のボタンに「配信元の内容に戻す」。
- `tests/shared-book-repair.smoke.cjs`（新規）：システム英単語の写しが熟語の単語・○✕は英単語 → 開くとすぐ表示され、裏で元の単語に戻り○も合う、合っている単語帳は何も読まない、「…」の「配信元の内容に戻す」で戻る、管理者は自動では戻さない、自分の単語帳は触らない。前のコードでは熟語のままなのを確認。

## 10.333.00.00 — ノートの単語帳の単語から暗記シート

What the owner asked:
- ノートから、単語帳にある単語を自動で抜き出して暗記シートにしたい。ジャンプしたり問題にしたりできるように。抜き出す単語帳は選べるように。

Change:
- study-notes.js `markBookWords`：ノートの文から単語帳の見出し語を探して「」で隠す。熟語（空白を含む）と日本語の見出し語は文字どおり・長いものから、英単語は変化形も（-s/-es/-ies/-ed/-ied/-ing、子音を重ねる形）。長い単語の一部（Display の play など）は隠さない。もう「」の中の語・太字の語はそのまま。
- study-notes-ui.js：ノートのメニューに「単語帳の単語で暗記シートにする」→ 単語帳を選んで「作る」。見つからなければそう言ってシートは作らない。シート名は「ノート名（単語帳名）」。
- study-sheet.js：シートに元の単語帳（`book`）を残し、単語の照合はその単語帳を先に見る（同じ単語がほかの単語帳にあっても、選んだ単語帳の単語として「単語帳で開く」・評価・テストになる）。
- usage-guide-content.js：書いた。

Tests:
- `tests/study-notes.smoke.cjs`：「暗記シートにする」を名前どおりに押す（似た名前のボタンが増えたため）。planner は main でも落ちる（日付による）。
- `tests/note-book-sheet.smoke.cjs`（新規）：変化形・熟語・長い単語の一部・すでに「」の語・日本語は長いもの優先。ノートから「英単語」を選ぶと played・studied・take off が隠れたシートができ、book が残る。played を押すと「英単語」（同じ単語のある「別の本」ではない）で「単語帳で開く」とテスト開始がある。単語が見つからない単語帳ではシートを作らない。

## 10.334.00.00 — ノートのメニューのボタンが細長い

What the owner saw:
- ノートの「…」メニューで、5つのボタンが横一列に詰め込まれ、縦に細長い柱のようになっていた（10.333 でボタンが1つ増えた）。

Fix:
- study-notes-ui.js / style.css：1行に1つの縦並び（`library-editor-actions-stack note-menu`）。左寄せで、2つの暗記シートのボタンには短い説明を下に小さく（太字・マーカーの語を隠す／選んだ単語帳にある単語を隠す）。下の長い説明文は消した。ボタンの名前（読み上げ）は今まで通り。
- study-sheet.js：暗記シートのフォルダのメニューも同じ並びに。

Tests:
- study-notes・note-book-sheet・study-sheet-folders と全体のテストで確認。

## 10.335.00.00 — ノートの表を、表のまま暗記シートに

What the owner asked:
- ノートの表を暗記シートにすると、1行ずつ「｜」でつながった文になり、表の形がなくなっていた。表のままくり抜く（マスを隠す）形にして、行で隠すかどうかを選べるようにしてほしい。

Cause:
- toSheetText が表の行を「a｜b｜c」の1行にするだけで、シート側にはそれを表に戻す表示がなかった。隠す語も太字・マーカーだけだった。空のマスは詰めていたので、列がずれることもあった。

Fix:
- study-notes.js：表の行を取り出す tableRows（空の行と列は除き、途中の空マスは場所を残す）と、列名を返す tableColumns を追加。toSheetText(html, { hide }) で、選んだ列（cols）か、各行の1列目以外（rows）を「」で隠せる。見出しの行（th）は隠さない。
- study-notes-ui.js：表のあるノートで「暗記シートにする」を押すと、隠し方を選ぶ画面が出る（列を選んで隠す＝1列目以外に最初からチェック／行ごとに隠す／太字・マーカーの語だけ）。全部の列は隠せない。
- study-sheet.js：「｜」のある行が2行以上続くところを表（.sheet-table）として表示し、マスの中で隠す。隠した語の番号（open）は今までと同じ数え方。行ごとモード（sheet.reveal = "row"）では、1マスを押すとその行の隠れたマスがまとめて開き、もう一度押すとまとめて閉じる。表のあるシートには「行ごとにめくる」の切り替えボタン。テストでは、表の行を見出し付き（単語：apple ／ 意味：（　））で出し、選択肢は同じ列の語を先に選ぶ。
- style.css / study-sheet.css：表と、隠し方の画面の見た目。

Tests:
- 新しく tests/note-table-sheet.smoke.cjs（列を選ぶ・全部の列は断られる・行ごと・切り替え・テストの見出しと選択肢）。
- study-notes.smoke.cjs は、隠し方の画面で「太字・マーカーの語だけ隠す」を選ぶように更新。

## 10.336.00.00 — 表の暗記シートがスマホで縦に細長くなる

What the owner saw:
- 5列の表（組・事件・年・主役・見分け方）の暗記シートが、スマホでは列が細く押しつぶされ、「645」が1文字ずつ縦に並び、隠したマスが縦長の空の箱になっていた。

Cause:
- 10.335 の表のマスに `overflow-wrap: anywhere` を付けていたため、どの列も1文字の幅まで縮められ、表が画面幅に無理やり収められていた。

Fix:
- study-sheet.css：表は中身の幅（`width: max-content; min-width: 100%`）にして、はみ出す分は横にスクロール。1列目は横にスクロールしても左に残す（sticky）。
- study-sheet.js：8文字以内のマス（年・名前・見出し）は折り返さない（sheet-cell-short）、長いマスは 9〜15em の幅で折り返す（sheet-cell-long）。

Tests:
- note-table-sheet.smoke.cjs に、スマホ幅で各行が1行の高さに収まることを追加。

## 10.337.00.00 — 表の暗記シートで、マスを開くと横スクロールが戻る

What the owner saw:
- 10.336 で表が横にスクロールするようになったが、右のほうのマスをタップして開くと、表が左端に戻ってしまう。

Cause:
- マスをタップするたびにシート全体を描き直していて（renderStudySheets → renderDetail）、新しく作った表は横スクロールの位置が0から始まっていた。

Fix:
- study-sheet.js renderDetail：描き直す前に、同じシートの表ごとの横スクロール位置を覚えておき、描き直した表に戻す。別のシートを開いたときは戻さない。

Tests:
- note-table-sheet.smoke.cjs：狭い画面で表を横にスクロールしてからマスを開き、位置がそのままか確認（修正前のコードでは失敗することも確認）。Playwright の click は隠れたマスを見える所までスクロールしてしまうので、指で押すのと同じ要素の click で確認。

## 10.338.00.00 — 表の暗記シートで、固定する列を選べる

What the owner asked:
- 横にスクロールしたとき、いまは左の1列目だけが固定されている。固定する列を選べるようにしてほしい。

Fix:
- study-sheet.js：表のあるシートの表の上に「固定する列」（なし／各列の見出し。見出しが無い表は「1列目」「2列目」…）。選んだ列は sheet.pin に保存（-1 = なし、未設定 = 1列目で今まで通り）。その列のマスに sheet-pin を付ける。
- study-sheet.css：固定は 1列目決め打ちから .sheet-pin に変更（position: sticky; left: 0）。2列目以降を選ぶと、スクロールしたときにその列が左端に止まり、手前の列の上に重なる。

Tests:
- note-table-sheet.smoke.cjs：選択肢（なし・単語・意味・例文）、最初は1列目、「意味」を選ぶと2列目だけ sticky になり保存されること、「なし」で固定が外れること。

## 10.339.00.00 — ノートの表で計算（エクセルのような式）

What the owner asked:
- ノートの表にエクセルのような機能がほしい。分かりやすい独自の式や命令で合計・平均などができ、書くときにガイドが出て、簡単に使えるように。「こんなのも？」と思うような多機能さもほしい。

Fix:
- note-calc.js（新規）：式の計算をする部分。ページや保存には触らない。
  - 「=」（全角「＝」も）のあとに命令・場所・マス（B2）・数・括弧・引用符が続くマスを式とする。「＝ big」のように＝で始まるだけの文字は式にしない。
  - 命令は日本語（合計・平均・最大・最小・個数・数える・割合・四捨五入・切り捨て・切り上げ・絶対値・平方根・もし・中央値・順位・偏差値・標準偏差・正答率・達成・棒・星・つなぐ・文字数・選ぶ・ランダム・今日・あと何日・日数）。エクセル名（SUM・AVERAGE・IF…）とひらがな（ごうけい）でも書ける。
  - 場所は 上・下・左・右・列・行・[見出し]・B2・B2:B9。命令だけ（=合計）は上の数を使う。[見出し] を計算に使うと、同じ行のマスになる。
  - 単位（点・円・%・分…）と時間（1:30）は答えにも付く。比べる式は ○✕ で出る。
  - 合計の行の下で =平均(上) を使っても、合計の行は数えない。どれが合計の式かは、式の中身（場所や命令）から判断する。「切り上げ」の「上」のような名前の中の字では判断しない。
  - 横の合計（=合計(左)）は、縦の合計には数える。
  - まちがった式は「0 では割れません」「「ほげ」という命令はありません」などの言葉で返す。深すぎる式やぐるぐる回る式でも表全体は壊れない。
  - ランダム（選ぶ・ランダム）は日ごとに変わり、同じ日はノートと暗記シートで同じ。
- study-notes-ui.js：
  - ツールバーに「計算」。式のマスは答えを表示し、カーソルのあるマスは式に戻る。
  - 「=」で始まるマスか「計算」を押したマスでは、ツールバーの下にガイドが出る。
    - このマスの場所（B4）・答え・列の名前（A=科目 B=点数…）。
    - 命令の名前を書きかけると候補を出す。括弧の中では命令の説明と、上・左・列・[見出し]・「)」のボタンを出す。
    - よく使う命令のボタン、「使い方とぜんぶの命令」、ランダムの「引き直す」、「式を消す」。
  - 一覧の画面では、命令を押すとマスに入る。「見本の表を入れる」で、成績の表（棒グラフ・目標まであと何点・達成の数・偏差値）が入る。
  - マスへの書き込みは insertText 経由にした（元に戻すが効く。入力中の文字が二重にならない）。答えの属性は変わったときだけ書き換える。
  - 保存の長さは、保存される形（clean 後）で測る。
- study-notes.js：
  - clean() は TD の class・data-* を残さないので、保存されるのは式の文字だけ。
  - 暗記シートにするときは、式のマスを答えに置き換える。まちがった式のマスは元の文字のまま。
- study-notes.css：
  - 答えの表示。短い答えは1行。
  - 広い表はノートの中で横スクロールし、ページは横に動かない。
  - ガイドと一覧の見た目。

Not done:
- 結合したマス（colspan）のある表では、列の位置がずれることがある（ノートの表ではまれ）。

Review:
- 大きな変更なので、出荷前にレビューを受けた。指摘を受けて次の4点を直した：
  - 「＝」で始まる文字のマスの扱い
  - 合計の式の判断を、式の中身からにする
  - 深い式で表全体が壊れないようにする
  - 書き込みの方法・属性の書き換え・保存の長さ・ランダムの日付・空の答え・存在しない日付

Tests:
- tests/note-calc.test.cjs（新規、12件）：
  - 列の合計・平均と単位、見出しでの行の計算
  - 横と縦の合計、A1 とその範囲、もしと比べる式と数える
  - 成績（順位・偏差値・正答率など）、時間と日付と文字、ランダム
  - まちがいの言葉、ガイドの例がすべて動くこと、レビューで直した点
- tests/note-calc.smoke.cjs（新規）：
  - 計算ボタン→ガイド→合計、ひらがなの候補→括弧の中の説明→上と「)」、まちがいの言葉
  - 保存されるのは式だけで、読み込み直すと答えが戻ること、＝で始まる文字はそのまま
  - 暗記シートに答えが入ること、見本の表、ページが横に動かないこと

## 10.340.00.00 — 単語カードで単元を選ぶと「該当する単語がありません」

What the player saw (ケイト):
- こもりんりの倫理（海外の思想ver）で、単語カードの単元「青年期（#659–675）」だけを選ぶと「指定した番号と理解度に該当する単語がありません。」と出た。
- 「情報倫理（#644–658・15語）」を選ぶと、7語しか出なかった。理解度は全部表示にしていた。

Cause:
- 10.330 の「前回の設定を引き継ぐ」が、出題範囲の番号（1〜650）も覚えていた。単語帳が650語だったときの設定が、675語に増えたあとも戻っていた。
- 単元と番号の範囲は両方に当てはまる単語だけを出すので、#651 より後ろが切られた。
  - 情報倫理は #644–650 の7語だけになった。
  - 青年期は0語になった。

Fix (game_core.js):
- 単元にチェックを入れると、出題範囲の番号をその単元に合わせる（複数ならまとめた範囲）。全部外すと単語帳全体に戻る。
- 設定を保存するとき、範囲が単語帳全体だったか（full）も保存する。全体だったときは、次は今の単語帳全体にする（あとから増えた単語も入る）。
- 手で決めた範囲は、今まで通り単語帳の中に収まるときだけ戻す。
- 10.340 より前の保存（full が無い）は、範囲を戻さない（全体だったか分からないため）。向き・理解度・単元は戻す。
- 単元が戻ったときは、範囲もその単元に合わせる。

Tests:
- 新しく tests/flash-unit-range.smoke.cjs。
  - 古い保存の範囲を戻さないこと。
  - 単元のチェックで範囲が変わること。
  - ケイトと同じ状況（範囲が短いまま、その外の単元を選ぶ）で、単元の単語が全部出て、警告が出ないこと。
  - 単元と範囲が戻ること。
  - 全体の保存が、単語帳が増えたあとも全体になること。
  - 手で決めた範囲が戻ること。
  - 修正前のコードではこのテストが失敗することも確認した。
- vocab-rate-and-flash-setup.smoke.cjs もそのまま通る。

## 10.341.00.00 — 単語バトルで暗記シートを出題

What the owner asked:
- 単語バトルで暗記シートの問題を出せるようにしてほしい。選択肢が分かりやすすぎないように。

Fix:
- study-sheet.js：StudySheetsApi.battleQuestions(id) を追加。
  - シートの隠した語を、その行の（　　）を埋める問題にする（シートのテストと同じ文の切り方）。表の行は見出し付き。
  - 種類（group）を付ける。表なら同じ列、そうでなければ人物・出来事・法令…（kindOf）、どれでもなければ英語・数・日本語。
  - その語の⚪︎△✕を状態として返す（「理解度を選ぶ」「苦手」でも使える）。
- StudySheetsApi.battleMark：バトルの答えを自分のシートに記録する。単語帳と同じく、⚪︎の語を間違えたら✕、「わからない」は✕。それ以外は変えない。
- word-duel-model.js：
  - 問題に任意の group を持たせた。間違いの選択肢は「同じ kind かつ同じ group」から先に選ぶ。
  - 単語帳とシートを混ぜても、単語帳の問題は単語帳の答えから、シートの問題はシートの答えから先に選ぶ。
  - group のない問題の集まりでは、選び方は前と同じ。
  - group のある部屋は version 12。validRoom は 12 を受け付け、group は1〜40文字の文字列だけを許す。前のアプリは version 12 の部屋を受け付けず、「アプリを更新して」と出る。
- duel-lobby.js：
  - 教材の一覧の下に「暗記シート」の見出しとシートを並べた。シートを選んだときは、番号の範囲と単元を出さない。
  - 見出しに「シートの文は、部屋の全員に見えます」と書いた（問題の文は部屋のデータに入るため）。
  - シートの問題は ref.book = "sheet:<id>"。
- word-duel.js：シートの問題では、単語帳の理解度・用語の記録・ポイントを付けない（シート自身のテストもポイントなし）。代わりに battleMark で記録する。

Review:
- 出荷前にレビューを受けた。マルチプレイで選択肢が食い違う所、ref.book を単語帳と思い込む所、ポイントの不正、古いアプリでの扱いは問題なしだった。
- 指摘を受けて、次の2つを直した。
  - 単語帳とシートを混ぜたときに、選択肢が別の出どころの答えから出てしまう所。
  - シートの文が部屋の全員に見えるという注意書き。

Tests:
- 新しく tests/sheet-battle.test.cjs：
  - 同じ種類の選択肢。
  - 混ぜたときに出どころごとの選択肢になる。
  - version 12 と、group の長さの検査。
- 新しく tests/sheet-battle.smoke.cjs：
  - シートが一覧に出て、範囲を隠す。
  - 問題の数と種類が合う。
  - version 12 の部屋が、前の版では通らない。
  - 一人で遊んで、選択肢が全部同じ種類。
  - ⚪︎の語を間違えると✕、正解は変えない。エラーが出ない。
- term-battle と word-duel のテストもそのまま通る。

## 10.342.00.00 — 単語バトルの画面を洗練（設定・選択）／暗記シートを見つけやすく

What the owner asked:
- 単語バトルの UI を洗練してほしい（設定の画面や選択の画面）。単語バトルで暗記シート型の問題も出せるように。
- 暗記シートの出題は 10.341 で入っていたが、教材の一覧の下にあって気づきにくかった。

Fix:
- duel-lobby.js / word-duel.js / style.css：
  - ユーザータブのカード：説明を最後まで書き、「単語帳・暗記シート・イベント」の印と「遊ぶ ›」のボタンを付けて、押せると分かるようにした。
  - 遊び方の画面：題を「単語バトル」に。「部屋を作る」「部屋に入る」「一人で練習」を同じ形のカードで上から並べた（一人プレイは小さな文字のリンクだった。真ん中に寄って上が空いていた）。
  - 設定の画面：
    - 題を目的に合わせた（一人で練習／部屋を作る／グループで対戦）。同じ言葉が並んでいた「カジュアル」の題と札は、設定中は出さない。
    - 教材のタブに「単語帳｜暗記シート」の切り替えを付けた。それぞれ選んだ数を表示し、シートには隠した語の数を出す。シートがないときは作り方を案内する。
    - 選んだ行は色が付く。数は「選択中 N（10まで）」。
    - 開始のボタン（スタート／部屋を作る）を金色の目立つボタンにした。
    - 制限時間のホイールに枠を付けた。一人のときは「対戦人数」を出さない。
    - 暗記シートだけのバトルをもう一度やるときは、暗記シートのタブで開く。

Tests:
- sheet-battle.smoke.cjs：
  - シートは「暗記シート」タブにだけ出る。
  - 語の数と、選んだ数を出す。
- casual-lobby・word-duel：一人のボタン名を「スタート」に変えた。
- term-battle・layout-overflow・vocab-units-order・duel-never-stuck・duel-network・casino-duel：通る。

## 10.343.00.00 — 単語バトルの暗記シートをフォルダごと・何枚でも

What the owner asked:
- 暗記シートを問題にするとき、10個までしか選べない。フォルダから選べるようにしてほしい（1枚ずつ選ぶのが面倒）。

Cause:
- 10.341 では暗記シート1枚が単語帳1冊と同じ扱いで、部屋の教材（room.books）に1枚ずつ入っていた。部屋の教材は10個までなので、シートも10枚までだった。

Fix:
- study-sheet.js：
  - StudySheetsApi.battleSources() を追加。自分のフォルダ（未分類は最後）とフォローしているフォルダを返す。シートごとに id・題・隠した語の数を出す。
  - create() の id は、同じミリ秒に作られた他のシートと重ならないようにした（テストで同時に作ったときに重なっていた）。
- duel-lobby.js：
  - 暗記シートのタブをフォルダの行で表示する。
    - 行を押すと、中のシートをまとめて選ぶ／外す（☑・◩・☐）。
    - ▾で中のシートを1枚ずつ選べる。
    - 「すべて選ぶ」「選択を外す」も付けた。
  - 選んだシートは全部まとめて1つの教材「sheets」として部屋に入れる。問題の ref は num に「<シートid>|<番号>」を持つ。シートは何枚でも選べ、単語帳は今まで通り10冊まで。
  - 選んだシートは端末に覚える（aiglish_battle_sheets_<uid>）。次に開いたときも選ばれたまま。シートだけなら、単語帳を外して暗記シートのタブで開く。
  - 番号の範囲は「単語帳1冊だけ（シートなし）」のときだけ出す。
- word-duel.js：答えの記録は、ref.book が "sheets" なら num からシートを、"sheet:<id>"（10.341 の部屋）ならそこからシートを見つける。

Tests:
- sheet-battle.smoke.cjs：
  - フォルダの枚数と語数、フォルダでまとめて選ぶ、▾で1枚外すと一部選択になる。
  - 12枚のシートが1つの教材になり、12枚から出題される。
  - すべて外す、次に開いたときに選ばれたままで暗記シートのタブが開く。
  - ⚪︎→✕の記録。
- バトル関連（casual-lobby・word-duel・term-battle・layout-overflow・duel-never-stuck・casino-duel）と、シート関連（note-book-sheet・note-table-sheet）、sheet-battle.test などのユニットテストが通る。

## 10.344.00.00 — 単語バトルの暗記シートを、シートのテストと同じ出題形式に

What the owner asked:
- 暗記シートの単語バトルは、出題形式を暗記シートのテストと同じにしてほしい。選択肢は9個もいらない。

Fix:
- word-duel-model.js：
  - 問題に任意の choices（2〜6）を持たせた。choices のある問題は、その数だけの選択肢を出す。
    - 正解は必ず入れ、置き場所は問題ごとに決まった乱数で選ぶ。
    - 「選択肢の中にはない」は出さない。
    - 間違いの選択肢は、今まで通り同じ kind＋group から。
  - choices のない問題は、前と全く同じ（9＋「選択肢の中にはない」）。
  - choices のある部屋は version 13。validRoom は 13 を受け付け、choices は2〜6の整数だけを許す。前のアプリは version 13 の部屋を受け付けない。
- duel-lobby.js：
  - 暗記シートのタブに「選択肢の数」（2〜6択）を付けた。はじめはシートのテストの設定（aiglish_sheet_quiz_count、ふつう4択）。
  - 選んだシートの問題に choices を付ける。
- word-duel.js / style.css：選択肢が少ない問題は、シートのテストのような縦の一覧で出す（is-few）。「わからない」は残す。
- 選択肢の数を変えると、シートのテストの設定にも残る（次も同じ数）。

Review:
- 出荷前にレビューを受けた。
  - 全員の選択肢が同じになること、正解の判定、イベント、一人プレイ、再戦、古いアプリは問題なしだった。
  - 指摘で見つかった不具合を直した。少ない選択肢の問題で「わからない」を押すと、押したボタンを「10番目のボタン」で探していたので見つからなかった。そのため、後の処理（シートに✕を付ける等）が途中で止まっていた。今は「わからない」のボタンを直接探す。

Tests:
- sheet-battle.test.cjs：
  - 2・4・6択のとき、選択肢の数・正解が必ず入ること・全部の位置に正解が来ること。
  - 正誤の判定、同じ種類の選択肢、version 13。
  - choices が範囲の外の部屋は通らないこと、choices のない問題は10個のままのこと。
- sheet-battle.smoke.cjs：
  - プールに4択と version 13。
  - 遊ぶと4つの選択肢に必ず正解があり、縦の一覧で出ること。
  - 4択で「わからない」を押すと、シートに✕が付くこと（直す前は失敗することも確認した）。
- casual-lobby・word-duel・term-battle・duel-never-stuck・casino-duel も通る。

## 10.345.00.00 — 単語バトルの暗記シートで、単語ごとの選択肢を使う

What the owner asked:
- 選択肢は、各単語ごとに設定してある選択肢にしてほしい。今のままだと簡単すぎる。

Cause:
- 10.344 までのバトルは、間違いの選択肢をバトルに出る他の答え（同じ種類）から選んでいた。
- シートのテストは別の選び方をしていた。単語ごとの【選択肢】（AI が作る紛らわしい語）を先に使い、足りない分はシートと単語帳の、似ている語から選ぶ（buildOptions）。バトルはこれを使っていなかった。

Fix:
- study-sheet.js：
  - battleAlts(id, word, count, index) を追加。シートのテストと同じ buildOptions で、その語の間違いの選択肢（alts）を作る。シートの単語帳を先に見る。
  - battleIndex() を追加。単語帳の索引を読む。3秒たっても読めなければ、索引なしで作る。
- duel-lobby.js：
  - 出題に使う問題（最大120問）を選び終えてから、その問題にだけ alts を作って部屋に入れる。全員が同じ選択肢を見る。
  - 索引はバトルごとに1回だけ読む。
- word-duel.js：出題データが大きすぎるときの言葉を「選ぶ単語帳や暗記シートを減らしてください」にした（シートでも合う言葉に）。
- word-duel-model.js：
  - 選択肢の少ない問題に alts（1〜5個）があれば、それを先に使う。足りない分は今まで通り、同じ種類の答えから選ぶ。
  - 自分の答えと同じものや重なりは除く。選択肢の多い問題には alts を付けない。
  - alts のある部屋は version 14。validRoom は alts（1〜240文字、答えと違う、5個まで）を確かめる。前のアプリは受け付けない。

Review:
- 出荷前にレビューを受けた。全員の選択肢が同じになること、正解が2つ出ないこと、選択肢が足りなくならないことは問題なしだった。
- 指摘を受けて、部屋を作るときの重さを直した。
  - 前は、選んだシートの全部の語に、毎回索引を読み直して alts を作っていた。シートが多いと重く、索引の読み込みが止まると待ち続けた。
  - 今は、使う問題にだけ作り、索引は1回だけ読み、3秒で打ち切る。

Tests:
- sheet-battle.test.cjs：
  - alts が先に使われ、【選択肢】の問題はその選択肢だけになる。
  - version 14、長すぎる alts は通らない、9択の問題には alts を付けない。
- sheet-battle.smoke.cjs：
  - 【選択肢】のあるシートで、源頼朝の問題が 源義家・源義朝・源実朝 との4択になる。
  - 全部の問題に3つの alts が付く。
- 気づいたこと（シートのテストと同じ動き）：「源義経」のように「経」で終わる語は、作品名の種類と見なされて人物の選択肢から外れる。前からの種類分けの規則による。

## 10.346.00.00 — 新年イベント（新年の飾り・書き初め）

What the owner asked:
- 新年イベントをやってほしい。案（新年の飾り・おみくじ・書き初め・限定バッジ・お年玉ポイント）のうち、①新年の飾りと③書き初めを選んだ。

Fix:
- new-year.js（新規）：
  - 日本時間の 2027年1月1日〜7日に、ステータスのいちばん上に「🎍 あけましておめでとう」の帯を出す。×でその日は閉じられる（aiglish_newyear_banner_hidden_<日付>）。
  - 「書き初めを書く／直す」で、今年の目標を1行（30文字まで、改行や制御文字は空白に）書ける。
    - プロフィールに kakizome = { text, year: 2027, at } として保存し、すぐ送る（タンゴンの設定と同じ流れ）。
    - 「消す」でプロフィールから外す。
  - goalOf(profile) は、今年のものを1月の間だけ返す。2月になれば何も出ず、データを消す必要もない。
- profile-card.js / status-board.js / people.js：自分のカードと、ほかの人のカード（プロフィールの JSON から読む）の名前の下に、書き初めを1〜2行で出す（カードの高さは変えない）。
- status-board.css / profile-card.css：紅白と金の帯、和紙のような書き初めの札。

Tests:
- 新しく tests/new-year.test.cjs：
  - 日付の境目（日本時間の12/31→1/1、1/7→1/8、1/31→2/1、来年は出ない）。
  - プロフィールからの読み取り（JSON・去年の分・壊れたデータ・30文字・制御文字）。
- 新しく tests/new-year.smoke.cjs：
  - 1/1 に帯が出る。空では書けない。書くとカードと帯に出てプロフィールに保存される。消すと外れる。×でその日は出ない。
  - 12/31・1/8・2/1 には、それぞれ出るもの・出ないものが正しい。

## 10.347.00.00 — ログインボーナスが invalid-argument で回せない（カジノをたくさん遊んだ人）

What the player saw (ケイト):
- 1/2 にログインボーナスのルーレットを回すと、「うまくいきませんでした。もう一度お試しください。（invalid-argument）」と出て受け取れない。

Cause:
- カジノの結果を精算するとき（poker.js settle）、二重精算を防ぐ印（財布 learningPoints/main の poker マップ）を「新しい199個＋今回の1個」にして書いていた。
- しかし書き方が merge だった。merge はマップを1つずつ足し合わせるので、消すつもりの古い印がサーバーから消えなかった。そのため、カジノを1回遊ぶごとに印が1つずつ増え続けた。
- ポイントの同期（study-points.js、文書全体を書き直す）も、その poker マップをそのまま書き戻していた。
- カジノをたくさん遊んだ人の財布の文書が Firestore の上限（1文書 1MiB か、索引の数）に届き、何かを足す書き込みが全部 invalid-argument で断られるようになった。ログインボーナスもガチャも貸し借りも同じ。

Fix:
- poker.js：
  - trimSettled：新しい1000個だけ残す（約100KB。遅れて送り直された結果も見分けられる）。端末に残す精算済みの一覧も1000個にした。
  - settle：まず poker マップを mergeFields ["poker"] で丸ごと置き換え、次にほかの値を今まで通り merge で書く。
  - walletWrite：ログインボーナス（notices.js）・貸し借り（point-loans.js）・ガチャ（gacha-screen.js）用。poker が1000個を超えていたら、まず丸ごと置き換えて縮めてから、いつもの merge で書く。上限に届いた文書も、縮めるほうを先に書くので通る。
- study-points.js：文書全体を書き直すときも、poker は新しい1000個だけにする。

Review:
- 出荷前にレビューを受けた。
  - mergeFields が丸ごと置き換えになること、取引の中で使えること、縮める書き込みは通ることを確かめた。
  - 指摘を受けて、次の3つを直した。
    - 二重精算をより確実に防ぐため、残す数を200から1000に増やした。
    - カジノの合計（casinoStats）や日々の記録（daily）は、今まで通り merge のまま（古いアプリでも消えない）。
    - テストの偽の Firestore が、mergeFields を「文書ごと上書き」と扱っていたのを直した。

Tests:
- 新しく tests/wallet-trim.smoke.cjs：
  - 1000個に絞ること、新しいものが残ること。
  - 印が少ないときは今まで通り1回の merge、増えたときは「縮める→merge」の2回。
  - 精算の書き込みは1000個（今回の分を含む）で、ほかの値は merge で書くこと。
- notices.smoke.cjs：印が1500個ある財布でもボーナスが受け取れて、1000個に縮むこと。
- カジノ・ガチャ・貸し借り・ポーカーなどのテストの偽の Firestore を、mergeFields に対応させた。

## 10.348.00.00 — 財布への残りの書き込みも、増えた印を縮めてから

What Codex pointed out (PR #708):
- 10.347 で、ログインボーナス・ガチャ・貸し借り・カジノの精算は、増えすぎた精算済みの印を縮めてから書くようになった。
- しかし、すごろくビンゴの合計の保存（poker.js publishStats、カジノを開いたときに走る）は、まだ merge だけで書いていた。そのため、上限に届いた財布では invalid-argument のままだった。

Fix:
- poker.js publishStats を walletWrite（印が1000個を超えていたら、先に丸ごと置き換えて縮める）に通した。
- 同じ理由で、study-points.js の財布への書き込み2つも walletWrite に通した。日々の記録の埋め戻し（daily, dailyFilled）と、累計の計算（earned）。これで財布（learningPoints/main）に書くところは全部、縮めてから書く。

Tests:
- wallet-trim.smoke.cjs に、印が5000個ある財布で publishStats を呼ぶと、先に1000個に縮めてから合計を merge で書くことを追加した。
