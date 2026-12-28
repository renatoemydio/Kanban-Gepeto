# Kanban Gepeto

Repositório **público e centralizado** da fila operacional. Projetos com ou sem repositório têm quadros próprios. O repositório documental e de código de cada projeto permanece canônico para os seus arquivos. Não publicar dados privados, credenciais, URLs de conversas/Pages privadas ou referências a repositórios não públicos. A vinculação entre identificadores públicos e links privados fica nas Pages privadas de cada quadro. Caso uma tarefa precise de material sensível, registrar somente estado e referência opaca; manter o material na fonte autorizada.

## Operação

- O Renato comanda todas as operações pela conversa com Gepeto.
- Cada quadro ativo pode ter uma agenda própria do Dot; máximo confirmado por agenda: dois disparos por hora. Durante um ciclo ativo, continuar imediatamente quando os chats Instant responderem. Agenda é recuperação, não execução a cada 30 segundos.
- Os executores são conversas comuns Instant. Não iniciar Work/Codex ou ampliar escopo sem autorização.
- O coordenador grava reservas/checkpoints e valida evidência remota; as Pages refletem a fila e não constituem segunda fonte de verdade.
- Cada escrita no estado exige releitura e SHA corrente; não repetir chamadas de envio cuja conclusão seja incerta.
- Ao concluir, pausar ou ficar aguardando uma decisão que não pode resolver, suspender a agenda do quadro; manter os checkpoints.
- O piloto é exclusivamente sintético.

Consulte `config/projetos.json`, `config/quadros.json`, `config/politica-execucao.json` e `protocolos/COORDENADOR.md`. O módulo `engine/queue.mjs` é um redutor puro para validar transições; executar `node --test engine/queue.test.mjs`.
