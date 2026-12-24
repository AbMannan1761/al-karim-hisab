# 📖 Al Karim Hisab (HisabPotro) — Digital Ledger & Accounting System

**Al Karim Hisab (HisabPotro)** is a full-stack accounting and physical ledger digitization platform built to convert scanned paper ledgers into a live, searchable digital dashboard with Google Sheets cloud sync, Bangladeshi Lakh/Crore number formatting, and Excel export.

- **Live Deployment:** https://hisabpotro-pi.vercel.app
- **GitHub Repository:** https://github.com/AbMannan1761/al-karim-hisab

---

## 🛠️ Main Technologies Used

- **Web Frontend:** HTML5, CSS3, Vanilla JavaScript (deployed on Vercel)
- **Dashboard & Data Pipeline:** Python, Streamlit, Pandas
- **Cloud Sync & Backend:** Google Apps Script Web App API + Google Sheets
- **Document & Excel Processing:** PyMuPDF (`pymupdf`), OpenPyXL (`openpyxl`)

### Why These Technologies Were Chosen
- **HTML/CSS/JS + Vercel:** Delivers an ultra-fast, zero-latency web interface (`hisabpotro-pi.vercel.app`) accessible from any mobile or desktop browser.
- **Google Apps Script + Google Sheets:** Acts as a zero-cost, reliable cloud database with built-in spreadsheet backup and real-time read/write sync.
- **Python (Streamlit, Pandas, PyMuPDF, OpenPyXL):** Ideal for parsing scanned PDF ledger pages, normalizing Bengali/English accounting entries, and exporting formatted `.xlsx` reports.

---

## ✨ Main Features

- **Physical Ledger Digitization:** Extracts and structures left/right (debit/credit) ledger pages from PDFs into JSON and Excel (`hisab_alkarim_digitized.xlsx`).
- **Party Debit & Credit Management:** Add, edit, and delete customer/party debit and credit entries with automatic balance calculation.
- **Bangladeshi Lakh/Crore Formatting:** Custom number formatter (`format_indian_style`) for clear regional currency readability.
- **Two-Way Google Sheets Sync:** Live read/write integration via Google Apps Script (`google_apps_script.js`) with fallback local JSON mode.
- **Excel Export & Backup:** One-click export and automated local backup (`backup_current_data.py`, `export_to_excel.py`).

---

## 📦 Dependencies

### Python Dependencies (`requirements.txt`)
- `streamlit` — Interactive analytics & data management dashboard
- `pandas` — Tabular ledger data processing
- `openpyxl` — Formatted Excel (`.xlsx`) generation
- `pymupdf` — PDF ledger page extraction and splitting

---

## 🚀 How to Run Locally

1. **Clone the repository:**
   ```bash
   git clone https://github.com/AbMannan1761/al-karim-hisab.git
   cd al-karim-hisab
   ```

2. **Install Python dependencies:**
   ```bash
   pip install -r requirements.txt
   ```

3. **Run the Streamlit dashboard:**
   ```bash
   streamlit run app.py
   ```

4. **Run the static web frontend:**
   Open `index.html` directly in a browser or serve it with any static server.

---

## 🧩 Challenges Faced & Solved

- **Challenge 1 — Digitizing Two-Page Spread Paper Ledgers:** Physical accounting books have paired left (debit) and right (credit) pages with ditto marks (`〃`) and comma-formatted numbers.
  - **Solution:** Built `process_ledger_pages_split.py` and `clean_num()` to split PDF spreads, normalize ditto/empty entries, and map each party's debit/credit tables cleanly.
- **Challenge 2 — Zero-Cost Cloud Sync Without Complex Server Hosting:** Needed real-time multi-device updates for daily accounting without paying for a dedicated database server.
  - **Solution:** Integrated Google Apps Script (`google_apps_script.js`) as a REST endpoint backed by Google Sheets, with Streamlit caching (`ttl=5`) for snappy UI updates.

---

## 🔗 Relevant Links

- **Live Web App:** https://hisabpotro-pi.vercel.app
- **GitHub Repository:** https://github.com/AbMannan1761/al-karim-hisab
