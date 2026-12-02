/**
 * Importar pelo UID (Enka.Network, a fonte do akasha.cv): o backend é simulado com a vitrine de teste.
 * O UID aparece em dois lugares: Inventário (a vitrine inteira vai para a base) e a página do personagem (o build real dele).
 * Precisa do build com a API ligada:
 *   1) VITE_API_URL=http://localhost:8000 npx vite build --outDir dist-conta && npx vite preview --outDir dist-conta --port 4174
 *   2) node scripts/e2e/uid.cjs
 */
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.E2E_URL || 'http://localhost:4174';
const CHANNEL = process.env.E2E_BROWSER || 'msedge';
const OUT = path.join(__dirname, 'out');
const VITRINE = fs.readFileSync(path.join(__dirname, '..', '..', 'tests', 'fixtures', 'enka-vitrine.json'), 'utf8');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${extra ? ' — ' + extra : ''}`); };

(async () => {
  const browser = await chromium.launch({ channel: CHANNEL, headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/status of [45][0-9][0-9]|404/.test(m.text())) problems.push(`console.${m.type()}: ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message.slice(0, 200)}`));
  const settle = (ms = 700) => page.waitForTimeout(ms);

  const asked = [];
  await page.route('**/enka/*', async (route) => {
    const uid = route.request().url().split('/enka/')[1];
    asked.push(uid);
    const cors = { 'access-control-allow-origin': '*' };
    if (uid === '100000404') return route.fulfill({ status: 404, contentType: 'application/json', headers: cors, body: JSON.stringify({ detail: 'Esse UID não existe no Enka.Network.' }) });
    return route.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: VITRINE });
  });

  // Início: o atalho "Importar o meu build" existe com servidor e leva ao /novo
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  check('o início oferece "Importar o meu build" quando há servidor', (await page.locator('.in-path:has-text("Importar o meu build")').count()) === 1);

  // Inventário: campo validado, erro do servidor e a vitrine inteira na base
  await page.goto(`${BASE}/inventario`, { waitUntil: 'networkidle' });
  check('o Inventário oferece buscar pelo UID', (await page.locator('input[aria-label="UID do jogo"]').count()) === 1);
  check('o botão fica desligado até o UID ter 9 números', await page.isDisabled('button:has-text("Buscar pelo UID")'));
  await page.fill('input[aria-label="UID do jogo"]', 'abc12');
  check('só números entram no campo', (await page.inputValue('input[aria-label="UID do jogo"]')) === '12');
  await page.fill('input[aria-label="UID do jogo"]', '100000404');
  await page.click('button:has-text("Buscar pelo UID")');
  await page.waitForSelector('.dz-error');
  check('UID inexistente mostra o erro do servidor', /não existe/.test(await page.textContent('.dz-error')), (await page.textContent('.dz-error')).trim());
  await page.fill('input[aria-label="UID do jogo"]', '100000001');
  await page.press('input[aria-label="UID do jogo"]', 'Enter');
  await page.waitForSelector('.inv-imp .note');
  const note = await page.textContent('.inv-imp .note');
  check('Enter busca e a vitrine entra na base', /2 personagens da vitrine \(Amber, Bennett\)/.test(note), note.trim().slice(0, 120));
  check('a base ganha as 10 peças e as 2 armas', /10\s*artefatos/.test((await page.textContent('.inv-imp .now')).replace(/\s+/g, ' ')) && /2\s*armas/.test(await page.textContent('.inv-imp .now')), (await page.textContent('.inv-imp .now')).trim());

  // Time novo: o personagem entra sem nada, o UID traz o build real e ele vale no cálculo
  await page.goto(`${BASE}/novo?origem=uid`, { waitUntil: 'networkidle' });
  check('vindo de "Importar o meu build", o /novo explica onde importar', /Importar pelo UID/.test(await page.textContent('main')));
  await page.waitForSelector('.eq-add:not([disabled])');
  await page.click('.eq-add >> nth=0');
  await page.waitForSelector('.dz-dialog');
  await page.fill('.dz-dialog input[type="search"]', 'Bennett');
  await page.click('.dz-dialog .pick:has(.n:text-is("Bennett"))');
  await page.waitForURL(/\/projeto\/(?!exemplo)[^/]+$/);
  await page.waitForSelector('.eq-card');
  const url = page.url();
  check('o time nasce sem arma e sem artefatos', /Sem arma/.test(await page.getAttribute('.eq-tile.weapon', 'aria-label')) && /Sem artefatos/.test(await page.getAttribute('.eq-pieces', 'aria-label')));

  await page.goto(`${url}/personagem/Bennett`, { waitUntil: 'networkidle' }); await settle(1500);
  check('a página do personagem oferece "Importar pelo UID"', (await page.locator('button:has-text("Importar pelo UID")').count()) === 1);
  await page.click('button:has-text("Importar pelo UID")');
  await page.fill('.dz-dialog input[aria-label="UID do jogo"]', '');
  check('o botão Importar fica desligado sem UID', await page.isDisabled('.dz-dialog button:has-text("Importar")'));
  await page.fill('.dz-dialog input[aria-label="UID do jogo"]', '100000001');
  await page.click('.dz-dialog button:has-text("Importar")');
  await page.waitForSelector('.dz-dialog [role="status"]');
  const status = await page.textContent('.dz-dialog [role="status"]');
  check('diz o que veio (arma, constelação e 5 peças)', /Build real de Bennett importado de Jogador de teste: Freedom-Sworn, C6, 5 peças/.test(status), status.trim().slice(0, 140));
  check('o servidor recebeu o UID certo', asked.includes('100000001'));
  await page.click('.dz-dialog button:has-text("Fechar")');
  await settle(1500);
  check('a arma real é a Freedom-Sworn', /Freedom-Sworn/.test(await page.textContent('.pcard.weapon')), (await page.textContent('.pcard.weapon')).replace(/\s+/g, ' ').slice(0, 80));
  check('as 5 peças são as dele, sem posição vazia', (await page.locator('.pcard:not(.weapon)').count()) === 5 && !/Sem peça/.test(await page.textContent('.pc-gear')));
  check('o set é o Noblesse Oblige', /Noblesse Oblige/.test(await page.textContent('main')));
  check('sem o aviso de "Sem artefatos"', !/Sem artefatos/.test(await page.textContent('main')));

  await page.reload({ waitUntil: 'networkidle' }); await settle(1500);
  check('depois de recarregar, as peças continuam (a base do time guardou)', (await page.locator('.pcard:not(.weapon)').count()) === 5 && /Freedom-Sworn/.test(await page.textContent('.pcard.weapon')));
  await page.goto(url, { waitUntil: 'networkidle' }); await settle(1500);
  check('a Equipe mostra a arma e as peças reais', /Freedom-Sworn/.test(await page.getAttribute('.eq-tile.weapon', 'aria-label')) && !/sem artefatos/i.test(await page.getAttribute('.eq-pieces', 'aria-label')), await page.getAttribute('.eq-pieces', 'aria-label'));

  // Quem não está na vitrine e o UID lembrado
  await page.goBack(); await settle();
  await page.goto(`${BASE}/novo`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.eq-add:not([disabled])');
  await page.click('.eq-add >> nth=0');
  await page.fill('.dz-dialog input[type="search"]', 'Citlali');
  await page.click('.dz-dialog .pick:has(.n:text-is("Citlali"))');
  await page.waitForURL(/\/projeto\/(?!exemplo)[^/]+$/);
  await page.goto(`${page.url()}/personagem/Citlali`, { waitUntil: 'networkidle' }); await settle(1500);
  await page.click('button:has-text("Importar pelo UID")');
  check('o UID fica lembrado', (await page.inputValue('.dz-dialog input[aria-label="UID do jogo"]')) === '100000001');
  await page.click('.dz-dialog button:has-text("Importar")');
  await page.waitForSelector('.dz-dialog .dz-error');
  const err = await page.textContent('.dz-dialog .dz-error');
  check('personagem fora da vitrine explica e lista quem está', /Citlali não está/.test(err) && /Amber, Bennett/.test(err), err.trim().slice(0, 140));

  await page.screenshot({ path: path.join(OUT, 'uid-personagem.png'), fullPage: true });
  await page.setViewportSize({ width: 390, height: 900 }); await settle(400);
  check('celular sem rolagem horizontal da página', !(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)));

  await browser.close();
  console.log('\nProblemas de consola:', problems.length ? '\n' + problems.join('\n') : 'nenhum');
  console.log(`\n${results.filter(Boolean).length}/${results.length} verificações OK`);
  process.exit(results.every(Boolean) && problems.length === 0 ? 0 : 1);
})().catch((e) => { console.error('FALHOU', e); process.exit(2); });
