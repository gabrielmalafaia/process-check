/* v11, R1: pergunta longa não desloca os botões Conforme / Não conforme / N/A.
   Monta o item do formulário com o CSS real (src/Styles.html) e mede, no Chromium do Playwright,
   em 320, 360, 768, 880 e 1280 px e em PT, EN e ES:
   - os botões do item curto e do item longo têm a mesma posição horizontal e o mesmo tamanho (±1 px);
   - os três botões têm a mesma largura e a mesma altura entre si;
   - até 860 px cada botão tem pelo menos 44 px de altura;
   - a página não rola para o lado.
   O Playwright vem de process-check/e2e (sem dependência nova; outro caminho em PC_E2E) e usa o Chrome instalado (outro canal em PC_CANAL).
   Uso: node tests/visual/r1.mjs [pasta-das-capturas] */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const E2E = process.env.PC_E2E || path.join(RAIZ, '..', 'process-check', 'e2e');
const { chromium } = createRequire(path.join(E2E, 'package.json'))('playwright');
const SAIDA = process.argv[2] || path.join(os.tmpdir(), 'pc-r1');
fs.mkdirSync(SAIDA, { recursive: true });

const css = fs.readFileSync(path.join(RAIZ, 'src', 'Styles.html'), 'utf8').replace(/^<!--[\s\S]*?-->/, '');
const ROTULOS = { pt: ['Conforme', 'Não conforme', 'N/A'], en: ['Compliant', 'Non-compliant', 'N/A'], es: ['Conforme', 'No conforme', 'N/A'] };
const CURTO = 'Piso limpo';
const LONGO = 'O colaborador confere a etiqueta de cada volume com o manifesto impresso, registra divergências no sistema e separa os volumes avariados na área identificada antes da liberação do veículo para a doca seguinte ' +
  'Etiquetagemdovolumesemespaçoparaquebrarnomeiodalinha';
const LARGURAS = [320, 360, 768, 880, 1280];
const TOL = 1;

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const item = (n, txt, rot, crit) => '<div class="item " data-item="' + n + '"><span class="it-t">' + esc(txt) + (crit ? '<span class="crit">CRÍTICO</span>' : '') + '</span><div class="rb">' +
  ['1', '0', 'na'].map((v, j) => '<label><input type="radio" name="q' + n + '" value="' + v + '"><span>' + esc(rot[j]) + '</span></label>').join('') + '</div></div>';
const pagina = (lang) => '<!doctype html><html lang="' + lang + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' + css +
  '</head><body><main style="padding:12px"><div class="card">' + item(1, CURTO, ROTULOS[lang], false) + item(2, LONGO, ROTULOS[lang], true) + '</div></main></body></html>';

const falhas = [];
const confere = (cond, msg) => { if (!cond) falhas.push(msg); };
const perto = (a, b) => Math.abs(a - b) <= TOL;

const nav = await chromium.launch({ channel: process.env.PC_CANAL || 'chrome' }); // mesmo Chrome instalado que os testes de process-check/e2e usam
try {
  for (const lang of Object.keys(ROTULOS)) {
    for (const w of LARGURAS) {
      const pg = await nav.newPage({ viewport: { width: w, height: 900 } });
      await pg.setContent(pagina(lang));
      const m = await pg.evaluate(() => ({
        caixas: [1, 2].map((n) => [...document.querySelectorAll('[data-item="' + n + '"] .rb label')].map((l) => { const r = l.getBoundingClientRect(); return { x: r.x, w: r.width, h: r.height }; })),
        rolaLado: document.documentElement.scrollWidth > document.documentElement.clientWidth
      }));
      const id = lang + ' ' + w + 'px';
      const [curto, longo] = m.caixas;
      curto.forEach((c, j) => {
        const l = longo[j];
        confere(perto(c.x, l.x) && perto(c.w, l.w) && perto(c.h, l.h), id + ': botão ' + (j + 1) + ' muda entre item curto e longo (' + JSON.stringify(c) + ' x ' + JSON.stringify(l) + ')');
      });
      [curto, longo].forEach((cx, k) => {
        confere(cx.every((c) => perto(c.w, cx[0].w) && perto(c.h, cx[0].h)), id + ': botões do item ' + (k + 1) + ' com tamanhos diferentes ' + JSON.stringify(cx));
        if (w <= 860) confere(cx.every((c) => c.h >= 44 - TOL), id + ': botão com menos de 44 px de altura ' + JSON.stringify(cx));
      });
      confere(!m.rolaLado, id + ': a página rola para o lado');
      await pg.screenshot({ path: path.join(SAIDA, 'r1-' + lang + '-' + w + '.png'), fullPage: true });
      await pg.close();
    }
  }
} finally {
  await nav.close();
}

console.log('R1 visual: ' + (Object.keys(ROTULOS).length * LARGURAS.length) + ' combinações, capturas em ' + SAIDA);
if (falhas.length) {
  falhas.forEach((f) => console.log('  FALHA ' + f));
  console.log('R1 visual: ' + falhas.length + ' falha(s)');
  process.exit(1);
}
console.log('R1 visual: tudo certo');
