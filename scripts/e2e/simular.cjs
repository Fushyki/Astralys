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
  check('sem nada escolhido, abre no passo "Pelo personagem"', (await page.locator('.sm-step').count()) === 1 && (await page.locator('.sm-members').count()) === 0);

  await page.fill('input[aria-label="Buscar personagem"]', 'mavu');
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
  await page.waitForSelector('[aria-label="De onde vem o time"]');
  const tab = page.locator('[aria-label="De onde vem o time"] button:has-text("Comunidade")');
  if (await tab.isDisabled()) {
    check('sem servidor, a aba Comunidade fica desligada e avisa', /precisa do servidor do Astralys/.test(await page.textContent('.dz-page')));
  } else {
    await tab.click();
    await page.waitForSelector('ul[aria-label="Times da Comunidade"] .sm-team');
    const com = await teamNames('Times da Comunidade');
    check('Comunidade lista só times com o personagem', com.join() === 'Time publicado', com.join(' | '));
    const sub = await page.textContent('ul[aria-label="Times da Comunidade"] small');
    check('o cartão mostra autor, DPS e versão', /por kaito/.test(sub) && /DPS/.test(sub) && /7\.2/.test(sub), sub);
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

  await browser.close();
  console.log('\nProblemas de consola:', problems.length ? '\n' + problems.join('\n') : 'nenhum');
  console.log(`\n${results.filter(Boolean).length}/${results.length} verificações OK`);
  process.exit(results.every(Boolean) && problems.length === 0 ? 0 : 1);
})().catch((e) => { console.error('FALHOU', e); process.exit(2); });
