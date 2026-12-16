// Code node: health metrics for every workflow, from n8n's executions list.
// Flags workflows whose failure rate or p90 duration crosses a threshold.
function supervise(executions, { maxFailureRate = 0.1, maxP90Seconds = 120 } = {}) {
  const by = {};
  for (const e of executions) {
    const k = e.workflowName || e.workflowId;
    (by[k] ||= []).push(e);
  }
  return Object.entries(by).map(([workflow, list]) => {
    const failed = list.filter(e => e.status === 'error' || e.status === 'crashed').length;
    const secs = list.filter(e => e.stoppedAt).map(e => (new Date(e.stoppedAt) - new Date(e.startedAt)) / 1000).sort((a, b) => a - b);
    const p90 = secs.length ? secs[Math.min(secs.length - 1, Math.floor(secs.length * 0.9))] : null;
    const failureRate = +(failed / list.length).toFixed(3);
    const alerts = [];
    if (failureRate > maxFailureRate) alerts.push(`failure rate ${(failureRate * 100).toFixed(1)}%`);
    if (p90 !== null && p90 > maxP90Seconds) alerts.push(`p90 duration ${p90.toFixed(0)}s`);
    return { workflow, runs: list.length, failed, failure_rate: failureRate, p90_seconds: p90, alert: alerts.join('; ') };
  }).sort((a, b) => b.failure_rate - a.failure_rate);
}

if (typeof module !== 'undefined') module.exports = { supervise };
if (typeof $input !== 'undefined') {
  return supervise($input.all().map(i => i.json)).map(r => ({ json: r }));
}
