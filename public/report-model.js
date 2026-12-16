'use strict';

// Pure, deliberately conservative rules. Never infer a feeling, diagnosis or speaker.
(function (root) {
  function evidenceHints(events) {
    const notes = events.filter(event => event.text?.trim()).slice(0, 2);
    const observed = events.find(event => event.signal && event.signal !== 'Preferiu uma pausa');
    const hints = notes.map(event => `Você anotou: “${event.text.trim().slice(0, 240)}”. Revise esse registro antes de decidir se vale retomar o tema. Não insista diante de recusa ou desconforto, nem peça confirmação da lembrança.`);
    if (observed) hints.push(observed.song
      ? `Durante “${observed.song}”, você marcou “${observed.signal}”. Essa associação é um ponto de partida, não prova de que a música causou a resposta.`
      : `Você marcou “${observed.signal}”. Não há contexto musical verificado para esse registro.`);
    if (!hints.length) hints.push('Ainda não há evidências suficientes para apontar o que favoreceu a conversa. Registre uma frase ou ação concreta no próximo encontro.');
    hints.push('Ofereça um caminho de cada vez e acompanhe a resposta de hoje, sem esperar repetir o encontro anterior.');
    return hints;
  }
  root.EntreNotasModel = { evidenceHints };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.EntreNotasModel;
})(globalThis);
