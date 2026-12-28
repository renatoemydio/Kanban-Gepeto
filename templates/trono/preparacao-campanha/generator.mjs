// Revisão global periódica; catálogo administrativo, não procedimento de jogo.
import {check,only,token,unique,clone,equal,validateProfile,contract,makePlan,materialize,runnable,expansionGate,finishExpansion,productionUnits,unopened} from '../preparacao-common/profile-core.mjs';
export {runnable};
const ID='KG-TR-PREP-CAMPANHA';
const IDs=Array.from({length:13},(_,i)=>'C'+String(i).padStart(2,'0'));
const areas={UNIDADES:'C03',REGIOES:'C04',NUCLEOS:'C05',INTERFACES:'C06'};
const triggerKinds=['TRANSFORMACAO','TERRITORIO','RETENCAO_RECORRENTE','REGRA_MOTOR','ESTOQUE_ALCANCE','MANDATO'];
export function validateCatalog(c,k){
 validateProfile(c,k,ID,IDs);
 check(equal(c.modes,['AUDITORIA','REVISAO','AMPLIACAO'])&&c.defaultMode==='AUDITORIA','Modalidades divergentes');
 check(c.cadence.soft===3&&c.cadence.hard===5&&c.cadence.automaticExecution===false&&equal(c.cadence.triggerKinds,triggerKinds),'Cadência inválida');
 return true;
}
// Contagem de sessões fechadas, jamais tempo civil ou autorização de execução.
// O coordenador deve conferir que a série inicia no último P5/recorte pertinente,
// que a ordem é efetiva e que as referências opacas correspondem às provas reais.
export function evaluateCadence(c,k,input){
 validateCatalog(c,k);only(input,['baselineRef','closedSessions','triggers']);
 check(token(input.baselineRef)&&Array.isArray(input.closedSessions)&&Array.isArray(input.triggers),'Base e inventário de fechamentos obrigatórios');
 const s=new Map();
 for(const row of input.closedSessions){
  only(row,['sessionRef','closureProofRef','continuity']);
  check(token(row.sessionRef)&&token(row.closureProofRef)&&['CONCLUIDA','DIFERIDA_AUTORIZADA','PENDENTE'].includes(row.continuity),'Somente CP10 efetivo comprovado');
  if(s.has(row.sessionRef)){check(equal(s.get(row.sessionRef),row),'Fechamento divergente; reconciliar');continue}
  s.set(row.sessionRef,row);
 }
 const last3=[...s.keys()].slice(-3),reasons=[],proofs=new Set();
 for(const t of input.triggers){
  only(t,['kind','proofRef','affectedRefs','sessionRefs']);
  check(triggerKinds.includes(t.kind)&&token(t.proofRef)&&!proofs.has(t.proofRef)&&Array.isArray(t.affectedRefs)&&unique(t.affectedRefs)&&t.affectedRefs.every(token),'Gatilho sem prova/escopo');
  proofs.add(t.proofRef);
  check(Array.isArray(t.sessionRefs)&&unique(t.sessionRefs)&&t.sessionRefs.every(x=>s.has(x)),'Gatilho de sessão inválido');
  if(['TRANSFORMACAO','TERRITORIO'].includes(t.kind))check(t.affectedRefs.length>=2,'Mudança pontual pertence à pré-sessão');
  if(t.kind==='RETENCAO_RECORRENTE')check(t.affectedRefs.length>=1&&t.sessionRefs.length>=2&&t.sessionRefs.every(x=>last3.includes(x)),'Recorrência exige duas das últimas três sessões');
  if(['REGRA_MOTOR','ESTOQUE_ALCANCE'].includes(t.kind))check(t.affectedRefs.length>0,'Gatilho sem impacto material');
  reasons.push({kind:t.kind,proofRef:t.proofRef});
 }
 const n=s.size,latest=[...s.values()].at(-1);
 return {closedCount:n,phase:reasons.length||n>=c.cadence.hard?'REVISAO_DEVIDA':n>=c.cadence.soft?'TRIAGEM':'AGUARDAR',
  reasons,continuityScope:latest?.continuity==='PENDENTE'?'SOMENTE_INDEPENDENTE':'REVALIDAR_DEPENDENCIAS',automaticExecution:false,launchAuthorized:false};
}
export function generate(c,k,options={}){
 validateCatalog(c,k);only(options,['instanceId','mode','scopeRef']);
 const {instanceId,mode=c.defaultMode,scopeRef=null}=options;
 check(token(instanceId)&&c.modes.includes(mode)&&(scopeRef===null||token(scopeRef)),'Identidade/recorte inválido');
 check(mode==='AUDITORIA'||token(scopeRef),'Produção exige recorte explícito');
 const tasks={};
 for(const a of c.anchors){
  const review=mode!=='AUDITORIA', gate=a.id==='C08'&&review,write=a.id==='C10'&&review;
  const trigger=a.id==='C00'?'CAMPAIGN_PREPARATION_SOURCE_VERIFIED':a.id==='C09'&&review?'CAMPAIGN_SCOPE_VERIFIED':write?'CAMPAIGN_DELTA_PLAN_VERIFIED':null;
  tasks[a.id]=contract(c,a,{scope:{phase:'ANCORA',profile:ID,scopeRef,mode},mode:write?'write':['C02','C07','C09','C12'].includes(a.id)?'draft':'read',
    executionMode:gate?'HUMAN':'INSTANT',trigger,independent:a.id==='C11',locks:write?[c.resourceLocks.canonical,c.resourceLocks.identities]:[]});
 }
 return makePlan(c,{instanceId,mode,scopeRef},tasks);
}
export function materializeCampaignInstance(c,k,p,input){return materialize(c,k,p,input,generate)}
export function planInspectionExpansion(c,k,b,input){
 validateCatalog(c,k);only(input,['batches','proof','authorization','inventoryRef']);
 const {batches,proof,authorization,inventoryRef}=input;
 expansionGate(c,b,{gate:'C02',proof,authorization,proofContext:inventoryRef});
 check(Array.isArray(batches)&&batches.length>0&&unique(batches.map(x=>x.id)),'Lotes identificados exigidos');
 const additions={},dependencyUpdates={},seen=new Set(Object.values(b.tasks).filter(t=>t.scope?.phase==='INSPECAO').flatMap(t=>t.scope.referenceKeys));
 for(const x of batches){
   only(x,['id','area','referenceKeys','affinityRef']);check(token(x.id)&&Object.hasOwn(areas,x.area)&&token(x.affinityRef),'Lote não identificado/sem afinidade');
   check(Array.isArray(x.referenceKeys)&&x.referenceKeys.length>=1&&x.referenceKeys.length<=5&&unique(x.referenceKeys)&&x.referenceKeys.every(token),'Lote deve conter 1–5 referências únicas e opacas');
   for(const ref of x.referenceKeys){check(!seen.has(ref),'Unidade duplicada na inspeção');seen.add(ref)}
   const anchor=areas[x.area],base=c.anchors.find(a=>a.id===anchor),id='I-'+x.id;
   unopened(b,anchor);
   additions[id]=contract(c,{...base,title:'Inspeção de recorte '+x.area,description:'Examinar exclusivamente as referências afins declaradas, fontes atuais e provas anteriores. Classificar reuso, alteração, retenção ou condição legítima; sem publicação canônica, produção, consulta rotineira à ficha ou avanço de tempo.',criteria:'Resultado por referência com fonte/revisão, evidência, cobertura e implicação localizada; nenhuma ampliação autônoma.'},{id,dependsOn:['C02'],scope:{phase:'INSPECAO',area:x.area,referenceKeys:clone(x.referenceKeys),affinityRef:x.affinityRef,inventoryRef},mode:'read'});
   dependencyUpdates[anchor]=[...(dependencyUpdates[anchor]??b.tasks[anchor].dependsOn),id];
 }
 return finishExpansion(b,additions,dependencyUpdates,proof,authorization);
}
export function planProductionExpansion(c,k,b,input){
 validateCatalog(c,k);only(input,['units','scopeRef','proof','authorization']);
 return productionUnits(c,k,b,{...input,gate:'C09',integrator:'C10'});
}
