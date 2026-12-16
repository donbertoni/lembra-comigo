const {test} = require('node:test');
const assert = require('node:assert/strict');
const {evidenceHints} = require('../public/report-model.js');

test('pistas preservam temas concretos registrados sem atribuir emoção', () => {
  const hints = evidenceHints([{text: 'Falou de Helena e da mangueira.', song: 'Peixe vivo'}]).join(' ');
  assert.match(hints, /Helena e da mangueira/);
  assert.match(hints, /Você anotou/);
  assert.doesNotMatch(hints, /feliz|triste|melhorou|diagnóstico/);
});

test('marcações musicais são associações observadas, não causalidade', () => {
  const hints = evidenceHints([{signal:'Acompanhou a melodia',song:'Peixe vivo'}]).join(' ');
  assert.match(hints, /Peixe vivo/);
  assert.match(hints, /não prova/);
});

test('não inventa resultados quando não há observações', () => {
  assert.match(evidenceHints([]).join(' '), /não há evidências suficientes/);
  assert.match(evidenceHints([{signal:'Preferiu uma pausa',song:'Peixe vivo'}]).join(' '), /não há evidências suficientes/);
});

test('observação sem reprodução verificada não é atribuída a uma música', () => {
  const hints = evidenceHints([{signal:'Trouxe uma lembrança',song:''},{text:'Falou de Helena.',song:''}]).join(' ');
  assert.match(hints, /Trouxe uma lembrança/);
  assert.match(hints, /Não há contexto musical verificado/);
  assert.doesNotMatch(hints, /Durante|Ciranda|causou/);
});
