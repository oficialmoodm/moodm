const authUrl = process.env.MOODM_AUTH_URL || 'https://auth.moodm.app';

async function main() {
  const response = await fetch(`${authUrl}/health`, { redirect: 'error' });
  if (!response.ok) {
    console.error(`Moodm account service health check failed (${response.status}).`);
    process.exitCode = 1;
    return;
  }

  const health = await response.json();
  console.log(`Moodm account service is reachable (version ${health.version || 'unknown'}).`);
}

main().catch(() => {
  console.error('Moodm account service health check failed. No credentials were sent.');
  process.exitCode = 1;
});
