const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
test('fixed report and proposal action bars clear navigation safe-area and wrap on narrow mobile screens',()=>{
  const html=read('index.html');
  assert.match(html,/body:has\(#fsBottomNav:not\(\.hidden\)\) \.actionbar:not\(#stbar\)\{\s*bottom:calc\(76px \+ env\(safe-area-inset-bottom,0px\)\)/);
  assert.match(html,/#pbar \.count\{flex:1 0 100%\}/);
  assert.match(html,/body:has\(#pbar:not\(\.hidden\),#bar:not\(\.hidden\)\)\{padding-bottom:calc\(205px/);
});
test('theme control is in appbar rather than over primary navigation and theme assets versioned',()=>{
  assert.match(read('ops-theme.js'),/document.querySelector\("\.appbar"\)\|\|document.body/);
  assert.match(read('ops-theme.css'),/\.appbar \.ops-theme-toggle\{position:static/);
  for(const file of ['index.html','sw.js'])assert.match(read(file),/ops-theme\.css\?release=flagship-ops-v195-quote-acceptance/);
});
