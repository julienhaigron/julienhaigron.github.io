// Lance ensemble le serveur de la jam (Cloudflare en local) et le site (Vite).
// Les deux se rechargent tout seuls à chaque modification. Ctrl+C arrête tout.
import { spawn } from 'node:child_process'

const run = (...args) => spawn(process.execPath, args, { stdio: 'inherit' })
const children = [
  run('node_modules/wrangler/bin/wrangler.js', 'dev', '--ip', '127.0.0.1', '--port', '8787', '--show-interactive-dev-session=false'),
  run('node_modules/vite/bin/vite.js'),
]

function stopAll() {
  for (const child of children) child.kill()
}

for (const child of children) {
  child.on('exit', code => {
    stopAll()
    process.exit(code ?? 0)
  })
}
process.on('SIGINT', stopAll)
process.on('SIGTERM', stopAll)
