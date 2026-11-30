import { spawn, spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const localPython = process.platform === 'win32'
  ? path.join(root, 'solver', '.venv', 'Scripts', 'python.exe')
  : path.join(root, 'solver', '.venv', 'bin', 'python');

function hasOrTools(command, args = []) {
  const check = spawnSync(command, [...args, '-c', 'import ortools'], { cwd: root, stdio: 'ignore' });
  return check.status === 0;
}

function findPython() {
  if (process.env.PYTHON && hasOrTools(process.env.PYTHON)) return { command: process.env.PYTHON, args: [] };
  if (hasOrTools(localPython)) return { command: localPython, args: [] };
  if (hasOrTools('python')) return { command: 'python', args: [] };
  if (process.platform === 'win32' && hasOrTools('py', ['-3'])) return { command: 'py', args: ['-3'] };
  return null;
}

const python = findPython();
let solver;
if (python) {
  solver = spawn(python.command, [...python.args, 'solver/server.py'], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  solver.on('error', (error) => console.error(`Không khởi động được CP-SAT: ${error.message}`));
  solver.on('exit', (code) => {
    if (code && !shuttingDown) console.error(`Dịch vụ CP-SAT dừng với mã ${code}.`);
  });
} else {
  console.error('Dịch vụ CP-SAT chưa khởi động. Cài Python 3.10+ và chạy `npm run solver:install`, hoặc đặt biến PYTHON.');
}

const vitePath = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js');
const vite = spawn(process.execPath, [vitePath, '--port=3000', '--strictPort', '--host=0.0.0.0'], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
let shuttingDown = false;

process.on('SIGINT', () => {
  shuttingDown = true;
  vite.kill('SIGINT');
  solver?.kill('SIGINT');
  process.exit(0);
});
process.on('SIGTERM', () => {
  shuttingDown = true;
  vite.kill('SIGTERM');
  solver?.kill('SIGTERM');
  process.exit(0);
});
vite.on('exit', (code) => {
  if (!shuttingDown) process.exit(code || 0);
});
