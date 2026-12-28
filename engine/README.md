# Motor de fila: protocolo de coordenação global

O motor é um **redutor puro**, não um scheduler nem um executor de ferramentas. Os testes são sintéticos e não leem quadros operacionais. O esquema legado permanece legível e a API `transition(board,event)` continua disponível para quadros legados. Quadros novos devem declarar `globalLockRequired: true` e usar exclusivamente `globalTransition(registry,board,event)`.

## Persistência e CAS

Inicialize um único registro global com `createGlobalState(maxParallel)`; o arquivo inicial vazio `engine/global-state.json` é uma sugestão para o registro central, nunca um registro por quadro. Leia o registro e o estado do quadro **no mesmo HEAD**, calcule a transição com `expectedGlobalRevision` e `expectedRevision` e persista os dois documentos **em uma atualização atômica condicional do mesmo HEAD**, sem force-push. Em conflito, releia ambos. A alternativa de gravar os dois arquivos em commits independentes não satisfaz o contrato. Não dispare chat, UI ou outra ação externa antes de confirmar a persistência da reserva. O motor detecta recibo dividido; nesse caso pare e reconcilie, sem redisparar.

Cada evento possui `type`, `now` (data ISO UTC), `idempotencyKey` globalmente única, duas revisões esperadas e, para cartão, `taskId`. Retransmissão idêntica conserva a data e o payload; omite-se da impressão digital apenas a revisão esperada. Reentrega exata é reconhecida mesmo com revisões antigas, retornando estado corrente sem nova mutação. Alterar qualquer outro campo é colisão, não retry. Chaves legadas sem fingerprint exigem reconciliação; não são convertidas silenciosamente em prova de igualdade.

O resultado contém `global`, `board` e `replayed`. `replayed:true` NÃO autoriza novo despacho. `globalReady` calcula elegibilidade provisória; somente CAS de RESERVE persistida prova reserva. O registro retém histórico dos IDs de tentativa para impedir reuso. O máximo inicial é dois, compartilhado entre quadros. Locks são identificadores exatos, globalmente namespaced pelo recurso (não pelo quadro). Todos os locks de uma tentativa são adquiridos juntos, sem espera parcial.

## Ciclo de execução

- ACTIVATE / PAUSE: pausa impede novos despachos; não abandona tentativas. PRIORITIZE: apenas cartão não iniciado.
- AUTHORIZE: `authorization:{receiptId,scope}`; scope deve corresponder ao contrato quando declarado. SATISFY_TRIGGER: `trigger` exato e `proof:{commit,path,blob}`.
- RESERVE: `runId,expiresAt`; ATTACH_CHAT: `runId,chatRef` opaco; sem novo envio se a reserva for ambígua. CHECKPOINT: `runId,evidence` parcial, não libera sucessores. RESULT: `runId,evidence:{commit,path,blob}`. VERIFY: `runId,verified:true,verification:{commit,path,blob}` idênticos ao resultado independentemente relido. A verificação não é produzida pelo redutor.
- ACCEPT: `approval:{receiptId,version,blob}` do resultado exato. REJECT: mesmo vínculo + motivo, bloqueia a saída. Não se aceita resultado de outra revisão.
- BLOCK preserva a ocupação da tentativa. RECONCILE recupera a MESMA tentativa mediante `runId,proof:{runId,commit,path,blob}`. RENEW estende a reserva somente com `proof.outcome:SAME_RUN_CONFIRMED`, mesma tentativa, nova expiração estritamente posterior. Expiração não libera nada. Um executor pode retornar evidência após expirar; isso não gera um novo despacho.
- RELEASE exige `runId,proof:{runId,commit,path,blob,outcome:"FINISHED"}` associado ao resultado efetivamente verificado; o coordenador deve comprovar que a execução terminou. Resultado aguardando aceite pode liberar locks, mas não sucessores. Um sucessor depende de conclusão e liberação da tentativa anterior. Para abortar, RECONCILE_ABORT exige prova de encerramento SEM efeito (`STOPPED_NO_EFFECT`), depois RELEASE com a mesma prova; dúvida mantém lock e bloqueio. Nunca inventar ausência de efeito.
- REOPEN exige autorização e nova versão; tentativa antiga deve estar liberada. INVALIDATE exige versão anterior, nova versão, blob anterior quando aplicável, motivo documentado por prova e autorização. Bloqueia enquanto qualquer descendente tiver tentativa ativa/não liberada; preserva histórico, invalida dependentes e pausa quadro. Não aplica novo efeito nem reabre automaticamente.
- Cartão com `executionMode:"HUMAN"` (ou MANUAL) não entra na fila de Instant nem em RESERVE. HUMAN_RESULT registra somente resultado humano externo efetivamente comprovado mediante autorização prévia, dependências/trigger completos, evidência verificada e `humanReceipt:{receiptId,version,blob}`; se houver requiresAcceptance, ainda exige ACCEPT. Não aciona interface humana/automática; o coordenador precisa verificar a autorização separadamente e garantir exclusividade/segurança de qualquer ação manual fora deste reducer.
- ARCHIVE exige conclusão e todas as tentativas liberadas.

Por privacidade, os recibos, referências de evidência, IDs de chat e snapshots do registro público devem ser opacos ou públicos/autorizados. Nunca copie conteúdo privado para estes documentos. Provas, identidade do aprovador, execução concluída, efeito ausente e correspondência de hashes devem ser conferidos por um coordenador competente em fontes autorizadas: o redutor valida a forma, vinculação e transições, não autentica fontes externas por si próprio.

## Homologação

`node --test engine/queue.test.mjs` usa somente especificações sintéticas construídas a cada teste. Independe de o piloto real encontrar-se concluído. A simulação de CAS comprova rejeição de revisão obsoleta e invariantes do redutor; não é prova de que o adaptador GitHub já realize commit condicional atômico.
