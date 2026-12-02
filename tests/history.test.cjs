const {test} = require('node:test');
const assert = require('node:assert/strict');
const history = require('../frog-history.js');
const report = (checks = [], url = 'https://example.com/page') => ({url, title: 'Page', auditedAt: '2026-12-02T12:00:00Z', checks});
const check = (title, status, evidence = title) => ({group: 'SEO', title, status, evidence});
function storage() {
  let state = {};
  return {get: async () => structuredClone(state), set: async value => { state = structuredClone(value); }};
}
test('history separates fixed, new, unresolved and unmeasured findings', () => {
  const before = report([check('Fixed', 'issue'), check('New', 'pass'), check('Unresolved', 'review'), check('Absent', 'issue'), check('Unknown', 'issue')]);
  const after = report([check('Fixed', 'pass'), check('New', 'review'), check('Unresolved', 'issue'), check('Unknown', 'info')]);
  const diff = history.compareAudits(before, after);
  assert.deepEqual(diff.fixed.map(c => c.title), ['Fixed']);
  assert.deepEqual(diff.new.map(c => c.title), ['New']);
  assert.deepEqual(diff.unresolved.map(c => c.title), ['Unresolved']);
  assert.deepEqual(diff.unmeasured.map(c => c.title).sort(), ['Absent', 'Unknown']);
  assert.equal(diff.changed.length, 1);
  assert.throws(() => history.compareAudits(before, report([], 'https://example.com/other')), /same page/);
});
test('snapshots are bounded and allowlisted; raw DOM and credentials are never saved', async () => {
  const store = storage();
  const input = {...report(Array.from({length: 200}, () => check('Title', 'issue', 'x'.repeat(3000)))), apiKey: 'secret', diagnostics: {secret: 'secret'}, context: {mainText: 'private'}};
  await history.saveAudit(store, input);
  const saved = (await history.read(store)).audits[0];
  assert.equal(saved.checks.length, 150); assert.equal(saved.checks[0].evidence.length, 1000);
  assert.doesNotMatch(JSON.stringify(saved), /secret|private/);
  assert.equal(history.pageKey('https://example.com/page?q=1#heading'), 'https://example.com/page?q=1');
  assert.throws(() => history.pageKey('https://user:password@example.com/'));
});
test('concurrent saves are serialized, globally bounded, deletable and clearable', async () => {
  const store = storage();
  await Promise.all(Array.from({length: 25}, (_, i) => history.saveAudit(store, report([check(String(i), 'issue')]))));
  const saved = await history.read(store); assert.equal(saved.audits.length, 20); assert.equal(saved.audits[0].checks[0].title, '24');
  await history.deleteAudit(store, saved.audits[0].id); assert.equal((await history.read(store)).audits.length, 19);
  await history.saveVisibility(store, [{question: 'Question', answer: 'Answer', apiKey: 'secret', accessToken: 'secret', citations: [{url: 'https://example.com/'}]}]);
  assert.doesNotMatch(JSON.stringify(await history.read(store)), /secret/);
  await history.clear(store); assert.equal((await history.read(store)).audits.length, 0); assert.equal((await history.read(store)).visibility.length, 0);
});
test('visibility keeps the newest 50 observations and repeated saves do not duplicate evidence', async () => {
  const store = storage();
  const rows = Array.from({length: 100}, (_, i) => ({question: String(i), answer: 'Evidence', observedAt: new Date(Date.UTC(2026, 0, i + 1)).toISOString(), source: 'API test', observedBy: 'User import', note: 'Unverified', brandDomain: 'example.com', competitors: ['rival.example'], citations: [{url: 'https://rival.example/source'}], mentions: [{domain: 'rival.example', cited: true, mentioned: false, citationCount: 1}]}));
  await history.saveVisibility(store, rows);
  const first = (await history.read(store)).visibility;
  assert.equal(first.length, 50); assert.equal(first[0].question, '99'); assert.equal(first[49].question, '50');
  await history.saveVisibility(store, rows.slice(50));
  const saved = (await history.read(store)).visibility;
  assert.equal(saved.length, 50); assert.deepEqual(saved[0].competitors, ['rival.example']);
  assert.equal(saved[0].observedBy, 'User import'); assert.equal(saved[0].note, 'Unverified');
  assert.equal(saved[0].mentions[0].citationCount, 1);
});
