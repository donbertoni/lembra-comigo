# Lembra Comigo — instruções para agentes

Workspace familiar independente de Horus 360 e Handa LATAM. O Worker serve `public/` e usa Cloudflare D1; o servidor Python é mantido para compatibilidade local. Leia [context.md](context.md) e o [README](README.md).

Use Node.js 24 e Python 3.10+: `npm ci`, `npm run db:migrate -- --local`, `npm run dev`, `npm test`, `python3 build.py` e `python3 -m unittest discover -s tests -v`. O build gera `dist/lembra-comigo.html`, sem sincronização. No Cloudflare, defina `NODE_VERSION=24` e use `npm run deploy` para aplicar as migrations D1 antes de publicar; não rode esse deploy para testes.

Mantenha **Non-production branch builds / previews da Cloudflare desativados** enquanto não houver um banco D1 isolado para preview: `npm run deploy` executa migrações remotas no D1.

Não copie dados familiares, mídias, códigos de acesso ou segredos entre produtos. Áudio só sai com consentimento específico e após validar o [contrato Hermes](docs/hermes.md): nenhum treinamento, persistência ou fallback pago. Sem agente verificado, preserve a busca manual.
