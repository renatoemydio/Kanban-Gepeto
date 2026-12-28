
export function runChecks(api,catalog){
 const {validateCatalog,generateInstance,validateInstance,expandCP3}=api;
 let passes=0;const ok=(v,m)=>{if(!v)throw Error(m);passes++};const rejects=(fn,m)=>{let bad=false;try{fn()}catch(e){bad=true}ok(bad,m)};
 const p={instanceId:"SYN-E05",campaignRef:"SYN",sessionRef:"SYN-SESSION",sourceRevision:"a".repeat(40)};
 const m={positions:[1,2,3,4],maxPositionsPerShard:2,lots:[{number:1,kind:"ANALYSIS",positions:[1,2,3],requiresLotAcceptance:true},{number:2,kind:"ANALYSIS",positions:[4],requiresLotAcceptance:true},{number:3,kind:"IDENTITY_AUDIT",positions:[1,4],requiresLotAcceptance:true}]};
 const copy=x=>JSON.parse(JSON.stringify(x));ok(validateCatalog(catalog),"76 tipos");ok(catalog.ops.length===76,"contagem");
 let i=generateInstance(catalog,p), e=expandCP3(catalog,i,m);ok(validateInstance(catalog,i),"inicial");ok(validateInstance(catalog,e),"expandido");ok(JSON.stringify(e)===JSON.stringify(generateInstance(catalog,{...p,cp3Manifest:m})),"determinismo");
 ok(Object.keys(i.contracts).every(k=>e.contracts[k]),"IDs preservados");ok(i.state.status==="PAUSADO"&&e.state.status==="PAUSADO","pausado");
 ok(Object.values(e.state.tasks).every(x=>!x.authorized&&x.status==="PLANEJADA"&&x.acceptance===null&&x.evidence===null),"sem efeitos");
 ok(e.contracts["CP3-B01-L03-M001"].dependsOn[0]==="CP3-B01-L02-M001","revisor shard");
 ok(e.contracts["CP3-B01-L04"].dependsOn.length===2,"merge independente");
 ok(e.contracts["CP3-B02-L00"].dependsOn.includes("CP3-B01-L12"),"sequencial lotes");ok(e.contracts["CP3-B01-L09"].requiresAcceptance,"aceite lote");ok(e.contracts["CP3-B01-L10"].dependsOn.includes("CP3-B01-L09"),"não consolidar antes do gate");
 ok(e.contracts["CP3-04"].dependsOn.includes("CP3-B03-L12"),"audit global");ok(!e.contracts["CP3-04"].triggerSatisfied,"manifesto não libera automaticamente");
 ok(e.contracts["CP10-03"].requiresAcceptance&&e.contracts["CP10-04"].dependsOn.includes("CP10-03"),"gate CP10");ok(e.contracts["CP11.A-01"].trigger==="CP11_AUTHORIZATION_AFTER_CP10"&&!e.contracts["CP11.A-01"].triggerSatisfied,"autorização posterior CP11");
 ok(e.contracts["CP4-01"].trigger==="FICHA_SNAPSHOTS_VERIFIED"&&e.contracts["CP4-01"].snapshotInputStatus==="MISSING","snapshot faltante bloqueado");
 const snapshots={initial:{snapshotRef:"OPAQUE-I",identityRef:"OPAQUE-ID",revisionRef:"REV-I"},final:{snapshotRef:"OPAQUE-F",identityRef:"OPAQUE-ID",revisionRef:"REV-F"}};
 let z=generateInstance(catalog,{...p,snapshots,includeManualFicha:true,unitsByOperation:{"CP4-03":["PART-A","PART-B"]}});
 ok(z.contracts["CP4-01"].snapshotInputStatus==="REFERENCES_PRESENT_UNVERIFIED"&&!z.contracts["CP4-01"].triggerSatisfied,"referência não é evidência");
 ok(z.contracts["CP4-03"].dependsOn.length===2&&z.contracts["CP4-03-M001"].dependsOn[0]==="CP4-02","unidades explícitas");
 ok(z.contracts["FICHA-01"].dependsOn.includes("CP10-05"),"complemento posterior");ok(z.contracts["FICHA-04"].executionMode==="HUMAN"&&!z.contracts["FICHA-04"].triggerSatisfied&&z.contracts["FICHA-03"].requiresAcceptance,"ação manual separada");
 rejects(()=>generateInstance(catalog,{...p,snapshots:{...snapshots,final:{...snapshots.final,identityRef:"DIFFERENT"}}}),"mismatch");
 rejects(()=>generateInstance(catalog,{...p,snapshots:{initial:snapshots.initial}}),"snapshot parcial");
 rejects(()=>generateInstance(catalog,{...p,snapshots:{...snapshots,final:{...snapshots.final,snapshotRef:"https://private.example/file"}}}),"link privado");
 rejects(()=>generateInstance(catalog,{...p,instanceId:"../bad"}),"path inválido");
 rejects(()=>generateInstance(catalog,{...p,sourceRevision:"unknown"}),"revisão inválida");
 rejects(()=>generateInstance(catalog,{...p,unitsByOperation:{"CP4-01":["A"]}}),"não fragmentar gate snapshot");
 rejects(()=>generateInstance(catalog,{...p,unitsByOperation:{"CP4-06":["A"]}}),"não fragmentar gate aceite");
 rejects(()=>generateInstance(catalog,{...p,unitsByOperation:{"CP3-02":["A"]}}),"não contornar pipeline");
 let b=copy(m);b.positions=[1,3,4];rejects(()=>expandCP3(catalog,i,b),"lacuna");b=copy(m);b.lots[1].positions=[3,4];rejects(()=>expandCP3(catalog,i,b),"sobreposição");b=copy(m);b.lots[0].positions=[1,2];rejects(()=>expandCP3(catalog,i,b),"cobertura incompleta");b=copy(m);delete b.lots[0].requiresLotAcceptance;rejects(()=>expandCP3(catalog,i,b),"gate faltante");b=copy(m);b.lots[0].shards=[{id:"M001",core:[1],context:[1]}];rejects(()=>expandCP3(catalog,i,b),"contexto duplicado e shard incompleto");
 rejects(()=>expandCP3(catalog,e,m),"reexpansão altera IDs");
 let w=copy(e);w.contracts["CP10-04"].dependsOn=[];rejects(()=>validateInstance(catalog,w),"bypass gate");w=copy(e);w.state.tasks["CP10-03"].acceptance={blob:"fake"};rejects(()=>validateInstance(catalog,w),"aceite falso");
 w=copy(e);w.state.tasks["CP3-B02-L00"].dependsOn=[];rejects(()=>validateInstance(catalog,w),"estado divergente");
 w=copy(e);w.contracts["CP3-B02-L00"].dependsOn=[];w.state.tasks["CP3-B02-L00"].dependsOn=[];rejects(()=>validateInstance(catalog,w),"alteração do grafo sincronizada");
 return {passed:passes};
}
