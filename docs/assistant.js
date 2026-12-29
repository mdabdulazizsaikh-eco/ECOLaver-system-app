/* The whole-app voice assistant: what it can look up, and what it can prepare.
   Nothing is saved here until commit() is called, and app.js calls it only after "yes". */
(function (root) {
  'use strict';

  const STR = d => ({ type: 'STRING', description: d });
  const NUM = d => ({ type: 'NUMBER', description: d });
  const BOOL = d => ({ type: 'BOOLEAN', description: d });
  const OBJ = (properties, required) => ({ type: 'OBJECT', properties, required: required || [] });
  const LIST = (properties, required) => ({ type: 'ARRAY', items: OBJ(properties, required) });
  const FROM = STR('Start date YYYY-MM-DD. Leave empty for today.');
  const TO = STR('End date YYYY-MM-DD. Leave empty for same as start.');
  const KINDP = STR('customer or vendor');

  const TOOLS = [
    { name: 'sales_report', description: 'Sales, profit, number of bills and quantity sold per product for a period. Use for any question about how much was sold or earned.', parameters: OBJ({ from: FROM, to: TO, item: STR('Product name from the item list, only when asked about one product') }) },
    { name: 'money_report', description: 'Money received and paid, purchases and shop expenses for a period.', parameters: OBJ({ from: FROM, to: TO }) },
    { name: 'stock_report', description: 'Current stock, price and cost of items.', parameters: OBJ({ item: STR('Item name, empty for all'), only_low: BOOL('Only items that are running low') }) },
    { name: 'people_report', description: 'Who owes money, or the account of one customer or vendor. NOT for who bought on a day.', parameters: OBJ({ kind: KINDP, name: STR('Name or mobile number, empty for everyone with a balance') }, ['kind']) },
    { name: 'bill_list', description: 'List of bills in a period.', parameters: OBJ({ from: FROM, to: TO, customer: STR('Customer name') }) },
    { name: 'customers_bought', description: 'Which customers bought in a period: their names, mobile, amount, items and time. Use for any question like who bought today.', parameters: OBJ({ from: FROM, to: TO }) },
    { name: 'daily_report', description: 'The shop report for a period: total sales, product cost, extra costs, final profit, products that are finished or almost finished. Use for profit questions and "what is finished".', parameters: OBJ({ from: FROM, to: TO }) },
    { name: 'order_list', description: 'Pre-orders that are still pending.' },
    { name: 'fund_report', description: 'Investors, money put in and shop expenses.' },
    { name: 'open_screen', description: 'Show a screen of the app.', parameters: OBJ({ screen: STR('home, stock, bill, bills, people, reports, orders, pack, buy, purchases, fund, cards, settings or more') }, ['screen']) },

    { name: 'draft_purchase', description: 'Prepare a stock purchase (goods bought and added to stock). Call it ONLY after you asked, one by one and in this order: raw material or packaging; name; quantity and unit; price (per unit or total); for packaging also the goods it is for, the packet name and the packet size; whether anything else was bought; where it was bought (vendor name or market); whether there were extra costs (transport, food...); how much was paid and by cash or UPI. Never guess an answer. Saves nothing yet.', parameters: OBJ({
      vendor: STR('Vendor name. Leave empty only when from_market is true.'),
      from_market: BOOL('true when it was bought from the market with cash and no vendor'),
      lines: LIST({ type: STR('raw (goods) or packaging (empty packets)'), name: STR('Goods name. For packaging: the goods it is for'), qty: NUM('Quantity bought'), unit: STR('kg, g, litre, ml or pcs'), total: NUM('Total price of this line'), rate: NUM('Price per one unit, if the total was not said'), pack_size: NUM('Packaging only: size of one packet'), pack_size_unit: STR('Packaging only: g, kg, ml or litre'), pname: STR('Packaging only: packet name, for example Pouch, Label, Box, Bottle, Jar') }, ['type', 'name', 'qty']),
      nothing_more_bought: BOOL('true only after the shopkeeper said nothing else was bought'),
      extras: LIST({ label: STR('What the cost was for, for example Transport'), amount: NUM('Amount in rupees') }, ['label', 'amount']),
      no_extra_cost: BOOL('true only when the shopkeeper said there were no extra costs'),
      paid: NUM('Money paid to the seller now'), method: STR('Cash or UPI, as the shopkeeper said'), date: STR('Only when the shopkeeper names another day: that day as YYYY-MM-DD. Otherwise leave empty: today and the current time are taken automatically.') }, ['lines', 'nothing_more_bought', 'paid', 'method']) },
    { name: 'draft_new_item', description: 'Prepare a new item in the stock list, with its opening stock. Saves nothing yet.', parameters: OBJ({ name: STR('Item name'), unit: STR('kg, g, litre, ml or pcs'), stock: NUM('Opening stock'), cost: NUM('Cost per unit'), price: NUM('Selling price per unit') }, ['name', 'unit']) },
    { name: 'draft_stock_correction', description: 'Prepare a correction of the stock count. Saves nothing yet.', parameters: OBJ({ item: STR('Item name'), new_stock: NUM('The real stock now'), reason: STR('Why') }, ['item', 'new_stock']) },
    { name: 'draft_price', description: 'Prepare a new selling price. Saves nothing yet.', parameters: OBJ({ item: STR('Item name'), price: NUM('New selling price') }, ['item', 'price']) },
    { name: 'draft_packing', description: 'Prepare packing: raw goods into packets. Call it ONLY after you asked, one by one: which raw material; which packet size and how many (for every size); the selling price of one packet; whether any other size was packed; the labour cost or none; other costs like gas or none. Never guess an answer. Saves nothing yet.', parameters: OBJ({ raw: STR('Raw material name'), packs: LIST({ size: NUM('Packet size'), unit: STR('g, kg, ml or litre'), count: NUM('Number of packets made'), price: NUM('Selling price of one packet, if said') }, ['size', 'unit', 'count']), nothing_more_packed: BOOL('true only after the shopkeeper said no other size was packed'), labour: NUM('Labour cost for this whole packing'), no_labour: BOOL('true only when the shopkeeper said there was no labour cost'), extra_cost: NUM('Other cost for this packing (gas, etc.)'), no_extra_cost: BOOL('true only when the shopkeeper said there was no other cost') }, ['raw', 'packs', 'nothing_more_packed']) },
    { name: 'draft_person', description: 'Prepare a new customer or vendor. Saves nothing yet.', parameters: OBJ({ kind: KINDP, name: STR('Name'), mobile: STR('Mobile number'), address: STR('Address') }, ['kind', 'name']) },
    { name: 'draft_payment', description: 'Prepare money received from a customer or paid to a vendor. Saves nothing yet.', parameters: OBJ({ kind: KINDP, name: STR('Name or mobile'), amount: NUM('Rupees'), method: STR('Cash or UPI'), advance: BOOL('This is an advance') }, ['kind', 'name', 'amount']) },
    { name: 'draft_expense', description: 'Prepare a shop expense in the investor notebook. Saves nothing yet.', parameters: OBJ({ head: STR('Expense head'), work: STR('What the money was spent on'), amount: NUM('Rupees'), who: STR('Paid to'), source: STR('fund (investor money) or pocket (own money)'), method: STR('Cash or UPI'), date: STR('Only when the shopkeeper names another day: that day as YYYY-MM-DD. Otherwise leave empty: today and the current time are taken automatically.') }, ['head', 'work', 'amount']) },
    { name: 'draft_investment', description: 'Prepare money put in by an investor. Saves nothing yet.', parameters: OBJ({ investor: STR('Investor name'), amount: NUM('Rupees'), method: STR('Cash or UPI'), date: STR('Only when the shopkeeper names another day: that day as YYYY-MM-DD. Otherwise leave empty: today and the current time are taken automatically.') }, ['investor', 'amount']) },
    { name: 'draft_order', description: 'Prepare a pre-order from a customer. Saves nothing yet.', parameters: OBJ({ customer: STR('Customer name or mobile'), lines: LIST({ item: STR('Item name'), qty: NUM('Quantity'), unit: STR('Unit'), rate: NUM('Price per unit') }, ['item', 'qty']), advance: NUM('Advance received'), delivery_date: STR('YYYY-MM-DD'), method: STR('Cash or UPI') }, ['customer', 'lines']) },
    { name: 'draft_vendor_order', description: 'Prepare a pre-order to a vendor (goods come later). Saves nothing yet.', parameters: OBJ({ vendor: STR('Vendor name'), lines: LIST({ name: STR('Goods name'), qty: NUM('Quantity'), unit: STR('kg, g, litre, ml or pcs'), total: NUM('Total price') }, ['name', 'qty', 'unit']), advance: NUM('Advance paid'), method: STR('Cash or UPI') }, ['vendor', 'lines']) },
    { name: 'draft_low_limit', description: 'Prepare the level under which a product is shown as almost finished. 0 removes the limit. Saves nothing yet.', parameters: OBJ({ item: STR('Product name'), limit: NUM('Number of pieces; 0 to remove') }, ['item', 'limit']) },
    { name: 'draft_discount_bill', description: 'Prepare a discount on a bill that was already SAVED. Not for the bill being made now (use set_discount for that). Saves nothing yet.', parameters: OBJ({ bill_no: STR('Bill number or its last digits'), customer: STR('Customer name'), date: STR('YYYY-MM-DD'), last: BOOL('The latest bill'), amount: NUM('The whole discount the bill should have, in rupees'), percent: NUM('The whole discount in percent') }) },
    { name: 'draft_cancel_bill', description: 'Prepare cancelling a bill: it stays in the list marked Cancelled, stock returns, paid money counts as refunded. Saves nothing yet.', parameters: OBJ({ bill_no: STR('Bill number or its last digits'), customer: STR('Customer name'), date: STR('YYYY-MM-DD'), last: BOOL('The latest bill') }) },
    { name: 'draft_delete_bill', description: 'Prepare deleting a bill completely, as if it never existed. Cannot be undone. Saves nothing yet.', parameters: OBJ({ bill_no: STR('Bill number or its last digits'), customer: STR('Customer name'), date: STR('YYYY-MM-DD'), last: BOOL('The latest bill') }) },
    { name: 'draft_delete_item', description: 'Prepare deleting a stock item (a raw material takes its packets and products with it). Cannot be undone. Saves nothing yet.', parameters: OBJ({ item: STR('Item name') }, ['item']) },
    { name: 'draft_delete_person', description: 'Prepare deleting a customer or vendor. Cannot be undone. Saves nothing yet.', parameters: OBJ({ kind: KINDP, name: STR('Name or mobile') }, ['kind', 'name']) },
    { name: 'draft_delete_expense', description: 'Prepare deleting one shop expense entry from the investor notebook. Cannot be undone. Saves nothing yet.', parameters: OBJ({ work: STR('What it was for'), head: STR('Expense head'), amount: NUM('Rupees'), last: BOOL('The latest entry') }) },
    { name: 'draft_delete_purchase', description: 'Prepare deleting a stock purchase entry (the stock added by it is taken out). Cannot be undone. Saves nothing yet.', parameters: OBJ({ purchase_no: STR('Purchase number'), last: BOOL('The latest purchase') }) },
    { name: 'draft_undo_packing', description: 'Prepare undoing the latest packing of a raw material (packets are removed, goods return). Cannot be undone. Saves nothing yet.', parameters: OBJ({ raw: STR('Raw material name') }, ['raw']) },
    { name: 'draft_teach', description: 'Prepare a lesson line for the assistant itself, which it will follow in every later talk. Saves nothing yet.', parameters: OBJ({ note: STR('The line to remember, written as an instruction') }, ['note']) },
    { name: 'draft_forget_teaching', description: 'Prepare removing one lesson line the assistant was taught. Saves nothing yet.', parameters: OBJ({ text: STR('Some words of that line') }, ['text']) },
    { name: 'confirm_save', description: 'Save the prepared entry. Call ONLY after you have read it out and the shopkeeper has then said yes.' },
    { name: 'cancel_draft', description: 'Throw away the prepared entry.' }
  ];
  const NAMES = new Set(TOOLS.map(t => t.name));
  const ANY = ['confirm_save', 'cancel_draft'];

  const DB = () => root.DB;
  const fail = m => { throw new Error(m); };
  const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
  function period(a) {
    const from = isDate(a.from) ? a.from : DB().today();
    const to = isDate(a.to) ? a.to : (isDate(a.from) ? a.from : DB().today());
    return [from, to];
  }
  const method = m => /upi|qr|online/i.test(m || '') ? 'UPI' : 'Cash';
  const live = list => list.filter(x => !x.archived);

  /* one name -> one record. Never guesses between two. */
  function match(list, name, what) {
    const D = DB(), k = D.nk(name || '');
    if (!k) fail('Say the ' + what + ' name');
    const ph = D.digits(name);
    let hit = list.filter(x => D.nk(x.name) === k || (ph.length === 10 && D.digits(x.phone) === ph));
    if (!hit.length) hit = list.filter(x => D.nk(x.name).includes(k));
    if (hit.length === 1) return hit[0];
    if (hit.length) fail('More than one ' + what + ' matches: ' + hit.slice(0, 10).map(x => x.name + (x.phone ? ' ' + x.phone : '')).join('; ') + '. Ask which one.');
    fail('No ' + what + ' called "' + name + '". Saved names are: ' + (list.slice(0, 60).map(x => x.name).join('; ') || 'none') + '. If one of these is meant, call again with that exact spelling.');
  }
  const findItem = name => match(live(DB().state.items), name, 'item');
  const kindList = kind => /vend|supp/i.test(kind || '') ? 'vendors' : 'customers';

  /* ---------- looking things up ---------- */
  function salesReport(a) {
    const D = DB(), p = period(a), st = D.state;
    const r = D.report(p[0], p[1]);
    const inv = st.invoices.filter(i => !i.void && i.date >= p[0] && i.date <= p[1]);
    const fam = {};
    inv.forEach(i => i.lines.forEach(l => {
      const it = D.item(l.itemId), raw = it && it.rawId ? D.item(it.rawId) : null;
      const name = raw ? raw.name : (it ? it.name : l.name);
      const f = fam[name] || (fam[name] = { product: name, amount: 0, profit: 0, qty: {}, packets: {} });
      const net = i.subtotal > 0 ? l.amount * i.total / i.subtotal : l.amount;
      f.amount += net; f.profit += net - l.cost;
      if (raw && it.kind === 'product') {
        f.packets[it.label] = D.r3((f.packets[it.label] || 0) + l.qtyBase);
        f.qty[raw.unit] = D.r3((f.qty[raw.unit] || 0) + l.qtyBase * it.sizeKey);
      } else {
        const u = it ? it.unit : l.unit;
        f.qty[u] = D.r3((f.qty[u] || 0) + l.qtyBase);
      }
    }));
    let products = Object.values(fam).map(f => ({
      product: f.product, amount: D.r2(f.amount), profit: D.r2(f.profit),
      total_quantity: Object.keys(f.qty).map(u => D.qtyFmt(f.qty[u]) + ' ' + u).join(' + '),
      packets_sold: Object.keys(f.packets).length ? f.packets : undefined
    })).sort((x, y) => y.amount - x.amount);
    if (a.item) {
      const k = D.nk(a.item), one = products.filter(x => D.nk(x.product).includes(k) || k.includes(D.nk(x.product)));
      return { ok: true, from: p[0], to: p[1], asked: a.item, products: one, note: one.length ? undefined : 'Nothing of this name was sold in the period' };
    }
    const dr = D.dayReport(p[0], p[1]);
    const by = {};
    inv.forEach(i => { if (i.paid > 0) by[i.method] = D.r2((by[i.method] || 0) + i.paid); });
    return { ok: true, from: p[0], to: p[1], bills: r.bills, sales: r.sales, product_cost: dr.cost, extra_costs: dr.extra, profit: dr.profit, profit_before_extra_costs: r.profit, discount: r.discount, paid_on_bills_by_method: by, products: products.slice(0, 40) };
  }

  function moneyReport(a) {
    const D = DB(), p = period(a), r = D.report(p[0], p[1]);
    const inR = x => x.date >= p[0] && x.date <= p[1];
    return { ok: true, from: p[0], to: p[1], money_received: r.cashIn, money_paid_for_business: r.cashOut, goods_purchased: r.purchases, sales: r.sales, gross_profit_before_extra_costs: r.profit,
      shop_expenses: D.r2(D.sum(D.state.spends.filter(inR).map(x => x.amount))), investor_money_added: D.r2(D.sum(D.state.deposits.filter(inR).map(x => x.amount))) };
  }

  function stockReport(a) {
    const D = DB();
    let list = live(D.state.items);
    if (a.item) {
      const k = D.nk(a.item), hit = list.filter(i => D.nk(i.name).includes(k));
      if (!hit.length) match(list, a.item, 'item');
      list = hit;
    }
    if (a.only_low) list = list.filter(i => i.low > 0 && i.stock <= i.low);
    return { ok: true, count: list.length, stock_value_at_cost: D.totals().stockValue, items: list.slice(0, 60).map(i => ({ name: i.name, kind: i.kind, stock: D.qtyFmt(i.stock) + ' ' + i.unit, price: i.price || undefined, cost: D.r2(i.cost), low: i.low > 0 && i.stock <= i.low || undefined, finished: i.kind === 'product' && i.stock <= 0 || undefined, limit: i.low || undefined })) };
  }

  function peopleReport(a) {
    const D = DB(), kind = kindList(a.kind), list = live(D.state[kind]);
    const meaning = kind === 'customers' ? 'balance above 0 means the customer owes us; below 0 means we hold their advance' : 'balance above 0 means we owe the vendor; below 0 means our advance is with them';
    if (a.name) {
      const x = match(list, a.name, kind === 'customers' ? 'customer' : 'vendor');
      return { ok: true, name: x.name, mobile: x.phone || undefined, balance: x.balance, meaning, family_member: !!x.member || undefined,
        recent: x.ledger.slice(-6).reverse().map(e => ({ date: e.date, what: e.desc, amount: e.amt })) };
    }
    const owing = list.filter(x => Math.abs(x.balance) > 0.005).sort((x, y) => y.balance - x.balance);
    return { ok: true, meaning, total_owed: D.r2(D.sum(owing.filter(x => x.balance > 0).map(x => x.balance))), people: owing.slice(0, 30).map(x => ({ name: x.name, balance: x.balance })) };
  }

  function billList(a) {
    const D = DB(), p = period(a), k = D.nk(a.customer || '');
    const l = D.state.invoices.filter(i => !i.void && i.date >= p[0] && i.date <= p[1] && (!k || D.nk(i.customerName).includes(k)));
    return { ok: true, from: p[0], to: p[1], count: l.length, total: D.r2(D.sum(l.map(i => i.total))), bills: l.slice(-15).reverse().map(i => ({ no: i.no, date: i.date, time: clock(i.ts), customer: i.customerName, total: i.total, method: i.method, items: i.lines.map(x => x.name + ' ' + D.qtyFmt(x.qty) + ' ' + x.unit).join(', ') })) };
  }

  const clock = ts => ts ? new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }) : undefined;
  function customersBought(a) {
    const D = DB(), p = period(a), who = {};
    let unnamed = 0, unnamedTotal = 0;
    D.state.invoices.filter(i => !i.void && i.date >= p[0] && i.date <= p[1]).sort((x, y) => x.ts - y.ts).forEach(i => {
      if (!i.customerId && /^(walk-in customer|customer)$/i.test(i.customerName)) { unnamed++; unnamedTotal += i.total; return; }
      const k = i.customerId || D.nk(i.customerName);
      const c = who[k] || (who[k] = { name: i.customerName, mobile: i.customerPhone || undefined, bills: 0, total: 0, items: [], last_time: '' });
      c.bills++; c.total = D.r2(c.total + i.total); c.last_time = clock(i.ts);
      i.lines.forEach(l => c.items.push(l.name + ' ' + D.qtyFmt(l.qty) + ' ' + l.unit));
    });
    const list = Object.values(who);
    return { ok: true, from: p[0], to: p[1], number_of_customers: list.length, customers: list.slice(0, 60), bills_without_a_name: unnamed, their_total: D.r2(unnamedTotal) };
  }

  function dailyReport(a) {
    const D = DB(), p = period(a), r = D.dayReport(p[0], p[1]);
    const fmt = x => ({ product: x.name, left: x.stock + ' ' + x.unit, limit: x.low || undefined });
    return { ok: true, from: p[0], to: p[1], bills: r.bills, total_sales: r.sales, product_cost: r.cost, extra_costs: r.extra, profit: r.profit,
      finished_products: r.out.map(fmt), almost_finished_products: r.almost.map(fmt), note: 'Almost-finished is shown only for products that have a limit set.' };
  }

  function orderList() {
    const st = DB().state, pend = o => o.status === 'pending';
    return { ok: true,
      from_customers: st.orders.filter(pend).map(o => ({ no: o.no, customer: o.customerName, total: o.total, advance: o.advance, delivery: o.deliveryDate || undefined, items: o.lines.map(l => l.name + ' ' + l.qty + ' ' + l.unit).join(', ') })),
      to_vendors: st.vorders.filter(pend).map(o => ({ no: o.no, vendor: o.vendorName, total: o.total, advance: o.advance })) };
  }

  function fundReport() {
    const D = DB(), st = D.state;
    return Object.assign({ ok: true }, D.fundSummary(), {
      investors: st.investors.map(i => ({ name: i.name, put_in: D.r2(D.sum(st.deposits.filter(x => x.investorId === i.id).map(x => x.amount))) })),
      expense_heads: st.heads.map(h => ({ head: h.name, spent: D.r2(D.sum(st.spends.filter(x => x.headId === h.id).map(x => x.amount))) })) });
  }

  const READ = { sales_report: salesReport, money_report: moneyReport, stock_report: stockReport, people_report: peopleReport, bill_list: billList, customers_bought: customersBought, order_list: orderList, fund_report: fundReport, daily_report: dailyReport };

  /* ---------- preparing an entry ----------
     Each returns { title, rows: [[label, value]], commit() }.
     commit() is first tried on a throw-away copy, so a wrong entry is refused before it is read out. */
  const rows = o => o.filter(r => r[1] !== '' && r[1] != null);
  const money = n => DB().money(n);
  const q = (n, u) => DB().qtyFmt(+n) + ' ' + u;

  function purchaseLines(list) {
    const D = DB();
    return (list || []).map((l, k) => {
      const n = 'Item ' + (k + 1) + (l.name ? ' (' + l.name + ')' : '') + ': ';
      const qty = +l.qty;
      if (!/raw|pack/i.test(l.type || '')) fail(n + 'Ask: raw material or packaging?');
      if (!D.clean(l.name)) fail(n + 'Ask the name');
      if (!(qty > 0)) fail(n + 'Ask the quantity');
      let total = +l.total > 0 ? +l.total : (+l.rate > 0 ? D.r2(+l.rate * qty) : 0);
      if (!(total > 0)) fail(n + 'Ask the price: per unit or the total');
      if (/pack/i.test(l.type || '')) {
        const sameBuy = (list || []).some(x => /raw/i.test(x.type || '') && D.clean(x.name).toLowerCase() === D.clean(l.name).toLowerCase());
        if (!D.findRaw(l.name) && !sameBuy) fail(n + 'Packaging needs a raw material that is already in stock. "' + l.name + '" is not in the stock list. Ask which goods the packet is for, or buy that raw material first');
        if (!(+l.pack_size > 0)) fail(n + 'Ask the size of one packet, for example 500 g');
        if (!D.clean(l.pname)) fail(n + 'Ask the packet name, for example Pouch, Label, Box or Bottle');
        return { type: 'pack', rawName: l.name, size: +l.pack_size, sizeUnit: l.pack_size_unit, pname: D.clean(l.pname), qty, total };
      }
      const old = D.findRaw(l.name), unit = l.unit || (old ? old.unit : '');
      if (!unit) fail(n + 'Ask the unit: kg, g, litre, ml or pcs');
      return { type: 'raw', name: old ? old.name : l.name, unit, qty, total };
    });
  }
  const lineText = l => l.type === 'pack' ? (l.pname ? l.pname + ' · ' : '') + l.rawName + ' packet ' + q(l.size, l.sizeUnit) : l.name;

  const DRAFT = {
    draft_purchase(a) {
      const D = DB(), lines = purchaseLines(a.lines);
      if (!a.nothing_more_bought) fail('Ask: did you buy anything else? Then call again with nothing_more_bought true');
      const vendor = D.clean(a.vendor);
      if (!vendor && !a.from_market) fail('Ask: from which vendor, or from the market?');
      const extras = (a.extras || []).map(e => ({ label: D.clean(e.label) || 'Extra', amount: Math.max(+e.amount || 0, 0) })).filter(e => e.amount > 0);
      if (!extras.length && !a.no_extra_cost) fail('Ask: were there extra costs like transport or food? If none, call again with no_extra_cost true');
      if (a.paid == null || isNaN(+a.paid)) fail('Ask how much was paid now');
      if (!/cash|upi|qr|online|ক্যাশ|নগদ/i.test(a.method || '')) fail('Ask: paid by cash or UPI?');
      const sub = D.r2(D.sum(lines.map(l => l.total))), extra = D.r2(D.sum(extras.map(e => e.amount)));
      const paid = Math.max(+a.paid, 0);
      const d = { from: vendor, lines, paid, extra, extras, method: method(a.method), date: whenOf(a) || undefined };
      return { title: 'Purchase (goes to stock)',
        rows: rows(lines.map(l => [lineText(l), q(l.qty, l.type === 'pack' ? 'pcs' : l.unit) + ' · ' + money(l.total)])
          .concat([['From', vendor || 'Market (Cash)'], ].concat(extras.map(e => ['Extra: ' + e.label, money(e.amount)])).concat([['Extra total', extras.length > 1 ? money(extra) : ''], ['Total', money(sub + extra)], ['Paid', money(paid)], ['Due', sub - paid > 0.005 ? money(sub - paid) : ''], ['Payment', d.method]]))),
        commit: () => { const p = D.purchase(d); return { no: p.no }; } };
    },
    draft_new_item(a) {
      const D = DB(), d = { name: D.clean(a.name), unit: D.UNITS.includes(a.unit) ? a.unit : fail('Ask the unit: kg, g, litre, ml or pcs'), stock: +a.stock || 0, cost: +a.cost || 0, price: +a.price || 0 };
      return { title: 'New item in the stock list', rows: rows([['Name', d.name], ['Stock', q(d.stock, d.unit)], ['Buying price (per ' + d.unit + ')', d.cost ? money(d.cost) : ''], ['Selling price', d.price ? money(d.price) : '']]), commit: () => ({ name: D.addItem(d).name }) };
    },
    draft_stock_correction(a) {
      const D = DB(), it = findItem(a.item), n = +a.new_stock;
      if (!(n >= 0)) fail('Ask the real stock');
      return { title: 'Stock correction', rows: rows([['Item', it.name], ['Before', q(it.stock, it.unit)], ['Will become', q(n, it.unit)], ['Reason', D.clean(a.reason)]]), commit: () => { D.stockAdjust(it.id, n, a.reason); return { name: it.name, stock: n }; } };
    },
    draft_price(a) {
      const D = DB(), it = findItem(a.item), price = +a.price;
      if (!(price > 0)) fail('Ask the new price');
      return { title: 'Price change', rows: [['Item', it.name], ['Old price', money(it.price)], ['New price', money(price)]], commit: () => { D.updateItem(it.id, { name: it.name, price, low: it.low }); return { name: it.name, price }; } };
    },
    draft_packing(a) {
      const D = DB(), raw = match(D.rawItems(), a.raw, 'raw material');
      const groups = D.packGroups(raw.id);
      if (!(a.packs || []).length) fail('Ask which packet size and how many were made');
      const entries = (a.packs || []).map(p => {
        if (!(+p.size > 0)) fail('Ask the packet size');
        if (!(+p.count > 0)) fail('Ask how many ' + p.size + ' ' + p.unit + ' packets were made');
        let key = 0;
        try { key = D.r3(D.conv(+p.size, p.unit, raw.unit)); } catch (e) { fail('Packet size must be in ' + D.compat(raw.unit).join(' or ')); }
        const g = groups.find(x => x.key === key) || fail('No empty packets of ' + p.size + ' ' + p.unit + ' for ' + raw.name + '. Sizes available: ' + (groups.map(x => x.label).join(', ') || 'none, buy packaging first'));
        return { key: g.key, label: g.label, count: +p.count, price: +p.price || 0 };
      });
      if (!a.nothing_more_packed) fail('Ask: was any other size packed too? Then call again with nothing_more_packed true');
      if (a.labour == null && !a.no_labour) fail('Ask: was there a labour cost? If none, call again with no_labour true');
      if (a.extra_cost == null && !a.no_extra_cost) fail('Ask: any other cost like gas? If none, call again with no_extra_cost true');
      const labour = Math.max(+a.labour || 0, 0), extra = Math.max(+a.extra_cost || 0, 0);
      const plan = D.packPlan(raw.id, entries, extra, labour);
      if (plan.short.length) fail('Not enough stock: ' + plan.short.map(s => s.name + ' need ' + s.need + ' have ' + s.have).join('; '));
      return { title: 'Packing', rows: rows([['Raw material', raw.name + ' · ' + q(plan.rawNeed, raw.unit) + ' needed']].concat(entries.map(e => [e.label + ' packets', e.count + ' pcs' + (e.price ? ' · price ' + money(e.price) : '')])).concat([['Labour cost', labour ? money(labour) : ''], ['Other cost', extra ? money(extra) : ''], ['Cost per packet', plan.rows.map(r => r.group.label + ' ' + money(r.cost)).join(', ')], ['Total cost', money(plan.totalCost)]])),
        commit: () => { D.pack({ rawId: raw.id, entries, labour, extra }); return { raw: raw.name }; } };
    },
    draft_person(a) {
      const D = DB(), kind = kindList(a.kind), name = D.clean(a.name), ph = a.mobile ? D.digits(a.mobile) : '';
      if (a.mobile && ph.length !== 10) fail('Mobile number must be 10 digits');
      const same = live(D.state[kind]).find(x => D.nk(x.name) === D.nk(name) || (ph && D.digits(x.phone) === ph));
      if (same) fail('Already saved: ' + same.name + ' ' + (same.phone || ''));
      return { title: kind === 'customers' ? 'New customer' : 'New vendor', rows: rows([['Name', name], ['Mobile', ph], ['Address', D.clean(a.address)]]), commit: () => ({ name: D.addPerson(kind, { name, phone: ph, address: a.address }).name }) };
    },
    draft_payment(a) {
      const D = DB(), kind = kindList(a.kind), cust = kind === 'customers';
      const x = match(live(D.state[kind]), a.name, cust ? 'customer' : 'vendor'), amt = D.r2(+a.amount), m = method(a.method);
      if (!(amt > 0)) fail('Ask the amount');
      return { title: cust ? 'Customer payment received' : 'Payment to vendor', rows: rows([['Name', x.name], ['Amount', money(amt)], ['Payment', m], ['Type', a.advance ? 'Advance' : ''], ['Old balance', money(x.balance)], ['New balance', money(x.balance - amt)]]),
        commit: () => ({ name: x.name, balance: D.payment(kind, x.id, amt, m, '', !!a.advance).balance }) };
    },
    draft_expense(a) {
      const D = DB(), head = match(D.state.heads, a.head, 'expense head'), source = /pocket|own|নিজ/i.test(a.source || '') ? 'pocket' : 'fund';
      const d = { headId: head.id, work: D.clean(a.work), who: a.who, amount: +a.amount, source, method: method(a.method), date: whenOf(a) || undefined };
      return { title: 'Shop expense', rows: rows([['Head', head.name], ['Work', d.work], ['To whom', D.clean(a.who)], ['Amount', money(d.amount)], ['Which money', source === 'fund' ? 'Investor fund' : 'Own pocket'], ['Payment', d.method]]), commit: () => ({ amount: D.addSpend(d).amount }) };
    },
    draft_investment(a) {
      const D = DB(), name = D.clean(a.investor), old = D.state.investors.find(i => D.nk(i.name) === D.nk(name)), amt = +a.amount, m = method(a.method);
      if (!name) fail('Ask the investor name');
      return { title: 'Investor money', rows: rows([['Name', name + (old ? '' : ' (new)')], ['Amount', money(amt)], ['Payment', m]]),
        commit: () => { if (!(amt > 0)) fail('Ask the amount'); const inv = old || D.addInvestor({ name }); D.addDeposit({ investorId: inv.id, amount: amt, method: m, date: whenOf(a) || undefined }); return { name: inv.name }; } };
    },
    draft_order(a) {
      const D = DB(), c = match(live(D.state.customers), a.customer, 'customer'), m = method(a.method);
      const lines = (a.lines || []).map(l => { const it = findItem(l.item), unit = l.unit || it.unit; try { D.conv(1, unit, it.unit); } catch (e) { fail(it.name + ' is counted in ' + it.unit); } const rate = +l.rate > 0 ? +l.rate : (unit === it.unit ? it.price : 0); if (!(rate > 0)) fail('Ask the price of ' + it.name + ' per ' + unit); return { itemId: it.id, name: it.name, qty: +l.qty, unit, rate }; });
      const total = D.r2(D.sum(lines.map(l => l.qty * l.rate))), advance = Math.max(+a.advance || 0, 0);
      const d = { customerId: c.id, lines, advance, method: m, deliveryDate: isDate(a.delivery_date) ? a.delivery_date : '' };
      return { title: 'Customer pre-order', rows: rows([['Customer', c.name]].concat(lines.map(l => [l.name, q(l.qty, l.unit) + ' × ' + money(l.rate)])).concat([['Total', money(total)], ['Advance', money(advance)], ['Delivery', d.deliveryDate]])), commit: () => ({ no: D.order(d).no }) };
    },
    draft_vendor_order(a) {
      const D = DB(), vendor = D.clean(a.vendor), advance = Math.max(+a.advance || 0, 0);
      const lines = (a.lines || []).map(l => ({ type: 'raw', name: D.clean(l.name), unit: l.unit, qty: +l.qty, total: +l.total || 0 }));
      const d = { vendor, lines, advance, method: method(a.method) };
      return { title: 'Pre-order to vendor', rows: rows([['Vendor', vendor]].concat(lines.map(l => [l.name, q(l.qty, l.unit) + (l.total ? ' · ' + money(l.total) : '')])).concat([['Advance', money(advance)]])), commit: () => ({ no: D.vendorOrder(d).no }) };
    }
  };

  /* ---- finding the one thing to change or delete. Never guesses between two. ---- */
  const digitsOf = s => String(s || '').replace(/\D/g, '');
  function pickBill(a) {
    const D = DB();
    let l = D.state.invoices.slice().sort((x, y) => x.ts - y.ts);
    const n = digitsOf(a.bill_no);
    if (n) l = l.filter(i => +digitsOf(i.no) === +n);
    if (a.customer) { const k = D.nk(a.customer); l = l.filter(i => D.nk(i.customerName).includes(k)); }
    if (/^\d{4}-\d{2}-\d{2}$/.test(a.date || '')) l = l.filter(i => i.date === a.date);
    if (!n && !a.customer && !a.date && !a.last) fail('Ask which bill: the bill number, or the customer name');
    if (a.last && !n && !a.customer && !a.date) l = l.slice(-1);
    if (!l.length) fail('No such bill found');
    if (l.length > 1) fail('More than one bill matches. Ask which one: ' + l.slice(-8).map(i => i.no + ' ' + i.customerName + ' ' + i.date + ' ' + money(i.total)).join('; '));
    return l[0];
  }
  const billRows = i => [['Bill number', i.no], ['Customer', i.customerName], ['Date', i.date], ['Item', i.lines.map(l => l.name + ' ' + q(l.qty, l.unit)).join(', ')], ['Total', money(i.total)], ['Status', i.void ? 'Already cancelled' : '']];
  Object.assign(DRAFT, {
    draft_low_limit(a) {
      const D = DB(), it = findItem(a.item), n = Math.max(+a.limit || 0, 0);
      return { title: 'Low-stock limit', rows: rows([['Product', it.name], ['Stock now', q(it.stock, it.rawId ? 'pcs' : it.unit)], ['Old limit', it.low ? q(it.low, it.rawId ? 'pcs' : it.unit) : 'None'], ['New limit', n ? q(n, it.rawId ? 'pcs' : it.unit) : 'Limit will be removed']]), commit: () => { D.setLow(it.id, n); return { name: it.name, limit: n }; } };
    },
    draft_discount_bill(a) {
      const D = DB(), inv = pickBill(a);
      if (inv.void) fail('This bill is cancelled');
      const amt = +a.amount > 0 ? +a.amount : (+a.percent > 0 ? D.r2(inv.subtotal * +a.percent / 100) : 0);
      if (!(amt > 0)) fail('Ask the discount: an amount or a percent');
      const disc = D.r2(Math.min(amt, inv.subtotal)), total = D.r2(inv.subtotal - disc);
      if (total < inv.paid - 0.005 && inv.customerId) fail('This bill is already paid ' + money(inv.paid) + ', more than the new total ' + money(total) + '. Cancel and make the bill again.');
      return { title: 'Discount on bill', rows: rows(billRows(inv).concat([['Old discount', inv.discount ? money(inv.discount) : ''], ['New discount', money(disc)], ['New total', money(total)]])),
        commit: () => { D.discountInvoice(inv.id, disc); return { bill: inv.no, new_total: total }; } };
    },
    draft_cancel_bill(a) {
      const D = DB(), inv = pickBill(a);
      if (inv.void) fail('This bill is already cancelled');
      return { title: 'Cancel bill', rows: billRows(inv).concat([['What will happen', 'The bill list will show "cancelled", stock comes back' + (inv.paid > 0 ? ', ' + money(inv.paid) + ' will be counted as refunded' : '')]]), commit: () => { D.voidInvoice(inv.id); return { bill: inv.no }; } };
    },
    draft_delete_bill(a) {
      const D = DB(), inv = pickBill(a);
      return { title: 'Delete bill', rows: billRows(inv).concat([['What will happen', 'The bill will be deleted completely and cannot be brought back. ' + (inv.void ? '' : 'Stock comes back and the customer balance is corrected.')]]), commit: () => { D.deleteInvoice(inv.id); return { bill: inv.no }; } };
    },
    draft_delete_item(a) {
      const D = DB(), it = findItem(a.item), kids = it.kind === 'raw' ? live(D.state.items).filter(x => x.rawId === it.id) : [];
      return { title: 'Delete item from stock', rows: rows([['Item', it.name], ['Stock now', q(it.stock, it.unit)], ['Goes along', kids.map(x => x.name).join(', ')], ['What will happen', 'It is removed from the stock list. Old bills stay correct.']]), commit: () => { D.removeItem(it.id); return { name: it.name }; } };
    },
    draft_delete_person(a) {
      const D = DB(), kind = kindList(a.kind), x = match(live(D.state[kind]), a.name, kind === 'customers' ? 'customer' : 'vendor');
      return { title: kind === 'customers' ? 'Delete customer' : 'Delete vendor', rows: rows([['Name', x.name], ['Mobile', x.phone], ['Balance', money(x.balance)], ['What will happen', 'It is removed from the list']]), commit: () => { D.removePerson(kind, x.id); return { name: x.name }; } };
    },
    draft_delete_expense(a) {
      const D = DB(), st = D.state;
      let l = st.spends.slice().sort((x, y) => x.ts - y.ts);
      if (a.work) { const k = D.nk(a.work); l = l.filter(x => D.nk(x.work).includes(k)); }
      if (a.head) { const h = match(st.heads, a.head, 'expense head'); l = l.filter(x => x.headId === h.id); }
      if (+a.amount > 0) l = l.filter(x => Math.abs(x.amount - +a.amount) < 0.005);
      if (!a.work && !a.head && !(+a.amount > 0) && !a.last) fail('Ask which expense: what it was for, or the amount');
      if (a.last && !a.work && !a.head && !(+a.amount > 0)) l = l.slice(-1);
      if (!l.length) fail('No such expense entry');
      const hn = x => (st.heads.find(h => h.id === x.headId) || {}).name;
      if (l.length > 1) fail('More than one entry matches. Ask which one: ' + l.slice(-8).map(x => x.date + ' ' + hn(x) + ' ' + x.work + ' ' + money(x.amount)).join('; '));
      const x = l[0];
      return { title: 'Delete expense entry', rows: rows([['Head', hn(x)], ['Work', x.work], ['To whom', x.who], ['Amount', money(x.amount)], ['Date', x.date], ['What will happen', 'The entry is deleted and cannot be brought back']]), commit: () => { D.deleteSpend(x.id); return { amount: x.amount }; } };
    },
    draft_delete_purchase(a) {
      const D = DB(), st = D.state;
      let l = st.purchases.slice().sort((x, y) => x.ts - y.ts);
      const n = digitsOf(a.purchase_no);
      if (n) l = l.filter(p => +digitsOf(p.no) === +n);
      else if (a.last) l = l.slice(-1);
      else fail('Ask which purchase: the purchase number, or the latest');
      if (!l.length) fail('No such purchase');
      if (l.length > 1) fail('More than one purchase matches. Ask the number: ' + l.slice(-8).map(p => p.no + ' ' + p.date + ' ' + money(p.total)).join('; '));
      const p = l[0];
      return { title: 'Delete purchase entry', rows: rows([['Number', p.no], ['Date', p.date], ['From', p.vendorName], ['Item', p.lines.map(x => x.name + ' ' + q(x.qty, x.unit || 'pcs')).join(', ')], ['Total', money(p.total)], ['What will happen', 'The goods of this purchase are removed from stock and cannot be brought back']]), commit: () => { D.deletePurchase(p.id); return { no: p.no }; } };
    },
    draft_undo_packing(a) {
      const D = DB(), raw = match(D.rawItems(), a.raw, 'raw material');
      const b = D.state.batches.filter(x => x.rawId === raw.id).sort((x, y) => y.ts - x.ts)[0];
      if (!b) fail('No packing found for ' + raw.name);
      return { title: 'Undo last packing', rows: rows([['Raw material', raw.name], ['Date', b.date], ['Packets made', b.entries.map(e => e.count + ' pcs ' + e.name).join(', ')], ['What will happen', 'Those packets leave stock, the raw material and empty pouches come back']]), commit: () => { D.undoBatch(b.id); return { raw: raw.name }; } };
    },
    draft_teach(a) {
      const D = DB(), t = D.clean(a.note);
      return { title: 'Teach the assistant something new', rows: [['Line', t], ['What will happen', 'From now I will follow this in everything']], commit: () => ({ saved: D.addNote(t) }) };
    },
    draft_forget_teaching(a) {
      const D = DB(), l = (D.state.settings.asstNotes || []), k = D.nk(a.text || '');
      const hit = l.map((t, i) => ({ t, i })).filter(x => k && D.nk(x.t).includes(k));
      if (!hit.length) fail('No taught line has these words. Taught lines: ' + (l.join(' | ') || 'none'));
      if (hit.length > 1) fail('More than one line matches. Ask which: ' + hit.map(x => x.t).join(' | '));
      return { title: 'Forget a taught line', rows: [['Line', hit[0].t]], commit: () => { D.removeNote(hit[0].i); return { removed: hit[0].t }; } };
    }
  });

  /* a customer or vendor, for sending a report */
  function person(name) {
    const D = DB();
    const all = live(D.state.customers).map(x => Object.assign({ kind: 'customer' }, x)).concat(live(D.state.vendors).map(x => Object.assign({ kind: 'vendor' }, x)));
    return match(all, name, 'person');
  }

  /* the day a record gets: today and the time right now, unless the shopkeeper named another day */
  function whenOf(a) {
    const D = DB(), s = a && a.date ? String(a.date).trim() : '';
    if (!s) return '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(new Date(s + 'T00:00:00').getTime())) fail('The date must be YYYY-MM-DD. Ask the day again');
    if (s > D.today()) fail('That day has not come yet. Ask again');
    return s;
  }
  const whenText = date => { const t = new Date(); const tm = t.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }); return date && date !== DB().today() ? new Date(date + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) + ', ' + tm : 'Today, ' + tm + ' (now)'; };
  function prepare(name, args) {
    const date = whenOf(args);
    const d = DRAFT[name](args || {});
    if (d.rows && !/^draft_(cancel|delete|undo|discount)/.test(name)) d.rows.push(['Date and time', whenText(date)]);
    DB().dryRun(d.commit);
    if (/^draft_(cancel_bill|delete_|undo_packing)/.test(name)) d.danger = true; // needs the PIN on screen
    return d;
  }
  const look = (name, args) => READ[name](args || {});

  /* did the shopkeeper really say yes? */
  const YES = ['হ্যাঁ', 'হ্যা', 'হাঁ', 'হা', 'হুম', 'জি', 'জ্বি', 'ঠিক', 'ঠিকাছে', 'সেভ', 'আচ্ছা', 'ওকে', 'রাখো', 'কনফার্ম', 'yes', 'yeah', 'ok', 'okay', 'save', 'confirm', 'haan', 'han', 'ha', 'ji', 'हाँ', 'हां', 'हा', 'जी', 'ठीक', 'सेव', 'अच्छा'];
  const NO = ['না', 'নাহ', 'নয়', 'বাতিল', 'থাক', 'থামো', 'দাঁড়াও', 'ভুল', 'বদলাও', 'নেই', 'no', 'not', 'cancel', 'wrong', 'stop', 'नहीं', 'नही', 'मत', 'गलत'];
  function saidYes(text) {
    const w = String(text || '').normalize('NFC').toLowerCase().split(/[\s,.!?।"'-]+/).filter(Boolean);
    const has = list => w.some(x => list.some(y => y.normalize('NFC') === x));
    return has(YES) && !has(NO);
  }

  const Asst = { TOOLS, has: n => NAMES.has(n), reads: n => n in READ, drafts: n => n in DRAFT, look, prepare, saidYes, person };
  if (typeof module !== 'undefined' && module.exports) module.exports = Asst;
  else root.Asst = Asst;
})(typeof window !== 'undefined' ? window : globalThis);
