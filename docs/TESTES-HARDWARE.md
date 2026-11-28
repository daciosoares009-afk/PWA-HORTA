# Ensaios físicos — 30/11/2026

Situação inicial: **todos pendentes**. Preencher data/hora, responsável, modelo, instrumentos, valores observados, foto quando apropriada e resultado. Não marcar aprovação por compilação ou simulação. Água e rede elétrica devem permanecer separadas; lado de rede somente por pessoa qualificada.

| Etapa                    | Procedimento                                                                              | Critério de aprovação                                                                                                               | Resultado real |
| ------------------------ | ----------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| 1. Conferência           | Identificar placa, sensores, relé, bomba, fonte e polaridades por serigrafia/documentação | Todos identificados; sem componente danificado; relé com ficha de tensão/corrente/entrada                                           | Pendente       |
| 2. Fonte                 | Medir saída DC com multímetro apropriado, sem carga e depois com carga segura             | Dentro da tolerância do fabricante e dos equipamentos alimentados; sem aquecimento ou terminais expostos                            | Pendente       |
| 3. Polaridade            | Confirmar P4 e bornes com voltímetro; etiquetar +/−                                       | Polaridade coincide com cada entrada; continuidade sem curto, fonte desligada                                                       | Pendente       |
| 4. ESP32 individual      | Alimentar por USB, sem relé/bomba; gravar firmware bloqueado                              | Boot repetível, sem reset anormal; nenhuma saída de carga conectada                                                                 | Pendente       |
| 5. Wi-Fi/TLS             | Provisionar token, origem e CA; verificar leituras por HTTPS                              | Identificador correto; certificado válido aceito; token errado e CA incorreta recusados; segredos ausentes de logs                  | Pendente       |
| 6. Sensores individuais  | Testar A e B separadamente com tensão correta e medir AO antes do GPIO                    | AO dentro da faixa segura em todas as condições; leituras variam e não ficam nos trilhos                                            | Pendente       |
| 7. Calibração            | Registrar seco/úmido do substrato real para cada sensor; repetir em condições conhecidas  | Referências estáveis e separadas; ACK e data registrados; ordem seco/úmido coerente; nenhuma afirmação volumétrica                  | Pendente       |
| 8. Especificação do relé | Conferir bobina/VCC, corrente, IN 3,3 V, HIGH/LOW e contato DC                            | Alimentação e interface documentadas compatíveis; regulador/adaptador providenciado se necessário                                   | Pendente       |
| 9. Relé sem bomba        | Testar COM/NO com continuidade e entrada lógica correta                                   | Repouso aberto em boot, reset, upload e perda de energia; pulso comuta e retorna sem acionamento inesperado                         | Pendente       |
| 10. Bomba controlada     | Com supervisão e recipiente, medir corrente nominal/partida, tensão e polaridade          | Fonte, cabos, bornes e contatos suportam carga/pico com margem; sem queda indevida ou aquecimento                                   | Pendente       |
| 11. Diodo                | Validar dimensionamento; montar faixa no positivo da bomba e ânodo no negativo            | Polaridade conferida desligado; corrente/energia compatíveis; sem curto; teste final sempre protegido                               | Pendente       |
| 12. Hidráulica           | Montar reservatório, mangueiras e T; prever drenagem das caixas                           | Componentes fixos, bomba adequadamente submersa, saída segura e eletrônica protegida                                                | Pendente       |
| 13. Vazamentos           | Testar sobre recipiente antes de irrigar as caixas                                        | Nenhum vazamento em conexões ou água perto de terminais                                                                             | Pendente       |
| 14. Uniformidade         | Coletar água dos pontos por mesmo tempo e comparar volumes                                | Distribuição atende critério definido e registrado pela equipe; diferenças corrigidas/documentadas antes da coleta                  | Pendente       |
| 15. Vazão                | Realizar ao menos três pulsos seguros com circuito final e recipiente graduado            | Duração confirmada do ESP32, volume real, média e dispersão registrados; ensaios fora do consumo experimental                       | Pendente       |
| 16. Aplicativo           | Confirmar ambas as hortas, UTC/fuso, estado, volumes e reconexão                          | Dashboard coincide com registros; reenvio não duplica; ambiente real sem dados do simulador; comando espera ACK                     | Pendente       |
| 17. Automação            | Ajustar mínimo/meta experimentalmente e observar pulso, infiltração e cooldown            | Bomba inicia apenas com sensor válido e necessidade; desliga no limite; não repete antes dos intervalos                             | Pendente       |
| 18. Sem internet         | Durante um pulso, cortar a rede, mantendo alimentação; observar fisicamente               | Pulso desliga no limite local; autonomia continua dentro das proteções; interface acusa desatualização; fila reenviada sem duplicar | Pendente       |
| 19. Sensor inválido      | Em ensaio supervisionado, simular entrada inválida por procedimento elétrico seguro       | Bomba desliga; ERROR; nenhuma retomada automática indevida; recuperação só após correção; nenhuma sobretensão                       | Pendente       |
| 20. Coleta científica    | Registrar condições iniciais, responsáveis, protocolos e início                           | Horta B exclusivamente manual; ambas comparáveis; horários corretos; calibrações e segurança aprovadas; backups definidos           | Pendente       |

Etapa 10 só é feita com proteção apropriada para o teste controlado. A etapa 11 registra a instalação final conferida; não autoriza teste de motor desprotegido na etapa anterior.

## Ensaios complementares obrigatórios antes de exposição

- Limite acumulado e de tentativas: verificar parada efetiva e recusa de novas partidas, inclusive manuais; reinício do ESP32 não pode restaurar orçamento reservado.
- STOP: desconectado não funciona remotamente; o pulso ainda precisa parar localmente. Disponibilizar corte físico acessível ao responsável.
- Controle travado: firmware não verificado e cadastro não liberado recusam acionamento. Só retirar cada trava após ensaio documentado.
- Reset/queda de energia: relé volta ao repouso desligado e não apresenta pulso na inicialização. Confirmar hardware externo de polarização quando necessário.
- Reservatório: inspeção manual antes de uso, sem testar a bomba a seco. O sistema não mede nível.
- Conta visitante: consegue ver apresentação e gráficos, não cria água/diário, não calibra, não aciona bomba nem consulta auditoria administrativa.
- Televisor/celular: confirmar leitura de alertas, unidades e rótulo de simulação a distância e em tela estreita.
- Montagem final: retirar jumpers provisórios do caminho de potência; verificar bornes, isolamento, fixação e proteção contra água.

## Registro de execução

```text
Etapa:
Data/hora (America/Fortaleza):
Responsável e supervisor:
Modelos / números de série:
Instrumentos e resolução:
Tensões/correntes/tempos/volumes observados:
Critério adotado e justificativa:
Resultado: aprovado / reprovado / inconclusivo
Falha / correção / repetição necessária:
Evidência (arquivo/foto/registro):
```

Falha interrompe as etapas dependentes. Não passar à coleta apenas para cumprir a data. Se algum item essencial não for aprovado, apresentar simulação explicitamente identificada e explicar o que ainda não pôde ser validado.
