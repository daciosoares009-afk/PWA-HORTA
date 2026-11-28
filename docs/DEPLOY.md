# Implantação e contingência

Não foi feito deploy. A configuração precisa dos domínios e credenciais reais do responsável. Nenhum token de provedor foi criado ou inventado.

## MongoDB Atlas

Crie banco e usuário restrito à aplicação, TLS obrigatório e lista de acesso de rede restrita ao backend/provedor quando viável. Use backups e teste restauração. Não exponha MongoDB na rede escolar. Configure `MONGODB_URI` somente no backend e `DATABASE_MODE=external`.

## Railway

Use a raiz do monorepositório, Node 24, instalação `npm ci`, build `npm run build` e início `npm run start -w backend`. O arquivo `railway.json` define build/início/healthcheck. Configure NODE_ENV=production, FRONTEND_ORIGIN=https://dominio-do-frontend, DATABASE_MODE=external e URI privada do Atlas. Railway fornece PORT. Não omita dependências de build antes de compilar.

O MongoDB local é exclusivo de desenvolvimento. A aplicação recusa DATABASE_MODE=local em produção. Habilite HTTPS no domínio do backend; proxy reverso deve ser confiável e substituir cabeçalhos encaminhados. `trust proxy=1` pressupõe exatamente um proxy controlado. Ajuste-o se a topologia for diferente, verificando rate limiting e `req.secure`.

Use somente as variáveis de bootstrap necessárias para criar o primeiro administrador e remova-as em seguida. Configure o simulador como processo separado apenas se desejar demonstrar dados sintéticos em produção. Provisionamento real deve usar acesso administrativo seguro ao banco, sem publicar ferramentas de CLI na web.

## Vercel e sessões

Mantenha `/api` na **mesma origem vista pelo navegador**, por rewrite para Railway. Isso preserva cookie SameSite=Strict, CSRF e o caminho `/api/socket.io`. Não troque por SameSite=None para contornar configuração. Acesse o endpoint público HTTPS do Railway diretamente somente pelo dispositivo autenticado.

Copie `frontend/vercel.json.example` para `frontend/vercel.json` e substitua o domínio pelo Railway real. Configuração Vercel: raiz frontend; instalar no monorepositório com `npm ci --prefix ..`, build `npm run build`, saída dist. Confirme a resolução dos workspaces na configuração real do provedor. Alternativamente, selecione raiz do repositório, build `npm run build -w frontend` e saída `frontend/dist`.

Proxies Vercel podem não transportar upgrade WebSocket. Socket.IO começa em polling e faz upgrade quando possível; o polling REST de cinco segundos também permanece ativo. Valide login, persistência do cookie, escrita com CSRF, Socket.IO/polling e expiração no domínio final antes da feira. Não declare esse caminho de hospedagem validado sem executar esses testes no provedor.

## ESP32

Firmware sempre usa HTTPS com CA confiável; certificados e cadeia dependem do domínio real. Configure `secrets.h` no computador do responsável. Compile com versões fixadas, registre versão e hash do firmware e só faça upload após os ensaios de montagem. A API não utiliza secrets do frontend.

## Recuperação e demonstração sem internet da escola

Prepare antecipadamente no notebook Node, dependências, fonte Inter local, binário MongoDB local e build. Desligue a internet e teste iniciar a aplicação **depois de os downloads estarem em cache**. Escolha modo de banco local e o ambiente Simulação. A autenticação, persistência, gráficos, diário e apresentação usam localhost; os dados sintéticos continuam rotulados. Não mova dados simulados para o ambiente real.

Após `npm run build`, use `npm run preview:local` para servir os artefatos compilados e a API local em http://localhost:5173. Esse modo usa as configurações de desenvolvimento do `.env` para manter MongoDB local e cookie apenas no loopback. Não o exponha como implantação de produção.

Se houver coleta física prévia, use o mesmo banco local que a contém ou restaure um backup compatível de forma controlada. Não invente leituras para preencher falta de internet. O ESP32 continua sua automação local, mas enviar a um backend LAN exige Wi-Fi disponível e uma configuração HTTPS com CA confiável; isso não está provisionado automaticamente. Nunca desligue a verificação TLS para realizar a demonstração.

Antes da feira, ensaie queda e retorno da API, restart com os mesmos arquivos MongoDB, exportação CSV e acesso de visitante. Se hardware ou rede não forem aprovados, apresente a simulação e as limitações. Uma aplicação aberta no navegador com dados antigos deve continuar marcando a data da última leitura e a falta de atualização.
