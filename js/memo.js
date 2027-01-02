/*
 * ============================================================================
 * ক্যাশ মেমো খাতা ও ড্রাফট ম্যানেজমেন্ট (js/memo.js)
 * ============================================================================
 * এখানে মেমো খাতাগুলোর তালিকা (যেমন: ৯৫১–১০০০, ৯০১–৯৫০), ড্রাফট টেবিল,
 * কলাম দেখানো/লুকানো (Column Toggle), জুম কন্ট্রোল, স্মার্ট সার্চ (Fuzzy Search)
 * এবং মেমো এডিট/যোগ করার সব লজিক রাখা হয়েছে।
 *
 * কিছু গুরুত্বপূর্ণ আইটি (IT) শব্দের সহজ অর্থ:
 * - localStorage : ব্রাউজারের নিজস্ব স্টোরেজ, যেখানে পেজ রিফ্রেশ করলেও আপনার
 *                  ড্রাফট বা সেটিংস জমা থাকে।
 * - DOM (Document Object Model) : HTML পেজের প্রতিটি অংশ (বাটন, টেবিল, বক্স),
 *                  যাকে জাভাস্ক্রিপ্ট দিয়ে পরিবর্তন বা আপডেট করা হয়।
 * - JSON         : ডেটা সংরক্ষণ ও আদান-প্রদানের একটি সহজ টেক্সট ফরম্যাট।
 * - async / await: সার্ভার বা ফাইল থেকে ডেটা লোড হওয়া পর্যন্ত অপেক্ষা করার পদ্ধতি।
 * ============================================================================
 */

// মেমোর সব ড্রাফট সারি (Row) এখানে মেমোরিতে জমা থাকে
let memoDraftData = [];

// Supabase REST API কল করার শেয়ার্ড হেল্পার (core.js-এর sbRequest ব্যবহার করে)
async function supabaseFetch(path, opts = {}) {
    if (typeof sbRequest !== 'function') throw new Error('sbRequest not ready');
    const method = (opts.method || 'GET').toUpperCase();
    let body = null;
    if (opts.body !== undefined && opts.body !== null) {
        body = typeof opts.body === 'string' ? JSON.parse(opts.body) : opts.body;
    }
    return await sbRequest(path, method, body, opts.headers || {});
}
// মেমো নং অনুযায়ী Google Drive ছবির আইডি ম্যাপিং (আসল এবং স্ক্যান করা)
let memoImageMap = {};
let memoScannedImageMap = {};
// localStorage-এ ডেটা সেভ রাখার চাবি (Key) নাম
const MEMO_DRAFT_STORAGE_KEY = 'al_karim_memo_draft_v2';
const MEMO_HIDDEN_COLS_KEY = 'al_karim_memo_hidden_cols_v1';
const MEMO_DRAFT_COLUMNS = [
    { idx: 1, label: 'তারিখ' },
    { idx: 2, label: 'মেমো নং' },
    { idx: 3, label: 'পার্টির নাম' },
    { idx: 4, label: 'ঠিকানা' },
    { idx: 5, label: 'বিবরণ' },
    { idx: 6, label: 'কাপড়' },
    { idx: 7, label: 'সাইজ' },
    { idx: 8, label: 'মডেল নং' },
    { idx: 9, label: 'পরিমাণ' },
    { idx: 10, label: 'দর' },
    { idx: 11, label: 'টাকা' },
    { idx: 12, label: 'চেক' }
];
let memoHiddenCols = (() => {
    try { return JSON.parse(localStorage.getItem(MEMO_HIDDEN_COLS_KEY) || '[]'); } catch (e) { return []; }
})();

function renderMemoDraftColumnToggles() {
    const box = document.getElementById('memoDraftColToggles');
    if (!box) return;
    box.innerHTML = MEMO_DRAFT_COLUMNS.map(col => {
        const isHidden = memoHiddenCols.includes(col.idx);
        return `<label style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;font-size:11px;font-weight:700;cursor:pointer;user-select:none;border:1px solid ${isHidden ? '#cbd5e1' : '#10b981'};background:${isHidden ? '#ffffff' : '#ecfdf5'};color:${isHidden ? '#64748b' : '#065f46'};text-decoration:${isHidden ? 'line-through' : 'none'};">
            <input type="checkbox" ${isHidden ? '' : 'checked'} onchange="toggleMemoDraftColumn(${col.idx})" style="width:12px;height:12px;accent-color:#059669;cursor:pointer;">
            ${col.label}
        </label>`;
    }).join('');
}

function applyMemoDraftColumnVisibility() {
    const styleEl = document.getElementById('memoDraftColHideStyle');
    if (!styleEl) return;
    styleEl.textContent = memoHiddenCols.map(idx =>
        `#memoDraftTable th:nth-child(${idx}), #memoDraftTable td:nth-child(${idx}) { display: none !important; }`
    ).join('\n');
    renderMemoDraftColumnToggles();
}

function toggleMemoDraftColumn(colIdx) {
    if (memoHiddenCols.includes(colIdx)) {
        memoHiddenCols = memoHiddenCols.filter(c => c !== colIdx);
    } else {
        memoHiddenCols.push(colIdx);
    }
    try { localStorage.setItem(MEMO_HIDDEN_COLS_KEY, JSON.stringify(memoHiddenCols)); } catch (e) { }
    applyMemoDraftColumnVisibility();
}

function showAllMemoDraftColumns() {
    memoHiddenCols = [];
    try { localStorage.setItem(MEMO_HIDDEN_COLS_KEY, '[]'); } catch (e) { }
    applyMemoDraftColumnVisibility();
}

function saveMemoDraftToStorage() {
    try {
        localStorage.setItem(MEMO_DRAFT_STORAGE_KEY, JSON.stringify(memoDraftData));
    } catch (e) { console.error(e); }
}

const MEMO_ZOOM_KEY = 'al_karim_memo_zoom_v1';
let memoDraftZoom = parseInt(localStorage.getItem(MEMO_ZOOM_KEY) || '100', 10) || 100;

function applyMemoDraftZoom() {
    const tbl = document.getElementById('memoDraftTable');
    const lbl = document.getElementById('memoDraftZoomLabel');
    if (tbl) tbl.style.zoom = (memoDraftZoom / 100);
    if (lbl) lbl.innerText = translateToBengaliDigits(memoDraftZoom) + '%';
}

function changeMemoDraftZoom(delta) {
    memoDraftZoom = delta === 0 ? 100 : Math.min(180, Math.max(60, memoDraftZoom + delta));
    try { localStorage.setItem(MEMO_ZOOM_KEY, String(memoDraftZoom)); } catch (e) { }
    applyMemoDraftZoom();
}

function toggleMemoDraftActions() {
    const checked = document.getElementById('toggleMemoDraftActions')?.checked;
    document.getElementById('memoDraftView')?.classList.toggle('show-memo-draft-actions', !!checked);
}

// উপরের নোটিশ, ফিল্টার ও কলাম টগল হেডারগুলো হাইড/আনহাইড করে টেবিলের জায়গা বাড়ায়
function toggleMemoDraftControls() {
    const box = document.getElementById('memoDraftHeaderControls');
    const btn = document.getElementById('memoDraftControlsToggleBtn');
    const wrap = document.querySelector('#memoDraftSplitWrap .master-table-wrap');
    if (!box) return;
    const isHidden = box.style.display === 'none';
    box.style.display = isHidden ? '' : 'none';
    if (btn) {
        btn.innerText = isHidden ? '▲ হেডার লুকান' : '▼ হেডার দেখান';
        btn.style.background = isHidden ? '#f1f5f9' : '#ecfdf5';
        btn.style.borderColor = isHidden ? '#94a3b8' : '#059669';
        btn.style.color = isHidden ? '#334155' : '#065f46';
    }
    if (wrap) {
        wrap.style.maxHeight = isHidden ? '76vh' : '86vh';
    }
}

let currentMemoBookKey = '';

async function ensureMemoDraftDataLoaded() {
    if (!memoDraftData.length) {
        const saved = localStorage.getItem(MEMO_DRAFT_STORAGE_KEY);
        if (saved) {
            try { memoDraftData = JSON.parse(saved) || []; } catch (e) { memoDraftData = []; }
        }
        if (!memoDraftData.length) {
            try {
                const res = await fetch('./data/memo_draft_951_1000.json?v=' + Date.now());
                if (res.ok) memoDraftData = await res.json();
            } catch (e) { console.error(e); }
        }
    }

    if (!localStorage.getItem('al_karim_memo_901_950_merged_v1')) {
        try {
            const res2 = await fetch('./data/memo_draft_901_950.json?v=' + Date.now());
            if (res2.ok) {
                const batch2 = await res2.json();
                memoDraftData = [...memoDraftData, ...batch2];
                saveMemoDraftToStorage();
                localStorage.setItem('al_karim_memo_901_950_merged_v1', '1');
            }
        } catch (e) { console.error(e); }
    }

    // মেমো ৯৩৫-এর লেস (প্রতি পিসে ১০ টাকা কম) ব্রাউজারের localStorage-এ একবার সিঙ্ক করে নেওয়া হয়
    if (!localStorage.getItem('al_karim_memo_935_less10_v1')) {
        let changed935 = false;
        memoDraftData.forEach(r => {
            if (String(r.memo_no || '').trim() === '935' && (Number(r.rate) === 90 || Number(r.rate) === 70)) {
                r.rate = Number(r.rate) - 10;
                r.amount = Number(r.qty) * r.rate;
                changed935 = true;
            }
        });
        if (changed935) saveMemoDraftToStorage();
        localStorage.setItem('al_karim_memo_935_less10_v1', '1');
    }
    // মেমো ৯২৭-এর ৪টি সারির পার্টির নাম 'এ সোহরাব গার্মেন্টস' হিসেবে একবার সিঙ্ক করা হয়
    if (!localStorage.getItem('al_karim_memo_927_sohrab_v1')) {
        let changed927 = false;
        memoDraftData.forEach(r => {
            if (String(r.memo_no || '').trim() === '927' && r.party_name !== 'এ সোহরাব গার্মেন্টস') {
                r.party_name = 'এ সোহরাব গার্মেন্টস';
                changed927 = true;
            }
        });
        if (changed927) saveMemoDraftToStorage();
        localStorage.setItem('al_karim_memo_927_sohrab_v1', '1');
    }
    // নতুন মেমো খাতা ৮৩৫–৯০০ (memo_draft_835_900.json) না থাকলে লোড করে localStorage-এ যুক্ত করা হয়
    if (!localStorage.getItem('al_karim_memo_835_900_merged_v1') || !memoDraftData.some(r => { const n = parseInt(r.memo_no, 10); return n >= 835 && n <= 900; })) {
        try {
            const res3 = await fetch('./data/memo_draft_835_900.json?v=' + Date.now());
            if (res3.ok) {
                const batch3 = await res3.json();
                const existingNos = new Set(memoDraftData.map(r => String(r.memo_no || '').trim()));
                const newRows3 = batch3.filter(r => !existingNos.has(String(r.memo_no || '').trim()));
                if (newRows3.length) {
                    memoDraftData = [...memoDraftData, ...newRows3];
                    saveMemoDraftToStorage();
                }
                localStorage.setItem('al_karim_memo_835_900_merged_v1', '1');
            }
        } catch (e) { console.error(e); }
    }
    // আজাদ ভাই / আজাদ গার্মেন্টস সবগুলোকে একক নামে 'আজাদ ভাই' (ঠিকানা: সায়েন্স ল্যাব) হিসেবে সিঙ্ক করা হয়
    if (!localStorage.getItem('al_karim_memo_azad_unify_v1')) {
        const azadMemos = new Set(['996', '962', '910', '896', '895', '869']);
        let changedAzad = false;
        memoDraftData.forEach(r => {
            if (azadMemos.has(String(r.memo_no || '').trim())) {
                r.party_name = 'আজাদ ভাই';
                r.address = 'সায়েন্স ল্যাব';
                changedAzad = true;
            }
        });
        if (changedAzad) saveMemoDraftToStorage();
        localStorage.setItem('al_karim_memo_azad_unify_v1', '1');
    }

    // All bill ফোল্ডারের পরিষ্কার JPG ছবিগুলো থেকে পাওয়া নাম/ঠিকানা/মডেল আপডেট সিঙ্ক করা হয়
    if (!localStorage.getItem('al_karim_memo_835_hd_clarify_v1')) {
        let changedHd = false;
        memoDraftData.forEach(r => {
            const m = String(r.memo_no || '').trim();
            if (m === '835') { r.fabric = 'জাপরান'; changedHd = true; }
            else if (m === '836') { r.party_name = 'সাদ গাঃ'; r.fabric = 'ভলকান'; changedHd = true; }
            else if (m === '837') { r.party_name = 'জিহাদ গাঃ'; r.address = 'ইষ্ট বেঙ্গল'; r.model = 'F127'; if ((r.size || '').includes('১১৯') || (r.size || '').includes('119')) r.size = '৩২/৩৬'; changedHd = true; }
            else if (m === '838') { r.party_name = 'জাহানারা গাঃ'; r.address = 'হকার্স মার্কেট'; r.fabric = 'ভলকান'; r.model = 'F328, F435'; changedHd = true; }
            else if (m === '851') { r.model = 'F372'; changedHd = true; }
            else if (m === '852') { r.address = 'ইষ্ট বেঙ্গল'; r.model = 'F385'; changedHd = true; }
            else if (m === '853') { r.address = 'ইষ্ট বেঙ্গল'; r.model = 'F427'; changedHd = true; }
            else if (m === '856') { r.address = 'মুন কমপ্লেক্স'; r.model = 'F198'; changedHd = true; }
            else if (m === '857') { r.address = 'ইষ্ট বেঙ্গল'; changedHd = true; }
            else if (m === '858') { r.model = 'F407'; changedHd = true; }
            else if (m === '859') { r.address = 'ইষ্ট বেঙ্গল'; changedHd = true; }
            else if (m === '1231') { r.party_name = 'দাদা গার্মেন্টস'; changedHd = true; }
        });
        if (changedHd) saveMemoDraftToStorage();
        localStorage.setItem('al_karim_memo_835_hd_clarify_v1', '1');
    }

    // মেমো ৯৫১ (যা আগে PDF-এ ছিল না) না থাকলে লোড করে localStorage-এ যুক্ত করা হয়
    if (!memoDraftData.some(r => String(r.memo_no || '').trim() === '951')) {
        try {
            const res951 = await fetch('./data/memo_draft_951_1000.json?v=' + Date.now());
            if (res951.ok) {
                const list951 = await res951.json();
                const only951 = list951.filter(r => String(r.memo_no || '').trim() === '951');
                if (only951.length) {
                    memoDraftData = [...memoDraftData, ...only951];
                    saveMemoDraftToStorage();
                }
            }
        } catch (e) { console.error(e); }
    }

    // নতুন মেমো খাতা ১০০১–১২০০ (memo_draft_1001_1200.json) — কোনো রেঞ্জ (১০০১–১০৫০, ১০৫১–১১০০, ১১০১–১১৫০, ১১৫১–১২০০) বাদ থাকলে লোড করে যুক্ত করা হয়
    const hasRange = (lo, hi) => memoDraftData.some(r => { const n = parseInt(r.memo_no, 10); return n >= lo && n <= hi; });
    if (!hasRange(1001, 1050) || !hasRange(1051, 1100) || !hasRange(1101, 1150) || !hasRange(1151, 1200)) {
        try {
            const res4 = await fetch('./data/memo_draft_1001_1200.json?v=' + Date.now());
            if (res4.ok) {
                const batch4 = await res4.json();
                const existingNos = new Set(memoDraftData.map(r => String(r.memo_no || '').trim()));
                const newRows = batch4.filter(r => !existingNos.has(String(r.memo_no || '').trim()));
                if (newRows.length) {
                    memoDraftData = [...newRows, ...memoDraftData];
                    saveMemoDraftToStorage();
                }
            }
        } catch (e) { console.error(e); }
    }
    // মুজাহিদ গার্মেন্টস / গাঃ -> হুজাইফা গাঃ হিসেবে সিঙ্ক করা হয়
    let changedHuzaifa = false;
    memoDraftData.forEach(r => {
        if (String(r.party_name || '').includes('মুজাহিদ')) {
            r.party_name = 'হুজাইফা গাঃ';
            changedHuzaifa = true;
        }
    });
    if (changedHuzaifa) saveMemoDraftToStorage();

    await ensureMemoImageMapsLoaded();

    // Supabase সার্ভার (al_karim_memo_checks) থেকে সব 'চেক' টিক চিহ্ন সিঙ্ক করা হয়
    await syncMemoChecksFromServer();

    // মোবাইল/ট্যাব/পিসি সব ডিভাইসে এক রাখতে লাইভ Supabase থেকে সর্বশেষ মেমো তথ্য সিঙ্ক করা হয়
    syncLiveSupabaseToMemoDraft();
}

function syncLiveSupabaseToMemoDraft() {
    try {
        if (!window.sheetsDB || !Array.isArray(sheetsDB.Debit_Transactions) || !sheetsDB.Debit_Transactions.length || !memoDraftData.length) return;
        const liveByBill = {};
        sheetsDB.Debit_Transactions.forEach(d => {
            const b = String(d['Bill No'] || '').trim();
            if (!b) return;
            if (!liveByBill[b]) liveByBill[b] = [];
            liveByBill[b].push(d);
        });
        let changed = false;
        const draftByBill = {};
        memoDraftData.forEach(r => {
            const b = String(r.memo_no || '').trim();
            if (!b) return;
            if (!draftByBill[b]) draftByBill[b] = [];
            draftByBill[b].push(r);
        });
        Object.keys(draftByBill).forEach(b => {
            const dRows = draftByBill[b];
            const lRows = liveByBill[b];
            if (!lRows || !lRows.length) return;
            dRows.forEach((dr, i) => {
                const lr = dRows.length === 1 ? lRows[0] : (lRows[i] || lRows.find(x => String(x['Model'] || '').trim() === String(dr.model || '').trim()));
                if (!lr) return;
                if (lr['Client Name'] && dr.party_name !== lr['Client Name']) { dr.party_name = lr['Client Name']; changed = true; }
                if (lr['Date'] && dr.date !== lr['Date']) { dr.date = lr['Date']; changed = true; }
                const liveBiKa = lr['বিবরণ'] !== undefined ? lr['বিবরণ'] : lr['Bi_Ka'];
                const liveFab = lr['কাপড়'] !== undefined ? lr['কাপড়'] : lr['Description'];
                const livePd = lr['PD'] !== undefined ? lr['PD'] : lr['Pd'];
                if (liveBiKa !== undefined && dr.description !== String(liveBiKa || '')) { dr.description = String(liveBiKa || ''); changed = true; }
                if (liveFab !== undefined && dr.fabric !== String(liveFab || '')) { dr.fabric = String(liveFab || ''); changed = true; }
                if (lr['Size'] !== undefined && dr.size !== String(lr['Size'] || '')) { dr.size = String(lr['Size'] || ''); changed = true; }
                if (lr['Model'] !== undefined && dr.model !== String(lr['Model'] || '')) { dr.model = String(lr['Model'] || ''); changed = true; }
                if (lr['Qty'] !== undefined && Number(dr.qty) !== Number(lr['Qty'])) { dr.qty = Number(lr['Qty']) || 0; changed = true; }
                if (lr['Rate'] !== undefined && Number(dr.rate) !== Number(lr['Rate'])) { dr.rate = Number(lr['Rate']) || 0; changed = true; }
                if (livePd !== undefined && Number(dr.amount) !== Number(livePd)) { dr.amount = Number(livePd) || 0; changed = true; }
            });
        });
        if (changed) saveMemoDraftToStorage();
    } catch (e) { console.warn('syncLiveSupabaseToMemoDraft skipped:', e); }
}

async function ensureMemoImageMapsLoaded() {
    if (!Object.keys(memoImageMap).length) {
        try {
            const imgRes = await fetch('./data/memo_images.json?v=' + Date.now());
            if (imgRes.ok) memoImageMap = (await imgRes.json()) || {};
        } catch (e) { console.error(e); }
    }
    if (!Object.keys(memoScannedImageMap).length) {
        try {
            const scanRes = await fetch('./data/memo_images_scanned.json?v=' + Date.now());
            if (scanRes.ok) memoScannedImageMap = (await scanRes.json()) || {};
        } catch (e) { console.error(e); }
    }
}

function getMemoRowCheckKey(r) {
    return `${String(r.memo_no || '').trim()}|${String(r.model || '').trim()}|${String(r.size || '').trim()}|${cleanNum(r.qty)}|${cleanNum(r.amount)}`;
}

async function syncMemoChecksFromServer() {
    if (typeof supabaseFetch !== 'function' || !memoDraftData.length) return;
    try {
        const srvRows = await supabaseFetch('al_karim_memo_checks?checked=eq.true&select=row_key');
        if (!Array.isArray(srvRows)) return;
        const srvSet = new Set(srvRows.map(x => x.row_key));
        const localOnlyToPush = [];
        let changed = false;

        memoDraftData.forEach(r => {
            const k = getMemoRowCheckKey(r);
            const ck = 'CANCEL|' + k;
            if (srvSet.has(k)) {
                if (!r.checked) {
                    r.checked = true;
                    changed = true;
                }
            } else if (r.checked) {
                localOnlyToPush.push({ row_key: k, checked: true, updated_at: new Date().toISOString() });
            }
            if (srvSet.has(ck)) {
                if (!r.cancelled) {
                    r.cancelled = true;
                    changed = true;
                }
            } else if (r.cancelled) {
                localOnlyToPush.push({ row_key: ck, checked: true, updated_at: new Date().toISOString() });
            }
        });

        if (changed) saveMemoDraftToStorage();
        if (localOnlyToPush.length) {
            await supabaseFetch('al_karim_memo_checks', {
                method: 'POST',
                headers: { 'Prefer': 'resolution=merge-duplicates' },
                body: JSON.stringify(localOnlyToPush)
            });
        }
    } catch (e) {
        console.warn('Memo check server sync failed:', e);
    }
}

function updateMemoDraftViewTitle() {
    const batchVal = (document.getElementById('memoDraftBatchFilter')?.value || '').trim();
    const titleEl = document.getElementById('memoDraftViewTitle');
    if (!titleEl) return;
    if (batchVal === '1151_1200') {
        titleEl.innerText = 'ক্যাশ মেমো খাতা (মেমো ১১৫১–১২০০)';
    } else if (batchVal === '1101_1150') {
        titleEl.innerText = 'ক্যাশ মেমো খাতা (মেমো ১১০১–১১৫০)';
    } else if (batchVal === '1051_1100') {
        titleEl.innerText = 'ক্যাশ মেমো খাতা (মেমো ১০৫১–১১০০)';
    } else if (batchVal === '1001_1050') {
        titleEl.innerText = 'ক্যাশ মেমো খাতা (মেমো ১০০১–১০৫০)';
    } else if (batchVal === '951_1000') {
        titleEl.innerText = 'ক্যাশ মেমো খাতা (মেমো ৯৫১–১০০০)';
    } else if (batchVal === '901_950') {
        titleEl.innerText = 'ক্যাশ মেমো খাতা (মেমো ৯০১–৯৫০)';
    } else if (batchVal === '835_900') {
        titleEl.innerText = 'ক্যাশ মেমো খাতা (মেমো ৮৩৫–৯০০)';
    } else {
        titleEl.innerText = 'ক্যাশ মেমো খাতা (সব: ৮৩৫–১২০০)';
    }
}

async function openMemoBooksView() {
    document.getElementById('noSelectionView').style.display = 'none';
    document.getElementById('ledgerView').style.display = 'none';
    document.getElementById('allBillsView').style.display = 'none';
    document.getElementById('allCreditsView').style.display = 'none';
    document.getElementById('allSummaryView').style.display = 'none';
    document.getElementById('memoDraftView').style.display = 'none';
    const ccView = document.getElementById('allCommentsView');
    if (ccView) ccView.style.display = 'none';
    document.getElementById('memoBooksView').style.display = 'flex';

    await ensureMemoDraftDataLoaded();
    renderMemoBooksGrid();
}

// মেমো খাতাগুলোর কার্ড (যেমন: ৯৫১–১০০০, ৯০১–৯৫০) স্ক্রিনে তৈরি ও রেন্ডার করে
function renderMemoBooksGrid() {
    const grid = document.getElementById('memoBooksGrid');
    if (!grid) return;

    // প্রতিটি খাতার কনফিগারেশন ও ফিল্টার শর্ত (filterFn)
    const books = [
        {
            key: '1151_1200',
            title: 'মেমো খাতা: ১১৫১–১২০০',
            subtitle: 'ক্যাশ মেমো ১১৫১ থেকে ১২০০',
            statusText: 'মূল ডাটাবেজে যুক্ত (১১৫১–১২০০)',
            statusBg: '#dcfce7',
            statusColor: '#166534',
            statusBorder: '#86efac',
            accent: '#059669',
            note: 'মূল ডাটাবেজ ও ড্যাশবোর্ডে সিঙ্ককৃত',
            filterFn: m => m >= 1151 && m <= 1200
        },
        {
            key: '1101_1150',
            title: 'মেমো খাতা: ১১০১–১১৫০',
            subtitle: 'ক্যাশ মেমো ১১০১ থেকে ১১৫০',
            statusText: 'মূল ডাটাবেজে যুক্ত (১১০১–১১৫০)',
            statusBg: '#dcfce7',
            statusColor: '#166534',
            statusBorder: '#86efac',
            accent: '#059669',
            note: '১১২৬ নম্বর মেমো ছবিতে ছিল না',
            filterFn: m => m >= 1101 && m <= 1150
        },
        {
            key: '1051_1100',
            title: 'মেমো খাতা: ১০৫১–১১০০',
            subtitle: 'ক্যাশ মেমো ১০৫১ থেকে ১১০০',
            statusText: 'মূল ডাটাবেজে যুক্ত (১০৫১–১১০০)',
            statusBg: '#dcfce7',
            statusColor: '#166534',
            statusBorder: '#86efac',
            accent: '#059669',
            note: 'মূল ডাটাবেজ ও ড্যাশবোর্ডে সিঙ্ককৃত',
            filterFn: m => m >= 1051 && m <= 1100
        },
        {
            key: '1001_1050',
            title: 'মেমো খাতা: ১০০১–১০৫০',
            subtitle: 'ক্যাশ মেমো ১০০১ থেকে ১০৫০',
            statusText: 'মূল ডাটাবেজে যুক্ত (১০০১–১০৫০)',
            statusBg: '#dcfce7',
            statusColor: '#166534',
            statusBorder: '#86efac',
            accent: '#059669',
            note: 'মূল ডাটাবেজ ও ড্যাশবোর্ডে সিঙ্ককৃত',
            filterFn: m => m >= 1001 && m <= 1050
        },
        {
            key: '951_1000',
            title: 'মেমো খাতা: ৯৫১–১০০০',
            subtitle: 'ক্যাশ মেমো ৯৫১ থেকে ১০০০',
            statusText: 'মূল ডাটাবেজে যুক্ত (৯৫১–১০০০)',
            statusBg: '#dcfce7',
            statusColor: '#166534',
            statusBorder: '#86efac',
            accent: '#059669',
            note: '৯৫১ নম্বর মেমোসহ সবগুলো যুক্ত',
            filterFn: m => m >= 951 && m <= 1000
        },
        {
            key: '901_950',
            title: 'মেমো খাতা: ৯০১–৯৫০',
            subtitle: 'ক্যাশ মেমো ৯০১ থেকে ৯৫০',
            statusText: 'মূল ডাটাবেজে যুক্ত (৯০১–৯৫০)',
            statusBg: '#dcfce7',
            statusColor: '#166534',
            statusBorder: '#86efac',
            accent: '#059669',
            note: '৯২৪ নম্বর পাতা PDF-এ ছিল না',
            filterFn: m => m >= 901 && m <= 950
        },
        {
            key: '835_900',
            title: 'মেমো খাতা: ৮৩৫–৯০০',
            subtitle: 'ক্যাশ মেমো ৮৩৫ থেকে ৯০০',
            statusText: 'মূল ডাটাবেজে যুক্ত (৮৩৫–৯০০)',
            statusBg: '#dcfce7',
            statusColor: '#166534',
            statusBorder: '#86efac',
            accent: '#059669',
            note: '৮৩৯–৮৫০ অনুপস্থিত; ১২৩০–১২৩১ অন্তর্ভুক্ত',
            filterFn: m => (m >= 835 && m <= 900) || m === 1230 || m === 1231
        },
        {
            key: '',
            title: 'সব মেমো খাতা একসাথে',
            subtitle: 'মেমো ৮৩৫ থেকে ১২০০ (সমন্বিত)',
            statusText: 'সব খাতা',
            statusBg: '#e0f2fe',
            statusColor: '#075985',
            statusBorder: '#7dd3fc',
            accent: '#0284c7',
            note: 'সব মেমো এক টেবিলে দেখুন ও ফিল্টার করুন',
            filterFn: () => true
        }
    ];

    grid.innerHTML = books.map(b => {
        const rows = memoDraftData.filter(r => b.filterFn(parseInt(r.memo_no, 10) || 0));
        const totalQty = rows.reduce((s, r) => s + (parseFloat(r.qty) || 0), 0);
        const totalAmt = rows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0);
        const uniqueParties = new Set(rows.map(r => String(r.party_name || '').trim()).filter(Boolean)).size;
        const uniqueMemos = new Set(rows.map(r => String(r.memo_no || '').trim()).filter(Boolean)).size;

        return `
            <div onclick="openMemoDraftView('${b.key}')"
                style="background: #ffffff; border: 2px solid ${b.accent}33; border-top: 5px solid ${b.accent}; border-radius: 14px; padding: 16px; cursor: pointer; transition: transform 0.15s ease, box-shadow 0.15s ease; box-shadow: 0 3px 12px rgba(0,0,0,0.06); display: flex; flex-direction: column; gap: 10px;"
                onmouseover="this.style.transform='translateY(-2px)';this.style.boxShadow='0 8px 20px rgba(0,0,0,0.12)';"
                onmouseout="this.style.transform='none';this.style.boxShadow='0 3px 12px rgba(0,0,0,0.06)';">
                <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 8px;">
                    <div>
                        <div style="font-size: 16px; font-weight: 900; color: #0f172a;">📒 ${b.title}</div>
                        <div style="font-size: 12px; color: #475569; font-weight: 600; margin-top: 2px;">${b.subtitle}</div>
                    </div>
                    <span style="font-size: 11px; font-weight: 800; padding: 3px 9px; border-radius: 999px; background: ${b.statusBg}; color: ${b.statusColor}; border: 1px solid ${b.statusBorder}; white-space: nowrap;">${b.statusText}</span>
                </div>
                <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; background: #f8fafc; padding: 10px; border-radius: 10px; border: 1px solid #e2e8f0; font-size: 12px;">
                    <div><span style="color: #64748b; font-weight: 600;">মেমো:</span> <strong style="color: #0f172a;">${translateToBengaliDigits(uniqueMemos)}টি</strong></div>
                    <div><span style="color: #64748b; font-weight: 600;">মোট এন্ট্রি:</span> <strong style="color: #0f172a;">${translateToBengaliDigits(rows.length)}টি</strong></div>
                    <div><span style="color: #64748b; font-weight: 600;">মোট পিস:</span> <strong style="color: #0f172a;">${formatNumberBengali(totalQty)}</strong></div>
                    <div><span style="color: #64748b; font-weight: 600;">মোট টাকা:</span> <strong style="color: #0f172a;">${formatNumberBengali(totalAmt, true)}</strong></div>
                </div>
                <div style="display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; color: #475569; font-weight: 600;">
                    <span>${translateToBengaliDigits(uniqueParties)}টি পার্টি • ${b.note}</span>
                    <span style="color: ${b.accent}; font-weight: 800; font-size: 12.5px;">খাতা খুলুন →</span>
                </div>
            </div>
        `;
    }).join('');
}

// 'মেমো' বাটনে বা '← মেমো খাতা' বাটনে ক্লিক করলে এই ফাংশন নির্দিষ্ট খাতার টেবিল খোলে
async function openMemoDraftView(batchKey = null) {
    document.getElementById('noSelectionView').style.display = 'none';
    document.getElementById('ledgerView').style.display = 'none';
    document.getElementById('allBillsView').style.display = 'none';
    document.getElementById('allCreditsView').style.display = 'none';
    document.getElementById('allSummaryView').style.display = 'none';
    document.getElementById('memoBooksView').style.display = 'none';
    const ccView = document.getElementById('allCommentsView');
    if (ccView) ccView.style.display = 'none';
    document.getElementById('memoDraftView').style.display = 'flex';

    await ensureMemoDraftDataLoaded();

    if (batchKey !== null) {
        currentMemoBookKey = batchKey;
        const batchEl = document.getElementById('memoDraftBatchFilter');
        if (batchEl) batchEl.value = batchKey;
        // নতুন খাতা খোলার সময় পুরোনো কলাম ফিল্টার রিসেট করা হয় যেন ডেটা লুকিয়ে না থাকে
        memoColFilterState = { memo_no: null, party_name: null };
        const qEl = document.getElementById('memoDraftSearch');
        if (qEl) qEl.value = '';
        const pEl = document.getElementById('memoDraftPartyFilter');
        if (pEl) pEl.value = '';
    }
    updateMemoDraftViewTitle();

    const selectEl = document.getElementById('memoDraftPartyFilter');
    if (selectEl && memoDraftData.length) {
        const prevVal = selectEl.value;
        const names = Array.from(new Set(memoDraftData.map(r => String(r.party_name || '').trim()).filter(Boolean)))
            .sort((a, b) => a.localeCompare(b, 'bn'));
        selectEl.innerHTML = '<option value="">সব পার্টি / প্রতিষ্ঠান</option>' +
            names.map(n => `<option value="${n.replace(/"/g, '&quot;')}">${formatPartyName(n)}</option>`).join('');
        if (prevVal && names.includes(prevVal)) selectEl.value = prevVal;
    }
    applyMemoDraftColumnVisibility();
    applyMemoDraftZoom();
    renderMemoDraftTable();
}

let memoColFilterState = { memo_no: null, party_name: null }; // null = all selected, Set = only those selected
let activeMemoFilterCol = null;

function openMemoColFilter(evt, colKey) {
    evt.stopPropagation();
    const pop = document.getElementById('memoHeaderFilterPopover');
    if (!pop) return;
    if (activeMemoFilterCol === colKey && pop.style.display === 'flex') {
        closeMemoColFilter();
        return;
    }
    activeMemoFilterCol = colKey;
    const rect = evt.currentTarget.getBoundingClientRect();
    const leftPos = Math.min(window.innerWidth - 275, Math.max(8, rect.left));
    pop.style.left = leftPos + 'px';
    pop.style.top = (rect.bottom + 4) + 'px';
    pop.style.display = 'flex';

    document.getElementById('memoFilterPopTitle').innerText =
        colKey === 'memo_no' ? 'মেমো নং ফিল্টার' : 'পার্টির নাম ফিল্টার (একক তালিকা)';
    const sortRow = document.getElementById('memoFilterPopSortRow');
    if (colKey === 'memo_no') {
        sortRow.innerHTML = `
            <button type="button" onclick="document.getElementById('memoDraftSort').value='memo_desc';renderMemoDraftTable();closeMemoColFilter();"
                style="flex:1;padding:4px 6px;border:1px solid #94a3b8;border-radius:6px;background:#f8fafc;font-size:11px;font-weight:700;cursor:pointer;">বড় → ছোট</button>
            <button type="button" onclick="document.getElementById('memoDraftSort').value='memo_asc';renderMemoDraftTable();closeMemoColFilter();"
                style="flex:1;padding:4px 6px;border:1px solid #94a3b8;border-radius:6px;background:#f8fafc;font-size:11px;font-weight:700;cursor:pointer;">ছোট → বড়</button>
        `;
    } else {
        sortRow.innerHTML = `
            <button type="button" onclick="memoColFilterState.party_name=null;renderMemoDraftTable();closeMemoColFilter();"
                style="flex:1;padding:4px 6px;border:1px solid #10b981;border-radius:6px;background:#ecfdf5;color:#065f46;font-size:11px;font-weight:700;cursor:pointer;">সব পার্টি দেখান</button>
        `;
    }
    document.getElementById('memoFilterPopSearch').value = '';
    renderMemoColFilterList();
}

function closeMemoColFilter() {
    const pop = document.getElementById('memoHeaderFilterPopover');
    if (pop) pop.style.display = 'none';
    activeMemoFilterCol = null;
}

function getMemoColUniqueItems(colKey) {
    const counts = new Map();
    memoDraftData.forEach(r => {
        const v = String(r[colKey] || '').trim();
        if (!v) return;
        counts.set(v, (counts.get(v) || 0) + 1);
    });
    const items = Array.from(counts.entries()).map(([val, count]) => ({ val, count }));
    if (colKey === 'memo_no') {
        items.sort((a, b) => (parseInt(b.val, 10) || 0) - (parseInt(a.val, 10) || 0));
    } else {
        items.sort((a, b) => a.val.localeCompare(b.val, 'bn'));
    }
    return items;
}

function renderMemoColFilterList() {
    const listEl = document.getElementById('memoFilterPopList');
    if (!listEl || !activeMemoFilterCol) return;
    const q = (document.getElementById('memoFilterPopSearch')?.value || '').trim().toLowerCase();
    const items = getMemoColUniqueItems(activeMemoFilterCol).filter(it => !q || it.val.toLowerCase().includes(q));
    const selectedSet = memoColFilterState[activeMemoFilterCol];

    listEl.innerHTML = items.map(it => {
        const checked = !selectedSet || selectedSet.has(it.val);
        const disp = activeMemoFilterCol === 'memo_no' ? translateToBengaliDigits(it.val) : it.val;
        return `<label style="display:flex;align-items:center;justify-content:space-between;gap:6px;padding:4px 6px;border-radius:5px;cursor:pointer;font-size:12px;"
            onmouseover="this.style.background='#f1f5f9'" onmouseout="this.style.background='transparent'">
            <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;">
                <input type="checkbox" ${checked ? 'checked' : ''} onchange="toggleMemoColFilterVal('${it.val.replace(/'/g, "\\'")}')" style="width:13px;height:13px;accent-color:#059669;cursor:pointer;">
                <span style="font-weight:600;color:#0f172a;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${disp}</span>
            </span>
            <span style="font-size:10.5px;color:#64748b;font-weight:700;">(${translateToBengaliDigits(it.count)})</span>
        </label>`;
    }).join('') || '<div style="padding:10px;text-align:center;font-size:11.5px;color:#64748b;">কিছু পাওয়া যায়নি</div>';
}

function toggleMemoColFilterVal(val) {
    if (!activeMemoFilterCol) return;
    const allItems = getMemoColUniqueItems(activeMemoFilterCol).map(i => i.val);
    if (!memoColFilterState[activeMemoFilterCol]) {
        memoColFilterState[activeMemoFilterCol] = new Set(allItems);
    }
    const set = memoColFilterState[activeMemoFilterCol];
    if (set.has(val)) set.delete(val);
    else set.add(val);
    if (set.size === allItems.length) memoColFilterState[activeMemoFilterCol] = null;
    renderMemoColFilterList();
    renderMemoDraftTable();
}

function setAllMemoColFilter(selectAll) {
    if (!activeMemoFilterCol) return;
    memoColFilterState[activeMemoFilterCol] = selectAll ? null : new Set();
    renderMemoColFilterList();
    renderMemoDraftTable();
}

function resetMemoDraftFilters() {
    document.getElementById('memoDraftSearch').value = '';
    document.getElementById('memoDraftPartyFilter').value = '';
    document.getElementById('memoDraftBatchFilter').value = currentMemoBookKey || '';
    document.getElementById('memoDraftSort').value = 'memo_desc';
    memoColFilterState = { memo_no: null, party_name: null };
    closeMemoColFilter();
    updateMemoDraftViewTitle();
    renderMemoDraftTable();
}

function renderMemoDraftTable() {
    syncLiveSupabaseToMemoDraft();
    const tbody = document.getElementById('memoDraftTableBody');
    const badge = document.getElementById('memoDraftSummaryBadge');
    if (!tbody) return;

    const thMemo = document.getElementById('thMemoNoFilter');
    const thParty = document.getElementById('thMemoPartyFilter');
    if (thMemo) thMemo.innerHTML = memoColFilterState.memo_no ? 'মেমো নং ⧩' : 'মেমো নং ▾';
    if (thParty) thParty.innerHTML = memoColFilterState.party_name ? 'পার্টির নাম ⧩' : 'পার্টির নাম ▾';

    const batchFilter = (document.getElementById('memoDraftBatchFilter')?.value || '').trim();
    updateMemoDraftViewTitle();
    const q = (document.getElementById('memoDraftSearch')?.value || '').trim().toLowerCase();
    const partyFilter = (document.getElementById('memoDraftPartyFilter')?.value || '').trim();
    const sortDir = document.getElementById('memoDraftSort')?.value || 'memo_desc';

    const rows = memoDraftData.map((r, idx) => ({ ...r, _idx: idx })).filter(r => {
        const mNum = parseInt(r.memo_no, 10) || 0;
        if (batchFilter === '835_900' && !((mNum >= 835 && mNum <= 900) || mNum === 1230 || mNum === 1231)) return false;
        if (batchFilter === '901_950' && (mNum < 901 || mNum > 950)) return false;
        if (batchFilter === '951_1000' && (mNum < 951 || mNum > 1000)) return false;
        if (batchFilter === '1001_1050' && (mNum < 1001 || mNum > 1050)) return false;
        if (batchFilter === '1051_1100' && (mNum < 1051 || mNum > 1100)) return false;
        if (batchFilter === '1101_1150' && (mNum < 1101 || mNum > 1150)) return false;
        if (batchFilter === '1151_1200' && (mNum < 1151 || mNum > 1200)) return false;
        if (partyFilter && r.party_name !== partyFilter) return false;
        if (memoColFilterState.memo_no && !memoColFilterState.memo_no.has(String(r.memo_no || '').trim())) return false;
        if (memoColFilterState.party_name && !memoColFilterState.party_name.has(String(r.party_name || '').trim())) return false;
        if (q) {
            const hay = `${r.date} ${r.memo_no} ${r.party_name} ${r.address} ${r.description} ${r.fabric || ''} ${r.size || ''} ${r.model}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    rows.sort((a, b) => {
        const ma = parseInt(a.memo_no, 10) || 0;
        const mb = parseInt(b.memo_no, 10) || 0;
        return sortDir === 'memo_asc' ? (ma - mb) : (mb - ma);
    });

    const totalQty = rows.reduce((s, r) => s + (r.cancelled ? 0 : cleanNum(r.qty)), 0);
    const totalAmt = rows.reduce((s, r) => s + (r.cancelled ? 0 : cleanNum(r.amount)), 0);
    if (badge) {
        badge.innerHTML = `<span>মোট: ${translateToBengaliDigits(rows.length)}টি এন্ট্রি</span><span style="color:#64748b;">|</span><span>${formatNumberBengali(totalQty)} পিস</span><span style="color:#64748b;">|</span><span>${formatNumberBengali(totalAmt, true)}</span>`;
    }

    if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="13" style="text-align:center;padding:24px;color:var(--text-muted);">কোনো মেমো পাওয়া যায়নি</td></tr>';
        updateMemoDraftSelectionSum();
        return;
    }

    const showSubtotals = document.getElementById('toggleMemoSubtotals')?.checked !== false;
    let html = '';
    for (let i = 0; i < rows.length; i++) {
        const r = rows[i];
        const isCancelled = !!r.cancelled;
        const qVal = isCancelled ? 0 : cleanNum(r.qty);
        const aVal = isCancelled ? 0 : cleanNum(r.amount);
        const imgId = memoImageMap[String(r.memo_no || '').trim()];
        const safeMno = String(r.memo_no || '').trim().replace(/'/g, '');
        const isChecked = !!r.checked;
        const rowBg = isCancelled ? 'background:#fef2f2;opacity:0.7;text-decoration:line-through;' : (isChecked ? 'background:#f0fdf4;' : '');
        const cancelBadge = isCancelled ? ' <span style="display:inline-block;padding:1px 5px;border-radius:4px;background:#dc2626;color:#fff;font-size:10px;font-weight:800;text-decoration:none !important;">বাতিল</span>' : '';
        html += `
        <tr data-qty="${qVal}" data-amt="${aVal}" data-memo="${safeMno}" data-img="${imgId || ''}" onclick="onMemoDraftRowClick(event, this)" style="cursor:pointer;${rowBg}">
            <td style="text-align:center;white-space:nowrap;">${translateToBengaliDigits(r.date || '')}</td>
            <td style="text-align:center;font-weight:700;">${translateToBengaliDigits(r.memo_no || '')}${cancelBadge}</td>
            <td style="font-weight:700;white-space:nowrap;">${typeof renderPartyNameWithAlert === 'function' ? renderPartyNameWithAlert(formatPartyName(r.party_name || ''), r.party_name || '') : formatPartyName(r.party_name || '')}</td>
            <td>${r.address || ''}</td>
            <td>${r.description || ''}</td>
            <td>${r.fabric || ''}</td>
            <td style="text-align:center;white-space:nowrap;">${translateToBengaliDigits(r.size || '')}</td>
            <td style="white-space:nowrap;">${r.model || ''}</td>
            <td style="text-align:right;white-space:nowrap;">${formatNumberBengali(cleanNum(r.qty))}</td>
            <td style="text-align:right;white-space:nowrap;">${formatNumberBengali(cleanNum(r.rate))}</td>
            <td style="text-align:right;font-weight:700;white-space:nowrap;">${formatNumberBengali(cleanNum(r.amount))}</td>
            <td style="text-align:center;white-space:nowrap;">
                <input type="checkbox" ${isChecked ? 'checked' : ''} onclick="toggleMemoRowChecked(event, ${r._idx})" title="${isChecked ? 'চেক করা হয়েছে' : 'চেক করতে ক্লিক করুন'}" style="width:16px;height:16px;accent-color:#059669;cursor:pointer;vertical-align:middle;">
            </td>
            <td class="memo-draft-action-col" style="text-align:center;white-space:nowrap;">
                <button onclick="event.stopPropagation(); editMemoDraftRow(${r._idx})" class="btn-action-icon edit" title="এডিট">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>
                </button>
                <button onclick="toggleMemoRowCancelled(event, ${r._idx})" class="btn-action-icon" title="${isCancelled ? 'বাতিল উঠিয়ে সচল করুন' : 'মেমো বাতিল করুন'}" style="color:${isCancelled ? '#059669' : '#dc2626'};font-size:13px;font-weight:800;">
                    ${isCancelled ? '↺' : '🚫'}
                </button>
            </td>
        </tr>`;

        const nextRow = rows[i + 1];
        if (showSubtotals && (!nextRow || nextRow.memo_no !== r.memo_no)) {
            const groupRows = rows.filter(x => x.memo_no === r.memo_no);
            if (groupRows.length > 1) {
                const gQty = groupRows.reduce((s, x) => s + (x.cancelled ? 0 : cleanNum(x.qty)), 0);
                const gAmt = groupRows.reduce((s, x) => s + (x.cancelled ? 0 : cleanNum(x.amount)), 0);
                const hl = 'background:#fef08a;color:#000000;padding:1px 5px;border-radius:4px;';
                html += `
                <tr class="memo-subtotal-row" style="background:#ffffff !important;font-style:italic !important;">
                    <td style="background:#ffffff !important;font-weight:800;color:#000000 !important;text-align:center;"><span style="${hl}">মোট</span></td>
                    <td style="background:#ffffff !important;font-weight:800;color:#000000 !important;text-align:center;"><span style="${hl}">${translateToBengaliDigits(r.memo_no)}</span></td>
                    <td style="background:#ffffff !important;font-weight:800;color:#000000 !important;white-space:nowrap;"><span style="${hl}">${translateToBengaliDigits(groupRows.length)}টি আইটেমের যোগফল</span></td>
                    <td style="background:#ffffff !important;"></td>
                    <td style="background:#ffffff !important;"></td>
                    <td style="background:#ffffff !important;"></td>
                    <td style="background:#ffffff !important;"></td>
                    <td style="background:#ffffff !important;"></td>
                    <td style="background:#ffffff !important;text-align:right;font-weight:800;color:#000000 !important;white-space:nowrap;"><span style="${hl}">${formatNumberBengali(gQty)}</span></td>
                    <td style="background:#ffffff !important;"></td>
                    <td style="background:#ffffff !important;text-align:right;font-weight:900;color:#000000 !important;white-space:nowrap;"><span style="${hl}">${formatNumberBengali(gAmt, true)}</span></td>
                    <td style="background:#ffffff !important;"></td>
                    <td class="memo-draft-action-col" style="background:#ffffff !important;"></td>
                </tr>`;
            }
        }
    }
    tbody.innerHTML = html;
    updateMemoDraftSelectionSum();
}

// সারিতে ক্লিক করলে ওই সারির সংশ্লিষ্ট মেমোর ছবি ডান পাশের প্যানেলে ওপেন হয়
function onMemoDraftRowClick(ev, tr) {
    if (ev && ev.target && ev.target.closest('button, a, input, label')) return;
    if (!tr) return;
    const imgId = tr.dataset.img || '';
    const memoNo = tr.dataset.memo || '';
    openMemoImageInline(null, imgId, memoNo);
}

// '🖼️ মেমো ছবি' বাটনে ক্লিক করলে ডান পাশের ছবির প্যানেলটি ওপেন বা বন্ধ হয়
function toggleMemoImagePanel() {
    const pane = document.getElementById('memoInlineImagePane');
    if (!pane) return;
    if (pane.style.display === 'flex') {
        closeMemoImageInline();
        return;
    }
    const targetTr = document.querySelector('#memoDraftTableBody tr.row-selected[data-memo]')
        || document.querySelector('#memoDraftTableBody tr[data-img]:not([data-img=""])')
        || document.querySelector('#memoDraftTableBody tr[data-memo]');
    if (targetTr) {
        openMemoImageInline(null, targetTr.dataset.img || '', targetTr.dataset.memo || '');
    } else {
        openMemoImageInline(null, '', '');
    }
}

// সারির 'চেক' (চেক ভার্সন) টিক চিহ্ন অন/অফ করে এবং localStorage ও Supabase সার্ভারে সেভ রাখে
function toggleMemoRowChecked(ev, idx) {
    if (ev) ev.stopPropagation();
    const row = memoDraftData[idx];
    if (!row) return;
    row.checked = !!(ev?.target ? ev.target.checked : !row.checked);
    saveMemoDraftToStorage();
    const tr = ev?.target?.closest('tr');
    if (tr) {
        tr.style.background = row.checked ? '#f0fdf4' : '';
    }
    if (typeof supabaseFetch === 'function') {
        const payload = {
            row_key: getMemoRowCheckKey(row),
            checked: row.checked,
            updated_at: new Date().toISOString()
        };
        supabaseFetch('al_karim_memo_checks', {
            method: 'POST',
            headers: { 'Prefer': 'resolution=merge-duplicates' },
            body: JSON.stringify(payload)
        }).catch(e => console.warn('Check save to server failed:', e));
    }
}

// ডান পাশের ইনলাইন প্যানেলে একই ট্যাবে মেমোর ছবি প্রদর্শন করে (memo এবং allBills উভয় প্যানেলে কাজ করে)
const inlineImagePaneStates = {
    memo: { memoNo: '', origId: '', scannedId: '', mode: 'orig', expanded: false, rotation: 0 },
    allBills: { memoNo: '', origId: '', scannedId: '', mode: 'orig', expanded: false, rotation: 0 },
    ledger: { memoNo: '', origId: '', scannedId: '', mode: 'orig', expanded: false, rotation: 0 }
};

function _applyPaneImageSrc(prefix) {
    const st = inlineImagePaneStates[prefix];
    const frame = document.getElementById(`${prefix}InlineImageFrame`);
    const driveLink = document.getElementById(`${prefix}InlineImageDriveLink`);
    const origBtn = document.getElementById(`${prefix}ModeOrigBtn`);
    const scanBtn = document.getElementById(`${prefix}ModeScannedBtn`);
    if (!frame || !st) return;

    const useScan = st.mode === 'scanned' && !!st.scannedId;
    const activeId = useScan ? st.scannedId : st.origId;
    if (driveLink && activeId) driveLink.href = `https://drive.google.com/file/d/${activeId}/view`;
    if (activeId) frame.src = `https://drive.google.com/file/d/${activeId}/preview`;

    if (origBtn) {
        origBtn.style.background = !useScan ? '#059669' : '#ffffff';
        origBtn.style.color = !useScan ? '#ffffff' : '#065f46';
    }
    if (scanBtn) {
        scanBtn.style.display = st.scannedId ? 'inline-block' : 'none';
        scanBtn.style.background = useScan ? '#6d28d9' : '#f5f3ff';
        scanBtn.style.color = useScan ? '#ffffff' : '#6d28d9';
    }
}

function setPaneImageMode(prefix, mode) {
    const st = inlineImagePaneStates[prefix];
    if (!st || (mode === 'scanned' && !st.scannedId)) return;
    st.mode = mode === 'scanned' ? 'scanned' : 'orig';
    _applyPaneImageSrc(prefix);
}

function openInlineMemoImageInPane(prefix, ev, fileId, memoNo) {
    if (ev) {
        ev.preventDefault();
        ev.stopPropagation();
    }
    const st = inlineImagePaneStates[prefix];
    const pane = document.getElementById(`${prefix}InlineImagePane`);
    const frame = document.getElementById(`${prefix}InlineImageFrame`);
    const emptyMsg = document.getElementById(`${prefix}InlineImageEmptyMsg`);
    const title = document.getElementById(`${prefix}InlineImageTitle`);
    if (!pane || !st) return;

    const key = String(memoNo || '').trim();
    st.memoNo = key;
    st.origId = fileId || '';
    st.scannedId = memoScannedImageMap[key] || '';
    st.rotation = 0;
    if (frame) frame.style.transform = '';
    if (st.mode === 'scanned' && !st.scannedId) st.mode = 'orig';

    if (title) title.innerText = key ? `🖼️ মেমো #${translateToBengaliDigits(key)}` : '🖼️ মেমো ছবি';
    if (!st.origId) {
        if (frame) { frame.style.display = 'none'; frame.src = 'about:blank'; }
        if (emptyMsg) {
            emptyMsg.style.display = 'block';
            emptyMsg.innerText = key
                ? `মেমো #${translateToBengaliDigits(key)}-এর আলাদা ছবি Google Drive-এ পাওয়া যায়নি (৯৫৬–১০০০ মেমোগুলো মূল PDF-এ রয়েছে)।`
                : 'ছবি দেখতে টেবিলের যেকোনো মেমো সারিতে ক্লিক করুন।';
        }
    } else {
        if (emptyMsg) emptyMsg.style.display = 'none';
        if (frame) frame.style.display = 'block';
        _applyPaneImageSrc(prefix);
    }
    pane.style.display = 'flex';
}

function togglePaneImageSize(prefix) {
    const st = inlineImagePaneStates[prefix];
    const pane = document.getElementById(`${prefix}InlineImagePane`);
    const frame = document.getElementById(`${prefix}InlineImageFrame`);
    const btn = document.getElementById(`${prefix}InlineImageExpandBtn`);
    if (!pane || !frame || !st) return;
    st.expanded = !st.expanded;
    pane.style.flex = st.expanded ? '0 0 650px' : '0 0 360px';
    frame.style.height = st.expanded ? '76vh' : '70vh';
    if (btn) btn.innerText = st.expanded ? '⤡ ছোট করুন' : '⤢ বড় করুন';
}

function closePaneImage(prefix) {
    const pane = document.getElementById(`${prefix}InlineImagePane`);
    const frame = document.getElementById(`${prefix}InlineImageFrame`);
    if (pane) pane.style.display = 'none';
    if (frame) frame.src = 'about:blank';
}

function setPaneImageLight(prefix, mode) {
    const frame = document.getElementById(`${prefix}InlineImageFrame`);
    if (!frame) return;
    const filters = {
        normal: 'none',
        bright: 'brightness(1.35) contrast(1.25)',
        sharp: 'brightness(1.45) contrast(1.65) saturate(1.2)',
        bw: 'grayscale(1) brightness(1.4) contrast(1.8)',
        warm: 'brightness(1.35) contrast(1.35) sepia(0.35) saturate(1.4)',
        cool: 'brightness(1.35) contrast(1.35) hue-rotate(190deg) saturate(1.3)'
    };
    frame.style.filter = filters[mode] || 'none';

    const bar = document.getElementById(`${prefix}InlineLightBar`);
    if (bar) {
        bar.querySelectorAll('button[data-light]').forEach(btn => {
            const active = btn.getAttribute('data-light') === mode;
            btn.style.borderColor = active ? '#059669' : '#cbd5e1';
            btn.style.background = active ? '#ecfdf5' : '#ffffff';
            btn.style.color = active ? '#065f46' : '#334155';
            btn.style.fontWeight = active ? '800' : '700';
        });
    }
}

function rotatePaneImage(prefix, delta) {
    const st = inlineImagePaneStates[prefix];
    const frame = document.getElementById(`${prefix}InlineImageFrame`);
    if (!st || !frame) return;
    st.rotation = ((st.rotation || 0) + (delta || 90) + 360) % 360;
    frame.style.transformOrigin = 'center center';
    frame.style.transition = 'transform 0.2s ease';
    if (st.rotation === 90 || st.rotation === 270) {
        const sc = st.expanded ? 0.85 : 0.72;
        frame.style.transform = `rotate(${st.rotation}deg) scale(${sc})`;
    } else {
        frame.style.transform = st.rotation ? `rotate(${st.rotation}deg)` : '';
    }
}

// ড্রাফট মেমো টেবিলের ব্যাকওয়ার্ড-কম্প্যাটিবল র‍্যাপার ফাংশনসমূহ
function setMemoImageMode(mode) { setPaneImageMode('memo', mode); }
function openMemoImageInline(ev, fileId, memoNo) { openInlineMemoImageInPane('memo', ev, fileId, memoNo); }
function toggleMemoImagePaneSize() { togglePaneImageSize('memo'); }
function closeMemoImageInline() { closePaneImage('memo'); }
function setMemoImageLight(mode) { setPaneImageLight('memo', mode); }

function updateMemoDraftSelectionSum() {
    const sumEl = document.getElementById('memoDraftSelectionSum');
    const tbody = document.getElementById('memoDraftTableBody');
    if (!sumEl || !tbody) return;
    const selected = tbody.querySelectorAll('tr.row-selected:not(.memo-subtotal-row)');
    if (!selected.length) {
        sumEl.style.display = 'none';
        sumEl.innerHTML = '';
        return;
    }
    let sQty = 0, sAmt = 0;
    selected.forEach(tr => {
        sQty += parseFloat(tr.getAttribute('data-qty')) || 0;
        sAmt += parseFloat(tr.getAttribute('data-amt')) || 0;
    });
    sumEl.style.display = 'inline-flex';
    sumEl.innerHTML = `<span>সিলেক্টেড: ${translateToBengaliDigits(selected.length)}টি রো</span><span>|</span><span>${formatNumberBengali(sQty)} পিস</span><span>|</span><span>${formatNumberBengali(sAmt, true)}</span>`;
}

function calcMemoDraftEditAmount() {
    const q = cleanNum(document.getElementById('mdQtyInput')?.value);
    const r = cleanNum(document.getElementById('mdRateInput')?.value);
    document.getElementById('mdAmountInput').value = Math.round(q * r);
}

// ============================================================================
// স্মার্ট গ্রাহক সার্চ (Advanced Fuzzy Search & Autocomplete)
// ============================================================================
// mdSuggestActiveIdx: কীবোর্ডের ↑/↓ তীর দিয়ে সিলেক্ট করা সাজেশনের অবস্থান
let mdSuggestActiveIdx = -1;
let mdCurrentSuggestions = [];

// নামের সামনের সিরিয়াল নম্বর (যেমন '6. ') বাদ দিয়ে এবং 'গাঃ'/'গার্মেন্টস' বা 'ি'/'ী'
// একরূপ (Normalize) করে তুলনার উপযোগী করে তোলে
function normalizeMemoPartySearch(str) {
    return String(str || '')
        .toLowerCase()
        .replace(/^[\d০-৯]+\s*[.\-)\]]\s*/, '')
        .replace(/গাঃ|গা:/g, 'গার্মেন্টস')
        .replace(/কালিগঞ্জ/g, 'কালীগঞ্জ')
        .replace(/[িী]/g, 'ি')
        .replace(/[ুূ]/g, 'ু')
        .replace(/[েৈ]/g, 'ে')
        .replace(/[োৌ]/g, 'ো')
        .replace(/[.,\-_/()]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

// Bigram Similarity: দুটি শব্দের পাশাপাশি ২টি অক্ষর মিলিয়ে কাছাকাছি মিল (০ থেকে ১) মাপে।
// এতে সামান্য বানান ভুল থাকলেও কাছাকাছি গ্রাহক খুঁজে পাওয়া যায়।
function getBigramSimilarity(a, b) {
    if (!a || !b) return 0;
    if (a === b) return 1;
    if (a.length < 2 || b.length < 2) return b.includes(a) ? 0.8 : 0;
    const mapA = new Map();
    for (let i = 0; i < a.length - 1; i++) {
        const bg = a.slice(i, i + 2);
        mapA.set(bg, (mapA.get(bg) || 0) + 1);
    }
    let hits = 0;
    for (let i = 0; i < b.length - 1; i++) {
        const bg = b.slice(i, i + 2);
        const cnt = mapA.get(bg) || 0;
        if (cnt > 0) {
            hits++;
            mapA.set(bg, cnt - 1);
        }
    }
    return (2 * hits) / ((a.length - 1) + (b.length - 1));
}

// ইউজারের লেখা (query) অনুযায়ী indexData থেকে সবচেয়ে প্রাসঙ্গিক গ্রাহকদের স্কোর করে বের করে
function getMatchingClients(query, limit = 12) {
    const raw = String(query || '').trim();
    const rawLower = raw.toLowerCase();
    const normQ = normalizeMemoPartySearch(raw);
    if (!raw) {
        return indexData.slice(0, limit).map(c => ({ client: c, score: 1, matchType: '' }));
    }
    const scored = [];
    for (const c of indexData) {
        const fullLower = String(c.party_name || '').toLowerCase();
        const strippedLower = String(formatPartyName(c.party_name) || '').toLowerCase();
        const normName = normalizeMemoPartySearch(c.party_name);
        const normAddr = normalizeMemoPartySearch(c.address || '');
        const clientNoStr = String(c.client_no || '');

        let score = 0;
        let matchType = '';

        if (fullLower === rawLower || strippedLower === rawLower || (normQ && normName === normQ)) {
            score = 100;
            matchType = 'সঠিক মিল';
        } else if (strippedLower.startsWith(rawLower) || (normQ && normName.startsWith(normQ))) {
            score = 90;
            matchType = 'শুরুতে মিল';
        } else if (fullLower.startsWith(rawLower) || clientNoStr === raw) {
            score = 85;
            matchType = 'নম্বর/নাম মিল';
        } else if (normQ && normName.split(' ').some(w => w.startsWith(normQ))) {
            score = 80;
            matchType = 'শব্দে মিল';
        } else if (fullLower.includes(rawLower) || (normQ && normName.includes(normQ))) {
            score = 70;
            matchType = 'নামে মিল';
        } else if (normQ && normAddr.includes(normQ)) {
            score = 50;
            matchType = 'ঠিকানায় মিল';
        } else if (normQ && normQ.length >= 2) {
            const sim = Math.max(
                getBigramSimilarity(normQ, normName),
                ...normName.split(' ').map(w => getBigramSimilarity(normQ, w))
            );
            if (sim >= 0.42) {
                score = Math.round(sim * 45);
                matchType = 'কাছাকাছি মিল';
            }
        }
        if (score > 0) {
            scored.push({ client: c, score, matchType });
        }
    }
    scored.sort((a, b) => b.score - a.score || (a.client.client_no || 999) - (b.client.client_no || 999));
    return scored.slice(0, limit);
}

function populateMemoClientDatalist() {
    mdSuggestActiveIdx = -1;
}

function hideMemoPartySuggestions() {
    const box = document.getElementById('mdPartySuggestBox');
    if (box) box.style.display = 'none';
    mdSuggestActiveIdx = -1;
}

function selectMemoPartySuggestion(partyName, address) {
    const inputEl = document.getElementById('mdPartyInput');
    const addrEl = document.getElementById('mdAddressInput');
    if (inputEl) inputEl.value = formatPartyName(partyName);
    if (addrEl && (!addrEl.value.trim() || address)) {
        if (!addrEl.value.trim()) addrEl.value = address || '';
    }
    hideMemoPartySuggestions();
    checkMemoDraftPartyMatch();
}

// ইনপুট বক্সের নিচে সাজেশন ড্রপডাউন তালিকা তৈরি করে দেখায় (নম্বর ছাড়া পরিষ্কার নাম)
function showMemoPartySuggestions() {
    const box = document.getElementById('mdPartySuggestBox');
    const inputEl = document.getElementById('mdPartyInput');
    if (!box || !inputEl) return;
    const matches = getMatchingClients(inputEl.value, 12);
    mdCurrentSuggestions = matches;
    mdSuggestActiveIdx = -1;

    if (!matches.length) {
        box.innerHTML = `<div style="padding: 10px 12px; font-size: 12px; color: #64748b;">কোনো বিদ্যমান গ্রাহক পাওয়া যায়নি। চাইলে নিচের বাটন থেকে নতুন গ্রাহক যোগ করতে পারেন।</div>`;
        box.style.display = 'block';
        return;
    }

    box.innerHTML = matches.map((m, idx) => {
        const c = m.client;
        const safeName = c.party_name.replace(/'/g, "\\'").replace(/"/g, '&quot;');
        const safeAddr = (c.address || '').replace(/'/g, "\\'").replace(/"/g, '&quot;');
        return `
            <div class="md-suggest-item" data-idx="${idx}"
                onmousedown="event.preventDefault(); selectMemoPartySuggestion('${safeName}', '${safeAddr}')"
                style="padding: 8px 12px; cursor: pointer; border-bottom: 1px solid #f1f5f9; display: flex; align-items: center; justify-content: space-between; gap: 8px; transition: background 0.12s;"
                onmouseover="this.style.background='#ecfdf5'" onmouseout="this.style.background= (mdSuggestActiveIdx === ${idx} ? '#d1fae5' : '#ffffff')">
                <div style="min-width: 0;">
                    <div style="font-size: 13px; font-weight: 800; color: #0f172a; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${formatPartyName(c.party_name)}</div>
                    <div style="font-size: 11px; color: #64748b;">${c.address || 'ঠিকানা নেই'} • পৃষ্ঠা ${translateToBengaliDigits(c.page || c.ledger_page || '')}</div>
                </div>
                ${m.matchType ? `<span style="font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: #ecfdf5; color: #065f46; border: 1px solid #a7f3d0; white-space: nowrap;">${m.matchType}</span>` : ''}
            </div>
        `;
    }).join('');
    box.style.display = 'block';
}

function onMemoPartyInput() {
    showMemoPartySuggestions();
    checkMemoDraftPartyMatch();
}

function onMemoPartyKeyDown(e) {
    const box = document.getElementById('mdPartySuggestBox');
    if (!box || box.style.display === 'none') return;
    const items = box.querySelectorAll('.md-suggest-item');
    if (!items.length) return;

    if (e.key === 'ArrowDown') {
        e.preventDefault();
        mdSuggestActiveIdx = (mdSuggestActiveIdx + 1) % items.length;
    } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        mdSuggestActiveIdx = (mdSuggestActiveIdx - 1 + items.length) % items.length;
    } else if (e.key === 'Enter' && mdSuggestActiveIdx >= 0 && mdCurrentSuggestions[mdSuggestActiveIdx]) {
        e.preventDefault();
        const c = mdCurrentSuggestions[mdSuggestActiveIdx].client;
        selectMemoPartySuggestion(c.party_name, c.address || '');
        return;
    } else if (e.key === 'Escape') {
        hideMemoPartySuggestions();
        return;
    } else {
        return;
    }

    items.forEach((el, i) => {
        el.style.background = i === mdSuggestActiveIdx ? '#d1fae5' : '#ffffff';
        if (i === mdSuggestActiveIdx) el.scrollIntoView({ block: 'nearest' });
    });
}

document.addEventListener('click', (e) => {
    const input = document.getElementById('mdPartyInput');
    const box = document.getElementById('mdPartySuggestBox');
    if (box && input && e.target !== input && !box.contains(e.target)) {
        hideMemoPartySuggestions();
    }
});

function findExistingClientMatch(inputName) {
    const raw = String(inputName || '').trim();
    if (!raw) return null;
    const norm = normalizeMemoPartySearch(raw);
    return indexData.find(c =>
        c.party_name.toLowerCase() === raw.toLowerCase() ||
        formatPartyName(c.party_name).toLowerCase() === formatPartyName(raw).toLowerCase() ||
        (norm && normalizeMemoPartySearch(c.party_name) === norm)
    ) || null;
}

function checkMemoDraftPartyMatch() {
    const val = (document.getElementById('mdPartyInput')?.value || '').trim();
    const statusEl = document.getElementById('mdPartyMatchStatus');
    const addrEl = document.getElementById('mdAddressInput');
    if (!statusEl) return;
    if (!val) {
        statusEl.innerHTML = '<span style="color:#64748b;">সার্চ করে বিদ্যমান গ্রাহক সিলেক্ট করুন অথবা নতুন নাম লিখুন।</span>';
        return;
    }
    const match = findExistingClientMatch(val);
    if (match) {
        statusEl.innerHTML = `<span style="color:#059669;">✓ বিদ্যমান গ্রাহক: ${formatPartyName(match.party_name)}</span>`;
        if (addrEl && !addrEl.value.trim() && match.address) {
            addrEl.value = match.address;
        }
    } else {
        const near = getMatchingClients(val, 3);
        const nearHtml = near.length ? `<div style="margin-top:4px;display:flex;flex-wrap:wrap;gap:4px;align-items:center;"><span style="color:#0369a1;">সম্ভাব্য মিল:</span>${near.map(m => {
            const c = m.client;
            const sn = c.party_name.replace(/'/g, "\\'").replace(/"/g, '&quot;');
            const sa = (c.address || '').replace(/'/g, "\\'").replace(/"/g, '&quot;');
            return `<button type="button" onclick="selectMemoPartySuggestion('${sn}', '${sa}')" style="padding:2px 8px;border:1px solid #38bdf8;background:#f0f9ff;color:#0369a1;border-radius:999px;font-size:10.5px;font-weight:800;cursor:pointer;">${formatPartyName(c.party_name)}</button>`;
        }).join('')}</div>` : '';
        statusEl.innerHTML = `<span style="color:#d97706;">⚠️ তালিকায় নেই (নতুন গ্রাহক)</span> <button type="button" onclick="quickAddNewClientFromMemo()" style="margin-left:6px;padding:2px 8px;border:1px solid #059669;background:#ecfdf5;color:#065f46;border-radius:5px;font-size:10.5px;font-weight:800;cursor:pointer;">+ নতুন গ্রাহক হিসেবে যোগ করুন</button>${nearHtml}`;
    }
}

async function quickAddNewClientFromMemo() {
    const partyName = (document.getElementById('mdPartyInput')?.value || '').trim();
    const address = (document.getElementById('mdAddressInput')?.value || '').trim();
    if (!partyName) return;
    const statusEl = document.getElementById('mdPartyMatchStatus');
    if (statusEl) statusEl.innerHTML = '<span style="color:#2563eb;">⏳ নতুন গ্রাহক যোগ হচ্ছে...</span>';
    const res = await callSheetsAPI({
        action: 'add_client',
        party_name: partyName,
        address: address,
        ledger_page: 1,
        pdf_page: null,
        notes: 'মেমো থেকে যুক্ত'
    });
    if (res && res.status === 'success') {
        await loadData(false);
        populateMemoClientDatalist();
        checkMemoDraftPartyMatch();
    } else {
        alert('নতুন গ্রাহক যোগ করতে ব্যর্থ হয়েছে!');
        checkMemoDraftPartyMatch();
    }
}

function addMemoDraftRow() {
    populateMemoClientDatalist();
    const titleEl = document.getElementById('memoDraftModalTitle');
    if (titleEl) titleEl.innerText = '➕ নতুন ড্রাফট মেমো যোগ';
    document.getElementById('mdEditIdx').value = '-1';
    const today = new Date();
    const todayStr = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    document.getElementById('mdDateInput').value = todayStr;
    document.getElementById('mdMemoNoInput').value = '';
    document.getElementById('mdPartyInput').value = '';
    document.getElementById('mdAddressInput').value = '';
    document.getElementById('mdDescInput').value = '';
    document.getElementById('mdFabricInput').value = '';
    document.getElementById('mdSizeInput').value = '';
    document.getElementById('mdModelInput').value = '';
    document.getElementById('mdQtyInput').value = '';
    document.getElementById('mdRateInput').value = '';
    document.getElementById('mdAmountInput').value = '';
    syncDatePickerPair('mdDateInput', 'mdDatePicker');
    hideMemoPartySuggestions();
    checkMemoDraftPartyMatch();
    openModal('memoDraftEditModal');
}

function editMemoDraftRow(idx) {
    const row = memoDraftData[idx];
    if (!row) return;
    populateMemoClientDatalist();
    const titleEl = document.getElementById('memoDraftModalTitle');
    if (titleEl) titleEl.innerText = '✏️ ড্রাফট মেমো সংশোধন';
    document.getElementById('mdEditIdx').value = idx;
    document.getElementById('mdDateInput').value = row.date || '';
    document.getElementById('mdMemoNoInput').value = row.memo_no || '';
    document.getElementById('mdPartyInput').value = formatPartyName(row.party_name || '');
    document.getElementById('mdAddressInput').value = row.address || '';
    document.getElementById('mdDescInput').value = row.description || '';
    document.getElementById('mdFabricInput').value = row.fabric || '';
    document.getElementById('mdSizeInput').value = row.size || '';
    document.getElementById('mdModelInput').value = row.model || '';
    document.getElementById('mdQtyInput').value = cleanNum(row.qty);
    document.getElementById('mdRateInput').value = cleanNum(row.rate);
    document.getElementById('mdAmountInput').value = cleanNum(row.amount);
    syncDatePickerPair('mdDateInput', 'mdDatePicker');
    hideMemoPartySuggestions();
    checkMemoDraftPartyMatch();
    // এডিট করার সাথে সাথে ডানপাশে মেমোর ছবিও খুলে দেওয়া হয় (ব্লার ছাড়া পাশাপাশি দেখে কারেকশন করার জন্য)
    const mKey = String(row.memo_no || '').trim();
    const imgId = memoImageMap[mKey] || '';
    if (typeof openInlineMemoImageInPane === 'function') {
        openInlineMemoImageInPane('memo', null, imgId, mKey);
    }
    openModal('memoDraftEditModal');
}

async function saveMemoDraftRow() {
    const idx = parseInt(document.getElementById('mdEditIdx').value, 10);
    const rawMemoNo = document.getElementById('mdMemoNoInput').value.trim();
    const memoNo = typeof translateToEnglishDigits === 'function' ? translateToEnglishDigits(rawMemoNo) : rawMemoNo;
    const partyName = document.getElementById('mdPartyInput').value.trim();
    if (!memoNo || !partyName) {
        alert('মেমো নং এবং পার্টির নাম অবশ্যই দিতে হবে!');
        return;
    }
    const qtyVal = cleanNum(document.getElementById('mdQtyInput').value);
    const rateVal = cleanNum(document.getElementById('mdRateInput').value);
    const amtRaw = cleanNum(document.getElementById('mdAmountInput').value);
    const entry = {
        memo_no: memoNo,
        date: document.getElementById('mdDateInput').value.trim(),
        party_name: partyName,
        address: document.getElementById('mdAddressInput').value.trim(),
        description: document.getElementById('mdDescInput').value.trim(),
        fabric: document.getElementById('mdFabricInput').value.trim(),
        size: document.getElementById('mdSizeInput').value.trim(),
        model: document.getElementById('mdModelInput').value.trim(),
        qty: qtyVal,
        rate: rateVal,
        amount: amtRaw || (qtyVal * rateVal)
    };
    const saveBtn = document.getElementById('mdSaveBtn');
    const prevBtnTxt = saveBtn ? saveBtn.innerText : '';
    if (saveBtn) { saveBtn.disabled = true; saveBtn.innerText = 'সংরক্ষণ হচ্ছে...'; }

    let oldRow = null;
    if (idx === -1) {
        memoDraftData.push(entry);
    } else if (!isNaN(idx) && memoDraftData[idx]) {
        oldRow = memoDraftData[idx];
        entry.checked = !!oldRow.checked;
        memoDraftData[idx] = entry;

        // স্মার্ট মেমো-গ্রুপ সিঙ্ক: একই মেমো নম্বরের (memo_no) অধীনে একাধিক আইটেম থাকলে,
        // একটি সারিতে পার্টির নাম, ঠিকানা বা তারিখ ঠিক করলে বাকি সব সারিতেও সবসময় অটো আপডেট হবে
        if (memoNo) {
            memoDraftData.forEach((row, rIdx) => {
                if (rIdx !== idx && String(row.memo_no || '').trim() === memoNo) {
                    row.party_name = entry.party_name;
                    if (entry.address) row.address = entry.address;
                    if (entry.date) row.date = entry.date;
                }
            });
        }
    } else {
        if (saveBtn) { saveBtn.disabled = false; saveBtn.innerText = prevBtnTxt; }
        return;
    }

    await syncMemoDraftEditToLiveSupabase(memoNo, entry, oldRow);

    if (saveBtn) { saveBtn.disabled = false; saveBtn.innerText = prevBtnTxt; }

    const selectEl = document.getElementById('memoDraftPartyFilter');
    if (selectEl) {
        const prevVal = selectEl.value;
        const names = Array.from(new Set(memoDraftData.map(r => String(r.party_name || '').trim()).filter(Boolean)))
            .sort((a, b) => a.localeCompare(b, 'bn'));
        selectEl.innerHTML = '<option value="">সব পার্টি / প্রতিষ্ঠান</option>' +
            names.map(n => `<option value="${n.replace(/"/g, '&quot;')}">${formatPartyName(n)}</option>`).join('');
        if (prevVal && names.includes(prevVal)) selectEl.value = prevVal;
    }
    saveMemoDraftToStorage();
    closeModal('memoDraftEditModal');
    renderMemoDraftTable();
}

// ড্রাফট মেমো এডিট করলে মূল Supabase ডাটাবেজ (al_karim_debits + al_karim_clients) ও ড্যাশবোর্ডেও অটো সিঙ্ক করে
async function syncMemoDraftEditToLiveSupabase(memoNo, entry, oldRow) {
    if (typeof supabaseFetch !== 'function' || !memoNo) return;
    try {
        const liveRows = await supabaseFetch(`al_karim_debits?bill_no=eq.${encodeURIComponent(memoNo)}&select=id,bill_no,client_name,ledger_page,date,qty,rate,pd,total,model`);

        // সরাসরি Supabase থেকে সর্বশেষ গ্রাহক তালিকা এনে মেলানো হয়
        const srvClients = await supabaseFetch('al_karim_clients?select=client_no,party_name,address,ledger_page&order=client_no.asc');
        const normTarget = normalizeMemoPartySearch(entry.party_name || '');
        let matchedClient = Array.isArray(srvClients)
            ? (srvClients.find(c => c.party_name === entry.party_name)
                || srvClients.find(c => normalizeMemoPartySearch(c.party_name) === normTarget))
            : null;

        // নতুন গ্রাহক হলে Client-First নিয়মে আগে al_karim_clients-এ যোগ করা হয়
        if (!matchedClient && entry.party_name) {
            const maxNo = (srvClients || []).reduce((m, c) => Math.max(m, parseInt(c.client_no, 10) || 0), 0);
            const created = await supabaseFetch('al_karim_clients', {
                method: 'POST',
                headers: { 'Prefer': 'return=representation' },
                body: JSON.stringify({
                    client_no: maxNo + 1,
                    party_name: entry.party_name,
                    address: entry.address || '',
                    ledger_page: 1,
                    notes: `মেমো #${memoNo} থেকে যুক্ত`,
                    show_in_index: false
                })
            });
            if (Array.isArray(created) && created[0]) {
                matchedClient = created[0];
                if (Array.isArray(indexData)) {
                    indexData.push({
                        no: translateToBengaliDigits(String(matchedClient.client_no || '')),
                        party_name: matchedClient.party_name,
                        address: matchedClient.address || '',
                        page: parseInt(matchedClient.ledger_page || 1, 10),
                        notes: matchedClient.notes || '',
                        show_in_index: false
                    });
                }
            }
        }

        // যদি লাইভ ডাটাবেজে এই মেমো না থাকে (যেমন '+ নতুন মেমো যোগ' থেকে নতুন তৈরি), তবে সরাসরি INSERT করা হয়
        if (!Array.isArray(liveRows) || !liveRows.length) {
            const clientName = matchedClient ? matchedClient.party_name : (entry.party_name || '');
            const ledgerPage = matchedClient ? (matchedClient.ledger_page || 1) : 1;
            const pdVal = Number(entry.amount) || ((Number(entry.qty) || 0) * (Number(entry.rate) || 0));
            const inserted = await supabaseFetch('al_karim_debits', {
                method: 'POST',
                headers: { 'Prefer': 'return=representation' },
                body: JSON.stringify({
                    client_name: clientName,
                    ledger_page: ledgerPage,
                    row_no: 1,
                    date: entry.date || '',
                    bi_ka: entry.description || '',
                    description: entry.fabric || '',
                    size: entry.size || '',
                    model: entry.model || '',
                    bill_no: String(memoNo),
                    qty: Number(entry.qty) || 0,
                    rate: Number(entry.rate) || 0,
                    pd: pdVal,
                    total: pdVal,
                    remarks: `মেমো #${memoNo} থেকে যুক্ত`
                })
            });
            if (Array.isArray(inserted) && inserted[0] && window.sheetsDB && Array.isArray(sheetsDB.Debit_Transactions)) {
                const r = inserted[0];
                sheetsDB.Debit_Transactions.push({
                    id: r.id, 'Client Name': r.client_name, 'Ledger Page': r.ledger_page, 'No': r.row_no,
                    'Date': r.date, 'Bi_Ka': r.bi_ka, 'Description': r.description, 'Size': r.size,
                    'Model': r.model, 'Bill No': r.bill_no, 'Qty': r.qty, 'Rate': r.rate, 'Pd': r.pd, 'Total': r.total, 'Remarks': r.remarks
                });
                if (typeof calculateGlobalSummary === 'function') calculateGlobalSummary();
                if (typeof renderClientList === 'function' && Array.isArray(indexData)) renderClientList(indexData);
            }
            return;
        }

        const headerPatch = {};
        if (matchedClient) {
            headerPatch.client_name = matchedClient.party_name;
            if (matchedClient.ledger_page) headerPatch.ledger_page = matchedClient.ledger_page;
            entry.party_name = matchedClient.party_name;
            if (matchedClient.address) entry.address = matchedClient.address;
            // ব্যবহারকারী নিজে এডিট করে সংরক্ষণ করলে অযাচাইকৃত স্ট্যাটাস ('স্বয়ংক্রিয়ভাবে যুক্ত') পরিষ্কার করা হয়
            const localIdxClient = Array.isArray(indexData) ? indexData.find(c => c.party_name === matchedClient.party_name) : null;
            if (localIdxClient && String(localIdxClient.notes || '').includes('স্বয়ংক্রিয়ভাবে যুক্ত')) {
                const cleanNotes = String(localIdxClient.notes || '').replace('স্বয়ংক্রিয়ভাবে যুক্ত', 'যাচাইকৃত');
                localIdxClient.notes = cleanNotes;
                await supabaseFetch(`al_karim_clients?client_no=eq.${matchedClient.client_no}`, {
                    method: 'PATCH',
                    body: JSON.stringify({ notes: cleanNotes })
                });
            }
            memoDraftData.forEach(r => {
                if (String(r.memo_no || '').trim() === memoNo) {
                    r.party_name = matchedClient.party_name;
                    if (matchedClient.address) r.address = matchedClient.address;
                }
            });
            saveMemoDraftToStorage();
        }
        if (entry.date) headerPatch.date = entry.date;

        if (Object.keys(headerPatch).length) {
            await supabaseFetch(`al_karim_debits?bill_no=eq.${encodeURIComponent(memoNo)}`, {
                method: 'PATCH',
                body: JSON.stringify(headerPatch)
            });
        }

        // একই মেমোর নির্দিষ্ট আইটেমের পরিমাণ/দর/মোট টাকা/বিবরণ বদলালে সেটিও সিঙ্ক করা হয়
        const targetLive = liveRows.length === 1
            ? liveRows[0]
            : liveRows.find(r => (oldRow && String(r.model || '').trim() === String(oldRow.model || '').trim() && Number(r.qty) === Number(oldRow.qty)));
        const pdAmount = Number(entry.amount) || ((Number(entry.qty) || 0) * (Number(entry.rate) || 0));
        if (targetLive) {
            await supabaseFetch(`al_karim_debits?id=eq.${targetLive.id}`, {
                method: 'PATCH',
                body: JSON.stringify({
                    bi_ka: entry.description || '',
                    description: entry.fabric || '',
                    size: entry.size || '',
                    model: entry.model || '',
                    qty: Number(entry.qty) || 0,
                    rate: Number(entry.rate) || 0,
                    pd: pdAmount
                })
            });
        }

        // মেমোরিতে থাকা ড্যাশবোর্ড ডেটা (sheetsDB.Debit_Transactions) সাথে সাথে আপডেট করা হয়
        if (window.sheetsDB && Array.isArray(sheetsDB.Debit_Transactions)) {
            sheetsDB.Debit_Transactions.forEach(d => {
                if (String(d['Bill No'] || '').trim() === memoNo) {
                    if (headerPatch.client_name) d['Client Name'] = headerPatch.client_name;
                    if (headerPatch.ledger_page) d['Ledger Page'] = headerPatch.ledger_page;
                    if (headerPatch.date) d['Date'] = headerPatch.date;
                    if (targetLive && d.id === targetLive.id) {
                        d['Bi_Ka'] = entry.description || '';
                        d['Description'] = entry.fabric || '';
                        d['Size'] = entry.size || '';
                        d['Model'] = entry.model || '';
                        d['Qty'] = Number(entry.qty) || 0;
                        d['Rate'] = Number(entry.rate) || 0;
                        d['Pd'] = pdAmount;
                    }
                }
            });
            if (typeof calculateGlobalSummary === 'function') calculateGlobalSummary();
            if (typeof renderClientList === 'function' && Array.isArray(indexData)) renderClientList(indexData);
        }
    } catch (e) {
        console.warn('Live Supabase sync skipped:', e);
        alert('সতর্কতা: সার্ভারে (Supabase) সংরক্ষণ করা যায়নি — ইন্টারনেট সংযোগ চেক করে আবার চেষ্টা করুন।\n' + (e.message || e));
    }
}

// মূল ড্যাশবোর্ড / ইন্ডিভিজুয়াল লেজার থেকে কোনো বিল এডিট করলে মেমো খাতাতেও (localStorage) অটো-সিঙ্ক হয়
function syncCoreEditToMemoDraft(payload) {
    try {
        const billNo = String(payload.bill || '').trim();
        if (!billNo) return;
        let list = memoDraftData;
        if (!list.length) {
            const saved = localStorage.getItem(MEMO_DRAFT_STORAGE_KEY);
            if (saved) list = JSON.parse(saved) || [];
        }
        const candidates = list.filter(r => String(r.memo_no || '').trim() === billNo);
        if (!candidates.length) return;
        // একই মেমো নম্বরের সব সারিতেই গ্রাহক ও তারিখ সিঙ্ক করা হয়
        candidates.forEach(c => {
            if (payload.party_name) c.party_name = String(payload.party_name);
            if (payload.date) c.date = String(payload.date);
        });
        const target = candidates.length === 1
            ? candidates[0]
            : (candidates.find(r => String(r.model || '').trim() === String(payload.model || '').trim() && Number(r.qty) === Number(payload.qty)) || candidates[0]);
        if (target) {
            if (payload.party_name) target.party_name = String(payload.party_name);
            if (payload.date) target.date = String(payload.date);
            if (payload.bi_ka !== undefined) target.description = String(payload.bi_ka || '');
            if (payload.description !== undefined) target.fabric = String(payload.description || '');
            if (payload.size !== undefined) target.size = String(payload.size || '');
            if (payload.model !== undefined) target.model = String(payload.model || '');
            if (payload.qty !== undefined) target.qty = Number(payload.qty) || 0;
            if (payload.taka !== undefined) target.rate = Number(payload.taka) || 0;
            if (payload.pd !== undefined) target.amount = Number(payload.pd) || 0;
            localStorage.setItem(MEMO_DRAFT_STORAGE_KEY, JSON.stringify(list));
            if (document.getElementById('memoDraftView')?.style.display !== 'none') {
                renderMemoDraftTable();
            }
        }
    } catch (e) { console.warn('syncCoreEditToMemoDraft skipped:', e); }
}

function toggleMemoRowCancelled(ev, idx) {
    if (ev) ev.stopPropagation();
    const row = memoDraftData[idx];
    if (!row) return;
    const nextState = !row.cancelled;
    const msg = nextState
        ? `আপনি কি মেমো নং "${translateToBengaliDigits(row.memo_no)}" (${row.party_name}) 'বাতিল' হিসেবে চিহ্নিত করতে চান?\n(তালিকায় থাকবে, তবে মোট হিসাব থেকে বাদ যাবে।)`
        : `আপনি কি মেমো নং "${translateToBengaliDigits(row.memo_no)}"-এর বাতিল চিহ্ন তুলে পুনরায় সচল করতে চান?`;
    if (!confirm(msg)) return;
    row.cancelled = nextState;
    saveMemoDraftToStorage();
    renderMemoDraftTable();
    if (typeof supabaseFetch === 'function') {
        const payload = {
            row_key: 'CANCEL|' + getMemoRowCheckKey(row),
            checked: nextState,
            updated_at: new Date().toISOString()
        };
        supabaseFetch('al_karim_memo_checks', {
            method: 'POST',
            headers: { 'Prefer': 'resolution=merge-duplicates' },
            body: JSON.stringify(payload)
        }).catch(e => console.warn('Cancel state sync failed:', e));
    }
}

async function downloadMemoDraftPDF() {
    const partyFilter = (document.getElementById('memoDraftPartyFilter')?.value || '').trim();
    const tbodyClone = document.getElementById('memoDraftTableBody')?.cloneNode(true);
    if (tbodyClone) {
        tbodyClone.querySelectorAll('.memo-draft-action-col').forEach(el => el.remove());
        if (memoHiddenCols.length) {
            tbodyClone.querySelectorAll('tr').forEach(tr => {
                [...memoHiddenCols].sort((a, b) => b - a).forEach(colIdx => {
                    const td = tr.children[colIdx - 1];
                    if (td) td.remove();
                });
            });
        }
    }
    const theadCols = [
        { idx: 1, html: '<th style="text-align:center;">তারিখ</th>' },
        { idx: 2, html: '<th style="text-align:center;">মেমো নং</th>' },
        { idx: 3, html: '<th>পার্টির নাম</th>' },
        { idx: 4, html: '<th>ঠিকানা</th>' },
        { idx: 5, html: '<th>বিবরণ</th>' },
        { idx: 6, html: '<th>কাপড়</th>' },
        { idx: 7, html: '<th style="text-align:center;">সাইজ</th>' },
        { idx: 8, html: '<th>মডেল নং</th>' },
        { idx: 9, html: '<th style="text-align:right;">পরিমাণ</th>' },
        { idx: 10, html: '<th style="text-align:right;">দর</th>' },
        { idx: 11, html: '<th style="text-align:right;">টাকা</th>' }
    ].filter(c => !memoHiddenCols.includes(c.idx)).map(c => c.html).join('');

    await exportMasterTablePDF({
        title: 'ক্যাশ মেমো ড্রাফট তালিকা (৯৫২–১০০০)',
        filterNote: partyFilter ? `পার্টি: ${partyFilter}` : 'সকল পার্টি (মেমো ৯৫২–১০০০)',
        summaryText: document.getElementById('memoDraftSummaryBadge')?.innerText || '',
        theadHtml: `<tr>${theadCols}</tr>`,
        tbodyHtml: tbodyClone ? tbodyClone.innerHTML : '',
        filename: (partyFilter ? partyFilter.replace(/[\\/:*?"<>|]+/g, '_') + '_' : 'Memo_Draft_952_1000_') + 'Hisab.pdf',
        btnId: 'memoDraftPdfBtn',
        fallbackPrintTitle: 'ক্যাশ মেমো ড্রাফট - আল কারিম'
    });
}

