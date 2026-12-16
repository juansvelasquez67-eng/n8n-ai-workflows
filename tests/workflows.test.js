// Structural checks on every exported workflow: importable shape, no broken links, no secrets.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const dir = path.join(__dirname, '..', 'workflows');
const all = fs.readdirSync(dir).filter(f => f.endsWith('.json')).map(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));

test('workflow ids are unique and every errorWorkflow points to a shipped error workflow', () => {
  const ids = new Map(all.map(w => [w.id, w]));
  assert.equal(ids.size, all.length);
  for (const w of all) {
    if (!w.settings.errorWorkflow) continue;
    const target = ids.get(w.settings.errorWorkflow);
    assert.ok(target, `${w.name}: errorWorkflow ${w.settings.errorWorkflow} not found`);
    assert.ok(target.nodes.some(n => n.type === 'n8n-nodes-base.errorTrigger'), `${target.name} has no Error Trigger`);
  }
});

test('a tag name always has the same id across workflows (bulk import needs it)', () => {
  const seen = {};
  for (const w of all) for (const t of w.tags) {
    assert.ok(t.id, `${w.name}: tag ${t.name} has no id`);
    assert.equal(seen[t.name] ??= t.id, t.id);
  }
});
for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json'))) {
  const raw = fs.readFileSync(path.join(dir, file), 'utf8');
  const wf = JSON.parse(raw);
  test(`${file}: every connection points to an existing node`, () => {
    const names = new Set(wf.nodes.map(n => n.name));
    for (const [from, kinds] of Object.entries(wf.connections)) {
      assert.ok(names.has(from), `unknown source ${from}`);
      for (const outputs of Object.values(kinds))
        for (const branch of outputs) for (const c of branch) assert.ok(names.has(c.node), `unknown target ${c.node}`);
    }
  });
  test(`${file}: has exactly one trigger and is inactive on import`, () => {
    const triggers = wf.nodes.filter(n => /trigger|webhook/i.test(n.type) && !/Tool$/.test(n.type));
    assert.equal(triggers.length, 1);
    assert.equal(wf.active, false);
  });
  test(`${file}: model nodes send no sampling options (rejected by current Claude models)`, () => {
    for (const n of wf.nodes.filter(n => /lmChat/.test(n.type))) {
      for (const k of ['temperature', 'topP', 'topK']) assert.ok(!(k in (n.parameters.options || {})), `${n.name} sets ${k}`);
    }
  });
  test(`${file}: webhooks are not open to the internet`, () => {
    for (const n of wf.nodes.filter(n => n.type === 'n8n-nodes-base.webhook'))
      assert.notEqual(n.parameters.authentication || 'none', 'none', `${n.name} has no authentication`);
  });
  test(`${file}: ships no credentials or keys`, () => {
    for (const n of wf.nodes) for (const c of Object.values(n.credentials || {})) assert.equal(c.id, '');
    assert.doesNotMatch(raw, /sk-ant-|sk-[A-Za-z0-9]{20}|AIza|xox[bp]-/);
  });
}
