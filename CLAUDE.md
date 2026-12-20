# Lifebook AI — Project Context & Status
*Last updated: December 20, 2026 — full truth-file rewrite after the December protective-shell work (laws 1–4 enforcement, the director, spend cap, payment split, delivery immunity). The old file described the commercial era and the pre-fix audit state; this one describes what runs now.*

## 📜 MANDATORY FIRST READ
**Read `LIFEBOOK_SPEC.md` (repo root) in full before any work.** It is the binding working document: iron rules, product architecture, the full Bookpod print-PDF spec, and the templates workstream. If this file and LIFEBOOK_SPEC.md ever conflict — LIFEBOOK_SPEC.md wins.

## 🏠 OPERATING MODE — PRIVATE LOCAL ENGINE (owner ruling 2026-12-01)
The business is closed. Cancelled: Shopify, Railway, Google Workspace, the admin station. The engine is kept as a **private, local-only engine on the owner's Mac**, for her own books.

- **Run it:** `npm start` — loads `.env` if the file exists (`--env-file-if-exists`), falls through to platform env otherwise; one command for the Mac and any future platform. The **boot gate** names every missing required key (`OPENAI_API_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) and exits loudly — the server never rises silently without them.
- **OpenAI is the only paid vendor the owner accepts.** Anything else that costs money per call — notably Replicate Real-ESRGAN in the print track — needs an explicit decision, never a quiet dependency. Local node: `export PATH="$HOME/.nvm/versions/node/v24.14.1/bin:$PATH"`.
- **Resend runs in test mode:** only `lily2204@gmail.com` is deliverable until a domain is verified at launch. `ADMIN_EMAIL=lily2204@gmail.com` in the local `.env`. The contact address on every public page is `lily2204@gmail.com` (2026-12-20; `lifebooks@lifebooksil.com` is dead with its domain).
- **Dead — do not build on:** `lifebooksil.com`, `app.lifebooksil.com`, the Railway URL, live Shopify checkout, the live webhooks, the admin/approval station as a hosted flow, the automated Bookpod path. The code for all of these is kept for a possible relaunch, but nothing listens.
- **Supabase: free plan, measured OVER its limits 2026-12-01** (Storage 2.27 GB vs 1 GB; DB ~438 MB vs 500 MB). Cleanup is a precondition for new generation; the owner approves deletions book-by-book or as an approved list.
- **Deadlines:** `gpt-image-2` family closes 2027-02-10. The owner may stop the project after 2027-01-10 — weigh effort against that date.

## ⚠️ GOLDEN RULES
- **The two supreme illustration laws — identity and 2:3 — override everything.** See below and LIFEBOOK_SPEC.md §1א. No model and no change enters `main` without passing both.
- **Never modify working code without the owner's explicit approval** — and only after presenting all risks.
- Every new feature: separate Git branch + restore tag. Merge to `main` only with owner approval, each merge approved individually.
- Before writing code: report plan (files created/changed, risks, AI-call costs) and WAIT for approval.
- Anything that costs money runs as a small cheap pilot first. Every money-spending call sits behind the spend gate; costly/irreversible calls get a default-off flag (`BOOKPOD_ORDERS_ENABLED` is a key, not a setting — on per order, off immediately after).
- Always save intermediate artifacts to a debug folder.
- Book generation must finish in minutes — no Batch API, no long-running jobs in the generation path.
- **Never `git add -A` / `git add .` in this project.** Always stage with an explicit file list.
- **Proof over assertion.** Every gate is proved in BOTH directions: the bad thing is blocked AND the legitimate thing passes untouched. A check that runs against empty data proves nothing — count a declared size, not mere presence.
- **Rules live in modules, proofs import the module.** Each law/gate is its own file (`law1.js`…`law4.js`, `spend.js`, `variety.js`, `director.js`, `failsafe.js`, `ratelimit.js`) because `server.js` cannot be imported by a test, and a proof that re-types a rule proves a copy. The matching proof tools live in `tools/`.
- **Gates block only on certainty.** Hard counts block; judgements and ambiguity go to the owner's eye.

## ⚠️ Two Supreme Illustration Laws — owner ruling 2026-12-02
Full binding text: **LIFEBOOK_SPEC.md §1א**. Iron rules, enforced in code.

**Law 1 — total identity of the child.** The child must be recognised *immediately* as the child in the photo, on every page and on the cover, inside the chosen style. Preserved: face shape, eyes (shape **and** colour), nose, mouth, skin tone, hair colour/texture/length/style, **apparent age**, and identifying marks.
1. Every illustration of the child, **cover included**, is produced by `images.edit` from the reference photo. No exceptions.
2. **No fallback route may produce an illustration without the reference photo.** Edit fails → retry; still fails → **the book fails loudly**. Never a silent substitute, never a skipped page reported as success.
3. **Never describe the child's appearance in words** in an image instruction — including appearance text written by the *writing* model that flows into the image prompt.
4. Secondary characters must never be given the child's face.

**Identity is the child's, not the photographed moment** (every style): take from the photo the face, eyes, hair, skin, age and permanent marks; do NOT take food, dirt, stains, or the momentary expression. **Clothing follows the scene, not the photo.**

**Closed scene — only what was described** (every style): the illustration contains **only** the characters, objects and setting the scene describes. **The child's hands hold nothing except what the scene explicitly names.** Both rules are shared strings appended to every style — not properties of any single style.

**Law 1 in Minimal Scandi:** identity is measured in the features, not the level of realism — the style decides *how* the face is drawn; the reference decides *which child* it is. Not a relaxation; a ruling about the measuring layer.

**Law 2 — exact 2:3.** Every illustration is generated directly at 2:3 portrait (1024×1536). **Measure the pixels that actually came back** — never trust the request. Not exactly 2:3 = a failure, not a silent crop. No crop may cut a head, a face or a figure.

### Enforcement status — verified in code (audit 2026-12-15, law 2 merged 2026-12-16)
The December 2026 audit sections that used to live here described the **pre-fix** state (silent text-to-image fallback, `promptCore` leak, pages-2 tolerance). All of it is fixed; history is in git. What enforces the laws today:
- **Law 1.1/1.2:** the `USE_IMAGE_EDIT` flag and the entire text-to-image pipeline were **deleted** — a switch that can disable the law IS the violation. `images.edit` from the reference photo is the only route; a missing photo **throws**. `missingIllustrations()` demands cover + all 12 pages — a book missing anything is `failed` and is never emailed as ready.
- **Law 1.3:** `promptCore` is no longer sent to the writer; the appearance-word stripper (`law1.js` — `stripAppearanceWords`) runs on the **first** attempt; skin-tone/bible hints are photo-pointers ("matching the child in the reference photo"), not words; secondary-character looks spliced in by code are wrapped in sentinels (`protectAppearance`) the stripper must not cross.
- **Law 2:** `law2.js` — `normalizeImageToBase64()` is the **single funnel** every image returned by the model passes through; it reads the actual pixel dimensions from the file header and throws `Law2Error` on anything that is not exact 2:3. The retry ladder absorbs a bad return; persistent failure → `blocked_by_quality_gate`. Proof: `tools/law2-proof.mjs` imports the module.

## Laws 3 & 4 — the writing and the world
- **Law 3** (LIFEBOOK_SPEC.md §1ב) — Hebrew writing quality: no emotion labels, no narrator exclamations, past-tense narration, word counts per age band, and more. `law3.js`; measured deterministically (`measureLaw3`), the same code in the experiment harness, the editor prompt and the gate. **The ladder (STEP 2b):** editor pass → narrow repair rounds → revert to pre-edit text → if still failing, `blocked_by_quality_gate` with the story **saved** and zero image spend.
- **Law 4** — the world moves and the plot is a plot: declared places, situation spread (≥4 of 6 situations), deed variety (same deed ≤3 pages). `law4.js`. **Wizard path only** — a template carries its own cast/places/bible. Standard **settled** (owner ruling 2026-12-15, the variant knob deleted): ages 2–4 → **3 places, up to 4 consecutive pages** (arm א); ages 5+ → 4 places, max 3 consecutive. Counts block; judgements never block.

## The Art Director (STEP 2c — `director.js`)
Reads the finished story (never changes a word of it) and produces per-page direction: camera **angle**, background life (declared **size + kind** — "a count satisfied by something invisible is not measuring"), the side-animal's moments, situation variety. `measureDirection()` is the gate — hard counts only, measured **by the book's own law** (fix 9c440c0: a legal book once died in the gap between two numbers). One retry; a second failure stops the book **before** the page images — the early cover is the only spend lost (~$0.055), the pages (~$0.66) are saved. Plans saved to `tools/debug/director-plan-*.txt`.

## The Variety System (`variety.js`) — drawn, not invented
- **Side animal:** drawn from a closed list (13 kinds, 12 names) at the director stage, excluding recent books' draws and any name already in this book's text. Exhausted pool → full list, **logged**. A side story must have an ENDING — the kitten that appears must be resolved, and the gate counts it.
- **Hebrew whole-word matching:** `coreMatches` strips the legal prefix stack (ו, ש/כש, ב/ל/מ/כ, ה) and compares whole words — "ים" no longer hides inside "פילים" (fix 9dc4a27).
- **Title angles:** 6 owner-approved angles (twist / question / moment-name / magic-moment / quote / name-verb), drawn per book, **never the same angle twice in a row** even when the pool is exhausted.

## Photo Gate (`POST /api/photo-check`)
The photo is judged at upload, in the wizard, before anything else happens. A vision call (WRITER_MODEL) returns boolean verdicts: `is_photograph`, `contains_child`, `single_clear_child_face`, `usable_as_identity_reference`, `confident` — **only certainty closes the door**; borderline passes to the human eye. Each refusal has its own Hebrew message. Behind the spend gate. Proved 10/10 in both directions (c8d9e8a).

## Daily Spend Cap (`spend.js`) — owner mandate 2026-12-16
- Ledger: Supabase table `spend_events` (a cap that resets on restart is not a cap). **Fails closed** — if the ledger cannot be read, nothing is spent.
- Two numbers: `SPEND_DAILY_CALL_LIMIT` (default 300 — stops runaway loops by count) and `SPEND_DAILY_DOLLAR_CAP` (default $10 — counts measured money: images at `MEASURED_IMAGE_COST = $0.055`; text calls recorded at $0 and guarded by the call limit, because a guessed price makes the ledger a guess).
- 80% of either → owner alert once per day; 100% → `SpendCapError`, hard stop before the call leaves the process.
- The gate sits **inside** every function that calls OpenAI (`callWriter`, `validateReferencePhoto`, `generatePageImageV2`, the health check) — not at endpoints — so a book crossing the cap mid-run stops at the next call, and no new call path can skip it. Proof: `tools/spend-proof.mjs`.

## Payment Split & the Unlock Lock
- **`PAYMENT_SPLIT`** (default ON; set `"false"` to disable): an unpaid book stops after the early cover + pages 0–1 — status `awaiting_payment`, log `PREVIEW READY`. Pre-payment spend ≈ **$0.17/book**; the remaining ~$0.55 is spent only after payment.
- **`claimUnlock()`** — the atomic lock: `UPDATE … WHERE purchase_unlocked = false`; exactly one winner across all four unlock paths (LemonSqueezy / Shopify / Gumroad webhooks + manual `POST /api/books/:id/unlock`, which is **admin-JWT only**, owner ruling 2026-12-15). A replayed webhook or repeated click sends **no** emails. The old open browser-unlock door in success.html is gone.
- **`resumeAfterPayment()`** — idempotent: waits up to 20 minutes for an in-flight run, re-reads `missingIllustrations()`, draws only what is missing, ends in a loud verdict (owner alert if a paid book is still short).
- `ADMIN_JWT_SECRET` (local `.env`, random, never in git) is the owner's manual-unlock key.

## Delivery Immunity (group ד — merged 2026-12-20, `failsafe.js`)
A paid book cannot die quietly, and a locked book cannot be read:
- **`recordFailure(kind, payload)`** — synchronous JSONL append to `~/Documents/lifebook-books/failure-log/failures-YYYY-MM-DD.jsonl` (override: `LIFEBOOK_FAILURE_LOG_DIR`). A **local file, not the DB**, because "the DB is down" is among the recorded failures. Never throws. Written under both owner alerts (`alertOwnerBookFailed`, `alertOwnerEmailNotDelivered`) BEFORE the owner email is attempted.
- **`installProcessSafetyNet()`** — `unhandledRejection`: loud block + record + the process **stays up**; `uncaughtException`: sync record + `process.exit(1)` (corrupt state must not keep serving; the record is the body left behind).
- **No silent paid-email path:** no address → owner alert; Resend error → alert; STEP 5 gates on **paid only** (a paid book with no recorded address is no longer misreported as "not yet paid"); a crash inside STEP 5 itself → full alert.
- **Pre-payment read shaping** in `GET /api/books/:bookId` (the gate moved from client to server): for an unpaid book, `customerEmail` is stripped, page text beyond the 2 preview pages is removed, image URLs beyond 2 are nulled — **array lengths preserved** (the preview step-tracker counts them); title/subtitle stay (the sales pitch).
- **XSS:** `escHtml` at every untrusted `innerHTML` render site in preview/delivery/reader — child name AND AI story text (the writer is influenced by the user's story idea; same vulnerability class). Known-and-accepted: `setup.js` localStorage self-XSS; `reader.js` err.message (server-controlled).
- Proof: `tools/delivery-immunity-proof.mjs` — 18/18, both directions, plus a live browser payload test.

## Email System (private period)
- **Sender:** `EMAIL_FROM` env var, default `Lifebook <onboarding@resend.dev>`. At launch: verify the new domain in Resend and change **one env line**. (The old hard-coded `lifebooks@lifebooksil.com` sender is gone.)
- `ADMIN_EMAIL` → owner alerts. Customer mails → `book.customerEmail`. All four mail functions (`sendPaymentConfirmationEmail`, `sendBookReadyEmail`, `alertOwnerBookFailed`, `alertOwnerEmailNotDelivered`) use `EMAIL_FROM`; templates are Hebrew, `dir="rtl"`, Assistant font.
- **Known issue (future card):** the logo `<img>` inside the email templates still points to the dead domain (`https://lifebooksil.com/assets/branding/...`) — received mails show a broken image until a live host exists.

## The Wizard — two names (cd04861)
`childName` (first name — the story and prompts use it) + `childFullName` (optional — DB `child_full_name`, for the record and the future dedication only, **never** in the story or any prompt).

## generate-full Pipeline — as it runs today
```
(photo-analysis STEP 1 deleted 2026-12-07 — it returned no verdict and could not fail;
 the photo goes straight to images.edit per law 1.1. Photo VALIDATION now exists
 separately, as the photo gate at upload.)
STEP 2:   Story (writer) — up to 3 attempts; law 3 + law 4 + language measured in the loop
STEP 2b:  Editor pass + the law-3 ladder (repair rounds → revert → block)
          | early cover drawn IN PARALLEL with 2b (the one spend at risk)
STEP 2c:  The art director — one retry; both gates (law 3, director) stop the book
          BEFORE page images: status blocked_by_quality_gate, story saved
STEP 3+4a: Cover (if not early) + pages 0,1 in parallel; each saved immediately
          → PAYMENT SPLIT: unpaid → status awaiting_payment, STOP ("PREVIEW READY")
STEP 4b:  Remaining pages in one parallel wave, each saved immediately
STEP 4c:  Recovery round — retry anything missing
STEP 5:   Verdict: anything missing → "failed" + owner alert (never "ready").
          Complete + paid → sendBookReadyEmail (gated on paid only)
```
- Every step logs elapsed `+Xs`; language logged at start; warm-up starts on crop-page load.
- Each image save: `updateBookField` individually, Storage upload with base64 fallback.

## Models & Measured Cost
- **Writer:** `WRITER_MODEL` default `gpt-6.2-sol` (configuration כ', chosen by the owner reading real texts out of `tools/writing-experiment.cjs`). **Editor:** `EDITOR_MODEL` defaults to the writer. Reasoning-model rules: NO `temperature`; `max_completion_tokens: 16000` — at 400 the gpt-6 family returned **empty with no error**.
- **Image:** `OPENAI_IMAGE_MODEL` default `gpt-image-2.6-sunburst`, via `images.edit` only. **OPEN TASK:** pin a dated snapshot the day one ships.
- `gpt-4o-mini` is gone from the repo (one on-purpose mention in `tools/writing-experiment.cjs` — the control arm of a finished experiment).

### Measured cost — `gpt-image-2.6-sunburst`, 1024×1536 via `images.edit`
**$0.050–0.055 per illustration → ≈ $0.70 for a full 13-illustration book.** Measured 2026-12-02 across three pilot runs from the API's own `usage` object, priced at $5/$8/$30 per million text-in/image-in/output tokens. Output tokens dominate, so cost is flat with prompt length. Recorded because without it the next cost question gets answered off the previous model's pricing — ~5× too high.

## Illustration Styles
Five styles in `server.js`: `watercolor`, `soft3d` (alias "pixar 3d"), `fantasy` (v2, approved 2026-12-15), `scandi` (v2; see the Law-1 Scandi ruling), `truetophoto` (the only style where photographic likeness IS the style). Every style string gets the shared blocks appended: identity-pointer ("the hero is the child in the reference photograph…"), closed-scene, hands-rule, outfit-rule. Style strings may *point* to the photo; they never *describe* the child.
- Cover + page prompts: NEVER render text inside the image (NO text/letters/captions/labels rules stay in every prompt).

## ⚠️ DO NOT MODIFY — ALREADY DONE
- `public/assets/branding/lifebook-logo.webp` — main logo; all HTML uses it at height 54px, no mix-blend-mode.
- `public/accessibility.js` on all pages; `public/404.html`.
- `server.js` `updateBookField()` / `insertBook()` — **NO `.select()`** — safe for large data — DO NOT CHANGE.
- `server.js` `uploadImageToStorage()` — Supabase Storage bucket `book-images` — DO NOT CHANGE.
- Webhook middleware order: `express.raw()` BEFORE, `express.json()` skips `/webhooks/` — DO NOT REORDER.
- **Font:** Assistant (Google Fonts) everywhere.
- **Sender/contact:** sender = `EMAIL_FROM` env (never hard-code an address); public contact = `lily2204@gmail.com` until a launch domain exists.
- **RTL rule:** `dir="rtl"` on `<html>` in email templates only; in pages — on content elements, never on html/body/header.

## ⚠️ CRITICAL DB RULES
```javascript
// ✅ CORRECT — no .select()
await updateBookField(bookId, { fullImages: [...fullImages] });
// ❌ WRONG — .select() on large base64 data causes Supabase timeout
await updateBook(bookId, { fullImages });
```
- `getBook(bookId)` — all fields, for delivery/reader. `getBookLight(bookId)` — excludes image columns, for metadata-only reads.
- bookId = `crypto.randomUUID()`. DB columns snake_case, keyed `book_id`.

## Commerce — standby (no live checkout)
The product rulings stand for a relaunch: **two formats** — digital 79₪, printed softcover 119₪ **including the digital version as a gift** (owner ruling 2026-12-15; the 149₪ bundle removed, "bundle" survives only as a legacy value). Every paid format unlocks digital. The webhook split, `detectOrderFormat()`, `registerPrintOrder()` (stops at `awaiting_admin_approval`, never calls Bookpod) and the approval station code all exist but nothing is hosted. **`createOrder` is the only call that spends Bookpod credits** — alone in `print-pdf/bookpod-order.cjs` behind `BOOKPOD_ORDERS_ENABLED`, which is **a key, not a setting**: on per order, off immediately after.

## Local Env Vars (.env — never committed)
```
OPENAI_API_KEY                ← required at boot
SUPABASE_URL                  ← required at boot
SUPABASE_SERVICE_ROLE_KEY     ← required at boot (anon key has no Storage write)
RESEND_API_KEY · ADMIN_EMAIL=lily2204@gmail.com · EMAIL_FROM · APP_URL
ADMIN_JWT_SECRET              ← owner's manual-unlock/admin key (random, not in git)
SPEND_DAILY_CALL_LIMIT=300 · SPEND_DAILY_DOLLAR_CAP=10   (defaults; override per run)
PAYMENT_SPLIT                 ← default on; "false" disables
LIFEBOOK_FAILURE_LOG_DIR      ← failure-log override (proofs use it)
WRITER_MODEL · EDITOR_MODEL · OPENAI_IMAGE_MODEL          (defaults in code)
REPLICATE_API_TOKEN           ← print upscaling only (paid — needs explicit decision)
BOOKPOD_API_TOKEN · BOOKPOD_ORDERS_ENABLED               ← manual print only
SHOPIFY_* / LEMONSQUEEZY_* / GUMROAD                      ← legacy replays only
```

## Image Storage Architecture
All images in Supabase Storage bucket **`book-images`** (public), not base64 in the DB. Paths: `{bookId}/cover.jpg`, `{bookId}/page-N.jpg`, `{bookId}/cropped-photo.jpg`, `{bookId}/original-photo.jpg`. DB columns store public URLs; pre-migration books may still carry base64 (back-compat maintained). If a Storage upload fails, the catch falls back to base64 in the DB so generation never dies on a Storage error.

## Key Endpoints
| Endpoint | Method | Notes |
|----------|--------|-------|
| `/api/photo-check` | POST | the photo gate — judged at upload |
| `/api/books/create` | POST | creates book, photos → Storage |
| `/api/books/:id/generate-full` | POST | the pipeline — background, returns 200 immediately |
| `/api/books/:id` | GET | **shaped for unpaid books** (see Delivery Immunity) |
| `/api/books/:id/stage` | GET | honest waiting-screen progress |
| `/api/books/:id/unlock` | POST | **admin JWT only**; atomic claim; replay sends nothing |
| `/api/books/:id/regenerate-page` | POST | admin JWT only |
| `/api/books/:id/resend-email` | POST | resend book-ready link |
| `/api/books/:id/update-photo` | POST | new crop → Storage |
| `/webhooks/shopify` · `/webhooks/lemonsqueezy` · `/webhooks/gumroad` | POST | legacy replays; unlock via claimUnlock |
| `/api/books/:id/print-pdf` + `/api/admin/*` | | print/admin code exists; station not hosted |

## Hebrew Support
- Hebrew in childName OR storyIdea → Hebrew story. imagePrompts ALWAYS English. Full site i18n, Hebrew primary.
- Digital PDF Hebrew: Canvas 2D (`renderHebrewCanvas()`) → PNG into jsPDF; Heebo **static** font (jsPDF cannot parse variable fonts). Hebrew filenames fall back to `{bookId prefix}_lifebook.pdf`.
- A Hebrew book ends in Hebrew — the closing page follows the book's language (495e42d).

## Page Layout — Viewer + Digital PDF
Split layout everywhere (viewer + digital PDF): text half (solid rotating background, RTL, palette by gender — boy `#E8F4FD…`/text `#1a5276`, girl `#FDE8F4…`/text `#7b1a5a`) + illustration half (object-fit:cover, full bleed). Cover/back keep the dark/gold design. **Print PDF layout is DIFFERENT — never mix the two.**

## Print PDF Track — now local + manual
**Full spec: LIFEBOOK_SPEC.md §3. Zero impact on the digital pipeline — all print code in `print-pdf/`.** In the private period: files are produced **locally** and uploaded to Bookpod **by hand** if the owner wants a copy.
- Trim 19×28.5 cm (exact 2:3), bleed 3.2 mm (2320×3442px @300DPI), 28 pages (÷4), Hebrew binding (first page LEFT). Illustration page = the digital 1024×1536 image full-page, no content crop. **Retired and must not return:** the square-as-canvas contract, two-thirds composition, `smartSquareCropUp`/`coverCropToSquare`, the paid cover outpaint.
- **Every page needs a TrimBox** (`stampPageBoxes()` right after each page incl. the auto first page) — TrimBox 190×285, BleedBox full sheet.
- Cover: ONE flat sheet `[front | spine | back]` left→right (front LEFT — Hebrew binding). Spine = `(pageCount/2) × 0.16 mm` — never hard-code.
- Upscaling via Replicate Real-ESRGAN (**paid — explicit decision each time**). JPEG q85–90, target <80MB.
- **Bookpod API: trust their WordPress plugin, not their PDFs** — 3 steps: signed GCS URLs → PUT both PDFs → create record with `gs://` URIs. Detail in LIFEBOOK_SPEC.md §5.
- Pilot protocol unchanged: 2 spreads → owner approval → full run → preview check → physical proof before anything real.

## English Is Not Supported In Print (audited 2026-09-22)
`fetchBook()` in the print generator throws on `language !== 'he'` — one check covers content + cover, a loud stop before a credit is spent. What real English demand would require (none exists): six hardcoded Hebrew strings, direction/binding handling, a registered Latin face.

## Known Bugs — Open
- **Stale square-format print cache** can silently resurrect the retired format: `debug/{bookId}/page-*-wide.jpg` is reused whenever it exists; books `5cde1a83`, `f79ec765`, `cd89c3cd` carry pre-2026-08-24 square cache. Delete the book's debug folder before regenerating anything last processed before 2026-08-24.
- **The print cover gets no brightness compensation** — `printBrighten()` runs only on interior pages. Any brightness decision must state whether the cover is included. (`PRINT_GAMMA` exists as an opt-in curve, cover included, off by default — e4aaecf.)
- **Unregistered font stack on print frame pages** (`Arial Unicode MS, Arial, sans-serif` — none registered; node-canvas picks a machine default). Affects dedication/filler/closing/back-cover, not story spreads (Frank Ruhl Libre is registered). Matters more now that files render locally, not on one fixed Railway container. Owner decision: judge on the physical proof first.
- **Email-template logo points to the dead domain** — broken image in received mails (see Email System).

## Future Cards — Not Blocking
- **Dedication screen + ONE dedication field** (owner ruling 2026-12-15): one DB field read by BOTH the digital PDF and the print track, fallback to the generic gender-safe text ("ספר זה נכתב במיוחד עבור / {שם} / שכל הרפתקה מתחילה ממך"). Never two fields, never one track reading and the other not. `childFullName` already waits in the DB for it.
- **Barcode/ISBN on the back cover** — author's responsibility per Bookpod; settle whether a personalised non-retail product needs one at all.
- **"הספר בדרך" email + tracking** — Bookpod has a tracking API (no endpoint given) and sends an automatic email (recipient unknown — maybe the customer, in their name). Build ours only after that answer.
- **Does "cinematic lighting" in soft3d darken books at source?** Hypothesis, not a finding: pages measure mean luminance 45–104 vs the 140–170 a children's book wants. The test: same book twice, one phrase changed, prompts diffed, luminance compared. Do not touch the style string before the measurement — it is the character-consistency path.
- **Print station "sent to print" tab** — approved orders vanish from the pending list (only matters at relaunch).
- **At launch:** verify a domain in Resend; change `EMAIL_FROM` + `ADMIN_EMAIL`; replace all **15 public contact-address occurrences** (currently the owner's private Gmail, `lily2204@gmail.com` — in `contact.html`, `delivery.html`, `index.html`, `terms.html` ×4, `js/i18n.js` ×8) with a business address on the new domain; fix the email-template logo host.

## File Structure
```
server.js · CLAUDE.md · LIFEBOOK_SPEC.md · package.json · .env (never committed)
law1.js · law2.js · law3.js · law4.js     ← the laws, one module each
director.js · variety.js                  ← the director stage + the draws
spend.js · ratelimit.js · failsafe.js     ← money gate, retry rule, failure record
composition-gate.js                       ← image-prompt scoring
print-pdf/                                ← print track: code, debug/, output/
tools/                                    ← proofs (law2-proof, spend-proof, unlock-proof,
                                            delivery-immunity-proof, dump-*), experiments, debug/
public/
  index.html · wizard.html/js (two names) · crop.html/js · preview.html
  checkout.html/js · delivery.html · reader.html/js · contact.html · terms.html
  404.html · accessibility.js · styles.css · js/state.js · js/i18n.js · assets/branding/
~/Documents/lifebook-books/               ← local artifacts: failure-log/, proof reports
```

## Fix History
The 62-item commercial-era bug list that used to close this file is in git history (`git log --follow CLAUDE.md`). Its load-bearing lessons — no `.select()` on large rows, webhook raw-body order, variable-font jsPDF failure, the pages-2 tolerance that hid missing illustrations — are absorbed into the sections above. Everything merged since 2026-12-01 is documented in the poetic one-line commit messages on `main`; each feature carries a `restore/*` tag and a `tools/` proof.
