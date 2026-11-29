/* Leads tracker backed by Supabase. Every spreadsheet row is one prospect.
   Relies on globals: esc, parseCSV, downloadCSV, toast (app.js), OutreachParse (sheet-parser.js),
   XLSX (SheetJS, only needed for .xlsx files). */
(function () {
  const { LEAD_STATUSES, toLeadRows } = window.OutreachParse;
  const PAGE_SIZE = 100;
  const FETCH_SIZE = 1000;   // Supabase returns at most 1000 rows per request
  const INSERT_SIZE = 500;
  const DELETE_SIZE = 200;
  const SKIP_SHEETS = /dashboard|summary|chart|instruction|readme|overview/i;
  const $ = (id) => document.getElementById(id);
  const slug = (s) => String(s).toLowerCase().replace(/\s+/g, "-");
  const campaignOf = (l) => l.campaign || l.source_file;

  let sb = null;
  let leads = [];
  let page = 0;
  let currentUserId = null;
  let pendingImport = null; // { fileName, sheets }

  function show(view) {
    $("leadsSetup").hidden = view !== "setup";
    $("leadsAuth").hidden = view !== "auth";
    $("leadsApp").hidden = view !== "app";
  }

  /* ---------- config + auth ---------- */
  // Supabase URL + anon key come from Vercel environment variables via /api/config.
  async function loadConfig() {
    try {
      const res = await fetch("/api/config", { cache: "no-store" });
      if (!res.ok) return null;
      const cfg = await res.json();
      return cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY ? cfg : null;
    } catch {
      return null;
    }
  }

  async function init() {
    $("leadsStatusFilter").innerHTML = '<option value="">All statuses</option>' +
      LEAD_STATUSES.map((s) => `<option>${esc(s)}</option>`).join("");

    const cfg = await loadConfig();
    if (!cfg || !window.supabase) { show("setup"); return; }
    sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);

    // Do not call Supabase inside this callback directly (can deadlock); defer instead.
    sb.auth.onAuthStateChange((_event, session) => {
      const uid = session?.user?.id || null;
      if (uid === currentUserId) return; // e.g. token refresh
      currentUserId = uid;
      setTimeout(() => (uid ? enterApp() : leaveApp()), 0);
    });
  }

  function leaveApp() { leads = []; show("auth"); }

  async function enterApp() { show("app"); await loadLeads(); }

  async function login(e) {
    e.preventDefault();
    const btn = $("leadsLoginBtn"), err = $("leadsAuthError");
    err.textContent = "";
    btn.disabled = true;
    const { error } = await sb.auth.signInWithPassword({
      email: $("leadsEmail").value.trim(),
      password: $("leadsPassword").value
    });
    btn.disabled = false;
    if (error) { err.textContent = error.message; return; }
    $("leadsPassword").value = "";
  }

  /* ---------- data ---------- */
  async function loadLeads() {
    const all = [];
    for (let from = 0; ; from += FETCH_SIZE) {
      const { data, error } = await sb.from("leads").select("*")
        .order("created_at", { ascending: true })
        .order("row_num", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + FETCH_SIZE - 1);
      if (error) { toast("Could not load leads: " + error.message); break; }
      all.push(...data);
      if (data.length < FETCH_SIZE) break;
    }
    leads = all;
    refreshCampaignFilter();
    render();
  }

  async function updateLead(id, patch) {
    const lead = leads.find((l) => l.id === id);
    if (!lead) return false;
    const previous = { ...lead };
    Object.assign(lead, patch);
    const { error } = await sb.from("leads").update(patch).eq("id", id);
    if (error) {
      Object.assign(lead, previous);
      toast("Could not save: " + error.message);
      render();
      return false;
    }
    return true;
  }

  /* ---------- filtering & rendering ---------- */
  function filteredLeads() {
    const q = $("leadsSearch").value.trim().toLowerCase();
    const campaign = $("leadsCampaignFilter").value;
    const status = $("leadsStatusFilter").value;
    return leads.filter((l) =>
      (!campaign || campaignOf(l) === campaign) &&
      (!status || l.status === status) &&
      (!q || l.notes.toLowerCase().includes(q) || campaignOf(l).toLowerCase().includes(q) ||
        Object.values(l.data).some((v) => String(v ?? "").toLowerCase().includes(q))));
  }

  function columnsFor(rows) {
    const cols = [];
    const seen = new Set();
    for (const r of rows) {
      for (const k of Object.keys(r.data)) {
        if (!seen.has(k)) { seen.add(k); cols.push(k); }
      }
    }
    return cols;
  }

  function refreshCampaignFilter() {
    const sel = $("leadsCampaignFilter");
    const prev = sel.value;
    const names = [...new Set(leads.map(campaignOf))];
    sel.innerHTML = '<option value="">All campaigns</option>' +
      names.map((n) => `<option>${esc(n)}</option>`).join("");
    sel.value = names.includes(prev) ? prev : "";
  }

  function renderCounts() {
    const campaign = $("leadsCampaignFilter").value;
    const scope = campaign ? leads.filter((l) => campaignOf(l) === campaign) : leads;
    const count = (s) => scope.filter((l) => l.status === s).length;
    const cards = [
      ["Success", "Spoke with the prospect", "green", "✓"],
      ["Could not contact", "No answer or unreachable", "amber", "!"],
      ["Failed", "Not interested or wrong number", "red", "×"],
      ["Pending", "Not tried yet", "violet", "…"]
    ];
    $("leadsCounts").innerHTML = cards.map(([s, foot, color, icon]) =>
      `<article class="stat-card"><div class="stat-top"><span>${esc(s)}</span><span class="stat-icon ${color}">${icon}</span></div>` +
      `<div class="stat-value">${count(s)}</div><div class="stat-foot">${esc(foot)}</div></article>`).join("");
  }

  function statusSelect(lead, attr = "data-status-id") {
    return `<select class="status-select status-${slug(lead.status)}" ${attr}="${esc(lead.id)}" aria-label="Call status">` +
      LEAD_STATUSES.map((s) => `<option ${s === lead.status ? "selected" : ""}>${esc(s)}</option>`).join("") + "</select>";
  }

  function render() {
    renderCounts();
    const rows = filteredLeads();
    const cols = columnsFor(rows);
    const showCampaign = !$("leadsCampaignFilter").value;
    const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
    page = Math.min(page, pages - 1);
    const slice = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

    $("leadsHead").innerHTML = "<tr><th>Call status</th>" + (showCampaign ? "<th>Campaign</th>" : "") +
      cols.map((c) => `<th>${esc(c)}</th>`).join("") + "<th>Notes</th><th></th></tr>";

    $("leadsBody").innerHTML = slice.length
      ? slice.map((l) =>
        `<tr class="lead-row status-row-${slug(l.status)}"><td>${statusSelect(l)}</td>` +
        (showCampaign ? `<td class="lead-cell industry-name" title="${esc(campaignOf(l))}">${esc(campaignOf(l))}</td>` : "") +
        cols.map((c) => { const v = l.data[c] ?? ""; return `<td class="lead-cell" title="${esc(v)}">${esc(v)}</td>`; }).join("") +
        `<td><input class="lead-notes" data-notes-id="${esc(l.id)}" value="${esc(l.notes)}" placeholder="Add a note…" aria-label="Notes"></td>` +
        `<td><button class="icon-button" data-view-id="${esc(l.id)}" title="View all details" aria-label="View all details">↗</button></td></tr>`).join("")
      : `<tr><td colspan="${cols.length + 4}"><div class="empty-state">${leads.length ? "No prospects match your filters." : "No prospects yet. Upload a spreadsheet to get started."}</div></td></tr>`;

    $("leadsCount").textContent = `${rows.length} of ${leads.length} prospects`;
    $("leadsPageLabel").textContent = `Page ${page + 1} of ${pages}`;
    $("leadsPrev").disabled = page === 0;
    $("leadsNext").disabled = page >= pages - 1;
    $("leadsDeleteCampaign").hidden = !$("leadsCampaignFilter").value;
  }

  /* ---------- single prospect view ---------- */
  function leadTitle(l) {
    const keys = Object.keys(l.data);
    const pref = keys.find((k) => /company|business|organi[sz]ation|clinic|firm|name/i.test(k) && l.data[k]);
    return l.data[pref] || keys.map((k) => l.data[k]).find(Boolean) || "Prospect";
  }

  function openLead(id) {
    const l = leads.find((x) => x.id === id);
    if (!l) return;
    $("leadDialogTitle").textContent = leadTitle(l);
    $("leadDialogCampaign").textContent = campaignOf(l);
    $("leadFields").innerHTML = Object.entries(l.data)
      .map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v) || "—"}</dd>`).join("");
    $("leadDialogStatus").innerHTML = statusSelect(l, "data-dialog-status-id");
    $("leadDialogNotes").value = l.notes;
    $("leadDialogNotes").dataset.id = l.id;
    $("leadDialog").showModal();
  }

  /* ---------- import (CSV or Excel, one campaign per sheet) ---------- */
  async function handleFile(file) {
    if (!file) return;
    const ext = (file.name.split(".").pop() || "").toLowerCase();
    const base = file.name.replace(/\.[^.]+$/, "");
    let sheets;
    try {
      if (ext === "csv") {
        const records = parseCSV(await file.text());
        sheets = [{ name: base, headers: records[0] ? Object.keys(records[0]) : [], records }];
      } else if (ext === "xlsx" || ext === "xls") {
        if (!window.XLSX) { toast("Excel reader failed to load. Check your connection and reload."); return; }
        sheets = window.OutreachParse.workbookToSheets(window.XLSX, await file.arrayBuffer());
      } else {
        toast("Please choose a .csv or .xlsx file.");
        return;
      }
    } catch (err) {
      toast("Could not read this file: " + err.message);
      return;
    }
    if (!sheets.some((s) => s.records.length)) { toast("No data found in this file."); return; }
    pendingImport = { fileName: file.name, sheets };
    renderImportDialog();
    $("leadsImportDialog").showModal();
  }

  function renderImportDialog() {
    const { fileName, sheets } = pendingImport;
    $("leadsImportSummary").textContent =
      `${fileName}: each row becomes one prospect, and each selected sheet becomes a campaign.`;
    $("leadsSheetList").innerHTML = sheets.map((s, i) => {
      const empty = !s.records.length;
      const checked = !empty && !SKIP_SHEETS.test(s.name);
      const exists = leads.some((l) => campaignOf(l) === s.name);
      return `<label class="sheet-option${empty ? " is-empty" : ""}">` +
        `<input type="checkbox" data-sheet="${i}" ${checked ? "checked" : ""} ${empty ? "disabled" : ""}>` +
        `<span><b>${esc(s.name)}</b> <small>${s.records.length} prospects</small>` +
        `<small class="sheet-cols">${esc(s.headers.slice(0, 8).join(" · "))}${s.headers.length > 8 ? " …" : ""}</small>` +
        (exists ? '<small class="sheet-warn">A campaign with this name already exists. Importing adds new rows.</small>' : "") +
        "</span></label>";
    }).join("");
  }

  async function confirmImport() {
    if (!pendingImport) return;
    const { fileName, sheets } = pendingImport;
    const picked = [...$("leadsSheetList").querySelectorAll("input[data-sheet]:checked")]
      .map((el) => sheets[Number(el.dataset.sheet)]);
    if (!picked.length) { toast("Select at least one sheet."); return; }

    const btn = $("leadsConfirmImport");
    btn.disabled = true;
    let total = 0;
    let lastName = "";
    for (const sheet of picked) {
      const rows = toLeadRows(sheet.records, { campaign: sheet.name, sourceFile: fileName });
      for (let i = 0; i < rows.length; i += INSERT_SIZE) {
        toast(`Uploading ${sheet.name}: ${Math.min(i + INSERT_SIZE, rows.length)} of ${rows.length}…`);
        const { error } = await sb.from("leads").insert(rows.slice(i, i + INSERT_SIZE));
        if (error) {
          toast("Upload stopped: " + error.message);
          btn.disabled = false;
          await loadLeads();
          return;
        }
      }
      total += rows.length;
      lastName = sheet.name;
    }
    btn.disabled = false;
    pendingImport = null;
    $("leadsImportDialog").close();
    await loadLeads();
    $("leadsCampaignFilter").value = picked.length === 1 ? lastName : "";
    page = 0;
    render();
    toast(`Imported ${total} prospects from ${picked.length} sheet${picked.length > 1 ? "s" : ""}.`);
  }

  /* ---------- export / delete ---------- */
  function exportLeads() {
    const rows = filteredLeads();
    if (!rows.length) { toast("Nothing to export."); return; }
    const cols = columnsFor(rows);
    const exportCols = ["campaign", ...cols, "call_status", "notes"];
    const data = rows.map((l) => ({ campaign: campaignOf(l), ...l.data, call_status: l.status, notes: l.notes }));
    const name = $("leadsCampaignFilter").value;
    downloadCSV((name || "all-prospects").replace(/[^\w.-]+/g, "-") + "-tracked.csv", data, exportCols);
  }

  async function deleteCampaign() {
    const name = $("leadsCampaignFilter").value;
    if (!name) return;
    const ids = leads.filter((l) => campaignOf(l) === name).map((l) => l.id);
    if (!confirm(`Permanently delete all ${ids.length} prospects in "${name}" (including call statuses and notes)? This cannot be undone.`)) return;
    for (let i = 0; i < ids.length; i += DELETE_SIZE) {
      const { error } = await sb.from("leads").delete().in("id", ids.slice(i, i + DELETE_SIZE));
      if (error) { toast("Could not delete: " + error.message); await loadLeads(); return; }
    }
    $("leadsCampaignFilter").value = "";
    await loadLeads();
    toast("Campaign deleted.");
  }

  /* ---------- events ---------- */
  function applyStatusChange(select, status) {
    select.className = "status-select status-" + slug(status);
  }

  $("leadsLoginForm").addEventListener("submit", login);
  $("leadsSignOut").addEventListener("click", () => sb.auth.signOut());
  $("leadsUpload").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    await handleFile(file);
  });
  $("leadsExport").addEventListener("click", exportLeads);
  $("leadsDeleteCampaign").addEventListener("click", deleteCampaign);
  $("leadsSearch").addEventListener("input", () => { page = 0; render(); });
  $("leadsCampaignFilter").addEventListener("change", () => { page = 0; render(); });
  $("leadsStatusFilter").addEventListener("change", () => { page = 0; render(); });
  $("leadsPrev").addEventListener("click", () => { page--; render(); });
  $("leadsNext").addEventListener("click", () => { page++; render(); });

  $("leadsConfirmImport").addEventListener("click", confirmImport);
  const closeImport = () => { pendingImport = null; $("leadsImportDialog").close(); };
  $("leadsCancelImport").addEventListener("click", closeImport);
  $("leadsCloseImport").addEventListener("click", closeImport);

  $("leadsBody").addEventListener("change", async (e) => {
    const sel = e.target.closest("[data-status-id]");
    if (sel) {
      const ok = await updateLead(sel.dataset.statusId, { status: sel.value });
      if (!ok) return;
      applyStatusChange(sel, sel.value);
      sel.closest("tr").className = "lead-row status-row-" + slug(sel.value);
      renderCounts();
      return;
    }
    const note = e.target.closest("[data-notes-id]");
    if (note) await updateLead(note.dataset.notesId, { notes: note.value });
  });
  $("leadsBody").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-view-id]");
    if (btn) openLead(btn.dataset.viewId);
  });

  $("leadDialogStatus").addEventListener("change", async (e) => {
    const sel = e.target.closest("[data-dialog-status-id]");
    if (!sel) return;
    if (await updateLead(sel.dataset.dialogStatusId, { status: sel.value })) {
      applyStatusChange(sel, sel.value);
      render();
    }
  });
  $("leadDialogNotes").addEventListener("change", async (e) => {
    if (await updateLead(e.target.dataset.id, { notes: e.target.value })) render();
  });
  $("leadDialogClose").addEventListener("click", () => $("leadDialog").close());
  $("leadDialogDone").addEventListener("click", () => $("leadDialog").close());

  init();
})();
