
const clone=x=>JSON.parse(JSON.stringify(x));
const check=(v,m)=>{if(!v)throw Error(m)};
const token=x=>typeof x==="string"&&/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(x);
const sha=x=>typeof x==="string"&&/^([a-f0-9]{40}|[a-f0-9]{64})$/.test(x);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const uniq=a=>new Set(a).size===a.length;
const list=x=>Array.isArray(x);
const counts=[4,4,4,6,6,6,5,6,3,5,6,7,7,7];
const prefixes=["CP1","CP2","CP3","CP4","CP5","CP6","CP7","CP8","CP9","CP10","CP11.A","CP11.B","CP11.C","CP11.D"];
const expected=prefixes.flatMap((p,i)=>Array.from({length:counts[i]},(_,j)=>p+"-"+String(j+1).padStart(2,"0")));
const resources={canonical:"repo:renatoemydio/o-trono-das-cinco-chamas:canonical-write",identities:"campaign:trono-das-cinco-chamas:identities",workflow:"workflow:renatoemydio/o-trono-das-cinco-chamas:cp3",drive:"drive:trono-das-cinco-chamas:official-backup",fichaUI:"ficha:trono-das-cinco-chamas:ui"};
const gates=["CP1-04","CP2-04","CP3-04","CP4-06","CP5-06","CP6-06","CP7-05","CP8-06","CP9-03","CP10-03"];
const only=(o,keys)=>check(o&&typeof o==="object"&&!list(o)&&Object.keys(o).every(k=>keys.includes(k)),"Campos não permitidos");
function graph(tasks){
  const ids=Object.keys(tasks), seen=new Set(), active=new Set();
  function visit(id){check(tasks[id],"Dependência ausente "+id);check(!active.has(id),"Ciclo em "+id);if(seen.has(id))return;active.add(id);const deps=tasks[id].dependsOn;check(list(deps)&&uniq(deps),"Dependências inválidas "+id);for(const d of deps)visit(d);active.delete(id);seen.add(id)}
  for(const id of ids)visit(id);
}
export function validateCatalog(c){
  check(c&&c.templateId==="KG-TR-ENC-E05"&&c.schemaVersion===1,"Catálogo incompatível");
  check(list(c.ops)&&same(c.ops.map(o=>o.id),expected),"Exigidos exatamente os 76 IDs canônicos");check(same(c.resourceLocks,resources),"Recursos globais divergentes");
  for(const r of Object.values(c.references)){check(typeof r.path==="string"&&r.path.startsWith("configuracao/")||typeof r.path==="string"&&r.path.startsWith("governanca/"),"Referência normativa inválida");check(sha(r.sha),"SHA normativo inválido")}
  const tasks={};for(const o of c.ops){check(o.title&&o.description&&o.criteria&&o.owner&&o.executionMode==="INSTANT"&&o.authorized===false&&list(o.references)&&o.references.every(k=>c.references[k]),"Contrato incompleto "+o.id);check(o.requiresAcceptance===gates.includes(o.id),"Gate inválido "+o.id);check(["read","draft","write"].includes(o.mode),"Modo inválido");check(o.version==="1"&&Number.isInteger(o.priority)&&o.attempts===0&&list(o.lockKeys)&&uniq(o.lockKeys)&&o.lockKeys.every(k=>Object.values(resources).includes(k)),"Contrato incompatível com motor");check(o.mode!=="write"||o.lockKeys.includes(resources.canonical),"Lock de escrita ausente");check(o.mode==="write"||o.lockKeys.length===0,"Leitura sem lock de escrita");check(!["CP2-03","CP3-03"].includes(o.id)||o.lockKeys.includes(resources.identities),"Lock identidade ausente");check(o.id!=="CP7-04"||o.lockKeys.includes(resources.drive),"Lock Drive ausente");tasks[o.id]=o}
  graph(tasks);return true;
}
function checkManifest(m){
  only(m,["positions","lots","maxPositionsPerShard"]);
  check(list(m.positions)&&m.positions.length>0&&m.positions.length<=10000&&m.positions.every((n,i)=>Number.isInteger(n)&&n===i+1),"Posições explícitas, contíguas e sem lacunas exigidas");
  check(Number.isInteger(m.maxPositionsPerShard)&&m.maxPositionsPerShard>=1&&m.maxPositionsPerShard<=100,"Limite de shard inválido");
  check(list(m.lots)&&m.lots.length>0&&m.lots.length<=99,"Lotes explícitos exigidos");
  const covered=new Set();let refSeen=false;
  for(let i=0;i<m.lots.length;i++){
    const l=m.lots[i];only(l,["number","kind","positions","requiresLotAcceptance","shards"]);
    check(l.number===i+1&&["ANALYSIS","RECONCILIATION","IDENTITY_AUDIT","REFERENTIAL_CONSOLIDATION"].includes(l.kind)&&typeof l.requiresLotAcceptance==="boolean","Lote ou gate inválido");
    check(list(l.positions)&&l.positions.length>0&&uniq(l.positions)&&l.positions.every((n,j)=>m.positions.includes(n)&&(!j||n>l.positions[j-1])),"Escopo de lote inválido");
    if(l.kind==="ANALYSIS"){check(!refSeen,"Análise depois de lote referencial");for(const n of l.positions){check(!covered.has(n),"Posição duplicada entre lotes");covered.add(n)}}else refSeen=true;
    if(l.shards!==undefined){check(list(l.shards)&&l.shards.length>0,"Shards inválidos");const core=[];l.shards.forEach((s,j)=>{only(s,["id","core","context"]);check(s.id==="M"+String(j+1).padStart(3,"0")&&list(s.core)&&s.core.length>0&&s.core.length<=m.maxPositionsPerShard&&list(s.context)&&uniq(s.context)&&s.context.every(n=>m.positions.includes(n)&&!s.core.includes(n)),"Shard inválido");core.push(...s.core)});check(same(core,l.positions),"Shards não correspondem ao escopo")}
  }
  check(covered.size===m.positions.length,"Cobertura incompleta; lacunas não serão preenchidas");return true;
}
function snapshotPair(s){
  if(s===null||s===undefined)return false;
  only(s,["initial","final"]);
  for(const k of ["initial","final"]){const a=s[k];only(a,["snapshotRef","identityRef","revisionRef"]);check(token(a.snapshotRef)&&token(a.identityRef)&&token(a.revisionRef),"Referência opaca de snapshot inválida")}
  check(s.initial.identityRef===s.final.identityRef,"Identidade dos snapshots divergente");
  check(s.initial.snapshotRef!==s.final.snapshotRef,"Snapshots inicial e final não podem ser o mesmo registro");return true;
}
const pipeline=[
["L00","CP3-01","Revalidar base CP2, manifestos e fechamentos prévios","read","Base e versões comprovadas"],
["L01","CP3-01","Fixar posições centrais e contexto apenas leitura","read","Escopo exato e sem sobreposição"],
["L02","CP3-01","Extrair candidatos por shard, sem emitir identidades I","read","Cobertura inclusive ausências, fontes e fronteiras"],
["L03","CP3-02","Revisar independentemente extração por shard","read","Revisão independente, lacunas bloqueadas"],
["L04","CP3-02","Reconciliar fronteiras e candidatos globalmente no lote","draft","Conflitos resolvidos ou bloqueados"],
["L05","CP3-02","Preparar solicitação versionada de candidato","draft","Manifesto e versões exatas"],
["L06","CP3-02","Publicar pedido apenas em commit isolado autorizado e reler","write","Commit isolado; expected_commit base e expected_head pedido conferidos"],
["L07","CP3-02","Disparar executor autorizado com mode operacional, request_path e expected_head; se acesso ausente bloquear","write","Recibo do disparo real, sem inventar run ID"],
["L08","CP3-02","Verificar run ID, head, evento, conclusão e artefato efetivo","read","Execução e artefato correspondem ao pedido"],
["L09","CP3-02","Validar pacote independentemente e apresentar para aceite quando exigido","read","Hash, cobertura, versões, ausência de efeitos; aceite quando exigido"],
["L10","CP3-03","Consolidar somente pacote exato autorizado; reconciliar drift não conflitante com autorização","write","Prova de consolidação idempotente, sem reemissão"],
["L11","CP3-03","Validar pós-consolidação e formalizar aceite aplicável","write","Prova transacional; não repetir consolidação"],
["L12","CP3-04","Reler checkpoint e liberar lote somente com recibos","read","Checkpoint integral e evidência recuperada"]
];
function buildInstance(c,p){
  validateCatalog(c);only(p,["instanceId","sessionRef","campaignRef","sourceRevision","deferredSource","sourceAuthorizationRef","cp3Manifest","unitsByOperation","snapshots","includeManualFicha"]);
  check(token(p.instanceId)&&token(p.sessionRef)&&token(p.campaignRef),"Identificadores inválidos");
  check(p.deferredSource===undefined||typeof p.deferredSource==="boolean","Flag deferredSource inválida");const deferredSource=p.deferredSource===true;const sourceAuthorizationRef=p.sourceAuthorizationRef??null;
  check(deferredSource?p.sourceRevision===null:sha(p.sourceRevision),"Revisão real exigida ou null explicitamente diferido");check(sourceAuthorizationRef===null||(!deferredSource&&token(sourceAuthorizationRef)),"Autorização opaca da fonte inválida");
  check(p.includeManualFicha===undefined||typeof p.includeManualFicha==="boolean","Flag inválida");
  const snapshotsReady=snapshotPair(p.snapshots), manifest=p.cp3Manifest??null;
  if(manifest){check(!deferredSource,"Não materializar CP3 sem fonte da sessão");checkManifest(manifest)}
  const units=p.unitsByOperation||{};only(units,Object.keys(units));const contracts={};
  for(const [id,u] of Object.entries(units)){const op=c.ops.find(o=>o.id===id);check(op&&op.parallelizable&&!id.startsWith("CP3-")&&list(u)&&u.length>0&&u.length<=999&&uniq(u)&&u.every(token),"Unidades explícitas inválidas: "+id)}
  function add(id,op,dependsOn,extra={}){
    check(!contracts[id],"ID duplicado "+id);
    contracts[id]={id,typeRef:op.id,title:op.title,description:op.description,criteria:op.criteria,owner:op.owner,mode:op.mode,dependsOn:[...dependsOn],requiresAcceptance:op.requiresAcceptance||false,version:"1",priority:50,attempts:0,contractPath:"tarefas/"+id+".json",executionMode:"INSTANT",authorized:false,authorizationScope:op.authorizationScope||"EXPLICIT_READ_OR_DRAFT",lockKeys:op.lockKeys|| (op.mode==="write"?[resources.canonical]:[]),references:op.references||["contract","cp1-10","protocol"],trigger:op.trigger||null,triggerSatisfied:!op.trigger,...extra};
  }
  const opBy=Object.fromEntries(c.ops.map(o=>[o.id,o]));
  for(const op of c.ops){
    if(op.id==="CP3-01"||op.id==="CP3-02"||op.id==="CP3-03")continue;
    if(op.id==="CP3-04"){
      add("CP3-MANIFEST",opBy["CP3-01"],["CP2-04"],{title:"Manifesto CP3",description:"Materializar plano somente de posições demonstradas; sem inferir lacunas.",criteria:"Manifesto válido, revisão e escopo explícitos"});
      let prior=[];
      if(manifest){for(const lot of manifest.lots){
        const base="CP3-B"+String(lot.number).padStart(2,"0")+"-";const shards=lot.shards||Array.from({length:Math.ceil(lot.positions.length/manifest.maxPositionsPerShard)},(_,i)=>({id:"M"+String(i+1).padStart(3,"0"),core:lot.positions.slice(i*manifest.maxPositionsPerShard,(i+1)*manifest.maxPositionsPerShard),context:[]}));
        let prev=["CP3-MANIFEST",...prior];
        for(const row of pipeline){const [stage,ref,title,mode,criteria]=row;const t={...opBy[ref],title,description:title,mode,criteria,requiresAcceptance:false,lockKeys:mode==="write"?[resources.canonical]:[],authorizationScope:mode==="write"?"EXPLICIT_WRITE":"EXPLICIT_READ_OR_DRAFT",trigger:null};
          if(stage==="L02"||stage==="L03"){const newIds=[];for(const s of shards){const key=base+stage+"-"+s.id;const deps=stage==="L03"?[base+"L02-"+s.id]:prev;add(key,t,deps,{scope:{lot:lot.number,kind:lot.kind,core:s.core,context:s.context},requiresIndependentReviewer:stage==="L03"});newIds.push(key)}prev=newIds;}
          else{const key=base+stage;const extra={scope:{lot:lot.number,kind:lot.kind,positions:lot.positions}};if(stage==="L09")extra.requiresAcceptance=lot.requiresLotAcceptance;if(["L06","L07"].includes(stage))extra.lockKeys=[resources.canonical,resources.workflow];if(["L10","L11"].includes(stage))extra.lockKeys=[resources.canonical,resources.identities];if(stage==="L10")extra.authorizationScope="EXACT_ACCEPTED_PACKAGE";if(stage==="L07")extra.authorizationScope="EXACT_EXECUTOR_REQUEST";add(key,t,prev,extra);prev=[key]}
        }
        prior.push(base+"L12");
      }}
      add(op.id,op,["CP3-MANIFEST",...prior],{trigger:"CP3_PLAN_MATERIALIZED",triggerSatisfied:false});continue;
    }
    const deps=[...op.dependsOn];
    if(units[op.id]){for(const [i,u] of units[op.id].entries())add(op.id+"-M"+String(i+1).padStart(3,"0"),op,deps,{unitRef:u,requiresAcceptance:false});deps.splice(0,deps.length,...units[op.id].map((_,i)=>op.id+"-M"+String(i+1).padStart(3,"0")))}
    add(op.id,op,deps,op.id==="CP1-01"&&(deferredSource||sourceAuthorizationRef!==null)?{trigger:"SESSION_SOURCE_READY",triggerSatisfied:false}:op.id==="CP4-01"?{trigger:"FICHA_SNAPSHOTS_VERIFIED",triggerSatisfied:false,snapshotInputStatus:snapshotsReady?"REFERENCES_PRESENT_UNVERIFIED":"MISSING"}:{});
  }
  if(p.includeManualFicha){
    let prev=["CP10-05"];
    const steps=[["FICHA-01","Confirmar exportações inicial e final","HUMAN","read",false],["FICHA-02","Comparar snapshots e Markdown aceito CP4/5","INSTANT","read",false],["FICHA-03","Apresentar proposta exata para aceite distinto","INSTANT","draft",true],["FICHA-04","Editar via interface apenas sob autorização separada","HUMAN","write",false],["FICHA-05","Reexportar e verificar resultado na interface","HUMAN","read",false]];
    for(const [id,title,executionMode,mode,requiresAcceptance] of steps){add(id,{id,title,description:title,criteria:"Referências opacas e recibos; sem JSON privado em GitHub público; divergências bloqueiam",owner:"Controle",mode,requiresAcceptance},prev,{executionMode,lockKeys:executionMode==="HUMAN"?[resources.fichaUI]:[],authorizationScope:"FICHA_MANUAL_SEPARATE",trigger:id==="FICHA-04"?"FICHA_MANUAL_AUTHORIZATION_AFTER_ACCEPT":id==="FICHA-01"?"FICHA_COMPLEMENT_AUTHORIZATION":null,triggerSatisfied:!(id==="FICHA-04"||id==="FICHA-01"),complementary:true});prev=[id]}
  }
  graph(contracts);
  const state={schemaVersion:1,boardId:p.instanceId,revision:0,status:"PAUSADO",activationBlocked:deferredSource,globalLockRequired:true,maxParallel:2,coordinatorLease:null,scheduleRef:null,appliedEvents:[],tasks:Object.fromEntries(Object.entries(contracts).map(([id,v])=>[id,{...v,status:"PLANEJADA",authorized:false,acceptance:null,evidence:null}]))};
  const instance={manifest:{schemaVersion:1,templateId:c.templateId,boardId:p.instanceId,sessionRef:p.sessionRef,campaignRef:p.campaignRef,sourceRevision:p.sourceRevision,deferredSource,sourceAuthorizationRef,status:"PAUSADO",authorized:false,cp3Materialized:!!manifest,cp3Manifest:clone(manifest),snapshots:clone(p.snapshots??null),unitsByOperation:clone(units),includeManualFicha:!!p.includeManualFicha,globalLockRequired:true},state,contracts};
  return instance;
}
export function generateInstance(c,p){const x=buildInstance(c,p);validateInstance(c,x);return x;}
export function validateInstance(c,x){
  validateCatalog(c);check(x&&x.manifest&&x.state&&x.contracts,"Instância inválida");const {manifest:m,state:s,contracts:t}=x;
  check(m.status==="PAUSADO"&&m.authorized===false&&s.status==="PAUSADO"&&s.revision===0&&s.globalLockRequired===true&&s.coordinatorLease===null&&s.scheduleRef===null&&s.appliedEvents.length===0,"Exigida instância inicial pausada");
  check(m.boardId===s.boardId&&token(m.boardId)&&(m.deferredSource?m.sourceRevision===null:sha(m.sourceRevision))&&s.activationBlocked===m.deferredSource,"Identidade/fonte inválida");check(same(Object.keys(t),Object.keys(s.tasks)),"Contratos/estado divergentes");
  graph(t);for(const [id,o] of Object.entries(t)){check(o.id===id&&o.authorized===false&&s.tasks[id].authorized===false&&s.tasks[id].status==="PLANEJADA"&&s.tasks[id].acceptance===null&&s.tasks[id].evidence===null,"Estado não inicial "+id);check(o.trigger===null||o.triggerSatisfied===false,"Gatilho prematuro "+id);check(o.version==="1"&&o.attempts===0&&Number.isInteger(o.priority)&&o.contractPath==="tarefas/"+id+".json"&&list(o.lockKeys)&&uniq(o.lockKeys)&&o.lockKeys.every(k=>Object.values(resources).includes(k)),"Metadados incompatíveis "+id);check(o.mode!=="write"||o.lockKeys.includes(o.complementary?resources.fichaUI:resources.canonical),"Lock ausente "+id);check(o.mode==="write"||o.executionMode==="HUMAN"||o.lockKeys.length===0,"Lock de escrita indevido em leitura "+id);}
  for(const id of gates)check(t[id]?.requiresAcceptance===true,"Gate ausente "+id);
  check(t["CP10-04"].dependsOn.includes("CP10-03")&&t["CP11.A-01"].dependsOn.includes("CP10-05")&&t["CP11.A-01"].trigger==="CP11_AUTHORIZATION_AFTER_CP10","Barreira CP10/11 ausente");
  check(t["CP4-01"].trigger==="FICHA_SNAPSHOTS_VERIFIED"&&t["CP3-04"].trigger==="CP3_PLAN_MATERIALIZED","Barreiras ausentes");
  if(m.cp3Manifest)checkManifest(m.cp3Manifest);snapshotPair(m.snapshots);
  const expected=buildInstance(c,{instanceId:m.boardId,campaignRef:m.campaignRef,sessionRef:m.sessionRef,sourceRevision:m.sourceRevision,deferredSource:m.deferredSource,sourceAuthorizationRef:m.sourceAuthorizationRef,cp3Manifest:m.cp3Manifest,unitsByOperation:m.unitsByOperation,snapshots:m.snapshots,includeManualFicha:m.includeManualFicha});check(same(x,expected),"Instância não corresponde ao modelo inicial");return true;
}
export function expandCP3(c,instance,manifest){
  validateInstance(c,instance);check(!instance.manifest.cp3Materialized,"Manifesto já materializado: preserve IDs, crie revisão autorizada fora deste gerador inicial");const m=instance.manifest;
  const expanded=generateInstance(c,{instanceId:m.boardId,campaignRef:m.campaignRef,sessionRef:m.sessionRef,sourceRevision:m.sourceRevision,deferredSource:m.deferredSource,sourceAuthorizationRef:m.sourceAuthorizationRef,cp3Manifest:manifest,unitsByOperation:m.unitsByOperation,snapshots:m.snapshots,includeManualFicha:m.includeManualFicha});
  check(Object.keys(instance.contracts).every(id=>expanded.contracts[id]),"IDs anteriores perdidos");return expanded;
}

export function materializeSource(c,instance,input){
  validateInstance(c,instance);only(input,["sourceRevision","authorizationRef"]);const m=instance.manifest;
  check(m.deferredSource===true&&m.sourceRevision===null,"Fonte já materializada");check(sha(input.sourceRevision)&&token(input.authorizationRef),"Revisão e referência opaca de autorização exigidas");
  const next=generateInstance(c,{instanceId:m.boardId,campaignRef:m.campaignRef,sessionRef:m.sessionRef,sourceRevision:input.sourceRevision,deferredSource:false,sourceAuthorizationRef:input.authorizationRef,cp3Manifest:null,unitsByOperation:m.unitsByOperation,snapshots:m.snapshots,includeManualFicha:m.includeManualFicha});
  check(same(Object.keys(instance.contracts),Object.keys(next.contracts)),"IDs alterados");return next;
}

const stable=x=>list(x)?x.map(stable):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,stable(x[k])])):x;
const equal=(a,b)=>same(stable(a),stable(b));
const validPath=p=>typeof p==="string"&&p.length>0&&p.length<=1024&&!p.startsWith("/")&&!p.includes("\\")&&!p.includes("://")&&!p.split("/").some(x=>x===".."||x===""||x===".")&&!/[\u0000-\u001f]/.test(p);
const validProof=p=>p&&sha(p.commit)&&sha(p.blob)&&validPath(p.path);
const proofTriplet=p=>({commit:p.commit,path:p.path,blob:p.blob});
function liveReceipt(task,requireApproval){
  check(task&&task.status==="CONCLUIDA"&&task.authorized===true&&token(task.runId)&&task.releasedRunId===task.runId,"Cartão sem execução encerrada e liberada");
  check(validProof(task.evidence)&&validProof(task.verification)&&validProof(task.releaseProof),"Evidência, verificação ou liberação ausente");
  check(equal(proofTriplet(task.evidence),proofTriplet(task.verification))&&equal(proofTriplet(task.evidence),proofTriplet(task.releaseProof))&&task.releaseProof.runId===task.runId&&task.releaseProof.outcome==="FINISHED","Recibos não correspondem à mesma execução");
  if(requireApproval)check(task.approval&&token(task.approval.receiptId)&&task.approval.version===task.version&&task.approval.blob===task.evidence.blob,"Aceite ausente, obsoleto ou divergente");
  return {taskId:task.id,version:task.version,runId:task.runId,evidence:proofTriplet(task.evidence),verification:proofTriplet(task.verification),releaseProof:{...proofTriplet(task.releaseProof),runId:task.runId,outcome:task.releaseProof.outcome},approval:requireApproval?{receiptId:task.approval.receiptId,version:task.approval.version,blob:task.approval.blob}:null};
}
function unstarted(task){
  const runtime=["runId","chatRef","evidence","verification","approval","acceptance","releaseProof","releasedRunId","authorization","receipt","result","dispatch","attemptId"];
  return task.status==="PLANEJADA"&&task.authorized===false&&task.attempts===0&&runtime.every(k=>task[k]==null);
}
/**
 * Planeja somente o delta. Não grava manifesto, não aplica evento, não concede
 * autorização de expansão. O coordenador publica e relê o pacote e vincula
 * seu proof {commit,path,blob} à autorização explícita PLAN_EXPANSION.
 */
export function planLiveCP3Expansion(c,manifest,liveState,cp3Manifest){
  validateCatalog(c);check(manifest&&manifest.templateId===c.templateId&&manifest.cp3Materialized===false&&manifest.cp3Manifest===null&&!manifest.deferredSource&&sha(manifest.sourceRevision),"Manifesto inicial com fonte real, não expandido, exigido");
  check(liveState&&liveState.schemaVersion===1&&liveState.boardId===manifest.boardId&&Number.isInteger(liveState.revision)&&liveState.revision>0&&liveState.activationBlocked===false&&liveState.globalLockRequired===true,"Estado vivo incompatível ou fonte bloqueada");
  check(!liveState.coordinatorLease,"Libere lease do coordenador antes de expandir");
  const initial=buildInstance(c,{instanceId:manifest.boardId,campaignRef:manifest.campaignRef,sessionRef:manifest.sessionRef,sourceRevision:manifest.sourceRevision,deferredSource:false,sourceAuthorizationRef:manifest.sourceAuthorizationRef,cp3Manifest:null,unitsByOperation:manifest.unitsByOperation,snapshots:manifest.snapshots,includeManualFicha:manifest.includeManualFicha});
  check(equal(initial.manifest,manifest),"Manifesto não corresponde à base imutável do modelo");
  const cur=liveState.tasks;check(cur&&equal(Object.keys(cur).sort(),Object.keys(initial.contracts).sort()),"IDs incompatíveis ou CP3 já expandido");
  graph(cur);
  for(const [id,base] of Object.entries(initial.contracts)){
    const v=cur[id];for(const [k,value] of Object.entries(base)){if(["authorized","triggerSatisfied","attempts"].includes(k))continue;check(equal(v[k],value),"Metadado imutável divergente "+id+"/"+k)}
  }
  const cp2=liveReceipt(cur["CP2-04"],true);
  function verifyAncestors(id,seen=new Set()){
    for(const d of cur[id].dependsOn){if(seen.has(d))continue;seen.add(d);check(cur[d].status==="CONCLUIDA","Antecessor não concluído "+d);if(cur[d].requiresAcceptance)liveReceipt(cur[d],true);verifyAncestors(d,seen)}
  }
  verifyAncestors("CP2-04");
  const pm=cur["CP3-MANIFEST"];let pmReceipt=null;
  if(pm.status==="CONCLUIDA")pmReceipt=liveReceipt(pm,false);else check(unstarted(pm),"CP3-MANIFEST deve estar intocado ou concluído com prova");
  check(unstarted(cur["CP3-04"])&&cur["CP3-04"].triggerSatisfied===false,"Auditoria CP3-04 não está intocada");
  checkManifest(cp3Manifest);
  const expanded=buildInstance(c,{instanceId:manifest.boardId,campaignRef:manifest.campaignRef,sessionRef:manifest.sessionRef,sourceRevision:manifest.sourceRevision,deferredSource:false,sourceAuthorizationRef:manifest.sourceAuthorizationRef,cp3Manifest,unitsByOperation:manifest.unitsByOperation,snapshots:manifest.snapshots,includeManualFicha:manifest.includeManualFicha});
  const additions={},contracts={};
  for(const [id,t] of Object.entries(expanded.state.tasks)){
    if(cur[id])continue;
    check(/^CP3-B\d{2}-L\d{2}(?:-M\d{3})?$/.test(id)&&unstarted(t)&&t.trigger===null,"Adição inesperada ou não neutra "+id);
    additions[id]=clone(t);contracts[id]=clone(expanded.contracts[id]);
  }
  check(Object.keys(additions).length>0,"Nenhuma adição");
  const extended=expanded.contracts["CP3-04"].dependsOn;
  check(cur["CP3-04"].dependsOn.every(d=>extended.includes(d)),"Dependência anterior retirada");
  const dependencyUpdates={"CP3-04":clone(extended)},candidate=clone(cur);
  Object.assign(candidate,clone(additions));candidate["CP3-04"].dependsOn=clone(extended);graph(candidate);
  return {manifest:clone(expanded.manifest),contracts,additions,dependencyUpdates,proofReferences:{cp2,manifestTask:pmReceipt,sourceRevision:manifest.sourceRevision,boardId:manifest.boardId,expectedRevision:liveState.revision},requiredEvent:"EXTEND_PLAN",requiredAuthorizationScope:"PLAN_EXPANSION"};
}
