/* Business statement as a PDF, laid out like a bank statement. */
(function (root) {
  'use strict';
  const W = 1240, H = 1754, P = 70, F = 'system-ui, Roboto, Arial, sans-serif';

  function data(from, to) {
    const D = root.DB, st = D.state;
    const inv = st.invoices.filter(i => !i.void && i.date >= from && i.date <= to).sort((a, b) => a.ts - b.ts);
    const r = D.report(from, to), cf = D.cashFlow(from, to);
    if (from === '0000-01-01') from = inv.map(i => i.date).concat(cf.ins, cf.outs).map(x => x.date || x).sort()[0] || D.today();
    if (to === '9999-12-31') to = D.today();
    const rows = cf.ins.map(x => Object.assign({ in: x.amt, out: 0 }, x)).concat(cf.outs.map(x => Object.assign({ in: 0, out: x.amt }, x)))
      .sort((a, b) => a.date.localeCompare(b.date) || a.ts - b.ts);
    let bal = 0;
    rows.forEach(x => { bal = D.r2(bal + x.in - x.out); x.bal = bal; });
    const items = {};
    inv.forEach(i => i.lines.forEach(l => {
      const it = D.item(l.itemId), k = it ? it.id : l.name + '|' + l.unit;
      const o = items[k] || (items[k] = { name: l.name, unit: it ? it.unit : l.unit, qty: 0, amount: 0, profit: 0 });
      const net = i.subtotal > 0 ? l.amount * i.total / i.subtotal : l.amount;
      o.qty += it ? l.qtyBase : l.qty; o.amount += net; o.profit += net - l.cost;
    }));
    return { from, to, r, rows, inv, net: bal, items: Object.values(items).sort((a, b) => b.amount - a.amount) };
  }

  function draw(d) {
    const D = root.DB, s = D.state.settings, pages = [];
    let x, y;
    const money = n => D.money(n);
    const day = t => t.split('-').reverse().join('-');
    const text = (t, px, py, size, bold, color, right, max) => {
      x.font = (bold ? 'bold ' : '') + size + 'px ' + F; x.fillStyle = color || '#111'; x.textAlign = right ? 'right' : 'left';
      t = String(t);
      if (max && x.measureText(t).width > max) { while (t.length > 1 && x.measureText(t + '…').width > max) t = t.slice(0, -1); t += '…'; }
      x.fillText(t, px, py);
    };
    function page() {
      const c = document.createElement('canvas'); c.width = W; c.height = H; pages.push(c); x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
      x.fillStyle = '#00552c'; x.fillRect(0, 0, W, 150); x.fillStyle = '#eec32f'; x.fillRect(0, 150, W, 6);
      text(s.name, P, 68, 40, true, '#fff', false, 700);
      text([s.address, s.phone ? 'Ph: ' + s.phone : ''].filter(Boolean).join(' · '), P, 112, 20, false, '#fff', false, 750);
      text('BUSINESS STATEMENT', W - P, 68, 28, true, '#fff', true);
      text(day(d.from) + ' to ' + day(d.to), W - P, 112, 22, false, '#fff', true);
      y = 210;
    }
    /* cols: [label, width, right?] */
    function table(title, cols, rows) {
      const head = () => {
        let px = P;
        x.fillStyle = '#e4f2ea'; x.fillRect(P, y, W - P * 2, 40);
        cols.forEach(c => { text(c[0], c[2] ? px + c[1] - 8 : px + 8, y + 27, 19, true, '#00552c', c[2]); px += c[1]; });
        y += 40;
      };
      if (y > H - 260) page();
      text(title, P, y + 30, 26, true); y += 48; head();
      if (!rows.length) { text('No entries in this period', P + 8, y + 30, 20, false, '#777'); y += 46; }
      rows.forEach(row => {
        if (y > H - 130) { page(); head(); }
        let px = P;
        cols.forEach((c, i) => { text(row[i], c[2] ? px + c[1] - 8 : px + 8, y + 26, 19, false, '#111', c[2], c[1] - 16); px += c[1]; });
        x.fillStyle = '#e5e5e5'; x.fillRect(P, y + 39, W - P * 2, 1);
        y += 40;
      });
      y += 24;
    }
    page();
    [['Sales', money(d.r.sales)], ['Bills', d.r.bills], ['Profit', money(d.r.profit)], ['Money received', money(d.r.cashIn)], ['Money paid', money(d.r.cashOut)], ['Net (received − paid)', money(d.net)]]
      .forEach((a, i) => { const px = P + (i % 3) * 367, py = y + Math.floor(i / 3) * 92; x.fillStyle = '#f4f7f5'; x.fillRect(px, py, 355, 80); text(a[0], px + 16, py + 30, 19, false, '#666'); text(a[1], px + 16, py + 66, 30, true, '#111', false, 320); });
    y += 200;
    table('Money in and out', [['Date', 140], ['Particulars', 480], ['In', 160, 1], ['Out', 160, 1], ['Balance', 160, 1]],
      d.rows.map(e => [day(e.date), e.who + ' · ' + e.what + (e.method ? ' · ' + e.method : ''), e.in ? money(e.in) : '', e.out ? money(e.out) : '', money(e.bal)]));
    table('Product wise sales', [['Product', 560], ['Quantity', 180, 1], ['Sales', 180, 1], ['Profit', 180, 1]],
      d.items.map(i => [i.name, D.qtyFmt(i.qty) + ' ' + i.unit, money(i.amount), money(i.profit)]));
    table('Bills', [['Date', 140], ['Time', 130], ['Bill no', 150], ['Customer', 360], ['Total', 160, 1], ['Paid', 160, 1]],
      d.inv.map(i => [day(i.date), i.ts ? new Date(i.ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }) : '', i.no, i.customerName, money(i.total), money(i.paid)]));
    pages.forEach((c, i) => { x = c.getContext('2d'); text('Page ' + (i + 1) + ' of ' + pages.length, W - P, H - 50, 18, false, '#777', true); });
    return pages;
  }

  function make(from, to) {
    const d = data(from, to);
    const jp = draw(d).map(p => { const bin = atob(p.toDataURL('image/jpeg', 0.92).split(',')[1]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return { w: p.width, h: p.height, jpeg: u }; });
    return { bytes: root.makePdf(jp, 'Statement ' + d.from + ' to ' + d.to), pages: jp.length, name: 'ECOLaver-Business-Statement-' + d.from + '-to-' + d.to + '.pdf', from: d.from, to: d.to };
  }
  root.ReportPdf = { make, data };
})(window);
