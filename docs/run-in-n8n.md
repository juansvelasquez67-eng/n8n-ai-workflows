# Run the workflows in your own n8n (live credentials)

CI already proves that the five workflows import into n8n 2.50.14 and that every node without an
account runs (see [smoke-run.md](smoke-run.md)). This guide covers what CI cannot do: a live run with
real Google and Anthropic accounts, plus the screenshots of it. It takes about 30 minutes. Use test
accounts and the synthetic data in `sample-data/`.

## 1. Start n8n with Docker

```bash
docker volume create n8n_data
docker run -d --name n8n -p 5678:5678 \
  -e GENERIC_TIMEZONE=America/Bogota \
  -v n8n_data:/home/node/.n8n \
  -v "$PWD/workflows:/workflows:ro" \
  docker.n8n.io/n8nio/n8n:2.50.14
docker exec n8n n8n import:workflow --separate --input=/workflows
```

Open http://localhost:5678, create the owner account, and you will see the five workflows. The CLI
import keeps the workflow ids, so 01–04 already point at 05 as their error workflow.

## 2. Credentials (Overview → Credentials → Create)

| Credential | Used by | Notes |
|---|---|---|
| Google Sheets OAuth2 | 01, 03, 04, 05 | One Google test account is enough |
| Gmail OAuth2 | 01, 02, 03, 04, 05 | Same account |
| Google Calendar OAuth2 | 02 | Same account |
| Anthropic | 01, 02, 03 | API key. The model is `claude-haiku-5-5` and no temperature is set |
| n8n API | 04 | Settings → n8n API → create key. Base URL `http://localhost:5678/api/v1` |
| Header Auth | 01 | Name `X-Webhook-Secret`, value: any long random string |

Open each workflow, click each node with a red warning and pick the credential.

## 3. Placeholders and the sheet

1. Create a Google Sheet with tabs `Leads`, `Rejected`, `Deals`, `Automation KPIs`, `Alert log` and `Errors`.
   Paste `sample-data/deals.json` rows into `Deals` with the header `created_at, stage, amount_usd, owner`.
   Give `Alert log` the header `workflow_id, workflow, alert_kinds, alert, alerted_at`.
2. Replace `https://docs.google.com/spreadsheets/d/YOUR_SHEET_ID/edit` with your sheet URL. It appears in every Sheets node.
3. Replace `you@example.com` with your test address. This includes the Calendar id in 02.

## 4. Run each workflow and keep the evidence

| # | How to trigger | What you should see |
|---|---|---|
| 01 | Click **Execute workflow** then send:<br>`curl -X POST http://localhost:5678/webhook-test/lead-intake -H 'X-Webhook-Secret: <secret>' -H 'content-type: application/json' -d '{"email":"ana@novahealth.example","name":"Ana Rivera","company":"Nova Health","message":"Demo?"}'`<br>Send it twice, and once without the header | Row in `Leads` and a Gmail draft. The second call stops at *Skip known e-mails*. The call without the header gets `403` |
| 02 | Send your test inbox an email with the subject "Demo on Thursday?" and the body "Can we meet Thursday at 10am?". Then **Execute workflow** | A calendar event at 10:00 with the sender invited and a draft reply in the thread. Then try an email that asks for Saturday at midnight: you get a draft marked `[REVIEW BEFORE SENDING]` and no event |
| 03 | **Execute workflow** | The digest e-mail. Its numbers must match the output of *Compute weekly KPIs* |
| 04 | **Execute workflow** after running 01–03 a few times | Rows in `Automation KPIs`. If an alert fires, run 04 again: no second e-mail, because of the 6 h cooldown |
| 05 | Break a credential in 03 (for example, remove it), **activate** 03, and wait for the Monday schedule or temporarily change it to every minute | One row in `Errors` and one e-mail with the node name and the execution link. Error workflows only fire for production (non-manual) executions |

For each one, open **Executions**, click the run and take a screenshot. Save them as
`docs/img/live-execution-0N-<name>.png` and add them to the README's *What is verified* table,
together with the date and the n8n version. Remove e-mail addresses from the screenshots first.

## 5. Clean up

```bash
docker rm -f n8n && docker volume rm n8n_data
```
Revoke the Anthropic key and the n8n API key you created for the test.
