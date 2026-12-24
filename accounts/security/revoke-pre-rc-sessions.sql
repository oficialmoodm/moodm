-- Operación extraordinaria, no se ejecuta automáticamente.
-- Cierra todas las sesiones de Moodm y anula códigos de recuperación anteriores.
-- Las cuentas y las claves de emergencia permanecen intactas.
DELETE FROM "session";
DELETE FROM "verification" WHERE identifier LIKE 'reset-password:%' OR identifier LIKE 'reset-code:%';
