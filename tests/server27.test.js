// v11.5 hotfix: o nível superior de cada .gs roda em sequência, na ordem do clasp (alfabética, sem filePushOrder).
// Nenhum arquivo pode ler, ao carregar, símbolo definido em outro arquivo (const/let ficam em zona morta até o arquivo rodar).
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { T, eq, fim } = require('./lib.js');

const SRC = path.join(__dirname, '..', 'src');
const arquivos = fs.readdirSync(SRC).filter((f) => /\.gs$/.test(f));
const ordens = {
  'alfabética simples': arquivos.slice().sort(),
  'alfabética sem distinção de caixa': arquivos.slice().sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase())),
  'Code.gs por último': arquivos.slice().sort().filter((f) => f !== 'Code.gs').concat(['Code.gs']),
};

function stubs() {
  const noop = () => {};
  const qualquer = () => new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : qualquer()), apply: () => qualquer() });
  return {
    console: { log: noop, warn: noop, error: noop }, Logger: { log: noop },
    SpreadsheetApp: qualquer(), PropertiesService: qualquer(), CacheService: qualquer(), LockService: qualquer(),
    Session: qualquer(), Utilities: qualquer(), MailApp: qualquer(), GmailApp: qualquer(), HtmlService: qualquer(),
    ScriptApp: qualquer(), UrlFetchApp: qualquer(), DriveApp: qualquer(), ContentService: qualquer(), CardService: qualquer(),
  };
}

Object.keys(ordens).forEach((nome) => {
  T('nível superior carrega sem ReferenceError, ordem ' + nome, () => {
    const ctx = vm.createContext(stubs());
    ordens[nome].forEach((f) => {
      try { vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f }); }
      catch (e) { throw new Error(f + ': ' + e.name + ': ' + e.message); }
    });
    eq(typeof vm.runInContext('PROC_MAX_ATIVOS', ctx), 'number');
  });
});
// cada arquivo sozinho, num contexto novo: equivale a qualquer ordem de carga (invariante de docs/ATUALIZACAO_v10.6.md)
const importJs = path.join(__dirname, '..', '..', 'process-check', 'entrega', 'push-v11', 'Import.js');
const sozinhos = arquivos.map((f) => path.join(SRC, f));
if (fs.existsSync(importJs)) sozinhos.push(importJs);
sozinhos.forEach((caminho) => {
  T('carrega sozinho, sem nenhum outro arquivo: ' + path.basename(caminho), () => {
    vm.runInContext(fs.readFileSync(caminho, 'utf8'), vm.createContext(stubs()), { filename: path.basename(caminho) });
  });
});
fim('server27 (carga do nível superior na ordem do Apps Script)');
