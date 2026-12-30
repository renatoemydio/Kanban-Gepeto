# E05 CP3 v3 — modelo reutilizável homologado em ensaio isolado

V3 mantém o formato do estado V2, mas usa autorização de plano e recibos técnicos próprios. Nenhuma migração de instância em andamento; válido somente a partir da sessão 10, com CP2 aceito e plano exato aprovado. Todos os trabalhadores analíticos: Instant.

## Evidências e escala

- 62 testes Node do conjunto de modelos/reducer, 12 específicos V3; todos passam.
- 14 testes Python do executor réguas V2/V3, incluindo cadeia sintética de cinco lotes: 2 de análise e 3 referenciais, selo técnico em cada lote, bloqueio de aceite final ausente, proteção contra repetição. [CI oficial](https://github.com/renatoemydio/O-Trono-das-Cinco-Chamas/actions/runs/52851662107), candidato executor 40a94745da2256c9da286687cf5fd099046107bb.
- Piloto real (dados inteiramente sintéticos): 2 chats Instant simultâneos, 10 posições cada, 20/20 extraídas, 20/20 citações e hashes verificadas, 20 ajustes mecânicos CANDIDATE→CANDIDATES preservados no registro de normalização, revisor Instant distinto 20/20 semanticamente conformes, uma cadeia de 2 PO e zero efeitos.
- Ensaio somente leitura CP2 real: 143/143, 15 recortes, 3 macrolotes de análise (versus 5 observados); sem escrita.
- Volume de referência para mensagens pequenas:

| Posições | Recortes analíticos | Macrolotes analíticos | Fases referenciais | Ondas teóricas de extração (16 vagas) |
|---:|---:|---:|---:|---:|
| 143 | 15 | 3 | 3 | 1 |
| 200 | 20 | 4 | 3 | 2 |
| 400 | 40 | 7 | 3 | 3 |
| 1000 | 100 | 17 | 3 | 7 |

Ondas não são previsão de prazo. O teto é a capacidade verificada no estado vivo, não uma franquia garantida. Mensagens extensas, relações causais e revisões podem exigir subdivisão. A execução real em volume de 200/400 não foi cronometrada ponta a ponta.

## Contrato de utilização

1. inputFromCP2 e buildSourcePlan: validar bytes, recortes, contexto e fontes.
2. materializePlanAuthorization: criar a estrutura exata do ato humano depois de comprovar a autorização; decisão privada registrada por hash. Nunca simular aprovação.
3. makeInstance e expand: nova instância, fonte, ato de adoção, plano exato, EXTEND_PLAN/CAS. Local reads paralelos apenas quando todas premissas estiverem presentes.
4. hydrateExtraction: atribuir mecanicamente T/hash/offsets; reparar apenas enum conhecido e offsets comprovados por citação literal única. Manter a resposta bruta e os reparos; recusar trecho ausente, ocorrência repetida indistinta, hash/T divergente ou efeito.
5. reviewBatches e planCausalComponents: grupos de até 25, revisores realmente distintos, vínculo causal sem invenção.
6. L05/L09/L10/L12: preparação, revisão independente, selo técnico e readback, pelo executor CP3 V3, serial por identidade/candidato. Só decisões materiais exigem autorização específica.
7. CP3-04: aceite final humano obrigatório e verificador do aceite antes de CP4. Efeitos/ficha/mundo não integram CP3.

A homologação é técnica em fixture isolada e semântica em piloto Instant sintético. O primeiro encerramento real V3 deve ser supervisionado e medido. A sessão 9 permanece V2.
