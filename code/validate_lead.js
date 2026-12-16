// Code node: normalize and validate an inbound lead from a web form.
// Runs inside n8n ("Run Once for All Items") and is unit-tested with Node in tests/.
const FREE = ['gmail.com', 'yahoo.com', 'outlook.com', 'hotmail.com'];

function validateLead(raw) {
  const email = String(raw.email || '').trim().toLowerCase();
  const name = String(raw.name || '').trim().replace(/\s+/g, ' ');
  const company = String(raw.company || '').trim();
  const issues = [];
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) issues.push('invalid email');
  if (!name) issues.push('missing name');
  const domain = email.split('@')[1] || '';
  return {
    email, name, company,
    message: String(raw.message || '').slice(0, 1000),
    source: raw.source || 'web_form',
    free_email: FREE.includes(domain),
    received_at: raw.received_at || new Date().toISOString(),
    valid: issues.length === 0,
    issues: issues.join('; '),
  };
}

if (typeof module !== 'undefined') module.exports = { validateLead };
// n8n entry point
if (typeof $input !== 'undefined') {
  return $input.all().map(item => ({ json: validateLead(item.json.body || item.json) }));
}
