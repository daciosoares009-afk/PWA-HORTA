# Estado do AgroSense

Correção em 27/11/2026: desenvolvimento aceita explicitamente localhost e 127.0.0.1 na mesma porta, incluindo CORS, validação de origem e Socket.IO. Produção mantém apenas a origem configurada. CSRF e autenticação permanecem obrigatórios. Reinicie a API após atualizar o código.

Atualizado em 26/11/2026. Software v0.2.0. Componentes previstos para 30/11/2026. **Nenhum ensaio físico realizado; controle real continua bloqueado.**

## Entregas deste ciclo

| Prioridade | Entrega                                | Classificação / evidência                                                                                                                                  |
| ---------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0         | Inicialização, frontend, API e MongoDB | Implementados e validados em dev e preview compilado; persistência confirmada após reinício                                                                |
| P0         | Dashboard e monitoramento              | Implementados; browser em 1440×1000 e 390×844, gráficos e dados desatualizados                                                                             |
| P0         | Socket.IO e contingência REST          | Validados por integração e navegador compilado, com autenticação e origem restrita                                                                         |
| P0         | Simulador                              | Validado por testes/API/browser: secagem, pulsos, infiltração, falha, reconexão e ACK                                                                      |
| P0         | Firmware C++                           | Compilado para ESP32; seis grupos de testes nativos; execução elétrica ainda bloqueada por hardware                                                        |
| P0         | Consumo                                | Manual, estimado e medido; ausência não equivale a zero; correção no mesmo evento sem duplicar                                                             |
| P0         | Apresentação                           | Visualmente validada, somente leitura, duas hortas, conexão, gráficos e limitações                                                                         |
| P0         | Segurança                              | Autenticação, RBAC, CSRF, CORS, limites, deduplicação, replay e auditoria testados                                                                         |
| P1         | Calibrações                            | Sensor e ensaio/média de vazão confirmados no simulador, inclusive pela interface; referências físicas pendentes                                           |
| P1         | Comparação                             | Fórmula, sinais negativos, ausências, cobertura, média/desvio por tempo e exclusão de calibração testados; lógica compartilhada com CSV                    |
| P1         | Diário                                 | Cadastro no browser; espécies, revisão otimista e versões atômicas junto ao registro testadas                                                              |
| P1         | CSV                                    | Leituras, irrigações, água, comparação e diário validados por HTTP; confirmação adicional do arquivo baixado ficou indisponível na ferramenta de navegador |
| P1         | Condições iniciais                     | Formulário e API usados no browser; data escolhida separada dos demais campos e conversão UTC coberta por testes                                           |
| P0/P1      | Montagem e ensaios                     | MONTAGEM.md e TESTES-HARDWARE.md criados; todos os 20 ensaios físicos continuam pendentes                                                                  |
| P2         | Relatório/PDF                          | Página com metodologia, gráficos e limitações; PDF por impressão do navegador; sem gerador no servidor nem validação do arquivo/layout final               |
| Externo    | Produção e CI remoto                   | Railway/Vercel/Atlas preparados em arquivos e documentação; não implantados; workflow remoto não executado                                                 |

## Verificações finais

- `npm test`: **42 testes passaram em quatro arquivos**, em execução completa com MongoDB local.
- `npm run typecheck`, `npm run lint`, `npm run build` e `npm run format:check`: passaram. Gráficos em chunk separado; aviso anterior de tamanho de bundle resolvido.
- `npm run audit:deps`: zero vulnerabilidades conhecidas na árvore npm travada; não certifica o sistema inteiro ou o SDK embarcado.
- `npm run firmware:test`: seis grupos C++ passaram: estados, sensor, limites/tentativas, histerese, rollover de millis, trava e calibração.
- `pio run -d firmware`: sucesso, aproximadamente 16% da RAM estática e 72% da partição da aplicação. Filas/tarefas alocadas em runtime exigem observação em placa.
- `npm run smoke -- --baseline` / `--verify`: frontend, API, login, CSV e persistência passaram. Última conferência: 23.395 leituras **simuladas**, sete registros de água (incluindo ensaio), uma anotação sintética e **zero leituras reais**.
- Browser: login, início/retomada, água, diário, apresentação, menu móvel, tema, Socket.IO, calibração de sensor, ensaio de vazão e metodologia observados. A última confirmação de download travou na ferramenta e não é contada como arquivo validado. O viewport temporário foi restaurado.
- Processos de demonstração encerrados; banco e dados preservados em `.local/`. Nenhum componente físico acionado.

## Falhas e correções

Corrigidos: incompatibilidade TypeScript/ESLint; campo fora de schema no consumo; dados do período anterior durante filtro; média por amostra confundível com média temporal; ausência de volume mostrada como zero; origem de polling sem Origin; cores herdadas no tema escuro; datas MongoDB na revisão; eventos NVS em duas escritas; intervalo de segurança após reboot. A data da coleta passou a ter estado próprio para preservar a escolha do operador.

Uma rodada restrita falhou com EACCES no socket MongoDB; outra teve encerramento inesperado de worker no Windows. Não foram aceitas como aprovadas. Execuções completas posteriores passaram; o crash isolado não foi reproduzido. Não se desativaram testes, TLS, autenticação ou validações para obter aprovação.

## Pendências e próximas ações

1. **P0/hardware:** identificar relé, tensões, polaridade, correntes e interfaces. Executar os 20 ensaios. Manter relé/bomba desconectados e ambas as travas até aprovação.
2. **P0/integração:** provisionar token/CA reais, gravar e testar boot, reset, pulso, sensor inválido, perda de rede, orçamento persistente, watchdog e corte físico.
3. **P1/experimento:** calibrar sensores no substrato real, definir faixas experimentalmente, repetir vazão na hidráulica final e registrar condições efetivamente observadas.
4. **P1/operação:** criar visitante para a feira, testar backup/restauração e ensaiar notebook sem internet após preparar downloads. O preview local foi testado; a conexão de rede do computador não foi desligada pelo agente.
5. **P1/produção:** preencher serviços/domínios/variáveis e validar cookies, CSRF, polling, HTTPS e backups no provedor final.
6. **P2:** conferir impressão/PDF e repetir confirmação visual do download CSV quando a ferramenta estiver disponível. A última correção isolada da data foi testada por lógica automatizada; sua revalidação no controle de navegador ficou pendente.

Eventos sem UTC são preservados e sinalizados, sem horário presumido nem comparação temporal. Corte de energia durante pulso pode deixar volume parcial sem registro: orçamento reservado não é medição. O diário preserva versões no próprio documento; outras operações multidocumento não garantem atomicidade distribuída. Consulte SEGURANCA.md e ARQUITETURA-API.md. Resultados são preliminares; simulação não comprova hipótese agronômica.

## Executar

```powershell
npm ci
npm run setup
npm run dev
```

Abra http://localhost:5173; acesso em `.local/acesso-local.txt`. Setup preserva configurações existentes. Alternativa compilada: `npm run build` e `npm run preview:local`. Não execute dev e preview simultaneamente nas mesmas portas.
