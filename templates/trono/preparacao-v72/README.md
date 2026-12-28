# Kanban Gepeto — modelo reutilizável de preparação V7.2

Modelo administrativo, não ordem de execução. Não há instância real, fonte operacional, autorização, aceite, tarefa ativa, agendamento, ficha consultada, CP11, sessão ou avanço ficcional. Destinado exclusivamente a Instant, com bloqueio por impedimento; HUMAN apenas decisão expressamente reservada por norma/mandato. A autorização futura pertence a Renato. Não presumir acesso, edição, equivalência, despacho ou execução de ferramentas. Gerador local puro: não escreve no GitHub ou em serviços.

## Norma e escopo

O fluxo P1–P5 vigente vem da Inteligência Dramática V7.2, adotada 04/12/2026, e dos procedimentos particulares. O Trono teve preparação documental inicial homologada tecnicamente 07/12/2026, com retenções; não recomeçar constituição, seleção de obras ou arco global, nem abrir jogo. Referências e blobs constam do catálogo. E05 rege encerramento; preparação não executa CP11. Modo padrão CONTINUADA_LOCALIZADA, com fontes e mandato a identificar quando houver nova ordem. Modos opcionais INICIAL, REVISAO, AMPLIACAO, AVENTURA, RECORTE e AUDITORIA não executam nada. Produzir somente no recorte autorizado: eventual revisão requer confirmação de necessidade; criação de primária em continuidade é uma por vez; secundárias apenas lote autorizado. INICIAL é modelo excepcional, não autorização de nova rodada. A auditoria não escreve canônico. Ficha quando indispensável: referência de leitura de export JSON comprovado, sem alterações.

45 tipos-modelo (33 cartões gerais e 12 por unidade). Não são 45 tarefas reais obrigatórias. O subgrafo profundo depende da criação/reformulação autorizada; revisão de base válida não o repete. Sem unidade explícita não há fan-out. O gerador usa referências opacas, sem dados ficcionais. Antes de qualquer despacho futuro, a direção deve verificar fontes, mandato, obtenção de recortes, efetiva separação de caminhos e dependências, e registrar reservas e provas. A geração permanece pausada mesmo com parâmetros preenchidos; não existe função de ativação. A execução real deve podar/reutilizar tarefas inaplicáveis com evidência, não tratar o checklist como obrigação cega. A decisão de ritmo só quando não resolvida; gate CENTER quando aprovação expressamente reservada. Não criar aceites por silêncio. Integrador único e escritor canônico serial, mesmas locks globais do E05; revisão de arquivos e reserva+HEAD, expected_sha/force=false, prova/releitura; não emitir IDs em trabalhadores. Recursos, nomes, conteúdos e comunicações no Kanban público não devem revelar bastidores ou credenciais; usam-se referências opacas. Os estados do grafo não substituem os bancos de controle do RPG.

O proprietário no cartão identifica competência lógica, não autorização de escrita. Escrita de produto e checkpoint exige prefixo e contrato efetivo; escrita protegida só via utilitário oficial e recibo. O modo Instant-only bloqueia se ferramenta indispensável indisponível; não muda para Work silenciosamente.

## Validação e demonstração sintética

```sh
node templates/trono/preparacao-v72/generator.test.mjs
```

Exemplo de chamada sintética, sem criar instância real:
```js
import {readFileSync} from "node:fs";
import {generate, runnable} from "./templates/trono/preparacao-v72/generator.mjs";
const catalog=JSON.parse(readFileSync("./templates/trono/preparacao-v72/catalog.json","utf8"));
const p=generate(catalog,{instanceId:"SINTETICO-BASE"});
// p.status === "PAUSADO"; p.activationBlocked === true; runnable(p) === []
```

Os testes usam somente parâmetros sintéticos e não acessam a campanha. O Kanban é uma projeção administrativa, não um banco paralelo. Sem instância de sessão 9 nem roteiro real nesta branch.

## Materialização futura compatível com o motor global

Quando houver solicitação real de execução e referências verificáveis, o coordenador poderá gerar um plano ainda pausado e materializar um pacote inicial usando `materializePreparationInstance(catalog, plan, {sourceRevision, mandateRef, authorizationRef})`. A função local confere a integridade estrutural do plano inicial reconstruindo-o por opções e catálogo, exige SHA Git bem-formado não nulo e referências opacas administrativas; não faz leitura remota e não certifica existência, titularidade, permissão ou sentido de uma referência. O coordenador deve conferir esses elementos na fonte real e manter o gatilho PR-00 PREPARATION_SOURCE_VERIFIED falso até prova remota efetiva. A função não persiste, ativa ou autoriza nada. O pacote retornado contém manifesto, estado e contratos com forma inicial do motor; `activationBlocked:false` apenas identifica os campos de fonte/mandato no plano, e não é autorização para ativar. O quadro fica PAUSADO, revision 0, sem lease, agenda, eventos ou tarefas autorizadas, maxParallel 2 e locks globais obrigatórios. Antes da publicação efetiva, o coordenador deve verificar direitos, recorte e estado remoto e obter a ordem competente. Cada decisão humana reservada tem apenas recibo humano explicitamente ligado ao produto e versão; não exige aceite administrativo duplicado. O gerador não testa o produto narrativo ou o executor real.

Exemplo de ensaio local exclusivamente sintético:
```js
const mat=materializePreparationInstance(catalog,p,{
 sourceRevision:"1234567890abcdef1234567890abcdef12345678",
 mandateRef:"SINTETICO-MANDATO",authorizationRef:"SINTETICO-AUTORIZACAO"
});
// Não publique esse pacote; os valores acima são fictícios.
// mat.state.status === "PAUSADO"; mat.state.tasks["PR-00"].triggerSatisfied === false
```
