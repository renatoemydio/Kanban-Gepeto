// Approved requirements are independent of operational task count.
// The pure reducer validates bindings; coordinator authenticates external proofs.
import {createHash} from 'node:crypto';
const fail=m=>{throw new Error('scope gate: '+m)}, req=(x,m)=>{if(!x)fail(m)};
const txt=x=>typeof x==='string'&&!!x.trim(), map=x=>x&&typeof x==='object'&&!Array.isArray(x);
const own=(o,k)=>Object.hasOwn(o||{},k), clone=x=>JSON.parse(JSON.stringify(x));
const proof=x=>map(x)&&['commit','path','blob'].every(k=>txt(x[k]))&&/^[a-f0-9]{64}$/.test(x.sha256||'');
const locatorSame=(a,b)=>a&&b&&['commit','path','blob'].every(k=>txt(a[k])&&a[k]===b[k]);
const same=(a,b)=>proof(a)&&proof(b)&&locatorSame(a,b)&&a.sha256===b.sha256;
const distinctLocators=xs=>xs.every((a,i)=>xs.slice(i+1).every(b=>!locatorSame(a,b)));
// Repeated exact locations may cite the same bytes, never contradictory SHA values.
const coherentProofs=x=>{const seen=new Map();const visit=v=>{if(proof(v)){const k=JSON.stringify([v.commit,v.path,v.blob]),h=seen.get(k);if(h!==undefined&&h!==v.sha256)return false;seen.set(k,v.sha256)}return !map(v)&&!Array.isArray(v)||Object.values(v).every(visit)};return visit(x)};
const taskSame=(a,b)=>a&&b&&['commit','path','blob'].every(k=>txt(a[k])&&a[k]===b[k])&&(a.sha256===undefined||a.sha256===b.sha256);
// A guarded MANUAL task that declares independent review must carry that review
// on its actual result transition, not just a generic human/authorization receipt.
// Exact target/version/attempt, independent actor identity attestations and review
// artifact are distinct; the coordinator still authenticates those sources.
export function guardedManualReviewOK(t,e){
  const p=e.independentProof;
  return proof(p)&&p.taskId===t.id&&p.version===t.version&&
    (t.runId?p.runId===t.runId:p.runId===undefined||p.runId===null)&&
    same(e.evidence,e.verification)&&same(e.evidence,p.reviewedEvidence)&&
    txt(p.producerRef)&&txt(p.reviewerRef)&&p.producerRef!==p.reviewerRef&&
    proof(p.producerIdentityProof)&&proof(p.reviewerIdentityProof)&&
    distinctLocators([e.evidence,p,p.producerIdentityProof,p.reviewerIdentityProof])&&
    p.verdict==='PASS';
}

const canon=x=>Array.isArray(x)?'['+x.map(canon).join(',')+']':map(x)?'{'+Object.keys(x).sort().map(k=>JSON.stringify(k)+':'+canon(x[k])).join(',')+'}':JSON.stringify(x);
export const scopeDigest=x=>createHash('sha256').update(canon(x)).digest('hex');
// Frozen migration census. Closed legacy states remain historical; active legacy
// attempts drain normally, but cannot newly close without approved requirements.
export const historicalScopeBoards=Object.freeze(['KG-HOM-001','KG-TR-FICHA25-001','KG-TR-FICHA40-14A1-001','KG-TR-OPEN-SES9-001']);
export const activeScopeMigrationBoards=Object.freeze(['KG-HOM-002','KG-P007-001','KG-TR-ENC-SES9-001']);
const newKG=s=>/^KG-/.test(s.boardId)&&!historicalScopeBoards.includes(s.boardId)&&!activeScopeMigrationBoards.includes(s.boardId);
export const scopeNeedsBaseline=s=>!s.scopeGuard&&(s.scopeGuardRequired===true||newKG(s));
// Reverse trace: every attempted card in a guarded board needs a present
// approved requirement-to-card-version mapping. Legacy active boards drain.
export const scopeTaskCovered=(s,t)=>!scopeNeedsBaseline(s)&&(!s.scopeGuard||Object.values(s.scopeGuard.baseline.requirements).some(r=>own(r.tasks,t.id)&&r.tasks[t.id]===t.version));
export const scopeEnforced=s=>newKG(s)||s.scopeGuardRequired===true||!!s.scopeGuard||activeScopeMigrationBoards.includes(s.boardId)||(historicalScopeBoards.includes(s.boardId)&&!['CONCLUIDO','ARQUIVADO'].includes(s.status));
const kinds=['VISUAL','FUNCTIONAL','DOCUMENTAL','OTHER'], types=['SCREENSHOT','CONTROL','TEST','DOCUMENT','ARTIFACT','READBACK'];
function baselineOK(s,b,requireCurrentTasks=false){
  req(b?.schemaVersion===1&&b.boardId===s.boardId&&txt(b.projectId)&&txt(b.deliveryVersion)&&txt(b.version)&&proof(b.mandate)&&map(b.requirements)&&Object.keys(b.requirements).length,'approved baseline/mandate required');
  if(s.projectId!==undefined)req(b.projectId===s.projectId,'project mismatch');
  for(const [id,r] of Object.entries(b.requirements)){
    req(txt(id)&&txt(r.version)&&kinds.includes(r.kind)&&proof(r.source)&&map(r.criteria)&&Object.keys(r.criteria).length&&map(r.tasks)&&Object.keys(r.tasks).length,'requirement source/criteria/task map missing: '+id);
    for(const [cid,c] of Object.entries(r.criteria))req(txt(cid)&&types.includes(c.kind)&&proof(c.source),'invalid criterion '+id+'/'+cid);
    if(r.kind==='VISUAL'){const k=Object.values(r.criteria).map(c=>c.kind);req(k.includes('SCREENSHOT')&&k.includes('CONTROL'),'visual requirement needs screenshot and controls: '+id)}
    for(const [tid,v] of Object.entries(r.tasks))req(own(s.tasks,tid)&&txt(v)&&(!requireCurrentTasks||s.tasks[tid].version===v),'unknown task or version: '+id+'/'+tid);
  }
  const c=b.completenessReview;
  req(txt(b.preparerRef)&&proof(b.preparerIdentityProof)&&txt(c?.reviewerRef)&&c.reviewerRef!==b.preparerRef&&proof(c.identityProof)&&proof(c.proof)&&distinctLocators([b.preparerIdentityProof,c.identityProof,c.proof])&&coherentProofs(b)&&same(c.mandate,b.mandate)&&c.verdict==='COMPLETE'&&c.inventoryCount===Object.keys(b.requirements).length&&c.baselineDraftDigest===scopeDigest({...b,completenessReview:null}),'independent baseline completeness review with verified identities required');
}
const bound=(g,x)=>x?.boardId===g.baseline.boardId&&x?.projectId===g.baseline.projectId&&x?.deliveryVersion===g.baseline.deliveryVersion&&x?.baselineDigest===g.digest;
const approval=(g,x,scope)=>bound(g,x)&&x.scope===scope&&txt(x.receiptId)&&proof(x.proof);
function delivered(s,g,id,d){
  const r=g.baseline.requirements[id];
  if(!own(g.baseline.requirements,id)||!r||!bound(g,d)||d.requirementId!==id||d.requirementVersion!==r.version||!map(d.tasks)||!map(d.criteria)||!txt(d.producerRef)||!proof(d.producerIdentityProof)||!proof(d.target)||!bound(g,d.review)||d.review.requirementId!==id||d.review.requirementVersion!==r.version||d.review.verdict!=='PASS'||!proof(d.review.proof)||!txt(d.review.reviewerRef)||d.review.reviewerRef===d.producerRef||!proof(d.review.identityProof)||!distinctLocators([d.producerIdentityProof,d.review.identityProof,d.review.proof])||!coherentProofs(d))return false;
  if(Object.keys(d.tasks).length!==Object.keys(r.tasks).length||Object.keys(d.criteria).length!==Object.keys(r.criteria).length)return false;
  if(!Object.entries(r.tasks).every(([tid,v])=>{const t=s.tasks[tid],p=d.tasks[tid];return t?.version===v&&t.status==='CONCLUIDA'&&(!t.runId||t.releasedRunId===t.runId)&&proof(p)&&taskSame(t.evidence,p)&&taskSame(t.verification,p)}))return false;
  if(!Object.entries(r.criteria).every(([cid,c])=>d.criteria[cid]?.kind===c.kind&&proof(d.criteria[cid].proof)&&same(d.criteria[cid].target,d.target)))return false;
  if(r.kind==='VISUAL'){const shots=Object.values(d.criteria).filter(c=>c.kind==='SCREENSHOT'),controls=Object.values(d.criteria).filter(c=>c.kind==='CONTROL');if(shots.some(a=>controls.some(b=>locatorSame(a.proof,b.proof))))return false;}
  return same(d.review.target,d.target)&&d.review.deliveryDigest===scopeDigest({...d,review:null})&&!locatorSame(d.review.proof,d.target)&&!Object.values(d.tasks).some(p=>locatorSame(p,d.review.proof))&&!Object.values(d.criteria).some(c=>locatorSame(c.proof,d.review.proof));
}
const exception=(g,id,x)=>own(g.baseline.requirements,id)&&approval(g,x,'SCOPE_EXCEPTION')&&x.requirementId===id&&x.requirementVersion===g.baseline.requirements[id].version&&['DEFERRED','DEVIATION_ACCEPTED','REMOVED_BY_USER'].includes(x.disposition)&&proof(x.rationale);
const accepted=(s,g,id,x)=>own(g.baseline.requirements,id)&&approval(g,x,'SCOPE_REQUIREMENT_ACCEPTANCE')&&x.requirementId===id&&x.requirementVersion===g.baseline.requirements[id].version&&delivered(s,g,id,g.deliveries[id])&&x.deliveryDigest===scopeDigest(g.deliveries[id]);
const noLive=s=>Object.values(s.tasks).every(t=>!['RESERVADA','EM_EXECUCAO','VERIFICACAO'].includes(t.status)&&!(t.status==='BLOQUEADA'&&['RESERVADA','EM_EXECUCAO','VERIFICACAO'].includes(t.blockedFrom))&&(!t.runId||t.releasedRunId===t.runId));
const terminal=s=>Object.values(s.tasks).every(t=>['CONCLUIDA','CANCELADA'].includes(t.status));
export function scopeStatus(s){
  const g=s.scopeGuard;
  if(!g)return {mode:'UNVERIFIED_LEGACY',required:scopeEnforced(s),readyToClose:false,approved:null,delivered:null,exceptions:null,open:null};
  let deliveredCount=0,exceptions=0;const open=[],settled=Object.create(null);
  for(const id of Object.keys(g.baseline.requirements).sort()){
    if(exception(g,id,g.exceptions[id])){exceptions++;settled[id]={exception:scopeDigest(g.exceptions[id])}}
    else if(accepted(s,g,id,g.acceptances[id])){deliveredCount++;settled[id]={delivery:scopeDigest(g.deliveries[id]),acceptance:scopeDigest(g.acceptances[id])}}
    else open.push(id);
  }
  const unmappedTasks=Object.values(s.tasks).filter(t=>!scopeTaskCovered(s,t)).map(t=>t.id).sort();
  const f=g.finalAcceptance, settlementDigest=scopeDigest(settled);
  const finalAccepted=!!f&&approval(g,f,'SCOPE_FINAL_ACCEPTANCE')&&f.settlementDigest===settlementDigest&&proof(f.target)&&Object.keys(settled).filter(id=>settled[id].delivery).every(id=>same(g.deliveries[id].target,f.target));
  return {mode:'GUARDED',required:true,approved:Object.keys(g.baseline.requirements).length,delivered:deliveredCount,exceptions,open,unmappedTasks,settlementDigest,finalAccepted,readyToClose:!open.length&&!unmappedTasks.length&&finalAccepted&&terminal(s)&&noLive(s)};
}
export function validateScope(s){
  if(!s.scopeGuard)return true;
  req(s.scopeGuardRequired===true,'guard cannot be disabled');
  const g=s.scopeGuard;baselineOK(s,g.baseline);
  req(g.digest===scopeDigest(g.baseline)&&approval(g,g.approval,'APPROVED_SCOPE'),'baseline digest/authorization mismatch');
  req(map(g.deliveries)&&map(g.acceptances)&&map(g.exceptions)&&Array.isArray(g.history),'invalid scope ledger');
  for(const id of [...Object.keys(g.deliveries),...Object.keys(g.acceptances),...Object.keys(g.exceptions)])req(own(g.baseline.requirements,id),'unknown requirement '+id);
  if(['CONCLUIDO','ARQUIVADO'].includes(s.status))req(scopeStatus(s).readyToClose,'closed board without valid scope acceptance');
  return true;
}
export function updateScope(s,e){
  req(!e.taskId,'scope event is board-level');
  req(!['CONCLUIDO','ARQUIVADO'].includes(s.status),'historical close requires separate correction instance');
  if(e.type==='REGISTER_SCOPE'){
    req(!s.scopeGuard&&noLive(s),'register once, no unreleased attempts');
    baselineOK(s,e.baseline,true);
    const g={baseline:clone(e.baseline),digest:scopeDigest(e.baseline),approval:clone(e.approval),deliveries:{},acceptances:{},exceptions:{},history:[]};
    req(approval(g,e.approval,'APPROVED_SCOPE'),'approval must bind digest/project/version');
    s.scopeGuardRequired=true;s.scopeGuard=g;return;
  }
  const g=s.scopeGuard;req(!!g,'register approved scope first');
  const id=e.requirementId;
  const set=(o,k,v)=>Object.defineProperty(o,k,{value:clone(v),enumerable:true,writable:true,configurable:true});
  switch(e.type){
    case 'AMEND_SCOPE':{
      req(noLive(s),'amendment requires released attempts');baselineOK(s,e.baseline,true);
      req(e.baseline.projectId===g.baseline.projectId&&e.baseline.deliveryVersion===g.baseline.deliveryVersion&&e.baseline.version!==g.baseline.version&&e.previousDigest===g.digest,'amendment must preserve project/release and bind predecessor/new version');
      for(const [key,old] of Object.entries(g.baseline.requirements)){
        const next=e.baseline.requirements[key];req(!!next,'approved requirement cannot be deleted: '+key);
        if(scopeDigest(next)!==scopeDigest(old)){
          const change=e.changeApprovals?.[key];
          req(next.version!==old.version&&approval(g,change,'SCOPE_REQUIREMENT_CHANGE')&&change.requirementId===key&&change.previousVersion===old.version&&change.newVersion===next.version&&change.previousRequirementDigest===scopeDigest(old)&&change.newRequirementDigest===scopeDigest(next)&&change.newBaselineDigest===scopeDigest(e.baseline)&&proof(change.rationale),'changed requirement needs individual versioned explicit approval: '+key);
        }
      }
      const n={baseline:clone(e.baseline),digest:scopeDigest(e.baseline),approval:clone(e.approval),deliveries:{},acceptances:{},exceptions:{},history:[...g.history,{eventKey:e.idempotencyKey,at:e.now,previous:clone({...g,history:[]}),reason:clone(e.reason),authorization:clone(e.approval),changeApprovals:clone(e.changeApprovals||{})}]};
      req(approval(n,e.approval,'APPROVED_SCOPE')&&e.approval.previousDigest===g.digest&&proof(e.reason),'explicit authorized amendment with reason required');s.scopeGuard=n;break;
    }
    case 'RECORD_SCOPE_DELIVERY':
      req(!own(g.exceptions,id)&&!own(g.deliveries,id)&&delivered(s,g,id,e.delivery),'criterion/task evidence and independent reviewer required: '+id);
      set(g.deliveries,id,e.delivery);delete g.finalAcceptance;break;
    case 'ACCEPT_SCOPE_REQUIREMENT':
      req(!own(g.exceptions,id)&&!own(g.acceptances,id)&&accepted(s,g,id,e.approval),'requirement exact delivery acceptance required: '+id);
      set(g.acceptances,id,e.approval);delete g.finalAcceptance;break;
    case 'ACCEPT_SCOPE_EXCEPTION':
      req(!own(g.acceptances,id)&&!own(g.exceptions,id)&&exception(g,id,e.approval),'explicit versioned exception acceptance required: '+id);
      set(g.exceptions,id,e.approval);delete g.finalAcceptance;break;
    case 'ACCEPT_SCOPE_FINAL':{
      const before=scopeStatus(s);
      req(!before.open.length&&!before.unmappedTasks.length&&noLive(s)&&terminal(s),'unfinished requirements, unmapped tasks or attempts');
      req(approval(g,e.approval,'SCOPE_FINAL_ACCEPTANCE')&&e.approval.settlementDigest===before.settlementDigest&&proof(e.approval.target),'final approval of exact reconciled requirements/target required');
      g.finalAcceptance=clone(e.approval);req(scopeStatus(s).readyToClose,'mixed target or stale evidence');break;
    }
    default:fail('unknown scope event');
  }
}
export function endStatus(s){
  if(s.status==='ARQUIVADO'||!terminal(s))return;
  if(scopeEnforced(s))s.status=scopeStatus(s).readyToClose?'CONCLUIDO':'AGUARDANDO_HOMOLOGACAO';
  else s.status='CONCLUIDO';
}

// Shared transition and staged-state preflight; no I/O, exact prior state.
export function assertScopeAncestry(previous,s){
  if(previous&&previous.boardId!==s.boardId)throw Error('board identity changed '+s.boardId);
  if(previous?.scopeGuard&&s.scopeGuard&&scopeDigest(s.scopeGuard.history.slice(0,previous.scopeGuard.history.length))!==scopeDigest(previous.scopeGuard.history))throw Error('scope history rewritten '+s.boardId);
  if(previous?.scopeGuardRequired&&(!s.scopeGuardRequired||previous.scopeGuard&&!s.scopeGuard))throw Error('scope guard removed '+s.boardId);
  if(previous?.scopeGuard&&s.scopeGuard&&previous.scopeGuard.digest!==s.scopeGuard.digest){
    const old=previous.scopeGuard;
    const chain=s.scopeGuard.history.slice(old.history.length);
    if(!chain.length||chain[0].previous.digest!==old.digest||scopeDigest(chain[0].previous.baseline)!==old.digest||Object.keys(old.baseline.requirements).some(id=>!Object.hasOwn(s.scopeGuard.baseline.requirements,id)))throw Error('scope baseline history lost '+s.boardId);
    // Reducer binds each amendment; compare persisted audit chain as defense in depth.
    const revisions=[...chain.map(h=>h.previous),s.scopeGuard];
    for(let i=0;i<chain.length;i++){
      const a=revisions[i],b=revisions[i+1],h=chain[i];
      if(scopeDigest(a.baseline)!==a.digest||scopeDigest(b.baseline)!==b.digest||b.baseline.projectId!==a.baseline.projectId||b.baseline.boardId!==a.baseline.boardId||b.baseline.deliveryVersion!==a.baseline.deliveryVersion||h.authorization?.previousDigest!==a.digest||h.authorization?.baselineDigest!==b.digest||h.authorization?.scope!=='APPROVED_SCOPE'||!h.authorization?.receiptId)throw Error('invalid scope amendment chain '+s.boardId);
      for(const [id,r] of Object.entries(a.baseline.requirements)){const n=b.baseline.requirements[id],c=h.changeApprovals?.[id];if(!n)throw Error('requirement removed '+id);if(scopeDigest(r)!==scopeDigest(n)&&(!c||c.previousRequirementDigest!==scopeDigest(r)||c.newRequirementDigest!==scopeDigest(n)||c.previousVersion!==r.version||c.newVersion!==n.version||c.newBaselineDigest!==b.digest||c.scope!=='SCOPE_REQUIREMENT_CHANGE'||!c.receiptId))throw Error('requirement amendment proof absent '+id)}
    }
  }
}
