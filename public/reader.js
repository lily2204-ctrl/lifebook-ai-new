const API_BASE = window.location.origin;

// ─── URL param ────────────────────────────────────────────────────────────────
function getUrlParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

const bookId = getUrlParam("bookId");

// ─── DOM refs ─────────────────────────────────────────────────────────────────
const readerTitle      = document.getElementById("readerTitle");
const readerSubtitle   = document.getElementById("readerSubtitle");
const readerPageBadge  = document.getElementById("readerPageBadge");
const readerImageWrap  = document.getElementById("readerImageWrap");
const readerPageText   = document.getElementById("readerPageText");
const readerPageCounter = document.getElementById("readerPageCounter");
const prevPageBtn      = document.getElementById("prevPageBtn");
const nextPageBtn      = document.getElementById("nextPageBtn");
const backToPreviewBtn = document.getElementById("backToPreviewBtn");
const readerBrandLogo  = document.getElementById("readerBrandLogo");

if (readerBrandLogo) {
  readerBrandLogo.addEventListener("error", () => { readerBrandLogo.style.display = "none"; });
}

let book = null;
let pages = [];
let fullImages = [];
let currentPageIndex = 0;

// ─── Load book from API ───────────────────────────────────────────────────────
async function loadBook() {
  if (!bookId) {
    throw new Error("Missing bookId in URL");
  }

  const res = await fetch(`${API_BASE}/api/books/${encodeURIComponent(bookId)}`);
  const data = await res.json();

  if (!res.ok) throw new Error(data.message || "Failed to load book");
  return data.book;
}

// ─── Get image for a page — stored only ──────────────────────────────────────
// The reader used to have a third branch: if a page had no stored image it
// POSTed to /generate-image and drew one on the spot from
// characterPromptCore — words, with no reference photo. That is a breach of
// both supreme illustration laws (LIFEBOOK_SPEC.md §1א): law 1.2, because it
// produced an illustration without the photo, and law 1.3, because it built
// the child out of an appearance description. It was also the only one of the
// photo-free routes a customer could reach by herself. Removed 2026-12-02
// together with the endpoint it called.
//
// A page with no image is now simply reported as missing. Under law 1.2 a book
// in that state is a failed book and should never have been delivered — the
// right fix is POST /api/books/:id/regenerate-page, not an unlike child drawn
// quietly in the browser.
async function getPageImage(index) {
  // 1. Use fullImages stored in Supabase if available
  if (Array.isArray(fullImages) && fullImages[index]) {
    const stored = fullImages[index];
    // Handle both base64 strings and data URLs
    if (stored.startsWith("data:")) return stored;
    return `data:image/png;base64,${stored}`;
  }

  // 2. Check previewImages as fallback (may be lower quality but works)
  const previewImages = book.previewImages || [];
  if (Array.isArray(previewImages) && previewImages[index]) {
    const preview = previewImages[index];
    if (preview.startsWith("data:")) return preview;
    return `data:image/png;base64,${preview}`;
  }

  throw new Error(`No illustration stored for page ${index + 1}`);
}

// ─── Render the current page ──────────────────────────────────────────────────
async function renderCurrentPage() {
  const page = pages[currentPageIndex];
  const pageNumber = currentPageIndex + 1;

  if (readerPageBadge)   readerPageBadge.textContent = `Page ${pageNumber}`;
  if (readerPageCounter) readerPageCounter.textContent = `Page ${pageNumber} of ${pages.length}`;
  if (readerPageText)    readerPageText.textContent = page?.text || "";

  if (prevPageBtn) {
    prevPageBtn.disabled = currentPageIndex === 0;
    prevPageBtn.style.opacity = currentPageIndex === 0 ? "0.55" : "1";
  }

  if (nextPageBtn) {
    nextPageBtn.textContent = currentPageIndex === pages.length - 1 ? "Finish" : "Next →";
  }

  if (readerImageWrap) {
    readerImageWrap.innerHTML = `<div class="reader-image-loading">Loading illustration for page ${pageNumber}…</div>`;
  }

  try {
    const imageSrc = await getPageImage(currentPageIndex);

    if (readerImageWrap) {
      readerImageWrap.innerHTML = `
        <img class="reader-image" src="${imageSrc}" alt="Illustration for page ${pageNumber}" />
      `;
    }
  } catch (err) {
    console.error(`Page ${pageNumber} image error:`, err);
    if (readerImageWrap) {
      readerImageWrap.innerHTML = `
        <div class="reader-image-error">
          Could not load illustration for page ${pageNumber}.
        </div>
      `;
    }
  }
}

// ─── Navigation ───────────────────────────────────────────────────────────────
prevPageBtn?.addEventListener("click", async () => {
  if (currentPageIndex === 0) return;
  currentPageIndex -= 1;
  await renderCurrentPage();
});

nextPageBtn?.addEventListener("click", async () => {
  if (currentPageIndex < pages.length - 1) {
    currentPageIndex += 1;
    await renderCurrentPage();
    return;
  }
  // Last page done
  window.location.href = `delivery.html?bookId=${encodeURIComponent(bookId)}`;
});

backToPreviewBtn?.addEventListener("click", () => {
  window.location.href = bookId
    ? `preview.html?bookId=${encodeURIComponent(bookId)}`
    : "preview.html";
});

// ─── Main ─────────────────────────────────────────────────────────────────────
(async () => {
  try {
    if (!bookId) {
      alert("Missing bookId. Please return to checkout.");
      window.location.href = "wizard.html";
      return;
    }

    book = await loadBook();

    // Verify purchase is unlocked
    if (!book.purchaseUnlocked) {
      alert("This book has not been purchased yet. Please complete checkout first.");
      window.location.href = `checkout.html?bookId=${encodeURIComponent(bookId)}`;
      return;
    }

    pages = book.generatedBook?.pages || [];
    fullImages = book.fullImages || [];

    if (pages.length === 0) {
      alert("This book has no pages. Please go back and try again.");
      window.location.href = `preview.html?bookId=${encodeURIComponent(bookId)}`;
      return;
    }

    if (readerTitle)    readerTitle.textContent    = book.generatedBook?.title    || "Your Magical Adventure";
    if (readerSubtitle) readerSubtitle.textContent = book.generatedBook?.subtitle || "A story where you are the hero";

    await renderCurrentPage();
  } catch (err) {
    console.error("Reader init error:", err);
    if (readerImageWrap) {
      readerImageWrap.innerHTML = `<div class="reader-image-error">${err.message || "Failed to load book."}</div>`;
    }
  }
})();
