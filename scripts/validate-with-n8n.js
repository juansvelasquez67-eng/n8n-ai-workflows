#!/usr/bin/env node
// Validate every workflow in workflows/ against the node definitions of a real n8n install:
//   - the node type exists and its typeVersion is supported,
//   - every parameter we set is a real, displayed parameter for that version (typos and
//     parameters that n8n would silently drop are caught),
//   - n8n reports no parameter issues (missing required fields, invalid options).
// Uses n8n's own NodeHelpers, so the rules are n8n's, not ours.
//
// Usage: N8N_MODULES=/path/to/node_modules node scripts/validate-with-n8n.js
//        (the folder that contains n8n-workflow, n8n-nodes-base and @n8n/n8n-nodes-langchain,
//         e.g. after `npm i n8n@<version>` somewhere outside this repo)
const fs = require('node:fs');
const path = require('node:path');

const MODULES = process.env.N8N_MODULES;
if (!MODULES) { console.error('Set N8N_MODULES to the node_modules folder of an n8n install.'); process.exit(2); }
const req = (p) => require(path.join(MODULES, p));
const { NodeHelpers } = req('n8n-workflow');
// n8n's loader adds these to every polling trigger (e.g. Gmail Trigger) at startup.
const { commonPollingParameters } = req('n8n-core/dist/nodes-loader/constants.js');

const PACKAGES = { 'n8n-nodes-base': 'n8n-nodes-base', '@n8n/n8n-nodes-langchain': '@n8n/n8n-nodes-langchain' };

// type name -> node instance (plain or versioned), loaded lazily per package
const cache = {};
function loadPackage(pkg) {
  if (cache[pkg]) return cache[pkg];
  const dir = path.join(MODULES, PACKAGES[pkg]);
  const files = require(path.join(dir, 'package.json')).n8n.nodes;
  const index = {};
  for (const f of files) {
    try {
      const mod = require(path.join(dir, f));
      for (const Cls of Object.values(mod)) {
        if (typeof Cls !== 'function') continue;
        const inst = new Cls();
        if (inst.description?.name) index[inst.description.name] = inst;
      }
    } catch { /* nodes with optional native deps are not needed here */ }
  }
  return (cache[pkg] = index);
}

function describe(type, version) {
  const dot = type.lastIndexOf('.');
  const pkg = type.slice(0, dot);
  let name = type.slice(dot + 1);
  const index = loadPackage(pkg);
  let asTool = false;
  if (!index[name] && name.endsWith('Tool') && index[name.slice(0, -4)]) { name = name.slice(0, -4); asTool = true; }
  const inst = index[name];
  if (!inst) return { error: `unknown node type ${type}` };
  if (inst.nodeVersions) {
    const v = inst.nodeVersions[version];
    if (!v) return { error: `${type} has no typeVersion ${version} (has ${Object.keys(inst.nodeVersions).join(', ')})` };
    return { desc: v.description, asTool };
  }
  const versions = [].concat(inst.description.version);
  if (!versions.includes(version)) return { error: `${type} has no typeVersion ${version} (has ${versions.join(', ')})` };
  return { desc: inst.description, asTool };
}

// Keys we set that n8n does not know or would not display for this configuration.
function unknownKeys(properties, given, resolved, prefix = '') {
  const out = [];
  for (const [k, v] of Object.entries(given || {})) {
    if (!(k in (resolved || {}))) { out.push(prefix + k); continue; }
    const prop = properties.find(p => p.name === k && NodeHelpers.displayParameter(given, p, null, null));
    if (prop?.type === 'collection' && v && typeof v === 'object') {
      const names = new Set(prop.options.map(o => o.name));
      for (const sub of Object.keys(v)) if (!names.has(sub)) out.push(`${prefix}${k}.${sub}`);
    }
  }
  return out;
}

let failures = 0;
const dir = path.join(__dirname, '..', 'workflows');
for (const file of fs.readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
  const wf = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
  const problems = [];
  for (const node of wf.nodes) {
    let { desc, error } = describe(node.type, node.typeVersion);
    if (error) { problems.push(`${node.name}: ${error}`); continue; }
    if (desc.polling) desc = { ...desc, properties: [...commonPollingParameters, ...desc.properties] };
    const resolved = NodeHelpers.getNodeParameters(desc.properties, node.parameters, true, false, node, desc);
    for (const k of unknownKeys(desc.properties, node.parameters, resolved))
      problems.push(`${node.name}: parameter '${k}' is not valid for ${node.type} v${node.typeVersion}`);
    const issues = NodeHelpers.getNodeParametersIssues(desc.properties, { ...node, parameters: resolved }, desc);
    if (issues?.parameters) for (const [k, msgs] of Object.entries(issues.parameters))
      problems.push(`${node.name}: ${k}: ${msgs.join('; ')}`);
  }
  if (problems.length) { failures += problems.length; console.log(`FAIL ${file}`); for (const p of problems) console.log(`  - ${p}`); }
  else console.log(`ok   ${file} (${wf.nodes.length} nodes)`);
}
process.exit(failures ? 1 : 0);
