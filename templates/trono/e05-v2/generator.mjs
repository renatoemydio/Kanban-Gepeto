// Operational model only. Reuses normative E05 v1 IDs and the existing global reducer.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as v1 from '../e05/generator.mjs';
import {validate,validateGlobal} from '../../../engine/queue.mjs';
const baseBytes=readFileSync(new URL('../e05/catalog.json',import.meta.url));
const base=JSON.parse(baseBytes.toString('utf8'));
const baseGen=readFileSync(new URL('../e05/generator.mjs',import.meta.url));
const gitBlob=x=>createHash('sha1').update(Buffer.concat([Buffer.from('blob '+x.length+'\0'),x])).digest('hex');
const check=(x,m)=>{if(!x)throw Error(m)};
const clone=x=>JSON.parse(JSON.stringify(x));
const plain=x=>x&&typeof x==='object'&&!Array.isArray(x);
const arr=Array.isArray,unique=a=>new Set(a).size===a.length;
const token=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(x);
const sha=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x)&&!/^0+$/.test(x);
const path=x=>typeof x==='string'&&x.length>0&&x.length<=1024&&!x.startsWith('/')&&!x.includes('\\')&&!x.includes('://')&&!x.split('/').some(v=>v==='..'||v==='.'||!v)&&!/[\u0000-\u001f]/.test(x);
const proof=x=>x&&sha(x.commit)&&sha(x.blob)&&path(x.path);
const eqProof=(a,b)=>proof(a)&&proof(b)&&['commit','path','blob'].every(k=>a[k]===b[k]);
const only=(o,ks)=>check(plain(o)&&Object.keys(o).every(k=>ks.includes(k)),'Campos não permitidos');
const stable=x=>arr(x)?x.map(stable):plain(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const GATES=['CP1-04','CP2-04','CP3-04','CP4-06','CP5-06','CP6-06','CP7-05','CP8-06','CP9-03','CP10-03'];
const STAGES=['L02','L03','L04','L05','L09','L10','L12'];
const SAFE_UNITS=['CP1-02','CP2-01','CP4-02','CP4-03','CP5-01','CP6-01','CP8-01','CP8-02','CP8-03','CP8-04','CP11.A-02','CP11.A-03','CP11.B-03','CP11.C-01'];
const specialReads=['CP7-03','CP7-05','CP8-05'];
const common=' N0: identidade/corte/escopo/autorização; N1: contrato e normas; N2: dependências e provas; N3: originais e fontes estritamente necessárias. Cada saída/lote registra cobertura, causa, versão, prova, pendência e próximo intervalo; publicar e reler antes de atualizar marco. Não repetir escrita/efeito em retorno incerto.';
const instant=' Confirmar modo Instant e chip GitHub realmente selecionado em cada envio. O contrato declarativo não é o estado vivo: conferir CAS de RESERVE/ATTACH_CHAT, tentativa, chatRef, lease válida, autorização vigente e dependências antes do diagnóstico. Recuperar checkpoint e destino antes de retry; nunca exigir aceite administrativo de conveniência.';
const manual=' Execução técnica pelo coordenador, sem Work/Codex por padrão, em reserva manual global válida quando houver lock. Conferir autorização e recibo real, não tratar prova de execução técnica como aceite do jogador.';
export function validateCatalog(c){
 v1.validateCatalog(base);
 check(c?.schemaVersion===1&&c.templateId===base.templateId&&c.templateVersion==='2'&&c.baseTemplateVersion==='1','Catálogo E05 v2 inválido');
 check(c.baseCatalogBlob===gitBlob(baseBytes)&&c.baseGeneratorBlob===gitBlob(baseGen),'Base v1 alterada');
 check(equal(c.resourceLocks,base.resourceLocks)&&equal(c.independentUnitOps,SAFE_UNITS)&&equal(c.cp3Stages.map(x=>x.id),STAGES),'Locks/paralelismo/estágios divergem');
 check(c.guardrails.maxGlobalParallel===2&&c.guardrails.activePollTargetSeconds===30&&c.guardrails.recoveryIntervalMinutes===30&&c.guardrails.allowAutomaticWorkOrCodex===false&&c.guardrails.automaticDeletion===false&&equal(c.guardrails.acceptanceGates,GATES),'Guardrails divergentes');
 check(equal(c.ops.map(x=>x.id),base.ops.map(x=>x.id))&&equal(c.ops.filter(x=>x.requiresAcceptance).map(x=>x.id),GATES),'76 tipos/10 aceites normativos obrigatórios');
 for(const [key,value] of Object.entries(base.references))check(equal(c.references[key],value),'Fonte normativa anterior alterada');
 for(const r of Object.values(c.references))check(path(r.path)&&sha(r.sha),'Referência inválida');
 for(const [i,o] of c.ops.entries()){
  const p=base.ops[i];check(equal(o.dependsOn,p.dependsOn)&&o.version==='2'&&!o.authorized&&o.attempts===0&&o.parallelizable===SAFE_UNITS.includes(o.id),'Semântica/estado do tipo divergente '+o.id);
  check(['INSTANT','MANUAL'].includes(o.executionMode),'Modo inválido');
  if(p.mode==='write')check(o.executionMode==='MANUAL'&&o.lockKeys.includes(c.resourceLocks.canonical),'Escrita protegida deve ser coordenada');
  check(o.id==='CP3-03'||o.mode!=='write'||o.executionMode==='MANUAL','Escrita sem coordenador');
  check(o.references.every(k=>c.references[k])&&o.description&&o.criteria&&o.owner&&arr(o.lockKeys)&&unique(o.lockKeys)&&o.lockKeys.every(k=>Object.values(c.resourceLocks).includes(k)),'Contrato incompleto');
 }
 check(c.ops.find(x=>x.id==='CP10-04').trigger==='CP10_PUBLICATION_PREFLIGHT_VERIFIED'&&c.ops.find(x=>x.id==='CP11.A-01').authorizationScope==='CP11_POST_CP10','Gates protegidos ausentes');
 return true;
}
function checkedUnits(c,units){
 only(units,Object.keys(units));for(const [id,rows] of Object.entries(units)){
  check(SAFE_UNITS.includes(id)&&arr(rows)&&rows.length>0&&rows.length<=999&&unique(rows.map(x=>x.unitRef))&&unique(rows.map(x=>x.scopeRef)),'Somente extrações/leitura independentes podem ser subdivididas');
  for(const u of rows){only(u,['unitRef','scopeRef','sourceRef','contextRef','independenceProofRef']);check(Object.values(u).every(token)&&Object.keys(u).length===5,'Recorte/contexto/prova causal de independência exigidos')}
 }return units;
}
function decorate(t,o){
 const executionMode=o.executionMode??t.executionMode;
 return {...t,title:o.title??t.title,description:o.description+common+(executionMode==='INSTANT'?instant:manual),criteria:o.criteria,owner:o.owner??t.owner,mode:o.mode,executionMode,version:'2',lockKeys:[...o.lockKeys],authorizationScope:o.authorizationScope??t.authorizationScope,references:[...(o.references??t.references)],requiresIndependentReviewer:o.requiresIndependentReviewer===true,trigger:o.trigger??t.trigger,triggerSatisfied:!(o.trigger??t.trigger)};
}
function build(c,p){
 validateCatalog(c);
 only(p,['instanceId','sessionRef','campaignRef','sourceRevision','deferredSource','sourceAuthorizationRef','originalRef','parallelUnits','snapshots','includeManualFicha']);
 check(token(p.instanceId)&&token(p.sessionRef)&&token(p.campaignRef),'Identidade inválida');
 const deferredSource=p.deferredSource===true;
 check(p.deferredSource===undefined||typeof p.deferredSource==='boolean','Flag inválida');
 const authorization=p.sourceAuthorizationRef??null, original=p.originalRef??null;
 check(deferredSource?p.sourceRevision===null&&authorization===null&&original===null:sha(p.sourceRevision)&&token(authorization)&&token(original),'Fonte, autorização e original opacos reais exigidos ou diferidos explicitamente');
 const units=checkedUnits(c,p.parallelUnits??{});
 const old=v1.generateInstance(base,{instanceId:p.instanceId,sessionRef:p.sessionRef,campaignRef:p.campaignRef,sourceRevision:p.sourceRevision,deferredSource,sourceAuthorizationRef:authorization,unitsByOperation:Object.fromEntries(Object.entries(units).map(([id,a])=>[id,a.map(x=>x.unitRef)])),snapshots:p.snapshots??null,includeManualFicha:p.includeManualFicha});
 const byId=Object.fromEntries(c.ops.map(o=>[o.id,o])), contracts={};
 for(const [id,t] of Object.entries(old.contracts)){
  let v;
  if(t.complementary){
    const executionMode=t.executionMode==='HUMAN'?'MANUAL':'INSTANT';
    const details={
      'FICHA-01':'Ato complementar posterior ao CP10, somente se solicitado separadamente. Recuperar exportações privadas e revisão atual real; verifique identidade/vínculo, revisão e bytes; não repetir CP4/5.',
      'FICHA-02':'Comparar snapshots privados, revisão viva e Markdown CP4/CP5 aceito por causa/alvo/evento; identificar somente deltas não aplicados, sem recálculo duplicado.',
      'FICHA-03':'Expor proposta exata de mudanças, estado anterior/atual/esperado e prova; aguardar aceite específico vinculado à versão. Não invocar aplicação.',
      'FICHA-04':'Somente com autorização própria posterior à proposta aceita e lock fichaUI: Gepeto utiliza interface oficial, confirma revisão antes, aplica apenas deltas autorizados não aplicados; retorno incerto exige prova, jamais repetir. Sem ferramenta técnica/API no Instant.',
      'FICHA-05':'Reexportar JSON oficial pós-ato, verificar conteúdo/identidade/revisão/recibo e conferir todos deltas autorizados, guardar bytes na fonte privada; registrar prova opaca sem expor snapshot.'
    };
    v={...t,executionMode,version:'2',description:details[id]+common+(executionMode==='INSTANT'?instant:manual),criteria:'Causa e revisão exatas, prova recuperável, sem duplicidade; JSON bruto privado; nenhum efeito por conclusão documental.',requiresIndependentReviewer:id==='FICHA-02'};
  }else{
    const o=byId[t.typeRef];v=decorate(t,o);
    if(id==='CP3-MANIFEST')v={...v,title:'Manifesto CP3 e fronteiras',description:'Somente após CP2 aceito e relido: fixar todas as posições centrais por fonte, revisão e causalidade; lotes de análise com cobertura exata, recortes referenciais separados. Shards explícitos com linhas e fronteiras de contexto; prova de independência para leitura paralela, sem I/efeito. Lote só pede autorização humana excepcional ligada à alteração material ou ato reservado.'+common+instant,criteria:'Manifesto real publicado e relido, posições/recortes e fontes exatos; não autoriza produção ou emissão.',requiresAcceptance:false,trigger:null,triggerSatisfied:true};
    if(t.unitRef){const u=units[t.typeRef].find(x=>x.unitRef===t.unitRef);check(u,'Recorte sem prova');delete v.unitRef;v.scope={...u,phase:'EXTRACAO_READ_ONLY'};v.requiresAcceptance=false;v.description+=' Produzir saída isolada; nenhuma conciliação causal/efeito ou escrita canônica; encaminhar fronteiras ao agregador.'}
    if(units[id])v.description+=' Integrar saídas de leitura, preservar duplas revisões e fronteiras; não reexecutar a extração já provada.';
    if(id==='CP3-04'){v.trigger='CP3_PLAN_MATERIALIZED';v.triggerSatisfied=false;v.dependsOn=['CP3-MANIFEST']}
  }
  contracts[id]=v;
 }
 const manifest={...old.manifest,templateVersion:'2',originalRef:original,parallelUnits:clone(units),cp3Materialized:false,cp3Manifest:null,sourceVerificationRequired:true};
 delete manifest.unitsByOperation;
 const state={...old.state,templateId:c.templateId,templateVersion:'2',eventReceipts:{},tasks:Object.fromEntries(Object.entries(contracts).map(([id,t])=>[id,{...clone(t),status:'PLANEJADA',authorized:false,acceptance:null,evidence:null}]))};
 validate(state);
 return {manifest,state,contracts};
}
export function generateInstance(c,p){const x=build(c,p);validateInstance(c,x);return x}
function options(m){return {instanceId:m.boardId,sessionRef:m.sessionRef,campaignRef:m.campaignRef,sourceRevision:m.sourceRevision,deferredSource:m.deferredSource,sourceAuthorizationRef:m.sourceAuthorizationRef,originalRef:m.originalRef,parallelUnits:m.parallelUnits,snapshots:m.snapshots,includeManualFicha:m.includeManualFicha}}
export function validateInstance(c,x){
 check(x?.manifest&&equal(x,build(c,options(x.manifest))),'Instância v2 inicial intacta exigida; não reiniciar estado vivo');
 const s=x.state;validate(s);check(s.status==='PAUSADO'&&s.revision===0&&s.scheduleRef===null&&s.coordinatorLease===null&&s.maxParallel===2&&s.globalLockRequired===true,'Plano não pausado');
 check(equal(Object.values(s.tasks).filter(t=>t.requiresAcceptance&&!t.complementary).map(t=>t.id),GATES),'Aceites normativos divergentes');
 check(Object.values(s.tasks).every(t=>!t.authorized&&t.status==='PLANEJADA'&&t.attempts===0&&(!t.trigger||!t.triggerSatisfied)),'Estado inicial adulterado');
 return true;
}
export function materializeSource(c,x,input){
 validateInstance(c,x);only(input,['sourceRevision','authorizationRef','originalRef']);check(x.manifest.deferredSource&&sha(input.sourceRevision)&&token(input.authorizationRef)&&token(input.originalRef),'Fonte diferida, autorização e original reais exigidos');
 return generateInstance(c,{...options(x.manifest),sourceRevision:input.sourceRevision,deferredSource:false,sourceAuthorizationRef:input.authorizationRef,originalRef:input.originalRef});
}
// Explicit manifest. The core has exact once coverage in ANALYSIS, context is
// read only and must cover both immediate neighbours of each boundary.
export function validateCP3Manifest(m){
 only(m,['positions','maxPositionsPerShard','lots','sourceRef']);
 check(token(m.sourceRef)&&arr(m.positions)&&m.positions.length>=1&&m.positions.length<=10000&&m.positions.every((n,i)=>n===i+1),'Posições contíguas e fonte comprovada exigidas');
 check(Number.isInteger(m.maxPositionsPerShard)&&m.maxPositionsPerShard>=1&&m.maxPositionsPerShard<=100&&arr(m.lots)&&m.lots.length>0&&m.lots.length<=99,'Limite/lotes inválidos');
 const covered=new Set();let referential=false;
 for(const [index,l] of m.lots.entries()){
  only(l,['number','kind','positions','shards','requiresLotAcceptance','lotAcceptanceBasis']);
  check(l.number===index+1&&['ANALYSIS','RECONCILIATION','IDENTITY_AUDIT','REFERENTIAL_CONSOLIDATION'].includes(l.kind)&&typeof l.requiresLotAcceptance==='boolean','Lote inválido');
  check(arr(l.positions)&&l.positions.length>0&&unique(l.positions)&&l.positions.every((n,j)=>m.positions.includes(n)&&(!j||n>l.positions[j-1])),'Posições de lote inválidas');
  if(l.requiresLotAcceptance){only(l.lotAcceptanceBasis,['kind','proofRef']);check(['MATERIAL_CHANGE','RESERVED_AUTHORITY'].includes(l.lotAcceptanceBasis.kind)&&token(l.lotAcceptanceBasis.proofRef),'Aceite de lote excepcional requer prova material/autoridade reservada')}else check(l.lotAcceptanceBasis==null,'Não criar aceite de conveniência');
  if(l.kind==='ANALYSIS'){check(!referential,'Análise após referencial');for(const n of l.positions){check(!covered.has(n),'Posição central repetida');covered.add(n)}}else referential=true;
  check(arr(l.shards)&&l.shards.length>0,'Shards explícitos com fronteiras exigidos');const aggregate=[];
  for(const [j,s] of l.shards.entries()){
   only(s,['id','core','context','scopeRef','independenceProofRef']);
   check(s.id==='M'+String(j+1).padStart(3,'0')&&token(s.scopeRef)&&arr(s.core)&&s.core.length>0&&s.core.length<=m.maxPositionsPerShard&&unique(s.core)&&s.core.every((n,i)=>l.positions.includes(n)&&(!i||n>s.core[i-1])),'Shard inválido');
   check(arr(s.context)&&unique(s.context)&&s.context.every(n=>m.positions.includes(n)&&!s.core.includes(n)),'Contexto deve ser somente leitura, não núcleo');
   for(const n of s.core)for(const x of [n-1,n+1])if(m.positions.includes(x)&&!s.core.includes(x))check(s.context.includes(x),'Fronteira imediata não coberta');
   check(s.independenceProofRef===null||l.kind==='ANALYSIS'&&token(s.independenceProofRef),'Leitura paralela só com prova explícita em análise');
   aggregate.push(...s.core);
  }
  check(equal(aggregate,l.positions),'Shards não correspondem ao lote');
 }
 check(covered.size===m.positions.length,'Cobertura incompleta');
 return true;
}
function receipt(t,accept=false){
 check(t&&t.status==='CONCLUIDA'&&t.authorized===true&&token(t.runId)&&t.releasedRunId===t.runId&&eqProof(t.evidence,t.verification)&&eqProof(t.evidence,t.releaseProof)&&t.releaseProof.runId===t.runId&&t.releaseProof.outcome==='FINISHED','Execução sem prova integral e liberação');
 if(accept)check(t.approval&&token(t.approval.receiptId)&&t.approval.version===t.version&&t.approval.blob===t.evidence.blob,'Aceite ausente/divergente');
 return {taskId:t.id,version:t.version,runId:t.runId,evidence:clone(t.evidence),approval:accept?clone(t.approval):null};
}
const unstarted=t=>t&&t.status==='PLANEJADA'&&!t.authorized&&t.attempts===0&&!t.runId&&!t.evidence&&!t.authorization&&!t.approval;
function task(c,id,title,description,criteria,dependsOn,{typeRef,mode='read',executionMode='INSTANT',locks=[],scope,requiresAcceptance=false,independent=false,trigger=null,authorizationScope}){
 check(token(id)&&unique(dependsOn),'Tarefa inválida');
 return {id,typeRef,title,description:description+common+(executionMode==='INSTANT'?instant:manual),criteria,owner:executionMode==='MANUAL'?'Coordenação/Controle':'Histórico/Crítica',mode,dependsOn,requiresAcceptance,version:'2',priority:50,attempts:0,contractPath:'tarefas/'+id+'.json',executionMode,authorized:false,authorizationScope:authorizationScope??(mode==='write'?'EXPLICIT_WRITE':'EXPLICIT_READ_OR_DRAFT'),lockKeys:locks,references:['protocol','contract','cp1-10','common','publication','resume'],trigger,triggerSatisfied:trigger===null,scope,requiresIndependentReviewer:independent,status:'PLANEJADA',acceptance:null,evidence:null};
}
export function planLiveCP3Expansion(c,manifest,state,m){
 validateCatalog(c);validate(state);
 check(manifest?.templateVersion==='2'&&!manifest.cp3Materialized&&manifest.cp3Manifest===null&&!manifest.deferredSource&&sha(manifest.sourceRevision),'Base inicial v2 com fonte real exigida');
 const initial=build(c,options(manifest));check(equal(manifest,initial.manifest),'Manifesto inicial alterado');
 check(state.templateVersion==='2'&&state.boardId===manifest.boardId&&state.revision>0&&state.globalLockRequired&&state.activationBlocked===false&&['PAUSADO','ATIVO'].includes(state.status)&&!state.coordinatorLease,'Estado vivo incompatível');
 check(equal(Object.keys(state.tasks).sort(),Object.keys(initial.state.tasks).sort()),'Expansão já materializada ou IDs divergentes');
 check(!Object.values(state.tasks).some(t=>t.runId&&t.releasedRunId!==t.runId),'Tentativa não liberada; reconciliar antes de expandir');
 const runtime=new Set(['authorized','triggerSatisfied','attempts','status','acceptance','evidence','version']);
 for(const [id,t] of Object.entries(initial.state.tasks)){
  const live=state.tasks[id];for(const [k,v] of Object.entries(t)){if(!runtime.has(k))check(equal(live[k],v),'Contrato incompatível '+id+'/'+k)}
  if(live.version!==t.version)check(token(live.version)&&arr(live.history)&&live.history.length>0,'Versão renovada sem trilha');
 }
 const cp2=receipt(state.tasks['CP2-04'],true),pm=receipt(state.tasks['CP3-MANIFEST']);
 function ancestors(id,seen=new Set()){for(const d of state.tasks[id].dependsOn){if(seen.has(d))continue;seen.add(d);receipt(state.tasks[d],state.tasks[d].requiresAcceptance===true);ancestors(d,seen)}}
 ancestors('CP2-04');
 check(unstarted(state.tasks['CP3-04'])&&state.tasks['CP3-04'].triggerSatisfied===false,'Auditoria CP3 já iniciada');
 validateCP3Manifest(m);
 const additions={},last=[],allPendingReviews=[];let previousLot=null,serialBarrier=null;
 const add=(id,title,desc,crit,deps,opt)=>{check(!additions[id]&&!state.tasks[id],'ID duplicado');additions[id]=task(c,id,title,desc,crit,[...new Set(deps)],opt)};
 const R=c.resourceLocks;
 for(const l of m.lots){
  const prefix='CP3-B'+String(l.number).padStart(2,'0')+'-',reviews=[],lotScope={lot:l.number,kind:l.kind,positions:l.positions,sourceRef:m.sourceRef};
  for(const s of l.shards){
   const extract=prefix+'L02-'+s.id,review=prefix+'L03-'+s.id,scope={...lotScope,core:s.core,context:s.context,scopeRef:s.scopeRef,independenceProofRef:s.independenceProofRef};
   const deps=['CP3-MANIFEST'];
   if(serialBarrier)deps.push(serialBarrier);
   if(!s.independenceProofRef)deps.push(...allPendingReviews);
   if(l.kind!=='ANALYSIS'&&previousLot)deps.push(previousLot);
   add(extract,'Extrair candidato por shard','Ler somente núcleo e contexto enumerados, preservar fronteiras abertas. Classificar fato, relato, intenção, hipótese, decisão e efeitos candidatos; nenhuma emissão ou efeito. Referencial não conta cobertura nova.','Saída por posição central, ausência fundamentada e referência T; sem I e sem escrita protegida.',deps,{typeRef:'CP3-01',scope});
   add(review,'Revisar extração por shard','Revisor distinto relê os mesmos recortes, verifica candidatos, estados, ausências e fronteiras. Corrigir só divergência do shard.','Prova independente e cobertura do núcleo, contexto apenas leitura.',[extract],{typeRef:'CP3-02',scope,independent:true});
   reviews.push(review);
   if(s.independenceProofRef)allPendingReviews.push(review);else{allPendingReviews.splice(0);serialBarrier=review}
  }
  const L04=prefix+'L04',L05=prefix+'L05',L09=prefix+'L09',L10=prefix+'L10',L12=prefix+'L12';
  add(L04,'Conciliar causalidade e fronteiras serialmente','Reunir revisões deste lote, checkpoints precedentes, candidatos abertos e causas compartilhadas. Conciliar T/I, atos e efeitos, não duplicar nem emitir. Conservar lacunas.','Manifesto de causas e candidatos exatos, conflito resolvido/retido, cobertura de posição e prova.',[...reviews,...(previousLot?[previousLot]:[])],{typeRef:'CP3-02',scope:lotScope,mode:'draft'});
  add(L05,'Preparar pacote V2 determinístico','Coordenador fixa base/head, causa e pedido. Usar preparador protegido V2 normal, quando aplicável publicar pedido isolado e executar somente executor autorizado; verificar execução, artefato, hashes e versão. Guardar recibos de cada subpasso; se nada a emitir, provar no-op; jamais inventar run ID, efeito ou pacote.','Pedido/execução/pacote verificados em sequência (ou no-op comprovado), sem consolidar identidade.',[L04],{typeRef:'CP3-02',scope:lotScope,mode:'write',executionMode:'MANUAL',locks:[R.canonical,R.workflow],authorizationScope:'EXACT_EXECUTOR_REQUEST'});
  add(L09,'Validar pacote independentemente','Revisor distinto confere candidato, hash, cobertura, causa, base, autorização e ausência de efeitos. Não pedir aceite de lote por conveniência; só excepcional por fundamento registrado.','Verificação integral do pacote/no-op e, se excepcional, aceite do artefato/revisão exatos.',[L05],{typeRef:'CP3-02',scope:{...lotScope,lotAcceptanceBasis:l.lotAcceptanceBasis??null},independent:true,requiresAcceptance:l.requiresLotAcceptance});
  add(L10,'Materializar resultado protegido','Coordenador consolida somente pacote validado autorizado no escritor V2, preflight fila, identidade e HEAD, CAS sem força, recibos e readback. No-op se provado; não reaplicar em retorno incerto.','Prova transacional ou no-op, sem duplicar I, ocorrência ou efeito, referências por causa.',[L09],{typeRef:'CP3-03',scope:lotScope,mode:'write',executionMode:'MANUAL',locks:[R.canonical,R.identities],authorizationScope:'EXACT_ACCEPTED_PACKAGE'});
  add(L12,'Reler checkpoint do lote','Conferir todos alvos e recibos, coverage, candidatos abertos, base e revisão; não repetir execução.' ,'Checkpoint íntegro publicado e relido, causas únicas e pendências explícitas.',[L10],{typeRef:'CP3-04',scope:lotScope,independent:true});
  previousLot=L12;last.push(L12);
 }
 const extended=['CP3-MANIFEST',...last];const tasks={...state.tasks,...additions,'CP3-04':{...state.tasks['CP3-04'],dependsOn:extended}};
 validate({...state,tasks});const contracts=Object.fromEntries(Object.entries(additions).map(([id,t])=>[id,{...clone(t)}]));
 const nextManifest={...clone(manifest),cp3Materialized:true,cp3Manifest:clone(m)};
 return {manifest:nextManifest,contracts,additions,dependencyUpdates:{'CP3-04':extended},proofReferences:{cp2,manifestTask:pm,sourceRevision:manifest.sourceRevision,boardId:manifest.boardId,expectedRevision:state.revision},requiredEvent:'EXTEND_PLAN',requiredAuthorizationScope:'PLAN_EXPANSION'};
}
// Form check on one fresh, remotely read state pair. The coordinator supplies
// the real CAS proof; no local function can authenticate remote source etc.
export function prepareDispatchEnvelope(input){
 only(input,['state','registry','contract','taskId','runId','chatRef','now','casProof','expectedRevision','expectedGlobalRevision']);
 const {state:b,registry:g,contract:c,taskId,runId,chatRef,now,casProof,expectedRevision,expectedGlobalRevision}=input;
 validate(b);validateGlobal(g);
 check(b.templateVersion==='2'&&b.status==='ATIVO'&&b.globalLockRequired&&b.activationBlocked===false&&b.revision===expectedRevision&&g.revision===expectedGlobalRevision,'Estado vivo/HEAD divergente; reler');
 only(casProof,['head','boardBlob','globalBlob','contractBlob']);check(Object.keys(casProof).length===4&&Object.values(casProof).every(sha),'Prova CAS da mesma revisão exigida');
 const t=b.tasks[taskId],l=g.leases[runId];
 check(t&&t.status==='EM_EXECUCAO'&&t.executionMode==='INSTANT'&&t.authorized===true&&t.runId===runId&&t.chatRef===chatRef&&token(runId)&&typeof chatRef==='string'&&/^CHAT-[A-Za-z0-9-]+$/.test(chatRef),'RESERVE e ATTACH_CHAT vivos exigidos antes do despacho');
 check(l&&l.boardId===b.boardId&&l.taskId===t.id&&l.version===t.version&&l.mode==='INSTANT'&&equal(l.lockKeys,t.lockKeys)&&Number.isFinite(Date.parse(now))&&Date.parse(now)>=Date.parse(l.acquiredAt)&&Date.parse(now)<Date.parse(l.expiresAt),'Lease válida correspondente exigida');
 check(t.authorization?.receiptId&&t.authorization.scope===t.authorizationScope&&(!t.trigger||t.triggerSatisfied===true&&proof(t.triggerProof)),'Autorização ou gatilho vivo ausente; não diagnosticar pelo contrato inicial');
 for(const id of t.dependsOn){receipt(b.tasks[id],b.tasks[id].requiresAcceptance===true)}
 for(const key of ['id','version','typeRef','contractPath','authorizationScope','mode','executionMode','dependsOn','lockKeys','description','criteria','references','scope','trigger'])check(equal(c[key],t[key]),'Contrato persistido não corresponde à tentativa: '+key);
 check(c.authorized===false,'Contrato declarativo inicial não deve ser estado vivo');
 return {boardId:b.boardId,taskId,runId,chatRef,version:t.version,authorizationRef:t.authorization.receiptId,expectedRevision:b.revision,expectedGlobalRevision:g.revision,casProof:clone(casProof),structuralVerificationOnly:true,confirmInstantAndGitHubEverySend:true,permitNewDispatch:false};
}
export function archiveEligible(task){
 if(!task?.chatRef)return false;try{receipt(task,task.requiresAcceptance===true);return true}catch{return false}
}
export function recoveryDisposition(input){
 only(input,['observed','proofRef']);check(token(input.proofRef),'Prova de reconciliação exigida');
 check(['CONFIRMADO','REJEITADO_SEM_EFEITO','INCERTO'].includes(input.observed),'Estado observado inválido');
 return {decision:input.observed==='CONFIRMADO'?'PRESERVAR_RECONCILIAR_MARCO':input.observed==='REJEITADO_SEM_EFEITO'?'REVALIDAR_BASE_MESMA_TENTATIVA':'BLOQUEAR_DEPENDENTE_RELER',automaticRetry:false,repeatEffect:false,deleteChat:false};
}
