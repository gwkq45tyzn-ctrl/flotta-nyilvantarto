/**
 * PRIVATE, offline-only card archive review. This is a proposed synthetic
 * identity/assignment contract, NOT an approved business policy or importer.
 * The immutable four-array source is never edited. No cloud API or writer.
 * Only the library result contains private preview records; the CLI always
 * returns counts and static error codes, never a card number, ID or hash.
 */
import {preflight,sha256} from './v1-migration-dryrun.mjs';
import {canonicalStringify} from '../features/migration-manifest.mjs';
import {readStrictPrivateUtf8File} from './v1-private-utf8-read.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

export const PROPOSED_CARD_POLICY='provider-number-fold-ascii-review-v1';
const MAX_BYTES=1_200_000;
const own=(o,k)=>Object.hasOwn(o,k);
const plain=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&
  [Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(o,keys)=>plain(o)&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k));
const nonblank=s=>typeof s==='string'&&s.trim().length>0;
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const cardStatuses=new Set(['aktiv','inaktiv','lezart','leallitott']);
const vehicleKey=s=>typeof s==='string'&&/^[A-Za-z0-9 -]{4,40}$/.test(s)
  ?s.replace(/[ -]/g,'').toUpperCase():'';
const clone=o=>JSON.parse(canonicalStringify(o));
const summary=(reasons=[],counts={})=>({
  schema:'imile-v1-card-source-review-1',
  ok:reasons.length===0,reasons:[...new Set(reasons)].sort(),counts,
  proposedPolicy:PROPOSED_CARD_POLICY,previewOnly:true,
  ownerPolicyApproved:false,ownerIdentityVerified:false,
  actualSourceAuthorityVerified:false,firestoreEncodedSizeVerified:false,
  authenticatedCrudVerified:false,productionIamVerified:false,
  authorizedForImport:false,productionAuthorized:false,noCloudWrites:true
});

// Conservative *proposed* business key. Unknown characters/empty strings are
// rejected instead of guessed. Exact archived provider/number are retained.
function businessKey(c){
  if(typeof c.provider!=='string'||typeof c.number!=='string')return null;
  const provider=c.provider.trim().replace(/ +/g,' ').toUpperCase();
  const number=c.number.replace(/[ -]/g,'').toUpperCase();
  if(!/^[A-Z0-9][A-Z0-9 .&_-]{0,79}$/.test(provider)||
     !/^[A-Z0-9]{1,80}$/.test(number)||
     !/^[A-Za-z0-9 -]+$/.test(c.number))return null;
  return sha256([provider,number]);
}

function inspect(raw){
  const counts={cards:0,vehicles:0,invalidCardRows:0,invalidCardIds:0,
    duplicateCardIds:0,unsupportedBusinessKeys:0,duplicateBusinessKeys:0,
    unknownStatuses:0,malformedAssignments:0,exactVehicleMatches:0,
    foldedOnlyMatches:0,unassigned:0,unresolvedAssignments:0};
  const reasons=[];
  const denied=reason=>({report:summary([reason],counts)});
  if(!plain(raw)||!['vehicles','drivers','fuelCards','contacts'].every(k=>Array.isArray(raw[k])))
    return denied('INVALID_FOUR_ARRAY_SOURCE');
  if(raw.sealed===true||own(raw,'migrationSourceSha256'))
    return denied('ALREADY_MIGRATED_SOURCE_NOT_REVIEWABLE');
  counts.cards=raw.fuelCards.length;counts.vehicles=raw.vehicles.length;
  // Same full-source preflight, strict JSON and conservative size admission
  // as the existing migration tools. No underlying error details returned.
  const source=preflight(raw);
  if(!source.ok)return denied('INVALID_RICH_SOURCE');
  const vehicles=new Map(),plates=new Map();
  for(const v of raw.vehicles){
    const key=vehicleKey(v.rendszam);
    if(!key||key.length<4||vehicles.has(key))return denied('INVALID_CANONICAL_VEHICLE_SET');
    vehicles.set(key,v);plates.set(v.rendszam,key);
  }
  const ids=new Set(),claims=new Set(),rows=[];
  for(const [index,c] of raw.fuelCards.entries()){
    if(!plain(c)){counts.invalidCardRows++;continue;}
    if(!nonblank(c.id)||c.id.length>256){counts.invalidCardIds++;continue;}
    if(ids.has(c.id))counts.duplicateCardIds++;
    ids.add(c.id);
    // Exact source ID is opaque. Hash it for a path-safe synthetic identity;
    // never use the raw card number as a document ID.
    const stableId='card_'+sha256(c.id);
    const claim=businessKey(c);
    if(!claim)counts.unsupportedBusinessKeys++;
    else if(claims.has(claim))counts.duplicateBusinessKeys++;
    else claims.add(claim);
    if(!cardStatuses.has(c.status))counts.unknownStatuses++;
    if(typeof c.vehicle!=='string')counts.malformedAssignments++;
    else if(!c.vehicle.trim())counts.unassigned++;
    else if(plates.has(c.vehicle))counts.exactVehicleMatches++;
    else if(vehicles.has(vehicleKey(c.vehicle)))counts.foldedOnlyMatches++;
    else counts.unresolvedAssignments++;
    rows.push({index,c,stableId,claim});
  }
  for(const [k,reason] of [
    ['invalidCardRows','CARD_ROW_INVALID'],['invalidCardIds','CARD_ID_INVALID'],
    ['duplicateCardIds','CARD_ID_DUPLICATE'],['unsupportedBusinessKeys','CARD_IDENTITY_POLICY_UNSUPPORTED'],
    ['duplicateBusinessKeys','CARD_BUSINESS_KEY_DUPLICATE'],['unknownStatuses','CARD_STATUS_REQUIRES_POLICY'],
    ['malformedAssignments','CARD_ASSIGNMENT_MALFORMED']
  ])if(counts[k])reasons.push(reason);
  return {report:summary(reasons,counts),sourceSha256:source.sourceSha256,vehicles,rows};
}

export function inspectCardArchive(raw){
  try{return inspect(raw).report;}
  catch{return summary(['PRIVATE_CARD_SOURCE_INVALID']);}
}

/**
 * Review ALL cards against the whole unchanged source, even existing exact
 * assignments. Explicit null means intentionally unassigned, never a default.
 * A normalized plate match is only a diagnostic; no automatic repair.
 * All output records are PRIVATE local-only proposed data. No authentication
 * follows from reviewed:true. Original source payload preserved bytewise in
 * canonical JSON, with separate current assignment and immutable provenance.
 */
export function prepareReviewedCardArchive(raw,review){
  try{
    const v=inspect(raw);
    if(!v.report.ok)return v.report;
    const reject=reason=>summary([reason],v.report.counts);
    if(!exact(review,['sourceSha256','proposedPolicy','decisions'])||
       !hex(review.sourceSha256)||review.sourceSha256!==v.sourceSha256)
      return reject('CARD_REVIEW_SOURCE_PIN_MISMATCH');
    if(review.proposedPolicy!==PROPOSED_CARD_POLICY||!Array.isArray(review.decisions))
      return reject('CARD_REVIEW_POLICY_MISMATCH');
    const expected=new Map(v.rows.map(row=>[row.c.id,row]));
    const decisions=new Map();
    for(const d of review.decisions){
      if(!exact(d,['id','vehicleKey','reviewed'])||d.reviewed!==true||
        !expected.has(d.id)||decisions.has(d.id)||
        !(d.vehicleKey===null||typeof d.vehicleKey==='string'&&v.vehicles.has(d.vehicleKey)))
        return reject('CARD_REVIEW_ENTRY_DENIED');
      decisions.set(d.id,d);
    }
    if(decisions.size!==expected.size)return reject('CARD_REVIEW_INCOMPLETE');
    const records=v.rows.map(row=>{
      const d=decisions.get(row.c.id);
      return {
        stableCardId:row.stableId,revision:1,claimKey:row.claim,
        source:{sourceSha256:v.sourceSha256,sourceIndex:row.index,
          rowSha256:sha256(row.c),original:clone(row.c)},
        current:{payload:clone(row.c),vehicleKey:d.vehicleKey},
        lifecycle:'imported'
      };
    });
    const claims=records.map(r=>({claimKey:r.claimKey,stableCardId:r.stableCardId}));
    return {...v.report,allRowsExplicitlyReviewed:true,
      privatePreview:{records,claims},requiresSeparateCardDomain:true};
  }catch{return summary(['PRIVATE_CARD_REVIEW_INVALID']);}
}

// Safe CLI never serializes privatePreview, source digest or exception text.
export function runCardReview(argv=process.argv.slice(2)){
  try{
    const valid=argv.length===2||argv.length===4;
    if(!valid||argv[0]!=='--source'||(argv.length===4&&argv[2]!=='--review'))
      return summary(['CARD_REVIEW_ARGUMENTS_DENIED']);
    const raw=JSON.parse(readStrictPrivateUtf8File(argv[1],MAX_BYTES));
    if(argv.length===2)return inspectCardArchive(raw);
    const review=JSON.parse(readStrictPrivateUtf8File(argv[3],MAX_BYTES));
    const {privatePreview,...report}=prepareReviewedCardArchive(raw,review);
    return report;
  }catch{return summary(['PRIVATE_CARD_INPUT_DENIED']);}
}

if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const report=runCardReview();
  console.log(JSON.stringify(report));
  process.exitCode=report.ok?0:1;
}
