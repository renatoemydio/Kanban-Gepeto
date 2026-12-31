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

## Modelos e instâncias

O catálogo de modelos reutilizáveis fica em `config/modelos.json`. Modelos não são quadros executáveis, não têm agenda e não recebem reservas. Quando Renato solicitar uma execução, gerar uma instância nova com ID, versão/digest do modelo, fonte/mandato e histórico independentes; se faltarem fontes, permanecer bloqueada. Kanbans avulsos não exigem modelo. A referência histórica da Sessão 8 não é fila operacional.

O motor global protege reservas entre quadros; `engine/README.md` documenta persistência atômica condicional. O modelo E05 v2 do Trono fica em `templates/trono/e05-v2/` (v1 preservado em `templates/trono/e05/`); nenhum modelo é uma instância em execução.

O modelo de preparação V7.2 fica em `templates/trono/preparacao-v72/`; 45 tipos, modo padrão preparação continuada localizada. Nenhum quadro real é criado por cadastro do modelo.

Dois perfis especializados preservam a base V7.2 v1: `templates/trono/preparacao-campanha/` (13 âncoras; revisão ampla a cada 3–5 sessões ou gatilho comprovado) e `templates/trono/preparacao-pre-sessao/` (13 âncoras; preparação focal e revalidação, com aprendizagem manual da primeira preparação observada). Ambos reutilizam os tipos U e o motor global; expansão por lacunas verificadas, modelos pausados e nenhuma agenda automática.

O modelo de abertura e retomada fica em `templates/trono/abertura-retomada/`: dez tipos, modos NOVA/RETOMADA, nenhuma sessão instanciada. Dossiê lógico recuperável por referências ao GitHub. A política de memória e retenção de todos os modelos fica em `config/retencao.json` e `protocolos/MEMORIA-E-RETENCAO.md`.

Validação integrada: `node --test engine/queue.test.mjs engine/e05-integration.test.mjs templates/trono/e05/generator.test.mjs templates/trono/preparacao-v72/generator.test.mjs templates/trono/abertura-retomada/generator.test.mjs templates/trono/preparacao-campanha/generator.test.mjs templates/trono/preparacao-pre-sessao/generator.test.mjs`.

Modelo E05/CP3 v3 homologado isoladamente em 30/12/2026: templates/trono/e05-v3/README.md. Instancias novas a partir de SES-000010, V2 preservado nas sessoes anteriores. Autorizacao de plano, verificacao tecnica por lote e aceite humano final; nenhum efeito.

## Gate obrigatório de escopo para novos quadros
[SG-1 — escopo e homologação](protocolos/ESCOPO-HOMOLOGACAO.md). O progresso dos cartões e a homologação de requisitos aprovados são indicadores distintos. Novas instâncias não despacham sem escopo aprovado e revisão independente da completude; o fechamento exige evidência e aceite por requisito e da entrega efetiva, ou exceção explícita e visível. O checker local e a CI conferem a integridade do ledger; não substituem autenticação dos recibos.
