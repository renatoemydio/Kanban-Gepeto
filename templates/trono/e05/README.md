# KG-TR-ENC-E05 — modelo de homologação

76 operações-tipo canônicas de CP1–CP10 e CP11 A–D, com critérios, proprietário competente, dependências, referências e escopo. Os cartões concretos de CP3 são gerados pelo manifesto e substituem a execução genérica dos tipos CP3-01 a -03; CP3-04 é a auditoria global. O manifesto pode ficar ausente na instância inicial; o gate de materialização não é satisfeito automaticamente. Nenhuma instância representa execução real.

## Uso local (Node, ESM, sem rede)

```js
import {readFileSync} from 'node:fs';
import {generateInstance,expandCP3,validateInstance} from './templates/trono/e05/generator.mjs';
const catalog=JSON.parse(readFileSync('./templates/trono/e05/catalog.json','utf8'));
const paused=generateInstance(catalog,{
 instanceId:'SYN-E05', campaignRef:'SYN', sessionRef:'SYN-SESSION',
 sourceRevision:'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
});
const expanded=expandCP3(catalog,paused,{
 positions:[1,2,3],maxPositionsPerShard:2,lots:[
  {number:1,kind:'ANALYSIS',positions:[1,2],requiresLotAcceptance:true},
  {number:2,kind:'ANALYSIS',positions:[3],requiresLotAcceptance:true},
  {number:3,kind:'IDENTITY_AUDIT',positions:[1,2,3],requiresLotAcceptance:true}
 ]
});
validateInstance(catalog,expanded);
```

Retorna {manifest,state,contracts} serializáveis, estado inicial PAUSADO, revision 0, globalLockRequired, todos cartões PLANEJADA sem autorização, aceites, provas ou lease. O modelo não dispara workflow, não escreve, não faz chamadas externas, não autoriza, não libera ou conclui tarefas. A validação é da instância inicial, não de estado vivo; aplicar o motor e seus recibos em um quadro separado. Cada cartão tem version:'1', priority:50, attempts:0, contractPath relativo à pasta do quadro (tarefas/<id>.json) e lockKeys globais estáveis, não derivados do ID daquele quadro. Cada escrita exige autorização exata e lock canônico. Recursos compartilhados de identidade, workflow de CP3, Drive oficial e UI da ficha recebem locks específicos; leitura disjunta não adquire lock de escrita. O materializador/coordenador grava os contratos no path indicado antes de despachar. CP1–9: aceites explícitos; CP10 proposta/aceite/recibo/releitura; CP11 autorização posterior distinta. Prontidão exige também gates/recibos do motor.

## Particionamento
Cada lote declara posições centrais, tipo e se exige aceite. A cobertura ANALYSIS deve ser exata e sem duplicidade: toda posição do manifesto é explícita, nenhuma lacuna é preenchida. Lotes referenciais reconciliam sem contar cobertura nova. Shards L02/L03 independentes por lote, reunião L04; L06–L12 em sequência com prova de commit isolado, disparo, artefato, validação, consolidação e releitura. Lotes sequenciais por padrão, inclusive precedência dos checkpoints anteriores. Opcionalmente cada lote pode declarar shards em ordem (id M001..., core e context), sem ampliar escopo central. L03 exige revisão independente pelo coordenador, que deve efetivamente alocar revisor distinto. O manifesto não confere direito de disparar workflow, consolidar nem emitir identidades. L09 exige aceite de acordo com o manifesto; a regra formal da sessão prevalece na escolha do parâmetro. Se faltarem acesso, permissão ou prova, bloquear; não supor.

Operações elegíveis podem receber unitsByOperation com IDs opacos e explícitos, por exemplo {"CP4-03":["PARTE-A","PARTE-B"]}; subcartões M001... leem escopos distintos independentes e agregam antes do sucessor. Gestor fornece a divisão e fontes reais, não uma inferência do gerador. Expansão de CP3 inicial preserva IDs existentes; não reexpande uma instância materializada nem estado vivo. Mudanças posteriores exigem revisão explícita e migração separada; não reordenar IDs. 

## Ficha
CP4/5 não aplicam efeitos, não consultam motor/API; o coordenador captura JSON inicial e final da UI e só os fornece ao chat Instant autorizado. Sem snapshots identificados o gate CP4-01 está bloqueado. O campo opcional snapshots contém somente referências opacas {initial:{snapshotRef,identityRef,revisionRef},final:{...}}, não JSON real, URLs ou credenciais. Identidades diferentes ou snapshot parcial são rejeitados. Mesmo referências válidas não comprovam o conteúdo; o coordenador verifica. Compare os dois snapshots com causa/regra e Markdown histórico contendo saldos, estado e evidência; dados privados não vão ao GitHub público. 

includeManualFicha:true gera cinco cartões complementares (fora dos 76), apenas após CP10, com autorização complementar distinta e proposta aceita antes da edição humana via UI. Novo aceite/autorização específica da ação manual, verificação por nova exportação; não é etapa de E05 nem alteração do documento formal. Nenhum desses cartões é concluído automaticamente.

Teste: `node --test templates/trono/e05/generator.test.mjs`. Somente dados sintéticos. Referências normativas são metadados de arquivos públicos, sem conteúdo de campanha. 

## Sessão futura
Para uma sessão não iniciada, use sourceRevision:null e deferredSource:true (não fabricar SHA). O estado é PAUSADO, activationBlocked:true, e CP1-01 exige SESSION_SOURCE_READY ainda não satisfeito. Nenhuma expansão CP3 é admitida sem fonte. Quando houver revisão real e autorização específica verificável, `materializeSource(catalog,paused,{sourceRevision:shaReal,authorizationRef:'REF-OPACA'})` reconstrói somente a instância inicial intocada, preserva todos IDs, mantém PAUSADO e todo cartão sem autorização. O motor ainda precisa verificar e satisfazer o gatilho de fonte, e a ativação depende de autorização própria. Não substitui a fonte uma segunda vez nem grava recibo fictício. A referência de autorização não é a própria autorização; o coordenador precisa verificar o documento externo.

## Expansão durante sessão real
`planLiveCP3Expansion(catalog,manifest,liveState,cp3Manifest)` é o planejador puro de delta após CP2 aceito. Diferentemente de expandCP3 (somente estado inicial), exige revisão viva >0, fonte materializada, identidade/contratos/grafo íntegros, CP2-04 concluído com prova de execução liberada e aceite da mesma versão e blob, CP3-MANIFEST intocado ou concluído com prova, CP3-04 intocado, e nenhuma adição CP3 prévia. Retorna somente manifesto candidato, contratos/additions novos, extensão de dependências CP3-04 e referências de prova, sem modificar o estado vivo. O coordenador deve reler o conteúdo real da prova, vincular o manifesto de posições ao CP3-MANIFEST quando já executado, gravar/reler o pacote de expansão, verificar SHA e aprovação explícita de escopo PLAN_EXPANSION, então aplicar EXTEND_PLAN com additions, dependencyUpdates, proof real {commit,path,blob}, authorization {receiptId,scope:'PLAN_EXPANSION'}, expectedRevision, expectedGlobalRevision, idempotencyKey, now. A referência CP2 não substitui a prova do delta publicado; não copiar evidência privada. Em revisão divergente ou pacote já aplicado, não reaplicar: releia o estado. O motor verifica ausência de leases/ocupação e preserva tarefas existentes. Após evento confirmado, CP3-04 permanece bloqueado até verificação e SATISFY_TRIGGER de CP3_PLAN_MATERIALIZED, sem autorização/aceite automático.

O campo snapshotInputStatus representa apenas o estado na geração. No quadro vivo, as referências privadas dos JSON inicial/final da ficha são vinculadas posteriormente pelo coordenador em armazenamento autorizado (sem reinicializar ou editar contratos públicos). O coordenador compara identidades, revisões e conteúdos e registra somente prova opaca/verificável não sensível para o evento SATISFY_TRIGGER do gate FICHA_SNAPSHOTS_VERIFIED de CP4-01, com autorização própria e revisão esperada. A satisfação do gatilho não é autorização ou aceite, nem dispensa CP3; manter bloqueado se conteúdo, identidade ou acessibilidade não comprovados.
