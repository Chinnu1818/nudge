# Nudge: invoices that chase themselves

Claude writes the invoice. Nudge hosts the client page, tracks opens and sends reminders. No AI inside this app: no AI SDK, no API keys.

## Run locally
    npm install && npm start      # http://localhost:3000

## Deploy (Fly.io / Render / Railway)
Use the Dockerfile and mount a persistent disk at /data. Environment variables:
- BASE_URL       public URL, e.g. https://nudge.example.com (needed for correct links)
- RESEND_API_KEY optional email key. Without it, emails are logged as "simulated" in each invoice's activity
- MAIL_FROM, DEMO_TOKEN, ADMIN_KEY optional

## Connect to Claude
Settings > Connectors > Add custom connector > paste https://YOUR-URL/mcp/<workspace-token>
Demo workspace: /mcp/demo-nudge-token, dashboard at /app/demo-nudge-token

## Tools
create_invoice, list_invoices, get_invoice, update_invoice, send_invoice, send_reminder, mark_paid, cash_flow_summary
