// Pure reducers. Persist both board and registry in a single conditional commit
// before dispatching. Neither a reducer call nor a lease alone proves persistence.
import {createHash} from 'node:crypto';
import {validateScope,updateScope,endStatus,scopeNeedsBaseline,scopeTaskCovered,assertScopeAncestry,guardedManualReviewOK} from './scope.mjs';
const fail=m=>{throw new Error(m)};
const clone=x=>JSON.parse(JSON.stringify(x));
const own=(o,k)=>Object.hasOwn(o||{},k);
const record=(s,k,v)=>Object.defineProperty(s,k,{value:v,enumerable:true,writable:true,configurable:true});
const terminal=new Set(['CONCLUIDA','CANCELADA']);
const running=new Set(['RESERVADA','EM_EXECUCAO','VERIFICACAO']);
const waiting=new Set(['PLANEJADA','AGENDADA','PRONTA']);
const human=t=>['HUMAN','MANUAL'].includes(t.executionMode)||['HUMAN','MANUAL'].includes(t.executor);
const occupied=t=>running.has(t.status)||(t.status==='BLOQUEADA'&&running.has(t.blockedFrom));
const eventTime=x=>typeof x==='string'&&Number.isFinite(Date.parse(x));
const nonempty=x=>typeof x==='string'&&x.trim()!=='';
const evidence=x=>x&&nonempty(x.commit)&&nonempty(x.path)&&nonempty(x.blob);
const sameEvidence=(x,y)=>evidence(x)&&evidence(y)&&['commit','path','blob'].every(k=>x[k]===y[k]);
const canonical=x=>Array.isArray(x)?'['+x.map(canonical).join(',')+']':x&&typeof x==='object'?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canonical(x[k])).join(',')+'}':JSON.stringify(x);
const fingerprint=e=>{const {expectedRevision,expectedGlobalRevision,...rest}=clone(e);return createHash('sha256').update(canonical(rest)).digest('hex')};
function eventCheck(s,e,expected){
  if(!e||!eventTime(e.now)||!nonempty(e.idempotencyKey)) fail('invalid event metadata');
  const key=e.idempotencyKey, fp=fingerprint(e);
  if(own(s.eventReceipts,key)){
    if(s.eventReceipts[key].fingerprint!==fp)fail('idempotency collision');
    return true;
  }
  if((s.appliedEvents||[]).includes(key))fail('legacy event receipt unavailable; reconcile');
  if(expected!==s.revision)fail('stale revision');
  return false;
}
function remember(s,e){
  s.revision++;s.updatedAt=e.now;
  s.appliedEvents=[...(s.appliedEvents||[]),e.idempotencyKey];
  s.eventReceipts=s.eventReceipts||{};
  record(s.eventReceipts,e.idempotencyKey,{fingerprint:fingerprint(e),revision:s.revision});
}
export function validate(state){
  if(!nonempty(state.boardId)||!Number.isSafeInteger(state.revision)||state.revision<0||!Number.isSafeInteger(state.maxParallel)||state.maxParallel<1||!state.tasks)fail('invalid board');
  const tasks=state.tasks,ids=Object.keys(tasks),seen=new Set(),stack=new Set();
  function visit(id){
    if(!own(tasks,id))fail('missing dependency '+id);
    if(stack.has(id))fail('cycle '+id);if(seen.has(id))return;
    stack.add(id);for(const d of tasks[id].dependsOn)visit(d);stack.delete(id);seen.add(id);
  }
  for(const id of ids){if(tasks[id].id!==id||!Array.isArray(tasks[id].dependsOn)||!(tasks[id].lockKeys||[]).every(nonempty))fail('invalid task '+id);visit(id)}
  validateScope(state);
  return true;
}
const collision=(a,b)=>a.some(k=>b.includes(k));
const localCollision=(s,t)=>Object.values(s.tasks).some(o=>o.id!==t.id&&occupied(o)&&collision(o.lockKeys||[],t.lockKeys||[]));
export function ready(s,now,globalFilter=()=>true,allEligible=false,manual=false){
  validate(s);if(s.status!=='ATIVO'||s.activationBlocked===true||scopeNeedsBaseline(s))return [];
  const slots=s.maxParallel-Object.values(s.tasks).filter(occupied).length;if(slots<=0)return [];
  return Object.values(s.tasks).filter(t=>scopeTaskCovered(s,t)&&waiting.has(t.status)&&t.authorized===true&&(!t.notBefore||Date.parse(t.notBefore)<=Date.parse(now))&&(!t.trigger||t.triggerSatisfied===true)&&t.dependsOn.every(id=>s.tasks[id].status==='CONCLUIDA'&&(!s.globalLockRequired||!s.tasks[id].runId||s.tasks[id].releasedRunId===s.tasks[id].runId))&&!localCollision(s,t)&&globalFilter(t)&&(manual?(human(t)&&(t.lockKeys||[]).length>0&&nonempty(t.authorization?.receiptId)):!human(t))).sort((a,b)=>(b.priority||0)-(a.priority||0)||a.id.localeCompare(b.id)).slice(0,allEligible?Infinity:slots).map(t=>t.id);
}
function proofFor(t,p){return p&&p.runId===t.runId&&evidence(p)}
function archive(t){t.history=[...(t.history||[]),{actualExecutor:t.actualExecutor||null,auxRef:t.auxRef||null,independentProof:t.independentProof||null,version:t.version,runId:t.runId||null,status:t.status,evidence:t.evidence||null,verification:t.verification||null,approval:t.approval||null,reconciliation:t.reconciliation||null,releaseProof:t.releaseProof||null,humanReceipt:t.humanReceipt||null,checkpoints:t.checkpoints||[],rejection:t.rejection||null}];}
function clearAttempt(t){for(const k of ['runId','chatRef','actualExecutor','auxRef','independentProof','reservedAt','evidence','verification','approval','reconciliation','blockedFrom','blockReason','rejection','releasedRunId','releaseProof','humanReceipt','checkpoints'])delete t[k]}
function affected(s,id){
  const found=new Set([id]);let changed=true;while(changed){changed=false;for(const t of Object.values(s.tasks))if(!found.has(t.id)&&t.dependsOn.some(d=>found.has(d))){found.add(t.id);changed=true}}
  return [...found];
}
// Only declarative contract fields may arrive in an extension. Runtime and
// verification fields are produced by the corresponding reducer transitions.
const planFields=new Set(['id','typeRef','title','description','criteria','owner','mode','dependsOn','requiresAcceptance','version','priority','attempts','contractPath','executionMode','authorized','authorizationScope','lockKeys','references','trigger','triggerSatisfied','scope','status','acceptance','evidence','requiresIndependentReviewer']);
const plainMap=x=>x&&typeof x==='object'&&!Array.isArray(x);
function neverStarted(t){
  return waiting.has(t.status)&&t.authorized===false&&(t.attempts===undefined||t.attempts===0)&&!(t.history||[]).length&&!(t.checkpoints||[]).length&&['runId','chatRef','reservedAt','verification','approval','reconciliation','releaseProof','releasedRunId','humanReceipt','rejection','blockedFrom','blockReason','authorization','triggerProof','invalidation'].every(k=>t[k]===undefined||t[k]===null)&&(t.evidence===undefined||t.evidence===null)&&(t.acceptance===undefined||t.acceptance===null);
}
function extendPlan(s,e){
  if(!['PAUSADO','ATIVO','AGUARDANDO_HOMOLOGACAO'].includes(s.status)||!evidence(e.proof)||!nonempty(e.authorization?.receiptId)||e.authorization.scope!=='PLAN_EXPANSION'||!plainMap(e.additions)||!plainMap(e.dependencyUpdates)||!Object.keys(e.additions).length)fail('plan expansion proof, scope and additions required');
  if(Object.values(s.tasks).some(t=>occupied(t)||(t.runId&&t.releasedRunId!==t.runId)))fail('active or unreleased attempts block plan expansion');
  const ids=new Set(Object.keys(e.additions)),oldIds=new Set(Object.keys(s.tasks));
  for(const id of ids){
    const t=e.additions[id];
    if(!nonempty(id)||oldIds.has(id)||!plainMap(t)||t.id!==id||t.status!=='PLANEJADA'||!neverStarted(t)||!nonempty(t.version)||!Array.isArray(t.dependsOn)||new Set(t.dependsOn).size!==t.dependsOn.length||!t.dependsOn.every(nonempty)||!Object.keys(t).every(k=>planFields.has(k))||(t.trigger&&t.triggerSatisfied===true))fail('invalid or injected plan addition '+id);
    record(s.tasks,id,clone(t));
  }
  for(const [id,deps] of Object.entries(e.dependencyUpdates)){
    if(!oldIds.has(id)||!neverStarted(s.tasks[id])||!Array.isArray(deps)||new Set(deps).size!==deps.length||!deps.every(nonempty)||!s.tasks[id].dependsOn.every(x=>deps.includes(x))||!deps.some(d=>ids.has(d))||deps.some(d=>!s.tasks[id].dependsOn.includes(d)&&!ids.has(d)))fail('invalid dependency extension '+id);
    s.tasks[id].dependsOn=[...deps];
  }
  validate(s);
  if(s.status==='AGUARDANDO_HOMOLOGACAO')s.status='PAUSADO';
  s.planExpansions=[...(s.planExpansions||[]),{eventKey:e.idempotencyKey,proof:e.proof,authorization:e.authorization,additions:[...ids],dependencyUpdates:e.dependencyUpdates}];
}
function reduceBoard(state,e,managed=false){
  validate(state);if(eventCheck(state,e,e.expectedRevision))return clone(state);
  if(state.globalLockRequired===true&&!managed)fail('global coordinator required');
  const s=clone(state),t=e.taskId&&own(s.tasks,e.taskId)?s.tasks[e.taskId]:null;
  if(e.taskId&&!t)fail('unknown task');
  switch(e.type){
    case 'SET_HYBRID_EXECUTOR':
      if(!managed||!['ATIVO','PAUSADO'].includes(s.status)||!nonempty(e.authorization?.receiptId)||e.authorization.scope!=='HYBRID_COORDINATOR_EXECUTION'||!evidence(e.proof)||!nonempty(e.instantAuthorization?.receiptId)||e.instantAuthorization.scope!=='INSTANT_REAL_NEED')fail('hybrid executor authorization required');
      s.executorPolicy={mode:'HYBRID_COORDINATOR',authorization:e.authorization,instantAuthorization:e.instantAuthorization,proof:e.proof,at:e.now};break;
    case 'SET_DIRECT_EXECUTOR':
      if(!managed||!['ATIVO','PAUSADO'].includes(s.status)||!nonempty(e.authorization?.receiptId)||e.authorization.scope!=='DIRECT_COORDINATOR_EXECUTION'||!evidence(e.proof))fail('direct executor authorization required');
      s.executorPolicy={mode:'DIRECT_COORDINATOR',authorization:e.authorization,proof:e.proof,at:e.now};break;
    case 'EXTEND_PLAN':
      if(!managed)fail('global coordinator required');extendPlan(s,e);break;
    case 'REGISTER_SCOPE': case 'AMEND_SCOPE': case 'RECORD_SCOPE_DELIVERY': case 'ACCEPT_SCOPE_REQUIREMENT': case 'ACCEPT_SCOPE_EXCEPTION': case 'ACCEPT_SCOPE_FINAL':
      if(!managed)fail('global coordinator required for scope gate');updateScope(s,e);break;
    case 'ACTIVATE':if(scopeNeedsBaseline(s))fail('scope baseline required before activation');if(s.status==='AGUARDANDO_HOMOLOGACAO')fail('scope acceptance pending');if(s.activationBlocked===true)fail('activation blocked: source revision not materialized');if(['CONCLUIDO','ARQUIVADO'].includes(s.status))fail('closed board');s.status='ATIVO';break;
    case 'PAUSE':if(['CONCLUIDO','ARQUIVADO'].includes(s.status))fail('closed board');s.status='PAUSADO';break;
    case 'PRIORITIZE':
      if(!t||!waiting.has(t.status)||!Number.isSafeInteger(e.priority))fail('invalid priority');t.priority=e.priority;break;
    case 'ARCHIVE':
      if(s.status!=='CONCLUIDO'||Object.values(s.tasks).some(a=>!terminal.has(a.status)||(managed&&a.runId&&a.releasedRunId!==a.runId)))fail('archive requires closed and released');s.status='ARQUIVADO';break;
    case 'AUTHORIZE':
      if(t&&!scopeTaskCovered(s,t))fail('scope baseline or current task mapping required');
      if(!t||!waiting.has(t.status)||!nonempty(e.authorization?.receiptId)||!nonempty(e.authorization?.scope)||(t.authorizationScope&&e.authorization.scope!==t.authorizationScope))fail('authorization required');
      t.authorized=true;t.authorization=e.authorization;break;
    case 'SATISFY_TRIGGER':
      if(!t||!waiting.has(t.status)||!t.trigger||e.trigger!==t.trigger||!evidence(e.proof))fail('trigger proof required');t.triggerSatisfied=true;t.triggerProof=e.proof;break;
    case 'HUMAN_RESULT':
      if(s.scopeGuard&&t?.requiresIndependentReviewer===true&&!guardedManualReviewOK(t,e))fail('guarded manual independent reviewer proof required');
      if(t&&!scopeTaskCovered(s,t))fail('scope baseline or current task mapping required');
      if(!managed||!t||!human(t)||((t.lockKeys||[]).length>0?(t.status!=='RESERVADA'||e.runId!==t.runId||e.humanReceipt?.runId!==t.runId):(s.status!=='ATIVO'||s.activationBlocked===true||!waiting.has(t.status)||e.runId!==undefined))||t.authorized!==true||!nonempty(t.authorization?.receiptId)||(t.notBefore&&Date.parse(t.notBefore)>Date.parse(e.now))||(t.trigger&&t.triggerSatisfied!==true)||!t.dependsOn.every(id=>s.tasks[id].status==='CONCLUIDA'&&(!s.tasks[id].runId||s.tasks[id].releasedRunId===s.tasks[id].runId))||!evidence(e.evidence)||!sameEvidence(e.evidence,e.verification)||e.verified!==true||!nonempty(e.humanReceipt?.receiptId)||e.humanReceipt.version!==t.version||e.humanReceipt.blob!==e.evidence.blob)fail('human proof or gate required');
      t.evidence=e.evidence;t.verification=e.verification;t.humanReceipt=e.humanReceipt;if(s.scopeGuard&&t.requiresIndependentReviewer===true)t.independentProof=e.independentProof;t.status=t.requiresAcceptance?'AGUARDANDO_ACEITE':'CONCLUIDA';break;
    case 'RESERVE_INTERNAL':
      if(!managed||s.executorPolicy?.mode!=='HYBRID_COORDINATOR'||!/^AUX-[A-Za-z0-9-]+$/.test(e.auxRef||''))fail('internal executor not authorized');
    case 'RESERVE_DIRECT':
      if(!managed||!['DIRECT_COORDINATOR','HYBRID_COORDINATOR'].includes(s.executorPolicy?.mode))fail('direct executor not authorized');
    case 'RESERVE_MANUAL':
    case 'RESERVE':
      if(e.type==='RESERVE'&&s.executorPolicy?.mode==='DIRECT_COORDINATOR')fail('external worker dispatch suspended');
      if(e.type==='RESERVE'&&s.executorPolicy?.mode==='HYBRID_COORDINATOR'&&(!nonempty(e.realNeed)||e.externalMode!=='INSTANT'))fail('external Instant requires concrete need');
      if(!t||(e.type==='RESERVE_MANUAL'&&!managed)||!ready(s,e.now,()=>true,managed,e.type==='RESERVE_MANUAL').includes(t.id)||!nonempty(e.runId))fail('not eligible');
      if(Object.values(s.tasks).some(x=>x.runId===e.runId||(x.history||[]).some(h=>h.runId===e.runId)))fail('duplicate run');
      t.status='RESERVADA';t.runId=e.runId;t.reservedAt=e.now;t.attempts=(t.attempts||0)+1;break;
    case 'START_INTERNAL':
      if(!managed||s.executorPolicy?.mode!=='HYBRID_COORDINATOR'||!t||human(t)||t.status!=='RESERVADA'||t.runId!==e.runId||!/^AUX-[A-Za-z0-9-]+$/.test(e.auxRef||''))fail('internal reservation required');
      t.actualExecutor='INTERNAL_AUXILIARY';t.auxRef=e.auxRef;t.status='EM_EXECUCAO';break;
    case 'START_DIRECT':
      if(!managed||!['DIRECT_COORDINATOR','HYBRID_COORDINATOR'].includes(s.executorPolicy?.mode)||!t||human(t)||t.status!=='RESERVADA'||t.runId!==e.runId)fail('direct reservation required');
      t.actualExecutor='DIRECT_COORDINATOR';t.status='EM_EXECUCAO';break;
    case 'ATTACH_CHAT':
      if(s.executorPolicy?.mode==='DIRECT_COORDINATOR')fail('external worker dispatch suspended');
      if(!t||human(t)||t.status!=='RESERVADA'||t.runId!==e.runId||!/^CHAT-[A-Za-z0-9-]+$/.test(e.chatRef||''))fail('bad dispatch');t.chatRef=e.chatRef;t.status='EM_EXECUCAO';break;
    case 'CHECKPOINT':
      if(!t||human(t)||t.status!=='EM_EXECUCAO'||t.runId!==e.runId||!evidence(e.evidence))fail('checkpoint evidence required');
      t.checkpoints=[...(t.checkpoints||[]),e.evidence];break;
    case 'RESULT':
      if(!t||t.status!=='EM_EXECUCAO'||t.runId!==e.runId||!evidence(e.evidence))fail('missing remote evidence');
      t.evidence=e.evidence;t.status='VERIFICACAO';break;
    case 'VERIFY':
      if(['DIRECT_COORDINATOR','INTERNAL_AUXILIARY'].includes(t?.actualExecutor)&&t.requiresIndependentReviewer===true&&!evidence(e.independentProof))fail('independent reviewer proof required');
      if(!t||human(t)||t.status!=='VERIFICACAO'||!e.verification||e.verified!==true)fail('verification required');
      if(managed&&(e.runId!==t.runId||!sameEvidence(t.evidence,e.verification)))fail('verification mismatch');
      t.verification=e.verification;if(e.independentProof)t.independentProof=e.independentProof;t.status=t.requiresAcceptance?'AGUARDANDO_ACEITE':'CONCLUIDA';break;
    case 'ACCEPT':
      if(!t||t.status!=='AGUARDANDO_ACEITE'||!nonempty(e.approval?.receiptId)||e.approval.version!==t.version||e.approval.blob!==t.evidence.blob)fail('acceptance mismatch');
      t.approval=e.approval;t.status='CONCLUIDA';break;
    case 'REJECT':
      if(!t||t.status!=='AGUARDANDO_ACEITE'||!nonempty(e.approval?.receiptId)||e.approval.version!==t.version||e.approval.blob!==t.evidence.blob||!nonempty(e.reason))fail('rejection mismatch');
      t.rejection=e.approval;t.blockedFrom=t.status;t.status='BLOQUEADA';t.blockReason=e.reason;break;
    case 'BLOCK':
      if(!t||terminal.has(t.status)||t.status==='BLOQUEADA'||!nonempty(e.reason))fail('invalid block');
      t.blockedFrom=t.status;t.status='BLOQUEADA';t.blockReason=e.reason;break;
    case 'RECONCILE':
      if(!t||t.status!=='BLOQUEADA'||!running.has(t.blockedFrom)||!e.proof||(managed&&!proofFor(t,e.proof)))fail('reconciliation required');
      t.status=t.blockedFrom;t.reconciliation=e.proof;delete t.blockReason;delete t.blockedFrom;break;
    case 'RECONCILE_ABORT':
      if(!t||!occupied(t)||!proofFor(t,e.proof)||e.proof.outcome!=='STOPPED_NO_EFFECT')fail('safe abort proof required');
      t.status='BLOQUEADA';t.blockedFrom='ABORTADA';t.blockReason='EXECUCAO_RECONCILIADA_SEM_EFEITO';t.reconciliation=e.proof;break;
    case 'REOPEN':
      if(!t||t.status!=='BLOQUEADA'||occupied(t)||!nonempty(e.authorization?.receiptId)||(t.authorizationScope&&e.authorization.scope!==t.authorizationScope)||!nonempty(e.version)||e.version===t.version)fail('reopen requires new version and authorization');
      if(managed&&t.runId&&t.releasedRunId!==t.runId)fail('release required');
      archive(t);clearAttempt(t);t.status='PLANEJADA';t.version=e.version;t.authorized=true;t.authorization=e.authorization;
      if(t.trigger){t.triggerSatisfied=false;delete t.triggerProof}break;

    // Correct one omitted hexadecimal digit in a verified historical blob reference; never alter evidence bytes, scope, decision or run.
    case 'CORRECT_EVIDENCE_REFERENCE': {
      if(!managed||!t||t.status!=='CONCLUIDA'||t.requiresAcceptance||t.approval||!t.runId||t.releasedRunId!==t.runId||e.runId!==t.runId||!sameEvidence(t.evidence,t.verification)||!sameEvidence(t.evidence,t.releaseProof)||!evidence(e.proof)||!nonempty(e.authorization?.receiptId)||e.authorization.scope!=='REFERENCE_TYPO_CORRECTION'||e.verified!==true)fail('verified released reference correction required');
      const old=t.evidence, next=e.correctedEvidence;
      if(!evidence(next)||old.commit!==next.commit||old.path!==next.path||old.blob!==e.oldBlob||!(/^[a-f0-9]{39}$/.test(old.blob))||!(/^[a-f0-9]{40}$/.test(next.blob))||!Array.from(next.blob).some((_,i)=>next.blob.slice(0,i)+next.blob.slice(i+1)===old.blob))fail('not a single-digit omitted blob reference');
      t.referenceCorrections=[...(t.referenceCorrections||[]),{previous:clone(old),corrected:clone(next),proof:clone(e.proof),authorization:clone(e.authorization),at:e.now}];
      t.evidence=clone(next);t.verification=clone(next);t.releaseProof={...t.releaseProof,blob:next.blob};break;
    }
    case 'INVALIDATE': {
      if(s.status==='ARQUIVADO'||!t||!nonempty(e.version)||e.version!==t.version||!nonempty(e.newVersion)||e.newVersion===t.version||!evidence(e.proof)||!nonempty(e.authorization?.receiptId)||(t.evidence&&e.blob!==t.evidence.blob))fail('material invalidation proof required');
      const ids=affected(s,t.id);if(ids.some(id=>occupied(s.tasks[id])||(managed&&s.tasks[id].runId&&s.tasks[id].releasedRunId!==s.tasks[id].runId)))fail('active attempts must reconcile and release');
      for(const id of ids){const a=s.tasks[id];archive(a);clearAttempt(a);a.status=id===t.id?'PLANEJADA':'BLOQUEADA';a.authorized=false;a.invalidation={source:t.id,proof:e.proof,authorization:e.authorization};delete a.authorization;
        if(a.trigger){a.triggerSatisfied=false;delete a.triggerProof}if(id===t.id)a.version=e.newVersion;else{a.blockedFrom='INVALIDADA';a.blockReason='DEPENDENCIA_INVALIDADA';}}
      s.status='PAUSADO';break;
    }
    default:fail('unknown event');
  }
  remember(s,e);endStatus(s);
  validate(s);return s;
}
export function transition(state,event){return reduceBoard(state,event)}
export function createGlobalState(maxParallel=2){
  if(!Number.isSafeInteger(maxParallel)||maxParallel<1)fail('invalid parallel limit');
  return {schemaVersion:1,revision:0,maxParallel,leases:{},runs:{},appliedEvents:[],eventReceipts:{}};
}
export function validateGlobal(g){
  if(g.schemaVersion!==1||!Number.isSafeInteger(g.revision)||g.revision<0||!Number.isSafeInteger(g.maxParallel)||g.maxParallel<1||!g.leases||!g.runs)fail('invalid registry');
  const leases=Object.values(g.leases);if(leases.length>g.maxParallel)fail('global cap exceeded');
  for(let i=0;i<leases.length;i++){const l=leases[i];if(!own(g.leases,l.runId)||g.leases[l.runId]!==l||!nonempty(l.boardId)||!nonempty(l.taskId)||!eventTime(l.expiresAt)||!Array.isArray(l.lockKeys)||!l.lockKeys.every(nonempty)||!own(g.runs,l.runId))fail('invalid lease');
    for(let j=0;j<i;j++)if(collision(l.lockKeys,leases[j].lockKeys)||(l.boardId===leases[j].boardId&&l.taskId===leases[j].taskId))fail('global lease collision');}
  return true;
}
const leaseFor=(g,b,t)=>t&&own(g.leases,t.runId)&&g.leases[t.runId].boardId===b.boardId&&g.leases[t.runId].taskId===t.id?g.leases[t.runId]:null;
function globalEligible(g,b,now,manual){validateGlobal(g);const slots=g.maxParallel-Object.keys(g.leases).length;if(slots<=0)return [];return ready(b,now,t=>!Object.values(g.leases).some(l=>collision(l.lockKeys,t.lockKeys||[])||(l.boardId===b.boardId&&l.taskId===t.id)),false,manual).slice(0,slots)}
export function globalReady(g,b,now){return globalEligible(g,b,now,false)}
export function globalManualReady(g,b,now){return globalEligible(g,b,now,true)}
// CAS is logical: callers must commit both output documents atomically against
// the same observed repository head; on CAS failure reload both and recompute.
export function globalTransition(registry,board,event){
  validateGlobal(registry);validate(board);
  if(board.globalLockRequired!==true)fail('board not globally managed');
  const replay=eventCheck(registry,event,event.expectedGlobalRevision);
  const replayBoard=eventCheck(board,event,event.expectedRevision);
  if(replay!==replayBoard)fail('split receipt; reconcile before dispatch');
  if(replay){if(registry.eventReceipts[event.idempotencyKey].boardId!==board.boardId)fail('cross-board replay');return {global:clone(registry),board:clone(board),replayed:true}}
  const g=clone(registry),b=clone(board),t=event.taskId&&own(b.tasks,event.taskId)?b.tasks[event.taskId]:null;
  const l=leaseFor(g,b,t),when=Date.parse(event.now);
  let next;
  if(['REGISTER_SCOPE','AMEND_SCOPE','ACCEPT_SCOPE_FINAL','EXTEND_PLAN'].includes(event.type)&&Object.values(g.leases).some(lease=>lease.boardId===b.boardId))fail('active or unreleased attempts block plan expansion');
  if(['RESERVE','RESERVE_DIRECT','RESERVE_INTERNAL','RESERVE_MANUAL'].includes(event.type)){
    if(!t||!globalEligible(g,b,event.now,event.type==='RESERVE_MANUAL').includes(t.id)||own(g.runs,event.runId)||!eventTime(event.expiresAt)||Date.parse(event.expiresAt)<=when)fail('global reservation unavailable');
    next=reduceBoard(b,event,true);
    const lease={boardId:b.boardId,taskId:t.id,runId:event.runId,lockKeys:[...(t.lockKeys||[])],mode:event.type==='RESERVE_MANUAL'?'HUMAN':event.type==='RESERVE_DIRECT'?'DIRECT_COORDINATOR':event.type==='RESERVE_INTERNAL'?'INTERNAL_AUXILIARY':'INSTANT',version:t.version,acquiredAt:event.now,expiresAt:event.expiresAt};
    if(event.type==='RESERVE_INTERNAL')lease.auxRef=event.auxRef;if(event.type==='RESERVE'&&b.executorPolicy?.mode==='HYBRID_COORDINATOR')lease.realNeed=event.realNeed;record(g.leases,event.runId,lease);record(g.runs,event.runId,{boardId:b.boardId,taskId:t.id,acquiredAt:event.now});
  }else if(event.type==='RELEASE'){
    if(!l||event.runId!==l.runId||!proofFor(t,event.proof)||!['FINISHED','STOPPED_NO_EFFECT'].includes(event.proof.outcome))fail('release proof required');
    const finished=(terminal.has(t.status)||t.status==='AGUARDANDO_ACEITE'||t.blockedFrom==='AGUARDANDO_ACEITE')&&sameEvidence(t.evidence,event.proof)&&event.proof.outcome==='FINISHED';
    const aborted=t.status==='BLOQUEADA'&&t.blockedFrom==='ABORTADA'&&sameEvidence(t.reconciliation,event.proof)&&event.proof.outcome==='STOPPED_NO_EFFECT';
    if(!finished&&!aborted)fail('unreconciled release');
    t.releasedRunId=l.runId;t.releaseProof=event.proof;delete g.leases[l.runId];g.runs[l.runId].releasedAt=event.now;
    remember(b,event);endStatus(b);next=b;
  }else if(event.type==='RENEW'){
    if(!l||event.runId!==l.runId||!occupied(t)||!proofFor(t,event.proof)||event.proof.outcome!=='SAME_RUN_CONFIRMED'||!eventTime(event.expiresAt)||Date.parse(event.expiresAt)<=Math.max(when,Date.parse(l.expiresAt)))fail('renewal reconciliation required');
    l.expiresAt=event.expiresAt;l.renewalProof=event.proof;remember(b,event);next=b;
  }else{
    if(['ATTACH_CHAT','START_DIRECT','START_INTERNAL','CHECKPOINT','RESULT','VERIFY','RECONCILE','RECONCILE_ABORT'].includes(event.type)){
      if(!l||event.runId!==l.runId)fail('lease required');
      if(event.type==='START_DIRECT'&&l.mode!=='DIRECT_COORDINATOR')fail('direct lease required');
      if(event.type==='START_INTERNAL'&&(l.mode!=='INTERNAL_AUXILIARY'||l.auxRef!==event.auxRef))fail('internal lease required');
      if(event.type==='ATTACH_CHAT'&&l.mode!=='INSTANT')fail('external worker dispatch suspended: Instant lease required');
      if(['ATTACH_CHAT','START_DIRECT','START_INTERNAL'].includes(event.type)&&(b.status!=='ATIVO'||when>=Date.parse(l.expiresAt)))fail('paused or expired dispatch');
    }
    if(event.type==='HUMAN_RESULT'&&t&&human(t)&&(t.lockKeys||[]).length>0){
      if(!l||l.mode!=='HUMAN'||event.runId!==l.runId)fail('manual lease required');
      if(when<Date.parse(l.acquiredAt)||when<Date.parse(g.updatedAt)||when>=Date.parse(l.expiresAt))fail('expired or stale manual lease; reconcile same attempt');
    }
    next=reduceBoard(b,event,true);
  }
  remember(g,event);g.eventReceipts[event.idempotencyKey].boardId=board.boardId;
  validateGlobal(g);validate(next);assertScopeAncestry(board,next);return {global:g,board:next,replayed:false};
}
