# Instalação e uso

## Ambiente local

1. Instale Node.js 24.15+ da linha 24. Execute `npm ci` na raiz. O lockfile preserva a árvore auditada.
2. Execute `npm run setup`. Ele cria `.env` com segredos aleatórios, modo de banco `local` e arquivo de acesso ignorado pelo Git. Nenhuma senha padrão está no código.
3. Execute `npm run dev`. Web: `http://localhost:5173`; API: `http://localhost:3001/api/health`; MongoDB: porta 27027, somente loopback.
4. Entre com o acesso de `.local/acesso-local.txt`. Escolha o ambiente antes de registrar dados.
5. Inicie a simulação explicitamente. O processo do simulador deve permanecer aberto junto à API.

`backend dev` usa execução direta, sem watch: reinicie o processo após mudanças no backend. Vite atualiza o frontend automaticamente. Ao encerrar, use Ctrl+C e aguarde a parada do MongoDB. Não apague `.local/mongodb`; esse diretório contém a coleta local. Faça backup com a aplicação parada ou use `mongodump` compatível com a versão instalada.

Não abra uma segunda instância de MongoDB na mesma pasta/porta. Se uma execução anterior continuar viva, encerre seu terminal antes de reiniciar. A aplicação não mata processos de outros projetos nem remove arquivos de lock à força.

## Variáveis

| Variável                         | Uso                                                                               |
| -------------------------------- | --------------------------------------------------------------------------------- |
| NODE_ENV                         | development, test ou production                                                   |
| PORT                             | porta da API; Railway define em produção                                          |
| FRONTEND_ORIGIN                  | origem exata permitida, sem barra final; local usa localhost:5173                 |
| DATABASE_MODE                    | local: mongod persistente gerenciado; external: URI existente                     |
| MONGODB_URI                      | conexão privada; nunca enviar ao frontend                                         |
| BOOTSTRAP_ADMIN_EMAIL / PASSWORD | criação inicial, senha com pelo menos 16 caracteres; não altera usuário existente |
| SIMULATOR_DEVICE_KEY             | chave aleatória com 32+ caracteres; só servidor e processo simulador              |
| SIMULATOR_DEVICE_ID              | identificador estável do simulador                                                |
| API_URL                          | endereço do backend para o simulador; HTTPS fora do loopback                      |

Copie `.env.example` para configurações próprias. Não use a senha de exemplo: não há uma senha nesse arquivo. Em produção remova as variáveis de bootstrap após criar o administrador.

## Usuários

Com o banco/API em execução:

```powershell
npm run user:create -- visitante@escola.exemplo visitor Equipe Visitante
npm run user:create -- operador@escola.exemplo operator Equipe de Campo
```

O comando gera uma senha e informa o caminho do arquivo local de acesso. Não existe cadastro público. Administrador e operador registram dados e solicitam comandos; visitante só lê. Apenas administrador consulta a auditoria geral. O modo apresentação não apresenta controles, independentemente do perfil conectado. Para exposição pública utilize **conta de visitante**, impedindo que sair da apresentação dê acesso de escrita.

## Hardware

```powershell
npm run device:provision -- create esp32-hortas
```

O token fica em `.local/dispositivo-esp32-hortas.txt`. Copie `firmware/include/secrets.example.h` para `secrets.h` e preencha Wi-Fi, API HTTPS, token, identificador e CA confiável. Não use `setInsecure` nem desative validação de certificado.

Mantenha relé e bomba desconectados enquanto `HARDWARE_VERIFIED=0`. Após executar e registrar [todos os ensaios aplicáveis](TESTES-HARDWARE.md), identifique o nível ativo e ajuste `hardware.h`/flags locais. **Só então** declare a validação no servidor:

```powershell
npm run device:provision -- enable esp32-hortas --confirm-hardware-tested
```

Esse comando registra uma declaração do operador, não comprova sozinho um teste. A trava de compilação do firmware é independente. Nunca execute a habilitação apenas para fazer um botão funcionar.

## Calibrações

Em Irrigação, capture ADC seco e úmido individualmente no substrato real. Registre as condições; aguarde ACK. Inspecione as leituras conhecidas e recupere a falha apenas depois de corrigir a causa. Não altere a calibração com a bomba ligada.

Para vazão, use ensaios temporizados que respeitam o pulso e as proteções locais, coletando em recipiente graduado. Os eventos confirmados fornecem a duração real. Informe volumes, repita e envie a média. O backend verifica que os eventos são do dispositivo/ambiente corretos e que a média corresponde aos ensaios. A confirmação armazena as condições, a média e os volumes medidos sem adicionar um segundo evento. Recalibre ao mudar altura, mangueira, fonte ou distribuição.

O limite acumulado do firmware é conservador e persistente. Após inspeção do reservatório, bomba e tubos, o operador pode enviar `RESET_BUDGET` pelo monitor serial e registrar a intervenção no diário. A recuperação remota não zera esse limite.
