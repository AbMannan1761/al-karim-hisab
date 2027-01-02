/*
 * ============================================================================
 * মূল অ্যাপ্লিকেশন লজিক (js/core.js)
 * ============================================================================
 * এখানে ড্যাশবোর্ড, চার্ট (Chart.js), গ্রাহক তালিকা, ব্যক্তিগত লেজার,
 * মাস্টার টেবিল (মোট বিল/আদায়/বকেয়া), প্রিন্ট/PDF এবং Supabase সার্ভার (API)
 * এর সাথে যোগাযোগের সব ফাংশন রয়েছে।
 *
 * কিছু গুরুত্বপূর্ণ আইটি (IT) শব্দের সহজ অর্থ:
 * - State (অবস্থা) : indexData, sheetsDB ইত্যাদি ভেরিয়েবল, যেখানে বর্তমান ডেটা থাকে।
 * - API / fetch    : ইন্টারনেটের মাধ্যমে Supabase সার্ভার থেকে ডেটা আনা বা পাঠানো।
 * - Sidebar        : বাম পাশের গ্রাহক তালিকার প্যানেল।
 * ============================================================================
 */
let indexData = [];
let sheetsDB = null;
let googleSheetsURL = null;

// বর্তমানে সিলেক্ট করা গ্রাহকের তথ্য (প্রিন্ট ও PDF-এর জন্য ব্যবহৃত হয়)
let currentSelectedClient = null;
let currentSelectedDebits = [];
let currentSelectedCredits = [];

// ইংরেজি সংখ্যা (0-9) কে বাংলা সংখ্যায় (০-৯) রূপান্তর করার ফাংশন
function translateToBengaliDigits(numStr) {
    if (numStr === null || numStr === undefined) return '';
    const bengaliDigits = {
        '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
        '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯'
    };
    return String(numStr).split('').map(char => bengaliDigits[char] || char).join('');
}

// Helper to format Date string to YYYY-MM-DD
function formatDateString(dateStr) {
    if (!dateStr) return '';
    let s = String(dateStr).trim();
    if (!s) return '';
    if (s.includes('T')) {
        const d = new Date(s);
        if (!isNaN(d.getTime())) {
            const dd = String(d.getDate()).padStart(2, '0');
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const yyyy = d.getFullYear();
            return `${dd}/${mm}/${yyyy}`;
        }
        s = s.split('T')[0];
    }
    if (s.includes(' ')) s = s.split(' ')[0];
    let m = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
    if (m) {
        return `${m[3].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[1]}`;
    }
    m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
    if (m) {
        const yr = m[3].length === 2 ? '20' + m[3] : m[3];
        return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${yr}`;
    }
    return s;
}

// Clean numbers
function cleanNum(val) {
    if (val === null || val === undefined) return 0;
    const bnToEn = { '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9' };
    let str = String(val).trim().replace(/[০-৯]/g, d => bnToEn[d]).replace(/,/g, '');
    if (!str || str === '〃' || str === '"') return 0;
    let parsed = parseFloat(str);
    return isNaN(parsed) ? 0 : parsed;
}

// Helper to format currency/numbers in Bengali
function formatNumberBengali(val, isCurrency = false) {
    if (val === null || val === undefined || val === '') return '';
    let num = Math.round(cleanNum(val));

    // Format number in standard English format (with commas, no decimals)
    let formatted = new Intl.NumberFormat('en-IN', {
        minimumFractionDigits: 0,
        maximumFractionDigits: 0
    }).format(num);

    // If outstanding balance is negative, handle sign representation
    let prefix = '';
    if (num < 0) {
        prefix = '-';
        formatted = formatted.replace('-', '');
    }

    return prefix + translateToBengaliDigits(formatted) + (isCurrency ? ' ৳' : '');
}

function getDebitRowAmount(row) {
    let amt = cleanNum(row["PD"] !== undefined ? row["PD"] : row.pd);
    if (amt === 0) {
        const q = cleanNum(row["Qty"] !== undefined ? row["Qty"] : row.qty);
        const r = cleanNum(row["Rate"] !== undefined ? row["Rate"] : row.taka);
        if (q > 0 && r > 0) amt = q * r;
    }
    if (amt === 0) amt = cleanNum(row["Total"] !== undefined ? row["Total"] : row.total);
    return amt;
}

let dashPieChartInstance = null;
let dashBarChartInstance = null;
let dashWaveChartInstance = null;

function showDashboard() {
    document.querySelectorAll('.client-row').forEach(item => item.classList.remove('active'));
    document.getElementById('ledgerView').style.display = 'none';
    document.getElementById('allBillsView').style.display = 'none';
    document.getElementById('allCreditsView').style.display = 'none';
    document.getElementById('allSummaryView').style.display = 'none';
    document.getElementById('memoBooksView').style.display = 'none';
    document.getElementById('memoDraftView').style.display = 'none';
    const ccView = document.getElementById('allCommentsView');
    if (ccView) ccView.style.display = 'none';
    document.getElementById('noSelectionView').style.display = 'flex';
    renderDashboard();
}

function parseBillDateKey(dateStr) {
    if (!dateStr) return 0;
    const enDigits = String(dateStr).replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
    const s = formatDateString(enDigits);
    let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
    if (m) {
        let y = parseInt(m[3], 10);
        if (y < 100) y += 2000;
        return y * 10000 + parseInt(m[2], 10) * 100 + parseInt(m[1], 10);
    }
    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (m) {
        return parseInt(m[1], 10) * 10000 + parseInt(m[2], 10) * 100 + parseInt(m[3], 10);
    }
    return 0;
}

const MASTER_COL_CONFIG = {
    bills: {
        tableId: 'allBillsTable',
        tbodyId: 'allBillsTableBody',
        toggleBoxId: 'allBillsColToggles',
        storageKey: 'al_karim_bills_hidden_cols_v1',
        cols: [
            { idx: 1, label: 'নং' },
            { idx: 2, label: 'গার্মেন্টস / পার্টি' },
            { idx: 3, label: 'তারিখ' },
            { idx: 4, label: 'বিবরণ' },
            { idx: 5, label: 'কাপড়' },
            { idx: 6, label: 'সাইজ' },
            { idx: 7, label: 'বিল নং' },
            { idx: 8, label: 'পিস' },
            { idx: 9, label: 'দর' },
            { idx: 10, label: 'মোট টাকা' },
            { idx: 11, label: 'মন্তব্য' }
        ]
    },
    credits: {
        tableId: 'allCreditsTable',
        tbodyId: 'allCreditsTableBody',
        toggleBoxId: 'allCreditsColToggles',
        storageKey: 'al_karim_credits_hidden_cols_v1',
        cols: [
            { idx: 1, label: 'নং' },
            { idx: 2, label: 'গার্মেন্টস / পার্টি' },
            { idx: 3, label: 'তারিখ' },
            { idx: 4, label: 'জমা / আদায়' },
            { idx: 5, label: 'মন্তব্য' }
        ]
    },
    summary: {
        tableId: 'allSummaryTable',
        tbodyId: 'allSummaryTableBody',
        toggleBoxId: 'allSummaryColToggles',
        storageKey: 'al_karim_summary_hidden_cols_v1',
        cols: [
            { idx: 1, label: 'নং' },
            { idx: 2, label: 'গার্মেন্টস / পার্টি' },
            { idx: 3, label: 'ঠিকানা' },
            { idx: 4, label: 'মোট কাজ' },
            { idx: 5, label: 'মোট জমা' },
            { idx: 6, label: 'বকেয়া' },
            { idx: 7, label: 'আদায় %' },
            { idx: 8, label: 'বাকি %' }
        ]
    }
};

const masterHiddenCols = {
    bills: (() => { try { return JSON.parse(localStorage.getItem(MASTER_COL_CONFIG.bills.storageKey) || '[]'); } catch (e) { return []; } })(),
    credits: (() => { try { return JSON.parse(localStorage.getItem(MASTER_COL_CONFIG.credits.storageKey) || '[]'); } catch (e) { return []; } })(),
    summary: (() => { try { return JSON.parse(localStorage.getItem(MASTER_COL_CONFIG.summary.storageKey) || '[]'); } catch (e) { return []; } })()
};

function applyMasterTableCols(key) {
    const cfg = MASTER_COL_CONFIG[key];
    if (!cfg) return;
    const hidden = masterHiddenCols[key] || [];
    const box = document.getElementById(cfg.toggleBoxId);
    if (box) {
        box.innerHTML = cfg.cols.map(col => {
            const isHidden = hidden.includes(col.idx);
            return `<label style="display:inline-flex;align-items:center;gap:4px;padding:3px 8px;border-radius:999px;font-size:11px;font-weight:700;cursor:pointer;user-select:none;border:1px solid ${isHidden ? '#cbd5e1' : '#10b981'};background:${isHidden ? '#ffffff' : '#ecfdf5'};color:${isHidden ? '#64748b' : '#065f46'};text-decoration:${isHidden ? 'line-through' : 'none'};">
                <input type="checkbox" ${isHidden ? '' : 'checked'} onchange="toggleMasterTableCol('${key}', ${col.idx})" style="width:12px;height:12px;accent-color:#059669;cursor:pointer;">
                ${col.label}
            </label>`;
        }).join('');
    }
    const styleEl = document.getElementById('masterColsHideStyle');
    if (styleEl) {
        let css = '';
        Object.keys(MASTER_COL_CONFIG).forEach(k => {
            const c = MASTER_COL_CONFIG[k];
            (masterHiddenCols[k] || []).forEach(idx => {
                css += `#${c.tableId} th:nth-child(${idx}), #${c.tableId} td:nth-child(${idx}) { display: none !important; }\n`;
            });
        });
        styleEl.textContent = css;
    }
}

function toggleMasterTableCol(key, colIdx) {
    const list = masterHiddenCols[key] || [];
    if (list.includes(colIdx)) {
        masterHiddenCols[key] = list.filter(c => c !== colIdx);
    } else {
        masterHiddenCols[key] = [...list, colIdx];
    }
    try { localStorage.setItem(MASTER_COL_CONFIG[key].storageKey, JSON.stringify(masterHiddenCols[key])); } catch (e) { }
    applyMasterTableCols(key);
}

function showAllMasterTableCols(key) {
    masterHiddenCols[key] = [];
    try { localStorage.setItem(MASTER_COL_CONFIG[key].storageKey, '[]'); } catch (e) { }
    applyMasterTableCols(key);
}

function buildFilteredPdfBodyAndHead(key, theadColsHtmlList) {
    const cfg = MASTER_COL_CONFIG[key];
    const hidden = masterHiddenCols[key] || [];
    const tbodyClone = document.getElementById(cfg.tbodyId)?.cloneNode(true);
    if (tbodyClone && hidden.length) {
        tbodyClone.querySelectorAll('tr').forEach(tr => {
            [...hidden].sort((a, b) => b - a).forEach(colIdx => {
                const td = tr.children[colIdx - 1];
                if (td) td.remove();
            });
        });
    }
    const theadHtml = theadColsHtmlList
        .filter((_, i) => !hidden.includes(i + 1))
        .join('');
    return { theadHtml: `<tr>${theadHtml}</tr>`, tbodyHtml: tbodyClone ? tbodyClone.innerHTML : '' };
}

function openAllBillsView() {
    document.getElementById('noSelectionView').style.display = 'none';
    document.getElementById('ledgerView').style.display = 'none';
    document.getElementById('allCreditsView').style.display = 'none';
    document.getElementById('allSummaryView').style.display = 'none';
    document.getElementById('memoBooksView').style.display = 'none';
    document.getElementById('memoDraftView').style.display = 'none';
    const ccView = document.getElementById('allCommentsView');
    if (ccView) ccView.style.display = 'none';
    document.getElementById('allBillsView').style.display = 'flex';

    const selectEl = document.getElementById('allBillsClientFilter');
    if (selectEl && sheetsDB) {
        const prevVal = selectEl.value;
        const names = Array.from(new Set((sheetsDB.Debit_Transactions || []).map(r => String(r["Client Name"] || '').trim()).filter(Boolean)))
            .sort((a, b) => a.localeCompare(b, 'bn'));
        selectEl.innerHTML = '<option value="">সব গার্মেন্টস / পার্টি</option>' +
            names.map(n => `<option value="${n.replace(/"/g, '&quot;')}">${n}</option>`).join('');
        if (prevVal && names.includes(prevVal)) selectEl.value = prevVal;
    }
    applyMasterTableCols('bills');
    renderAllBillsTable();
    if (typeof ensureMemoImageMapsLoaded === 'function') {
        ensureMemoImageMapsLoaded().then(() => renderAllBillsTable());
    }
}

function resetAllBillsFilters() {
    document.getElementById('allBillsSearch').value = '';
    document.getElementById('allBillsClientFilter').value = '';
    document.getElementById('allBillsDateFrom').value = '';
    document.getElementById('allBillsDateTo').value = '';
    document.getElementById('allBillsSort').value = 'desc';
    applyMasterTableCols('bills');
    renderAllBillsTable();
    if (typeof ensureMemoImageMapsLoaded === 'function') {
        ensureMemoImageMapsLoaded().then(() => renderAllBillsTable());
    }
}

// গ্রাহকের নাম মূল গ্রাহক তালিকায় যাচাইকৃতভাবে এন্ট্রি আছে কিনা পরীক্ষা করে; না থাকলে নিচে লাল দাগ দেখায়
function isRegisteredClientName(name) {
    const raw = String(name || '').trim();
    if (!raw || !Array.isArray(indexData) || !indexData.length) return false;
    const clean = s => String(s || '').replace(/^\d+\.\s*/, '').replace(/[().?\s]/g, '').toLowerCase();
    const target = clean(raw);
    const found = indexData.find(c => {
        const p = String(c.party_name || '').trim();
        return p === raw || clean(p) === target;
    });
    if (!found) return false;
    if (found.show_in_index === false && String(found.notes || '').includes('স্বয়ংক্রিয়ভাবে যুক্ত')) {
        return false;
    }
    return true;
}

function renderPartyNameWithAlert(displayName, rawName) {
    const nameToCheck = rawName !== undefined ? rawName : displayName;
    if (isRegisteredClientName(nameToCheck)) return displayName;
    return `<span title="গ্রাহক হিসেবে এখনো এন্ট্রি/যাচাই হয়নি বা মিল পাওয়া যায়নি" style="color:#dc2626;border-bottom:2.5px solid #dc2626;padding-bottom:1px;font-weight:800;">${displayName}</span>`;
}

function renderAllBillsTable() {
    const tbody = document.getElementById('allBillsTableBody');
    const badge = document.getElementById('allBillsSummaryBadge');
    if (!tbody || !sheetsDB) return;

    const q = (document.getElementById('allBillsSearch')?.value || '').trim().toLowerCase();
    const clientFilter = (document.getElementById('allBillsClientFilter')?.value || '').trim();
    const dateFromVal = document.getElementById('allBillsDateFrom')?.value || '';
    const dateToVal = document.getElementById('allBillsDateTo')?.value || '';
    const sortDir = document.getElementById('allBillsSort')?.value || 'desc';

    const fromKey = dateFromVal ? parseInt(dateFromVal.replace(/-/g, ''), 10) : 0;
    const toKey = dateToVal ? parseInt(dateToVal.replace(/-/g, ''), 10) : 99999999;

    const rows = (sheetsDB.Debit_Transactions || []).map(r => {
        const clientName = String(r["Client Name"] || '').trim();
        const dateFmt = formatDateString(String(r["Date"] || ''));
        const dateKey = parseBillDateKey(dateFmt);
        const details = String(r["Details"] || r["বিবরণ"] || '');
        const fabric = String(r["Description"] || r["কাপড়"] || '');
        const size = String(r["Size"] || '');
        const billNo = String(r["Bill No"] || '');
        const billEn = billNo.replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d)).replace(/[^\d]/g, '');
        const billNum = billEn ? parseInt(billEn, 10) : 0;
        const qty = r["Qty"] ?? '';
        const rate = r["Rate"] ?? '';
        const total = getDebitRowAmount(r);
        const remarks = String(r["Remarks"] || '').trim();
        return { id: r.id, clientName, dateFmt, dateKey, details, fabric, size, billNo, billNum, qty, rate, total, remarks };
    }).filter(item => {
        if (clientFilter && item.clientName !== clientFilter) return false;
        if (fromKey && item.dateKey && item.dateKey < fromKey) return false;
        if (toKey < 99999999 && item.dateKey && item.dateKey > toKey) return false;
        if (q) {
            const hay = `${item.clientName} ${item.dateFmt} ${item.details} ${item.fabric} ${item.size} ${item.billNo} ${item.remarks}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    rows.sort((a, b) => {
        if (sortDir === 'bill_desc') {
            if (!a.billNum && !b.billNum) return b.dateKey - a.dateKey;
            if (!a.billNum) return 1;
            if (!b.billNum) return -1;
            return b.billNum - a.billNum || (b.dateKey - a.dateKey);
        }
        if (sortDir === 'bill_asc') {
            if (!a.billNum && !b.billNum) return a.dateKey - b.dateKey;
            if (!a.billNum) return 1;
            if (!b.billNum) return -1;
            return a.billNum - b.billNum || (a.dateKey - b.dateKey);
        }
        return sortDir === 'asc' ? (a.dateKey - b.dateKey) : (b.dateKey - a.dateKey);
    });

    const grandTotal = rows.reduce((sum, r) => sum + r.total, 0);
    const totalPieces = rows.reduce((sum, r) => sum + cleanNum(r.qty), 0);
    if (badge) {
        badge.innerHTML = `<span>মোট: ${translateToBengaliDigits(rows.length)}টি বিল</span><span style="color:#64748b;">|</span><span>${formatNumberBengali(totalPieces)} পিস</span><span style="color:#64748b;">|</span><span>${formatNumberBengali(grandTotal, true)}</span>`;
    }

    if (rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="12" style="text-align:center;padding:24px;color:var(--text-muted);">কোনো বিল পাওয়া যায়নি</td></tr>';
        return;
    }

    tbody.innerHTML = rows.map((r, i) => {
        const billKey = String(r.billNo || '').trim();
        const imgId = (typeof memoImageMap !== 'undefined' && memoImageMap[billKey]) ? memoImageMap[billKey] : '';
        const safeBill = billKey.replace(/'/g, '');
        return `
        <tr data-bill="${safeBill}" data-img="${imgId || ''}" onclick="onAllBillsRowClick(event, '${imgId}', '${safeBill}')" style="cursor:pointer;">
            <td>${translateToBengaliDigits(i + 1)}</td>
            <td style="font-weight:700;color:#1d4ed8;cursor:pointer;white-space:nowrap;" onclick="event.stopPropagation(); openClientByName('${r.clientName.replace(/'/g, "\\'")}')">${renderPartyNameWithAlert(r.clientName)}</td>
            <td style="white-space:nowrap;">${translateToBengaliDigits(r.dateFmt)}</td>
            <td>${r.details}</td>
            <td>${r.fabric}</td>
            <td>${r.size}</td>
            <td style="white-space:nowrap;">${translateToBengaliDigits(r.billNo)}${imgId ? ' <span title="ক্লিক করে মেমোর ছবি পাশে দেখুন" style="font-size:12px;">🖼️</span>' : ''}</td>
            <td>${translateToBengaliDigits(r.qty)}</td>
            <td>${translateToBengaliDigits(r.rate)}</td>
            <td style="text-align:right;font-weight:700;">${formatNumberBengali(r.total)}</td>
            <td style="min-width:110px;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;">
                    <span style="font-size:12px;color:#334155;">${r.remarks || '<span style="color:#cbd5e1;">—</span>'}</span>
                    <button type="button" onclick="event.stopPropagation(); editAllBillsRemark(${r.id}, '${(r.remarks || '').replace(/'/g, "\\'")}')" title="মন্তব্য লিখুন/সংশোধন করুন" style="border:none;background:transparent;cursor:pointer;font-size:12px;opacity:0.75;">✏️</button>
                </div>
            </td>
            <td style="text-align:center;white-space:nowrap;">
                <button type="button" onclick="event.stopPropagation(); editMasterDebitById(${r.id})" class="btn-action-icon edit" title="বিল এডিট করুন">✏️</button>
                <button type="button" onclick="event.stopPropagation(); deleteMasterDebitById(${r.id})" class="btn-action-icon delete" title="বিল বাদ দিন">🗑️</button>
            </td>
        </tr>
    `;
    }).join('');
}

function onAllBillsRowClick(ev, imgId, billNo) {
    if (ev && ev.target && ev.target.closest('button, a, input, label')) return;
    if (typeof openInlineMemoImageInPane === 'function') {
        openInlineMemoImageInPane('allBills', null, imgId || '', billNo || '');
    }
}

function toggleAllBillsImagePanel() {
    const pane = document.getElementById('allBillsInlineImagePane');
    if (!pane || typeof openInlineMemoImageInPane !== 'function') return;
    if (pane.style.display === 'flex') {
        if (typeof closePaneImage === 'function') closePaneImage('allBills');
        return;
    }
    const targetTr = document.querySelector('#allBillsTableBody tr[data-img]:not([data-img=""])')
        || document.querySelector('#allBillsTableBody tr[data-bill]');
    if (targetTr) {
        openInlineMemoImageInPane('allBills', null, targetTr.dataset.img || '', targetTr.dataset.bill || '');
    } else {
        openInlineMemoImageInPane('allBills', null, '', '');
    }
}

function onLedgerBillRowClick(ev, imgId, billNo) {
    if (ev && ev.target && ev.target.closest('button, a, input, label')) return;
    if (typeof openInlineMemoImageInPane === 'function') {
        if (!imgId && typeof ensureMemoImageMapsLoaded === 'function') {
            ensureMemoImageMapsLoaded().then(() => {
                const resolved = (typeof memoImageMap !== 'undefined' && memoImageMap[billNo]) ? memoImageMap[billNo] : '';
                openInlineMemoImageInPane('ledger', null, resolved, billNo || '');
            });
            return;
        }
        openInlineMemoImageInPane('ledger', null, imgId || '', billNo || '');
    }
}

async function toggleLedgerImagePanel() {
    const pane = document.getElementById('ledgerInlineImagePane');
    if (!pane || typeof openInlineMemoImageInPane !== 'function') return;
    if (pane.style.display === 'flex') {
        if (typeof closePaneImage === 'function') closePaneImage('ledger');
        return;
    }
    if (typeof ensureMemoImageMapsLoaded === 'function') {
        await ensureMemoImageMapsLoaded();
    }
    const targetTr = document.querySelector('#debitTableBody tr.row-selected[data-bill]')
        || document.querySelector('#debitTableBody tr[data-img]:not([data-img=""])')
        || document.querySelector('#debitTableBody tr[data-bill]');
    if (targetTr) {
        const b = targetTr.dataset.bill || '';
        const img = targetTr.dataset.img || ((typeof memoImageMap !== 'undefined' && memoImageMap[b]) ? memoImageMap[b] : '');
        openInlineMemoImageInPane('ledger', null, img, b);
    } else {
        openInlineMemoImageInPane('ledger', null, '', '');
    }
}

function toggleBillNoSort() {
    const sel = document.getElementById('allBillsSort');
    if (!sel) return;
    sel.value = sel.value === 'bill_desc' ? 'bill_asc' : 'bill_desc';
    applyMasterTableCols('bills');
    renderAllBillsTable();
    if (typeof ensureMemoImageMapsLoaded === 'function') {
        ensureMemoImageMapsLoaded().then(() => renderAllBillsTable());
    }
}

function getPrintDateTimeText() {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    let hrs = now.getHours();
    const mins = String(now.getMinutes()).padStart(2, '0');
    const ampm = hrs >= 12 ? 'PM' : 'AM';
    hrs = hrs % 12 || 12;
    const dateStr = translateToBengaliDigits(`${dd}/${mm}/${yyyy}`);
    const timeStr = translateToBengaliDigits(`${String(hrs).padStart(2, '0')}:${mins}`) + ' ' + ampm;
    return `প্রিন্ট তারিখ ও সময়: ${dateStr}, ${timeStr}`;
}

function updatePrintDateTime() {
    const text = getPrintDateTimeText();
    document.querySelectorAll('.print-datetime').forEach(el => {
        el.innerText = text;
    });
}

function printMasterView(jobTitle) {
    updatePrintDateTime();
    if (window.AndroidBridge && typeof window.AndroidBridge.printPage === 'function') {
        window.AndroidBridge.printPage(jobTitle || 'হিসাব - আল কারিম');
        return;
    }
    if (/;\s*wv\)/i.test(navigator.userAgent)) {
        alert('আপনার ফোনের অ্যাপটি পুরোনো ভার্সনের। প্রিন্ট ও পিডিএফ ব্যবহার করতে উপরের ⚙️ সেটিংস থেকে নতুন HisabPotro.apk আপডেট করে নিন।');
        return;
    }
    window.print();
}

function printAllBills() {
    printMasterView('সমস্ত বিল তালিকা - আল কারিম');
}

async function exportMasterTablePDF({ title, filterNote, summaryText, theadHtml, tbodyHtml, filename, btnId, fallbackPrintTitle }) {
    if (/;\s*wv\)/i.test(navigator.userAgent) && (!window.AndroidBridge || typeof window.AndroidBridge.savePdf !== 'function')) {
        alert('আপনার ফোনের অ্যাপটি পুরোনো ভার্সনের। পিডিএফ ডাউনলোড করতে উপরের ⚙️ সেটিংস থেকে নতুন HisabPotro.apk আপডেট করে নিন।');
        return;
    }
    if (typeof html2pdf === 'undefined') {
        printMasterView(fallbackPrintTitle || title);
        return;
    }

    const btn = btnId ? document.getElementById(btnId) : null;
    if (btn) {
        btn.disabled = true;
        btn.style.opacity = '0.7';
    }

    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.72);display:flex;align-items:center;justify-content:center;color:#fff;font-size:15px;font-weight:700;';
    overlay.innerText = '⏳ PDF তৈরি হচ্ছে, অনুগ্রহ করে অপেক্ষা করুন...';
    document.body.appendChild(overlay);

    const pdfHtml = `
        <div id="pdfAllRoot" style="width:720px;padding:12px;background:#ffffff;color:#000000;font-family:'Nikosh','Noto Sans Bengali',sans-serif;font-size:11px;line-height:1.4;">
            <style>
                #pdfAllRoot .pdf-all-table { width: 100%; border-collapse: collapse; font-size: 9.5px; border: 1.5px solid #064e3b; }
                #pdfAllRoot .pdf-all-table th, #pdfAllRoot .pdf-all-table td { border: 1px solid #334155 !important; padding: 4px 5px !important; color: #0f172a !important; }
                #pdfAllRoot .pdf-all-table th { background: #065f46 !important; color: #ffffff !important; font-weight: 800 !important; font-size: 10px !important; }
                #pdfAllRoot .pdf-all-table tbody tr:nth-child(even) td { background: #f8fafc !important; }
                #pdfAllRoot .pdf-all-table tr { page-break-inside: avoid; break-inside: avoid; }
            </style>
            <div style="text-align:center;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:8px;">
                <div style="font-size:18px;font-weight:800;color:#000;">আল কারিম কম্পিউটার এন্ড এমব্রয়ডারি গার্মেন্টস</div>
                <div style="font-size:11px;color:#333;">শহীদনগর, গেন্ডারিয়া, পুরান ঢাকা | ${title}</div>
                <div style="font-size:10px;color:#475569;margin-top:2px;font-weight:600;">${getPrintDateTimeText()}</div>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;border:1px solid #000;padding:6px 8px;margin-bottom:8px;font-size:10.5px;gap:8px;flex-wrap:wrap;">
                <div><strong>ফিল্টার:</strong> ${filterNote}</div>
                <div><strong>${summaryText}</strong></div>
            </div>
            <table class="pdf-all-table">
                <thead>${theadHtml}</thead>
                <tbody>${tbodyHtml}</tbody>
            </table>
            <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:34px;padding:0 20px;page-break-inside:avoid;">
                <div style="text-align:center;min-width:160px;font-size:11px;"><div style="border-top:1.5px solid #000;padding-top:4px;font-weight:700;">গ্রাহকের স্বাক্ষর</div></div>
                <div style="text-align:center;min-width:160px;font-size:11px;"><div style="border-top:1.5px solid #000;padding-top:4px;font-weight:700;">প্রেরকের স্বাক্ষর</div></div>
            </div>
        </div>
    `;

    try {
        const opt = {
            margin: [8, 8, 8, 8],
            filename: filename,
            image: { type: 'jpeg', quality: 0.95 },
            html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
            pagebreak: { mode: ['css', 'legacy'] }
        };
        if (window.AndroidBridge && typeof window.AndroidBridge.savePdf === 'function') {
            const dataUri = await html2pdf().set(opt).from(pdfHtml).outputPdf('datauristring');
            window.AndroidBridge.savePdf(dataUri, filename);
        } else {
            await html2pdf().set(opt).from(pdfHtml).save();
        }
    } catch (err) {
        console.error('Master PDF failed:', err);
        printMasterView(fallbackPrintTitle || title);
    } finally {
        overlay.remove();
        if (btn) {
            btn.disabled = false;
            btn.style.opacity = '1';
        }
    }
}

async function downloadAllBillsPDF() {
    const clientFilter = (document.getElementById('allBillsClientFilter')?.value || '').trim();
    const dateFrom = document.getElementById('allBillsDateFrom')?.value || '';
    const dateTo = document.getElementById('allBillsDateTo')?.value || '';
    const filterParts = [];
    if (clientFilter) filterParts.push(`গার্মেন্টস: ${clientFilter}`);
    if (dateFrom || dateTo) filterParts.push(`তারিখ: ${dateFrom || '...'} থেকে ${dateTo || '...'}`);
    const { theadHtml, tbodyHtml } = buildFilteredPdfBodyAndHead('bills', [
        '<th>নং</th>',
        '<th>গার্মেন্টস / পার্টির নাম</th>',
        '<th>তারিখ</th>',
        '<th>বিবরণ</th>',
        '<th>কাপড়</th>',
        '<th>সাইজ</th>',
        '<th>বিল নং</th>',
        '<th>পিস</th>',
        '<th>দর</th>',
        '<th style="text-align:right;">মোট টাকা</th>'
    ]);
    await exportMasterTablePDF({
        title: 'সমস্ত বিল তালিকা',
        filterNote: filterParts.length ? filterParts.join(' | ') : 'সকল গার্মেন্টস ও সকল তারিখ',
        summaryText: document.getElementById('allBillsSummaryBadge')?.innerText || '',
        theadHtml,
        tbodyHtml,
        filename: (clientFilter ? clientFilter.replace(/[\\/:*?"<>|]+/g, '_') + '_' : 'All_Bills_') + 'Hisab.pdf',
        btnId: 'allBillsPdfBtn',
        fallbackPrintTitle: 'সমস্ত বিল তালিকা - আল কারিম'
    });
}

function openAllCreditsView() {
    document.getElementById('noSelectionView').style.display = 'none';
    document.getElementById('ledgerView').style.display = 'none';
    document.getElementById('allBillsView').style.display = 'none';
    document.getElementById('allSummaryView').style.display = 'none';
    document.getElementById('memoBooksView').style.display = 'none';
    document.getElementById('memoDraftView').style.display = 'none';
    const ccView = document.getElementById('allCommentsView');
    if (ccView) ccView.style.display = 'none';
    document.getElementById('allCreditsView').style.display = 'flex';

    const selectEl = document.getElementById('allCreditsClientFilter');
    if (selectEl && sheetsDB) {
        const prevVal = selectEl.value;
        const names = Array.from(new Set((sheetsDB.Credit_Transactions || []).map(r => String(r["Client Name"] || '').trim()).filter(Boolean)))
            .sort((a, b) => a.localeCompare(b, 'bn'));
        selectEl.innerHTML = '<option value="">সব গার্মেন্টস / পার্টি</option>' +
            names.map(n => `<option value="${n.replace(/"/g, '&quot;')}">${n}</option>`).join('');
        if (prevVal && names.includes(prevVal)) selectEl.value = prevVal;
    }
    applyMasterTableCols('credits');
    renderAllCreditsTable();
}

function resetAllCreditsFilters() {
    document.getElementById('allCreditsSearch').value = '';
    document.getElementById('allCreditsClientFilter').value = '';
    document.getElementById('allCreditsDateFrom').value = '';
    document.getElementById('allCreditsDateTo').value = '';
    document.getElementById('allCreditsSort').value = 'desc';
    applyMasterTableCols('credits');
    renderAllCreditsTable();
}

function renderAllCreditsTable() {
    const tbody = document.getElementById('allCreditsTableBody');
    const badge = document.getElementById('allCreditsSummaryBadge');
    if (!tbody || !sheetsDB) return;

    const q = (document.getElementById('allCreditsSearch')?.value || '').trim().toLowerCase();
    const clientFilter = (document.getElementById('allCreditsClientFilter')?.value || '').trim();
    const dateFromVal = document.getElementById('allCreditsDateFrom')?.value || '';
    const dateToVal = document.getElementById('allCreditsDateTo')?.value || '';
    const sortDir = document.getElementById('allCreditsSort')?.value || 'desc';

    const fromKey = dateFromVal ? parseInt(dateFromVal.replace(/-/g, ''), 10) : 0;
    const toKey = dateToVal ? parseInt(dateToVal.replace(/-/g, ''), 10) : 99999999;

    const rows = (sheetsDB.Credit_Transactions || []).map(r => {
        const clientName = String(r["Client Name"] || '').trim();
        const dateFmt = formatDateString(String(r["Date"] || ''));
        const dateKey = parseBillDateKey(dateFmt);
        const remarks = String(r["Remarks"] || '');
        const amount = cleanNum(r["Amount"]);
        return { id: r.id, no: r["No"], clientName, dateFmt, dateKey, remarks, amount };
    }).filter(item => {
        if (clientFilter && item.clientName !== clientFilter) return false;
        if (fromKey && item.dateKey && item.dateKey < fromKey) return false;
        if (toKey < 99999999 && item.dateKey && item.dateKey > toKey) return false;
        if (q) {
            const hay = `${item.clientName} ${item.dateFmt} ${item.remarks}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    rows.sort((a, b) => sortDir === 'asc' ? (a.dateKey - b.dateKey) : (b.dateKey - a.dateKey));

    const grandTotal = rows.reduce((sum, r) => sum + r.amount, 0);
    if (badge) {
        badge.innerText = `মোট: ${translateToBengaliDigits(rows.length)}টি আদায় | ${formatNumberBengali(grandTotal, true)}`;
    }

    if (rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--text-muted);">কোনো আদায় পাওয়া যায়নি</td></tr>';
        return;
    }

    tbody.innerHTML = rows.map((r, i) => `
        <tr>
            <td style="text-align:center;">${translateToBengaliDigits(i + 1)}</td>
            <td style="font-weight:700;color:#059669;cursor:pointer;white-space:nowrap;" onclick="openClientByName('${r.clientName.replace(/'/g, "\\'")}')">${renderPartyNameWithAlert(r.clientName)}</td>
            <td style="text-align:center;white-space:nowrap;">${translateToBengaliDigits(r.dateFmt)}</td>
            <td style="text-align:right;font-weight:700;white-space:nowrap;">${formatNumberBengali(r.amount)}</td>
            <td>${r.remarks}</td>
            <td style="text-align:center;white-space:nowrap;">
                <button type="button" onclick="event.stopPropagation(); editMasterCreditById(${r.id})" class="btn-action-icon edit" title="জমা এডিট করুন">✏️</button>
                <button type="button" onclick="event.stopPropagation(); deleteMasterCreditById(${r.id})" class="btn-action-icon delete" title="জমা বাদ দিন">🗑️</button>
            </td>
        </tr>
    `).join('');
}

async function downloadAllCreditsPDF() {
    const clientFilter = (document.getElementById('allCreditsClientFilter')?.value || '').trim();
    const dateFrom = document.getElementById('allCreditsDateFrom')?.value || '';
    const dateTo = document.getElementById('allCreditsDateTo')?.value || '';
    const filterParts = [];
    if (clientFilter) filterParts.push(`গার্মেন্টস: ${clientFilter}`);
    if (dateFrom || dateTo) filterParts.push(`তারিখ: ${dateFrom || '...'} থেকে ${dateTo || '...'}`);
    const { theadHtml, tbodyHtml } = buildFilteredPdfBodyAndHead('credits', [
        '<th style="text-align:center;">নং</th>',
        '<th>গার্মেন্টস / পার্টির নাম</th>',
        '<th style="text-align:center;">তারিখ</th>',
        '<th style="text-align:right;">জমা / আদায় (৳)</th>',
        '<th>মন্তব্য</th>'
    ]);
    await exportMasterTablePDF({
        title: 'সমস্ত আদায় / খরচ প্রদান তালিকা',
        filterNote: filterParts.length ? filterParts.join(' | ') : 'সকল গার্মেন্টস ও সকল তারিখ',
        summaryText: document.getElementById('allCreditsSummaryBadge')?.innerText || '',
        theadHtml,
        tbodyHtml,
        filename: (clientFilter ? clientFilter.replace(/[\\/:*?"<>|]+/g, '_') + '_' : 'All_Credits_') + 'Hisab.pdf',
        btnId: 'allCreditsPdfBtn',
        fallbackPrintTitle: 'সমস্ত আদায় তালিকা - আল কারিম'
    });
}

function openAllSummaryView(mode = 'due') {
    document.getElementById('noSelectionView').style.display = 'none';
    document.getElementById('ledgerView').style.display = 'none';
    document.getElementById('allBillsView').style.display = 'none';
    document.getElementById('allCreditsView').style.display = 'none';
    document.getElementById('memoBooksView').style.display = 'none';
    document.getElementById('memoDraftView').style.display = 'none';
    const ccView = document.getElementById('allCommentsView');
    if (ccView) ccView.style.display = 'none';
    document.getElementById('allSummaryView').style.display = 'flex';

    const modeEl = document.getElementById('allSummaryModeFilter');
    if (modeEl) modeEl.value = mode === 'all' ? 'all' : 'due';
    applyMasterTableCols('summary');
    renderAllSummaryTable();
}

function resetAllSummaryFilters() {
    document.getElementById('allSummarySearch').value = '';
    document.getElementById('allSummaryModeFilter').value = 'all';
    document.getElementById('allSummarySort').value = 'due_desc';
    applyMasterTableCols('summary');
    renderAllSummaryTable();
}

function renderAllSummaryTable() {
    const tbody = document.getElementById('allSummaryTableBody');
    const badge = document.getElementById('allSummaryBadge');
    const titleEl = document.getElementById('allSummaryTitle');
    if (!tbody || !sheetsDB) return;

    const q = (document.getElementById('allSummarySearch')?.value || '').trim().toLowerCase();
    const mode = document.getElementById('allSummaryModeFilter')?.value || 'due';
    const sortBy = document.getElementById('allSummarySort')?.value || 'due_desc';

    if (titleEl) {
        titleEl.innerText = mode === 'due' ? 'বকেয়া তালিকা (সকল বাকি)' : 'সকল গ্রাহকের হিসাব সারসংক্ষেপ';
    }
    if (badge) {
        badge.style.background = mode === 'due' ? '#dc2626' : '#7c3aed';
    }

    const allClientMap = {};
    indexData.forEach(c => {
        allClientMap[c.party_name] = {
            party_name: c.party_name,
            address: c.address || 'N/A',
            show_in_index: c.show_in_index !== false,
            sales: 0,
            paid: 0
        };
    });
    (sheetsDB.Debit_Transactions || []).forEach(row => {
        const cname = String(row["Client Name"] || '').trim();
        if (!cname) return;
        if (!allClientMap[cname]) allClientMap[cname] = { party_name: cname, address: 'N/A', show_in_index: true, sales: 0, paid: 0 };
        allClientMap[cname].sales += getDebitRowAmount(row);
    });
    (sheetsDB.Credit_Transactions || []).forEach(row => {
        const cname = String(row["Client Name"] || '').trim();
        if (!cname) return;
        if (!allClientMap[cname]) allClientMap[cname] = { party_name: cname, address: 'N/A', show_in_index: true, sales: 0, paid: 0 };
        allClientMap[cname].paid += cleanNum(row["Amount"]);
    });

    const rows = Object.values(allClientMap).map(c => {
        const due = Math.max(0, c.sales - c.paid);
        const pct = c.sales > 0 ? Math.min(100, (c.paid / c.sales) * 100) : (c.paid > 0 ? 100 : 0);
        return { ...c, due, pct };
    }).filter(item => {
        if (mode === 'due' && item.due <= 0) return false;
        if (q) {
            const hay = `${item.party_name} ${item.address}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    rows.sort((a, b) => {
        if (sortBy === 'sales_desc') return b.sales - a.sales;
        if (sortBy === 'paid_desc') return b.paid - a.paid;
        if (sortBy === 'name_asc') return a.party_name.localeCompare(b.party_name, 'bn');
        return b.due - a.due;
    });

    const sumSales = rows.reduce((s, r) => s + r.sales, 0);
    const sumPaid = rows.reduce((s, r) => s + r.paid, 0);
    const sumDue = rows.reduce((s, r) => s + r.due, 0);

    if (badge) {
        badge.innerText = `${translateToBengaliDigits(rows.length)} জন | কাজ: ${formatNumberBengali(sumSales, true)} | আদায়: ${formatNumberBengali(sumPaid, true)} | বকেয়া: ${formatNumberBengali(sumDue, true)}`;
    }

    if (rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" style="text-align:center;padding:24px;color:var(--text-muted);">কোনো গ্রাহক পাওয়া যায়নি</td></tr>';
        return;
    }

    tbody.innerHTML = rows.map((r, i) => {
        const duePct = r.sales > 0 ? Math.max(0, 100 - r.pct) : 0;
        const isChecked = r.show_in_index !== false;
        const safeName = r.party_name.replace(/'/g, "\\'");
        return `
        <tr style="${isChecked ? '' : 'opacity:0.62;background:#f8fafc;'}">
            <td style="text-align:center;">${translateToBengaliDigits(i + 1)}</td>
            <td style="font-weight:700;color:#1d4ed8;cursor:pointer;white-space:nowrap;" onclick="openClientByName('${safeName}')">${renderPartyNameWithAlert(r.party_name)} <button type="button" onclick="event.stopPropagation(); editMasterClientByName('${safeName}')" title="গ্রাহকের নাম/ঠিকানা/পৃষ্ঠা এডিট করুন" style="border:none;background:transparent;cursor:pointer;font-size:11px;opacity:0.75;margin-left:3px;">✏️</button></td>
            <td>${r.address}</td>
            <td style="text-align:right;font-weight:600;white-space:nowrap;">${formatNumberBengali(r.sales)}</td>
            <td style="text-align:right;font-weight:700;color:#059669;white-space:nowrap;">${formatNumberBengali(r.paid)}</td>
            <td style="text-align:right;font-weight:700;color:#dc2626;white-space:nowrap;">${formatNumberBengali(r.due)}</td>
            <td style="text-align:right;font-weight:600;color:#059669;white-space:nowrap;">${translateToBengaliDigits(r.pct.toFixed(1))}%</td>
            <td style="text-align:right;font-weight:700;color:#dc2626;white-space:nowrap;">${translateToBengaliDigits(duePct.toFixed(1))}%</td>
            <td style="text-align:center;">
                <input type="checkbox" ${isChecked ? 'checked' : ''} onclick="toggleClientShowInIndex(event, '${safeName}')" title="${isChecked ? 'সূচি ও সামারিতে সক্রিয় (বাদ দিতে আনচেক করুন)' : 'সূচি থেকে বাদ দেওয়া (যোগ করতে টিক দিন)'}" style="width:16px;height:16px;accent-color:#059669;cursor:pointer;vertical-align:middle;">
            </td>
        </tr>
    `;
    }).join('');
}

async function toggleClientShowInIndex(ev, partyName) {
    if (ev) ev.stopPropagation();
    const client = indexData.find(c => c.party_name === partyName);
    if (!client) return;
    const nextVal = !!(ev?.target ? ev.target.checked : client.show_in_index === false);
    client.show_in_index = nextVal;

    if (sheetsDB && Array.isArray(sheetsDB.Client_Index)) {
        const sRow = sheetsDB.Client_Index.find(r => r["Party Name"] === partyName);
        if (sRow) sRow["Show In Index"] = nextVal;
    }

    renderClientList(indexData);
    calculateGlobalSummary();
    renderAllSummaryTable();
    if (currentSelectedClient && currentSelectedClient.party_name === partyName) {
        updateLedgerIndexToggleBtn(client);
    }

    if (client.raw_client_no) {
        try {
            await sbRequest(`al_karim_clients?client_no=eq.${client.raw_client_no}`, 'PATCH', { show_in_index: nextVal });
        } catch (e) {
            console.warn('Client show_in_index sync failed:', e);
        }
    }
}

async function downloadAllSummaryPDF() {
    const mode = document.getElementById('allSummaryModeFilter')?.value || 'due';
    const { theadHtml, tbodyHtml } = buildFilteredPdfBodyAndHead('summary', [
        '<th>নং</th>',
        '<th>গার্মেন্টস / পার্টির নাম</th>',
        '<th>ঠিকানা</th>',
        '<th style="text-align:right;">মোট কাজ</th>',
        '<th style="text-align:right;">মোট আদায়</th>',
        '<th style="text-align:right;">বকেয়া</th>',
        '<th style="text-align:right;">আদায় %</th>',
        '<th style="text-align:right;">বাকি %</th>'
    ]);
    await exportMasterTablePDF({
        title: mode === 'due' ? 'বকেয়া তালিকা (সকল বাকি)' : 'সকল গ্রাহকের হিসাব সারসংক্ষেপ',
        filterNote: mode === 'due' ? 'শুধু বকেয়া আছে এমন গ্রাহক' : 'সকল গ্রাহক তালিকা',
        summaryText: document.getElementById('allSummaryBadge')?.innerText || '',
        theadHtml,
        tbodyHtml,
        filename: (mode === 'due' ? 'All_Due_' : 'All_Clients_Summary_') + 'Hisab.pdf',
        btnId: 'allSummaryPdfBtn',
        fallbackPrintTitle: 'গ্রাহক ও বকেয়া সারসংক্ষেপ - আল কারিম'
    });
}


function openClientByName(partyName) {
    const idx = indexData.findIndex(c => c.party_name === partyName);
    if (idx === -1) return;
    if (document.getElementById('searchInput').value) {
        document.getElementById('searchInput').value = '';
        renderClientList(indexData);
    }
    const visibleList = indexData.filter(c => c.show_in_index !== false);
    const visIdx = visibleList.findIndex(c => c.party_name === partyName);
    const allRows = document.querySelectorAll('#clientTableBody .client-row');
    const targetRow = visIdx !== -1 ? allRows[visIdx] : null;
    selectClient(indexData[idx], targetRow);
    if (targetRow) targetRow.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function numberToBengaliWords(num) {
    const n = Math.round(Math.abs(Number(num) || 0));
    if (n === 0) return 'শূন্য টাকা';
    const words = [
        '', 'এক', 'দুই', 'তিন', 'চার', 'পাঁচ', 'ছয়', 'সাত', 'আট', 'নয়', 'দশ',
        'এগারো', 'বারো', 'তেরো', 'চৌদ্দ', 'পনেরো', 'ষোল', 'সতেরো', 'আঠারো', 'উনিশ', 'বিশ',
        'একুশ', 'বাইশ', 'তেইশ', 'চব্বিশ', 'পঁচিশ', 'ছাব্বিশ', 'সাতাশ', 'আটাশ', 'ঊনত্রিশ', 'ত্রিশ',
        'একত্রিশ', 'বত্রিশ', 'তেত্রিশ', 'চৌত্রিশ', 'পঁয়ত্রিশ', 'ছত্রিশ', 'সাইত্রিশ', 'আটত্রিশ', 'ঊনচল্লিশ', 'চল্লিশ',
        'একচল্লিশ', 'বিয়াল্লিশ', 'তেতাল্লিশ', 'চুয়াল্লিশ', 'পঁয়তাল্লিশ', 'ছেচল্লিশ', 'সাতচল্লিশ', 'আটচল্লিশ', 'ঊনপঞ্চাশ', 'পঞ্চাশ',
        'একান্ন', 'বাহান্ন', 'তিপ্পান্ন', 'চুয়ান্ন', 'পঞ্চান্ন', 'ছাপ্পান্ন', 'সাতান্ন', 'আটান্ন', 'ঊনষাট', 'ষাট',
        'একষট্টি', 'বাষট্টি', 'তেষট্টি', 'চৌষট্টি', 'পঁয়ষট্টি', 'ছেষট্টি', 'সাতষট্টি', 'আটষট্টি', 'ঊনসত্তর', 'সত্তর',
        'একাত্তর', 'বাহাত্তর', 'তিয়াত্তর', 'চুয়াত্তর', 'পঁচাত্তর', 'ছিয়াত্তর', 'সাতাত্তর', 'আটাত্তর', 'ঊনআশি', 'আশি',
        'একাশি', 'বিরাশি', 'তিরাশি', 'চুরাশি', 'পঁচাশি', 'ছিয়াশি', 'সাতাশি', 'আটাশি', 'ঊননব্বই', 'নব্বই',
        'একানব্বই', 'বিরানব্বই', 'তিরানব্বই', 'চুরানব্বই', 'পঁচানব্বই', 'ছিয়ানব্বই', 'সাতানব্বই', 'আটানব্বই', 'নিরানব্বই'
    ];
    function under1000(v) {
        let s = '';
        const h = Math.floor(v / 100);
        const r = v % 100;
        if (h > 0) s += words[h] + ' শত';
        if (r > 0) s += (s ? ' ' : '') + words[r];
        return s;
    }
    const crore = Math.floor(n / 10000000);
    const lakh = Math.floor((n % 10000000) / 100000);
    const thousand = Math.floor((n % 100000) / 1000);
    const rest = n % 1000;
    const parts = [];
    if (crore > 0) parts.push((crore >= 100 ? under1000(crore) : words[crore]) + ' কোটি');
    if (lakh > 0) parts.push(words[lakh] + ' লাখ');
    if (thousand > 0) parts.push(words[thousand] + ' হাজার');
    if (rest > 0) parts.push(under1000(rest));
    return (num < 0 ? 'মাইনাস ' : '') + parts.join(' ') + ' টাকা';
}

function renderDashboard() {
    if (!sheetsDB) return;

    const debits = sheetsDB.Debit_Transactions || [];
    const credits = sheetsDB.Credit_Transactions || [];
    const hiddenClientSet = new Set(indexData.filter(c => c.show_in_index === false).map(c => c.party_name));
    const activeClients = indexData.filter(c => c.show_in_index !== false);

    let totalSales = 0;
    let totalPayments = 0;
    const clientMap = {};

    activeClients.forEach(c => {
        clientMap[c.party_name] = {
            party_name: c.party_name,
            displayName: formatPartyName(c.party_name),
            sales: 0,
            paid: 0
        };
    });

    let totalDebitPieces = 0;
    let activeDebitCount = 0;
    debits.forEach(row => {
        const cname = String(row["Client Name"] || "");
        if (hiddenClientSet.has(cname)) return;
        activeDebitCount++;
        const amt = getDebitRowAmount(row);
        totalDebitPieces += cleanNum(row["Qty"] !== undefined ? row["Qty"] : row.qty);
        totalSales += amt;
        if (!clientMap[cname]) {
            clientMap[cname] = { party_name: cname, displayName: formatPartyName(cname), sales: 0, paid: 0 };
        }
        clientMap[cname].sales += amt;
    });

    credits.forEach(row => {
        const cname = String(row["Client Name"] || "");
        if (hiddenClientSet.has(cname)) return;
        const amt = cleanNum(row["Amount"]);
        totalPayments += amt;
        if (!clientMap[cname]) {
            clientMap[cname] = { party_name: cname, displayName: formatPartyName(cname), sales: 0, paid: 0 };
        }
        clientMap[cname].paid += amt;
    });

    const totalDue = Math.max(0, totalSales - totalPayments);
    const paidPct = totalSales > 0 ? Math.min(100, (totalPayments / totalSales) * 100) : 0;
    const duePct = totalSales > 0 ? Math.max(0, 100 - paidPct) : 0;

    document.getElementById('dashTotalSales').innerText = formatNumberBengali(totalSales, true);
    document.getElementById('dashTotalSalesWords').innerText = numberToBengaliWords(totalSales);
    document.getElementById('dashTotalDebitRows').innerText = `মোট ${translateToBengaliDigits(activeDebitCount)}টি বিল • ${formatNumberBengali(totalDebitPieces)} পিস`;
    document.getElementById('dashTotalPaid').innerText = formatNumberBengali(totalPayments, true);
    document.getElementById('dashTotalPaidWords').innerText = numberToBengaliWords(totalPayments);
    document.getElementById('dashPaidPercentBadge').innerText = `${translateToBengaliDigits(paidPct.toFixed(1))}%`;
    document.getElementById('dashTotalDue').innerText = formatNumberBengali(totalDue, true);
    document.getElementById('dashTotalDueWords').innerText = numberToBengaliWords(totalDue);
    document.getElementById('dashDuePercentBadge').innerText = `${translateToBengaliDigits(duePct.toFixed(1))}%`;
    document.getElementById('dashTotalClients').innerText = `${translateToBengaliDigits(activeClients.length)} জন`;

    const activeCount = Object.values(clientMap).filter(c => c.sales > 0 || c.paid > 0).length;
    document.getElementById('dashActiveClientsText').innerText = `${translateToBengaliDigits(activeCount)}টি কোম্পানির লেনদেন সক্রিয়`;

    const circumference = 2 * Math.PI * 50; // 314.16
    document.getElementById('dashCircleArc').style.strokeDashoffset = (circumference * (1 - paidPct / 100)).toFixed(2);
    document.getElementById('dashCirclePct').innerText = `${translateToBengaliDigits(paidPct.toFixed(1))}%`;
    document.getElementById('dashProgressBadge').innerText = `${translateToBengaliDigits(paidPct.toFixed(1))}% আদায়`;
    document.getElementById('dashProgressTotalLabel').innerText = `🔵 মোট কাজ: ${formatNumberBengali(totalSales, true)}`;
    document.getElementById('dashProgressPaidLabel').innerText = `🟢 আদায়: ${formatNumberBengali(totalPayments, true)} (${translateToBengaliDigits(paidPct.toFixed(1))}%)`;
    document.getElementById('dashProgressDueLabel').innerText = `🔴 বাকি: ${formatNumberBengali(totalDue, true)} (${translateToBengaliDigits(duePct.toFixed(1))}%)`;

    const companies = Object.values(clientMap).map(c => ({
        ...c,
        due: Math.max(0, c.sales - c.paid),
        pct: c.sales > 0 ? Math.min(100, (c.paid / c.sales) * 100) : (c.paid > 0 ? 100 : 0)
    }));

    // Top companies by sales
    const topBySales = [...companies].filter(c => c.sales > 0 || c.paid > 0).sort((a, b) => b.sales - a.sales).slice(0, 8);
    const topBody = document.getElementById('dashTopCompaniesBody');
    topBody.innerHTML = topBySales.map(c => {
        const badgeClass = c.pct >= 70 ? 'good' : (c.pct >= 30 ? 'mid' : 'low');
        return `<tr onclick="openClientByName('${c.party_name.replace(/'/g, "\\'")}')">
            <td style="font-weight: 600;">${c.displayName}</td>
            <td style="text-align: right;">${formatNumberBengali(c.sales)}</td>
            <td style="text-align: right; color: #059669; font-weight: 600;">${formatNumberBengali(c.paid)}</td>
            <td style="text-align: right;"><span class="dash-badge ${badgeClass}">${translateToBengaliDigits(c.pct.toFixed(0))}%</span></td>
        </tr>`;
    }).join('') || '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">কোনো ডাটা নেই</td></tr>';

    // Top companies by highest due
    const topByDue = [...companies].filter(c => c.due > 0).sort((a, b) => b.due - a.due).slice(0, 8);
    const dueBody = document.getElementById('dashDueCompaniesBody');
    dueBody.innerHTML = topByDue.map(c => {
        const badgeClass = c.pct >= 70 ? 'good' : (c.pct >= 30 ? 'mid' : 'low');
        return `<tr onclick="openClientByName('${c.party_name.replace(/'/g, "\\'")}')">
            <td style="font-weight: 600;">${c.displayName}</td>
            <td style="text-align: right;">${formatNumberBengali(c.sales)}</td>
            <td style="text-align: right; color: #dc2626; font-weight: 600;">${formatNumberBengali(c.due)}</td>
            <td style="text-align: right;"><span class="dash-badge ${badgeClass}">${translateToBengaliDigits(c.pct.toFixed(0))}%</span></td>
        </tr>`;
    }).join('') || '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);">কোনো বকেয়া নেই</td></tr>';

    lastDashboardCompanies = companies;
    renderDashBarChart();
}

let dashBarMode = 'combined';
let lastDashboardCompanies = [];

function setDashBarMode(mode) {
    dashBarMode = mode;
    const tabColors = {
        combined: { bg: '#065f46', border: '#065f46', text: '#ffffff', inactiveBg: '#f8fafc', inactiveBorder: '#cbd5e1', inactiveText: '#334155' },
        sales: { bg: '#1d4ed8', border: '#1d4ed8', text: '#ffffff', inactiveBg: '#eff6ff', inactiveBorder: '#93c5fd', inactiveText: '#1d4ed8' },
        paid: { bg: '#059669', border: '#059669', text: '#ffffff', inactiveBg: '#ecfdf5', inactiveBorder: '#6ee7b7', inactiveText: '#047857' },
        due: { bg: '#e11d48', border: '#e11d48', text: '#ffffff', inactiveBg: '#fff1f2', inactiveBorder: '#fda4af', inactiveText: '#be123c' }
    };
    document.querySelectorAll('#dashBarTabs button').forEach(btn => {
        const m = btn.getAttribute('data-mode');
        const c = tabColors[m] || tabColors.combined;
        const active = m === mode;
        btn.style.background = active ? c.bg : c.inactiveBg;
        btn.style.borderColor = active ? c.border : c.inactiveBorder;
        btn.style.color = active ? c.text : c.inactiveText;
        btn.style.fontWeight = active ? '800' : '700';
    });
    renderDashBarChart();
}

function renderDashBarChart() {
    if (typeof Chart === 'undefined') return;
    const canvas = document.getElementById('dashBarChart');
    if (!canvas) return;
    const barCtx = canvas.getContext('2d');
    if (dashBarChartInstance) dashBarChartInstance.destroy();

    const titleEl = document.getElementById('dashBarChartTitle');
    let list = [];
    let datasets = [];

    const makeBarGrad = (cTop, cBot) => {
        const g = barCtx.createLinearGradient(0, 0, 0, 260);
        g.addColorStop(0, cTop);
        g.addColorStop(1, cBot);
        return g;
    };
    const blueGrad = makeBarGrad('#3b82f6', '#1d4ed8');
    const greenGrad = makeBarGrad('#10b981', '#047857');
    const redGrad = makeBarGrad('#fb7185', '#e11d48');

    const barStyle = {
        borderRadius: { topLeft: 6, topRight: 6 },
        borderColor: '#ffffff',
        borderWidth: 1.5,
        borderSkipped: false,
        barPercentage: 1.0,
        categoryPercentage: 0.96
    };

    if (dashBarMode === 'sales') {
        if (titleEl) titleEl.innerText = '📊 সবচেয়ে বেশি কাজ হওয়া ১৫টি প্রতিষ্ঠান';
        list = [...lastDashboardCompanies].filter(c => c.sales > 0).sort((a, b) => b.sales - a.sales).slice(0, 15);
        datasets = [
            { ...barStyle, label: 'মোট কাজ (বিল)', data: list.map(c => c.sales), backgroundColor: blueGrad, labelColor: '#1e40af' }
        ];
    } else if (dashBarMode === 'paid') {
        if (titleEl) titleEl.innerText = '📊 সবচেয়ে বেশি টাকা আদায় হওয়া ১৫টি প্রতিষ্ঠান';
        list = [...lastDashboardCompanies].filter(c => c.paid > 0).sort((a, b) => b.paid - a.paid).slice(0, 15);
        datasets = [
            { ...barStyle, label: 'আদায় (জমা)', data: list.map(c => c.paid), backgroundColor: greenGrad, labelColor: '#065f46' }
        ];
    } else if (dashBarMode === 'due') {
        if (titleEl) titleEl.innerText = '📊 সবচেয়ে বেশি বকেয়া থাকা ১৫টি প্রতিষ্ঠান';
        list = [...lastDashboardCompanies].filter(c => c.due > 0).sort((a, b) => b.due - a.due).slice(0, 15);
        datasets = [
            { ...barStyle, label: 'বকেয়া (বাকি)', data: list.map(c => c.due), backgroundColor: redGrad, labelColor: '#b91c1c' }
        ];
    } else {
        if (titleEl) titleEl.innerText = '📊 সমন্বিত হিসাব: কাজ, আদায় ও বকেয়া (সর্বোচ্চ কাজ অনুযায়ী)';
        list = [...lastDashboardCompanies].filter(c => c.sales > 0).sort((a, b) => b.sales - a.sales).slice(0, 10);
        datasets = [
            { ...barStyle, label: 'মোট কাজ (বিল)', data: list.map(c => c.sales), backgroundColor: blueGrad, labelColor: '#1e40af' },
            { ...barStyle, label: 'আদায় (জমা)', data: list.map(c => c.paid), backgroundColor: greenGrad, labelColor: '#065f46' },
            { ...barStyle, label: 'বকেয়া (বাকি)', data: list.map(c => c.due), backgroundColor: redGrad, labelColor: '#b91c1c' }
        ];
    }

    const barValueLabelsPlugin = {
        id: 'barValueLabels',
        afterDatasetsDraw(chart) {
            const { ctx } = chart;
            ctx.save();
            ctx.font = "bold 11px 'Nikosh', sans-serif";
            ctx.textAlign = 'left';
            ctx.textBaseline = 'middle';
            chart.data.datasets.forEach((dataset, datasetIndex) => {
                const meta = chart.getDatasetMeta(datasetIndex);
                meta.data.forEach((bar, index) => {
                    const val = dataset.data[index];
                    if (!val || val <= 0) return;
                    ctx.save();
                    ctx.translate(bar.x, bar.y - 6);
                    ctx.rotate(-Math.PI / 2);
                    ctx.fillStyle = dataset.labelColor || '#1e40af';
                    ctx.fillText(formatNumberBengali(val), 0, 0);
                    ctx.restore();
                });
            });
            ctx.restore();
        }
    };

    dashBarChartInstance = new Chart(barCtx, {
        type: 'bar',
        data: {
            labels: list.map(c => c.displayName.length > 12 ? c.displayName.slice(0, 12) + '…' : c.displayName),
            datasets: datasets
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            layout: { padding: { top: 64 } },
            animation: {
                duration: 900,
                easing: 'easeOutQuart',
                delay: (ctx) => {
                    if (ctx.type === 'data' && ctx.mode === 'default') {
                        return ctx.dataIndex * 65 + ctx.datasetIndex * 85;
                    }
                    return 0;
                }
            },
            plugins: {
                legend: { position: 'bottom', labels: { font: { family: "'Nikosh', sans-serif", size: 12 } } }
            },
            scales: {
                x: { ticks: { font: { family: "'Nikosh', sans-serif", size: 11 } } },
                y: {
                    beginAtZero: true,
                    ticks: {
                        font: { family: "'Nikosh', sans-serif", size: 11 },
                        callback: (v) => formatNumberBengali(v)
                    }
                }
            }
        },
        plugins: [barValueLabelsPlugin]
    });
}

// Calculate and display global totals
function calculateGlobalSummary() {
    let totalSales = 0;
    let totalPayments = 0;

    if (sheetsDB) {
        (sheetsDB.Debit_Transactions || []).forEach(row => {
            totalSales += getDebitRowAmount(row);
        });
        (sheetsDB.Credit_Transactions || []).forEach(row => {
            totalPayments += cleanNum(row["Amount"]);
        });
        renderDashboard();
    }
}

const SUPABASE_URL = 'https://jytbjkdghovkwkakvxkw.supabase.co';
const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp5dGJqa2RnaG92a3drYWt2eGt3Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU3NTM3MDgsImV4cCI6MjExMTMyOTcwOH0.SKH-aR1PjuOyG8ecjIztVxHsdOVKfdaW0c2I-YXcu5Q';

async function sbRequest(path, method = 'GET', body = null, extraHeaders = {}) {
    const headers = {
        'apikey': SUPABASE_KEY,
        'Authorization': `Bearer ${SUPABASE_KEY}`,
        'Content-Type': 'application/json',
        'Range': '0-9999',
        ...extraHeaders
    };
    const opts = { method, headers };
    if (body !== null) opts.body = JSON.stringify(body);
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, opts);
    if (!res.ok) {
        const errText = await res.text();
        throw new Error(`Supabase ${res.status}: ${errText}`);
    }
    const text = await res.text();
    return text ? JSON.parse(text) : null;
}

async function sbFetchAll(basePath) {
    let all = [];
    let offset = 0;
    const sep = basePath.includes('?') ? '&' : '?';
    while (true) {
        const page = await sbRequest(`${basePath}${sep}limit=1000&offset=${offset}`);
        if (!Array.isArray(page) || !page.length) break;
        all = all.concat(page);
        if (page.length < 1000) break;
        offset += 1000;
    }
    return all;
}

// মাস্টার প্যানেল (সমস্ত বিল / সকল জমা / বকেয়া-গ্রাহক) থেকে সরাসরি এডিট ও বাদ দেওয়ার হেল্পার
function editMasterDebitById(id) {
    const raw = (sheetsDB?.Debit_Transactions || []).find(r => r.id === id);
    if (!raw) return;
    const cname = String(raw["Client Name"] || '').trim();
    currentSelectedClient = indexData.find(c => c.party_name === cname) || { party_name: cname, page: raw["Ledger Page"] || 1 };
    const billKey = String(raw["Bill No"] || '').trim();
    const imgId = (typeof memoImageMap !== 'undefined' && memoImageMap[billKey]) ? memoImageMap[billKey] : '';
    if (typeof openInlineMemoImageInPane === 'function' && billKey) {
        openInlineMemoImageInPane('allBills', null, imgId, billKey);
    }
    openTransactionModal('debit', false, {
        id: raw.id,
        no: raw["No"],
        date: raw["Date"] || '',
        bi_ka: raw["বিবরণ"] || '',
        description: raw["কাপড়"] || '',
        size: raw["Size"] || '',
        model: raw["Model"] || '',
        bill: raw["Bill No"] || '',
        qty: raw["Qty"] || 0,
        taka: raw["Rate"] || 0,
        pd: raw["PD"] || 0,
        total: raw["Total"] || 0,
        remarks: raw["Remarks"] || ''
    });
}

function deleteMasterDebitById(id) {
    const raw = (sheetsDB?.Debit_Transactions || []).find(r => r.id === id);
    if (!raw) return;
    const cname = String(raw["Client Name"] || '').trim();
    currentSelectedClient = indexData.find(c => c.party_name === cname) || { party_name: cname, page: raw["Ledger Page"] || 1 };
    clientToDelete = null;
    transToDelete = { type: 'debit', id: raw.id, no: raw["No"] };
    document.getElementById('deleteModalMsg').innerText = `আপনি কি নিশ্চিতভাবে "${cname}"-এর বিল নং "${raw["Bill No"] || raw["No"]}" বাদ/ডিলিট করতে চান?`;
    openModal('deleteModal');
}

function editMasterCreditById(id) {
    const raw = (sheetsDB?.Credit_Transactions || []).find(r => r.id === id);
    if (!raw) return;
    const cname = String(raw["Client Name"] || '').trim();
    currentSelectedClient = indexData.find(c => c.party_name === cname) || { party_name: cname, page: raw["Ledger Page"] || 1 };
    openTransactionModal('credit', false, {
        id: raw.id,
        no: raw["No"],
        date: raw["Date"] || '',
        amount: raw["Amount"] || 0,
        remarks: raw["Remarks"] || ''
    });
}

function deleteMasterCreditById(id) {
    const raw = (sheetsDB?.Credit_Transactions || []).find(r => r.id === id);
    if (!raw) return;
    const cname = String(raw["Client Name"] || '').trim();
    currentSelectedClient = indexData.find(c => c.party_name === cname) || { party_name: cname, page: raw["Ledger Page"] || 1 };
    clientToDelete = null;
    transToDelete = { type: 'credit', id: raw.id, no: raw["No"] };
    document.getElementById('deleteModalMsg').innerText = `আপনি কি নিশ্চিতভাবে "${cname}"-এর জমা এন্ট্রি (${formatNumberBengali(cleanNum(raw["Amount"]), true)}) বাদ/ডিলিট করতে চান?`;
    openModal('deleteModal');
}

function editMasterClientByName(partyName) {
    const cl = indexData.find(c => c.party_name === partyName);
    if (!cl) return;
    currentSelectedClient = cl;
    openClientModal(false);
}

// Load Settings and Data on start (Ultra-fast Supabase PostgreSQL Sync)
async function loadData(isRefresh = false) {
    const refreshBtn = document.getElementById('refreshBtn');
    if (isRefresh && refreshBtn) {
        refreshBtn.classList.add('loading');
    }
    try {
        console.log('Supabase Sync Mode active');
        const [clients, debits, credits, notes] = await Promise.all([
            sbFetchAll('al_karim_clients?select=*&order=client_no.asc'),
            sbFetchAll('al_karim_debits?select=*&order=row_no.asc,id.asc'),
            sbFetchAll('al_karim_credits?select=*&order=row_no.asc,id.asc'),
            sbRequest('al_karim_notes?select=*&order=created_at.desc').catch(() => [])
        ]);
        if (typeof notesDB !== 'undefined') {
            notesDB = Array.isArray(notes) ? notes : [];
            if (typeof renderDashPendingNotes === 'function') renderDashPendingNotes();
        }

        sheetsDB = {
            Client_Index: (clients || []).map(r => ({
                "Client No": r.client_no,
                "Party Name": r.party_name,
                "Address": r.address || "",
                "Ledger Page": r.ledger_page,
                "PDF Page": r.pdf_page,
                "Notes": r.notes || "",
                "Show In Index": r.show_in_index !== false
            })),
            Debit_Transactions: (debits || []).map(r => ({
                id: r.id,
                "Client Name": r.client_name,
                "Ledger Page": r.ledger_page,
                "No": r.row_no,
                "Date": r.date || "",
                "বিবরণ": r.bi_ka || "",
                "কাপড়": r.description || "",
                "Size": r.size || "",
                "Model": r.model || "",
                "Bill No": r.bill_no || "",
                "Qty": r.qty,
                "Rate": r.rate,
                "PD": r.pd,
                "Total": r.total,
                "Remarks": r.remarks || ""
            })),
            Credit_Transactions: (credits || []).map(r => ({
                id: r.id,
                "Client Name": r.client_name,
                "Ledger Page": r.ledger_page,
                "No": r.row_no,
                "Date": r.date || "",
                "Amount": r.amount,
                "Remarks": r.remarks || ""
            }))
        };

        googleSheetsURL = SUPABASE_URL;
        indexData = sheetsDB.Client_Index.map(row => ({
            no: translateToBengaliDigits(String(row["Client No"] || "")),
            raw_client_no: cleanNum(row["Client No"] || 0),
            party_name: String(row["Party Name"] || ""),
            address: String(row["Address"] || ""),
            page: parseInt(cleanNum(row["Ledger Page"] || 0)),
            notes: String(row["Notes"] || ""),
            show_in_index: row["Show In Index"] !== false
        }));
        const prevSelectedParty = currentSelectedClient ? currentSelectedClient.party_name : null;
        calculateGlobalSummary();
        const searchQ = (document.getElementById('searchInput')?.value || '').toLowerCase();
        const listToRender = searchQ
            ? indexData.filter(c => c.party_name.toLowerCase().includes(searchQ) || c.address.toLowerCase().includes(searchQ))
            : indexData;
        renderClientList(listToRender);

        // If a client was previously selected, re-select them to refresh their table too
        if (isRefresh && prevSelectedParty) {
            const match = indexData.find(x => x.party_name === prevSelectedParty);
            if (match) {
                const matchIdx = listToRender.findIndex(x => x.party_name === prevSelectedParty);
                const rows = document.querySelectorAll('#clientTableBody .client-row');
                const targetRow = matchIdx >= 0 ? rows[matchIdx] : null;
                if (document.getElementById('ledgerView')?.style.display !== 'none') {
                    selectClient(match, targetRow);
                }
            }
        }
        if (typeof syncLiveSupabaseToMemoDraft === 'function') {
            syncLiveSupabaseToMemoDraft();
            if (document.getElementById('memoDraftView')?.style.display !== 'none' && typeof renderMemoDraftTable === 'function') {
                renderMemoDraftTable();
            }
        }
        if (isRefresh) {
            if (document.getElementById('allBillsView')?.style.display !== 'none') renderAllBillsTable();
            if (document.getElementById('allCreditsView')?.style.display !== 'none') renderAllCreditsTable();
            if (document.getElementById('allSummaryView')?.style.display !== 'none') renderAllSummaryTable();
        }
        return;

        // Fallback Local JSON Mode
        console.log('Local Mode active');
        const response = await fetch('data/json/index_data.json' + (isRefresh ? '?t=' + Date.now() : ''));
        if (!response.ok) throw new Error('Index data load failed');
        indexData = await response.json();
        calculateGlobalSummary();
        renderClientList(indexData);
    } catch (err) {
        console.error(err);
        alert('ডেটা লোড করতে ব্যর্থ হয়েছে। নিশ্চিত করুন ফাইলগুলো সঠিক স্থানে আছে।');
    } finally {
        if (isRefresh && refreshBtn) {
            setTimeout(() => refreshBtn.classList.remove('loading'), 600); // smooth spin animation time
        }
    }
}

window.addEventListener('DOMContentLoaded', () => loadData(false));

document.addEventListener('click', (e) => {
    const pop = document.getElementById('memoHeaderFilterPopover');
    if (pop && pop.style.display === 'flex' && !e.target.closest('#memoHeaderFilterPopover') && !e.target.closest('#thMemoNoFilter') && !e.target.closest('#thMemoPartyFilter')) {
        closeMemoColFilter();
    }
    if (e.target.closest('button, a, input, select')) return;
    const tr = e.target.closest('#memoDraftTableBody tr:not(.memo-subtotal-row), #allBillsTableBody tr, #allCreditsTableBody tr, #allSummaryTableBody tr, #debitTableBody tr, #creditTableBody tr');
    if (!tr || !tr.parentElement) return;
    if (e.ctrlKey || e.metaKey) {
        tr.classList.toggle('row-selected');
        window.getSelection()?.removeAllRanges();
        updateMemoDraftSelectionSum();
        return;
    }
    const selectedSiblings = tr.parentElement.querySelectorAll('tr.row-selected');
    const alreadyOnly = tr.classList.contains('row-selected') && selectedSiblings.length === 1;
    selectedSiblings.forEach(r => r.classList.remove('row-selected'));
    if (!alreadyOnly) tr.classList.add('row-selected');
    updateMemoDraftSelectionSum();
});

// বাম পাশের গ্রাহক তালিকা প্যানেল গুটিয়ে বড় ডিসপ্লে দেখা বা আবার খোলার ফাংশন (Sidebar Toggle)
function toggleSidebarCollapse(forceState) {
    const container = document.querySelector('.container');
    if (!container) return;
    // forceState দিলে সেটাই বসবে, না দিলে বর্তমান অবস্থার বিপরীত হবে (খোলা থাকলে বন্ধ, বন্ধ থাকলে খোলা)
    const next = typeof forceState === 'boolean'
        ? forceState
        : !container.classList.contains('sidebar-collapsed');
    container.classList.toggle('sidebar-collapsed', next);
    // localStorage-এ সেভ রাখা হয় যেন পেজ রিলোড করলেও আপনার পছন্দ মনে থাকে
    try { localStorage.setItem('al_karim_sidebar_collapsed', next ? '1' : '0'); } catch (e) { }
    // প্যানেল ছোট/বড় হলে ড্যাশবোর্ডের বার-চার্ট যেন নতুন মাপে সুন্দরভাবে বসে (Resize)
    if (typeof dashBarChartInstance !== 'undefined' && dashBarChartInstance) {
        setTimeout(() => dashBarChartInstance.resize(), 240);
    }
}

// পেজ পুরোপুরি লোড হলে (DOMContentLoaded) আগে প্যানেল গুটানো ছিল কিনা তা চেক করে
window.addEventListener('DOMContentLoaded', () => {
    try {
        if (window.innerWidth > 768 && localStorage.getItem('al_karim_sidebar_collapsed') === '1') {
            document.querySelector('.container')?.classList.add('sidebar-collapsed');
        }
    } catch (e) { }
});

function toggleClientList(forceState) {
    const sb = document.getElementById('sidebarPanel');
    if (!sb) return;
    if (typeof forceState === 'boolean') {
        sb.classList.toggle('list-open', forceState);
    } else {
        sb.classList.toggle('list-open');
    }
}

// Search filtering (click toggles list when empty on mobile)
const searchInputEl = document.getElementById('searchInput');
searchInputEl.addEventListener('click', () => {
    if (window.innerWidth <= 768 && !searchInputEl.value.trim()) {
        toggleClientList();
    }
});
searchInputEl.addEventListener('input', (e) => {
    if (window.innerWidth <= 768) toggleClientList(true);
    const query = e.target.value.toLowerCase();
    const filtered = indexData.filter(c =>
        c.party_name.toLowerCase().includes(query) ||
        c.address.toLowerCase().includes(query)
    );
    renderClientList(filtered);
});

function formatPartyName(name) {
    return String(name || '').replace(/^\d+\.\s*/, '').trim();
}

// Render Sidebar Table Rows
function renderClientList(list) {
    const tbody = document.getElementById('clientTableBody');
    tbody.innerHTML = '';

    list.filter(c => c.show_in_index !== false).forEach((client, index) => {
        const displayName = formatPartyName(client.party_name);
        const tr = document.createElement('tr');
        tr.className = 'client-row';
        tr.innerHTML = `
            <td style="font-weight: 600; color: var(--text-muted); text-align: center;">${translateToBengaliDigits(index + 1)}</td>
            <td style="font-weight: 600;" title="${displayName}">${renderPartyNameWithAlert(displayName, client.party_name)}</td>
            <td title="${client.address || ''}">${client.address || ''}</td>
        `;
        tr.addEventListener('click', () => selectClient(client, tr));
        tbody.appendChild(tr);
    });
}

// Select Client & Load Details
function updateLedgerIndexToggleBtn(client) {
    const btn = document.getElementById('ledgerToggleIndexBtn');
    if (!btn || !client) return;
    const isActive = client.show_in_index !== false;
    btn.innerText = isActive ? '🚫 সূচি থেকে বাদ' : '↺ সূচিতে ফেরত আনুন';
    btn.style.borderColor = isActive ? '#fca5a5' : '#86efac';
    btn.style.background = isActive ? '#fef2f2' : '#ecfdf5';
    btn.style.color = isActive ? '#dc2626' : '#059669';
}

function toggleCurrentClientShowInIndex() {
    if (!currentSelectedClient) return;
    toggleClientShowInIndex(null, currentSelectedClient.party_name);
}

async function selectClient(client, rowElement) {
    if (window.innerWidth <= 768) {
        toggleClientList(false);
    }
    document.querySelectorAll('.client-row').forEach(item => item.classList.remove('active'));
    if (rowElement) rowElement.classList.add('active');
    updateLedgerIndexToggleBtn(client);

    const ledgerPage = parseInt(client.page);
    const name = client.party_name;

    let debitTable = [];
    let creditTable = [];
    let phone_number = "N/A";

    if (googleSheetsURL && sheetsDB) {
        debitTable = (sheetsDB.Debit_Transactions || []).filter(x => String(x["Client Name"]) === name).map(row => ({
            id: row.id || null,
            no: String(row["No"] || ""),
            date: formatDateString(String(row["Date"] || "")),
            bi_ka: String(row["Details"] || row["বিবরণ"] || ""),
            description: String(row["Description"] || row["কাপড়"] || ""),
            size: String(row["Size"] || ""),
            model: String(row["Model"] || ""),
            pd: String(row["PD"] || row["মোট"] || row["মোট টাকা"] || ""),
            bill: String(row["Bill No"] || ""),
            qty: String(row["Qty"] || ""),
            taka: String(row["Rate"] || ""),
            total: String(row["Total"] || row["সর্বশেষ বিল"] || ""),
            remarks: String(row["Remarks"] || "")
        }));

        creditTable = (sheetsDB.Credit_Transactions || []).filter(x => String(x["Client Name"]) === name).map(row => ({
            id: row.id || null,
            no: String(row["No"] || ""),
            date: formatDateString(String(row["Date"] || "")),
            amount: String(row["Amount"] || ""),
            remarks: String(row["Remarks"] || "")
        }));
    } else {
        const pdfPageNum = Math.floor(ledgerPage / 2);
        let leftData = { party_name: '', phone: '', debit_table: [] };
        let rightData = { party_name: '', phone: '', credit_table: [] };

        try {
            const resLeft = await fetch(`data/json/page_${pdfPageNum}_left.json`);
            if (resLeft.ok) leftData = await resLeft.json();
        } catch (e) { }

        try {
            const resRight = await fetch(`data/json/page_${pdfPageNum}_right.json`);
            if (resRight.ok) rightData = await resRight.json();
        } catch (e) { }

        debitTable = (leftData.debit_table || []).map(row => ({ ...row, date: formatDateString(String(row.date || "")) }));
        creditTable = (rightData.credit_table || []).map(row => ({ ...row, date: formatDateString(String(row.date || "")) }));
        phone_number = leftData.phone || "N/A";
    }

    // পুরোনো তারিখ আগে, এবং একই তারিখে ছোট বিল নং আগে — সবার লেজার ক্রমানুসারে সাজানো হয়
    const getBillInt = b => {
        const s = typeof translateToEnglishDigits === 'function' ? translateToEnglishDigits(String(b || '')) : String(b || '');
        const m = s.match(/\d+/);
        return m ? parseInt(m[0], 10) : 99999999;
    };
    debitTable.sort((a, b) => {
        const da = parseBillDateKey(a.date) || 99999999;
        const db = parseBillDateKey(b.date) || 99999999;
        if (da !== db) return da - db;
        const ba = getBillInt(a.bill);
        const bb = getBillInt(b.bill);
        if (ba !== bb) return ba - bb;
        return (cleanNum(a.id) || 0) - (cleanNum(b.id) || 0);
    });
    creditTable.sort((a, b) => {
        const da = parseBillDateKey(a.date) || 99999999;
        const db = parseBillDateKey(b.date) || 99999999;
        if (da !== db) return da - db;
        return (cleanNum(a.id) || 0) - (cleanNum(b.id) || 0);
    });

    // Store globally for download/print operations
    currentSelectedClient = client;
    currentSelectedClient.phone = phone_number;
    currentSelectedDebits = debitTable;
    currentSelectedCredits = creditTable;

    // Update Profile Info
    document.getElementById('clientName').innerText = formatPartyName(name);
    document.getElementById('clientAddress').innerText = client.address || 'N/A';
    document.getElementById('clientPage').innerText = translateToBengaliDigits(ledgerPage);
    document.getElementById('clientPhone').innerText = translateToBengaliDigits(phone_number);
    document.getElementById('clientNotes').innerText = client.notes || 'N/A';

    // Render Debit Table
    const debitBody = document.getElementById('debitTableBody');
    debitBody.innerHTML = '';
    let totalDebit = 0;

    if (debitTable.length === 0) {
        debitBody.innerHTML = `<tr><td colspan="11" style="text-align: center; color: var(--text-muted);">কোনো বিক্রয় রেকর্ড পাওয়া যায়নি।</td></tr>`;
    } else {
        debitTable.forEach((row, index) => {
            let qty = cleanNum(row.qty);
            let rate = cleanNum(row.taka);
            let rowAmount = cleanNum(row.pd);
            if (rowAmount === 0 && qty > 0 && rate > 0) rowAmount = qty * rate;
            if (rowAmount === 0) rowAmount = cleanNum(row.total);

            totalDebit += rowAmount;

            const billKey = String(row.bill || '').trim();
            const imgId = (typeof memoImageMap !== 'undefined' && memoImageMap[billKey]) ? memoImageMap[billKey] : '';
            const tr = document.createElement('tr');
            tr.dataset.bill = billKey;
            tr.dataset.img = imgId;
            tr.style.cursor = 'pointer';
            tr.onclick = (ev) => onLedgerBillRowClick(ev, imgId, billKey);
            tr.innerHTML = `
                <td>${translateToBengaliDigits(index + 1)}</td>
                <td>${translateToBengaliDigits(row.date || '')}</td>
                <td>${row.bi_ka || ''}</td>
                <td>${row.description || ''}</td>
                <td>${translateToBengaliDigits(row.size || '')}</td>
                <td style="white-space:nowrap;">${translateToBengaliDigits(row.bill || '')}${imgId ? ' <span title="ক্লিক করে মেমোর ছবি পাশে দেখুন" style="font-size:12px;">🖼️</span>' : ''}</td>
                <td>${translateToBengaliDigits(row.qty || '')}</td>
                <td>${translateToBengaliDigits(row.taka || '')}</td>
                <td class="amount-col">${formatNumberBengali(rowAmount)}</td>
                <td class="amount-col">${formatNumberBengali(totalDebit)}</td>
                <td style="text-align: center; white-space: nowrap;" class="action-cell debit-action-col">
                    <button onclick="event.stopPropagation(); editDebitRow(${index})" class="btn-action-icon edit" title="এডিট">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>
                    </button>
                    <button onclick="event.stopPropagation(); deleteDebitRow(${index})" class="btn-action-icon delete" title="ডিলিট / বাদ দিন">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
                    </button>
                </td>
            `;
            debitBody.appendChild(tr);
        });
    }

    // Render Credit Table
    const creditBody = document.getElementById('creditTableBody');
    creditBody.innerHTML = '';
    let totalCredit = 0;

    if (creditTable.length === 0) {
        creditBody.innerHTML = `<tr><td colspan="5" style="text-align: center; color: var(--text-muted);">কোনো পেমেন্ট রেকর্ড পাওয়া যায়নি।</td></tr>`;
    } else {
        creditTable.forEach((row, index) => {
            let amount = cleanNum(row.amount);
            totalCredit += amount;

            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${translateToBengaliDigits(index + 1)}</td>
                <td>${translateToBengaliDigits(row.date || '')}</td>
                <td class="amount-col">${formatNumberBengali(amount)}</td>
                <td>${row.remarks || ''}</td>
                <td style="text-align: center; white-space: nowrap;" class="action-cell credit-action-col">
                    <button onclick="editCreditRow(${index})" class="btn-action-icon edit" title="এডিট">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path></svg>
                    </button>
                    <button onclick="deleteCreditRow(${index})" class="btn-action-icon delete" title="ডিলিট">
                        <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"></path><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"></path><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"></path></svg>
                    </button>
                </td>
            `;
            creditBody.appendChild(tr);
        });
    }

    // Update KPIs
    document.getElementById('kpiTotalDebit').innerText = formatNumberBengali(totalDebit, true);
    document.getElementById('kpiTotalCredit').innerText = formatNumberBengali(totalCredit, true);
    document.getElementById('debitHeaderTotalBadge').innerText = `মোট বিল: ${formatNumberBengali(totalDebit, true)}`;
    document.getElementById('creditHeaderTotalBadge').innerText = `মোট জমা: ${formatNumberBengali(totalCredit, true)}`;

    const balance = totalDebit - totalCredit;
    const outstandingKPI = document.getElementById('kpiOutstanding');
    outstandingKPI.innerText = formatNumberBengali(balance, true);
    if (balance > 0) {
        outstandingKPI.style.color = 'var(--danger)';
    } else {
        outstandingKPI.style.color = 'var(--success)';
    }

    // Show Ledger View and Hide No Selection
    document.getElementById('noSelectionView').style.display = 'none';
    document.getElementById('allBillsView').style.display = 'none';
    document.getElementById('allCreditsView').style.display = 'none';
    document.getElementById('allSummaryView').style.display = 'none';
    document.getElementById('memoBooksView').style.display = 'none';
    document.getElementById('memoDraftView').style.display = 'none';
    const ccView = document.getElementById('allCommentsView');
    if (ccView) ccView.style.display = 'none';
    document.getElementById('ledgerView').style.display = 'block';
}

function printClientLedger() {
    updatePrintDateTime();
    const clientName = currentSelectedClient ? (currentSelectedClient.name || 'Hisab_Potro') : 'Hisab_Potro';
    if (window.AndroidBridge && typeof window.AndroidBridge.printPage === 'function') {
        window.AndroidBridge.printPage(clientName + ' - হিসাব');
        return;
    }
    if (/;\s*wv\)/i.test(navigator.userAgent)) {
        alert('আপনার ফোনের অ্যাপটি পুরোনো ভার্সনের। প্রিন্ট ও পিডিএফ ব্যবহার করতে উপরের ⚙️ সেটিংস থেকে নতুন HisabPotro.apk আপডেট করে নিন।');
        return;
    }
    window.print();
}

async function downloadClientPDF() {
    const ledgerEl = document.getElementById('ledgerView');
    if (!ledgerEl) return;

    const clientName = currentSelectedClient
        ? (currentSelectedClient.name || 'Hisab_Potro').replace(/[\\/:*?"<>|]+/g, '_')
        : 'Hisab_Potro';
    const filename = clientName + '_hisab.pdf';

    if (/;\s*wv\)/i.test(navigator.userAgent) && (!window.AndroidBridge || typeof window.AndroidBridge.savePdf !== 'function')) {
        alert('আপনার ফোনের অ্যাপটি পুরোনো ভার্সনের। পিডিএফ ডাউনলোড করতে উপরের ⚙️ সেটিংস থেকে নতুন HisabPotro.apk আপডেট করে নিন।');
        return;
    }

    if (typeof html2pdf === 'undefined') {
        printClientLedger();
        return;
    }

    const btn = document.getElementById('downloadBtn');
    const origHtml = btn ? btn.innerHTML : '';
    if (btn) {
        btn.disabled = true;
        btn.style.opacity = '0.7';
    }

    const overlay = document.createElement('div');
    overlay.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(15,23,42,0.72);display:flex;align-items:center;justify-content:center;color:#fff;font-size:15px;font-weight:700;';
    overlay.innerText = '⏳ PDF তৈরি হচ্ছে, অনুগ্রহ করে অপেক্ষা করুন...';
    document.body.appendChild(overlay);

    // Build clean, self-contained HTML string (avoids html2canvas fixed-position / sticky / scrollY blank-page bugs)
    const cName = document.getElementById('clientName')?.innerText || clientName;
    const cAddr = document.getElementById('clientAddress')?.innerText || 'N/A';
    const cPage = document.getElementById('clientPage')?.innerText || 'N/A';
    const cPhone = document.getElementById('clientPhone')?.innerText || 'N/A';
    const cNotes = document.getElementById('clientNotes')?.innerText || 'N/A';
    const kpiDebit = document.getElementById('kpiTotalDebit')?.innerText || '০ ৳';
    const kpiCredit = document.getElementById('kpiTotalCredit')?.innerText || '০ ৳';
    const kpiBalance = document.getElementById('kpiBalance')?.innerText || '০ ৳';

    const debitTbodyClone = document.getElementById('debitTableBody')?.cloneNode(true);
    if (debitTbodyClone) debitTbodyClone.querySelectorAll('.debit-action-col').forEach(el => el.remove());
    const creditTbodyClone = document.getElementById('creditTableBody')?.cloneNode(true);
    if (creditTbodyClone) creditTbodyClone.querySelectorAll('.credit-action-col').forEach(el => el.remove());

    const pdfHtml = `
        <div id="pdfRoot" style="width:720px;padding:12px;background:#ffffff;color:#000000;font-family:'Nikosh','Noto Sans Bengali',sans-serif;font-size:11px;line-height:1.4;">
            <style>
                #pdfRoot .pdf-ledger-table { width: 100%; border-collapse: collapse; font-size: 9.5px; margin-bottom: 12px; }
                #pdfRoot .pdf-ledger-table th, #pdfRoot .pdf-ledger-table td { border: 1px solid #000000 !important; padding: 3px 5px !important; color: #000000 !important; }
                #pdfRoot .pdf-ledger-table th { background: #f1f5f9 !important; font-weight: 700 !important; }
                #pdfRoot .pdf-ledger-table tr { page-break-inside: avoid; break-inside: avoid; }
            </style>
            <div style="text-align:center;border-bottom:2px solid #000;padding-bottom:6px;margin-bottom:10px;">
                <div style="font-size:18px;font-weight:800;color:#000;">আল কারিম কম্পিউটার এন্ড এমব্রয়ডারি গার্মেন্টস</div>
                <div style="font-size:11px;color:#333;">শহীদনগর, গেন্ডারিয়া, পুরান ঢাকা | হিসাব বিবরণী (লেজার)</div>
                <div style="font-size:10px;color:#475569;margin-top:2px;font-weight:600;">${getPrintDateTimeText()}</div>
            </div>
            <div style="border:1px solid #000;padding:8px 10px;margin-bottom:10px;border-radius:4px;">
                <div style="font-size:15px;font-weight:700;margin-bottom:6px;">পার্টির নাম: ${cName}</div>
                <table style="width:100%;border-collapse:collapse;font-size:10.5px;">
                    <tr>
                        <td style="border:none;padding:2px 4px;"><strong>ঠিকানা:</strong> ${cAddr}</td>
                        <td style="border:none;padding:2px 4px;"><strong>লেজার পৃষ্ঠা:</strong> ${cPage}</td>
                        <td style="border:none;padding:2px 4px;"><strong>ফোন:</strong> ${cPhone}</td>
                        <td style="border:none;padding:2px 4px;"><strong>মন্তব্য:</strong> ${cNotes}</td>
                    </tr>
                </table>
            </div>
            <table style="width:100%;border-collapse:collapse;margin-bottom:10px;table-layout:fixed;">
                <tr>
                    <td style="border:1px solid #000;padding:6px 8px;width:33.3%;">
                        <div style="font-size:9.5px;color:#333;">মোট ক্রয় (Debit)</div>
                        <div style="font-size:14px;font-weight:800;">${kpiDebit}</div>
                    </td>
                    <td style="border:1px solid #000;padding:6px 8px;width:33.3%;">
                        <div style="font-size:9.5px;color:#333;">মোট পরিশোধ (Credit)</div>
                        <div style="font-size:14px;font-weight:800;">${kpiCredit}</div>
                    </td>
                    <td style="border:1px solid #000;padding:6px 8px;width:33.3%;">
                        <div style="font-size:9.5px;color:#333;">বকেয়া (Balance)</div>
                        <div style="font-size:14px;font-weight:800;">${kpiBalance}</div>
                    </td>
                </tr>
            </table>
            <div style="font-size:12px;font-weight:700;margin:8px 0 4px 0;">বিল (মোট সম্পাদিত বিল)</div>
            <table class="pdf-ledger-table">
                <thead>
                    <tr style="background:#f1f5f9;">
                        <th style="border:1px solid #000;padding:4px;">নং</th>
                        <th style="border:1px solid #000;padding:4px;">তারিখ</th>
                        <th style="border:1px solid #000;padding:4px;">বিবরণ</th>
                        <th style="border:1px solid #000;padding:4px;">কাপড়</th>
                        <th style="border:1px solid #000;padding:4px;">সাইজ</th>
                        <th style="border:1px solid #000;padding:4px;">বিল নং</th>
                        <th style="border:1px solid #000;padding:4px;">পিস</th>
                        <th style="border:1px solid #000;padding:4px;">দর</th>
                        <th style="border:1px solid #000;padding:4px;text-align:right;">মোট টাকা</th>
                        <th style="border:1px solid #000;padding:4px;text-align:right;">ব্যালেন্স</th>
                    </tr>
                </thead>
                <tbody>${debitTbodyClone ? debitTbodyClone.innerHTML : ''}</tbody>
            </table>
            <div style="font-size:12px;font-weight:700;margin:8px 0 4px 0;">ক্রেডিট / খরচ প্রদান</div>
            <table class="pdf-ledger-table">
                <thead>
                    <tr style="background:#f1f5f9;">
                        <th style="border:1px solid #000;padding:4px;">নং</th>
                        <th style="border:1px solid #000;padding:4px;">তারিখ</th>
                        <th style="border:1px solid #000;padding:4px;text-align:right;">পরিমাণ</th>
                        <th style="border:1px solid #000;padding:4px;">মন্তব্য</th>
                    </tr>
                </thead>
                <tbody>${creditTbodyClone ? creditTbodyClone.innerHTML : ''}</tbody>
            </table>
            <div style="display:flex;justify-content:space-between;align-items:flex-end;margin-top:34px;padding:0 20px;page-break-inside:avoid;">
                <div style="text-align:center;min-width:160px;font-size:11px;"><div style="border-top:1.5px solid #000;padding-top:4px;font-weight:700;">গ্রাহকের স্বাক্ষর</div></div>
                <div style="text-align:center;min-width:160px;font-size:11px;"><div style="border-top:1.5px solid #000;padding-top:4px;font-weight:700;">প্রেরকের স্বাক্ষর</div></div>
            </div>
        </div>
    `;

    try {
        const opt = {
            margin: [8, 8, 8, 8],
            filename: filename,
            image: { type: 'jpeg', quality: 0.95 },
            html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
            jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
            pagebreak: { mode: ['css', 'legacy'] }
        };

        if (window.AndroidBridge && typeof window.AndroidBridge.savePdf === 'function') {
            const dataUri = await html2pdf().set(opt).from(pdfHtml).outputPdf('datauristring');
            window.AndroidBridge.savePdf(dataUri, filename);
        } else {
            await html2pdf().set(opt).from(pdfHtml).save();
        }
    } catch (err) {
        console.error('PDF generation failed:', err);
        printClientLedger();
    } finally {
        overlay.remove();
        if (btn) {
            btn.disabled = false;
            btn.style.opacity = '1';
            btn.innerHTML = origHtml;
        }
    }
}

// ==============================================
// JavaScript CRUD and OCR Scanner logic
// ==============================================

// --- Modal Helper Functions ---
function openModal(id) {
    document.getElementById(id).style.display = 'flex';
}
function closeModal(id) {
    document.getElementById(id).style.display = 'none';
}

// --- Settings Management ---
function openSettingsModal() {
    const key = localStorage.getItem('gemini_api_key') || '';
    const inputEl = document.getElementById('geminiApiKeyInput');
    inputEl.value = key;

    const noticeEl = document.getElementById('trialNotice');
    if (window.GEMINI_TRIAL_KEY) {
        inputEl.placeholder = "ফ্রি ট্রায়াল সক্রিয় রয়েছে (অথবা আপনার নিজের API Key দিন)...";
        if (noticeEl) noticeEl.style.display = 'inline';
    } else {
        inputEl.placeholder = "AI OCR ব্যবহারের জন্য আপনার API Key দিন...";
        if (noticeEl) noticeEl.style.display = 'none';
    }

    openModal('settingsModal');
}
function saveApiKeySetting() {
    const key = document.getElementById('geminiApiKeyInput').value.trim();
    localStorage.setItem('gemini_api_key', key);
    closeModal('settingsModal');
    alert('জেমিনি এপিআই কি সেভ করা হয়েছে!');
}

// --- CRUD Supabase Integration Helper ---
async function callSheetsAPI(payload) {
    try {
        const action = payload.action;
        if (action === 'add_client') {
            const maxNo = indexData.reduce((m, c) => Math.max(m, cleanNum(c.no)), 0);
            await sbRequest('al_karim_clients', 'POST', {
                client_no: maxNo + 1,
                party_name: payload.party_name,
                address: payload.address || '',
                ledger_page: cleanNum(payload.ledger_page),
                pdf_page: payload.pdf_page || null,
                notes: payload.notes || ''
            });
        } else if (action === 'edit_profile') {
            const oldName = currentSelectedClient ? currentSelectedClient.party_name : '';
            await sbRequest(`al_karim_clients?client_no=eq.${cleanNum(payload.client_no)}`, 'PATCH', {
                party_name: payload.party_name,
                address: payload.address || '',
                notes: payload.notes || ''
            });
            if (oldName && oldName !== payload.party_name) {
                const encOld = encodeURIComponent(oldName);
                await Promise.all([
                    sbRequest(`al_karim_debits?client_name=eq.${encOld}`, 'PATCH', { client_name: payload.party_name }),
                    sbRequest(`al_karim_credits?client_name=eq.${encOld}`, 'PATCH', { client_name: payload.party_name })
                ]);
            }
        } else if (action === 'delete_client') {
            const encName = encodeURIComponent(payload.party_name);
            await Promise.all([
                sbRequest(`al_karim_clients?client_no=eq.${cleanNum(payload.client_no)}`, 'DELETE'),
                sbRequest(`al_karim_debits?client_name=eq.${encName}`, 'DELETE'),
                sbRequest(`al_karim_credits?client_name=eq.${encName}`, 'DELETE')
            ]);
        } else if (action === 'add_debit') {
            await sbRequest('al_karim_debits', 'POST', {
                client_name: payload.party_name,
                ledger_page: cleanNum(payload.ledger_page),
                row_no: cleanNum(payload.no),
                date: String(payload.date || ''),
                bi_ka: String(payload.bi_ka || ''),
                description: String(payload.description || ''),
                size: String(payload.size || ''),
                model: String(payload.model || ''),
                bill_no: String(payload.bill || ''),
                qty: cleanNum(payload.qty),
                rate: cleanNum(payload.taka),
                pd: cleanNum(payload.pd),
                total: cleanNum(payload.total),
                remarks: String(payload.remarks || '')
            });
            if (typeof syncCoreEditToMemoDraft === 'function') syncCoreEditToMemoDraft(payload);
        } else if (action === 'edit_debit') {
            const encName = encodeURIComponent(payload.party_name);
            const filter = payload.id
                ? `id=eq.${cleanNum(payload.id)}`
                : `client_name=eq.${encName}&row_no=eq.${cleanNum(payload.no)}`;
            await sbRequest(`al_karim_debits?${filter}`, 'PATCH', {
                client_name: payload.party_name,
                ledger_page: cleanNum(payload.ledger_page),
                date: String(payload.date || ''),
                bi_ka: String(payload.bi_ka || ''),
                description: String(payload.description || ''),
                size: String(payload.size || ''),
                model: String(payload.model || ''),
                bill_no: String(payload.bill || ''),
                qty: cleanNum(payload.qty),
                rate: cleanNum(payload.taka),
                pd: cleanNum(payload.pd),
                total: cleanNum(payload.total),
                remarks: String(payload.remarks || '')
            });
            // একই মেমো/বিল নম্বরের অধীনে একাধিক সারি থাকলে সব সারিতেই গ্রাহক ও তারিখ অটো-সিঙ্ক করা হয়
            const billNoStr = String(payload.bill || '').trim();
            if (billNoStr) {
                await sbRequest(`al_karim_debits?bill_no=eq.${encodeURIComponent(billNoStr)}`, 'PATCH', {
                    client_name: payload.party_name,
                    ledger_page: cleanNum(payload.ledger_page),
                    date: String(payload.date || '')
                });
            }
            if (typeof syncCoreEditToMemoDraft === 'function') syncCoreEditToMemoDraft(payload);
        } else if (action === 'delete_debit') {
            const encName = encodeURIComponent(payload.party_name);
            const filter = payload.id
                ? `id=eq.${cleanNum(payload.id)}`
                : `client_name=eq.${encName}&row_no=eq.${cleanNum(payload.no)}`;
            await sbRequest(`al_karim_debits?${filter}`, 'DELETE');
        } else if (action === 'add_credit') {
            await sbRequest('al_karim_credits', 'POST', {
                client_name: payload.party_name,
                ledger_page: cleanNum(payload.ledger_page),
                row_no: cleanNum(payload.no),
                date: String(payload.date || ''),
                amount: cleanNum(payload.amount),
                remarks: String(payload.remarks || '')
            });
        } else if (action === 'edit_credit') {
            const encName = encodeURIComponent(payload.party_name);
            const filter = payload.id
                ? `id=eq.${cleanNum(payload.id)}`
                : `client_name=eq.${encName}&row_no=eq.${cleanNum(payload.no)}`;
            await sbRequest(`al_karim_credits?${filter}`, 'PATCH', {
                client_name: payload.party_name,
                ledger_page: cleanNum(payload.ledger_page),
                date: String(payload.date || ''),
                amount: cleanNum(payload.amount),
                remarks: String(payload.remarks || '')
            });
        } else if (action === 'delete_credit') {
            const encName = encodeURIComponent(payload.party_name);
            const filter = payload.id
                ? `id=eq.${cleanNum(payload.id)}`
                : `client_name=eq.${encName}&row_no=eq.${cleanNum(payload.no)}`;
            await sbRequest(`al_karim_credits?${filter}`, 'DELETE');
        } else if (action === 'bulk_add_debit') {
            const rows = (payload.rows || []).map(r => ({
                client_name: payload.party_name,
                ledger_page: cleanNum(payload.ledger_page),
                row_no: cleanNum(r.no),
                date: String(r.date || ''),
                bi_ka: String(r.bi_ka || ''),
                description: String(r.description || ''),
                size: String(r.size || ''),
                model: String(r.model || ''),
                bill_no: String(r.bill || ''),
                qty: cleanNum(r.qty),
                rate: cleanNum(r.taka),
                pd: cleanNum(r.pd),
                total: cleanNum(r.total),
                remarks: String(r.remarks || '')
            }));
            if (rows.length > 0) await sbRequest('al_karim_debits', 'POST', rows);
        } else if (action === 'bulk_add_credit') {
            const rows = (payload.rows || []).map(r => ({
                client_name: payload.party_name,
                ledger_page: cleanNum(payload.ledger_page),
                row_no: cleanNum(r.no),
                date: String(r.date || ''),
                amount: cleanNum(r.amount),
                remarks: String(r.remarks || '')
            }));
            if (rows.length > 0) await sbRequest('al_karim_credits', 'POST', rows);
        }
        return { status: 'success' };
    } catch (err) {
        console.error('Supabase API Error:', err);
        return null;
    }
}

// --- Client Profile CRUD ---
function openClientModal(isNew) {
    const titleEl = document.getElementById('clientModalTitle');
    const noValEl = document.getElementById('clientNoVal');
    const nameEl = document.getElementById('clientNameInput');
    const addrEl = document.getElementById('clientAddressInput');
    const pageEl = document.getElementById('clientPageInput');
    const pdfEl = document.getElementById('clientPdfPageInput');
    const notesEl = document.getElementById('clientNotesInput');

    nameEl.readOnly = false;

    if (isNew) {
        titleEl.innerText = '👤 নতুন গ্রাহক যোগ করুন';
        noValEl.value = '';
        nameEl.value = '';
        addrEl.value = '';
        pageEl.value = '';
        pdfEl.value = '';
        notesEl.value = '';
    } else {
        titleEl.innerText = '✏️ প্রোফাইল এডিট করুন';
        noValEl.value = currentSelectedClient.no;
        nameEl.value = currentSelectedClient.party_name;
        nameEl.readOnly = true;
        addrEl.value = currentSelectedClient.address || '';
        pageEl.value = currentSelectedClient.page || '';
        pdfEl.value = Math.floor(currentSelectedClient.page / 2) || '';
        notesEl.value = currentSelectedClient.notes || '';
    }
    openModal('clientModal');
}

async function saveClientProfile() {
    const no = document.getElementById('clientNoVal').value;
    const name = document.getElementById('clientNameInput').value.trim();
    const addr = document.getElementById('clientAddressInput').value.trim();
    const page = document.getElementById('clientPageInput').value.trim();
    const pdf = document.getElementById('clientPdfPageInput').value.trim();
    const notes = document.getElementById('clientNotesInput').value.trim();

    if (!name || !page) {
        alert('গ্রাহকের নাম ও লেজার পৃষ্ঠা অবশ্যই দিতে হবে!');
        return;
    }

    const saveBtn = document.getElementById('saveClientProfileBtn');
    saveBtn.disabled = true;
    saveBtn.innerText = 'সেভ হচ্ছে...';

    let payload = {};
    if (!no) { // Create new
        payload = {
            action: 'add_client',
            party_name: name,
            address: addr,
            ledger_page: parseInt(page),
            pdf_page: pdf ? parseInt(pdf) : null,
            notes: notes
        };
    } else { // Edit
        payload = {
            action: 'edit_profile',
            client_no: cleanNum(no),
            party_name: name,
            address: addr,
            notes: notes
        };
    }

    const res = await callSheetsAPI(payload);
    if (res && res.status === 'success') {
        closeModal('clientModal');
        alert('গ্রাহকের প্রোফাইল সফলভাবে আপডেট করা হয়েছে!');
        await loadData(true);
    } else {
        alert('সেভ করতে ব্যর্থ হয়েছে! অনুগ্রহ করে আবার চেষ্টা করুন।');
    }
    saveBtn.disabled = false;
    saveBtn.innerText = 'সংরক্ষণ করুন';
}

// Delete client variables
let clientToDelete = null;
let transToDelete = null;

function confirmDeleteClient() {
    clientToDelete = currentSelectedClient;
    transToDelete = null;
    document.getElementById('deleteModalMsg').innerText = `আপনি কি নিশ্চিতভাবে গ্রাহক "${currentSelectedClient.party_name}" এবং তার সমস্ত খতিয়ান লেনদেন ডিলিট করতে চান? এই কাজটি আর ফিরিয়ে আনা যাবে না!`;
    openModal('deleteModal');
}

async function executeConfirmedDelete() {
    closeModal('deleteModal');

    if (clientToDelete) {
        const payload = {
            action: 'delete_client',
            client_no: cleanNum(clientToDelete.no)
        };
        const res = await callSheetsAPI(payload);
        if (res && res.status === 'success') {
            alert('গ্রাহক ডিলিট করা হয়েছে!');
            clientToDelete = null;
            document.getElementById('ledgerView').style.display = 'none';
            document.getElementById('allBillsView').style.display = 'none';
            document.getElementById('allCreditsView').style.display = 'none';
            document.getElementById('allSummaryView').style.display = 'none';
            document.getElementById('memoBooksView').style.display = 'none';
            document.getElementById('memoDraftView').style.display = 'none';
            document.getElementById('noSelectionView').style.display = 'flex';
            await loadData(true);
        } else {
            alert('গ্রাহক ডিলিট করতে ব্যর্থ হয়েছে!');
        }
    } else if (transToDelete) {
        const isDebit = transToDelete.type === 'debit';
        const payload = {
            action: isDebit ? 'delete_debit' : 'delete_credit',
            id: transToDelete.id || null,
            party_name: currentSelectedClient.party_name,
            ledger_page: currentSelectedClient.page,
            no: String(transToDelete.no)
        };
        const res = await callSheetsAPI(payload);
        if (res && res.status === 'success') {
            alert('লেনদেন সফলভাবে ডিলিট করা হয়েছে!');
            transToDelete = null;
            await loadData(true);
        } else {
            alert('লেনদেন ডিলিট করতে ব্যর্থ হয়েছে!');
        }
    }
}

// --- Transaction Row CRUD ---
function calculateTransTotal() {
    const qty = parseFloat(document.getElementById('transQtyInput').value) || 0;
    const rate = parseFloat(document.getElementById('transRateInput').value) || 0;
    const rowTotal = Math.round(qty * rate);
    document.getElementById('transPdInput').value = rowTotal; // "মোট" (PD) = Qty * Rate

    // Calculate "সর্বশেষ বিল" (Total) = Previous Running Total + rowTotal
    let prevTotal = 0;
    if (debitTable && debitTable.length > 0) {
        const isEdit = document.getElementById('transactionModalTitle').innerText.includes('সম্পাদনা');
        if (isEdit) {
            const editNo = String(document.getElementById('transNoDisplay').value || "").trim();
            // Sum all rows before this No
            for (let i = 0; i < debitTable.length; i++) {
                if (String(debitTable[i].no).trim() === editNo) {
                    break;
                }
                const rTotal = parseFloat(debitTable[i].pd) || (parseFloat(debitTable[i].qty) * parseFloat(debitTable[i].taka)) || 0;
                prevTotal += rTotal;
            }
        } else {
            const lastRow = debitTable[debitTable.length - 1];
            prevTotal = parseFloat(lastRow.total) || 0;
        }
    }
    document.getElementById('transTotalInput').value = prevTotal + rowTotal;
}

function syncDatePickerPair(textId, pickerId) {
    const textVal = (document.getElementById(textId)?.value || '').trim();
    const picker = document.getElementById(pickerId);
    if (!picker) return;
    const en = textVal.replace(/[০-৯]/g, d => '০১২৩৪৫৬৭৮৯'.indexOf(d));
    const m = en.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
    if (m) {
        let y = parseInt(m[3], 10);
        if (y < 100) y += 2000;
        picker.value = `${y}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
    }
}

function openDatePickerPair(textId, pickerId) {
    syncDatePickerPair(textId, pickerId);
    const picker = document.getElementById(pickerId);
    if (!picker) return;
    if (typeof picker.showPicker === 'function') {
        try { picker.showPicker(); return; } catch (e) { }
    }
    picker.focus();
    picker.click();
}

function applyDatePickerPair(textId, isoVal) {
    if (!isoVal) return;
    const parts = isoVal.split('-');
    if (parts.length === 3) {
        const el = document.getElementById(textId);
        if (el) el.value = `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
}

function syncTransDatePickerFromText() {
    syncDatePickerPair('transDateInput', 'transDatePicker');
}

function openTransDatePicker() {
    openDatePickerPair('transDateInput', 'transDatePicker');
}

function applyTransDatePicker(isoVal) {
    applyDatePickerPair('transDateInput', isoVal);
}

let editingTransRowId = null;

// 'সমস্ত আদায় / জমা তালিকা' পেজ থেকে সরাসরি যেকোনো পার্টির জমা যোগ করার মডাল খোলে
function openMasterCreditModal() {
    editingTransRowId = null;
    document.getElementById('transTypeVal').value = 'credit';
    document.getElementById('transNoVal').value = '';

    const groupEl = document.getElementById('transClientSelectGroup');
    const searchEl = document.getElementById('transClientSearchInput');
    if (groupEl) groupEl.style.display = 'block';
    if (searchEl) searchEl.value = '';

    // ফিল্টার বক্সে কোনো পার্টি আগে থেকেই সিলেক্ট থাকলে সেটিকে ডিফল্ট হিসেবে নেওয়া হয়
    const preselected = (document.getElementById('allCreditsClientFilter')?.value || '').trim();
    populateTransClientOptions('', preselected);

    document.getElementById('transactionModalTitle').innerText = '📉 নতুন জমা / আদায় যোগ করুন';
    document.getElementById('debitFormFields').style.display = 'none';
    document.getElementById('creditFormFields').style.display = 'block';

    const today = new Date();
    const defaultDateStr = `${String(today.getDate()).padStart(2, '0')}/${String(today.getMonth() + 1).padStart(2, '0')}/${today.getFullYear()}`;
    document.getElementById('transNoDisplay').readOnly = false;
    document.getElementById('transDateInput').value = defaultDateStr;
    document.getElementById('transAmountInput').value = '';
    document.getElementById('transCreditRemarksInput').value = '';

    onTransClientSelectChange();
    syncTransDatePickerFromText();
    openModal('transactionModal');
}

// ড্রপডাউনে পার্টির তালিকা লোড করে (সার্চ কুয়েরি থাকলে ফিল্টার করে)
function populateTransClientOptions(query = '', selectedParty = '') {
    const sel = document.getElementById('transClientSelect');
    if (!sel) return;
    const q = String(query || '').trim().toLowerCase();
    const list = indexData.filter(c => {
        if (!q) return true;
        const cleanName = formatPartyName(c.party_name || '').toLowerCase();
        return (c.party_name || '').toLowerCase().includes(q) || cleanName.includes(q) || (c.address || '').toLowerCase().includes(q);
    });
    sel.innerHTML = '<option value="">-- পার্টি নির্বাচন করুন --</option>' +
        list.map(c => `<option value="${c.party_name.replace(/"/g, '&quot;')}">${formatPartyName(c.party_name)}${c.address ? ' (' + c.address + ')' : ''}</option>`).join('');
    if (selectedParty && list.some(c => c.party_name === selectedParty)) {
        sel.value = selectedParty;
    } else if (q && list.length === 1) {
        sel.value = list[0].party_name;
    }
}

function filterTransClientOptions() {
    const q = document.getElementById('transClientSearchInput')?.value || '';
    const currentVal = document.getElementById('transClientSelect')?.value || '';
    populateTransClientOptions(q, currentVal);
    onTransClientSelectChange();
}

// মাস্টার জমা মডালে পার্টি সিলেক্ট করলে ওই পার্টির পরবর্তী সিরিয়াল নং (No) স্বয়ংক্রিয়ভাবে বসায়
function onTransClientSelectChange() {
    const partyName = document.getElementById('transClientSelect')?.value || '';
    const noEl = document.getElementById('transNoDisplay');
    if (!noEl) return;
    let maxNo = 0;
    if (partyName && sheetsDB && Array.isArray(sheetsDB.Credit_Transactions)) {
        sheetsDB.Credit_Transactions.forEach(r => {
            if (r["Client Name"] === partyName) {
                const num = parseInt(r["No"], 10);
                if (!isNaN(num) && num > maxNo) maxNo = num;
            }
        });
    }
    noEl.value = maxNo + 1;
}

function openTransactionModal(type, isNew, rowData = null) {
    const groupEl = document.getElementById('transClientSelectGroup');
    if (groupEl) {
        if (!isNew) {
            groupEl.style.display = 'block';
            const searchEl = document.getElementById('transClientSearchInput');
            if (searchEl) searchEl.value = '';
            populateTransClientOptions('', currentSelectedClient?.party_name || '');
        } else {
            groupEl.style.display = 'none';
        }
    }
    editingTransRowId = isNew ? null : (rowData?.id || null);
    document.getElementById('transTypeVal').value = type;
    const titleEl = document.getElementById('transactionModalTitle');
    const noEl = document.getElementById('transNoDisplay');
    const dateEl = document.getElementById('transDateInput');
    const debitFields = document.getElementById('debitFormFields');
    const creditFields = document.getElementById('creditFormFields');
    const remarksEl = document.getElementById('transRemarksInput');

    const today = new Date();
    const defaultDateStr = `${String(today.getDate()).padStart(2, '0')}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getFullYear()).substring(2)}`;

    noEl.readOnly = false;

    if (type === 'debit') {
        debitFields.style.display = 'block';
        creditFields.style.display = 'none';

        if (isNew) {
            titleEl.innerText = '📈 নতুন ডেবিট এন্ট্রি (Debit - Sales)';
            let maxNo = 0;
            currentSelectedDebits.forEach(row => {
                let num = parseInt(row.no, 10);
                if (!isNaN(num) && num > maxNo) maxNo = num;
            });
            noEl.value = maxNo + 1;
            dateEl.value = defaultDateStr;
            document.getElementById('transBiKaInput').value = '';
            document.getElementById('transDescInput').value = '';
            document.getElementById('transSizeInput').value = '';
            document.getElementById('transModelInput').value = '';
            document.getElementById('transQtyInput').value = '';
            document.getElementById('transRateInput').value = '';
            document.getElementById('transTotalInput').value = '';
            document.getElementById('transPdInput').value = '';
            document.getElementById('transBillInput').value = '';
            remarksEl.value = '';
        } else {
            titleEl.innerText = '✏️ ডেবিট এন্ট্রি সম্পাদনা';
            noEl.value = rowData.no;
            noEl.readOnly = true;
            dateEl.value = rowData.date;
            document.getElementById('transBiKaInput').value = rowData.bi_ka || '';
            document.getElementById('transDescInput').value = rowData.description || '';
            document.getElementById('transSizeInput').value = rowData.size || '';
            document.getElementById('transModelInput').value = rowData.model || '';
            document.getElementById('transQtyInput').value = rowData.qty || '';
            document.getElementById('transRateInput').value = rowData.taka || '';
            document.getElementById('transTotalInput').value = rowData.total || '';
            document.getElementById('transPdInput').value = rowData.pd || '';
            document.getElementById('transBillInput').value = rowData.bill || '';
            remarksEl.value = rowData.remarks || '';
        }
    } else {
        debitFields.style.display = 'none';
        creditFields.style.display = 'block';

        if (isNew) {
            titleEl.innerText = '📉 নতুন ক্রেডিট এন্ট্রি (Credit - Payment)';
            let maxNo = 0;
            currentSelectedCredits.forEach(row => {
                let num = parseInt(row.no, 10);
                if (!isNaN(num) && num > maxNo) maxNo = num;
            });
            noEl.value = maxNo + 1;
            dateEl.value = defaultDateStr;
            document.getElementById('transAmountInput').value = '';
            document.getElementById('transCreditRemarksInput').value = '';
        } else {
            titleEl.innerText = '✏️ ক্রেডিট এন্ট্রি সম্পাদনা';
            noEl.value = rowData.no;
            noEl.readOnly = true;
            dateEl.value = rowData.date;
            document.getElementById('transAmountInput').value = cleanNum(rowData.amount);
            document.getElementById('transCreditRemarksInput').value = rowData.remarks || '';
        }
    }
    document.getElementById('transNoVal').value = isNew ? '' : rowData.no;
    ['transDateInput', 'transAmountInput', 'transCreditRemarksInput', 'transQtyInput', 'transRateInput', 'transBillInput', 'transRemarksInput'].forEach(fid => {
        const el = document.getElementById(fid);
        if (el) { el.disabled = false; el.readOnly = false; }
    });
    const saveBtnEl = document.getElementById('saveTransBtn');
    if (saveBtnEl) { saveBtnEl.disabled = false; saveBtnEl.innerText = 'সংরক্ষণ করুন'; }
    syncTransDatePickerFromText();
    openModal('transactionModal');
    setTimeout(() => {
        const focusTarget = type === 'credit'
            ? document.getElementById('transAmountInput')
            : document.getElementById('transQtyInput');
        if (focusTarget) focusTarget.focus();
    }, 80);
}

async function saveTransactionRow() {
    const type = document.getElementById('transTypeVal').value;
    const isEdit = document.getElementById('transNoVal').value !== '';
    const no = document.getElementById('transNoDisplay').value.trim();
    const date = document.getElementById('transDateInput').value.trim();

    if (!no || !date) {
        alert('নং এবং তারিখ অবশ্যই দিতে হবে!');
        return;
    }

    const saveBtn = document.getElementById('saveTransBtn');
    saveBtn.disabled = true;
    saveBtn.innerText = 'সেভ হচ্ছে...';

    // মাস্টার জমা মডাল থেকে খোলা হলে ড্রপডাউন থেকে সিলেক্ট করা পার্টি নেওয়া হবে,
    // অন্যথায় বাম পাশের সিলেক্টেড গ্রাহক (currentSelectedClient) ব্যবহৃত হবে
    const isMasterClientSelect = document.getElementById('transClientSelectGroup')?.style.display !== 'none';
    let targetClient = currentSelectedClient;
    if (isMasterClientSelect) {
        const chosenName = document.getElementById('transClientSelect')?.value || '';
        targetClient = indexData.find(c => c.party_name === chosenName) || null;
        if (!targetClient) {
            alert('অনুগ্রহ করে প্রথমে একটি পার্টি / গার্মেন্টস নির্বাচন করুন!');
            saveBtn.disabled = false;
            saveBtn.innerText = 'সংরক্ষণ করুন';
            return;
        }
    }

    let payload = {
        id: isEdit ? editingTransRowId : null,
        party_name: targetClient.party_name,
        no: no,
        date: date
    };

    if (type === 'debit') {
        const qty = document.getElementById('transQtyInput').value;
        const rate = document.getElementById('transRateInput').value;

        payload.action = isEdit ? 'edit_debit' : 'add_debit';
        payload.ledger_page = targetClient.page;
        payload.bi_ka = document.getElementById('transBiKaInput').value.trim();
        payload.description = document.getElementById('transDescInput').value.trim();
        payload.size = document.getElementById('transSizeInput').value.trim();
        payload.model = document.getElementById('transModelInput').value.trim();
        payload.pd = document.getElementById('transPdInput').value.trim();
        payload.bill = document.getElementById('transBillInput').value.trim();
        payload.qty = qty ? parseFloat(qty) : null;
        payload.taka = rate ? parseFloat(rate) : null;
        payload.total = document.getElementById('transTotalInput').value ? parseFloat(document.getElementById('transTotalInput').value) : null;
        payload.remarks = document.getElementById('transRemarksInput').value.trim();
    } else {
        const amtRaw = document.getElementById('transAmountInput').value;
        const amt = cleanNum(amtRaw);
        if (!String(amtRaw || '').trim() || isNaN(amt)) {
            alert('পরিমাণ অবশ্যই দিতে হবে!');
            saveBtn.disabled = false;
            saveBtn.innerText = 'সংরক্ষণ করুন';
            return;
        }

        payload.action = isEdit ? 'edit_credit' : 'add_credit';
        payload.ledger_page = targetClient.page;
        payload.amount = amt;
        payload.remarks = document.getElementById('transCreditRemarksInput').value.trim();
    }

    const res = await callSheetsAPI(payload);
    if (res && res.status === 'success') {
        closeModal('transactionModal');
        alert('এন্ট্রি সফলভাবে সেভ করা হয়েছে!');
        await loadData(true);
        // সমস্ত আদায় তালিকা খোলা থাকলে সাথে সাথে টেবিলটি রিফ্রেশ করে নতুন জমা দেখানো হবে
        if (document.getElementById('allCreditsView')?.style.display !== 'none') {
            renderAllCreditsTable();
        }
    } else {
        alert('সেভ করতে ব্যর্থ হয়েছে! অনুগ্রহ করে আবার চেষ্টা করুন।');
    }
    saveBtn.disabled = false;
    saveBtn.innerText = 'সংরক্ষণ করুন';
}

// Action Handlers
function toggleTableActions(type) {
    if (type === 'debit') {
        const checked = document.getElementById('toggleDebitActions').checked;
        document.getElementById('debitTableSection').classList.toggle('show-debit-actions', checked);
    } else {
        const checked = document.getElementById('toggleCreditActions').checked;
        document.getElementById('creditTableSection').classList.toggle('show-credit-actions', checked);
    }
}

function editDebitRow(idx) {
    const rowData = currentSelectedDebits[idx];
    const billKey = String(rowData?.bill || '').trim();
    const imgId = (typeof memoImageMap !== 'undefined' && memoImageMap[billKey]) ? memoImageMap[billKey] : '';
    if (typeof openInlineMemoImageInPane === 'function' && billKey) {
        openInlineMemoImageInPane('ledger', null, imgId, billKey);
    }
    openTransactionModal('debit', false, rowData);
}

function deleteDebitRow(idx) {
    const rowData = currentSelectedDebits[idx];
    clientToDelete = null;
    transToDelete = { type: 'debit', id: rowData.id || null, no: rowData.no };
    document.getElementById('deleteModalMsg').innerText = `আপনি কি নিশ্চিতভাবে ডেবিট এন্ট্রি নং "${rowData.no}" ডিলিট করতে চান?`;
    openModal('deleteModal');
}

function editCreditRow(idx) {
    const rowData = currentSelectedCredits[idx];
    openTransactionModal('credit', false, rowData);
}

function deleteCreditRow(idx) {
    const rowData = currentSelectedCredits[idx];
    clientToDelete = null;
    transToDelete = { type: 'credit', id: rowData.id || null, no: rowData.no };
    document.getElementById('deleteModalMsg').innerText = `আপনি কি নিশ্চিতভাবে ক্রেডিট এন্ট্রি নং "${rowData.no}" ডিলিট করতে চান?`;
    openModal('deleteModal');
}

// --- AI OCR Scanner Integration ---
let ocrFileBase64 = null;
let ocrFileType = 'image/jpeg';
let ocrTranscribedRows = [];
