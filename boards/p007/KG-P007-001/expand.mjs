// Pure redaction-safe planner. It never authenticates or publishes a private source.
import {validate,validateGlobal} from '../../../engine/queue.mjs';
const config={B04:'B21',C07:'C22',D52:'D54',E17:'E18'};
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const eq=(a,b)=>a&&b&&['commit','path','blob'].every(k=>typeof a[k]==='string'&&a[k]===b[k]);
export function planExpansion({state:s,registry:g,plannerId,gateId,units,proof,authorization}){
 validate(s);validateGlobal(g);
 check(s.boardId==='KG-P007-001'&&s.activationBlocked===false&&['PAUSADO','ATIVO'].includes(s.status),'materialized board required');
 check(config[plannerId]===gateId,'planner and gate mismatch');
 check(!Object.values(g.leases).some(l=>l.boardId===s.boardId)&&!Object.values(s.tasks).some(t=>t.runId&&t.releasedRunId!==t.runId),'lease pending');
 const p=s.tasks[plannerId],target=s.tasks[gateId];
 check(p&&p.status==='CONCLUIDA'&&p.authorized&&eq(p.evidence,p.verification)&&p.runId&&p.releasedRunId===p.runId&&eq(p.evidence,p.releaseProof)&&p.releaseProof.outcome==='FINISHED','planner proof not released');
 check(target&&target.status==='PLANEJADA'&&!target.authorized&&!target.attempts&&!target.runId,'target already authorized');
 check(Array.isArray(units)&&units.length>0&&units.length<=100&&new Set(units.map(x=>x.id)).size===units.length,'units invalid');
 check(authorization?.scope==='PLAN_EXPANSION'&&typeof authorization.receiptId==='string'&&eq(proof,proof),'proof scope required');
 const additions={};
 for(const u of units){
  check(Object.keys(u).every(k=>['id','scopeRef','independenceProofRef','mode'].includes(k))&&new RegExp('^'+plannerId+'-X[0-9]{3,5}$').test(u.id)&&!s.tasks[u.id]&&['INSTANT','MANUAL'].includes(u.mode),'unit invalid');
  const ref='PRIVATE_MAPPING:KG-P007-001:'+u.id;
  check(u.scopeRef===ref+':CONTRACT'&&u.independenceProofRef===ref+':INDEPENDENCE','private proof mappings required');
  additions[u.id]={id:u.id,title:'Cartão '+u.id,description:'Consultar contrato privado opaco e prova de independência; não duplicar recorte.',criteria:'Prova privada relida e atestação pública sanitizada.',owner:'Coordenação',mode:'read',dependsOn:[plannerId],requiresAcceptance:false,version:'1',priority:50,attempts:0,contractPath:'tarefas/'+u.id+'.json',executionMode:u.mode,authorized:false,authorizationScope:'P007_SCOPE_'+u.id,lockKeys:u.mode==='MANUAL'?['resource:p007:execution']:[],references:[u.scopeRef,u.independenceProofRef],trigger:null,triggerSatisfied:true,scope:{read:[u.scopeRef,u.independenceProofRef],write:[ref+':EVIDENCIA'],restrictions:['Nenhum dado privado no público.']},status:'PLANEJADA',acceptance:null,evidence:null,requiresIndependentReviewer:true};
 }
 return {additions,dependencyUpdates:{[gateId]:[...target.dependsOn,...Object.keys(additions)]},proof,authorization};
}
