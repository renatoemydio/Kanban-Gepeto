export function tests(c,lib){
 let n=0;const ok=(x,m)=>{if(!x)throw Error(m);n++},fails=(fn,m)=>{let e=false;try{fn()}catch{e=true}ok(e,m)};
 ok(lib.validateCatalog(c),"catálogo");
 const p=lib.generate(c,{instanceId:"SINTETICO-BASE"});
 ok(p.mode==="CONTINUADA_LOCALIZADA"&&!p.tasks["PR-22"]&&!p.tasks["PR-28"],"reuso por padrão");ok(p.status==="PAUSADO"&&p.activationBlocked&&p.deferredSource&&p.source===null&&p.mandate===null&&p.schedule===null,"bloqueio");ok(lib.runnable(p).length===0,"não executar");
 ok(Object.values(p.tasks).every(t=>!t.authorized&&t.status==="PLANEJADA"&&t.executionMode==="INSTANT"),"estado");
 ok(lib.graph(p.tasks)&&p.tasks["PR-29"].dependsOn.includes("PR-21"),"precedência");
 const s=lib.generate(c,{instanceId:"SINTETICO-GRAFO",mode:"AMPLIACAO",scopeRef:"RECORTE-SINTETICO",needDeep:true,reservedDecisions:["CENTER","SCOPE"],units:[{id:"A",kind:"PRIMARIA",pathRef:"PREFIX-A",dependsOn:[]},{id:"B",kind:"SECUNDARIA",pathRef:"PREFIX-B",dependsOn:[]},{id:"C",kind:"SECUNDARIA",pathRef:"PREFIX-C",dependsOn:["A"]}]});
 ok(lib.graph(s.tasks)&&s.tasks["PR-51"].dependsOn.includes("C-U12"),"fan-in");
 ok(s.tasks["PR-03"].dependsOn.includes("GATE-SCOPE")&&s.tasks["GATE-SCOPE"].executionMode==="HUMAN"&&s.tasks["PR-29"].dependsOn.includes("GATE-CENTER"),"gates condicionais");
 ok(s.tasks["A-U01"].dependsOn.includes("PR-35")&&s.tasks["C-U01"].dependsOn.includes("A-U12"),"barreiras");
 ok(lib.canParallel(s,s.tasks["A-U02"],s.tasks["B-U03"])&&!lib.canParallel(s,s.tasks["A-U02"],s.tasks["A-U03"])&&!lib.canParallel(s,s.tasks["A-U12"],s.tasks["B-U12"]),"paralelismo disjunto e escrita serial");
 ok(!lib.canParallel(s,s.tasks["PR-00"],s.tasks["PR-56"]),"precedência transitiva");
 ok(s.tasks["PR-54"].lockKeys.includes(c.resourceLocks.identities),"identidades");
 ok(lib.runnable(s).length===0,"gate não autoriza");
 const a=lib.generate(c,{instanceId:"SINTETICO-AUDIT",mode:"AUDITORIA"});
 ok(!a.tasks["PR-54"]&&!a.tasks["PR-57"]&&Object.values(a.tasks).every(t=>t.mode!=="write"),"auditoria sem alteração");
 fails(()=>lib.generate(c,{instanceId:"SINTETICO",units:[{id:"A",kind:"RECORTE",pathRef:"P",dependsOn:[]}]}),"sem recorte");
 fails(()=>lib.generate(c,{instanceId:"SINTETICO",scopeRef:"R",units:[{id:"A",kind:"PRIMARIA",pathRef:"P",dependsOn:[]},{id:"B",kind:"PRIMARIA",pathRef:"Q",dependsOn:[]}]}),"primária única");
 fails(()=>lib.generate(c,{instanceId:"SINTETICO",scopeRef:"R",units:[{id:"A",kind:"RECORTE",pathRef:"P",dependsOn:[]},{id:"B",kind:"RECORTE",pathRef:"P",dependsOn:[]}]}),"prefixo repetido");
 fails(()=>lib.generate(c,{instanceId:"SINTETICO",scopeRef:"R",units:[{id:"A",kind:"RECORTE",pathRef:"P",dependsOn:["B"]},{id:"B",kind:"RECORTE",pathRef:"Q",dependsOn:["A"]}]}),"ciclo");
 fails(()=>lib.generate(c,{instanceId:"SINTETICO",source:"REAL"}),"sem dados reais");
 fails(()=>lib.runnable({...p,activationBlocked:false}),"sem ativação");
 for(const mode of c.modes)ok(lib.graph(lib.generate(c,{instanceId:"SINTETICO-MODO",mode}).tasks),"modo "+mode);
 return n;
}