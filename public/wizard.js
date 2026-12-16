import { clearBookData, getBookData, updateBookData } from "./js/state.js";

const openPhotoModal   = document.getElementById("openPhotoModal");
const photoModal       = document.getElementById("photoModal");
const closePhotoModal  = document.getElementById("closePhotoModal");
const goToSetupBtn     = document.getElementById("goToSetupBtn");
const cameraInput      = document.getElementById("cameraInput");
const galleryInput     = document.getElementById("galleryInput");
const photoCheckMsg    = document.getElementById("photoCheckMsg");

const childNameInput     = document.getElementById("childName");       // first name — goes into the story
const childFullNameInput = document.getElementById("childFullName");   // optional — record + future dedication only
const childAgeInput      = document.getElementById("childAge");
const childGenderInput   = document.getElementById("childGender");
const storyIdeaInput     = document.getElementById("storyIdea");
const customerEmailInput = document.getElementById("customerEmail");

const styleCards = document.querySelectorAll(".style-card");

var currentStyle = null;
function getSelectedStyle() {
  if (currentStyle) return currentStyle;
  var active = document.querySelector(".style-card.active");
  var stored = (typeof getBookData === "function" && (getBookData() || {}).illustrationStyle) || null;
  return (active && active.dataset.style) || stored || "Soft Storybook";
}

function saveSetupData() {
  return updateBookData({
    bookId:            "",
    childName:         (childNameInput     && childNameInput.value.trim())   || "",
    childFullName:     (childFullNameInput && childFullNameInput.value.trim()) || "",
    childAge:          (childAgeInput      && childAgeInput.value)           || "",
    childGender:       (childGenderInput   && childGenderInput.value)        || "",
    storyIdea:         (storyIdeaInput     && storyIdeaInput.value.trim())   || "",
    illustrationStyle: getSelectedStyle(),
    customerEmail:     (customerEmailInput && customerEmailInput.value.trim()) || ""
  });
}

function showError(msg) {
  var el = document.getElementById("wizardError");
  if (!el) return;
  el.textContent = "⚠️  " + msg;
  el.style.display = "block";
  setTimeout(function() { el.style.display = "none"; }, 4000);
}

function validateSetupData() {
  var childName   = (childNameInput   && childNameInput.value.trim())   || "";
  var childAge    = (childAgeInput    && childAgeInput.value)           || "";
  var childGender = (childGenderInput && childGenderInput.value)        || "";
  var storyIdea   = (storyIdeaInput   && storyIdeaInput.value.trim())   || "";

  if (!childName)   { showError(i18nT("errChildName"));    return false; }
  if (!childAge)    { showError(i18nT("errChildAge"));    return false; }
  if (!childGender) { showError(i18nT("errChildGender")); return false; }
  if (!storyIdea)   { showError(i18nT("errStoryIdea"));   return false; }
  return true;
}

function restoreSetupData() {
  var data = getBookData();
  if (data.childName     && childNameInput)     childNameInput.value     = data.childName;
  if (data.childFullName && childFullNameInput) childFullNameInput.value = data.childFullName;
  if (data.childAge      && childAgeInput)      childAgeInput.value      = data.childAge;
  if (data.childGender   && childGenderInput)   childGenderInput.value   = data.childGender;
  if (data.storyIdea     && storyIdeaInput)     storyIdeaInput.value     = data.storyIdea;
  if (data.customerEmail && customerEmailInput) customerEmailInput.value = data.customerEmail;

  var selectedStyle = data.illustrationStyle || "Soft Storybook";
  currentStyle = data.illustrationStyle || null;
  styleCards.forEach(function(card) {
    card.classList.toggle("active", card.dataset.style === selectedStyle);
  });
}

function bindStyleSelection() {
  styleCards.forEach(function(card) {
    card.addEventListener("click", function() {
      styleCards.forEach(function(c) { c.classList.remove("active"); });
      card.classList.add("active");
      currentStyle = card.dataset.style;
      saveSetupData();
    });
  });
}

// Photo-gate message inside the modal. Unlike showError it has NO timeout —
// a rejection carries a reason and a tip, and both must survive long enough
// to be read. It is cleared when the modal reopens or a new file is chosen.
function setPhotoCheckMsg(msg, isError) {
  if (!photoCheckMsg) return;
  if (!msg) { photoCheckMsg.style.display = "none"; photoCheckMsg.textContent = ""; return; }
  photoCheckMsg.textContent = msg;
  photoCheckMsg.style.display = "block";
  photoCheckMsg.style.background  = isError ? "rgba(200,60,60,0.08)"  : "rgba(200,146,42,0.10)";
  photoCheckMsg.style.borderColor = isError ? "rgba(200,60,60,0.25)"  : "rgba(200,146,42,0.35)";
  photoCheckMsg.style.color       = isError ? "#c03030" : "#8a6516";
}

function openModal() {
  setPhotoCheckMsg("");
  if (photoModal) photoModal.classList.remove("hidden");
}

function closeModal() {
  if (photoModal) photoModal.classList.add("hidden");
}

if (openPhotoModal) {
  openPhotoModal.addEventListener("click", function() {
    saveSetupData();
    openModal();
  });
}

if (closePhotoModal) {
  closePhotoModal.addEventListener("click", closeModal);
}

if (photoModal) {
  photoModal.addEventListener("click", function(e) {
    if (e.target === photoModal) closeModal();
  });
}

// Continue button — validates, then goes to crop if photo exists, else opens modal
if (goToSetupBtn) {
  goToSetupBtn.addEventListener("click", function() {
    if (!validateSetupData()) return;
    saveSetupData();

    var existing = getBookData();
    if (existing.originalPhoto) {
      window.location.href = "crop.html";
      return;
    }
    openModal();
  });
}

function fileToDataURL(file) {
  return new Promise(function(resolve, reject) {
    var reader = new FileReader();
    reader.onload  = function() { resolve(reader.result); };
    reader.onerror = function() { reject(new Error("Failed to read image file.")); };
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise(function(resolve, reject) {
    var img = new Image();
    img.onload  = function() { resolve(img); };
    img.onerror = function() { reject(new Error("Failed to load image.")); };
    img.src = src;
  });
}

async function compressImageDataUrl(dataUrl, maxDimension, quality) {
  if (maxDimension === undefined) maxDimension = 1200;
  if (quality === undefined) quality = 0.82;
  var img    = await loadImage(dataUrl);
  var width  = img.width;
  var height = img.height;
  var scale  = Math.min(1, maxDimension / Math.max(width, height));
  width  = Math.round(width  * scale);
  height = Math.round(height * scale);
  var canvas = document.createElement("canvas");
  canvas.width  = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", quality);
}

async function handleSelectedFile(file) {
  if (!file) return;

  var uploadTitle = openPhotoModal && openPhotoModal.querySelector(".upload-title");
  var prevTitle   = uploadTitle ? uploadTitle.textContent : "";
  if (openPhotoModal)  openPhotoModal.style.opacity = "0.6";
  if (uploadTitle)     uploadTitle.textContent       = "Loading...";

  function restoreIdle() {
    if (openPhotoModal) openPhotoModal.style.opacity = "1";
    if (uploadTitle)    uploadTitle.textContent      = prevTitle || "Add photo";
  }

  try {
    var rawDataUrl = await fileToDataURL(file);
    var compressed = await compressImageDataUrl(rawDataUrl, 1200, 0.82);

    // Fields are saved BEFORE the gate, so nothing typed is ever at risk —
    // a rejected photo returns to this same screen with everything intact.
    saveSetupData();

    // ── Photo gate (owner mandate 2026-12-14) ─────────────────────────────
    // The photo is judged HERE, at the moment of upload, before crop. Reject
    // = friendly message with the reason and a tip, same screen, re-upload in
    // the same modal. If the CHECK ITSELF fails → stop with "try again" —
    // never a silent pass.
    setPhotoCheckMsg("בודקים שהתמונה מתאימה לאיור הספר… זה לוקח כמה שניות.", false);
    var checkRes = null, check = null;
    try {
      checkRes = await fetch(window.location.origin + "/api/photo-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photo: compressed })
      });
      try { check = await checkRes.json(); } catch (e) {}
    } catch (e) {}

    if (!checkRes || !checkRes.ok || !check || check.status !== "ok") {
      restoreIdle();
      setPhotoCheckMsg((check && check.message) || "לא הצלחנו לבדוק את התמונה כרגע — נסו שוב בעוד רגע.", true);
      return;
    }
    if (check.pass !== true) {
      restoreIdle();
      setPhotoCheckMsg((check.message || "התמונה שהעליתם לא מתאימה לאיור הספר.") +
        " כל הפרטים שמילאתם נשמרו — פשוט בחרו כאן תמונה אחרת.", true);
      return;
    }
    setPhotoCheckMsg("");

    updateBookData({
      bookId:             "",
      originalPhoto:      compressed,
      croppedPhoto:       "",
      characterReference: null,
      generatedBook:      null,
      purchaseUnlocked:   false
    });

    closeModal();
    setTimeout(function() { window.location.href = "crop.html"; }, 150);

  } catch(error) {
    restoreIdle();
    showError(error.message || "Something went wrong loading the image.");
  }
}

if (cameraInput) {
  cameraInput.addEventListener("change", async function(e) {
    var file = e.target.files && e.target.files[0];
    await handleSelectedFile(file);
    e.target.value = "";
  });
}

if (galleryInput) {
  galleryInput.addEventListener("change", async function(e) {
    var file = e.target.files && e.target.files[0];
    await handleSelectedFile(file);
    e.target.value = "";
  });
}

document.addEventListener("DOMContentLoaded", function() {
  clearBookData();
  restoreSetupData();
  bindStyleSelection();
});
