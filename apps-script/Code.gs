/**
 * Flagship Solar — Sheets bridge
 * ==================================================================
 * SETUP
 *   1. Set ADMIN_USERNAME below to the username you will register with.
 *   2. Run  setup()  once. Approve the prompts.
 *   3. Deploy > New deployment > Web app
 *        Execute as:      Me
 *        Who has access:  Anyone
 *      Copy the /exec URL into the app's Settings screen.
 *
 * "Anyone" is required because phones are not signed into Google.
 * Access is controlled by the Users sheet and checked on every request
 * here in the script — not in the app. The app only hides buttons;
 * this file is what actually decides.
 *
 * AFTER CHANGING ANYTHING HERE
 *   Deploy > Manage deployments > pencil > Version: New version > Deploy
 *   The URL stays the same. Without this, the old code keeps running.
 * ==================================================================
 */

// The first person to register with this username becomes Admin.
// Everyone else lands as Pending until you approve them.
var ADMIN_USERNAME = 'michael';

// Normal working day. Anything outside counts as overtime.
var DAY_END       = 17 * 60;   // 17:00
var OT_BEFORE     = 6 * 60;    // only earlier than 06:00 earns overtime
var LUNCH_DEFAULT = 30;

var ROLES = ['Admin', 'Technician', 'Worker'];

var SHEETS = {
  Users: ['Username', 'Display Name', 'Role', 'Status', 'Password Hash', 'Created', 'Last Seen'],
  Timesheets: [
    'Date', 'Day', 'Day Type', 'Worker', 'Job / Site',
    'Time In', 'Time Out', 'Lunch (min)',
    'Normal Hours', 'Overtime Hours', 'Total Hours',
    'Note', 'Submitted By', 'Timestamp'
  ],
  Workers: ['Name', 'Active', 'Added'],
  Prices: ['ID', 'Category', 'Supplier', 'Code', 'Description', 'Unit',
           'Cost', 'Type', 'Markup %', 'Install Cost', 'Spec', 'Active', 'Updated'],
  PriceUpdates: ['Timestamp', 'User', 'Source', 'Processed', 'Updated', 'Created',
                 'Unchanged', 'Conflicts', 'Failed', 'Report PDF'],
  Log: ['Timestamp', 'User', 'Action', 'Detail', 'Was', 'Now'],
  Proposals: ['Token','Proposal No','Customer','Customer Email','Status','Created','Updated','Accepted At','Xero Quote ID','Xero Quote Number','Data JSON'],
  JobCards: ['ID','Job Card No','Customer','Site / Job','Date','Technicians','Types','Status','Created By','Created','Updated','Data JSON'],
  Calendar: ['ID','Customer','Site / Job','Date','Start','End','Technician','Company','Job Type','Notes','Status','Updated']
};

/* Categories the quoting engine understands. The engine keys off these,
   so adding one here is what makes it available on the quote screen. */
var CATEGORIES = ['Inverter', 'Battery', 'Panel', 'Heat pump', 'Changeover',
                  'Roof structure', 'DC string', 'Labour', 'Consumable', 'Other'];

// Applied when an item leaves Markup % blank.
var DEFAULT_MARKUP = 20;

/* 'Cost'  = a supplier price; markup gets added.
   'Sell'  = already your selling price; markup is NOT added.
   Getting this wrong is how a R5900 board quotes at R7080. */
var PRICE_TYPES = ['Cost', 'Sell'];

var WORKER_COLS = [
  'Date', 'Day', 'Day Type', 'Job / Site',
  'Time In', 'Time Out', 'Lunch (min)',
  'Normal Hours', 'Overtime Hours', 'Total Hours',
  'Note', 'Submitted By', 'Timestamp'
];

var SEED_WORKERS = ['Frank', 'Michael', 'Jacobus', 'Ian', 'Sangwani'];
var WORKER_USERNAME_ALIASES_ = {'mj89':'Michael','frank':'Frank','jacobus':'Jacobus','sangwannyasulu':'Sangwani','ian':'Ian','der101':'Derrick','reino04':'Andre'};
function canonicalWorkerForUser_(u){return WORKER_USERNAME_ALIASES_[String((u&&u.username)||'').trim().toLowerCase()]||String((u&&u.name)||(u&&u.username)||'').trim();}
var MONTHS_ = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
var DAYS_ = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

/* ================= setup ================= */

function setup() {
  Object.keys(SHEETS).forEach(function (name) {
    var target = configuredSheetBook_(name);
    var sh = target.getSheetByName(name) || target.insertSheet(name);
    var want = SHEETS[name];
    var lastCol = sh.getLastColumn();
    var have = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0] : [];
    want.forEach(function (h, i) { if (have[i] !== h) sh.getRange(1, i + 1).setValue(h); });
    sh.getRange(1, 1, 1, want.length).setFontWeight('bold')
      .setBackground('#1F4E79').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
  });

  var u = sheet_('Users');
  u.setColumnWidth(1, 130); u.setColumnWidth(2, 150);
  try { u.hideColumns(5); } catch (e) {}   // password hashes

  fixFormats_();

  var w = sheet_('Workers');
  if (w.getLastRow() < 2) {
    var now = new Date();
    w.getRange(2, 1, SEED_WORKERS.length, 3)
     .setValues(SEED_WORKERS.map(function (n) { return [n, 'Yes', now]; }));
  }

  var pr = sheet_('Prices');
  pr.setColumnWidth(5, 260); pr.setColumnWidth(11, 160);
  if (pr.getLastRow() < 2) { seedPrices_(); seedSuppliers_(); }


  log_('system', 'setup', 'sheets checked', '', '');
  return 'Setup done.';
}

/** Times are written as text; tell Sheets to leave them alone. */
function fixFormats_() {
  var ss = timesheetSpreadsheet_();

  var ts = ss.getSheetByName('Timesheets');
  if (ts && ts.getMaxRows() > 1) {
    ts.getRange(2, 6, ts.getMaxRows() - 1, 2).setNumberFormat('@');   // Time In / Out
    ts.getRange(2, 1, ts.getMaxRows() - 1, 1).setNumberFormat('yyyy-mm-dd');
  }

  ss.getSheets().forEach(function (sh) {
    var name = sh.getName();
    if (['Timesheets','Users','Workers','Log','Summary','Sheet1'].indexOf(name) !== -1) return;
    if (sh.getMaxRows() < 2) return;
    if (String(sh.getRange(1, 1).getValue()) !== 'Date') return;      // only worker tabs
    sh.getRange(2, 5, sh.getMaxRows() - 1, 2).setNumberFormat('@');   // Time In / Out
    sh.getRange(2, 1, sh.getMaxRows() - 1, 1).setNumberFormat('yyyy-mm-dd');
  });
}

/** Repairs times already written as 1899 datetimes. */
function fixExistingTimes() {
  preflightWorkerTabs_([]);
  var sh = sheet_('Timesheets');
  var n = sh.getLastRow() - 1;
  if (n < 1) return 'No data.';

  fixFormats_();
  var rng = sh.getRange(2, 6, n, 2);
  var vals = rng.getValues();
  var changed = 0;

  var out = vals.map(function (r) {
    return r.map(function (v) {
      if (v instanceof Date) {
        changed++;
        return pad2_(v.getHours()) + ':' + pad2_(v.getMinutes());
      }
      return String(v);
    });
  });

  if (changed) rng.setValues(out);
  rebuildWorkerTabs();
  return 'Repaired ' + changed + ' time cells.';
}

/* Your own fixed prices, from QU-0475. These are Sell prices — what you
   charge — so no markup is added. Supplier lists (Africo, ITS) go in as
   Cost and get marked up. */
function seedPrices_() {
  var now = new Date();
  var seed = [
    ['Changeover', 'Flagship', '', 'AC Switch gear — 40A single phase',
     'each', 5900, 'Sell', '', 0,
     '18way steel DB board, 4x 40A D/P breakers, 1x 40A changeover switch, 2x pilot lights, cables to and from inverter'],
    ['Changeover', 'Flagship', '', 'AC Switch gear — 3 phase 30/50kW',
     'each', 13500, 'Sell', '', 0, 'Three phase changeover assembly'],
    ['DC string', 'Flagship', '', 'DC Switch gear — one string',
     'each', 5900, 'Sell', '', 0,
     '18way DB board, 30m 6mm DC cable red & black, MC4 connectors, 1x DC surge, 1x 16A DC breaker, DC disconnect'],
    ['Roof structure', 'Flagship', '', 'Roof structure — tiles',
     'per panel', 450, 'Sell', '', 0, 'Roof hooks, rails, end clamps, mid clamps'],
    ['Roof structure', 'Flagship', '', 'Roof structure — kliplock',
     'per panel', 450, 'Sell', '', 0, 'Kliplock brackets, rails, clamps'],
    ['Roof structure', 'Flagship', '', 'Roof structure — hanger bolts',
     'per panel', 600, 'Sell', '', 0, 'Hanger bolts, rails, clamps'],
    ['Consumable', 'Flagship', '', 'Installation hardware',
     'per job', 3000, 'Sell', '', 0,
     'Consumables, screws, bootlaces, trunking, sealant, stainless bolts & nuts'],
    ['Labour', 'Flagship', '', 'Labour — 5kW system', 'per job', 8500, 'Sell', '', 0, 'Suggested'],
    ['Labour', 'Flagship', '', 'Labour — 8kW system', 'per job', 12500, 'Sell', '', 0, 'Suggested'],
    ['Labour', 'Flagship', '', 'Labour — 12kW system', 'per job', 16400, 'Sell', '', 0, 'Suggested'],
    ['Panel', '', '', 'Solar panel', 'per watt', 2.15, 'Cost', 20, 0,
     'Cost per watt. Multiply by panel wattage.']
  ];
  var rows = seed.map(function (s) {
    return [priceId_(), s[0], s[1], s[2], s[3], s[4], s[5], s[6], s[7], s[8], s[9], 'Yes', now];
  });
  sheet_('Prices').getRange(2, 1, rows.length, 13).setValues(rows);
  log_('system', 'seedPrices', rows.length + ' items', '', '');
}

/* Supplier lists as uploaded. These are Cost prices — markup is added.
   Africo: TRADE PRICE column (18% account discount already applied),
   from the June 2026 list. ITS heat pumps: Dealer's Price, November 2025.
   Both change often. Update them in the Prices tab or on the app's
   Prices screen; nothing here needs editing. */
function seedSuppliers_() {
  var listDate = new Date();
  var seed = [
    ['Inverter', 'Africo', 'SUN-5K-SG01LP-EU', 12320, 'each', 'Cost', '', 0, '', 'Deye - 5Kw Single Phase Hybrid Inverter'],
    ['Inverter', 'Africo', 'SUN-6K-SG04LP1-EU', 13440, 'each', 'Cost', '', 0, '', 'Deye - 6Kw Single Phase Hybrid Inverter'],
    ['Inverter', 'Africo', 'SUN-8K-SG01LP1-EU', 17920, 'each', 'Cost', '', 0, '', 'Deye - 8Kw Single Phase Hybrid Inverter'],
    ['Inverter', 'Africo', 'SUN-10K-SG02LP1-EU-AM3', 23520, 'each', 'Cost', '', 0, '', 'Deye - 10Kw Single Phase Hybrid Inverter'],
    ['Inverter', 'Africo', 'SUN-12K-1PHASE', 26320, 'each', 'Cost', '', 0, '', 'Deye - 12Kw Single Phase Hybrid Inverter'],
    ['Inverter', 'Africo', 'SUN-12K-SG04LP3', 26320, 'each', 'Cost', '', 0, '', 'Deye - 12Kw Three Phase Hybrid Inverter'],
    ['Inverter', 'Africo', 'SUN-15K-SG01LP1-EU', 30800, 'each', 'Cost', '', 0, '', 'Deye - 15kW Three Phase Hybrid Inverter'],
    ['Inverter', 'Africo', 'SUN-16K-SG01LP1-EU', 33040, 'each', 'Cost', '', 0, '', 'Deye - 16kW Single Phase Hybrid Inverter'],
    ['Inverter', 'Africo', 'SUN-18-1P', 37520, 'each', 'Cost', '', 0, '', 'Deye - 18kW Single Phase Hybrid Inverter'],
    ['Inverter', 'Africo', 'SUN-20K-SG05LP3-EU-SM2', 43120, 'each', 'Cost', '', 0, '', 'Deye - 20kW Three Phase Hybrid Inverter LV'],
    ['Inverter', 'Africo', 'SUN-20K-SG01HP3-EU', 31360, 'each', 'Cost', '', 0, '', 'Deye - 20kW Three Phase Hybrid Inverter HV'],
    ['Inverter', 'Africo', 'SUN-30K-SG01HP3-EU', 45920, 'each', 'Cost', '', 0, '', 'Deye - 30kW Three Phase Hybrid Inverter HV'],
    ['Inverter', 'Africo', 'SUN-50K-SG01HP3-EU', 66080, 'each', 'Cost', '', 0, '', 'Deye - 50kW Three Phase Hybrid Inverter HV'],
    ['Inverter', 'Africo', 'SUN-80K-SG01HP3-EU', 98560, 'each', 'Cost', '', 0, '', 'Deye - 80kW Three Phase Hybrid Inverter HV'],
    ['Inverter', 'Africo', 'SUN-125K-SG01HP3-EU', 140000, 'each', 'Cost', '', 0, '', 'Deye - 125kW Three Phase Hybrid Inverter HV'],
    ['Inverter', 'Africo', 'DEYE-6KW-OG', 6720, 'each', 'Cost', '', 0, '', 'Deye - 6Kw Off Grid inverter IP65'],
    ['Inverter', 'Africo', 'S6-EH1P6K-L-PLUS', 12305.22, 'each', 'Cost', '', 0, '', 'Solis S6 6kw single phase hybrid inverter'],
    ['Inverter', 'Africo', 'S6-EH1P8K-L-PLUS', 17767.68, 'each', 'Cost', '', 0, '', 'Solis S6 8kw single phase hybrid inverter'],
    ['Inverter', 'Africo', 'S6-EH1P10K-L-PLUS(21A)', 21156.80, 'each', 'Cost', '', 0, '', 'Solis S6 10kw single phase hybrid inverter'],
    ['Inverter', 'Africo', 'S6-EH1P12K03-NV-YD-L', 23050.72, 'each', 'Cost', '', 0, '', 'Solis S6 12kw single phase hybrid inverter'],
    ['Inverter', 'Africo', 'S6-EH1P16K03-NV-YD-L', 32556.38, 'each', 'Cost', '', 0, '', 'Solis S6 16kw single phase hybrid inverter'],
    ['Inverter', 'Africo', 'S6-EH3P18K02-NV-YD-L', 31380.16, 'each', 'Cost', '', 0, '', 'Solis S6 18kw three phase hybrid inverter'],
    ['Inverter', 'Africo', 'S6-EH3P30K-H', 38541.44, 'each', 'Cost', '', 0, '', 'Solis S6 30kw 3Ph Hybrid Inverter'],
    ['Inverter', 'Africo', 'S6-EH3P50K-H', 58876.61, 'each', 'Cost', '', 0, '', 'Solis S6 50kw 3Ph Hybrid Inverter'],
    ['Inverter', 'Africo', 'LUX-SNA5000WPV', 5824, 'each', 'Cost', '', 0, '', 'LuxPower - Inverter 5Kw Eco Hybrid / Off Grid'],
    ['Inverter', 'Africo', 'LUX-SNA6000WPV', 6048, 'each', 'Cost', '', 0, '', 'LuxPower - Inverter 6Kw Eco Hybrid / Off Grid'],
    ['Inverter', 'Africo', 'LUX-SNA12000WPV-WB', 14560, 'each', 'Cost', '', 0, '', 'LuxPower - Inverter 12Kw Eco Hybrid with breaker'],
    ['Inverter', 'Africo', 'LUX-LXP6K-LV', 10640, 'each', 'Cost', '', 0, '', 'LuxPower - Inverter 6Kw Hybrid Single Phase'],
    ['Inverter', 'Africo', 'LUX-LXP-LB10K', 17360, 'each', 'Cost', '', 0, '', 'LuxPower - Inverter 10Kw Hybrid Single Phase'],
    ['Inverter', 'Africo', 'LUX-GEN2-LB12K', 18480, 'each', 'Cost', '', 0, '', 'LuxPower - Inverter 12Kw Hybrid Single Phase Gen2'],
    ['Inverter', 'Africo', 'LUX-12-3P-HV', 28000, 'each', 'Cost', '', 0, '', 'LuxPower - Inverter 20Kw Hybrid 3Phase HV'],
    ['Inverter', 'Africo', 'VOLTA-LV-12', 28560, 'each', 'Cost', '', 0, '', 'Volta - 12kW Single Phase Hybrid Inverter'],
    ['Inverter', 'Africo', 'VOLTA-LV-15', 34160, 'each', 'Cost', '', 0, '', 'Volta - 15kW Three Phase Hybrid Inverter'],
    ['Battery', 'Africo', 'DEYE-LV-5.32-SE-G', 12320, 'each', 'Cost', '', 0, '', 'Deye - Battery Lithium Ion SE-G 5.32kWh 51.2V 100Ah'],
    ['Battery', 'Africo', 'DEYE-SE-F5.1', 11760, 'each', 'Cost', '', 0, '', 'Deye - Battery SE-F 5.12kWh'],
    ['Battery', 'Africo', 'DEYE-SE-F5.1-PLUS', 12320, 'each', 'Cost', '', 0, '', 'Deye - Battery SE-F PLUS 5.12kWh'],
    ['Battery', 'Africo', 'DEYE-RW-G/F-10.6', 23520, 'each', 'Cost', '', 0, '', 'Deye - Battery RW-F/G 10,6kWh'],
    ['Battery', 'Africo', 'DEYE-LV-11,8', 24080, 'each', 'Cost', '', 0, '', 'Deye - Battery Lithium Ion 11,8kWh 51V 208Ah'],
    ['Battery', 'Africo', 'DEYE-LV-16', 28000, 'each', 'Cost', '', 0, '', 'Deye - Battery Lithium Ion SE-F16 16kWh'],
    ['Battery', 'Africo', 'DEYE-HV-5.12-BOS-G', 13440, 'each', 'Cost', '', 0, '', 'Deye - Battery High Voltage 5.12kWh BOS-G Pro'],
    ['Battery', 'Africo', 'DEYE-HV-7.68-BOS-A', 19040, 'each', 'Cost', '', 0, '', 'Deye - Battery High Voltage 7.68kWh BOS-A'],
    ['Battery', 'Africo', 'DEYE-HV-14,3-BOS-B', 27440, 'each', 'Cost', '', 0, '', 'Deye - Battery High Voltage 14,3kWh BOS-B Single'],
    ['Battery', 'Africo', 'DYN-DL-2,5', 5992, 'each', 'Cost', '', 0, '', 'Dyness - Battery Lithium Ion DL 2,56kWh'],
    ['Battery', 'Africo', 'DYN-DL5.0-1C', 11760, 'each', 'Cost', '', 0, '', 'Dyness - Battery Lithium Ion DL5 5.12kWh 10yr'],
    ['Battery', 'Africo', 'DYN-DL-PRO', 11200, 'each', 'Cost', '', 0, '', 'Dyness - Battery Lithium Ion DL PRO 5.12kWh'],
    ['Battery', 'Africo', 'DYN-PB-10,2', 22960, 'each', 'Cost', '', 0, '', 'Dyness - Battery Lithium Ion 10,24kWh PowerBox Pro'],
    ['Battery', 'Africo', 'DYN-PB-14,3', 26880, 'each', 'Cost', '', 0, '', 'Dyness - Battery Lithium Ion 14,3kWh PowerBrick'],
    ['Battery', 'Africo', 'DYN-PB-16,07', 28000, 'each', 'Cost', '', 0, '', 'Dyness - Battery Lithium Ion 16,076kWh PowerBrick MAX'],
    ['Battery', 'Africo', 'HINAESS-POWERGEM', 10640, 'each', 'Cost', '', 0, '', 'Hina ESS - Battery Lithium Ion 5.1kWh PowerGem'],
    ['Battery', 'Africo', 'HINAESS-POWERGEMPLUS', 24080, 'each', 'Cost', '', 0, '', 'Hina ESS - Battery Lithium Ion 14.3kWh PowerGemPlus'],
    ['Battery', 'Africo', 'VOLTA-S1-2NDGEN', 10976, 'each', 'Cost', '', 0, '', 'Volta - Battery Lithium Ion 5.1kW 48V 100Ah Stage 1 2nd Gen'],
    ['Battery', 'Africo', 'VOLTA-S3-2NDGEN', 20160, 'each', 'Cost', '', 0, '', 'Volta - Battery Lithium Ion 10.2kW 48V 200Ah Stage 3 2nd Gen'],
    ['Battery', 'Africo', 'VOLTA-S4-2NDGEN', 24640, 'each', 'Cost', '', 0, '', 'Volta - Battery Lithium Ion 14.3kW 51.2V 200Ah Stage 4 2nd Gen'],
    ['Battery', 'Africo', 'SDA10-48100', 10080, 'each', 'Cost', '', 0, '', 'Shoto - Battery Lithium Ion 5.1kW 48V 100Ah'],
    ['Battery', 'Africo', 'SHOTO-16', 22400, 'each', 'Cost', '', 0, '', 'Shoto - Battery Lithium Ion 16,07kW'],
    ['Battery', 'Africo', 'SMDSS4143', 44788.80, 'each', 'Cost', '', 0, '', 'Solar MD - Battery Lithium Ion 14.3kWh 51.2V'],
    ['Heat pump', 'ITS', 'ITS-3.6HD', 10810, 'each', 'Cost', '', 15000, 'Includes pipes, fittings and installation', 'ITS-3.6HD 3.6kW domestic heat pump'],
    ['Heat pump', 'ITS', 'ITS-4.5HDsuper', 12595, 'each', 'Cost', '', 15000, 'Includes pipes, fittings and installation', 'ITS-4.5HDsuper 4.5kW high temp domestic heat pump'],
    ['Heat pump', 'ITS', 'ITS-5.4HD', 12070, 'each', 'Cost', '', 15000, 'Includes pipes, fittings and installation', 'ITS-5.4HD 5.4kW domestic heat pump'],
    ['Heat pump', 'ITS', 'ITS-6.3HDsuper', 14233, 'each', 'Cost', '', 15000, 'Includes pipes, fittings and installation', 'ITS-6.3HDsuper 6.3kW high temp domestic heat pump'],
    ['Heat pump', 'ITS', 'ITS-7.6HD', 13750, 'each', 'Cost', '', 15000, 'Includes pipes, fittings and installation', 'ITS-7.6HD 7.6kW domestic heat pump'],
    ['Heat pump', 'ITS', 'ITS-11HD', 18895, 'each', 'Cost', '', 0, '', 'ITS-11HD 11kW heat pump 1 Phase'],
    ['Heat pump', 'ITS', 'ITS-22HD3', 28345, 'each', 'Cost', '', 0, '', 'ITS-22HD3 22kW heat pump 3 Phase'],
    ['Heat pump', 'ITS', 'ITS-50VD3pro', 88195, 'each', 'Cost', '', 0, '', 'ITS-50VD3pro 50kW heat pump 3 Phase'],
  ];
  var rows = seed.map(function (s) {
    // [category, supplier, code, cost, unit, type, markup, install, spec, description]
    return [priceId_(), s[0], s[1], s[2], s[9], s[4], s[3], s[5], s[6], s[7], s[8], 'Yes', listDate];
  });
  sheet_('Prices').getRange(sheet_('Prices').getLastRow() + 1, 1, rows.length, 13).setValues(rows);
  log_('system', 'seedSuppliers', rows.length + ' items', '', '');
  return rows.length;
}

/** Wipes Africo and ITS rows and re-seeds them from the built-in lists.
 *  Your own prices, markups and any items you added are left alone. */
function reloadSuppliers() {
  var sh = sheet_('Prices');
  var all = priceRows_();
  var kill = all.filter(function (p) {
    return p.supplier === 'Africo' || p.supplier === 'ITS';
  }).map(function (p) { return p.row; }).sort(function (a, b) { return b - a; });
  kill.forEach(function (r) { sh.deleteRow(r); });
  var n = seedSuppliers_();
  return 'Removed ' + kill.length + ', loaded ' + n + '.';
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Flagship')
    .addItem('Rebuild summary', 'rebuildSummary')
    .addItem('Rebuild worker tabs', 'rebuildWorkerTabs')
    .addItem('Repair time columns', 'fixExistingTimes')
    .addItem('Reload supplier price lists', 'reloadSuppliers')
    .addSeparator()
    .addItem('Check sheets / setup', 'setup')
    .addToUi();
}

/* ================= helpers ================= */

var TIMESHEET_BOOK_IDS_ = {
  'Flagship Solar': '1JGHKEL4DY7hcA9nv95G2ZMDNtLyVmu8IY6jYyTT4_dQ',
  'Hi Service': '1sbNYYAA2kXA7net9MEeduOGNOtk3hjyBIoJfeVbDovU'
};
var TIMESHEET_CONTEXT_ = null;
function timesheetCompany_(company) {
  var key=String(company||'').trim().toLowerCase();
  if(!key || key==='flagship solar' || key==='flagship') return 'Flagship Solar';
  if(key==='hi service' || key==='hiservice') return 'Hi Service';
  throw new Error('Unknown timesheet company: '+company);
}
function timesheetSpreadsheet_(company) {
  var key=timesheetCompany_(company || (TIMESHEET_CONTEXT_ && TIMESHEET_CONTEXT_.company));
  if(TIMESHEET_CONTEXT_ && TIMESHEET_CONTEXT_.company===key) return TIMESHEET_CONTEXT_.spreadsheet;
  return SpreadsheetApp.openById(TIMESHEET_BOOK_IDS_[key]);
}
function withTimesheetContext_(company, callback) {
  var key=timesheetCompany_(company || (TIMESHEET_CONTEXT_ && TIMESHEET_CONTEXT_.company));
  var previous=TIMESHEET_CONTEXT_;
  TIMESHEET_CONTEXT_={company:key,spreadsheet:SpreadsheetApp.openById(TIMESHEET_BOOK_IDS_[key])};
  try { return callback(TIMESHEET_CONTEXT_.spreadsheet); }
  finally { TIMESHEET_CONTEXT_=previous; }
}

var PRICE_BOOK_ID_ = '1nXhrDwAwxPb6nknKQSB6zPkFBYxPqa6n9a_7UBtHA7Q';
function isPriceSheet_(name) { return name === 'Prices' || name === 'PriceUpdates'; }
// Verified live copies; the oversized bound workbook is an archive only.
var ADMIN_BOOK_ID_='1u0Ildd2wM1HwQwVgVlMFWoANQJPXim0HXh7M0WrI9fE';
var PO_BOOK_ID_='1uhO-3b1ORm6YB7UX4dT47o78M9oUQtHTUpRPpLZdAVQ';
var AUDIT_BOOK_ID_='1grTahJO3hveaDioylQHFnsnWh_zWeg4klTsi_J0i-Kg';
function configuredSheetBook_(name) {
  if(isPriceSheet_(name))return SpreadsheetApp.openById(PRICE_BOOK_ID_);
  if(name==='Timesheets')return timesheetSpreadsheet_();
  if(['Users','Workers','UserPermissions'].indexOf(name)>=0)return SpreadsheetApp.openById(ADMIN_BOOK_ID_);
  if(name==='PurchaseOrders')return SpreadsheetApp.openById(PO_BOOK_ID_);
  if(name==='Log')return TIMESHEET_CONTEXT_?TIMESHEET_CONTEXT_.spreadsheet:SpreadsheetApp.openById(AUDIT_BOOK_ID_);
  if(name==='JobCards'||name==='Proposals')return SpreadsheetApp.openById(OPERATIONAL_BOOK_IDS_[name]);
  if(name==='Calendar')return flagshipCalendarSpreadsheet_();
  throw new Error('No dedicated workbook configured for '+name);
}
function sheet_(name) {
  var sh=configuredSheetBook_(name).getSheetByName(name);
  if(!sh)throw new Error('Configured workbook is missing its '+name+' tab.');
  return sh;
}

function log_(user, action, detail, was, now) {
  try {
    var ss=configuredSheetBook_('Log');
    var sh=ss.getSheetByName('Log')||ss.insertSheet('Log');
    if(sh.getLastRow()<1)sh.appendRow(['Timestamp','User','Action','Detail','Was','Now']);
    sh.appendRow([new Date(), user || '', action, detail || '', was || '', now || '']);
  } catch (e) {}
}

/* Build an audit PDF for one supplier-price import. The original supplier
   filename is recorded as the source; the report itself is kept in Drive and
   linked from the PriceUpdates sheet. */
// Run once in the Apps Script editor and approve Google's requested permissions.
// This creates only a temporary document; it does not change any price or stock data.
function authorizePriceReports() {
  var doc = DocumentApp.create('Flagship report permission check');
  var id = doc.getId();
  doc.saveAndClose();
  DriveApp.getFileById(id).setTrashed(true);
  return 'Report permissions authorized. Deploy a new version of the existing web app.';
}

function priceUpdateReportPdf_(user, body) {
  var when = new Date();
  var tz = Session.getScriptTimeZone() || 'Africa/Johannesburg';
  var stamp = Utilities.formatDate(when, tz, 'yyyy-MM-dd HH:mm');
  var source = String(body.source || 'supplier list');
  var summary = body.summary || {};
  var changes = Array.isArray(body.changes) ? body.changes : [];
  var creates = Array.isArray(body.creates) ? body.creates : [];
  var conflicts = Array.isArray(body.conflicts) ? body.conflicts : [];

  var doc = DocumentApp.create('Flagship Price Update - ' + stamp);
  var b = doc.getBody();
  b.appendParagraph('FLAGSHIP SOLAR — SUPPLIER PRICE UPDATE REPORT')
    .setHeading(DocumentApp.ParagraphHeading.HEADING1);
  b.appendParagraph('Date: ' + stamp);
  b.appendParagraph('User: ' + String(user || ''));
  b.appendParagraph('Source: ' + source);

  b.appendParagraph('Summary').setHeading(DocumentApp.ParagraphHeading.HEADING2);
  b.appendTable([
    ['Processed', String(summary.processed || 0)],
    ['Existing prices updated', String(summary.updated || 0)],
    ['New products created', String(summary.created || 0)],
    ['Unchanged / already existing', String(summary.unchanged || 0)],
    ['Conflicts left for review', String(summary.conflicts || 0)],
    ['Not found / skipped', String(summary.notFound || 0)],
    ['Failed', String(summary.failed || 0)]
  ]);

  if (changes.length) {
    b.appendParagraph('Existing price changes').setHeading(DocumentApp.ParagraphHeading.HEADING2);
    var ct = [['Code','Description','Old cost','New cost']];
    changes.forEach(function (x) {
      ct.push([
        String(x.code || ''),
        String(x.description || ''),
        String(Number(x.old) || 0),
        String(Number(x.now) || 0)
      ]);
    });
    b.appendTable(ct);
  }

  if (creates.length) {
    b.appendParagraph('New supplier products').setHeading(DocumentApp.ParagraphHeading.HEADING2);
    var nt = [['Code','Description','Cost','Status']];
    creates.slice(0, 750).forEach(function (x) {
      nt.push([
        String(x.code || ''),
        String(x.description || ''),
        String(Number(x.cost) || 0),
        String(x.status || '')
      ]);
    });
    b.appendTable(nt);
  }

  if (conflicts.length) {
    b.appendParagraph('Review / conflicts').setHeading(DocumentApp.ParagraphHeading.HEADING2);
    var rt = [['Code','Reason','Supplier value(s)']];
    conflicts.forEach(function (x) {
      var vals = (x.incoming || []).map(function (r) {
        return String(r.description || '') + ' @ ' + String(Number(r.price) || 0);
      }).join(' | ');
      rt.push([String(x.code || ''), String(x.reason || 'Review required'), vals]);
    });
    b.appendTable(rt);
  }

  doc.saveAndClose();

  var folders = DriveApp.getFoldersByName('Flagship Price Update Reports');
  var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('Flagship Price Update Reports');
  var sourceDoc = DriveApp.getFileById(doc.getId());
  try { sourceDoc.moveTo(folder); } catch (e) {}
  var safe = source.replace(/[\\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (safe.length > 80) safe = safe.slice(0, 80);
  var pdfName = 'Price Update - ' + Utilities.formatDate(when, tz, 'yyyy-MM-dd HHmm') +
                (safe ? ' - ' + safe : '') + '.pdf';
  var pdf = folder.createFile(sourceDoc.getAs(MimeType.PDF).setName(pdfName));
  sourceDoc.setTrashed(true);
  return pdf.getUrl();
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

/** Salted SHA-256, so the sheet never holds a readable password. */
function hash_(username, password) {
  var raw = 'flagship:' + String(username).toLowerCase() + ':' + String(password);
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, raw, Utilities.Charset.UTF_8);
  return bytes.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

function pad2_(n) { return (n < 10 ? '0' : '') + n; }

function dateStr_(d) {
  if (d instanceof Date) return d.getFullYear() + '-' + pad2_(d.getMonth() + 1) + '-' + pad2_(d.getDate());
  return String(d);
}

/* Repair 3: keep this calculation core identical in index.html and Code.gs.
 * Wall-clock minutes; an earlier end means the following day, equal times
 * mean zero duration. The starting date classifies the entire shift.
 * Weekday lunch comes only from normal time; excess requires review. */
function shiftMinutes_(value) {
  if (typeof value !== 'string' || !/^\d{1,2}:\d{2}$/.test(value)) return null;
  var p=value.split(':'), h=Number(p[0]), m=Number(p[1]);
  return h<24 && m<60 ? h*60+m : null;
}
function shiftCalculation_(dateStr,inStr,outStr,lunchMin,dayNames,normalStart,normalEnd) {
  function invalid(message){return {error:message};}
  if(typeof dateStr!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(dateStr))return invalid('Enter a valid shift date.');
  // UTC is used only for calendar validation/day-of-week, not elapsed time.
  var date=new Date(dateStr+'T00:00:00Z');
  if(isNaN(date.getTime())||date.toISOString().slice(0,10)!==dateStr)return invalid('Enter a valid shift date.');
  var a=shiftMinutes_(inStr), b=shiftMinutes_(outStr);
  if(a===null||b===null)return invalid('Enter valid start and end times (00:00 to 23:59).');
  if(b<a)b+=1440;
  if((typeof lunchMin!=='number'&&typeof lunchMin!=='string')||String(lunchMin).trim()===''||!isFinite(Number(lunchMin))||Number(lunchMin)<0)
    return invalid('Enter explicit lunch minutes (0 is valid).');
  var lunch=Number(lunchMin), elapsed=b-a;
  // All Saturday minutes count as overtime, without a lunch deduction.
  if(date.getUTCDay()===6)lunch=0;
  if(lunch>elapsed)return invalid('Review required: lunch exceeds the actual shift duration.');
  var day=date.getUTCDay(), dayType=day===0?'Sunday':(day===6?'Saturday':'Weekday');
  var normal=0, overtime=0;
  if(dayType==='Weekday'){
    // Intersect [start,end) with each day's [06:00,17:00) window.
    for(var offset=0;offset<b;offset+=1440){
      normal+=Math.max(0,Math.min(b,offset+normalEnd)-Math.max(a,offset+normalStart));
    }
    overtime=elapsed-normal;
    if(lunch>normal)return invalid('Review required: weekday lunch exceeds normal-time minutes. No excess has been assigned to overtime.');
    normal-=lunch;
  }else{
    overtime=elapsed-lunch;
  }
  var hours=function(minutes){return Math.round(minutes/60*100)/100;};
  return {day:dayNames[day],dayType:dayType,lunch:lunch,
          normal:hours(normal),overtime:hours(overtime),total:hours(elapsed-lunch)};
}
function mins_(hhmm){return shiftMinutes_(hhmm);}
function shiftTimeText_(value){
  return value instanceof Date ? pad2_(value.getHours())+':'+pad2_(value.getMinutes()) : value;
}
function calc_(dateStr,inStr,outStr,lunchMin){
  var result=shiftCalculation_(dateStr,shiftTimeText_(inStr),shiftTimeText_(outStr),lunchMin,DAYS_,OT_BEFORE,DAY_END);
  return result.error?null:result;
}
function shiftReviewReason_(dateStr,inStr,outStr,lunchMin){
  return shiftCalculation_(dateStr,shiftTimeText_(inStr),shiftTimeText_(outStr),lunchMin,DAYS_,OT_BEFORE,DAY_END).error||'';
}

/** Pay cycle runs the 25th to the 24th. Named by the month it ends in. */
function cycleOf_(d) {
  var y = d.getFullYear(), m = d.getMonth();
  if (d.getDate() >= 25) { m++; if (m > 11) { m = 0; y++; } }
  return { y: y, m: m };
}
function cycleKey_(c) { return c.y + '-' + pad2_(c.m + 1); }
function cycleLabel_(y, m) {
  var sm = m - 1; if (sm < 0) sm = 11;
  return '25 ' + MONTHS_[sm] + ' - 24 ' + MONTHS_[m] + ' ' + y;
}
function isCurrentCycle_(ds) {
  var d = new Date(ds + 'T00:00:00');
  if (isNaN(d)) return false;
  return cycleKey_(cycleOf_(d)) === cycleKey_(cycleOf_(new Date()));
}

/* ================= users ================= */

function findUser_(username) {
  var sh = sheet_('Users');
  var n = sh.getLastRow() - 1;
  if (n < 1) return null;
  var rows = sh.getRange(2, 1, n, 7).getValues();
  var key = String(username).trim().toLowerCase();
  for (var i = 0; i < rows.length; i++) {
    if (String(rows[i][0]).trim().toLowerCase() === key) {
      return { row: i + 2, username: String(rows[i][0]), name: String(rows[i][1]),
               role: String(rows[i][2]), status: String(rows[i][3]), hash: String(rows[i][4]) };
    }
  }
  return null;
}

/* Per-user, per-company checkbox privileges. Existing role/assignment rules remain. */
var APP_PERMISSION_CATALOG_={"Flagship Solar":[{"key":"inspections.view","label":"Inspections — view / capture"},{"key":"job_cards.view","label":"Job Cards — view"},{"key":"job_cards.edit","label":"Job Cards — save / submit"},{"key":"calendar.view","label":"Calendar — view"},{"key":"calendar.edit","label":"Calendar — schedule / change"},{"key":"stock.view","label":"Stock — view"},{"key":"stock.count","label":"Stock — submit counts"},{"key":"stock.manage","label":"Stock — add items / receive file"},{"key":"stock.report","label":"Stock — reports"},{"key":"timesheets.view_own","label":"Timesheets — own entries"},{"key":"timesheets.submit","label":"Timesheets — submit own hours"},{"key":"timesheets.view_all","label":"Timesheets — all employees"},{"key":"prices.view","label":"Price List — sell prices"},{"key":"prices.cost","label":"Price List — supplier costs / markup"},{"key":"prices.manage","label":"Price List — edit / import"},{"key":"quotes.view","label":"Quotes — build / view"},{"key":"quotes.create","label":"Quotes — create in Xero"},{"key":"proposals.view","label":"Value Proposals — build / view"},{"key":"proposals.send","label":"Value Proposals — send / publish"},{"key":"users.manage","label":"Users / permissions — Admin only"},{"key":"stock.transfer","label":"Stock — transfer between locations"}],"Hi Service":[{"key":"job_cards.view","label":"Job Cards — view / photos"},{"key":"job_cards.edit","label":"Job Cards — save / submit"},{"key":"calendar.view","label":"Calendar — TimeTree bookings"},{"key":"stock.view","label":"Stock — view / count screen"},{"key":"stock.count","label":"Stock — submit counts"},{"key":"stock.overview","label":"Stock — overview / totals"},{"key":"stock.report","label":"Stock — daily reports / PDF"},{"key":"stock.manage","label":"Stock — add items / file import"},{"key":"stock.transfer","label":"Stock — transfer between locations"},{"key":"stock.receive","label":"Stock — receive / invoices"},{"key":"stock.adjust","label":"Stock — adjust quantities"},{"key":"timesheets.view_own","label":"Timesheets — view"},{"key":"timesheets.submit","label":"Timesheets — submit own hours"},{"key":"estimates.view","label":"Cost Estimation — build / share"},{"key":"quotes.create","label":"Xero — create Hi Service draft quotes"},{"key":"quotes.view","label":"Xero — connection status"},{"key":"users.manage","label":"Users / permissions — Admin only"}]};
var APP_PERMISSION_ACTIONS_={"hiTimeTreePhotos":"calendar.view","hiCalendar":"calendar.view","jobCards": "job_cards.view", "jobCardSave": "job_cards.edit", "jobCardDelete": "job_cards.edit", "calendar": "calendar.view", "calendarSave": "calendar.edit", "stock": "stock.view", "stockCount": "stock.count", "stockTransfer": ["stock.transfer","stock.manage"], "stockAdd": "stock.manage", "stockDisplaySave":"stock.manage", "stockUpload": "stock.manage", "stockReport": "stock.report", "entries": "timesheets.view_own", "timesheets": "timesheets.submit", "timesheetAll": "timesheets.view_all", "addWorker": "timesheets.view_all", "prices": "prices.view", "savePrice": "prices.manage", "createSupplierPrices": "prices.manage", "updatePriceList": "prices.manage", "logPriceUpdate": "prices.manage", "deletePrice": "prices.manage", "xeroItems": "quotes.view", "xeroContacts": "quotes.view", "xeroCreateQuote": "quotes.create", "xeroQuoteAcceptInvoice":"quotes.create", "xeroCreateContact": "quotes.create", "proposalPublish": "proposals.send", "proposalSendToXero": "proposals.send", "users": "users.manage", "setUser": "users.manage", "deleteUser": "users.manage", "resetPassword": "users.manage", "userPermissions": "users.manage", "saveUserPermissions": "users.manage", "hiStock": ["stock.view", "stock.overview", "stock.transfer", "stock.receive", "stock.adjust", "estimates.view"], "hiStockCount": "stock.count", "hiStockAdd": "stock.manage", "hiStockReport": "stock.report", "hiStockTransfer": "stock.transfer", "hiStockReceive": "stock.receive", "hiStockAdjust": "stock.adjust", "hiTimesheet": "timesheets.submit", "hiClockAction":"timesheets.submit", "hiClockStatus":"timesheets.view_own", "flagshipClockStatus":"timesheets.view_own", "flagshipClockAction":"timesheets.submit", "hiXeroContacts":"quotes.view", "hiXeroStatus":"quotes.view", "hiXeroCreateContact":"quotes.create", "hiXeroCreateQuote":"quotes.create"};
APP_PERMISSION_ACTIONS_.calendarCompletionSet='calendar.view';
function permissionCompany_(body){return /^hi[A-Z]/.test(String(body.action||''))?'Hi Service':(['userAccess','userPermissions','saveUserPermissions','me','login'].indexOf(body.action)>=0&&body.company==='Hi Service'?'Hi Service':'Flagship Solar');}
function permissionRecord_(username,company){var sh=sheet_('UserPermissions');if(!sh||sh.getLastRow()<2)return null;var rows=sh.getRange(2,1,sh.getLastRow()-1,5).getValues(),key=String(username).toLowerCase();for(var i=0;i<rows.length;i++)if(String(rows[i][0]).toLowerCase()===key&&rows[i][1]===company){var permissions;try{permissions=JSON.parse(rows[i][2]);}catch(e){throw Error('Invalid stored user permissions; ask an Admin to repair.');}if(!Array.isArray(permissions))throw Error('Invalid stored user permissions');return {row:i+2,permissions:permissions};}return null;}
function permissionDefaults_(u,company){var keys=APP_PERMISSION_CATALOG_[company].map(function(x){return x.key;});if(u.role==='Admin')return keys;if(company==='Hi Service')return keys.filter(function(k){return k!=='users.manage';});var worker=['inspections.view','job_cards.view','job_cards.edit','calendar.view','stock.view','stock.count','stock.report','timesheets.view_own','timesheets.submit'];return u.role==='Technician'?keys.filter(function(k){return ['users.manage','prices.cost','prices.manage'].indexOf(k)<0;}):worker;}
function permissionKeys_(u,company){var rec=permissionRecord_(u.username,company);return rec?rec.permissions:permissionDefaults_(u,company);}
function permissionAllowed_(u,company,key){return permissionKeys_(u,company).indexOf(key)>=0;}
function permissionCheck_(u,body){var needed=APP_PERMISSION_ACTIONS_[body.action];if(!needed)return;var company=permissionCompany_(body),keys=permissionKeys_(u,company);if(![].concat(needed).some(function(k){return keys.indexOf(k)>=0;}))throw Error('Permission denied: '+[].concat(needed).join(' / '));}
function permissionGet_(p,body){if(['userAccess','userPermissions'].indexOf(p.action)<0)return null;var u=auth_(body),company=permissionCompany_(body);if(p.action==='userAccess')return out_({ok:true,user:{username:u.username,name:u.name,role:u.role},company:company,permissions:permissionKeys_(u,company),catalog:APP_PERMISSION_CATALOG_[company]});if(u.role!=='Admin')throw Error('Admin access required to manage privileges');var sh=sheet_('Users'),users=[];if(sh.getLastRow()>1)sh.getRange(2,1,sh.getLastRow()-1,4).getValues().forEach(function(r){if(r[0]){var t={username:String(r[0]),name:String(r[1]||''),role:String(r[2]||''),status:String(r[3]||'')};t.permissions=permissionKeys_(t,company);users.push(t);}});return out_({ok:true,company:company,catalog:APP_PERMISSION_CATALOG_[company],users:users});}
function permissionSave_(body){var u=auth_(body,'Admin'),company=permissionCompany_(body),target=findUser_(body.target||'');if(!target)throw Error('No such user');if(!Array.isArray(body.permissions))throw Error('Permissions must be a list');var allowed=APP_PERMISSION_CATALOG_[company].map(function(x){return x.key;}),keys=body.permissions;if(keys.some(function(k){return allowed.indexOf(k)<0;}))throw Error('Unknown permission');if(target.role!=='Admin'&&keys.indexOf('users.manage')>=0)throw Error('User management requires an Admin role');if(target.username.toLowerCase()===u.username.toLowerCase()&&keys.indexOf('users.manage')<0)throw Error('You cannot remove your own permission-management access');var sh=sheet_('UserPermissions');if(!sh.getLastRow())sh.appendRow(['Username','Company','Permissions JSON','Updated','By']);var old=permissionRecord_(target.username,company),values=[target.username,company,JSON.stringify(keys),new Date(),u.username];if(old)sh.getRange(old.row,1,1,5).setValues([values]);else sh.appendRow(values);log_(u.username,'userPermissions',company+' / '+target.username,old?JSON.stringify(old.permissions):'role defaults',JSON.stringify(keys));return out_({ok:true,target:target.username,company:company,permissions:keys});}

/** Every request goes through here. Returns the user or throws. */
function auth_(body, needRole) {
  var u = findUser_(body.user || '');
  if (!u) throw new Error('unknown user or password');
  if (u.hash !== hash_(u.username, body.pass || '')) throw new Error('unknown user or password');
  if (u.status.toLowerCase() !== 'active') throw new Error('account not approved yet');

  permissionCheck_(u,body);
  if (needRole) {
    var need = [].concat(needRole);
    if (need.indexOf(u.role) === -1){var required=APP_PERMISSION_ACTIONS_[body.action],explicit=permissionRecord_(u.username,permissionCompany_(body));if(!required||[].concat(required).indexOf('users.manage')>=0||!explicit)throw new Error('not allowed');}
  }
  return u;
}

function register_(body) {
  var username = String(body.user || '').trim();
  var pass = String(body.pass || '');
  var name = String(body.name || '').trim() || username;

  if (username.length < 3) throw new Error('username must be at least 3 characters');
  if (pass.length < 4) throw new Error('password must be at least 4 characters');
  if (findUser_(username)) throw new Error('that username is taken');

  var isFirst = username.toLowerCase() === String(ADMIN_USERNAME).toLowerCase();
  var role = isFirst ? 'Admin' : '';
  var status = isFirst ? 'Active' : 'Pending';

  sheet_('Users').appendRow([username, name, role, status, hash_(username, pass), new Date(), '']);
  log_(username, 'register', name, '', status);

  return { ok: true, status: status, role: role,
           message: isFirst ? 'Admin account created. You can sign in now.'
                            : 'Account created. An admin must approve it before you can sign in.' };
}

/* ================= worker tabs and summary ================= */

/** Whatever a time cell holds, give back "HH:MM". */
function timeTxt_(v) {
  if (v instanceof Date) return pad2_(v.getHours()) + ':' + pad2_(v.getMinutes());
  return String(v || '');
}

function tabName_(worker) {
  var clean = String(worker).replace(/[\[\]\*\/\\\?:]/g, '').trim().slice(0, 90);
  return clean || 'Unnamed';
}

// A worker destination must never be inferred from its name alone.
var WORKER_TAB_OWNER_ = 'FLAGSHIP_WORKER_OWNER_V1';
function workerTabError_(message) {
  var text = 'Worker tab protection: ' + message;
  console.error(text); // Do not call sheet_()/setup() while rejecting a destination.
  throw new Error(text);
}
function workerTabKey_(name) { return String(name).trim().toLowerCase(); }
function reservedWorkerTabs_() {
  return Object.keys(SHEETS).concat(['Summary', 'Sheet1','UserPermissions','TimeTreeEvents','TimeTreeHistory','TimeTreeSourceArchive','TimeTreeCalendarIndex',
    'Timesheet Audit','Timesheet Approvals','Flagship Clock Events','Hi Clock Events','PurchaseOrders','Monthly Overtime','TimeTreeGoogleSync','Stock_Item_Display','CalendarNotifications','ScheduledJobs',
    typeof STOCK_SHEET === 'string' ? STOCK_SHEET : 'Stock',
    typeof STOCK_COUNT_SHEET === 'string' ? STOCK_COUNT_SHEET : 'Stock_Counts']).map(workerTabKey_);
}
function workerMasterRows_() {
  var sh = timesheetSpreadsheet_().getSheetByName('Timesheets');
  return sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 14).getValues() : [];
}
function workerProjection_(r) {
  return [r[0],r[1],r[2],r[4],timeTxt_(r[5]),timeTxt_(r[6]),r[7],r[8],r[9],r[10],r[11],r[12],r[13]];
}
function workerRowFingerprint_(row) {
  return JSON.stringify(row.map(function(v) {
    return v instanceof Date ? {date:v.getTime()} : v;
  }));
}
function validateWorkerTab_(worker, master) {
  var ss = timesheetSpreadsheet_(), name = tabName_(worker);
  var owner = String(worker).trim(), key = workerTabKey_(name);
  if (!owner || !String(worker).replace(/[\[\]\*\/\\\?:]/g, '').trim())
    workerTabError_('empty worker destination.');
  if (reservedWorkerTabs_().indexOf(key) !== -1)
    workerTabError_('reserved tab "' + name + '" cannot be used by worker "' + owner + '".');
  var matches = ss.getSheets().filter(function(sh) { return workerTabKey_(sh.getName()) === key; });
  if (matches.length > 1) workerTabError_('ambiguous existing tab "' + name + '".');
  var sh = matches[0];
  if (!sh) return {name:name, owner:owner, sheet:null, claim:false};
  var head = sh.getRange(1, 1, 1, WORKER_COLS.length).getValues()[0];
  if (sh.getLastColumn() !== WORKER_COLS.length || JSON.stringify(head) !== JSON.stringify(WORKER_COLS))
    workerTabError_('existing tab "' + sh.getName() + '" is not a verified worker tab.');
  var tags = sh.getDeveloperMetadata().filter(function(m) { return m.getKey() === WORKER_TAB_OWNER_; });
  if (tags.length) {
    if (tags.length !== 1 || tags[0].getValue() !== owner)
      workerTabError_('existing tab "' + sh.getName() + '" belongs to another worker.');
    return {name:name, owner:owner, sheet:sh, claim:false};
  }
  // Legacy tabs have no ownership marker. Accept only an exact, nonempty
  // derived copy of this worker's master records; never adopt a blank/template tab.
  var expected = master.filter(function(r) { return String(r[3] || '').trim() === owner; })
    .map(function(r) { return workerRowFingerprint_(workerProjection_(r)); }).sort();
  var actual = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow()-1, WORKER_COLS.length).getValues() : [];
  var formulas = actual.length ? sh.getRange(2,1,actual.length,WORKER_COLS.length).getFormulas() : [];
  if (!expected.length || formulas.some(function(r) { return r.some(function(v) { return !!v; }); }) ||
      JSON.stringify(actual.map(workerRowFingerprint_).sort()) !== JSON.stringify(expected))
    workerTabError_('existing tab "' + sh.getName() + '" has unverified legacy contents; review it manually.');
  return {name:name, owner:owner, sheet:sh, claim:true};
}
function preflightWorkerTabs_(additional, onlyRequested) {
  var master = workerMasterRows_(), owners = Object.create(null), names = [];
  master.map(function(r) { return r[3]; }).concat(additional || []).forEach(function(w) {
    var owner = String(w || '').trim(); if (!owner) return;
    var key = workerTabKey_(tabName_(owner));
    if (owners[key] !== undefined && owners[key] !== owner)
      workerTabError_('workers "' + owners[key] + '" and "' + owner + '" resolve to the same tab.');
    if (owners[key] === undefined) { owners[key] = owner; names.push(owner); }
  });
  // Retain global name-collision detection, but ordinary submissions must not
  // adopt or rebuild unrelated legacy tabs. Full maintenance remains strict.
  if (onlyRequested) names = names.filter(function(w) {
    return (additional || []).some(function(a) { return String(a || '').trim() === w; });
  });
  var checked = names.map(function(w) { return validateWorkerTab_(w, master); });
  // No mutation until every destination has passed. Mark proven legacy copies
  // before master edits so their previous contents remain recognizable.
  checked.forEach(function(d) { if (d.claim) d.sheet.addDeveloperMetadata(WORKER_TAB_OWNER_, d.owner); });
}

function workerSheet_(worker) {
  preflightWorkerTabs_([worker], true);
  var ss = timesheetSpreadsheet_();
  var destination = validateWorkerTab_(worker, workerMasterRows_());
  return materializeWorkerSheet_(ss, destination);
}

// Only called with a freshly validated destination; do not expose to request routes.
function materializeWorkerSheet_(ss, destination) {
  var name = destination.name;
  var sh = destination.sheet;
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.addDeveloperMetadata(WORKER_TAB_OWNER_, destination.owner);
    sh.getRange(1, 1, 1, WORKER_COLS.length).setValues([WORKER_COLS])
      .setFontWeight('bold').setBackground('#1F4E79').setFontColor('#FFFFFF');
    sh.setFrozenRows(1);
    sh.setColumnWidth(1, 95);
    sh.setColumnWidth(4, 170);
    log_('system', 'newTab', name, '', '');
  }
  return sh;
}

function sortWorkerTab_(sh) {
  var n = sh.getLastRow() - 1;
  if (n > 1) sh.getRange(2, 1, n, WORKER_COLS.length).sort({ column: 1, ascending: true });
}

function rebuildSummary() {
  // This must stay in the active company timesheet workbook.
  var ss = timesheetSpreadsheet_();
  var src = ss.getSheetByName('Timesheets');
  var sh = ss.getSheetByName('Summary') || ss.insertSheet('Summary');
  sh.clear();

  var head = ['Pay Cycle', 'Worker', 'Days', 'Normal Hours', 'Overtime Hours', 'Total Hours'];
  sh.getRange(1, 1, 1, head.length).setValues([head])
    .setFontWeight('bold').setBackground('#1F4E79').setFontColor('#FFFFFF');
  sh.setFrozenRows(1);
  sh.setColumnWidth(1, 150); sh.setColumnWidth(2, 130);

  var n = src.getLastRow() - 1;
  if (n < 1) return 'No data yet.';

  var data = src.getRange(2, 1, n, 11).getValues();
  var bucket = {};
  data.forEach(function (r) {
    var d = (r[0] instanceof Date) ? r[0] : new Date(String(r[0]) + 'T00:00:00');
    if (isNaN(d)) return;
    var worker = String(r[3] || '').trim();
    if (!worker) return;
    var c = cycleOf_(d);
    var label = cycleLabel_(c.y, c.m);
    var k = label + '||' + worker;
    if (!bucket[k]) bucket[k] = { label: label, worker: worker, sort: c.y * 100 + c.m, days: 0, n: 0, o: 0 };
    bucket[k].days++;
    bucket[k].n += Number(r[8]) || 0;
    bucket[k].o += Number(r[9]) || 0;
  });

  var rows = Object.keys(bucket).map(function (k) { return bucket[k]; });
  rows.sort(function (a, b) {
    if (a.sort !== b.sort) return b.sort - a.sort;
    return a.worker.localeCompare(b.worker);
  });

  var out = rows.map(function (r) {
    return [r.label, r.worker, r.days, Math.round(r.n * 100) / 100,
            Math.round(r.o * 100) / 100, Math.round((r.n + r.o) * 100) / 100];
  });
  if (out.length) sh.getRange(2, 1, out.length, 6).setValues(out);
  return 'Summary rebuilt: ' + out.length + ' lines.';
}

function rebuildWorkerTabs(requestedWorkers) {
  // Independent full preflight: direct/editor callers cannot bypass protection.
  var scoped = Array.isArray(requestedWorkers);
  preflightWorkerTabs_(scoped ? requestedWorkers : [], scoped);
  var src = sheet_('Timesheets');
  var n = src.getLastRow() - 1;
  if(n<1&&!scoped)return 'No data yet.';

  var data = n>0?src.getRange(2, 1, n, 14).getValues():[];
  var byWorker = Object.create(null);
  data.forEach(function (r) {
    var w = String(r[3] || '').trim();
    if (!w) return;
    if (scoped && !requestedWorkers.some(function(x) { return String(x || '').trim() === w; })) return;
    if (!byWorker[w]) byWorker[w] = [];
    byWorker[w].push([r[0], r[1], r[2], r[4], timeTxt_(r[5]), timeTxt_(r[6]),
                      r[7], r[8], r[9], r[10], r[11], r[12], r[13]]);
  });

  if(scoped)requestedWorkers.forEach(function(w){if(!byWorker[w])byWorker[w]=[];});
  var count = 0;
  Object.keys(byWorker).forEach(function (w) {
    // The complete preflight has already checked global collisions and adopted
    // only proven legacy copies. Revalidate the destination immediately before
    // changing it, reusing the master snapshot that feeds this projection.
    var destination = validateWorkerTab_(w, data);
    var sh = materializeWorkerSheet_(timesheetSpreadsheet_(), destination);
    if (sh.getLastRow() > 1) sh.getRange(2, 1, sh.getLastRow() - 1, WORKER_COLS.length).clearContent();
    if(byWorker[w].length)sh.getRange(2, 5, byWorker[w].length, 2).setNumberFormat('@');
    if(byWorker[w].length)sh.getRange(2, 1, byWorker[w].length, WORKER_COLS.length).setValues(byWorker[w]);
    sortWorkerTab_(sh);
    count++;
  });
  rebuildSummary();
  return 'Rebuilt ' + count + ' worker tabs.';
}


/* Approval inbox: submissions stay outside Timesheets until admin approval. */
/* Separate server-confirmed clock in/out events for Hi Service. */
function hiClockSheet_(){
  var ss=timesheetSpreadsheet_('Hi Service'),sh=ss.getSheetByName('Hi Clock Events');
  if(!sh){sh=ss.insertSheet('Hi Clock Events');sh.appendRow(['ID','Account','Worker','Date','Time In','Time Out','Status','Recorded In','Recorded Out','Approval']);}
  return sh;
}
function hiClockToday_(){return Utilities.formatDate(new Date(),'Africa/Johannesburg','yyyy-MM-dd');}
function hiClockNow_(){return Utilities.formatDate(new Date(),'Africa/Johannesburg','HH:mm');}
function hiClockFind_(sh,u,day){
  var n=sh.getLastRow()-1;if(n<1)return null;
  var rows=sh.getRange(2,1,n,10).getValues();
  for(var i=rows.length-1;i>=0;i--)if(String(rows[i][1]).toLowerCase()===String(u.username).toLowerCase()&&dateStr_(rows[i][3])===day)return {index:i+2,row:rows[i]};
  return null;
}
function hiClockStatus_(body){
  var u=auth_(body),day=hiClockToday_(),f=hiClockFind_(hiClockSheet_(),u,day);
  return {ok:true,date:day,worker:u.name,status:f?String(f.row[6]):'NOT_STARTED',timeIn:f?String(f.row[4]):'',timeOut:f?String(f.row[5]):'',approval:f?String(f.row[9]):''};
}
function hiClockAction_(body){
  var u=auth_(body),action=String(body.clockAction||'');
  if(action!=='in'&&action!=='out')throw Error('Invalid clock action');
  var lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    var sh=hiClockSheet_(),day=hiClockToday_(),time=hiClockNow_(),f=hiClockFind_(sh,u,day);
    if(action==='in'){
      if(f)return {ok:true,status:String(f.row[6]),timeIn:String(f.row[4]),timeOut:String(f.row[5]),unchanged:true};
      sh.appendRow([Utilities.getUuid(),u.username,u.name,day,time,'','CLOCKED_IN',new Date(),'','']);
      return {ok:true,status:'CLOCKED_IN',timeIn:time,timeOut:''};
    }
    if(!f)throw Error('Clock in before clock out.');
    if(f.row[5])return {ok:true,status:String(f.row[6]),timeIn:String(f.row[4]),timeOut:String(f.row[5]),unchanged:true};
    if(time<=String(f.row[4]))throw Error('Clock out must be later than clock in. Ask an admin to correct an overnight shift.');
    // Stage for admin approval; times do not enter the payroll master yet.
    var lunch=new Date(day+'T00:00:00Z').getUTCDay()===6?0:(body.lunch==null?60:Number(body.lunch));
    var result=tsStage_(u,[{worker:canonicalWorkerForUser_(u),date:day,timeIn:String(f.row[4]),timeOut:time,lunch:lunch,job:String(body.job||''),note:String(body.note||'')}],true);
    if(!result.ok||!result.results||!result.results[0]||['added','unchanged'].indexOf(result.results[0].status)<0)
      throw Error('Could not stage clock out for approval: '+(result.results&&result.results[0]?result.results[0].reason:'unknown error'));
    sh.getRange(f.index,6,1,5).setValues([[time,'CLOCKED_OUT',f.row[7],new Date(),'Pending approval']]);
    return {ok:true,status:'CLOCKED_OUT',timeIn:String(f.row[4]),timeOut:time,approval:'Pending approval'};
  }finally{lock.releaseLock();}
}
function flagshipClockSheet_(){
  var ss=timesheetSpreadsheet_('Flagship Solar'),sh=ss.getSheetByName('Flagship Clock Events');
  if(!sh){sh=ss.insertSheet('Flagship Clock Events');sh.appendRow(['ID','Account','Worker','Date','Time In','Time Out','Status','Recorded In','Recorded Out','Approval']);}
  return sh;
}
function flagshipClockToday_(){return Utilities.formatDate(new Date(),'Africa/Johannesburg','yyyy-MM-dd');}
function flagshipClockNow_(){return Utilities.formatDate(new Date(),'Africa/Johannesburg','HH:mm');}
function flagshipClockFind_(sh,u,day){
  var n=sh.getLastRow()-1;if(n<1)return null;
  var rows=sh.getRange(2,1,n,10).getValues();
  for(var i=rows.length-1;i>=0;i--)if(String(rows[i][1]).toLowerCase()===String(u.username).toLowerCase()&&dateStr_(rows[i][3])===day)return {index:i+2,row:rows[i]};
  return null;
}
function flagshipClockStatus_(body){
  var u=auth_(body),day=flagshipClockToday_(),f=flagshipClockFind_(flagshipClockSheet_(),u,day);
  return {ok:true,date:day,worker:u.name,status:f?String(f.row[6]):'NOT_STARTED',timeIn:f?String(f.row[4]):'',timeOut:f?String(f.row[5]):'',approval:f?String(f.row[9]):''};
}
function flagshipClockAction_(body){
  var u=auth_(body),action=String(body.clockAction||'');
  if(action!=='in'&&action!=='out')throw Error('Invalid clock action');
  var lock=LockService.getScriptLock();lock.waitLock(20000);
  try{
    var sh=flagshipClockSheet_(),day=flagshipClockToday_(),time=flagshipClockNow_(),f=flagshipClockFind_(sh,u,day);
    if(action==='in'){
      if(f)return {ok:true,status:String(f.row[6]),timeIn:String(f.row[4]),timeOut:String(f.row[5]),unchanged:true};
      sh.appendRow([Utilities.getUuid(),u.username,u.name,day,time,'','CLOCKED_IN',new Date(),'','']);
      return {ok:true,status:'CLOCKED_IN',timeIn:time,timeOut:''};
    }
    if(!f)throw Error('Clock in before clock out.');
    if(f.row[5])return {ok:true,status:String(f.row[6]),timeIn:String(f.row[4]),timeOut:String(f.row[5]),unchanged:true};
    if(time<=String(f.row[4]))throw Error('Clock out must be later than clock in. Ask an admin to correct an overnight shift.');
    // Stage for admin approval; times do not enter the payroll master yet.
    var lunch=new Date(day+'T00:00:00Z').getUTCDay()===6?0:(body.lunch==null?60:Number(body.lunch));
    var result=tsStage_(u,[{worker:canonicalWorkerForUser_(u),date:day,timeIn:String(f.row[4]),timeOut:time,lunch:lunch,job:String(body.job||''),note:'Flagship Solar · '+String(body.note||'')}],true);
    if(!result.ok||!result.results||!result.results[0]||['added','unchanged'].indexOf(result.results[0].status)<0)
      throw Error('Could not stage clock out for approval: '+(result.results&&result.results[0]?result.results[0].reason:'unknown error'));
    sh.getRange(f.index,6,1,5).setValues([[time,'CLOCKED_OUT',f.row[7],new Date(),'Pending approval']]);
    return {ok:true,status:'CLOCKED_OUT',timeIn:String(f.row[4]),timeOut:time,approval:'Pending approval'};
  }finally{lock.releaseLock();}
}
function tsApprovalSheet_(){
  var ss=timesheetSpreadsheet_(),sh=ss.getSheetByName('Timesheet Approvals');
  if(!sh){sh=ss.insertSheet('Timesheet Approvals');sh.appendRow(['ID','Worker','Date','Payload JSON','Submitted By','Submitted At','Status','Reviewed By','Reviewed At','Reason']);}
  return sh;
}
function tsEpochMs_(value){
  if(value instanceof Date)return value.getTime();
  if(typeof value==='number'&&isFinite(value)){
    if(value>1000000000000)return value;
    if(value>10000)return Date.UTC(1899,11,30)+Math.round(value*86400000);
  }
  var parsed=new Date(value).getTime();return isFinite(parsed)?parsed:0;
}
function tsPendingList_(user){
  if(user.role!=='Admin')throw Error('Admin access required');
  var sh=tsApprovalSheet_(),n=sh.getLastRow()-1,out=[];
  if(n>0)sh.getRange(2,1,n,10).getValues().forEach(function(r){
    if(r[6]==='Pending')out.push({id:String(r[0]),worker:String(r[1]),date:dateStr_(r[2]),details:JSON.parse(String(r[3])),submittedBy:String(r[4]),submittedAt:String(r[5]),submittedAtMs:tsEpochMs_(r[5])});
  });
  return out;
}
function tsStage_(user,rows,alreadyLocked){
  var lock=alreadyLocked?null:LockService.getScriptLock();if(lock)lock.waitLock(20000);
  try{
    // Reject malformed destination names before writing any approval records.
    if(user.role==='Admin')rows.forEach(function(r){
      var worker=String(r&&r.worker||'').trim();
      if(worker&&reservedWorkerTabs_().indexOf(workerTabKey_(tabName_(worker)))>=0)workerTabError_('reserved tab "'+tabName_(worker)+'" cannot be used by worker "'+worker+'".');
    });
    var sh=tsApprovalSheet_(),n=sh.getLastRow()-1,existing=n>0?sh.getRange(2,1,n,10).getValues():[],results=[];
    rows.forEach(function(r,i){
      r=r||{};var worker=String(r.worker||'').trim(),ds=String(r.date||'');
      var status='pending',reason='';
      if(!worker){status='skipped';reason='Worker is required.';}
      else if(user.role!=='Admin'&&worker.toLowerCase()!==canonicalWorkerForUser_(user).toLowerCase()){status='blocked';reason='Workers may only submit their own time.';}
      else if(ds>hiClockToday_()){status='blocked';reason='Future shifts are not allowed.';}
      else if(findEntry_(worker,ds)){status='blocked';reason='An approved entry exists. Admin must use Attendance review to correct it with a reason.';}
      else if(user.role!=='Admin'&&!isCurrentCycle_(ds)){status='closed';reason='Pay cycle closed.';}
      else if(!calc_(ds,r.timeIn,r.timeOut,r.lunch)){status='skipped';reason=shiftReviewReason_(ds,r.timeIn,r.timeOut,r.lunch);}
      if(status==='pending'){
        var prev=existing.findIndex(function(v){return v[6]==='Pending'&&String(v[1]).toLowerCase()===worker.toLowerCase()&&dateStr_(v[2])===ds;});
        var clean={worker:worker,date:ds,job:String(r.job||''),timeIn:String(r.timeIn||''),timeOut:String(r.timeOut||''),lunch:new Date(ds+'T00:00:00Z').getUTCDay()===6?0:Number(r.lunch),note:String(r.note||'')};
        if(prev>=0){
          var serialized=JSON.stringify(clean);
          if(String(existing[prev][3])===serialized)status='unchanged';
          else{tsAudit_(user,'resubmit',worker,ds,'Updated pending submission',existing[prev],clean);sh.getRange(prev+2,4).setValue(serialized);sh.getRange(prev+2,5,1,2).setValues([[user.username,new Date()]]);existing[prev][3]=serialized;}
        }
        else {var rec=[Utilities.getUuid(),worker,ds,JSON.stringify(clean),user.username,new Date(),'Pending','','',''];sh.appendRow(rec);existing.push(rec);}
      }
      // 'added' confirms receipt into the approval inbox, NOT into Timesheets.
      results.push({index:i,worker:worker,date:ds,status:status==='pending'?'added':status,reason:reason});
    });
return {ok:true,results:results,pendingApproval:results.filter(function(r){return r.status==='added';}).length};
  }finally{if(lock)lock.releaseLock();}
}
function tsReview_(user,body){
  if(user.role!=='Admin')throw Error('Admin access required');
  var lock=LockService.getScriptLock(),projectionWorker='',response=null;
  lock.waitLock(20000);
  try{
    var sh=tsApprovalSheet_(),id=String(body.id||''),action=String(body.decision||''),n=sh.getLastRow()-1;
    if(!/^(approve|reject)$/.test(action)||!id)throw Error('Invalid approval request');
    if(n<1)throw Error('Approval not found');
    var vals=sh.getRange(2,1,n,10).getValues(),at=vals.findIndex(function(r){return String(r[0])===id;});
    if(at<0)throw Error('Approval not found');
    var row=vals[at];if(row[6]!=='Pending')throw Error('This submission has already been reviewed');
    if(body.expectedVersion){
      if(!permissionAllowed_(user,permissionCompany_(body),'timesheets.view_own'))throw Error('Timesheet access required');
      var current=tsApprovalRecord_(row);if(current)tsRecordVersion_(current);
      if(!current||current.version!==String(body.expectedVersion))throw Error('This row changed. Refresh before reviewing it.');
    }
    if(action==='approve'){
      var data=JSON.parse(String(row[3]));
      var result=writeEntry_(user,data);
      if(result.skipped)throw Error(result.reason||'Invalid hours');
      projectionWorker=data.worker;
    }
    tsAudit_(user,action,String(row[1]),dateStr_(row[2]),String(body.reason||''),row,{decision:action,reviewer:user.username});
    sh.getRange(at+2,7,1,4).setValues([[action==='approve'?'Approved':'Rejected',user.username,new Date(),String(body.reason||'')]]);
    log_(user.username,'timesheet '+action,String(row[1])+' '+dateStr_(row[2]),'Pending',String(body.reason||''));
    response={ok:true,status:action==='approve'?'Approved':'Rejected'};
  }finally{lock.releaseLock();}

  // Derived worker and summary tabs can refresh after the approval is committed,
  // so their rebuild does not block other clock-ins, submissions, or approvals.
  if(projectionWorker){
    try{rebuildWorkerTabs([projectionWorker]);}
    catch(e){console.error('Approved timesheet saved; projection refresh failed: '+String(e&&e.stack||e));}
  }
  return response;
}

/* ================= timesheet writes ================= */

/** Finds an existing row for this worker + date on the master sheet. */
function findEntry_(worker, ds) {
  var sh = sheet_('Timesheets');
  var n = sh.getLastRow() - 1;
  if (n < 1) return null;
  var rows = sh.getRange(2, 1, n, 4).getValues();
  var w = String(worker).trim().toLowerCase();
  for (var i = rows.length - 1; i >= 0; i--) {
    if (dateStr_(rows[i][0]) === ds && String(rows[i][3]).trim().toLowerCase() === w) return i + 2;
  }
  return null;
}

/**
 * Writes one day. Replaces an existing row for the same worker + date
 * rather than adding a second one, and logs what changed so an edit
 * can always be traced back.
 */
function writeEntry_(user, r) {
  preflightWorkerTabs_([r.worker], true);
  var c = calc_(r.date, r.timeIn, r.timeOut, r.lunch);
  if (!c) return { skipped: true, reason: shiftReviewReason_(r.date, r.timeIn, r.timeOut, r.lunch) };

  var worker = String(r.worker || '').trim();
  if (!worker) return { skipped: true };

  var sh = sheet_('Timesheets');
  // times go in as text — as real values Sheets renders them against
  // its 1899 epoch, which looks like "12/30/1899 7:00:00"
  var row = [r.date, c.day, c.dayType, worker, r.job || '',
             "'" + r.timeIn, "'" + r.timeOut, c.lunch, c.normal, c.overtime, c.total,
             r.note || '', user.username, new Date()];

  var at = findEntry_(worker, r.date);
  if (at) {
    var old = sh.getRange(at, 1, 1, 14).getValues()[0];
    var wasTxt = old[5] + '-' + old[6] + '  ' + old[8] + 'n / ' + old[9] + 'ot' +
                 (old[4] ? '  ' + old[4] : '') + (old[11] ? '  (' + old[11] + ')' : '');
    var nowTxt = r.timeIn + '-' + r.timeOut + '  ' + c.normal + 'n / ' + c.overtime + 'ot' +
                 (r.job ? '  ' + r.job : '') + (r.note ? '  (' + r.note + ')' : '');
    if (wasTxt !== nowTxt) {
      sh.getRange(at, 1, 1, 14).setValues([row]);
      log_(user.username, 'edit', worker + ' ' + r.date, wasTxt, nowTxt);
      return { updated: true };
    }
    return { unchanged: true };
  }

  sh.appendRow(row);
  log_(user.username, 'add', worker + ' ' + r.date, '',
       r.timeIn + '-' + r.timeOut + '  ' + c.normal + 'n / ' + c.overtime + 'ot');
  return { added: true };
}

/* ================= prices ================= */

function priceRows_() {
  var sh = sheet_('Prices');
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var vals = sh.getRange(2, 1, n, 13).getValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    var r = vals[i];
    if (!r[0] && !r[4]) continue;                 // blank row
    out.push({
      row: i + 2,
      id: String(r[0]),
      category: String(r[1] || ''),
      supplier: String(r[2] || ''),
      code: String(r[3] || ''),
      description: String(r[4] || ''),
      unit: String(r[5] || ''),
      cost: Number(r[6]) || 0,
      type: String(r[7] || 'Cost'),
      markup: (r[8] === '' || r[8] == null) ? '' : Number(r[8]),
      install: Number(r[9]) || 0,
      spec: String(r[10] || ''),
      active: String(r[11]).toLowerCase() !== 'no',
      updated: r[12] ? dateStr_(r[12]) : ''
    });
  }
  return out;
}

function supabasePriceRows_() {
  var props = PropertiesService.getScriptProperties();
  var url = String(props.getProperty('SUPABASE_URL') || '').replace(/\/$/, '');
  var key = String(props.getProperty('SUPABASE_SERVICE_ROLE_KEY') || '');

  if (!url || !key) {
    throw new Error('Supabase server settings are missing.');
  }

  var endpoint = url +
    '/rest/v1/price_items?select=*&active=eq.true&order=category.asc,description.asc';

  var r = UrlFetchApp.fetch(endpoint, {
    method: 'get',
    headers: {
      apikey: key,
      Authorization: 'Bearer ' + key
    },
    muteHttpExceptions: true
  });

  var code = r.getResponseCode();
  var text = r.getContentText() || '';

  if (code < 200 || code >= 300) {
    throw new Error('Supabase price request failed (' + code + '): ' + text.slice(0, 500));
  }

  var rows;
  try {
    rows = JSON.parse(text || '[]');
  } catch (e) {
    throw new Error('Supabase returned invalid price data.');
  }

  return rows.map(function (x) {
    return {
      id: String(x.id || x.legacy_id || ''),
      category: String(x.category || ''),
      supplier: String(x.supplier || ''),
      code: String(x.code || ''),
      description: String(x.description || ''),
      descriptionEn: String(x.description_en || x.descriptionEn || x.description || ''),
      unit: String(x.unit || ''),
      cost: Number(x.cost) || 0,
      type: String(x.type || 'Cost'),
      markup: (x.markup === '' || x.markup == null) ? '' : Number(x.markup),
      install: Number(x.install_cost) || 0,
      spec: String(x.spec || ''),
      active: x.active !== false,
      updated: x.updated_at ? dateStr_(x.updated_at) : ''
    };
  });
}

function findPrice_(id) {
  var matches=priceRows_().filter(function(p){return p.id===String(id);});
  if(matches.length>1)throw new Error('Duplicate price ID: '+id+'; review Prices before editing/deleting');
  return matches[0]||null;
}

/** Sell price for one item at a given markup override. */
function sellPrice_(item, overrideMarkup) {
  if (item.type === 'Sell') return item.cost;      // already your price
  var m = (overrideMarkup === '' || overrideMarkup == null)
    ? (item.markup === '' ? DEFAULT_MARKUP : item.markup)
    : Number(overrideMarkup);
  if (isNaN(m)) m = DEFAULT_MARKUP;
  return item.cost * (1 + m / 100);
}

function priceId_() {
  return 'P-'+Utilities.getUuid().toUpperCase();
}

var XERO_TOKEN_URL_='https://identity.xero.com/connect/token';
var XERO_API_='https://api.xero.com/api.xro/2.0';
var XERO_CONN_='https://api.xero.com/connections';
var XERO_AUTH_='https://login.xero.com/identity/connect/authorize';
var XERO_SCOPES_='openid profile email accounting.contacts accounting.invoices accounting.settings.read offline_access';

function xeroProps_(){ return typeof pcScopedProperties_==="function"?pcScopedProperties_():PropertiesService.getScriptProperties(); }
function xeroCfg_(){
  var p=xeroProps_();
  return {clientId:p.getProperty('XERO_CLIENT_ID')||'',clientSecret:p.getProperty('XERO_CLIENT_SECRET')||'',
          returnUrl:p.getProperty('XERO_RETURN_URL')||'',salesAccount:p.getProperty('XERO_SALES_ACCOUNT')||'',
          taxType:p.getProperty('XERO_TAX_TYPE')||'OUTPUT3'};
}
function xeroHtmlRedirect_(url,msg){
  var destination=String(url||'').trim();
  if(!/^https:\/\//i.test(destination))throw new Error('Invalid Xero return URL.');
  var message=String(msg||'Xero connected.').replace('Returning to Flagship…','Select Return to Flagship to continue.');
  return HtmlService.createHtmlOutput('<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="font-family:Arial;padding:30px">'+
    '<p>'+escXeroHtml_(message)+'</p>'+
    '<p><a id="xeroReturn" target="_top" href="'+escXeroHtml_(destination)+'" style="display:inline-block;padding:14px 20px;background:#1f4e79;color:white;border-radius:8px;text-decoration:none">Return to Flagship</a></p>'+
    '<p>If the button does not open the app, <a target="_blank" rel="noopener noreferrer" href="'+escXeroHtml_(destination)+'">open Flagship in a new tab</a>.</p></body></html>');
}
function escXeroHtml_(s){return String(s||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]});}
function xeroSetConfig_(body){
  auth_(body,'Admin');
  var id=String(body.clientId||'').trim(), secret=String(body.clientSecret||'');
  if(!id) throw new Error('Xero Client ID is required');
  if(!secret){
    var old=xeroCfg_(); secret=old.clientSecret;
  }
  if(!secret) throw new Error('Xero Client Secret is required');
  var p=xeroProps_(); p.setProperty('XERO_CLIENT_ID',id); p.setProperty('XERO_CLIENT_SECRET',secret);
  p.setProperty('XERO_SALES_ACCOUNT',String(body.salesAccount||'').trim());
  p.setProperty('XERO_TAX_TYPE',String(body.taxType||'OUTPUT3').trim()||'OUTPUT3');
  return {ok:true};
}
function xeroStart_(body){
  auth_(body,'Admin');
  var c=xeroCfg_(); if(!c.clientId||!c.clientSecret) throw new Error('Save the Xero Client ID and Client Secret first.');
  var returnUrl=String(body.returnUrl||'').trim();
  if(!/^https:\/\//i.test(returnUrl)) throw new Error('Invalid return URL');
  var state=Utilities.getUuid(); var p=xeroProps_();
  p.setProperty('XERO_OAUTH_STATE',state); p.setProperty('XERO_RETURN_URL',returnUrl);
  var authUrl=XERO_AUTH_+'?'+[
    'response_type=code','client_id='+encodeURIComponent(c.clientId),
    'redirect_uri='+encodeURIComponent(ScriptApp.getService().getUrl()),
    'scope='+encodeURIComponent(XERO_SCOPES_),'state='+encodeURIComponent(state)
  ].join('&');
  return {ok:true,authUrl:authUrl};
}
function xeroCallback_(p){
  var cfg=xeroCfg_(), state=String(p.state||''), saved=xeroProps_().getProperty('XERO_OAUTH_STATE')||'';
  if(!state||state!==saved) return HtmlService.createHtmlOutput('<p>Invalid Xero OAuth state. Start the connection again.</p>');
  if(p.error) return HtmlService.createHtmlOutput('<p>Xero authorisation was cancelled: '+escXeroHtml_(p.error)+'</p>');
  var code=String(p.code||''); if(!code) return HtmlService.createHtmlOutput('<p>No Xero authorisation code received.</p>');
  var basic=Utilities.base64Encode(cfg.clientId+':'+cfg.clientSecret);
  var tokenResp=UrlFetchApp.fetch(XERO_TOKEN_URL_,{method:'post',contentType:'application/x-www-form-urlencoded',
    headers:{Authorization:'Basic '+basic},payload:{grant_type:'authorization_code',code:code,redirect_uri:ScriptApp.getService().getUrl()},muteHttpExceptions:true});
  var tc=tokenResp.getResponseCode(), tj={}; try{tj=JSON.parse(tokenResp.getContentText()||'{}')}catch(e){}
  if(tc<200||tc>=300) return HtmlService.createHtmlOutput('<p>Xero token exchange failed ('+tc+'): '+escXeroHtml_(tj.error_description||tokenResp.getContentText())+'</p>');
  var con=xeroRaw_(XERO_CONN_,tj.access_token,'get',null); var tenant=(con&&con[0])||{};
  var props=xeroProps_(); props.setProperty('XERO_ACCESS_TOKEN',tj.access_token); props.setProperty('XERO_REFRESH_TOKEN',tj.refresh_token||'');
  props.setProperty('XERO_EXPIRES_AT',String(Date.now()+Number(tj.expires_in||1800)*1000-60000));
  props.setProperty('XERO_TENANT_ID',tenant.tenantId||''); props.setProperty('XERO_TENANT_NAME',tenant.tenantName||'');
  props.deleteProperty('XERO_OAUTH_STATE');
  var ret=props.getProperty('XERO_RETURN_URL')||cfg.returnUrl;
  return xeroHtmlRedirect_(ret+'#xero=connected','Xero connected. Returning to Flagship…');
}
function xeroRefreshAccess_(){
  var c=xeroCfg_(), p=xeroProps_();
  if(!c.clientId||!c.clientSecret) throw new Error('Xero is not configured.');

  var rt=p.getProperty('XERO_REFRESH_TOKEN')||'';
  if(!rt) throw new Error('Xero session expired. Please reconnect Xero.');

  var basic=Utilities.base64Encode(c.clientId+':'+c.clientSecret);
  var r=UrlFetchApp.fetch(XERO_TOKEN_URL_,{
    method:'post',
    contentType:'application/x-www-form-urlencoded',
    headers:{Authorization:'Basic '+basic},
    payload:{grant_type:'refresh_token',refresh_token:rt},
    muteHttpExceptions:true
  });

  var code=r.getResponseCode(), j={};
  try{j=JSON.parse(r.getContentText()||'{}')}catch(e){}

  if(code<200||code>=300){
    // Xero invalidates the refresh token when a new one is issued or
    // when the connection has been revoked. Force a clean reconnect.
    throw new Error('Xero session expired. Please reconnect Xero.');
  }

  if(!j.access_token) throw new Error('Xero did not return a new access token.');

  p.setProperty('XERO_ACCESS_TOKEN',j.access_token);
  if(j.refresh_token) p.setProperty('XERO_REFRESH_TOKEN',j.refresh_token);
  p.setProperty('XERO_EXPIRES_AT',String(Date.now()+Number(j.expires_in||1800)*1000-60000));
  return j.access_token;
}

function xeroRaw_(url,token,method,payload,tenant,idempotencyKey){
  function request_(bearer){
    var headers={Authorization:'Bearer '+bearer,Accept:'application/json'};
    if(tenant) headers['xero-tenant-id']=tenant;
    if(idempotencyKey)headers['Idempotency-Key']=idempotencyKey;
    var opt={method:(method||'get'),headers:headers,muteHttpExceptions:true};
    if(payload!==null&&payload!==undefined){
      opt.contentType='application/json';
      opt.payload=JSON.stringify(payload);
    }
    return UrlFetchApp.fetch(url,opt);
  }

  var r=request_(token), code=r.getResponseCode(), txt=r.getContentText()||'';

  // Access tokens can be revoked before their stored expiry time.
  // Refresh once and retry the exact request, avoiding infinite loops.
  if(code===401){
    var fresh=xeroRefreshAccess_();
    token=fresh;
    r=request_(fresh);
    code=r.getResponseCode();
    txt=r.getContentText()||'';
  }

  if(code===401){
    var challenge='', scopes=[];
    var responseHeaders=r.getAllHeaders();
    Object.keys(responseHeaders).forEach(function(k){if(k.toLowerCase()==='www-authenticate')challenge=String(responseHeaders[k]);});
    try{
      var segment=String(token||'').split('.')[1];
      var claims=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(segment)).getDataAsString());
      scopes=Array.isArray(claims.scope)?claims.scope:String(claims.scope||'').split(/\s+/);
      scopes=scopes.filter(function(s){return /^(accounting\.[a-z.]+|openid|profile|email|offline_access)$/.test(s);});
    }catch(ignore){}
    var missing=/insuffici?ent_scope/i.test(challenge);
    var required=/\/Items(?:[?\/]|$)/.test(url)?'accounting.settings.read':'';
    var granted=scopes.length?scopes.join(', '):'unavailable';
    throw new Error('Xero API 401: '+(missing?'insufficient permission':'access rejected after token refresh')+
      (required?'. Items requires '+required:'')+'. Granted scopes: '+granted+
      '. '+(missing||required&&scopes.length&&scopes.indexOf(required)<0?'Reconnect Xero and approve the updated permissions.':'Check the Xero organisation connection and user access.'));
  }
  var j={};
  try{j=JSON.parse(txt||'{}')}catch(e){}
  if(code<200||code>=300){
    var details=[];
    function collectValidation_(obj,path,depth){
      if(!obj||depth>5||details.length>=12)return;
      if(Array.isArray(obj)){obj.forEach(function(v,i){collectValidation_(v,path+'['+(i+1)+']',depth+1);});return;}
      if(typeof obj!=='object')return;
      if(obj.ValidationErrors&&Array.isArray(obj.ValidationErrors)){
        obj.ValidationErrors.forEach(function(v){var m=String(v.Message||v.message||'');if(m)details.push(path+': '+m);});
      }
      ['Elements','Quotes','LineItems','Invoices'].forEach(function(k){
        if(obj[k])collectValidation_(obj[k],path+'.'+k,depth+1);
      });
    }
    collectValidation_(j,'Xero',0);
    var message=String(j.Message||j.message||j.Title||'');
    var cause=details.length?(message+': '+details.join(' | ')):String(j.Detail||j.detail||message||txt);
    throw new Error('Xero API '+code+': '+cause.slice(0,1800));
  }
  return j;
}

function xeroAccess_(){
  var c=xeroCfg_(), p=xeroProps_();
  if(!c.clientId||!c.clientSecret) throw new Error('Xero is not configured.');

  var at=p.getProperty('XERO_ACCESS_TOKEN')||'';
  var exp=Number(p.getProperty('XERO_EXPIRES_AT')||0);
  if(at&&exp>Date.now()) return at;

  return xeroRefreshAccess_();
}
function xeroStatus_(){
  var c=xeroCfg_(),p=xeroProps_(); return {ok:true,configured:!!(c.clientId&&c.clientSecret),connected:!!p.getProperty('XERO_REFRESH_TOKEN'),tenantName:p.getProperty('XERO_TENANT_NAME')||'',taxType:c.taxType,clientId:c.clientId,redirectUri:ScriptApp.getService().getUrl()};
}
function xeroContacts_(q){
  var token=xeroAccess_(), tenant=xeroProps_().getProperty('XERO_TENANT_ID'); if(!tenant) throw new Error('No Xero organisation connection found.');
  var j=xeroRaw_(XERO_API_+'/Contacts?page=1&pageSize=1000',token,'get',null,tenant); var t=String(q||'').trim().toLowerCase();
  var out=(j.Contacts||[]).filter(function(c){
    if(c.ContactStatus&&c.ContactStatus!=='ACTIVE') return false;
    var h=[c.Name,c.FirstName,c.LastName,c.EmailAddress,c.ContactNumber].join(' ').toLowerCase();
    return !t||h.indexOf(t)>=0;
  }).slice(0,30);
  return {ok:true,contacts:out.map(function(c){return {contactID:c.ContactID,name:c.Name||'',email:c.EmailAddress||'',number:c.ContactNumber||''};})};
}
function xeroCreateContact_(body){
  var u=auth_(body,['Admin','Technician']);
  var d=body.contact||{};
  var name=String(d.name||'').trim();
  if(!name) throw new Error('Customer name is required.');
  var email=String(d.email||'').trim();
  var number=String(d.number||'').trim();
  var token=xeroAccess_(), tenant=xeroProps_().getProperty('XERO_TENANT_ID');
  if(!tenant) throw new Error('No Xero organisation connection found.');

  // Prevent accidental duplicates when the customer already exists in Xero.
  var existing=xeroRaw_(XERO_API_+'/Contacts?page=1&pageSize=1000',token,'get',null,tenant).Contacts||[];
  var ne=email.toLowerCase();
  var nn=name.toLowerCase();
  for(var i=0;i<existing.length;i++){
    var ec=existing[i]||{};
    if(ec.ContactStatus&&ec.ContactStatus!=='ACTIVE') continue;
    if((ne&&String(ec.EmailAddress||'').trim().toLowerCase()===ne)||String(ec.Name||'').trim().toLowerCase()===nn){
      return {ok:true,created:false,contactID:ec.ContactID||'',name:ec.Name||name,email:ec.EmailAddress||email,number:ec.ContactNumber||number};
    }
  }

  var contact={Name:name};
  if(email) contact.EmailAddress=email;
  if(number) contact.ContactNumber=number;
  var j=xeroRaw_(XERO_API_+'/Contacts',token,'post',{Contacts:[contact]},tenant);
  var c=(j.Contacts&&j.Contacts[0])||{};
  if(!c.ContactID) throw new Error('Xero did not return a ContactID.');
  log_(u.username,'xeroCreateContact',String(c.ContactID),name,String(c.ContactID));
  return {ok:true,created:true,contactID:c.ContactID,name:c.Name||name,email:c.EmailAddress||email,number:c.ContactNumber||number};
}

/* Purchase orders: create in Xero, retain a local reference, return Xero's own PDF. */
function poSheet_(){
  var sh=sheet_('PurchaseOrders');
  if(sh.getLastRow()===0)sh.appendRow(['Client Key','PO ID','PO Number','Supplier','Job','Created By','Created At','Status','Company']);
  return sh;
}
function poFind_(key){
  var sh=poSheet_(),n=sh.getLastRow();
  if(n<2)return null;
  var rows=sh.getRange(2,1,n-1,8).getValues();
  for(var i=0;i<rows.length;i++)if(String(rows[i][0])===key)return {id:String(rows[i][1]),number:String(rows[i][2]),supplier:String(rows[i][3]),job:String(rows[i][4]),status:String(rows[i][7])};
  return null;
}
function poCreate_(body){
  var u=auth_(body,['Admin']); var po=body.purchaseOrder||{},key=String(po.clientKey||'');
  if(!/^[A-Za-z0-9_-]{12,100}$/.test(key))throw Error('A stable purchase-order key is required.');
  var previous=poFind_(key);if(previous)return {ok:true,existing:true,purchaseOrderID:previous.id,purchaseOrderNumber:previous.number,status:previous.status};
  var contactID=String(po.contactID||'');
  if(!/^[0-9a-f-]{36}$/i.test(contactID))throw Error('Select a supplier from Xero.');
  var items=po.items;
  if(!Array.isArray(items)||!items.length||items.length>100)throw Error('1 to 100 line items required.');
  var purchaseAccount=String(xeroProps_().getProperty('XERO_PURCHASE_ACCOUNT')||'').trim();
  var lines=items.map(function(x){
    var desc=String(x.description||'').trim(),qty=Number(x.quantity),price=Number(x.unitAmount),code=String(x.accountCode||purchaseAccount||'').trim();
    if(!desc||desc.length>4000||!isFinite(qty)||qty<=0||!isFinite(price)||price<0||price>100000000)throw Error('Invalid purchase-order line.');
    if(!/^[A-Za-z0-9-]{2,12}$/.test(code))throw Error('Configure XERO_PURCHASE_ACCOUNT in Apps Script or specify a valid purchase account per line.');
    var line={Description:desc,Quantity:qty,UnitAmount:price,AccountCode:code};
    if(x.itemCode&&/^[\w .-]{1,30}$/.test(String(x.itemCode)))line.ItemCode=String(x.itemCode);
    return line;
  });
  var tenant=xeroProps_().getProperty('XERO_TENANT_ID'),token=xeroAccess_();
  if(!tenant)throw Error('No Xero organisation connected.');
  var company=String(po.company||'Flagship Solar');if(company!=='Flagship Solar'&&company!=='Hi Service')throw Error('Invalid PO company.');
  var reference=(company==='Hi Service'?'HI SERVICE | ':'FLAGSHIP | ')+String(po.reference||po.job||'');
  var doc={Contact:{ContactID:contactID},Date:String(po.date||new Date().toISOString().slice(0,10)),Reference:reference.slice(0,255),Status:'DRAFT',LineAmountTypes:'Exclusive',LineItems:lines};
  if(po.deliveryDate)doc.DeliveryDate=String(po.deliveryDate);
  var j=xeroRaw_(XERO_API_+'/PurchaseOrders',token,'post',{PurchaseOrders:[doc]},tenant,key);
  var p=(j.PurchaseOrders&&j.PurchaseOrders[0])||{};
  if(!p.PurchaseOrderID)throw Error('Xero returned no PurchaseOrderID. Check Xero before retrying.');
  poSheet_().appendRow([key,p.PurchaseOrderID,p.PurchaseOrderNumber||'',String(po.supplier||''),String(po.job||''),u.username,new Date(),p.Status||'DRAFT',company]);
  log_(u.username,'poCreate',String(p.PurchaseOrderNumber||''),String(po.supplier||''),String(p.PurchaseOrderID));
  return {ok:true,purchaseOrderID:p.PurchaseOrderID,purchaseOrderNumber:p.PurchaseOrderNumber||'',status:p.Status||'DRAFT'};
}
function poRecent_(body){
 auth_(body,['Admin']);
 var sh=poSheet_();
 if(!sh||sh.getLastRow()<2)return {ok:true,purchaseOrders:[]};
 var n=sh.getLastRow()-1,start=Math.max(2,sh.getLastRow()-19);
 var rows=sh.getRange(start,1,Math.min(n,20),9).getValues().filter(function(r){return String(r[8]||'Flagship Solar')===String(body.company||'Flagship Solar');});
 return {ok:true,purchaseOrders:rows.reverse().filter(function(r){return r[1];}).map(function(r){return {purchaseOrderID:String(r[1]),purchaseOrderNumber:String(r[2]||''),supplier:String(r[3]||''),job:String(r[4]||''),status:String(r[7]||'')};})};
}
function poPdf_(body){
 auth_(body,['Admin']);var id=String(body.purchaseOrderID||'');
 if(!/^[0-9a-f-]{36}$/i.test(id))throw Error('Invalid PO identifier.');
 var sh=poSheet_(),record=null,n=sh.getLastRow();
 if(n>1){var rows=sh.getRange(2,2,n-1,7).getValues();record=rows.find(function(r){return String(r[0])===id;});}
 if(!record)throw Error('PO not found in Flagship register.');
 var tenant=xeroProps_().getProperty('XERO_TENANT_ID');
 if(!tenant)throw Error('No Xero organisation connected.');
 var token=xeroAccess_(),path=XERO_API_+'/PurchaseOrders/'+encodeURIComponent(id);
 // Check the existing order in the connected organisation; never recreate or approve it.
 var details=xeroRaw_(path,token,'get',null,tenant);
 var order=(details.PurchaseOrders||[])[0];
 if(!order||order.PurchaseOrderID!==id)throw Error('The existing PO was not found in the connected Xero organisation.');
 function request_(url){
  function fetch_(bearer){return UrlFetchApp.fetch(url,{method:'get',headers:{Authorization:'Bearer '+bearer,'xero-tenant-id':tenant,Accept:'application/pdf'},muteHttpExceptions:true});}
  var response=fetch_(token);if(response.getResponseCode()===401){token=xeroRefreshAccess_();response=fetch_(token);}return response;
 }
 var r=request_(path+'/pdf');
 // Some Xero responses use PDF content negotiation on the order URL.
 if(r.getResponseCode()===404)r=request_(path);
 if(r.getResponseCode()!==200)throw Error('Xero could not supply the original PDF for '+String(order.PurchaseOrderNumber||record[1]||'this PO')+' (status '+String(order.Status||'unknown')+', HTTP '+r.getResponseCode()+'). The existing PO has not been changed.');
 var bytes=r.getBlob().getBytes();
 if(bytes.length>7000000)throw Error('PDF is too large to share in-app.');
 if(bytes[0]!==37||bytes[1]!==80||bytes[2]!==68||bytes[3]!==70)throw Error('Xero returned order data instead of its PDF. Open the existing PO in Xero and use Print / PDF. The PO has not been changed.');
 return {ok:true,filename:String(order.PurchaseOrderNumber||'Xero-PO')+'.pdf',base64:Utilities.base64Encode(bytes),contentType:'application/pdf'};
}

function xeroCreateQuote_(body){
  var u=auth_(body,['Admin','Technician']); var q=body.quote||{}; if(!q.contactID) throw new Error('A Xero customer is required.');
  var items=Array.isArray(q.items)?q.items:[]; if(!items.length) throw new Error('At least one quote line is required.');
  items.forEach(function(it){validateQuoteAmounts_(it.quantity,it.unitAmount);});
  var c=xeroCfg_(), token=xeroAccess_(), tenant=xeroProps_().getProperty('XERO_TENANT_ID'); if(!tenant) throw new Error('No Xero organisation connection found.');
  var catalog=null;
  if(items.some(function(it){return !!it.xeroItemCode&&!it.inventoryFromCsv;})){
    catalog={};var fetched=xeroItems_().items;fetched.forEach(function(x){catalog[String(x.code).toLowerCase()]=x;});
  }
  var lines=items.map(function(it){
    var l={Description:String(it.description||'').trim(),Quantity:Number(it.quantity),UnitAmount:Number(it.unitAmount)};
    if(it.xeroItemCode&&!it.inventoryFromCsv){
      var inv=catalog[String(it.xeroItemCode).toLowerCase()];
      if(!inv||!inv.active)throw Error('Xero Inventory Item not found/active: '+it.xeroItemCode);
      l.ItemCode=String(inv.code);
      l.Description=String(inv.salesDescription||inv.description||l.Description);
      if(inv.salesAccountCode)l.AccountCode=String(inv.salesAccountCode);
      if(inv.salesTaxType)l.TaxType=String(inv.salesTaxType);
    }
    if(it.inventoryFromCsv){
      if(!it.xeroItemCode||!/^[\w .-]{1,30}$/.test(String(it.xeroItemCode)))throw Error('Invalid CSV inventory item code.');
      l.ItemCode=String(it.xeroItemCode);
      // CSV SalesAccount may be an account *label*, not the numerical Xero API code.
      // Never send free-text account names as AccountCode.
      if(it.accountCode && /^[0-9]{2,10}$/.test(String(it.accountCode).trim()))l.AccountCode=String(it.accountCode).trim();
      // Xero CSV labels ("Standard Rate Sales") are not API TaxType codes.
      // Use configured Xero tax code; never guess the API tax identifier.
    }
    if(!l.AccountCode&&c.salesAccount)l.AccountCode=c.salesAccount;
    if(!l.TaxType&&c.taxType)l.TaxType=c.taxType;
    return l;
  });
  var quote={Contact:{ContactID:q.contactID},Date:String(q.date||new Date().toISOString().slice(0,10)),ExpiryDate:String(q.expiryDate||''),Reference:String(q.reference||''),Title:String(q.title||'Flagship Quote').slice(0,100),Summary:String(q.summary||'').slice(0,3000),LineItems:lines,LineAmountTypes:'EXCLUSIVE',Status:'DRAFT'};
  if(!quote.ExpiryDate) delete quote.ExpiryDate;
  var j=xeroRaw_(XERO_API_+'/Quotes',token,'post',{Quotes:[quote]},tenant); var x=(j.Quotes&&j.Quotes[0])||{};
  if(!x.QuoteID)throw new Error('Xero did not confirm a QuoteID. Check Xero before retrying.');
  log_(u.username,'xeroCreateQuote',String(x.QuoteNumber||''),q.clientName||'',String(x.QuoteID||''));
  return {ok:true,quoteID:x.QuoteID||'',quoteNumber:x.QuoteNumber||'',status:x.Status||''};
}
/* Convert an explicitly accepted Xero quote to ONE draft invoice.
   Uses the line items returned by Xero so account codes, sales descriptions,
   tax rates and quote-specific selling prices survive unchanged. */
function xeroQuoteAcceptInvoice_(body){
 var user=auth_(body,'Admin'),id=String(body.quoteID||'').trim();
 if(!/^[0-9a-fA-F-]{36}$/.test(id))throw Error('Valid Xero QuoteID required');
 var lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  var props=xeroProps_(),key='FS_QUOTE_INVOICE_'+id,previous=props.getProperty(key);
  if(previous){var saved=JSON.parse(previous);return {ok:true,invoiceID:saved.invoiceID,invoiceNumber:saved.invoiceNumber,existing:true};}
  var access=xeroAccess_(),tenant=props.getProperty('XERO_TENANT_ID');if(!tenant)throw Error('Xero organisation not connected.');
  var response=xeroRaw_(XERO_API_+'/Quotes/'+encodeURIComponent(id),access,'get',null,tenant);
  var quote=(response.Quotes||[])[0];if(!quote||!quote.QuoteID)throw Error('Quote not found in Xero');
  if(!quote.Contact||!quote.Contact.ContactID)throw Error('Quote has no Xero Contact.');
  if(!quote.LineItems||!quote.LineItems.length)throw Error('Quote has no invoiceable items.');
  var originalLines=quote.LineItems.slice(),originalCurrency=quote.CurrencyCode,originalLineAmountTypes=quote.LineAmountTypes;
  // Xero may require a draft to be marked SENT before ACCEPTED.
  if(quote.Status==='DRAFT'){
   var sent=xeroRaw_(XERO_API_+'/Quotes/'+encodeURIComponent(id),access,'post',{Quotes:[{QuoteID:id,Status:'SENT'}]},tenant);
   quote=(sent.Quotes&&sent.Quotes[0])||quote;
  }
  if(quote.Status!=='ACCEPTED'){
   var accepted=xeroRaw_(XERO_API_+'/Quotes/'+encodeURIComponent(id),access,'post',{Quotes:[{QuoteID:id,Status:'ACCEPTED'}]},tenant);
   quote=(accepted.Quotes&&accepted.Quotes[0])||quote;
  }
  if(quote.Status!=='ACCEPTED')throw Error('Xero has not confirmed accepted quote status.');
  // Prevent invoice duplication even if the response to the previous attempt was lost.
  var reference='FS-QUOTE-'+id;
  var where=encodeURIComponent('Reference=="'+reference+'"');
  var existing=xeroRaw_(XERO_API_+'/Invoices?where='+where,access,'get',null,tenant).Invoices||[];
  var found=existing.filter(function(x){return x.Type==='ACCREC'&&x.Status!=='DELETED';})[0];
  if(found){props.setProperty(key,JSON.stringify({invoiceID:found.InvoiceID,invoiceNumber:found.InvoiceNumber||''}));return {ok:true,invoiceID:found.InvoiceID,invoiceNumber:found.InvoiceNumber||'',existing:true};}
  var lines=originalLines.map(function(line){
    var l={Description:String(line.Description||''),Quantity:Number(line.Quantity),UnitAmount:Number(line.UnitAmount)};
    if(line.ItemCode)l.ItemCode=line.ItemCode;
    if(line.AccountCode)l.AccountCode=line.AccountCode;
    if(line.TaxType)l.TaxType=line.TaxType;
    if(line.DiscountRate!=null)l.DiscountRate=Number(line.DiscountRate);
    return l;
  });
  var invoice={Type:'ACCREC',Contact:{ContactID:quote.Contact.ContactID},Date:Utilities.formatDate(new Date(),'Africa/Johannesburg','yyyy-MM-dd'),Reference:reference,Status:'DRAFT',LineAmountTypes:originalLineAmountTypes||'EXCLUSIVE',LineItems:lines};
  if(originalCurrency)invoice.CurrencyCode=originalCurrency;
  var created=xeroRaw_(XERO_API_+'/Invoices',access,'post',{Invoices:[invoice]},tenant),v=(created.Invoices||[])[0]||{};
  if(!v.InvoiceID)throw Error('Xero invoice not confirmed. Check Xero before retrying.');
  props.setProperty(key,JSON.stringify({invoiceID:v.InvoiceID,invoiceNumber:v.InvoiceNumber||''}));
  log_(user.username,'xeroQuoteAcceptInvoice',String(quote.QuoteNumber||''),id,String(v.InvoiceID));
  return {ok:true,quoteStatus:'ACCEPTED',invoiceID:v.InvoiceID,invoiceNumber:v.InvoiceNumber||'',status:v.Status||'DRAFT'};
 }finally{lock.releaseLock();}
}
function validateQuoteAmounts_(quantity,amount){
  if(quantity==null||String(quantity).trim()===''||!isFinite(Number(quantity))||Number(quantity)<=0)throw new Error('Quote quantities must be positive numbers.');
  if(amount==null||String(amount).trim()===''||!isFinite(Number(amount)))throw new Error('Quote prices must be explicit numbers.');
}



/* ================= XERO ITEMS ================= */
function xeroItems_(){
  var token=xeroAccess_(), tenant=xeroProps_().getProperty('XERO_TENANT_ID');
  if(!tenant) throw new Error('No Xero organisation connection found.');
  var all=[];
  for(var page=1; page<=20; page++){
    var j=xeroRaw_(XERO_API_+'/Items?page='+page+'&pageSize=1000',token,'get',null,tenant);
    var a=j.Items||[]; all=all.concat(a);
    if(a.length<1000) break;
  }
  return {ok:true,items:all.map(function(x){
    return {purchaseActive:x.IsPurchased!==false,purchaseDescription:x.PurchaseDetails&&x.PurchaseDetails.Description||x.Description||'',purchaseUnitPrice:x.PurchaseDetails&&x.PurchaseDetails.UnitPrice!=null?x.PurchaseDetails.UnitPrice:null,purchaseAccountCode:x.PurchaseDetails&&(x.PurchaseDetails.AccountCode||x.PurchaseDetails.COGSAccountCode)||'',itemID:x.ItemID||'',code:x.Code||'',name:x.Name||'',description:x.Description||'',salesDescription:x.SalesDetails&&x.SalesDetails.Description||'',salesUnitPrice:x.SalesDetails&&x.SalesDetails.UnitPrice||0,salesAccountCode:x.SalesDetails&&x.SalesDetails.AccountCode||'',salesTaxType:x.SalesDetails&&x.SalesDetails.TaxType||'',active:x.IsSold!==false};
  })};
}


/* ================= JOB CARDS ================= */
// These verified copies are the only writable destinations. Never fall back to
// the oversized legacy workbook: that could silently fork operational records.
var OPERATIONAL_BOOK_IDS_={JobCards:'1eC6rqi4OLoF0u4bEqVNscFVDPcmBep3jsb9shb2JtmQ',Proposals:'1Aj-HUZeWoUN6zGy1j64tDafEzjl8dMi6F96_gl9hGN8'};
function operationalSheet_(name){
  // Isolated staging builds must not access live operational workbooks.
  if(typeof rcStagingBoundary_==='function'){rcStagingBoundary_('jobCards');return sheet_(name);}
  var sh=SpreadsheetApp.openById(OPERATIONAL_BOOK_IDS_[name]).getSheetByName(name),head=SHEETS[name];
  if(!sh||!head||sh.getLastRow()<1)throw new Error('Configured '+name+' workbook is missing its verified data tab.');
  var actual=sh.getRange(1,1,1,head.length).getValues()[0];
  if(head.some(function(h,i){return String(actual[i])!==h;}))throw new Error('Configured '+name+' workbook has an unexpected header.');
  return sh;
}
function jobCardsSheet_(){ return operationalSheet_('JobCards'); }
function jobCardAssigned_(technicians,name){
  var who=String(name||'').trim().toLowerCase();
  return !!who&&String(technicians||'').toLowerCase().split(/[,;\n]+/).some(function(n){return n.trim()===who;});
}
function jobCardsList_(body){
  var u=auth_(body,['Admin','Technician','Worker']);
  var sh=jobCardsSheet_(),n=sh.getLastRow(); if(n<2)return {ok:true,jobCards:[]};
  var selected=String(body.id||''),vals,out=[];
  if(selected){var match=sh.getRange(2,1,n-1,1).createTextFinder(selected).matchEntireCell(true).useRegularExpression(false).findNext();vals=match?sh.getRange(match.getRow(),1,1,12).getValues():[];}
  else vals=sh.getRange(2,1,n-1,12).getValues();
  vals.forEach(function(r){
    if(!r[0])return;
    if(u.role==='Worker' && !jobCardAssigned_(r[5],u.name))return;
    var d=crJobDecode_(r[11],false);
    if(String(body.company||'')==='Hi Service' && d.company!=='Hi Service')return;
    if(String(body.company||'')!=='Hi Service' && d.company==='Hi Service')return;
    if(selected&&d.centralPhotoPayload)d=crJobDecode_(r[11],true);
    out.push({id:String(r[0]),number:String(r[1]),customer:String(r[2]),site:String(r[3]),date:dateStr_(r[4]),technicians:String(r[5]),types:String(r[6]),status:String(r[7]),createdBy:String(r[8]),created:r[9],updated:r[10],data:d});
  });
  return {ok:true,jobCards:out};
}
function jobCardSave_(body){
  var lock=LockService.getScriptLock();lock.waitLock(30000);
  try{return jobCardSaveLocked_(body);}finally{lock.releaseLock();}
}
function jobCardSaveLocked_(body){
  var u=auth_(body,['Admin','Technician','Worker']),j=body.jobCard||{};
  var id=String(j.id||'').trim(); if(!id)throw new Error('Job Card ID is required.');
  // Hi Service gas cards are company-scoped and must be backed by a mirrored TimeTree booking.
  if(String(body.company||'')==='Hi Service'){
    if(j.company!=='Hi Service'||!/^hi:tt:[0-9]+:[A-Za-z0-9_-]+$/.test(id)||j.sourceBookingId!==id.slice(3))
      throw new Error('Invalid Hi Service Job Card company or booking identity.');
    var sourceSheet=typeof ttEventSheet_==='function'?ttEventSheet_():SpreadsheetApp.getActiveSpreadsheet().getSheetByName('TimeTreeEvents');
    if(!sourceSheet||sourceSheet.getLastRow()<2)throw new Error('TimeTree booking import unavailable.');
    var sourceRows=sourceSheet.getRange(2,1,sourceSheet.getLastRow()-1,5).getValues(),source=null;
    sourceRows.some(function(r){if(String(r[0])!==j.sourceBookingId)return false;source=JSON.parse(String(r[3]||'{}'));return true;});
    if(!source||source.status==='ARCHIVED'||!Array.isArray(source.targets)||source.targets.indexOf('Hi Service')<0)
      throw new Error('Booking is not authorized for Hi Service.');
    var eligible=ttTagVisible_(source,'Hi Service',u);
    if(!eligible)throw new Error('User is not assigned to this Hi Service gas booking.');
    if(!/(gas|regulator|lpg)/i.test([source.customer,source.notes].join(' ')) &&
       ttEventTags_(source).indexOf('jacobus')>=0)
      throw new Error('Jacobus cross-company booking requires an explicit gas job.');
  } else if(/^hi:tt:/.test(id) || j.company==='Hi Service'){
    throw new Error('Hi Service Job Card cannot be saved from Flagship Solar.');
  }
  var no=String(j.number||'').trim(),customer=String(j.customer||'').trim(),site=String(j.site||'').trim(),date=String(j.date||'').trim();
  if(!customer||!site||!date)throw new Error('Customer, site and date are required.');
  if(!Array.isArray(j.types)||!j.types.length)throw new Error('At least one Job Card type is required.');
  if(!j.sections||typeof j.sections!=='object'||Array.isArray(j.sections))throw new Error('Job Card sections are required.');
  var status=String(j.status||'DRAFT').toUpperCase();
  if(['DRAFT','SUBMITTED'].indexOf(status)===-1)throw new Error('Invalid Job Card status.');
  j.status=status;
  if(u.role==='Worker' && !jobCardAssigned_(j.technicians,u.name))throw new Error('Worker may only submit a job card assigned to themselves.');
  var sh=jobCardsSheet_(),n=sh.getLastRow(),row=0,old=null;
  if(n>=2){var vals=sh.getRange(2,1,n-1,12).getValues();for(var i=0;i<vals.length;i++)if(String(vals[i][0])===id){row=i+2;old=vals[i];break;}}
  if(old&&u.role==='Worker'&&!jobCardAssigned_(old[5],u.name))throw new Error('Worker may not overwrite another worker\'s job card.');
  if(old&&body.fullPhotoSnapshot!==true){var prior=crJobDecode_(old[11],false);if(prior.centralPhotoPayload)throw Error('Update the app and open the full Job Card before editing its central photos.');}
  var now=new Date(),created=old?old[9]:now;
  var json=crJobEncode_(j);
  var data=[id,no,customer,site,date,String(j.technicians||''),Array.isArray(j.types)?j.types.join(','):String(j.types||''),String(j.status||'DRAFT'),u.username,created,now,json];
  if(row)sh.getRange(row,1,1,12).setValues([data]);else sh.appendRow(data);
  log_(u.username,'jobCardSave',no,old?String(old[7]||''):'',String(j.status||'DRAFT'));
  return {ok:true,id:id,number:no,status:String(j.status||'DRAFT'),fullPayload:true};
}
function jobCardDelete_(body){
  var lock=LockService.getScriptLock();lock.waitLock(30000);
  try{return jobCardDeleteLocked_(body);}finally{lock.releaseLock();}
}
function jobCardDeleteLocked_(body){
  var u=auth_(body,['Admin','Technician']),id=String(body.id||'').trim();if(!id)throw new Error('Job Card ID is required.');
  var sh=jobCardsSheet_(),n=sh.getLastRow();if(n<2)return {ok:true};var vals=sh.getRange(2,1,n-1,12).getValues();for(var i=0;i<vals.length;i++)if(String(vals[i][0])===id){var d=crJobDecode_(vals[i][11],false),requestHi=String(body.company||'')==='Hi Service',cardHi=d.company==='Hi Service'||/^hi:tt:/.test(id);if(requestHi!==cardHi)throw Error('Job Card belongs to another company.');sh.deleteRow(i+2);log_(u.username,'jobCardDelete',String(vals[i][1]||id),'','');return {ok:true};}return {ok:true};
}

/* ================= CALENDAR / SCHEDULING ================= */
function flagshipCalendarRows_(){
  var rows=new Map();
  [SpreadsheetApp.getActiveSpreadsheet(),flagshipCalendarSpreadsheet_()].forEach(function(book){
    var sh=book.getSheetByName('Calendar');
    if(!sh||sh.getLastRow()<2)return;
    sh.getRange(2,1,sh.getLastRow()-1,12).getValues().forEach(function(row){
      if(row[0])rows.set(String(row[0]),row);
    });
  });
  return Array.from(rows.values());
}
function calendarList_(body){var u=auth_(body,['Admin','Technician','Worker']),rows=flagshipCalendarRows_();var mirror=typeof timeTreeList_==='function'?timeTreeList_(u,'Flagship Solar',body):{events:[],lastImportAt:null};var out=[];rows.forEach(function(r){if(!r[0])return;if(u.role==='Worker'&&!jobCardAssigned_(r[6],u.name))return;out.push({id:String(r[0]),customer:String(r[1]),site:String(r[2]),date:dateStr_(r[3]),startTime:String(r[4]||''),endTime:String(r[5]||''),technician:String(r[6]||''),company:String(r[7]||''),jobType:String(r[8]||''),notes:String(r[9]||''),status:String(r[10]||'SCHEDULED'),updatedAt:r[11] instanceof Date?r[11].getTime():Number(r[11])||0});});return {ok:true,events:jobCompletionOverlay_(out.concat(mirror.events),'Flagship Solar'),lastImportAt:mirror.lastImportAt};}
/* Completion tracking is separate from TimeTree and the Quote Job List.
 * Every change is append-only, authenticated, and scoped to one event and date. */
var JOB_COMPLETION_SPREADSHEET_ID_='1Kz4shFHxg5XzCGqsj68TEFEszbVooemi5AEhfklvVPs';
function jobCompletionSheet_(){
 var sh=SpreadsheetApp.openById(JOB_COMPLETION_SPREADSHEET_ID_).getSheetByName('Job Completion Log');
 if(!sh)throw Error('Job Completion Log is missing');
 return sh;
}
function jobCompletionRecords_(company){
 var sh=jobCompletionSheet_(),n=sh.getLastRow(),byId={};
 if(n<=1)return byId;
 sh.getRange(2,1,n-1,10).getValues().forEach(function(r){
  if(String(r[1])!==company)return;
  var id=String(r[0]),date=String(r[9]);
  if(!id||!date)return;
  if(!byId[id])byId[id]={};
  byId[id][date]={completed:String(r[5])==='COMPLETED',completedBy:String(r[3]||''),completedAt:r[4] instanceof Date?r[4].getTime():null};
 });
 return byId;
}
function jobCompletionOverlay_(events,company){
 try{
  var saved=jobCompletionRecords_(company);
  events.forEach(function(e){
   e.completionByDate=saved[String(e.id)]||{};
   if(e.date&&e.completionByDate[e.date])e.completion=e.completionByDate[e.date];
  });
 }catch(err){Logger.log('Completion data unavailable: '+err);}
 return events;
}
function calendarCompletionSet_(body){
 var u=auth_(body,['Admin','Technician','Worker']);
 var company=String(body.company||'')==='Hi Service'?'Hi Service':'Flagship Solar';
 var id=String(body.eventId||'').trim(),date=String(body.occurrenceDate||'').trim();
 if(!id||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date))throw Error('Valid appointment ID and occurrence date are required');
 if(typeof body.completed!=='boolean')throw Error('Completion status must be true or false');
 var visible=[],jobNo='';
 if(id.indexOf('tt:')===0){
  visible=timeTreeList_(u,company).events;
 }else if(company==='Flagship Solar'){
  flagshipCalendarRows_().forEach(function(r){
   if(String(r[0])!==id)return;
   if(u.role==='Worker'&&!jobCardAssigned_(r[6],u.name))return;
   visible.push({id:id,date:date,technician:r[6]});
  });
 }
 if(!visible.some(function(e){return String(e.id)===id;}))throw Error('This appointment is not accessible to your account');
 var lock=LockService.getScriptLock();lock.waitLock(30000);
 try{
  jobCompletionSheet_().appendRow([id,company,jobNo,String(u.name||u.username),new Date(),body.completed?'COMPLETED':'REOPENED','',u.username,new Date(),date]);
 }finally{lock.releaseLock();}
 return {ok:true,eventId:id,occurrenceDate:date,completed:body.completed,completedBy:String(u.name||u.username)};
}

function calendarSave_(body){
  var u=auth_(body,['Admin','Technician']),e=body.event||{},id=String(e.id||'').trim(),customer=String(e.customer||'').trim(),date=String(e.date||'').trim();
  if(id.indexOf('tt:')===0)throw Error('Edit this booking in TimeTree');
  if(!id||!customer||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Calendar ID, customer and valid date are required.');
  var lock=LockService.getScriptLock();lock.waitLock(15000);
  try{
    var sh=flagshipCalendarSpreadsheet_().getSheetByName('Calendar');
    if(!sh)throw Error('Configured Flagship workbook is missing its Calendar tab.');
    var row=workCalendarBookingRow_(sh,id),now=new Date();
    var data=[id,customer,String(e.site||''),date,String(e.startTime||''),String(e.endTime||''),String(e.technician||''),String(e.company||''),String(e.jobType||''),String(e.notes||''),String(e.status||'SCHEDULED'),now];
    if(row)sh.getRange(row,1,1,12).setValues([data]);else sh.appendRow(data);
    log_(u.username,'calendarSave',id,customer,date);
    return {id:id,updatedAt:now.getTime()};
  }finally{lock.releaseLock();}
}

/* ================= VALUE PROPOSAL SERVER WORKFLOW ================= */
function proposalSheet_(){ return operationalSheet_('Proposals'); }
function proposalRow_(token){
  var sh=proposalSheet_(), n=sh.getLastRow(); if(n<2) return null;
  var vals=sh.getRange(2,1,n-1,11).getValues();
  for(var i=0;i<vals.length;i++) if(String(vals[i][0])===String(token)) return {row:i+2,values:vals[i]};
  return null;
}
function proposalPublish_(body){
  var u=auth_(body,['Admin','Technician']), d=body.proposal||{};
  if(!String(d.client||'').trim()) throw new Error('Customer name is required.');
  if(!Array.isArray(d.items)||!d.items.length) throw new Error('The proposal has no priced lines.');
  d.items.forEach(function(it){validateQuoteAmounts_(it.qty,it.sell);});
  var token=Utilities.getUuid().replace(/-/g,'');
  var now=new Date();
  var sh=proposalSheet_();
  var json=JSON.stringify(d);
  sh.appendRow([token,String(d.no||''),String(d.client||''),String(d.customerEmail||''),'SENT',now,now,'','','',json]);
  log_(u.username,'proposalPublish',String(d.no||''),String(d.client||''),token);
  return {ok:true,token:token,url:ScriptApp.getService().getUrl()+'?action=proposalView&token='+encodeURIComponent(token),status:'SENT'};
}

function proposalAccept_(token,name){
  var rec=proposalRow_(token); if(!rec) return {ok:false,error:'Proposal not found.'};
  var v=rec.values, status=String(v[4]||'');
  if(status==='XERO DRAFT CREATED') return {ok:true,status:status,quoteID:String(v[8]||''),quoteNumber:String(v[9]||'')};
  if(status==='ACCEPTED') return {ok:true,status:'ACCEPTED',customer:String(v[2]||''),acceptedBy:String(name||v[2]||'')};
  if(status!=='SENT') return {ok:false,error:'This proposal is no longer available for acceptance.'};
  var d={}; try{d=JSON.parse(String(v[10]||'{}'));}catch(e){return {ok:false,error:'Proposal data is invalid.'};}
  var sh=proposalSheet_(), now=new Date();
  sh.getRange(rec.row,5,1,7).setValues([['ACCEPTED',v[5],now,new Date(),'','',v[10]]]);
  log_('public','proposalAccept',String(d.no||''),String(d.client||''),'ACCEPTED');
  return {ok:true,status:'ACCEPTED',customer:String(d.client||''),acceptedBy:String(name||d.client||'')};
}

/* Create the Xero contact if needed, then create the quote for an ACCEPTED proposal. */
function proposalSendToXero_(body){
  var lock=LockService.getScriptLock();lock.waitLock(30000);
  try{return proposalSendToXeroLocked_(body);}finally{lock.releaseLock();}
}
function proposalSendToXeroLocked_(body){
  var u=auth_(body,['Admin','Technician']);
  var token=String(body.token||'').trim();
  if(!token) throw new Error('Proposal token is required.');
  var rec=proposalRow_(token); if(!rec) throw new Error('Proposal not found.');
  var v=rec.values, status=String(v[4]||'');
  if(status==='XERO DRAFT CREATED') return {ok:true,status:status,quoteID:String(v[8]||''),quoteNumber:String(v[9]||'')};
  if(status!=='ACCEPTED') return {ok:false,status:status||'UNKNOWN',error:'The client must accept the proposal before it can be sent to Xero.'};

  var d={}; try{d=JSON.parse(String(v[10]||'{}'));}catch(e){throw new Error('Proposal data is invalid.');}
  if(!Array.isArray(d.items)||!d.items.length)throw new Error('The proposal has no priced lines.');
  d.items.forEach(function(it){validateQuoteAmounts_(it.qty,it.sell);});
  var tokenA=xeroAccess_(), tenant=xeroProps_().getProperty('XERO_TENANT_ID');
  if(!tenant) throw new Error('No Xero organisation connection found. Connect Xero first.');

  var contacts=xeroRaw_(XERO_API_+'/Contacts?page=1&pageSize=1000',tokenA,'get',null,tenant).Contacts||[];
  var name=String(d.client||'').trim(), email=String(d.customerEmail||'').trim();
  var nn=name.toLowerCase(), ne=email.toLowerCase(), contact=null;
  for(var i=0;i<contacts.length;i++){
    var c0=contacts[i]||{};
    if(c0.ContactStatus&&c0.ContactStatus!=='ACTIVE') continue;
    if((ne&&String(c0.EmailAddress||'').trim().toLowerCase()===ne)||String(c0.Name||'').trim().toLowerCase()===nn){contact=c0;break;}
  }
  if(!contact){
    var nc={Name:name};
    if(email) nc.EmailAddress=email;
    if(String(d.address||'').trim()) nc.Addresses=[{AddressType:'STREET',AddressLine1:String(d.address).trim(),Country:'South Africa'}];
    var cj=xeroRaw_(XERO_API_+'/Contacts',tokenA,'post',{Contacts:[nc]},tenant);
    contact=(cj.Contacts&&cj.Contacts[0])||{};
    if(!contact.ContactID) throw new Error('Xero did not return a ContactID when creating the customer.');
  }

  var c=xeroCfg_();
  var lines=(d.items||[]).map(function(it){
    var l={Description:String(it.desc||it.description||'').trim(),Quantity:Number(it.qty),UnitAmount:Number(it.sell)};
    if(it.xeroItemCode) l.ItemCode=String(it.xeroItemCode);
    if(c.salesAccount) l.AccountCode=c.salesAccount;
    if(c.taxType) l.TaxType=c.taxType;
    return l;
  });
  var quote={Contact:{ContactID:contact.ContactID},Date:String(d.date||new Date().toISOString().slice(0,10)),Reference:String(d.no||''),Title:String(d.title||'Flagship Quote').slice(0,100),Summary:'Created from accepted Flagship Value Proposal '+String(d.no||''),LineItems:lines,LineAmountTypes:'EXCLUSIVE',Status:'DRAFT'};
  var j=xeroRaw_(XERO_API_+'/Quotes',tokenA,'post',{Quotes:[quote]},tenant), x=(j.Quotes&&j.Quotes[0])||{};
  if(!x.QuoteID) throw new Error('Xero did not return a QuoteID.');
  sh=proposalSheet_(); now=new Date();
  sh.getRange(rec.row,5,1,7).setValues([['XERO DRAFT CREATED',v[5],v[6],now,x.QuoteID||'',x.QuoteNumber||'',v[10]]]);
  log_(u.username,'proposalSendToXero',String(d.no||''),name,String(x.QuoteID||''));
  return {ok:true,status:'XERO DRAFT CREATED',quoteID:x.QuoteID||'',quoteNumber:x.QuoteNumber||'',customer:name};
}

function proposalPublicHtml_(token){
  var rec=proposalRow_(token); if(!rec) return HtmlService.createHtmlOutput('<h2>Proposal not found</h2><p>This link is invalid or has expired.</p>');
  var v=rec.values, d={}; try{d=JSON.parse(String(v[10]||'{}'));}catch(e){}
  var status=String(v[4]||'SENT');
  var lines=(d.items||[]).map(function(it){return '<tr><td>'+escXeroHtml_(it.desc||it.description||'')+'</td><td style="text-align:right">'+escXeroHtml_(String(it.qty||1))+'</td><td style="text-align:right">R '+Number(it.sell||0).toLocaleString('en-ZA',{minimumFractionDigits:2,maximumFractionDigits:2})+'</td></tr>';}).join('');
  var sub=(d.items||[]).reduce(function(a,it){return a+(Number(it.qty)||0)*(Number(it.sell)||0);},0), vat=sub*.15, total=sub+vat;
  var disabled=status!=='SENT';
  var msg=status==='XERO DRAFT CREATED'?'This proposal has already been accepted. Your acceptance has been recorded.':(status==='ACCEPTED'?'This proposal has already been accepted.':'');
  var html='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Flagship Solar Proposal</title><style>body{font-family:Arial,sans-serif;background:#f5f6f8;color:#172033;margin:0;padding:18px}.card{max-width:760px;margin:auto;background:#fff;border-radius:16px;padding:24px;box-shadow:0 5px 30px rgba(0,0,0,.08)}h1{margin-top:0}table{width:100%;border-collapse:collapse}td{padding:10px 4px;border-bottom:1px solid #ddd}.total{font-size:20px;font-weight:700}.btn{width:100%;padding:15px;border:0;border-radius:10px;background:#172033;color:#fff;font-size:16px;font-weight:700}.muted{color:#667085}.ok{padding:14px;background:#e9f7ef;border-radius:10px;color:#17643a;margin-bottom:15px}.field{margin:12px 0}.field input{width:100%;box-sizing:border-box;padding:12px;border:1px solid #ccd2da;border-radius:8px;font-size:16px}</style></head><body><div class="card"><h1>'+escXeroHtml_(d.title||'Flagship Solar Value Proposal')+'</h1><p class="muted">Prepared for <b>'+escXeroHtml_(d.client||'')+'</b></p><p>'+escXeroHtml_(d.address||'')+'</p>'+(msg?'<div class="ok">'+msg+'</div>':'')+'<table><thead><tr><th style="text-align:left">Description</th><th>Qty</th><th style="text-align:right">Price</th></tr></thead><tbody>'+lines+'</tbody><tfoot><tr><td colspan="2">Subtotal</td><td style="text-align:right">R '+sub.toLocaleString('en-ZA',{minimumFractionDigits:2})+'</td></tr><tr><td colspan="2">VAT 15%</td><td style="text-align:right">R '+vat.toLocaleString('en-ZA',{minimumFractionDigits:2})+'</td></tr><tr class="total"><td colspan="2">Total incl VAT</td><td style="text-align:right">R '+total.toLocaleString('en-ZA',{minimumFractionDigits:2})+'</td></tr></tfoot></table>'+(!disabled?'<form method="post" target="_top" action="'+escXeroHtml_(ScriptApp.getService().getUrl())+'"><input type="hidden" name="action" value="proposalLegacyConfirm"><input type="hidden" name="token" value="'+escXeroHtml_(token)+'"><div class="field"><label>Your name</label><input name="name" value="'+escXeroHtml_(d.client||'')+'" required></div><label><input type="checkbox" name="confirmed" value="yes" required> I accept this proposal and its terms.</label><button class="btn" type="submit">Accept Proposal</button></form>':'')+'</div></body></html>';
  return HtmlService.createHtmlOutput(html).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/* ================= web app ================= */

function attendanceLegacyGet_(e) {
 
  var p = (e && e.parameter) || {};
  try {
    if (p.action === 'xeroCallback' || p.code) return xeroCallback_(p);
    if (p.action === 'ping') return out_({ ok: true, pong: true });
    if (p.action === 'proposalView') return proposalPublicHtml_(p.token||'');
    if (p.action === 'proposalAccept') return proposalPublicHtml_(p.token||''); // GET is read-only.

    var body = { user:p.user,pass:p.pass,action:p.action,company:p.company,id:p.id,from:p.from,to:p.to,bookingId:p.bookingId };
    var access=permissionGet_(p,body);if(access)return access;
    if(p.action==='calendarAddressSearch'||p.action==='hiCalendarAddressSearch')return out_(calendarAddressSearch_(body,p.q));

    if (p.action === 'me') {
      var u = auth_(body);
      return out_({ ok: true, user: { username: u.username, name: u.name, role: u.role } });
    }

    if (p.action === 'workers') {
      auth_(body);
      var sh = sheet_('Workers');
      var n = sh.getLastRow() - 1;
      var list = [];
      if (n > 0) sh.getRange(2, 1, n, 2).getValues().forEach(function (r) {
        if (r[0] && String(r[1]).toLowerCase() !== 'no') list.push(String(r[0]));
      });
      return out_({ ok: true, workers: list });
    }

    if (p.action === 'entries') {
      var me = auth_(body);
      var who = p.worker || me.name;
      if (me.role === 'Worker' && String(who).toLowerCase() !== String(me.name).toLowerCase()) {
        return out_({ ok: false, error: 'not allowed' });
      }
      var sh2 = sheet_('Timesheets');
      var n2 = sh2.getLastRow() - 1;
      var rows = [];
      if (n2 > 0) {
        sh2.getRange(2, 1, n2, 12).getValues().forEach(function (r) {
          if (String(r[3]).trim().toLowerCase() !== String(who).trim().toLowerCase()) return;
          var ds = dateStr_(r[0]);
          if (p.cycle && cycleKey_(cycleOf_(new Date(ds + 'T00:00:00'))) !== p.cycle) return;
          rows.push({ date: ds, job: String(r[4] || ''), ti: String(r[5]), to: String(r[6]),
                      lu: r[7], normal: r[8], ot: r[9], note: String(r[11] || '') });
        });
      }
      return out_({ ok: true, entries: rows });
    }

    if (p.action === 'attendanceHistory') return out_(tsHistory_(Object.assign({},body,p)));
    if (p.action === 'attendanceRecords') return out_(tsRecords_(Object.assign({},body,p)));
    if (p.action === 'timesheetPending') return out_({ok:true,entries:tsPendingList_(auth_(body,['Admin']))});
    if (p.action === 'timesheetAll') {
      var admin = auth_(body, ['Admin', 'Technician']);
      var cycle = String(p.cycle || '').trim();
      if (!cycle) return out_({ ok: false, error: 'cycle required' });

      var ts = sheet_('Timesheets');
      var tn = ts.getLastRow() - 1;
      var entries = {};

      if (tn > 0) {
        // One read for the whole master sheet — much faster than one request per worker.
        ts.getRange(2, 1, tn, 14).getValues().forEach(function (r) {
          if (!r[0] || !r[3]) return;

          var ds = dateStr_(r[0]);
          var d = new Date(ds + 'T00:00:00');
          if (cycleKey_(cycleOf_(d)) !== cycle) return;

          var worker = String(r[3]).trim();
          if (!entries[worker]) entries[worker] = {};

          var ti = String(r[5] == null ? '' : r[5]).replace(/^'/, '');
          var to = String(r[6] == null ? '' : r[6]).replace(/^'/, '');

          entries[worker][ds] = {
            on: !!(ti || to || r[4] || r[11]),
            ti: ti,
            to: to,
            lu: Number(r[7]) || 0,
            job: String(r[4] || ''),
            note: String(r[11] || ''),
            sent: true
          };
        });
      }

      return out_({ ok: true, cycle: cycle, entries: entries });
    }

    if (p.action === 'proposalSendToXero') return out_(proposalSendToXero_(body));
    if (p.action === 'flagshipClockStatus') return out_(flagshipClockStatus_(body));
    if (p.action === 'hiClockStatus') return out_(hiClockStatus_(body));
    if (p.action === 'hiXeroContacts') { auth_(body); return out_(xeroContacts_(p.q||'')); }
    if (p.action === 'hiXeroStatus') { auth_(body); var hiStatus=xeroStatus_(); hiStatus.company='Hi Service'; hiStatus.mode='shared'; return out_(hiStatus); }
    if (p.action === 'poRecent') return out_(poRecent_(body));
    if (p.action === 'xeroStatus') { auth_(body); return out_({ok:true,xero:xeroStatus_()}); }
    if (p.action === 'xeroItems') { auth_(body, ['Admin', 'Technician']); return out_(xeroItems_()); }
    if (p.action === 'xeroContacts') { auth_(body,['Admin','Technician']); return out_(xeroContacts_(p.q||'')); }
    if (p.action === 'xeroCreateContact') return out_(xeroCreateContact_(body));
    if (p.action === 'jobCards') { return out_(jobCardsList_(body)); }
    if (p.action === 'hiCalendar') { if(typeof hiCalendar_!=='function')throw Error('Deploy TimeTree.gs to enable the calendar');return out_(hiCalendar_(body)); }
    if (p.action === 'hiTimeTreePhotos') { if(typeof hiTimeTreePhotos_!=='function')throw Error('Deploy HiTimeTreePhotos.gs first');body.bookingId=p.bookingId;body.refresh=p.refresh==='true';return out_(hiTimeTreePhotos_(body)); }
    if (p.action === 'calendar') { return out_(calendarList_(body)); }


    if (p.action === 'prices') {
      auth_(body, ['Admin', 'Technician']);
      // Read the same Prices sheet that savePrice/updatePriceList write.
      var all = priceRows_();
      if (p.category) all = all.filter(function (x) { return x.category === p.category; });
      // Technicians see sell prices only — cost and markup stay with the Admin
      var me3 = findUser_(body.user);
      var hideCost = me3 && !permissionAllowed_(me3,'Flagship Solar','prices.cost');
      var list3 = all.map(function (x) {
        var o = { id: x.id, category: x.category, supplier: x.supplier, code: x.code,
                  description: x.description, descriptionEn: x.descriptionEn || x.description, unit: x.unit, install: x.install,
                  spec: x.spec, active: x.active, updated: x.updated,
                  sell: Math.round(sellPrice_(x, '') * 100) / 100 };
        if (!hideCost) { o.cost = x.cost; o.type = x.type; o.markup = x.markup; }
        return o;
      });
      return out_({ ok: true, prices: list3, categories: CATEGORIES,
                    types: PRICE_TYPES, defaultMarkup: DEFAULT_MARKUP });
    }

    if (p.action === 'users') {
      auth_(body, 'Admin');
      var us = sheet_('Users');
      var un = us.getLastRow() - 1;
      var list2 = [];
      if (un > 0) us.getRange(2, 1, un, 7).getValues().forEach(function (r) {
        if (!r[0]) return;
        list2.push({ username: String(r[0]), name: String(r[1]), role: String(r[2]),
                     status: String(r[3]), lastSeen: r[6] ? dateStr_(r[6]) : '' });
      });
      return out_({ ok: true, users: list2, roles: ROLES });
    }
 if(typeof hiServiceGet_==='function'){var hg=hiServiceGet_(p,body);if(hg)return hg;}
 var sg = stockGet_(p, body); if (sg) return sg;
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    return out_({ ok: false, error: String(err.message || err) });
  }
}

function attendanceLegacyPost_(e) {
  
  var body;
  
  try { body = JSON.parse(e.postData.contents); }
  catch (err) { return out_({ ok: false, error: 'bad json' }); }
  

  var lock = LockService.getScriptLock();
  try { lock.waitLock(25000); } catch (err) { return out_({ ok: false, error: 'busy, try again' }); }

  try {
    if(body.action==='timeTreeImport'){if(typeof timeTreeImport_!=='function')throw Error('Deploy TimeTree.gs to enable import');return out_(timeTreeImport_(body));}
    if(body.action==='saveUserPermissions')return permissionSave_(body);
    if (body.action === 'register') return out_(register_(body));

    if (body.action === 'login') {
      var u = auth_(body);
      try { sheet_('Users').getRange(u.row, 7).setValue(new Date()); } catch (e) {}
      log_(u.username, 'login', '', '', '');
      return out_({ ok: true, user: { username: u.username, name: u.name, role: u.role } });
    }

    if (body.action === 'addWorker') {
      var me = auth_(body, ['Admin', 'Technician']);
      var name = String(body.name || '').trim();
      if (!name) return out_({ ok: false, error: 'no name' });
      preflightWorkerTabs_([name], true);
      var w = sheet_('Workers');
      var n = w.getLastRow() - 1;
      var have = n > 0 ? w.getRange(2, 1, n, 1).getValues().map(function (r) {
        return String(r[0]).trim().toLowerCase();
      }) : [];
      if (have.indexOf(name.toLowerCase()) === -1) {
        w.appendRow([name, 'Yes', new Date()]);
        log_(me.username, 'addWorker', name, '', '');
      }
      return out_({ ok: true, name: name });
    }

    if (body.action === 'attendanceManage') return out_(tsManage_(body));
    if (body.action === 'timesheetDelete') {
      return out_({ok:false,error:'Use Attendance review → Cancel incorrect entry and provide a reason. Original records must be retained.'});
      /* Legacy deletion disabled. */
      var deletingUser=auth_(body,['Admin']);
      var workerToDelete=String(body.worker||'').trim(), dateToDelete=String(body.date||'').trim();
      var dateCheck=new Date(dateToDelete+'T00:00:00Z');
      if(!workerToDelete||!/^\\d{4}-\\d{2}-\\d{2}$/.test(dateToDelete)||
         isNaN(dateCheck.getTime())||dateCheck.toISOString().slice(0,10)!==dateToDelete)
        return out_({ok:false,error:'Valid worker and date required.'});
      var deleteRow=findEntry_(workerToDelete,dateToDelete);
      if(!deleteRow)return out_({ok:true,deleted:false,reason:'No matching Sheet row.'});
      var timeSheet=sheet_('Timesheets'),previous=timeSheet.getRange(deleteRow,1,1,14).getValues()[0];
      timeSheet.deleteRow(deleteRow);
      log_(deletingUser.username,'delete',workerToDelete+' '+dateToDelete,JSON.stringify(previous.map(String)),'');
      rebuildWorkerTabs([workerToDelete]);
      return out_({ok:true,deleted:true});
    }

    if (body.action === 'timesheetReview') return out_(tsReview_(auth_(body,['Admin']),body));
    if (body.action === 'timesheets') {
      return out_(tsStage_(auth_(body),body.rows||[]));

      var user = auth_(body);
      var rows = body.rows || [];
      if (!rows.length) return out_({ ok: false, error: 'no rows' });
      // Validate the whole batch before the first master-row write.
      preflightWorkerTabs_(rows.map(function(r) { return r && r.worker; }), true);

      var added = 0, updated = 0, skipped = 0, blocked = 0, closed = 0;
      var results = [];
      var changedWorkers = [];

      for (var i = 0; i < rows.length; i++) {
        var r = rows[i] || {};
        var workerName = String(r.worker || '').trim();

        // Workers may only file their own hours. Return a row-level result
        // so the phone never marks a rejected entry as successfully sent.
        if (user.role === 'Worker' &&
            workerName.toLowerCase() !== canonicalWorkerForUser_(user).toLowerCase()) {
          blocked++;
          results.push({index:i, date:String(r.date||''), worker:workerName, status:'blocked', reason:'Workers may only submit their own timesheet.'});
          continue;
        }
        // Only the open cycle can be written. Past cycles are closed to
        // everyone except an Admin, who can still fix a mistake.
        if (!isCurrentCycle_(r.date) && user.role !== 'Admin') {
          closed++;
          results.push({index:i, date:String(r.date||''), worker:workerName, status:'closed', reason:'This pay cycle is closed for non-admin users.'});
          continue;
        }

        var res = writeEntry_(user, r);
        if (res.added) {
          added++;
          changedWorkers.push(workerName);
          results.push({index:i, date:String(r.date||''), worker:workerName, status:'added'});
        } else if (res.updated) {
          updated++;
          changedWorkers.push(workerName);
          results.push({index:i, date:String(r.date||''), worker:workerName, status:'updated'});
        } else if (res.unchanged) {
          results.push({index:i, date:String(r.date||''), worker:workerName, status:'unchanged'});
        } else {
          skipped++;
          results.push({index:i, date:String(r.date||''), worker:workerName, status:'skipped', reason:res.reason||'Invalid Timesheet row.'});
        }
      }

      if (added || updated) rebuildWorkerTabs(changedWorkers);

      return out_({ ok: true, written: added, updated: updated,
                    skipped: skipped, blocked: blocked, closed: closed,
                    results: results });
    }

    if (body.action === 'xeroSetConfig') return out_(xeroSetConfig_(body));
    if (body.action === 'xeroStart') return out_(xeroStart_(body));
    if (body.action === 'xeroItems') { auth_(body,['Admin','Technician']); return out_(xeroItems_()); }
    if (body.action === 'proposalPublish') return out_(proposalPublish_(body));
    if (body.action === 'poCreate') return out_(poCreate_(body));
    if (body.action === 'poPdf') return out_(poPdf_(body));
    if (body.action === 'xeroCreateQuote') return out_(xeroCreateQuote_(body));
    if (body.action === 'xeroQuoteAcceptInvoice') return out_(xeroQuoteAcceptInvoice_(body));
    if (body.action === 'flagshipClockAction') return out_(flagshipClockAction_(body));
    if (body.action === 'hiClockAction') return out_(hiClockAction_(body));
    if (body.action === 'hiXeroCreateContact') return out_(xeroCreateContact_(body));
    if (body.action === 'hiXeroCreateQuote') {
      if (!body.quote || !/^Hi Service(?: |$)/.test(String(body.quote.title||''))) throw Error('Hi Service quote title required.');
      return out_(xeroCreateQuote_(body));
    }
    if (body.action === 'proposalSendToXero') return out_(proposalSendToXero_(body));
    if (body.action === 'xeroCreateContact') return out_(xeroCreateContact_(body));

    if (body.action === 'jobCardSave') return out_(jobCardSave_(body));
    if (body.action === 'jobCardDelete') return out_(jobCardDelete_(body));
    if (body.action === 'calendarSave') return out_(calendarSave_(body));
    if (body.action === 'calendarCompletionSet') return out_(calendarCompletionSet_(body));


    if (body.action === 'savePrice') {
      var pu = auth_(body, 'Admin');
      var it = body.item || {};
      var desc = String(it.description || '').trim();
      if (!desc) return out_({ ok: false, error: 'a description is required' });
      if (it.category && CATEGORIES.indexOf(it.category) === -1) {
        return out_({ ok: false, error: 'unknown category' });
      }
      var type = (it.type === 'Sell') ? 'Sell' : 'Cost';
      var cost = Number(it.cost); if (isNaN(cost) || cost < 0) cost = 0;
      var markup = (it.markup === '' || it.markup == null) ? '' : Number(it.markup);
      if (markup !== '' && (isNaN(markup) || markup < 0)) markup = '';
      var install = Number(it.install); if (isNaN(install) || install < 0) install = 0;

      var sh = sheet_('Prices');
      var row = [it.id || priceId_(), it.category || 'Other', it.supplier || '',
                 it.code || '', desc, it.unit || '', cost, type, markup, install,
                 it.spec || '', it.active === false ? 'No' : 'Yes', new Date()];

      var ex = it.id ? findPrice_(it.id) : null;
      if(body.existingOnly&&!ex)return out_({ok:false,error:'Existing price ID no longer exists; refresh Prices.'});
      if(body.costOnly){
        // findPrice_ already verified that the ID is unique.
        if(!ex||ex.type==='Sell')return out_({ok:false,error:'Only existing supplier costs may be updated.'});
        if((typeof it.cost!=='number'&&typeof it.cost!=='string')||String(it.cost).trim()===''||!isFinite(Number(it.cost))||Number(it.cost)<0)return out_({ok:false,error:'Invalid supplier cost'});
        sh.getRange(ex.row,7).setValue(Number(it.cost));sh.getRange(ex.row,13).setValue(new Date());
        log_(pu.username,'supplierCost',ex.description,ex.cost,Number(it.cost));
        return out_({ok:true,id:ex.id,updated:true});
      }
      if (ex) {
        var was = ex.description + ' @ ' + ex.cost + ' ' + ex.type +
                  (ex.markup === '' ? '' : ' +' + ex.markup + '%');
        var now = desc + ' @ ' + cost + ' ' + type +
                  (markup === '' ? '' : ' +' + markup + '%');
        sh.getRange(ex.row, 1, 1, 13).setValues([row]);
        if (was !== now) log_(pu.username, 'price', desc, was, now);
        return out_({ ok: true, id: ex.id, updated: true });
      }
      sh.appendRow(row);
      log_(pu.username, 'price', desc, '', desc + ' @ ' + cost + ' ' + type);
      return out_({ ok: true, id: row[0], added: true });
    }

    if (body.action === 'createSupplierPrices') {
      var cpu = auth_(body, 'Admin');
      var items = Array.isArray(body.items) ? body.items : [];
      if (!items.length) return out_({ ok: false, error: 'no supplier products supplied' });
      var csh = sheet_('Prices'), cn = csh.getLastRow() - 1, existing = {};
      if (cn > 0) csh.getRange(2, 1, cn, 13).getValues().forEach(function(r){
        var code = String(r[3] || '').trim().toUpperCase(); if (code) existing[code] = true;
      });
      var rows = [], results = [], now = new Date();
      items.forEach(function(it){
        it = it || {}; var code = String(it.code || '').trim(), key = code.toUpperCase();
        var desc = String(it.description || '').trim(), cost = Number(it.cost);
        if (!code || !desc || (typeof it.cost!=='number'&&typeof it.cost!=='string') || String(it.cost).trim()==='' || !isFinite(cost) || cost < 0) { results.push({code:code,status:'failed',error:'invalid code, description or cost'}); return; }
        if (existing[key]) { results.push({code:code,status:'existing'}); return; }
        var category = (it.category && CATEGORIES.indexOf(it.category) !== -1) ? it.category : 'Other';
        rows.push([priceId_(),category,it.supplier||'',code,desc,it.unit||'each',cost,'Cost','',Number(it.install)||0,it.spec||'','Yes',now]);
        existing[key] = true; results.push({code:code,status:'created'});
      });
      if (rows.length) csh.getRange(csh.getLastRow()+1,1,rows.length,13).setValues(rows);
      if (rows.length) log_(cpu.username,'createSupplierPrices',(body.source||'supplier list')+' — '+rows.length+' products created','',rows.length+' created');
      return out_({ok:true,created:rows.length,existing:results.filter(function(x){return x.status==='existing';}).length,failed:results.filter(function(x){return x.status==='failed';}).length,results:results});
    }

    if (body.action === 'updatePriceList') {
      var upu = auth_(body, 'Admin');
      var updates = Array.isArray(body.updates) ? body.updates : [];
      if (!updates.length) return out_({ ok: false, error: 'no price updates supplied' });

      var psh = sheet_('Prices');
      var pn = psh.getLastRow() - 1;
      if (pn < 1) return out_({ ok: false, error: 'Prices tab is empty' });
      var pvals = psh.getRange(2, 1, pn, 13).getValues();
      var byCode=Object.create(null),byId=Object.create(null);
      pvals.forEach(function(r,i){var code=String(r[3]||'').trim().toUpperCase(),id=String(r[0]||'');if(code){if(!byCode[code])byCode[code]=[];byCode[code].push(i);}if(id)byId[id]=(byId[id]||0)+1;});
      var updated=0,unchanged=0,notFound=0,changed=[],conflicts=[],seen=Object.create(null),writes=[],updatedAt=new Date();
      updates.forEach(function(uitem){
        uitem=uitem||{};var code=String(uitem.code||'').trim().toUpperCase(),raw=uitem.price,price=Number(raw);
        if(!code||(typeof raw!=='number'&&typeof raw!=='string')||String(raw).trim()===''||!isFinite(price)||price<0)return;
        if(!byCode[code]){notFound++;return;}
        if(byCode[code].length!==1){conflicts.push({code:code,reason:'Duplicate supplier code'});return;}
        var idx=byCode[code][0],r=pvals[idx],id=String(r[0]||'');
        if(!id||byId[id]!==1||String(r[7]||'Cost')!=='Cost'){conflicts.push({code:code,reason:'Duplicate/missing ID or sell-price row'});return;}
        if(seen[code]){conflicts.push({code:code,reason:'Repeated incoming supplier code'});return;}seen[code]=true;
        var old=Number(r[6])||0;if(Math.abs(old-price)<0.005){unchanged++;return;}
        // Write only supplier cost and timestamp; preserve metadata and formulas.
        writes.push({row:idx+2,cost:price});updated++;
        changed.push({id:id,code:code,description:String(r[4]||''),old:old,now:price});
      });
      // Batch adjacent rows in two narrow columns only. No intervening
      // formulas, descriptions, markup or unchanged rows are touched.
      writes.sort(function(a,b){return a.row-b.row;});
      for(var wi=0;wi<writes.length;){
        var first=writes[wi].row,costs=[],timestamps=[];
        do { costs.push([writes[wi].cost]);timestamps.push([updatedAt]);wi++; }
        while(wi<writes.length&&writes[wi].row===first+costs.length);
        psh.getRange(first,7,costs.length,1).setValues(costs);
        psh.getRange(first,13,timestamps.length,1).setValues(timestamps);
      }
      if(updated)log_(upu.username,'updatePriceList',(body.source||'supplier list')+' — '+updated+' prices updated','',updated+' updated; '+conflicts.length+' conflicts');
      return out_({ok:true,updated:updated,unchanged:unchanged,notFound:notFound,changes:changed,conflicts:conflicts});
    }

    if (body.action === 'logPriceUpdate') {
      var lpu = auth_(body, 'Admin');
      var sm = body.summary || {};
      var history=sheet_('PriceUpdates');
      history.appendRow([
        new Date(), lpu.username, body.source || 'supplier list',
        Number(sm.processed) || 0, Number(sm.updated) || 0, Number(sm.created) || 0,
        Number(sm.unchanged) || 0, Number(sm.conflicts) || 0, Number(sm.failed) || 0,
        'PDF pending'
      ]);
      var historyRow=history.getLastRow(),reportUrl='',reportError='';
      try{reportUrl=priceUpdateReportPdf_(lpu.username,body);history.getRange(historyRow,10).setValue(reportUrl);}
      catch(err){reportError=String(err.message||err);history.getRange(historyRow,10).setValue('PDF failed: '+reportError);}
      log_(lpu.username, 'priceUpdateReport', body.source || 'supplier list', '',
           (Number(sm.updated)||0)+' updated; '+(Number(sm.created)||0)+' created; '+
           (Number(sm.conflicts)||0)+' review; '+(Number(sm.failed)||0)+' failed');
      return out_({ ok: true, reportUrl: reportUrl, reportError:reportError });
    }

    if (body.action === 'deletePrice') {
      var du = auth_(body, 'Admin');
      var t4 = findPrice_(body.id || '');
      if (!t4) return out_({ ok: false, error: 'no such item' });
      sheet_('Prices').deleteRow(t4.row);
      log_(du.username, 'deletePrice', t4.description, t4.cost + ' ' + t4.type, 'deleted');
      return out_({ ok: true });
    }

    /* ---- admin only ---- */

    if (body.action === 'setUser') {
      var admin = auth_(body, 'Admin');
      var t = findUser_(body.target || '');
      if (!t) return out_({ ok: false, error: 'no such user' });
      if (t.username.toLowerCase() === admin.username.toLowerCase() &&
          body.role && body.role !== 'Admin') {
        return out_({ ok: false, error: 'you cannot remove your own admin role' });
      }
      var sh = sheet_('Users');
      var was = t.role + ' / ' + t.status;
      if (body.role !== undefined && body.role !== null) {
        if (body.role && ROLES.indexOf(body.role) === -1) return out_({ ok: false, error: 'bad role' });
        sh.getRange(t.row, 3).setValue(body.role);
      }
      if (body.status) {
        if (['active','pending','suspended'].indexOf(String(body.status).toLowerCase()) === -1) return out_({ ok: false, error: 'bad status' });
        if (t.username.toLowerCase() === admin.username.toLowerCase() && String(body.status).toLowerCase() !== 'active') return out_({ ok: false, error: 'you cannot suspend your own admin account' });
        sh.getRange(t.row, 4).setValue(body.status);
      }
      else if (body.role && String(t.status).toLowerCase() === 'pending') sh.getRange(t.row, 4).setValue('Active');
      var now = (body.role !== undefined && body.role !== null ? body.role : t.role) +
                ' / ' + (body.status || t.status);
      log_(admin.username, 'setUser', t.username, was, now);
      return out_({ ok: true });
    }

    if (body.action === 'deleteUser') {
      var admin2 = auth_(body, 'Admin');
      var t2 = findUser_(body.target || '');
      if (!t2) return out_({ ok: false, error: 'no such user' });
      if (t2.username.toLowerCase() === admin2.username.toLowerCase()) {
        return out_({ ok: false, error: 'you cannot delete yourself' });
      }
      var privilegeSheet=sheet_('UserPermissions');if(privilegeSheet&&privilegeSheet.getLastRow()>1){var privilegeUsers=privilegeSheet.getRange(2,1,privilegeSheet.getLastRow()-1,1).getValues();for(var pi=privilegeUsers.length-1;pi>=0;pi--)if(String(privilegeUsers[pi][0]).toLowerCase()===t2.username.toLowerCase())privilegeSheet.deleteRow(pi+2);}
      sheet_('Users').deleteRow(t2.row);
      log_(admin2.username, 'deleteUser', t2.username, t2.role + ' / ' + t2.status, 'deleted');
      return out_({ ok: true });
    }

    if (body.action === 'resetPassword') {
      var admin3 = auth_(body, 'Admin');
      var t3 = findUser_(body.target || '');
      if (!t3) return out_({ ok: false, error: 'no such user' });
      var np = String(body.newPass || '');
      if (np.length < 8) return out_({ ok: false, error: 'password must be at least 8 characters' });
      sheet_('Users').getRange(t3.row, 5).setValue(hash_(t3.username, np));
      log_(admin3.username, 'resetPassword', t3.username, '', '');
      return out_({ ok: true });
    }

    if (body.action === 'changePassword') {
      var me2 = auth_(body);
      var np2 = String(body.newPass || '');
      if (np2.length < 8) return out_({ ok: false, error: 'password must be at least 8 characters' });
      sheet_('Users').getRange(me2.row, 5).setValue(hash_(me2.username, np2));
      log_(me2.username, 'changePassword', '', '', '');
      return out_({ ok: true });
    }
if(typeof hiServicePost_==='function'){var hp=hiServicePost_(body);if(hp)return hp;}
var sp = stockPost_(body); if (sp) return sp;
    return out_({ ok: false, error: 'unknown action' });
  } catch (err) {
    log_(body && body.user, 'error', String(body && body.action), '', String(err.message || err));
    return out_({ ok: false, error: String(err.message || err) });
    
  } finally {
    lock.releaseLock();
  }
}
function testPrices() {
  var rows = priceRows_();
  Logger.log("PRICE COUNT: " + rows.length);
  Logger.log(JSON.stringify(rows.slice(0, 3)));
}



// Read-only, authenticated address lookup scoped to the booking permission.
function calendarAddressSearch_(body,query){
  var user=auth_(body),company=permissionCompany_(body);
  if(user.role==='Worker'||!permissionAllowed_(user,company,'calendar.edit'))throw new Error('not allowed');
  var q=String(query||'').trim();
  if(q.length<3||q.length>500)throw new Error('Enter an address between 3 and 500 characters.');
  var response=Maps.newGeocoder().setRegion('za').geocode(q);
  if(response.status==='ZERO_RESULTS')return {ok:true,results:[]};
  if(response.status!=='OK')throw new Error('Google Maps lookup unavailable.');
  return {ok:true,results:(response.results||[]).slice(0,6).map(function(r){return {address:String(r.formatted_address||''),partial:!!r.partial_match};}).filter(function(r){return r.address;})};
}
