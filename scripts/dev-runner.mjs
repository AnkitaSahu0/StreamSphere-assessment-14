import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';

function launch(name, command, args, cwd) {
  const proc = spawn(command, args, {
    cwd,
    stdio: 'inherit',
    shell: isWin
  });
  proc.on('exit', (code) => {
    if (code !== null && code !== 0) {
      console.error(`[${name}] exited with code ${code}`);
    }
  });
  return proc;
}

console.log('Starting StreamSphere full-stack platform...');
console.log('  Web UI:        http://localhost:3000');
console.log('  Core API:      http://localhost:4000/api/v1');
console.log('  API Docs:      http://localhost:4000/api/v1/docs');
console.log('  Media Service: http://localhost:8001');

const mediaProc = launch(
  'media-service',
  'python',
  ['-m', 'uvicorn', 'app.main:app', '--host', '0.0.0.0', '--port', '8001'],
  path.join(root, 'services', 'media-service')
);

const apiProc = launch('api', npmCmd, ['run', 'dev', '--workspace=apps/api'], root);
const webProc = launch('web', npmCmd, ['run', 'dev', '--workspace=apps/web'], root);

function shutdown() {
  for (const p of [webProc, apiProc, mediaProc]) {
    if (!p.killed) p.kill('SIGTERM');
  }
  process.exit(0);
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
