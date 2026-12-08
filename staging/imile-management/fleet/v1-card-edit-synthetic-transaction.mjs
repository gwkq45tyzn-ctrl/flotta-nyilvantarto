/**
 * Local demo-only authenticated card-edit transaction proof. Not a browser
 * integration, production card domain, migration or permitted deployment.
 * Existing seeded identity and claim are immutable. Rules bind the append-only
 * audit event to exactly the same card revision and authenticated actor.
 */
import {randomUUID} from 'node:crypto';
import {doc,runTransaction,serverTimestamp} from 'firebase/firestore';
const PROJECT='demo-imile-card-edit';
const UID='qa-card-owner';
const allowedKeys=new Set(['vehicleKey','expiry','limit','note','status']);
const own=(o,k)=>Object.hasOwn(o,k);
const plain=o=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.getPrototypeOf(o)===Object.prototype;
export function assertCardDemo(db){
  if(db?.app?.options?.projectId!==PROJECT||
    !['127.0.0.1:8787','localhost:8787'].includes(process.env.FIRESTORE_EMULATOR_HOST)||
    process.env.GOOGLE_APPLICATION_CREDENTIALS||process.env.FIREBASE_SERVICE_ACCOUNT)
    throw Error('LOCAL_CARD_DEMO_EMULATOR_REQUIRED');
}
export function auditView(c){
  return {vehicleKey:c.vehicleKey,expiry:c.payload.expiry,limit:c.payload.limit,status:c.payload.status};
}
// Exported for adversarial tests of direct SDK writes. Never logs data.
export function makeSyntheticCardEvent(before,after,kind,actorUid=UID){
  return {cardId:before.stableCardId,kind,beforeRevision:before.revision,
    afterRevision:after.revision,actorUid,at:serverTimestamp(),
    before:auditView(before.current),after:auditView(after.current),
    noteChanged:before.current.payload.note!==after.current.payload.note};
}
export async function commitSyntheticCardEdit({db,cardId,expectedRevision,kind,patch={}}={}){
  assertCardDemo(db);
  if(typeof cardId!=='string'||!/^card_[a-f0-9]{64}$/.test(cardId)||
     !Number.isSafeInteger(expectedRevision)||expectedRevision<1||
     !['edit','tombstone'].includes(kind)||!plain(patch)||
     Object.keys(patch).some(k=>!allowedKeys.has(k))||
     (kind==='edit'?Object.keys(patch).length===0:Object.keys(patch).length!==0))
    throw Error('CARD_EDIT_INPUT_DENIED');
  for(const k of Object.keys(patch)){
    if(k==='vehicleKey'){
      if(!(patch[k]===null||typeof patch[k]==='string'&&/^[A-Z0-9]{4,40}$/.test(patch[k])))
        throw Error('CARD_EDIT_INPUT_DENIED');
    }else if(typeof patch[k]!=='string')throw Error('CARD_EDIT_INPUT_DENIED');
  }
  const ref=doc(db,'qaCardCurrent',cardId),eventId=randomUUID();
  await runTransaction(db,async tx=>{
    const snap=await tx.get(ref);
    if(!snap.exists())throw Error('CARD_CURRENT_NOT_FOUND');
    const before=snap.data();
    if(before.revision!==expectedRevision)throw Error('CARD_STALE_REVISION');
    if(before.lifecycle!=='imported')throw Error('CARD_TOMBSTONED');
    const current={...before.current,payload:{...before.current.payload}};
    for(const k of Object.keys(patch)){
      if(k==='vehicleKey')current.vehicleKey=patch[k];
      else current.payload[k]=patch[k];
    }
    const after={...before,current,revision:expectedRevision+1,lastEventId:eventId,
      lifecycle:kind==='tombstone'?'tombstoned':'imported'};
    tx.set(ref,after);
    tx.set(doc(db,'qaCardEvents',eventId),makeSyntheticCardEvent(before,after,kind));
  },{maxAttempts:5});
  return {committed:true,revision:expectedRevision+1,localSyntheticOnly:true,productionAuthorized:false};
}
