/*
 * ============================================================================
 * নোট, ভয়েস-টু-টেক্সট ও কমেন্ট সেন্টার (js/notes.js)
 * ============================================================================
 * এখানে ড্যাশবোর্ডের উপরের দ্রুত নোট বক্স, বাংলা ভয়েস-টু-টেক্সট (Speech-to-Text),
 * এবং সব জায়গার (আমার নোট, বিলের মন্তব্য, জমার মন্তব্য, গ্রাহকের নোট) সমন্বিত
 * 'কমেন্ট দেখুন' প্যানেলের সব লজিক রাখা হয়েছে।
 *
 * আইটি শব্দের সহজ অর্থ:
 * - SpeechRecognition : ব্রাউজারের ভয়েস চেনার প্রযুক্তি, যা মুখের কথাকে লেখায় রূপান্তর করে।
 * - al_karim_notes  : Supabase ডাটাবেজের টেবিল, যেখানে আপনার সব নোট সেভ থাকে।
 * ============================================================================
 */

// ড্যাশবোর্ড ও কমেন্ট সেন্টারে ব্যবহারের জন্য সব নোট এখানে জমা থাকে
let notesDB = [];
let activeSpeechRec = null;

// ড্যাশবোর্ডের কমেন্ট/নোট বক্স গোটানো বা বড় করার ফাংশন (প্রথমে ছোট ও গোটানো থাকে)
function toggleDashQuickNoteBox() {
    const wrapper = document.getElementById('dashQuickNoteWrapper');
    const body = document.getElementById('dashQuickNoteBody');
    const arrow = document.getElementById('dashQuickNoteArrow');
    if (!body) return;
    const isHidden = body.style.display === 'none';
    body.style.display = isHidden ? 'block' : 'none';
    if (wrapper) wrapper.style.width = isHidden ? '100%' : 'fit-content';
    if (arrow) arrow.innerText = isHidden ? '▴' : '▾';
    if (isHidden) {
        setTimeout(() => document.getElementById('dashQuickNoteInput')?.focus(), 50);
    }
}

// ড্যাশবোর্ডের উপরে থাকা 'অমীমাংসিত নোট' (Pending Notes) দেখায়
function renderDashPendingNotes() {
    const box = document.getElementById('dashPendingNotesList');
    const countBadge = document.getElementById('dashPendingNoteCountBadge');
    const pending = (notesDB || []).filter(n => !n.is_resolved);
    if (countBadge) {
        if (pending.length > 0) {
            countBadge.style.display = 'inline-block';
            countBadge.innerText = translateToBengaliDigits(pending.length);
        } else {
            countBadge.style.display = 'none';
        }
    }
    if (!box) return;
    if (!pending.length) {
        box.innerHTML = '<span style="font-size:11.5px;color:#64748b;font-weight:600;">কোনো পেন্ডিং নোট নেই — প্রয়োজন হলে উপরে লিখে বা ভয়েস দিয়ে নোট রাখুন।</span>';
        return;
    }
    box.innerHTML = pending.slice(0, 4).map(n => `
        <span style="display:inline-flex;align-items:center;gap:6px;background:#fef3c7;border:1px solid #f59e0b;color:#78350f;padding:3px 9px;border-radius:999px;font-size:11.5px;font-weight:700;">
            <span>📌 ${n.ref_label ? '[' + n.ref_label + '] ' : ''}${n.note_text}</span>
            <button type="button" onclick="toggleNoteResolved(${n.id}, false)" title="সমাধান হয়েছে" style="border:none;background:#10b981;color:#fff;border-radius:999px;width:16px;height:16px;font-size:10px;line-height:1;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;">✓</button>
        </span>
    `).join('') + (pending.length > 4 ? ` <button type="button" onclick="openAllCommentsView()" style="border:none;background:transparent;color:#0369a1;font-size:11.5px;font-weight:800;cursor:pointer;text-decoration:underline;">+${translateToBengaliDigits(pending.length - 4)}টি আরও দেখুন</button>` : '');
}

// বাংলা ভয়েস-টু-টেক্সট (SpeechRecognition API)
function startVoiceNote(inputId, btnId) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
        alert('দুঃখিত, আপনার এই ব্রাউজারে ভয়েস টাইপিং সাপোর্ট করছে না। অনুগ্রহ করে Google Chrome ব্যবহার করুন।');
        return;
    }
    const btn = document.getElementById(btnId);
    const input = document.getElementById(inputId);
    if (!input) return;

    if (activeSpeechRec) {
        try { activeSpeechRec.stop(); } catch (e) {}
        activeSpeechRec = null;
        if (btn) btn.innerText = '🎤 ভয়েস';
        return;
    }

    const rec = new SpeechRecognition();
    rec.lang = 'bn-BD';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    activeSpeechRec = rec;

    if (btn) {
        btn.innerText = '🔴 শুনছি...';
        btn.style.background = '#fee2e2';
        btn.style.color = '#b91c1c';
        btn.style.borderColor = '#ef4444';
    }

    rec.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
            input.value = input.value.trim() ? (input.value.trim() + ' ' + transcript) : transcript;
        }
    };

    rec.onerror = (event) => {
        if (event.error !== 'aborted') {
            alert('ভয়েস বুঝতে সমস্যা হয়েছে (' + event.error + ')। মাইক্রোফোন পারমিশন চেক করুন।');
        }
    };

    rec.onend = () => {
        activeSpeechRec = null;
        if (btn) {
            btn.innerText = '🎤 ভয়েস';
            btn.style.background = '#fef3c7';
            btn.style.color = '#92400e';
            btn.style.borderColor = '#f59e0b';
        }
    };

    rec.start();
}

// নতুন নোট Supabase-এ সেভ করার ফাংশন
async function saveQuickNote(source = 'dash') {
    const inputId = source === 'center' ? 'ccNoteInput' : 'dashQuickNoteInput';
    const refId = source === 'center' ? 'ccNoteRefInput' : 'dashQuickNoteRef';
    const inputEl = document.getElementById(inputId);
    const refEl = document.getElementById(refId);
    const text = (inputEl?.value || '').trim();
    const refLabel = (refEl?.value || '').trim();

    if (!text) {
        alert('অনুগ্রহ করে কিছু লিখুন বা ভয়েস দিয়ে নোট করুন!');
        return;
    }

    const inserted = await sbRequest('al_karim_notes', 'POST', {
        note_text: text,
        ref_label: refLabel,
        is_resolved: false
    }, { 'Prefer': 'return=representation' });

    if (inserted && inserted.length) {
        notesDB.unshift(inserted[0]);
        if (inputEl) inputEl.value = '';
        if (refEl) refEl.value = '';
        renderDashPendingNotes();
        if (document.getElementById('allCommentsView')?.style.display !== 'none') {
            renderAllCommentsView();
        }
    } else {
        alert('নোট সেভ করতে ব্যর্থ হয়েছে! ইন্টারনেট সংযোগ চেক করুন।');
    }
}

// নোট 'সমাধান হয়েছে' / 'বাকি আছে' টগল করে
async function toggleNoteResolved(id, currentState) {
    const nextState = !currentState;
    const res = await sbRequest(`al_karim_notes?id=eq.${id}`, 'PATCH', { is_resolved: nextState }, { 'Prefer': 'return=representation' });
    if (res) {
        const item = notesDB.find(n => n.id === id);
        if (item) item.is_resolved = nextState;
        renderDashPendingNotes();
        if (document.getElementById('allCommentsView')?.style.display !== 'none') {
            renderAllCommentsView();
        }
    }
}

// নোট ডিলিট করার ফাংশন
async function deleteQuickNote(id) {
    if (!confirm('আপনি কি এই নোটটি ডিলিট করতে চান?')) return;
    await sbRequest(`al_karim_notes?id=eq.${id}`, 'DELETE');
    notesDB = notesDB.filter(n => n.id !== id);
    renderDashPendingNotes();
    if (document.getElementById('allCommentsView')?.style.display !== 'none') {
        renderAllCommentsView();
    }
}

// উপরের হেডারের '📝 কমেন্ট' বাটনে ক্লিক করলে খোলা থাকলে বন্ধ হয়ে ড্যাশবোর্ডে ফিরবে, বন্ধ থাকলে খুলবে
function toggleAllCommentsView() {
    const view = document.getElementById('allCommentsView');
    if (view && view.style.display !== 'none') {
        showDashboard();
    } else {
        openAllCommentsView();
    }
}

// কমেন্ট সেন্টারের ভেতরের অংশ (নোট বক্স ও টেবিল) গুটানো বা বড় করার ফাংশন
function toggleCommentsCenterBody() {
    const body = document.getElementById('allCommentsBody');
    const arrow = document.getElementById('commentsCenterArrow');
    if (!body) return;
    const isHidden = body.style.display === 'none';
    body.style.display = isHidden ? 'block' : 'none';
    if (arrow) arrow.innerText = isHidden ? '▴' : '▾';
}

// 'কমেন্ট' প্যানেল খোলে (হেডারের 'কমেন্ট' বাটন বা ড্যাশবোর্ডের 'সব কমেন্ট দেখুন' থেকে)
function openAllCommentsView() {
    document.getElementById('noSelectionView').style.display = 'none';
    document.getElementById('ledgerView').style.display = 'none';
    document.getElementById('allBillsView').style.display = 'none';
    document.getElementById('allCreditsView').style.display = 'none';
    document.getElementById('allSummaryView').style.display = 'none';
    document.getElementById('memoBooksView').style.display = 'none';
    document.getElementById('memoDraftView').style.display = 'none';
    document.getElementById('allCommentsView').style.display = 'flex';
    const body = document.getElementById('allCommentsBody');
    const arrow = document.getElementById('commentsCenterArrow');
    if (body) body.style.display = 'block';
    if (arrow) arrow.innerText = '▴';
    renderAllCommentsView();
}

// সব উৎস (আমার নোট, বিলের মন্তব্য, জমার মন্তব্য, গ্রাহকের নোট) একত্র করে দেখায়
function renderAllCommentsView() {
    const tbody = document.getElementById('allCommentsTableBody');
    const badge = document.getElementById('allCommentsSummaryBadge');
    if (!tbody) return;

    const typeFilter = document.getElementById('allCommentsTypeFilter')?.value || '';
    const q = (document.getElementById('allCommentsSearch')?.value || '').trim().toLowerCase();

    const items = [];

    // ১. আমার নোটসমূহ (al_karim_notes)
    (notesDB || []).forEach(n => {
        const dt = n.created_at ? new Date(n.created_at) : null;
        const dateStr = dt && !isNaN(dt.getTime())
            ? `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}/${dt.getFullYear()}`
            : '';
        items.push({
            kind: 'note',
            kindLabel: n.is_resolved ? '✅ নোট (সমাধান)' : '📌 আমার নোট',
            kindBg: n.is_resolved ? '#dcfce7' : '#fef3c7',
            kindColor: n.is_resolved ? '#166534' : '#92400e',
            party: n.ref_label || 'সাধারণ নোট',
            clickableParty: indexData.some(c => c.party_name === n.ref_label) ? n.ref_label : '',
            date: dateStr,
            text: n.note_text,
            noteId: n.id,
            isResolved: !!n.is_resolved
        });
    });

    // ২. বিলের মন্তব্য (al_karim_debits.remarks)
    // শুধু 'মেমো #৯৫২'-এর মতো অটো-ট্যাগ বাদ দিয়ে আসল/বিশেষ মন্তব্যগুলোই দেখানো হয় যাতে তালিকা পরিষ্কার থাকে
    if (sheetsDB && Array.isArray(sheetsDB.Debit_Transactions)) {
        sheetsDB.Debit_Transactions.forEach(r => {
            const rem = String(r["Remarks"] || '').trim();
            if (!rem) return;
            if (/^মেমো\s*#\s*[\d০-৯]+$/i.test(rem)) return;
            const billNo = String(r["Bill No"] || '').trim();
            items.push({
                kind: 'debit',
                kindLabel: '📄 বিলের মন্তব্য',
                kindBg: '#dbeafe',
                kindColor: '#1e40af',
                party: String(r["Client Name"] || ''),
                clickableParty: String(r["Client Name"] || ''),
                date: formatDateString(r["Date"] || ''),
                text: (billNo ? `[বিল #${translateToBengaliDigits(billNo)}] ` : '') + rem
            });
        });
    }

    // ৩. জমার মন্তব্য (al_karim_credits.remarks)
    if (sheetsDB && Array.isArray(sheetsDB.Credit_Transactions)) {
        sheetsDB.Credit_Transactions.forEach(r => {
            const rem = String(r["Remarks"] || '').trim();
            if (!rem) return;
            items.push({
                kind: 'credit',
                kindLabel: '💰 জমার মন্তব্য',
                kindBg: '#d1fae5',
                kindColor: '#065f46',
                party: String(r["Client Name"] || ''),
                clickableParty: String(r["Client Name"] || ''),
                date: formatDateString(r["Date"] || ''),
                text: `(${formatNumberBengali(cleanNum(r["Amount"]), true)}) ${rem}`
            });
        });
    }

    // ৪. গ্রাহক প্রোফাইলের নোট (al_karim_clients.notes)
    if (sheetsDB && Array.isArray(sheetsDB.Client_Index)) {
        sheetsDB.Client_Index.forEach(c => {
            const note = String(c["Notes"] || '').trim();
            if (!note) return;
            items.push({
                kind: 'client',
                kindLabel: '👤 গ্রাহকের নোট',
                kindBg: '#f3e8ff',
                kindColor: '#6b21a8',
                party: String(c["Party Name"] || ''),
                clickableParty: String(c["Party Name"] || ''),
                date: '',
                text: note
            });
        });
    }

    const filtered = items.filter(it => {
        if (typeFilter && it.kind !== typeFilter) return false;
        if (q) {
            const hay = `${it.kindLabel} ${it.party} ${it.date} ${it.text}`.toLowerCase();
            if (!hay.includes(q)) return false;
        }
        return true;
    });

    if (badge) {
        const cntNote = filtered.filter(x => x.kind === 'note').length;
        const cntDebit = filtered.filter(x => x.kind === 'debit').length;
        const cntCredit = filtered.filter(x => x.kind === 'credit').length;
        const cntClient = filtered.filter(x => x.kind === 'client').length;
        badge.innerHTML = `মোট: ${translateToBengaliDigits(filtered.length)}টি (📌 নোট: ${translateToBengaliDigits(cntNote)} | 📄 বিল: ${translateToBengaliDigits(cntDebit)} | 💰 জমা: ${translateToBengaliDigits(cntCredit)} | 👤 গ্রাহক: ${translateToBengaliDigits(cntClient)})`;
    }

    if (!filtered.length) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--text-muted);">কোনো কমেন্ট বা নোট পাওয়া যায়নি</td></tr>';
        return;
    }

    tbody.innerHTML = filtered.map((it, idx) => `
        <tr>
            <td style="text-align:center;">${translateToBengaliDigits(idx + 1)}</td>
            <td style="white-space:nowrap;"><span style="font-size:11px;font-weight:800;padding:3px 8px;border-radius:999px;background:${it.kindBg};color:${it.kindColor};">${it.kindLabel}</span></td>
            <td style="font-weight:700;${it.clickableParty ? 'color:#1d4ed8;cursor:pointer;' : ''}" ${it.clickableParty ? `onclick="openClientByName('${it.clickableParty.replace(/'/g, "\\'")}')"` : ''}>${it.party}</td>
            <td style="white-space:nowrap;">${translateToBengaliDigits(it.date)}</td>
            <td style="font-weight:600;${it.isResolved ? 'text-decoration:line-through;color:#64748b;' : ''}">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                    <span>${it.text}</span>
                    ${it.kind === 'note' ? `<span style="display:inline-flex;gap:4px;flex-shrink:0;">
                        <button type="button" onclick="toggleNoteResolved(${it.noteId}, ${it.isResolved})" title="${it.isResolved ? 'আবার বাকি হিসেবে চিহ্নিত করুন' : 'সমাধান হয়েছে'}" style="border:1px solid #10b981;background:${it.isResolved ? '#f1f5f9' : '#ecfdf5'};color:#065f46;border-radius:6px;padding:2px 7px;font-size:11px;font-weight:800;cursor:pointer;">${it.isResolved ? '↩️' : '✓'}</button>
                        <button type="button" onclick="deleteQuickNote(${it.noteId})" title="মুছে ফেলুন" style="border:1px solid #fca5a5;background:#fef2f2;color:#b91c1c;border-radius:6px;padding:2px 7px;font-size:11px;font-weight:800;cursor:pointer;">🗑️</button>
                    </span>` : ''}
                </div>
            </td>
        </tr>
    `).join('');
}

// 'সমস্ত বিল তালিকা' টেবিল থেকে সরাসরি কোনো বিলের মন্তব্য এডিট করার ফাংশন
async function editAllBillsRemark(debitId, currentRemark) {
    if (!debitId) return;
    const nextRemark = prompt('এই বিলের জন্য মন্তব্য / নোট লিখুন:', currentRemark || '');
    if (nextRemark === null) return;
    const res = await sbRequest(`al_karim_debits?id=eq.${debitId}`, 'PATCH', { remarks: nextRemark.trim() }, { 'Prefer': 'return=representation' });
    if (res) {
        const row = (sheetsDB?.Debit_Transactions || []).find(r => r.id === debitId);
        if (row) row["Remarks"] = nextRemark.trim();
        renderAllBillsTable();
    } else {
        alert('মন্তব্য সেভ করতে ব্যর্থ হয়েছে!');
    }
}
