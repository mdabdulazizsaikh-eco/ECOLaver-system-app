/* Business statement as a PDF, laid out like a bank statement. */
(function (root) {
  'use strict';
  const W = 1240, H = 1754, P = 70, F = 'system-ui, Roboto, Arial, sans-serif';

  function data(from, to) {
    const D = root.DB;
    const r = D.dayReport(from, to);
    if (from === '0000-01-01') from = r.lines.map(x => x.date).concat(r.extras.map(x => x.date)).sort()[0] || D.today();
    if (to === '9999-12-31') to = D.today();
    return Object.assign(r, { from, to });
  }

  function draw(d, kind) {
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
      text(kind === 'custom' ? d.title : kind === 'raw' ? 'RAW MATERIAL STOCK' : kind === 'product' ? 'PRODUCT STOCK' : 'SHOP REPORT', W - P, 68, 28, true, '#fff', true);
      text(kind === 'custom' ? d.sub : kind ? 'As on ' + day(D.today()) : day(d.from) + ' to ' + day(d.to), W - P, 112, 22, false, '#fff', true);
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
        const bold = row.bold, cells = row.bold ? row.cells : row;
        if (bold) { x.fillStyle = '#f4f7f5'; x.fillRect(P, y, W - P * 2, 40); }
        cols.forEach((c, i) => { text(cells[i], c[2] ? px + c[1] - 8 : px + 8, y + 26, 19, !!bold, '#111', c[2], c[1] - 16); px += c[1]; });
        x.fillStyle = '#e5e5e5'; x.fillRect(P, y + 39, W - P * 2, 1);
        y += 40;
      });
      y += 24;
    }
    page();
    const qf = n => D.qtyFmt(n);
    const time = ts => ts ? new Date(ts).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true }) : '';
    if (kind === 'custom') {
      d.blocks.forEach(b => { if (b.note) { text(b.note, P, y + 10, 19, !!b.bold, b.color || '#555', false, 1100); y += 36; } else table(b.title, b.cols, b.rows); });
    } else if (kind === 'raw') {
      const rows = d.raw.map(i => [i.name, i.kind === 'raw' ? 'Raw material' : 'Packaging / sticker', qf(i.stock) + ' ' + i.unit, money(i.cost), money(i.worth)]);
      table('Raw material, packaging and stickers', [['Name', 400], ['Type', 220], ['In stock', 180, 1], ['Cost each', 150, 1], ['Worth', 150, 1]], rows.concat([{ bold: 1, cells: ['Total worth', '', '', '', money(D.r2(D.sum(d.raw.map(i => i.worth))))] }]));
    } else if (kind === 'product') {
      const cats = {};
      d.products.forEach(i => (cats[i.category] = cats[i.category] || []).push(i));
      Object.keys(cats).forEach(c => table(c, [['Product', 420], ['In stock', 200, 1], ['Almost-finished limit', 200, 1], ['Status', 140], ['Price', 140, 1]],
        cats[c].map(i => [i.name, qf(i.stock) + ' ' + i.unit, i.low ? qf(i.low) + ' ' + i.unit : '', i.state === 'out' ? 'FINISHED' : i.state === 'almost' ? 'Almost' : '', i.price ? money(i.price) : ''])));
      if (!d.products.length) table('Products', [['Product', 1100]], []);
    } else {
      [['Total sales', money(d.sales)], ['Product cost', money(d.cost)], ['Extra costs', money(d.extra)], ['Profit', money(d.profit)]]
        .forEach((a, i) => { const px = P + (i % 2) * 552, py = y + Math.floor(i / 2) * 100; x.fillStyle = i === 3 ? '#e4f2ea' : '#f4f7f5'; x.fillRect(px, py, 540, 88); text(a[0], px + 16, py + 32, 20, false, '#666'); text(a[1], px + 16, py + 72, 36, true, i === 3 && d.profit < 0 ? '#b00020' : '#111', false, 500); });
      y += 220;
      text('Product cost = raw material, trip, packaging, sticker and packing labour of the sold packets.', P, y, 17, false, '#777', false, 1100); y += 26;
      text('Extra costs = food, fare, labour and other costs written in the notebook.', P, y, 17, false, '#777', false, 1100); y += 34;
      table('Extra costs', [['Date', 140], ['Head', 220], ['Work', 380], ['Paid to', 200], ['Amount', 160, 1]], d.extras.map(e => [day(e.date), e.head, e.work, e.who, money(e.amount)]).concat(d.extras.length ? [{ bold: 1, cells: ['Total', '', '', '', money(d.extra)] }] : []));
      const sv = x => qf(x.stock) + ' ' + x.unit;
      table('Stock-out: finished products', [['Category', 300], ['Product', 520], ['In stock', 280, 1]], d.out.map(x => [x.category, x.name, sv(x)]));
      if (d.almost.length) table('Almost finished', [['Category', 300], ['Product', 520], ['Left', 280, 1]], d.almost.map(x => [x.category, x.name, sv(x)]));
      const cats = {};
      d.products.forEach(i => (cats[i.category] = cats[i.category] || []).push(i));
      table('Current stock: Products', [['Category', 300], ['Product', 520], ['In stock', 280, 1]], d.products.map(i => [i.category, i.name, sv(i)]));
      table('Current stock: Raw material (with packaging and stickers)', [['Name', 520], ['Type', 300], ['In stock', 280, 1]], d.raw.map(i => [i.name, i.kind === 'raw' ? 'Raw material' : 'Packaging / sticker', qf(i.stock) + ' ' + i.unit]));
      table('All bills', [['Date', 120], ['Time', 110], ['Customer', 210], ['Bill no', 110], ['Product', 260], ['Qty', 110, 1], ['Rate', 90, 1], ['Bill total', 90, 1]],
        d.lines.map(l => [day(l.date), time(l.ts), l.customer, l.no, l.product, qf(l.qty) + ' ' + l.unit, money(l.rate), l.total == null ? '' : money(l.total)]).concat([{ bold: 1, cells: ['Sub-total', '', d.bills + (d.bills === 1 ? ' bill' : ' bills'), '', '', '', '', money(d.billsTotal)] }]));
    }
    pages.forEach((c, i) => { x = c.getContext('2d'); text('Page ' + (i + 1) + ' of ' + pages.length, W - P, H - 50, 18, false, '#777', true); });
    return pages;
  }

  const D0 = () => root.DB;
  function make(from, to, kind) {
    const d = data(kind ? '0000-01-01' : from, kind ? '9999-12-31' : to);
    const jp = draw(d, kind).map(p => { const bin = atob(p.toDataURL('image/jpeg', 0.92).split(',')[1]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return { w: p.width, h: p.height, jpeg: u }; });
    const label = kind === 'raw' ? 'Raw-Material-Stock-' + D0().today() : kind === 'product' ? 'Product-Stock-' + D0().today() : 'Report-' + d.from + '-to-' + d.to;
    return { bytes: root.makePdf(jp, (kind ? 'Stock ' : 'Report ') + d.from + ' to ' + d.to), pages: jp.length, name: 'ECOLaver-' + label + '.pdf', from: d.from, to: d.to };
  }
  function custom(title, sub, blocks, fname) {
    const jp = draw({ title, sub, blocks }, 'custom').map(p => { const bin = atob(p.toDataURL('image/jpeg', 0.92).split(',')[1]), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return { w: p.width, h: p.height, jpeg: u }; });
    return { bytes: root.makePdf(jp, title), pages: jp.length, name: 'ECOLaver-' + fname + '.pdf' };
  }
  root.ReportPdf = { make, data, custom };
})(window);
