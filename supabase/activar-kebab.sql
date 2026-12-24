-- El Kebab empieza a sumar puntos del Club con las mismas reglas que el supermercado.
-- Los puntos son una sola bolsa: se ganan y se gastan en los dos negocios.
-- Se ejecuta una vez. Si se repite, no cambia nada.
insert into reglas (negocio, centimos_por_tramo, puntos_por_tramo, valor_punto_centimos, minimo_compra_cent,
                    minimo_canje_puntos, paso_canje_puntos, puntos_bienvenida, caducidad_meses, multiplicador_dias)
select 'kebab', centimos_por_tramo, puntos_por_tramo, valor_punto_centimos, minimo_compra_cent,
       minimo_canje_puntos, paso_canje_puntos, puntos_bienvenida, caducidad_meses, multiplicador_dias
from reglas where negocio = 'supermercado'
on conflict (negocio) do nothing;

update negocios set suma_puntos = true where id = 'kebab' and not suma_puntos;
