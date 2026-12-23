# LC-FTV · Placar de futevôlei

PWA para marcar e acompanhar o placar de futevôlei pelo celular, na areia e **sem internet**.
Todo o texto da interface é em português do Brasil.

- React + TypeScript (strict) + Vite
- `vite-plugin-pwa` para instalar e usar offline
- Dados no aparelho (IndexedDB); sem login e sem servidor, a menos que você ligue o **grupo online** (opcional, com Supabase)
- Regras do jogo em funções puras, com testes (Vitest)

## O que o app faz

| Tela | Resumo |
|------|--------|
| **Nova partida** | 4 nomes (máx. 15 caracteres, com sugestão dos já usados), cor de cada dupla, quem saca primeiro e configurações lembradas para a próxima partida |
| **Placar** | Duas metades na cor de cada dupla, toque soma 1 ponto, bolinha amarela no sacador, Desfazer sem limite, Inverter lados, menu |
| **Alerta de virada** | Tela cheia "VIRAR DE LADO!" a cada X pontos somados, com som, voz e vibração. Bloqueia novos pontos até você tocar em "Já viramos" |
| **Fim de jogo** | Vencedor, placar, duração, Desfazer último ponto, Revanche, Nova partida e Compartilhar vitória |
| **Histórico** | Últimas 50 partidas, com exclusão confirmada |
| **Classificação** | Duplas e Jogadores, filtros Hoje / Este mês / Geral, compartilhar a tabela |
| **Grupo online** | Opcional: compartilha jogadores, partidas e classificação por código |

### Regras

- Vence quem atinge os **pontos para vencer** (padrão 18) com **2 pontos de diferença** (padrão ligado) ou o **limite máximo**, se houver.
- Quem faz o ponto passa a sacar (ou continua sacando). Antes do primeiro ponto, saca a dupla escolhida.
- **Troca de lado:** conta a soma dos pontos das duas duplas (6, 12, 18, 24…). Não há alerta no ponto que encerra o jogo. "Já viramos" inverte as duplas na tela. Desfazer o ponto da virada desfaz também a inversão.
- **Voz:** fala primeiro os pontos de quem saca, inclusive no empate. Exemplo: "Ana e Bia, 5 a 3".
- **Classificação:** vitória = 3 pontos, derrota = 0. Desempate por saldo de pontos, depois pontos feitos. Ana/Bia e Bia/Ana são a mesma dupla. Só entram partidas terminadas; as encerradas antes do fim ficam de fora.
- **Fonte da verdade:** a lista de pontos (ex.: `['A', 'A', 'B']`). Placar, saque, virada e vencedor são calculados dela, e desfazer é remover o último item.

### Uso na quadra

- A partida é salva **a cada ponto**. Se o app fechar ou a página recarregar (mesmo sem internet), ele abre direto na partida, com pontos, saque, lados e alerta de virada preservados.
- A tela fica acesa (Wake Lock) durante o placar e o app pede de novo ao voltar para ele.
- Puxar para atualizar está desativado, e durante a partida o navegador pede confirmação antes de sair.
- Voz, vibração e tela acesa são opcionais: se o aparelho não tiver, o app continua funcionando.
- Nenhuma fonte, imagem ou script é carregado da internet.

## Como rodar

Requisitos: **Node.js 20.19 ou superior** (testado com o 24) e npm.

```powershell
npm install
npm run dev
```

Abra o endereço mostrado (normalmente `http://localhost:5173`). Para ver no celular durante o desenvolvimento, use o endereço de rede que o Vite mostra (`npm run dev -- --host`), com o celular na mesma rede Wi-Fi. Observação: o modo offline (service worker) só existe na versão de produção, não no `npm run dev`.

Outros comandos:

```powershell
npm test            # roda os testes (Vitest)
npm run typecheck   # confere os tipos (TypeScript strict)
npm run build       # confere os tipos e gera a pasta dist/
npm run preview     # serve o dist/ em http://localhost:4173 para testar o PWA
```

Para testar o offline de verdade: `npm run build`, `npm run preview`, abra o app, comece uma partida, pare o servidor e recarregue a página. A partida deve voltar do cache.

## Como publicar

O build gera arquivos estáticos em `dist/`. Qualquer hospedagem estática serve, mas **precisa ser HTTPS** (exigência do service worker e do Wake Lock). `localhost` também vale para testes.

### GitHub Pages

O app fica numa subpasta (`https://usuario.github.io/nome-do-repo/`), então informe o caminho base no build:

```powershell
$env:VITE_BASE = "/nome-do-repo/"
npm run build
```

Depois publique o conteúdo de `dist/` (por exemplo, com uma GitHub Action de Pages ou a branch `gh-pages`). Um exemplo de workflow, em `.github/workflows/pages.yml`:

```yaml
name: Publicar
on:
  push:
    branches: [main]
permissions:
  contents: read
  pages: write
  id-token: write
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test
      - run: npm run build
        env:
          VITE_BASE: /${{ github.event.repository.name }}/
          # só se usar o grupo online (veja a seção abaixo):
          # VITE_SUPABASE_URL: ${{ vars.VITE_SUPABASE_URL }}
          # VITE_SUPABASE_ANON_KEY: ${{ vars.VITE_SUPABASE_ANON_KEY }}
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
    steps:
      - uses: actions/deploy-pages@v4
```

Nas configurações do repositório, em **Pages › Source**, escolha **GitHub Actions**.

### Netlify, Vercel ou Cloudflare Pages

Na raiz do domínio não precisa de `VITE_BASE`. Configure o comando de build `npm run build` e a pasta de saída `dist`. Se usar o grupo online, cadastre `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY` nas variáveis de ambiente do build.

### Atualizações do app

Quando você publica uma versão nova, o aparelho a baixa em segundo plano e mostra "Nova versão disponível · Atualizar agora". Isso **só aparece fora de uma partida e com internet**, e nada recarrega sozinho.

## Como instalar

Abra o endereço publicado (HTTPS) uma vez **com internet**, para o app ficar guardado no aparelho. Depois ele abre e funciona sem conexão.

### Android (Chrome)

1. Abra o endereço do app no Chrome.
2. Toque no menu **⋮** e escolha **Instalar app** (ou **Adicionar à tela inicial**).
3. Confirme. O ícone LC-FTV aparece na tela inicial e abre em tela cheia.

### iPhone / iPad (Safari)

1. Abra o endereço do app no **Safari** (outros navegadores no iOS não instalam PWAs da mesma forma).
2. Toque em **Compartilhar** (quadrado com seta) e escolha **Adicionar à Tela de Início**.
3. Confirme o nome "LC-FTV" e toque em **Adicionar**. Abra o app pelo ícone novo.

**No iPhone, instalar é importante:** dados de sites abertos só no Safari podem ser apagados pelo sistema depois de um tempo sem uso, e um app instalado na Tela de Início não sofre essa limpeza do mesmo jeito.

### Diferenças entre os aparelhos

| Recurso | Android (Chrome) | iPhone (Safari) |
|---------|------------------|-----------------|
| Funciona sem internet | Sim | Sim |
| Tela acesa (Wake Lock) | Sim | Só no iOS 16.4 ou mais novo |
| Vibração | Sim | **Não** (o iOS não oferece). O destaque visual continua |
| Voz em pt-BR | Sim | Sim, depende das vozes instaladas |
| Compartilhar imagem | Sim | Sim; sem suporte, baixa o PNG |

A voz só fala depois de um toque seu na tela (regra dos navegadores). Como a primeira fala vem de um toque no placar, isso não atrapalha o uso normal.

> Estes passos de instalação descrevem o comportamento esperado de cada sistema. O app foi verificado em um navegador de desktop (modo celular e versão de produção, inclusive recarregando offline), mas **não foi testado em um Android ou iPhone reais**. Teste no seu aparelho antes de um jogo importante.

## Grupo online (opcional)

Sem configuração, o app é 100% local e a tela "Grupo online" só explica isso. Para ligar, você precisa de um projeto gratuito no [Supabase](https://supabase.com).

1. Crie um projeto no Supabase.
2. Em **Authentication › Providers**, deixe o provedor **Email** ligado (e-mail e senha). Não precisa de login anônimo.
3. Em **SQL Editor**, rode, nesta ordem, [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) e [`0002_sync_incremental.sql`](supabase/migrations/0002_sync_incremental.sql) (a segunda liga a sincronização incremental e o aviso em tempo real).
4. Em **Project Settings › API**, copie a **URL** e a chave **anon / publishable**.
5. Copie `.env.example` para `.env.local` e preencha:

   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=sua-chave-anon
   ```

6. Reinicie o `npm run dev` (ou refaça o `npm run build`).

> **Nunca coloque a chave `service_role` no app.** Use só a chave pública (`anon`). A segurança vem das regras de acesso (RLS) do SQL: só membros do grupo leem e gravam, e só quem registrou uma partida pode excluí-la. Essas variáveis são embutidas no app na hora do build, por isso a chave precisa ser a pública.

### Login (e-mail e senha)

Com o online configurado, a **primeira abertura** do app mostra a tela de login (**Entrar**, **Criar conta** ou **Esqueci a senha**). Depois do primeiro login o app guarda a conta no aparelho: ele abre direto, funciona **sem internet** e sincroniza sozinho quando a conexão voltar. A primeira entrada precisa de internet. Sem as variáveis do Supabase (modo 100% local) não há login.

- **Criar conta:** com "Confirm email" ligado no Supabase, o app envia um link. Ao abrir o link, a pessoa volta ao app já logada.
- **Esqueci a senha:** envia um link; ao abri-lo, o app pede a senha nova.
- **Sair da conta** (tela Grupo online): o aparelho deixa de sincronizar e o que estava pendente na fila é descartado; as partidas já salvas continuam no aparelho.
- Num aparelho novo, entre com o mesmo e-mail e senha: o app recupera o grupo da conta automaticamente.
- Se a sessão expirar (por exemplo, depois de muito tempo sem abrir o app), a tela de login volta; os dados do aparelho não se perdem.

Configuração no Supabase (**Authentication → URL Configuration**): defina a **Site URL** com o endereço onde o app está publicado e inclua esse endereço, com `/**` no fim, em **Redirect URLs** (para testar localmente, `http://localhost:5173/**`). Sem isso os links dos e-mails levam para o lugar errado. Como o login agora é obrigatório, desligue **Allow anonymous sign-ins** em **Authentication → Sign In / Providers**.

### Como funciona

- Uma pessoa **cria o grupo** e passa o **código** (8 caracteres, ex.: `ABCD-EFGH`) para as outras, que escolhem **Entrar com código**.
- Tudo é **salvo primeiro no aparelho** e colocado numa fila de envio. O envio acontece ao abrir o app, quando a conexão volta e no botão **Sincronizar**.
- **Sincronização automática e econômica:** com a tela ligada e online, o servidor avisa em tempo real (Supabase Realtime) quando alguém registra ou exclui uma partida, e o app faz uma consulta **incremental** (só o que mudou desde a última vez, por carimbo de tempo do servidor). Uma consulta completa de conferência roda a cada 24 h, e há uma consulta de segurança a cada 2 min. Com a tela apagada ou o app em segundo plano, a conexão é encerrada e nada é consultado; ao voltar, o app sincroniza na hora. Sem a migração 0002 o app continua funcionando, com consulta completa a cada 30 s.
- Cada partida tem um UUID, então reenviar não duplica.
- O indicador mostra **Offline**, **Pendente: X partidas** ou **Sincronizado**.
- Se dois aparelhos cadastraram o mesmo nome de jogador, o servidor mantém um só e o app adota o ID oficial.
- Ao entrar num grupo, você pode enviar as partidas que já estavam salvas no aparelho.

### Limites

- A identidade é a sua conta (e-mail e senha): trocar de aparelho ou limpar os dados do site não faz perder o acesso. Só quem registrou uma partida pode excluí-la.
- A classificação é calculada de todas as partidas guardadas no aparelho, do grupo ou não.
- O código do grupo dá acesso a quem o souber. Não há limite de tentativas no servidor.
- Não testei o grupo contra um projeto Supabase real. O motor de envio é testado com um servidor simulado, que segue as mesmas regras do SQL.

## Estrutura

```
LC-FTV/
├─ index.html · vite.config.ts · tsconfig.json
├─ public/                     ícones do PWA (gerados por scripts/generate-icons.mjs)
├─ scripts/generate-icons.mjs  gera os PNGs a partir de public/favicon.svg
├─ supabase/migrations/        SQL do grupo online (tabelas, funções, RLS)
└─ src/
   ├─ domain/                  regras em funções puras, sem React, com testes
   │                           (placar, saque, vitória, virada, desfazer, voz,
   │                            classificação, partidas guardadas, jogadores)
   ├─ storage/                 IndexedDB: partida atual, histórico, jogadores, fila de envio
   ├─ sync/                    motor de sincronização, cliente Supabase, tipos
   ├─ services/                voz, vibração, bipe, tela acesa, atualização, compartilhar, imagens
   ├─ hooks/                   estado do grupo online
   ├─ screens/                 Nova partida, Placar, Fim de jogo, Histórico, Classificação, Grupo
   ├─ components/              modais, metades do placar, indicador de status
   └─ styles/                  CSS puro
```

Os módulos do navegador (armazenamento, voz, vibração, tela acesa, compartilhar) ficam isolados em `storage/` e `services/`, e as regras em `domain/` nunca importam React.

## Testes

`npm test` roda os testes das regras e dos módulos isolados, entre eles:

- saque inicial e troca de saque; vitória em 18 x 16 e jogo continuando em 18 x 17; vitória pelo limite máximo;
- desfazer no meio do jogo, no 0 x 0 e depois da vitória;
- alerta de virada em 6, 12 e 18 pontos somados, ausência dele no fim do jogo e desfazer antes e depois de confirmar;
- texto da voz com quem saca primeiro;
- classificação, desempate e dupla com nomes em ordem invertida;
- reenvio sem duplicar partida, envio sem internet e queda no meio do envio;
- tela acesa, atualização segura e compartilhamento.

O teste "recarregar offline no meio do jogo" é **manual**, porque depende do service worker do navegador: veja a seção "Como rodar".

## Fora desta versão

Reconhecimento de voz, placar ao vivo em outro aparelho, login com Google, melhor de 3 sets e controle do saque por jogador.

## Observação sobre dependências

O `npm audit` aponta 4 vulnerabilidades moderadas em `glob` e `minimatch`, usados apenas pelo `workbox-build` durante o build. Elas não fazem parte do app publicado.
