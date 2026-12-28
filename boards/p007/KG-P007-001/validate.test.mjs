import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validate,globalTransition,globalReady,globalManualReady,createGlobalState} from '../../../engine/queue.mjs';
import {planExpansion} from './expand.mjs';
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const m=read('./manifesto.json'), b=read('./estado.json');
const expected={A:8,B:21,C:22,D:54,E:18,F:8};
const ids=Object.entries(expected).flatMap(([p,n])=>Array.from({length:n},(_,i)=>p+String(i+1).padStart(2,'0')));
const now='2000-01-01T00:00:00Z',proof={commit:'synthetic-public',path:'synthetic.json',blob:'synthetic-public'};
const g=createGlobalState(2);
test('131 unique anchors and exact gates, no cycles',()=>{
 assert.equal(m.initialAnchorCount,131);assert.deepEqual(m.phaseCounts,expected);assert.ok(validate(b));
 assert.equal(new Set(ids).size,131);
 let p=null;
 for(const [phase,n] of Object.entries(expected)){
  for(let i=1;i<=n;i++){const id=phase+String(i).padStart(2,'0');let t=read('./tarefas/'+id+'.json');assert.equal(t.id,id);assert.ok(b.tasks[id]);
   if(p)assert.ok(t.dependsOn.includes(p));assert.ok(t.references.every(r=>r.startsWith('PRIVATE_MAPPING:')));
   assert.ok(t.scope.read.every(r=>r.startsWith('PRIVATE_MAPPING:')));assert.equal(t.authorized,false);
   assert.ok(t.contractPath==='tarefas/'+id+'.json');assert.equal(t.status,'PLANEJADA');assert.ok(['INSTANT','MANUAL'].includes(t.executionMode));
   assert.ok(!JSON.stringify(t).includes('https://'));assert.ok(!/[0-9a-f]{40,64}/i.test(JSON.stringify(t)));
   if(b.revision===0)assert.deepEqual(t,b.tasks[id]);
  }p=m.gates[phase];assert.ok(read('./tarefas/'+p+'.json').requiresAcceptance);
 }
});
test('initial state is inactive, no automation and cannot activate',()=>{
 if(b.revision!==0)return;
 assert.equal(b.status,'PAUSADO');assert.equal(b.activationBlocked,true);assert.equal(b.scheduleRef,null);assert.equal(b.coordinatorLease,null);assert.deepEqual(b.eventReceipts,{});assert.equal(m.schedule.automationId,null);
 assert.equal(Object.keys(b.tasks).length,131);assert.equal(Object.values(b.tasks).filter(x=>x.executionMode==='INSTANT').length,85);
 assert.deepEqual(globalReady(g,b,now),[]);assert.deepEqual(globalManualReady(g,b,now),[]);
 assert.throws(()=>globalTransition(g,b,{type:'ACTIVATE',now,idempotencyKey:'SYN',expectedRevision:0,expectedGlobalRevision:0}),/activation blocked/);
});
test('expansion rejects unproved planner, accepts pure synthetic proof and extends only gate',()=>{
 if(b.revision!==0)return;
 const args={state:b,registry:g,plannerId:'B04',gateId:'B21',units:[{id:'B04-X001',scopeRef:'PRIVATE_MAPPING:KG-P007-001:B04-X001:CONTRACT',independenceProofRef:'PRIVATE_MAPPING:KG-P007-001:B04-X001:INDEPENDENCE',mode:'INSTANT'}],authorization:{receiptId:'SYN-AUTH',scope:'PLAN_EXPANSION'},proof};
 assert.throws(()=>planExpansion(args));
 let s=structuredClone(b);s.activationBlocked=false;s.status='ATIVO';let p=s.tasks.B04;
 // Synthetic proof shape only; no operational data/leases or real writer.
 Object.assign(p,{status:'CONCLUIDA',authorized:true,runId:'SYN-RUN',releasedRunId:'SYN-RUN',evidence:proof,verification:proof,releaseProof:{...proof,runId:'SYN-RUN',outcome:'FINISHED'}});
 const delta=planExpansion({...args,state:s});assert.deepEqual(Object.keys(delta.additions),['B04-X001']);assert.ok(delta.dependencyUpdates.B21.includes('B04-X001'));
 const result=globalTransition(g,s,{type:'EXTEND_PLAN',now,idempotencyKey:'SYN-EXT',expectedRevision:s.revision,expectedGlobalRevision:g.revision,...delta});
 assert.equal(result.board.tasks['B04-X001'].authorized,false);assert.ok(validate(result.board));assert.equal(Object.keys(result.global.leases).length,0);
 assert.throws(()=>planExpansion({...args,state:s,units:[{...args.units[0],scopeRef:'https://private.example'}]}));
 assert.throws(()=>planExpansion({...args,state:s,gateId:'C22'}));
});
