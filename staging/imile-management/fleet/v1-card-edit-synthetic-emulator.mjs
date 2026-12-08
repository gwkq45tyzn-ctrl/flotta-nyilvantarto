/** Real local Firebase Rules + SDK transaction. Synthetic records only. */
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {initializeTestEnvironment,assertFails} from '@firebase/rules-unit-testing';
import {doc,getDoc,setDoc,updateDoc,deleteDoc,writeBatch,getDocs,collection,Timestamp} from 'firebase/firestore';
import {sha256} from '../../../tools/v1-migration-dryrun.mjs';
import {prepareReviewedCardArchive,PROPOSED_CARD_POLICY} from '../../../tools/v1-fuel-card-source-review.mjs';
import {commitSyntheticCardEdit,makeSyntheticCardEvent} from './v1-card-edit-synthetic-transaction.mjs';

const projectId='demo-imile-card-edit',uid='qa-card-owner';
if(!['127.0.0.1:8787','localhost:8787'].includes(process.env.FIRESTORE_EMULATOR_HOST)||
   process.env.GOOGLE_APPLICATION_CREDENTIALS||process.env.FIREBASE_SERVICE_ACCOUNT)
  throw Error('LOCAL_CARD_DEMO_EMULATOR_REQUIRED');
const rules=await readFile(new URL('./v1-card-edit-synthetic.rules',import.meta.url),'utf8');
const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8787,rules}});
const a=env.authenticatedContext(uid).firestore(),b=env.authenticatedContext(uid).firestore();
const other=env.authenticatedContext('qa-other').firestore(),anonymous=env.unauthenticatedContext().firestore();
const raw={vehicles:[{id:'qa-v1',rendszam:'QA-1001',history:[]},{id:'qa-v2',rendszam:'QA-1002',history:[]}],
  drivers:[],contacts:[],fuelCards:[{id:'qa-card1',provider:'QA Provider',number:'QA-100001',
    vehicle:'QA-1001',status:'aktiv',expiry:'2030-01-01',limit:'500',note:'synthetic',
    unknown:{history:[{detail:'rich'}]}}]};
const preview=prepareReviewedCardArchive(raw,{sourceSha256:sha256(raw),proposedPolicy:PROPOSED_CARD_POLICY,
  decisions:[{id:'qa-card1',vehicleKey:'QA1001',reviewed:true}]});
assert.equal(preview.ok,true);
const first={...preview.privatePreview.records[0],lastEventId:''};
const claim=preview.privatePreview.claims[0],id=first.stableCardId;
const card=db=>doc(db,'qaCardCurrent',id),event=(db,e)=>doc(db,'qaCardEvents',e);
const read=async db=>(await getDoc(card(db))).data();
const edit=(db,expectedRevision,patch)=>commitSyntheticCardEdit({db,cardId:id,expectedRevision,kind:'edit',patch});
const count=async db=>(await getDocs(collection(db,'qaCardEvents'))).size;
async function seed(){
  await env.withSecurityRulesDisabled(async ctx=>{
    const db=ctx.firestore();
    await setDoc(doc(db,'qaCardMembers',uid),{active:true});
    await setDoc(doc(db,'qaCardArchive','original'),raw);
    for(const key of ['QA1001','QA1002'])await setDoc(doc(db,'qaCardVehicles',key),{normalizedPlate:key});
    await setDoc(doc(db,'qaCardClaims',claim.claimKey),claim);
    await setDoc(card(db),first);
  });
}
function altered(before,eventId,patch={},extra={}){
  return {...before,revision:before.revision+1,lastEventId:eventId,
    current:{...before.current,payload:{...before.current.payload,...patch}},...extra};
}
async function rawBatch(before,after,eventData=makeSyntheticCardEvent(before,after,'edit')){
  const batch=writeBatch(a);
  batch.set(card(a),after);batch.set(event(a,after.lastEventId),eventData);
  return batch.commit();
}
try{
  await env.clearFirestore();await seed();
  assert.deepEqual(await read(a),first);
  await assertFails(getDoc(card(anonymous)));await assertFails(getDoc(card(other)));
  await assertFails(edit(other,1,{note:'unauthorized'}));
  await assertFails(edit(anonymous,1,{note:'anonymous'}));
  await assertFails(updateDoc(card(a),{revision:2,lastEventId:'missing-audit','current.payload.note':'bypass'}));
  const alone=altered(first,'orphan-event',{note:'forged'});
  await assertFails(setDoc(event(a,'orphan-event'),makeSyntheticCardEvent(first,alone,'edit')));
  const wrongActor=altered(first,'wrong-actor',{note:'changed'});
  await assertFails(rawBatch(first,wrongActor,makeSyntheticCardEvent(first,wrongActor,'edit','qa-other')));
  const wrongTime=altered(first,'wrong-time',{note:'changed'});
  await assertFails(rawBatch(first,wrongTime,{...makeSyntheticCardEvent(first,wrongTime,'edit'),at:Timestamp.fromMillis(0)}));
  const wrongBefore=altered(first,'wrong-before',{note:'changed'});
  await assertFails(rawBatch(first,wrongBefore,{...makeSyntheticCardEvent(first,wrongBefore,'edit'),beforeRevision:0}));
  const identity=altered(first,'identity-change',{number:'QA-OTHER-NUMBER'});
  await assertFails(rawBatch(first,identity));
  const provenance=altered(first,'forged-provenance',{note:'changed'},{source:{...first.source,sourceIndex:99}});
  await assertFails(rawBatch(first,provenance));
  await assertFails(edit(a,1,{vehicleKey:'QA9999'}));
  await assertFails(edit(a,1,{status:'invented'}));
  await assertFails(edit(a,1,{note:'x'.repeat(2001)}));
  assert.deepEqual(await read(a),first);assert.equal(await count(a),0);
  console.log('PASS CARD RULES: unauthorized, partial audit, forged actor/time/revision, identity/provenance and invalid assignment rejected atomically');

  const result=await edit(a,1,{vehicleKey:'QA1002',expiry:'2031-02-01',note:'reviewed synthetic'});
  assert.equal(result.committed,true);assert.equal(result.productionAuthorized,false);
  const updated=await read(b);
  assert.equal(updated.revision,2);assert.equal(updated.current.vehicleKey,'QA1002');
  assert.equal(updated.current.payload.expiry,'2031-02-01');
  assert.equal(updated.current.payload.note,'reviewed synthetic');
  assert.deepEqual(updated.source,first.source);
  assert.equal(updated.current.payload.number,first.current.payload.number);
  assert.equal(updated.current.payload.vehicle,first.current.payload.vehicle);
  assert.deepEqual(updated.current.payload.unknown,first.current.payload.unknown);
  const audit=(await getDoc(event(b,updated.lastEventId))).data();
  assert.equal(audit.actorUid,uid);assert.equal(audit.beforeRevision,1);assert.equal(audit.afterRevision,2);
  assert.equal(audit.noteChanged,true);assert.equal(audit.after.vehicleKey,'QA1002');
  assert.equal(Object.hasOwn(audit.after,'number'),false);assert.equal(Object.hasOwn(audit.after,'note'),false);
  assert.ok(audit.at instanceof Timestamp);
  await assertFails(updateDoc(event(a,updated.lastEventId),{actorUid:'qa-other'}));
  await assertFails(deleteDoc(event(a,updated.lastEventId)));
  await assert.rejects(edit(b,1,{note:'stale'}),/CARD_STALE_REVISION/);
  const outcomes=await Promise.allSettled([edit(a,2,{limit:'600'}),edit(b,2,{limit:'700'})]);
  assert.equal(outcomes.filter(x=>x.status==='fulfilled').length,1);
  assert.equal(outcomes.filter(x=>x.status==='rejected').length,1);
  const third=await read(b);assert.equal(third.revision,3);assert.ok(['600','700'].includes(third.current.payload.limit));
  assert.equal(await count(a),2);
  console.log('PASS CARD TRANSACTION: two authenticated SDK contexts, one winner per expected revision, exact immutable source and complete audit');

  await assertFails(deleteDoc(card(a)));
  await assertFails(setDoc(doc(a,'qaCardCurrent','untrusted-created-card'),first));
  await assertFails(setDoc(doc(a,'qaCardClaims','forged-claim'),claim));
  await assertFails(updateDoc(doc(a,'qaCardClaims',claim.claimKey),{stableCardId:'other'}));
  await assertFails(deleteDoc(doc(a,'qaCardClaims',claim.claimKey)));
  await assertFails(updateDoc(doc(a,'qaCardArchive','original'),{fuelCards:[]}));
  const tomb=await commitSyntheticCardEdit({db:a,cardId:id,expectedRevision:3,kind:'tombstone'});
  assert.equal(tomb.committed,true);
  const final=await read(b);assert.equal(final.lifecycle,'tombstoned');assert.equal(final.revision,4);
  assert.deepEqual(final.current,third.current);assert.deepEqual(final.source,first.source);
  assert.deepEqual((await getDoc(doc(a,'qaCardClaims',claim.claimKey))).data(),claim);
  assert.deepEqual((await getDoc(doc(a,'qaCardArchive','original'))).data(),raw);
  assert.equal(await count(a),3);
  assert.equal((await getDoc(event(a,final.lastEventId))).data().kind,'tombstone');
  await assert.rejects(edit(b,4,{status:'aktiv'}),/CARD_TOMBSTONED/);
  const revived=altered(final,'revive',{status:'aktiv'},{lifecycle:'imported'});
  await assertFails(rawBatch(final,revived));
  await env.withSecurityRulesDisabled(ctx=>updateDoc(doc(ctx.firestore(),'qaCardMembers',uid),{active:false}));
  await assertFails(getDoc(card(a)));await assertFails(getDoc(event(b,final.lastEventId)));
  console.log('PASS CARD LIFECYCLE: immutable archive and claim, no client create/hard-delete/revive, revoked reads denied');
  console.log('PASS LOCAL SYNTHETIC CARD EDIT PROOF ONLY; no production authorization');
}finally{await env.cleanup();}
