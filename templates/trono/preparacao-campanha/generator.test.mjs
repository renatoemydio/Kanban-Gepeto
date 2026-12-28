import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as lib from './generator.mjs';
import * as motor from '../../../engine/queue.mjs';
const c=JSON.parse(readFileSync(new URL('./catalog.json',import.meta.url),'utf8'));
const k=JSON.parse(readFileSync(new URL('../preparacao-v72/catalog.json',import.meta.url),'utf8'));
const source={sourceRevision:'1'.repeat(40),mandateRef:'SYN-MANDATO',authorizationRef:'SYN-AUTH'};
const proof={commit:'2'.repeat(40),path:'provas/sintetico.json',blob:'3'.repeat(40)};
const authorization={receiptId:'SYN-AUTH-EXPANSION',scope:'PLAN_EXPANSION'};
const now='2026-01-01T00:00:00Z';
function complete(b,id,human=false){const t=b.tasks[id];Object.assign(t,{status:'CONCLUIDA',authorized:true,evidence:proof,verification:proof,...(human?{humanReceipt:{receiptId:'SYN-HUMAN',version:t.version,blob:proof.blob}}:{runId:'SYN-RUN-'+id,releasedRunId:'SYN-RUN-'+id})})}
function board(mode='AUDITORIA'){const p=lib.generate(c,k,{instanceId:'SYN-CAMP',mode,scopeRef:'SYN-SCOPE'});return lib.materializeCampaignInstance(c,k,p,source).state}
function extend(b,extension){return motor.globalTransition(motor.createGlobalState(),b,{type:'EXTEND_PLAN',now,idempotencyKey:'SYN-EXP',expectedRevision:b.revision,expectedGlobalRevision:0,...extension}).board}
const allU=k.ops.filter(x=>/^U/.test(x.id)).map(x=>x.id);
const unit=(id,kind='RECORTE',ops=['U01','U06','U10','U11','U12'])=>({id,kind,pathRef:'SYN-PREFIX-'+id,dependsOn:[],ops,omitted:allU.filter(x=>!ops.includes(x)).map(id=>({id,disposition:'REUSO_VERIFICADO',proofRef:'SYN-REUSE-'+id})),gapProofRef:'SYN-LACUNA'});
test('modelo pausado: 13 âncoras e auditoria sem escrita',()=>{
 assert(lib.validateCatalog(c,k));const p=lib.generate(c,k,{instanceId:'SYN-CAMP'});
 assert.equal(p.taskCount,13);assert.equal(p.mode,'AUDITORIA');assert.deepEqual(lib.runnable(p),[]);
 assert(Object.values(p.tasks).every(t=>!t.authorized&&t.mode!=='write'));
 const m=lib.materializeCampaignInstance(c,k,p,source);assert(motor.validate(m.state));assert.equal(m.state.maxParallel,2);assert.equal(m.state.scheduleRef,null);assert.equal(m.state.tasks.C00.triggerSatisfied,false);
 const a=clone(m.state);a.status='ATIVO';a.tasks.C00.authorized=true;assert.deepEqual(motor.ready(a,now),[]);a.tasks.C00.triggerSatisfied=true;assert.deepEqual(motor.ready(a,now),['C00']);
});
const clone=x=>JSON.parse(JSON.stringify(x));
test('materialização rejeita alteração, SHA zero, produção sem recorte e dados extras',()=>{
 const p=lib.generate(c,k,{instanceId:'SYN-CAMP'});const bad=clone(p);bad.tasks.C00.authorized=true;
 assert.throws(()=>lib.materializeCampaignInstance(c,k,bad,source));assert.throws(()=>lib.materializeCampaignInstance(c,k,p,{...source,sourceRevision:'0'.repeat(40)}));
 assert.throws(()=>lib.generate(c,k,{instanceId:'SYN-CAMP',mode:'REVISAO'}));
 assert.throws(()=>lib.generate(c,k,{instanceId:'SYN-CAMP',session:'foo'}));
});
test('cadência: 3 triagem, 5 devida, duplicata não infla, pendência temporal não autoriza ato',()=>{
 const rows=[1,2,3,4,5].map(j=>({sessionRef:'SYN-S'+j,closureProofRef:'SYN-CP10-'+j,continuity:'CONCLUIDA'}));
 const input={baselineRef:'SYN-P5',closedSessions:rows.slice(0,2),triggers:[]};assert.equal(lib.evaluateCadence(c,k,input).phase,'AGUARDAR');
 assert.equal(lib.evaluateCadence(c,k,{...input,closedSessions:rows.slice(0,3)}).phase,'TRIAGEM');
 let r=lib.evaluateCadence(c,k,{...input,closedSessions:[...rows,rows[4]]});assert.equal(r.closedCount,5);assert.equal(r.phase,'REVISAO_DEVIDA');assert.equal(r.launchAuthorized,false);
 assert.throws(()=>lib.evaluateCadence(c,k,{...input,closedSessions:[rows[0],{...rows[0],closureProofRef:'SYN-OTHER'}]}));
 r=lib.evaluateCadence(c,k,{...input,closedSessions:[{...rows[0],continuity:'PENDENTE'}],triggers:[{kind:'MANDATO',proofRef:'SYN-PROOF',affectedRefs:[],sessionRefs:[]}]});
 assert.equal(r.continuityScope,'SOMENTE_INDEPENDENTE');assert.equal(r.phase,'REVISAO_DEVIDA');
});
test('gatilhos materiais e recorrentes exigem prova e não lançam execução',()=>{
 const rows=[1,2,3].map(j=>({sessionRef:'SYN-S'+j,closureProofRef:'SYN-CP10-'+j,continuity:'CONCLUIDA'}));
 const i={baselineRef:'SYN-P5',closedSessions:rows,triggers:[{kind:'RETENCAO_RECORRENTE',proofRef:'SYN-EVID',affectedRefs:['SYN-SCOPE'],sessionRefs:['SYN-S1','SYN-S3']}]};
 assert.equal(lib.evaluateCadence(c,k,i).phase,'REVISAO_DEVIDA');assert.equal(lib.evaluateCadence(c,k,i).automaticExecution,false);
 assert.throws(()=>lib.evaluateCadence(c,k,{...i,triggers:[{kind:'TERRITORIO',proofRef:'SYN-EVID',affectedRefs:['SYN-UNIDADE'],sessionRefs:[]}]}));
 assert.throws(()=>lib.evaluateCadence(c,k,{...i,triggers:[{...i.triggers[0],sessionRefs:['SYN-S1']}]}));
});
test('expansão de inspeção: lotes 1–5, prova e autorização, DAG e nenhuma escrita',()=>{
 const b=board();complete(b,'C00');complete(b,'C01');complete(b,'C02');
 const batch={id:'SYN-B1',area:'UNIDADES',referenceKeys:['SYN-U1','SYN-U2'],affinityRef:'SYN-AFIN'};
 const i={inventoryRef:'SYN-INV',batches:[batch],proof,authorization};const e=lib.planInspectionExpansion(c,k,b,i);const next=extend(b,e);assert(motor.validate(next));assert(next.tasks.C03.dependsOn.includes('I-SYN-B1'));assert.equal(next.tasks['I-SYN-B1'].mode,'read');assert.equal(next.tasks['I-SYN-B1'].authorized,false);
 assert.throws(()=>lib.planInspectionExpansion(c,k,b,{...i,batches:[{...batch,referenceKeys:Array.from({length:6},(_,j)=>'SYN-U'+j)}]}));
 assert.throws(()=>lib.planInspectionExpansion(c,k,b,{...i,batches:[batch,{...batch,id:'SYN-B2'}]}));
 assert.throws(()=>lib.planInspectionExpansion(c,k,b,{...i,proof:{...proof,blob:'4'.repeat(40)}}));
 const started=clone(b);started.tasks.C03.authorized=true;assert.throws(()=>lib.planInspectionExpansion(c,k,started,i));
 const active=clone(b);active.tasks.C01.releasedRunId='different';assert.throws(()=>lib.planInspectionExpansion(c,k,active,i));
});
test('expansão de produção exige gate e autorização; somente recortes provados; auditoria pura bloqueia',()=>{
 const b=board('REVISAO');complete(b,'C08',true);complete(b,'C09');const i={scopeRef:'SYN-SCOPE',units:[unit('SYN-REC')],proof,authorization};
 const e=lib.planProductionExpansion(c,k,b,i),n=extend(b,e);assert(motor.validate(n));assert(n.tasks.C10.dependsOn.includes('SYN-REC-U12'));assert(n.tasks['SYN-REC-U10'].dependsOn.includes('SYN-REC-U06'));assert(n.tasks['SYN-REC-U12'].lockKeys.includes(c.resourceLocks.canonical));assert(Object.values(e.additions).every(x=>!x.authorized));
 const audit=board();complete(audit,'C08');complete(audit,'C09');assert.throws(()=>lib.planProductionExpansion(c,k,audit,i));
 const noGate=clone(b);delete noGate.tasks.C08.humanReceipt;assert.throws(()=>lib.planProductionExpansion(c,k,noGate,i));
 const bad=clone(i);bad.units[0].omitted.pop();assert.throws(()=>lib.planProductionExpansion(c,k,b,bad));
 assert.throws(()=>lib.planProductionExpansion(c,k,b,{...i,units:[unit('SYN-NEW','PRIMARIA_NOVA')]}));
 const both={...i,units:[unit('SYN-NEW1','PRIMARIA_NOVA',allU),unit('SYN-NEW2','PRIMARIA_NOVA',allU)]};assert.throws(()=>lib.planProductionExpansion(c,k,b,both));
});
