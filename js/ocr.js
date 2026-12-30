
function openOcrModal() {
    const clientSelect = document.getElementById('ocrClientSelect');
    clientSelect.innerHTML = '';
    indexData.forEach(client => {
        const opt = document.createElement('option');
        opt.value = client.party_name;
        opt.dataset.page = client.page;
        opt.innerText = `${client.party_name} (পৃষ্ঠা ${client.page})`;
        clientSelect.appendChild(opt);
    });

    if (currentSelectedClient) {
        clientSelect.value = currentSelectedClient.party_name;
    }

    document.getElementById('ocrStepUpload').style.display = 'block';
    document.getElementById('ocrStepLoading').style.display = 'none';
    document.getElementById('ocrStepReview').style.display = 'none';

    document.getElementById('ocrPreviewImage').style.display = 'none';
    document.getElementById('ocrFileInput').value = '';
    document.getElementById('ocrDropArea').style.display = 'block';

    document.getElementById('ocrSaveBtn').style.display = 'none';
    document.getElementById('ocrScanBtn').style.display = 'block';
    document.getElementById('ocrScanBtn').disabled = true;
    document.getElementById('ocrCancelBtn').style.display = 'block';

    ocrFileBase64 = null;
    ocrTranscribedRows = [];

    openModal('ocrModal');
}

function toggleOcrClientSelection() {
    // Placeholder
}

function handleOcrFileSelect(e) {
    const file = e.target.files[0];
    if (!file) return;

    ocrFileType = file.type;

    const reader = new FileReader();
    reader.onload = function (evt) {
        const base64Data = evt.target.result.split(',')[1];
        ocrFileBase64 = base64Data;

        const previewImg = document.getElementById('ocrPreviewImage');
        previewImg.src = evt.target.result;
        previewImg.style.display = 'block';

        document.getElementById('ocrDropArea').style.display = 'none';
        document.getElementById('ocrScanBtn').disabled = false;
    };
    reader.readAsDataURL(file);
}

window.addEventListener('DOMContentLoaded', () => {
    const dropArea = document.getElementById('ocrDropArea');
    if (dropArea) {
        ['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
            dropArea.addEventListener(eventName, preventDefault, false);
        });
        function preventDefault(e) {
            e.preventDefault();
            e.stopPropagation();
        }

        ['dragenter', 'dragover'].forEach(eventName => {
            dropArea.addEventListener(eventName, () => dropArea.style.borderColor = 'var(--primary)', false);
        });

        ['dragleave', 'drop'].forEach(eventName => {
            dropArea.addEventListener(eventName, () => dropArea.style.borderColor = 'var(--border)', false);
        });

        dropArea.addEventListener('drop', (e) => {
            const dt = e.dataTransfer;
            const files = dt.files;
            if (files && files.length > 0) {
                document.getElementById('ocrFileInput').files = files;
                handleOcrFileSelect({ target: { files: files } });
            }
        }, false);
    }
});

async function runOcrScan() {
    let key = localStorage.getItem('gemini_api_key') || '';
    let isTrial = false;
    if (!key) {
        key = window.GEMINI_TRIAL_KEY || '';
        if (key) {
            isTrial = true;
        } else {
            alert('OCR ব্যবহারের জন্য আগে সেটিংসে গিয়ে আপনার Gemini API Key প্রদান করুন!');
            openSettingsModal();
            return;
        }
    }

    const selectedClientName = document.getElementById('ocrClientSelect').value;
    const pageType = document.getElementById('ocrTypeSelect').value;

    document.getElementById('ocrStepUpload').style.display = 'none';
    document.getElementById('ocrStepLoading').style.display = 'flex';
    document.getElementById('ocrScanBtn').disabled = true;
    document.getElementById('ocrCancelBtn').style.display = 'none';

    const statusMsg = document.getElementById('ocrStatusMsg');
    statusMsg.innerText = 'ছবি প্রসেস করা হচ্ছে...';

    let prompt = '';
    if (pageType === 'debit') {
        prompt = `This is a photo of a handwritten ledger sheet representing Debit (Sales/Bills) entries.
        Transcribe all row records from the table into a JSON array of objects.
        The columns are: No (নং), Date (তারিখ), Details (বিঃ কাঃ), Description (বিবরণ), Size (সাইজ), Model (مডেল), Qty (পিস), Bill No (বিল), Rate (দর), Amount (টাকা), Total (মোট), Remarks (মন্তব্য).
        Return a JSON array of objects. Return EXACTLY this format without markdown code blocks:
        [
          {
            "no": "row number (convert Bengali digits to English)",
            "date": "date (convert to DD.MM.YY format, e.g. 17.04.25)",
            "bi_ka": "bi_ka/details (Bengali text)",
            "description": "item description (keep in Bengali)",
            "size": "size (e.g. 36-40)",
            "model": "model string",
            "qty": "quantity/pice (convert to English number)",
            "taka": "rate/price (convert to English number)",
            "total": "total amount (convert to English number)",
            "remarks": "remarks (keep in Bengali)"
          }
        ]
        Convert all Bengali digits to English digits for no, date, qty, taka, total. Do not translate Bengali text to English.`;
    } else {
        prompt = `This is a photo of a handwritten ledger sheet representing Credit (Payments/Cash Received) entries.
        Transcribe all row records from the table into a JSON array of objects.
        The columns are: No (নং), Date (তারিখ), Amount (নগদ), Remarks (মন্তব্য).
        Return a JSON array of objects. Return EXACTLY this format without markdown code blocks:
        [
          {
            "no": "row number (convert Bengali digits to English)",
            "date": "date (convert to DD.MM.YY format, e.g. 17.04.25)",
            "amount": "amount paid (convert to English number)",
            "remarks": "remarks (keep in Bengali)"
          }
        ]
        Convert all Bengali digits to English digits for no, date, amount. Keep Bengali text in Bengali.`;
    }

    statusMsg.innerText = isTrial ? 'ফ্রি ট্রায়াল জেমিনি এআই দিয়ে এনালাইসিস করা হচ্ছে...' : 'জেমিনি এআই দিয়ে এনালাইসিস করা হচ্ছে...';

    try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${key}`;
        const payload = {
            contents: [{
                parts: [
                    { text: prompt },
                    {
                        inlineData: {
                            mimeType: ocrFileType,
                            data: ocrFileBase64
                        }
                    }
                ]
            }],
            generationConfig: {
                responseMimeType: "application/json"
            }
        };

        const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });

        if (!response.ok) {
            throw new Error(`Gemini API returned status ${response.status}`);
        }

        const resJson = await response.json();
        let text = resJson.candidates[0].content.parts[0].text;
        text = text.replace(/```json/g, "").replace(/```/g, "").trim();

        ocrTranscribedRows = JSON.parse(text);

        statusMsg.innerText = 'রিভিউ টেবিল লোড করা হচ্ছে...';

        document.getElementById('ocrStepLoading').style.display = 'none';
        document.getElementById('ocrStepReview').style.display = 'block';
        document.getElementById('ocrClientNameBadge').innerText = `গ্রাহক: ${selectedClientName} (${pageType === 'debit' ? 'ডেবিট' : 'ক্রেডিট'})`;

        renderOcrReviewTable(pageType);

        document.getElementById('ocrScanBtn').style.display = 'none';
        document.getElementById('ocrSaveBtn').style.display = 'block';
        document.getElementById('ocrCancelBtn').style.display = 'block';

    } catch (err) {
        console.error(err);
        alert(`স্ক্যান ব্যর্থ হয়েছে: ${err.message || err}. আপনার এপিআই কি সঠিক আছে কিনা নিশ্চিত করুন।`);
        document.getElementById('ocrStepLoading').style.display = 'none';
        document.getElementById('ocrStepUpload').style.display = 'block';
        document.getElementById('ocrScanBtn').disabled = false;
        document.getElementById('ocrCancelBtn').style.display = 'block';
    }
}

function renderOcrReviewTable(type) {
    const header = document.getElementById('ocrReviewTableHeader');
    const body = document.getElementById('ocrReviewTableBody');

    body.innerHTML = '';

    if (type === 'debit') {
        header.innerHTML = `
            <tr>
                <th style="width:40px;">নং</th>
                <th style="width:80px;">তারিখ</th>
                <th style="width:50px;">বিঃ কাঃ</th>
                <th>বিবরণ</th>
                <th style="width:60px;">সাইজ</th>
                <th style="width:60px;">মডেল</th>
                <th style="width:60px;">পিস (Qty)</th>
                <th style="width:60px;">দর (Rate)</th>
                <th style="width:80px;">মোট (Total)</th>
                <th>মন্তব্য</th>
                <th style="width:30px;">ডিলিট</th>
            </tr>
        `;

        ocrTranscribedRows.forEach((row, idx) => {
            const tr = document.createElement('tr');
            tr.dataset.index = idx;
            tr.innerHTML = `
                <td><input type="text" value="${row.no || ''}" class="editable-cell-input ocr-no"></td>
                <td><input type="text" value="${row.date || ''}" class="editable-cell-input ocr-date"></td>
                <td><input type="text" value="${row.bi_ka || ''}" class="editable-cell-input ocr-bika"></td>
                <td><input type="text" value="${row.description || ''}" class="editable-cell-input ocr-desc"></td>
                <td><input type="text" value="${row.size || ''}" class="editable-cell-input ocr-size"></td>
                <td><input type="text" value="${row.model || ''}" class="editable-cell-input ocr-model"></td>
                <td><input type="number" value="${row.qty || ''}" class="editable-cell-input ocr-qty" oninput="recalcOcrRowTotal(this)"></td>
                <td><input type="number" value="${row.taka || ''}" class="editable-cell-input ocr-rate" oninput="recalcOcrRowTotal(this)"></td>
                <td><input type="number" value="${row.total || ''}" class="editable-cell-input ocr-total"></td>
                <td><input type="text" value="${row.remarks || ''}" class="editable-cell-input ocr-remarks"></td>
                <td style="text-align:center;"><button onclick="removeOcrRow(this)" style="background:none; border:none; color:var(--danger); cursor:pointer; font-size:12px;">🗑️</button></td>
            `;
            body.appendChild(tr);
        });
    } else {
        header.innerHTML = `
            <tr>
                <th style="width:40px;">নং</th>
                <th style="width:80px;">তারিখ</th>
                <th>পরিমাণ (Amount)</th>
                <th>মন্তব্য</th>
                <th style="width:30px;">ডিলিট</th>
            </tr>
        `;

        ocrTranscribedRows.forEach((row, idx) => {
            const tr = document.createElement('tr');
            tr.dataset.index = idx;
            tr.innerHTML = `
                <td><input type="text" value="${row.no || ''}" class="editable-cell-input ocr-no"></td>
                <td><input type="text" value="${row.date || ''}" class="editable-cell-input ocr-date"></td>
                <td><input type="number" value="${row.amount || ''}" class="editable-cell-input ocr-amount"></td>
                <td><input type="text" value="${row.remarks || ''}" class="editable-cell-input ocr-remarks"></td>
                <td style="text-align:center;"><button onclick="removeOcrRow(this)" style="background:none; border:none; color:var(--danger); cursor:pointer; font-size:12px;">🗑️</button></td>
            `;
            body.appendChild(tr);
        });
    }
}

function recalcOcrRowTotal(input) {
    const tr = input.closest('tr');
    const qty = parseFloat(tr.querySelector('.ocr-qty').value) || 0;
    const rate = parseFloat(tr.querySelector('.ocr-rate').value) || 0;
    tr.querySelector('.ocr-total').value = Math.round(qty * rate);
}

function addOcrRowToPreview() {
    const pageType = document.getElementById('ocrTypeSelect').value;
    const body = document.getElementById('ocrReviewTableBody');

    let maxNo = 0;
    const noInputs = body.querySelectorAll('.ocr-no');
    noInputs.forEach(inp => {
        let num = parseInt(inp.value, 10);
        if (!isNaN(num) && num > maxNo) maxNo = num;
    });
    const nextNo = maxNo + 1;

    const today = new Date();
    const defaultDateStr = `${String(today.getDate()).padStart(2, '0')}.${String(today.getMonth() + 1).padStart(2, '0')}.${String(today.getFullYear()).substring(2)}`;

    const tr = document.createElement('tr');
    if (pageType === 'debit') {
        tr.innerHTML = `
            <td><input type="text" value="${nextNo}" class="editable-cell-input ocr-no"></td>
            <td><input type="text" value="${defaultDateStr}" class="editable-cell-input ocr-date"></td>
            <td><input type="text" value="" class="editable-cell-input ocr-bika"></td>
            <td><input type="text" value="" class="editable-cell-input ocr-desc"></td>
            <td><input type="text" value="" class="editable-cell-input ocr-size"></td>
            <td><input type="text" value="" class="editable-cell-input ocr-model"></td>
            <td><input type="number" value="" class="editable-cell-input ocr-qty" oninput="recalcOcrRowTotal(this)"></td>
            <td><input type="number" value="" class="editable-cell-input ocr-rate" oninput="recalcOcrRowTotal(this)"></td>
            <td><input type="number" value="" class="editable-cell-input ocr-total"></td>
            <td><input type="text" value="" class="editable-cell-input ocr-remarks"></td>
            <td style="text-align:center;"><button onclick="removeOcrRow(this)" style="background:none; border:none; color:var(--danger); cursor:pointer; font-size:12px;">🗑️</button></td>
        `;
    } else {
        tr.innerHTML = `
            <td><input type="text" value="${nextNo}" class="editable-cell-input ocr-no"></td>
            <td><input type="text" value="${defaultDateStr}" class="editable-cell-input ocr-date"></td>
            <td><input type="number" value="" class="editable-cell-input ocr-amount"></td>
            <td><input type="text" value="" class="editable-cell-input ocr-remarks"></td>
            <td style="text-align:center;"><button onclick="removeOcrRow(this)" style="background:none; border:none; color:var(--danger); cursor:pointer; font-size:12px;">🗑️</button></td>
        `;
    }
    body.appendChild(tr);
}

function removeOcrRow(btn) {
    btn.closest('tr').remove();
}

async function saveOcrDataToSheets() {
    const pageType = document.getElementById('ocrTypeSelect').value;
    const targetClientName = document.getElementById('ocrClientSelect').value;
    const clientSelect = document.getElementById('ocrClientSelect');
    const selectedOption = clientSelect.options[clientSelect.selectedIndex];
    const clientPage = parseInt(selectedOption.dataset.page);

    const trs = document.getElementById('ocrReviewTableBody').querySelectorAll('tr');
    if (trs.length === 0) {
        alert('শীটে সেভ করার জন্য কোনো তথ্য নেই!');
        return;
    }

    const saveBtn = document.getElementById('ocrSaveBtn');
    saveBtn.disabled = true;
    saveBtn.innerText = 'সেভ হচ্ছে...';

    const rowsPayload = [];

    if (pageType === 'debit') {
        trs.forEach(tr => {
            rowsPayload.push({
                party_name: targetClientName,
                ledger_page: String(clientPage),
                no: tr.querySelector('.ocr-no').value.trim(),
                date: tr.querySelector('.ocr-date').value.trim(),
                bi_ka: tr.querySelector('.ocr-bika').value.trim(),
                description: tr.querySelector('.ocr-desc').value.trim(),
                size: tr.querySelector('.ocr-size').value.trim(),
                model: tr.querySelector('.ocr-model').value.trim(),
                qty: tr.querySelector('.ocr-qty').value ? parseFloat(tr.querySelector('.ocr-qty').value) : null,
                taka: tr.querySelector('.ocr-rate').value ? parseFloat(tr.querySelector('.ocr-rate').value) : null,
                total: tr.querySelector('.ocr-total').value ? parseFloat(tr.querySelector('.ocr-total').value) : null,
                remarks: tr.querySelector('.ocr-remarks').value.trim()
            });
        });
    } else {
        trs.forEach(tr => {
            rowsPayload.push({
                party_name: targetClientName,
                ledger_page: String(clientPage + 1),
                no: tr.querySelector('.ocr-no').value.trim(),
                date: tr.querySelector('.ocr-date').value.trim(),
                amount: tr.querySelector('.ocr-amount').value ? parseFloat(tr.querySelector('.ocr-amount').value) : null,
                remarks: tr.querySelector('.ocr-remarks').value.trim()
            });
        });
    }

    const payload = {
        action: pageType === 'debit' ? 'bulk_add_debit' : 'bulk_add_credit',
        rows: rowsPayload
    };

    const res = await callSheetsAPI(payload);
    if (res && res.status === 'success') {
        closeModal('ocrModal');
        alert('স্ক্যানকৃত হিসাব সফলভাবে সংরক্ষণ করা হয়েছে!');
        if (currentSelectedClient && currentSelectedClient.party_name === targetClientName) {
            await loadData(true);
        } else {
            await loadData(false);
        }
    } else {
        alert('সেভ করতে ব্যর্থ হয়েছে! অনুগ্রহ করে আবার চেষ্টা করুন।');
    }

    saveBtn.disabled = false;
    saveBtn.innerText = 'শীটে সেভ করুন';
}
