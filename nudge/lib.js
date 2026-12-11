import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const dbPath = process.env.DB_PATH || "nudge.db";
fs.mkdirSync(path.dirname(path.resolve(dbPath)), { recursive: true });
export const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY, name TEXT, email TEXT, token TEXT UNIQUE,
  business_name TEXT, payment_instructions TEXT DEFAULT '', created_at TEXT
);
CREATE TABLE IF NOT EXISTS invoices (
  id INTEGER PRIMARY KEY, account_id INTEGER, number TEXT, public_id TEXT UNIQUE,
  client_name TEXT, client_email TEXT, currency TEXT DEFAULT 'USD',
  items TEXT DEFAULT '[]', notes TEXT DEFAULT '', payment_instructions TEXT DEFAULT '',
  issue_date TEXT, due_date TEXT, status TEXT DEFAULT 'draft', paid_at TEXT,
  views INTEGER DEFAULT 0, first_viewed_at TEXT, last_viewed_at TEXT,
  last_reminder_at TEXT, reminder_count INTEGER DEFAULT 0, created_at TEXT
);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, invoice_id INTEGER, kind TEXT, detail TEXT, at TEXT
);
`);

const now = () => new Date().toISOString();
export const today = () => new Date().toISOString().slice(0, 10);
const rid = (n = 8) => crypto.randomBytes(n).toString("base64url");

export function createAccount({ name, email, business_name }) {
  const token = "nd_" + rid(18);
  const info = db.prepare(
    "INSERT INTO accounts (name,email,token,business_name,created_at) VALUES (?,?,?,?,?)"
  ).run(name || "", email || "", token, business_name || name || "My business", now());
  return getAccountById(info.lastInsertRowid);
}
export const getAccountById = (id) => db.prepare("SELECT * FROM accounts WHERE id=?").get(id);
export const getAccountByToken = (t) => db.prepare("SELECT * FROM accounts WHERE token=?").get(t);

export function log(invoice_id, kind, detail = "") {
  db.prepare("INSERT INTO events (invoice_id,kind,detail,at) VALUES (?,?,?,?)").run(invoice_id, kind, detail, now());
}
export const eventsFor = (id) => db.prepare("SELECT * FROM events WHERE invoice_id=? ORDER BY id DESC").all(id);

export function total(inv) {
  const items = typeof inv.items === "string" ? JSON.parse(inv.items) : inv.items;
  return Math.round(items.reduce((s, i) => s + i.quantity * i.unit_price, 0) * 100) / 100;
}
export function effectiveStatus(inv) {
  if (inv.status === "sent" && inv.due_date && inv.due_date < today()) return "overdue";
  return inv.status;
}
export function money(n, cur) {
  const code = (cur || "USD").trim().toUpperCase() || "USD";
  try {
    return new Intl.NumberFormat("en", { style: "currency", currency: code }).format(n);
  } catch {
    return `${code} ${Number(n || 0).toFixed(2)}`;
  }
}

function nextNumber(account_id) {
  const n = db.prepare("SELECT COUNT(*) c FROM invoices WHERE account_id=?").get(account_id).c + 1;
  return "INV-" + String(n).padStart(4, "0");
}

export function createInvoice(account, d) {
  const items = (d.items || []).map((i) => ({
    description: String(i.description), quantity: Number(i.quantity), unit_price: Number(i.unit_price),
  }));
  const info = db.prepare(`INSERT INTO invoices
    (account_id,number,public_id,client_name,client_email,currency,items,notes,payment_instructions,issue_date,due_date,status,created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    account.id, nextNumber(account.id), rid(9), d.client_name, d.client_email || "",
    (d.currency || "USD").trim().toUpperCase() || "USD", JSON.stringify(items), d.notes || "",
    d.payment_instructions || account.payment_instructions || "", d.issue_date || today(),
    d.due_date || "", "draft", now());
  log(info.lastInsertRowid, "created", "Created as a draft");
  return getInvoice(account.id, info.lastInsertRowid);
}

export const getInvoice = (account_id, id) =>
  db.prepare("SELECT * FROM invoices WHERE account_id=? AND (id=? OR number=?)").get(account_id, id, String(id));
export const getInvoiceByPublic = (pid) => db.prepare("SELECT * FROM invoices WHERE public_id=?").get(pid);
export const listInvoices = (account_id) =>
  db.prepare("SELECT * FROM invoices WHERE account_id=? ORDER BY id DESC").all(account_id);

export function updateInvoice(inv, d) {
  const f = {};
  for (const k of ["client_name", "client_email", "notes", "payment_instructions", "issue_date", "due_date"])
    if (d[k] !== undefined) f[k] = String(d[k]);
  if (d.currency && d.currency.trim()) f.currency = String(d.currency).trim().toUpperCase();
  if (d.items) f.items = JSON.stringify(d.items.map((i) => ({
    description: String(i.description), quantity: Number(i.quantity), unit_price: Number(i.unit_price) })));
  const keys = Object.keys(f);
  if (keys.length) {
    db.prepare(`UPDATE invoices SET ${keys.map((k) => k + "=?").join(",")} WHERE id=?`).run(...keys.map((k) => f[k]), inv.id);
    log(inv.id, "edited", "Updated: " + keys.join(", "));
  }
  return db.prepare("SELECT * FROM invoices WHERE id=?").get(inv.id);
}

export function markPaid(inv) {
  db.prepare("UPDATE invoices SET status='paid', paid_at=? WHERE id=?").run(now(), inv.id);
  log(inv.id, "paid", "Marked as paid");
}
export function voidInvoice(inv) {
  db.prepare("UPDATE invoices SET status='void' WHERE id=?").run(inv.id);
  log(inv.id, "void", "Voided");
}

export const BASE_URL = () => process.env.BASE_URL || `http://localhost:${process.env.PORT || 3000}`;
export const publicUrl = (inv) => `${BASE_URL()}/i/${inv.public_id}`;

// ---- Email (plain HTTP, no AI). Without RESEND_API_KEY it is recorded as a simulated send. ----
export async function sendEmail(account, inv, subject, body) {
  if (!inv.client_email) { log(inv.id, "email_skipped", "No client email on file"); return false; }
  const text = `${body}\n\nView and pay: ${publicUrl(inv)}\n\n${account.business_name}`;
  if (!process.env.RESEND_API_KEY) {
    log(inv.id, "email_simulated", `To ${inv.client_email}: ${subject}`);
    return true;
  }
  try {
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: process.env.MAIL_FROM || "Nudge <onboarding@resend.dev>", to: inv.client_email, subject, text }),
    });
    log(inv.id, r.ok ? "email_sent" : "email_failed", `To ${inv.client_email}: ${subject}`);
    return r.ok;
  } catch (e) { log(inv.id, "email_failed", String(e)); return false; }
}

export async function sendInvoice(account, inv) {
  if (inv.status === "draft") db.prepare("UPDATE invoices SET status='sent' WHERE id=?").run(inv.id);
  const fresh = db.prepare("SELECT * FROM invoices WHERE id=?").get(inv.id);
  log(inv.id, "sent", "Invoice sent to client");
  await sendEmail(account, fresh, `Invoice ${fresh.number} from ${account.business_name}`,
    `Hi ${fresh.client_name},\n\nHere is invoice ${fresh.number} for ${money(total(fresh), fresh.currency)}, due ${fresh.due_date || "on receipt"}.`);
  return fresh;
}

export async function sendReminder(account, inv, manual = false) {
  const t = money(total(inv), inv.currency);
  const overdue = inv.due_date && inv.due_date < today();
  await sendEmail(account, inv,
    overdue ? `Overdue: invoice ${inv.number} (${t})` : `Reminder: invoice ${inv.number} is due ${inv.due_date}`,
    overdue ? `Hi ${inv.client_name},\n\nInvoice ${inv.number} for ${t} was due on ${inv.due_date}. A quick payment would be appreciated.`
            : `Hi ${inv.client_name},\n\nA friendly reminder that invoice ${inv.number} for ${t} is due on ${inv.due_date}.`);
  db.prepare("UPDATE invoices SET last_reminder_at=?, reminder_count=reminder_count+1 WHERE id=?").run(now(), inv.id);
  log(inv.id, "reminder", manual ? "Reminder sent by you" : "Automatic reminder sent");
}

// ---- Background job: keeps working after the chat ends ----
export async function runReminderSweep() {
  const rows = db.prepare("SELECT * FROM invoices WHERE status='sent' AND due_date != '' AND client_email != ''").all();
  const cutoff = (days) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10);
  let n = 0;
  for (const inv of rows) {
    if (inv.due_date > cutoff(2)) continue;              // not due within 2 days
    if (inv.reminder_count >= 5) continue;
    if (inv.last_reminder_at && Date.now() - Date.parse(inv.last_reminder_at) < 3 * 864e5) continue;
    await sendReminder(getAccountById(inv.account_id), inv);
    n++;
  }
  return n;
}

export function recordView(inv) {
  const t = now();
  db.prepare("UPDATE invoices SET views=views+1, last_viewed_at=?, first_viewed_at=COALESCE(first_viewed_at,?) WHERE id=?").run(t, t, inv.id);
  log(inv.id, "viewed", inv.views === 0 ? "Client opened the invoice for the first time" : "Client opened the invoice again");
}

export function seedDemo() {
  const t = process.env.DEMO_TOKEN || "demo-nudge-token";
  if (getAccountByToken(t)) return;
  db.prepare("INSERT INTO accounts (name,email,token,business_name,payment_instructions,created_at) VALUES (?,?,?,?,?,?)")
    .run("Demo Freelancer", "demo@example.com", t, "Demo Studio", "Bank transfer to Demo Studio, IBAN DE00 0000 0000 0000 00", now());
}
