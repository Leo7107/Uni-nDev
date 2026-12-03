# Tienda UniónDev

Tienda en línea de **UNIONDEV, S.A. de C.V.**, comercio de computadoras y periféricos en San Salvador. Es el proyecto final de la materia **Técnicas Contables**: una tienda que vende, factura, controla su inventario y lleva su propia contabilidad.

**Sitio:** https://uniondev-sv.vercel.app

> La empresa es **ficticia**. Los pagos se hacen en modo de prueba (PayPal Sandbox y una pasarela de demostración), así que no se cobra dinero real.

---

## Contenido

1. [Qué incluye](#qué-incluye)
2. [Cómo se usa](#cómo-se-usa)
3. [Contabilidad](#contabilidad)
4. [Excel del proyecto](#excel-del-proyecto)
5. [Base de datos](#base-de-datos)
6. [Seguridad y datos personales](#seguridad-y-datos-personales)
7. [Estructura del proyecto](#estructura-del-proyecto)
8. [Tecnologías](#tecnologías)
9. [Correr el proyecto en tu computadora](#correr-el-proyecto-en-tu-computadora)
10. [Pendiente](#pendiente)

---

## Qué incluye

### Tienda

- **Catálogo** de 28 productos en 11 categorías (laptops, tablets, monitores, teclados, mouse, audio, impresoras, almacenamiento, componentes, redes y energía), cada uno con fotos, ficha técnica y existencias.
- **Versiones por encargo**: otra capacidad de memoria o de almacenamiento, con su propio precio.
- **Portada**:
  - banner de ofertas a todo el ancho, que se llena solo con las promociones activas;
  - tarjetas destacadas en color y estantes por categoría.
- **Buscador**: lupa del encabezado o tecla `/`. Busca por nombre, marca, categoría, código o característica, sin importar tildes.
- **Carrito** que se guarda al recargar la página.
- **Promociones**: precio tachado, etiqueta de oferta y descuento en la factura.
- **Páginas legales**: `/terminos` (Términos y condiciones) y `/privacidad` (Política de privacidad).
- **Pie de página** con ayuda, contacto, horario y datos fiscales.
- **Páginas de producto preparadas para Google**: título, descripción y mapa del sitio.

### Pago y factura

- **Formas de pago**:
  - PayPal (Sandbox);
  - tarjeta de prueba, con código de verificación en algunas tarjetas;
  - efectivo;
  - transferencia.
- **Entrega**: recoger en tienda (gratis) o a domicilio ($4.00 con IVA) en los municipios de San Salvador.
- **Factura de consumidor final**:
  - número de control y correlativo;
  - IVA incluido en el precio;
  - descarga en PDF;
  - envío automático al correo que el cliente escribe al pagar, con una versión en texto y un aviso de revisar spam.
- El total se **recalcula en el servidor**: el navegador no puede cambiar precios ni descuentos.

### Cuentas de cliente

- **Acceso**: registro, inicio de sesión y recuperación de contraseña por correo.
- **Mi cuenta** tiene seis secciones:
  - **Mis datos**: nombre, teléfono y DUI.
  - **Direcciones** guardadas, con una predeterminada.
  - **Mis pedidos**: historial de compras con el estado de la entrega. Desde ahí se descarga la factura o se reenvía al correo.
  - **Lista de deseos**: el corazón de cada producto.
  - **Método de pago preferido**: solo la marca y los últimos 4 dígitos.
  - **Contraseña**.
- **Al pagar**, si la persona tiene sesión abierta, se llenan solos sus datos y su dirección.
- Comprar **sin cuenta** también es posible.

### Panel de administración (`/admin`)

Se entra con el mismo inicio de sesión de la tienda. Las cuentas con rol `admin` ven "Panel de administración" en su menú.

| Pestaña | Para qué sirve |
| --- | --- |
| **Resumen** | Ventas del mes, inventario valorizado, últimas facturas y productos con pocas existencias. |
| **Productos** | Crear y editar productos: ficha, fotos, versiones, precio y visibilidad. |
| **Promociones** | Descuentos en % o en $, por producto, por categoría o para toda la tienda, con fecha de inicio y de fin. |
| **Inventario** | Compras de mercadería (recalculan el costo promedio) y ajustes por conteo, daño o pérdida. Kardex por producto. |
| **Ventas** | Facturas del mes. En cada una se puede marcar el estado del pedido, reenviar la factura al correo del cliente o anularla. |
| **Libro de ventas** | Libro de ventas a consumidor final del mes. |
| **Contabilidad** | Todo el ciclo contable (ver la sección [Contabilidad](#contabilidad)) y el botón **Descargar Excel**. |
| **Bitácora** | Quién hizo qué y cuándo en el panel. |

### Estado del pedido

- **Recoger en tienda**: Recibido → Preparando → Listo para recoger → Entregado.
- **Entrega a domicilio**: Recibido → Preparando → En camino → Entregado.

El administrador lo cambia en **Ventas**. El cliente lo ve en **Mis pedidos** como una línea de avance, con la fecha de cada paso.

---

## Cómo se usa

### Como cliente

1. Busca un producto con la lupa o recorre las categorías.
2. Agrégalo al carrito y toca **Pagar**.
3. Escribe tus datos y elige la entrega y la forma de pago.
4. Al confirmar, se muestra la factura para descargarla y te llega al correo.
5. Si creaste una cuenta, la compra aparece en **Mi cuenta → Mis pedidos**, con su estado.

Para probar PayPal se usa una cuenta compradora de **PayPal Sandbox**. Para probar con tarjeta, la página de pago ofrece tarjetas de prueba.

### Como administrador

1. Inicia sesión en la tienda con tu cuenta de administrador.
2. Abre tu menú (el ícono de persona) y elige **Panel de administración**.
3. Para:
   - **una compra a un proveedor**: Inventario → Registrar compra;
   - **atender un pedido**: Ventas → abre la factura → marca el estado;
   - **anular una venta**: Ventas → abre la factura → escribe el motivo → Anular. Las unidades vuelven al inventario y la contabilidad se corrige sola;
   - **cerrar el mes**: Contabilidad → Cierre del mes;
   - **bajar el libro del mes**: Contabilidad → **Descargar Excel**.

---

## Contabilidad

La pestaña **Contabilidad** lleva el ciclo contable completo de la empresa.

### Método

- **Inventario perpetuo con kardex** a **costo promedio ponderado**.
- **Octubre de 2026** es el ejercicio del Excel del proyecto (constitución de la empresa y primer mes). Coincide al centavo con el Excel corregido.
- **Desde noviembre**, cada operación de la tienda genera su partida automáticamente:
  - **venta** → ingreso, IVA débito fiscal y costo de venta;
  - **anulación** → reversión de la venta;
  - **compra de mercadería** → inventario e IVA crédito fiscal;
  - **ajuste de inventario** → faltante o sobrante.

### Secciones

| Sección | Contenido |
| --- | --- |
| **Libro diario** | Partidas numeradas: de operación, de ajuste (A-n) y de cierre (C-n). Permite agregar partidas manuales. |
| **Libro mayor** | Cuentas T con saldos. |
| **Hoja de trabajo** | Balance de comprobación, ajustes, balance ajustado y cierre. |
| **Estados financieros** | Estado de resultados, balance general y estado de cambios en el patrimonio. |
| **Cierre del mes** | Partidas de ajuste (ajuste de inventario al kardex, depreciación, aguinaldo, vacaciones y liquidación del IVA) y de cierre (pérdidas y ganancias, ISR y reserva legal). Un mes cerrado se puede reabrir. |
| **Planilla** | Salarios, ISSS, AFP y renta (tabla del Decreto Ejecutivo n.º 10 de 2025), con cuotas patronales. |
| **Costos mensuales** | Alquiler, servicios y otros gastos fijos del mes. |
| **Activo fijo** | Activos con su depreciación mensual y acumulada. |
| **Inventario por categoría** | Existencias valorizadas y IVA por categoría. |
| **Catálogo de cuentas** | Cuentas de activo, pasivo, patrimonio, costos, gastos e ingresos. |
| **Control** | Verifica que todo cuadre: diario, mayor, balance y patrimonio. |

### Criterios aplicados

- **Capital social** = total necesario para arrancar ($27,803.92). El inventario inicial se compra al contado.
- **Gastos de constitución y permisos**: se reconocen como gasto (NIIF para las PYMES, Sección 18, párrafo 18.15).
- **Aguinaldo** de 15 días (Código de Trabajo, Art. 198).
- **Adecuaciones del local**: se deprecian al 25 % anual.
- **Impuesto sobre la renta** del 25 % sobre la utilidad del mes, si la hay.
- **Reserva legal**: 7 % de la utilidad neta, hasta llegar a la quinta parte del capital social (Código de Comercio, Art. 123).
- **Redondeo** igual al de Excel. El IVA por categoría se reparte sin diferencias de centavos.

### Cifras de octubre de 2026

| Concepto | Monto |
| --- | --- |
| Total del libro diario | $97,363.98 |
| Resultado del ejercicio | −$4,116.88 |
| Total del balance general | $25,119.24 |
| Patrimonio | $23,687.04 |

---

## Excel del proyecto

- **`documentos/UNIONDEV_Archivo_Completo_corregido.xlsx`**: libro contable de octubre de 2026 con los criterios de arriba. Su hoja **Control** marca todo en orden.
- **Botón "Descargar Excel"** del panel: genera el libro de cualquier mes con la misma estructura y con fórmulas enlazadas entre hojas. Trae 14 hojas:
  - Resumen general, Supuestos, Libro diario, Libro mayor y Balance de comprobación;
  - Estado de resultados, Balance general y Cambios en el patrimonio;
  - Planilla, Costos mensuales, Inventario y Resumen por categoría;
  - Inversión inicial y Control.

---

## Base de datos

La base de datos está en **Supabase** (PostgreSQL). Los scripts se corren **en orden** en el **SQL Editor** de Supabase, con el traductor del navegador apagado. Todos se pueden volver a correr sin dañar los datos, excepto `datos-iniciales.sql` y `04-catalogo-inicial.sql`, que se corren una sola vez.

| # | Script | Qué hace |
| --- | --- | --- |
| 1 | `supabase/esquema.sql` | Productos, facturas, detalle y kardex. Función `emitir_factura` y vistas del libro de ventas. |
| 2 | `supabase/datos-iniciales.sql` | Inventario inicial del Excel. |
| 3 | `supabase/02-panel.sql` | Compras, ajustes de inventario y anulación de facturas. |
| 4 | `supabase/03-productos.sql` | Fichas de producto administrables y almacenamiento de fotos. |
| 5 | `supabase/04-catalogo-inicial.sql` | Copia las fichas y fotos del catálogo a la base de datos. |
| 6 | `supabase/05-promociones.sql` | Promociones y descuentos por línea de factura. |
| 7 | `supabase/06-contabilidad.sql` | Catálogo de cuentas, partidas, planilla, activos, supuestos y el ejercicio de octubre. |
| 8 | `supabase/07-cuentas.sql` | Perfiles, direcciones, lista de deseos, bloqueo por intentos y bitácora. |
| 9 | `supabase/08-estado-pedido.sql` | Estado del pedido y su historial. |

Para que el enlace de **recuperar contraseña** lleve a la tienda, en Supabase → Authentication → URL Configuration deben estar estos dos valores:

- **Site URL:** `https://uniondev-sv.vercel.app`
- **Redirect URL:** `https://uniondev-sv.vercel.app/cuenta`

---

## Seguridad y datos personales

- **Acceso a la base de datos**: solo el servidor lee y escribe. Las tablas tienen RLS activado y no hay acceso público.
- **Claves privadas** (Supabase, PayPal, Gmail): nunca están en el código ni en este repositorio. Se guardan como variables de entorno del hospedaje.
- **Contraseñas**: las guarda Supabase Auth cifradas.
- **Bloqueo por intentos**: después de **5 intentos fallidos**, la cuenta se bloquea **15 minutos**.
- **Tarjetas**: la tienda **nunca guarda el número completo**, solo la marca y los últimos 4 dígitos.
- **Cabeceras de seguridad**: Content-Security-Policy, X-Frame-Options, HSTS, Referrer-Policy y Permissions-Policy.
- **Límites de peticiones** por dirección IP en el inicio de sesión, el pago y el correo.
- **Bitácora** de cada acción del panel: usuario, acción, detalle, IP y hora.
- **Correo de la factura**: se reenvía siempre al correo que el cliente escribió al comprar, nunca a otro.

---

## Estructura del proyecto

```
api/                 Funciones del servidor (Node.js)
  pedido.js            valida el pedido, emite la factura y la envía por correo
  paypal/              crea y cobra las órdenes de PayPal
  catalogo.js          catálogo público (sin costos)
  inventario.js        existencias actuales
  pagina.js            páginas de producto y mapa del sitio
  cuenta.js            cuentas de cliente y "Mi cuenta"
  admin.js             acciones del panel
  config.js            datos públicos para el navegador
  _auth.js, _db.js, _util.js, _facturas.js, _catalogo.js   código compartido
  _contab.js           acciones de la contabilidad
  _excel.js            libro contable en Excel
lib/                 Código que usan el servidor y el navegador
  datos.js             catálogo base del Excel
  factura.js           cálculo y PDF de la factura
  contabilidad.js      planilla, cierre, hoja de trabajo y estados financieros
  logo.js, seo.js
public/              Lo que se publica
  css/, js/, img/      estilos, scripts de la tienda y fotos
  admin/               panel de administración
paginas/             Contenido de Términos y Privacidad
plantilla.html       Plantilla de la tienda
scripts/
  build.js             genera index.html, páginas de producto, páginas legales y copia lib/ a public/js
  dev.js               servidor local de prueba
supabase/            Scripts de la base de datos
documentos/          Excel del proyecto corregido
```

---

## Tecnologías

- **Tienda y panel:** HTML, CSS y JavaScript, sin frameworks.
- **Servidor:** funciones de Node.js.
- **Base de datos y cuentas:** Supabase (PostgreSQL, Auth y Storage).
- **Pagos:** PayPal REST API (Sandbox).
- **Factura en PDF:** jsPDF. **Correo:** Nodemailer con Gmail.
- **Excel:** ExcelJS.

---

## Correr el proyecto en tu computadora

Se necesita Node.js 18 o más reciente.

```bash
npm install
```

```bash
npm run dev
```

Luego abre `http://localhost:3000`. Sin conexión a la base de datos, la tienda muestra el catálogo base del Excel. El pago, las cuentas y el panel necesitan las claves de Supabase en las variables de entorno.

---

## Pendiente

1. Revisar con el licenciado la contabilidad del panel y el Excel corregido.
2. Crear una promoción de prueba y comprobar que aparece en el banner, en las tarjetas y en la factura. Después, anular la venta de prueba.

---

*Proyecto académico de Técnicas Contables · 2026.*
