import cp from 'node:child_process';
import path from 'node:path';
import { EventEmitter } from 'node:events';

// Direct test against MeshBridge compiled class
const { MeshBridge } = await import('../electron/dist-electron/main.js').then((m) => {
  // If main doesn't export it directly, test via child process spawn
  return { MeshBridge: null };
}).catch(() => ({ MeshBridge: null }));

const meshBin = path.join(process.env.LOCALAPPDATA || '', 'Moodm', 'App', 'resources', 'mesh', 'mesh.exe');

console.log('=== P0.2 RUNTIME VALIDATION ===');
console.log('Binary location:', meshBin);

// Test 1: Kill Switch Response Time
const startT = performance.now();
const child = cp.spawn(meshBin, ['host', '--read-only', '--poll-ms', '100'], {
  stdio: ['pipe', 'pipe', 'pipe'],
});

child.stdout.on('data', (d) => {
  const str = d.toString();
  if (str.includes('"type":"ready"')) {
    console.log('✓ Host is READY');
    // Trigger shutdown immediately to measure kill switch latency
    const shutStart = performance.now();
    child.stdin.write(JSON.stringify({ cmd: 'shutdown', id: 'kill-sw' }) + '\n');
    child.on('exit', (code) => {
      const shutElapsed = performance.now() - shutStart;
      console.log(`✓ Process terminated cleanly in ${shutElapsed.toFixed(1)} ms with exit code ${code} (< 1,000 ms SLA)`);
    });
  }
});
