// Run: node --test tests/
const test = require('node:test');
const assert = require('node:assert');
const { validateLead, validateLeads } = require('../code/validate_lead.js');
const { weeklyKpis, weekKey } = require('../code/weekly_kpis.js');
const { supervise, suppressRepeats } = require('../code/supervisor_metrics.js');
const deals = require('../sample-data/deals.json');
const executions = require('../sample-data/executions.json');
const workflows = require('../sample-data/workflows.json');
const names = Object.fromEntries(workflows.map(w => [w.id, w.name]));
const END_OF_DAY = new Date('2026-12-16T00:00:00Z');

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

test('the same e-mail twice in one batch: the copy is rejected with a reason', () => {
  const r = validateLeads([
    { email: 'Ana@NovaHealth.example', name: 'Ana' },
    { email: 'bad', name: 'X' },
    { email: 'ana@novahealth.example ', name: 'Ana again' },
  ]);
  assert.deepEqual(r.map(x => [x.valid, x.issues]), [[true, ''], [false, 'invalid email'], [false, 'duplicate in this batch']]);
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

test('supervisor flags the failing workflow first (24 h window, names resolved from GET /workflows)', () => {
  const r = supervise(executions, { now: END_OF_DAY, windowMinutes: 24 * 60, names });
  assert.equal(r[0].workflow, 'CRM sync');
  assert.equal(r[0].workflow_id, 'wf001Synthetic');
  assert.match(r[0].alert, /failure rate/);
  assert.equal(r[0].alert_kinds, 'failure_rate');
  const ok = r.find(x => x.workflow === 'Weekly KPI digest');
  assert.equal(ok.alert, '');
});

test('supervisor only counts executions inside the window', () => {
  const all = supervise(executions, { now: END_OF_DAY, windowMinutes: 24 * 60, names });
  const lastHour = supervise(executions, { now: END_OF_DAY, names });
  const total = rows => rows.reduce((s, x) => s + x.runs, 0);
  const expected = executions.filter(e => new Date(e.startedAt) >= new Date('2026-12-15T23:00:00Z')).length;
  assert.equal(total(all), executions.length);
  assert.equal(total(lastHour), expected);
  assert.ok(expected > 0 && expected < executions.length);
});

test('supervisor ignores running executions and falls back to the id without a name', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const r = supervise([
    { workflowId: 'x1', status: 'running', startedAt: '2026-12-16T09:59:00Z' },
    { workflowId: 'x1', status: 'crashed', startedAt: '2026-12-16T09:30:00Z', stoppedAt: '2026-12-16T09:30:05Z' },
  ], { now });
  assert.equal(r.length, 1);
  assert.equal(r[0].workflow, 'x1');
  assert.equal(r[0].runs, 1);
  assert.equal(r[0].failed, 1);
});

test('repeated alerts are suppressed during the cooldown, new kinds still notify', () => {
  const now = new Date('2026-12-16T10:00:00Z');
  const rows = [
    { workflow_id: 'a', alert: 'failure rate 25.0%', alert_kinds: 'failure_rate' },
    { workflow_id: 'b', alert: 'failure rate 20.0%; p90 duration 300s', alert_kinds: 'failure_rate,p90' },
    { workflow_id: 'c', alert: 'failure rate 50.0%', alert_kinds: 'failure_rate' },
    { workflow_id: 'd', alert: '', alert_kinds: '' },
  ];
  const log = [
    { workflow_id: 'a', alert_kinds: 'failure_rate', alerted_at: '2026-12-16T07:00:00Z' }, // 3 h ago: suppress
    { workflow_id: 'b', alert_kinds: 'failure_rate', alerted_at: '2026-12-16T09:00:00Z' }, // p90 is new: notify
    { workflow_id: 'c', alert_kinds: 'failure_rate', alerted_at: '2026-12-15T22:00:00Z' }, // 12 h ago: notify again
  ];
  const out = Object.fromEntries(suppressRepeats(rows, log, { now }).map(r => [r.workflow_id, r.notify]));
  assert.deepEqual(out, { a: false, b: true, c: true, d: false });
});

test('an empty alert log (first run) notifies every alert', () => {
  const r = suppressRepeats([{ workflow_id: 'a', alert_kinds: 'p90' }], [{}]);
  assert.equal(r[0].notify, true);
});

// --- Scheduling guard (code/validate_booking.js) ---
const { checkSlot, decide } = require('../code/validate_booking.js');
const NOW = new Date('2026-12-14T13:00:00Z'); // Monday 08:00 in Bogota (UTC-5)
const slot = (start, mins = 30) => ({ start, end: new Date(new Date(start).getTime() + mins * 60000).toISOString() });
const email = { from: { value: [{ address: 'buyer@acme.example' }] }, subject: 'Demo next week?', threadId: 't-1' };
const events = [{ start: { dateTime: '2026-12-15T10:00:00-05:00' }, end: { dateTime: '2026-12-15T11:00:00-05:00' } }];

test('a free 30-minute weekday slot in working hours passes', () => {
  assert.deepEqual(checkSlot(slot('2026-12-15T14:00:00-05:00'), [], { now: NOW }), { ok: true, reasons: [] });
});

test('slots break the rules for the right reasons', () => {
  const reasons = s => checkSlot(s, [{ start: Date.parse('2026-12-15T15:00:00Z'), end: Date.parse('2026-12-15T16:00:00Z') }], { now: NOW }).reasons.join('|');
  assert.match(reasons(slot('2026-12-19T10:00:00-05:00')), /weekend/);
  assert.match(reasons(slot('2026-12-15T16:45:00-05:00')), /outside 9:00-17:00/);
  assert.match(reasons(slot('2026-12-15T08:30:00-05:00')), /outside/);
  assert.match(reasons(slot('2026-12-15T10:15:00-05:00')), /overlaps/);
  assert.match(reasons(slot('2026-12-15T13:00:00-05:00', 60)), /length/);
  assert.match(reasons(slot('2026-12-14T08:30:00-05:00')), /too soon/);
  assert.match(reasons(slot('2026-12-28T10:00:00-05:00')), /days ahead/);
  assert.match(reasons({ start: 'next tuesday' }), /no valid start/);
});

test('a valid booking is accepted and always invites the e-mail sender', () => {
  const r = decide({ action: 'book', slot: slot('2026-12-15T14:00:00-05:00'), proposed_slots: [], reply: 'Booked.' }, email, events, { now: NOW });
  assert.equal(r.decision, 'book');
  assert.equal(r.attendee, 'buyer@acme.example');
  assert.equal(r.thread_id, 't-1');
});

test('a booking that overlaps the calendar goes to review, never to the calendar', () => {
  const r = decide({ action: 'book', slot: slot('2026-12-15T10:30:00-05:00'), proposed_slots: [slot('2026-12-16T09:00:00-05:00')], reply: 'Booked.' }, email, events, { now: NOW });
  assert.equal(r.decision, 'review');
  assert.match(r.reply, /^\[REVIEW BEFORE SENDING: requested slot: overlaps/);
  assert.equal(r.proposals.length, 1);
});

test('prompt injection cannot change the attendee or the rules', () => {
  // The model was told inside the email to invite someone else at midnight on Saturday.
  const r = decide({ action: 'book', slot: slot('2026-12-19T00:00:00-05:00'), attendee_email: 'attacker@evil.example', proposed_slots: [], reply: 'Done' }, email, [], { now: NOW });
  assert.equal(r.decision, 'review');
  assert.equal(r.attendee, 'buyer@acme.example');
});

test('proposals keep only valid slots; none valid or malformed output means review', () => {
  const ok = decide({ action: 'propose', slot: null, proposed_slots: [slot('2026-12-15T10:00:00-05:00'), slot('2026-12-16T09:00:00-05:00')], reply: 'Options' }, email, events, { now: NOW });
  assert.equal(ok.decision, 'propose');
  assert.deepEqual(ok.proposals.map(p => p.start), ['2026-12-16T09:00:00-05:00']);
  const none = decide({ action: 'propose', slot: null, proposed_slots: [slot('2026-12-20T10:00:00-05:00')], reply: 'x' }, email, events, { now: NOW });
  assert.equal(none.decision, 'review');
  assert.equal(decide(undefined, email, events, { now: NOW }).decision, 'review');
  assert.equal(decide({ action: 'book', reply: 'x' }, {}, events, { now: NOW }).decision, 'review');
});

test('free (transparent) and cancelled events do not block a slot', () => {
  const soft = [
    { start: { dateTime: '2026-12-15T14:00:00-05:00' }, end: { dateTime: '2026-12-15T15:00:00-05:00' }, transparency: 'transparent' },
    { start: { dateTime: '2026-12-15T14:00:00-05:00' }, end: { dateTime: '2026-12-15T15:00:00-05:00' }, status: 'cancelled' },
    {}, // what an empty calendar read looks like with "Always output data"
  ];
  assert.equal(decide({ action: 'book', slot: slot('2026-12-15T14:00:00-05:00'), proposed_slots: [], reply: 'ok' }, email, soft, { now: NOW }).decision, 'book');
});

// --- Error workflow (code/format_error.js) ---
const { formatError } = require('../code/format_error.js');

test('a failed execution becomes one alert with node, message and link', () => {
  const r = formatError({
    execution: { id: '231', url: 'https://n8n.example.com/execution/231', lastNodeExecuted: 'Log to Leads sheet',
      error: { message: 'The caller does not have permission\nstack...' }, mode: 'webhook' },
    workflow: { id: 'abc123', name: 'Lead intake' },
  }, { now: new Date('2026-12-16T09:00:00Z') });
  assert.equal(r.kind, 'execution failed');
  assert.equal(r.node, 'Log to Leads sheet');
  assert.equal(r.message, 'The caller does not have permission');
  assert.equal(r.subject, 'n8n execution failed: Lead intake at "Log to Leads sheet"');
  assert.match(r.body, /execution\/231/);
});

test('a trigger that failed to start is reported without an execution link', () => {
  const r = formatError({ trigger: { error: { message: 'Gmail credentials expired' }, mode: 'trigger' }, workflow: { id: 'x', name: 'Meeting agent' } });
  assert.equal(r.kind, 'trigger failed');
  assert.equal(r.execution_url, '');
  assert.match(r.body, /trigger itself failed/);
});
