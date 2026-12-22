# Conecta Sincelejo

**Conecta Sincelejo** es un proyecto en desarrollo para facilitar, desde WhatsApp, la solicitud y gestión de servicios locales en Sincelejo y su zona de influencia.

La idea es construir una herramienta sencilla que conecte a personas que necesitan un servicio con prestadores disponibles, con procesos claros de solicitud, confirmación y seguimiento.

> **Estado del proyecto:** prototipo en adaptación. El código heredado permite gestionar solicitudes de reserva y confirmaciones por WhatsApp; la geolocalización, el registro autónomo de prestadores y la asignación automática todavía deben desarrollarse y probarse.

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
5. **Gestión:** incorporar herramientas para confirmar, cancelar y cerrar solicitudes.

El esquema y las operaciones de datos iniciales están incorporados. El motor de ofertas transaccionales también está implementado como módulo, pero todavía no está conectado al flujo conversacional ni ha sido probado contra una instancia MySQL.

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
- Registrar prestadores (quedan pendientes de aprobación).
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
- [x] Incorporar un primer flujo conversacional de solicitudes por WhatsApp (pendiente de pruebas reales).
- [x] Diseñar el esquema y las operaciones básicas de registro de prestadores.
- [x] Incorporar campos y operaciones básicas de ubicación y disponibilidad.
- [x] Implementar el motor transaccional de ofertas y aceptación (pendiente de pruebas de integración y conexión a WhatsApp).
- [ ] Revisar privacidad, seguridad y cumplimiento normativo antes de cualquier piloto.

---

**Conecta Sincelejo — servicios locales, más cerca.**
