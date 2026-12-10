/**
 * Card no estilo Faixa (/card/:id) e o Ranking (/card/ranking): opções, tamanho das imagens baixadas e screenshots.
 *   1) npm run build && npx vite preview --port 4173
 *   2) node scripts/e2e/faixa.cjs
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
const pngSize = (file) => { const b = fs.readFileSync(file); return `${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`; };

(async () => {
  const browser = await chromium.launch({ channel: CHANNEL, headless: true });
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true })).newPage();
  const problems = [];
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/404/.test(m.text())) problems.push(`console.${m.type()}: ${m.text().slice(0, 200)}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message.slice(0, 200)}`));
  const settle = () => page.waitForTimeout(600);
  const count = (s) => page.locator(s).count();
  const download = async (name) => {
    const [d] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.click('button:has-text("Baixar PNG")')]);
    const file = path.join(OUT, name);
    await d.saveAs(file);
    return pngSize(file);
  };
  const imagesLoaded = (sel) => page.waitForFunction((s) => [...document.querySelectorAll(s)].every((i) => i.complete), sel, { timeout: 30000 }).catch(() => {});

  await page.goto(`${BASE}/card/exemplo`, { waitUntil: 'networkidle' });
  await page.evaluate(() => localStorage.clear());
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('.pc');
  await page.click('.cd-form .dz-seg button:has-text("Faixa")');
  await page.waitForSelector('.bd-export'); await settle();

  const text = () => page.textContent('.bd-export');
  check('a Faixa mostra DPS 152.153, DPR 2,66 mi e o set', /152\.153/.test(await text()) && /2,66 mi/.test(await text()) && /Obsidian Codex 4p/.test(await text()));
  check('o destaque padrão é quem dá mais dano (Mavuika), com 3 retratos', (await page.textContent('.bd-name')) === 'Mavuika' && (await count('.bd-mate')) === 3);
  check('a arma aparece no destaque e nos 3 suportes, com R{n}', (await count('.bd-weapon')) === 4 && (await page.locator('.bd-weapon b').allTextContents()).every((t) => /^R[1-5]$/.test(t)));
  const box = await page.locator('.bd-portrait').first().evaluate((e) => { const w = e.querySelector('.bd-weapon'); return [e.offsetWidth, e.offsetHeight, w.offsetWidth, w.offsetHeight, getComputedStyle(w).right, getComputedStyle(w).bottom].join(' '); });
  check('retrato 64×80 e ícone 30×30 saindo 6 px', box === '64 80 30 30 -6px -6px', box);
  check('posição 1 por padrão', (await page.textContent('.bd-pos')) === '1º');
  await imagesLoaded('.bd-export img');
  await page.screenshot({ path: path.join(OUT, 'faixa-tela.png'), fullPage: true });
  const size = await download('faixa.png');
  check('Baixar PNG da Faixa sai 1080×280', size === '1080x280', size);

  await page.fill('.cd-pos input', '12');
  check('a posição muda', (await page.textContent('.bd-pos')) === '12º');
  await page.click('.cd-leads button:has-text("Citlali")'); await settle();
  check('trocar o destaque muda o nome e o elemento', (await page.textContent('.bd-name')) === 'Citlali' && (await page.textContent('.bd-element')) === 'CRYO');
  await page.click('.cd-form .dz-seg button:has-text("Noite")'); await settle();
  check('o fundo Noite troca a cor da arte', (await page.locator('.bd-art').evaluate((e) => getComputedStyle(e).backgroundColor)) === 'rgb(15, 21, 50)');
  for (const label of ['Número de posição', 'Armas com refinamento', 'Set de artefatos', 'Dano por rotação']) await page.uncheck(`.cd-form label:has-text("${label}") input`);
  await settle();
  check('desligar esconde posição, armas, set e DPR', (await count('.bd-pos')) + (await count('.bd-weapon')) + (await count('.bd-set')) + (await count('.bd-dpr')) === 0);
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('.bd-export');
  check('as opções sobrevivem ao recarregar', (await page.textContent('.bd-name')) === 'Citlali' && (await count('.bd-pos')) === 0);

  // Ranking: o exemplo e mais 6 cópias dele (7 times; entram 5 por padrão)
  await page.evaluate(() => {
    const raw = JSON.parse(localStorage.getItem('astralys:projeto:exemplo'));
    raw.meta.card = {};
    localStorage.setItem('astralys:projeto:exemplo', JSON.stringify(raw));
    for (let i = 1; i <= 6; i++) localStorage.setItem(`astralys:projeto:copia${i}`, JSON.stringify({ ...raw, id: `copia${i}`, name: `Time ${i}` }));
  });
  await page.reload({ waitUntil: 'networkidle' }); await page.waitForSelector('.pc');
  await page.click('.cd-form .dz-seg button:has-text("Ranking")');
  await page.waitForURL(/\/card\/ranking/);
  await page.waitForFunction(() => document.querySelectorAll('.cd-teams input:disabled').length === 0 && document.querySelectorAll('.bd-ranking .bd').length === 5, null, { timeout: 60000 });
  const dims = () => page.locator('.bd-ranking').evaluate((e) => `${parseInt(e.style.width)}x${parseInt(e.style.height)}`);
  check('abre com os 5 primeiros em 1080×1350', (await count('.cd-teams input:checked')) === 5 && (await dims()) === '1080x1350');
  check('posições na ordem', (await page.locator('.bd-ranking .bd-pos').allTextContents()).join() === '1º,2º,3º,4º,5º');
  const body = await page.textContent('.bd-ranking');
  check('título, regras e legenda', /Top 5 equipes/i.test(body) && /Talentos/.test(body) && /Nv 90 vs inimigo/.test(body) && /DPR = dano por rotação · DPS = dano por segundo/.test(body));
  await page.fill('.cd-form input[placeholder^="Aparece"]', 'Davi');
  check('rodapé com o apelido', /Cálculos por Davi/.test(await page.textContent('.bd-ranking footer')));
  await imagesLoaded('.bd-ranking img');
  await page.screenshot({ path: path.join(OUT, 'ranking-tela.png'), fullPage: true });
  const five = await download('ranking-5.png');
  check('Baixar PNG do Ranking sai 1080×1350', five === '1080x1350', five);

  await page.locator('.cd-teams input:not(:checked)').first().check();
  await page.locator('.cd-teams input:not(:checked)').first().check();
  await settle();
  check('com 7 times a altura cresce 214 px por faixa', (await dims()) === '1080x1778', await dims());
  const seven = await download('ranking-7.png');
  check('a imagem de 7 times sai 1080×1778', seven === '1080x1778', seven);

  // Engrenagem: "Card dos times" = Ranking mostra a tela Times em faixas, do maior DPS para o menor
  await page.click('button[aria-label="Configurações"]');
  await page.click('.dz-settings button:has-text("Ranking")');
  await page.keyboard.press('Escape');
  await page.goto(`${BASE}/vault`, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.querySelectorAll('.vt-card .bd').length === 7, null, { timeout: 60000 });
  check('a tela Times mostra os 7 times em faixas numeradas', (await page.locator('.vt-card .bd-pos').allTextContents()).join() === '1º,2º,3º,4º,5º,6º,7º' && (await count('.vt-card .pc')) === 0);
  check('o nome do set e os nomes dos suportes aparecem', await page.locator('.vt-card .bd').first().evaluate((e) => [...e.querySelectorAll('.bd-set .nm, .bd-mate > span')].every((x) => x.offsetHeight >= 12)));
  await imagesLoaded('.vt-card img');
  await page.screenshot({ path: path.join(OUT, 'ranking-times.png') });

  await page.setViewportSize({ width: 390, height: 900 }); await settle();
  check('Times em Ranking no celular sem rolagem horizontal', !(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1)));
  await page.goto(`${BASE}/card/ranking`, { waitUntil: 'networkidle' }); await page.waitForSelector('.bd-ranking'); await settle();
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  check('Ranking no celular sem rolagem horizontal', !(await wide()));
  await page.goto(`${BASE}/card/exemplo`, { waitUntil: 'networkidle' });
  await page.click('.cd-form .dz-seg button:has-text("Faixa")'); await page.waitForSelector('.bd-export'); await settle();
  check('Faixa no celular sem rolagem horizontal', !(await wide()));
  await page.screenshot({ path: path.join(OUT, 'faixa-celular.png'), fullPage: true });

  await browser.close();
  console.log('\nProblemas de consola:', problems.length ? '\n' + problems.join('\n') : 'nenhum');
  console.log(`\n${results.filter(Boolean).length}/${results.length} verificações OK`);
  process.exit(results.every(Boolean) && problems.length === 0 ? 0 : 1);
})().catch((e) => { console.error('FALHOU', e); process.exit(2); });
