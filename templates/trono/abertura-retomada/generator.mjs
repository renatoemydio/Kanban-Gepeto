// Pure planner; no I/O, scheduling, identity issuance, source verification or execution.
const check=(x,m)=>{if(!x)throw Error(m)};
const clone=x=>JSON.parse(JSON.stringify(x));
const array=Array.isArray;
const token=x=>typeof x==="string"&&/^[A-Z0-9][A-Z0-9._-]{0,75}$/.test(x);
const sha=x=>typeof x==="string"&&/^[a-f0-9]{40}$/.test(x)&&!/^0+$/.test(x);
const digest=x=>typeof x==="string"&&/^[a-f0-9]{64}$/.test(x)&&!/^0+$/.test(x);
const unique=x=>new Set(x).size===x.length;
const modes=["NOVA","RETOMADA"];
const locks={canonical:"repo:renatoemydio/o-trono-das-cinco-chamas:canonical-write",identities:"campaign:trono-das-cinco-chamas:identities",fichaUI:"ficha:trono-das-cinco-chamas:ui",handoff:"campaign:trono-das-cinco-chamas:session-handoff"};
const deps={A01:[],A02:["A01"],A03:["A01"],A04:["A02","A03"],A05:["A02"],A06:["A04","A05"],A07:["A06"],A08:["A07"],A09:["A08"],A10:["A09"]};
const gates={A01:"OPENING_SOURCE_VERIFIED",A08:"SESSION_PUBLICATION_GATE_VERIFIED",A10:"SESSION_HANDOFF_TARGET_VERIFIED"};
const auth={A03:"SESSION_SNAPSHOT_READ_ONLY",A08:"SESSION_DOCUMENTARY_OPEN_OR_RESUME",A10:"SESSION_HANDOFF_AUTHORIZED"};
const requiredLocks={A03:[locks.fichaUI],A08:[locks.canonical,locks.identities],A10:[locks.handoff]};
const stable=x=>array(x)?x.map(stable):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
function only(o,fields){check(o&&typeof o==="object"&&!array(o)&&Object.keys(o).every(k=>fields.includes(k)),"Campos não permitidos")}
const graph=tasks=>{const visited=new Set(),visiting=new Set();function visit(id){check(Object.hasOwn(tasks,id),"Dependência ausente");check(!visiting.has(id),"Ciclo");if(visited.has(id))return;visiting.add(id);check(array(tasks[id].dependsOn)&&unique(tasks[id].dependsOn),"Dependências inválidas");tasks[id].dependsOn.forEach(visit);visiting.delete(id);visited.add(id)}Object.keys(tasks).forEach(visit);return true};
export function validateCatalog(c){
 check(c?.schemaVersion===1&&c.templateId==="KG-TR-OPEN-RESUME"&&c.version==="1"&&c.kind==="REUSABLE_TEMPLATE"&&c.executable===false&&equal(c.modes,modes),"Catálogo incompatível");
 check(c.sourceRepository==="renatoemydio/O-Trono-das-Cinco-Chamas"&&sha(c.referenceRevision)&&c.persistencePolicy==="config/retencao.json","Proveniência/política");
 check(equal(c.resourceLocks,locks),"Locks incompatíveis");
 check(c.references&&Object.keys(c.references).length>=10&&Object.values(c.references).every(x=>sha(x.sha)&&typeof x.path==="string"&&!x.path.includes("..")&&!x.path.includes("://")),"Fonte inválida");
 check(array(c.ops)&&equal(c.ops.map(x=>x.id),Object.keys(deps)),"As dez operações aprovadas são obrigatórias");
 const tasks={};for(const o of c.ops){
  check(o.title&&o.description&&o.criteria&&o.owner&&o.version==="1"&&o.authorized===false&&o.status==="PLANEJADA"&&o.attempts===0&&o.priority===50&&o.requiresAcceptance===false,"Estado inicial inválido "+o.id);
  check(o.executionMode===(o.id==="A03"?"MANUAL":"INSTANT")&&equal(o.dependsOn,deps[o.id])&&equal(o.lockKeys,requiredLocks[o.id]||[])&&o.trigger===(gates[o.id]||null)&&o.authorizationScope===(auth[o.id]||"SESSION_READ_AUTHORIZED")&&o.requiresIndependentReviewer===(o.id==="A07"),"Contrato estrutural alterado "+o.id);
  check(o.mode===(o.id==="A08"?"write":["A06","A10"].includes(o.id)?"draft":"read")&&o.contractPath==="templates/trono/abertura-retomada/catalog.json"&&array(o.references)&&o.references.length&&o.references.every(k=>Object.hasOwn(c.references,k)),"Escopo/referência inválida "+o.id);
  tasks[o.id]=o;
 }return graph(tasks);
}
// Exact gate descriptor. These are structural checks, not verification of the external proof.
export function assessOpening(input){
 only(input,["mode","identityVerified","authorizationVerified","predecessorClosed","targetStatus","closingInProgress","cp10Verified","anotherOpenSession","cp11State","cp11Needed","explicitDeferralVerified"]);
 const x=input;
 check(modes.includes(x.mode)&&["NOT_ISSUED","OPEN","CLOSED","UNKNOWN"].includes(x.targetStatus)&&["CONCLUDED","NOT_APPLICABLE","PENDING","DEFERRED","UNKNOWN"].includes(x.cp11State),"Modo/estado inválido");
 for(const k of ["identityVerified","authorizationVerified","predecessorClosed","closingInProgress","cp10Verified","anotherOpenSession","cp11Needed","explicitDeferralVerified"])check(typeof x[k]==="boolean","Prova não declarada "+k);
 if(!x.identityVerified||!x.authorizationVerified)return "BLOCK_AUTH";
 if(x.closingInProgress||x.anotherOpenSession||x.targetStatus==="UNKNOWN")return "BLOCK_STATE";
 if(x.mode==="NOVA"){
  if(x.targetStatus!=="NOT_ISSUED"||!x.predecessorClosed||!x.cp10Verified)return "BLOCK_NEW";
  if(x.cp11Needed&&x.cp11State!=="CONCLUDED")return "BLOCK_CP11";
  if(!x.cp11Needed&&!["CONCLUDED","NOT_APPLICABLE"].includes(x.cp11State)&&!(x.cp11State==="DEFERRED"&&x.explicitDeferralVerified))return "BLOCK_CP11";
  return "NEW_DOCUMENTARY_ONLY";
 }
 return x.targetStatus==="OPEN"?"RESUME_SAME_SESSION":"BLOCK_RESUME";
}
export function assessSnapshot(mode,s){
 check(modes.includes(mode),"Modo inválido");
 only(s,["kind","sameIdentity","sameScope","complete","verified","freshnessRequired","snapshotRef","sha256","revisionRef"]);
 if(!["CAPTURED","REUSED","MISSING"].includes(s.kind)||s.sameIdentity!==true||s.sameScope!==true||s.complete!==true||s.verified!==true||!token(s.snapshotRef)||!digest(s.sha256)||!token(s.revisionRef))return "BLOCK_FICHA_DEPENDENT";
 if((mode==="NOVA"||s.freshnessRequired!==false)&&s.kind!=="CAPTURED")return "BLOCK_FICHA_DEPENDENT";
 if(s.kind==="MISSING")return "BLOCK_FICHA_DEPENDENT";
 return s.kind==="CAPTURED"?"CAPTURE_VERIFIED":"REUSE_VERIFIED_NOT_LIVE";
}
export function assessDossier(x){
 only(x,["sourceRevision","cutRef","dossierDigest","reviewedDigest","authorRef","reviewerRef","sourceRefs","sourcesReadable","causalCoherence","mechanicalCoherence","coverage","dependentsContained","spoilerSafe"]);
 check(sha(x.sourceRevision)&&token(x.cutRef)&&digest(x.dossierDigest)&&digest(x.reviewedDigest)&&token(x.authorRef)&&token(x.reviewerRef)&&array(x.sourceRefs)&&x.sourceRefs.length>0,"Prova estrutural do dossiê incompleta");
 // Public refs for existing canonical source only; private referents are opaque IDs.
 for(const r of x.sourceRefs){only(r,["card","cutRef","commit","pathRef","blob"]);check(["A02","A03","A04","A05"].includes(r.card)&&r.cutRef===x.cutRef&&sha(r.commit)&&token(r.pathRef)&&sha(r.blob),"Fonte sem revisão/prova opaca ou corte divergente")}
 check(["A02","A03","A04","A05"].every(id=>x.sourceRefs.some(r=>r.card===id)),"Cobertura das quatro entradas exigida");
 if(x.authorRef===x.reviewerRef||x.dossierDigest!==x.reviewedDigest)return "BLOCK_INDEPENDENT_REVIEW";
 if(x.sourcesReadable!==true||x.causalCoherence!==true||x.mechanicalCoherence!==true||x.spoilerSafe!==true)return "RECONCILE_CONTEXT";
 if(x.coverage!=="SUFFICIENT"&&!(x.coverage==="LOCALIZED_LIMIT"&&x.dependentsContained===true))return "BLOCK_DEPENDENT_PREPARATION";
 return "DOSSIER_READY";
}
export function assessPublication(mode,x){
 check(modes.includes(mode),"Modo inválido");
 only(x,["sameHead","authorityVerified","dossierVerified","priorReceiptVerified","writerVerified","writeRequired","existingRecordVerified","targetRevalidated"]);
 if(x.authorityVerified!==true||x.dossierVerified!==true||x.targetRevalidated!==true)return "BLOCK_PUBLICATION";
 if(x.sameHead!==true)return "RECONCILE_HEAD";
 if(x.priorReceiptVerified===true)return "READBACK_NO_REPUBLISH";
 if(mode==="RETOMADA"&&x.writeRequired===false&&x.existingRecordVerified===true)return "READBACK_EXISTING_SESSION";
 if(x.writeRequired!==true||x.writerVerified!==true)return "BLOCK_PUBLICATION";
 return "PROTECTED_DOCUMENTARY_WRITE";
}
// No actual board is created or authorized here. Candidate sessionRef is not identity issuance.
export function generate(c,options){
 validateCatalog(c);only(options,["instanceId","mode","sessionRef"]);
 check(token(options.instanceId)&&modes.includes(options.mode)&&token(options.sessionRef),"Instância, modo e alvo explícitos exigidos");
 const tasks=Object.fromEntries(c.ops.map(o=>[o.id,{...clone(o),contractPath:"tarefas/"+o.id+".json",triggerSatisfied:o.trigger===null,acceptance:null,evidence:null}]));
 return {schemaVersion:1,templateId:c.templateId,planOptions:clone(options),status:"PAUSADO",authorized:false,activationBlocked:true,deferredSource:true,source:null,schedule:null,tasks};
}
export function materializeOpeningInstance(c,paused,input){
 validateCatalog(c);check(paused?.planOptions&&equal(paused,generate(c,paused.planOptions)),"Plano inicial pausado e intacto exigido");
 only(input,["sourceRevision","mandateRef","authorizationRef"]);
 check(sha(input.sourceRevision)&&token(input.mandateRef)&&token(input.authorizationRef),"Fonte e referências opacas de mandato/autorização exigidas");
 const {instanceId,mode,sessionRef}=paused.planOptions;
 const manifest={schemaVersion:1,templateId:c.templateId,templateVersion:c.version,boardId:instanceId,mode,sessionRef,sourceRevision:input.sourceRevision,mandateRef:input.mandateRef,authorizationRef:input.authorizationRef,sourceVerificationRequired:true,globalLockRequired:true,status:"PAUSADO",authorized:false,activationBlocked:false,deferredSource:false,persistencePolicy:c.persistencePolicy};
 const contracts=clone(paused.tasks);
 const state={schemaVersion:1,boardId:instanceId,revision:0,status:"PAUSADO",activationBlocked:false,globalLockRequired:true,maxParallel:2,coordinatorLease:null,scheduleRef:null,appliedEvents:[],eventReceipts:{},tasks:clone(contracts)};
 graph(contracts);return {manifest,state,contracts};
}
export function canParallel(c,a,b){
 validateCatalog(c);const t=Object.fromEntries(c.ops.map(o=>[o.id,o]));
 check(Object.hasOwn(t,a)&&Object.hasOwn(t,b),"Cartão desconhecido");
 function reaches(id,target){return id===target||t[id].dependsOn.some(d=>reaches(d,target))}
 return !reaches(a,b)&&!reaches(b,a)&&!t[a].lockKeys.some(k=>t[b].lockKeys.includes(k))&&t[a].mode!=="write"&&t[b].mode!=="write";
}
// Only classify a candidate, never delete. Existing file/history is not a storage saving claim.
export function retentionDecision(x){
 only(x,["class","ageDays","boardClosed","canonicalReadback","consumed","dependent","leased","uniqueEvidence","specificDeleteAuthorization"]);
 if(x.class!=="DISPOSABLE_OWN_COPY"||x.uniqueEvidence!==false)return "PRESERVE";
 if(!Number.isFinite(x.ageDays)||x.ageDays<30||x.boardClosed!==true||x.canonicalReadback!==true||x.consumed!==true||x.dependent!==false||x.leased!==false)return "PRESERVE";
 return x.specificDeleteAuthorization===true?"CANDIDATE_REVIEW_AUTHORIZED":"PROPOSE_REVIEW_ONLY";
}
