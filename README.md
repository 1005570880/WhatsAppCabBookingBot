# Conecta Sincelejo

**Transporte de pasajeros por WhatsApp.**

Conecta Sincelejo es un proyecto en desarrollo cuyo único objeto es facilitar la solicitud y coordinación de viajes de pasajeros en Sincelejo y su zona de influencia. No ofrece domicilios, mensajería, mandados, reparaciones ni servicios diferentes al transporte de pasajeros.

> **Estado:** prototipo en desarrollo. El repositorio conserva el flujo heredado de reservas de transporte y requiere auditoría, adaptación operativa, pruebas y revisión normativa antes de cualquier piloto.

## Modalidades de transporte

- **Moto:** modalidad principal de la plataforma.
- **Carro:** alternativa disponible en el mismo flujo de solicitud.
- El pasajero elige moto o carro al iniciar la reserva; ambos son exclusivamente para transporte de pasajeros.

## Alcance funcional

- Solicitud de un viaje por WhatsApp.
- Captura de nombre, modalidad de vehículo, punto de recogida y destino.
- Confirmación y notificaciones del estado de la reserva.
- Registro de conductores, disponibilidad y asignación automatizada por modalidad.
- Cancelación de solicitudes, vencimiento de ofertas y cierre de servicios por el conductor.

El objetivo operativo es que la plataforma gestione las tareas ordinarias automáticamente, sin que el propietario tenga que intervenir en cada reserva. La automatización no sustituye la habilitación, autorización, vinculación ni demás requisitos que exija la normativa de transporte aplicable.

Antes de usar los comandos administrativos, configura `ADMIN_WHATSAPP_NUMBERS` en el archivo local `.env` con el indicativo internacional y sin signos (Colombia: `57` + número), separados por comas. El administrador puede consultar solicitudes con `conductores pendientes` y el listado general con `conductores`. También puede suspender una cuenta con `suspender conductor +57XXXXXXXXXX` o reactivarla con `reactivar conductor +57XXXXXXXXXX`; la reactivación no activa la disponibilidad automáticamente. Mantén este número fuera del repositorio público. Si la misma cuenta de WhatsApp está vinculada al bot y actúa como administradora, envía esos comandos desde el chat de WhatsApp contigo mismo; el bot procesa únicamente mensajes propios dirigidos a su propia cuenta. Los mensajes propios enviados a otros chats no se interpretan como órdenes administrativas.

## Registro y asignación de conductores

El prototipo incorpora un flujo inicial de registro y despacho:

1. El pasajero elige moto o carro, comparte el punto de recogida y escribe el destino. La solicitud inmediata no exige fecha, horario, ida/regreso ni selección de tarifa.
2. El interesado en conducir escribe **CONDUCTOR** por WhatsApp.
3. Registra nombre, modalidad (moto o carro) y placa; la solicitud queda pendiente de revisión administrativa.
4. Un administrador autorizado consulta solicitudes con `conductores pendientes`, revisa el listado con `conductores`, y aprueba con `aprobar conductor +57XXXXXXXXXX` o rechaza con `rechazar conductor +57XXXXXXXXXX`. También puede suspender o reactivar cuentas con `suspender conductor +57XXXXXXXXXX` y `reactivar conductor +57XXXXXXXXXX`.
5. El conductor aprobado activa o pausa su disponibilidad con `disponible` y `ocupado`.
6. Al confirmar el pasajero, el sistema ofrece el servicio a un conductor disponible de la misma modalidad. Responde `aceptar ID` o `rechazar ID`; si no responde en aproximadamente un minuto o rechaza, el sistema intenta con otro conductor.
7. La primera aceptación válida asigna el servicio y notifica al pasajero con los datos de contacto del conductor.
8. Al terminar, el conductor responde `finalizado ID_SERVICIO` para cerrar el servicio y liberar su disponibilidad. El pasajero puede consultar el estado con la opción 11 o cancelar con la opción 12.

La aprobación técnica dentro del prototipo no equivale a una habilitación legal, ni valida por sí sola la idoneidad del conductor, la propiedad del vehículo, seguros, licencias o autorizaciones exigibles. Esos controles deben implementarse y verificarse antes de cualquier operación real. La asignación automática es una función de software, no una autorización para prestar transporte.

## Base tecnológica

- Node.js.
- MySQL y `mysql2`.
- `whatsapp-web.js` para la integración heredada con WhatsApp Web.
- `node-cron` para tareas programadas.

La integración actual utiliza WhatsApp Web y no la API oficial de WhatsApp Business Platform. Antes de un despliegue comercial debe evaluarse una integración oficial y verificarse el cumplimiento de sus condiciones.

## Desarrollo

1. Ejecutar pruebas de integración con una base de datos limpia y una cuenta de WhatsApp de pruebas.
2. Incorporar validación documental y controles operativos de conductores, según el modelo legal autorizado.
3. Migrar la integración a la API oficial de WhatsApp Business Platform si el modelo comercial lo requiere.
4. Añadir monitoreo, trazabilidad, recuperación ante fallos y pruebas de carga.
5. Realizar revisión jurídica y de protección de datos antes de un piloto.

## Despliegue de prueba y vinculación de WhatsApp

El contenedor está preparado para un servicio persistente (por ejemplo, Railway) porque WhatsApp Web requiere mantener un proceso Node.js y una sesión de navegador. No se debe desplegar este proceso como una función serverless convencional.

- El panel web de vinculación se publica en el puerto `PORT` de la plataforma y exige autenticación HTTP Basic mediante `QR_DASHBOARD_USER` y `QR_DASHBOARD_PASSWORD`.
- El QR solo se conserva en memoria y se entrega al navegador autenticado; no se guarda en archivos ni se escribe su contenido en los logs.
- Configura un volumen persistente montado en `/app/.wwebjs_auth` para conservar la sesión de WhatsApp después de reinicios.
- Configura una base de datos MySQL persistente y las variables `DB_HOST`, `DB_USERNAME`, `DB_PASSWORD`, `MYSQL_DATABASE` y `TIME_ZONE=-05:00`.
- Configura `ADMIN_WHATSAPP_NUMBERS` con el número administrador en formato internacional sin signos (por ejemplo, `57XXXXXXXXXX`).
- Define credenciales largas y únicas para el panel. No uses el mismo número de WhatsApp como contraseña.
- Abre la URL del servicio desde el portátil, inicia sesión en el panel y escanea el QR desde WhatsApp > Dispositivos vinculados > Vincular dispositivo.

El repositorio no contiene credenciales ni una sesión autenticada. El QR solo aparecerá después de desplegar e iniciar correctamente el servicio, conectar MySQL y configurar las variables privadas. La vinculación final requiere que el titular escanee el QR desde su teléfono.

## Ejecución local

Requisitos: Node.js compatible con `package.json`, MySQL y una cuenta de WhatsApp destinada a pruebas.

```bash
git clone https://github.com/1005570880/WhatsAppCabBookingBot.git
cd WhatsAppCabBookingBot
npm install
cp .env.example .env
npm run start
```

Configura en `.env` las variables de conexión a MySQL. No publiques credenciales, tokens, archivos de sesión ni datos personales.

## Seguridad y cumplimiento

- Usar datos ficticios durante el desarrollo.
- Minimizar y proteger los datos personales.
- No almacenar documentos o credenciales innecesarios.
- No iniciar operación pública sin verificar la legalidad del modelo de transporte, las habilitaciones y autorizaciones exigibles.
- La plataforma no debe presentar como legal una modalidad de transporte que no esté autorizada.

## Origen

Este repositorio adapta el proyecto [WhatsApp Cab Booking Bot](https://github.com/codeterrayt/WhatsAppCabBookingBot). Se conserva el reconocimiento del proyecto de origen y su licencia, disponible en `LICENSE`.

---

**Conecta Sincelejo — transporte de pasajeros por WhatsApp.**
