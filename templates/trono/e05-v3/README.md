# E05 CP3 v3 — candidato reutilizável

[Protocolo proposto](PROTOCOLO-CP3-V3.md). Gerador e verificadores em generator.mjs; usa V2 como formato do estado e escritor. O envelope v3 é versionado e uma nova instância exige referência de adoção e capacidade vigente. Não migra instâncias vivas, não ativa nenhuma sessão. O contrato de versão precisa ser publicado no repositório de campanha após homologação.

## Testes e medidas
- 11 testes do novo planejador: 1, 143, 200, 400, 1.000 posições, fragmentos UTF-8, identidade e citações CP2, DAG/EXTEND_PLAN real, capacidade, grupos causais, rejeições. Não certificam semântica nem duração real dos chats.
- Ensaio somente leitura com CP2 real aprovado da sessão 9: 143/143 posições, 15 recortes, 3 macrolotes de análise versus 5 observados, maior mensagem 7.879 bytes. 15 passos protegidos de análise em vez de 25; não significa 40% de tempo total. Nenhuma escrita na campanha e nenhum chat disparado.
- Referências sintéticas com mensagens médias de ~660 bytes, 10 posições por recorte e 64 por lote:

| Posições | Recortes análise | Macrolotes análise | Ondas de extração 16/24 | Recortes referenciais |
|---:|---:|---:|---:|---:|
| 143 | 15 | 3 | 1/1 | 9 |
| 200 | 20 | 4 | 2/1 | 12 |
| 400 | 40 | 7 | 3/2 | 21 |
| 1000 | 100 | 17 | 7/5 | 48 |

Ondas teóricas sem latência/retry/outros projetos, não previsão de prazo; 24 é um teto futuro condicionado, não uma capacidade comprovada. Revisões independentes começam assim que a extração correspondente termina. As três fases referenciais usam ledger, separadamente da cobertura original. O tamanho de mensagem/candidato pode aumentar o número de tarefas.

## Uso do candidato (não é runtime de campanha)
- inputFromCP2: obter original e índice da revisão aprovada, conferir SHA/offsets/T; validation oficial do registro T continua obrigatória.
- buildSourcePlan: recortes centrais/contexto, fronteiras de fragmentos e manifesto. Não retorna texto. Preparar os anexos em destino privado a partir dos offsets.
- makeInstance: nova instância, teto lido do estado autorizado. expand: reproduzir manifesto contra fonte, conferir gates V2, gerar contratos e dependências; nenhum efeito. Aplicação real só após homologação, ato de adoção e evento EXTEND_PLAN CAS.
- verifyExtraction, reviewBatches, planCausalComponents: validação estrutural de resultados, subdivisão e proposta de componentes; a coordenação deve materializar/registrar os recibos reais, e auditor distingue semântica de integridade.
- O escritor V2 ainda exige o fluxo de aceites existente. A mudança normativa/execução futura da seção 4 está explicitamente separada e não foi homologada. Nenhuma alteração de main ou versão vigente.
