# Lifebook AI — Project Context & Status
*Last updated: July 14, 2026 (session 15 — reconciled with LIFEBOOK_SPEC.md; print-pdf track added; domain + payment status corrected)*

## 📜 MANDATORY FIRST READ
**Read `LIFEBOOK_SPEC.md` (repo root) in full before any work.** It is the binding working document: iron rules, product architecture (two creation paths × two delivery formats), the full Bookpod print-PDF spec, and the templates workstream. If this file and LIFEBOOK_SPEC.md ever conflict — LIFEBOOK_SPEC.md wins.

## ⚠️ GOLDEN RULES
- **The two supreme illustration laws — identity and 2:3 — override everything.** See "Two Supreme Illustration Laws" below and LIFEBOOK_SPEC.md §1א. No model and no change enters `main` without passing both, however cheap or beautiful it is.
- **Never modify working code without the owner's explicit approval** — and only after presenting all risks.
- Every new feature: separate Git branch + restore tag. Merge to `main` only with owner approval.
- Before writing code: report plan (files created/changed, risks, AI-call costs) and WAIT for approval.
- Anything that costs money (AI calls, print orders) runs as a small cheap pilot first.
- Always save intermediate artifacts to a debug folder.
- Customer-facing book generation must finish in minutes — no Batch API, no long-running jobs in the customer path.
- **Never `git add -A` / `git add .` in this project.** Always stage commits with an explicit file list, so live-flow files, deleted assets, or debug artifacts can never be swept into a commit by accident.

## ⚠️ Two Supreme Illustration Laws — owner ruling 2026-12-02
Full binding text: **LIFEBOOK_SPEC.md §1א**. Iron rules, enforced in the pilot and in every future change.

**Law 1 — total identity of the child.** The child must be recognised *immediately* as the child in the photo, on every page and on the cover, inside the chosen style. Preserved in every illustration: face shape, eyes (shape **and** colour), nose, mouth, skin tone, hair colour/texture/length/style, **apparent age** (neither aged up nor down), and identifying marks — freckles, dimples, glasses, a missing tooth, a mole.
1. Every illustration of the child, **cover included**, is produced by `images.edit` from the reference photo. No exceptions.
2. **No fallback route may produce an illustration without the reference photo.** Edit fails → retry; still fails → **the book fails loudly**. Never a silent substitute, never a skipped page reported as success.
3. **Never describe the child's appearance in words** in an image instruction. Words compete with the photo and cause drift. Appearance comes from the photo only — and the ban covers appearance text written by the *writing* model that then flows into the image prompt.
4. Secondary characters must never be given the child's face.

**Identity is the child's, not the photographed moment** (owner addition 2026-12-02 — applies to **every** style):
- **Take from the photo:** face, eyes, hair, skin, age, and **permanent** identifying marks (freckles, dimples, a mole, glasses).
- **Do not take from the photo:** food or crumbs, dirt, stains, and the momentary facial expression.
- **Clothing follows the scene, not the photo.**

This is one shared string appended to every style string — not a property of any single style. Every style inherits it.

**Closed scene — only what was described** (owner addition 2026-12-02 — applies to **every** style):
The illustration contains **only** the characters, objects and setting described in the scene. Never add food, sweets, a toy, an animal, an object or a character that was not described. **The child's hands hold nothing except what the scene explicitly names.** In a kite scene — the child holds the kite string. Also one shared string, like the identity rule.
*Origin:* in the 2026-12-02 pilot the model invented an ice cream and raised only one arm instead of two. The reason is exact — the only "no food" clause was scoped to *copying from the reference* ("Do NOT copy anything temporary **from the reference**: no food…"), and the reference was clean, so the clause was satisfied and silent. Nothing forbade *inventing* a prop. Two phrasings invited it: `"Compose the frame freely"`, and a scene reading "both arms raised toward a red kite" that never said the child held anything, leaving the hands unassigned. The fix is the closed-scene rule **plus** writing into the scene itself what the hands are doing.

**Law 1 in the Minimal Scandi style — the style wins over the photograph** (owner ruling 2026-12-02). In **minimal** only, Law 1 is measured at a different layer: the face is drawn in the simple style (simplified features, flat shading, **no photographic rendering of the face, no realistic skin detail**), and within that simple style the child must still be recognised immediately — same hair colour/texture/length/style, same skin tone, same overall face shape, same apparent age. **The style decides how the face is drawn; the reference decides which child it is.** This is *not* a relaxation of Law 1 — identity is still required in full; it is a ruling about which layer identity is measured in: the features, not the level of realism. Every other style gets Law 1 in its full wording.

**Law 2 — exact 2:3.** Every illustration is generated directly at 2:3 portrait (1024×1536). **Measure the pixels that actually came back** — never trust the request. Not exactly 2:3 = a failure, not a silent crop. No crop may cut a head, a face or a figure; child and secondary characters stay whole inside the frame.

**The check:** a comparison sheet — reference photo beside every illustration of that child at the same size — plus, per illustration, the actual returned dimensions and confirmation it came from the reference photo. **The owner's eye decides.** One failed illustration means the model or the setting failed; there is no "almost good".

### Audit against Law 1.2 — routes that generate without the reference photo (2026-12-02)
`USE_IMAGE_EDIT = true` (`:18`) makes `images.edit` (`:174`) the only live route, but **the text-to-image fallback is still wired in and silent.** `useEditPipeline` (`:2317`) is false if any of three things happen, and each one drops to `images.generate` with **no photo**:
- `USE_IMAGE_EDIT` is false;
- `croppedPhoto` is falsy (`:2300`);
- the fetch of `croppedPhoto` throws — caught at `:2308-2311`, logs a `⚠️ FALLBACK` warning, sets `referenceBuffer = null` and **continues**, explicitly noting "no face identity. Book will still be generated."

Then `generateAnyPage` (`:2420`) → `generatePageImage` (`:2344`) → **`images.generate` `:2347`** (pages), and the cover `else` branch (`:2461`) → **`images.generate` `:2464`**. Both build the child from `promptCore` **text**, so a fallback book violates Law 1.3 as well as 1.2.

Second half of 1.2 — **failure is currently silent, not loud**: `generatePageImageWithRetry` (`:2425`) returns `null` after 3 attempts and the pipeline continues; and the webhook `allDone` threshold tolerates `pages.length - 2` images (fixed-bug #48), so a book missing up to 2 illustrations is still emailed as ready.

Four further `images.generate` calls live on legacy endpoints, all photo-free and all still routable: `:2656` (`/api/books/:bookId/generate-images`), `:2887` (`/generate-character-reference`), `:3064` (`/generate-cover-image`), `:3116` (`/generate-image`). They are reachable from served pages — `public/generate.js`, `public/print.js` and **`public/reader.js:56`** call them.

### Audit against Law 1.3 — where appearance reaches the prompt in words (2026-12-02)
The live V2 path deliberately omits `promptCore` (comments at `:2412`, `:2455`), **but appearance words still arrive by three doors:**
1. **Laundered through the writing model — the main leak.** The story prompt (`:2177`) feeds the writer `Character consistency instructions:\n${promptCore}` — i.e. `HAIR (exact)`, `SKIN TONE (exact)`, `EYES (exact)` from `buildCharacterPromptCore` (`:302`) — and then *instructs* it: "imagePrompt must describe the same illustrated storybook character consistently across all pages — **same face, hair, and features in every scene**". Those `imagePrompt`s go verbatim into the live edit prompt (`:2402` → `:2413`). **Measured on the 5 surviving books: 5 of 60 `imagePrompt`s carry appearance words.** Book `386` (2026-12-01) page 0 reads *"a cheerful **toddler with curly dark hair** and bright smile"* while its DNA says `hair="curly, dark"` — the exact failure mode Law 1.3 names, in production. `sanitizeImagePrompt` (`:295`) only touches brand/logo words; `softenPrompt` (`:133`) would rewrite "toddler" but **only runs on a safety-filter retry**, never on the first attempt.
2. **`skinToneHint` (`:2409-2411`)** injects `` `Family members share the child's ${skinToneDescription}.` `` — and `skinToneDescription` is `[characterDNA.skin, characterDNA.hair].join(" and ")` (`:2109`), so it states the child's **skin and hair in words**.
3. **`bibleHint` (`:2380-2397`)** does the same for templates: an `appearance` of `"derived from child photo"` is substituted at runtime with `skinToneDescription` (`:2391`).

Also note the `STYLE_LOCK` strings themselves (`:50`) say "Keep the child's face, age, features and identity exactly as in the reference photo" — that is a *pointer* to the photo, not a description, so it is compliant and should stay.

**Proposed fix (not yet implemented — awaiting approval):** stop sending `promptCore` to the writing model and forbid it from describing the character at all (it has the photo-derived identity only via the edit call); replace the `imagePrompt` rule with scene/action/props/framing only; add an appearance-word stripper that runs on the *first* attempt, not only on safety retry; and derive family-member skin tone inside the edit prompt by reference ("matching the child in the reference photo") instead of by words.

## ⚠️ DO NOT MODIFY — ALREADY DONE
- `public/assets/branding/lifebook-logo.webp` — main logo (renamed from "lifebook new logo .webp")
- All HTML: `<img src="assets/branding/lifebook-logo.webp" style="height:54px;width:auto;display:block"/>` — NO mix-blend-mode, NO logo.svg, NO logo.png
- `public/accessibility.js` — on ALL pages via `<script src="accessibility.js"></script>` before `</body>`
- `public/404.html` — Hebrew error page
- `server.js` two-email system — `sendPaymentConfirmationEmail` + `sendBookReadyEmail` — DO NOT TOUCH
- `server.js` `updateBookField()` — NO `.select()` — safe for large images — DO NOT CHANGE
- `server.js` `insertBook()` — NO `.select()` — safe for large photos — DO NOT CHANGE
- `public/preview.html` — step tracker loading screen — DO NOT REVERT
- `server.js` `uploadImageToStorage()` — uploads to Supabase Storage bucket "book-images" — DO NOT CHANGE
- `server.js` webhook middleware — `express.raw()` runs BEFORE; `express.json()` explicitly skips `/webhooks/` — DO NOT REORDER
- **Font**: Assistant (Google Fonts, wght 300–800) everywhere. Playfair Display and Lato removed from all HTML/CSS.
- **Sender email**: `lifebooks@lifebooksil.com` — used in server.js Resend calls and all public/ HTML files.
- **Email templates**: `sendPaymentConfirmationEmail` + `sendBookReadyEmail` — both in Hebrew, `dir="rtl"`, Assistant font, logo from `https://lifebooksil.com/assets/branding/lifebook-logo.webp`.
- **RTL rule**: `dir="rtl"` on `<html>` in email templates only. In HTML pages: `dir="rtl"` on content elements (`<section>`, `<main>`, cards) — NEVER on html/body/header.

## ⚠️ CRITICAL DB RULES
```javascript
// ✅ CORRECT — no .select()
await updateBookField(bookId, { fullImages: [...fullImages] });
await updateBookField(bookId, { characterReference });
await updateBookField(bookId, { generatedBook });
// ✅ insertBook also has no .select()

// ❌ WRONG — causes Supabase timeout on large base64 data
await updateBook(bookId, { fullImages });
await updateBook(bookId, { characterReference });
await updateBook(bookId, { generatedBook });
```

---

## Project
AI personalized children's storybook — a live commercial product. Customer flow: wizard → photo → crop → AI generates in background → preview (2 images + pay button) → Shopify checkout → post-payment unlock → email with book link → digital PDF download.

**Two creation paths** (see LIFEBOOK_SPEC.md §2):
1. **Wizard** — fully custom book generated from the customer's photo and details.
2. **Admin templates** — customer orders a template product in the Shopify store and uploads photos via the in-store app; the owner generates the book in the admin.

**Two purchasable formats** (owner ruling 2026-12-15 — the 149₪ bundle was removed): **digital** (79₪) and **printed** softcover (119₪ + shipping) **which includes the digital version as a gift**. The site must display "המודפס כולל את הגרסה הדיגיטלית". The print module works at the bookId level, so any book from any path can be printed. **Every paid format unlocks digital access** — the old printed-no-digital rule is dead; "bundle" survives only as a legacy value on old orders.

## Commerce Formats — two products
Two Shopify variants, selected on the checkout/summary page (digital is the default). Variant IDs read from env vars via `GET /api/public-config`; prices digital 79 / printed 119 (₪).
- **Env vars**: `SHOPIFY_VARIANT_DIGITAL`, `SHOPIFY_VARIANT_PRINTED` (+ `SHOPIFY_VARIANT_BUNDLE` read ONLY so a legacy bundle order replaying through the webhook is still recognised). An unset printed variant renders as a disabled card — nothing breaks.
- **Webhook split** (`orders/paid`): `detectOrderFormat()` maps the line-item variant → digital / printed / legacy bundle.
  - **every format** → digital unlock + two-email path (printed includes digital, owner ruling 2026-12-15).
  - **printed / legacy bundle** → additionally `registerPrintOrder()`. (`sendPrintOrderConfirmationEmail()` is currently uncalled — kept for the future "הספר בדרך" email.)
- **`registerPrintOrder()`** dedups (internal check + UNIQUE(shopify_order_id)), generates the 2 print PDFs, uploads them for review, and STOPS at `status=awaiting_admin_approval`. It NEVER calls Bookpod.
- **Approval station** (owner-only): `print-orders.html` (JWT admin login) lists pending print orders (child name, format, date, 2 PDF links) with an "אשר ושלח לדפוס" button → `POST /api/admin/print-orders/:id/approve`, which runs `bookpod.createBook` (draft) + `bookpod.createOrder` (real order, consumes credits) together and sets `status=sent_to_bookpod`. This is the ONLY path that reaches Bookpod.

## URLs
- Live site: https://lifebooksil.com · App subdomain: https://app.lifebooksil.com
- Railway: https://romantic-patience-production.up.railway.app
- GitHub: lily2204-ctrl/lifebook-ai-new (connected to Railway auto-deploy)
- (Legacy domain lifebooks.online — no longer primary; do not use in new code)

## Stack
Node.js/Express · Supabase Pro (DB + Storage) · OpenAI `gpt-6.2-sol` (writing **and** editing — `WRITER_MODEL` / `EDITOR_MODEL`) + `gpt-image-2.6-sunburst` (illustration, via `images.edit`) · Resend (email) · Railway · Shopify (checkout + store) · Replicate Real-ESRGAN (print upscaling, print track only)

**`gpt-4o-mini` is gone from this repo** (2026-12-07). It had two jobs and neither survives: the photo-analysis step (deleted — see the pipeline below) and the `/api/test-openai` health check (now calls `WRITER_MODEL`, so it exercises the model the engine actually uses). The model retires 2026-01-14; nothing in the customer path depends on it. One mention remains on purpose, in `tools/writing-experiment.cjs:25` — the control arm of a finished experiment, kept so the old result stays reproducible-on-paper, not because it runs.

---

## Payment Status — Shopify Active
- **Shopify is the active payment provider.** Checkout via cart permalink; webhook `orders/paid` at `POST /webhooks/shopify` — verified working. Post-payment: book unlock + email delivery.
- Stripe: completely removed from server.js, package.json, and all HTML.
- LemonSqueezy: webhook still in server.js (`POST /webhooks/lemonsqueezy`) for legacy orders only — UI no longer points to it.
- Gumroad: webhook still in server.js (`POST /webhooks/gumroad`) for legacy sales only — UI no longer points to it.
- Contact email everywhere: `lifebooks@lifebooksil.com`

## Railway Env Vars
```
OPENAI_API_KEY
SUPABASE_URL
SUPABASE_SERVICE_ROLE_KEY
RESEND_API_KEY
APP_URL
ADMIN_EMAIL=lifebooks@lifebooksil.com
REPLICATE_API_TOKEN          ← print-pdf track (upscaling)
LEMONSQUEEZY_API_KEY         ← legacy only
LEMONSQUEEZY_WEBHOOK_SECRET  ← legacy only
LEMONSQUEEZY_STORE_ID=347433 ← legacy only
LEMONSQUEEZY_VARIANT_ID      ← legacy only
```
Note: must be SUPABASE_SERVICE_ROLE_KEY (not SUPABASE_ANON_KEY) — anon key has no Storage write permission.
Planned: BOOKPOD_API_TOKEN (env var only — never in code or repo).

---

## generate-full Pipeline
```
(no STEP 1 — the photo-analysis step was deleted 2026-12-07; the photo goes
 straight to images.edit per law 1.1)
STEP 2:  Write story 12 pages → updateBookField(generatedBook) (~45s)
STEP 2b: Editor pass + up to 2 narrow repair rounds, then the law-3 ladder
STEP 3+4a: Cover + pages 0,1 IN PARALLEL → updateBookField each individually (~60s)
STEP 4b: Remaining pages batches of 5, each saved immediately with updateBookField
STEP 5: sendBookReadyEmail ONLY if purchaseUnlocked === true
```
**Why STEP 1 is gone** (owner ruling 2026-12-07, after an audit asked whether it validated the photo): it did not. Law 1.3 had already removed every consumer of its output — no prompt may describe the child in words — and the call **returned no verdict**: eight free-text fields (hair, skin, eyes…) and nothing boolean to branch on. A repo-wide search found nothing that branched on it, and its own `catch` swallowed every failure and continued, so it could not fail. A check that cannot fail is not a check. **Nothing validates the uploaded photo today** — not that a child is present, not that the image is usable. Deleting the call removed the *illusion* of a safeguard, not a safeguard. If photo validation is ever wanted, it has to be built as a real gate with a verdict, not recovered from this call.
- Each step logs elapsed time in Railway logs: `+Xs` format.
- Language detection logs: `language=Hebrew` or `language=English` at generation start.
- Warm-up: story generation begins on crop page load to reduce perceived wait.

### Measured cost — `gpt-image-2.6-sunburst`, 1024×1536 via `images.edit`
**$0.050–0.055 per illustration → ≈ $0.70 for a full 13-illustration book** (cover + 12 pages).
Measured 2026-12-02 across three pilot runs (`pilot-26`, `pilot-styles`, `pilot-3`) — not estimated.

Method, so the number can be re-derived instead of trusted: it is computed from the `usage`
object the API returns on every call, priced at **$5 / $8 / $30 per million tokens** for
`input_tokens_details.text_tokens` / `input_tokens_details.image_tokens` / `output_tokens`.
The dominant term is `output_tokens` — the generated image — so cost is driven by output size
(1024×1536) and is nearly flat with respect to prompt length: the style strings grew
substantially under the 2026-12-02 laws work and the price did not move.

Recorded here because it was nearly lost. The per-image price of this model appears nowhere
else in the repo, and without it the next cost question gets answered by guessing off the
previous model's pricing — which is roughly **5× too high** (that guess produced a "$3–4 per
book" figure for a book that actually costs $0.70).

## Print PDF Track — branch `feature/print-pdf`
**Full spec: LIFEBOOK_SPEC.md §3. Zero impact on the digital pipeline — all print code in separate module files.**
- Supplier: Bookpod (bookpod.co.il), print-on-demand, API + pre-paid credits.
- Content file: single pages in sequence, trim **19×28.5 cm (exact 2:3, portrait)**, bleed exactly 3.2 mm (page 19.64×29.14 cm = 2320×3442px @300DPI), flat file, no page numbers, no digital-viewer elements. 28 pages exactly (divisible by 4). Hebrew binding: first page on the LEFT when opened. Confirmed with Bookpod 2026-08-24 — same price as the retired 22×22 square.
- Spread: illustration page = the digital 1024×1536 image at full page, **no content crop** (image and page are both 2:3; effective crop 1.09%, caused by the bleed alone) + text page (tonal vignette under Hebrew RTL text).
- **Retired 2026-08-24 and must not return**: the square-as-canvas contract, the two-thirds composition rule, `smartSquareCropUp` / `coverCropToSquare` in the live path, and the paid cover outpaint. See LIFEBOOK_SPEC.md §3 "היסטוריה".
- Upscaling via Replicate Real-ESRGAN before assembly. Images embedded as JPEG q85–90; target file < 80MB.
- Intermediates saved to `print-pdf/debug/`. Output in `print-pdf/output/`.
- **Every page must carry a TrimBox.** PDFKit writes only `/MediaBox`, so `stampPageBoxes()` must be called immediately after each page is created — including the one `autoFirstPage: true` makes on its own. Without it a validator measures the sheet with the bleed and reports the wrong size (Bookpod, 2026-08-27). TrimBox = 190×285, BleedBox = the full 196.4×291.4 sheet.
- Cover: ONE flat sheet, `[front | spine | back]` left→right — front is the LEFT panel because Hebrew binding puts the spine to its right. 388.64×291.40 mm, trim 382.24×285. Spine = `(pageCount / 2) × 0.16 mm` (Chromo Matte 170g) — **never hard-code it**; `server.js` passes `pageCount` from the content run. The 2-page cover (2026-07-21) and the `[back|spine|front]` order before it are both retired — see LIFEBOOK_SPEC.md §3 "קובץ כריכה".
- Endpoint: `POST /api/books/:id/print-pdf` (admin-token protected, owner-only).
- **Bookpod's API: trust their WordPress plugin, not their PDFs.** `BookPod Author Tools` v2.2.2 on wordpress.org is the code Bookpod write against their own API; their Jan-2025 PDFs describe an upload flow that no longer exists, and following them cost us the first live run. Book creation is 3 steps — ask for signed GCS upload URLs, PUT both PDFs there, then create the record referencing them as `gs://` URIs. `POST /api/v1/books` accepts only one file field, `images`. Detail in LIFEBOOK_SPEC.md §5.
- **`createOrder` is the only call that spends money.** It lives alone in `print-pdf/bookpod-order.cjs` behind `BOOKPOD_ORDERS_ENABLED=true` — leave that env var unset unless a real order is being placed on purpose.
- Pilot protocol: 2 spreads first → owner approval → full run → Bookpod preview system check → physical proof copy before first sale.
- Status (14.7): pipeline runs end-to-end (~$0.66/book) but first pilot FAILED the design spec (digital-viewer layout, no outpaint assembly, page numbers, cropped heads, 343MB). Fix per spec before anything else.

## Hebrew Support
- Story generation: if childName OR storyIdea contains Hebrew characters → story generated in Hebrew
- imagePrompts: ALWAYS in English (regardless of story language) for image generation
- title/subtitle/page text: in Hebrew when Hebrew book
- Full site i18n system for customer-facing pages (Hebrew primary)
- PDF Hebrew: rendered via Canvas 2D API (`renderHebrewCanvas()`) → PNG embedded in jsPDF. No TTF font loading. Browser uses native Heebo from Google Fonts in `<head>`. Eliminates all encoding/gibberish issues.
- PDF filename: Hebrew names stripped gracefully; falls back to `{bookId.substring(0,8)}_lifebook.pdf`

## Page Layout — Viewer + Digital PDF
All story pages (both viewer in delivery.html/reader.html AND digital PDF) use a unified split layout:
- **Left half**: solid colored background + text centered vertically, direction:rtl for Hebrew, page number subtle at bottom
- **Right half**: illustration image, object-fit:cover, full bleed, no padding/margin/white border
- **Color palette** rotates per page based on child gender:
  - בן (boy): `#E8F4FD, #E8F8F5, #EAF2FF, #FFF8E7, #F0F4FF` — text `#1a5276`
  - בת (girl): `#FDE8F4, #F3E8FF, #FFF0E8, #E8FDF5, #FFFDE8` — text `#7b1a5a`
- gender detection: `childGender` field, matches boy/male/זכר/בן vs default girl palette
- Cover + back cover keep existing dark/gold design unchanged
- (Print PDF layout is DIFFERENT — see Print PDF Track above; never mix the two.)

---

## Image Storage Architecture
All images are stored in **Supabase Storage** bucket `book-images`, NOT as base64 in the DB.

- Bucket: `book-images` (must be PUBLIC — create in Supabase dashboard if not exists)
- Path structure: `{bookId}/cover.jpg`, `{bookId}/page-0.jpg`, `{bookId}/page-1.jpg` ... `{bookId}/page-11.jpg`
- User photos: `{bookId}/cropped-photo.jpg`, `{bookId}/original-photo.jpg`
- DB columns (`cover_image`, `full_images`, `cropped_photo`, `original_photo`) store **public URLs**, not base64
- Old books (pre-migration) may still have base64 in those columns — backward compat maintained

```javascript
// New helper — DO NOT CHANGE
async function uploadImageToStorage(bookId, imageName, base64data) {
  // Strips data:image/jpeg;base64, prefix → Buffer → uploads to "book-images" bucket
  // Returns public URL. Throws on error.
}
```

### getBookLight vs getBook
- `getBook(bookId)` — `SELECT *` — returns all fields including image URLs — use for delivery/reader
- `getBookLight(bookId)` — excludes `cover_image, full_images, cropped_photo, original_photo, preview_images` — use for metadata-only reads (email decisions, auth checks)
- Main GET `/api/books/:id` uses `getBook()` so frontend sees image URLs (no frontend changes needed)

### Fallback behavior
- If Storage upload fails, `uploadImageToStorage` throws and the catch block falls back to saving base64 in DB
- This ensures book generation never fails due to a Storage error

---

## Key Endpoints
| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/books/create` | POST | Creates book, uploads user photos to Storage |
| `/api/books/:id/generate-full` | POST | Full pipeline — background IIFE, returns 200 immediately |
| `/api/books/:id` | GET | Fetch full book including image URLs — used by all pages |
| `/api/books/:id/unlock` | POST | Manual unlock — admin JWT only (owner ruling 2026-12-15); atomic claim, replay sends no emails |
| `/api/books/:id/resend-email` | POST | Resend book ready link |
| `/api/books/:id/update-photo` | POST | Update cropped photo — uploads to Storage |
| `/api/books/:id/print-pdf` | POST | Print PDF generation (admin token) — `feature/print-pdf` branch |
| `/webhooks/shopify` | POST | orders/paid → unlock book → send emails (ACTIVE) |
| `/webhooks/lemonsqueezy` | POST | Legacy — verify sig (raw body HMAC) → unlock → emails |
| `/webhooks/gumroad` | POST | Legacy — form-urlencoded; bookId from `referrer` field |
| `/api/contact` | POST | Contact form |

---

## Image Generation Rules (gpt-image-1)
- Cover + page images: NEVER render text inside the image
- Cover prompt must include: "NO text, letters, words, numbers, or writing of any kind rendered inside the image" + "NO captions, titles, subtitles, labels, or book title text on the image"
- Page prompt must include same rule + "NO captions, labels, speech bubbles"
- Character prompts end with: "This is the SAME child that must appear identically in every illustration"
- `buildCharacterPromptCore()` has LOCKED CHILD CHARACTER header + 6-rule CONSISTENCY RULES block
- **Character consistency is the product's supreme principle — never compromise it.**

---

## ⚠️ INFRASTRUCTURE — Requires Manual Action
These cannot be fixed in code — need dashboard access:
1. **Supabase paused** — if the DB returns 522/connection timeout, go to supabase.com → project → click "Resume".
2. **Supabase Storage bucket** — `book-images` bucket must exist and be **Public**.
3. **Railway DNS** — if lifebooksil.com / app.lifebooksil.com is unreachable, go to Railway → Settings → Domains and verify the custom domain mapping is active.

## Future Cards — Not Blocking
- **Dedication screen + one dedication field** (owner requirement 2026-12-15). When the dedication screen is built: ONE dedication field in the DB, read by BOTH the digital PDF (`delivery.html` — today's generic text at the dedication page is the fallback) and the print track (`print-pdf-generator.cjs` dedication page), with fallback to the generic gender-safe text ("ספר זה נכתב במיוחד עבור / {שם} / שכל הרפתקה מתחילה ממך"). Never two fields, never one track reading and the other not.
- **Barcode / ISBN on the back cover** (opened 2026-08-30). Bookpod's sample cover carries one; ours does not, and from Ariel's book we know the barcode is the author's responsibility, not theirs. The proof copy deliberately ships without one. To settle later: is a barcode required at all for a personalised, non-retail product, and if so what goes in it (ISBN? an internal order code?).
- **"הספר בדרך" email + shipment tracking** (opened 2026-09-06, not urgent — after the proof copy arrives). Bookpod confirmed in writing that a tracking API exists and that an automatic email is sent, but gave no endpoint and no response shape; their own WordPress plugin uses neither. Two things to settle with them: the tracking API details, and **who their automatic email goes to** — we send the customer's own address in `shippingDetails`, so it may reach her directly, in Bookpod's name. Build our email only after that answer, or she gets two mails for one event. Working timings from them, **never to be promised to a customer**: printing 1–2 working days, shipping 3–5, no commitment. See LIFEBOOK_SPEC.md §5.
- **Does "cinematic lighting" in the style prompt make the books dark at source?** (opened 2026-11-16, after measuring two print proofs). The printed books are dark for two reasons that stack, and only one of them is a print problem. The illustrations are *already* dark before any print step: across the 12 pages of `1b0bf073` mean luminance runs 45–104 where a children's illustration would sit at 140–170, and 16–75% of each page is below luminance 60. The suspect is the `soft3d` style text at `server.js:69` — "soft **cinematic** studio lighting", "**depth of field**", "looks like a **frame from a high-quality animated movie**". Those are low-key, high-contrast cues; `"pixar 3d"` maps to `soft3d` (`:115-124`), so every Pixar-3D book inherits them. **This is a hypothesis, not a finding** — nobody has run the control. The test: generate the same book twice at production temperature, changing only that phrase (e.g. "bright, evenly lit, high-key"), and compare mean luminance and shadow mass per page. One variable, one line, with the two rendered prompts diffed to prove it — the discipline recorded in the story-prompt work. Do not touch the style string before that measurement: it is the character-consistency path, and the supreme principle sits on it. Fixing the source would also shrink how much gamma the print side needs.
- **Print station: approved orders vanish from the list** (opened 2026-09-06). `listPendingPrintOrders()` filters on `status = awaiting_admin_approval`, so a card disappears the moment it is approved. Wanted: a "sent to print" tab keeping the card visible with its Bookpod ids, the date, and a link to `https://dash.bookpod.co.il/dashboard/fullorder/{order_no}`.

## English Is Not Supported In Print (audited 2026-09-22)
The digital engine is bilingual — story generation, the viewer and every email branch on `language`. **The print engine is not.** `print-pdf/print-pdf-generator.cjs` selects `language` from the DB (`:201`) and then never reads it again in 2,545 lines: zero branches. An English book used to generate a *successful* PDF with Hebrew furniture around English text, and nothing in the log said so.

**Now guarded:** `fetchBook()` throws on any `language !== 'he'`. It sits in `fetchBook` rather than in `generatePrintPDF` on purpose — both `generatePrintPDF` (`:1834`) and `generateCoverPDF` (`:2241`) fetch through it, so one check covers the content PDF and the cover. A silent defect is now a loud stop in the approval station, before a credit is spent.

**What real English demand would require** (none today — 188 Hebrew books vs 1 unpaid English one):
1. Translate the six hardcoded Hebrew strings: `:110` (filler line), `:1722-1723` (title/subtitle fallbacks), `:1806-1807` (closing page), `:2445` (back cover dedication).
2. Handle direction — `ctx.direction = 'rtl'` is unconditional in five places (`:1411, :1476, :1693, :2379, :2439`), and the binding order (odd page = LEFT) is hardcoded for Hebrew.
3. Choose a Latin face. Frank Ruhl Libre is a Hebrew serif; English story text (`:1475`) and the cover (`:2385, :2390`) would silently fall back to Arial, losing the approved typography.

Note `punctuationWrap()` (`:1134`) is already language-agnostic — it measures widths and breaks on punctuation. It needs no work.

Line numbers above are post-guard (file is 2,545 lines). Trust the strings and the function names over the numbers — the numbers move with every edit.

## Known Bugs — Open
- **Stale square-format cache can silently resurrect the retired format** (found 2026-11-16 while choosing a source book for the brightness test). `generatePrintPDF` STEP 3 reuses `debug/{bookId}/page-*-wide.jpg` whenever the file exists (`:1975-1976`), and STEP 4 does the same for the upscales. Three books still carry cache written **before** the 2026-08-24 switch to 19×28.5: `5cde1a83`, `f79ec765`, `cd89c3cd` — their `wide.jpg` is 1024×1024 and their `wide-upscaled.png` is 4096×4096, i.e. the square-as-canvas contract that LIFEBOOK_SPEC.md §3 retired. Re-running print generation on any of those three today produces a square-sourced file **with no warning in the log**, because the cache hit is reported as a success. The cache key is the filename only; it carries no record of the geometry it was built under. Until that is fixed, delete the book's debug folder before regenerating any book last processed before 2026-08-24.
- **The cover gets no print-brightness compensation at all** (found 2026-11-16). `printBrighten()` (`:985`) is called exactly twice, both inside `generatePrintPDF` — `:2053` for the illustration page and `:2058` for the text background. `generateCoverPDF` (`:2241`) never calls it. So the interior carries a +5% lift and the cover carries none, and the two are printed on the same paper from the same source image. Whatever brightness level is chosen from the test book, **the decision has to state explicitly whether the cover is included** — otherwise the cover stays at the old level and will not match the pages behind it.
- **Unregistered font stack — affects Hebrew too** (found 2026-09-22 during the English audit, not caused by it). Five sites ask for `Arial Unicode MS, Arial, sans-serif` — `:1410`, `:1697` (frame pages) and `:2444, :2447, :2453` (back cover). **None of the three faces is registered** via `registerFont`, and node-canvas has no system-font fallback, so each machine picks its own default. This is the same root cause as the frame-page typography card below — recorded here because the audit pinned the exact lines.
- **Frame-page typography is not under our control** (opened 2026-08-26, owner: verify on the printed proof first).
  `renderFramePagePng` in `print-pdf/print-pdf-generator.cjs` sets `ctx.font = '...px Arial Unicode MS, Arial, sans-serif'`. **None of those three is registered** via `registerFont`, and node-canvas has no system-font fallback — so every machine falls back to its own default: Railway picks one face, a local Mac picks another. The dedication title renders visibly heavier in the Railway-produced PDF than in a local render of the same code. This is why the same file must always be produced on Railway, never locally.
  Affects the dedication page, the filler pages, the closing page and the back cover — not the story spreads, which use `renderHebrewTextPng` with the registered Frank Ruhl Libre.
  **Deliberately not fixed before the first print run**, by owner decision: judge the actual result on the physical proof, then decide whether to pin the frame pages to Assistant/Frank Ruhl Libre.

---

## File Structure
```
server.js · CLAUDE.md · LIFEBOOK_SPEC.md · package.json
print-pdf/            ← print track module (feature/print-pdf branch): code, debug/, output/
public/
  index.html       ← landing page, "12-page storybook"
  wizard.html/js   ← child name, age, gender, story idea, photo upload
  crop.html/js     ← circle crop, zoom, → fires generate-full, → preview.html
  preview.html     ← step tracker loading screen → checkout
  checkout.html/js ← Shopify checkout
  delivery.html    ← book viewer + PDF download (jsPDF + Heebo for Hebrew)
  reader.html/js   ← full page-flip reader
  open-book.js     ← legacy; if bookId → redirect delivery.html
  contact.html     ← contact form
  terms.html       ← Refund + Privacy + General Terms
  404.html · accessibility.js · styles.css
  js/state.js · assets/branding/
```

---

## Bugs Fixed History
1. ✅ Supabase NANO crash (20MB+ DB rows) → images moved to Supabase Storage bucket "book-images"
2. ✅ setup.js legacy flow
3. ✅ Stripe webhook 21% errors
4. ✅ PDF emoji garbage → geometric shapes
5. ✅ Logo SVG viewBox
6. ✅ SyntaxError crashes
7. ✅ Cover + pages 0,1 parallel
8. ✅ Each image saves immediately
9. ✅ updateBookField not defined
10. ✅ insertBook had .select()
11. ✅ characterReference/generatedBook used updateBook → fixed to updateBookField
12. ✅ Stripe removed, LemonSqueezy integrated (checkout + webhook)
13. ✅ preview.html Hebrew text → English
14. ✅ crop.js mobile stuck — inline status, createRes.ok check, no alert()
15. ✅ delivery.html PDF null crash — null guards on book + book.generatedBook + fresh
16. ✅ Cover/page AI text bleed — strong NO TEXT rules in all prompts
17. ✅ Character consistency — LOCKED CHILD CHARACTER + 6-rule CONSISTENCY RULES block
18. ✅ "16 pages" → "12 pages" everywhere (server.js, index.html, preview.html, delivery.html)
19. ✅ "Stripe encrypted" → "Secure payment" everywhere (checkout.html, preview.html, index.html)
20. ✅ success.html: openBtn wired to reader.html → fixed to delivery.html
21. ✅ success.html: polled 10×2s (20s) → 30×2s (60s)
22. ✅ success.html: after 60s timeout → redirect to delivery.html (not checkout)
23. ✅ success.html: removed session_id param + unlockBook() auto-fire (Stripe leftover)
24. ✅ server.js webhook: CRITICAL — was using updateBook() (has .select() → Supabase timeout) → fixed to updateBookField()
25. ✅ server.js webhook: accept both x-signature AND x-lemonsqueezy-signature headers
26. ✅ server.js webhook: added 20 detailed console.log lines at every step for Railway log debugging
27. ✅ server.js checkout: added [Checkout] logging — bookId, env vars, redirect URL, LS response
28. ✅ success.html: removed session_id param + unlockBook() auto-fire (Stripe leftover, was calling /unlock without payment verification)
29. ✅ success.html: openBtn wired to reader.html → fixed to delivery.html
30. ✅ success.html: poll 10×2s (20s) → 30×2s (60s)
31. ✅ success.html: after 60s timeout → show "Payment confirmed — opening your book..." then redirect to delivery.html after 2.5s (never goes to checkout)
32. ✅ package.json: removed stripe dependency (was still installed despite full Stripe removal)
33. ✅ contact.html: removed mix-blend-mode:multiply from logo (was making logo invisible), fixed height 36px → 54px
34. ✅ wizard.html, cover.html, reader.html, setup.html, open-book.html: logo height 40px/44px → 54px (matches spec)
35. ✅ success.js: orphaned legacy file with Shopify references + reader.html redirect — gutted, now empty stub
36. ✅ cover.js: redirected to generate.html (legacy) → wizard.html
37. ✅ server.js generate-images endpoint: MIME type data:image/png → data:image/jpeg
38. ✅ CRITICAL ARCHITECTURE: images moved from Supabase DB (base64, 20MB+ rows) to Supabase Storage (URLs) — added uploadImageToStorage() helper, all generate-full image saves now upload to Storage with base64 fallback
39. ✅ /api/books/create: croppedPhoto + originalPhoto uploaded to Storage before DB insert (reduces row size immediately)
40. ✅ /api/books/:id/update-photo: photo uploaded to Storage before DB save
41. ✅ server.js getBookLight(): lightweight DB fetch excluding image columns — used for email-only reads in generate-full STEP 5 and available for metadata-only reads elsewhere
42. ✅ LemonSqueezy webhook 400 fix: express.json() now explicitly skips all /webhooks/ routes so raw buffer is guaranteed intact for HMAC-SHA256 signature verification
43. ✅ generate-full image hang: added `generatePageImageWithRetry()` — 2 retries + 90s timeout per attempt for all page images (pages 0-11); cover also wrapped with 90s timeout; pipeline always reaches STEP 5 even if individual pages fail
44. ✅ generate-full STEP 5 email: improved console.log at every sub-step; always runs after all batches regardless of page failures
45. ✅ success.html title: polling loop now updates title/cover/meta on every poll iteration
46. ✅ terms.html created: Refund + Privacy + General Terms — matches design system
47. ✅ index.html footer: added "Terms & Privacy" link to terms.html
48. ✅ book-ready email never sent — BUG FIX 1: webhook allDone threshold now allows up to 2 image failures (pages.length - 2, min 1)
49. ✅ book-ready email never sent — BUG FIX 2: webhook now extracts payer email from webhook payload and saves to customerEmail
50. ✅ preview.html cover image never shown (mobile Safari): fixed `!coverImage.src` (returns page URL when no src) → `coverImage.getAttribute('src') !== b.coverImage`
51. ✅ preview.html payBtn never enabled: was requiring hasCover && has2Imgs; fixed to enable on hasCover alone
52. ✅ delivery.html PDF redesign: professional layout, Layout A (odd) + Layout B (even) + cover + back cover; loadB64 canvas helper for Storage URLs
53. ✅ Shopify integrated as active payment provider: checkout via cart permalink, orders/paid webhook, post-payment unlock + email
54. ✅ Email unified: lifebooks@lifebooksil.com everywhere (server.js, checkout.html, terms.html, contact.html)
55. ✅ Gumroad webhook added: POST /webhooks/gumroad — form-urlencoded, bookId from referrer field, unlocks book + sends emails
56. ✅ Hebrew PDF fix: delivery.html Heebo font changed from variable font (Heebo[wght].ttf) to static (static/Heebo-Regular.ttf) — jsPDF cannot parse variable fonts, causing Hebrew to render as boxes
57. ✅ Hebrew detection improved: server.js generate-full now checks childName OR storyIdea for Hebrew characters (previously only childName)
58. ✅ PDF filename Hebrew fix: Hebrew child names (all converted to underscores) now fall back to bookId prefix instead of "___lifebook.pdf"
59. ✅ Timing logs added: generate-full logs elapsed time at each step (+Xs format) and language=Hebrew/English at start
60. ✅ preview.html totalPages fallback: was 16 → fixed to 12 (correct page count)
61. ✅ open-book.js: removed broken /api/order/:orderId call (Stripe legacy, endpoint never existed); now redirects directly to delivery.html; removed unused orderId param handling
62. ✅ Illustration style selection: DOM class bug caused style to always default to "Soft Storybook" — fixed; 4 style bugs total including character consistency regression
