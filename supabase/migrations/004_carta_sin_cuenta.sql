-- La carta, la dirección y el teléfono se ven en la app sin entrar en una cuenta (quien solo tiene la tarjeta del Kebab).
-- La regla pub_negocios ya lo permitía, pero usa es_staff() y faltaba este permiso. Sin sesión es_staff() siempre dice que no.
grant execute on function es_staff(text) to anon;
