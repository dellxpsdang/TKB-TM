import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const venv = path.join(root, 'solver', '.venv');
const venvPython = process.platform === 'win32'
  ? path.join(venv, 'Scripts', 'python.exe')
  : path.join(venv, 'bin', 'python');

function run(command, args) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit' });
  return result.status === 0;
}

function pythonWorks(command, prefix = []) {
  return spawnSync(command, [...prefix, '--version'], { cwd: root, stdio: 'ignore' }).status === 0;
}

let sourcePython;
let sourceArgs = [];
if (process.env.PYTHON && pythonWorks(process.env.PYTHON)) {
  sourcePython = process.env.PYTHON;
} else if (pythonWorks('python')) {
  sourcePython = 'python';
} else if (process.platform === 'win32' && pythonWorks('py', ['-3'])) {
  sourcePython = 'py';
  sourceArgs = ['-3'];
} else {
  console.error('Cần cài Python 3.10+ hoặc đặt biến môi trường PYTHON trước khi cài CP-SAT.');
  process.exit(1);
}

const venvExists = spawnSync(venvPython, ['--version'], { cwd: root, stdio: 'ignore' }).status === 0;
if (!venvExists && !run(sourcePython, [...sourceArgs, '-m', 'venv', venv])) process.exit(1);
if (!run(venvPython, ['-m', 'pip', 'install', '-r', path.join('solver', 'requirements.txt')])) process.exit(1);
console.log('Đã cài dịch vụ OR-Tools CP-SAT vào solver/.venv.');
