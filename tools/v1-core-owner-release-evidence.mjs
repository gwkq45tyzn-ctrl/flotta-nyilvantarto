/**
 * V1 Flotta+Depo owner-only handoff evidence. This is NOT a deploy/merge
 * permission check. A single assistant cannot impersonate an independent
 * second auditor; legacy #83 full-V1 S1..S12 still blocks without a separately
 * approved owner change of policy and all real production evidence.
 *
 * This checker deliberately refuses ALL production authorization even if a
 * local JSON file claims approval. Actual owner identity, IAM and deployed
 * artifacts must be independently verified by an authorized operator.
 */
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';

const OWN=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const OBJECT=o=>o!==null&&typeof o==='object'&&!Array.isArray(o);
const EXPECTED_CORE=Object.freeze([
  'original-flotta','depo-capacity','shared-driver-and-vehicle-master',
  'common-auth-and-restricted-rules'
]);
const EXPECTED_DEFERRED=Object.freeze([
  'in-hub-inventory','ofd-monitoring','excel-reports','attendance-pwa',
  'courier-self-service-auth','photo-upload'
]);
const EXTERNAL_OWNER_FLAGS=Object.freeze([
  'independentlyRestorablePrivateBackupVerified',
  'originalBrowserPendingWritesReconciled',
  'deployedLegacyAppsScriptWritersAndTriggersInventoried',
  'actualProductionFirebaseUidIamAndRulesVerified',
  'ownerRootAndCurrentSignedRevocationsAuthenticated',
  'privilegedImporterCannotAlterVerifierConfigOrCheckpointDemonstrated',
  'monotonicRecoveryAndOldDeploymentRevocationProven',
  'currentSourceSignerAndFirestoreSizeVerified',
  'fuelCardMutableModelApprovedAndTested',
  'exactDeployedArtifactAndRulesReadbackVerified',
  'originalOperationalFunctionalityParityAccepted'
]);
const HEX40=/^[a-f0-9]{40}$/;
const sameList=(a,expected)=>Array.isArray(a)&&a.length===expected.length&&
  new Set(a).size===expected.length&&expected.every(x=>a.includes(x));

export function assessScopedOwnerReleaseEvidence(doc){
  const faults=[],blockers=[];
  if(!OBJECT(doc)||doc.schema!=='imile-v1-fleet-depot-owner-release-evidence-1')
    return {contractValid:false,scope:'UNKNOWN',productionAuthorized:false,
      codeQAAuthoritative:false,reasons:['INVALID_SCOPE_RELEASE_EVIDENCE'],
      externalBlockers:[]};
  const scope=doc.scope;
  if(!OBJECT(scope)||scope.kind!=='fleet-depot-core-only'||
     scope.fullV1Released!==false||
     !sameList(scope.includedModules,EXPECTED_CORE)||
     !sameList(scope.deferredModules,EXPECTED_DEFERRED))
    faults.push('EXACT_NARROWED_SCOPE_NOT_DECLARED');
  const code=doc.developerCandidate;
  if(!OBJECT(code)||!HEX40.test(code.verifiedBaseSha||'')||
     !OBJECT(code.exactBaseCI)||
     !Number.isSafeInteger(code.exactBaseCI.integratedRunId)||
     code.exactBaseCI.integratedRunId<1||
     code.exactBaseCI.integratedJobsRequired!==5||
     code.exactBaseCI.integratedJobsSuccessful!==5||
     code.codeChangesReviewedInDraftOnly!==true||
     code.qaArtifactIsProductionDeployable!==false||
     code.mainIntegrationVerified!==false)
    faults.push('CANDIDATE_EVIDENCE_NOT_VALID_OR_FALSE_DEPLOYABILITY');
  const policy=doc.auditPolicy;
  if(!OBJECT(policy)||policy.availableAiAuditor!=='ChatGPT'||
     policy.independentSecondAiAuditorAvailable!==false||
     policy.independentSecondAuditPerformed!==false||
     policy.ownerMustExplicitlyAcceptChangedReleasePolicy!==true||
     policy.singleAiSelfReviewIsNotIndependentSecondReview!==true||
     typeof policy.ownerApprovedSingleAiException!=='boolean')
    faults.push('SOLO_AUDITOR_POLICY_MALFORMED');
  if(policy?.ownerApprovedSingleAiException!==true)
    blockers.push('OWNER_MUST_APPROVE_SINGLE_AI_POLICY_CHANGE');
  // No string value, field name, local SHA, or PII is printed in a denial.
  const owner=doc.requiredOwnerEvidence;
  if(!OBJECT(owner)||Object.keys(owner).length!==EXTERNAL_OWNER_FLAGS.length||
     EXTERNAL_OWNER_FLAGS.some(k=>!OWN(owner,k)||typeof owner[k]!=='boolean'))
    faults.push('OWNER_EVIDENCE_SCHEMA_INCOMPLETE');
  else for(const key of EXTERNAL_OWNER_FLAGS)
    if(owner[key]!==true)blockers.push('OWNER_EVIDENCE_MISSING:'+key);
  const observed=doc.observedPrivateData;
  if(!OBJECT(observed)||!OBJECT(observed.fourArrayStructureCountOnly)||
     ['drivers','vehicles','fuelCards','contacts'].some(k=>
       !Number.isSafeInteger(observed.fourArrayStructureCountOnly[k])||
       observed.fourArrayStructureCountOnly[k]<0)||
     observed.privateBackupContentsIntegrityPreviouslyChecked!==true||
     observed.currentLiveReadbackStableAtObservation!==true||
     observed.liveSourceAuthorityAndLegacyWriterFreezeVerified!==false||
     observed.allActiveCapacitiesOwnerApproved!==false||
     observed.allUnknownDriverStatusesOwnerApproved!==false)
    faults.push('PRIVATE_SOURCE_EVIDENCE_SCOPE_MISSTATED');
  else blockers.push('OWNER_CAPACITY_AND_STATUS_DECISIONS_NOT_AUTHENTICATED');
  const decision=doc.decision;
  if(!OBJECT(decision)||decision.status!=='BLOCKED'||
     decision.mainMergeAuthorized!==false||
     decision.productionDeploymentAuthorized!==false||
     decision.ownerExactShaReleaseApprovalRecorded!==false||
     decision.productionDeployPerformed!==false)
    faults.push('UNAUTHORIZED_RELEASE_STATE_REQUESTED');
  return {
    contractValid:faults.length===0,
    scope:'FLEET_DEPOT_DEVELOPER_CANDIDATE_ONLY',
    sourceBaseShaFormatValid:Boolean(code&&HEX40.test(code.verifiedBaseSha||'')),
    // The local file can only ASSERT CI numbers; only actual GitHub logs
    // authorize a human claim that it ran on this exact source.
    codeQAAuthoritative:false,
    secondIndependentAuditPerformed:false,
    ownerExceptionAuthenticated:false,
    productionAuthorized:false,
    mainMergeAuthorized:false,
    externalBlockers:blockers,
    reasons:faults
  };
}
function main(){
  try{
    const root=resolve(fileURLToPath(new URL('../',import.meta.url)));
    const input=JSON.parse(readFileSync(resolve(root,
      'docs/IMILE_CORE_OWNER_RELEASE_EVIDENCE_2026-12-07.json'),'utf8'));
    const result=assessScopedOwnerReleaseEvidence(input);
    if(!result.contractValid||result.productionAuthorized||
       result.mainMergeAuthorized||result.externalBlockers.length<3)
      throw Error('CORE_OWNER_RELEASE_FAIL_CLOSED');
    console.log(JSON.stringify({contractValid:true,
      scope:result.scope,
      productionAuthorized:false,
      mainMergeAuthorized:false,
      ownerEvidenceGaps:result.externalBlockers.length,
      requiresExplicitOwnerException:true,
      comment:'LOCAL_READ_ONLY_STRUCTURAL_CHECK_NOT_OWNER_APPROVAL'}));
  }catch{
    console.error('CORE_OWNER_RELEASE_EVIDENCE_DENIED');
    process.exitCode=2;
  }
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url)
  main();
