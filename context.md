# Lembra Comigo — contexto de produto

Beta para apoiar famílias no cuidado de pessoas com Alzheimer pela música e pela memória, sem finalidade diagnóstica. Espaços privados reúnem playlists e contribuições familiares; a playlist inicial é uma demonstração, não um cadastro real.

## Stack e operação

- Produção: Cloudflare Workers + D1, com binding `DB` em `wrangler.jsonc`. Use Node.js 24 e `npm run deploy`, que aplica migrations antes de publicar. O servidor Python e o HTML gerado por `python3 build.py` são alternativas locais, não substitutos do Worker sincronizado.
- Mantenha **Non-production branch builds / previews da Cloudflare desativados** enquanto não houver um banco D1 isolado para preview: `npm run deploy` executa migrações remotas no D1.
- Testes locais usam D1 local. Para troca de conta ou domínio, siga o [README](README.md); preserve dados somente com backup autorizado e valide acesso por convite no destino. Não publique backups ou códigos.

## Pendências para a transição

- Confirmar o vínculo Git/Worker e D1 na conta responsável, `/api/health` e sincronização por convite com um espaço de teste.
- Manter busca manual até validar o [contrato Hermes](docs/hermes.md), consentimento e descarte do áudio. Não conectar este fluxo a Horus 360 ou Handa LATAM.
