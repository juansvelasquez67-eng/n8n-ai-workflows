// Code node: turn n8n's Error Trigger payload into one alert row + e-mail text.
// The Error Trigger fires once per failed production execution of any workflow whose
// Settings -> Error workflow points here. Two payload shapes exist: a failed execution
// ({ execution, workflow }) and a trigger that failed to start ({ trigger, workflow }).
function formatError(data, { now = new Date() } = {}) {
  const wf = data.workflow || {};
  const exec = data.execution || {};
  const err = exec.error || (data.trigger && data.trigger.error) || {};
  const node = exec.lastNodeExecuted || (err.node && err.node.name) || '';
  const message = String(err.message || 'unknown error').split('\n')[0].slice(0, 300);
  const kind = data.execution ? 'execution failed' : 'trigger failed';
  return {
    occurred_at: new Date(now).toISOString(),
    workflow: wf.name || wf.id || 'unknown workflow',
    workflow_id: wf.id || '',
    kind,
    node,
    message,
    execution_id: exec.id || '',
    execution_url: exec.url || '',
    retry_of: exec.retryOf || '',
    subject: `n8n ${kind}: ${wf.name || wf.id || 'unknown workflow'}${node ? ` at "${node}"` : ''}`,
    body: [
      `Workflow: ${wf.name || ''} (${wf.id || 'no id'})`,
      `What: ${kind}${node ? ` at node "${node}"` : ''}`,
      `Error: ${message}`,
      exec.url ? `Open the execution: ${exec.url}` : 'No execution was created (the trigger itself failed).',
      exec.retryOf ? `This was a retry of execution ${exec.retryOf}.` : '',
    ].filter(Boolean).join('\n'),
  };
}

if (typeof module !== 'undefined') module.exports = { formatError };
if (typeof $input !== 'undefined') {
  return $input.all().map(i => ({ json: formatError(i.json) }));
}
