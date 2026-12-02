# Tienda UniónDev

Tienda en línea de **UNIONDEV, S.A. de C.V.**, proyecto académico de Técnicas Contables.

La documentación completa del proyecto se escribirá al final, cuando estén terminadas todas las partes.

## Avance

### Hecho

- **Catálogo y tienda:** 28 productos con fotos, versiones por encargo, carrito y pago (PayPal Sandbox, tarjeta de prueba, efectivo y transferencia).
- **Factura de consumidor final:** en PDF para descargar, enviada por correo, con correlativo.
- **Base de datos (Supabase):** inventario con kardex a costo promedio, libro de ventas y vistas contables.
- **Panel de administración (`/admin`):** resumen, productos, promociones, inventario (compras y ajustes), ventas (anular y reenviar factura), libro de ventas y contabilidad.
- **Contabilidad (pestaña del panel):**
  - libro diario, libro mayor, hoja de trabajo (balance de comprobación con ajustes y cierre), estado de resultados, balance general y estado de cambios en el patrimonio;
  - cierre del mes con partidas de ajuste (depreciación, aguinaldo, vacaciones, liquidación del IVA) y de cierre (pérdidas y ganancias, ISR, reserva legal);
  - planilla (ISSS, AFP, renta y cuota patronal), costos mensuales, activo fijo, inventario por categoría, catálogo de cuentas y control de cuadres;
  - octubre de 2026 es el ejercicio del Excel del proyecto; desde noviembre cada venta, anulación, compra y ajuste de inventario genera su partida (sistema perpetuo con kardex).
- **Cuentas de cliente:** registro, inicio de sesión, recuperación de contraseña por correo y "Mi cuenta" con datos, direcciones guardadas, historial de compras (descargar o reenviar facturas), método de pago preferido (solo marca y últimos 4 dígitos) y lista de deseos. Al pagar se llenan solos los datos y la dirección.
- **Acceso al panel:** el mismo inicio de sesión de la tienda; las cuentas con rol `admin` ven "Panel de administración" en su menú. `/admin` ya no tiene login propio.
- **Seguridad:** cabeceras de seguridad (CSP, X-Frame-Options, etc.), bloqueo de 15 minutos tras 5 intentos fallidos de contraseña y bitácora de las acciones del panel.
- **Contabilidad en Excel:** botón "Descargar Excel" del mes con la estructura del Excel del proyecto y fórmulas enlazadas.
- **PayPal Sandbox y correo:** configurados; la factura llega al correo del cliente con versión en texto y aviso de revisar spam.
- **Promociones:**
  - se crean en el panel (porcentaje o monto; por producto, por categoría o para toda la tienda; con fecha de inicio y fin);
  - en la tienda salen el precio tachado y la etiqueta de oferta;
  - la factura muestra el precio normal y el descuento por línea.
- **Portada:**
  - banner de ofertas a todo el ancho, estilo Uniqlo, que se llena con las promociones activas;
  - menú transparente sobre el banner;
  - el producto del banner sobre un pedestal blanco.
- **Tienda:**
  - más ancha;
  - tarjetas destacadas primeras en cada fila, en color vivo con degradado y con fotos que se turnan;
  - títulos de sección en un azul más profundo;
  - buscador de productos (lupa del encabezado o tecla `/`): busca por nombre, marca, categoría, código o característica, sin importar tildes.
- **Estado del pedido:** en el panel (Ventas → factura) se marca recibido, preparando, en camino o listo para recoger, y entregado; el cliente lo ve como una línea de avance en "Mis pedidos".
- **Páginas legales y pie de página:** `/terminos` y `/privacidad` (se generan desde `paginas/`), y un pie con enlaces de ayuda, contacto, horario y datos fiscales.

### Pendiente

1. Revisar con el licenciado la contabilidad del panel y el Excel corregido.
2. Crear una promoción de prueba en el panel y comprobar que aparece en el sitio real: en el banner, con el precio tachado y en la factura.
3. Correr `supabase/08-estado-pedido.sql` en Supabase (estado del pedido).
4. Documentación completa de este README.

## Excel del proyecto

`documentos/UNIONDEV_Archivo_Completo_corregido.xlsx` es el libro contable de octubre de 2026 con las correcciones acordadas, y coincide al centavo con la contabilidad del panel:

- capital social = total necesario para arrancar ($27,803.92); el inventario inicial se compra al contado;
- gastos de constitución y permisos reconocidos como gasto (NIIF para las PYMES, Sección 18);
- aguinaldo de 15 días (Código de Trabajo, Art. 198) y depreciación de las adecuaciones del local;
- IVA por categoría sin diferencias de redondeo.

## Scripts de base de datos

Se corren en orden en el **SQL Editor** de Supabase, con el traductor del navegador apagado:

1. `supabase/esquema.sql`
2. `supabase/datos-iniciales.sql`
3. `supabase/02-panel.sql`
4. `supabase/03-productos.sql`
5. `supabase/04-catalogo-inicial.sql`
6. `supabase/05-promociones.sql`
7. `supabase/06-contabilidad.sql`
8. `supabase/07-cuentas.sql`
9. `supabase/08-estado-pedido.sql`

## Referencias de diseño (inspo)

Las referencias visuales se buscan con el servidor MCP de inspo: `https://inspomcp.dev/api/mcp`.

En las sesiones de Claude en la nube, para que aparezca en la lista de `/mcp`, se agrega como conector personalizado en claude.ai/customize/connectors con esa dirección, y luego se abre una sesión nueva.
