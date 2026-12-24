console.error(
  'Password reset is disabled in the Moodm account service. ' +
  'Sign in to Moodm and change the password from Configuración > Cuenta > Seguridad. ' +
  'This script intentionally makes no network requests and handles no credentials.'
);
process.exitCode = 1;
