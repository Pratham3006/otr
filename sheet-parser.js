/* Turns spreadsheet / CSV data into per-prospect lead rows.
   Works in the browser (window.OutreachParse) and in Node (module.exports) so it can be tested. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.OutreachParse = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const LEAD_STATUSES = ["Pending", "Success", "Could not contact", "Failed"];
  const STATUS_KEYS = ["call status", "call_status", "status"];
  const NOTES_KEYS = ["notes", "call notes", "call_notes"];

  const text = (v) => (v === null || v === undefined ? "" : String(v).trim());

  // Spreadsheets often have a title row above the real headers. Use the first row
  // that is nearly as wide as the widest of the first 15 rows.
  function pickHeaderRow(rows) {
    const limit = Math.min(rows.length, 15);
    const counts = [];
    let max = 0;
    for (let i = 0; i < limit; i++) {
      const c = rows[i].filter((x) => text(x) !== "").length;
      counts.push(c);
      if (c > max) max = c;
    }
    if (max < 2) return -1;
    return counts.findIndex((c) => c >= Math.ceil(max * 0.7));
  }

  function uniqueHeaders(row) {
    const seen = {};
    return row.map((h, i) => {
      const given = text(h);
      let name = given || `Column ${i + 1}`;
      const key = name.toLowerCase();
      if (seen[key]) { seen[key] += 1; name = `${name} (${seen[key]})`; } else seen[key] = 1;
      return { name, auto: !given };
    });
  }

  // rows: array of arrays (first meaningful row = header). Returns { headers, records }.
  function rowsToRecords(rows) {
    const h = pickHeaderRow(rows);
    if (h < 0) return { headers: [], records: [] };
    const cols = uniqueHeaders(rows[h]);
    const records = [];
    for (let i = h + 1; i < rows.length; i++) {
      const rec = {};
      let any = false;
      cols.forEach((c, j) => {
        const v = text(rows[i][j]);
        if (v !== "") any = true;
        rec[c.name] = v;
      });
      if (any) records.push(rec);
    }
    // drop unnamed columns that never contain anything
    const keep = cols.filter((c) => !c.auto || records.some((r) => r[c.name] !== ""));
    const headers = keep.map((c) => c.name);
    const trimmed = records.map((r) => Object.fromEntries(headers.map((n) => [n, r[n]])));
    return { headers, records: trimmed };
  }

  // XLSX = the SheetJS library. Returns [{ name, headers, records }] for every sheet.
  function workbookToSheets(XLSX, buffer) {
    const wb = XLSX.read(buffer, { type: "array", cellDates: true });
    return wb.SheetNames.map((name) => {
      const ws = wb.Sheets[name];
      if (!ws) return { name, headers: [], records: [] };
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: false, blankrows: false });
      return { name, ...rowsToRecords(rows) };
    });
  }

  // Each record becomes one prospect. A status/notes column in the source is used as the starting value.
  function toLeadRows(records, { campaign, sourceFile }) {
    return records.map((record, i) => {
      const data = { ...record };
      delete data[""];
      let status = "Pending";
      let notes = "";
      for (const key of Object.keys(data)) {
        const lower = key.toLowerCase();
        if (STATUS_KEYS.includes(lower)) {
          const match = LEAD_STATUSES.find((s) => s.toLowerCase() === String(data[key]).toLowerCase());
          if (match) status = match;
          if (match || !data[key]) delete data[key];
        } else if (NOTES_KEYS.includes(lower)) {
          notes = data[key];
          delete data[key];
        }
      }
      return { source_file: sourceFile, campaign, row_num: i + 1, data, status, notes };
    });
  }

  return { LEAD_STATUSES, pickHeaderRow, rowsToRecords, workbookToSheets, toLeadRows };
});
