/* Explicitly saved, bounded local snapshots. No credentials or raw page inventory. */
(function (root) {
  'use strict';
  const MAX_AUDITS = 20;
  const MAX_VISIBILITY = 50;
  const KEY = 'frogWorkspaceV1';
  const clip = (value, length) => String(value ?? '').slice(0, length);
  const actionable = check => ['issue', 'review'].includes(check.status);
  function pageKey(value) {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error('Use a public HTTP or HTTPS page URL.');
    url.hash = '';
    return url.href;
  }
  function snapshotReport(report) {
    return {
      version: 1, id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      url: pageKey(report.url), title: clip(report.title, 500), auditedAt: report.auditedAt || new Date().toISOString(),
      toolVersion: clip(report.tool?.version, 40),
      checks: (report.checks || []).slice(0, 150).map(check => ({
        group: clip(check.group, 120), title: clip(check.title, 200),
        status: ['issue', 'review', 'pass', 'info'].includes(check.status) ? check.status : 'info',
        evidence: clip(check.evidence, 1000), advice: clip(check.advice, 700)
      })),
      grades: (report.grades?.categories || []).map(({key, name, score, letter, coverage}) => ({key, name, score, letter, coverage}))
    };
  }
  function indexed(checks) {
    const seen = new Map();
    return new Map((checks || []).map(check => {
      const base = `${check.group}\u0000${check.title}`;
      const n = seen.get(base) || 0; seen.set(base, n + 1);
      return [`${base}\u0000${n}`, check];
    }));
  }
  function compareAudits(before, after) {
    if (pageKey(before.url) !== pageKey(after.url)) throw new Error('Compare snapshots of the same page.');
    const previous = indexed(before.checks), current = indexed(after.checks);
    const result = {fixed: [], new: [], unresolved: [], changed: [], unmeasured: [], unchanged: 0};
    for (const [key, check] of current) {
      const old = previous.get(key);
      if (actionable(check)) {
        if (!old || !actionable(old)) result.new.push(check);
        else { result.unresolved.push(check); if (old.status !== check.status || old.evidence !== check.evidence) result.changed.push({before: old, after: check}); }
      } else if (old && actionable(old)) {
        if (check.status === 'pass') result.fixed.push(check);
        else result.unmeasured.push(old);
      } else result.unchanged++;
    }
    for (const [key, old] of previous) if (!current.has(key) && actionable(old)) result.unmeasured.push(old);
    return result;
  }
  function emptyState() { return {version: 1, audits: [], visibility: []}; }
  async function read(storage) {
    if (!storage?.get) throw new Error('Local extension storage is unavailable.');
    const state = (await storage.get(KEY))[KEY];
    if (!state || state.version !== 1) return emptyState();
    return {version: 1, audits: Array.isArray(state.audits) ? state.audits.slice(0, MAX_AUDITS) : [], visibility: Array.isArray(state.visibility) ? state.visibility.slice(0, MAX_VISIBILITY) : []};
  }
  let pending = Promise.resolve();
  function mutate(storage, update) {
    const work = pending.catch(() => {}).then(async () => {
      const state = await read(storage); update(state);
      await storage.set({[KEY]: state}); return state;
    });
    pending = work; return work;
  }
  function saveAudit(storage, report) {
    const snapshot = snapshotReport(report);
    return mutate(storage, state => { state.audits.unshift(snapshot); state.audits.length = Math.min(state.audits.length, MAX_AUDITS); });
  }
  function deleteAudit(storage, id) { return mutate(storage, state => { state.audits = state.audits.filter(audit => audit.id !== id); }); }
  function saveVisibility(storage, observations) {
    if (!Array.isArray(observations)) return Promise.reject(new Error('Provide visibility observations to save.'));
    // An explicit allowlist prevents request credentials from reaching saved data.
    const rows = observations.slice(0, 100).map(row => ({
      id: clip(row.id || `${Date.now()}-${Math.random()}`, 120), question: clip(row.question, 2000),
      answer: clip(row.answer, 18000), source: clip(row.source, 80), provider: clip(row.provider, 100), model: clip(row.model, 150),
      observedBy: clip(row.observedBy, 120), status: clip(row.status, 100), searched: typeof row.searched === 'boolean' ? row.searched : null,
      note: clip(row.note, 2000), competitors: (row.competitors || []).slice(0, 10).map(domain => clip(domain, 250)),
      observedAt: clip(row.observedAt || row.timestamp || new Date().toISOString(), 60),
      brandDomain: clip(row.brandDomain, 250),
      citations: (row.citations || []).slice(0, 60).map(c => ({url: clip(c.url, 8192), title: clip(c.title, 400)})),
      mentions: (row.mentions || []).slice(0, 20).map(m => typeof m === 'string' ? clip(m, 300) : ({domain: clip(m.domain, 300), mentioned: !!m.mentioned, cited: !!m.cited, citationCount: Number.isInteger(m.citationCount) ? m.citationCount : 0}))
    }));
    return mutate(storage, state => {
      const seen = new Set();
      state.visibility = [...rows, ...state.visibility]
        .sort((a, b) => (Date.parse(b.observedAt) || 0) - (Date.parse(a.observedAt) || 0))
        .filter(row => {
          const key = JSON.stringify([row.observedAt, row.source, row.observedBy, row.provider, row.model, row.brandDomain, row.question, row.answer, row.competitors, row.citations]);
          if (seen.has(key)) return false;
          seen.add(key); return true;
        }).slice(0, MAX_VISIBILITY);
    });
  }
  function clear(storage) { return mutate(storage, state => { state.audits = []; state.visibility = []; }); }
  const api = {MAX_AUDITS, MAX_VISIBILITY, pageKey, snapshotReport, compareAudits, read, saveAudit, deleteAudit, saveVisibility, clear};
  root.FrogHistory = api;
  if (typeof module !== 'undefined') module.exports = api;
})(globalThis);
