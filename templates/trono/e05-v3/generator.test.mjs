import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createGlobalState,globalTransition,globalReady,validate} from '../../../engine/queue.mjs';
import {policy,inputFromCP2,buildSourcePlan,makeInstance,expand,materializePlanAuthorization,verifyExtraction,hydrateExtraction,reviewBatches,planCausalComponents} from './generator.mjs';
const sha=(s,a='sha256')=>createHash(a).update(s).digest('hex');
const source=(n,body=i=>'Mensagem '+i+' '+('x'.repeat(650)))=>({sourceRef:'SYN-CP2',sourceSha256:sha('source-'+n),indexSha256:sha('index-'+n),messages:Array.from({length:n},(_,i)=>{let text=body(i+1);return {position:i+1,t:'T-'+(i+1),text,sha256:sha(text),contextPositions:i+1===n&&n>2?[1]:[]}})});
const opts={instanceId:'SYN-V3',sessionRef:'SES-999999',campaignRef:'SYN',sourceRevision:sha('rev','sha1'),sourceAuthorizationRef:'SYN-AUTH',originalRef:'SYN-ORIG'};
const planAuth=(p,input)=>materializePlanAuthorization({sourcePlan:p,sourceInput:input,session:'SES-999999',cp2:{index_sha256:input.indexSha256,source_sha256:input.sourceSha256,approved_commit:sha('cp2','sha1')},decisionEvidenceSha256:sha('synthetic decision'),plannerSha256:sha('synthetic planner'),approvedBy:'renatoemydio'});
const now='2026-12-30T12:00:00Z',expiresAt='2026-12-30T12:20:00Z';
function boot(){
 let x=makeInstance(opts,{ceiling:16,capacityRef:"SYN-CAP-16"}),b=x.initial.state,g=createGlobalState(16),n=0;
 const apply=(type,p={})=>{const r=globalTransition(g,b,{type,now,idempotencyKey:'SYN-EVT-'+(++n),expectedRevision:b.revision,expectedGlobalRevision:g.revision,...p});g=r.global;b=r.board;return r};
 const evidence=id=>({commit:sha('commit-'+id,'sha1'),path:'synthetic/'+id+'.json',blob:sha('blob-'+id,'sha1')});
 const auth=id=>apply('AUTHORIZE',{taskId:id,authorization:{receiptId:'AUTH-'+id,scope:b.tasks[id].authorizationScope}});
 const finish=id=>{let t=b.tasks[id],runId='RUN-'+id,ev=evidence(id);auth(id);apply(t.executionMode==='MANUAL'?'RESERVE_MANUAL':'RESERVE',{taskId:id,runId,expiresAt});if(t.executionMode==='MANUAL')apply('HUMAN_RESULT',{taskId:id,runId,evidence:ev,verified:true,verification:ev,humanReceipt:{receiptId:'TECH-'+id,version:t.version,blob:ev.blob,runId}});else{apply('ATTACH_CHAT',{taskId:id,runId,chatRef:'CHAT-'+id});apply('RESULT',{taskId:id,runId,evidence:ev});apply('VERIFY',{taskId:id,runId,verified:true,verification:ev})}apply('RELEASE',{taskId:id,runId,proof:{...ev,runId,outcome:'FINISHED'}});if(t.requiresAcceptance)apply('ACCEPT',{taskId:id,approval:{receiptId:'ACCEPT-'+id,version:t.version,blob:ev.blob}})};
 apply('ACTIVATE');apply('SATISFY_TRIGGER',{taskId:'CP1-01',trigger:'SESSION_SOURCE_READY',proof:evidence('source')});return {x,apply,auth,finish,evidence,get b(){return b},get g(){return g}};
}
function ready(){const r=boot();for(const id of ['CP1-01','CP1-02','CP1-03','CP1-04','CP2-01','CP2-02','CP2-03','CP2-04','CP3-MANIFEST'])r.finish(id);return r}
for(const n of [1,143,200,400,1000]){
 test('coverage and bounded read plan '+n,()=>{
  const input=source(n),p=buildSourcePlan(input),analysis=p.manifest.lots.filter(l=>l.kind==='ANALYSIS');
  assert.deepEqual(analysis.flatMap(l=>l.positions),input.messages.map(m=>m.position));
  assert.equal(analysis.flatMap(l=>l.shards).length,Math.ceil(n/10));
  assert.equal(p.manifest.lots.length,analysis.length+3);
  assert.ok(Object.values(p.scopes).every(s=>s.core.length<=(s.kind==="ANALYSIS"?policy.maxCorePositions:policy.maxReferencePositions)&&s.context.reduce((x,c)=>x+c.end-c.start,0)<=policy.maxContextBytes));
  assert.ok(!JSON.stringify(p).includes('Mensagem '));
 });
}
test('oversized UTF8 messages have byte-exact fragments and central position remains one',()=>{
 const input=source(5,i=>i===3?'🎲'.repeat(25001):'short '+i);
 const p=buildSourcePlan(input),sc=Object.values(p.scopes).find(s=>s.kind==='ANALYSIS'&&s.core.some(r=>r.position===3)),r=sc.core[0],b=Buffer.from(input.messages[2].text);
 assert.equal(sc.core.length,1);assert.ok(r.fragments.length>4);assert.equal(r.fragments.at(-1).end,b.length);assert.ok(r.fragments.every((f,i)=>f.start===(i?r.fragments[i-1].end:0)&&f.end-f.start<=policy.maxCoreBytes&&sha(b.subarray(f.start,f.end))===f.sha256&&Buffer.from(b.subarray(f.start,f.end).toString('utf8')).equals(b.subarray(f.start,f.end))));
 const runner=ready(),p2=expand(runner.x,runner.b,p,input,'SYN-ADOPTION',planAuth(p,input));const ex=Object.values(p2.additions).find(t=>t.id.endsWith('L02-M002')&&t.scope?.core?.includes(3)&&t.scope?.kind==='ANALYSIS');assert.ok(ex.dependsOn.every(id=>p2.additions[id].scope.centralCoverage===false));
 assert.equal(ex.dependsOn.length,r.fragments.length);
});
test('all local read shards eligible, serial protected reconciliation, ref lanes preserve prior receipt',()=>{
 const input=source(400),p=buildSourcePlan(input),r=ready(),result=expand(r.x,r.b,p,input,'SYN-ADOPTION',planAuth(p,input));
 const local=Object.values(result.additions).filter(t=>/L02-M\d+$/.test(t.id)&&t.scope.kind==='ANALYSIS');
 assert.equal(local.length,40);assert.ok(local.every(t=>JSON.stringify(t.dependsOn)===JSON.stringify(['CP3-MANIFEST'])&&t.executionMode==='INSTANT'));
 assert.ok(result.additions['CP3-B02-L04'].dependsOn.includes('CP3-B01-L12'));
 assert.equal(result.additions['CP3-B01-L05'].authorizationScope,'CP3_V3_PLAN_AUTHORIZED');assert.equal(result.additions['CP3-B01-L10'].authorizationScope,'CP3_V3_TECHNICAL_VERIFIED_PACKAGE');assert.equal(r.b.tasks['CP3-04'].requiresAcceptance,true);
 assert.ok(Object.values(result.additions).filter(t=>t.mode==='write').every(t=>t.executionMode==='MANUAL'&&t.lockKeys.length>0));
 assert.ok(Object.values(result.additions).filter(t=>t.scope?.kind==='RECONCILIATION'&&/L02-M/.test(t.id)).every(t=>t.dependsOn.includes('CP3-B07-L12')));
 r.apply('EXTEND_PLAN',{additions:result.additions,dependencyUpdates:result.dependencyUpdates,proof:r.evidence('plan'),authorization:{receiptId:'AUTH-PLAN',scope:'PLAN_EXPANSION'}});
 assert.ok(validate(r.b));for(const t of local)r.auth(t.id);assert.equal(globalReady(r.g,r.b,now).filter(id=>local.some(t=>t.id===id)).length,16);assert.equal(r.b.tasks['CP3-04'].triggerSatisfied,false);
 assert.throws(()=>expand(r.x,r.b,p,input,'SYN-ADOPTION',planAuth(p,input)));
});
test('source and approval fails closed',()=>{
 const input=source(9),p=buildSourcePlan(input),r=ready(),bad=structuredClone(input);bad.messages[1].text+='x';
 assert.throws(()=>buildSourcePlan(bad));assert.throws(()=>expand(r.x,r.b,p,input,null));
 assert.throws(()=>expand(r.x,r.b,{...p,analysisLots:99},input,'SYN-ADOPTION'));
 assert.throws(()=>expand(boot().x,boot().b,p,input,'SYN-ADOPTION'));
});
test('deterministic verification rejects duplicate and false coverage, no effects, review buckets exact',()=>{
 const input=source(3),p=buildSourcePlan(input),scope=Object.values(p.scopes)[0];
 const rows=scope.core.map(x=>({position:x.position,t:x.t,sourceSha256:x.sha256,reason:'Sem ocorrência confirmada',disposition:'NO_OCCURRENCE',candidates:[]}));
 assert.deepEqual(verifyExtraction({scope,messages:input.messages,records:rows}),{positions:3,candidates:0,semanticVerified:false,globalCausalityResolved:false});
 assert.throws(()=>verifyExtraction({scope,messages:input.messages,records:[rows[0],rows[0],rows[2]]}));
 const wrong=structuredClone(rows);wrong[0].t='T-999';assert.throws(()=>verifyExtraction({scope,messages:input.messages,records:wrong}));
 wrong[0]=structuredClone(rows[0]);wrong[0].disposition='CANDIDATES';wrong[0].candidates=[{id:'I-1',kind:'FACT',evidence:'literal',links:[],effectApplied:false}];assert.throws(()=>verifyExtraction({scope,messages:input.messages,records:wrong}));
 const ids=Array.from({length:75},(_,i)=>'C-'+i);assert.deepEqual(reviewBatches(ids).map(a=>a.length),[25,25,25]);assert.deepEqual(reviewBatches(ids).flat(),ids);
});



test('approved CP2 bytes, exact offsets and exact quotations are checked independently',()=>{
 const text='Mensagem 🎲 aqui',raw=Buffer.from(text),digest=sha(raw);
 const row={position:1,code:'T-000001',byte_start:0,byte_end_exclusive:raw.length,original_byte_start:0,original_byte_end_exclusive:raw.length,message_sha256:digest,original_message_sha256:digest};
 const idx=Buffer.from(JSON.stringify({sha256:digest,preamble:[0,0],footer:[raw.length,raw.length],messages:[row]}));
 const input=inputFromCP2({sourceRef:'SYN',indexBytes:idx,originalBytes:raw,approvedIndexSha256:sha(idx),approvedSourceSha256:digest});
 const p=buildSourcePlan(input),scope=Object.values(p.scopes)[0];
 const records=[{position:1,t:'T-000001',sourceSha256:digest,reason:'candidato',disposition:'CANDIDATES',candidates:[{id:'C-1',kind:'FACT',evidence:{start:0,end:8,quote:'Mensagem'},links:[],effectApplied:false}]}];
 assert.equal(verifyExtraction({scope,records,messages:input.messages}).candidates,1);
 records[0].candidates[0].evidence.quote='Incorreto';assert.throws(()=>verifyExtraction({scope,records,messages:input.messages}));
 assert.throws(()=>inputFromCP2({sourceRef:'SYN',indexBytes:idx,originalBytes:Buffer.from('alterado'),approvedIndexSha256:sha(idx),approvedSourceSha256:digest}));
});

test('related candidates stay sequential if too large; independent components can read concurrently; unresolved retained',()=>{
 const items=Array.from({length:75},(_,i)=>({id:'A-'+i,causalKeys:['same-cause'],unresolved:i===4?['missing-reference']:[]}));
 items.push({id:'B-1',causalKeys:['other-cause'],unresolved:[]});
 const p=planCausalComponents(items);
 assert.deepEqual(p.units.map(x=>x.candidateIds.length),[25,25,25,1]);
 assert.deepEqual(p.units.map(x=>x.dependsOn.length),[0,1,1,0]);
 assert.deepEqual(p.unresolved,['missing-reference']);assert.ok(p.units.every(x=>!x.mayFinalize));assert.ok(p.requiresFinalCrossComponentReconciliation);
});

test('hydrate exact literal offsets, record repairs, reject ambiguity, false hash and effects',()=>{
 const input=source(2,i=>i===1?'Ação literal única':'repete repete'),s=Object.values(buildSourcePlan(input).scopes)[0];
 const rows=[{position:1,disposition:'CANDIDATE',reason:'declared',candidates:[{id:'P1',kind:'FACT',quote:'Ação',links:[],effectApplied:false}]},{position:2,disposition:'NO_OCCURRENCE',reason:'metadata',candidates:[]}];
 const h=hydrateExtraction({scope:s,records:rows,messages:input.messages});assert.equal(h.records[0].candidates[0].evidence.end,Buffer.from('Ação').length);assert.equal(h.proof.positions,2);assert.equal(h.semanticVerified,false);assert.ok(h.repairs.length>0);
 const bad=structuredClone(rows);bad[0].sourceSha256='0'.repeat(64);assert.throws(()=>hydrateExtraction({scope:s,records:bad,messages:input.messages}));
 bad[0]=structuredClone(rows[0]);bad[0].candidates[0].quote='absent';assert.throws(()=>hydrateExtraction({scope:s,records:bad,messages:input.messages}));
 bad[0]=structuredClone(rows[0]);bad[0].candidates[0].effectApplied=true;assert.throws(()=>hydrateExtraction({scope:s,records:bad,messages:input.messages}));
 bad[0]=structuredClone(rows[0]);bad[1]={position:2,disposition:'CANDIDATES',reason:'ambiguous',candidates:[{id:'P2',kind:'FACT',quote:'repete',links:[],effectApplied:false}]};assert.throws(()=>hydrateExtraction({scope:s,records:bad,messages:input.messages}));
});