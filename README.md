# Lembra Comigo

Base independente de visita e vínculo em dupla por música e memórias. Dados iniciais inteiramente fictícios. Sem dependências externas de runtime.

## Publicar a demo no Render gratuito

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/donbertoni/lembra-comigo)

1. Abra o botão acima e entre na sua conta Render. Como o repositório é privado, autorize o app GitHub do Render a acessar **donbertoni/lembra-comigo** quando solicitado; não torne o repositório público.
2. Revise o Blueprint: somente um Web Service **Free**, sem banco, disco ou credencial paga. Confirme a criação. A publicação efetiva depende dessa autorização e da conclusão do deploy no Render.
3. Abra a URL HTTPS `onrender.com` exibida pelo Render. Ela não exige conta Devin. O servidor Python escuta em `0.0.0.0` e usa a variável `PORT` fornecida pelo Render (`os.environ`, equivalente ao `process.env.PORT` em Node).

O `render.yaml` executa `python3 build.py` e `python3 server.py`, usa `/api/health` para verificar saúde e habilita publicação automática a cada push na `main`. Python 3.12 é selecionado em `.python-version`; não há pacotes ou chaves necessários para o boot. Hermes fica desligado sem configuração explícita. Cada novo navegador cria o exemplo fictício da Dona Graciosa e a playlist inicial, sem importar banco ou dados desta máquina.

**Limite do Free:** o SQLite em `/tmp/lembra-comigo` é temporário. Famílias, convites, playlist e relatos sincronizados são perdidos quando o serviço reinicia, hiberna ou recebe novo deploy; links antigos podem deixar de funcionar. A sincronização entre aparelhos só dura enquanto essa instância mantém seus dados. O serviço gratuito pode hibernar após inatividade e demorar para abrir novamente. Use somente dados fictícios: esta configuração não oferece armazenamento familiar durável, e não contrata automaticamente serviços pagos. [Limites oficiais do Render Free](https://render.com/docs/free).

### Testar depois do deploy

1. Abra a URL do Render em janela privada: confira Dona Graciosa, a linha do tempo e as duas músicas iniciais em **Músicas**. `/api/health` deve responder `{"ok":true}`; `/api/capabilities` deve informar `recognition:false` e `paidFallback:false`.
2. Adicione uma música por link oficial do YouTube, abra/feche o player e recarregue a página; confira que a playlist continua na mesma instância. O vídeo pode bloquear embed e oferecer abertura no YouTube.
3. Copie o convite familiar para outro aparelho/janela privada, envie uma contribuição fictícia com consentimento e atualize a área de organização no primeiro aparelho. Não use o acesso privado como convite.
4. Faça uma visita sem tocar música, marque um sinal e uma nota e encerre: o relato não deve atribuir a observação a uma música. Salve-o com autorização, reabra e exclua.
5. Se testar o microfone, use voz própria e consentimento. Sem Hermes configurado, espere busca manual, não reconhecimento automático. Depois, exclua o espaço de teste.

## Base com YouTube e Hermes

- Playlist por família em SQLite, adição/remoção e player oficial YouTube (privacidade aprimorada). Só carrega após escolher uma música. Sem download ou hospedagem de faixas comerciais; o vídeo pode ter anúncios ou bloquear embed, com link alternativo para o YouTube.
- Gravador de canto/cantarolar: até 15 segundos, escuta local e descarte ao fechar, cancelar, ocultar a página ou concluir a busca. Sem agente conectado, a busca é textual/manual, nunca apresentada como reconhecimento de áudio.
- Adaptador Hermes opt-in, sem serviço pago nem fallback pago: [contrato do agente](docs/hermes.md). O reconhecimento real depende do agente que João conectar. Não é anunciado como pronto sem essa conexão.
- Relatos por regras a partir de sinais e notas do visitante, com timestamps. Podem ficar só no aparelho ou ser salvos em SQLite após autorização explícita. Transcrições antigas não são sincronizadas.
- Link de acesso privado para continuar organização/relatos em outro aparelho; separado do convite de contribuição. Revogação de convite, exclusão de relatos e exclusão de todo o espaço.
- A gravação da visita é local e descartada continuamente; o relato **não analisa esse áudio**. A análise de visita pelo Hermes ainda não está conectada.

`workspace.py` concentra persistência/validação por família; `integrations.py` isola o agente Hermes; `public/extensions.js` adiciona os novos fluxos à experiência original. Não há dependência de runtime paga, Web Speech API ou CDN. Use Node 24 apenas para as verificações.

## Identidade visual

Paleta do guia Lembra Comigo: ameixa `#4A2A3A`, terracota `#A8492B`, coral `#E8785A`, dourado `#F2A65A` e creme `#FBF5EA`. Coral e dourado são decorativos; textos e ações usam combinações de alto contraste. Fraunces (títulos) e Figtree (corpo) são servidas localmente com suas licenças OFL. Apenas o ícone limpo e as logos horizontais fornecidos são usados, sem deformação.

O nome antigo permanece apenas nas chaves internas de armazenamento e no banco SQLite, para preservar famílias, convites e relatos já criados na mesma URL.

## Executar

Python 3.10+ (biblioteca padrão):

```sh
python3 build.py
python3 server.py
```

Abra a porta 3000. `PORT` altera a porta; `DATA_DIR` altera o diretório persistente (padrão `data/`, separado de `dist/`).

## Verificar

O build também gera `dist/lembra-comigo.html`: exportação local limitada, com visitas, melodias e contribuições neste navegador, sem sincronização, agente Hermes ou playlist YouTube. Para testar os fluxos novos, use a versão hospedada. A exportação não inclui tokens ou dados do banco.

```sh
python3 -m unittest discover -s tests -v
node --check public/app.js
node --check public/extensions.js
node --test tests/*.test.cjs
git diff --check
```

## Escopo e limites

- Melodias instrumentais sintetizadas no dispositivo, de cantigas tradicionais brasileiras, sem letra, teste ou pontuação. Não são gravações comerciais.
- Cada navegador cria uma família fictícia isolada; o token de proprietário fica em localStorage. O link familiar usa outro token aleatório e não expõe relatórios ou transcrições. Guarde o navegador para voltar à sua demo.
- Contribuições familiares persistem em SQLite e aparecem em outro navegador. Sem cadastro no produto. A hospedagem como Devin App exige acesso ao App no Devin; isso não é um link público irrestrito.
- Qualquer memória da linha do tempo pode acompanhar a visita, inclusive quando a música sugerida não pertence às quatro melodias da demo. Nesse caso, mostramos a história e o link de referência, sem fingir reprodução da música sugerida.
- Gravação exige concordância/assentimento da pessoa visitada, autorização do responsável quando necessária, explicação aos presentes e permissão de microfone. O áudio da visita é descartado continuamente, sem envio. O trecho curto de canto pode ser ouvido localmente e só é enviado ao Hermes depois de autorização específica e configuração verificada sem treinamento.
- A base não usa mais transcrição do fabricante do navegador. Sem agente Hermes, continue com notas e curadoria manual. Falhas nunca produzem resultado fictício.
- Relatório demonstrativo, gerado por regras a partir de marcações, notas e trechos revisáveis. Não há LLM, inferência emocional, diagnóstico nem promessa terapêutica. Uma integração real de IA/transcrição exigiria provedor e decisões de privacidade; a demo não simula isso como se estivesse funcionando.
- Relatórios ficam no navegador ou, com autorização explícita, no espaço privado em SQLite; podem ser excluídos. Não insira dados reais de saúde nesta versão de validação.

## Arquitetura

Frontend HTML/CSS/JS acessível e responsivo, sem CDN. Servidor Python com limites de entrada, consultas parametrizadas, tokens de capacidade, verificação de origem nos POSTs, CSP e cabeçalhos de privacidade. Sem analytics ou service worker. O proxy de hospedagem aplica seu próprio controle de acesso. `DATA_DIR` não deve ser publicado; faça backups consistentes via API de backup do SQLite. Nenhum áudio vai para o banco.

Quem tem o acesso privado pode ler/excluir o espaço: não distribua esse link como convite de contribuição. Tokens históricos permanecem nos caminhos das APIs por compatibilidade; o servidor não registra caminhos, mas o proxy pode ter seus próprios registros. O fragmento do acesso privado é removido após importar. Revogar convite não revoga um acesso privado já compartilhado. Exclusão não remove cópias baixadas ou dados locais em outros aparelhos. Descarte é lógico, não apagamento forense.

O Devin App depende da sessão gerenciadora: uma visita pode acordá-la enquanto dorme, mas arquivá-la tira o App do ar. Para publicação independente, use Python, HTTPS/proxy autenticado e volume persistente para DATA_DIR. O servidor padrão é base de validação atrás de proxy, não um serviço de saúde pronto para produção.

Para produção: autenticação e revogação de acesso, fluxo LGPD/consentimento e retenção, criptografia em repouso, armazenamento durável com backup, rate limiting distribuído, revisão clínica, revisão de direitos musicais e implantação pública do formulário colaborativo.
