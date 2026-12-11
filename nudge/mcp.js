import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import * as L from "./lib.js";

const item = z.object({
  description: z.string().describe("What the line is for"),
  quantity: z.number().positive(),
  unit_price: z.number().min(0).describe("Price per unit in the invoice currency, not cents"),
});

const view = (a, inv) => ({
  id: inv.id, number: inv.number, status: L.effectiveStatus(inv), client: inv.client_name,
  client_email: inv.client_email, currency: inv.currency, total: L.total(inv), due_date: inv.due_date,
  items: JSON.parse(inv.items), views: inv.views, last_viewed_at: inv.last_viewed_at,
  reminders_sent: inv.reminder_count, paid_at: inv.paid_at,
  client_link: L.publicUrl(inv), edit_link: `${L.BASE_URL()}/app/${a.token}/invoice/${inv.id}`,
});
const ok = (o) => ({ content: [{ type: "text", text: JSON.stringify(o, null, 2) }] });
const err = (m) => ({ isError: true, content: [{ type: "text", text: m }] });

export function buildServer(account) {
  const s = new McpServer({ name: "nudge", version: "1.0.0" });
  const find = (ref) => L.getInvoice(account.id, ref);

  s.registerTool("create_invoice", {
    description: "Create an invoice as a DRAFT in the user's Nudge workspace. Use this after reading a PDF, photo, email or chat message that describes work done. Extract client, line items and due date yourself. Then tell the user to review it with the edit_link, and call send_invoice when they approve.",
    inputSchema: {
      client_name: z.string(), client_email: z.string().optional(),
      items: z.array(item).min(1), currency: z.string().length(3).optional().describe("ISO code, default USD"),
      due_date: z.string().optional().describe("YYYY-MM-DD"), issue_date: z.string().optional().describe("YYYY-MM-DD"),
      notes: z.string().optional(), payment_instructions: z.string().optional(),
    },
  }, async (d) => ok(view(account, L.createInvoice(account, d))));

  s.registerTool("list_invoices", {
    description: "List invoices with status (draft, sent, overdue, paid, void), totals and how many times the client viewed each.",
    inputSchema: { status: z.enum(["draft", "sent", "overdue", "paid", "void"]).optional() },
  }, async ({ status }) => {
    let rows = L.listInvoices(account.id).map((i) => view(account, i));
    if (status) rows = rows.filter((r) => r.status === status);
    return ok({ count: rows.length, outstanding_by_currency: outstanding(rows), invoices: rows });
  });

  s.registerTool("get_invoice", {
    description: "Get one invoice by id or number (e.g. INV-0003), including its activity timeline (views, reminders, payments).",
    inputSchema: { invoice: z.string() },
  }, async ({ invoice }) => {
    const inv = find(invoice); if (!inv) return err("Invoice not found");
    return ok({ ...view(account, inv), activity: L.eventsFor(inv.id).map((e) => `${e.at} ${e.kind}: ${e.detail}`) });
  });

  s.registerTool("update_invoice", {
    description: "Edit an invoice that is not paid or void. Only pass fields that change. 'items' replaces all line items.",
    inputSchema: {
      invoice: z.string(), client_name: z.string().optional(), client_email: z.string().optional(),
      items: z.array(item).optional(), currency: z.string().length(3).optional(),
      due_date: z.string().optional(), notes: z.string().optional(), payment_instructions: z.string().optional(),
    },
  }, async ({ invoice, ...d }) => {
    const inv = find(invoice); if (!inv) return err("Invoice not found");
    if (inv.status === "paid" || inv.status === "void") return err("Paid or void invoices cannot be edited");
    return ok(view(account, L.updateInvoice(inv, d)));
  });

  s.registerTool("send_invoice", {
    description: "Email the invoice to the client and mark it as sent. From then on Nudge sends reminders automatically before and after the due date until it is paid. Only call after the user approved the draft.",
    inputSchema: { invoice: z.string() },
  }, async ({ invoice }) => {
    const inv = find(invoice); if (!inv) return err("Invoice not found");
    if (inv.status === "paid" || inv.status === "void") return err(`Cannot send a ${inv.status} invoice`);
    if (!inv.due_date) return err("Set a due_date first with update_invoice");
    return ok(view(account, await L.sendInvoice(account, inv)));
  });

  s.registerTool("send_reminder", {
    description: "Send a payment reminder to the client right now.",
    inputSchema: { invoice: z.string() },
  }, async ({ invoice }) => {
    const inv = find(invoice); if (!inv) return err("Invoice not found");
    if (inv.status !== "sent") return err("Only sent, unpaid invoices can be chased");
    await L.sendReminder(account, inv, true);
    return ok(view(account, find(invoice)));
  });

  s.registerTool("mark_paid", {
    description: "Mark an invoice as paid (stops reminders).",
    inputSchema: { invoice: z.string() },
  }, async ({ invoice }) => {
    const inv = find(invoice); if (!inv) return err("Invoice not found");
    if (inv.status === "void") return err("Void invoices cannot be marked as paid");
    if (inv.status === "paid") return ok(view(account, inv));
    L.markPaid(inv); return ok(view(account, find(invoice)));
  });

  s.registerTool("cash_flow_summary", {
    description: "Totals owed, overdue and paid, plus which clients have viewed an invoice but not paid. Use for questions like 'who owes me money?' or 'what should I chase today?'.",
    inputSchema: {},
  }, async () => {
    const rows = L.listInvoices(account.id).map((i) => view(account, i));
    return ok({
      outstanding_by_currency: outstanding(rows),
      overdue: rows.filter((r) => r.status === "overdue").map(brief),
      viewed_not_paid: rows.filter((r) => ["sent", "overdue"].includes(r.status) && r.views > 0).map(brief),
      never_opened: rows.filter((r) => ["sent", "overdue"].includes(r.status) && r.views === 0).map(brief),
      drafts: rows.filter((r) => r.status === "draft").map(brief),
    });
  });
  return s;
}

const brief = (r) => ({ number: r.number, client: r.client, total: r.total, currency: r.currency, due_date: r.due_date, views: r.views, link: r.edit_link });
function outstanding(rows) {
  const o = {};
  for (const r of rows) if (["sent", "overdue"].includes(r.status)) o[r.currency] = Math.round(((o[r.currency] || 0) + r.total) * 100) / 100;
  return o;
}
