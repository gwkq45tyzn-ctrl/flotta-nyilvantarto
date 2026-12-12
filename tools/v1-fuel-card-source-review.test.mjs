import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {sha256} from './v1-migration-dryrun.mjs';
import {inspectCardArchive,prepareReviewedCardArchive,runCardReview,PROPOSED_CARD_POLICY} from './v1-fuel-card-source-review.mjs';

const fixture=()=>({
  vehicles:[{id:'qa-v1',rendszam:'QA-1001',history:[]},{id:'qa-v2',rendszam:'QA-1002',history:[]}],
  drivers:[],contacts:[{id:'qa-contact',meta:{preserve:true}}],
  fuelCards:[
    {id:'qa-card1',provider:'QA Provider',number:'QA-100001',vehicle:'QA-1001',
      status:'aktiv',expiry:'2030-01-01',limit:'500',note:'synthetic',unknown:{history:[{detail:'rich'}]}},
    {id:'qa-card2',provider:'QA Provider',number:'QA-100002',vehicle:'QA 1002',status:'aktiv'},
    {id:'qa-card3',provider:'QA Provider',number:'QA-100003',vehicle:'QA-9999',status:'aktiv'}
  ],
  unknownRoot:{rich:[1,{a:'preserve'}]}
});
const plan=raw=>({sourceSha256:sha256(raw),proposedPolicy:PROPOSED_CARD_POLICY,
  decisions:[{id:'qa-card1',vehicleKey:'QA1001',reviewed:true},
    {id:'qa-card2',vehicleKey:'QA1002',reviewed:true},
    {id:'qa-card3',vehicleKey:null,reviewed:true}]});
const assertNoAuthority=r=>{
  for(const k of ['ownerPolicyApproved','ownerIdentityVerified','actualSourceAuthorityVerified',
    'firestoreEncodedSizeVerified','authenticatedCrudVerified','productionIamVerified',
    'authorizedForImport','productionAuthorized'])assert.equal(r[k],false,k);
  assert.equal(r.noCloudWrites,true);
};
test('redacted diagnostics distinguish exact, folded-only and unresolved, never guess assignment',()=>{
  const raw=fixture(),before=structuredClone(raw);
  const r=inspectCardArchive(raw);
  assert.equal(r.ok,true);
  assert.equal(r.counts.exactVehicleMatches,1);
  assert.equal(r.counts.foldedOnlyMatches,1);
  assert.equal(r.counts.unresolvedAssignments,1);
  assert.equal(r.privatePreview,undefined);
  assert.equal(r.allRowsExplicitlyReviewed,undefined);
  assert.doesNotMatch(JSON.stringify(r),/QA-100001|qa-card|QA-9999|QA Provider/);
  assert.deepEqual(raw,before);assertNoAuthority(r);
});
test('private review preserves exact full archive and unknown nested fields, separate assignments and claims',()=>{
  const raw=fixture(),before=structuredClone(raw);
  const r=prepareReviewedCardArchive(raw,plan(raw));
  assert.equal(r.ok,true);assert.equal(r.allRowsExplicitlyReviewed,true);
  assertNoAuthority(r);assert.deepEqual(raw,before);
  const {records,claims}=r.privatePreview;
  assert.equal(records.length,3);assert.equal(claims.length,3);
  assert.equal(new Set(records.map(x=>x.stableCardId)).size,3);
  assert.equal(new Set(claims.map(x=>x.claimKey)).size,3);
  for(const [i,row] of records.entries()){
    assert.deepEqual(row.source.original,raw.fuelCards[i]);
    assert.deepEqual(row.current.payload,raw.fuelCards[i]);
    assert.equal(row.source.rowSha256,sha256(raw.fuelCards[i]));
    assert.equal(row.source.sourceSha256,sha256(raw));
    assert.equal(row.source.sourceIndex,i);
    assert.equal(row.revision,1);
  }
  assert.equal(records[1].current.vehicleKey,'QA1002');
  assert.equal(records[2].current.vehicleKey,null);
  assert.equal(records[2].current.payload.vehicle,'QA-9999');
  assert.notEqual(records[0].source.original,records[0].current.payload);
  records[0].current.payload.unknown.history[0].detail='changed preview';
  assert.equal(records[0].source.original.unknown.history[0].detail,'rich');
  assert.deepEqual(raw,before);
});
test('source pin binds every unknown field, including other arrays and history',()=>{
  const raw=fixture(),p=plan(raw);
  raw.contacts[0].meta.preserve=false;
  const r=prepareReviewedCardArchive(raw,p);
  assert.equal(r.ok,false);assert.equal(r.privatePreview,undefined);assertNoAuthority(r);
  assert.ok(r.reasons.includes('CARD_REVIEW_SOURCE_PIN_MISMATCH'));
});
test('duplicate folded provider-number, duplicate IDs, unsupported key and unknown status fail closed',()=>{
  const variants=[
    [r=>r.fuelCards[1].number='qa 100001','CARD_BUSINESS_KEY_DUPLICATE'],
    [r=>r.fuelCards[1].id=r.fuelCards[0].id,'CARD_ID_DUPLICATE'],
    [r=>r.fuelCards[0].number='invalid/identity','CARD_IDENTITY_POLICY_UNSUPPORTED'],
    [r=>r.fuelCards[0].status='unknown','CARD_STATUS_REQUIRES_POLICY'],
    [r=>r.fuelCards[0].vehicle=42,'CARD_ASSIGNMENT_MALFORMED']
  ];
  for(const [modify,reason] of variants){
    const raw=fixture();modify(raw);const r=inspectCardArchive(raw);
    assert.equal(r.ok,false);assert.ok(r.reasons.includes(reason));assertNoAuthority(r);
    assert.equal(prepareReviewedCardArchive(raw,plan(raw)).privatePreview,undefined);
  }
});
test('review requires EVERY card, explicit null or exact canonical vehicle, never implicit policy',()=>{
  const variants=[
    p=>p.decisions.pop(),p=>p.decisions[0].reviewed=false,
    p=>delete p.decisions[0].vehicleKey,p=>p.decisions[0].vehicleKey='QA-1001',
    p=>p.decisions[0].vehicleKey='QA9999',p=>p.decisions[0].id='foreign',
    p=>p.decisions.push({...p.decisions[0]}),p=>p.proposedPolicy='invented',
    p=>p.ownerApproved=true,p=>p.decisions[0].actor='forged'
  ];
  for(const mutate of variants){
    const raw=fixture(),p=plan(raw);mutate(p);
    const r=prepareReviewedCardArchive(raw,p);
    assert.equal(r.ok,false);assert.equal(r.privatePreview,undefined);assertNoAuthority(r);
  }
});
test('sealed, corrupted, invalid rich or ambiguous vehicles never become a card plan',()=>{
  for(const mutate of [
    r=>r.sealed=true,r=>r.migrationSourceSha256='fake',
    r=>r.vehicles[1].rendszam='QA 1001',r=>delete r.contacts,
    r=>r.fuelCards[0].unknown.bad=undefined
  ]){
    const raw=fixture();mutate(raw);const r=inspectCardArchive(raw);
    assert.equal(r.ok,false);assertNoAuthority(r);
  }
});
test('CLI valid reviewed preview emits no private data, parser/path failures redacted',()=>{
  const dir=mkdtempSync(join(tmpdir(),'imile-card-qa-'));
  try{
    const src=join(dir,'private-source.json'),review=join(dir,'private-review.json');
    const raw=fixture();writeFileSync(src,JSON.stringify(raw));writeFileSync(review,JSON.stringify(plan(raw)));
    const r=runCardReview(['--source',src,'--review',review]);
    assert.equal(r.ok,true);assert.equal(r.allRowsExplicitlyReviewed,true);assertNoAuthority(r);
    assert.equal(r.privatePreview,undefined);
    assert.doesNotMatch(JSON.stringify(r),/QA-100001|qa-card|QA Provider|[a-f0-9]{64}/);
    writeFileSync(src,'{PRIVATE_CANARY');
    assert.doesNotMatch(JSON.stringify(runCardReview(['--source',src])),/PRIVATE_CANARY|private-source.json/);
    const link=join(dir,'private-link.json');symlinkSync(review,link);
    assert.equal(runCardReview(['--source',link]).ok,false);
    writeFileSync(src,Buffer.from([0xc3,0x28]));
    assert.equal(runCardReview(['--source',src]).ok,false);
  }finally{rmSync(dir,{recursive:true,force:true});}
});
