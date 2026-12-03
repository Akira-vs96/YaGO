// Use the repository virtual environment on Windows, macOS and Linux.
const { existsSync } = require('node:fs');
const { join, resolve } = require('node:path');
const { spawnSync } = require('node:child_process');

const root = resolve(__dirname, '..');
const python = process.env.YAGO_PYTHON || join(root, 'server', 'fastapi', '.venv',
  process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
if (!existsSync(python)) {
  console.error('Create server/fastapi/.venv and install requirements.txt first. See docs/week-14/README.md.');
  process.exit(1);
}
const mode = process.argv[2];
if (!['build', 'dev', 'start'].includes(mode)) {
  console.error('Usage: node scripts/run-api.cjs build|dev|start');
  process.exit(1);
}
const args = mode === 'build' ? ['-m', 'compileall', '-q', 'app'] :
  ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', process.env.YAGO_API_PORT || '8008',
    ...(mode === 'dev' ? ['--reload'] : [])];
const result = spawnSync(python, args, { cwd: join(root, 'server/fastapi'), stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exit(result.status ?? 1);
