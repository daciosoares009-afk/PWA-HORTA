# Segurança e limites de confiança

## Proteções implementadas

- Senhas scrypt com salt aleatório; nenhuma senha padrão versionada. Tokens individuais aleatórios, armazenados como SHA-256 no banco.
- Cookie de sessão HttpOnly, SameSite=Strict, oito horas, Secure em produção. Não há JWT em localStorage. A expiração é verificada em cada requisição, independentemente do TTL MongoDB.
- Perfis administrador, operador e visitante verificados no servidor. Não há cadastro público, endpoints de exclusão científica ou controle via Socket.IO.
- Escritas web exigem origem exata e CSRF associado à sessão. Socket.IO verifica Origin ou, em polling de mesma origem sem Origin, Fetch Metadata e Referer coerentes; também exige cookie autenticado.
- Helmet, CORS restritivo, limite JSON 128 kB, 600 requisições/min/IP na API e 15 tentativas de login/15 min/IP. Conta é bloqueada por 15 min após cinco falhas. HTTP é recusado em produção.
- Zod estrito: objetos de operadores MongoDB não são usados em consultas. Apenas campos validados são gravados. React apresenta texto e não interpreta observações como HTML. CSV escapa conteúdo e neutraliza fórmulas, inclusive após espaços iniciais.
- UUIDs e índices únicos evitam duplicação na reconexão. Correção de volume atualiza o mesmo evento com revisão e auditoria. Diário usa controle otimista de revisão.
- Token do dispositivo determina seu ambiente. Simulação não pode escolher gravar no ambiente real. Comandos de injeção de falha e histórico sintético são recusados para hardware.
- Comandos com validade de 15 s, fila limitada, ACK autenticado e proteção contra repetição. Firmware usa CA, relógio sincronizado, rede em tarefa separada e lista de IDs já processados em NVS.
- Controle físico exige habilitação administrativa local registrada após ensaios e flag independente no firmware. Sensor A inválido mantém saída desligada. Orçamento de pulsos é reservado em NVS antes de ligar o relé e não é restaurado por reset.
- Eventos de irrigação pendentes persistem em NVS, em um único blob por atualização. Leituras pendentes ficam em fila RAM limitada; excesso produz lacuna, sem interpolação inventada.

## Operação

Use conta de visitante na feira. Um administrador conectado continua administrador ao sair da apresentação; a ocultação de botões não altera sua função. Preserve `.env`, `.local/`, `secrets.h`, backups e tokens de acesso fora do Git. Não compartilhe a pasta inteira sem sanitizar esses arquivos. Os modos de arquivo solicitados pelo Node não equivalem a uma revisão de ACLs do Windows: limite acesso ao perfil do computador.

Provisionamento e habilitação real são operações do responsável local. Não habilite o hardware antes de verificar relé, tensão, correntes, diodo e repouso. Tokens ficam gravados no dispositivo; proteção física do ESP32 é necessária. Revogue um dispositivo comprometido no banco e reprovisione conscientemente; a interface não oferece administração remota de chaves nesta versão.

Segredos de bootstrap são só para criação inicial. Após iniciar produção, remova a senha de bootstrap do provedor. Não imprima `.env`, cabeçalhos Authorization, documentos de usuário com hash ou URI MongoDB em diagnósticos. Logs de erro evitam mensagens do driver que podem incluir credenciais. Mantenha logs de auditoria com acesso restrito.

## Revisão contínua

Antes de cada alteração/release: revisar autenticação e perfis, entradas, origem/CSRF, comandos físicos, isolamento dos ambientes e integridade dos registros. Executar typecheck, lint, testes, build e `npm audit`. Fixar versões e avaliar incompatibilidades; não usar `--force`, `setInsecure` ou CORS global para contornar falhas. Registrar novos riscos em AUDITORIA/STATUS.

Auditoria de dependências é um retrato das vulnerabilidades conhecidas e não comprova ausência de falhas. Compilar e testar o controlador sem hardware não comprova comportamento elétrico. Contato de relé colado, entrada flutuante, reservatório vazio e vazão efetiva não são detectados por sensores disponíveis. Deve existir corte físico acessível ao responsável.

## Indisponibilidade e integridade

Sem internet, o ESP32 controla localmente com calibração/configuração persistentes e orçamento conservador. Sem relógio UTC confiável após boot offline, eventos preservam duração e chegam com data `null`; são sinalizados e excluídos de janelas científicas. Não substituir a data de medição pelo horário de recebimento. Leituras só são transmitidas com UTC confiável. Eventos sem data devem ser investigados e documentados pela equipe; esta versão não atribui uma data presumida.

Se houver corte de energia durante um pulso, o orçamento completo já estará reservado, mas o volume parcial pode não ter sido registrado. Não inferir volume zero: inspecionar e anotar no diário. Uma falha entre execução local e ACK pode deixar o comando expirado ou sem confirmação; somente a telemetria atual confirma o estado comandado. ACK accepted indica aceitação pelo controle local, não medição de rotação ou fluxo.

O diário armazena cada versão junto ao registro na mesma operação atômica, com ator, data e revisão, além da auditoria central. Registros anteriores à migração preservam a trilha central e recebem a versão anterior ao editar. São permitidas até 200 versões por observação. Outras atualizações e auditoria central não usam transação multidocumento no MongoDB standalone local. Uma falha entre gravações ainda pode exigir investigação e restauração a partir de backup/logs; não se oferece garantia de atomicidade distribuída. Em produção, réplica/Atlas com transações é uma melhoria antes de uso de maior criticidade.
