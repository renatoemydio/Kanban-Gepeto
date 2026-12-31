import test from 'node:test';
import assert from 'node:assert/strict';
import {validate,ready,transition,createGlobalState,validateGlobal,globalReady,globalManualReady,globalTransition} from './queue.mjs';
// Immutable synthetic specifications; each invocation builds fresh state.
const now='2026-12-28T13:30:00Z', expiresAt='2026-12-28T13:40:00Z', later='2026-12-28T13:41:00Z';
const task=(id,dependsOn=[],rest={})=>({id,dependsOn,lockKeys:[],authorized:true,priority:0,status:'PLANEJADA',version:'1',...rest});
const board=(boardId,tasks,maxParallel=2)=>({boardId,revision:0,status:'PAUSADO',maxParallel,tasks:Object.fromEntries(tasks.map(t=>[t.id,t])),appliedEvents:[]});
const data=()=>board('synthetic-legacy',[task('KG-A'),task('KG-B',['KG-A'],{lockKeys:['b']}),task('KG-C',['KG-A'],{lockKeys:['c']}),task('KG-D',['KG-B','KG-C'],{requiresAcceptance:true}),task('KG-E',['KG-D'])]);
const control=()=>board('control',[task('X',[],{authorized:false})]);
let count=0;
const e=(s,type,taskId,rest={})=>transition(s,{type,taskId,now,expectedRevision:s.revision,idempotencyKey:'event-'+(++count),...rest});
const activate=s=>e(s,'ACTIVATE');
const reserve=(s,id,runId='run-'+id)=>e(s,'RESERVE',id,{runId});
const attach=(s,id)=>e(s,'ATTACH_CHAT',id,{runId:s.tasks[id].runId,chatRef:'CHAT-synthetic-'+id});
const proof=id=>({commit:'synthetic-commit-'+id,path:'saidas/'+id,blob:'synthetic-blob-'+id});
const result=(s,id)=>e(s,'RESULT',id,{runId:s.tasks[id].runId,evidence:proof(id)});
const verify=(s,id)=>e(s,'VERIFY',id,{verified:true,verification:'independent synthetic check'});
const execute=(s,id)=>verify(result(attach(reserve(s,id),id),id),id);
test('isolamento e estado inicial',()=>{const s=activate(data());assert.deepEqual(ready(s,now),['KG-A']);assert.deepEqual(ready(control(),now),[])});
test('dependência, paralelismo e gate legado',()=>{
 let s=execute(activate(data()),'KG-A');assert.deepEqual(ready(s,now),['KG-B','KG-C']);
 s=reserve(reserve(s,'KG-B'),'KG-C');assert.deepEqual(ready(s,now),[]);
 for(const id of ['KG-B','KG-C'])s=verify(result(attach(s,id),id),id);
 s=execute(s,'KG-D');assert.deepEqual(ready(s,now),[]);
 assert.throws(()=>e(s,'ACCEPT','KG-D',{approval:{receiptId:'test',version:'2',blob:s.tasks['KG-D'].evidence.blob}}));
 s=e(s,'ACCEPT','KG-D',{approval:{receiptId:'synthetic-test-only',version:'1',blob:s.tasks['KG-D'].evidence.blob}});
 assert.deepEqual(ready(s,now),['KG-E']);s=execute(s,'KG-E');assert.equal(s.status,'CONCLUIDO');
});
test('pausa, ambiguidade e retomada legado',()=>{let s=reserve(activate(data()),'KG-A');const run=s.tasks['KG-A'].runId;s=e(s,'PAUSE');assert.deepEqual(ready(s,now),[]);s=activate(s);assert.deepEqual(ready(s,now),[]);s=e(s,'BLOCK','KG-A',{reason:'ambiguous'});assert.throws(()=>e(s,'RECONCILE','KG-A'));s=e(s,'RECONCILE','KG-A',{proof:'chat recovered'});assert.equal(s.tasks['KG-A'].runId,run)});
test('impossibilidade de ciclo, gatilho não cumprido e conflito legado',()=>{let s=data();s.tasks['KG-A'].dependsOn=['KG-B'];assert.throws(()=>validate(s));s=execute(activate(data()),'KG-A');s.tasks['KG-C'].lockKeys=s.tasks['KG-B'].lockKeys;s=reserve(s,'KG-B');assert.deepEqual(ready(s,now),[])});
const managed=(id,tasks=[task('A',[],{lockKeys:['common']})])=>({...board(id,tasks),globalLockRequired:true});
const state=(g,b)=>({global:g,board:b});
const evt=(x,type,taskId,rest={})=>({type,taskId,now,expectedRevision:x.board.revision,expectedGlobalRevision:x.global.revision,idempotencyKey:'event-'+(++count),...rest});
const step=(x,type,id,rest={})=>globalTransition(x.global,x.board,evt(x,type,id,rest));
const start=(x,id='A',runId='R1')=>step(step(x,'ACTIVATE'),'RESERVE',id,{runId,expiresAt});
const finish=(x,id='A',runId='R1')=>{
 x=step(x,'ATTACH_CHAT',id,{runId,chatRef:'CHAT-synthetic'});
 x=step(x,'RESULT',id,{runId,evidence:proof(id)});
 x=step(x,'VERIFY',id,{runId,verification:proof(id),verified:true});return x;
};
const release=(x,id='A',runId='R1')=>step(x,'RELEASE',id,{runId,proof:{...proof(id),runId,outcome:'FINISHED'}});
test('CAS, colisão global, cap global e atomicidade do reducer',()=>{
 let g=createGlobalState(2), x=step(state(g,managed('one')),'ACTIVATE');
 let y=step(state(x.global,managed('two',[task('A',[],{lockKeys:['common'],priority:2}),task('B',[],{lockKeys:['other']})])),'ACTIVATE');
 x=state(y.global,x.board);const before=structuredClone(x);const ev=evt(x,'RESERVE','A',{runId:'R1',expiresAt});
 let got=globalTransition(x.global,x.board,ev);assert.deepEqual(x,before);
 const stale=evt(y,'RESERVE','B',{runId:'R2',expiresAt});assert.throws(()=>globalTransition(got.global,y.board,stale),/stale/);
 y=state(got.global,y.board);assert.deepEqual(globalReady(y.global,y.board,now),['B']);assert.throws(()=>step(y,'RESERVE','A',{runId:'R2',expiresAt}));
 y=step(y,'RESERVE','B',{runId:'R2',expiresAt});assert.equal(Object.keys(y.global.leases).length,2);
 let z=step(state(y.global,managed('three',[task('A',[],{lockKeys:['unrelated']})])),'ACTIVATE');assert.deepEqual(globalReady(z.global,z.board,now),[]);assert.throws(()=>step(z,'RESERVE','A',{runId:'R3',expiresAt}));
 assert.throws(()=>transition(x.board,ev),/global coordinator/);
 validateGlobal(z.global);
});
test('reentrega exata com revisão antiga, colisão de chave e evento legado',()=>{
 let x=step(state(createGlobalState(),managed('one')),'ACTIVATE');
 const event=evt(x,'RESERVE','A',{runId:'R1',expiresAt});
 x=globalTransition(x.global,x.board,event);x=step(x,'PAUSE');
 const replay=globalTransition(x.global,x.board,event);assert.equal(replay.replayed,true);assert.deepEqual(replay.board,x.board);assert.deepEqual(replay.global,x.global);
 assert.throws(()=>globalTransition(x.global,x.board,{...event,runId:'mutated'}),/idempotency collision/);
 let b=data();b.appliedEvents=['old'];assert.throws(()=>transition(b,{type:'ACTIVATE',now,idempotencyKey:'old',expectedRevision:0}),/legacy event receipt unavailable/);
});
test('lease expirada e pausa não liberam nem redisparam; reconciliação e renovação',()=>{
 let x=start(state(createGlobalState(),managed('one')));
 x=step(x,'PAUSE');assert.throws(()=>step(x,'ATTACH_CHAT','A',{runId:'R1',chatRef:'CHAT-r'}),/paused/);
 x=step(x,'ACTIVATE');assert.throws(()=>step(x,'ATTACH_CHAT','A',{runId:'R1',chatRef:'CHAT-r',now:later}),/expired/);
 x=step(x,'BLOCK','A',{reason:'ambiguous after dispatch'});assert.equal(Object.keys(x.global.leases).length,1);
 assert.throws(()=>step(x,'RELEASE','A',{runId:'R1',proof:{...proof('A'),runId:'R1',outcome:'FINISHED'}}),/unreconciled/);
 let y=step(state(x.global,managed('two')),'ACTIVATE');assert.deepEqual(globalReady(y.global,y.board,later),[]);
 x=state(y.global,x.board);assert.throws(()=>step(x,'RECONCILE','A',{runId:'R1',proof:proof('A')}));
 x=step(x,'RECONCILE','A',{runId:'R1',proof:{...proof('A'),runId:'R1'}});
 x=step(x,'RENEW','A',{runId:'R1',now:later,expiresAt:'2026-12-28T14:00:00Z',proof:{...proof('A'),runId:'R1',outcome:'SAME_RUN_CONFIRMED'}});
 assert.equal(x.board.tasks.A.runId,'R1');
});
test('gate exige verificação e aceite exatos; liberação separada; rejeição não libera sucessor',()=>{
 let x=start(state(createGlobalState(),managed('one',[task('A',[],{requiresAcceptance:true}),task('B',['A'])])));
 x=step(x,'ATTACH_CHAT','A',{runId:'R1',chatRef:'CHAT-r'});
 assert.throws(()=>step(x,'RESULT','A',{runId:'R1',evidence:{path:'x'}}),/evidence/);
 x=step(x,'RESULT','A',{runId:'R1',evidence:proof('A')});
 assert.throws(()=>step(x,'VERIFY','A',{runId:'R1',verified:true,verification:proof('wrong')}),/mismatch/);
 x=step(x,'VERIFY','A',{runId:'R1',verified:true,verification:proof('A')});
 assert.deepEqual(globalReady(x.global,x.board,now),[]);
 assert.throws(()=>step(x,'ACCEPT','A',{approval:{receiptId:'human',version:'2',blob:proof('A').blob}}));
 const rejected=step(x,'REJECT','A',{approval:{receiptId:'human',version:'1',blob:proof('A').blob},reason:'correction'});
 assert.deepEqual(globalReady(rejected.global,rejected.board,now),[]);
 assert.throws(()=>step(rejected,'REOPEN','A',{version:'2',authorization:{receiptId:'retry'}}),/release/);
 let reopened=release(rejected);reopened=step(reopened,'REOPEN','A',{version:'2',authorization:{receiptId:'retry'}});
 assert.equal(reopened.board.tasks.A.version,'2');assert.equal(reopened.board.tasks.A.history[0].version,'1');
 x=step(x,'ACCEPT','A',{approval:{receiptId:'human',version:'1',blob:proof('A').blob}});
 assert.deepEqual(globalReady(x.global,x.board,now),[]);x=release(x);assert.deepEqual(globalReady(x.global,x.board,now),['B']);
});
test('invalidação material preserva histórico; bloqueia se há tentativa incerta',()=>{
 let x=release(finish(start(state(createGlobalState(),managed('one',[task('A'),task('B',['A'])])))));
 x=step(x,'RESERVE','B',{runId:'R2',expiresAt});
 const inv={version:'1',newVersion:'2',blob:proof('A').blob,proof:proof('material'),authorization:{receiptId:'material-change'}};
 assert.throws(()=>step(x,'INVALIDATE','A',inv),/active attempts/);
 const p={...proof('aborted'),runId:'R2',outcome:'STOPPED_NO_EFFECT'};
 x=step(x,'RECONCILE_ABORT','B',{runId:'R2',proof:p});
 x=step(x,'RELEASE','B',{runId:'R2',proof:p});
 assert.throws(()=>step(x,'INVALIDATE','A',{...inv,blob:'different'}),/proof required/);
 x=step(x,'INVALIDATE','A',inv);assert.equal(x.board.status,'PAUSADO');assert.equal(x.board.tasks.A.version,'2');assert.equal(x.board.tasks.B.status,'BLOQUEADA');assert.equal(x.board.tasks.A.history[0].evidence.blob,proof('A').blob);assert.equal(x.board.tasks.A.authorized,false);
 assert.throws(()=>step(step(x,'ACTIVATE'),'RESERVE','A',{runId:'R1',expiresAt}));
});
test('autorizações e gatilhos explícitos não confundem gate humano com execução Instant',()=>{
 let x=step(state(createGlobalState(),managed('human',[task('H',[],{executionMode:'HUMAN',authorized:false,authorizationScope:'MANUAL_EXPORT',trigger:'EXPORT_AUTH',triggerSatisfied:false,requiresAcceptance:true}),task('I',['H'])])),'ACTIVATE');
 assert.throws(()=>step(x,'AUTHORIZE','H',{authorization:{receiptId:'auth',scope:'wrong'}}));
 x=step(x,'AUTHORIZE','H',{authorization:{receiptId:'auth',scope:'MANUAL_EXPORT'}});
 assert.throws(()=>step(x,'SATISFY_TRIGGER','H',{trigger:'EXPORT_AUTH',proof:{}}));
 x=step(x,'SATISFY_TRIGGER','H',{trigger:'EXPORT_AUTH',proof:proof('auth')});
 assert.deepEqual(globalReady(x.global,x.board,now),[]);assert.throws(()=>step(x,'RESERVE','H',{runId:'H1',expiresAt}));
 assert.throws(()=>step(x,'HUMAN_RESULT','H',{evidence:proof('H'),verification:proof('H'),verified:true}));
 x=step(x,'HUMAN_RESULT','H',{evidence:proof('H'),verification:proof('H'),verified:true,humanReceipt:{receiptId:'export',version:'1',blob:proof('H').blob}});
 assert.deepEqual(globalReady(x.global,x.board,now),[]);x=step(x,'ACCEPT','H',{approval:{receiptId:'accept',version:'1',blob:proof('H').blob}});assert.deepEqual(globalReady(x.global,x.board,now),['I']);
});

test('checkpoint parcial não libera dependência; arquivo exige liberação',()=>{
 let x=start(state(createGlobalState(),managed('archive',[task('A'),task('B',['A'])])));
 x=step(x,'ATTACH_CHAT','A',{runId:'R1',chatRef:'CHAT-partial'});
 x=step(x,'CHECKPOINT','A',{runId:'R1',evidence:proof('partial')});
 assert.equal(x.board.tasks.A.status,'EM_EXECUCAO');assert.deepEqual(globalReady(x.global,x.board,now),[]);
 assert.throws(()=>step(x,'ARCHIVE'));
 x=step(x,'RESULT','A',{runId:'R1',evidence:proof('A')});x=step(x,'VERIFY','A',{runId:'R1',verification:proof('A'),verified:true});x=release(x);
 x=step(x,'PRIORITIZE','B',{priority:10});x=step(x,'RESERVE','B',{runId:'R2',expiresAt});x=finish(x,'B','R2');
 assert.throws(()=>step(x,'ARCHIVE'),/released/);x=release(x,'B','R2');x=step(x,'ARCHIVE');
 assert.equal(x.board.status,'ARQUIVADO');assert.throws(()=>step(x,'ACTIVATE'));
});

test('reserva humana exclusiva e atômica: duas filas disputam ficha compartilhada',()=>{
 const humanTask=()=>task('H',[],{executionMode:'HUMAN',lockKeys:['shared-character-sheet'],authorized:false,authorizationScope:'MANUAL_EDIT',trigger:'EDIT_AUTH',triggerSatisfied:false,requiresAcceptance:true});
 const prepare=x=>step(step(step(x,'ACTIVATE'),'AUTHORIZE','H',{authorization:{receiptId:'manual authorization',scope:'MANUAL_EDIT'}}),'SATISFY_TRIGGER','H',{trigger:'EDIT_AUTH',proof:proof('authorization')});
 let x=prepare(state(createGlobalState(2),managed('one',[humanTask()])));
 let y=prepare(state(x.global,managed('two',[humanTask()])));
 x=state(y.global,x.board);assert.deepEqual(globalManualReady(x.global,x.board,now),['H']);assert.deepEqual(globalReady(x.global,x.board,now),[]);
 const resultManual={runId:'HR1',evidence:proof('H'),verification:proof('H'),verified:true,humanReceipt:{receiptId:'manual edit receipt',version:'1',blob:proof('H').blob,runId:'HR1'}};
 assert.throws(()=>step(x,'HUMAN_RESULT','H',resultManual),/manual lease required/);
 assert.throws(()=>step(x,'RESERVE','H',{runId:'HR1',expiresAt}));
 const rival=evt(y,'RESERVE_MANUAL','H',{runId:'HR2',expiresAt});
 const reserveEvent=evt(x,'RESERVE_MANUAL','H',{runId:'HR1',expiresAt});
 x=globalTransition(x.global,x.board,reserveEvent);assert.equal(x.global.leases.HR1.mode,'HUMAN');
 assert.throws(()=>globalTransition(x.global,y.board,rival),/stale/);
 y=state(x.global,y.board);assert.deepEqual(globalManualReady(y.global,y.board,now),[]);
 assert.throws(()=>step(y,'RESERVE_MANUAL','H',{runId:'HR2',expiresAt}));
 assert.throws(()=>step(x,'ATTACH_CHAT','H',{runId:'HR1',chatRef:'CHAT-fake'}),/dispatch/);
 assert.throws(()=>step(x,'RESULT','H',{runId:'HR1',evidence:proof('H')}),/evidence/);
 assert.throws(()=>step(x,'HUMAN_RESULT','H',{...resultManual,humanReceipt:{...resultManual.humanReceipt,runId:'WRONG'}}),/proof or gate/);
 x=step(x,'PAUSE');assert.deepEqual(globalManualReady(x.global,x.board,now),[]);
 assert.throws(()=>step(x,'HUMAN_RESULT','H',{...resultManual,now:later}),/expired or stale/);
 assert.throws(()=>step(x,'RELEASE','H',{runId:'HR1',proof:{...proof('H'),runId:'HR1',outcome:'FINISHED'}}),/unreconciled/);
 x=step(x,'RENEW','H',{runId:'HR1',now:later,expiresAt:'2026-12-28T14:00:00Z',proof:{...proof('existing manual attempt'),runId:'HR1',outcome:'SAME_RUN_CONFIRMED'}});
 const resultEvent=evt(x,'HUMAN_RESULT','H',{...resultManual,now:later});
 x=globalTransition(x.global,x.board,resultEvent);assert.equal(x.board.tasks.H.status,'AGUARDANDO_ACEITE');assert.equal(x.board.tasks.H.chatRef,undefined);
 let replay=globalTransition(x.global,x.board,resultEvent);assert.equal(replay.replayed,true);
 assert.throws(()=>globalTransition(x.global,x.board,{...resultEvent,verified:false}),/idempotency collision/);
 x=step(x,'REJECT','H',{now:later,approval:{receiptId:'human rejection',version:'1',blob:proof('H').blob},reason:'request correction'});
 x=step(x,'RELEASE','H',{now:later,runId:'HR1',proof:{...proof('H'),runId:'HR1',outcome:'FINISHED'}});
 y=state(x.global,y.board);assert.deepEqual(globalManualReady(y.global,y.board,later),['H']);
 assert.throws(()=>step(y,'RESERVE_MANUAL','H',{runId:'HR1',now:later,expiresAt:'2026-12-28T14:00:00Z'}));
 y=step(y,'RESERVE_MANUAL','H',{runId:'HR2',now:later,expiresAt:'2026-12-28T14:00:00Z'});assert.equal(y.global.leases.HR2.mode,'HUMAN');
});
test('manual reservado ocupa cap e não autoriza operação antes de gate',()=>{
 const h=task('H',[],{executionMode:'HUMAN',lockKeys:['shared'],authorized:false,authorizationScope:'edit'});
 let x=step(state(createGlobalState(1),managed('M',[h])),'ACTIVATE');
 assert.deepEqual(globalManualReady(x.global,x.board,now),[]);
 assert.throws(()=>step(x,'RESERVE_MANUAL','H',{runId:'HR',expiresAt}));
 x=step(x,'AUTHORIZE','H',{authorization:{receiptId:'authorized',scope:'edit'}});
 x=step(x,'RESERVE_MANUAL','H',{runId:'HR',expiresAt});
 const y=step(state(x.global,managed('I',[task('A')])), 'ACTIVATE');
 assert.deepEqual(globalReady(y.global,y.board,now),[]);
 assert.throws(()=>step(y,'RESERVE','A',{runId:'IR',expiresAt}));
});

test('sessão sem revisão de fonte materializada não pode ser ativada',()=>{
 const b={...managed('not-materialized'),activationBlocked:true};
 const x=state(createGlobalState(),b);
 assert.throws(()=>step(x,'ACTIVATE'),/activation blocked/);
 assert.equal(x.board.status,'PAUSADO');
 assert.deepEqual(globalReady(x.global,{...b,status:'ATIVO'},now),[]);
 assert.deepEqual(globalManualReady(x.global,{...b,status:'ATIVO'},now),[]);
});

const expansion=rest=>({additions:{M:task('M',['A'],{authorized:false,attempts:0,evidence:null,acceptance:null,executionMode:'INSTANT',typeRef:'CP3',scope:{positions:['synthetic-1']}})},dependencyUpdates:{B:['A','M']},proof:proof('planned-addition'),authorization:{receiptId:'coordinator planning receipt',scope:'PLAN_EXPANSION'},...rest});
test('extensão de plano após gate comprovado preserva estado e não autoriza tarefa',()=>{
 let x=start(state(createGlobalState(),managed('expand',[task('A',[],{requiresAcceptance:true}),task('B',['A'],{authorized:false})])));
 x=finish(x);x=step(x,'ACCEPT','A',{approval:{receiptId:'approved',version:'1',blob:proof('A').blob}});x=release(x);
 const prior=structuredClone(x.board.tasks.A);
 const evtExtend=evt(x,'EXTEND_PLAN',null,expansion());
 x=globalTransition(x.global,x.board,evtExtend);
 assert.deepEqual(x.board.tasks.A,prior);assert.equal(x.board.tasks.M.status,'PLANEJADA');assert.equal(x.board.tasks.M.authorized,false);
 assert.deepEqual(x.board.tasks.B.dependsOn,['A','M']);assert.deepEqual(x.board.planExpansions[0].proof,proof('planned-addition'));assert.deepEqual(globalReady(x.global,x.board,now),[]);
 x=step(x,'PAUSE');const replay=globalTransition(x.global,x.board,evtExtend);assert.equal(replay.replayed,true);
 assert.deepEqual(replay.board,x.board);
 assert.throws(()=>globalTransition(x.global,x.board,{...evtExtend,proof:proof('mutated')}),/idempotency collision/);
});
test('extensão rejeita tentativa ativa, revisão velha e reescrita de cartão já autorizado ou executado',()=>{
 let x=start(state(createGlobalState(),managed('restricted',[task('A'),task('B',['A'],{authorized:false})])));
 assert.throws(()=>step(x,'EXTEND_PLAN',null,expansion()),/active or unreleased/);
 x=finish(x);assert.throws(()=>step(x,'EXTEND_PLAN',null,expansion()),/active or unreleased/);
 x=release(x);const prior=evt(x,'EXTEND_PLAN',null,expansion());x=step(x,'PAUSE');
 assert.throws(()=>globalTransition(x.global,x.board,prior),/stale/);
 assert.throws(()=>step(x,'EXTEND_PLAN',null,expansion({dependencyUpdates:{A:['M']}})),/dependency extension/);
 x=step(x,'AUTHORIZE','B',{authorization:{receiptId:'authorization',scope:'ordinary'}});
 assert.throws(()=>step(x,'EXTEND_PLAN',null,expansion()),/dependency extension/);
});
test('adversarial: extensão recusa injeção, ciclos, escopo inválido, perda de dependência e ID reaproveitado',()=>{
 const x=state(createGlobalState(),managed('invalid',[task('A'),task('B',['A'],{authorized:false})]));
 const base=expansion();
 const bad=[
  {...base,authorization:{receiptId:'wrong',scope:'OTHER'}},
  {...base,proof:{}},
  {...base,additions:{A:task('A',[],{authorized:false})}},
  {...base,additions:{M:{...base.additions.M,authorized:true}}},
  {...base,additions:{M:{...base.additions.M,status:'CONCLUIDA'}}},
  {...base,additions:{M:{...base.additions.M,runId:'not-authorized'}}},
  {...base,additions:{M:{...base.additions.M,evidence:proof('fabricated')}}},
  {...base,additions:{M:{...base.additions.M,attempts:1}}},
  {...base,additions:{M:{...base.additions.M,approval:{receiptId:'bogus'}}}},
  {...base,additions:{M:{...base.additions.M,trigger:'AUTH',triggerSatisfied:true}}},
  {...base,additions:{M:{...base.additions.M,dependsOn:['B']}}},
  {...base,additions:{M:{...base.additions.M,dependsOn:['missing']}}},
  {...base,dependencyUpdates:{B:['M']}},
  {...base,dependencyUpdates:{B:['A','M','M']}},
  {...base,dependencyUpdates:{M:['A']}},
 ];
 for(const input of bad){const before=structuredClone(x);assert.throws(()=>step(x,'EXTEND_PLAN',null,input));assert.deepEqual(x,before)}
});
test('retificacao de um digito omitido em referencia historica liberada sem alterar dependentes',()=>{
 let x=state(createGlobalState(2),managed('fixref',[task('A'),task('B',['A'])]));
 x=start(x,'A','R1');x=step(x,'ATTACH_CHAT','A',{runId:'R1',chatRef:'CHAT-synthetic'});
 const old={commit:'synthetic-commit',path:'evidencias/A.json',blob:'0123456789abcdef0123456789abcdef0123456'};
 const actual={...old,blob:'0123456789abcdef0123456789abcdef01234567'};
 x=step(x,'RESULT','A',{runId:'R1',evidence:old});x=step(x,'VERIFY','A',{runId:'R1',verification:old,verified:true});
 x=step(x,'RELEASE','A',{runId:'R1',proof:{...old,runId:'R1',outcome:'FINISHED'}});
 x=step(x,'RESERVE','B',{runId:'R2',expiresAt});
 const before=structuredClone(x),fix={runId:'R1',oldBlob:old.blob,correctedEvidence:actual,proof:proof('ref-fix'),authorization:{receiptId:'test-typo',scope:'REFERENCE_TYPO_CORRECTION'},verified:true};
 assert.throws(()=>step(x,'CORRECT_EVIDENCE_REFERENCE','A',{...fix,correctedEvidence:{...actual,path:'other'}}));
 assert.throws(()=>step(x,'CORRECT_EVIDENCE_REFERENCE','A',{...fix,verified:false}));
 assert.throws(()=>step(x,'CORRECT_EVIDENCE_REFERENCE','A',{...fix,correctedEvidence:{...actual,blob:'f'.repeat(40)}}));
 x=step(x,'CORRECT_EVIDENCE_REFERENCE','A',fix);
 assert.equal(x.board.tasks.A.status,'CONCLUIDA');assert.deepEqual(x.board.tasks.A.evidence,actual);assert.deepEqual(x.board.tasks.A.verification,actual);assert.equal(x.board.tasks.A.releaseProof.blob,actual.blob);
 assert.deepEqual(x.board.tasks.A.referenceCorrections[0].previous,old);assert.deepEqual(x.board.tasks.B,before.board.tasks.B);assert.deepEqual(x.global.leases,before.global.leases);
});

test('direct migration preserves gates and prevents external dispatch',()=>{
 let x=step(state(createGlobalState(),managed('direct',[task('A',[],{requiresAcceptance:true}),task('B',['A']),task('R',[],{requiresIndependentReviewer:true})])),'ACTIVATE');
 assert.throws(()=>step(x,'RESERVE_DIRECT','A',{runId:'D1',expiresAt}));
 x=step(x,'SET_DIRECT_EXECUTOR',undefined,{authorization:{receiptId:'approval',scope:'DIRECT_COORDINATOR_EXECUTION'},proof:proof('policy')});
 assert.throws(()=>step(x,'RESERVE','A',{runId:'D1',expiresAt}),/suspended/);
 x=step(x,'RESERVE_DIRECT','A',{runId:'D1',expiresAt});assert.equal(x.global.leases.D1.mode,'DIRECT_COORDINATOR');
 assert.throws(()=>step(x,'ATTACH_CHAT','A',{runId:'D1',chatRef:'CHAT-test'}),/suspended/);
 x=step(x,'START_DIRECT','A',{runId:'D1'});assert.equal(x.board.tasks.A.actualExecutor,'DIRECT_COORDINATOR');
 x=step(x,'RESULT','A',{runId:'D1',evidence:proof('A')});
 x=step(x,'VERIFY','A',{runId:'D1',verification:proof('A'),verified:true});x=release(x,'A','D1');
 assert.equal(x.board.tasks.A.status,'AGUARDANDO_ACEITE');assert.ok(!globalReady(x.global,x.board,now).includes('B'));
 x=step(x,'RESERVE_DIRECT','R',{runId:'D2',expiresAt});x=step(x,'START_DIRECT','R',{runId:'D2'});x=step(x,'RESULT','R',{runId:'D2',evidence:proof('R')});
 assert.throws(()=>step(x,'VERIFY','R',{runId:'D2',verification:proof('R'),verified:true}),/independent reviewer/);
});

test('hybrid policy: internal auxiliaries and selective Instant only, gates preserved',()=>{
 let x=step(state(createGlobalState(),managed('hybrid',[task('R',[],{requiresIndependentReviewer:true,priority:10}),task('I',[],{priority:5}),task('D')])),'ACTIVATE');
 const authorization={receiptId:'hybrid-test',scope:'HYBRID_COORDINATOR_EXECUTION'},instantAuthorization={receiptId:'instant-test',scope:'INSTANT_REAL_NEED'};
 assert.throws(()=>step(x,'SET_HYBRID_EXECUTOR',undefined,{authorization,proof:proof('p')}));
 x=step(x,'SET_HYBRID_EXECUTOR',undefined,{authorization,instantAuthorization,proof:proof('p')});
 assert.throws(()=>step(x,'RESERVE','I',{runId:'I1',expiresAt}),/concrete need/);
 assert.throws(()=>step(x,'RESERVE','I',{runId:'I1',expiresAt,realNeed:'specific',externalMode:'WORK'}));
 x=step(x,'RESERVE_INTERNAL','R',{runId:'A1',expiresAt,auxRef:'AUX-TEST'});
 assert.throws(()=>step(x,'START_INTERNAL','R',{runId:'A1',auxRef:'AUX-WRONG'}));
 assert.throws(()=>step(x,'ATTACH_CHAT','R',{runId:'A1',chatRef:'CHAT-fake'}));
 x=step(x,'START_INTERNAL','R',{runId:'A1',auxRef:'AUX-TEST'});assert.equal(x.board.tasks.R.actualExecutor,'INTERNAL_AUXILIARY');
 x=step(x,'RESULT','R',{runId:'A1',evidence:proof('R')});
 assert.throws(()=>step(x,'VERIFY','R',{runId:'A1',verification:proof('R'),verified:true}),/independent reviewer/);
 x=step(x,'VERIFY','R',{runId:'A1',verification:proof('R'),verified:true,independentProof:proof('review')});x=release(x,'R','A1');
 x=step(x,'RESERVE','I',{runId:'I1',expiresAt,realNeed:'specific task requiring supported chat context',externalMode:'INSTANT'});
 assert.equal(x.global.leases.I1.mode,'INSTANT');
 x=step(x,'RESERVE_DIRECT','D',{runId:'D1',expiresAt});x=step(x,'START_DIRECT','D',{runId:'D1'});
 assert.equal(x.board.tasks.D.actualExecutor,'DIRECT_COORDINATOR');
});
