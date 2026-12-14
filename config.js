/* MeFood · configuración pública del sitio.
   Este archivo es público: NUNCA pongas aquí credenciales, claves ni secretos.
   La URL de una Lambda Function URL no es un secreto: solo entrega reglas generales de lectura.

   API_URL vacía = modo local (la app no hace ninguna petición y usa su catálogo local).
   Cuando exista la Function URL real, escríbela aquí, sin barra final. */
window.MEFOOD_CONFIG = {
  API_URL: 'https://nswv75axc746zvse4b7ohf4ube0lmwiu.lambda-url.us-east-2.on.aws',
  TIMEOUT_MS: 8000,
  ASISTENTE_URL: 'https://vkfr56km5fkcqbnl6rd4b2e5ua0vnbqc.lambda-url.us-east-2.on.aws/'
};
