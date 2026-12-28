# KG-TR-OPEN-RESUME — Abertura e retomada de sessão (modelo v1)

Modelo reutilizável não executável, com dez tipos de cartões e modos explícitos NOVA/RETOMADA. Relação com `KG-TR-PREP-V72` e `KG-TR-ENC-E05`: só consome resultados reais já autorizados, não executa P1–P5, CP1–CP11 ou jogo por si. Nenhuma instância, autorização de execução, agenda, lease ou sessão é criada por este cadastro. Sessão 8 permanece manual.

## Grafo e contexto

A01 → A02 ∥ A03 → A04 ∥ A05 (A05 depende só de A02) → A06 → A07 → A08 → A09 → A10. O limite global continua dois executores. A03 é captura/reuso certificado manual de leitura da ficha; nunca um falso chat. A08 é publicação protegida, candidata a Instant somente se a capacidade do executor V2 for comprovada. Oito outros cartões são candidatos a Instant. Não há certificação de chats reais desta campanha nem fallback automático Work/Codex.

A02 mantém junto o marco causal (tempo, local, ações, pessoas, consequências, conhecimento e limites). A04 mantém causa, efeito e prova juntos. A06 e A07 recebem o **mesmo dossiê lógico completo**, fixado por hash/revisão e fontes primárias. A07 requer chat distinto da autoria de A06. O coordenador valida as provas antes de liberar a etapa; a função de estrutura não certifica conteúdo nem identidade de chats. Se houver conflito, aumentar o recorte ou reunir subtarefas sem repetir partes válidas; bloquear apenas dependências indispensáveis. Não inventar data, evento, regra, resultado, saldo, fato ou confirmação.

## Memória persistente e armazenamento

GitHub é a memória canônica: cada tarefa grava e relê seu resultado/recibo compacto no diretório do quadro, com identificador causal, versão, revisão de fontes, cobertura, conclusões, pendências, próximos requisitos e referência commit/path/blob. Os executores recuperam o resultado e as fontes pelos commits fixados; A06 consolida um manifesto reparável/recuperável e não duplica todo o Histórico da campanha. Para material privado, somente prova/ref opaca no Kanban público, com o original mantido na fonte autorizada e vínculo em Page privada. O GitHub do projeto mantém documentos canônicos e atos por seu contrato V2; não se troca o proprietário documental por uma cópia do Kanban. O arquivo JSON bruto inicial precisa permanecer recuperável para o E05 futuro; nunca publicá-lo no Kanban público.

Aplicar `config/retencao.json` aos dois modelos e à preparação. Meta para recibos compactos: 64 KiB; revisar acima de 256 KiB (não limite de originais ou prova necessária). Alertas internos de dimensão: central 250 MiB e campanha 500 MiB; não são cotas da conta nem disparam exclusão. No fechamento, A09/A10 e CP10/CP11, conferir os resultados e a dependência dos materiais realmente usados; manter originais, provas, recibos e aceites; classificar apenas cópias descartáveis próprias. Após 30 dias e confirmação de consumo, releitura, ausência de dependência/lease e evidência única, propor revisão de candidatos. Nenhuma exclusão automática ou reescrita de histórico; apagar um arquivo versionado não remove seu conteúdo de commits anteriores. Não apagar artefatos necessários nem alterar as configurações GitHub. `retentionDecision` é um classificador puro, não uma autorização.

## Materializar (ensaio sintético, sem publicação)

```js
import {readFileSync} from "node:fs";
import {generate,materializeOpeningInstance} from "./templates/trono/abertura-retomada/generator.mjs";
const c=JSON.parse(readFileSync("./templates/trono/abertura-retomada/catalog.json","utf8"));
const p=generate(c,{instanceId:"SYN-OPEN",mode:"NOVA",sessionRef:"SYN-SESSION"});
const m=materializeOpeningInstance(c,p,{
 sourceRevision:"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
 mandateRef:"SYN-MANDATE",authorizationRef:"SYN-AUTH"
});
// Tudo ilustrativo. Não usar esta revisão ou estes IDs em operação real.
```

O gerador devolve `{manifest,state,contracts}` com estado PAUSADO/rev0, cartões PLANEJADA/não autorizados, globalLockRequired, limite 2, ausência de lease/agenda. O manifesto vincula o modo e alvo; o alvo previsto não é emissão de identidade. O coordenador só instancia por novo pedido expresso de Renato, fixa blobs catálogo/gerador, revisões reais, causa, autoridade e mapa de fontes. A prova externa de A01 precisa demonstrar NOVA (anterior efetivamente encerrada, nenhuma outra aberta, CP11 conforme pertinência e decisão competente) ou RETOMADA (mesma sessão aberta, sem encerramento em curso), não inferir pelo HEAD. Validação da revisão de referência não substitui conferência ao vivo. `assessOpening`, `assessSnapshot`, `assessDossier` e `assessPublication` validam declarações estruturais, não as provas remotas: o coordenador deve reler os objetos e a autorização antes de satisfazer gatilhos.

A03 usa RESERVE_MANUAL, lock ficha UI e HUMAN_RESULT com recibo, revisões e prova externa; RELEASE somente após releitura. Em NOVA, captura inicial pela UI obrigatória neste modelo para ligação ao futuro E05. RETOMADA reusa base/log verificados quando materialmente suficientes, sem afirmar atualidade; não inicia/fecha log por padrão. A04 nunca aplica efeitos. A08 requer gatilho SESSION_PUBLICATION_GATE_VERIFIED, comprovado escritor real ou caso de retomada sem escrita; CAS do projeto e contrato de identidade V2; nunca aplicar a exceção administrativa DEL-037 ao caso ordinário. Relê/conciliará recibo existente antes de retry, não força ou emite identidade duplicada. A09 prova resultado real; A10 exige SESSION_HANDOFF_TARGET_VERIFIED, entrega somente introdução e dossiê no chat Instant correto, sem ação ou avanço de Aelar. A operação pública no Kanban preserva somente provas opacas do chat e dados não privados. Se capacidade Instant não estiver disponível, bloquear e informar; nunca usar modalidade superior sem autorização.

## Validação

`node --test templates/trono/abertura-retomada/generator.test.mjs`. Testes sintéticos de contratos, modos, dependências, snapshot, dossiê, publicação, motor global e retenção. A comparação documental da passagem da sessão 7 para a 8 fundamentou a proposta, não uma execução real pelo modelo. A primeira operação real depende do mando expresso, do ambiente, do contrato de publicação e de uma verificação específica das capacidades Instant.
