// Code node: health metrics for every workflow, from the n8n public API.
// Inputs (wired in build_workflows.py):
//   - 'Get workflows'          GET /workflows   -> id to name map (executions only carry workflowId)
//   - 'Get recent executions'  GET /executions  -> newest first; only the last `windowMinutes` are used
//   - $input                   rows of the 'Alert log' sheet -> suppress repeated alerts for `cooldownHours`
// Flags workflows whose failure rate or p90 duration crosses a threshold.
const FINISHED = ['success', 'error', 'crashed', 'canceled'];
const FAILED = ['error', 'crashed'];

function supervise(executions, {
  now = new Date(), windowMinutes = 60, names = {}, maxFailureRate = 0.1, maxP90Seconds = 120,
} = {}) {
  const since = new Date(now).getTime() - windowMinutes * 60 * 1000;
  const by = {};
  for (const e of executions) {
    if (!FINISHED.includes(e.status)) continue; // still running or waiting
    if (new Date(e.startedAt).getTime() < since) continue;
    (by[e.workflowId] ||= []).push(e);
  }
  return Object.entries(by).map(([id, list]) => {
    const failed = list.filter(e => FAILED.includes(e.status)).length;
    const secs = list.filter(e => e.stoppedAt).map(e => (new Date(e.stoppedAt) - new Date(e.startedAt)) / 1000).sort((a, b) => a - b);
    const p90 = secs.length ? secs[Math.min(secs.length - 1, Math.floor(secs.length * 0.9))] : null;
    const failureRate = +(failed / list.length).toFixed(3);
    const kinds = [];
    const alerts = [];
    if (failureRate > maxFailureRate) { kinds.push('failure_rate'); alerts.push(`failure rate ${(failureRate * 100).toFixed(1)}%`); }
    if (p90 !== null && p90 > maxP90Seconds) { kinds.push('p90'); alerts.push(`p90 duration ${p90.toFixed(0)}s`); }
    return {
      workflow: names[id] || id, workflow_id: id, window_minutes: windowMinutes,
      runs: list.length, failed, failure_rate: failureRate, p90_seconds: p90,
      alert: alerts.join('; '), alert_kinds: kinds.join(','),
    };
  }).sort((a, b) => b.failure_rate - a.failure_rate);
}

// Decide which alerts to e-mail. An alert of the same kind for the same workflow that was
// already sent less than `cooldownHours` ago is logged but not re-sent.
// alertLog rows: { workflow_id, alert_kinds, alerted_at } (the 'Alert log' sheet).
function suppressRepeats(rows, alertLog, { now = new Date(), cooldownHours = 6 } = {}) {
  const cutoff = new Date(now).getTime() - cooldownHours * 3600 * 1000;
  const recent = new Set(alertLog
    .filter(a => a.workflow_id && new Date(a.alerted_at).getTime() >= cutoff)
    .flatMap(a => String(a.alert_kinds || '').split(',').map(k => `${a.workflow_id}|${k}`)));
  const checkedAt = new Date(now).toISOString();
  return rows.map(r => {
    const fresh = r.alert_kinds ? r.alert_kinds.split(',').filter(k => !recent.has(`${r.workflow_id}|${k}`)) : [];
    return { ...r, notify: fresh.length > 0, checked_at: checkedAt };
  });
}

if (typeof module !== 'undefined') module.exports = { supervise, suppressRepeats };
if (typeof $input !== 'undefined') {
  const now = new Date();
  const names = Object.fromEntries($('Get workflows').all().map(i => [i.json.id, i.json.name]));
  const executions = $('Get recent executions').all().map(i => i.json);
  const alertLog = $input.all().map(i => i.json);
  return suppressRepeats(supervise(executions, { now, names }), alertLog, { now }).map(r => ({ json: r }));
}
