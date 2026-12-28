// Preparação localizada pré-sessão e revalidação focal. Nada joga, abre ou encerra.
import {check,only,token,equal,clone,validateProfile,contract,makePlan,materialize,runnable,expansionGate,finishExpansion,productionUnits,unopened} from '../preparacao-common/profile-core.mjs';
export {runnable};
const ID='KG-TR-PREP-PRE-SESSAO';
const IDs=Array.from({length:13},(_,i)=>'S'+String(i).padStart(2,'0'));
export function validateCatalog(c,k){
 validateProfile(c,k,ID,IDs);
 check(equal(c.modes,['LOCALIZADA','REVALIDACAO_FOCAL'])&&c.defaultMode==='LOCALIZADA','Modalidades divergentes');
 check(c.sourceLearning.microtasks===13&&c.sourceLearning.instantChats===3&&c.sourceLearning.messageAttempts===14&&c.sourceLearning.maximumParallel===2,'Aprendizado de base divergente');
 return true;
}
export function generate(c,k,options={}){
 validateCatalog(c,k);only(options,['instanceId','mode','scopeRef','sessionRef','fichaNeed']);
 const {instanceId,mode=c.defaultMode,scopeRef,sessionRef,fichaNeed='A_APURAR'}=options;
 check(token(instanceId)&&c.modes.includes(mode)&&token(scopeRef)&&token(sessionRef)&&['A_APURAR','NECESSARIA','REUSO_JUSTIFICADO'].includes(fichaNeed),'Identidade, alvo/recorte e necessidade de ficha exigidos');
 const tasks={};
 for(const a of c.anchors){
  const manual=a.id==='S06'&&fichaNeed==='NECESSARIA',write=a.id==='S12';
  const trigger=a.id==='S00'?'PRE_SESSION_SOURCE_VERIFIED':manual?'PRE_SESSION_FICHA_NEED_VERIFIED':write?'PRE_SESSION_PUBLICATION_GATE_VERIFIED':null;
  tasks[a.id]=contract(c,a,{scope:{phase:'ANCORA',profile:ID,scopeRef,sessionRef,mode,fichaNeed},mode:write?'write':['S09','S10'].includes(a.id)?'draft':'read',executionMode:manual?'MANUAL':'INSTANT',trigger,independent:['S05','S08','S11'].includes(a.id),
    locks:write?[c.resourceLocks.canonical]:manual?[c.resourceLocks.fichaUI]:[],priority:70,authScope:manual?'PRE_SESSION_FICHA_READ_ONLY':undefined});
 }
 return makePlan(c,{instanceId,mode,scopeRef,sessionRef,fichaNeed},tasks);
}
export function materializePreSessionInstance(c,k,p,input){return materialize(c,k,p,input,generate)}
// Uma necessidade antes não demonstrada pode acrescentar somente a leitura
// manual/coordenador ao fluxo já planejado. Jamais conversão de tarefa em Work.
export function planFichaReadExpansion(c,k,b,input){
 validateCatalog(c,k);only(input,['needProofRef','scopeRef','proof','authorization']);
 const {needProofRef,scopeRef,proof,authorization}=input;
 expansionGate(c,b,{gate:'S05',proof,authorization,proofContext:scopeRef});
 const downstream=unopened(b,'S06');
 check(downstream.executionMode==='INSTANT'&&token(needProofRef)&&b.scopeRef===scopeRef,'Leitura já planejada ou necessidade/recorte ausente');
 check(!b.tasks['S-FICHA-COORD'],'Leitura complementar duplicada');
 const a=c.anchors.find(x=>x.id==='S06'),id='S-FICHA-COORD';
 const addition=contract(c,{...a,title:'Leitura oficial da ficha pelo coordenador',description:'Validar campanha, ficha, revisão viva, motor e campos indispensáveis com prova opaca. Somente leitura oficial/coordenador; se não puder conferir, declarar bloqueio localizado. Não expor o checkpoint bruto.'},{id,dependsOn:['S05'],scope:{phase:'FICHA_READ_ONLY',scopeRef,needProofRef},mode:'read',executionMode:'MANUAL',locks:[c.resourceLocks.fichaUI],priority:70,trigger:'PRE_SESSION_FICHA_NEED_VERIFIED',authScope:'PRE_SESSION_FICHA_READ_ONLY'});
 return finishExpansion(b,{[id]:addition},{S06:[...downstream.dependsOn,id]},proof,authorization);
}
export function planLocalizedExpansion(c,k,b,input){
 validateCatalog(c,k);only(input,['units','scopeRef','proof','authorization']);
 check(Array.isArray(input.units)&&input.units.every(u=>u.kind==='RECORTE'),'Pré-sessão admite somente recorte localizado, não aventura nova');
 const result=productionUnits(c,k,b,{...input,gate:'S10',integrator:'S11',requireHuman:false});
 for(const task of Object.values(result.additions))task.priority=70;
 return result;
}
