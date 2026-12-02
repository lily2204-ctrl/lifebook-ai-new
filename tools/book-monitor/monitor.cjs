#!/usr/bin/env node
/**
 * book-monitor — a local-only dashboard for the books that exist right now.
 *
 *   npm run books          → http://127.0.0.1:8123
 *
 * What it is for: seeing every book at a glance (date, child, cover, size,
 * generation status, payment status), watching storage and database occupancy
 * against the Supabase free-plan limits, and exporting a marked list of book
 * ids to act on.
 *
 * Four properties this tool is built to keep. They are the reason it lives
 * outside server.js rather than as another admin page:
 *
 *  1. LOCAL ONLY. It is a separate process that server.js never requires, and
 *     it binds to 127.0.0.1 explicitly — not 0.0.0.0. Even if the public site
 *     is running on this machine, nothing off-machine can reach this port.
 *     There is no auth because there is no remote attack surface to protect.
 *
 *  2. READ-ONLY. It cannot delete or change anything, and not merely by
 *     convention: the Supabase client is captured inside readOnlyDb() and the
 *     only things handed back are a select and a storage-list. Nothing in this
 *     file can reach .delete(), .update() or .insert(). Marking books produces
 *     a text list and stops there — acting on that list is a separate,
 *     deliberate step.
 *
 *  3. NO SECRETS AND NO CUSTOMER DATA IN THE SOURCE. Credentials come from the
 *     environment at run time. The key is never written into the page it
 *     serves. Book rows, names, emails and covers are fetched live and held in
 *     memory; the only thing written to disk is a cover thumbnail, and that
 *     goes to ~/Documents/lifebook-books, deliberately OUTSIDE the repository,
 *     so no customer image or address can ever be committed.
 *
 *  4. HONEST NUMBERS. Storage is measured by walking the bucket. The database
 *     figure is NOT the real Postgres size — supabase-js cannot ask for that
 *     without a server-side function — it is the summed byte length of the
 *     heavy columns, which is the part we control. The page says so rather
 *     than presenting an estimate as a measurement.
 */

'use strict';

const http = require('http');
const fs   = require('fs');
const path = require('path');
const os   = require('os');
const { createClient } = require('@supabase/supabase-js');
const { createCanvas, loadImage } = require('canvas');

const PORT   = Number(process.env.BOOK_MONITOR_PORT || 8123);
const HOST   = '127.0.0.1';
const BUCKET = 'book-images';

// Supabase free-plan ceilings, for the gauges at the top of the page.
const LIMIT_STORAGE_MB = 1024;
const LIMIT_DB_MB      = 500;

// Thumbnails live outside the repo on purpose — see property 3 above.
const OUT    = path.join(os.homedir(), 'Documents', 'lifebook-books');
const THUMBS = path.join(OUT, 'thumbs');

const MB  = 1024 * 1024;
// Two decimals under 10 MB. Since the images moved to Storage, a book's row is
// just a handful of URLs, and a one-decimal database figure reads as a flat
// 0.0 MB — which looks like a broken gauge rather than a small number.
const mb  = b => (b / MB < 10 ? (b / MB).toFixed(2) : (b / MB).toFixed(1));
const esc = s => String(s ?? '').replace(/[&<>"']/g, m =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));

// Columns that hold the bulk of a row. Summed to report database weight.
const HEAVY = ['cover_image', 'full_images', 'cropped_photo', 'original_photo',
               'preview_images', 'generated_book', 'character_reference'];

// Payment-side columns. All of these exist today.
const PAYMENT_COLS = ['payment_status', 'purchase_unlocked', 'selected_format', 'selected_price'];

// There is no generation-status column in the table today, so status is derived
// (see deriveStatus). If one is ever added under any of these names, it is
// picked up automatically and shown as reported rather than derived — which is
// what "show it when it exists" has to mean for a column that does not yet.
const STATUS_COL_CANDIDATES = ['generation_status', 'generation_error', 'status', 'failed_at'];

/**
 * The read-only seam. `sb` never escapes this function, so the rest of the file
 * is structurally incapable of writing. Replacing this is a visible, deliberate
 * edit — not something a later change can do by accident.
 */
function readOnlyDb(url, key) {
  const sb = createClient(url, key);
  return Object.freeze({
    // shape() may add .order/.range/.in/.eq — all read-side builders.
    select: (table, columns, shape = q => q) => shape(sb.from(table).select(columns)),
    listFolder: (prefix, opts) => sb.storage.from(BUCKET).list(prefix, opts),
  });
}

for (const v of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) {
  if (!process.env[v]) {
    console.error(`missing ${v} — run it as: npm run books  (which loads .env)`);
    process.exit(1);
  }
}
const db = readOnlyDb(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY);

// Owner-side addresses, so the page can flag a third-party email. Read from the
// environment because they are personal data and do not belong in the source.
// Unset is fine: the flag is simply not shown, rather than guessed at.
const OWNER_EMAILS = new Set(
  (process.env.BOOK_MONITOR_OWNER_EMAILS || '')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean)
);

// ---------------------------------------------------------------- data ------

// Which of the candidate status columns actually exist, found by selecting each
// alone: a missing column is an error, not an empty result. Probed in parallel
// and then cached — the schema cannot change while the process runs, and four
// sequential round trips cost ~1.9s of every page load.
let statusColsCache = null;
async function detectStatusColumns() {
  if (statusColsCache) return statusColsCache;
  const results = await Promise.all(STATUS_COL_CANDIDATES.map(async col => {
    const { error } = await db.select('books', col, q => q.limit(1));
    return error ? null : col;
  }));
  statusColsCache = results.filter(Boolean);
  console.log(`[books] status columns present: ${statusColsCache.length ? statusColsCache.join(', ') : '(none — status is derived)'}`);
  return statusColsCache;
}

// Walks the whole bucket. Sub-folders are walked in parallel: the listing is
// one network round trip per folder, and doing them in sequence was the single
// slowest part of a page load.
async function walkBucket() {
  const byTop = {};
  const add = (full, size) => {
    const top = full.split('/')[0];
    byTop[top] = byTop[top] || { bytes: 0, files: 0, pdfs: 0 };
    byTop[top].bytes += size;
    byTop[top].files += 1;
    if (full.toLowerCase().endsWith('.pdf')) byTop[top].pdfs += 1;
  };
  const walk = async (prefix) => {
    const subdirs = [];
    let offset = 0;
    for (;;) {
      const { data, error } = await db.listFolder(prefix, { limit: 1000, offset });
      if (error) throw new Error(`storage list ${prefix}: ${error.message}`);
      if (!data || !data.length) break;
      for (const e of data) {
        const full = prefix ? `${prefix}/${e.name}` : e.name;
        if (e.id === null) subdirs.push(full);
        else add(full, e.metadata?.size || 0);
      }
      if (data.length < 1000) break;
      offset += 1000;
    }
    await Promise.all(subdirs.map(walk));
  };
  await walk('');
  return byTop;
}

/**
 * No generation_status column exists, so classify from what the pipeline
 * actually leaves behind. Deliberately conservative: "ready" requires a cover
 * AND an illustration for every written page, because a book missing one page
 * is not ready to print or to send.
 */
function deriveStatus(r) {
  const gb    = r.generated_book || {};
  const pages = Array.isArray(gb.pages) ? gb.pages.length : 0;
  const imgs  = Array.isArray(r.full_images) ? r.full_images.filter(Boolean).length : 0;
  const cover = typeof r.cover_image === 'string' && r.cover_image.length > 0;

  let state, why;
  if (!pages && !imgs)            { state = 'failed';  why = 'אין טקסט ואין איורים'; }
  else if (!pages)                { state = 'failed';  why = 'אין טקסט'; }
  else if (!imgs)                 { state = 'failed';  why = `${pages} עמודי טקסט, 0 איורים`; }
  else if (!cover)                { state = 'partial'; why = 'אין עטיפה'; }
  else if (imgs < pages)          { state = 'partial'; why = `${imgs} מתוך ${pages} איורים`; }
  else                            { state = 'ready';   why = `${imgs}/${pages} + עטיפה`; }
  return { state, why, pages, images: imgs, cover, title: gb.title || null };
}

async function thumbFor(bookId, coverUrl) {
  const dest = path.join(THUMBS, `${bookId}.jpg`);
  if (fs.existsSync(dest)) return true;          // cached — no egress spent
  if (!coverUrl || !coverUrl.startsWith('http')) return false;
  try {
    const res = await fetch(coverUrl);
    if (!res.ok) return false;
    const img = await loadImage(Buffer.from(await res.arrayBuffer()));
    const W = 200, H = Math.round(img.height * (W / img.width));
    const c = createCanvas(W, H);
    c.getContext('2d').drawImage(img, 0, 0, W, H);
    fs.writeFileSync(dest, c.toBuffer('image/jpeg', { quality: 0.7 }));
    return true;
  } catch { return false; }
}

async function build() {
  fs.mkdirSync(THUMBS, { recursive: true });

  const statusCols = await detectStatusColumns();
  const base = ['book_id', 'created_at', 'child_name', 'child_age', 'child_gender',
                'customer_email', 'language', 'illustration_style', 'story_idea',
                ...PAYMENT_COLS, ...statusCols];

  const { data: light, error: lErr } =
    await db.select('books', base.join(', '), q => q.order('created_at', { ascending: false }));
  if (lErr) throw new Error(`books: ${lErr.message}`);

  const bucket = await walkBucket();

  // What the customer actually BOUGHT. books.selected_format is only what was
  // chosen in the wizard UI; the Shopify webhook records the purchased format on
  // print_orders and never writes it back to the book row. 1b0bf073 is the proof:
  // its book row says "digital" while it was a bundle that was really printed.
  const { data: pOrders } = await db.select('print_orders',
    'book_id, format, status, bookpod_order_id, created_at',
    q => q.order('created_at', { ascending: false }));
  const orderByBook = new Map();
  for (const o of (pOrders || [])) if (!orderByBook.has(o.book_id)) orderByBook.set(o.book_id, o);

  // Heavy columns in small batches — these rows can be megabytes each.
  const heavy = {};
  for (let i = 0; i < light.length; i += 4) {
    const ids = light.slice(i, i + 4).map(r => r.book_id);
    const { data, error } = await db.select('books', ['book_id', ...HEAVY].join(', '), q => q.in('book_id', ids));
    if (error || !data) continue;
    for (const r of data) {
      let bytes = 0, b64 = false;
      for (const k of HEAVY) {
        const v = r[k];
        if (v == null) continue;
        const s = typeof v === 'string' ? v : JSON.stringify(v);
        bytes += s.length;
        if (s.includes('base64,')) b64 = true;
      }
      const coverUrl = typeof r.cover_image === 'string' && r.cover_image.startsWith('http') ? r.cover_image : null;
      heavy[r.book_id] = { bytes, b64, coverUrl, ...deriveStatus(r) };
    }
  }

  const rows = [];
  for (const r of light) {
    const h  = heavy[r.book_id] || { bytes: 0, b64: false, state: 'failed', why: 'לא נקרא', pages: 0, images: 0, title: null };
    const st = bucket[r.book_id] || { bytes: 0, files: 0, pdfs: 0 };
    const ord = orderByBook.get(r.book_id) || null;
    const email = r.customer_email || '';
    rows.push({
      id: r.book_id,
      i8: r.book_id.slice(0, 8),
      date: (r.created_at || '').slice(0, 10),
      name: r.child_name || '',
      age: r.child_age || '',
      email,
      // Only meaningful when the owner list is configured; otherwise never shown.
      external: OWNER_EMAILS.size > 0 && !!email && !OWNER_EMAILS.has(email.toLowerCase()),
      lang: r.language || '',
      style: r.illustration_style || '',
      idea: (r.story_idea || '').slice(0, 140),
      title: h.title || '',
      state: h.state, why: h.why, pages: h.pages, images: h.images,
      db: h.bytes, b64: h.b64,
      storage: st.bytes, files: st.files, pdfs: st.pdfs,
      paid: r.payment_status === 'paid',
      paymentStatus: r.payment_status || '',
      unlocked: r.purchase_unlocked === true,
      // What was chosen in the wizard, kept separate from what was bought.
      pickedFormat: r.selected_format || '',
      price: r.selected_price || '',
      boughtFormat: ord ? ord.format : '',
      printStatus: ord ? ord.status : '',
      bookpodOrder: ord ? (ord.bookpod_order_id || '') : '',
      // Whatever status column exists, verbatim. Empty object when none do.
      reported: Object.fromEntries(statusCols.map(c => [c, r[c] ?? null])),
      thumb: null,
    });
  }

  // Thumbnails, from the cover URL already captured in the heavy read — never a
  // second query per book.
  for (const row of rows) {
    if (await thumbFor(row.id, heavy[row.id]?.coverUrl)) row.thumb = `thumbs/${row.id}.jpg`;
  }

  // Folders in the bucket with no surviving book row — leftovers worth seeing.
  const known = new Set(rows.map(r => r.id));
  const orphans = Object.entries(bucket)
    .filter(([top]) => !known.has(top))
    .map(([top, v]) => ({ id: top, bytes: v.bytes, files: v.files }));

  return {
    rows, orphans, statusCols,
    ownerEmailsConfigured: OWNER_EMAILS.size > 0,
    totalStorage: Object.values(bucket).reduce((s, v) => s + v.bytes, 0),
    totalDb: rows.reduce((s, r) => s + r.db, 0),
    builtAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------- page ------

function page(d) {
  const stPct = (d.totalStorage / MB / LIMIT_STORAGE_MB) * 100;
  const dbPct = (d.totalDb / MB / LIMIT_DB_MB) * 100;
  const gauge = (label, used, limit, pct, note) => `
    <div class="g">
      <div class="gl">${esc(label)} <b>${mb(used)} MB</b> <span class="gm">מתוך ${limit} MB</span>
        <span class="gp ${pct > 90 ? 'bad' : pct > 70 ? 'warn' : 'ok'}">${pct.toFixed(1)}%</span></div>
      <div class="gb"><i class="${pct > 90 ? 'bad' : pct > 70 ? 'warn' : 'ok'}" style="width:${Math.min(100, pct).toFixed(2)}%"></i></div>
      ${note ? `<div class="gn">${esc(note)}</div>` : ''}
    </div>`;

  const statusNote = d.statusCols.length
    ? `עמודות סטטוס שנמצאו במסד: ${d.statusCols.join(', ')} — מוצגות כפי שהן.`
    : 'אין עמודת סטטוס־יצירה במסד, לכן הסטטוס מחושב ממה שהצינור השאיר (טקסט, איורים, עטיפה). אם תתווסף עמודה כזו, היא תוצג כאן אוטומטית.';

  return `<!doctype html>
<html lang="he"><head><meta charset="utf-8"><title>Lifebook — מעקב ספרים</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>
 body{font-family:-apple-system,"Assistant",Arial,sans-serif;margin:0;background:#f6f7f9;color:#1b1b1b}
 header{position:sticky;top:0;background:#fff;border-bottom:2px solid #d8dce3;padding:14px 20px;z-index:10;box-shadow:0 2px 8px rgba(0,0,0,.06)}
 h1{margin:0 0 4px;font-size:19px}
 .sub{font-size:12px;color:#667}
 .gauges{display:flex;gap:18px;flex-wrap:wrap;margin:10px 0 4px}
 .g{min-width:270px;flex:1}
 .gl{font-size:12.5px;margin-bottom:4px}
 .gm{color:#777}
 .gp{float:left;font-weight:700}
 .gp.ok{color:#216e39}.gp.warn{color:#8a4b00}.gp.bad{color:#922b21}
 .gb{height:9px;background:#e7eaef;border-radius:5px;overflow:hidden}
 .gb i{display:block;height:100%;border-radius:5px}
 .gb i.ok{background:#2e9e52}.gb i.warn{background:#e8a33d}.gb i.bad{background:#c0392b}
 .gn{font-size:10.5px;color:#777;margin-top:3px}
 .bar{margin-top:10px;display:flex;gap:8px;flex-wrap:wrap;align-items:center}
 button{font:inherit;padding:7px 13px;border:1px solid #b9c0cc;background:#fff;border-radius:7px;cursor:pointer}
 button:hover{background:#eef1f6}
 button.primary{background:#1a5276;color:#fff;border-color:#1a5276;font-weight:600}
 .live{font-size:13px;font-weight:700;padding:5px 11px;background:#fff4e5;border:1px solid #f0c48a;border-radius:7px}
 .ro{font-size:11.5px;background:#eef6ef;border:1px solid #a9ceb4;color:#215c2d;padding:5px 11px;border-radius:7px}
 .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:12px;padding:16px 20px 60px}
 .card{background:#fff;border:1px solid #dfe3ea;border-radius:10px;padding:10px;position:relative}
 .card.del{background:#fff1f1;border-color:#e59393}
 .card.ext{box-shadow:inset 4px 0 0 #c0392b}
 .thumb{width:74px;height:110px;flex:0 0 74px;border-radius:5px;object-fit:cover;background:#e7eaef;display:flex;align-items:center;justify-content:center;font-size:9px;color:#8a919d;text-align:center}
 .meta{font-size:11.5px;line-height:1.55;min-width:0;flex:1}
 .meta b{font-size:12.5px}
 .id{font-family:ui-monospace,Menlo,monospace;font-size:10.5px;color:#666}
 .tag{display:inline-block;font-size:9.5px;padding:1px 5px;border-radius:9px;margin:1px 2px 1px 0;background:#eceff4;color:#333}
 .tag.ready{background:#d6ecd9;color:#215c2d}
 .tag.partial{background:#ffe2c4;color:#8a4b00}
 .tag.failed{background:#fadbd8;color:#922b21}
 .tag.paid{background:#d5e8f7;color:#1a5276}
 .tag.e{background:#c0392b;color:#fff}
 .tag.b{background:#ffe2c4;color:#8a4b00}
 .cb{position:absolute;top:8px;left:8px;transform:scale(1.35);z-index:2}
 label.row{display:flex;gap:10px;cursor:pointer;padding-left:24px}
 textarea{width:100%;height:170px;font-family:ui-monospace,monospace;font-size:11px}
 dialog{max-width:720px;width:92%;border:none;border-radius:10px;padding:18px}
 .orph{margin:0 20px;padding:10px 12px;background:#fff8e5;border:1px solid #e8c98a;border-radius:8px;font-size:12px}
</style></head><body dir="rtl">
<header>
  <h1>מעקב ספרים — ${d.rows.length} ספרים</h1>
  <div class="sub">נקרא מהמסד ב־${esc(d.builtAt.replace('T', ' ').slice(0, 19))} · רענון = טעינה מחדש של העמוד</div>
  <div class="gauges">
    ${gauge('אחסון', d.totalStorage, LIMIT_STORAGE_MB, stPct, 'נמדד בסריקת הדלי בפועל')}
    ${gauge('מסד נתונים', d.totalDb, LIMIT_DB_MB, dbPct, 'הערכה: סכום אורך העמודות הכבדות, לא גודל Postgres האמיתי')}
  </div>
  <div class="bar">
    <span class="ro">קריאה בלבד — הכלי לא מוחק ולא משנה דבר</span>
    <button onclick="all(true)">סמן הכול</button>
    <button onclick="all(false)">נקה</button>
    <button onclick="markState('failed')">סמן את הנכשלים</button>
    <button onclick="markUnpaid()">סמן את מי שלא שולם</button>
    <button class="primary" onclick="exp()">הפק רשימה מסומנת</button>
    <span class="live" id="live"></span>
  </div>
  <div class="sub" style="margin-top:6px">${esc(statusNote)}</div>
  ${d.ownerEmailsConfigured ? '' : '<div class="sub">סימון «אימייל חיצוני» כבוי — להפעלה: BOOK_MONITOR_OWNER_EMAILS בקובץ .env</div>'}
</header>
${d.orphans.length ? `<div class="orph"><b>${d.orphans.length} תיקיות אחסון בלי שורת ספר</b> —
  ${d.orphans.map(o => `${esc(o.id.slice(0, 8))} (${o.files} קבצים, ${mb(o.bytes)} MB)`).join(' · ')}</div>` : ''}
<div class="grid" id="grid"></div>
<dialog id="dlg">
  <h3 style="margin:0 0 8px">הרשימה המסומנת</h3>
  <p style="font-size:13px;margin:0 0 8px">הכלי הזה לא מוחק. העתיקי את הטקסט ושלחי אותו בצ'אט כדי לפעול עליו.</p>
  <textarea id="outTa" readonly></textarea>
  <div style="margin-top:10px;display:flex;gap:8px;align-items:center">
    <button class="primary" onclick="copyIt()">העתק</button>
    <button onclick="document.getElementById('dlg').close()">סגור</button>
    <span id="copied" style="font-size:12px;color:#216e39"></span>
  </div>
</dialog>
<script>
const DATA = ${JSON.stringify(d.rows)};
// Same rule as the server-side formatter, so a card and the gauge above it can
// never disagree about the same number.
const mb = b => (b/1048576 < 10 ? (b/1048576).toFixed(2) : (b/1048576).toFixed(1));
const STATE_HE = { ready:'מוכן', partial:'חלקי', failed:'נכשל' };
function render(){
  document.getElementById('grid').innerHTML = DATA.map((r,i)=>{
    const tags = [
      '<span class="tag '+r.state+'">'+STATE_HE[r.state]+' · '+r.why+'</span>',
      r.paid ? '<span class="tag paid">שולם'+(r.price?' · '+r.price+'₪':'')+'</span>'
             : '<span class="tag">'+(r.paymentStatus||'ללא תשלום')+'</span>',
      // The purchased format wins over the wizard pick; show the pick only when
      // there is no order to contradict it.
      r.boughtFormat ? '<span class="tag paid">נרכש · '+r.boughtFormat+'</span>'
                     : (r.pickedFormat?'<span class="tag">נבחר · '+r.pickedFormat+'</span>':''),
      r.printStatus ? '<span class="tag '+(r.printStatus==='sent_to_bookpod'?'ready':'partial')+'">'+
          (r.printStatus==='sent_to_bookpod'?'נשלח לדפוס'+(r.bookpodOrder?' #'+r.bookpodOrder:''):'ממתין לאישור הדפסה')+'</span>' : '',
      r.unlocked ? '<span class="tag paid">נפתח</span>' : '',
      r.external ? '<span class="tag e">אימייל חיצוני</span>' : '',
      r.b64 ? '<span class="tag b">base64 במסד</span>' : '',
      r.pdfs ? '<span class="tag">'+r.pdfs+' קובצי הדפסה</span>' : '',
      r.lang && r.lang!=='he' ? '<span class="tag failed">'+r.lang+'</span>' : ''
    ].join('');
    const rep = Object.entries(r.reported||{}).filter(([,v])=>v!==null&&v!=='')
      .map(([k,v])=>'<span class="tag">'+k+'='+v+'</span>').join('');
    const th = r.thumb ? '<img class="thumb" src="'+r.thumb+'" loading="lazy">' : '<div class="thumb">אין<br>עטיפה</div>';
    return '<div class="card'+(r.external?' ext':'')+'" id="c'+i+'">'+
      '<input class="cb" type="checkbox" id="k'+i+'" onchange="upd()">'+
      '<label class="row" for="k'+i+'">'+th+
      '<div class="meta"><b>'+(r.name||'(ללא שם)')+'</b>'+(r.age?' · גיל '+r.age:'')+' · '+r.date+'<br>'+
      '<span class="id">'+r.i8+'</span><br>'+
      (r.title?'<span style="color:#555">'+r.title+'</span><br>':'')+
      (r.email?'<span style="color:#666;font-size:10.5px">'+r.email+'</span><br>'
              :'<span style="color:#999;font-size:10.5px">ללא אימייל</span><br>')+
      'אחסון '+mb(r.storage)+' MB ('+r.files+' קבצים) · מסד '+mb(r.db)+' MB<br>'+
      tags+rep+
      '</div></label></div>';
  }).join('');
}
function upd(){
  let n=0,st=0,db=0;
  DATA.forEach((r,i)=>{
    const on=document.getElementById('k'+i).checked;
    const c=document.getElementById('c'+i);
    c.className='card '+(on?'del':'')+(r.external?' ext':'');
    if(on){n++;st+=r.storage;db+=r.db;}
  });
  const totalSt=DATA.reduce((s,r)=>s+r.storage,0);
  document.getElementById('live').textContent = n
    ? n+' מסומנים → '+mb(st)+' MB אחסון, '+mb(db)+' MB מסד · יישארו '+(DATA.length-n)+' ספרים, '+mb(totalSt-st)+' MB'
    : 'לא סומן כלום';
}
function all(v){DATA.forEach((r,i)=>document.getElementById('k'+i).checked=v);upd();}
function markState(s){DATA.forEach((r,i)=>{if(r.state===s)document.getElementById('k'+i).checked=true;});upd();}
function markUnpaid(){DATA.forEach((r,i)=>{if(!r.paid)document.getElementById('k'+i).checked=true;});upd();}
function exp(){
  const sel=DATA.filter((r,i)=>document.getElementById('k'+i).checked);
  if(!sel.length){alert('לא סומן אף ספר.');return;}
  const st=sel.reduce((s,r)=>s+r.storage,0), db=sel.reduce((s,r)=>s+r.db,0);
  const txt='MARKED LIST — '+sel.length+' books — '+mb(st)+' MB storage + '+mb(db)+' MB db\\n'+
    sel.map(r=>r.id+'  # '+r.date+'  '+(r.name||'-')+'  '+r.state+'  '+(r.paid?'paid':'unpaid')+'  '+mb(r.storage)+'MB').join('\\n');
  document.getElementById('outTa').value=txt;
  document.getElementById('dlg').showModal();
}
function copyIt(){navigator.clipboard.writeText(document.getElementById('outTa').value);
  document.getElementById('copied').textContent='הועתק ✓';}
render(); upd();
</script></body></html>`;
}

// -------------------------------------------------------------- server ------

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === '/' || req.url.startsWith('/?')) {
      // Rebuilt per request, so a browser reload is a real refresh.
      const d = await build();
      const html = page(d);
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(html);
    }
    // Thumbnails only, and only by exact uuid — no path can be traversed.
    const m = req.url.match(/^\/thumbs\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.jpg$/);
    if (m) {
      const file = path.join(THUMBS, `${m[1]}.jpg`);
      if (fs.existsSync(file)) {
        res.writeHead(200, { 'content-type': 'image/jpeg', 'cache-control': 'max-age=3600' });
        return res.end(fs.readFileSync(file));
      }
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  } catch (e) {
    console.error('[books]', e.message);
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`failed: ${e.message}`);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`[books] http://${HOST}:${PORT}`);
  console.log(`[books] bound to ${HOST} only — unreachable from any other machine`);
  console.log(`[books] read-only: this tool cannot delete or change anything`);
  console.log(`[books] thumbnails cached in ${THUMBS} (outside the repo)`);
  console.log('[books] Ctrl-C to stop');
});
