import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as lib from './generator.mjs';
import * as motor from '../../../engine/queue.mjs';
const c=JSON.parse(readFileSync(new URL('./catalog.json',import.meta.url),'utf8'));
const k=JSON.parse(readFileSync(new URL('../preparacao-v72/catalog.json',import.meta.url),'utf8'));
const source={sourceRevision:'1'.repeat(40),mandateRef:'SYN-MANDATO',authorizationRef:'SYN-AUTH'};
const proof={commit:'2'.repeat(40),path:'provas/sintetico.json',blob:'3'.repeat(40)};
const authorization={receiptId:'SYN-EXP',scope:'PLAN_EXPANSION'};
const opts={instanceId:'SYN-PRE',scopeRef:'SYN-SCOPE',sessionRef:'SYN-SESSAO'};
const clone=x=>JSON.parse(JSON.stringify(x));
const now='2026-01-01T00:00:00Z';
const allU=k.ops.filter(x=>/^U/.test(x.id)).map(x=>x.id);
const unit=ops=>({id:'SYN-LOCAL',kind:'RECORTE',pathRef:'SYN-PREFIX',dependsOn:[],ops,omitted:allU.filter(x=>!ops.includes(x)).map(id=>({id,disposition:'REUSO_VERIFICADO',proofRef:'SYN-REUSE-'+id})),gapProofRef:'SYN-GAP'});
function complete(b,id){Object.assign(b.tasks[id],{status:'CONCLUIDA',authorized:true,evidence:proof,verification:proof,runId:'SYN-RUN-'+id,releasedRunId:'SYN-RUN-'+id})}
function board(o={}){return lib.materializePreSessionInstance(c,k,lib.generate(c,k,{...opts,...o}),source).state}
function extend(b,e){return motor.globalTransition(motor.createGlobalState(),b,{type:'EXTEND_PLAN',now,idempotencyKey:'SYN-EXP',expectedRevision:b.revision,expectedGlobalRevision:0,...e}).board}
test('modelo de 13 âncoras, alvo não é emissão, estado pausado e P5 independente',()=>{
 assert(lib.validateCatalog(c,k));const p=lib.generate(c,k,opts);assert.equal(p.taskCount,13);assert.deepEqual(lib.runnable(p),[]);
 const b=board();assert(motor.validate(b));assert.equal(b.scheduleRef,null);assert.equal(b.maxParallel,2);assert.equal(b.tasks.S00.triggerSatisfied,false);
 assert.equal(b.tasks.S11.requiresIndependentReviewer,true);assert.equal(b.tasks.S12.lockKeys.includes(c.resourceLocks.identities),false);
 assert(b.tasks.S03.description.includes('não pedir redeclaração'));assert(b.tasks.S07.description.includes('medida exata'));assert(b.tasks.S12.description.includes('não executar A01–A10'));
 assert(Object.values(b.tasks).every(t=>t.status==='PLANEJADA'&&!t.authorized&&t.executionMode==='INSTANT'));
});
test('fonte/mandato e alvo obrigatórios; materialização idêntica e sem antecipar abertura',()=>{
 assert.throws(()=>lib.generate(c,k,{...opts,sessionRef:null}));
 const p=lib.generate(c,k,opts),bad=clone(p);bad.tasks.S01.dependsOn=[];
 assert.throws(()=>lib.materializePreSessionInstance(c,k,bad,source));
 assert.throws(()=>lib.materializePreSessionInstance(c,k,p,{...source,sourceRevision:'0'.repeat(40)}));
 assert.throws(()=>lib.generate(c,k,{...opts,fichaNeed:'EDITAR'}));
 const a=board();a.status='ATIVO';a.tasks.S00.authorized=true;assert.deepEqual(motor.ready(a,now),[]);a.tasks.S00.triggerSatisfied=true;assert.deepEqual(motor.ready(a,now),['S00']);
});
test('ficha indispensável é leitura manual com lock e verificação, não chat/edição',()=>{
 const b=board({fichaNeed:'NECESSARIA'});assert.equal(b.tasks.S06.executionMode,'MANUAL');assert.equal(b.tasks.S06.mode,'read');assert.deepEqual(b.tasks.S06.lockKeys,[c.resourceLocks.fichaUI]);
 assert.equal(b.tasks.S06.authorizationScope,'PRE_SESSION_FICHA_READ_ONLY');assert.equal(b.tasks.S06.triggerSatisfied,false);
 complete(b,'S05');b.status='ATIVO';b.tasks.S06.authorized=true;b.tasks.S06.authorization={receiptId:'SYN-AUTH',scope:'PRE_SESSION_FICHA_READ_ONLY'};
 assert.deepEqual(motor.globalManualReady(motor.createGlobalState(),b,now),[]);b.tasks.S06.triggerSatisfied=true;
 assert.deepEqual(motor.globalManualReady(motor.createGlobalState(),b,now),['S06']);assert(!motor.globalReady(motor.createGlobalState(),b,now).includes('S06'));
 const e={needProofRef:'SYN-NEED',scopeRef:'SYN-SCOPE',proof,authorization};assert.throws(()=>lib.planFichaReadExpansion(c,k,b,e));
});
test('necessidade descoberta tardiamente: expansão de leitura isolada e gate',()=>{
 const b=board();complete(b,'S05');const i={needProofRef:'SYN-NEED',scopeRef:'SYN-SCOPE',proof,authorization};const e=lib.planFichaReadExpansion(c,k,b,i),n=extend(b,e);
 assert(n.tasks.S06.dependsOn.includes('S-FICHA-COORD'));assert.equal(n.tasks['S-FICHA-COORD'].executionMode,'MANUAL');assert.equal(n.tasks['S-FICHA-COORD'].mode,'read');assert.deepEqual(n.tasks['S-FICHA-COORD'].lockKeys,[c.resourceLocks.fichaUI]);assert(!n.tasks['S-FICHA-COORD'].authorized);
 assert.throws(()=>lib.planFichaReadExpansion(c,k,n,i));const bad=clone(b);bad.tasks.S06.authorized=true;assert.throws(()=>lib.planFichaReadExpansion(c,k,bad,i));
});
test('produção focal somente recorte com evidência, P5 depende dos retornos, sem primária nova',()=>{
 const b=board();complete(b,'S10');const i={scopeRef:'SYN-SCOPE',units:[unit(['U01','U02','U10','U11','U12'])],proof,authorization};const e=lib.planLocalizedExpansion(c,k,b,i),n=extend(b,e);assert(motor.validate(n));assert(n.tasks.S11.dependsOn.includes('SYN-LOCAL-U12'));assert(n.tasks['SYN-LOCAL-U10'].dependsOn.includes('SYN-LOCAL-U02'));assert(Object.values(e.additions).every(t=>t.priority===70&&t.authorized===false));
 assert.throws(()=>lib.planLocalizedExpansion(c,k,b,{...i,units:[{...i.units[0],kind:'SECUNDARIA_NOVA'}]}));const bad=clone(i);bad.units[0].omitted.pop();assert.throws(()=>lib.planLocalizedExpansion(c,k,b,bad));
});
