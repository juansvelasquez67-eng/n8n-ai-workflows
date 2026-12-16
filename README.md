# n8n-ai-workflows

**Four importable n8n workflows that put AI to work on everyday GTM and ops tasks, with the business logic unit-tested outside n8n.**

| # | Workflow | What it automates | Nodes |
|---|---|---|---|
| 01 | [Lead intake → AI follow-up draft](workflows/01-lead-intake-ai-followup.json) | Validates web-form leads, logs them to Sheets, and drafts a first reply in Gmail for a human to approve | Webhook, Code, IF, Google Sheets, Claude, Gmail |
| 02 | [Meeting scheduling agent](workflows/02-meeting-scheduling-agent.json) | Reads meeting requests, checks the calendar, books a free slot or proposes three, replies in the thread | Gmail Trigger, AI Agent, Calendar tools, memory |
| 03 | [Weekly KPI digest](workflows/03-weekly-kpi-digest.json) | Every Monday computes week-over-week pipeline KPIs in code and has the LLM narrate only those numbers | Schedule, Sheets, Code, Claude, Gmail |
| 04 | [Automation supervisor](workflows/04-automation-supervisor.json) | Hourly health check of every workflow: failure rate and p90 duration, logged to Sheets, alerts on thresholds | Schedule, n8n API, Code, Sheets, IF, Gmail |

> Rebuilt from scratch for this portfolio. They follow the patterns I used when building outreach, scheduling and monitoring automations in past roles, but contain no client data, prompts or credentials. Sample data is synthetic.

## Design rules used in every workflow

1. **Numbers come from code, words come from the model.** KPIs are calculated in a Code node; the LLM is told to use only that JSON.
2. **Human in the loop where it matters.** Outbound emails to leads are created as Gmail *drafts*, not sent.
3. **Fail visibly.** Invalid inputs go to a `Rejected` tab with the reason. The supervisor turns silent failures into alerts.
4. **Testable logic.** The JavaScript in [`code/`](code) is unit-tested with Node and embedded into the Code nodes by `build_workflows.py`, so what you import is what was tested.

## Sample run (supervisor on synthetic executions)

| workflow | runs | failed | failure rate | p90 (s) | alert |
|---|---:|---:|---:|---:|---|
| CRM sync | 40 | 10 | 25.0% | 29 | failure rate 25.0% |
| Meeting scheduling agent | 60 | 2 | 3.3% | 209 | p90 duration 209s |
| Lead intake | 120 | 1 | 0.8% | 5 | |
| Weekly KPI digest | 4 | 0 | 0% | 50 | |

## Use it

1. In n8n: **Workflows → Import from file** and pick a JSON from `workflows/`.
2. Connect your own credentials (Gmail, Google Sheets, Google Calendar, Anthropic, n8n API). The files ship with empty credential slots.
3. Replace `YOUR_SHEET_URL` and `you@example.com`.
4. Activate.

Develop:

```bash
npm test                 # 17 tests: Code-node logic + structural checks (links, one trigger, no secrets)
python3 build_workflows.py   # rebuild workflows/ after editing code/
```

See [docs/how-to-extend.md](docs/how-to-extend.md) for adding a workflow.

## Credits

- Node layout and export format follow the conventions of the community collection [Zie619/n8n-workflows](https://github.com/Zie619/n8n-workflows) (MIT). No workflow was copied from it.
- Built for [n8n](https://n8n.io) with the LangChain nodes (AI Agent, Basic LLM Chain, Anthropic chat model).

## About

Built by Juan Sebastián Velásquez, data analyst focused on AI automation and RevOps. MIT license.
