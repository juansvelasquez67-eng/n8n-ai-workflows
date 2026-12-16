// Code node: deterministic guard between the scheduling agent and the calendar.
// The agent only *proposes*; this code decides. It never trusts the model for:
//   - who is invited (always the sender of the email, read from the Gmail trigger),
//   - whether a slot is allowed (working hours, weekday, length, horizon),
//   - whether a slot is free (checked against the real calendar events, not the agent's memory).
// Anything that fails a rule is not booked: the reply is saved as a Gmail draft marked for review.
const RULES = { timeZone: 'America/Bogota', startHour: 9, endHour: 17, minutes: 30, horizonDays: 7, minLeadMinutes: 60 };

function localParts(date, timeZone) {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone, hourCycle: 'h23', weekday: 'short', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  });
  const p = Object.fromEntries(f.formatToParts(date).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, weekday: p.weekday, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

// Google Calendar events -> [{start, end}] in ms. All-day events block their dates; "free" (transparent) events do not.
function busyIntervals(events) {
  return events
    .filter(e => e && e.start && e.transparency !== 'transparent' && e.status !== 'cancelled')
    .map(e => ({ start: new Date(e.start.dateTime || e.start.date).getTime(), end: new Date(e.end.dateTime || e.end.date).getTime() }))
    .filter(b => !Number.isNaN(b.start) && !Number.isNaN(b.end));
}

function checkSlot(slot, busy, { now = new Date(), rules = RULES } = {}) {
  const reasons = [];
  const start = new Date(slot && slot.start);
  const end = new Date(slot && slot.end);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return { ok: false, reasons: ['slot has no valid start/end'] };
  const nowMs = new Date(now).getTime();
  if ((end - start) / 60000 !== rules.minutes) reasons.push(`length is not ${rules.minutes} minutes`);
  if (start.getTime() < nowMs + rules.minLeadMinutes * 60000) reasons.push('starts too soon or in the past');
  if (start.getTime() > nowMs + rules.horizonDays * 86400000) reasons.push(`more than ${rules.horizonDays} days ahead`);
  const s = localParts(start, rules.timeZone);
  const e = localParts(end, rules.timeZone);
  if (['Sat', 'Sun'].includes(s.weekday)) reasons.push('weekend');
  if (s.day !== e.day || s.minutes < rules.startHour * 60 || e.minutes > rules.endHour * 60)
    reasons.push(`outside ${rules.startHour}:00-${rules.endHour}:00 ${rules.timeZone}`);
  if (busy.some(b => start.getTime() < b.end && b.start < end.getTime())) reasons.push('overlaps an existing event');
  return { ok: reasons.length === 0, reasons };
}

// proposal: the agent's structured output { action: 'book'|'propose', slot, proposed_slots, reply }
// email:    the Gmail trigger item (simple: false) -> sender, subject, thread
function decide(proposal, email, events, { now = new Date(), rules = RULES } = {}) {
  const busy = busyIntervals(events);
  const sender = email && email.from && email.from.value && email.from.value[0] && email.from.value[0].address;
  const base = {
    attendee: sender || '', subject: (email && email.subject) || '', thread_id: (email && email.threadId) || '',
    slot: null, proposals: [], reasons: [],
  };
  const review = (reasons) => ({
    ...base, decision: 'review', reasons,
    reply: `[REVIEW BEFORE SENDING: ${reasons.join('; ')}]\n\n${(proposal && proposal.reply) || ''}`.trim(),
  });
  if (!sender) return review(['no sender address on the email']);
  if (!proposal || typeof proposal.reply !== 'string' || !['book', 'propose'].includes(proposal.action))
    return review(['agent output is missing or malformed']);

  const proposals = (Array.isArray(proposal.proposed_slots) ? proposal.proposed_slots : [])
    .filter(p => checkSlot(p, busy, { now, rules }).ok);

  if (proposal.action === 'book') {
    const check = checkSlot(proposal.slot, busy, { now, rules });
    if (!check.ok) return { ...review(check.reasons.map(r => `requested slot: ${r}`)), proposals };
    return { ...base, decision: 'book', slot: { start: proposal.slot.start, end: proposal.slot.end }, proposals, reply: proposal.reply };
  }
  if (proposals.length === 0) return review(['none of the proposed slots passed the rules']);
  return { ...base, decision: 'propose', proposals, reply: proposal.reply };
}

if (typeof module !== 'undefined') module.exports = { checkSlot, decide, busyIntervals, RULES };
if (typeof $input !== 'undefined') {
  const emails = $('New email with meeting request').all();
  const events = $input.all().map(i => i.json);
  return $('Scheduling agent').all().map((item, i) => ({
    json: decide(item.json.output, emails[i] && emails[i].json, events, { now: new Date() }),
  }));
}
