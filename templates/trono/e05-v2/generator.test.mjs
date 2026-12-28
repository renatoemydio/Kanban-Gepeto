import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as m from './generator.mjs';
import {createGlobalState,globalTransition,validate,globalReady} from '../../../engine/queue.mjs';
const c=JSON.parse(readFileSync(new URL('./catalog.json',import.meta.url)));
const hash=s=>createHash('sha1').update(s).digest('hex');
const now='2026-12-28T14:00:00Z',expiresAt='2026-12-28T15:00:00Z';
const options={instanceId:'SYN-ONLY',sessionRef:'SYN-SESSION',campaignRef:'SYN',sourceRevision:hash('source'),sourceAuthorizationRef:'SYN-AUTH',originalRef:'SYN-ORIGINAL'};
const evd=id=>({commit:hash('commit-'+id),path:'synthetic/'+id+'.json',blob:hash('blob-'+id)});
const clone=structuredClone;
const lot=(number,kind,positions,shards)=>({number,kind,positions,shards,requiresLotAcceptance:false,lotAcceptanceBasis:null});
const shard=(id,core,context,independenceProofRef=null)=>({id,core,context,scopeRef:'SYN-'+core.join('-'),independenceProofRef});
const manifest={sourceRef:'SYN-CP2',positions:[1,2,3,4],maxPositionsPerShard:2,lots:[lot(1,'ANALYSIS',[1,2],[shard('M001',[1,2],[3],'PROOF-A')]),lot(2,'ANALYSIS',[3,4],[shard('M001',[3,4],[2],'PROOF-B')]),lot(3,'IDENTITY_AUDIT',[1,2,3,4],[shard('M001',[1,2],[3]),shard('M002',[3,4],[2])])]};
function runner(x){
 let g=createGlobalState(2),b=x.state,n=0;
 const apply=(type,p={})=>{const r=globalTransition(g,b,{type,now,idempotencyKey:'SYN-EVT-'+(++n),expectedRevision:b.revision,expectedGlobalRevision:g.revision,...p});g=r.global;b=r.board;return r};
 const auth=id=>apply('AUTHORIZE',{taskId:id,authorization:{receiptId:'AUTH-'+id,scope:b.tasks[id].authorizationScope}});
 const reserve=id=>{let t=b.tasks[id],runId='RUN-'+id;auth(id);apply(t.executionMode==='MANUAL'?'RESERVE_MANUAL':'RESERVE',{taskId:id,runId,expiresAt});return runId};
 const attach=(id,runId)=>apply('ATTACH_CHAT',{taskId:id,runId,chatRef:'CHAT-'+id});
 const finish=(id)=>{let t=b.tasks[id],runId=reserve(id),evidence=evd(id);
  if(t.executionMode==='MANUAL')apply('HUMAN_RESULT',{taskId:id,runId,evidence,verified:true,verification:evidence,humanReceipt:{receiptId:'TECH-'+id,version:t.version,blob:evidence.blob,runId}});
  else{attach(id,runId);apply('RESULT',{taskId:id,runId,evidence});apply('VERIFY',{taskId:id,runId,verified:true,verification:evidence})}
  apply('RELEASE',{taskId:id,runId,proof:{...evidence,runId,outcome:'FINISHED'}});
  if(t.requiresAcceptance)apply('ACCEPT',{taskId:id,approval:{receiptId:'ACCEPT-'+id,version:t.version,blob:evidence.blob}});
 };
 return {apply,finish,reserve,attach,auth,get b(){return b},get g(){return g}}
}
function boot(){let x=m.generateInstance(c,options),r=runner(x);r.apply('ACTIVATE');r.apply('SATISFY_TRIGGER',{taskId:'CP1-01',trigger:'SESSION_SOURCE_READY',proof:evd('source')});return{x,r}}
test('76 operation types, exact mandatory gates and CP11 distinct',()=>{
 assert.equal(c.ops.length,76);assert.ok(m.validateCatalog(c));let x=m.generateInstance(c,options);assert.equal(Object.keys(x.contracts).length,74);assert.ok(m.validateInstance(c,x));assert.equal(x.state.status,'PAUSADO');
 assert.equal(Object.values(x.contracts).filter(t=>t.requiresAcceptance).length,10);
 assert.equal(x.contracts['CP11.A-01'].authorizationScope,'CP11_POST_CP10');
 assert.equal(x.contracts['CP10-04'].trigger,'CP10_PUBLICATION_PREFLIGHT_VERIFIED');
 assert.ok(Object.values(x.contracts).every(t=>['INSTANT','MANUAL'].includes(t.executionMode)&&!t.authorized));
 let alt=clone(c);alt.ops[0].executionMode='WORK';assert.throws(()=>m.validateCatalog(alt));
 assert.throws(()=>m.generateInstance(c,{...options,originalRef:null}));
 const f=m.generateInstance(c,{...options,includeManualFicha:true});assert.equal(Object.keys(f.contracts).length,79);assert.equal(f.contracts['FICHA-04'].executionMode,'MANUAL');
});
test('deferred source cannot activate, real copy proof needed',()=>{
 const d=m.generateInstance(c,{...options,sourceRevision:null,sourceAuthorizationRef:null,originalRef:null,deferredSource:true});const r=runner(d);assert.throws(()=>r.apply('ACTIVATE'));
 assert.throws(()=>m.materializeSource(c,d,{sourceRevision:hash('s'),authorizationRef:'AUTH'}));let x=m.materializeSource(c,d,{sourceRevision:hash('s'),authorizationRef:'AUTH',originalRef:'ORIG'});assert.equal(x.state.activationBlocked,false);assert.equal(x.state.status,'PAUSADO');
});
test('manifest rejects gaps, conflicting coverage, referential false independence, and convenience acceptance',()=>{
 assert.ok(m.validateCP3Manifest(manifest));for(const mutate of [
   a=>a.lots[0].shards[0].context=[],a=>a.lots[1].positions=[2,3],a=>a.lots.pop()&&a.lots.pop(),a=>a.lots[2].shards[0].independenceProofRef='FAKE',a=>a.lots[0].requiresLotAcceptance=true,a=>a.positions.push(6)
 ]){const a=clone(manifest);mutate(a);assert.throws(()=>m.validateCP3Manifest(a))}
 let a=clone(manifest);a.lots[0].requiresLotAcceptance=true;a.lots[0].lotAcceptanceBasis={kind:'MATERIAL_CHANGE',proofRef:'REAL-REF'};assert.ok(m.validateCP3Manifest(a))
});
test('real synthetic reducer gates live CP3 expansion, independent extraction, serial reconciliation and final coverage',()=>{
 let {x,r}=boot();assert.throws(()=>m.planLiveCP3Expansion(c,x.manifest,r.b,manifest));
 for(const id of ['CP1-01','CP1-02','CP1-03','CP1-04','CP2-01','CP2-02','CP2-03','CP2-04','CP3-MANIFEST'])r.finish(id);
 const prev=clone(r.b.tasks['CP2-04']),a=m.planLiveCP3Expansion(c,x.manifest,r.b,manifest);assert.equal(Object.keys(a.additions).length,23);
 assert.deepEqual(a.additions['CP3-B02-L02-M001'].dependsOn,['CP3-MANIFEST']);
 assert.ok(a.additions['CP3-B02-L04'].dependsOn.includes('CP3-B01-L12'));
 assert.ok(a.additions['CP3-B03-L02-M001'].dependsOn.includes('CP3-B02-L12'));
 assert.equal(a.additions['CP3-B01-L09'].requiresAcceptance,false);
 assert.equal(a.additions['CP3-B01-L05'].executionMode,'MANUAL');
 r.apply('EXTEND_PLAN',{additions:a.additions,dependencyUpdates:a.dependencyUpdates,proof:evd('plan'),authorization:{receiptId:'AUTH-PLAN',scope:'PLAN_EXPANSION'}});
 assert.ok(validate(r.b));assert.deepEqual(r.b.tasks['CP2-04'],prev);assert.equal(r.b.tasks['CP3-04'].triggerSatisfied,false);
 assert.throws(()=>m.planLiveCP3Expansion(c,a.manifest,r.b,manifest));assert.throws(()=>m.planLiveCP3Expansion(c,x.manifest,r.b,manifest));
 for(const id of ['CP3-B01-L02-M001','CP3-B02-L02-M001'])r.auth(id);
 assert.ok(globalReady(r.g,r.b,now).includes('CP3-B01-L02-M001'));assert.ok(globalReady(r.g,r.b,now).includes('CP3-B02-L02-M001'));
});
test('declarative contract false is normal; real reservation, attach, version, lease and CAS proof are mandatory',()=>{
 let {x,r}=boot(),id='CP1-01',runId=r.reserve(id),chatRef='CHAT-'+id;
 const input=()=>({state:r.b,registry:r.g,contract:x.contracts[id],taskId:id,runId,chatRef,now,casProof:{head:hash('head'),boardBlob:hash('board'),globalBlob:hash('global'),contractBlob:hash('contract')},expectedRevision:r.b.revision,expectedGlobalRevision:r.g.revision});
 assert.throws(()=>m.prepareDispatchEnvelope(input()));r.attach(id,runId);
 assert.equal(m.prepareDispatchEnvelope(input()).permitNewDispatch,false);assert.equal(x.contracts[id].authorized,false);
 assert.throws(()=>m.prepareDispatchEnvelope({...input(),expectedGlobalRevision:0}));
 assert.throws(()=>m.prepareDispatchEnvelope({...input(),now:expiresAt}));
 assert.throws(()=>m.prepareDispatchEnvelope({...input(),contract:{...input().contract,version:'3'}}));
 assert.equal(m.archiveEligible(r.b.tasks[id]),false);
 const evidence=evd(id);r.apply('RESULT',{taskId:id,runId,evidence});r.apply('VERIFY',{taskId:id,runId,verified:true,verification:evidence});assert.equal(m.archiveEligible(r.b.tasks[id]),false);
 r.apply('RELEASE',{taskId:id,runId,proof:{...evidence,runId,outcome:'FINISHED'}});assert.equal(m.archiveEligible(r.b.tasks[id]),true);
});
test('safe unit decomposition requires context and proof; no effect/retry from uncertainty',()=>{
 assert.throws(()=>m.generateInstance(c,{...options,parallelUnits:{'CP10-04':[{unitRef:'U'}]}}));
 assert.throws(()=>m.generateInstance(c,{...options,parallelUnits:{'CP1-02':[{unitRef:'U',scopeRef:'S',sourceRef:'R',contextRef:'C'}]}}));
 const x=m.generateInstance(c,{...options,parallelUnits:{'CP1-02':[{unitRef:'U',scopeRef:'S',sourceRef:'R',contextRef:'C',independenceProofRef:'P'}]}});assert.equal(Object.keys(x.contracts).length,75);
 for(const observed of ['CONFIRMADO','REJEITADO_SEM_EFEITO','INCERTO']){const d=m.recoveryDisposition({observed,proofRef:'P'});assert.equal(d.automaticRetry,false);assert.equal(d.repeatEffect,false);assert.equal(d.deleteChat,false)}
});
