import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as lib from "./generator.mjs";
import * as motor from "../../../engine/queue.mjs";
const c=JSON.parse(readFileSync(new URL("./catalog.json",import.meta.url),"utf8"));
const ret=JSON.parse(readFileSync(new URL("../../../config/retencao.json",import.meta.url),"utf8"));
const sha="a".repeat(40), digest="b".repeat(64);
const plan=(mode="NOVA")=>lib.generate(c,{instanceId:"SYN-OPEN-001",mode,sessionRef:"SYN-SESSION"});
const materialize=(mode="NOVA")=>lib.materializeOpeningInstance(c,plan(mode),{sourceRevision:sha,mandateRef:"SYN-MANDATE",authorizationRef:"SYN-AUTH"});
test("catálogo aprovado: dez cartões, dois modos, dependências sem fragmentar causalidade",()=>{
 assert.equal(lib.validateCatalog(c),true);
 assert.equal(c.ops.length,10);
 assert.equal(c.ops.filter(o=>o.executionMode==="INSTANT").length,9);
 assert.equal(c.ops.filter(o=>o.executionMode==="MANUAL").length,1);
 assert.equal(lib.canParallel(c,"A02","A03"),true);
 assert.equal(lib.canParallel(c,"A04","A05"),true);
 for(const a of ["A06","A07","A08","A09","A10"])for(const b of ["A02","A03","A04","A05"])assert.equal(lib.canParallel(c,a,b),false);
 const bad=structuredClone(c);bad.ops[5].dependsOn=["A04"];assert.throws(()=>lib.validateCatalog(bad));
 const noLock=structuredClone(c);noLock.ops[7].lockKeys=[];assert.throws(()=>lib.validateCatalog(noLock));
 const fakeInstant=structuredClone(c);fakeInstant.ops[2].executionMode="INSTANT";assert.throws(()=>lib.validateCatalog(fakeInstant));
});
test("materialização não ativa, não autoriza, não agenda nem reserva; preserva IDs",()=>{
 for(const mode of ["NOVA","RETOMADA"]){
  const p=plan(mode),m=materialize(mode);
  assert.equal(p.activationBlocked,true);assert.equal(p.schedule,null);
  assert.equal(m.state.status,"PAUSADO");assert.equal(m.state.revision,0);assert.equal(m.state.globalLockRequired,true);
  assert.equal(m.state.scheduleRef,null);assert.equal(m.state.coordinatorLease,null);
  assert.deepEqual(Object.keys(p.tasks),Object.keys(m.contracts));
  assert.ok(Object.values(m.state.tasks).every(t=>t.authorized===false&&t.status==="PLANEJADA"&&t.evidence===null&&t.acceptance===null&&t.attempts===0&&!t.runId));
  assert.deepEqual(motor.ready(m.state,new Date().toISOString()),[]);
  assert.equal(m.state.tasks.A01.triggerSatisfied,false);assert.equal(m.state.tasks.A08.triggerSatisfied,false);assert.equal(m.state.tasks.A10.triggerSatisfied,false);
 }
 assert.throws(()=>lib.generate(c,{instanceId:"SYN",mode:"NOVA",sessionRef:"https://private.example"}));
 assert.throws(()=>lib.generate(c,{instanceId:"SYN",mode:"NOVA",sessionRef:"SYN",schedule:"every minute"}));
 const bad=plan();bad.tasks.A01.authorized=true;assert.throws(()=>lib.materializeOpeningInstance(c,bad,{sourceRevision:sha,mandateRef:"SYN-M",authorizationRef:"SYN-A"}));
 assert.throws(()=>lib.materializeOpeningInstance(c,plan(),{sourceRevision:"0".repeat(40),mandateRef:"SYN-M",authorizationRef:"SYN-A"}));
});
test("abertura e retomada: não confundir aceite parcial, CP11 ou troca de chat com nova sessão",()=>{
 const x={mode:"NOVA",identityVerified:true,authorizationVerified:true,predecessorClosed:true,targetStatus:"NOT_ISSUED",closingInProgress:false,cp10Verified:true,anotherOpenSession:false,cp11State:"CONCLUDED",cp11Needed:true,explicitDeferralVerified:false};
 const table=[
 [{}, "NEW_DOCUMENTARY_ONLY"],[{identityVerified:false},"BLOCK_AUTH"],[{authorizationVerified:false},"BLOCK_AUTH"],
 [{cp10Verified:false},"BLOCK_NEW"],[{predecessorClosed:false},"BLOCK_NEW"],[{targetStatus:"OPEN"},"BLOCK_NEW"],
 [{anotherOpenSession:true},"BLOCK_STATE"],[{closingInProgress:true},"BLOCK_STATE"],[{targetStatus:"UNKNOWN"},"BLOCK_STATE"],
 [{cp11State:"PENDING"},"BLOCK_CP11"],[{cp11State:"DEFERRED",cp11Needed:false,explicitDeferralVerified:true},"NEW_DOCUMENTARY_ONLY"],
 [{cp11State:"DEFERRED",cp11Needed:true,explicitDeferralVerified:true},"BLOCK_CP11"],
 [{cp11State:"DEFERRED",cp11Needed:false,explicitDeferralVerified:false},"BLOCK_CP11"],
 [{mode:"RETOMADA",targetStatus:"OPEN"},"RESUME_SAME_SESSION"],[{mode:"RETOMADA",targetStatus:"CLOSED"},"BLOCK_RESUME"],
 [{mode:"RETOMADA",targetStatus:"OPEN",closingInProgress:true},"BLOCK_STATE"]
 ];for(const [d,want] of table)assert.equal(lib.assessOpening({...x,...d}),want);
 assert.throws(()=>lib.assessOpening({...x,cp10Verified:"true"}));
});
test("JSON privado, vínculo e revisão: captura inicial; reuso só em retomada coberta",()=>{
 const s={kind:"CAPTURED",sameIdentity:true,sameScope:true,complete:true,verified:true,freshnessRequired:true,snapshotRef:"SYN-FICHA",sha256:digest,revisionRef:"SYN-R1"};
 assert.equal(lib.assessSnapshot("NOVA",s),"CAPTURE_VERIFIED");
 for(const d of [{sameIdentity:false},{sameScope:false},{complete:false},{verified:false},{kind:"MISSING"},{sha256:"invalid"},{sameIdentity:"true"}])assert.equal(lib.assessSnapshot("NOVA",{...s,...d}),"BLOCK_FICHA_DEPENDENT");
 assert.equal(lib.assessSnapshot("NOVA",{...s,kind:"REUSED",freshnessRequired:false}),"BLOCK_FICHA_DEPENDENT");
 assert.equal(lib.assessSnapshot("RETOMADA",{...s,kind:"REUSED",freshnessRequired:false}),"REUSE_VERIFIED_NOT_LIVE");
 assert.equal(lib.assessSnapshot("RETOMADA",{...s,kind:"REUSED"}),"BLOCK_FICHA_DEPENDENT");
 assert.throws(()=>lib.assessSnapshot("NOVA",{...s,rawJson:{private:"payload"}}));
});
test("dossiê integrado: fontes fixadas, mesma versão e revisor distinto; dependência localizada",()=>{
 const x={sourceRevision:sha,cutRef:"SYN-CUT",dossierDigest:digest,reviewedDigest:digest,authorRef:"CHAT-A",reviewerRef:"CHAT-B",sourceRefs:["A02","A03","A04","A05"].map(card=>({card,cutRef:"SYN-CUT",commit:sha,pathRef:"PROOF-"+card,blob:sha})),sourcesReadable:true,causalCoherence:true,mechanicalCoherence:true,coverage:"SUFFICIENT",dependentsContained:true,spoilerSafe:true};
 assert.equal(lib.assessDossier(x),"DOSSIER_READY");
 assert.equal(lib.assessDossier({...x,reviewerRef:"CHAT-A"}),"BLOCK_INDEPENDENT_REVIEW");
 assert.equal(lib.assessDossier({...x,reviewedDigest:"c".repeat(64)}),"BLOCK_INDEPENDENT_REVIEW");
 for(const k of ["sourcesReadable","causalCoherence","mechanicalCoherence","spoilerSafe"])assert.equal(lib.assessDossier({...x,[k]:false}),"RECONCILE_CONTEXT");
 assert.equal(lib.assessDossier({...x,coverage:"LOCALIZED_LIMIT"}),"DOSSIER_READY");
 assert.equal(lib.assessDossier({...x,coverage:"LOCALIZED_LIMIT",dependentsContained:false}),"BLOCK_DEPENDENT_PREPARATION");
 assert.throws(()=>lib.assessDossier({...x,sourceRefs:x.sourceRefs.slice(0,3)}));
 assert.throws(()=>lib.assessDossier({...x,sourceRefs:x.sourceRefs.map((r,i)=>i? r:{...r,cutRef:"OTHER"})}));
 assert.throws(()=>lib.assessDossier({...x,chatUrl:"https://private.example"}));
});
test("publicação serial protegida: reconciliação, releitura e não reemissão",()=>{
 const x={sameHead:true,authorityVerified:true,dossierVerified:true,priorReceiptVerified:false,writerVerified:true,writeRequired:true,existingRecordVerified:false,targetRevalidated:true};
 assert.equal(lib.assessPublication("NOVA",x),"PROTECTED_DOCUMENTARY_WRITE");
 assert.equal(lib.assessPublication("NOVA",{...x,writerVerified:false}),"BLOCK_PUBLICATION");
 assert.equal(lib.assessPublication("NOVA",{...x,sameHead:false}),"RECONCILE_HEAD");
 assert.equal(lib.assessPublication("NOVA",{...x,priorReceiptVerified:true}),"READBACK_NO_REPUBLISH");
 assert.equal(lib.assessPublication("NOVA",{...x,writeRequired:false,existingRecordVerified:true}),"BLOCK_PUBLICATION");
 assert.equal(lib.assessPublication("RETOMADA",{...x,writerVerified:false,writeRequired:false,existingRecordVerified:true}),"READBACK_EXISTING_SESSION");
 assert.equal(lib.assessPublication("RETOMADA",{...x,targetRevalidated:false}),"BLOCK_PUBLICATION");
});
test("motor global: sequência, duas reservas, captura manual sem chat falso, gates e releitura",()=>{
 let b=materialize().state,g=motor.createGlobalState(2),n=0;
 const ev=(type,extra={})=>({type,...extra,expectedRevision:b.revision,expectedGlobalRevision:g.revision,idempotencyKey:"SYN-"+(++n),now:new Date(Date.UTC(2026,0,1,0,0,n)).toISOString()});
 const step=(type,extra)=>{const v=motor.globalTransition(g,b,ev(type,extra));g=v.global;b=v.board;};
 const proof={commit:sha,path:"synthetic/receipt.md",blob:sha};
 const trigger=id=>step("SATISFY_TRIGGER",{taskId:id,trigger:b.tasks[id].trigger,proof});
 const reserve=(id,manual=false)=>{step(manual?"RESERVE_MANUAL":"RESERVE",{taskId:id,runId:"RUN-"+id,expiresAt:"2026-01-02T00:00:00.000Z"});};
 const release=id=>step("RELEASE",{taskId:id,runId:"RUN-"+id,proof:{...proof,runId:"RUN-"+id,outcome:"FINISHED"}});
 const finish=id=>{const runId="RUN-"+id;step("ATTACH_CHAT",{taskId:id,runId,chatRef:"CHAT-"+id});step("RESULT",{taskId:id,runId,evidence:proof});step("VERIFY",{taskId:id,runId,verification:proof,verified:true});release(id)};
 const ready=()=>motor.globalReady(g,b,"2026-01-01T00:10:00.000Z");
 const manual=()=>motor.globalManualReady(g,b,"2026-01-01T00:10:00.000Z");
 for(const t of Object.values(b.tasks))step("AUTHORIZE",{taskId:t.id,authorization:{receiptId:"SYN-AUTH-"+t.id,scope:t.authorizationScope}});
 step("ACTIVATE");assert.deepEqual(ready(),[]);
 trigger("A01");assert.deepEqual(ready(),["A01"]);reserve("A01");finish("A01");
 assert.deepEqual(ready(),["A02"]);assert.deepEqual(manual(),["A03"]);
 reserve("A02");reserve("A03",true);assert.equal(Object.keys(g.leases).length,2);
 assert.throws(()=>step("ATTACH_CHAT",{taskId:"A03",runId:"RUN-A03",chatRef:"CHAT-A03"}));
 finish("A02");assert.deepEqual(ready(),["A05"]);
 reserve("A05");
 step("HUMAN_RESULT",{taskId:"A03",runId:"RUN-A03",evidence:proof,verification:proof,verified:true,humanReceipt:{receiptId:"SNAPSHOT-PROOF",version:"1",blob:proof.blob,runId:"RUN-A03"}});
 assert.deepEqual(ready(),[]);release("A03");assert.deepEqual(ready(),["A04"]);
 reserve("A04");finish("A05");finish("A04");
 for(const id of ["A06","A07"]){assert.deepEqual(ready(),[id]);reserve(id);finish(id)}
 assert.deepEqual(ready(),[]);trigger("A08");assert.deepEqual(ready(),["A08"]);reserve("A08");finish("A08");
 assert.deepEqual(ready(),["A09"]);reserve("A09");finish("A09");
 assert.deepEqual(ready(),[]);trigger("A10");reserve("A10");finish("A10");
 assert.equal(b.status,"CONCLUIDO");assert.equal(Object.keys(g.leases).length,0);
});
test("retenção: nenhum original, prova única, checkpoint ou dependência vira lixo",()=>{
 assert.equal(ret.principles.automaticDeletion,false);assert.equal(ret.principles.noHistoryRewrite,true);
 assert.ok(ret.appliesTo.includes("KG-TR-ENC-E05")&&ret.appliesTo.includes(c.templateId));
 const x={class:"DISPOSABLE_OWN_COPY",ageDays:31,boardClosed:true,canonicalReadback:true,consumed:true,dependent:false,leased:false,uniqueEvidence:false,specificDeleteAuthorization:false};
 assert.equal(lib.retentionDecision(x),"PROPOSE_REVIEW_ONLY");
 assert.equal(lib.retentionDecision({...x,specificDeleteAuthorization:true}),"CANDIDATE_REVIEW_AUTHORIZED");
 for(const d of [{class:"CANONICAL"},{class:"CHECKPOINT"},{class:"RECEIPT"},{uniqueEvidence:true},{ageDays:29},{boardClosed:false},{canonicalReadback:false},{consumed:false},{dependent:true},{leased:true}])assert.equal(lib.retentionDecision({...x,...d,specificDeleteAuthorization:true}),"PRESERVE");
});
