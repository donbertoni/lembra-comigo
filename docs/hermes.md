# Agente Hermes: contrato de integração

Prioridade: custo próximo a zero. Sem IA paga, Web Speech API ou fallback pago.
O proprietário deve conectar um agente sob seu controle, com modelos locais se
possível. Cantarolar sem letra pode não ser reconhecido: retorne uma lista vazia
quando faltar evidência, nunca músicas ou links inventados.

## Ambiente do servidor

- `HERMES_AUDIO_URL`: endpoint POST HTTPS alcançável pelo Worker (HTTP localhost só em desenvolvimento).
- `HERMES_AUDIO_TOKEN`: segredo compartilhado, nunca versionado ou enviado ao browser.
- `HERMES_NO_TRAINING_CONFIRMED=true`: apenas após verificar que o agente e seus
  subprocessadores não treinam com os dados, não persistem áudio e não usam fallback pago.

No painel do Worker, configure a URL e a confirmação em **Settings → Variables
and Secrets** e adicione o token como **Secret**. Para testar com Wrangler,
use um arquivo `.dev.vars` local (ignorado pelo Git).

Nenhum áudio é enviado antes dessa configuração e da autorização específica para
o trecho. Cabeçalhos contratuais não substituem verificação do agente. Não seguimos
redirecionamentos. Não há arquivo temporário, fila, cache ou retry automático.

## Requisição

POST binário, até 2 MiB e 15 segundos. `Content-Type` real do MediaRecorder:
`audio/webm`, `audio/ogg` ou `audio/mp4`, com codecs quando disponíveis. O agente
precisa aceitar esses formatos ou converter em memória. Sem perfil ou memórias.

```http
Authorization: Bearer <segredo>
Content-Type: audio/webm;codecs=opus
X-Lembra-Purpose: song-identification
X-Audio-Retention: none
```

## Resposta JSON

```json
{
  "audio_deleted": true,
  "training_used": false,
  "candidates": [{
    "title": "Título reconhecido",
    "artist": "Artista",
    "url": "https://www.youtube.com/watch?v=abcdefghijk",
    "evidence": "Trecho ou pista verificável, não emoção inferida."
  }]
}
```

Até cinco candidatos; com link YouTube válido, a família confirma em um toque.
Sem link, escolhe a versão antes de adicionar. Respostas sem confirmação de descarte
e não treinamento são rejeitadas. Timeout: 25 segundos. Não há cobrança pelo app.

O descarte solta referências aos bytes no servidor/navegador, não garante
sobrescrita física de RAM. O operador precisa conferir o descarte no próprio agente.
Transcrição/interpretação de uma visita inteira ainda não está conectada: o relato
atual usa somente sinais e notas do visitante, não análise do áudio gravado.
