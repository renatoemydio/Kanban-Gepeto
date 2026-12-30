import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import * as v2 from '../e05-v2/generator.mjs';
import {validate} from '../../../engine/queue.mjs';
const catalog=JSON.parse(readFileSync(new URL('../e05-v2/catalog.json',import.meta.url)));
const HASH=/^[a-f0-9]{64}$/, REF=/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;
const ref=x=>typeof x==='string'&&REF.test(x);
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
const sha=b=>createHash('sha256').update(b).digest('hex');
const copy=x=>structuredClone(x);
const unique=a=>new Set(a).size===a.length;
const list=(a,b)=>Array.from({length:b-a+1},(_,i)=>i+a);
const utf8=(s)=>Buffer.from(s,'utf8');
const policy=Object.freeze({model:'E05-CP3-V3',maxCorePositions:10,maxCoreBytes:24576,maxContextBytes:12288,maxReviewRecords:25,maxLotPositions:64,maxReferencePositions:64});
export {policy};
// Input must be the CP2-approved private index reconstructed from exact bytes.
// 'text' is never returned. sha256 is verified, not generated as a substitute for the expected hash.
function chunks(b,max){
 let start=0,out=[];
 while(start<b.length){let end=Math.min(start+max,b.length);while(end<b.length&&(b[end]&192)===128)end--;assert(end>start,'UTF8 budget too small');out.push({start,end,sha256:sha(b.subarray(start,end))});start=end}
 return out.length?out:[{start:0,end:0,sha256:sha(b)}];
}
export function inputFromCP2({sourceRef,indexBytes,originalBytes,approvedIndexSha256,approvedSourceSha256,contextPositions={},settings={}}){
 const ix=Buffer.from(indexBytes),raw=Buffer.from(originalBytes);
 assert(sha(ix)===approvedIndexSha256&&sha(raw)===approvedSourceSha256,'CP2 approved hashes do not match bytes');
 const parsed=JSON.parse(ix.toString('utf8'));
 assert(parsed.sha256===approvedSourceSha256&&Array.isArray(parsed.messages)&&parsed.messages.length>0,'index/original mismatch');
 const decoder=new TextDecoder('utf-8',{fatal:true});let priorEnd=parsed.preamble?.[1];
 assert(Number.isSafeInteger(priorEnd)&&priorEnd>=0&&parsed.preamble[0]===0,'invalid preamble');
 const messages=parsed.messages.map((m,i)=>{
  assert(m.position===i+1&&/^T-[0-9]{6}$/.test(m.code)&&m.byte_start===priorEnd&&Number.isSafeInteger(m.byte_end_exclusive)&&m.byte_end_exclusive>m.byte_start&&m.byte_end_exclusive<=raw.length,'index offset/identity mismatch');
  const block=raw.subarray(m.byte_start,m.byte_end_exclusive);priorEnd=m.byte_end_exclusive;
  assert(sha(block)===m.message_sha256&&m.message_sha256===m.original_message_sha256&&m.byte_start===m.original_byte_start&&m.byte_end_exclusive===m.original_byte_end_exclusive,'message/index mismatch');
  const text=decoder.decode(block);assert(utf8(text).equals(block),'message is not exact UTF8');
  return {position:m.position,t:m.code,text,sha256:m.message_sha256,contextPositions:contextPositions[m.position]??[]};
 });
 assert(parsed.footer?.[0]===priorEnd&&parsed.footer?.[1]===raw.length,'uncovered suffix');
 return {sourceRef,indexSha256:approvedIndexSha256,sourceSha256:approvedSourceSha256,messages,settings};
}
export function buildSourcePlan({sourceRef,indexSha256,messages,settings={}}){
 assert(ref(sourceRef)&&HASH.test(indexSha256)&&Array.isArray(messages)&&messages.length>0,'CP2 identity/index missing');
 const p={...policy,...settings};assert(Object.keys(settings).every(k=>k!=='model'&&Object.hasOwn(policy,k)),'unknown policy');
 for(const k of Object.keys(policy).filter(x=>x!=='model'))assert(Number.isSafeInteger(p[k])&&p[k]>0&&p[k]<=policy[k],'invalid budget '+k);
 assert(p.maxLotPositions>=p.maxCorePositions&&p.maxCoreBytes>=4&&p.maxContextBytes>=4,'UTF8 budget too small');
 const rows=messages.map((m,i)=>{
  assert(m.position===i+1&&ref(m.t)&&typeof m.text==='string'&&HASH.test(m.sha256),'invalid index row');
  const b=utf8(m.text);assert(sha(b)===m.sha256,'source hash mismatch '+m.position);
  const links=m.contextPositions??[];assert(Array.isArray(links)&&unique(links)&&links.every(n=>Number.isInteger(n)&&n>=1&&n<=messages.length&&n!==m.position),'invalid causal context');
  return {position:m.position,t:m.t,sha256:m.sha256,bytes:b.length,fragments:chunks(b,p.maxCoreBytes),contextPositions:[...links].sort((a,b)=>a-b)};
 });
 assert(unique(rows.map(m=>m.t)),'duplicated T');
 const batches=[];let current=[],size=0;
 for(const r of rows){if(current.length&&(current.length>=p.maxCorePositions||size+r.bytes>p.maxCoreBytes)){batches.push(current);current=[];size=0} current.push(r.position);size+=r.bytes;if(r.bytes>p.maxCoreBytes){batches.push(current);current=[];size=0}}
 if(current.length)batches.push(current);
 const lotBatches=[];let lot=[],count=0;
 for(const core of batches){if(lot.length&&count+core.length>p.maxLotPositions){lotBatches.push(lot);lot=[];count=0}assert(core.length<=p.maxLotPositions,'lot smaller than shard');lot.push(core);count+=core.length}
 if(lot.length)lotBatches.push(lot);
 assert(lotBatches.length+3<=99,'executor limit: new approved plan required, never truncate');
 const scopes={},positions=rows.map(r=>r.position);
 const getCtx=core=>[...new Set(core.flatMap(n=>[n-1,n+1,...rows[n-1].contextPositions]).filter(n=>n>=1&&n<=rows.length&&!core.includes(n)))].sort((a,b)=>a-b);
 function makeLot(kind,cores,number){
  const shards=cores.map((core,i)=>{
   const id='M'+String(i+1).padStart(3,'0'),scopeRef='V3-B'+String(number).padStart(2,'0')+'-'+id;
   const context=getCtx(core);let remaining=p.maxContextBytes;
   // Context is referential only. Supply bounded excerpts with offsets; preserve whole-source hash/ref and explicit omitted bytes.
   const contextRefs=context.map(n=>{const b=utf8(messages[n-1].text);let end=Math.min(b.length, Math.floor(remaining/Math.max(1,context.length)));while(end>0&&end<b.length&&(b[end]&192)===128)end--;remaining-=end;return {position:n,t:rows[n-1].t,sourceSha256:rows[n-1].sha256,start:0,end,sha256:sha(b.subarray(0,end)),omittedBytes:b.length-end}});
   scopes[scopeRef]={kind,core:core.map(n=>rows[n-1]),context:contextRefs,localOnly:true,unresolvedPolicy:'ABSTAIN_AND_LINK',maxReviewRecords:p.maxReviewRecords};
   return {id,core,context,scopeRef,independenceProofRef:kind==='ANALYSIS'?'LOCAL-DOCUMENTARY-'+scopeRef:null};
  });
  return {number,kind,positions:cores.flat(),shards,requiresLotAcceptance:false,lotAcceptanceBasis:null};
 }
 const lots=lotBatches.map((cores,i)=>makeLot('ANALYSIS',cores,i+1));
 // Retain the three protected reference phases. They consume bounded ledger slices, not another raw full-session scan.
 const refBatches=Array.from({length:Math.ceil(positions.length/p.maxReferencePositions)},(_,i)=>positions.slice(i*p.maxReferencePositions,(i+1)*p.maxReferencePositions));
 for(const kind of ['RECONCILIATION','IDENTITY_AUDIT','REFERENTIAL_CONSOLIDATION'])lots.push(makeLot(kind,refBatches,lots.length+1));
 const manifest={sourceRef,positions,maxPositionsPerShard:Math.max(p.maxCorePositions,p.maxReferencePositions),lots};
 v2.validateCP3Manifest(manifest);
 return {model:p.model,indexSha256,policy:p,manifest,scopes,sourceCount:rows.length,analysisLots:lotBatches.length};
}
export function makeInstance(options,{ceiling,capacityRef}){
 const sr=options?.sessionRef;if(/^SES-\d{6}$/.test(sr))assert(Number(sr.slice(4))>=10,"V3 never migrates Session 9 or older");
 assert(Number.isSafeInteger(ceiling)&&ceiling>=1&&ceiling<=24&&ref(capacityRef),'current verified capacity required');
 const initial=v2.generateInstance(catalog,options);
 initial.state.maxParallel=ceiling;validate(initial.state);
 // Versioned envelope, V2-compatible engine state. Never created by resuming a live V2 board.
 return {model:policy.model,initial,capacityRef};
}
function addFragment(additions,anchor,reviewAnchor,scope,fragment,piece){
 const suffix='-F'+String(piece+1).padStart(3,'0'),old=anchor.id;
 const ex={...copy(anchor),id:old+suffix,contractPath:'tarefas/'+old+suffix+'.json',title:'Extrair fragmento de mensagem longa',description:'Instant: extrair apenas o intervalo UTF-8 do fragmento; apontar candidatos, citações e fronteiras não resolvidas. Não declarar cobertura da posição, não emitir I ou efeitos. '+anchor.description,scope:{...anchor.scope,fragment,position:scope.position,centralCoverage:false},dependsOn:[...anchor.dependsOn]};
 const re={...copy(reviewAnchor),id:reviewAnchor.id+suffix,contractPath:'tarefas/'+reviewAnchor.id+suffix+'.json',title:'Revisar fragmento independentemente',description:'Instant: verificar evidência e lacunas do intervalo; sem certificar toda a posição. '+reviewAnchor.description,scope:copy(ex.scope),dependsOn:[ex.id]};
 assert(!additions[ex.id]&&!additions[re.id],'fragment collision');additions[ex.id]=ex;additions[re.id]=re;return re.id;
}
// Private fresh source plan must be reproduced and matched; the plan still requires live V2 receipts, explicit adoption and EXTEND_PLAN CAS.
const canonical=v=>Array.isArray(v)?'['+v.map(canonical).join(',')+']':v!==null&&typeof v==='object'?'{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}':JSON.stringify(v);
// The caller must persist the actual user act and verify the source hashes.
// This constructs the exact Python executor contract, not a human approval.
export function materializePlanAuthorization({sourcePlan,sourceInput,session,cp2,decisionEvidenceSha256,plannerSha256,approvedBy}){
 assert(/^SES-\d{6}$/.test(session)&&Number(session.slice(4))>=10,'future session required');
 assert(approvedBy==='renatoemydio'&&HASH.test(decisionEvidenceSha256)&&HASH.test(plannerSha256),'explicit plan approval proof missing');
 assert(JSON.stringify(sourcePlan)===JSON.stringify(buildSourcePlan(sourceInput)),'source plan mismatch');
 assert(cp2?.index_sha256===sourceInput.indexSha256&&HASH.test(cp2?.source_sha256)&&sourceInput.sourceSha256===cp2.source_sha256&&/^[a-f0-9]{40}$/.test(cp2.approved_commit),'CP2 exact binding missing');
 const kindMap={ANALYSIS:'analysis',RECONCILIATION:'causal_reconciliation',IDENTITY_AUDIT:'identity_audit',REFERENTIAL_CONSOLIDATION:'consolidation'};
 const plan=sourcePlan.manifest.lots.map(l=>[kindMap[l.kind],l.kind==='ANALYSIS'?l.positions[0]:null,l.kind==='ANALYSIS'?l.positions.at(-1):null]);
 const review_positions=Object.fromEntries(sourcePlan.manifest.lots.filter(l=>l.kind!=='ANALYSIS').map(l=>[String(l.number),l.positions]));
 const fields={plan,review_positions,cp2,source_count:sourcePlan.sourceCount,version:policy.model};
 return {...fields,kind:'cp3-plan-authorization',session,campaign_id:'1f5b0631-cee3-42a1-aa4a-b7fb67453163',approved_by:approvedBy,coordinator:'Gepeto',scope:'DOCUMENTARY_ONLY',effects_authorized:false,final_player_approval_required:true,material_decisions_reserved:true,decision_evidence_sha256:decisionEvidenceSha256,planner_sha256:plannerSha256,plan_sha256:sha(utf8(canonical(fields)))};
}
export function expand(instance,state,sourcePlan,sourceInput,adoptionRef,planAuthorization){
 assert(instance?.model===policy.model&&ref(adoptionRef),'model needs exact adoption reference');
 assert(planAuthorization&&canonical(planAuthorization)===canonical(materializePlanAuthorization({sourcePlan,sourceInput,session:planAuthorization.session,cp2:planAuthorization.cp2,decisionEvidenceSha256:planAuthorization.decision_evidence_sha256,plannerSha256:planAuthorization.planner_sha256,approvedBy:planAuthorization.approved_by})),'exact plan authorization required');
 const planRef='historico/'+planAuthorization.session+'/cp3/aceites/plano-v3.json';
 assert(instance.initial?.manifest?.boardId===state.boardId&&instance.initial.manifest.sessionRef===planAuthorization.session,'instance/session mismatch');
 assert(JSON.stringify(sourcePlan)===JSON.stringify(buildSourcePlan(sourceInput)),'source plan not reproducible');
 const result=v2.planLiveCP3Expansion(catalog,instance.initial.manifest,state,sourcePlan.manifest);
 const a=result.additions;let previous=null;
 for(const lot of sourcePlan.manifest.lots){
  const prefix='CP3-B'+String(lot.number).padStart(2,'0')+'-';
  for(const s of lot.shards){
   const e=a[prefix+'L02-'+s.id],r=a[prefix+'L03-'+s.id],scope=sourcePlan.scopes[s.scopeRef];
   // Independence applies only to provisional local readings; cross-message truth remains unresolved.
   e.dependsOn=['CP3-MANIFEST',...(lot.kind==='ANALYSIS'?[]:[previous])];
   e.description='Instant. Entregue posição, classificação, justificativa e citação literal; o coordenador deriva T/hash/offsets sem contagem manual. Extração estritamente local e provisória de evidências; fatos, relatos, intenções, hipóteses e lacunas separados. Nunca decidir novidade, identidade canônica, causalidade global ou efeitos. Se faltar contexto, informar a referência e reter decisão. '+e.description;
   r.description='Instant. Revisor distinto; revisar em lotes de até '+sourcePlan.policy.maxReviewRecords+' registros, somente divergências materiais, sem repetir extração. '+r.description;
   if(lot.kind!=='ANALYSIS'){
    e.description='Instant. Fase referencial: limitar cada turno a 25 registros; subdividir por grupo causal se necessário, sem perder chaves e sem exigir uma resposta extensa. Somente ledger e provas do estágio precedente; consultar original específico se necessário. Não recontar cobertura central; dúvidas globais permanecem para L04. '+e.description;
    r.description='Instant. Revisão referencial, sem recontagem central. '+r.description;
   }else{
    const fragments=scope.core.filter(x=>x.fragments.length>1).flatMap(x=>x.fragments.map((f,i)=>({x,f,i})));
    if(fragments.length){
     assert(scope.core.length===1,'oversized message must be alone');
     e.dependsOn=fragments.map(({x,f,i})=>addFragment(a,e,r,x,f,i));
     e.description='Instant. Integrar somente resultados dos fragmentos revisados, verificar fronteiras, ordenar e deduplicar; só agora computar a posição uma vez. '+e.description;
    }
   }
  }
  const prep=a[prefix+"L05"],apply=a[prefix+"L10"],review=a[prefix+"L09"],readback=a[prefix+"L12"];
  prep.authorizationScope="CP3_V3_PLAN_AUTHORIZED";prep.scope={...prep.scope,planRef,planSha256:planAuthorization.plan_sha256,executor:policy.model};prep.description="Preparar via workflow oficial CP3 V3 com plano autorizado, CP2 e recibos tecnicos encadeados. Nenhum efeito. "+prep.description;
  review.scope={...review.scope,planRef,planSha256:planAuthorization.plan_sha256,executor:policy.model};review.description="Revisar candidato exato, prova independente por grupos de ate 25, reservar decisoes materiais. "+review.description;
  apply.authorizationScope="CP3_V3_TECHNICAL_VERIFIED_PACKAGE";apply.scope={...apply.scope,planRef,planSha256:planAuthorization.plan_sha256,executor:policy.model};apply.description="Consolidar exclusivamente pelo workflow CP3 V3: plano autorizado, pacote exato, recibo tecnico independente e decisao humana especifica se material. Sem aceite administrativo por lote; nenhum efeito. "+apply.description;
  readback.scope={...readback.scope,planRef,planSha256:planAuthorization.plan_sha256,executor:policy.model};
  previous=prefix+'L12';
 }
 // Verify the derived DAG and unchanged previous checkpoint dependencies.
 validate({...state,tasks:{...state.tasks,...a,'CP3-04':{...state.tasks['CP3-04'],dependsOn:result.dependencyUpdates['CP3-04']}}});
 result.contracts=Object.fromEntries(Object.entries(a).map(([id,t])=>[id,copy(t)]));
 result.modelEnvelope={model:policy.model,adoptionRef,indexSha256:sourcePlan.indexSha256,sourceRef:sourcePlan.manifest.sourceRef,planSha256:planAuthorization.plan_sha256,planRef,sourcePlanSha256:sha(utf8(JSON.stringify(sourcePlan))),finalPlayerApprovalRequired:true,initialManifest:result.manifest};
 return result;
}
// Local result verification is structural; reviewer, not code, adjudicates truth.
export function verifyExtraction({scope,records,messages}){
 assert(scope?.kind==='ANALYSIS'&&Array.isArray(records)&&Array.isArray(messages),'invalid result');
 const by=new Map(scope.core.map(r=>[r.position,r]));
 assert(records.length===by.size&&unique(records.map(r=>r.position)),'missing or repeated position');
 const candidateIds=[];
 for(const r of records){
  const src=by.get(r.position),original=messages[r.position-1];assert(src&&original&&original.t===src.t&&sha(utf8(original.text))===src.sha256&&r.t===src.t&&r.sourceSha256===src.sha256,'unverified source/T');
  assert(['CANDIDATES','NO_OCCURRENCE','UNRESOLVED'].includes(r.disposition)&&typeof r.reason==='string'&&r.reason.trim()&&Array.isArray(r.candidates),'invalid disposition');
  assert((r.disposition==='CANDIDATES')===Boolean(r.candidates.length)||r.disposition==='UNRESOLVED','empty candidate assertion');
  for(const c of r.candidates){assert(ref(c.id)&&!/^I-/.test(c.id)&&['FACT','REPORT','INTENTION','HYPOTHESIS','DECISION','EFFECT_CANDIDATE','CONTEXT'].includes(c.kind)&&typeof c.evidence?.quote==='string'&&c.evidence.quote.trim()&&Number.isSafeInteger(c.evidence.start)&&Number.isSafeInteger(c.evidence.end)&&c.evidence.start>=0&&c.evidence.end>c.evidence.start&&c.evidence.end<=src.bytes&&utf8(original.text).subarray(c.evidence.start,c.evidence.end).equals(utf8(c.evidence.quote))&&c.effectApplied===false&&Array.isArray(c.links),'invalid candidate or effect');candidateIds.push(c.id)}
 }
 assert(unique(candidateIds),'duplicated candidate id');
 return {positions:records.length,candidates:candidateIds.length,semanticVerified:false,globalCausalityResolved:false};
}
// Instance workers supply meaning and literal evidence; code supplies mechanical
// identity/hash/byte offsets. The raw response is kept; all repairs are logged.
// No fuzzy match, semantic correction, guessed repeated quotation or effect.
export function hydrateExtraction({scope,records,messages}){
 assert(scope?.kind==='ANALYSIS'&&Array.isArray(records),'invalid result');
 const by=new Map(scope.core.map(r=>[r.position,r])),repairs=[];
 assert(records.length===by.size&&unique(records.map(r=>r.position)),'missing or repeated position');
 const normalized=records.map(r=>{
  const x=copy(r),src=by.get(x.position),original=messages[x.position-1];assert(src&&original&&original.t===src.t&&sha(utf8(original.text))===src.sha256,'unverified source');
  assert(x.t===undefined||x.t===src.t,'wrong T cannot be repaired');
  assert(x.sourceSha256===undefined||x.sourceSha256===src.sha256,'wrong source hash cannot be repaired');
  if(x.t===undefined){x.t=src.t;repairs.push({position:x.position,field:'t',kind:'DERIVED'});}
  if(x.sourceSha256===undefined){x.sourceSha256=src.sha256;repairs.push({position:x.position,field:'sourceSha256',kind:'DERIVED'});}
  if(x.disposition==='CANDIDATE'){repairs.push({position:x.position,field:'disposition',from:'CANDIDATE',to:'CANDIDATES'});x.disposition='CANDIDATES';}
  assert(Array.isArray(x.candidates),'invalid candidates');
  const raw=utf8(original.text);
  x.candidates=x.candidates.map(c=>{
   const q=c.evidence?.quote??c.quote;assert(typeof q==='string'&&q.trim(),'literal quotation required');const b=utf8(q),first=raw.indexOf(b),last=raw.lastIndexOf(b);
   assert(first>=0,'quote absent in designated source');let start=first;
   if(first!==last){const n=c.evidence?.start;assert(Number.isSafeInteger(n)&&n>=0&&raw.subarray(n,n+b.length).equals(b),'ambiguous repeated quote needs exact offset');start=n;}
   const end=start+b.length;
   if(c.evidence?.start!==start||c.evidence?.end!==end)repairs.push({position:x.position,candidateId:c.id,field:'evidence.offsets',from:[c.evidence?.start??null,c.evidence?.end??null],to:[start,end]});
   const z={...c,evidence:{start,end,quote:q}};delete z.quote;return z;
  });
  return x;
 });
 const proof=verifyExtraction({scope,records:normalized,messages});
 return {records:normalized,repairs,proof,semanticVerified:false};
}
export function reviewBatches(ids,limit=policy.maxReviewRecords){
 assert(Array.isArray(ids)&&unique(ids)&&ids.every(ref)&&Number.isInteger(limit)&&limit>0&&limit<=policy.maxReviewRecords,'invalid review batch');
 return Array.from({length:Math.ceil(ids.length/limit)},(_,i)=>ids.slice(i*limit,(i+1)*limit));
}




// Reconciliation work units after reviewed candidates exist. Coherence is established
// by evidence-backed keys supplied by reviewers, not guessed from text. Unresolved
// references are held; groups connected by a key are never deemed independent.
export function planCausalComponents(candidates,limit=policy.maxReviewRecords){
 assert(Array.isArray(candidates)&&Number.isInteger(limit)&&limit>0&&limit<=policy.maxReviewRecords,'invalid reconciliation limit');
 const by=new Map(),root=new Map(),firstByKey=new Map();
 for(const c of candidates){assert(ref(c.id)&&!by.has(c.id)&&Array.isArray(c.causalKeys)&&unique(c.causalKeys)&&c.causalKeys.every(ref)&&Array.isArray(c.unresolved)&&c.unresolved.every(ref),'invalid causal candidate');by.set(c.id,c);root.set(c.id,c.id)}
 function find(id){while(root.get(id)!==id){root.set(id,root.get(root.get(id)));id=root.get(id)}return id}
 function join(a,b){a=find(a);b=find(b);if(a!==b)root.set(b,a)}
 for(const c of candidates){for(const k of c.causalKeys){if(firstByKey.has(k))join(c.id,firstByKey.get(k));else firstByKey.set(k,c.id)}}
 const components=new Map();
 for(const c of candidates){const k=find(c.id);if(!components.has(k))components.set(k,[]);components.get(k).push(c)}
 const units=[];let group=0;
 for(const rows of components.values()){
  group++;const batches=reviewBatches(rows.map(r=>r.id),limit);let previous=null;
  for(const [i,ids] of batches.entries()){const id='CAUSE-'+group+'-'+(i+1),unresolved=[...new Set(ids.flatMap(x=>by.get(x).unresolved))];units.push({id,component:group,candidateIds:ids,dependsOn:previous?[previous]:[],unresolved,localOnly:true,mayFinalize:false});previous=id}
 }
 assert(units.flatMap(x=>x.candidateIds).length===candidates.length,'candidate coverage mismatch');
 return {units,unresolved:[...new Set(candidates.flatMap(c=>c.unresolved))],requiresFinalCrossComponentReconciliation:true};
}
