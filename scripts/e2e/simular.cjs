/**
 * Tela Simular: entrada por personagem ou por time. Os testes da aba Comunidade (backend simulado) só rodam no build
 * com a API:  VITE_API_URL=http://localhost:8000 npx vite build --outDir dist-conta && npx vite preview --outDir dist-conta --port 4174
 *             E2E_URL=http://localhost:4174 node scripts/e2e/simular.cjs
 */
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.E2E_URL || 'http://localhost:4173';
const CHANNEL = process.env.E2E_BROWSER || 'msedge';
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const SAMPLE = JSON.parse(fs.readFileSync(path.join(__dirname, '../../src/features/rotation/sample/mavuika-iansan.app.json'), 'utf8'));

const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${extra ? ' — ' + extra : ''}`); };

(async () => {
  const browser = await chromium.launch({ channel: CHANNEL, headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1366, height: 800 } })).newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/status of [45][0-9][0-9]|404/.test(m.text())) problems.push(`console.${m.type()}: ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message.slice(0, 200)}`));
  const teamNames = (label) => page.$$eval(`ul[aria-label="${label}"] .sm-team b`, (e) => e.map((x) => x.textContent));
  const shot = (name) => page.screenshot({ path: path.join(OUT, `${name}.png`) });

  // Time da Comunidade: o exemplo, com o refino do Bennett mudado para dar para reconhecer o equipamento do autor.
  const published = { ...SAMPLE, id: 'pub1', name: 'Time publicado', members: SAMPLE.members.map((m) => (m.character === 'Bennett' ? { ...m, refinement: 4 } : m)) };
  const row = (id, nome, members) => ({ id, nome, author: 'kaito', version: '7.2', members, criado_em: '2026-12-01T00:00:00Z', resumo: { dps: 51200, dpr: 900000, duration: 18, shares: [1, 0, 0, 0], members: members.map((c) => ({ character: c, weapon: '', constellation: 0 })), sequence: [], actionCount: 0 } });
  const json = (body) => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
  await page.route(/\/times(\?|\/|$)/, (route) => {
    const url = route.request().url();
    if (url.includes('/simular')) return route.fallback();
    if (/\/times\/pub1/.test(url)) return route.fulfill(json({ ...row('pub1', 'Time publicado', SAMPLE.members.map((m) => m.character)), dados: published }));
    // O servidor filtra por personagem; a linha sem ele confere que a tela também não a mostra.
    return route.fulfill(json([row('pub1', 'Time publicado', SAMPLE.members.map((m) => m.character)), row('pub2', 'Sem ele', ['Diluc'])]));
  });

  await page.route('http://localhost:8000/', (route) => route.fulfill(json({})));

  await page.goto(`${BASE}/simular`, { waitUntil: 'networkidle' });
  await page.evaluate((s) => {
    localStorage.clear();
    const other = { ...s, id: 'outro', name: 'Sem Mavuika', members: s.members.map((m) => (m.character === 'Mavuika' ? { ...m, character: 'Diluc' } : m)) };
    localStorage.setItem('astralys:projeto:outro', JSON.stringify(other));
  }, SAMPLE);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.sm-chars .sm-char');
  check('sem nada escolhido, mostra os passos 1 e 2', (await page.locator('.sm-step .n').allTextContents()).join() === '1,2' && (await page.locator('.sm-members').count()) === 0);

  const total = await page.locator('.sm-chars .sm-char').count();
  await page.click('[aria-label="Elemento"] button:has-text("Pyro")');
  const pyro = await page.locator('.sm-chars .sm-char').count();
  check('o filtro de elemento reduz a lista', pyro > 0 && pyro < total && (await page.locator('.sm-chars button[aria-label="Citlali"]').count()) === 0, `${pyro} de ${total}`);
  await page.fill('input[aria-label="Buscar personagem"]', 'mavu');
  check('a busca soma ao elemento', (await page.locator('.sm-chars .sm-char').count()) === 1);
  await page.click('.sm-chars button[aria-label="Mavuika"]');
  const mine = await teamNames('Meus times');
  check('Meus times lista só os times com o personagem', mine.length === 1 && /Exemplo/.test(mine[0]), mine.join(' | '));
  await shot('simular-entrada');
  await page.click('ul[aria-label="Meus times"] .sm-team');
  await page.waitForSelector('.sm-who .note');
  check('abrir leva à simulação, com a URL guardando o estado', /personagem=Mavuika&time=exemplo/.test(page.url()), page.url());
  check('o topo mostra o personagem do time', /Pyro · Montante · C0 · Nv 90/.test(await page.textContent('.sm-who')), await page.textContent('.sm-who'));
  await page.click('button:has-text("Trocar personagem ou time")');
  await page.waitForSelector('.sm-chars');
  check('"Trocar personagem ou time" volta à entrada', page.url() === `${BASE}/simular`, page.url());

  await page.goto(`${BASE}/simular?time=exemplo`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sm-members .sm-char');
  check('por ?time= aparecem os 4 membros', (await page.locator('.sm-members .sm-char').count()) === 4);
  await page.click('.sm-members button[aria-label="Citlali"]');
  await page.waitForSelector('.sm-who');
  check('tocar num membro escolhe o personagem', /personagem=Citlali&time=exemplo/.test(page.url()), page.url());

  await page.goto(`${BASE}/simular?personagem=Mavuika`, { waitUntil: 'networkidle' });
  await page.waitForSelector('ul[aria-label="Meus times"] .sm-team');
  check('o painel da direita traz os meus times antes dos da Comunidade', (await page.$$eval('.sm-source h3', (h) => h.map((x) => x.textContent.split(' (')[0]).join())) === 'Meus times,Times da Comunidade');
  check('o bloco do meu time mostra criador e data', /^por .+ · editado em [0-9/]{10}$/.test(await page.textContent('ul[aria-label="Meus times"] small')), await page.textContent('ul[aria-label="Meus times"] small'));
  await shot('simular-escolher-time');
  if (/precisa do servidor do Astralys/.test(await page.textContent('.dz-page'))) {
    check('sem servidor, a Comunidade avisa e não lista nada', (await page.locator('ul[aria-label="Times da Comunidade"] .sm-team').count()) === 0);
  } else {
    await page.waitForSelector('ul[aria-label="Times da Comunidade"] .sm-team');
    const com = await teamNames('Times da Comunidade');
    check('Comunidade lista só times com o personagem', com.join() === 'Time publicado', com.join(' | '));
    const sub = await page.textContent('ul[aria-label="Times da Comunidade"] small');
    check('o cartão mostra autor, data, DPS e versão', /por kaito · publicado em/.test(sub) && /DPS/.test(sub) && /7\.2/.test(sub), sub);
    const before = await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('astralys:projeto:')).length);
    await page.click('ul[aria-label="Times da Comunidade"] .sm-team');
    await page.waitForSelector('.sm-who');
    const gear = await page.getAttribute('.sm-who', 'data-gear');
    const author = published.members.map((m) => `${m.character}:${m.weapon}:R${m.refinement ?? 1}`).join('|');
    check('o time abre com o equipamento do autor nos outros membros', gear === author, gear);
    check('o time da Comunidade não é salvo nos Times', before === (await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('astralys:projeto:')).length)));
    check('o caminho diz de onde veio o time', /time da Comunidade: Time publicado \(por kaito\)/.test(await page.textContent('.dz-pagehead')));
  }

  for (const width of [1366, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${BASE}/simular?time=exemplo`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.sm-members .sm-char');
    await shot(`simular-entrada-${width}`);
  }
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(`${BASE}/simular?personagem=Mavuika`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sm-team');
  check('celular sem rolagem horizontal', !(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)));

  // ---- Ranking de armas, com o inventário de teste ----
  const FIXTURE = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'otimizador.good.json'), 'utf8'));
  const weapons = ['AThousandBlazingSuns', 'SerpentSpine'].map((key) => ({ key, level: 90, ascension: 6, refinement: 3, location: '' }));
  const SIM = `${BASE}/simular?personagem=Mavuika&time=exemplo`;
  const clear = async () => {
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
  };
  const importGood = async (good) => {
    await page.goto(`${BASE}/inventario`, { waitUntil: 'networkidle' });
    await clear();
    await page.setInputFiles('input[type=file]', { name: 'inv.good.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(good)) });
    await page.click('.inv-preview .dz-btn.gold');
    await page.waitForSelector('.inv-grid .inv-art');
  };
  const weapon = (name) => page.click(`.sm-weapon:has(b:text-is("${name}"))`);
  const currentDps = async () => {
    await page.waitForFunction(() => /\d/.test(document.querySelector('[data-testid="sim-atual"] b')?.textContent ?? ''));
    return (await page.textContent('[data-testid="sim-atual"] b')).replace('DPS do time', '').trim();
  };
  const rows = () => page.$$eval('.sm-rank tr[data-weapon]', (r) => r.map((x) => ({ weapon: x.dataset.weapon, equipped: x.dataset.equipped, dps: x.querySelector('td.dps').textContent, text: x.textContent })));
  const run = async (n) => {
    await page.click(`button:has-text("Otimizar ${n} build")`);
    await page.waitForFunction((k) => document.querySelectorAll('.sm-rank tr[data-weapon]').length === k, n, { timeout: 120000 });
  };

  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto(SIM, { waitUntil: 'networkidle' });
  await clear();
  await page.waitForSelector('.sm-who .note');
  check('sem inventário, avisa e leva ao Inventário', (await page.locator('a:has-text("Importar o inventário")').count()) === 1 && (await page.locator('.sm-weapon').count()) === 0);

  await importGood({ ...FIXTURE, weapons });
  await page.goto(SIM, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sm-weapon');
  check('abre com todas as armas do tipo, em 5★ e 4★', (await page.locator('.sm-weapon').count()) > 20 && (await page.$$eval('[aria-label="Raridade"] button[aria-pressed="true"]', (b) => b.map((x) => x.textContent).join())) === '5★,4★');
  await page.click('[aria-label="Lista de armas"] button:has-text("Minhas armas")');
  check('"Minhas armas" lista só as do inventário', (await page.locator('.sm-weapon').count()) === 2);
  await page.click('[aria-label="Lista de armas"] button:has-text("Todas do jogo")');
  for (const name of ['Serpent Spine', "Wolf's Gravestone", 'Redhorn Stonethresher', 'The Unforged']) await weapon(name);
  check('com 5 marcadas, as outras ficam desligadas', (await page.locator('.sm-weapon[aria-pressed="true"]').count()) === 5 && (await page.locator('.sm-weapon[aria-pressed="false"]:not([disabled])').count()) === 0);
  for (const name of ["Wolf's Gravestone", 'Redhorn Stonethresher', 'The Unforged']) await weapon(name);
  await run(2);
  let list = await rows();
  const n = (t) => Number(t.replace(/\D/g, ''));
  check('o ranking ordena por DPS do time', n(list[0].dps) >= n(list[1].dps), list.map((r) => `${r.weapon} ${r.dps}`).join(' | '));
  check('refino fixo e posse em cada linha', list.some((r) => /4★ · R5 · você tem/.test(r.text)) && list.some((r) => /5★ · R1 · equipada/.test(r.text)), list.map((r) => r.text).join(' || '));
  await page.screenshot({ path: path.join(OUT, 'simular-builds-1366.png'), fullPage: true });
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.screenshot({ path: path.join(OUT, 'simular-builds-1600.png'), fullPage: true });
  await weapon('Serpent Spine');
  check('desmarcar só esconde a linha', (await rows()).length === 1);
  await weapon('Serpent Spine');
  check('remarcar usa o resultado guardado', (await rows()).length === 2);

  const fastTop = (await rows())[0].dps;
  await page.click('[aria-label="Tipo de busca"] button:text-is("Busca completa")');
  check('a busca completa guarda os seus próprios resultados', (await rows()).length === 0);
  await run(2);
  check('no inventário de teste, a rápida acha o mesmo que a completa', (await rows())[0].dps === fastTop, `${fastTop} x ${(await rows())[0].dps}`);
  await page.click('[aria-label="Tipo de busca"] button:text-is("Busca rápida")');
  check('voltar à rápida mostra o que já tinha', (await rows()).length === 2);

  await page.click('[aria-label="Raridade"] button:text-is("2★")');
  await page.fill('input[aria-label="Buscar arma"]', 'Waster');
  await weapon('Waster Greatsword');
  await run(3);
  check('o filtro de raridade libera as armas fracas, que também são calculadas', (await rows()).some((r) => r.weapon === 'Waster Greatsword' && /2★ · R5/.test(r.text)));
  await page.fill('input[aria-label="Buscar arma"]', '');

  // Só 5 peças, todas na Mavuika: a build ótima é a equipada.
  const five = ['flower', 'plume', 'sands', 'goblet', 'circlet'].map((slot) => ({ ...FIXTURE.artifacts.find((a) => a.slotKey === slot), location: 'Mavuika' }));
  await importGood({ ...FIXTURE, weapons, artifacts: five });
  await page.goto(SIM, { waitUntil: 'networkidle' });
  await page.waitForSelector('.sm-weapon');
  const atual = await currentDps();
  await weapon('Serpent Spine');
  await run(2);
  const equippedRow = (await rows()).find((r) => r.equipped === 'true');
  check('a linha da arma equipada tem o DPS da build atual', equippedRow.dps === atual, `${equippedRow.dps} x ${atual}`);

  // ---- Constelações ----
  await page.click('[aria-label="Constelações a otimizar"] button:text-is("C0")');
  await page.click('[aria-label="Constelações a otimizar"] button:text-is("C1")');
  check('o contador soma armas e constelações', /4 otimizações/.test(await page.textContent('.sm-go')), await page.textContent('.sm-go > b'));
  await page.click('button:has-text("Otimizar 4 builds")');
  await page.waitForSelector('.sm-conrows li[data-c="1"] .sm-bar', { timeout: 120000 });
  const gains = await page.$$eval('.sm-conrows li', (l) => l.map((x) => x.querySelector('.num').textContent));
  check('C0 é a base e a C1 mostra o ganho sobre ela', gains[0] === 'base' && /^[+−][\d.,]+%$/.test(gains[1]), gains.join(' | '));
  const options = await page.$$eval('select[aria-label="Calcular com"] option', (o) => o.map((x) => x.textContent));
  check('"Calcular com" começa na melhor do ranking e lista as armas que você tem', /^Melhor do ranking · /.test(options[0]) && options.length === 3, options.join(' | '));
  const worst = (await rows())[1].weapon;
  await page.selectOption('select[aria-label="Calcular com"]', worst);
  await page.waitForFunction(() => document.querySelectorAll('.sm-conrows li[data-stale="false"] .sm-bar').length === 2, null, { timeout: 120000 });
  check('trocar "Calcular com" recalcula as constelações e não mexe no ranking', (await rows()).length === 2);
  await page.screenshot({ path: path.join(OUT, 'simular-constelacoes.png'), fullPage: true });
  for (const width of [1366, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    await page.screenshot({ path: path.join(OUT, `simular-builds-${width}.png`), fullPage: true });
  }

  // ---- Danos extras de constelação ----
  await page.click('[aria-label="Constelações a otimizar"] button:text-is("C6")');
  const warns = () => page.locator('.sm-extra .sm-warn').allTextContents();
  check('com a C6 marcada, cada golpe fora da rotação avisa', (await warns()).length === 2 && /^Adicione a nova instância de dano para a C6 contar por inteiro/.test((await warns())[0]), (await warns()).join(' | '));
  const c6 = '.sm-conrows li[data-c="6"]';
  const runC6 = async () => {
    await page.click('button:has-text("Otimizar 5 builds")');
    await page.waitForSelector(`${c6} .sm-bar`, { timeout: 120000 });
    return n(await page.textContent(`${c6} .num`));
  };
  const semGolpe = await runC6();
  await page.click('[data-extra="char:c6b"] button[aria-label^="Mais"]');
  check('o dano adicionado tira o aviso e pede o lugar na rotação', (await warns()).length === 1 && (await page.locator('.sm-extra select').count()) === 1);
  check('mudar o dano da C6 não descarta a C0', (await page.locator(`${c6} .sm-bar`).count()) === 0 && (await page.textContent('.sm-conrows li[data-c="0"] .num')) === 'base');
  const comGolpe = await runC6();
  check('a C6 com o dano extra ganha mais', comGolpe > semGolpe, `${semGolpe} -> ${comGolpe}`);
  await page.screenshot({ path: path.join(OUT, 'simular-danos-extras.png'), fullPage: true });

  // ---- Salvar como novo time ----
  const top = (await rows())[0].weapon;
  await page.click(`button[aria-label="Salvar como novo time: ${top}"]`);
  const saved = `Comparação 1 · Mavuika · ${top}`;
  await page.waitForSelector('.dz-toast');
  check('o aviso diz o nome do time salvo e oferece abrir', (await page.textContent('.dz-toast')).includes(`Time salvo: ${saved}`) && (await page.locator('.dz-toast a:has-text("Abrir")').count()) === 1, await page.textContent('.dz-toast'));
  await page.goto(`${BASE}/vault`, { waitUntil: 'networkidle' });
  await page.waitForSelector(`.vt-card[data-name="${saved}"]`, { timeout: 30000 });
  check('o time salvo aparece nos Times e o original continua', (await page.locator('.vt-card[data-id="exemplo"]').count()) === 1);

  // ---- Cor do título dos cards ----
  const titleOf = () => page.$eval('.vt-card[data-id="exemplo"] .pc h1', (e) => getComputedStyle(e).color);
  await page.waitForSelector('.vt-card[data-id="exemplo"] .pc h1', { timeout: 30000 });
  const white = await titleOf();
  await page.click('button[aria-label="Configurações"]');
  await page.click('[aria-label="Cor do título dos cards"] button:has-text("Estilizado")');
  check('"Estilizado" pinta o título com a cor do elemento do 1º membro', (await titleOf()) === 'rgb(240, 138, 93)', `${white} -> ${await titleOf()}`);
  await page.goto(`${BASE}/projeto/exemplo`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.dz-subnav button.name');
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.dz-subnav button.name')).color === 'rgb(240, 138, 93)');
  check('o cabeçalho do time usa a mesma cor', true);

  await browser.close();
  console.log('\nProblemas de consola:', problems.length ? '\n' + problems.join('\n') : 'nenhum');
  console.log(`\n${results.filter(Boolean).length}/${results.length} verificações OK`);
  process.exit(results.every(Boolean) && problems.length === 0 ? 0 : 1);
})().catch((e) => { console.error('FALHOU', e); process.exit(2); });
