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

// A batch can hold the same e-mail twice (n8n's Remove Duplicates node only remembers
// *previous* executions), so later copies inside one batch are rejected here, visibly.
function validateLeads(raws) {
  const seen = new Set();
  return raws.map(raw => {
    const lead = validateLead(raw);
    if (lead.valid && seen.has(lead.email)) return { ...lead, valid: false, issues: 'duplicate in this batch' };
    if (lead.valid) seen.add(lead.email);
    return lead;
  });
}

if (typeof module !== 'undefined') module.exports = { validateLead, validateLeads };
// n8n entry point
if (typeof $input !== 'undefined') {
  return validateLeads($input.all().map(item => item.json.body || item.json)).map(json => ({ json }));
}
