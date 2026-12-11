import express from "express";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import * as L from "./lib.js";
import { buildServer } from "./mcp.js";
import * as V from "./views.js";

L.seedDemo();
const app = express();
app.set("trust proxy", 1);
app.use(express.urlencoded({ extended: false }));
app.use(express.json({ limit: "2mb" }));
const base = (req) => process.env.BASE_URL || `${req.protocol}://${req.get("host")}`;
const setBase = (req) => {
  const host = req.get("host") || "";
  if (!process.env.BASE_URL && host && !host.startsWith("127.0.0.1")) process.env.BASE_URL = base(req);
};


// ---- MCP (stateless Streamable HTTP). The token in the URL identifies the workspace. ----
app.post("/mcp/:token", async (req, res) => {
  const account = L.getAccountByToken(req.params.token);
  if (!account) return res.status(401).json({ jsonrpc: "2.0", error: { code: -32001, message: "Unknown connector token" }, id: null });
  setBase(req);
  const server = buildServer(account);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
const noStream = (_q, res) => res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed" }, id: null });
app.get("/mcp/:token", noStream); app.delete("/mcp/:token", noStream);

// ---- Public pages ----
app.get("/", (req, res) => { setBase(req); res.send(V.home({ demoToken: process.env.DEMO_TOKEN || "demo-nudge-token", base: base(req) })); });
app.post("/signup", (req, res) => {
  setBase(req);
  const a = L.createAccount(req.body);
  res.send(V.home({ demoToken: process.env.DEMO_TOKEN || "demo-nudge-token", created: a, base: base(req) }));
});
app.get("/healthz", (_q, res) => res.send("ok"));

app.get("/i/:pid", (req, res) => {
  const inv = L.getInvoiceByPublic(req.params.pid);
  if (!inv || (inv.status === "draft" && !req.query.preview)) return res.status(404).send(V.esc("This invoice is not available."));
  if (!req.query.preview && inv.status !== "draft") L.recordView(inv);
  const claimed = L.eventsFor(inv.id).some((e) => e.kind === "client_claims_paid");
  res.send(V.publicInvoice(L.getAccountById(inv.account_id), L.getInvoiceByPublic(req.params.pid), claimed));
});
app.post("/i/:pid/paid", (req, res) => {
  const inv = L.getInvoiceByPublic(req.params.pid);
  if (!inv) return res.sendStatus(404);
  if (inv.status === "sent") {
    L.log(inv.id, "client_claims_paid", "Client says they paid" + (req.body.ref ? ` (ref: ${String(req.body.ref).slice(0, 80)})` : ""));
  }
  res.redirect(`/i/${inv.public_id}?preview=1`);
});

// ---- Dashboard (the secret link is the login) ----
const own = (req, res, next) => {
  const a = L.getAccountByToken(req.params.token);
  if (!a) return res.status(404).send("Workspace not found");
  req.account = a; setBase(req);
  if (req.params.id) { req.inv = L.getInvoice(a.id, req.params.id); if (!req.inv) return res.status(404).send("Invoice not found"); }
  next();
};

app.get("/app/:token", own, (req, res) => res.send(V.dashboard(req.account, L.listInvoices(req.account.id), req.query.m)));
app.post("/app/:token/settings", own, (req, res) => {
  L.db.prepare("UPDATE accounts SET payment_instructions=? WHERE id=?").run(req.body.payment_instructions || "", req.account.id);
  res.redirect(`/app/${req.params.token}?m=${encodeURIComponent("Settings saved")}`);
});
app.get("/app/:token/invoice/:id", own, (req, res) => res.send(V.invoiceEdit(req.account, req.inv, req.query.m)));
app.post("/app/:token/invoice/:id", own, (req, res) => {
  const b = req.body, arr = (x) => (x === undefined ? [] : Array.isArray(x) ? x : [x]);
  const desc = arr(b.desc), qty = arr(b.qty), price = arr(b.price);
  const items = desc.map((d, i) => ({ description: d, quantity: qty[i] || 1, unit_price: price[i] || 0 })).filter((i) => String(i.description ?? "").trim());
  if (req.inv.status !== "paid" && req.inv.status !== "void") L.updateInvoice(req.inv, { ...b, items });
  res.redirect(`/app/${req.params.token}/invoice/${req.inv.id}?m=${encodeURIComponent("Changes saved")}`);
});
const action = (name, guard, fn, msg) => app.post(`/app/:token/invoice/:id/${name}`, own, async (req, res) => {
  const err = guard(req.inv);
  if (err) return res.redirect(`/app/${req.params.token}/invoice/${req.inv.id}?m=${encodeURIComponent(err)}`);
  await fn(req.account, req.inv);
  res.redirect(`/app/${req.params.token}/invoice/${req.inv.id}?m=${encodeURIComponent(msg)}`);
});
action("send", (i) => i.status !== "draft" ? "Invoice has already been sent or closed" : !i.due_date ? "Set a due date and save changes before sending" : null, (a, i) => L.sendInvoice(a, i), "Invoice sent. Nudge will remind the client automatically.");
action("remind", (i) => i.status !== "sent" ? "Only sent, unpaid invoices can be reminded" : null, (a, i) => L.sendReminder(a, i, true), "Reminder sent");
action("paid", (i) => !["sent", "draft"].includes(i.status) ? "Only draft or sent invoices can be marked as paid" : null, (_a, i) => L.markPaid(i), "Marked as paid");
action("void", (i) => ["paid", "void"].includes(i.status) ? "Paid or already voided invoices cannot be voided" : null, (_a, i) => L.voidInvoice(i), "Invoice voided");

// ---- Reminder job: runs without any chat open ----
setInterval(() => L.runReminderSweep().catch(console.error), 60 * 60 * 1000);
setTimeout(() => L.runReminderSweep().catch(console.error), 5000);
app.post("/admin/sweep", async (req, res) => {          // for testing / external cron
  if (!process.env.ADMIN_KEY || req.get("x-admin-key") !== process.env.ADMIN_KEY) return res.sendStatus(403);
  res.json({ reminders_sent: await L.runReminderSweep() });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log("Nudge listening on", port));
