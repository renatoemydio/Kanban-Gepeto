# Preparação pré-sessão V2-SG1
Entrada V2: generator-v2.mjs + catalog-v2.json + requirements-v2.json. Os três arquivos V1 (generator.mjs, catalog.json, generator.test.mjs) permanecem históricos; nunca use V1 para novas instâncias.

O gerador V2 verifica os pins canônicos imutáveis do catálogo e inventário, fonte do corte (bytes SHA256/blob, autoridade, censo CP11, releitura), liga cada requisito/critério e todas as versões de cartões, e gera somente minuta pausada. Não autentica uma origem remota sozinho: coordenador deve ler fonte e conferir autoridade, registrar identidade do preparador e revisão independente, depois REGISTER_SCOPE com aprovação autêntica do escopo. A ordem de Renato para iniciar após CP11 e verificação não equivale ao aceite da entrega final.

S00 exige CP11 e fonte verificados; S06 é condicional e somente leitura. S12 é handoff documental read-only, condicionado à prova de S11 efetivamente concluído, revisado e liberado (handoffTriggerFromS11), não ao censo final. O censo final noOpDecision exige todos os cartões/versões e todos os critérios/versões com provas, mesmo quando nenhum delta material é indispensável. O resultado não é aceite final. Sem tarefas/etapas omitidas, e sem inventar aceite.

Nova leitura viva necessária ou publicação indispensável exige nova tarefa isolada, autoridade específica, lock adequado, EXTEND_PLAN + AMEND_SCOPE no SG1 antes de autorização e execução; não alterar S12 para escritor. Nunca alterar campanha, ficha, XP, relógio ou iniciar sessão neste fluxo. Campanha profunda e abertura são outros protocolos.

Modelo aprovado deve ser registrado separadamente; novos modelos requerem versão, inventário congelado e revisão independentes; não alterar hashes para aceitar uma redução de escopo. A camada organizacional deve impedir uso de V1 fora de casos históricos. Sem publicação, ativação ou alteração de main nesta candidata.
