// Code node: week-over-week KPIs from a deals sheet (one row per deal).
// Columns: created_at, stage (lead|meeting|proposal|won|lost), amount_usd, owner
function weekKey(d) {
  const t = new Date(d); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day);
  return t.toISOString().slice(0, 10);
}

function weeklyKpis(rows, today) {
  const thisWeek = weekKey(today);
  const prev = new Date(thisWeek); prev.setUTCDate(prev.getUTCDate() - 7);
  const lastWeek = prev.toISOString().slice(0, 10);
  const agg = (wk) => {
    const r = rows.filter(x => weekKey(x.created_at) === wk);
    const won = r.filter(x => x.stage === 'won');
    const meetings = r.filter(x => ['meeting', 'proposal', 'won', 'lost'].includes(x.stage));
    return {
      new_leads: r.length,
      meetings: meetings.length,
      won_deals: won.length,
      won_usd: won.reduce((s, x) => s + Number(x.amount_usd || 0), 0),
      lead_to_meeting: r.length ? +(meetings.length / r.length).toFixed(3) : 0,
    };
  };
  const cur = agg(lastWeek); // report on the last full week
  const before = (() => { const p = new Date(lastWeek); p.setUTCDate(p.getUTCDate() - 7); return agg(p.toISOString().slice(0, 10)); })();
  const delta = {};
  for (const k of Object.keys(cur)) delta[k] = before[k] ? +((cur[k] - before[k]) / before[k]).toFixed(3) : null;
  return { week_start: lastWeek, current: cur, previous: before, change_pct: delta };
}

if (typeof module !== 'undefined') module.exports = { weeklyKpis, weekKey };
if (typeof $input !== 'undefined') {
  return [{ json: weeklyKpis($input.all().map(i => i.json), new Date()) }];
}
