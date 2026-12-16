# Adding a workflow

1. Put any non-trivial logic in `code/<name>.js`. Export a pure function for tests and keep the `$input` block at the bottom for n8n.
2. Add a test in `tests/code.test.js` with a small synthetic sample in `sample-data/`.
3. Add a builder function in `build_workflows.py` and register it in `BUILDERS`. Use the `SHEET_URL` and `CALENDAR` placeholders. Ids are derived from the slug, so do not hand-write them.
4. Add fixtures for its trigger and for every upstream node that needs an account to `FIXTURES` in `scripts/build_smoke.py`. Use the node's exact name.
5. `python3 build_workflows.py && npm test`. If you have an n8n install, also run `npm run validate:n8n` and `npm run smoke` (see the README). CI runs all of them.

Checklist before exporting from n8n by hand instead:
- Remove credential ids (keep the slot, empty the id).
- Set `active` to `false`.
- Replace real sheet URLs and emails with placeholders.
- Do not set `temperature`/`topP`/`topK` on Claude model nodes.
