// Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const { validateLead } = require('../code/validate_lead.js');
const { weeklyKpis, weekKey } = require('../code/weekly_kpis.js');
const { supervise } = require('../code/supervisor_metrics.js');
const deals = require('../sample-data/deals.json');
const executions = require('../sample-data/executions.json');

test('valid lead is normalized', () => {
  const r = validateLead({ email: ' Ana@NovaHealth.example ', name: ' Ana   Rivera ', company: 'Nova Health' });
  assert.equal(r.email, 'ana@novahealth.example');
  assert.equal(r.name, 'Ana Rivera');
  assert.equal(r.valid, true);
  assert.equal(r.free_email, false);
});

test('bad lead is rejected with reasons', () => {
  const r = validateLead({ email: 'not-an-email', name: '' });
  assert.equal(r.valid, false);
  assert.match(r.issues, /invalid email/);
  assert.match(r.issues, /missing name/);
});

test('weeks start on Monday', () => {
  assert.equal(weekKey('2026-12-16T10:00:00Z'), '2026-12-14');
  assert.equal(weekKey('2026-12-14T00:00:00Z'), '2026-12-14');
});

test('weekly KPIs report the last full week and its change', () => {
  const k = weeklyKpis(deals, new Date('2026-12-16T08:00:00Z'));
  assert.equal(k.week_start, '2026-12-07');
  assert.equal(k.current.new_leads, 6);
  assert.equal(k.current.won_deals, 2);
  assert.equal(k.current.won_usd, 18000);
  assert.equal(k.previous.new_leads, 4);
  assert.equal(k.change_pct.new_leads, 0.5);
});

test('supervisor flags the failing workflow first', () => {
  const r = supervise(executions);
  assert.equal(r[0].workflow, 'CRM sync');
  assert.match(r[0].alert, /failure rate/);
  const ok = r.find(x => x.workflow === 'Weekly KPI digest');
  assert.equal(ok.alert, '');
});
