# Montagem física — ainda não validada

Preparação para 30/11/2026. **Nenhuma conexão abaixo foi ensaiada neste projeto.** O anúncio “relé 3 V” não identifica a placa, o circuito de entrada ou a tensão admissível. Identifique os componentes e preencha a ficha antes de energizar.

## Materiais adquiridos e ferramentas

ESP32 DevKit WROOM32; dois sensores capacitivos; módulo relé de um canal anunciado como 3 V; bomba submersível 3–6 V; fonte 5 V/3 A; P4 com borne; protoboard; jumpers; fios 0,50 mm²; diodos 1N4007; reservatório; mangueiras e conectores T. Hortas em caixas de madeira revestidas com lona, terra preparada, palha de arroz, rúcula e coentro.

Para validar: multímetro com escalas e pontas adequadas, recipiente graduado, cronômetro e supervisão responsável. Podem ser necessários regulador para o relé, adaptação de nível, proteção fusível, conectores apropriados e proteção dos terminais — **não são materiais presumidos disponíveis**. Se a fonte tiver terminais de rede expostos, a conexão e o enclausuramento da rede devem ser feitos por pessoa qualificada. Alunos trabalham somente no lado de baixa tensão após sua liberação.

## Ficha obrigatória de identificação

| Item         | Registrar antes de conectar                                                                     | Situação                   |
| ------------ | ----------------------------------------------------------------------------------------------- | -------------------------- |
| DevKit       | fabricante, regulador, pinagem impressa, entrada VIN/5V/USB e limites                           | A conferir                 |
| Sensores A/B | fabricante/modelo, VCC permitido, amplitude máxima de AO                                        | A conferir individualmente |
| Relé         | identificação completa, bobina/VCC, consumo, IN, GND, isolamento/jumpers, HIGH/LOW, contatos DC | Bloqueante                 |
| Bomba        | polaridade, corrente nominal e de partida, tensão de teste, regime de trabalho                  | Bloqueante                 |
| Fonte/P4     | polaridade real no borne, tensão sem/com carga, capacidade e proteção                           | Bloqueante                 |
| Diodo        | fabricante, faixa do cátodo, corrente e energia adequadas à carga                               | A conferir                 |

Não se pode inferir a sequência física dos pinos de um sensor ou relé pelo nome genérico. Identifique VCC/GND/AO/IN e COM/NO/NC pela serigrafia e documentação específica. Não conecte terminais desconhecidos por tentativa.

## Conexões lógicas previstas

| Sinal                  | Destino previsto                                   | Condição                                                         |
| ---------------------- | -------------------------------------------------- | ---------------------------------------------------------------- |
| AO sensor A            | GPIO34 / ADC1                                      | saída analógica compatível, sem ultrapassar tensão segura do ADC |
| AO sensor B            | GPIO35 / ADC1                                      | mesma verificação individual                                     |
| Controle do relé IN    | GPIO26                                             | interface aceita nível lógico 3,3 V e corrente compatível        |
| VCC sensores           | alimentação especificada pelo fabricante           | 3,3 V somente se suportado e orçamento de corrente confirmado    |
| GND sensores           | GND do ESP32                                       | referência comum para leitura                                    |
| VCC do relé            | fonte regulada na tensão exata exigida pelo módulo | não ligar em 5 V por causa do anúncio “3 V”                      |
| Retorno lógico do relé | conforme circuito real de entrada                  | GND comum só quando exigido; preservar isolamento se aplicável   |
| Alimentação da bomba   | ramo de potência da fonte, comutado por COM/NO     | corrente de partida e contatos DC previamente verificados        |

GPIO34/35 pertencem a ADC1 e são entradas no ESP32 clássico. Evita-se ADC2 com Wi-Fi. Pinos são configuráveis em `firmware/include/hardware.h`; a compilação rejeita ADC2, conflitos e saídas não permitidas. **A atenuação do ADC não protege contra sobretensão.** Nunca aplique 5 V ao GPIO. A tensão operacional e a faixa de medição devem ser conferidas no datasheet do ESP32 e dos sensores; limite absoluto não é uma tensão de operação recomendada. [Datasheet ESP32](https://www.espressif.com/sites/default/files/documentation/esp32_datasheet_en.pdf), [API ADC](https://docs.espressif.com/projects/arduino-esp32/en/latest/api/adc.html).

## Distribuição da alimentação

Monte os ramos de potência fora da protoboard, em bornes/conectores dimensionados. A bomba **não** é alimentada por GPIO, saída 3,3 V, jumper de sinal ou trilha da protoboard. Use fios de 0,50 mm² somente após verificar corrente, comprimento, conexões, queda de tensão e temperatura; a bitola isoladamente não garante capacidade de todo o caminho.

Esquema funcional do **lado de baixa tensão**, condicionado à identificação dos módulos:

```text
Fonte 5 V validada (+) ── proteção/conector dimensionado ── COM do relé
                                                         NO ── (+) bomba
Fonte 5 V validada (−) ──────────────────────────────────────── (−) bomba

Diodo de roda livre, fisicamente próximo dos terminais da bomba:
  cátodo (lado da faixa) ── (+) bomba
  ânodo (sem faixa) ─────── (−) bomba
  Em operação normal o diodo fica reversamente polarizado.

Ramo separado do controlador:
  alimentação da DevKit conforme documentação da placa
  sensores ── ADC1 (34/35), VCC correto e referência GND
  GPIO26 ── interface IN compatível do módulo relé
  relé VCC ── regulador/fonte COMPATÍVEL com seu modelo, a confirmar
```

O contato normalmente aberto (NO) deve deixar a bomba sem energia com o relé desenergizado. A serigrafia COM/NO/NC e o estado de repouso precisam ser confirmados com continuidade, sem a fonte conectada à carga. O circuito de potência do contato e o circuito da bobina/entrada são circuitos distintos. Não una alimentação de bobina com o contato por suposição.

Não alimente um relé 3 V diretamente com 5 V. Não use a saída 3,3 V do ESP32 para a bobina sem verificar corrente disponível no regulador da DevKit e corrente exigida pelo módulo. Um divisor resistivo não substitui fonte regulada para a bobina. Se necessário um componente que não foi comprado, interrompa a montagem desse ramo e providencie a peça adequada.

Alimente a DevKit por USB durante os testes iniciais. Antes de usar a fonte externa, confirme a entrada própria da placa e sua proteção. Não conecte USB e alimentação externa simultaneamente sem verificar se a placa impede retorno de corrente. Mantenha o ramo do motor separado do ramo lógico e avalie desacoplamento se o motor provocar reinicialização. Uma fonte anunciada como 3 A não garante, por si só, estabilidade no pico de partida.

## Diodo e proteção

Instale o diodo em paralelo com a bomba DC com polaridade invertida em relação à alimentação normal, conforme esquema. Ligá-lo ao contrário pode produzir curto quando o contato fechar. Não conecte um diodo diretamente em curto entre os bornes da fonte. O módulo pode ter proteção da **bobina do relé**; isso não substitui a proteção do motor.

O 1N4007 é um retificador de uso geral da família nominal de 1 A; corrente, pulso, temperatura e energia admissíveis dependem das condições do datasheet. Sua presença na lista não prova adequação à bomba adquirida. Compare as especificações com a carga real; use proteção diferente se necessário. [Datasheet primário Vishay](https://www.vishay.com/docs/88503/1n4001.pdf).

## Firmware e primeira partida

1. Compile antes de gravar: `pio run -d firmware`.
2. Preencha `secrets.h` localmente. Configure CA real, HTTPS e token individual. Sem CA válida o cliente não transmite, e não há modo inseguro.
3. Com relé/bomba desconectados, grave e confira os dois ADCs no aplicativo/diagnóstico. `HARDWARE_VERIFIED=0` é padrão; o firmware não comanda o pino do relé nesse estado.
4. Teste separadamente o módulo e determine o nível ativo. Garanta repouso desligado também no boot/reset e durante a gravação; adicione condicionamento externo apropriado se a entrada flutuar.
5. Calibre sensores com substrato real. Ajuste limites em ensaios controlados, sem valores universais para rúcula/coentro.
6. Somente após inspeção elétrica, configure nível ativo e a flag local HARDWARE_VERIFIED. Regrave com a bomba desconectada; teste repouso antes de conectar a carga.
7. Habilite o servidor somente quando o operador puder registrar os ensaios reais. A automação começa desativada e deve ser habilitada conscientemente.
8. Faça ensaios de vazão com água coletada fora das caixas; registre tensão, altura do reservatório, mangueiras, conexões e volumes.

## Instalação hidráulica e diagnóstico

Não bloqueie drenagem das caixas: o revestimento de lona exige avaliação para evitar acúmulo e encharcamento. Mantenha eletrônica elevada e protegida de respingos/condensação; faça alívio mecânico dos fios e percurso que evite conduzir água aos terminais. Use a bomba submersível conforme seu fabricante e não a opere a seco para testar.

Sensores devem ficar em profundidade e posições comparáveis, com contato adequado ao solo, sem enterrar a eletrônica acima do limite indicado no módulo. Não posicione A diretamente no jato e B numa região seca: isso vicia a comparação. Avalie manualmente a uniformidade dos pontos ligados pelos T e registre diferenças. Não alegue medir vazão, nível, luminosidade ou temperatura: esses sensores não existem.

Falha no sensor A, erro de fila ou limite de segurança interrompem a bomba; inspecione conexões, umidade real, reservatório, entrada da bomba e mangueiras antes de recuperar. Não há detecção direta de reservatório vazio nem confirmação mecânica do contato: o estado da bomba é o **comando elétrico relatado pelo ESP32**, não uma medição de vazão ou prova de rotação. Contato colado exige corte manual da alimentação da carga.

Registre montagem, medições e aprovações em [TESTES-HARDWARE.md](TESTES-HARDWARE.md). Todos os itens continuam pendentes até execução real.
