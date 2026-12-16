/* Local-only adapter included exclusively in the downloadable HTML export. */
(() => {
  const owner = 'standalone-graciosa';
  const share = 'local-only-not-a-shareable-token';
  const key = 'lembra-comigo-html-contributions';
  let contributions = storageGet(key, []);
  if (!Array.isArray(contributions)) contributions = [];
  const maximum = {author:80,relation:80,song:120,artist:120,year:4,memory:1800,url:600};
  const required = new Set(['author','song','memory']);

  // No fetch, token, remote workspace, or pretending this file synchronizes.
  api = async (path, body) => {
    if (path === '/api/workspaces') return {owner};
    if (path === '/api/capabilities') return {recognition:false};
    if (path === `/api/workspace/${owner}`) return {name:'Dona Graciosa',share,contributions,playlist:[],reports:[]};
    if (path === `/api/family/${share}/contributions` && body) {
      if (body.consent !== true && body.consent !== 'yes') throw new Error('Confirme a autorização para compartilhar este relato.');
      const fields = {};
      for (const [name, limit] of Object.entries(maximum)) {
        const value = typeof body[name] === 'string' ? body[name].trim() : '';
        if (value.length > limit || (required.has(name) && !value)) throw new Error('Confira os campos obrigatórios e o tamanho dos textos.');
        fields[name] = value;
      }
      if (fields.year && !/^(18|19|20)\d{2}$/.test(fields.year)) throw new Error('Confira o ano aproximado.');
      if (fields.url) {
        let url;
        try { url = new URL(fields.url); } catch { throw new Error('Use um link http ou https válido.'); }
        if (!['http:','https:'].includes(url.protocol) || url.username || url.password) throw new Error('Use um link http ou https sem credenciais.');
      }
      if (contributions.length >= 200) throw new Error('Esta demo atingiu o limite de contribuições.');
      contributions.unshift({...fields,id:crypto.randomUUID(),created:new Date().toISOString()});
      storageSet(key, contributions);
      return {ok:true};
    }
    throw new Error('Esta função precisa da versão hospedada; este HTML funciona somente neste navegador.');
  };

  const originalFamily = family;
  family = () => originalFamily().replace(/<section class="invite-card">[\s\S]*?<\/section>/, `<section class="invite-card"><span class="icon-tile sage">${icon('people')}</span><div><h2>Memórias neste arquivo</h2><p>Este HTML completo funciona sem servidor. Você pode experimentar músicas, visitas, relatos e contribuições locais. Os registros ficam neste navegador, quando ele permite armazenamento de arquivos locais; não são sincronizados nem enviados à família.</p><button class="button primary" data-action="contribute">${icon('plus')} Adicionar uma memória local</button><p class="small muted">Para contribuir entre dispositivos, use a <a class="text-button" href="https://entre-notas--vm31bhq7.preview.devinapps.com" target="_blank" rel="noopener noreferrer">demo hospedada</a>, cujo acesso exige Devin. O arquivo não contém um convite compartilhável.</p></div></section>`)
    .replace('Copie o link acima ou experimente enviar uma contribuição.', 'Use o botão para experimentar uma contribuição local neste navegador.');

  const originalShell = shell;
  shell = content => originalShell(content)
    .replace('Demo · dados fictícios', 'HTML local · demo')
    .replace('<main id="main" tabindex="-1">', '<main id="main" tabindex="-1"><p class="info-strip small">Arquivo HTML local · dados fictícios. Não sincroniza com familiares. Sem transcrição ou reconhecimento de áudio.</p>');
})();
