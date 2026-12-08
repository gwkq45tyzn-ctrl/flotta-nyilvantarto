import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Exercise the actual ORIGINAL Flotta renderAlerts function as written in
// root index.html, not a reimplemented mileage algorithm or prototype UI.
// No Firebase, browser network, production data or modified Fleet fixture.
const root=new URL('../../../index.html',import.meta.url);
const html=readFileSync(root,'utf8');
const begin=html.indexOf('    function renderAlerts() {');
const end=html.indexOf('    function ensureDriverHistory(d) {',begin);
assert.ok(begin>=0&&end>begin,'Original Fleet alert function anchors changed');
const helpersStart=html.indexOf('    function fleetMarkupText(value) {');
const helpersEnd=html.indexOf('    function statusLabel(s) {',helpersStart);
assert.ok(helpersStart>=0&&helpersEnd>helpersStart,'Original rich HTML encoding helpers');
const helpers=html.slice(helpersStart,helpersEnd);
const originalFunction=helpers+html.slice(begin,end);
const makeRender=new Function('vehicles','fuelCards','drivers','document',
  't','daysUntil','statusLabel','currentLang',originalFunction+'\nreturn renderAlerts;');
const vehicle=(km,due,extra={})=>({
  id:'synthetic-vehicle-1',rendszam:'KM-001',status:'aktiv',
  km,kovetkezoSzervizKm:due,...extra
});
const render=(v,daysUntil=()=>null,lang='hu')=>{
  const before=structuredClone(v),container={innerHTML:''};
  const original=makeRender([v],[],[],{
    getElementById(id){assert.equal(id,'alerts');return container;}
  },key=>key==='insurance'?'Kötelező biztosítás':key,
  daysUntil,status=>status,lang);
  original();
  assert.deepEqual(v,before,'Original vehicle rich record may not be mutated');
  return container.innerHTML;
};

test('Original Fleet displays real overdue mandatory oil service in km',()=>{
  const out=render(vehicle(37891,37500));
  assert.match(out,/KM-001/);
  assert.match(out,/Kötelező olajcsere \/ szerviz \(km\)/);
  assert.match(out,/391 km-rel túllépte/);
  assert.match(out,/badge overdue/);
  assert.match(out,/Aktuális: 37891 km · Határ: 37500 km/);
  assert.doesNotMatch(out,/2026-11-16/,'No invented calendar due date');
});
test('Exact due, 500 and 1000 km service warning boundaries',()=>{
  assert.match(render(vehicle(37500,37500)),/Elérte a kötelező km-határt/);
  assert.match(render(vehicle(37500,38000)),/500 km múlva esedékes/);
  assert.match(render(vehicle(37500,38000)),/badge soon/);
  assert.match(render(vehicle(39000,40000)),/1000 km múlva esedékes/);
  assert.match(render(vehicle(39000,40000)),/badge ok-date/);
  assert.doesNotMatch(render(vehicle(39000,40001)),/Kötelező olajcsere/);
});
test('Never create bogus km alert for unconfigured or invalid values',()=>{
  for(const [km,due] of [[100000,0],[-1,38000],['39000',40000],
    [39000,'40000'],[NaN,40000],[Infinity,40000],
    [39000,-1],[39000,1.5],[0,null]]) {
    const out=render(vehicle(km,due));
    assert.doesNotMatch(out,/Kötelező olajcsere/);
  }
});
test('Original dated expiry alerts coexist with mileage alert',()=>{
  const out=render(vehicle(37891,37500,{
    biztositasLejarat:'2026-11-20'
  }),day=>day==='2026-11-20'?5:null);
  assert.match(out,/Kötelező olajcsere/);
  assert.match(out,/Kötelező biztosítás/);
  assert.match(out,/2026-11-20/);
});

test('Current main service-km editor preview exists in original Fleet and is read-only',()=>{
  const begin=html.indexOf('    function updateServiceKmPreview() {');
  const end=html.indexOf('    function refresh() {',begin);
  assert.ok(begin>=0&&end>begin,'Main service preview function absent or misplaced');
  assert.match(html,/id="serviceKmPreview" role="status"/);
  const functionText=html.slice(begin,end);
  const runPreview=new Function('document','currentLang',
    functionText+'\nreturn updateServiceKmPreview;');
  const rendered=(km,due,lang='hu')=>{
    const preview={textContent:'stale',style:{}};
    const values={km:{value:km},kovetkezoSzervizKm:{value:due},
      serviceKmPreview:preview};
    const before=JSON.stringify({km,due});
    runPreview({getElementById(id){return values[id];}},lang)();
    assert.equal(JSON.stringify({km,due}),before,'Preview cannot mutate source fields');
    return preview;
  };
  assert.match(rendered('39000','38000').textContent,/Szerviz esedékes, túllépés: 1.?000 km/);
  assert.match(rendered('37500','38000').textContent,/500 km múlva/);
  assert.match(rendered('37500','39000').textContent,/Következő szerviz 1.?500 km múlva/);
  assert.match(rendered('39000','40000','en').textContent,/Service due in 1,000 km/);
  for(const [km,due] of [['39000',''],['','40000'],['-1','40000'],
    ['39000','0'],['abc','40000'],['39000','1.5']])
    assert.equal(rendered(km,due).textContent,'','Invalid/unset value must show no invented due date');
});
test('Oil-change mileage warning can open original vehicle editor directly',()=>{
  const out=render(vehicle(40000,40000));
  assert.match(out,/Szerviz km módosítása/);
  assert.match(out,/data-service-edit-index="0"/);
  assert.match(html,/button\.addEventListener\('click',\(\)=>editVehicle\(id\)\)/);
  assert.doesNotMatch(out,/onclick="editVehicle/);
  const hostile=render(vehicle(40000,40000,{id:"' onmouseover='alert(1)"}));
  assert.match(hostile,/data-service-edit-index="0"/);
  assert.doesNotMatch(hostile,/onmouseover=|onclick="editVehicle/);
  assert.match(html,/\['km','kovetkezoSzervizKm'\]\.forEach/);
});

test('Current main service warning preserves bilingual status and edit controls without unsafe interpolated data',()=>{
  const hu=render(vehicle(40000,39000));
  assert.match(hu,/data-service-status-index="0"/);
  assert.match(hu,/data-service-edit-index="0"/);
  assert.match(hu,/option value="aktiv"/);
  assert.match(hu,/option value="szerviz"/);
  const en=render(vehicle(40000,39000),()=>null,'en');
  assert.match(en,/Mandatory oil change \/ service \(km\)/);
  assert.match(en,/1000 km overdue/);
  assert.match(en,/Current: 40000 km · Limit: 39000 km/);
  assert.match(en,/Edit service mileage/);
  const hostile=render(vehicle(40000,39000,{id:"' onmouseover='alert(1)",rendszam:'<img src=x onerror=alert(1)>'}));
  assert.match(hostile,/&lt;img src=x onerror=alert\(1\)&gt;/);
  assert.doesNotMatch(hostile,/<img|onmouseover=|onclick="editVehicle|onchange="quickStatusChange/);
  assert.doesNotMatch(html,/<script[^>]+service-mileage-alerts-v28\.js/);
});

test('rich markup encoding preserves text and event argument roundtrip',()=>{
  const {fleetMarkupText,fleetMarkupArg}=new Function(helpers+'\nreturn {fleetMarkupText,fleetMarkupArg};')();
  const raw="QA ' \" \\ <b> & \n \u2028";
  const encoded=fleetMarkupArg(raw);
  assert.doesNotMatch(encoded,/[<>"]/);
  const decoded=encoded.replace(/&(?:amp|lt|gt|quot|#39);/g,x=>({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'"}[x]));
  assert.equal(new Function('return '+decoded)(),raw);
  assert.equal(fleetMarkupText('<b>&"'), '&lt;b&gt;&amp;&quot;');
});
