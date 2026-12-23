const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const executable = process.env.VSCODE_PATH
  ?? '/Applications/Visual Studio Code.app/Contents/Resources/app/bin/code';
const root = path.resolve(__dirname, '../..');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pd-'));
fs.mkdirSync(path.join(temp, 'work'));
fs.cpSync(path.join(root, 'test/fixtures'), path.join(temp, 'work'), { recursive: true });

const { status } = spawnSync(executable, [
  '--wait', '--new-window', '--disable-extensions', '--skip-welcome', '--skip-release-notes',
  '--disable-workspace-trust',
  `--user-data-dir=${path.join(temp, 'user')}`,
  `--extensions-dir=${path.join(temp, 'extensions')}`,
  `--extensionDevelopmentPath=${root}`,
  `--extensionTestsPath=${path.join(__dirname, 'suite.js')}`,
  path.join(temp, 'work'),
], { stdio: 'inherit', timeout: 60000, env: { ...process.env, PASTE_DIFF_RESULT: path.join(temp, 'result.txt') } });

const resultFile = path.join(temp, 'result.txt');
const result = fs.existsSync(resultFile) ? fs.readFileSync(resultFile, 'utf8') : `No result (exit ${status})`;
console.log(result);
fs.rmSync(temp, { recursive: true, force: true });
process.exitCode = result.endsWith('PASSED') ? 0 : 1;
