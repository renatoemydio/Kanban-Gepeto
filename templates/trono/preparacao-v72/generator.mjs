const check=(x,m)=>{if(!x)throw Error(m)};
const clone=x=>JSON.parse(JSON.stringify(x)), token=x=>typeof x==="string"&&/^[A-Z0-9][A-Z0-9._-]{0,63}$/.test(x), list=Array.isArray, unique=x=>new Set(x).size===x.length;
const locks={canonical:"repo:renatoemydio/o-trono-das-cinco-chamas:canonical-write",identities:"campaign:trono-das-cinco-chamas:identities",workflow:"workflow:renatoemydio/o-trono-das-cinco-chamas:cp3",drive:"drive:trono-das-cinco-chamas:official-backup",fichaUI:"ficha:trono-das-cinco-chamas:ui"};
const modes=["CONTINUADA_LOCALIZADA","INICIAL","REVISAO","AMPLIACAO","AVENTURA","RECORTE","AUDITORIA"];
const sha=x=>/^[a-f0-9]{40}$/.test(x);
function only(o,keys){check(o&&typeof o==="object"&&!list(o)&&Object.keys(o).every(k=>keys.includes(k)),"Campos não permitidos")}
export function graph(tasks){
 const seen=new Set(),vis=new Set();
 function walk(id){check(tasks[id],"Dependência ausente "+id);check(!vis.has(id),"Ciclo "+id);if(seen.has(id))return;vis.add(id);const d=tasks[id].dependsOn;check(list(d)&&unique(d),"Dependências inválidas "+id);for(const i of d)walk(i);vis.delete(id);seen.add(id)}
 Object.keys(tasks).forEach(walk);return true;
}
export function validateCatalog(c){
 check(c.schemaVersion===1&&c.templateId==="KG-TR-PREP-V72"&&c.defaultMode===modes[0]&&JSON.stringify(c.modes)===JSON.stringify(modes),"Catálogo incompatível");
 check(JSON.stringify(c.resourceLocks)===JSON.stringify(locks),"Recursos divergentes de E05");
 for(const r of Object.values(c.references))check(typeof r.path==="string"&&sha(r.sha),"Referências inválidas");
 check(list(c.ops)&&c.ops.length===45&&unique(c.ops.map(x=>x.id)),"Operações inválidas");
 const t={};for(const o of c.ops){check(token(o.id)&&o.title&&o.description&&o.criteria&&o.owner&&o.contractPath==="templates/trono/preparacao-v72/catalog.json","Contrato incompleto");
 check(o.executionMode==="INSTANT"&&o.authorized===false&&o.status==="PLANEJADA"&&o.version==="1"&&o.attempts===0&&Number.isInteger(o.priority)&&o.requiresAcceptance===false,"Estado base inválido");
 check(list(o.references)&&o.references.length&&o.references.every(x=>c.references[x]),"Referência ausente");
 check(["read","draft","write"].includes(o.mode)&&list(o.lockKeys)&&unique(o.lockKeys)&&o.lockKeys.every(x=>Object.values(locks).includes(x)),"Lock inválido");
 check(o.mode==="write"?o.lockKeys.includes(locks.canonical):o.lockKeys.length===0,"Lock incompatível");
 check(o.id!=="PR-54"||o.lockKeys.includes(locks.identities),"Lock de identidade ausente");t[o.id]=o;
 }graph(t);return true;
}
// Apenas plano local pausado; nunca grava, autoriza, adquire fonte, agenda ou inicia campanha.
export function generate(c,options={}){
 validateCatalog(c);only(options,["instanceId","mode","scopeRef","units","needDeep","reservedDecisions"]);
 const {instanceId,mode=c.defaultMode,scopeRef=null,units=[],needDeep=false,reservedDecisions=[]}=options;
 check(token(instanceId),"ID administrativo explícito obrigatório");
 check(modes.includes(mode),"Modalidade inválida");check(scopeRef===null||token(scopeRef),"Referência opaca de recorte inválida");
 check(typeof needDeep==="boolean"&&list(reservedDecisions)&&unique(reservedDecisions)&&reservedDecisions.every(x=>["SCOPE","CENTER"].includes(x)),"Decisões reservadas inválidas");
 check(list(units)&&unique(units.map(x=>x.id)),"Unidades inválidas");
 const prefixes=[];for(const u of units){only(u,["id","kind","pathRef","dependsOn"]);check(token(u.id)&&token(u.pathRef)&&["PRIMARIA","SECUNDARIA","RECORTE"].includes(u.kind),"Unidade não explícita");check(list(u.dependsOn)&&unique(u.dependsOn),"Dependência inválida");check(!prefixes.includes(u.pathRef),"Prefixos conflitantes");prefixes.push(u.pathRef)}
 for(const u of units)for(const d of u.dependsOn)check(units.some(x=>x.id===d)&&d!==u.id,"Dependência de unidade inválida");
 if(mode!=="INICIAL")check(units.filter(u=>u.kind==="PRIMARIA").length<=1,"Continuidade: no máximo uma primária");
 check(mode!=="AUDITORIA"||(!units.length&&!needDeep),"Auditoria não libera produção ou reformulação");
 check(!units.length||scopeRef!==null,"Unidades sem recorte explícito");
 const all=Object.fromEntries(c.ops.map(x=>[x.id,x])),tasks={};
 function add(id,base,deps,extras={}){check(!tasks[id],"ID duplicado");tasks[id]={...clone(all[base]),id,dependsOn:[...deps],...extras,authorized:false,status:"PLANEJADA",attempts:0,version:"1"}}
 function base(id,deps=all[id].dependsOn){add(id,id,deps)}
 function human(id,baseId,dep){add(id,baseId,[dep],{title:"Decisão expressamente reservada",description:"Aguardar ato humano específico, registrar referência/versionamento; silêncio não aceita.",criteria:"Ato expresso e verificável para este recorte; não iniciar jogo.",owner:"Autoridade humana",mode:"read",lockKeys:[],executionMode:"HUMAN",requiresAcceptance:false})}
 for(const id of ["PR-00","PR-01","PR-02"])base(id);
 if(reservedDecisions.includes("SCOPE"))human("GATE-SCOPE","PR-03","PR-02");
 base("PR-03",[reservedDecisions.includes("SCOPE")?"GATE-SCOPE":"PR-02"]);
 for(const id of ["PR-11","PR-12","PR-13","PR-14","PR-15","PR-16","PR-21"])base(id);
 const deep=mode==="INICIAL"||needDeep;
 if(deep)for(const id of ["PR-22","PR-23","PR-24","PR-25","PR-26","PR-27","PR-28"])base(id);
 const center=deep?"PR-28":"PR-21";
 if(reservedDecisions.includes("CENTER"))human("GATE-CENTER","PR-29",center);
 base("PR-29",[reservedDecisions.includes("CENTER")?"GATE-CENTER":center]);
 for(const id of ["PR-31","PR-32","PR-33","PR-34","PR-35"])base(id);
 const per=c.ops.filter(x=>/^U[0-9]/.test(x.id));
 for(const u of units)for(const op of per){
  const id=u.id+"-"+op.id, deps=op.dependsOn.length?op.dependsOn.map(d=>u.id+"-"+d):["PR-35",...u.dependsOn.map(d=>d+"-U12")];
  add(id,op.id,deps,{unitRef:u.id,pathRef:u.pathRef,unitKind:u.kind});
 }
 base("PR-51",["PR-35",...units.map(u=>u.id+"-U12")]);
 for(const id of ["PR-52","PR-53"])base(id);
 if(mode==="AUDITORIA"){
  base("PR-55",["PR-53"]);base("PR-56",["PR-53"]);
  base("PR-58",["PR-55","PR-56"]);
  // Apenas parecer/registro proposto: nenhum ato de corrigir ou publicar canônico.
  for(const id of ["PR-16","PR-29","PR-35","PR-58"]){tasks[id].mode="draft";tasks[id].lockKeys=[];tasks[id].criteria+=" Parecer proposto, sem escrita canônica."}
 }else{for(const id of ["PR-54","PR-55","PR-56","PR-57","PR-58"])base(id)}
 base("PR-59");graph(tasks);
 return {schemaVersion:1,templateId:c.templateId,instanceId,mode,scopeRef,planOptions:{instanceId,mode,scopeRef,units:clone(units),needDeep,reservedDecisions:clone(reservedDecisions)},taskCount:Object.keys(tasks).length,status:"PAUSADO",deferredSource:true,activationBlocked:true,authorized:false,source:null,mandate:null,acceptance:null,schedule:null,tasks};
}
export function runnable(plan){
 // Gerador não contém função de ativação; autorização e fonte precisam ser comprovadas no coordenador.
 check(plan&&plan.status==="PAUSADO"&&plan.activationBlocked===true&&plan.deferredSource===true&&plan.authorized===false,"Somente plano pausado é suportado");
 return [];
}
export function canParallel(plan,a,b){
 check(plan?.tasks&&plan.tasks[a.id]&&plan.tasks[b.id],"Plano e cartões obrigatórios");
 function reaches(id,target,seen=new Set()){if(id===target)return true;if(seen.has(id))return false;seen.add(id);return plan.tasks[id].dependsOn.some(d=>reaches(d,target,seen))}
 if(reaches(a.id,b.id)||reaches(b.id,a.id))return false;
 if(a.executionMode==="HUMAN"||b.executionMode==="HUMAN")return false;
 if(a.lockKeys.some(k=>b.lockKeys.includes(k)))return false;
 if(a.pathRef&&b.pathRef&&a.pathRef===b.pathRef)return false;
 return a.mode!=="write"&&b.mode!=="write";
}

const stable=x=>list(x)?x.map(stable):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
export function materializePreparationInstance(c,pausedPlan,input){
 validateCatalog(c);
 check(pausedPlan?.status==="PAUSADO"&&pausedPlan.activationBlocked===true&&pausedPlan.deferredSource===true&&pausedPlan.authorized===false&&pausedPlan.source===null&&pausedPlan.mandate===null&&pausedPlan.acceptance===null&&pausedPlan.schedule===null,"Plano inicial pausado e intacto exigido");
 check(pausedPlan.planOptions&&equal(pausedPlan,generate(c,pausedPlan.planOptions)),"Plano alterado, não corresponde a geração inicial");
 only(input,["sourceRevision","mandateRef","authorizationRef"]);
 check(typeof input.sourceRevision==="string"&&sha(input.sourceRevision)&&!/^0+$/.test(input.sourceRevision)&&token(input.mandateRef)&&token(input.authorizationRef),"SHA da fonte e referências opacas de mandato/autorização exigidos");
 const contracts={};
 for(const [id,p] of Object.entries(pausedPlan.tasks)){
  const {unitRef,pathRef,unitKind,...base}=clone(p);
  contracts[id]={...base,contractPath:"tarefas/"+id+".json",status:"PLANEJADA",authorized:false,attempts:0,version:"1",acceptance:null,evidence:null,
   authorizationScope:p.executionMode==="HUMAN"?"PREPARATION_DECISION_RESERVED":p.mode==="write"?"EXPLICIT_WRITE":"EXPLICIT_READ_OR_DRAFT",
   trigger:id==="PR-00"?"PREPARATION_SOURCE_VERIFIED":null,triggerSatisfied:id!=="PR-00",
   ...(unitRef?{scope:{unitRef,pathRef,unitKind}}:{})};
 }
 graph(contracts);
 const manifest={schemaVersion:1,templateId:c.templateId,boardId:pausedPlan.instanceId,mode:pausedPlan.mode,scopeRef:pausedPlan.scopeRef,planOptions:clone(pausedPlan.planOptions),status:"PAUSADO",authorized:false,sourceRevision:input.sourceRevision,mandateRef:input.mandateRef,authorizationRef:input.authorizationRef,deferredSource:false,globalLockRequired:true,activationBlocked:false,sourceVerificationRequired:true};
 const state={schemaVersion:1,boardId:manifest.boardId,revision:0,status:"PAUSADO",activationBlocked:false,globalLockRequired:true,maxParallel:2,coordinatorLease:null,scheduleRef:null,appliedEvents:[],eventReceipts:{},tasks:clone(contracts)};
 return {manifest,state,contracts};
}
