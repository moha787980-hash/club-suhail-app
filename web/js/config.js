/* === CONFIGURACIÓN: pon aquí los datos de tu proyecto Supabase (Project Settings → API) ===
   La "anon key" es pública: puede ir en la web. NUNCA pongas aquí la service_role key. */
window.CLUB_CONFIG = {
  url: 'https://dtcsvcjdrehkvaojhsos.supabase.co',
  anonKey: 'sb_publishable_5f36R-z5UFjsp1Y0Bqpk5Q_Cxq_lW6G',
  vapidPublic: 'BISO_8gTZSIHmgfoOM3Y7MMRLWSME_2lD5ffeJc1woAPRJBy9DBqMJC7mg-gbWJbQwdnkPh9vZb5DuVjkLv-420', // clave pública de avisos (la privada va en los secretos de Supabase)
  wallet: { apple: false, google: false }, // la tarjeta en la Cartera del iPhone o de Google: se enciende cada una cuando haya cuenta de desarrollador y esté puesta la función «cartera»
  app: window.CLUB_CONFIG_APP || 'cliente'
};
