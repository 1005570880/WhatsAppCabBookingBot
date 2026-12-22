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
- Captura de nombre, punto de recogida, destino, fecha y hora.
- Modalidad local o intermunicipal, cuando resulte legalmente procedente.
- Confirmación y notificaciones del estado de la reserva.
- Gestión automatizada de disponibilidad y asignación de conductores, como siguiente etapa.
- Cancelaciones, trazabilidad y calificaciones, como etapas posteriores.

El objetivo operativo es que la plataforma gestione las tareas ordinarias automáticamente, sin que el propietario tenga que intervenir en cada reserva. La automatización no sustituye la habilitación, autorización, vinculación ni demás requisitos que exija la normativa de transporte aplicable.

## Base tecnológica

- Node.js.
- MySQL y `mysql2`.
- `whatsapp-web.js` para la integración heredada con WhatsApp Web.
- `node-cron` para tareas programadas.

La integración actual utiliza WhatsApp Web y no la API oficial de WhatsApp Business Platform. Antes de un despliegue comercial debe evaluarse una integración oficial y verificarse el cumplimiento de sus condiciones.

## Desarrollo

1. Auditar y estabilizar el flujo de reservas heredado.
2. Diseñar el registro y la validación de conductores conforme al modelo de transporte que resulte legalmente aplicable.
3. Implementar asignación automatizada y control de disponibilidad.
4. Persistir estados conversacionales y de viaje.
5. Incorporar notificaciones, cancelaciones, trazabilidad y recuperación ante fallos.
6. Realizar pruebas técnicas y revisión jurídica antes de un piloto.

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
