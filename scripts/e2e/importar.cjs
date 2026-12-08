/**
 * Redesign, importar/exportar e navegação: planilha .xlsx e .json no Vault, arquivo inválido, home, redirects das rotas antigas e Comparar.
 *   1) npm run build && npx vite preview --port 4173
 *   2) node scripts/e2e/importar.cjs
 */
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.E2E_URL || 'http://localhost:4173';
const CHANNEL = process.env.E2E_BROWSER || 'msedge';
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const XLSX_FILE = path.resolve(__dirname, '../../reference/Mavuika_Iansan_Combo2.xlsx');

const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${extra ? ' — ' + extra : ''}`); };

(async () => {
  const browser = await chromium.launch({ channel: CHANNEL, headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true })).newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/404/.test(m.text())) problems.push(`console.${m.type()}: ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message.slice(0, 200)}`));
  const settle = () => page.waitForTimeout(500);
  const names = () => page.$$eval('.vt-card', (e) => e.map((x) => x.getAttribute('data-name')));
  // O Vault só mostra os cards: as ações ficam nos menus (⋯ de cada card e "Importar e sincronizar" no topo).
  const openCardMenu = (card) => card.locator('button[aria-haspopup="menu"]').click();
  const pickCard = async (card, item) => { await openCardMenu(card); await card.getByRole('menuitem', { name: item, exact: true }).click(); };

  const dps = () => page.waitForSelector('[data-testid="team-dps"]', { timeout: 30000 }).then(() => page.textContent('[data-testid="team-dps"]'));

  // Home
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  check('a home é a hero: título, dois caminhos e o exemplo', /Cada número/.test(await page.textContent('.in-copy h1')) && (await page.locator('.in-path').count()) >= 2 && (await page.locator('.in-demo').count()) === 1);
  await page.click('.in-path:has-text("Abrir um time salvo")');
  await page.waitForSelector('.vt-card');
  check('"Abrir um time salvo" abre o Vault', page.url().endsWith('/vault'));
  await page.goto(`${BASE}/endereco-que-nao-existe`, { waitUntil: 'networkidle' });
  check('endereço desconhecido volta para a home', page.url() === `${BASE}/`, page.url());

  // Redirects das rotas antigas
  for (const [from, to] of [['/rotacao', '/vault'], ['/rotacao/exemplo', '/projeto/exemplo/rotacao'], ['/rotacao/exemplo/card', '/card/exemplo'], ['/rotacao/exemplo/recarga', '/projeto/exemplo/recarga']]) {
    await page.goto(`${BASE}${from}`, { waitUntil: 'networkidle' });
    check(`${from} redireciona para ${to}`, page.url() === `${BASE}${to}`, page.url());
  }

  await page.goto(`${BASE}/vault`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.vt-card');
  await page.waitForTimeout(1500);

  // Importa um time exportado (a planilha .xlsx saiu da tela de Times)
  const [dl0] = await Promise.all([page.waitForEvent('download'), pickCard(page.locator('.vt-card[data-id="exemplo"]'), 'Exportar')]);
  const file0 = path.join(OUT, 'exemplo.json');
  await dl0.saveAs(file0);
  await page.setInputFiles('input[aria-label="Escolher projeto"]', file0);
  await page.waitForURL(/\/projeto\/(?!exemplo)[^/]+$/, { timeout: 30000 });
  await page.waitForSelector('[data-testid="team-dps"]', { timeout: 30000 });
  check('importar o time exportado abre o projeto com DPS 152.153', (await page.textContent('[data-testid="team-dps"]')) === '152.153');
  const importedUrl = page.url();

  await page.click('.dz-nav a:has-text("Times")'); await page.waitForSelector('.vt-card');
  check('o projeto importado aparece no Vault', (await names()).length === 2, (await names()).join(' | '));
  await pickCard(page.locator('.vt-card:not([data-id="exemplo"])'), 'Renomear');
  await page.fill('input[aria-label="Novo nome do time"]', 'Mavuika_Iansan_Combo2');
  await page.keyboard.press('Enter'); await settle();

  // Renomear + exportar + reimportar
  await pickCard(page.locator('.vt-card[data-name="Mavuika_Iansan_Combo2"]'), 'Renomear');
  await page.fill('input[aria-label="Novo nome do time"]', 'Minha rotação');
  await page.keyboard.press('Enter'); await settle();
  check('renomear', (await names()).includes('Minha rotação'), (await names()).join(' | '));
  const [download] = await Promise.all([page.waitForEvent('download'), pickCard(page.locator('.vt-card[data-name="Minha rotação"]'), 'Exportar')]);
  const file = path.join(OUT, 'exportado.json');
  await download.saveAs(file);
  check('exportar baixa um .astralys.json', /\.astralys\.json$/.test(download.suggestedFilename()), download.suggestedFilename());
  await page.setInputFiles('input[aria-label="Escolher projeto"]', file);
  await page.waitForURL(/\/projeto\/(?!exemplo)[^/]+$/, { timeout: 30000 });
  await page.waitForSelector('[data-testid="team-dps"]', { timeout: 30000 });
  check('reimportar o JSON reproduz o mesmo DPS', (await page.textContent('[data-testid="team-dps"]')) === '152.153');

  // Inválido
  await page.goto(`${BASE}/vault`, { waitUntil: 'networkidle' }); await page.waitForSelector('.vt-card');
  const bad = path.join(OUT, 'invalido.json');
  fs.writeFileSync(bad, '{ não é json');
  await page.setInputFiles('input[aria-label="Escolher projeto"]', bad); await settle();
  check('arquivo inválido mostra um erro claro', /JSON válido/.test(await page.$eval('[role="alert"]', (e) => e.textContent).catch(() => '')));

  await page.goto(importedUrl, { waitUntil: 'networkidle' });
  check('o projeto importado reabre pelo endereço', (await page.textContent('[data-testid="team-dps"]')) === '152.153');

  // Simular: abas e link antigo
  await page.goto(`${BASE}/comparar?a=exemplo&b=exemplo`, { waitUntil: 'networkidle' });
  check('/comparar redireciona para /simular/times com a query', page.url() === `${BASE}/simular/times?a=exemplo&b=exemplo`, page.url());
  await page.click('.dz-subnav a:has-text("Simular builds")');
  await page.waitForSelector('h1:has-text("Simular builds")');
  check('a aba Simular builds abre /simular', page.url() === `${BASE}/simular`, page.url());
  await page.click('.dz-subnav a:has-text("Comparar times")');
  await page.waitForSelector('h1:has-text("Comparar times")');
  check('a aba Comparar times abre /simular/times', page.url() === `${BASE}/simular/times`, page.url());
  for (const w of [1366, 1600]) {
    await page.setViewportSize({ width: w, height: 800 });
    for (const [url, name] of [['/simular', 'simular'], ['/simular/times?a=exemplo&b=exemplo', 'simular-times']]) {
      await page.goto(`${BASE}${url}`, { waitUntil: 'networkidle' });
      if (name === 'simular-times') await page.waitForSelector('.pc-cmp', { timeout: 30000 });
      await page.screenshot({ path: path.join(OUT, `${name}-${w}.png`) });
    }
  }
  await page.setViewportSize({ width: 1440, height: 1000 });

  // Comparar
  await page.goto(`${BASE}/simular/times?a=exemplo`, { waitUntil: 'networkidle' });
  check('Comparar sem B pede os dois times', /Escolha o time A e o time B/.test(await page.textContent('.dz-page')));
  const options = await page.$$eval('select[aria-label="Time B"] option', (o) => o.map((x) => x.value).filter(Boolean));
  await page.selectOption('select[aria-label="Time B"]', options.find((v) => v !== 'exemplo')); await settle();
  await page.waitForSelector('.pc-cmp', { timeout: 30000 });
  check('Comparar mostra o card 16:9 com os dois times', (await page.locator('.pc-cmp .cc-side').count()) === 2 && (await page.locator('.cc-bar').count()) > 0, await page.textContent('.cc-verdict'));
  await page.screenshot({ path: path.join(OUT, 'r-comparar.png'), fullPage: true });

  await page.setViewportSize({ width: 390, height: 900 }); await page.waitForTimeout(400);
  check('Comparar no celular sem rolagem horizontal da página', !(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)));
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  check('home no celular sem rolagem horizontal da página', !(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)));
  await page.screenshot({ path: path.join(OUT, 'r-inicio-mobile.png'), fullPage: true });

  await browser.close();
  console.log('\nProblemas de consola:', problems.length ? '\n' + problems.join('\n') : 'nenhum');
  console.log(`\n${results.filter(Boolean).length}/${results.length} verificações OK`);
  process.exit(results.every(Boolean) && problems.length === 0 ? 0 : 1);
})().catch((e) => { console.error('FALHOU', e); process.exit(2); });
