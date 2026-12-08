import assert from 'node:assert/strict';
import fs from 'node:fs';
import { extractReleaseNotes } from './changelog-notes.mjs';

const config = JSON.parse(fs.readFileSync(new URL('../src-tauri/tauri.conf.json', import.meta.url)));
const packageInfo = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url)));
const cargo = fs.readFileSync(new URL('../src-tauri/Cargo.toml', import.meta.url), 'utf8');

assert.equal(config.version, packageInfo.version, 'package.json e tauri.conf.json devem usar a mesma versão');
assert.match(cargo, new RegExp(`\\[package\\][\\s\\S]*?version = "${packageInfo.version.replaceAll('.', '\\.')}"`));
assert.deepEqual(config.bundle.targets, ['nsis']);
assert.equal(config.bundle.createUpdaterArtifacts, true);
assert.ok(config.plugins.updater.pubkey.length > 100, 'chave pública do updater ausente');
// Os endpoints são tentados em ORDEM, e a ordem é a regra: o domínio da Venture
// vem primeiro, porque é o canal que o cliente conhece e o único que continua
// valendo se a distribuição sair do GitHub. O GitHub fica como reserva — se o
// espelho do portal ficar para trás numa release, o cliente ainda se atualiza.
// Por isso a asserção é de lista exata, e não de "contém".
assert.deepEqual(config.plugins.updater.endpoints, [
  'https://app.venturerp.com/updates/latest.json',
  'https://github.com/FelipePn10/app-venture/releases/latest/download/latest.json',
]);
assert.ok(!config.plugins.updater.pubkey.includes('PRIVATE'), 'configuração contém material privado');

const changelog = fs.readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
// Valide a seção publicada mais recente — no `make release` o cabeçalho da nova
// versão já foi promovido de Unreleased quando isto roda, então esta é a seção
// que vai virar as notas do release. A ordem importa: enquanto a validação vinha
// ANTES da promoção, ela conferia a versão anterior e deixava passar notas
// inválidas na nova, quebrando o pipeline com a tag já publicada.
const latestReleasedVersion = changelog.match(/^## \[v?([^\]]+)\]/m)?.[1];
assert.ok(latestReleasedVersion, 'CHANGELOG não possui nenhuma versão publicada');
const releaseNotes = extractReleaseNotes(`v${latestReleasedVersion}`, changelog);
assert.match(releaseNotes, /^## (Novidades|Melhorias|Correções)/m, 'notas da versão não foram extraídas');
assert.doesNotMatch(releaseNotes, /Consulte o CHANGELOG/, 'extrator retornou texto genérico');
// O painel Novidades é para o usuário: nada de código interno de tela.
assert.doesNotMatch(releaseNotes, /\bV[A-Z]{2,4}\d{4}\b/, 'notas da versão citam código de tela: escreva o nome da tela');
assert.equal(
  extractReleaseNotes('v9.9.9', '## [v9.9.9]\n\n## Correções\n- **Pedido de Venda** (VVND0200): ok.\n- **Remessas** (VBEN0100, VBEN0200): ok.\n'),
  '## Correções\n- **Pedido de Venda**: ok.\n- **Remessas**: ok.',
  'extrator deve tirar o código de tela entre parênteses',
);

// Demo e treinamento são instalações à parte: identificador próprio (outro
// WebView/localStorage) e sem artefatos do updater de produção.
for (const nome of ['tauri.demo.conf.json', 'tauri.training.conf.json']) {
  const perfil = JSON.parse(fs.readFileSync(new URL(`../src-tauri/${nome}`, import.meta.url)));
  assert.ok(perfil.identifier && perfil.identifier !== config.identifier, `${nome} precisa de identifier próprio`);
  assert.equal(perfil.bundle?.createUpdaterArtifacts, false, `${nome} não pode gerar artefatos do updater`);
}
const versionService = fs.readFileSync(new URL('../src/services/versionService.ts', import.meta.url), 'utf8');
assert.match(versionService, /MODE !== 'production'\) return null/, 'só o build de produção se auto-atualiza');

// Fora do Tauri o bundle manda a própria versão (semver), não 'dev': o servidor
// com min_client recusa 'dev' com 426, até no login.
const viteConfig = fs.readFileSync(new URL('../vite.config.ts', import.meta.url), 'utf8');
assert.match(viteConfig, /__APP_VERSION__: JSON\.stringify\(appVersion\)/, 'vite.config.ts deve injetar __APP_VERSION__');
const clientVersion = fs.readFileSync(new URL('../src/services/clientVersion.ts', import.meta.url), 'utf8');
assert.match(clientVersion, /import\.meta\.env\.DEV \? 'dev' : __APP_VERSION__/, "'dev' só no servidor de desenvolvimento");

console.log('Configuração de versionamento/updater validada.');
