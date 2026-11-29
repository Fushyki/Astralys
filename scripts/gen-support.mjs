/**
 * Cura e escudo por personagem, a partir da extração do Genshin Optimizer (MIT, ver THIRD_PARTY_NOTICES.md).
 * Cada fórmula do GO é linear nos stats: aqui ela é avaliada com um stat de cada vez para tirar os coeficientes por nível.
 *   node scripts/gen-support.mjs <pasta go-extraction/dados>
 * Saída: src/effects/support.json (editável; cada entrada guarda o id do nó do GO).
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const DIR = path.resolve(process.argv[2] ?? '../go-extraction/dados', 'personagens');
const OUT = path.resolve('src/effects/support.json');

const NAMES = {
  Healing: 'Cura', 'Seamless Shield DMG Absorption': 'Escudo Impenetrável', 'Seamless Shield Healing': 'Cura do Escudo Impenetrável',
  'Gossamer Sprite: Splice Healing': 'Cura do Espírito de Gaze: Emenda', 'HP Regeneration Per Hit': 'Cura por acerto', 'Continuous Regeneration': 'Cura contínua',
  Regeneration: 'Cura', 'Shield DMG Absorption': 'Escudo', 'Continuous Regeneration Per Sec': 'Cura por segundo', 'Cast Healing': 'Cura ao lançar',
  'Kamera Continuous Regeneration': 'Cura contínua da câmera', 'HP Regeneration Over Time': 'Cura contínua', 'Shield of Sacred Favor DMG Absorption': 'Escudo da Graça',
  'Initial Healing': 'Cura inicial', 'Additional Healing': 'Cura adicional', 'Press Shield DMG Absorption': 'Escudo (toque)', 'Hold Shield DMG Absorption': 'Escudo (segurar)',
  'Continuous Healing': 'Cura contínua', 'Singer of Many Waters Healing': 'Cura da Cantora das Muitas Águas', 'Ousia Continuous Healing': 'Cura contínua (Ousia)',
  'Skill Healing': 'Cura do talento', 'Skill HP Regeneration': 'Cura do talento', 'Low HP Skill Regeneration': 'Cura do talento com Vida baixa',
  'Tonicshot Healing On Hit': 'Cura do Projétil Medicinal', 'Purrsonal Coordinated Assistance Robot Healing': 'Cura do robô assistente',
  'Lowest HP Character Additional Healing': 'Cura adicional em quem tem menos Vida', 'Field Activation Healing': 'Cura ao ativar o campo',
  'Max Shield DMG Absorption': 'Escudo máximo', 'Grass Ring of Sanctification Healing': 'Cura do Anel de Grama Santificada', 'Initial Healing Amount': 'Primeira cura',
  'HP Regeneration': 'Cura', 'Eagleplume Healing': 'Cura da Pena do Falcão', 'HP Restored': 'Cura', 'DMG Absorption': 'Escudo', 'Regeneration on Hit': 'Cura por acerto',
  'Skill Activation Healing': 'Cura ao ativar', 'Muji-Muji Daruma Healing': 'Cura do Daruma Muji-Muji', 'Nearby Character Healing': 'Cura de personagem próximo',
  'Bolstering Bubblebalm Healing': 'Cura da Bolha Revigorante', 'Final Bounce Healing': 'Cura do ricochete final', 'Song of Ages Past Healing': 'Cura da Canção de Outrora',
  'Mystery Millet Gourmet Healing(1)': 'Cura do petisco (1)', 'Mystery Millet Gourmet Healing(2)': 'Cura do petisco (2)', 'Mystery Millet Gourmet Healing(3)': 'Cura do petisco (3)',
  'Shield Level 1 DMG Absorption': 'Escudo nível 1', 'Shield Level 2 DMG Absorption': 'Escudo nível 2', 'Shield Level 3 DMG Absorption': 'Escudo nível 3',
  'White Jade Radish Healing': 'Cura do Rabanete de Jade Branca', 'Adeptal Legacy White Jade Radish Healing': 'Cura do Rabanete do Legado Adepti',
  'Mega Radish Healing': 'Cura do mega rabanete', 'Snack Pick-Up HP Regeneration': 'Cura ao pegar um lanche', 'Maximum Health Regen': 'Cura',
};
/** Variante do mesmo escudo contra o próprio elemento: vira uma nota na entrada base. */
const ELEMENTAL = /Shield .*(Pyro|Hydro|Cryo|Electro|Anemo|Dendro) DMG Absorption/;
const STATS = ['atk', 'hp', 'def', 'eleMas'];
const KEY = { atk: 'atk', hp: 'hp', def: 'def', eleMas: 'em' };

/** Condições do GO: desligadas, salvo no nó que só existe com elas ligadas (aí todas valem "on"). */
const condOf = (value) => new Proxy({}, { get: () => new Proxy({}, { get: () => value }) });
const IF = (c, a, b) => (c ? a : b);
/** Escolha de acúmulos ligada ("on") vale o máximo da tabela. */
const lookup = (k, table, d) => table[k] ?? (k === 'on' ? table[Math.max(...Object.keys(table).map(Number).filter(Number.isFinite))] : table._) ?? d;

function compile(formula) {
  let body = formula;
  let pre = '';
  const com = /^com\(\{premod\.(healInc|heal_)=(.*?)\}, ([\s\S]*)\)$/.exec(body);
  if (com) {
    pre = `total.${com[1]} += (${com[2]});`;
    body = com[3];
  }
  const js = (s) => s.replace(/\bif\(/g, 'IF(');
  return new Function('total', 'constellation', 'asc', 'tally', 'cond', 'IF', 'lookup', 'min', 'max', 'indef', `${js(pre)} return (${js(body)});`);
}

function evaluate(fn, { level, stats, c, a, on }) {
  const total = { atk: 0, hp: 0, def: 0, eleMas: 0, healInc: 0, heal_: 0, incHeal_: 0, shield_: 0, skillIndex: level, burstIndex: level, autoIndex: level, ...stats };
  const tally = new Proxy({}, { get: (_, k) => (k === 'moonsign' ? 2 : 0) });
  return fn(total, c, a, tally, condOf(on ? 'on' : undefined), IF, lookup, Math.min, Math.max);
}

const round = (v) => Math.round(v * 1e7) / 1e7;
const squash = (list) => (list.every((v) => Math.abs(v - list[0]) < 1e-9) ? list[0] : list);
const nameKey = (s) => s.toLowerCase().replace(/[^a-z]/g, '');

const characters = JSON.parse(readFileSync(path.resolve('src/data/generated/characters.json'), 'utf8'));
const out = {};
const fontaine = [];
const problems = [];
for (const file of readdirSync(DIR).sort()) {
  const d = JSON.parse(readFileSync(path.join(DIR, file), 'utf8'));
  const traveler = /^Traveler(\w+)$/.exec(d.chave);
  const names = characters.map((c) => c.name).filter((n) => (traveler ? new RegExp(`^(Aether|Lumine) \\(${traveler[1]}\\)$`).test(n) : nameKey(n) === nameKey(d.chave)));
  if (d.regiao === 'fontaine') fontaine.push(...names);
  const nodes = d.golpes.filter((g) => g.tipo === 'cura' || g.tipo === 'escudo');
  if (!nodes.length) continue;
  if (!names.length) {
    problems.push(`sem personagem no Astralys: ${d.chave}`);
    continue;
  }
  const entries = [];
  const elemental = [];
  for (const g of nodes) {
    const el = ELEMENTAL.exec(g.nome);
    if (el) {
      elemental.push(el[1]);
      continue;
    }
    const label = NAMES[g.nome];
    if (!label) {
      problems.push(`nome sem tradução: ${g.nome}`);
      continue;
    }
    const [home] = g.id.split('.');
    const from = home === 'passive1' ? 'p1' : home === 'passive2' ? 'p2' : home === 'passive3' || home === 'lockedPassive' ? 'p3' : home.startsWith('constellation') ? `const${home.slice(13)}` : home === 'charged' ? 'normal' : home;
    const entry = { id: g.id, kind: g.tipo === 'cura' ? 'heal' : 'shield', name: label, from };
    const talent = /skillIndex/.test(g.formula) ? 'skill' : /burstIndex/.test(g.formula) ? 'burst' : /autoIndex/.test(g.formula) ? 'normal' : undefined;
    if (talent) entry.talent = talent;
    const fn = compile(g.formula);
    const levels = [...Array(15).keys()];
    // Disponibilidade = o `if` que envolve a fórmula inteira; os de dentro só reforçam o número (viram variantes).
    const top = /^if\(constellation >= (\d)/.exec(g.formula)?.[1];
    const topAsc = /^if\(asc >= (\d)/.exec(g.formula)?.[1];
    if (top) entry.minConstellation = Number(top);
    if (topAsc) entry.minAscension = Number(topAsc);
    const thresholds = (re, min) => [...new Set([min, ...[...g.formula.matchAll(re)].map((m) => Number(m[1])).filter((n) => n > min)])].sort((x, y) => x - y);
    const cs = thresholds(/constellation >= (\d)/g, Number(top ?? 0));
    const as = thresholds(/asc >= (\d)/g, Number(topAsc ?? 0));
    const on = evaluate(fn, { level: 14, stats: { atk: 1000, hp: 1000, def: 1000, eleMas: 1000 }, c: 6, a: 6, on: false }) === 0;
    // Parte que depende de condição ou da composição do time fica de fora (padrão do GO com tudo desligado).
    if (g.requer?.condicionais?.length || /tally\.(?!moonsign)/.test(g.formula)) entry.conditional = true;
    const numbers = (c, a) => {
      const at = (level, stats) => evaluate(fn, { level, stats, c, a, on });
      const flat = levels.map((l) => round(at(l, {})));
      const v = {};
      for (const s of STATS) {
        const coef = levels.map((l) => round((at(l, { [s]: 1000 }) - at(l, {})) / 1000));
        // Fórmula linear no stat, menos um caso: a Proficiência do Daruma da Sayu para de contar num teto.
        const slope = at(14, { [s]: 1 }) - at(14, {});
        if (Math.abs(at(14, { [s]: 100000 }) - at(14, {}) - slope * 100000) > 1) {
          let lo = 0;
          let hi = 100000;
          for (let i = 0; i < 60; i++) {
            const mid = (lo + hi) / 2;
            if (Math.abs(at(14, { [s]: mid }) - at(14, {}) - slope * mid) < 1e-6) lo = mid;
            else hi = mid;
          }
          v.cap = { stat: KEY[s], at: Math.round(lo) };
        }
        if (coef.some((x) => x !== 0)) v[KEY[s]] = squash(coef);
      }
      if (flat.some((x) => x !== 0)) v.flat = squash(flat);
      return v;
    };
    const variants = cs.flatMap((c) => as.map((a) => ({ c, a, ...numbers(c, a) })));
    const same = variants.every((v) => JSON.stringify({ ...v, c: 0, a: 0 }) === JSON.stringify({ ...variants[0], c: 0, a: 0 }));
    entry.variants = same ? [variants[0]] : variants;
    if (on && /lookup\(cond\./.test(g.formula)) entry.note = 'No máximo de acúmulos.';
    entries.push(entry);
  }
  if (elemental.length) {
    const element = elemental[0];
    for (const e of entries) if (e.kind === 'shield') e.note = `Absorve 2,5× contra dano ${element}.`;
  }
  const geo = characters.find((c) => c.name === names[0])?.element === 'Geo';
  if (geo) for (const e of entries) if (e.kind === 'shield') e.note = 'Escudo Geo: absorve 1,5× contra qualquer dano.';
  for (const n of names) out[n] = entries;
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exit(1);
}
const body = Object.entries(out).sort(([a], [b]) => a.localeCompare(b)).map(([n, list]) => `    ${JSON.stringify(n)}: [\n${list.map((e) => `      ${JSON.stringify(e)}`).join(',\n')}\n    ]`);
writeFileSync(OUT, `{\n  "fonte_info": "Genshin Optimizer (MIT), commit 39eccbe: nós de cura e escudo das fichas de personagem (scripts/gen-support.mjs)",\n  "fontaine": ${JSON.stringify(fontaine.sort())},\n  "characters": {\n${body.join(',\n')}\n  }\n}\n`);
console.log(`support.json: ${Object.keys(out).length} personagens, ${Object.values(out).reduce((s, l) => s + l.length, 0)} entradas`);
