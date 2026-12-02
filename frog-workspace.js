/* Side-panel workflows. Untrusted audit/remote values are rendered as text. */
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const node = (tag, text, cls) => { const n = document.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };
  let binding, currentReport, serial = 0, controller, busy = false, scan, latestVisibility = [], accessToken = '', connectionRevision = 0, visibilityRevision = 0;
  const hosts = ['history', 'crawl', 'access', 'source', 'answers', 'schema', 'links', 'console', 'visibility'];
  function status(text) { $('workspace-status').textContent = text; }
  function storage() { return chrome.storage?.local; }
  function safeLink(value, label) {
    try {
      const url = new URL(value);
      if (!/^https?:$/.test(url.protocol) || url.username || url.password) return node('span', label || String(value));
      const a = node('a', label || url.href); a.href = url.href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a;
    } catch { return node('span', label || String(value)); }
  }
  function row(host, title, detail, open = false) {
    const box = node('details', undefined, 'workspace-result'); box.open = open;
    box.append(node('summary', title));
    if (detail) box.append(node('p', detail));
    host.append(box); return box;
  }
  function notes(host, items) { for (const note of items || []) host.append(node('p', note, 'muted')); }
  async function ensureCurrent(snapshot, token) {
    if (!binding || token !== serial || snapshot !== currentReport || binding.getReport() !== snapshot) throw new Error('Page changed. Reaudit before continuing.');
    const [tab] = await binding.activeTabQuery();
    if (token !== serial || snapshot !== currentReport || tab?.id !== binding.getTab() || tab?.url !== snapshot.url) throw new Error('Page changed. Reaudit before continuing.');
  }
  async function context(snapshot, token) {
    await ensureCurrent(snapshot, token);
    const [result] = await chrome.scripting.executeScript({target: {tabId: binding.getTab()}, func: FrogContentTools.collectPageContext});
    await ensureCurrent(snapshot, token);
    if (!result?.result || result.result.url !== snapshot.url) throw new Error('Could not read this page. Reaudit and retry.');
    return result.result;
  }
  function setBusy(value) {
    busy = value;
    if (value) visibilityRevision++;
    for (const id of ['crawl-stop', 'visibility-stop']) $(id).disabled = !value;
    for (const id of ['crawl-start', 'access-start', 'source-start', 'answers-start', 'schema-start', 'links-start', 'console-connect', 'console-inspect', 'visibility-run', 'visibility-import-button', 'visibility-load', 'workspace-clear']) $(id).disabled = value;
  }
  async function action(label, work) {
    if (busy) return;
    const snapshot = currentReport, token = serial;
    if (!snapshot) { status('Audit a page first.'); return; }
    const task = new AbortController(); controller = task; setBusy(true); status(label);
    try {
      await ensureCurrent(snapshot, token);
      await work({snapshot, token, signal: task.signal, active: () => token === serial && currentReport === snapshot && !task.signal.aborted});
      await ensureCurrent(snapshot, token);
      if (task.signal.aborted) status('Stopped. Partial results are labeled below.'); else status('Finished.');
    } catch (error) {
      if (token === serial) status(task.signal.aborted ? 'Stopped. Partial results are labeled below.' : String(error.message || error));
    } finally {
      if (controller === task) { controller = null; setBusy(false); }
    }
  }
  async function permissions(origins, identity = false) {
    // Called synchronously from the click handler so the browser sees a user gesture.
    if (!chrome.permissions?.request) throw new Error('Open this tool in the installed extension to allow the connection.');
    const granted = await chrome.permissions.request({origins, ...(identity ? {permissions: ['identity']} : {})});
    if (!granted) throw new Error('Connection access was not granted. Local audits still work.');
  }
  async function refreshHistory(preferred) {
    const token = serial, snapshot = currentReport;
    try {
      const data = await FrogHistory.read(storage()); if (token !== serial || snapshot !== currentReport) return;
      const select = $('history-baseline'), selected = preferred || select.value;
      select.replaceChildren();
      const audits = data.audits.filter(a => a.url === FrogHistory.pageKey(snapshot.url));
      for (const audit of audits) { const option = node('option', `${new Date(audit.auditedAt).toLocaleString()} · ${audit.title}`); option.value = audit.id; select.append(option); }
      if (!audits.length) { const option = node('option', 'No saved audits for this page'); option.value = ''; select.append(option); }
      if (audits.some(a => a.id === selected)) select.value = selected;
      $('history-count').textContent = `${audits.length} saved for this page · ${data.audits.length}/${FrogHistory.MAX_AUDITS} snapshots across all pages.`;
      $('history-compare').disabled = !audits.length; $('history-delete').disabled = !audits.length;
    } catch (error) { if (token === serial) $('history-count').textContent = error.message; }
  }
  function renderVisibility(observations) {
    const host = $('visibility-results'); host.replaceChildren();
    if (!observations.length) { host.append(node('p', 'No observations yet.')); return; }
    for (const observation of observations) {
      const box = row(host, observation.question, `${observation.source} · ${observation.provider} · ${observation.model || 'Unspecified model'} · ${observation.observedAt}`, true);
      if (observation.observedBy) box.append(node('p', `Recorded by: ${observation.observedBy}`, 'muted'));
      if (observation.status) box.append(node('p', `Status: ${observation.status}`));
      box.append(node('p', observation.answer));
      const citations = node('ul', undefined, 'citation-links');
      for (const citation of observation.citations || []) { const li = node('li'); li.append(safeLink(citation.url, citation.title || citation.url)); citations.append(li); }
      box.append(node('strong', `${observation.citations?.length || 0} observed citation(s)`), citations);
      for (const mention of observation.mentions || []) box.append(node('p', `${mention.domain}: domain mentioned ${mention.mentioned ? 'yes' : 'no'} · cited ${mention.cited ? 'yes' : 'no'}`));
      if (observation.note) box.append(node('p', observation.note, 'muted'));
    }
  }
  async function startScan({snapshot, token, signal, active}) {
    const result = await FrogSiteTools.scanSite(snapshot.url, {signal, siteFiles: snapshot.siteFiles, onProgress: progress => {
      if (active()) status(`Scanning · ${progress.checked ?? progress.attempted ?? 0} pages checked`);
    }});
    if (token !== serial || currentReport !== snapshot) return;
    await ensureCurrent(snapshot, token); scan = result;
    const host = $('crawl-results'); host.replaceChildren();
    host.append(node('p', `${result.state} · ${result.checked} pages checked · ${result.attempted} attempted`));
    for (const finding of result.findings || []) {
      const box = row(host, finding.title, typeof finding.evidence === 'string' ? finding.evidence : JSON.stringify(finding.evidence));
      for (const url of finding.urls || []) box.append(safeLink(url));
    }
    if (!result.findings?.length) host.append(node('p', 'No findings in the pages checked.'));
    for (const failure of result.failures || []) row(host, failure.url, failure.state || failure.error || String(failure.status));
    notes(host, result.notes);
    snapshot.optimization = {...snapshot.optimization, siteScan: result};
  }
  function bind(config) {
    binding = config;
    document.querySelector('.tabbar').style.setProperty('--frog-tab-count', document.querySelectorAll('.tabbar [role="tab"]').length);
    $('workspace-tool').addEventListener('change', () => {
      for (const area of document.querySelectorAll('[data-workspace]')) area.hidden = area.dataset.workspace !== $('workspace-tool').value;
      if (!busy) status('');
    });
    $('history-save').addEventListener('click', async () => {
      if (!currentReport) return;
      try { await FrogHistory.saveAudit(storage(), currentReport); await refreshHistory(); status('Audit saved locally.'); } catch (error) { status(error.message); }
    });
    $('history-compare').addEventListener('click', async () => {
      const snapshot = currentReport, token = serial;
      try {
        const data = await FrogHistory.read(storage()); await ensureCurrent(snapshot, token);
        const before = data.audits.find(a => a.id === $('history-baseline').value); if (!before) throw new Error('Choose a saved baseline.');
        const comparison = FrogHistory.compareAudits(before, FrogHistory.snapshotReport(snapshot));
        const host = $('history-results'); host.replaceChildren();
        host.append(node('p', `${comparison.fixed.length} fixed · ${comparison.new.length} new · ${comparison.unresolved.length} unresolved · ${comparison.unmeasured.length} no longer measured`));
        for (const [key, title] of [['fixed', 'Fixed'], ['new', 'New'], ['unresolved', 'Unresolved'], ['unmeasured', 'No longer measured']]) for (const check of comparison[key]) row(host, `${title} · ${check.title}`, check.evidence);
        host.append(node('p', 'A finding is fixed only when the current check passes. Missing or informational checks need review.', 'muted'));
      } catch (error) { if (token === serial) status(error.message); }
    });
    $('history-delete').addEventListener('click', async () => { try { await FrogHistory.deleteAudit(storage(), $('history-baseline').value); $('history-results').replaceChildren(); await refreshHistory(); status('Baseline deleted.'); } catch (error) { status(error.message); } });
    $('workspace-clear').addEventListener('click', async () => {
      if (busy) return;
      const token = serial, revision = ++visibilityRevision;
      try {
        await FrogHistory.clear(storage()); if (token !== serial || revision !== visibilityRevision) return;
        latestVisibility = []; $('history-results').replaceChildren(); renderVisibility([]); await refreshHistory();
        if (token === serial && revision === visibilityRevision) status('Saved audits and visibility observations cleared.');
      } catch (error) { if (token === serial && revision === visibilityRevision) status(error.message); }
    });
    $('crawl-start').addEventListener('click', () => action('Starting site scan…', startScan));
    $('crawl-stop').addEventListener('click', () => controller?.abort());
    $('visibility-stop').addEventListener('click', () => controller?.abort());
    $('access-start').addEventListener('click', () => action('Inspecting crawler policies…', async ({snapshot, token, signal, active}) => {
      const result = await FrogSiteTools.inspectAccess(snapshot.url, {signal}); if (!active()) return; await ensureCurrent(snapshot, token);
      const host = $('access-results'); host.replaceChildren();
      host.append(node('p', `${result.state} · HTTP ${result.httpStatus ?? 'unavailable'}`));
      for (const agent of result.agents || []) row(host, `${agent.agent} · ${agent.allowed === true ? 'Allowed by observed robots policy' : agent.allowed === false ? 'Disallowed by observed robots policy' : 'Unknown'}`, `${agent.purpose}\n${typeof agent.matchedRule === 'string' ? agent.matchedRule : JSON.stringify(agent.matchedRule || 'No matching rule')}\n${agent.state || ''}`, true);
      row(host, 'HTTP X-Robots-Tag', result.xRobotsTag || 'No header exposed by this request.'); notes(host, result.notes);
      snapshot.optimization = {...snapshot.optimization, crawlerAccess: result};
    }));
    $('source-start').addEventListener('click', () => action('Comparing HTML…', async ({snapshot, token, signal, active}) => {
      const page = await context(snapshot, token);
      const result = await FrogSiteTools.compareSource(snapshot.url, {...snapshot, mainText: page.mainText}, {signal}); if (!active()) return; await ensureCurrent(snapshot, token);
      const host = $('source-results'); host.replaceChildren(); host.append(node('p', result.state));
      for (const field of result.fields || []) { const box = row(host, `${field.field} · ${field.changed ? 'Changed' : 'Same'}`); box.append(node('strong', 'Original response'), node('pre', typeof field.source === 'string' ? field.source : JSON.stringify(field.source, null, 2)), node('strong', 'Rendered page'), node('pre', typeof field.rendered === 'string' ? field.rendered : JSON.stringify(field.rendered, null, 2))); }
      notes(host, result.notes); snapshot.optimization = {...snapshot.optimization, sourceComparison: result};
    }));
    $('answers-start').addEventListener('click', () => action('Checking answer coverage…', async ({snapshot, token, active}) => {
      const page = await context(snapshot, token), result = FrogContentTools.analyzeAnswers(page, $('answer-questions').value);
      if (!active()) return; const host = $('answers-results'); host.replaceChildren(); host.append(node('p', result.method));
      for (const answer of result.results) { const box = row(host, `${answer.state} · ${answer.question}`, undefined, true); for (const passage of answer.passages) box.append(node('blockquote', passage.text)); if (answer.missingTerms.length) box.append(node('p', `Terms to review: ${answer.missingTerms.join(', ')}`, 'muted')); }
      notes(host, result.limitations); snapshot.optimization = {...snapshot.optimization, answerCoverage: result};
    }));
    $('schema-start').addEventListener('click', () => action('Comparing structured data…', async ({snapshot, token, active}) => {
      const page = await context(snapshot, token), result = FrogContentTools.checkSchemaConsistency(snapshot, page);
      if (!active()) return; const host = $('schema-results'); host.replaceChildren();
      for (const finding of result.findings) { const box = row(host, `${finding.status} · ${finding.title}`, finding.evidence, true); box.append(node('p', finding.advice)); }
      if (!result.findings.length) host.append(node('p', 'No consistency findings in the fields checked.')); notes(host, result.limitations); snapshot.optimization = {...snapshot.optimization, schemaConsistency: result};
    }));
    $('links-start').addEventListener('click', () => action('Finding internal linking opportunities…', async options => {
      if (!scan) await startScan(options); if (!options.active() || !scan) return;
      const result = FrogSiteTools.suggestInternalLinks(scan, options.snapshot), host = $('links-results'); host.replaceChildren();
      for (const suggestion of result) { const box = row(host, suggestion.title || suggestion.url, typeof suggestion.evidence === 'string' ? suggestion.evidence : JSON.stringify(suggestion.evidence), true); box.append(safeLink(suggestion.url), node('p', `Suggested anchor: ${suggestion.anchor}`)); }
      if (!result.length) host.append(node('p', 'No suggestions from the scanned pages. Try a page with a more specific topic or review scan coverage.'));
      options.snapshot.optimization = {...options.snapshot.optimization, internalLinks: result};
    }));
    $('console-connect').addEventListener('click', () => {
      if (busy) return;
      const clientId = chrome.runtime?.getManifest?.().oauth2?.client_id;
      if (typeof clientId !== 'string' || !/^[A-Za-z0-9._-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
        status('Google sign-in needs this extension’s OAuth client ID configured in manifest.json. Follow Connection setup, or use a short-lived access token for this session.');
        return;
      }
      const revision = ++connectionRevision;
      const granted = permissions(['https://searchconsole.googleapis.com/*'], true);
      action('Connecting Google…', async ({active, signal}) => {
        await granted; if (!active() || signal.aborted || revision !== connectionRevision) return;
        const result = await FrogConnections.connectSearchConsole();
        if (active() && !signal.aborted && revision === connectionRevision) { accessToken = result.accessToken; $('console-results').replaceChildren(node('p', 'Google connected for this panel session. Choose Inspect indexed URL to read the current page’s indexed status.')); }
        else await FrogConnections.disconnectSearchConsole(result.accessToken);
      });
      granted.catch(error => status(error.message));
    });
    $('console-inspect').addEventListener('click', () => {
      if (busy) return;
      const granted = permissions(['https://searchconsole.googleapis.com/*']);
      action('Inspecting indexed URL…', async ({snapshot, token, signal, active}) => {
        await granted; if (!active() || signal.aborted) return;
        const tokenValue = $('console-token').value.trim() || accessToken; $('console-token').value = ''; accessToken = tokenValue;
        const result = await FrogConnections.inspectUrl({url: snapshot.url, siteUrl: $('console-property').value.trim(), accessToken, signal}); if (!active()) return; await ensureCurrent(snapshot, token);
        const host = $('console-results'); host.replaceChildren(); host.append(node('p', result.note));
        for (const [key, value] of Object.entries(result.indexStatus || {})) row(host, key, Array.isArray(value) ? value.join('\n') : String(value), true);
        if (result.inspectionResultLink) host.append(safeLink(result.inspectionResultLink, 'Open URL Inspection in Search Console'));
        snapshot.optimization = {...snapshot.optimization, searchConsole: result};
      }); granted.catch(error => status(error.message));
    });
    $('console-disconnect').addEventListener('click', async () => {
      connectionRevision++; controller?.abort();
      const previous = accessToken; accessToken = ''; $('console-token').value = ''; $('console-results').replaceChildren();
      try { await FrogConnections.disconnectSearchConsole(previous); status('Google disconnected from this panel.'); } catch { status('Session token cleared.'); }
    });
    $('visibility-run').addEventListener('click', () => {
      if (busy) return;
      const granted = permissions(['https://api.openai.com/*']);
      action('Running API visibility test…', async ({signal, active}) => {
        await granted; if (!active() || signal.aborted) return; latestVisibility = []; renderVisibility([]);
        const result = await FrogConnections.runVisibilityTest({questions: $('visibility-questions').value, brandDomain: $('visibility-domain').value, competitors: $('visibility-competitors').value, apiKey: $('visibility-key').value.trim(), model: $('visibility-model').value.trim(), signal,
          onProgress: progress => { if (active()) { latestVisibility.push(progress.observation); renderVisibility(latestVisibility); status(`${progress.completed}/${progress.total} API tests observed`); } }});
        if (active()) { latestVisibility = result.observations; renderVisibility(latestVisibility); }
      }); granted.catch(error => status(error.message));
    });
    $('visibility-forget').addEventListener('click', () => { $('visibility-key').value = ''; status('API key cleared.'); });
    $('visibility-import-button').addEventListener('click', () => {
      if (busy) return;
      try { const rows = FrogConnections.importVisibilityResults($('visibility-import').value).observations; visibilityRevision++; latestVisibility = rows; renderVisibility(latestVisibility); $('visibility-import').value = ''; status('Imported observations are unverified. Save them locally to keep them.'); } catch (error) { status(error.message); }
    });
    $('visibility-save').addEventListener('click', async () => { try { if (!latestVisibility.length) throw new Error('Run or import observations first.'); await FrogHistory.saveVisibility(storage(), latestVisibility); status('Observations saved locally.'); } catch (error) { status(error.message); } });
    $('visibility-load').addEventListener('click', async () => {
      if (busy) return;
      const token = serial, snapshot = currentReport, revision = ++visibilityRevision;
      try {
        const data = await FrogHistory.read(storage());
        if (token !== serial || snapshot !== currentReport || revision !== visibilityRevision || busy) return;
        latestVisibility = data.visibility; renderVisibility(latestVisibility);
        const domain = FrogConnections.normalizeCompetitors([$('visibility-domain').value])[0] || '';
        $('visibility-questions').value = [...new Set(data.visibility.filter(o => o.brandDomain === domain).map(o => o.question))].slice(0, 5).join('\n'); status('Saved observations loaded. Up to five questions for this domain are ready to rerun.');
      } catch (error) { if (token === serial && revision === visibilityRevision) status(error.message); }
    });
    $('visibility-export').addEventListener('click', async () => {
      try {
        const data = await FrogHistory.read(storage()); const blob = new Blob([JSON.stringify({version: 1, kind: 'frog-visibility', observations: data.visibility}, null, 2)], {type: 'application/json'});
        const url = URL.createObjectURL(blob), a = node('a'); a.href = url; a.download = 'frog-visibility.json'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (error) { status(error.message); }
    });
    $('visibility-model').value = FrogConnections.DEFAULT_MODEL;
    window.addEventListener('pagehide', () => { invalidate(); accessToken = ''; $('console-token').value = ''; $('visibility-key').value = ''; });
    if (binding.getReport()) onReport(binding.getReport());
  }
  function invalidate() {
    serial++; controller?.abort(); controller = null; currentReport = null; scan = null; setBusy(false);
  }
  function onReport(snapshot) {
    if (currentReport === snapshot) return;
    currentReport = snapshot; scan = null; latestVisibility = []; status('');
    for (const host of hosts) $(`${host}-results`).replaceChildren();
    $('workspace-page').textContent = snapshot.url;
    $('visibility-domain').value = new URL(snapshot.url).hostname;
    $('console-property').value = new URL(snapshot.url).origin + '/';
    refreshHistory();
  }
  function highlightControl(finding) {
    const wrap = node('div', undefined, 'workspace-highlight'), button = node('button', 'Show on page'), clear = node('button', 'Clear highlight'), message = node('span');
    button.type = clear.type = 'button'; message.setAttribute('role', 'status'); wrap.append(button, clear, message);
    async function highlight(value) {
      const snapshot = currentReport, token = serial;
      try { await ensureCurrent(snapshot, token); const [result] = await chrome.scripting.executeScript({target: {tabId: binding.getTab()}, func: FrogContentTools.highlightFinding, args: [value]}); await ensureCurrent(snapshot, token); message.textContent = result?.result?.message || 'No page elements could be highlighted.'; } catch (error) { message.textContent = error.message; }
    }
    button.addEventListener('click', () => highlight(finding)); clear.addEventListener('click', () => highlight(null)); return wrap;
  }
  root.FrogWorkspace = {bind, onReport, invalidate, highlightControl};
})(globalThis);
