/**
 * Flagship Solar — stock count
 * ==================================================================
 * A separate file so it cannot break timesheets or prices.
 *
 * TO INSTALL
 *   1. Apps Script > + > Script, name it  Stock
 *   2. Paste this whole file in.
 *   3. In Code.gs, inside doGet(), just above the last
 *        return out_({ ok: false, error: 'unknown action' });
 *      add:
 *        var sg = stockGet_(p, body); if (sg) return sg;
 *   4. In Code.gs, inside doPost(), just above its last
 *        return out_({ ok: false, error: 'unknown action' });
 *      add:
 *        var sp = stockPost_(body); if (sp) return sp;
 *   5. Run  setupStock()  once. It builds the tab and loads the list.
 *   6. Deploy > Manage deployments > pencil > New version > Deploy.
 *
 * HOW THE COUNT WORKS
 *   Three places hold stock: Store, GWM, NP200. Whoever counts picks
 *   one place and counts only that. The app sends back that column
 *   alone, so four people can count four places at the same time
 *   without writing over each other. Total is a formula in the sheet.
 * ==================================================================
 */

var STOCK_SHEET = 'Stock';
var STOCK_COUNT_SHEET = 'Stock_Counts';
var STOCK_PLACES = ['Store', 'GWM', 'NP200'];
var STOCK_HEAD = ['Item', 'Category', 'Unit', 'Last Price',
                  'Store', 'GWM', 'NP200', 'Total', 'Counted', 'By'];
var FLAGSHIP_STOCK_SPREADSHEET_ID_ = '1KGZcDpGcQyiXMHejenZWYDvxaYIR8_LjXTIPQ52171o';

function flagshipStockSpreadsheet_() {
  return qaSheets_.openById(FLAGSHIP_STOCK_SPREADSHEET_ID_);
}

function stockSheet_() {
  var ss = flagshipStockSpreadsheet_();
  var sh = ss.getSheetByName(STOCK_SHEET) || ss.insertSheet(STOCK_SHEET);
  if (sh.getLastRow() < 1) {
    sh.getRange(1, 1, 1, STOCK_HEAD.length).setValues([STOCK_HEAD]);
    sh.getRange(1, 1, 1, STOCK_HEAD.length)
      .setFontWeight('bold').setBackground('#1F4E79').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  }
  return sh;
}

/* Kept short and in the order you walk the shelves. */
var STOCK_CATS = ['Wire & Cable', 'Conduit & Trunking', 'DB & Enclosures',
                  'Breakers', 'PV & DC', 'Lugs & Ferrules', 'Roof Structure',
                  'Plumbing', 'Consumable', 'Tools', 'Other'];

/* ================= setup ================= */

function setupStock() {
  var ss = flagshipStockSpreadsheet_();
  var sh = ss.getSheetByName(STOCK_SHEET) || ss.insertSheet(STOCK_SHEET);

  sh.getRange(1, 1, 1, STOCK_HEAD.length).setValues([STOCK_HEAD])
    .setFontWeight('bold').setBackground('#1F4E79').setFontColor('#FFFFFF');
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 280);
  sh.setColumnWidth(2, 150);

  if (sh.getLastRow() < 2) seedStock_();
  stockTotals_();
  log_('system', 'setupStock', sh.getLastRow() - 1 + ' items', '', '');
  return 'Stock tab ready: ' + (sh.getLastRow() - 1) + ' items.';
}

/** Total column is a formula so the sheet stays readable on its own. */
function stockTotals_() {
  var sh = stockSheet_();
  var n = sh.getLastRow() - 1;
  if (n < 1) return;
  var f = [];
  for (var i = 0; i < n; i++) f.push(['=SUM(E' + (i + 2) + ':G' + (i + 2) + ')']);
  sh.getRange(2, 8, n, 1).setFormulas(f);
}

/* ================= reading ================= */

function stockRows_() {
  var sh = stockSheet_();
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var v = sh.getRange(2, 1, n, STOCK_HEAD.length).getValues();
  var out = [];
  for (var i = 0; i < v.length; i++) {
    var name = String(v[i][0] || '').trim();
    if (!name) continue;
    out.push({
      row: i + 2,
      item: name,
      category: String(v[i][1] || 'Other'),
      unit: String(v[i][2] || ''),
      price: Number(v[i][3]) || 0,
      Store: Number(v[i][4]) || 0,
      GWM: Number(v[i][5]) || 0,
      NP200: Number(v[i][6]) || 0,
      total: (Number(v[i][4]) || 0) + (Number(v[i][5]) || 0) + (Number(v[i][6]) || 0),
      counted: v[i][8] ? dateStr_(v[i][8]) : '',
      by: String(v[i][9] || '')
    });
  }
  return stockDisplayRows_(out);
}
// Presentation metadata never changes stock keys, quantities, or count history.
function stockDisplayRows_(rows){
  var sh=flagshipStockSpreadsheet_().getSheetByName('Stock_Item_Display'),m=Object.create(null);
  if(sh&&sh.getLastRow()>1)sh.getRange(2,1,sh.getLastRow()-1,3).getValues().forEach(function(r){
    var n=String(r[1]||'').trim(),o=Number(r[2]);if(r[0]&&n&&r[2]!==''&&isFinite(o)&&o>=0)m[String(r[0])]=[n,o];
  });
  rows.forEach(function(r,i){
    var k=r.item.trim().toLowerCase(),x=m[r.item];
    r.description=x?x[0]:k==='roof screws'?'Tek Screws':k==='roof screws wood'?'Roof Screws Wood':r.item;
    if(k==='roof screws wood')r.category='Roof Structure';
    r.displayOrder=x?x[1]:rows.length+i;
  });
  rows.sort(function(a,b){return a.displayOrder-b.displayOrder||a.row-b.row;});
  var a=rows.findIndex(function(r){return r.item.toLowerCase()==='roof screws';});
  var b=rows.findIndex(function(r){return r.item.toLowerCase()==='roof screws wood';});
  if(a>=0&&b>=0&&!m[rows[b].item]){
    var w=rows.splice(b,1)[0];a=rows.findIndex(function(r){return r.item.toLowerCase()==='roof screws';});rows.splice(a+1,0,w);
  }
  rows.forEach(function(r,i){r.displayOrder=i;});
  return rows;
}
function stockDisplayRevision_(rows){
  return JSON.stringify(rows.map(function(r){return [r.item,r.description];}));
}
// The legacy POST router holds the script lock for the entire request.
function stockDisplaySave_(user,items,revision){
  if(!permissionAllowed_(user,'Flagship Solar','stock.manage'))throw Error('Permission denied');
  var rows=stockRows_(),keys=Object.create(null),names=Object.create(null);
  if(revision!==stockDisplayRevision_(rows))throw Error('Stock list or descriptions changed; close the editor and refresh first.');
  rows.forEach(function(r){keys[r.item]=true;});
  if(!Array.isArray(items)||items.length!==rows.length)throw Error('Stock list changed; refresh first');
  var values=items.map(function(r,i){
    if(!r||typeof r.item!=='string'||typeof r.description!=='string')throw Error('Invalid item');
    var k=r.item,n=r.description.trim(),lower=n.toLowerCase();
    if(!keys[k]||!n||n.length>200||/^[=+@-]/.test(n)||names[lower])throw Error('Invalid or duplicate description: '+n);
    delete keys[k];names[lower]=true;return [k,n,i];
  });
  var ss=flagshipStockSpreadsheet_(),sh=ss.getSheetByName('Stock_Item_Display')||ss.insertSheet('Stock_Item_Display');
  var old=sh.getLastRow();
  if(sh.getMaxRows()<values.length+1)sh.insertRowsAfter(sh.getMaxRows(),values.length+1-sh.getMaxRows());
  // A single write includes blank padding for any removed metadata rows.
  var data=[['Original Item Key','Description','Display Order']].concat(values);
  while(data.length<old)data.push(['','','']);
  sh.getRange(1,1,data.length,3).setValues(data);
  return {saved:values.length};
}

/* ================= writing ================= */

/**
 * Writes one place's column and nothing else. Anything the app does not
 * send is left as it was, so a half-finished count never zeroes a shelf
 * somebody else already did.
 */
function stockSave_(user, place, counts) {
  if (STOCK_PLACES.indexOf(place) === -1) throw new Error('unknown place');
  var col = 5 + STOCK_PLACES.indexOf(place);          // E, F or G

  var sh = stockSheet_();
  var all = stockRows_();
  var byName = Object.create(null);
  all.forEach(function(r){var k=r.item.trim().toLowerCase();byName[k]=byName[k]===undefined?r:null;});

  var now = new Date();
  var changed = 0, unknown = [], rejected = [];

  Object.keys(counts || {}).forEach(function (name) {
    var r = byName[String(name).trim().toLowerCase()];
    if(r===null){rejected.push(name);return;}
    if (!r) { unknown.push(name); return; }
    var raw=counts[name],q=Number(raw);
    if (raw===null||raw===undefined||typeof raw==='boolean'||Array.isArray(raw)||String(raw).trim()===''||!isFinite(q) || q < 0 || Math.floor(q)!==q) { rejected.push(name); return; }
    stockCountSheet_().appendRow([now,user.username,place,name,r[place],q,q-r[place]]);
    if (r[place] === q) return;
    sh.getRange(r.row, col).setValue(q);
    sh.getRange(r.row, 9).setValue(now);
    sh.getRange(r.row, 10).setValue(user.username);
    changed++;
  });

  if (changed) {
    stockTotals_();
    log_(user.username, 'stockCount', place, '', changed + ' items');
  }
  return { changed: changed, unknown: unknown, rejected: rejected };
}

/** Adds an item nobody had on the list yet. */
function stockAdd_(user, it) {
  var name = String(it.item || '').trim();
  if (!name) throw new Error('an item name is required');
  var all = stockRows_();
  for (var i = 0; i < all.length; i++) {
    if (all[i].item.toLowerCase() === name.toLowerCase()) throw new Error('that item is already on the list');
  }
  var cat = String(it.category || 'Other');
  if (STOCK_CATS.indexOf(cat) === -1) cat = 'Other';
  stockSheet_().appendRow([name, cat, String(it.unit || ''),
    Number(it.price) || 0, 0, 0, 0, '', '', user.username]);
  stockTotals_();
  log_(user.username, 'stockAdd', name, '', cat);
  return { item: name };
}



/* ================= stock upload ================= */
function stockNorm_(s) {
  return String(s == null ? '' : s)
    .toLowerCase().replace(/[\u00a0]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function stockUpload_(user, place, rows, source, reference) {
  if (STOCK_PLACES.indexOf(place) === -1) throw new Error('unknown stock destination');
  if (!rows || !rows.length) throw new Error('no stock rows received');

  var sh = stockSheet_();
  var all = stockRows_();
  var byName = Object.create(null);
  all.forEach(function(r){var k=stockNorm_(r.item);byName[k]=byName[k]===undefined?r:null;});
  rows.forEach(function(x){var k=stockNorm_(x.item||x.description);if(byName[k]===null)throw new Error('Duplicate stock description: '+(x.item||x.description)+'; review the stock sheet');});

  var col = 5 + STOCK_PLACES.indexOf(place);
  var now = new Date();
  var added = 0, skipped = 0, notFound = [], seen = {};

  rows.forEach(function(x) {
    var name = String(x.item || x.description || '').trim();
    var qty = Number(x.qty);
    if (!name || x.qty===null || typeof x.qty==='boolean' || Array.isArray(x.qty) || !isFinite(qty) || qty <= 0) { skipped++; return; }
    var key = stockNorm_(name);
    var r = byName[key];
    if (!r) {
      notFound.push({item:name, qty:qty});
      return;
    }
    /* Protect against duplicated lines in an invoice/PDF. */
    var rowKey = r.row + '|' + place;
    if (seen[rowKey]) return;
    seen[rowKey] = true;
    var oldQty = Number(r[place]) || 0;
    stockCountSheet_().appendRow([now,user.username,place,r.item,oldQty,oldQty+qty,qty]);
    sh.getRange(r.row, col).setValue(oldQty + qty);
    sh.getRange(r.row, 9).setValue(now);
    sh.getRange(r.row, 10).setValue(user.username);
    added++;
  });

  if (added) {
    stockTotals_();
    log_(user.username, 'stockUpload', place, reference || source || '', added + ' items added');
  }
  return {added:added, skipped:skipped, notFound:notFound, source:source || '', reference:reference || ''};
}

/* ================= web app hooks ================= */

/** Returns a response, or null if this was not a stock request. */
function stockCountSheet_(){var ss=flagshipStockSpreadsheet_(),sh=ss.getSheetByName(STOCK_COUNT_SHEET)||ss.insertSheet(STOCK_COUNT_SHEET);if(!sh.getLastRow())sh.appendRow(['Timestamp','User','Location','Item','Old','Count','Movement']);return sh;}
function stockDailyReport_(date){var ss=flagshipStockSpreadsheet_(),tz=ss.getSpreadsheetTimeZone()||'Africa/Johannesburg',sh=stockCountSheet_(),counts=[];date=date||Utilities.formatDate(new Date(),tz,'yyyy-MM-dd');if(sh.getLastRow()>1)sh.getRange(2,1,sh.getLastRow()-1,7).getValues().forEach(function(r){if(Utilities.formatDate(new Date(r[0]),tz,'yyyy-MM-dd')===date)counts.push({timestamp:Utilities.formatDate(new Date(r[0]),tz,'yyyy-MM-dd HH:mm:ss'),user:r[1],location:r[2],description:r[3],old:r[4],count:r[5],delta:r[6]});});var j=ss.getSheetByName('Stock_Transfers');if(j&&j.getLastRow()>1)j.getRange(2,1,j.getLastRow()-1,8).getValues().forEach(function(r){if(r[5]!=='COMPLETED'||Utilities.formatDate(new Date(r[1]),tz,'yyyy-MM-dd')!==date)return;JSON.parse(r[7]).forEach(function(x){[[r[3],x.fromBefore,x.fromAfter],[r[4],x.toBefore,x.toAfter]].forEach(function(m){counts.push({timestamp:Utilities.formatDate(new Date(r[1]),tz,'yyyy-MM-dd HH:mm:ss'),user:r[2],location:m[0],description:x.item,old:m[1],count:m[2],delta:m[2]-m[1],type:'transfer',requestId:r[0]});});});});return {date:date,counts:counts,movements:counts.filter(function(x){return x.delta!==0;})};}

function stockGet_(p, body) {
  if(p.action==='stockReport'){auth_(body);return out_({ok:true,report:stockDailyReport_(p.date)});}
  if (p.action === 'stock') {
    auth_(body);                       // any active user, workers included
    var rows=stockRows_();
    return out_({ ok: true, stock: rows, places: STOCK_PLACES,
                  categories: STOCK_CATS, displayRevision:stockDisplayRevision_(rows) });
  }
  return null;
}

function stockPost_(body) {
  if(body.action==='stockTransfer'){
    var u=auth_(body);
    if(body.company!=='Flagship Solar'||(!permissionAllowed_(u,'Flagship Solar','stock.transfer')&&!(u.role==='Admin'&&permissionAllowed_(u,'Flagship Solar','stock.manage'))))throw Error('Flagship stock transfer privilege required.');
    return out_({ok:true,result:stockTransfer_(u,body)});
  }

  if(body.action==='stockDisplaySave'){var u=auth_(body);return out_({ok:true,result:stockDisplaySave_(u,body.items,body.revision)});}
  if (body.action === 'stockCount') {
    var u = auth_(body);
    var res = stockSave_(u, String(body.place || ''), body.counts || {});
    return out_({ ok: true, changed: res.changed, unknown: res.unknown, rejected: res.rejected });
  }
  if (body.action === 'stockAdd') {
    var u2 = auth_(body, ['Admin', 'Technician']);
    return out_({ ok: true, added: stockAdd_(u2, body.item || {}) });
  }
  if (body.action === 'stockUpload') {
    var u3 = auth_(body, 'Admin');
    var res3 = stockUpload_(u3, String(body.place || ''), body.rows || [], String(body.source || ''), String(body.reference || ''));
    return out_({ ok:true, added:res3.added, skipped:res3.skipped, notFound:res3.notFound, source:res3.source, reference:res3.reference });
  }
  return null;
}

/* ================= the list ================= */

/**
 * Transcribed from the printed count sheet. Prices are the last price
 * paid where the scan was legible; blanks are items that had no price
 * on that sheet. Check it against your own copy before you rely on it
 * — a scan is a scan.
 */
function seedStock_() {
  var L = [
    // ---- wire & cable ----
    ['16mm House wire Red',        'Wire & Cable', 'per meter', 45.94],
    ['16mm House wire Blue',       'Wire & Cable', 'per meter', 45.94],
    ['16mm House wire White',      'Wire & Cable', 'per meter', 45.94],
    ['16mm House wire Black',      'Wire & Cable', 'per meter', 45.94],
    ['16mm Twin and Earth',        'Wire & Cable', 'per meter', 120.46],
    ['10mm Twin and Earth',        'Wire & Cable', 'per meter', 70.11],
    ['6mm Twin and Earth',         'Wire & Cable', 'per meter', 45.51],
    ['4mm Twin and Earth',         'Wire & Cable', 'per meter', 29.06],
    ['2.5mm Twin and Earth',       'Wire & Cable', 'per meter', 18.61],
    ['1.5mm Twin and Earth',       'Wire & Cable', 'per meter', 11.15],
    ['2.5mm Earth house wire',     'Wire & Cable', 'per meter', 0],
    ['1.5mm Earth house wire',     'Wire & Cable', 'per meter', 0],
    ['6mm Earth wire',             'Wire & Cable', 'per meter', 20.30],
    ['Rip Cord',                   'Wire & Cable', 'per meter', 0],
    ['Cat 6 Network Cable',        'Wire & Cable', 'per meter', 14],
    ['RJ45 connectors',            'Wire & Cable', 'each', 4],

    // ---- conduit & trunking ----
    ['40x40 PVC Trunking',         'Conduit & Trunking', 'each', 128],
    ['40x100 PVC Trunking',        'Conduit & Trunking', 'each', 168.96],
    ['75x100 PVC Trunking',        'Conduit & Trunking', 'each', 300.30],
    ['25mm PVC Conduit',           'Conduit & Trunking', 'each', 20.56],
    ['25mm PVC Sprague',           'Conduit & Trunking', 'each', 21.26],
    ['25mm PVC Round Box',         'Conduit & Trunking', 'each', 10],
    ['25mm PVC adapters',          'Conduit & Trunking', 'each', 2.50],
    ['25mm PVC couplings',         'Conduit & Trunking', 'each', 1],
    ['20mm PVC Adapters',          'Conduit & Trunking', 'each', 2],
    ['20mm PVC Couplings',         'Conduit & Trunking', 'each', 0.80],
    ['20mm Roundbox',              'Conduit & Trunking', 'each', 8],
    ['32mm PVC Conduit',           'Conduit & Trunking', 'each', 85],
    ['32mm PVC Sprague',           'Conduit & Trunking', 'each', 29.50],
    ['32mm PVC Adapters',          'Conduit & Trunking', 'each', 15],
    ['40x100 PVC end cap',         'Conduit & Trunking', 'each', 19.89],
    ['75x100 PVC end cap',         'Conduit & Trunking', 'each', 30],
    ['25mm PVC Saddles',           'Conduit & Trunking', 'each', 5],
    ['32mm PVC Saddles',           'Conduit & Trunking', 'each', 7.50],
    ['25mm White PVC Saddles',     'Conduit & Trunking', 'each', 0],
    ['32mm Couplings',             'Conduit & Trunking', 'each', 0],
    ['Compression Gland',          'Conduit & Trunking', 'each', 0],

    // ---- DB & enclosures ----
    ['18 way DB',                  'DB & Enclosures', 'each', 256],
    ['12 way DB',                  'DB & Enclosures', 'each', 194],
    ['8 way DB',                   'DB & Enclosures', 'each', 86],
    ['6 way DB',                   'DB & Enclosures', 'each', 82.61],
    ['4x4 Wonderbox',              'DB & Enclosures', 'each', 24.70],
    ['4x2 Wonderbox',              'DB & Enclosures', 'each', 21.49],
    ['4x4 Plug Socket',            'DB & Enclosures', 'each', 149.50],
    ['4x4 Blank Cover',            'DB & Enclosures', 'each', 59.80],
    ['4X4 Double Switch Socket RSA Synerji', 'DB & Enclosures', 'each', 81.90],
    ['4X2 Single Switch Socket RSA Synerji', 'DB & Enclosures', 'each', 0],
    ['4X4 SGL RSA Swt Skt 1xEuro+USB+C',     'DB & Enclosures', 'each', 251.55],
    ['PSO-1 Encl Slide Lid 040-060S',        'DB & Enclosures', 'each', 53],
    ['PSO-2 Encl Slide Lid 040-670',         'DB & Enclosures', 'each', 15],
    ['32A D/Pole 4x2 Isolator Synerji',      'DB & Enclosures', 'each', 86.58],
    ['45 Amp D/pole 40A C-curve 3ka 18mm Isolator', 'DB & Enclosures', 'each', 102.96],
    ['Neutral Bar Lear',           'DB & Enclosures', 'each', 0],
    ['Neutral Bar Isolated',       'DB & Enclosures', 'each', 0],
    ['DB Blanks Samite',           'DB & Enclosures', 'each', 0],
    ['DB Blanks DinRail',          'DB & Enclosures', 'each', 0],

    // ---- breakers (Dun Rail) ----
    ['3 pole 100 Amp Breaker',     'Breakers', 'each', 523],
    ['3 pole 80 Amp Breaker',      'Breakers', 'each', 454],
    ['3 pole 60 Amp Breaker',      'Breakers', 'each', 454],
    ['3 pole 50 Amp Breaker',      'Breakers', 'each', 454],
    ['3 pole 40 Amp Breaker',      'Breakers', 'each', 454],
    ['3 pole 32 Amp Breaker',      'Breakers', 'each', 0],
    ['2 pole 100 Amp Breaker',     'Breakers', 'each', 0],
    ['2 pole 60 Amp Breaker',      'Breakers', 'each', 542.32],
    ['2 pole 50 Amp Breaker',      'Breakers', 'each', 542.32],
    ['2 pole 40 Amp Breaker',      'Breakers', 'each', 542.32],
    ['2 pole 32 Amp Breaker',      'Breakers', 'each', 542.32],
    ['2 pole 25 Amp Breaker',      'Breakers', 'each', 542.32],
    ['2 pole 20 Amp Breaker',      'Breakers', 'each', 0],
    ['40 amp Changeover breaker',  'Breakers', 'each', 363],
    ['63 amp Changeover breaker',  'Breakers', 'each', 460],
    ['Hager Pilot Light 3-phase',  'Breakers', 'each', 435],
    ['Hager pilot light red',      'Breakers', 'each', 265],
    ['Hager pilot light green',    'Breakers', 'each', 265],
    ['1 pole 32 amp breaker',      'Breakers', 'each', 69.72],
    ['1 pole 20 amp breaker',      'Breakers', 'each', 69.72],
    ['1 pole 16 amp breaker',      'Breakers', 'each', 69.72],
    ['1 pole 10 amp breaker',      'Breakers', 'each', 69.72],
    ['1 pole 63 amp breaker',      'Breakers', 'each', 0],
    ['Surge protector AC',         'Breakers', 'each', 498.75],
    ['Earth Leakage',              'Breakers', 'each', 1340],
    // Samite / CBI
    ['Samite 3 pole 60 amp breaker', 'Breakers', 'each', 1100.47],
    ['Samite 3 pole 40 amp breaker', 'Breakers', 'each', 1100.47],
    ['Samite 3 pole 20 amp breaker', 'Breakers', 'each', 1100.47],
    ['Samite 2 pole 60 amp breaker', 'Breakers', 'each', 426.15],
    ['Samite 2 pole 40 amp breaker', 'Breakers', 'each', 280.20],
    ['Samite 2 pole 32 amp breaker', 'Breakers', 'each', 280.20],
    ['Samite 2 pole 30 amp breaker', 'Breakers', 'each', 0],
    ['Samite 2 pole 20 amp breaker', 'Breakers', 'each', 266.02],
    ['Samite 1 pole 60 Amp Breaker', 'Breakers', 'each', 0],
    ['Samite 1 pole 40 amp breaker', 'Breakers', 'each', 0],
    ['Samite 1 pole 32 amp breaker', 'Breakers', 'each', 120],
    ['Samite 1 pole 30 Amp breaker', 'Breakers', 'each', 0],
    ['Samite 1 pole 25 amp breaker', 'Breakers', 'each', 0],
    ['Samite 1 pole 20 amp breaker', 'Breakers', 'each', 120],
    ['Samite 1 pole 15 amp breaker', 'Breakers', 'each', 0],
    ['Samite 1 pole 10 amp breaker', 'Breakers', 'each', 120],
    ['Samite Earth Leakage',         'Breakers', 'each', 543.23],

    // ---- PV & DC ----
    ['Surge Protector DC',         'PV & DC', 'each', 348.13],
    ['6mm Red PV Cable',           'PV & DC', 'per meter', 12.72],
    ['6mm Black PV Cable',         'PV & DC', 'per meter', 12.72],
    ['25mm Red Battery Cable',     'PV & DC', 'per meter', 80.71],
    ['25mm Black Battery Cable',   'PV & DC', 'per meter', 80.71],
    ['35mm Red Battery Cable',     'PV & DC', 'per meter', 107.52],
    ['35mm Black Battery Cable',   'PV & DC', 'per meter', 107.52],
    ['50mm Red Battery Cable',     'PV & DC', 'per meter', 0],
    ['50mm Black Battery Cable',   'PV & DC', 'per meter', 0],
    ['70mm Red Battery Cable',     'PV & DC', 'per meter', 248.29],
    ['70mm Black Battery Cable',   'PV & DC', 'per meter', 248.29],
    ['DC Disconnect 160 Amps',     'PV & DC', 'each', 585.93],
    ['DC Disconnect 250 Amps',     'PV & DC', 'each', 1995.11],
    ['DC Disconnect 400 Amps',     'PV & DC', 'each', 2310.13],
    ['160 amp Fuses',              'PV & DC', 'each', 81.50],
    ['250 Amp Fuses',              'PV & DC', 'each', 183.14],
    ['400 Amp Fuses',              'PV & DC', 'each', 322.70],
    ['MC4 Female Connectors',      'PV & DC', 'each', 13.04],
    ['MC4 Male Connectors',        'PV & DC', 'each', 13.04],
    ['MC4 Male Splitter',          'PV & DC', 'each', 60],
    ['MC4 Female Splitter',        'PV & DC', 'each', 60],

    // ---- lugs & ferrules ----
    ['6-6 Lugs',                   'Lugs & Ferrules', 'each', 2.60],
    ['6-10 Lugs',                  'Lugs & Ferrules', 'each', 3.99],
    ['25-6 Lugs',                  'Lugs & Ferrules', 'each', 8.50],
    ['35-6 Lugs',                  'Lugs & Ferrules', 'each', 13.50],
    ['25-8 Lugs',                  'Lugs & Ferrules', 'each', 6.86],
    ['35-8 Lugs',                  'Lugs & Ferrules', 'each', 12],
    ['50-8 Lugs',                  'Lugs & Ferrules', 'each', 40.23],
    ['25-10 Lugs',                 'Lugs & Ferrules', 'each', 11.85],
    ['35-10 Lugs',                 'Lugs & Ferrules', 'each', 28.88],
    ['50-10 Lugs',                 'Lugs & Ferrules', 'each', 26],
    ['2.5mm Farrel',               'Lugs & Ferrules', 'each', 0],
    ['4mm Farrel',                 'Lugs & Ferrules', 'each', 1.91],
    ['6mm Farrel',                 'Lugs & Ferrules', 'each', 2.01],
    ['10mm Farrel',                'Lugs & Ferrules', 'each', 2.18],
    ['16mm Farrel',                'Lugs & Ferrules', 'each', 4.46],
    ['25mm Farrel',                'Lugs & Ferrules', 'each', 8.45],
    ['35mm Farrel',                'Lugs & Ferrules', 'each', 9.20],
    ['50mm Farrel',                'Lugs & Ferrules', 'each', 24.75],
    ['95mm Farrel',                'Lugs & Ferrules', 'each', 0],
    ['70mm Farrel',                'Lugs & Ferrules', 'each', 0],

    // ---- roof structure ----
    ['Left roof Hook',             'Roof Structure', 'each', 128.99],
    ['Right Roof hook',            'Roof Structure', 'each', 128.99],
    ['Alluminium Angles with Tbolt',    'Roof Structure', 'each', 38.71],
    ['Alluminium Angles without Tbolt', 'Roof Structure', 'each', 38.71],
    ['Aluminium Angles Offset holes with Tbolt',    'Roof Structure', 'each', 38.79],
    ['Aluminium Angles Offset holes without Tbolt', 'Roof Structure', 'each', 38.79],
    ['Segen Mid clamp (renusol)',  'Roof Structure', 'each', 40.62],
    ['Segen End Clamp (renusol)',  'Roof Structure', 'each', 19.08],
    ['Segen Black Mid clamp (renusol)', 'Roof Structure', 'each', 40.62],
    ['Segen Black End Clamp (renusol)', 'Roof Structure', 'each', 19.08],
    ['Schletter Mid Clamp',        'Roof Structure', 'each', 13.81],
    ['Schletter End Clamp',        'Roof Structure', 'each', 14.96],
    ['Segen Rails per meter (Renusol)', 'Roof Structure', 'per meter', 108],
    ['Hanger bolts (wood)',        'Roof Structure', 'each', 47.82],
    ['Hanger bolts (Steel)',       'Roof Structure', 'each', 69.65],
    ['Schletter Kliplock for 551/554', 'Roof Structure', 'each', 31.78],
    ['Schletter kliplock profile 2',   'Roof Structure', 'each', 95],
    ['KD Solar Kliplock',          'Roof Structure', 'each', 61.86],
    ['KD Solar midclamp',          'Roof Structure', 'each', 19.48],
    ['KD Solar endclamp',          'Roof Structure', 'each', 23.76],
    ['Segen (Renusol) Rail Connectors', 'Roof Structure', 'each', 66.22],
    ['Earth Spike',                'Roof Structure', 'each', 116.81],
    ['Earth Spike clamps',         'Roof Structure', 'each', 22],
    ['Galvanized Plate tops',      'Roof Structure', 'each', 0],
    ['Saddles',                    'Roof Structure', 'each', 0],
    ['8mm nuts',                   'Roof Structure', 'each', 0],
    ['8mm bolts',                  'Roof Structure', 'each', 0],
    ['Flat washers',               'Roof Structure', 'each', 0],
    ['Spring washers',             'Roof Structure', 'each', 0],
    ['T bolts',                    'Roof Structure', 'each', 0],
    ['Roof Screws',                'Roof Structure', 'each', 0],

    // ---- plumbing ----
    ['Compression elbow 15mm',     'Plumbing', 'each', 0],
    ['Compression elbow 22mm',     'Plumbing', 'each', 67.98],
    ['Compression T',              'Plumbing', 'each', 97.12],
    ['Soldering T',                'Plumbing', 'each', 27.81],
    ['Soldering 45 elbow 22mm',    'Plumbing', 'each', 10.50],
    ['Compression 22mm Female Coupling', 'Plumbing', 'each', 45.92],
    ['Compression 22mm Male Coupling',   'Plumbing', 'each', 44.15],
    ['22mm Insert',                'Plumbing', 'each', 4.12],
    ['15mm Insert',                'Plumbing', 'each', 3.98],
    ['Soldering coupling 22mm',    'Plumbing', 'each', 8.10],
    ['Soldering Coupling 15mm',    'Plumbing', 'each', 3.81],
    ['Non return valve - one way valve', 'Plumbing', 'each', 125],
    ['Soldering 22mm - 15mm Reducer',    'Plumbing', 'each', 1],
    ['Female 22mm compression Coupler',  'Plumbing', 'each', 0],
    ['Male 22mm Compression Coupler',    'Plumbing', 'each', 0],
    ['22mm Solder Elbow 90',       'Plumbing', 'each', 0],
    ['15mm Solder Elbow',          'Plumbing', 'each', 0],
    ['22mm Y strainer compression','Plumbing', 'each', 0],
    ['22mm Check Valve Female',    'Plumbing', 'each', 0],
    ['22mm Compression one way valve', 'Plumbing', 'each', 0],
    ['15mm 45 solder fitting',     'Plumbing', 'each', 0],
    ['Compression 15mm Male',      'Plumbing', 'each', 0],
    ['Compression 15mm Female',    'Plumbing', 'each', 0],

    // ---- consumable ----
    ['Cable Ties',                 'Consumable', 'each', 0],
    ['Label Printer Cartridge',    'Consumable', 'each', 259.99],
    ['Label Books',                'Consumable', 'each', 115],
    ['Middle Clamps',              'Consumable', 'each', 0],

    // ---- tools ----
    ['Label Printer',              'Tools', 'each', 1647.88],
    ['Heavy duty uninsulated crimper', 'Tools', 'each', 732.95],
    ['8mm Socket Wrench Screwdriver',  'Tools', 'each', 188.45],
    ['10mm Socket Wrench Screwdriver', 'Tools', 'each', 200.76],
    ['COB Intelligent induction headlight', 'Tools', 'each', 450.90],
    ['38mm Cable Cutter',          'Tools', 'each', 376.90],
    ['Wire Stripper',              'Tools', 'each', 491.29],
    ['160mm Long Nose Pliers',     'Tools', 'each', 197.28],
    ['200mm Pliers',               'Tools', 'each', 208.12],
    ['200mm Diagonal',             'Tools', 'each', 224.96],
    ['Utility Knife',              'Tools', 'each', 282.94],
    ['1000v insulated screwdriver set', 'Tools', 'each', 600.67],
    ['Universal Panel Key',        'Tools', 'each', 68.24],
    ['5 meter Magnetic Tip Tape Measure', 'Tools', 'each', 134.20],
    ['250mm Vice Grip',            'Tools', 'each', 191.21],
    ['300g Ball Pein Hammer',      'Tools', 'each', 216.13],
    ['Junior Hacksaw',             'Tools', 'each', 52.77],
    ['9 Piece Allen Key Set',      'Tools', 'each', 106.70],
    ['250mm Groove Joint Pliers',  'Tools', 'each', 261.71],
    ['300mm Groove Joint Pliers',  'Tools', 'each', 342.23],
    ['Long star screw driver (PH2)', 'Tools', 'each', 40],
    ['MC4 Crimping Tool',          'Tools', 'each', 795],
    ['Boot Lace Crimper',          'Tools', 'each', 569.25],
    ['Hand crimping tool',         'Tools', 'each', 2087.31],
    ['200mm Shifting Spanner',     'Tools', 'each', 299],
    ['250mm Shifting Spanner',     'Tools', 'each', 330],
    ['300mm Shifting Spanner',     'Tools', 'each', 350],
    ['17mm spanner',               'Tools', 'each', 155],
    ['15mm spanner',               'Tools', 'each', 138],
    ['13mm spanner',               'Tools', 'each', 92],
    ['10mm spanner',               'Tools', 'each', 45],
    ['14mm spanner',               'Tools', 'each', 78],
    ['T-Bar',                      'Tools', 'each', 120],
    ['17mm Socket',                'Tools', 'each', 40],
    ['16mm Socket',                'Tools', 'each', 40],
    ['10mm Socket Wrench Driver',  'Tools', 'each', 99],
    ['Wire stripper cutter',       'Tools', 'each', 110],
    ['Multimeter',                 'Tools', 'each', 349],
    ['Plug tester',                'Tools', 'each', 459],
    ['3-phase rotation tester',    'Tools', 'each', 3140],
    ['Chisel',                     'Tools', 'each', 179],
    ['25 pound hammer',            'Tools', 'each', 999],
    ['Flapper grinding disc',      'Tools', 'each', 55],
    ['Cutting grinding disc',      'Tools', 'each', 12.50],
    ['Diamond grinding disc',      'Tools', 'each', 63.50],
    ['Hydraulic crimper with Dies','Tools', 'each', 3700],
    ['Hammer Drill DHR202',        'Tools', 'each', 3349],
    ['Hand Drill DHP458',          'Tools', 'each', 3749],
    ['Multitool DTM50',            'Tools', 'each', 3569],
    ['Angle Grinder DGA456',       'Tools', 'each', 5219],
    ['Vacuum DVC750L',             'Tools', 'each', 4459],
    ['6ah 18 volt Makita batteries', 'Tools', 'each', 1949]
  ];

  var rows = L.map(function (r) {
    return [r[0], r[1], r[2], r[3], 0, 0, 0, '', '', ''];
  });
  stockSheet_().getRange(2, 1, rows.length, STOCK_HEAD.length).setValues(rows);
  log_('system', 'seedStock', rows.length + ' items', '', '');
  return rows.length;
}


/* A transfer conserves the total. The legacy router serializes this with stock counts.
 * A durable intent is written before the single quantity-grid update. An uncertain
 * request is never replayed automatically, preventing duplicate physical transfers. */
function stockTransferPlan_(rows,from,to,lines){
  if(STOCK_PLACES.indexOf(from)<0||STOCK_PLACES.indexOf(to)<0||from===to)throw Error('Choose two different Flagship stock locations.');
  if(!Array.isArray(lines)||!lines.length||lines.length>100)throw Error('Add 1–100 stock lines.');
  var lookup=Object.create(null),plans=Object.create(null);
  rows.forEach(function(r){lookup[r.item]=Object.prototype.hasOwnProperty.call(lookup,r.item)?null:r;});
  lines.forEach(function(l){
    var r=l&&lookup[l.item],q=l&&l.qty;
    if(!r)throw Error('Unknown or duplicate stock item.');
    if(typeof q!=='number'||!Number.isSafeInteger(q)||q<=0)throw Error('Quantity must be a positive whole number.');
    if(!plans[r.row])plans[r.row]={item:r.item,row:r.row,qty:0,fromBefore:r[from],toBefore:r[to]};
    plans[r.row].qty+=q;
  });
  return Object.keys(plans).map(function(k){var x=plans[k];
    if(!Number.isSafeInteger(x.qty)||!isFinite(x.fromBefore)||!isFinite(x.toBefore)||x.fromBefore<x.qty||x.toBefore<0)throw Error(x.item+' has insufficient or invalid stock in '+from+'.');
    x.fromAfter=x.fromBefore-x.qty;x.toAfter=x.toBefore+x.qty;return x;
  });
}
function stockTransfer_(u,b){
  var from=String(b.from||''),to=String(b.to||''),id=String(b.requestId||''),reason=String(b.reason||'').trim().slice(0,250);
  if(!/^[a-zA-Z0-9_-]{12,100}$/.test(id)||!reason)throw Error('Request ID and transfer reason are required.');
  if(b.preview===true)return {preview:true,plans:stockTransferPlan_(stockRows_(),from,to,b.lines)};
  var sig=JSON.stringify([from,to,b.lines,reason]),ss=flagshipStockSpreadsheet_();
  var journal=ss.getSheetByName('Stock_Transfers');
  if(journal&&journal.getLastRow()>1){
    var all=journal.getRange(2,1,journal.getLastRow()-1,8).getValues();
    for(var i=0;i<all.length;i++){var old=all[i];if(old[0]!==id)continue;
      if(old[2]!==u.username||old[6]!==sig)throw Error('Transfer request ID conflict.');
      if(old[5]!=='COMPLETED')throw Error('Previous transfer outcome uncertain; ask an administrator to reconcile Stock_Transfers before retrying.');
      return {requestId:id,changed:JSON.parse(old[7]).length,unchanged:true};
    }
  }
  var plans=stockTransferPlan_(stockRows_(),from,to,b.lines),sh=stockSheet_();if(sig.length>45000||JSON.stringify(plans).length>45000)throw Error('Transfer is too large; split into smaller batches.');
  var range=sh.getRange(2,5,sh.getLastRow()-1,3),grid=range.getValues(),formulas=range.getFormulas();
  var fi=STOCK_PLACES.indexOf(from),ti=STOCK_PLACES.indexOf(to);
  plans.forEach(function(x){var k=x.row-2;if(formulas[k][fi]||formulas[k][ti])throw Error('Cannot transfer formula-controlled quantity: '+x.item);
    if(Number(grid[k][fi])!==x.fromBefore||Number(grid[k][ti])!==x.toBefore)throw Error('Stock changed; refresh and try again.');
    grid[k][fi]=x.fromAfter;grid[k][ti]=x.toAfter;});
  grid.forEach(function(r,i){r.forEach(function(v,j){if(formulas[i][j])r[j]=formulas[i][j];});});
  if(!journal){journal=ss.insertSheet('Stock_Transfers');journal.appendRow(['Request ID','Timestamp','User','From','To','Status','Request JSON','Movement JSON']);}
  journal.appendRow([id,new Date(),u.username,from,to,'PENDING',sig,JSON.stringify(plans)]);
  var jr=journal.getLastRow();qaSheets_.flush();
  range.setValues(grid);qaSheets_.flush();
  journal.getRange(jr,6).setValue('COMPLETED');qaSheets_.flush();
  return {requestId:id,changed:plans.length};
}


/** Shared read-only TimeTree mirror. Deploy with Code.gs, Stock.gs and HiService.gs.
 * Never changes TimeTree, legacy Calendar, job cards, stock, or timesheets.
 * Source rows disappear only from views on an explicit archived source record.
 */
var TT_EVENTS_='TimeTreeEvents',TT_HISTORY_='TimeTreeHistory';
function ttSheet_(name,headers,spreadsheet){
  var ss=spreadsheet||qaSheets_.getActiveSpreadsheet(),sh=ss.getSheetByName(name)||ss.insertSheet(name);
  if(sh.getMaxColumns()<headers.length)sh.insertColumnsAfter(sh.getMaxColumns(),headers.length-sh.getMaxColumns());
  if(!sh.getLastRow())sh.appendRow(headers);
  var actual=sh.getRange(1,1,1,headers.length).getValues()[0];
  if(headers.some(function(h,i){return String(actual[i])!==h;}))throw Error('Unexpected '+name+' schema; no data overwritten');
  return sh;
}
// The complete TimeTreeEvents table was copied and verified before deployment.
// Prefer it for new reads and writes; the original workbook remains an untouched archive.
function ttMirrorBook_(){
  if(typeof flagshipCalendarSpreadsheet_==='function'){
    var book=flagshipCalendarSpreadsheet_();
    if(book&&book.getSheetByName(TT_EVENTS_)){var p=PropertiesService.getScriptProperties();if(p.getProperty('TT_MIRROR_MIGRATED')!=='1')p.setProperty('TT_MIRROR_MIGRATED','1');return book;}
    if(PropertiesService.getScriptProperties().getProperty('TT_MIRROR_MIGRATED')==='1')throw Error('Dedicated TimeTree mirror unavailable; legacy archive protected.');
  }
  return qaSheets_.getActiveSpreadsheet();
}
function ttEventSheet_(){return ttMirrorBook_().getSheetByName(TT_EVENTS_);}
function ttEventRecord_(id){
  var sh=ttEventSheet_();if(!sh||sh.getLastRow()<2)return null;
  var f=sh.getRange(2,1,sh.getLastRow()-1,1).createTextFinder(id).matchEntireCell(true).useRegularExpression(false).findNext();
  return f?JSON.parse(String(sh.getRange(f.getRow(),4).getValue()||'{}')):null;
}
function ttDigest_(value){return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,String(value),Utilities.Charset.UTF_8).map(function(b){return ('0'+(b&255).toString(16)).slice(-2);}).join('');}
function ttAuthorizeConnector_(body){
  var expected=PropertiesService.getScriptProperties().getProperty('TIMETREE_CONNECTOR_TOKEN_SHA256');
  if(!expected||!body.connectorToken||ttDigest_(body.connectorToken)!==expected)throw Error('Invalid or unconfigured connector token');
}
function ttValidate_(e,allowed){
  if(!e||e.source!=='timetree'||!/^\d+$/.test(String(e.sourceCalendarId))||!e.sourceEventId||e.id!=='tt:'+e.sourceCalendarId+':'+e.sourceEventId)throw Error('Invalid source identity');
  if(allowed.indexOf(String(e.sourceCalendarId))<0)throw Error('Calendar is not approved for import');
  if(!Array.isArray(e.targets)||!e.targets.length||e.targets.some(function(t){return ['Flagship Solar','Hi Service'].indexOf(t)<0;}))throw Error('Invalid calendar targets');
  if(!/^https:\/\/timetreeapp\.com\/calendars\/[A-Za-z0-9_-]+\/events\/[A-Za-z0-9_-]+$/.test(String(e.sourceUrl||'')))throw Error('Invalid TimeTree booking link');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(e.date)||!/^\d{4}-\d{2}-\d{2}$/.test(e.endDate)||!isFinite(e.startAt)||!isFinite(e.endAt)||Number(e.endAt)<Number(e.startAt)||!isFinite(e.sourceUpdatedAt))throw Error('Invalid booking dates');
  if(['SCHEDULED','ARCHIVED'].indexOf(e.status)<0||!Array.isArray(e.recurrences)||!e.raw||String(e.raw.uuid)!==String(e.sourceEventId)||String(e.raw.calendar_id)!==String(e.sourceCalendarId))throw Error('Invalid source record');
  var json=JSON.stringify(e);if(json.length>44000)throw Error('Source record exceeds cell limit; retained archive requires review');return json;
}
function timeTreeImport_(body){
  ttAuthorizeConnector_(body);
  if(!Array.isArray(body.events)||!body.events.length||body.events.length>20)throw Error('Import must contain 1–20 bookings');
  return timeTreeApply_(body.events,String(body.requestId||''));
}
function ttAppendRows_(sh,rows){if(!rows.length)return;var at=sh.getLastRow()+1;if(typeof sh.getMaxRows==='function'&&sh.getMaxRows()<at+rows.length-1)sh.insertRowsAfter(sh.getMaxRows(),at+rows.length-1-sh.getMaxRows());sh.getRange(at,1,rows.length,rows[0].length).setValues(rows);}
function timeTreeApply_(events,requestId){
  var props=PropertiesService.getScriptProperties(),allowed=(props.getProperty('TIMETREE_ALLOWED_CALENDAR_IDS')||'63108444,96534365').split(',').map(function(x){return x.trim();}),seen={};
  // Preflight the complete batch before opening or writing any sheets.
  var plan=events.map(function(e){var json=ttValidate_(e,allowed);if(seen[e.id])throw Error('Duplicate source identity in batch');seen[e.id]=true;return {e:e,json:json};});
  if(!plan.length){props.setProperty('TIMETREE_LAST_IMPORT_AT',new Date().toISOString());return {ok:true,acceptedIds:[],changed:0};}
  var book=ttMirrorBook_(),sh=ttSheet_(TT_EVENTS_,['ID','Source updated ms','Digest','Data JSON','Mirrored at'],book),history=ttSheet_(TT_HISTORY_,['Recorded at','ID','Source updated ms','Digest','Data JSON','Request ID'],book);
  var index=Object.create(null),byId=Object.create(null),last=sh.getLastRow(),large=plan.length>200;
  plan.forEach(function(p){byId[p.e.id]=p;});
  // Large full reconciliations mostly contain unchanged bookings. Compare exact
  // JSON in bounded reads, instead of performing thousands of remote digests.
  var step=large?500:Math.max(1,last-1);
  for(var at=2;at<=last;at+=step){
    sh.getRange(at,1,Math.min(step,last-at+1),large?4:3).getValues().forEach(function(r,i){
      if(index[r[0]])throw Error('Duplicate mirror row; no records overwritten');
      index[r[0]]={row:at+i,values:r.slice(0,3),same:large&&byId[r[0]]&&String(r[3])===byId[r[0]].json};
    });
  }
  var accepted=[],changed=0,now=new Date(),revisions=[],updates=[],inserts=[];
  plan.forEach(function(p){var old=index[p.e.id];if(old&&(Number(old.values[1])>Number(p.e.sourceUpdatedAt)||old.same)){accepted.push(p.e.id);return;}
    p.digest=ttDigest_(p.json);if(old&&old.values[2]===p.digest){accepted.push(p.e.id);return;}
    // Write the full new revision first. Retrying a failed write cannot lose its history.
    // The prior revision already exists in append-only history from its initial import.
    revisions.push([now,p.e.id,p.e.sourceUpdatedAt,p.digest,p.json,requestId]);
    var data=[p.e.id,p.e.sourceUpdatedAt,p.digest,p.json,now];
    if(old)updates.push({row:old.row,values:data});else inserts.push(data);
    accepted.push(p.e.id);changed++;
  });
  ttAppendRows_(history,revisions);
  // Dedicated mirror table only; keep every existing row, including unseen bookings.
  if(changed){
    // Invalidate the read index before modifying the mirror. A failed partial
    // write must never make an outdated index appear current.
    props.setProperty('TIMETREE_VIEW_SOURCE_REV',Utilities.getUuid());
    // Write only changed rows rather than rewriting thousands of historical JSON cells.
    updates.sort(function(a,b){return a.row-b.row;});
    for(var i=0;i<updates.length;){var at=updates[i].row,block=[updates[i++].values];while(i<updates.length&&updates[i].row===at+block.length)block.push(updates[i++].values);sh.getRange(at,1,block.length,5).setValues(block);}
    ttAppendRows_(sh,inserts);
  }
  props.setProperty('TIMETREE_LAST_IMPORT_AT',now.toISOString());
  return {ok:true,acceptedIds:accepted,changed:changed};
}
function timeTreeList_(u,company,query){
  var window=ttCalendarWindow_(query);
  if(window){
    var index=ttCalendarIndex_();
    if(index)return ttWindowList_(u,company,window,index);
  }
  var sh=ttEventSheet_(),events=[];
  var last=sh?sh.getLastRow():0,start=2;
  if(window&&window.bookingId&&last>1){
    start=workCalendarBookingRow_(sh,window.bookingId);
    last=start;
  }
  // The archive is readable even when Sheets cannot expand or rewrite its index.
  for(var row=start;row>=2&&row<=last;row+=200){
    sh.getRange(row,1,Math.min(200,last-row+1),5).getValues().forEach(function(r){
      if(!r[0])return;
      var e=JSON.parse(r[3]);
      if(window&&!window.bookingId&&!(e.recurrences&&e.recurrences.length)&&(e.date>window.to||e.endDate<window.from))return;
      if(e.targets.indexOf(company)<0||!ttTagVisible_(e,company,u))return;
      delete e.raw;
      e.updatedAt=r[4] instanceof Date?r[4].getTime():Number(r[4])||0;
      events.push(e);
    });
  }
  return {ok:true,events:events,lastImportAt:PropertiesService.getScriptProperties().getProperty('TIMETREE_LAST_IMPORT_AT')||null,from:window&&window.from||null,to:window&&window.to||null};
}

function hiCalendar_(body){var u=auth_(body,['Admin','Technician','Worker']);var result=timeTreeList_(u,'Hi Service',body);result.events=jobCompletionOverlay_(result.events,'Hi Service');return result;}

function ttCalendarWindow_(query){
  if(!query||(!query.from&&!query.to&&!query.bookingId))return null;
  if(query.bookingId){if(!/^tt:\d+:[A-Za-z0-9_-]+$/.test(String(query.bookingId)))throw Error('Invalid booking ID');return {bookingId:String(query.bookingId)};}
  var from=String(query.from||''),to=String(query.to||'');
  if(!/^\d{4}-\d{2}-\d{2}$/.test(from)||!/^\d{4}-\d{2}-\d{2}$/.test(to)||from>to||!isFinite(Date.parse(from))||!isFinite(Date.parse(to))||Date.parse(to)-Date.parse(from)>370*86400000)throw Error('Calendar date range must be valid and at most 371 days');
  if(new Date(Date.parse(from)).toISOString().slice(0,10)!==from||new Date(Date.parse(to)).toISOString().slice(0,10)!==to)throw Error('Invalid calendar date');
  return {from:from,to:to,min:Date.parse(from)-86400000,max:Date.parse(to)+2*86400000};
}
function ttCalendarIndex_(){
  var props=PropertiesService.getScriptProperties(),rev=props.getProperty('TIMETREE_VIEW_SOURCE_REV')||'initial';
  if(props.getProperty('TIMETREE_VIEW_INDEX_REV')!==rev)return null;
  return ttMirrorBook_().getSheetByName('TimeTreeCalendarIndex');
}
function ttWindowList_(u,company,window,sh){
  var n=sh.getLastRow()-1,events=[],selected=[];
  if(n>0){
    if(window.bookingId){var found=sh.getRange(2,1,n,1).createTextFinder(window.bookingId).matchEntireCell(true).useRegularExpression(false).findNext();if(found)selected.push(found.getRow());}
    else sh.getRange(2,1,n,4).getValues().forEach(function(r,i){if(r[0]&&(r[3]===true||String(r[3])==='true'||Number(r[1])<=window.max&&Number(r[2])>=window.min))selected.push(i+2);});
    // Adjacent matching rows are read together. Unrelated booking JSON stays on the server.
    for(var i=0;i<selected.length;){var start=selected[i],count=1;while(i+count<selected.length&&selected[i+count]===start+count&&count<200)count++;
      sh.getRange(start,5,count,1).getValues().forEach(function(r){
        var e=JSON.parse(r[0]);
        if(!window.bookingId&&!(e.recurrences&&e.recurrences.length)&&(e.date>window.to||e.endDate<window.from))return;
        if(e.targets.indexOf(company)>=0&&ttTagVisible_(e,company,u))events.push(e);
      });i+=count;
    }
  }
  return {ok:true,events:events,lastImportAt:PropertiesService.getScriptProperties().getProperty('TIMETREE_LAST_IMPORT_AT')||null,from:window.from||null,to:window.to||null};
}

function ttTagKey_(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/\s*([/\-])\s*/g,'$1').replace(/\s+/g,' ');}
function ttEventTags_(e){return (Array.isArray(e.tags)&&e.tags.length?e.tags:[e.jobType||'']).map(function(t){return ttTagKey_(typeof t==='object'?t.name:t);});}
function ttTagVisible_(e,company,user){
  if(e.source!=='timetree')return true;
  var tags=ttEventTags_(e),flag=['flagship electric','jacobus'],hi=['allaistair-kai','allistair-kai','andre','freddie/andre'];
  var cross=company==='Hi Service'&&tags.indexOf('jacobus')>=0&&/(gas|regulator|lpg)/i.test([e.customer,e.notes].join(' '));
  var allowed=company==='Flagship Solar'?flag:company==='Hi Service'?hi:[];
  var matches=tags.filter(function(t){return allowed.indexOf(t)>=0;});
  if(!matches.length&&!cross)return false;
  if(cross)return !user||user.role==='Admin'||[user.name,user.username].some(function(n){return /^jacobus(?:\s|$)/i.test(String(n||'').trim());});
  if(!user||user.role==='Admin'||(company==='Hi Service'&&user.role!=='Worker'))return true;
  var names=[user.name,user.username].map(ttTagKey_).map(function(n){return n.split(/\s+/)[0];});
  if(company==='Flagship Solar')return matches.some(function(t){return t==='flagship electric'?names.some(function(n){return ['jacobus','frank','ian','sangwani','sangwannyasulu','michael'].indexOf(n)>=0;}):names.indexOf(t)>=0;});
  return matches.some(function(t){return t.split(/[\/\-]/).some(function(n){return names.indexOf(n)>=0||(n==='kai'&&names.indexOf('kia')>=0)||(n==='allaistair'&&names.indexOf('allistair')>=0);});});
}



/** Keep album photos separate when TimeTree has not linked them to an event. */
function ttBackupAlbumUrl_(url,calendarId){
  return typeof url==='string'&&new RegExp('^https://album-attachment\\.timetreeapp\\.com/images/calendars/'+calendarId+'/[0-9]+/[A-Za-z0-9_.-]+(?:\\?[^#]*)?$').test(url);
}
function ttBackupAlbum_(deadline){
  var p=PropertiesService.getScriptProperties(),queueId=p.getProperty('TT_BACKUP_ALBUM_QUEUE_FILE_ID');
  if(!queueId)return {configured:false};
  if(p.getProperty('TT_BACKUP_ALBUM_COMPLETED_QUEUE')===queueId)return {complete:true,total:Number(p.getProperty('TT_BACKUP_ALBUM_TOTAL')||0),downloadedThisRun:0};
  var queue=JSON.parse(qaDisabled_.getFileById(queueId).getBlob().getDataAsString());
  var allowed=(p.getProperty('TIMETREE_ALLOWED_CALENDAR_IDS')||'63108444,96534365').split(',').map(function(x){return x.trim();});
  if(queue.version!==1||!/^\d+$/.test(String(queue.calendarId))||allowed.indexOf(String(queue.calendarId))<0||!Array.isArray(queue.photos))throw Error('Album export has an unapproved calendar or invalid schema');
  var folder=ttBackupFolder_('Calendar album'),row=Math.max(0,Number(p.getProperty('TT_BACKUP_ALBUM_ROW')||0)),downloaded=0,reused=0,existingNames={};
  if(!isFinite(row)||Math.floor(row)!==row||row>queue.photos.length)throw Error('Invalid album backup position; no files changed');
  p.setProperty('TT_BACKUP_ALBUM_TOTAL',String(queue.photos.length));
  var existingFiles=folder.getFiles();while(existingFiles.hasNext()){var existingFile=existingFiles.next();existingNames[existingFile.getName()]=true;}
  while(row<queue.photos.length&&Date.now()<deadline){
    var photo=queue.photos[row],url=photo&&photo.url;
    if(!ttBackupAlbumUrl_(url,String(queue.calendarId)))throw Error('Unapproved album image URL; backup position retained');
    var name='album-'+ttDigest_(url.split('?')[0]);
    if(existingNames[name])reused++;
    else{
      var response=qaDisabled_.fetch(url,{headers:{},followRedirects:false,muteHttpExceptions:true});
      if(response.getResponseCode()!==200)throw Error('Album image HTTP '+response.getResponseCode()+'; refresh the signed album export if links expired. Backup position retained');
      var blob=response.getBlob();if(!/^image\//i.test(String(blob.getContentType()||'')))throw Error('Album response is not an image; backup position retained');
      folder.createFile(blob.setName(name)).setDescription('TimeTree calendar '+queue.calendarId+' album; '+String(photo.sourceMonth||''));existingNames[name]=true;downloaded++;
    }
    row++;if(row%5===0)p.setProperty('TT_BACKUP_ALBUM_ROW',String(row));
  }
  p.setProperty('TT_BACKUP_ALBUM_ROW',String(row));
  var complete=row===queue.photos.length;
  if(complete){p.setProperty('TT_BACKUP_ALBUM_COMPLETED_AT',new Date().toISOString());p.setProperty('TT_BACKUP_ALBUM_COMPLETED_QUEUE',queueId);}
  return {complete:complete,archived:row,total:queue.photos.length,downloadedThisRun:downloaded,reusedThisRun:reused};
}
function ttBackupAlbumBatch_(deadline){
  // Keep the stock/timesheet write lock free while images download.
  var p=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock();if(!lock.tryLock(1000))return {busy:true};
  var token=Utilities.getUuid();
  try{
    if(Number(p.getProperty('TT_BACKUP_ALBUM_LEASE_UNTIL')||0)>Date.now())return {busy:true};
    p.setProperty('TT_BACKUP_ALBUM_LEASE',token);p.setProperty('TT_BACKUP_ALBUM_LEASE_UNTIL',String(deadline+60000));
  }finally{lock.releaseLock();}
  try{return ttBackupAlbum_(deadline);}
  finally{
    // A concurrent source import may hold the script lock. Let this lease expire
    // rather than turning a successful durable batch into a cleanup failure.
    if(lock.tryLock(1000))try{if(p.getProperty('TT_BACKUP_ALBUM_LEASE')===token){p.deleteProperty('TT_BACKUP_ALBUM_LEASE');p.deleteProperty('TT_BACKUP_ALBUM_LEASE_UNTIL');}}finally{lock.releaseLock();}
  }
}
function timeTreeBackupAlbumNow(){
  var result=ttBackupAlbumBatch_(Date.now()+200000);console.log(JSON.stringify(result));return result;
}


/** Five-minute read-only TimeTree -> Drive backup. Never removes source data. */
var TT_BACKUP_FOLDER_ID_='1FUjnowziz9p_CTe_HCXYh7ky58f9ZRoM';
function authorizeTimeTreeBackup(){
  // Run interactively as the owner to request any outstanding Google Drive consent.
  var folder=ttBackupFolder_('Calendar records');
  console.log('Backup folder access confirmed: '+folder.getName());
  return {ok:true,folderId:folder.getId()};
}
function ttBackupFolder_(name){
  var root=qaDisabled_.getFolderById(TT_BACKUP_FOLDER_ID_);
  if(!name)return root;
  var folders=root.getFoldersByName(name);return folders.hasNext()?folders.next():root.createFolder(name);
}
function ttBackupJson_(folder,name,value){
  var text=JSON.stringify(value),digest=ttDigest_(text),filename=name+'-'+digest+'.json';
  var existing=folder.getFilesByName(filename);
  return existing.hasNext()?existing.next():folder.createFile(Utilities.newBlob(text,'application/json',filename));
}
function ttBackupMirror_(deadline){
  var p=PropertiesService.getScriptProperties(),ss=qaSheets_.getActiveSpreadsheet();
  var folder=ttBackupFolder_('Calendar records'),count=0;
  var sources=['TimeTreeEvents','TimeTreeHistory','TimeTreeSourceArchive','ScheduledJobs'].map(function(name){
    return {book:ss,tab:name,key:name};
  });
  var calendar=flagshipCalendarSpreadsheet_();
  sources.push({book:calendar,tab:'ScheduledJobs',key:'FlagshipScheduledJobs'});
  ['TimeTreeEvents','TimeTreeHistory','TimeTreeSourceArchive','CalendarNotifications','TimeTreeGoogleSync'].forEach(function(name){sources.push({book:calendar,tab:name,key:'Calendar_'+name});});
  sources.forEach(function(source){
    var name=source.key,sh=source.book.getSheetByName(source.tab);if(!sh||sh.getLastRow()<2||Date.now()>deadline)return;
    var last=sh.getLastRow(),width=sh.getLastColumn(),key='TT_BACKUP_ROW_'+name,row=Math.max(2,Number(p.getProperty(key)||2));
    if(row>last)row=2;
    // Bounded blocks avoid the Sheets 50,000-character cell limit in backup files.
    for(var n=0;n<5&&row<=last&&Date.now()<deadline;n++){
      var size=Math.min(50,last-row+1),rows=sh.getRange(row,1,size,width).getValues();
      ttBackupJson_(folder,name+'-rows-'+row,{version:1,sheet:name,startRow:row,headers:sh.getRange(1,1,1,width).getValues()[0],rows:rows});
      row+=size;count+=size;p.setProperty(key,String(row));
    }
  });return count;
}
function ttBackupMediaLinks_(value){
  var links=[],seen={};
  function scan(v,depth){
    if(!v||typeof v!=='object'||depth>8)return;
    if(Array.isArray(v)){v.forEach(function(x){scan(x,depth+1);});return;}
    Object.keys(v).forEach(function(k){var x=v[k];
      if(k==='object_key'&&typeof x==='string'){
        var imageUrl=ttBackupImageUrl_(x);if(imageUrl&&!seen[imageUrl]){seen[imageUrl]=true;links.push(imageUrl);}
      }
      if(typeof x==='string'&&/^(image_url|photo_url|original_url|download_url|url|src|imageUrl|photoUrl|originalUrl|downloadUrl)$/.test(k)){
        var host=/^https:\/\/([^\/?#]+)(?:[\/?#]|$)/i.exec(x);
        if(host&&/^(?:[a-z0-9-]+\.)*(?:timetreeapp\.com|timetree\.com)$/i.test(host[1])&&!seen[x]){seen[x]=true;links.push(x);}
      }else if(x&&typeof x==='object')scan(x,depth+1);
    });
  }scan(value,0);return links;
}
function ttBackupImageUrl_(key){
  // Comment images use object keys, not absolute URLs. Keep the host fixed.
  if(typeof key!=='string')return '';
  key=key.replace(/^\/+/, '');
  if(!/^[A-Za-z0-9][A-Za-z0-9_./-]*$/.test(key)||key.indexOf('..')>=0)return '';
  return 'https://attachments.timetreeapp.com/'+key;
}
function ttBackupActivities_(deadline){
  var p=PropertiesService.getScriptProperties();
  if(Number(p.getProperty('TIMETREE_AUTH_RETRY_AFTER')||0)>Date.now())return {paused:true};
  var sh=typeof ttEventSheet_==='function'?ttEventSheet_():qaSheets_.getActiveSpreadsheet().getSheetByName('TimeTreeEvents');
  if(!sh||sh.getLastRow()<2)return {events:0};
  var last=sh.getLastRow(),row=Math.max(2,Number(p.getProperty('TT_BACKUP_ACTIVITY_ROW')||2));if(row>last)row=2;
  var folder=ttBackupFolder_('Activities and attachments'),processed=0,skipped=0;
  var allowed=(p.getProperty('TIMETREE_ALLOWED_CALENDAR_IDS')||'63108444,96534365').split(',').map(function(id){return id.trim();});
  // Resume within an event as well as between events. Large albums are never marked complete early.
  while(row<=last&&Date.now()<deadline&&processed<10){
    var e=JSON.parse(sh.getRange(row,4).getValue()),key='TT_BACKUP_ACTIVITY_CURSOR',state=null;
    // Older mirror records stay intact when the backup account has a narrower calendar share.
    if(allowed.indexOf(String(e.sourceCalendarId))<0){row++;skipped++;p.setProperty('TT_BACKUP_ACTIVITY_ROW',String(row));continue;}
    try{state=JSON.parse(p.getProperty(key)||'null');}catch(ignore){}
    if(!state||state.id!==e.id)state={id:e.id,cursor:null,seen:[],page:0,mediaIndex:0};
    var path='/calendar/'+encodeURIComponent(e.sourceCalendarId)+'/event/'+encodeURIComponent(e.sourceEventId)+'/activities';
    var page=ttSessionFetch_(path+(state.cursor===null?'':'?since='+encodeURIComponent(state.cursor))).json;
    var feed=Array.isArray(page.event_activities)?page.event_activities:page.activities;
    if(!Array.isArray(feed))throw Error('TimeTree activity schema changed; backup cursor retained');
    ttBackupJson_(folder,'activities-'+ttDigest_(e.id)+'-page-'+state.page,{bookingId:e.id,sourceEvent:e.raw,activities:page});
    var links=ttBackupMediaLinks_({source:e.raw,activities:feed}),cookie=ttSessionCookie_();
    for(var i=state.mediaIndex;i<links.length;i++){
      if(Date.now()>deadline){state.mediaIndex=i;p.setProperty(key,JSON.stringify(state));return {events:processed,partial:true};}
      var name='media-'+ttDigest_(links[i]),files=folder.getFilesByName(name);
      if(!files.hasNext()){
        var response=qaDisabled_.fetch(links[i],{headers:/^https:\/\/attachments\.timetreeapp\.com\//.test(links[i])?{}:{Cookie:cookie},followRedirects:false,muteHttpExceptions:true});
        if(response.getResponseCode()!==200)throw Error('Attachment HTTP '+response.getResponseCode()+'; backup cursor retained');
        var blob=response.getBlob(),mime=String(blob.getContentType()||'').toLowerCase();
        if(!/^(image\/|video\/|application\/pdf)/.test(mime))throw Error('Unsupported attachment type; backup cursor retained');
        folder.createFile(blob.setName(name)).setDescription('TimeTree booking '+e.id);
      }
      state.mediaIndex=i+1;p.setProperty(key,JSON.stringify(state));
    }
    ttBackupRecordMedia_(folder,e.id,links.map(function(url){return 'media-'+ttDigest_(url);}),page.chunk!==true);
    if(page.chunk===true){
      if(page.since==null||state.seen.indexOf(String(page.since))>=0)throw Error('TimeTree activity cursor did not advance');
      state.seen.push(String(page.since));state.cursor=page.since;state.page++;state.mediaIndex=0;
      if(state.seen.length>300)throw Error('TimeTree activity pagination requires review');
      p.setProperty(key,JSON.stringify(state));
    }else{row++;processed++;p.setProperty('TT_BACKUP_ACTIVITY_ROW',String(row));p.deleteProperty(key);}
  }
  if(row>last)p.setProperty('TT_BACKUP_ACTIVITY_COMPLETED_AT',new Date().toISOString());
  return {events:processed,skippedOutsideSharedCalendars:skipped,nextRow:row,totalRows:last-1};
}
function ttBackupMediaManifestName_(id){return 'jobcard-media-'+ttDigest_(id)+'.json';}
function ttBackupRecordMedia_(folder,id,names,complete){
  var filename=ttBackupMediaManifestName_(id),files=folder.getFilesByName(filename),file=files.hasNext()?files.next():null;
  var manifest=file?JSON.parse(file.getBlob().getDataAsString()):{version:1,bookingId:id,names:[]};
  if(manifest.version!==1||manifest.bookingId!==id||!Array.isArray(manifest.names))throw Error('Unexpected archived media manifest; backup cursor retained');
  names.forEach(function(name){if(manifest.names.indexOf(name)<0)manifest.names.push(name);});
  manifest.complete=complete===true;manifest.imageFormatRevision=2;manifest.updatedAt=new Date().toISOString();
  var json=JSON.stringify(manifest);
  if(file)file.setContent(json);else folder.createFile(Utilities.newBlob(json,'application/json',filename));
}
/** Read archived job-card images only after the caller has checked booking permissions. */
function ttBackupCachedPhotos_(id){
  var root=qaDisabled_.getFolderById(TT_BACKUP_FOLDER_ID_),folders=root.getFoldersByName('Activities and attachments');
  if(!folders.hasNext())return null;
  var folder=folders.next(),files=folder.getFilesByName(ttBackupMediaManifestName_(id)),manifest=null,names=[];
  if(files.hasNext()){
    try{manifest=JSON.parse(files.next().getBlob().getDataAsString());}catch(ignore){return null;}
    if(manifest.version!==1||manifest.bookingId!==id||!Array.isArray(manifest.names))return null;
    names=manifest.names;
  }else if(typeof folder.searchFiles==='function'){
    var old=folder.searchFiles("trashed = false and fullText contains '\"TimeTree booking "+id+"\"'");
    while(old.hasNext()&&names.length<12){var file=old.next();if(file.getDescription()==='TimeTree booking '+id)names.push(file.getName());}
  }
  var photos=[],unavailable=0;
  for(var i=0;i<names.length&&photos.length<12;i++){
    if(!/^media-[a-f0-9]{64}$/.test(String(names[i]))){unavailable++;continue;}
    var matches=folder.getFilesByName(names[i]);if(!matches.hasNext()){unavailable++;continue;}
    var file=matches.next(),mime=String(file.getMimeType()||'').toLowerCase();
    if(!/^image\/(jpeg|png|webp)$/.test(mime))continue;
    var bytes=file.getBlob().getBytes();if(bytes.length>2000000){unavailable++;continue;}
    photos.push({id:names[i],name:'TimeTree photo '+(photos.length+1),mimeType:mime,dataUrl:'data:'+mime+';base64,'+Utilities.base64Encode(bytes)});
  }
  if(!photos.length&&(!manifest||!manifest.complete||manifest.imageFormatRevision!==2||unavailable))return null;
  return {ok:true,bookingId:id,photos:photos,downloaded:photos.length,failedDownloads:unavailable,cached:true,archived:true,archiveComplete:!!(manifest&&manifest.complete)};
}
function ttBackupActivitiesBatch_(deadline){
  var p=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock();if(!lock.tryLock(1000))return {busy:true};
  var token=Utilities.getUuid();
  try{
    if(Number(p.getProperty('TT_BACKUP_ACTIVITY_LEASE_UNTIL')||0)>Date.now())return {busy:true};
    p.setProperty('TT_BACKUP_ACTIVITY_LEASE',token);p.setProperty('TT_BACKUP_ACTIVITY_LEASE_UNTIL',String(deadline+60000));
  }finally{lock.releaseLock();}
  try{return ttBackupActivities_(deadline);}
  finally{if(lock.tryLock(1000))try{if(p.getProperty('TT_BACKUP_ACTIVITY_LEASE')===token){p.deleteProperty('TT_BACKUP_ACTIVITY_LEASE');p.deleteProperty('TT_BACKUP_ACTIVITY_LEASE_UNTIL');}}finally{lock.releaseLock();}}
}
function timeTreeBackupTick(){
  var p=PropertiesService.getScriptProperties(),started=Date.now(),status={at:new Date().toISOString(),fullSourceBackup:false};
  // Always preserve existing mirror data, even while TimeTree login is unavailable.
  if(typeof ttGoogleSyncBatch_==='function')try{status.google=ttGoogleSyncBatch_(Math.min(started+45000,Date.now()+35000));}catch(err){status.googleError=String(err.message||err);}
  if(typeof ttGoogleIndexBatch_==='function')try{status.readIndex=ttGoogleIndexBatch_(Date.now()+15000);}catch(err){status.indexError=String(err.message||err);}
  try{
    if(typeof ttGoogleLease_==='function')status.rowsBackedUp=ttGoogleLease_('MIRROR_BACKUP',Date.now()+90000,function(){return ttBackupMirror_(Date.now()+90000);});
    else{var lock=LockService.getScriptLock();if(!lock.tryLock(1000))return {busy:true};try{status.rowsBackedUp=ttBackupMirror_(started+90000);}finally{lock.releaseLock();}}
  }catch(err){status.driveError=String(err.message||err);}
  if(!p.getProperty('TT_BACKUP_LAST_SYNC_AT')||Date.now()-Number(p.getProperty('TT_BACKUP_LAST_SYNC_AT'))>=240000){
    if(Number(p.getProperty('TIMETREE_AUTH_RETRY_AFTER')||0)>Date.now())status.sync='waiting for sign-in cooldown';
    else try{var sync=timeTreeSyncScheduled();status.sync=sync&&sync.busy?'busy':'ok';if(!sync||!sync.busy)p.setProperty('TT_BACKUP_LAST_SYNC_AT',String(Date.now()));}catch(err){status.syncError=String(err.message||err);}
  }
  try{status.activities=ttBackupActivitiesBatch_(Math.min(started+270000,Date.now()+90000));}catch(err){status.activityError=String(err.message||err);}
  if(typeof ttBackupAlbumBatch_==='function')try{status.album=ttBackupAlbumBatch_(Math.min(started+270000,Date.now()+90000));}catch(err){status.albumError=String(err.message||err);}
  status.retryAfter=p.getProperty('TIMETREE_AUTH_RETRY_AFTER')||null;
  p.setProperty('TIMETREE_BACKUP_STATUS',JSON.stringify(status));console.log(JSON.stringify(status));return status;
}
function installTimeTreeFiveMinuteBackup(){
  // Remove only the superseded TimeTree timer; every unrelated trigger is preserved.
  var triggers=qaScript_.getProjectTriggers();
  if(!triggers.some(function(t){return t.getHandlerFunction()==='timeTreeBackupTick';}))qaScript_.newTrigger('timeTreeBackupTick').timeBased().everyMinutes(5).create();
  triggers.filter(function(t){return t.getHandlerFunction()==='timeTreeSyncScheduled';}).forEach(function(t){qaScript_.deleteTrigger(t);});
  console.log('TimeTree backup and sync every 5 minutes. Existing data is backed up during login cooldown.');
  return {ok:true,folderUrl:'https://drive.google.com/drive/folders/'+TT_BACKUP_FOLDER_ID_,minutes:5};
}



/** One-way, company-scoped TimeTree -> Google Calendar integration.
 * TimeTree retains authority over its source bookings; app-native Google
 * bookings and existing unlinked Google events are never overwritten.
 * The stable source ID is the Google event ID's input, NOT title or time.
 */
var TT_GOOGLE_LEDGER_='TimeTreeGoogleSync',TT_GOOGLE_HEADERS_=['Source ID','Source digest','State','Google ID','Checked at','Reason','Source snapshot','Managed'];
function ttGoogleMeta_(g){return g&&g.extendedProperties&&g.extendedProperties.private||{};}
function ttGoogleManaged_(g){return ttGoogleMeta_(g).timeTreeManaged==='1';}
function ttGoogleCompanies_(e){
  return ['Flagship Solar','Hi Service'].filter(function(company){return Array.isArray(e.targets)&&e.targets.indexOf(company)>=0&&ttTagVisible_(e,company,{role:'Admin'});});
}
function ttGoogleResource_(e,companies){
  var start=Number(e.startAt),end=Number(e.endAt),allDay=e.allDay===true;
  if(!isFinite(start)||!isFinite(end)||end<start)throw Error('Invalid source event interval');
  var rec=(e.recurrences||[]).map(function(line){
    if(typeof line!=='string'||! /^(RRULE|RDATE|EXDATE)(?:;[^:]*)?:/.test(line)||line.length>3000)throw Error('Unsupported recurrence rule');
    // TimeTree uses inclusive all-day end dates and UTC EXDATE timestamps.
    // Google requires exclusive end dates and date-valued all-day exceptions.
    if(allDay&&/^(EXDATE|RDATE)(?:;[^:]*)?:/.test(line)){
      var kind=line.split(/[;:]/)[0],values=line.slice(line.indexOf(':')+1).split(',');
      if(values.some(function(v){return !/^\d{8}(?:T000000Z)?$/.test(v);}))throw Error('All-day recurrence exception needs review');
      return kind+';VALUE=DATE:'+values.map(function(v){return v.slice(0,8);}).join(',');
    }
    return line;
  });
  if(rec.length>100)throw Error('Too many recurrence rules');
  var body={summary:'['+companies.join(' / ')+'] '+String(e.customer||'(Untitled booking)'),
    location:String(e.site||''),description:[String(e.notes||''),e.jobType?'TimeTree label: '+e.jobType:'',e.technician?'TimeTree members: '+e.technician:'','Source: '+e.sourceUrl].filter(Boolean).join('\n\n'),
    start:allDay?{date:e.date}:{dateTime:new Date(start).toISOString(),timeZone:e.timeZone||'Africa/Johannesburg'},
    end:allDay?{date:workGoogleNextDay_(e.endDate||e.date)}:{dateTime:new Date(end>start?end:start+60000).toISOString(),timeZone:e.timeZone||'Africa/Johannesburg'},
    recurrence:rec,reminders:{useDefault:false,overrides:[]},visibility:'default',
    extendedProperties:{private:{timeTreeManaged:'1',timeTreeId:e.id,timeTreeTargets:companies.join('|'),company:companies[0],sourceRevision:String(e.sourceUpdatedAt||0)}}};
  // Preserve source identity and semantic payload independently of unrelated raw changes.
  body.extendedProperties.private.timeTreeHash=ttDigest_(JSON.stringify(body));
  return body;
}
function ttGoogleTitle_(value){return String(value||'').replace(/^\[(?:Flagship(?: Solar)?|Hi Service)(?:\s*\/\s*(?:Flagship(?: Solar)?|Hi Service))*\]\s*/i,'').replace(/\s+/g,' ').trim().toLowerCase();}
function ttGoogleSameInterval_(a,b){
  if(a.start&&a.start.date&&b.start&&b.start.date)return a.start.date===b.start.date&&a.end.date===b.end.date;
  if(!a.start||!a.end||!b.start||!b.end||!a.start.dateTime||!b.start.dateTime)return false;
  return Math.abs(Date.parse(a.start.dateTime)-Date.parse(b.start.dateTime))<60000&&Math.abs(Date.parse(a.end.dateTime)-Date.parse(b.end.dateTime))<60000;
}
function ttGoogleExistingMatch_(body){
  var date=body.start.date||String(body.start.dateTime).slice(0,10),end=body.end.date||String(body.end.dateTime).slice(0,10);
  var min=new Date(Date.parse(date+'T00:00:00Z')-86400000).toISOString(),max=new Date(Date.parse(end+'T00:00:00Z')+2*86400000).toISOString(),token='',pages=0;
  do{
    var response=workGoogleRequest_('get','/events?maxResults=250&singleEvents=true&showDeleted=false&timeMin='+encodeURIComponent(min)+'&timeMax='+encodeURIComponent(max)+(token?'&pageToken='+encodeURIComponent(token):''));
    var found=(response.items||[]).find(function(g){return g.status!=='cancelled'&&ttGoogleTitle_(g.summary)===ttGoogleTitle_(body.summary)&&ttGoogleSameInterval_(g,body);});
    if(found)return found.id;
    token=response.nextPageToken||'';if(++pages>=15&&token)throw Error('Existing Google bookings require a narrower duplicate check');
  }while(token);
  return '';
}
function ttGoogleOverrideSafe_(e){
  if(!e.recurringUuid)return true;
  var parent=ttEventRecord_('tt:'+e.sourceCalendarId+':'+e.recurringUuid);
  if(!parent||parent.status==='ARCHIVED'||!ttGoogleCompanies_(parent).length)return true;
  var day=String(e.date).replace(/-/g,'');
  // Only copy the separate exception when the series explicitly excludes its date.
  return (parent.recurrences||[]).some(function(r){return /^EXDATE(?:;[^:]*)?:/.test(r)&&r.slice(r.indexOf(':')+1).split(',').some(function(v){return v.slice(0,8)===day;});});
}
function ttGooglePublish_(e,snapshot,wasManaged,previousAttempt){
  var companies=ttGoogleCompanies_(e),id=workGoogleId_('TimeTree',e.id),past=Date.parse(snapshot)||0,fresh=past>0&&Date.now()-past<=24*60*60*1000;
  if(!/^tt:\d+:[A-Za-z0-9_-]+$/.test(String(e.id))||e.source!=='timetree')throw Error('Invalid TimeTree source identity');
  // Never publish future or indefinite repeating events from an old archive.
  if(e.status!=='ARCHIVED'&&companies.length&&(!fresh&&(Number(e.endAt)>past||(e.recurrences||[]).length)))return {state:'DEFERRED',reason:'Waiting for a fresh TimeTree source read'};
  // An unapproved/archived record with no previously managed copy never needs a Google request.
  if((e.status==='ARCHIVED'||!companies.length)&&!wasManaged&&!previousAttempt)return {state:'SKIPPED',reason:'Not an active approved booking'};
  if(e.status!=='ARCHIVED'&&companies.length&&!ttGoogleOverrideSafe_(e))return {state:'REVIEW',reason:'Recurring exception has no matching source exclusion'};
  var existing=null;try{existing=workGoogleRequest_('get','/events/'+encodeURIComponent(id));}catch(err){if(err.googleCode!==404&&err.googleCode!==410)throw err;}
  if(existing&&(!ttGoogleManaged_(existing)||ttGoogleMeta_(existing).timeTreeId!==e.id))return {state:'REVIEW',reason:'Google identity conflict; untouched',id:id};
  if(e.status==='ARCHIVED'||!companies.length){
    if(existing&&existing.status!=='cancelled')workGoogleRequest_('patch','/events/'+encodeURIComponent(id)+'?sendUpdates=none',{status:'cancelled'},existing.etag);
    return {state:'CANCELLED',id:id,reason:'Explicit source cancellation or company tag removal'};
  }
  var resource=ttGoogleResource_(e,companies),hash=resource.extendedProperties.private.timeTreeHash;
  if(existing){
    if(existing.status==='cancelled')return {state:'REVIEW',id:id,reason:'Google copy was cancelled; no duplicate or resurrection created'};
    if(ttGoogleMeta_(existing).timeTreeHash===hash)return {state:'SYNCED',id:id,reason:'Unchanged'};
    resource.extendedProperties.private=Object.assign({},ttGoogleMeta_(existing),resource.extendedProperties.private);
    workGoogleRequest_('patch','/events/'+encodeURIComponent(id)+'?sendUpdates=none',resource,existing.etag);
    return {state:'SYNCED',id:id,reason:'Updated'};
  }
  if(wasManaged)return {state:'REVIEW',id:id,reason:'Previously synced Google copy is missing; not recreated'};
  var match=ttGoogleExistingMatch_(resource);
  if(match)return {state:'REVIEW',id:match,reason:'Matching Google booking already exists; untouched'};
  resource.id=id;
  try{workGoogleRequest_('post','/events?sendUpdates=none',resource);}
  catch(err){if(err.googleCode!==409)throw err;var found=workGoogleRequest_('get','/events/'+encodeURIComponent(id));if(!ttGoogleManaged_(found)||ttGoogleMeta_(found).timeTreeId!==e.id||ttGoogleMeta_(found).timeTreeHash!==hash)throw Error('Google event ID conflict; no overwrite');}
  return {state:'SYNCED',id:id,reason:'Created'};
}
function ttGoogleLease_(name,deadline,run){
  var props=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock(),key='TT_'+name+'_LEASE';
  if(!lock.tryLock(1000))return {busy:true};
  var token=Utilities.getUuid();
  try{if(Number(props.getProperty(key+'_UNTIL')||0)>Date.now())return {busy:true};props.setProperty(key,token);props.setProperty(key+'_UNTIL',String(deadline+60000));}
  finally{lock.releaseLock();}
  try{return run();}
  finally{if(lock.tryLock(1000))try{if(props.getProperty(key)===token){props.deleteProperty(key);props.deleteProperty(key+'_UNTIL');}}finally{lock.releaseLock();}}
}
function ttGoogleSyncBatch_(deadline){
  deadline=Math.min(Number(deadline)||Date.now()+35000,Date.now()+35000);
  if(PropertiesService.getScriptProperties().getProperty('TT_GOOGLE_ENABLED')!=='1')return {ok:true,disabled:true,processed:0};
  return ttGoogleLease_('GOOGLE',deadline,function(){
    var props=PropertiesService.getScriptProperties(),book=ttMirrorBook_(),source=book.getSheetByName(TT_EVENTS_);
    if(!source||source.getLastRow()<2)return {ok:true,processed:0,pending:0};
    var snapshot=props.getProperty('TIMETREE_LAST_IMPORT_AT')||'',ledger=ttSheet_(TT_GOOGLE_LEDGER_,TT_GOOGLE_HEADERS_,book),previous=new Map();
    if(ledger.getLastRow()>1)ledger.getRange(2,1,ledger.getLastRow()-1,8).getValues().forEach(function(r,i){if(r[0])previous.set(String(r[0]),{row:i+2,data:r});});
    var pending=[];
    source.getRange(2,1,source.getLastRow()-1,3).getValues().forEach(function(r,i){
      if(!r[0])return;var old=previous.get(String(r[0])),state=old&&old.data[2];
      if(old&&String(old.data[1])===String(r[2])+':v2'&&(state==='DEFERRED'?old.data[6]===snapshot:state==='ERROR'?Date.now()-Number(old.data[4])<3600000:true))return;
      pending.push({row:i+2,id:String(r[0]),updated:Number(r[1])||0,digest:String(r[2]),old:old});
    });
    pending.sort(function(a,b){return b.updated-a.updated||b.row-a.row;});
    var counts={ok:true,processed:0,synced:0,review:0,deferred:0,skipped:0,cancelled:0,errors:0,pending:pending.length};
    for(var i=0;i<pending.length&&i<60&&counts.synced+counts.cancelled<20&&Date.now()<deadline;i++){
      var x=pending[i],r=source.getRange(x.row,1,1,4).getValues()[0],result;
      if(r[0]!==x.id||String(r[2])!==x.digest)continue; // Source changed while this batch was queued.
      try{var e=JSON.parse(r[3]),old=x.old&&x.old.data,managed=!!(old&&(old[7]===true||old[7]==='true'||['SYNCED','CANCELLED'].indexOf(old[2])>=0));var perSource=props.getProperty('TT_SOURCE_LAST_READ_'+e.sourceCalendarId)||snapshot;result=ttGooglePublish_(e,perSource,managed,!!(old&&['ERROR','SYNCED','CANCELLED','REVIEW'].indexOf(old[2])>=0));}
      catch(error){result={state:'ERROR',reason:String(error.message||error).slice(0,250)};}
      // Keep evidence of previously managed copies if a later change fails.
      if(x.old&&x.old.data[3]&&['DEFERRED','ERROR','REVIEW'].indexOf(result.state)>=0&&!result.id)result.id=x.old.data[3];
      var wasManaged=!!(x.old&&(x.old.data[7]===true||x.old.data[7]==='true'||['SYNCED','CANCELLED'].indexOf(x.old.data[2])>=0));
      var values=[x.id,x.digest+':v2',result.state,result.id||'',Date.now(),result.reason||'',snapshot,wasManaged||result.state==='SYNCED'||result.state==='CANCELLED'];
      if(x.old)ledger.getRange(x.old.row,1,1,8).setValues([values]);else ledger.appendRow(values);
      counts.processed++;counts.pending--;
      var key={SYNCED:'synced',REVIEW:'review',DEFERRED:'deferred',SKIPPED:'skipped',CANCELLED:'cancelled',ERROR:'errors'}[result.state];counts[key]++;
      if(result.state==='ERROR'&&/access needs authorisation|\(429\)|\(403\)|\(503\)/i.test(result.reason))break;
    }
    props.setProperty('TT_GOOGLE_LAST_BATCH',JSON.stringify(Object.assign({at:new Date().toISOString()},counts)));
    return counts;
  });
}
/** Bounded, resumable compact read index for the copied mirror. Never required
 * for a correct read; only a fully reconciled revision is served by the app. */
function ttGoogleIndexBatch_(deadline){
  return ttGoogleLease_('INDEX',deadline,function(){
    var props=PropertiesService.getScriptProperties(),book=ttMirrorBook_(),source=book.getSheetByName(TT_EVENTS_);
    if(!source)return {complete:false,rows:0};
    var rev=props.getProperty('TIMETREE_VIEW_SOURCE_REV')||'initial',index=ttSheet_('TimeTreeCalendarIndex',['ID','Start ms','End ms','Recurring','View JSON'],book),last=source.getLastRow();
    if(props.getProperty('TIMETREE_VIEW_INDEX_REV')===rev&&index.getLastRow()===last)return {complete:true,rows:last-1};
    var row=props.getProperty('TT_INDEX_BUILD_REV')===rev?Math.max(2,Number(props.getProperty('TT_INDEX_BUILD_ROW'))||2):2;
    props.setProperty('TT_INDEX_BUILD_REV',rev);
    var count=0;
    while(row<=last&&Date.now()<deadline&&count<1200){
      var size=Math.min(200,last-row+1),values=source.getRange(row,1,size,5).getValues().map(function(r){
        var e=JSON.parse(r[3]);delete e.raw;e.updatedAt=r[4] instanceof Date?r[4].getTime():Number(r[4])||0;
        return [e.id,Number(e.startAt),Number(e.endAt),!!(e.recurrences||[]).length,JSON.stringify(e)];
      });
      if(index.getMaxRows()<row+size-1)index.insertRowsAfter(index.getMaxRows(),row+size-1-index.getMaxRows());
      index.getRange(row,1,size,5).setValues(values);row+=size;count+=size;props.setProperty('TT_INDEX_BUILD_ROW',String(row));
    }
    var complete=row>last&&(props.getProperty('TIMETREE_VIEW_SOURCE_REV')||'initial')===rev&&source.getLastRow()===last;
    if(complete){props.setProperty('TIMETREE_VIEW_INDEX_REV',rev);props.deleteProperty('TT_INDEX_BUILD_ROW');props.deleteProperty('TT_INDEX_BUILD_REV');}
    return {complete:complete,rows:row-2,total:last-1};
  });
}
function ttGoogleAdminStatus_(body){
  var u=auth_(body,['Admin']);if(u.role!=='Admin')throw Error('Administrator required');
  var p=PropertiesService.getScriptProperties(),book=ttMirrorBook_(),source=book.getSheetByName(TT_EVENTS_),sh=book.getSheetByName(TT_GOOGLE_LEDGER_),states={};
  if(sh&&sh.getLastRow()>1)sh.getRange(2,3,sh.getLastRow()-1,1).getValues().forEach(function(r){states[r[0]]=(states[r[0]]||0)+1;});
  var batch=null;try{batch=JSON.parse(p.getProperty('TT_GOOGLE_LAST_BATCH')||'null');}catch(ignore){}
  return {ok:true,sourceRows:source?Math.max(0,source.getLastRow()-1):0,sourceLastImport:p.getProperty('TIMETREE_LAST_IMPORT_AT')||'',sourceStatus:p.getProperty('TIMETREE_LAST_RUN_STATUS')||'Not recorded',sourceRetryAfter:Number(p.getProperty('TIMETREE_AUTH_RETRY_AFTER'))||0,states:states,lastBatch:batch,indexReady:!!ttCalendarIndex_(),calendarId:WORK_GOOGLE_CALENDAR_ID_,enabled:p.getProperty('TT_GOOGLE_ENABLED')==='1',timerActive:qaScript_.getProjectTriggers().some(function(t){return ['timeTreeBackupTick','timeTreeGoogleTick'].indexOf(t.getHandlerFunction())>=0;})};
}
function timeTreeGoogleTick(){
  var p=PropertiesService.getScriptProperties(),source='';
  if(Number(p.getProperty('TIMETREE_AUTH_RETRY_AFTER')||0)<=Date.now())try{source=timeTreeSyncScheduled();}catch(error){source={error:String(error.message||error)};}
  else source={paused:true};
  var google=ttGoogleSyncBatch_(Date.now()+35000),index=ttGoogleIndexBatch_(Date.now()+15000);
  return {ok:true,source:source,google:google,index:index};
}
function ttGoogleAdminAction_(body){
  var u=auth_(body,['Admin']);if(u.role!=='Admin')throw Error('Administrator required');
  if(body.action==='timeTreeGoogleReadSource'){
    var p=PropertiesService.getScriptProperties(),until=Number(p.getProperty('TIMETREE_AUTH_RETRY_AFTER'))||0;
    if(until>Date.now())return {ok:true,source:{paused:true,retryAfter:until}};
    try{return {ok:true,source:timeTreeSyncScheduled()};}catch(error){return {ok:true,source:{error:String(error.message||error)}};}
  }
  if(body.action!=='timeTreeGoogleSync')throw Error('Unsupported sync action');
  // Use the existing five-minute backup timer; install a dedicated fallback only if absent.
  if(!qaScript_.getProjectTriggers().some(function(t){return ['timeTreeBackupTick','timeTreeGoogleTick'].indexOf(t.getHandlerFunction())>=0;}))
    qaScript_.newTrigger('timeTreeGoogleTick').timeBased().everyMinutes(5).create();
  PropertiesService.getScriptProperties().setProperty('TT_GOOGLE_ENABLED','1');
  var batch=ttGoogleSyncBatch_(Date.now()+35000),index=ttGoogleIndexBatch_(Date.now()+15000);
  return {ok:true,batch:batch,index:index};
}


/** Server-only TimeTree sessions. Never return cookies or credentials to clients. */
function ttSessionCookie_(){
  var props=PropertiesService.getScriptProperties();
  var email=props.getProperty('TIMETREE_EMAIL'),password=props.getProperty('TIMETREE_PASSWORD');
  if(!email||!password)throw Error('TimeTree read credentials are not configured');
  var key=ttDigest_(email+'\n'+password);
  function saved(){try{var s=JSON.parse(props.getProperty('TIMETREE_SESSION_JSON')||'null');return s&&s.key===key&&s.cookie?s.cookie:'';}catch(ignore){return '';}}
  var cookie=saved();if(cookie)return cookie;
  // User lock is distinct from the scheduled sync's script lock.
  var lock=LockService.getUserLock();lock.waitLock(15000);
  try{
    cookie=saved();if(cookie)return cookie;
    if(props.getProperty('TIMETREE_AUTH_FAILURE_KEY')===key&&Number(props.getProperty('TIMETREE_AUTH_RETRY_AFTER'))>Date.now())throw Error('TimeTree sign-in is paused after a failed attempt; existing bookings retained');
    try{
      var login=ttFetch_('/auth/email/signin','',{uid:email,password:password,uuid:Utilities.getUuid().replace(/-/g,'')});
      cookie=ttCookie_(login.headers);if(!cookie)throw Error('TimeTree did not issue a session');
      props.setProperty('TIMETREE_SESSION_JSON',JSON.stringify({key:key,cookie:cookie}));
      props.setProperty('TIMETREE_AUTH_FAILURES','0');props.setProperty('TIMETREE_AUTH_RETRY_AFTER','0');
      return cookie;
    }catch(err){
      var failures=props.getProperty('TIMETREE_AUTH_FAILURE_KEY')===key?Math.min(6,Number(props.getProperty('TIMETREE_AUTH_FAILURES')||0)+1):1;
      props.setProperty('TIMETREE_AUTH_FAILURE_KEY',key);
      props.setProperty('TIMETREE_AUTH_FAILURES',String(failures));
      props.setProperty('TIMETREE_AUTH_RETRY_AFTER',String(Date.now()+Math.min(21600000,900000*Math.pow(2,failures-1))));
      throw Error('TimeTree sign-in failed; automatic retries paused: '+String(err.message||err));
    }
  }finally{lock.releaseLock();}
}
function ttSessionTransientReadError_(err){
  return err&&err.httpStatus!==401&&/(?:read request|timed?\s*out|connection reset|temporarily unavailable)/i.test(String(err.message||err));
}
function ttSessionFetch_(path){
  var cookie=ttSessionCookie_();
  try{return ttFetch_(path,cookie);}catch(err){
    // Retry only transient read failures. GETs are safe to repeat with the same session.
    if(err.httpStatus!==401&&ttSessionTransientReadError_(err)){
      Utilities.sleep(700);
      try{return ttFetch_(path,cookie);}catch(retryReadError){err=retryReadError;}
    }
    // A bad request or a permission error is not proof of an expired session.
    if(err.httpStatus!==401)throw err;
    var props=PropertiesService.getScriptProperties();
    var lock=LockService.getUserLock();lock.waitLock(15000);
    try{var s=JSON.parse(props.getProperty('TIMETREE_SESSION_JSON')||'null');if(s&&s.cookie===cookie)props.setProperty('TIMETREE_SESSION_JSON','');}
    finally{lock.releaseLock();}
    try{return ttFetch_(path,ttSessionCookie_());}catch(retryError){
      if(retryError.httpStatus===401){
        var latest=JSON.parse(props.getProperty('TIMETREE_SESSION_JSON')||'null');
        props.setProperty('TIMETREE_SESSION_JSON','');
        if(latest)props.setProperty('TIMETREE_AUTH_FAILURE_KEY',latest.key);
        props.setProperty('TIMETREE_AUTH_RETRY_AFTER',String(Date.now()+900000));
      }
      throw retryError;
    } // Renew at most once per read.
  }
}
