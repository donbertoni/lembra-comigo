# Lembra Comigo

Música, memórias e um tempo para estar junto. Beta com dados iniciais fictícios, em Cloudflare Workers + D1 (SQLite persistente). Não requer Render, Supabase, R2 nem APIs pagas.

## Publicar na conta Cloudflare do João

1. No [painel da Cloudflare](https://dash.cloudflare.com/), mantenha o plano **Workers Free** e confira o banco **D1** existente, `lembracomigo` (sem hífen), em **Storage & databases → D1 SQL database**.
2. O `wrangler.jsonc` na branch `main` já vincula esse banco como `DB`. Para publicar em outra conta, crie um D1 nessa conta e atualize o nome e o ID do banco na configuração. O ID não é segredo; **não** coloque tokens no arquivo.
3. Em **Workers & Pages → Create application → Import a repository**, autorize o app GitHub da Cloudflare a acessar apenas **donbertoni/lembra-comigo**. Selecione o repositório, o Worker **lembra-comigo** (mesmo nome do `wrangler.jsonc`) e a branch de produção **main**. Use a raiz do repositório, sem comando de build, e configure **Deploy command** como `npm run deploy`. Em **Build variables**, defina `NODE_VERSION=24`. Se o painel solicitar um token de build, ele precisa de permissão para editar Workers e D1 na conta. Desative builds de preview enquanto não houver um D1 separado para eles.
4. O deploy aplica as migrations D1 antes de publicar o Worker. Abra a URL HTTPS do Worker e confirme que `/api/health` retorna `{"ok":true,"storage":"d1"}`. Na aba **Músicas**, confira que as quatro favoritas aparecem no topo. Prove a sincronização usando um convite em outra janela e reabrindo o espaço privado pelo código ou link de acesso.

[Deploy to Cloudflare](https://developers.cloudflare.com/workers/platform/deploy-buttons/#limitations) exige repositório público e não se aplica aqui. Como alternativa à integração Git, com Node.js 24 e o ID configurado, rode `npm ci`, `npx wrangler login` e `npm run deploy`.

**Mudança de endereço e dados:** uma instalação nova do D1 começa vazia; cada espaço criado recebe sua própria playlist inicial da Dona Graciosa. Dados do Render não são importados automaticamente. Se houver dados que precisem ser preservados, faça um backup autorizado do banco anterior **antes** de desligar o Render (o SQLite em `/tmp` pode já ter sido perdido). Depois de aplicar as migrations, importe as linhas revisadas com nomes de colunas explícitos (`families` antes de `playlist`, `contributions` e `reports`) usando `npx wrangler d1 execute DB --remote --file=copia.sql`. Não importe o esquema antigo nem `playlist_initialized`; não versione a cópia e confira o acesso, a mídia e as remoções antes de trocar a URL. Preserve os códigos existentes válidos (`XXX-XXX` ou `XXXX-XXXX`). Substitua apenas os que não seguirem esses formatos e o alfabeto `ABCDEFGHJKMNPQRSTUVWXYZ23456789` por códigos privados, únicos e aleatórios no formato `XXX-XXX`, usando um gerador seguro como `secrets.choice` do Python. Mesmo preservando tokens, os links precisam do novo domínio e o armazenamento local do navegador não acompanha uma troca de domínio.

**Plano gratuito:** não há VM para hibernar. O D1 persiste entre deploys, sujeito aos [limites de armazenamento e operações do plano gratuito](https://developers.cloudflare.com/d1/platform/pricing/). Fotos e áudios curtos da linha do tempo ficam no D1, com os limites do formulário (cerca de 450 KB e 550 KB respectivamente) e acesso apenas pelo espaço privado. Excluir o espaço exclui suas músicas, memórias e relatos do banco ativo.

## Executar e testar

Com Node.js 24 e Python 3.10+ (usado para construir e testar a exportação HTML):

```sh
npm ci
npm run db:migrate -- --local
npm run dev
```

Abra `http://localhost:8787`. O banco local do Wrangler fica em `.wrangler/state` e não afeta o remoto, mesmo com o ID do D1 de produção configurado.

```sh
npm test
python3 build.py
python3 -m unittest discover -s tests -v
git diff --check
```

O build Python gera `dist/lembra-comigo.html`: exportação local limitada, com visitas, melodias e contribuições neste navegador, sem sincronização, agente Hermes ou playlist YouTube. Ela não inclui tokens ou dados do banco. O servidor Python e seus testes são mantidos para compatibilidade local; o Worker não executa Python.

## Funcionalidades e privacidade

- Perfil editável e acesso sem senha por código familiar ou link privado. Novos códigos têm seis caracteres no formato `XXX-XXX` (ex.: `K4M-9P2`); os códigos de oito caracteres já emitidos (`XXXX-XXXX`) continuam funcionando. O código pode ser trocado no perfil sem alterar o link privado. Compartilhe ambos apenas com quem pode administrar o espaço. O convite de colaboração é separado: permite enviar memórias, não acessar dados privados; revogá-lo não revoga o link privado.
- Playlist colaborativa com as versões já verificadas do YouTube de **La Verginella**, **Quel Massolin de Fiori**, **Merica, Merica** e **Pombinha Branca (Vola Colomba)** no topo do exemplo, seguidas das demais músicas. O player de privacidade aprimorada só carrega ao escolher uma música. Se o vídeo bloquear embed, abra-o no YouTube.
- Linha do tempo de textos, fotos e áudios curtos, com autorização para compartilhar. As contribuições podem aparecer em outro aparelho sem cadastro.
- Visitas com áudio local descartado continuamente. Os relatos são gerados por regras a partir de sinais e notas, sem analisar o áudio da visita e sem diagnóstico. Só são sincronizados quando há autorização explícita (e não incluem áudio ou transcrições).
- O trecho de canto de até 15 segundos só sai da memória do aparelho depois de consentimento específico e configuração verificada do [Hermes](docs/hermes.md). Sem agente conectado, use busca manual; não há reconhecimento simulado, fallback pago nem APIs pagas.
- Fraunces e Figtree são servidas localmente com suas licenças OFL. Os ícones OG/PWA mantêm o fundo ameixa `#4A2A3A`.

O Worker serve o frontend sem CDN de terceiros e usa consultas parametrizadas, verificação de origem, limites de entrada e frequência, CSP e respostas privadas sem cache. O servidor não registra caminhos das APIs; não habilite logs que capturem seus tokens. A exclusão não remove cópias no navegador nem backups. Esta é uma base de validação com dados fictícios, não um prontuário: não insira dados reais de saúde.
