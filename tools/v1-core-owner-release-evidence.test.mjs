import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {assessScopedOwnerReleaseEvidence as assess} from './v1-core-owner-release-evidence.mjs';

const original=JSON.parse(readFileSync(new URL(
  '../docs/IMILE_CORE_OWNER_RELEASE_EVIDENCE_2026-12-07.json',
  import.meta.url),'utf8'));
const clone=()=>structuredClone(original);

test('Flotta+Depo solo-auditor manifest is structurally valid but permanently NOT a release GO',()=>{
  const r=assess(clone());
  assert.equal(r.contractValid,true,JSON.stringify(r.reasons));
  assert.equal(r.scope,'FLEET_DEPOT_DEVELOPER_CANDIDATE_ONLY');
  assert.equal(r.productionAuthorized,false);
  assert.equal(r.mainMergeAuthorized,false);
  assert.equal(r.codeQAAuthoritative,false);
  assert.equal(r.secondIndependentAuditPerformed,false);
  assert.equal(r.ownerExceptionAuthenticated,false);
  assert.ok(r.externalBlockers.includes('OWNER_MUST_APPROVE_SINGLE_AI_POLICY_CHANGE'));
  assert.ok(r.externalBlockers.includes('OWNER_CAPACITY_AND_STATUS_DECISIONS_NOT_AUTHENTICATED'));
  assert.ok(r.externalBlockers.length>=10);
});
test('narrowed Fleet+Depot must NOT be confused with full S1-S12 V1 or enabled reports',()=>{
  for(const mutation of [
    d=>{d.scope.kind='full-v1-desktop';},
    d=>{d.scope.fullV1Released=true;},
    d=>{d.scope.deferredModules=d.scope.deferredModules.filter(x=>x!=='ofd-monitoring');},
    d=>{d.scope.includedModules.push('excel-reports');},
    d=>{d.scope.includedModules.push('original-flotta');}
  ]){
    const d=clone();mutation(d);
    const r=assess(d);
    assert.equal(r.contractValid,false);
    assert.ok(r.reasons.includes('EXACT_NARROWED_SCOPE_NOT_DECLARED'));
    assert.equal(r.productionAuthorized,false);
  }
});
test('a single agent cannot label its own review independent or forge an external owner waiver',()=>{
  for(const mutation of [
    d=>{d.auditPolicy.independentSecondAuditPerformed=true;},
    d=>{d.auditPolicy.independentSecondAiAuditorAvailable=true;},
    d=>{d.auditPolicy.availableAiAuditor='Grok';},
    d=>{d.auditPolicy.singleAiSelfReviewIsNotIndependentSecondReview=false;},
    d=>{d.auditPolicy.ownerMustExplicitlyAcceptChangedReleasePolicy=false;}
  ]){
    const d=clone();mutation(d);
    const r=assess(d);
    assert.equal(r.contractValid,false);
    assert.ok(r.reasons.includes('SOLO_AUDITOR_POLICY_MALFORMED'));
  }
  const asserted=clone();asserted.auditPolicy.ownerApprovedSingleAiException=true;
  const r=assess(asserted);
  assert.equal(r.ownerExceptionAuthenticated,false);
  assert.equal(r.productionAuthorized,false);
});
test('self-asserted live evidence/CI cannot cause merge, deployment or passed gate',()=>{
  for(const mutation of [
    d=>{d.decision.status='GO';},
    d=>{d.decision.mainMergeAuthorized=true;},
    d=>{d.decision.productionDeploymentAuthorized=true;},
    d=>{d.decision.productionDeployPerformed=true;},
    d=>{d.decision.ownerExactShaReleaseApprovalRecorded=true;}
  ]){
    const d=clone();mutation(d);
    const r=assess(d);
    assert.equal(r.contractValid,false);
    assert.ok(r.reasons.includes('UNAUTHORIZED_RELEASE_STATE_REQUESTED'));
    assert.equal(r.productionAuthorized,false);
    assert.equal(r.mainMergeAuthorized,false);
  }
  const forged=clone();
  for(const k of Object.keys(forged.requiredOwnerEvidence))
    forged.requiredOwnerEvidence[k]=true;
  forged.auditPolicy.ownerApprovedSingleAiException=true;
  const r=assess(forged);
  assert.equal(r.contractValid,true);
  assert.equal(r.codeQAAuthoritative,false,'static JSON cannot authenticate GitHub Actions');
  assert.equal(r.ownerExceptionAuthenticated,false,'static JSON cannot authenticate owner identity');
  assert.equal(r.productionAuthorized,false,'all claimed gates in JSON still cannot authorize deployment');
});
test('missing owner evidence or fabricated CI claims must DENY and never print private data',()=>{
  const removed=clone();delete removed.requiredOwnerEvidence.actualProductionFirebaseUidIamAndRulesVerified;
  assert.ok(assess(removed).reasons.includes('OWNER_EVIDENCE_SCHEMA_INCOMPLETE'));
  const forged=clone();forged.developerCandidate.exactBaseCI.integratedJobsSuccessful=4;
  assert.ok(assess(forged).reasons.includes('CANDIDATE_EVIDENCE_NOT_VALID_OR_FALSE_DEPLOYABILITY'));
  const privateData=clone();privateData.untrustedPrivateSource='REAL_PHONE_PLATE_DA_CANARY';
  const r=assess(privateData);
  assert.equal(JSON.stringify(r).includes('REAL_PHONE_PLATE_DA_CANARY'),false);
});
