import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {globalTransition,createGlobalState,globalReady} from './queue.mjs';
import {scopeDigest,scopeStatus} from './scope.mjs';
import {checkScopeBoard} from './check-scope.mjs';
const now='2026-12-31T12:00:00Z', expiresAt='2026-12-31T13:00:00Z';
const proof=id=>({commit:'commit-'+id,path:'proof/'+id,blob:'blob-'+id,sha256:createHash('sha256').update(id).digest('hex')});
const task=id=>({id,dependsOn:[],lockKeys:[],authorized:true,status:'PLANEJADA',version:'1'});
const board=(id='new-board',guard=true)=>({schemaVersion:1,boardId:id,projectId:'project-1',revision:0,status:'PAUSADO',globalLockRequired:true,maxParallel:2, ...(guard?{scopeGuardRequired:true}:{}),tasks:{A:task('A')},appliedEvents:[],eventReceipts:{}});
const x=(id,guard)=>({global:createGlobalState(2),board:board(id,guard)});
let n=0;
const step=(x,type,rest={})=>globalTransition(x.global,x.board,{type,now,expectedRevision:x.board.revision,expectedGlobalRevision:x.global.revision,idempotencyKey:'event-'+(++n),...rest});
const reviewBaseline=b=>{b.completenessReview=null;b.completenessReview={reviewerRef:'baseline-reviewer',identityProof:proof('reviewer-identity'),proof:proof('independent-baseline-review'),mandate:b.mandate,verdict:'COMPLETE',inventoryCount:Object.keys(b.requirements).length,baselineDraftDigest:scopeDigest(b)};return b};
const baseline=b=>reviewBaseline({schemaVersion:1,boardId:b.boardId,projectId:'project-1',deliveryVersion:'v47',version:'1',mandate:proof('source'),preparerRef:'baseline-author',preparerIdentityProof:proof('author-identity'),requirements:{V001:{version:'1',kind:'VISUAL',source:proof('original'),criteria:{layout:{kind:'SCREENSHOT',source:proof('layout')},controls:{kind:'CONTROL',source:proof('controls')}},tasks:{A:'1'}}}});
const binding=b=>({boardId:b.boardId,projectId:b.projectId,deliveryVersion:b.deliveryVersion,baselineDigest:scopeDigest(b)});
const auth=(b,scope,extra={})=>({...binding(b),scope,receiptId:'human-'+scope,proof:proof('human-'+scope),...extra});
const register=(x,b=baseline(x.board))=>step(x,'REGISTER_SCOPE',{baseline:b,approval:auth(b,'APPROVED_SCOPE')});
const done=x=>{
 x=step(x,'ACTIVATE');x=step(x,'RESERVE',{taskId:'A',runId:'run1',expiresAt});x=step(x,'ATTACH_CHAT',{taskId:'A',runId:'run1',chatRef:'CHAT-syn'});
 x=step(x,'RESULT',{taskId:'A',runId:'run1',evidence:proof('A')});x=step(x,'VERIFY',{taskId:'A',runId:'run1',verification:proof('A'),verified:true});
 return step(x,'RELEASE',{taskId:'A',runId:'run1',proof:{...proof('A'),runId:'run1',outcome:'FINISHED'}});
};
const delivery=(b,target=proof('published-v47'))=>{
  const d={...binding(b),requirementId:'V001',requirementVersion:'1',target,producerRef:'producer-01',producerIdentityProof:proof('producer-identity'),tasks:{A:proof('A')},criteria:{layout:{kind:'SCREENSHOT',proof:proof('screen'),target},controls:{kind:'CONTROL',proof:proof('clicks'),target}},review:null};
  d.review={...binding(b),requirementId:'V001',requirementVersion:'1',target,reviewerRef:'reviewer-02',identityProof:proof('reviewer-identity'),proof:proof('review'),verdict:'PASS',deliveryDigest:scopeDigest(d)};
  return d;
};
const accept=(x,d)=>step(x,'ACCEPT_SCOPE_REQUIREMENT',{requirementId:'V001',approval:auth(x.board.scopeGuard.baseline,'SCOPE_REQUIREMENT_ACCEPTANCE',{requirementId:'V001',requirementVersion:'1',deliveryDigest:scopeDigest(d)})});
const final=(x,p=proof('published-v47'))=>step(x,'ACCEPT_SCOPE_FINAL',{approval:auth(x.board.scopeGuard.baseline,'SCOPE_FINAL_ACCEPTANCE',{target:p,settlementDigest:scopeStatus(x.board).settlementDigest})});
test('new board cannot activate absent approved scope, legacy verifier does not bless a historical close',()=>{
 const b=x();
 assert.throws(()=>step(b,'ACTIVATE'),/scope baseline/);
 assert.deepEqual(globalReady(b.global,{...b.board,status:'ATIVO'},now),[]);
 assert.throws(()=>checkScopeBoard(board('new-board',false)),/new board/);
 let h=board('KG-TR-FICHA25-001',false);h.status='CONCLUIDO';assert.equal(checkScopeBoard(h).mode,'UNVERIFIED_LEGACY');assert.equal(scopeStatus(h).readyToClose,false);
});
test('100% cards, even with verified evidence, do not close visual requirement prematurely',()=>{
 const y=done(register(x()));
 assert.equal(y.board.tasks.A.status,'CONCLUIDA');
 assert.equal(y.board.status,'AGUARDANDO_HOMOLOGACAO');assert.deepEqual(scopeStatus(y.board).open,['V001']);
 assert.throws(()=>final(y),/unfinished requirements/);
 assert.throws(()=>step(y,'ARCHIVE'),/closed/);
});
test('visual baseline needs two distinct kinds, exact original scope approval',()=>{
 const y=x(),b=baseline(y.board);delete b.requirements.V001.criteria.controls;
 assert.throws(()=>register(y,b),/screenshot and controls/);
 const good=baseline(y.board);
 assert.throws(()=>step(y,'REGISTER_SCOPE',{baseline:good,approval:auth({...good,deliveryVersion:'v46'},'APPROVED_SCOPE')}),/approval must bind/);
});
test('delivery needs both actual screenshot and control, target identity and independent reviewer',()=>{
 const y=done(register(x())), b=y.board.scopeGuard.baseline, d=delivery(b), bad=structuredClone(d);
 delete bad.criteria.controls;
 assert.throws(()=>step(y,'RECORD_SCOPE_DELIVERY',{requirementId:'V001',delivery:bad}),/criterion/);
 let t=structuredClone(d);t.review.reviewerRef=t.producerRef;assert.throws(()=>step(y,'RECORD_SCOPE_DELIVERY',{requirementId:'V001',delivery:t}),/independent/);
 t=structuredClone(d);t.criteria.layout.target=proof('old-release');assert.throws(()=>step(y,'RECORD_SCOPE_DELIVERY',{requirementId:'V001',delivery:t}),/criterion/);
 t=structuredClone(d);t.criteria.controls.proof=t.criteria.layout.proof;t.review.deliveryDigest=scopeDigest({...t,review:null});assert.throws(()=>step(y,'RECORD_SCOPE_DELIVERY',{requirementId:'V001',delivery:t}),/criterion/);
 t=structuredClone(d);t.tasks.A=proof('another-card');assert.throws(()=>step(y,'RECORD_SCOPE_DELIVERY',{requirementId:'V001',delivery:t}),/criterion/);
 let z=step(y,'RECORD_SCOPE_DELIVERY',{requirementId:'V001',delivery:d});
 assert.equal(z.board.status,'AGUARDANDO_HOMOLOGACAO');assert.throws(()=>final(z),/unfinished/);
 z=accept(z,d);assert.equal(z.board.status,'AGUARDANDO_HOMOLOGACAO');assert.throws(()=>final(z,proof('other-release')),/mixed target/);
 z=final(z);assert.equal(z.board.status,'CONCLUIDO');assert.equal(scopeStatus(z.board).delivered,1);assert.equal(scopeStatus(z.board).exceptions,0);
 z=step(z,'ARCHIVE');assert.equal(z.board.status,'ARQUIVADO');
});
test('no cancellation or exception masquerades as delivered; explicit versioned user waiver and final required',()=>{
 let y=done(register(x()));const b=y.board.scopeGuard.baseline;
 const proper=auth(b,'SCOPE_EXCEPTION',{requirementId:'V001',requirementVersion:'1',disposition:'DEFERRED',rationale:proof('reason')});
 assert.throws(()=>step(y,'ACCEPT_SCOPE_EXCEPTION',{requirementId:'V001',approval:{...proper,requirementVersion:'2'}}),/versioned/);
 y=step(y,'ACCEPT_SCOPE_EXCEPTION',{requirementId:'V001',approval:proper});assert.equal(scopeStatus(y.board).exceptions,1);assert.equal(scopeStatus(y.board).delivered,0);assert.equal(y.board.status,'AGUARDANDO_HOMOLOGACAO');
 y=final(y);assert.equal(y.board.status,'CONCLUIDO');assert.equal(scopeStatus(y.board).delivered,0);
});
test('no deletion, silent remapping, version-preserving scope drift or unbound amendment',()=>{
 const y=register(x()),old=y.board.scopeGuard.baseline,oldD=scopeDigest(old);
 const amend=(b,extra={})=>step(y,'AMEND_SCOPE',{baseline:b,previousDigest:oldD,reason:proof('reason'),approval:auth(b,'APPROVED_SCOPE',{previousDigest:oldD}),...extra});
 let next=structuredClone(old);next.version='2';next.requirements={...next.requirements,SECOND:structuredClone(next.requirements.V001)};delete next.requirements.V001;reviewBaseline(next);
 assert.throws(()=>amend(next),/cannot be deleted/);
 next=structuredClone(old);next.version='2';delete next.requirements.V001.criteria.layout;next.requirements.V001.kind='FUNCTIONAL';reviewBaseline(next);
 assert.throws(()=>amend(next),/individual versioned/);
 next.requirements.V001.version='2';reviewBaseline(next);assert.throws(()=>amend(next),/individual versioned/);
 const c=auth(old,'SCOPE_REQUIREMENT_CHANGE',{requirementId:'V001',previousVersion:'1',newVersion:'2',previousRequirementDigest:scopeDigest(old.requirements.V001),newRequirementDigest:scopeDigest(next.requirements.V001),newBaselineDigest:scopeDigest(next),rationale:proof('reason2')});
 const z=amend(next,{changeApprovals:{V001:c}});
 assert.equal(z.board.scopeGuard.history[0].previous.digest,oldD);assert.equal(z.board.scopeGuard.baseline.requirements.V001.version,'2');checkScopeBoard(z.board,{previous:y.board});
 const changed=structuredClone(z.board);delete changed.scopeGuard;changed.scopeGuardRequired=false;assert.throws(()=>checkScopeBoard(changed,{previous:z.board}),/new board|guard removed/);
});
test('active legacy can finish actual attempts, but new closure requires baseline',()=>{
 let y=done(x('KG-TR-ENC-SES9-001',false));
 assert.equal(y.board.status,'AGUARDANDO_HOMOLOGACAO');
 assert.equal(scopeStatus(y.board).mode,'UNVERIFIED_LEGACY');
 assert.throws(()=>checkScopeBoard({...y.board,status:'CONCLUIDO'}),/new closure/);
 y=register(y);assert.equal(y.board.status,'AGUARDANDO_HOMOLOGACAO');assert.deepEqual(scopeStatus(y.board).open,['V001']);
});
test('regressão F25: 547/547 legado não certifica V-001 nem gera falsa homologação',()=>{
 const b=board('KG-TR-FICHA25-001',false);
 b.tasks=Object.fromEntries(Array.from({length:547},(_,i)=>['T'+i,{...task('T'+i),status:'CONCLUIDA'}]));
 b.status='CONCLUIDO';b.revision=3393;
 const before=structuredClone(b),status=checkScopeBoard(b);
 assert.equal(Object.values(b.tasks).filter(t=>t.status==='CONCLUIDA').length,547);
 assert.equal(status.mode,'UNVERIFIED_LEGACY');assert.equal(status.readyToClose,false);
 assert.deepEqual(b,before);
});
test('CP11 legado: tentativa existente continua e liberação não consome/duplica lease; fechamento exige escopo',()=>{
 let y=x('KG-TR-ENC-SES9-001',false);
 y.board.tasks={'CP11.B-04':task('CP11.B-04'),'CP11.B-05':{...task('CP11.B-05'),dependsOn:['CP11.B-04']}};
 y=step(y,'ACTIVATE');y=step(y,'RESERVE',{taskId:'CP11.B-04',runId:'cp11-existing',expiresAt});y=step(y,'ATTACH_CHAT',{taskId:'CP11.B-04',runId:'cp11-existing',chatRef:'CHAT-existing'});
 assert.deepEqual(globalReady(y.global,y.board,now),[]);
 const old=structuredClone(y);
 assert.throws(()=>register(y),/active or unreleased/);assert.deepEqual(y,old);
 y=step(y,'RESULT',{taskId:'CP11.B-04',runId:'cp11-existing',evidence:proof('B04')});y=step(y,'VERIFY',{taskId:'CP11.B-04',runId:'cp11-existing',verification:proof('B04'),verified:true});
 assert.equal(y.board.status,'ATIVO');assert.deepEqual(globalReady(y.global,y.board,now),[]);
 y=step(y,'RELEASE',{taskId:'CP11.B-04',runId:'cp11-existing',proof:{...proof('B04'),runId:'cp11-existing',outcome:'FINISHED'}});
 assert.deepEqual(globalReady(y.global,y.board,now),['CP11.B-05']);
 assert.equal(Object.keys(y.global.leases).length,0);
 y=step(y,'RESERVE',{taskId:'CP11.B-05',runId:'cp11-next',expiresAt});y=step(y,'ATTACH_CHAT',{taskId:'CP11.B-05',runId:'cp11-next',chatRef:'CHAT-next'});
 y=step(y,'RESULT',{taskId:'CP11.B-05',runId:'cp11-next',evidence:proof('B05')});y=step(y,'VERIFY',{taskId:'CP11.B-05',runId:'cp11-next',verification:proof('B05'),verified:true});
 y=step(y,'RELEASE',{taskId:'CP11.B-05',runId:'cp11-next',proof:{...proof('B05'),runId:'cp11-next',outcome:'FINISHED'}});
 assert.equal(y.board.status,'AGUARDANDO_HOMOLOGACAO');assert.equal(scopeStatus(y.board).readyToClose,false);
});
test('source baseline completeness cannot claim same preparer or unavailable identity',()=>{
 const y=x(),b=baseline(y.board);b.completenessReview.reviewerRef=b.preparerRef;
 assert.throws(()=>register(y,b),/independent baseline/);
 const q=baseline(y.board);delete q.completenessReview.identityProof;
 assert.throws(()=>register(y,q),/verified identities/);
 assert.throws(()=>step(x('KG-NEW-001',false),'ACTIVATE'),/scope baseline/);
});
test('approved requirement missing after 100% cards can expand without losing historical tasks',()=>{
 let y=done(register(x()));
 const extra={...task('B'),authorized:false};
 y=step(y,'EXTEND_PLAN',{additions:{B:extra},dependencyUpdates:{},proof:proof('plan'),authorization:{receiptId:'human-expansion',scope:'PLAN_EXPANSION'}});
 assert.equal(y.board.status,'PAUSADO');assert.equal(y.board.tasks.A.status,'CONCLUIDA');assert.equal(y.board.tasks.B.status,'PLANEJADA');
 assert.deepEqual(scopeStatus(y.board).open,['V001']);
});
test('projeto e versao do cartao devem coincidir no registro; historico nao pode ser apagado',()=>{
 const y=x();let b=baseline(y.board);b.requirements.V001.tasks.A='99';reviewBaseline(b);
 assert.throws(()=>register(y,b),/unknown task or version/);
 const z=register(y),old=z.board.scopeGuard.baseline,oldD=scopeDigest(old);
 let next=structuredClone(old);next.version='2';next.requirements.SECOND=structuredClone(old.requirements.V001);reviewBaseline(next);
 const w=step(z,'AMEND_SCOPE',{baseline:next,previousDigest:oldD,reason:proof('expansion'),approval:auth(next,'APPROVED_SCOPE',{previousDigest:oldD})});
 const rewritten=structuredClone(w.board);rewritten.scopeGuard.history=[];
 assert.throws(()=>checkScopeBoard(rewritten,{previous:w.board}),/history rewritten/);
 assert.throws(()=>checkScopeBoard(w.board,{projectId:'different-project'}),/project/);
});
test('reverse coverage: unmapped/new-version cards cannot authorize, reserve or satisfy closure',()=>{
 let y=x();y.board.tasks.B={...task('B'),authorized:true};
 y=register(y);y=step(y,'ACTIVATE');
 assert.deepEqual(globalReady(y.global,y.board,now),['A']);
 assert.throws(()=>step(y,'RESERVE',{taskId:'B',runId:'B-orphan',expiresAt}),/reservation unavailable/);
 assert.throws(()=>step(y,'AUTHORIZE',{taskId:'B',authorization:{receiptId:'auth-B',scope:'SCOPE'}}),/task mapping/);
 // A new task version is also unmapped until an explicit amendment.
 let s=structuredClone(y);s.board.tasks.A.version='2';
 assert.deepEqual(globalReady(s.global,s.board,now),[]);
 assert.throws(()=>step(s,'RESERVE',{taskId:'A',runId:'A-wrong-version',expiresAt}),/reservation unavailable/);
 // Even an externally injected completed orphan does not permit closure.
 let z=done(register(x()));z.board.tasks.B={...task('B'),status:'CANCELADA'};
 const d=delivery(z.board.scopeGuard.baseline);
 z=step(z,'RECORD_SCOPE_DELIVERY',{requirementId:'V001',delivery:d});z=accept(z,d);
 assert.deepEqual(scopeStatus(z.board).unmappedTasks,['B']);assert.throws(()=>final(z),/unmapped tasks/);
});
test('no-lock MANUAL result fails closed without baseline or current mapping; legacy attempt still operable',()=>{
 let y=x('KG-NEW-002',false);y.board.status='ATIVO';y.board.tasks.A.executionMode='MANUAL';y.board.tasks.A.authorization={receiptId:'auth-A',scope:'MANUAL'};
 const result={taskId:'A',evidence:proof('A'),verification:proof('A'),verified:true,humanReceipt:{receiptId:'human-proof',version:'1',blob:proof('A').blob}};
 assert.throws(()=>step(y,'HUMAN_RESULT',result),/scope baseline/);
 let z=x();z.board.tasks.B={...task('B'),executionMode:'MANUAL',authorization:{receiptId:'auth-B',scope:'MANUAL'}};
 z=step(register(z),'ACTIVATE');
 assert.throws(()=>step(z,'HUMAN_RESULT',{...result,taskId:'B'}),/task mapping/);
 let legacy=x('KG-TR-ENC-SES9-001',false);legacy.board.status='ATIVO';legacy.board.tasks.A.executionMode='MANUAL';legacy.board.tasks.A.authorization={receiptId:'auth-A',scope:'MANUAL'};
 legacy=step(legacy,'HUMAN_RESULT',result);assert.equal(legacy.board.tasks.A.status,'CONCLUIDA');assert.equal(legacy.board.status,'AGUARDANDO_HOMOLOGACAO');
});
test('delivery rejects substituted SHA-256 even when same legacy triples and rehashed independent review',()=>{
 const y=done(register(x())), b=y.board.scopeGuard.baseline, d=delivery(b);
 d.tasks.A.sha256=proof('swapped-bytes').sha256;
 d.review.deliveryDigest=scopeDigest({...d,review:null});
 assert.throws(()=>step(y,'RECORD_SCOPE_DELIVERY',{requirementId:'V001',delivery:d}),/criterion/);
});
test('guarded manual review requires a distinct authenticated reviewer tied to version/run/result; legacy remains compatible',()=>{
 const manual=(guard=true,review=true,locked=true,id='new-guarded-manual')=>{
   let y=x(id,guard);y.board.tasks.A={...task('A'),executionMode:'MANUAL',requiresIndependentReviewer:review,lockKeys:locked?['synthetic-lock']:[],authorization:{receiptId:'auth-A',scope:'MANUAL'}};
   if(guard)y=register(y);y=step(y,'ACTIVATE');
   if(locked)y=step(y,'RESERVE_MANUAL',{taskId:'A',runId:'manual-run',expiresAt});
   return y;
 };
 const result=(locked=true)=>({taskId:'A',...(locked?{runId:'manual-run'}:{}),evidence:proof('A'),verification:proof('A'),verified:true,humanReceipt:{receiptId:'human',version:'1',blob:proof('A').blob,...(locked?{runId:'manual-run'}:{})}});
 const reviewer=(locked=true)=>({...proof('independent-review'),taskId:'A',version:'1',...(locked?{runId:'manual-run'}:{}),reviewedEvidence:proof('A'),producerRef:'author-1',reviewerRef:'reviewer-2',producerIdentityProof:proof('author-1-identity'),reviewerIdentityProof:proof('reviewer-2-identity'),verdict:'PASS'});
 let y=manual();
 assert.throws(()=>step(y,'HUMAN_RESULT',result()),/guarded manual independent reviewer/);
 assert.throws(()=>step(y,'HUMAN_RESULT',{...result(),independentProof:{...reviewer(),reviewerRef:'author-1'}}),/independent reviewer/);
 assert.throws(()=>step(y,'HUMAN_RESULT',{...result(),independentProof:{...reviewer(),reviewerIdentityProof:proof('author-1-identity')}}),/independent reviewer/);
 assert.throws(()=>step(y,'HUMAN_RESULT',{...result(),independentProof:{...reviewer(),runId:'other-run'}}),/independent reviewer/);
 assert.throws(()=>step(y,'HUMAN_RESULT',{...result(),independentProof:{...reviewer(),reviewedEvidence:{...proof('A'),sha256:proof('wrong').sha256}}}),/independent reviewer/);
 assert.throws(()=>step(y,'HUMAN_RESULT',{...result(),independentProof:{...reviewer(),...proof('A')}}),/independent reviewer/);
 assert.throws(()=>step(y,'HUMAN_RESULT',{...result(),verification:{...proof('A'),sha256:proof('wrong').sha256},independentProof:reviewer()}),/independent reviewer/);
 assert.throws(()=>step(y,'HUMAN_RESULT',{...result(),evidence:{commit:proof('A').commit,path:proof('A').path,blob:proof('A').blob},independentProof:reviewer()}),/independent reviewer/);
 assert.throws(()=>step(y,'HUMAN_RESULT',{...result(),independentProof:{...reviewer(),...proof('A'),sha256:proof('wrong').sha256}}),/independent reviewer/);
 assert.throws(()=>step(y,'HUMAN_RESULT',{...result(),independentProof:{...reviewer(),reviewerIdentityProof:{...proof('author-1-identity'),sha256:proof('wrong').sha256}}}),/independent reviewer/);
 assert.throws(()=>step(y,'HUMAN_RESULT',{...result(),independentProof:{...reviewer(),reviewerIdentityProof:{...proof('independent-review'),sha256:proof('wrong').sha256}}}),/independent reviewer/);
 y=step(y,'HUMAN_RESULT',{...result(),independentProof:reviewer()});assert.equal(y.board.tasks.A.status,'CONCLUIDA');assert.deepEqual(y.board.tasks.A.independentProof,reviewer());
 y=step(y,'RELEASE',{taskId:'A',runId:'manual-run',proof:{...proof('A'),runId:'manual-run',outcome:'FINISHED'}});assert.equal(y.board.status,'AGUARDANDO_HOMOLOGACAO');
 let noLock=manual(true,true,false);assert.throws(()=>step(noLock,'HUMAN_RESULT',result(false)),/independent reviewer/);
 noLock=step(noLock,'HUMAN_RESULT',{...result(false),independentProof:reviewer(false)});assert.equal(noLock.board.tasks.A.status,'CONCLUIDA');
 let noReview=manual(true,false,false);noReview=step(noReview,'HUMAN_RESULT',result(false));assert.equal(noReview.board.tasks.A.status,'CONCLUIDA');
 let legacy=manual(false,true,false,'KG-TR-ENC-SES9-001');legacy=step(legacy,'HUMAN_RESULT',result(false));assert.equal(legacy.board.tasks.A.status,'CONCLUIDA');
});

test('baseline rejects identity/review locator aliases, contradictory source hashes, and stale binding even with recomputed approvals',()=>{
 const y=x(),badHash=proof('other-hash').sha256;
 for(const edit of [
   b=>{b.completenessReview.identityProof={...b.preparerIdentityProof,sha256:badHash}},
   b=>{b.completenessReview.proof={...b.preparerIdentityProof,sha256:badHash}},
   b=>{b.completenessReview.proof={...b.completenessReview.identityProof,sha256:badHash}},
   b=>{b.requirements.V001.criteria.controls.source={...b.mandate,sha256:badHash};b.completenessReview.baselineDraftDigest=scopeDigest({...b,completenessReview:null})},
   b=>{b.version='2'},
 ]){const b=baseline(y.board);edit(b);assert.throws(()=>register(y,b),/independent baseline/)}
});
test('scope delivery refuses same locator with conflicting SHA for independent roles, screenshot/control, and stale versions',()=>{
 const y=done(register(x())),b=y.board.scopeGuard.baseline,badHash=proof('other-hash').sha256;
 for(const edit of [
   d=>{d.review.identityProof={...d.producerIdentityProof,sha256:badHash}},
   d=>{d.review.proof={...d.producerIdentityProof,sha256:badHash}},
   d=>{d.review.proof={...d.review.identityProof,sha256:badHash}},
   d=>{d.criteria.controls.proof={...d.criteria.layout.proof,sha256:badHash}},
   d=>{d.review.proof={...d.target,sha256:badHash}},
   d=>{d.review.proof={...d.tasks.A,sha256:badHash}},
   d=>{d.review.proof={...d.criteria.layout.proof,sha256:badHash}},
   d=>{d.review.requirementVersion='2'},
   d=>{d.requirementVersion='2';d.review.requirementVersion='2'},
   d=>{d.review.deliveryVersion='v48'},
 ]){const d=delivery(b);edit(d);d.review.deliveryDigest=scopeDigest({...d,review:null});assert.throws(()=>step(y,'RECORD_SCOPE_DELIVERY',{requirementId:'V001',delivery:d}),/criterion/)}
 const d=delivery(b);assert.equal(step(y,'RECORD_SCOPE_DELIVERY',{requirementId:'V001',delivery:d}).board.scopeGuard.deliveries.V001.requirementVersion,'1');
});
