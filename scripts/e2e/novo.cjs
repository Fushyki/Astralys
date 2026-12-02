/**
 * Montar um time (/novo): quatro vagas vazias, o time nasce na primeira escolha e as outras vagas se completam na Equipe.
 *   1) npm run build && npx vite preview --port 4173
 *   2) node scripts/e2e/novo.cjs
 */
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');

const BASE = process.env.E2E_URL || 'http://localhost:4173';
const CHANNEL = process.env.E2E_BROWSER || 'msedge';
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${extra ? ' — ' + extra : ''}`); };

(async () => {
  const browser = await chromium.launch({ channel: CHANNEL, headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 1000 } })).newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/404/.test(m.text())) problems.push(`console.${m.type()}: ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message.slice(0, 200)}`));

  const pickCharacter = async (button, name) => {
    await button.click();
    await page.waitForSelector('.dz-dialog');
    await page.fill('.dz-dialog input[type="search"]', name);
    await page.click(`.dz-dialog .pick:has(.n:text-is("${name}"))`);
    await page.waitForSelector('.dz-dialog', { state: 'detached' });
  };
  const dps = async () => {
    await page.waitForFunction(() => /[1-9]/.test(document.querySelector('.eq-hero .big')?.textContent ?? ''), null, { timeout: 30000 });
    return Number((await page.textContent('.eq-hero .big')).replace(/\D/g, ''));
  };

  // Início: os caminhos
  await page.goto(`${BASE}/`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  const paths = await page.$$eval('.in-path b', (e) => e.map((x) => x.textContent));
  check('o início tem os caminhos "Montar um time" e "Abrir um time salvo"', paths.includes('Montar um time') && paths.includes('Abrir um time salvo'), paths.join(' | '));
  check('sem servidor, "Importar o meu build" não aparece', !paths.includes('Importar o meu build'));
  await page.click('.in-path:has-text("Montar um time")');
  await page.waitForURL('**/novo');

  // /novo: 4 vagas, sem passos nem botão Continuar
  await page.waitForSelector('.eq-add:not([disabled])');
  check('quatro vagas vazias, todas liberadas', (await page.locator('.eq-add:not([disabled])').count()) === 4);
  check('sem passos nem "Continuar"', (await page.locator('.nt-steps').count()) === 0 && (await page.locator('button:has-text("Continuar")').count()) === 0);

  // Um personagem: o time nasce e a Equipe abre (escolha da vaga + escolha do personagem = 2 cliques)
  await pickCharacter(page.locator('.eq-add').first(), 'Hu Tao');
  await page.waitForURL(/\/projeto\/(?!exemplo)[^/]+$/);
  await page.waitForSelector('.eq-card');
  const id = page.url().split('/projeto/')[1];
  check('a Equipe abre com o personagem e 3 vagas vazias', (await page.locator('.eq-card').count()) === 1 && (await page.locator('.eq-add').count()) === 3);
  check('sem arma e sem artefatos', /Sem arma/.test(await page.getAttribute('.eq-tile.weapon', 'aria-label')) && /Sem artefatos/.test(await page.getAttribute('.eq-pieces', 'aria-label')));
  check('a rotação já tem E e Q e dá DPS maior que zero', (await dps()) > 0 && /2 golpes/.test(await page.textContent('main')));
  await page.screenshot({ path: path.join(OUT, 'r-novo-equipe.png'), fullPage: true });

  // Completa as vagas na Equipe: cada um traz E e Q e o nome acompanha
  await pickCharacter(page.locator('.eq-add').first(), 'Xingqiu');
  await page.waitForFunction(() => document.querySelectorAll('.eq-card').length === 2);
  // O motor recalcula no worker: o texto de golpes chega um instante depois da vaga.
  const golpes = (n) => page.waitForFunction((x) => new RegExp(`${x} golpes`).test(document.querySelector('main')?.textContent ?? ''), n, { timeout: 15000 }).then(() => true, () => false);
  check('o segundo personagem entra com E e Q', await golpes(4),(await page.textContent('.eq-hero')).replace(/\s+/g, ' ').slice(0, 120));
  await pickCharacter(page.locator('.eq-add').first(), 'Yelan');
  await pickCharacter(page.locator('.eq-add').first(), 'Zhongli');
  await page.waitForFunction(() => document.querySelectorAll('.eq-card').length === 4);
  check('os 4 personagens e 8 golpes', await golpes(8));
  check('o nome do time acompanha os personagens', /Hu Tao · Xingqiu · Yelan · Zhongli/.test(await page.textContent('.dz-pagehead .lbl')), (await page.textContent('.dz-pagehead .lbl')).trim());
  await page.keyboard.press('Control+z'); await page.waitForTimeout(800);
  check('Ctrl+Z desfaz a entrada inteira (personagem, nome e golpes) de uma vez', (await page.locator('.eq-card').count()) === 3 && (await golpes(6)) &&!/Zhongli/.test(await page.textContent('.dz-pagehead .lbl')));

  // Time com 1 personagem e rotação vazia: todas as telas abrem
  await page.goto(`${BASE}/novo`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.eq-add:not([disabled])');
  await pickCharacter(page.locator('.eq-add').first(), 'Citlali');
  await page.waitForURL(/\/projeto\/(?!exemplo)[^/]+$/); await page.waitForSelector('.eq-card');
  const solo = page.url().split('/projeto/')[1];
  const telas = [['Equipe', ''], ['Personagem', '/personagem/Citlali'], ['Rotação', '/rotacao'], ['Armas', '/armas'], ['Recarga', '/recarga']];
  for (const [label, p] of telas) {
    await page.goto(`${BASE}/projeto/${solo}${p}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(900);
    const text = await page.textContent('body');
    check(`projeto de um personagem abre a tela ${label} sem quebrar`, text.length > 200 && !/Cannot read|Something went wrong/.test(text), `${text.length} caracteres`);
  }

  // Vault: "Novo time" leva às vagas
  await page.goto(`${BASE}/vault`, { waitUntil: 'networkidle' });
  await page.click('button[aria-label="Adicionar time"]'); await page.click('.vt-opt:has-text("Novo time")');
  await page.waitForURL('**/novo');
  await page.waitForSelector('.eq-add');
  check('"Novo time" do Vault abre as vagas', (await page.locator('.eq-add').count()) === 4);

  await page.setViewportSize({ width: 390, height: 900 }); await page.waitForTimeout(400);
  check('celular sem rolagem horizontal da página', !(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)));
  await page.screenshot({ path: path.join(OUT, 'r-novo-mobile.png'), fullPage: true });

  await browser.close();
  console.log('\nProblemas de consola:', problems.length ? '\n' + problems.join('\n') : 'nenhum');
  console.log(`\n${results.filter(Boolean).length}/${results.length} verificações OK`);
  process.exit(results.every(Boolean) && problems.length === 0 ? 0 : 1);
})().catch((e) => { console.error('FALHOU', e); process.exit(2); });
