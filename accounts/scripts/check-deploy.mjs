import {readFileSync} from 'node:fs';
const config=readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8');
if(config.includes('00000000-0000-0000-0000-000000000000') || !/"AUTH_URL"\s*:\s*"https:\/\//.test(config)) {
  console.error('Configura el ID real de D1 y AUTH_URL HTTPS antes de publicar. Consulta accounts/README.md.');
  process.exit(1);
}
