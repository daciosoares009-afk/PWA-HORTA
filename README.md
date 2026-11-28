# AgroSense

Monitoramento e comparação experimental de duas hortas: irrigação automatizada na A e manual na B. Rúcula e coentro em caixas de madeira com lona, terra preparada e palha de arroz. Resultados são preliminares; a aplicação não pressupõe superioridade da automação.

## Executar localmente

Requer Node.js 24.15+ da linha 24 e npm 11. Na raiz:

```powershell
npm ci
npm run setup
npm run dev
```

Abra **http://localhost:5173**. Consulte as credenciais geradas em `.local/acesso-local.txt`. Não as publique. O primeiro `npm ci` baixa o MongoDB de desenvolvimento. `setup` gera segredos aleatórios e preserva um `.env` existente. O MongoDB local usa WiredTiger e mantém dados em `.local/mongodb`; o servidor de teste usa outro banco temporário.

O simulador aguarda a ação **Iniciar simulação**. Na primeira série, essa ação gera seis horas de leituras sintéticas e continua ao vivo. Séries existentes não recebem novo histórico. O seletor **Dados reais** mostra somente coleta física. O frontend não contém uma cópia local fictícia das medições.

## Recursos

- Dashboard, monitoramento, filtros de período, comparação descritiva, alertas e dados desatualizados.
- Sessões autenticadas, administrador/operador/visitante, auditoria, CSRF, CORS e autenticação individual do dispositivo.
- Simulador autenticado, falhas e reconexão; comandos com validade e confirmação.
- Calibração individual e ensaios de vazão; volumes estimados, manuais e medidos.
- Diário por espécie, edição com revisão; CSV e relatório para impressão/salvamento como PDF pelo navegador.
- Apresentação somente leitura; modos claro/escuro e interface responsiva.
- Firmware Arduino/ESP32 com controle local e comunicação HTTPS. **Não validado em hardware.**

## Verificações

```powershell
npm run typecheck
npm run lint
npm test
npm run build
npm run audit:deps
npm run format:check
npm run firmware:test
```

Para compilar o firmware, instale PlatformIO e execute `pio run -d firmware`. O projeto usa plataforma ESP32 8.0.0 e ArduinoJson 7.4.3, com versões fixadas. Nenhum comando de upload faz parte do build.

Os testes C++ nativos exigem `g++`. No Windows, use `pio pkg install --global --tool platformio/toolchain-gccmingw32@1.50100.0`, ou defina `AGROSENSE_CXX` com o caminho de um compilador compatível. A suíte verifica estados, sensor inválido, limites, histerese, rollover de millis e trava física. Ela não testa tensão, relé ou hidráulica.

## Estrutura

```text
frontend/    React, Vite, Tailwind, Recharts, Inter, Lucide
backend/     Express, Mongoose, Socket.IO, sessões e API
shared/      contratos Zod, estatística e controle de referência
simulator/   dispositivo sintético com autonomia local
firmware/    C++ Arduino / PlatformIO, relé bloqueado por padrão
tests/       testes de domínio, integração, segurança e regressão
docs/        auditoria, instalação, montagem e ensaios
scripts/     configuração local sem credenciais versionadas
```

Documentação: [instalação](docs/INSTALACAO.md), [arquitetura e API](docs/ARQUITETURA-API.md), [segurança](docs/SEGURANCA.md), [montagem](docs/MONTAGEM.md), [ensaios físicos](docs/TESTES-HARDWARE.md), [implantação](docs/DEPLOY.md), [auditoria](docs/AUDITORIA.md) e [status](docs/STATUS.md).

## Limites

Não existem sensores de fluxo, nível, temperatura, luz ou pH. O índice de umidade é relativo; faixas precisam ser determinadas com o substrato e as plantas reais. Vazão sem calibração não produz estimativa. Ensaios de calibração não são consumo experimental. Uma horta por método e coleta curta não sustentam significância ou generalização. Não foi realizado deploy nem qualquer teste físico.
