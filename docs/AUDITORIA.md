# Auditoria do AgroSense

Data: 26/11/2026. Escopo ampliado pelo pedido de auditoria e preparação para 30/11/2026. A pasta inicial estava vazia; esta revisão preserva a base implementada durante este chat.

## Evidências iniciais

- `npm run build`: passou (API e frontend). Aviso de tamanho do bundle motivou carregamento separado dos gráficos e fontes apenas latinas.
- `npm run typecheck`: passou, modo strict.
- `npm run lint`: passou após corrigir pureza dos hooks e separar funções de apresentação dos componentes.
- `npm test`: 29 testes passaram, incluindo MongoDB real temporário e Socket.IO autenticado.
- `npm audit --audit-level=moderate`: nenhuma vulnerabilidade conhecida na árvore travada.
- Navegador: tela de login renderizada. A primeira tentativa revelou API indisponível no lançamento com watch; execução direta posterior iniciou a API com MongoDB persistente. Fluxo completo e breakpoints ainda em verificação.
- Hardware: nenhum componente conectado, nenhuma validação física realizada.

## Classificação inicial

| Recurso                                    | Classificação                                             | Prioridade / ação                                                        |
| ------------------------------------------ | --------------------------------------------------------- | ------------------------------------------------------------------------ |
| Monorepositório React/Express/TypeScript   | Implementada e validada                                   | Preservar                                                                |
| MongoDB, modelos e índices de deduplicação | Implementada e validada                                   | Verificar também reinício persistente                                    |
| Login, sessões HttpOnly, RBAC, CSRF e CORS | Implementada e validada                                   | Ampliar testes de bloqueio e sessão                                      |
| Ingestão autenticada de leituras           | Implementada e validada                                   | Ampliar contrato para calibração e eventos sem vazão                     |
| Socket.IO autenticado                      | Implementada e validada                                   | Validar navegador e polling de contingência                              |
| Dashboard e monitoramento                  | Implementada, mas não validada integralmente no navegador | P0: executar fluxo completo e responsividade                             |
| Simulador                                  | Parcialmente implementada                                 | P0: integrar calibrações e eventos com contrato físico                   |
| Máquina de estados TypeScript              | Implementada e validada                                   | P0: portar e testar controle embarcado                                   |
| Firmware C++                               | Não implementada                                          | P0                                                                       |
| Comandos reais                             | Parcialmente implementada; bloqueados intencionalmente    | P0: provisionamento e trava explícita de validação elétrica              |
| Calibração individual / vazão              | Modelos e fórmulas apenas                                 | P1: concluir API, dispositivo e interface                                |
| Consumo manual / estimado                  | Implementada e validada por API                           | P0: diferenciar indisponível de zero e corrigir estimativas sem duplicar |
| Estatísticas científicas                   | Parcialmente implementada                                 | P1: média temporal, cobertura, médias diárias e intervenção humana       |
| Diário                                     | Não implementada (página identificada como prevista)      | P1                                                                       |
| Modo apresentação                          | Implementada, validação visual pendente                   | P0: checar leitura exclusiva e limites explícitos                        |
| CSV / PDF                                  | Não implementada                                          | P1 / P2                                                                  |
| Documentação e deploy                      | Não implementada                                          | P0/P1: instalação, montagem, ensaios e produção                          |
| Integração e segurança física              | Bloqueada por hardware                                    | Não marcar como validada antes dos ensaios                               |

## Falhas e riscos identificados

1. O middleware de consumo estimado recebia `reason` fora do schema estrito: corrigido antes dos testes, com teste de regressão de ingestão e deduplicação.
2. Dependências iniciais incompatíveis (TypeScript 7 / typescript-eslint): resolvido com TypeScript 6.0.3 suportado, sem `--force` ou supressão de peers.
3. Possibilidade de exibir dados do período anterior durante troca de filtro: corrigida com identificação da consulta e descarte de respostas de outro escopo.
4. Ausência de vazão/registro poderia aparecer como zero: correção requerida para não sugerir consumo nulo.
5. Média por amostra não representa média temporal sob amostragem irregular: cálculo temporal e cobertura precisam complementar os indicadores descritivos.
6. Faltam firmware, calibrações, diário, CSV e instruções de montagem: devem ser implementados, sem simular conclusão física.
7. Inicialização em watch sob OneDrive não produziu prontidão da API na primeira execução: investigar e adotar inicialização simples e verificável.
8. MongoDB local não deve receber limpeza de diretório na parada; arquivos devem sobreviver ao reinício. Banco efêmero fica restrito aos testes.
9. Fonte, módulo relé anunciado como 3 V e corrente de partida da bomba não foram identificados fisicamente. Qualquer saída de controle deve permanecer bloqueada até verificação real.

## Revisão de segurança

Nenhuma credencial entra nos arquivos de código. `.env` e `.local/` são ignorados. Senhas usam scrypt; tokens de sessão e dispositivo são armazenados por hash; sessão tem expiração verificada mesmo antes da limpeza TTL. Mutações de navegador exigem origem permitida, sessão e CSRF. Perfil visitante é verificado no servidor. Entradas aceitam schemas estritos; o ambiente do dispositivo vem do cadastro. Comandos têm UUID, validade e ACK não repetível. Cookie e HTTPS são obrigatórios em produção. React apresenta observações como texto, sem HTML interpretado. Índices únicos impedem duplicidade após reconexão.

Limites: auditoria automática não substitui pentest, inspeção elétrica ou validação agronômica. Dados sintéticos não sustentam conclusões científicas.

Os resultados finais deste ciclo e as pendências são mantidos em [STATUS.md](STATUS.md).

## Fechamento das correções

A classificação inicial acima é histórica. A reavaliação atual, 42 testes, testes C++ e compilação ESP32 estão em STATUS.md. Firmware, calibração, diário, correção de volumes, médias temporais, CSV e apresentação foram implementados sobre a base existente. A regra de consumo foi centralizada em `shared/src/science.ts` para interface e exportação concordarem quando faltam volumes.

Verificaram-se segredos ignorados pelo Git, ingestão, isolamento, replay/expiração, visitante, revisão concorrente, fórmulas em CSV e preservação atômica das versões do diário. O firmware mantém eventos em blob NVS atômico, reserva orçamento antes de energizar e aplica cooldown após reboot. Eventos sem UTC mantêm data ausente e alerta. Nenhum controle físico foi liberado nem conclusão agronômica extraída da simulação.

Limitações: montagem e validação física pendentes; produção preparada, não implantada; CSV validado por HTTP, confirmação adicional de arquivo baixado indisponível; PDF por impressão sem layout final validado; pequena correção de data validada por teste automatizado, rechecagem do controle visual pendente. Outras operações multidocumento ainda exigem tratamento operacional de falhas e backups. Não se declara o projeto inteiro concluído antes dos ensaios físicos.
