# Adding a workflow

1. Put any non-trivial logic in `code/<name>.js`. Export a pure function for tests and keep the `$input` block at the bottom for n8n.
2. Add a test in `tests/code.test.js` with a small synthetic sample in `sample-data/`.
3. Add a builder function in `build_workflows.py` and include it in the list at the bottom.
4. `python3 build_workflows.py && npm test`.

Checklist before exporting from n8n by hand instead:
- Remove credential ids (keep the slot, empty the id).
- Set `active` to `false`.
- Replace real sheet URLs and emails with placeholders.
