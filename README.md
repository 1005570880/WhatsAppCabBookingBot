# Conecta Sincelejo

**Conecta Sincelejo** es un proyecto en desarrollo para facilitar, desde WhatsApp, la solicitud y gestión de servicios locales en Sincelejo y su zona de influencia.

La idea es construir una herramienta sencilla que conecte a personas que necesitan un servicio con prestadores disponibles, con procesos claros de solicitud, confirmación y seguimiento.

> **Estado del proyecto:** prototipo en desarrollo. Se incorporaron módulos iniciales de servicios locales, despacho y conversación por WhatsApp. La operación integral, las validaciones automáticas, la persistencia de sesiones y las pruebas de integración siguen pendientes.

## Alcance inicial

La plataforma se orientará a actividades y servicios que puedan ofrecerse legalmente, por ejemplo:

- Domicilios y entregas.
- Mandados y diligencias.
- Servicios técnicos y reparaciones.
- Plomería, electricidad y mantenimiento.
- Comercios y prestadores locales.

La publicación de servicios y cualquier modalidad de transporte de pasajeros deberán cumplir previamente los requisitos legales y de habilitación aplicables. Este repositorio no debe utilizarse para ofrecer transporte público no autorizado.

## Objetivos de desarrollo

1. **Solicitudes por WhatsApp:** adaptar el flujo de conversación para que una persona describa el servicio que necesita.
2. **Registro de prestadores:** crear perfiles, categorías y estados de disponibilidad.
3. **Ubicación:** permitir que el usuario comparta su ubicación cuando sea pertinente y con su consentimiento.
4. **Asignación:** desarrollar reglas para seleccionar prestadores disponibles, evitando asignaciones duplicadas.
5. **Operación autónoma:** automatizar confirmaciones, cancelaciones, seguimiento, cierre, reputación y gestión de incidencias, sin que el propietario tenga que intervenir en las operaciones ordinarias.

El esquema y las operaciones de datos iniciales están incorporados. El motor de ofertas transaccionales y un primer flujo conversacional están conectados en el código, pero todavía no han sido probados contra una instancia MySQL ni mediante una sesión real de WhatsApp.

## Base tecnológica heredada

El proyecto parte de un bot de reservas construido con:

- Node.js.
- MySQL y `mysql2`.
- `whatsapp-web.js` para interactuar con WhatsApp Web.
- `dotenv` para configuración mediante variables de entorno.
- `node-cron` para tareas programadas.
- Módulos propios para usuarios, solicitudes, propietarios y estados de conversación.

La integración `whatsapp-web.js` automatiza WhatsApp Web y no equivale a la API oficial de WhatsApp Business Platform. Puede sufrir desconexiones y está sujeta a las condiciones de WhatsApp. Antes de una operación comercial, se debe evaluar una integración oficial.

## Ejecución local

### Requisitos

- Node.js compatible con las opciones de ejecución definidas en `package.json`.
- MySQL 8 o un entorno Docker con Docker Compose.
- Una cuenta de WhatsApp para las pruebas de vinculación.

### Clonar este repositorio

```bash
git clone https://github.com/1005570880/WhatsAppCabBookingBot.git
cd WhatsAppCabBookingBot
```

### Iniciar MySQL con Docker (opcional)

```bash
docker compose up -d
```

### Instalar dependencias

```bash
npm install
```

### Configurar variables de entorno

Copiar la plantilla y editar la contraseña:

```bash
cp .env.example .env
```

El archivo `.env` se mantiene fuera de Git. Para Docker Compose, define una contraseña segura en `MYSQL_ROOT_PASSWORD`. La aplicación utiliza estos parámetros:

- `DB_HOST`
- `DB_USERNAME`
- `DB_PASSWORD`
- `MYSQL_DATABASE`
- `TIME_ZONE`

No publicar el archivo `.env`, contraseñas, tokens ni credenciales. El repositorio no debe contener secretos reales.

### Ejecutar

```bash
npm run start
```

Al iniciar, el programa puede mostrar un código QR en la terminal para vincular WhatsApp. Escanearlo únicamente con la cuenta de prueba destinada a este proyecto.

## Módulo inicial de servicios locales

Se agregó una migración aditiva en `database/migrations/001_local_services.sql`. Crea tablas para categorías, prestadores, solicitudes y ofertas, sin alterar las tablas heredadas de reservas.

Para aplicarla manualmente después de crear la base de datos:

```bash
mysql -h 127.0.0.1 -u root -p conecta_sincelejo < database/migrations/001_local_services.sql
```

El módulo `services/local_services.js` expone operaciones de base de datos para:
- Consultar categorías activas.
- Registrar prestadores (el esquema actual los deja pendientes; el siguiente desarrollo debe sustituir la aprobación manual por validaciones automáticas y reglas de elegibilidad).
- Cambiar disponibilidad de prestadores activos.
- Actualizar coordenadas de prestadores activos.
- Crear solicitudes de servicios.
- Buscar prestadores activos y disponibles por proximidad, usando ubicaciones actualizadas en los últimos 15 minutos.

La búsqueda por proximidad devuelve candidatos activos y disponibles con ubicación reciente. El módulo `services/dispatch.js` incorpora:
- Oferta secuencial a un prestador cercano, evitando repetir prestadores para la misma solicitud.
- Ventana de respuesta de tres minutos y expiración de ofertas vencidas.
- Aceptación/rechazo de ofertas con transacciones y bloqueos de fila para reducir condiciones de carrera.
- Al aceptar, marca al prestador como ocupado y asigna la solicitud; las demás ofertas pendientes se cancelan.

El módulo `services/whatsapp_flow.js` incorpora un primer flujo de conversación: saludo, selección de categoría, descripción, recepción de ubicación o dirección, creación de solicitud y envío de una oferta al prestador. El prestador puede responder `ACEPTAR <id>` o `RECHAZAR <id>`. La sesión conversacional se mantiene actualmente en memoria y se pierde al reiniciar el proceso; debe persistirse antes de un piloto público. Tampoco se ha ejecutado una prueba de integración contra MySQL ni se ha verificado la entrega real de mensajes; deben probarse antes de habilitar usuarios reales.

Durante el arranque, el pool se configura mediante `localServices.configure(pool)` y `dispatch.configure(pool)`. El módulo de despacho expone `dispatchNextProvider({ requestId, radiusKm })` y `respondToOffer({ offerId, providerWhatsapp, decision })`.

## Principio de automatización

Conecta Sincelejo se diseña para que el propietario no tenga que intervenir en la operación diaria. El alta de prestadores, validación de requisitos, activación, asignación, notificaciones, seguimiento, pagos (si se habilitan), calificaciones, cancelaciones y medidas ante incumplimientos deben ejecutarse mediante reglas y procesos automáticos. No se plantea un panel que dependa de aprobaciones manuales del propietario.

La automatización no debe equivaler a aceptar información no verificada: las comprobaciones de identidad, documentos, antecedentes o habilitaciones que requieran fuentes externas necesitarán proveedores de verificación e integraciones legítimas. Los casos que no superen las reglas automáticas deben quedar bloqueados o suspendidos y recibir instrucciones automáticas; las incidencias excepcionales podrán escalarse a un canal de soporte sin exigir intervención operativa del propietario.

## Conversación básica por WhatsApp

El MVP incluye una conversación de texto sencilla:

**Cliente**
1. Escribe `HOLA` o `MENU`.
2. Selecciona una categoría.
3. Describe el servicio.
4. Comparte la ubicación GPS desde WhatsApp.
5. El sistema registra la solicitud y, si encuentra un prestador activo y disponible cercano, le envía una oferta.

**Prestador**
1. Escribe `PRESTADOR` para iniciar el registro.
2. Indica nombre, categoría, descripción y ubicación GPS.
3. Acepta las condiciones.
4. El registro queda en estado `pending` hasta completar la verificación.

**Comandos básicos del prestador**
- `ESTADO`: consulta estado del registro y disponibilidad.
- `DISPONIBLE`: activa recepción de solicitudes, solo si la cuenta está activa.
- `FUERA DE SERVICIO`: deja de recibir nuevas ofertas.
- `UBICACION`: solicita actualizar la ubicación GPS.
- `ACEPTAR <número>` / `RECHAZAR <número>`: responde a una oferta recibida.
- `CANCELAR`: cancela la conversación en curso.

El estado de conversación de este MVP vive en memoria: un reinicio del proceso puede reiniciar conversaciones incompletas. La asignación automática solo funciona con ubicación GPS y prestadores activos con ubicación reciente. No se habilita la activación automática de prestadores hasta integrar una verificación de identidad y las validaciones aplicables. Por tanto, el flujo conversacional está implementado, pero el ciclo completo de prestación aún no está listo para producción.

## Seguridad y datos

- Utilizar datos ficticios durante el desarrollo.
- No almacenar información personal innecesaria.
- Proteger las credenciales y las sesiones de WhatsApp.
- No subir carpetas de sesión, archivos `.env` ni bases de datos con datos reales.
- Antes de producción, implementar controles de acceso, copias de seguridad, tratamiento de datos personales y monitoreo.

## Origen

Este repositorio es una adaptación del proyecto **WhatsApp Cab Booking Bot**, originalmente publicado por [codeterrayt](https://github.com/codeterrayt/WhatsAppCabBookingBot). Se conserva el reconocimiento del proyecto de origen y su licencia, disponible en el archivo [LICENSE](LICENSE).

## Próximos hitos

- [ ] Auditar y estabilizar la ejecución del proyecto heredado.
- [ ] Automatizar el onboarding y la validación de prestadores sin aprobaciones manuales.
- [ ] Persistir los estados conversacionales en MySQL y recuperar sesiones tras reinicios.
- [ ] Automatizar expiraciones, reintentos de asignación, recordatorios y cierre de solicitudes.
- [ ] Implementar monitoreo, alertas y recuperación automática ante fallos.
- [x] Incorporar un primer flujo conversacional de solicitudes por WhatsApp (pendiente de pruebas reales).
- [x] Diseñar el esquema y las operaciones básicas de registro de prestadores.
- [x] Incorporar campos y operaciones básicas de ubicación y disponibilidad.
- [x] Implementar el motor transaccional de ofertas y aceptación (pendiente de pruebas de integración y conexión a WhatsApp).
- [ ] Revisar privacidad, seguridad y cumplimiento normativo antes de cualquier piloto.

---

**Conecta Sincelejo — servicios locales, más cerca.**
