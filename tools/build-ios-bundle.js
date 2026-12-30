const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const repo = path.resolve(__dirname, '..');
const sourceDir = path.join(repo, 'ios-web', 'source');
const outputDir = path.join(repo, 'ios-web', 'www');
const sourceCommit = require('child_process').execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();

const files = [
  'index.html', 'styles.css', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png',
  'src/util.js', 'src/data-enemies.js', 'src/data-towers.js', 'src/data-meta.js',
  'src/data-stages.js', 'src/data-story.js', 'src/data-tuning.js', 'src/data-duel.js', 'src/waves.js', 'src/skills.js',
  'src/engine.js', 'src/audio.js', 'src/save.js', 'src/art.js', 'src/render.js',
  'src/ui-core.js', 'src/ui-story.js', 'src/ui-stage.js', 'src/ui-duel.js', 'src/ui-meta.js', 'src/main.js'
];

function hash(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}
function copy(rel) {
  const from = path.join(repo, rel);
  const to = path.join(sourceDir, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

fs.rmSync(sourceDir, { recursive: true, force: true });
fs.rmSync(outputDir, { recursive: true, force: true });
for (const rel of files) copy(rel);

const index = path.join(sourceDir, 'index.html');
let html = fs.readFileSync(index, 'utf8')
  .replace(/\n<link rel="manifest"[^>]*>/, '')
  .replace(/\n<link rel="icon"[^>]*>/, '');
// 첫 화면의 버전 이름표 — tools/build-dist.js 와 같은 방식(패키지 버전 + 커밋 수, 커밋 때)으로 채운다. 안 채우면 "개발판"으로 나온다
{
  const git = (args) => { try { return require('child_process').execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim(); } catch (e) { return ''; } };
  const pad = (n) => String(n).padStart(2, '0'), stamp = (d) => d.getFullYear() + '.' + pad(d.getMonth() + 1) + '.' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  const dirty = git(['status', '--porcelain', '--untracked-files=no']) !== '', count = git(['rev-list', '--count', 'HEAD']), when = git(['log', '-1', '--format=%cI']);
  const ver = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8')).version.split('.').slice(0, 2).join('.') + '.' + (count || '0') + (dirty ? '+' : '');
  const release = { ver, at: stamp(dirty || !when ? new Date() : new Date(when)), tag: sourceCommit.slice(0, 12) + (dirty ? '+' : '') };
  if (html.split("'__RELEASE__'").length !== 2) throw new Error('index.html 에 이름표를 채울 자리가 없습니다');
  html = html.replace("'__RELEASE__'", () => JSON.stringify(release));
}
fs.writeFileSync(index, html);

const main = path.join(sourceDir, 'src', 'main.js');
let mainJs = fs.readFileSync(main, 'utf8');
const swStart = mainJs.indexOf('\n  // 사이트(https)');
const swEnd = mainJs.indexOf('\n  if (document.readyState', swStart);
if (swStart < 0 || swEnd < 0) throw new Error('서비스워커 코드 경계를 찾지 못했습니다');
mainJs = mainJs.slice(0, swStart) + mainJs.slice(swEnd);
fs.writeFileSync(main, mainJs);

fs.cpSync(sourceDir, outputDir, { recursive: true });
const manifest = {
  repository: 'https://github.com/SeungIlJang/modu-pixelkingdom.git',
  commit: sourceCommit,
  sourcePath: 'index.html + src/ + styles.css + icons',
  publicUrl: 'https://seungiljang.github.io/games/pixelkingdom/',
  sourceSha256: hash(index),
  generatedAt: new Date().toISOString(),
  mode: 'bundled-local-ios-no-ota'
};
fs.writeFileSync(path.join(repo, 'ios-web', 'provenance.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`iOS bundle generated: ${files.length} files, commit ${sourceCommit}, index sha256 ${manifest.sourceSha256}`);
