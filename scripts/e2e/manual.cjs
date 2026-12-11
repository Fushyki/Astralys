/**
 * Alvo "Manual" da aba Otimizar: KQM (otimizado) <-> Manual, 5 peças geradas, edição de uma peça (não vai para o inventário).
 *   1) npm run build && npx vite preview --port 4173
 *   2) node scripts/e2e/manual.cjs
 */
const { chromium } = require('playwright-core');
const path = require('path');
const fs = require('fs');
const BASE = process.env.E2E_URL || 'http://localhost:4173';
const OUT = path.join(__dirname, 'out');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (name, ok, extra = '') => { results.push(ok); console.log(`${ok ? 'OK  ' : 'FALHA'} ${name}${extra ? ' — ' + extra : ''}`); };

(async () => {
  const browser = await chromium.launch({ channel: process.env.E2E_BROWSER || 'msedge', headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message.slice(0, 200)));
  await page.goto(`${BASE}/inventario`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.goto(`${BASE}/projeto/exemplo/personagem/Mavuika?aba=otimizar`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.ot');
  await page.waitForSelector('.ot-pieces > li');
  check('sem inventário o build manual já aparece', (await page.locator('.ot-pieces > li').count()) === 5);
  await page.goto(`${BASE}/inventario`, { waitUntil: 'networkidle' });
  await page.setInputFiles('input[type=file]', path.join(__dirname, 'fixtures', 'otimizador.good.json'));
  await page.click('.inv-preview .dz-btn.gold');
  await page.waitForSelector('.inv-grid .inv-art');
  const n0 = await page.locator('.inv-grid .inv-art').count();
  await page.goto(`${BASE}/projeto/exemplo/personagem/Mavuika?aba=otimizar`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.ot-top');
  await page.click('.ot-seg[aria-label="Dano de"] button:has-text("Manual")');
  await page.waitForSelector('.ot-pieces > li');
  check('o build já mostra as 5 peças e os dois botões de otimizar', (await page.locator('.ot-pieces > li').count()) === 5 && (await page.locator('button:has-text("Otimizado KQM")').count()) === 1 && (await page.locator('button:has-text("Otimizado Comum")').count()) === 1);
  check('KQM mostra a tabela Status, Procs e Valor', (await page.locator('.ot-mtable thead th').allTextContents()).join('|') === 'Status|Procs|Valor|Status|Procs|Valor' && (await page.locator('.ot-mtable tbody tr').count()) >= 3);
  await page.screenshot({ path: path.join(OUT, 'manual-kqm.png'), fullPage: true });
  // Ida e volta: o total de procs da tabela muda conforme o botão.
  const total = async () => (await page.locator('.ot-mtable tfoot td').first().textContent()).replace(/s+/g, ' ').trim();
  const seen = [];
  for (const name of ['Otimizado Comum', 'Otimizado KQM', 'Otimizado Comum']) {
    await page.click(`button:has-text("${name}")`);
    await page.waitForTimeout(1500);
    seen.push(await total());
  }
  check('Comum, KQM e Comum de novo: 45, 40 e 45 procs', seen.join(';') === '45 / 45;40 / 45;45 / 45', seen.join(';'));
  const names = () => page.$$eval('.ot-mtable tbody th', (e) => e.map((x) => x.textContent).join(','));
  check('a tabela tem ordem fixa, não pela quantidade de procs', (await names()) === 'Dano Crítico,Taxa Crítica,Proficiência,ATK%,Recarga,HP%,DEF%,ATK,HP,DEF', await names());
  await page.screenshot({ path: path.join(OUT, 'manual-comum.png'), fullPage: true });
  await page.waitForSelector('.ot-pieces > li');
  check('geram-se 5 peças', (await page.locator('.ot-pieces > li .ot-art').count()) === 5 || (await page.locator('.ot-pieces > li').count()) === 5);
  await page.waitForTimeout(900); // salvamento automático (400 ms)
  await page.reload({ waitUntil: 'networkidle' });
  check('as peças manuais sobrevivem a reabrir o projeto', (await page.locator('.ot-pieces > li').count()) === 5);
  const crit = page.locator('input[aria-label="Procs de Taxa Crítica"]');
  await crit.fill('3'); await page.waitForTimeout(300);
  check('digitar procs não muda a ordem', (await names()) === 'Dano Crítico,Taxa Crítica,Proficiência,ATK%,Recarga,HP%,DEF%,ATK,HP,DEF');
  check('digitar os procs refaz as peças (Taxa Crítica = 3)', (await crit.inputValue()) === '3' && (await page.locator('.ot-pieces > li').count()) === 5);
  await page.locator('.ot-pieces > li').nth(2).locator('button:has-text("Editar")').click();
  await page.waitForSelector('.dz-dialog.aa');
  check('abre o formulário sem a opção de inventário', (await page.locator('.dz-dialog.aa button:has-text("Salvar e adicionar outro")').count()) === 0);
  await page.screenshot({ path: path.join(OUT, 'manual-form.png') });
  await page.click('.dz-dialog.aa button:has-text("Usar")');
  check('peça devolvida ao build', (await page.locator('.ot-pieces > li').count()) === 5);
  await page.goto(`${BASE}/inventario`, { waitUntil: 'networkidle' });
  check('nada foi salvo no inventário', (await page.locator('.inv-grid .inv-art').count()) === n0);
  await page.goto(`${BASE}/projeto/exemplo/personagem/Mavuika?aba=otimizar`, { waitUntil: 'networkidle' });
  await page.waitForSelector('.ot-pieces > li');
  await page.screenshot({ path: path.join(OUT, 'manual.png'), fullPage: true });
  await page.click('button:has-text("Otimizado KQM")');
  check('sem erros de página', problems.length === 0, problems.join(' | '));
  await browser.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})();
