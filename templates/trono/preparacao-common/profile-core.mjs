// Perfil administrativo compartilhado; o redutor global existente é o único motor.
// A base V7.2 v1 permanece intacta. Nada neste módulo escreve, agenda ou despacha.
import {graph,validateCatalog as validateV72} from '../preparacao-v72/generator.mjs';
export const check=(condition,message)=>{if(!condition)throw Error(message)};
export const clone=x=>JSON.parse(JSON.stringify(x));
export const token=x=>typeof x==='string'&&/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(x);
export const sha=x=>typeof x==='string'&&/^[0-9a-f]{40}$/.test(x)&&!/^0+$/.test(x);
export const unique=x=>new Set(x).size===x.length;
export const only=(o,keys)=>check(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k)),'Campos não admitidos');
const stable=x=>Array.isArray(x)?x.map(stable):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
export const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
const evidence=x=>x&&sha(x.commit)&&sha(x.blob)&&typeof x.path==='string'&&x.path.length>0&&!x.path.includes('://')&&!x.path.includes('..');
const sameProof=(a,b)=>evidence(a)&&evidence(b)&&['commit','path','blob'].every(k=>a[k]===b[k]);
export const verified=(t,proof=t?.evidence)=>Boolean(t&&t.status==='CONCLUIDA'&&sameProof(t.evidence,proof)&&sameProof(t.evidence,t.verification)&&(!t.runId||t.releasedRunId===t.runId));
export function validateProfile(c,k,profile,ids){
 validateV72(k);
 check(c?.schemaVersion===1&&c.templateId===profile&&c.kind==='REUSABLE_TEMPLATE'&&c.executable===false&&c.baseTemplateId===k.templateId&&c.baseCatalogVersion===1,'Perfil inválido');
 check(equal(c.resourceLocks,k.resourceLocks),'Locks divergentes da base');
 check(Array.isArray(c.anchors)&&equal(c.anchors.map(x=>x.id),ids),'Âncoras incompatíveis');
 const t={};
 for(const o of c.anchors){
   check(token(o.id)&&typeof o.title==='string'&&o.title.length&&typeof o.description==='string'&&o.description.length&&typeof o.criteria==='string'&&o.criteria.length&&typeof o.owner==='string'&&o.owner.length,'Contrato incompleto');
   check(Array.isArray(o.typeRefs)&&o.typeRefs.length&&o.typeRefs.every(x=>k.ops.some(y=>y.id===x)),'Tipo V7.2 inexistente');
   check(Array.isArray(o.references)&&o.references.length&&o.references.every(x=>k.references[x]),'Fonte base inexistente');
   check(Array.isArray(o.dependsOn)&&unique(o.dependsOn),'Dependências inválidas');t[o.id]=o;
 }
 graph(t);return true;
}
export function contract(c,anchor,{id=anchor.id,dependsOn=anchor.dependsOn,scope,mode='read',executionMode='INSTANT',trigger=null,independent=false,locks=[],priority=30,authScope}={}){
 check(token(id)&&Array.isArray(dependsOn)&&unique(dependsOn)&&['read','draft','write'].includes(mode)&&['INSTANT','HUMAN','MANUAL'].includes(executionMode),'Contrato inválido');
 check(Array.isArray(locks)&&unique(locks)&&locks.every(l=>Object.values(c.resourceLocks).includes(l)),'Locks inválidos');
 check(mode!=='write'||locks.includes(c.resourceLocks.canonical),'Escrita sem lock canônico');
 check(mode==='write'||!locks.length||(mode==='read'&&executionMode==='MANUAL'&&equal(locks,[c.resourceLocks.fichaUI])),'Somente leitura manual da ficha usa lock sem escrita');
 const baseRef=anchor.typeRef??(anchor.typeRefs??[]).join('+');
 return {id,typeRef:baseRef,title:anchor.title,description:anchor.description+(executionMode==='INSTANT'?' Conferir modo Instant, Projeto e chip GitHub realmente selecionado a cada envio; se faltar, coordenador confirma e reinsere antes de retry. Acessar somente fontes/referências do contrato, registrar linha, SHA e limite quando pertinente.':''),criteria:anchor.criteria,owner:anchor.owner,mode,dependsOn:[...dependsOn],requiresAcceptance:false,version:'1',priority,attempts:0,contractPath:'tarefas/'+id+'.json',executionMode,authorized:false,authorizationScope:authScope??(executionMode==='HUMAN'?'PREPARATION_DECISION_RESERVED':mode==='write'?'EXPLICIT_WRITE':'EXPLICIT_READ_OR_DRAFT'),lockKeys:[...locks],references:[...anchor.references],trigger,triggerSatisfied:trigger===null,scope:clone(scope),status:'PLANEJADA',acceptance:null,evidence:null,requiresIndependentReviewer:independent};
}
export function makePlan(c,options,tasks){
 graph(tasks);
 check(Object.values(tasks).every(t=>!t.authorized&&t.status==='PLANEJADA'&&t.attempts===0),'Plano inicial não pode estar autorizado');
 return {schemaVersion:1,templateId:c.templateId,instanceId:options.instanceId,mode:options.mode,scopeRef:options.scopeRef,planOptions:clone(options),taskCount:Object.keys(tasks).length,status:'PAUSADO',deferredSource:true,activationBlocked:true,authorized:false,source:null,mandate:null,acceptance:null,schedule:null,tasks};
}
export function materialize(c,k,p,input,generate){
 check(p?.planOptions&&equal(p,generate(c,k,p.planOptions)),'Plano inicial íntegro exigido');
 only(input,['sourceRevision','mandateRef','authorizationRef']);
 check(sha(input.sourceRevision)&&token(input.mandateRef)&&token(input.authorizationRef),'Provas opacas da fonte e autoridade exigidas');
 const contracts=clone(p.tasks);graph(contracts);
 const manifest={schemaVersion:1,templateId:c.templateId,boardId:p.instanceId,mode:p.mode,scopeRef:p.scopeRef,planOptions:clone(p.planOptions),status:'PAUSADO',authorized:false,sourceRevision:input.sourceRevision,mandateRef:input.mandateRef,authorizationRef:input.authorizationRef,deferredSource:false,globalLockRequired:true,activationBlocked:false,sourceVerificationRequired:true};
 const state={schemaVersion:1,boardId:p.instanceId,templateId:c.templateId,profileMode:p.mode,scopeRef:p.scopeRef,revision:0,status:'PAUSADO',activationBlocked:false,globalLockRequired:true,maxParallel:2,coordinatorLease:null,scheduleRef:null,appliedEvents:[],eventReceipts:{},tasks:clone(contracts)};
 return {manifest,state,contracts};
}
export function runnable(p){
 check(p?.status==='PAUSADO'&&p.activationBlocked===true&&p.authorized===false&&p.deferredSource===true,'Modelo não executável');return [];
}
export function unopened(board,id){
 const t=board.tasks[id];check(t?.status==='PLANEJADA'&&t.authorized===false&&t.attempts===0&&!t.runId&&!t.evidence,'Dependente já autorizado/iniciado; não ampliar '+id);return t;
}
export function expansionGate(c,b,{gate,proof,authorization,proofContext}){
 check(b?.templateId===c.templateId&&b.globalLockRequired===true&&['PAUSADO','ATIVO'].includes(b.status),'Quadro incompatível');
 check(verified(b.tasks[gate],proof),'Gate deve estar concluído, relido e liberado');
 check(authorization?.scope==='PLAN_EXPANSION'&&token(authorization.receiptId),'Autorização de ampliação estrita exigida');
 check(token(proofContext),'Referência opaca do recorte exigida');
 check(!Object.values(b.tasks).some(t=>t.runId&&t.releasedRunId!==t.runId),'Tentativa não liberada; reconciliar antes da expansão');
}
export function finishExpansion(b,additions,dependencyUpdates,proof,authorization){
 check(Object.keys(additions).length>0,'Expansão vazia; registrar reuso/não produção no checkpoint');
 const tasks=clone(b.tasks);for(const [id,x] of Object.entries(additions)){check(!tasks[id],'ID já existente');tasks[id]=x}
 for(const [id,d] of Object.entries(dependencyUpdates)){unopened(b,id);check(b.tasks[id].dependsOn.every(x=>d.includes(x)),'Expansão não pode apagar aresta');tasks[id].dependsOn=d}
 graph(tasks);
 return {additions,dependencyUpdates,proof:clone(proof),authorization:clone(authorization)};
}
export function productionUnits(c,k,b,{units,gate,integrator,scopeRef,proof,authorization,requireHuman=true}){
 expansionGate(c,b,{gate,proof,authorization,proofContext:scopeRef});
 check(b.profileMode!=='AUDITORIA'&&b.scopeRef===scopeRef,'Auditoria/recorte incompatível com produção');
 if(requireHuman){const t=b.tasks.C08;check(verified(t)&&t.executionMode==='HUMAN'&&t.humanReceipt?.blob===t.evidence.blob&&t.humanReceipt?.version===t.version,'Escopo humano não comprovado')}
 unopened(b,integrator);
 only({units},['units']);
 check(Array.isArray(units)&&units.length>0&&unique(units.map(u=>u.id)),'Unidades inválidas');
 const all=k.ops.filter(x=>/^U[0-9]{2}$/.test(x.id)),ids=all.map(x=>x.id),prefixes=[];
 check(units.filter(u=>u.kind==='PRIMARIA_NOVA').length<=1,'Uma primária nova por vez');
 check(!Object.values(b.tasks).some(t=>t.scope?.phase==='PRODUCAO'&&t.scope?.unitKind==='PRIMARIA_NOVA')||!units.some(u=>u.kind==='PRIMARIA_NOVA'),'Outra primária nova já reservada neste ciclo');
 for(const u of units){
   only(u,['id','kind','pathRef','dependsOn','ops','omitted','gapProofRef']);
   check(token(u.id)&&token(u.pathRef)&&token(u.gapProofRef)&&['PRIMARIA_NOVA','SECUNDARIA_NOVA','RECORTE'].includes(u.kind),'Unidade/causa sem referência');
   check(Array.isArray(u.dependsOn)&&unique(u.dependsOn)&&u.dependsOn.every(d=>d!==u.id&&units.some(x=>x.id===d)),'Dependência de unidade inválida');
   check(Array.isArray(u.ops)&&unique(u.ops)&&u.ops.every(x=>ids.includes(x))&&['U10','U11','U12'].every(x=>u.ops.includes(x)),'Auditoria, correção e retorno indispensáveis');
   check(u.kind==='RECORTE'||u.ops.length===ids.length,'Unidade nova exige todos os tipos V7.2');
   check(Array.isArray(u.omitted)&&unique(u.omitted.map(x=>x.id)),'Provas de poda inválidas');
   const omitted=ids.filter(x=>!u.ops.includes(x));check(equal([...u.omitted.map(x=>x.id)].sort(),omitted.sort()),'Cada tipo omitido exige classificação e prova');
   for(const o of u.omitted){only(o,['id','disposition','proofRef']);check(['REUSO_VERIFICADO','NAO_APLICAVEL_REVISADO'].includes(o.disposition)&&token(o.proofRef),'Poda sem disposição/prova')}
   check(!prefixes.includes(u.pathRef)&&!Object.values(b.tasks).some(t=>t.scope?.phase==='PRODUCAO'&&t.scope?.pathRef===u.pathRef),'Prefixo repetido');prefixes.push(u.pathRef);
 }
 const additions={};
 for(const u of units){
   for(const op of all.filter(x=>u.ops.includes(x.id))){
     const id=u.id+'-'+op.id;check(token(id),'ID longo/inválido');
     const activeDeps=op.dependsOn.filter(d=>u.ops.includes(d)).map(d=>u.id+'-'+d);
     // Colapso conservador das arestas que atravessam tipos omitidos: nenhuma
     // dependência selecionada pode desaparecer ao podar um intermediário.
     const direct=new Set(activeDeps);
     const traverse=d=>{if(u.ops.includes(d)){direct.add(u.id+'-'+d);return}for(const prior of all.find(x=>x.id===d).dependsOn)traverse(prior)};
     for(const d of op.dependsOn)traverse(d);
     const dependencies=[...new Set([gate,...u.dependsOn.map(d=>d+'-U12'),...direct])];
     const a={...op,typeRef:op.id,description:op.description+' Usar somente o recorte reservado e os comprovantes de poda identificados. Não jogar, processar tempo, alterar ficha nem emitir identidade.'};
     additions[id]=contract(c,a,{id,dependsOn:dependencies,scope:{phase:'PRODUCAO',unitRef:u.id,unitKind:u.kind,pathRef:u.pathRef,gapProofRef:u.gapProofRef,omitted:clone(u.omitted),scopeRef},mode:op.mode,locks:op.lockKeys,priority:30,independent:op.id==='U10'});
   }
 }
 const deps=[...b.tasks[integrator].dependsOn,...units.map(u=>u.id+'-U12')];
 return finishExpansion(b,additions,{[integrator]:[...new Set(deps)]},proof,authorization);
}
