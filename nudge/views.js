import * as L from "./lib.js";

export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const css = `
:root{--bg:#f2f4f7;--card:#fff;--ink:#101828;--mute:#667085;--line:#e4e7ec;--accent:#2b4acb;--paid:#15803d;--over:#c2410c;--sent:#2b4acb;--draft:#667085}
@media (prefers-color-scheme:dark){:root{--bg:#0e1420;--card:#161e2e;--ink:#eef2f8;--mute:#98a2b3;--line:#2a3447;--accent:#7b94ff;--paid:#4ade80;--over:#fb923c;--sent:#7b94ff;--draft:#98a2b3}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 "Familjen Grotesk",system-ui,-apple-system,"Segoe UI",sans-serif}
a{color:var(--accent)}main{max-width:960px;margin:0 auto;padding:28px 20px 80px}
h1{font-size:30px;line-height:1.15;margin:0 0 6px;letter-spacing:-.02em}h2{font-size:19px;margin:28px 0 10px}
.mute{color:var(--mute)}.top{display:flex;justify-content:space-between;align-items:center;margin-bottom:22px;gap:12px;flex-wrap:wrap}
.logo{font-weight:700;font-size:20px;letter-spacing:-.02em;text-decoration:none;color:var(--ink)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px;margin:18px 0}
.stat{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px 16px}.stat b{display:block;font-size:24px;letter-spacing:-.02em}
table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:10px;overflow:hidden}
th,td{text-align:left;padding:11px 14px;border-bottom:1px solid var(--line);font-size:15px}th{color:var(--mute);font-weight:500;font-size:13px}tr:last-child td{border-bottom:0}
.wrap{overflow-x:auto}.num{text-align:right;font-variant-numeric:tabular-nums}
.pill{display:inline-block;padding:2px 10px;border-radius:99px;font-size:13px;font-weight:600;border:1.5px solid currentColor}
.s-paid{color:var(--paid)}.s-overdue{color:var(--over)}.s-sent{color:var(--sent)}.s-draft,.s-void{color:var(--draft)}
.panel{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:18px}
label{display:block;font-size:13px;color:var(--mute);margin:12px 0 4px}
input,textarea,select{width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:7px;background:var(--bg);color:var(--ink);font:inherit}
input:focus,textarea:focus,button:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.grid{display:grid;grid-template-columns:1fr 1fr;gap:0 16px}@media(max-width:640px){.grid{grid-template-columns:1fr}}
button,.btn{display:inline-block;padding:9px 16px;border-radius:7px;border:1px solid var(--accent);background:var(--accent);color:#fff;font:600 15px inherit;cursor:pointer;text-decoration:none}
@media (prefers-color-scheme:dark){button,.btn{color:#0e1420}}
button.ghost,.btn.ghost{background:transparent;color:var(--accent)}button.danger{background:transparent;color:var(--over);border-color:var(--over)}
.row{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}.items .it{display:grid;grid-template-columns:3fr 1fr 1fr auto;gap:8px;margin-bottom:8px}
.log{list-style:none;padding:0;margin:0}.log li{padding:8px 0;border-bottom:1px solid var(--line);font-size:14px}.log time{color:var(--mute);margin-right:8px}
code{background:var(--bg);border:1px solid var(--line);padding:2px 6px;border-radius:5px;font-size:14px;word-break:break-all}
.flash{background:var(--card);border-left:4px solid var(--paid);padding:10px 14px;margin-bottom:16px;border-radius:4px}
.sheet{background:#fff;color:#101828;border:1px solid #e4e7ec;border-radius:10px;padding:32px;position:relative}
.sheet table{border:0;background:#fff}.sheet th,.sheet td{border-color:#e4e7ec;color:#101828}.sheet th{color:#667085}
.stamp{position:absolute;top:28px;right:28px;transform:rotate(6deg);font-weight:800;font-size:22px;border:3px solid;padding:2px 14px;border-radius:6px;opacity:.85}
.sheet .s-paid{color:#15803d}.sheet .s-overdue{color:#c2410c}.sheet .s-sent{color:#2b4acb}.sheet .s-draft,.sheet .s-void{color:#667085}
`;
const font = `<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Familjen+Grotesk:wght@400;500;700&display=swap" rel="stylesheet">`;
const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>${font}<style>${css}</style></head><body><main>${body}</main></body></html>`;
const pill = (st) => `<span class="pill s-${st}">${st}</span>`;
const date = (iso) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "–");

export function home({ demoToken, created, base }) {
  const connect = (t) => `${base}/mcp/${t}`;
  const block = (t, label) => `<div class="panel" style="margin-top:14px"><b>${label}</b>
    <label>Connect to Claude (Settings → Connectors → Add custom connector → paste this URL)</label><code>${esc(connect(t))}</code>
    <label>Your dashboard</label><a href="/app/${esc(t)}">${esc(base)}/app/${esc(t)}</a></div>`;
  return page("Nudge: invoices that chase themselves", `
  <div class="top"><span class="logo">Nudge</span></div>
  <h1>Tell Claude about the work. Nudge gets you paid.</h1>
  <p class="mute" style="max-width:60ch">Claude writes the invoice from your PDF, photo or message. Nudge hosts the client's payment page, sees when they open it and chases them until they pay, even when you're not in a chat.</p>
  ${created ? block(created.token, "Your workspace is ready") : `
  <form method="post" action="/signup" class="panel" style="max-width:460px">
    <label>Your name</label><input name="name" required><label>Business name on invoices</label><input name="business_name" required>
    <label>Email</label><input name="email" type="email" required>
    <div class="row"><button>Create workspace</button></div></form>`}
  ${block(demoToken, "Try the demo workspace")}
  <h2>Steps to connect</h2>
  <ol><li>In Claude open Settings → Connectors → Add custom connector.</li><li>Paste your connector URL above and save.</li>
  <li>Ask: <i>"Here's my invoice for the Acme logo project: 3 days at 400 USD, due in 14 days. Create it and send it."</i></li></ol>`);
}

export function dashboard(a, rows, flash) {
  const sum = (f) => {
    const o = {}; rows.filter(f).forEach((r) => (o[r.currency] = (o[r.currency] || 0) + L.total(r)));
    return Object.entries(o).map(([c, v]) => L.money(v, c)).join(" + ") || "0";
  };
  const st = (r) => L.effectiveStatus(r);
  const body = rows.length ? rows.map((r) => `<tr><td><a href="/app/${esc(a.token)}/invoice/${r.id}">${esc(r.number)}</a></td><td>${esc(r.client_name)}</td>
    <td>${pill(st(r))}</td><td>${esc(r.due_date || "–")}</td><td class="num">${r.views}</td><td class="num">${L.money(L.total(r), r.currency)}</td></tr>`).join("")
    : `<tr><td colspan="6" class="mute">No invoices yet. Ask Claude to create one, using your connector.</td></tr>`;
  return page("Nudge dashboard", `
  <div class="top"><a class="logo" href="/">Nudge</a><span class="mute">${esc(a.business_name)}</span></div>
  ${flash ? `<div class="flash">${esc(flash)}</div>` : ""}
  <h1>Who owes you</h1>
  <div class="stats"><div class="stat"><span class="mute">Waiting for payment</span><b>${sum((r) => ["sent", "overdue"].includes(st(r)))}</b></div>
  <div class="stat"><span class="mute">Overdue</span><b style="color:var(--over)">${sum((r) => st(r) === "overdue")}</b></div>
  <div class="stat"><span class="mute">Paid</span><b style="color:var(--paid)">${sum((r) => st(r) === "paid")}</b></div></div>
  <div class="wrap"><table><tr><th>Number</th><th>Client</th><th>Status</th><th>Due</th><th class="num">Views</th><th class="num">Total</th></tr>${body}</table></div>
  <h2>Settings</h2>
  <form method="post" action="/app/${esc(a.token)}/settings" class="panel"><label>Default payment instructions shown to clients</label>
  <textarea name="payment_instructions" rows="3">${esc(a.payment_instructions)}</textarea><div class="row"><button>Save settings</button></div></form>
  <h2>Connector URL</h2><code>${esc(L.BASE_URL())}/mcp/${esc(a.token)}</code>`);
}

export function invoiceEdit(a, inv, flash) {
  const items = JSON.parse(inv.items); const st = L.effectiveStatus(inv); const locked = inv.status === "paid" || inv.status === "void";
  const rowsHtml = items.map((i) => itemRow(i)).join("");
  const claimed = L.eventsFor(inv.id).some((e) => e.kind === "client_claims_paid");
  return page(inv.number, `
  <div class="top"><a class="logo" href="/app/${esc(a.token)}">← All invoices</a><a href="/i/${esc(inv.public_id)}?preview=1" target="_blank" rel="noopener">Open client page</a></div>
  ${flash ? `<div class="flash">${esc(flash)}</div>` : ""}
  ${claimed && inv.status !== "paid" ? `<div class="flash" style="border-color:var(--over)">The client says they have paid. Check your bank, then mark it as paid.</div>` : ""}
  <h1>${esc(inv.number)} ${pill(st)}</h1>
  <p class="mute">${inv.views} view${inv.views === 1 ? "" : "s"}${inv.last_viewed_at ? ", last " + date(inv.last_viewed_at) : ""} · ${inv.reminder_count} reminder${inv.reminder_count === 1 ? "" : "s"} sent</p>
  <form method="post" action="/app/${esc(a.token)}/invoice/${inv.id}" class="panel"><fieldset ${locked ? "disabled" : ""} style="border:0;padding:0;margin:0">
    <div class="grid"><div><label>Client name</label><input name="client_name" value="${esc(inv.client_name)}" required></div>
    <div><label>Client email</label><input name="client_email" type="email" value="${esc(inv.client_email)}"></div>
    <div><label>Due date</label><input name="due_date" type="date" value="${esc(inv.due_date)}"></div>
    <div><label>Currency</label><input name="currency" value="${esc(inv.currency)}" maxlength="3"></div></div>
    <label>Line items (description, quantity, unit price)</label><div class="items" id="items">${rowsHtml}</div>
    <button type="button" class="ghost" onclick="addRow()">Add line</button>
    <label>Notes</label><textarea name="notes" rows="2">${esc(inv.notes)}</textarea>
    <label>How to pay</label><textarea name="payment_instructions" rows="3">${esc(inv.payment_instructions)}</textarea>
    <div class="row"><button>Save changes</button></div></fieldset></form>
  <div class="row">
    ${inv.status === "draft" ? act(a, inv, "send", "Send to client") : ""}
    ${inv.status === "sent" ? act(a, inv, "remind", "Send reminder now", "ghost") : ""}
    ${["sent", "draft"].includes(inv.status) ? act(a, inv, "paid", "Mark as paid", "ghost") : ""}
    ${inv.status !== "void" && inv.status !== "paid" ? act(a, inv, "void", "Void invoice", "danger") : ""}</div>
  <h2>Activity</h2><ul class="log">${L.eventsFor(inv.id).map((e) => `<li><time>${date(e.at)}</time>${esc(e.detail)}</li>`).join("")}</ul>
  <p class="mute">Client link: <code>${esc(L.publicUrl(inv))}</code></p>
  <template id="tpl">${itemRow({ description: "", quantity: 1, unit_price: 0 })}</template>
  <script>function addRow(){document.getElementById('items').appendChild(document.getElementById('tpl').content.cloneNode(true))}
  document.addEventListener('click',e=>{if(e.target.matches('.rm'))e.target.closest('.it').remove()})</script>`);
}
const itemRow = (i) => `<div class="it"><input name="desc" value="${esc(i.description)}" aria-label="Description"><input name="qty" type="number" step="any" min="0" value="${esc(i.quantity)}" aria-label="Quantity"><input name="price" type="number" step="any" min="0" value="${esc(i.unit_price)}" aria-label="Unit price"><button type="button" class="ghost rm" aria-label="Remove line">×</button></div>`;
const act = (a, inv, what, label, cls = "") => `<form method="post" action="/app/${esc(a.token)}/invoice/${inv.id}/${what}"><button class="${cls}">${label}</button></form>`;

export function publicInvoice(a, inv, claimed) {
  const items = JSON.parse(inv.items); const st = L.effectiveStatus(inv);
  const stampTxt = { paid: "PAID", overdue: "OVERDUE", void: "VOID", draft: "DRAFT", sent: "DUE " + inv.due_date }[st];
  return page(`${inv.number} from ${a.business_name}`, `
  <div class="sheet">${st !== "sent" || inv.due_date ? `<div class="stamp s-${st}">${esc(stampTxt)}</div>` : ""}
    <h1>${esc(a.business_name)}</h1><p style="color:#667085">Invoice ${esc(inv.number)} · issued ${esc(inv.issue_date)}${inv.due_date ? " · due " + esc(inv.due_date) : ""}</p>
    <p>Billed to <b>${esc(inv.client_name)}</b></p>
    <div class="wrap"><table><tr><th>Description</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Amount</th></tr>
    ${items.map((i) => `<tr><td>${esc(i.description)}</td><td class="num">${i.quantity}</td><td class="num">${L.money(i.unit_price, inv.currency)}</td><td class="num">${L.money(i.quantity * i.unit_price, inv.currency)}</td></tr>`).join("")}
    <tr><td colspan="3" class="num"><b>Total</b></td><td class="num"><b>${L.money(L.total(inv), inv.currency)}</b></td></tr></table></div>
    ${inv.notes ? `<p>${esc(inv.notes)}</p>` : ""}
    ${["sent", "overdue"].includes(st) ? `<h2>How to pay</h2><p style="white-space:pre-wrap">${esc(inv.payment_instructions || "Please contact " + a.business_name + " for payment details.")}</p>
      ${claimed ? `<p><b>Thanks, ${esc(a.business_name)} has been told you've paid.</b></p>` : `<form method="post" action="/i/${inv.public_id}/paid"><label style="color:#667085">Payment reference (optional)</label><input name="ref"><div class="row"><button>I've paid</button></div></form>`}` : ""}
  </div>`);
}
