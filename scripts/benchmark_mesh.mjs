import cp from 'node:child_process';
import path from 'node:path';

const p = path.join(process.env.LOCALAPPDATA || '', 'Moodm', 'App', 'resources', 'mesh', 'mesh.exe');
console.log('Testing binary:', p);

const child = cp.spawn(p, ['host', '--read-only', '--poll-ms', '100'], {
  stdio: ['pipe', 'pipe', 'pipe'],
});

let readyReceived = false;
let snapshotReceived = false;
let snapshotDetails = null;
const latencies = [];

child.stdout.on('data', (buf) => {
  const lines = buf.toString('utf8').split('\n').map((l) => l.trim()).filter(Boolean);
  for (const line of lines) {
    try {
      const parsed = JSON.parse(line);
      if (parsed.type === 'ready') {
        readyReceived = true;
      } else if (parsed.type === 'playback.snapshot') {
        snapshotReceived = true;
        snapshotDetails = parsed.snapshot;
        if (typeof parsed.latencyUs === 'number') {
          latencies.push(parsed.latencyUs / 1000);
        }
      }
    } catch {}
  }
});

let pingCount = 0;
const pingInterval = setInterval(() => {
  if (child.killed) return;
  const start = performance.now();
  pingCount++;
  child.stdin.write(JSON.stringify({ cmd: 'ping', id: `p-${pingCount}` }) + '\n');
}, 200);

setTimeout(async () => {
  clearInterval(pingInterval);

  // Sample process stats using PowerShell
  let processStats = null;
  if (child.pid) {
    try {
      const out = cp.execSync(
        `powershell -Command "Get-Process -Id ${child.pid} | Select-Object Id, CPU, WS, PM, NPM"`,
        { encoding: 'utf8' }
      );
      processStats = out.trim();
    } catch {}
  }

  // Graceful shutdown
  child.stdin.write(JSON.stringify({ cmd: 'shutdown', id: 'final-stop' }) + '\n');

  child.on('exit', (code) => {
    console.log('--- MESH 0.7.1 Runtime Execution Summary ---');
    console.log('Exit code:', code);
    console.log('Ready received:', readyReceived);
    console.log('Snapshot received:', snapshotReceived);
    if (snapshotDetails) {
      console.log('Active session captured:');
      console.log('  Source:', snapshotDetails.sourceId);
      console.log('  Title:', snapshotDetails.title);
      console.log('  Artist:', snapshotDetails.artist);
      console.log('  State:', snapshotDetails.state);
      console.log('  PositionMs:', snapshotDetails.positionMs);
    }
    console.log('Process memory / resource metrics:');
    console.log(processStats || 'N/A');
    if (latencies.length > 0) {
      const avg = latencies.reduce((a, b) => a + b, 0) / latencies.length;
      console.log(`Reported event fabric latency: avg=${avg.toFixed(2)} ms, min=${Math.min(...latencies).toFixed(2)} ms, max=${Math.max(...latencies).toFixed(2)} ms`);
    }
  });
}, 2000);
