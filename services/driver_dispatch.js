"use strict";

const ed = require("../encoder-decoder/ed");

let db;

const normalizePhone = (value) => {
  const digits = String(value || "").replace(/\D/g, "");
  return digits ? `+${digits}` : "";
};

const jidFor = (phone) => `${normalizePhone(phone).replace(/\D/g, "")}@c.us`;

const initialize = async (connection) => {
  db = connection;
  await db.query(`
    CREATE TABLE IF NOT EXISTS drivers (
      driver_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      whatsapp_no VARCHAR(20) NOT NULL UNIQUE,
      full_name VARCHAR(100) NULL,
      vehicle_type ENUM('moto','carro') NULL,
      vehicle_plate VARCHAR(12) NULL,
      approval_status ENUM('incomplete','pending','approved','rejected','suspended') NOT NULL DEFAULT 'incomplete',
      registration_step ENUM('name','vehicle','plate') NULL,
      is_available TINYINT(1) NOT NULL DEFAULT 0,
      last_assigned_at DATETIME NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_driver_dispatch (approval_status, is_available, vehicle_type, last_assigned_at)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS ride_offers (
      offer_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
      ride_id INT NOT NULL,
      driver_id BIGINT UNSIGNED NOT NULL,
      offer_status ENUM('pending','accepted','rejected','superseded') NOT NULL DEFAULT 'pending',
      offered_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      responded_at DATETIME NULL,
      UNIQUE KEY uq_ride_driver (ride_id, driver_id),
      INDEX idx_offer_ride_status (ride_id, offer_status)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  `);

  const [columns] = await db.query(
    "SELECT COLUMN_NAME FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_ride'"
  );
  const names = new Set(columns.map((column) => column.COLUMN_NAME));
  if (!names.has("dispatch_status")) {
    await db.query("ALTER TABLE user_ride ADD COLUMN dispatch_status VARCHAR(20) NOT NULL DEFAULT 'not_started'");
  }
  if (!names.has("assigned_driver_id")) {
    await db.query("ALTER TABLE user_ride ADD COLUMN assigned_driver_id BIGINT UNSIGNED NULL");
  }
};

const startRegistration = async (phone, client) => {
  const [rows] = await db.execute("SELECT * FROM drivers WHERE whatsapp_no = ?", [phone]);
  if (rows[0]?.approval_status === "approved") {
    await client.sendMessage(jidFor(phone), "Tu registro como conductor ya está aprobado. Usa *disponible* o *ocupado* para actualizar tu estado.");
    return;
  }
  if (rows[0]?.approval_status === "suspended") {
    await client.sendMessage(jidFor(phone), "Tu cuenta de conductor está suspendida. Comunícate con la administración de Conecta Sincelejo.");
    return;
  }
  await db.execute(
    `INSERT INTO drivers (whatsapp_no, approval_status, registration_step)
     VALUES (?, 'incomplete', 'name')
     ON DUPLICATE KEY UPDATE registration_step = 'name', approval_status = IF(approval_status = 'approved', 'approved', 'incomplete')`,
    [phone]
  );
  await client.sendMessage(jidFor(phone), "Registro de conductores — Conecta Sincelejo.\n\nEscribe tu nombre y apellido.");
};

const processRegistration = async (phone, body, driver, client) => {
  const text = String(body || "").trim();
  if (driver.registration_step === "name") {
    if (text.length < 3 || text.length > 100 || !/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(text)) {
      await client.sendMessage(jidFor(phone), "Escribe un nombre válido (entre 3 y 100 caracteres).");
      return true;
    }
    await db.execute("UPDATE drivers SET full_name = ?, registration_step = 'vehicle' WHERE whatsapp_no = ?", [text, phone]);
    await client.sendMessage(jidFor(phone), "¿Qué vehículo utilizarás?\n1 - Moto\n2 - Carro");
    return true;
  }
  if (driver.registration_step === "vehicle") {
    const choice = text.toLowerCase();
    const vehicle = ["1", "moto"].includes(choice) ? "moto" : ["2", "carro"].includes(choice) ? "carro" : null;
    if (!vehicle) {
      await client.sendMessage(jidFor(phone), "Responde 1 para moto o 2 para carro.");
      return true;
    }
    await db.execute("UPDATE drivers SET vehicle_type = ?, registration_step = 'plate' WHERE whatsapp_no = ?", [vehicle, phone]);
    await client.sendMessage(jidFor(phone), "Escribe la placa del vehículo, sin espacios.");
    return true;
  }
  if (driver.registration_step === "plate") {
    const plate = text.toUpperCase().replace(/\s/g, "");
    if (!/^[A-Z0-9-]{5,8}$/.test(plate)) {
      await client.sendMessage(jidFor(phone), "La placa no tiene un formato válido. Inténtalo nuevamente.");
      return true;
    }
    await db.execute(
      "UPDATE drivers SET vehicle_plate = ?, approval_status = 'pending', registration_step = NULL, is_available = 0 WHERE whatsapp_no = ?",
      [plate, phone]
    );
    await client.sendMessage(jidFor(phone), "Tu solicitud de registro fue recibida y quedó *pendiente de aprobación*. No podrás recibir servicios hasta que Conecta Sincelejo valide tu registro.");
    return true;
  }
  return false;
};

const updateDriverStatus = async (phone, action, client) => {
  const [rows] = await db.execute("SELECT full_name FROM drivers WHERE whatsapp_no = ?", [phone]);
  if (!rows.length) return "No existe un registro para ese número.";
  const transitions = {
    aprobar: { status: "approved", label: "aprobado", message: "Tu registro fue *aprobado*. Cuando estés listo para recibir solicitudes, escribe *disponible*." },
    rechazar: { status: "rejected", label: "rechazado", message: "Tu solicitud de registro no fue aprobada. Comunícate con la administración de Conecta Sincelejo." },
    suspender: { status: "suspended", label: "suspendido", message: "Tu cuenta de conductor fue *suspendida*. No podrás recibir servicios. Comunícate con la administración." },
    reactivar: { status: "approved", label: "reactivado", message: "Tu cuenta fue reactivada. Para recibir solicitudes, escribe *disponible*." },
  };
  const transition = transitions[action];
  if (!transition) return "Acción administrativa no válida.";
  await db.execute("UPDATE drivers SET approval_status = ?, is_available = 0 WHERE whatsapp_no = ?", [transition.status, phone]);
  await client.sendMessage(jidFor(phone), transition.message);
  return `Conductor ${rows[0].full_name || phone}: ${transition.label}. La disponibilidad quedó desactivada.`;
};

const getAssignedDriver = async (rideId) => {
  const [rows] = await db.execute(
    `SELECT r.dispatch_status, r.assigned_driver_id,
            d.full_name AS driver_name, d.whatsapp_no AS driver_whatsapp,
            d.vehicle_plate AS driver_plate, d.vehicle_type AS driver_vehicle
     FROM user_ride r
     LEFT JOIN drivers d ON d.driver_id = r.assigned_driver_id
     WHERE r.r_id = ? LIMIT 1`,
    [rideId]
  );
  return rows[0] || null;
};

const getRide = async (rideId) => {
  const [rows] = await db.execute("SELECT * FROM user_ride WHERE r_id = ? LIMIT 1", [rideId]);
  return rows[0] || null;
};

const dispatchNext = async (rideId, client) => {
  const conn = await db.getConnection();
  let customerPhone = null;
  let driverPhone = null;
  let offerText = null;
  let noDriver = false;
  try {
    await conn.beginTransaction();
    const [rides] = await conn.execute("SELECT * FROM user_ride WHERE r_id = ? FOR UPDATE", [rideId]);
    const ride = rides[0];
    if (!ride || ride.ride_status !== 2 || ride.assigned_driver_id) {
      await conn.rollback();
      return false;
    }

    const [existing] = await conn.execute(
      "SELECT offer_id FROM ride_offers WHERE ride_id = ? AND offer_status = 'pending' LIMIT 1",
      [rideId]
    );
    if (existing.length) {
      await conn.rollback();
      return false;
    }

    const [drivers] = await conn.execute(
      `SELECT d.* FROM drivers d
       WHERE d.approval_status = 'approved' AND d.is_available = 1
         AND d.vehicle_type = ?
         AND NOT EXISTS (
           SELECT 1 FROM ride_offers o
           WHERE o.ride_id = ? AND o.driver_id = d.driver_id
         )
         AND NOT EXISTS (
           SELECT 1 FROM ride_offers pending_offer
           WHERE pending_offer.driver_id = d.driver_id
             AND pending_offer.offer_status = 'pending'
         )
       ORDER BY d.last_assigned_at IS NOT NULL, d.last_assigned_at ASC, d.driver_id ASC
       LIMIT 1 FOR UPDATE`,
      [ride.vehicle_type || "moto", rideId]
    );

    if (!drivers.length) {
      await conn.execute("UPDATE user_ride SET dispatch_status = 'unmatched' WHERE r_id = ? AND assigned_driver_id IS NULL", [rideId]);
      customerPhone = ride.user_whatsapp_no;
      noDriver = true;
      await conn.commit();
    } else {
      const driver = drivers[0];
      const [result] = await conn.execute(
        "INSERT INTO ride_offers (ride_id, driver_id) VALUES (?, ?)",
        [rideId, driver.driver_id]
      );
      await conn.execute("UPDATE user_ride SET dispatch_status = 'offered' WHERE r_id = ?", [rideId]);
      customerPhone = ride.user_whatsapp_no;
      driverPhone = driver.whatsapp_no;
      const pickup = await ed.decode_ed(ride.pickup_location || "");
      const destination = await ed.decode_ed(ride.drop_location || "");
      offerText = [
        "*Nueva solicitud de servicio — Conecta Sincelejo*",
        `Oferta #${result.insertId}`,
        `Modalidad: ${ride.vehicle_type}`,
        `Recogida: ${pickup}`,
        `Destino: ${destination}`,
        `Contacto pasajero: ${ride.user_whatsapp_no}`,
        "",
        `Responde *ACEPTAR ${result.insertId}* o *RECHAZAR ${result.insertId}*.`,
        "La oferta se asigna al primer conductor que la acepte."
      ].join("\n");
      await conn.commit();
    }
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }

  if (noDriver) {
    await client.sendMessage(jidFor(customerPhone), "Tu solicitud quedó registrada, pero por el momento no encontramos un conductor disponible para esa modalidad. Te avisaremos si se libera uno.");
    return false;
  }
  if (driverPhone && offerText) {
    await client.sendMessage(jidFor(driverPhone), offerText);
    return true;
  }
  return false;
};

const dispatchLatestRide = async (customerPhone, client) => {
  const [rows] = await db.execute(
    "SELECT r_id FROM user_ride WHERE user_whatsapp_no = ? AND ride_status = 2 ORDER BY r_id DESC LIMIT 1",
    [normalizePhone(customerPhone)]
  );
  if (!rows.length) return false;
  await db.execute("UPDATE user_ride SET dispatch_status = 'searching' WHERE r_id = ?", [rows[0].r_id]);
  return dispatchNext(rows[0].r_id, client);
};

const respondToOffer = async (phone, offerId, accept, client) => {
  const conn = await db.getConnection();
  let rideId;
  let customerPhone;
  try {
    await conn.beginTransaction();
    const [offers] = await conn.execute(
      `SELECT o.*, d.whatsapp_no, d.full_name, d.vehicle_type, d.vehicle_plate, d.approval_status, d.is_available
       FROM ride_offers o JOIN drivers d ON d.driver_id = o.driver_id
       WHERE o.offer_id = ? AND d.whatsapp_no = ? FOR UPDATE`,
      [offerId, phone]
    );
    if (!offers.length || offers[0].offer_status !== "pending" || offers[0].approval_status !== "approved" || !offers[0].is_available) {
      await conn.rollback();
      await client.sendMessage(jidFor(phone), "La oferta no existe o ya fue respondida.");
      return true;
    }
    const offer = offers[0];
    rideId = offer.ride_id;
    const [rides] = await conn.execute("SELECT * FROM user_ride WHERE r_id = ? FOR UPDATE", [rideId]);
    if (!rides.length || rides[0].ride_status !== 2 || rides[0].assigned_driver_id) {
      await conn.execute("UPDATE ride_offers SET offer_status = 'superseded', responded_at = NOW() WHERE offer_id = ?", [offerId]);
      await conn.commit();
      await client.sendMessage(jidFor(phone), "Este servicio ya no está disponible.");
      return true;
    }
    if (accept) {
      await conn.execute("UPDATE ride_offers SET offer_status = 'accepted', responded_at = NOW() WHERE offer_id = ?", [offerId]);
      await conn.execute("UPDATE ride_offers SET offer_status = 'superseded', responded_at = NOW() WHERE ride_id = ? AND offer_id <> ? AND offer_status = 'pending'", [rideId, offerId]);
      await conn.execute("UPDATE user_ride SET assigned_driver_id = ?, dispatch_status = 'assigned' WHERE r_id = ? AND assigned_driver_id IS NULL", [offer.driver_id, rideId]);
      await conn.execute("UPDATE drivers SET is_available = 0, last_assigned_at = NOW() WHERE driver_id = ?", [offer.driver_id]);
      customerPhone = rides[0].user_whatsapp_no;
    } else {
      await conn.execute("UPDATE ride_offers SET offer_status = 'rejected', responded_at = NOW() WHERE offer_id = ?", [offerId]);
    }
    await conn.commit();
    if (accept) {
      await client.sendMessage(jidFor(phone), `Servicio #${rideId} asignado. Al terminar el viaje, responde *FINALIZADO ${rideId}* para cerrar el servicio y activar tu disponibilidad.`);
      await client.sendMessage(jidFor(customerPhone), `¡Conductor asignado!\nNombre: ${offer.full_name}\nVehículo: ${offer.vehicle_type}\nPlaca: ${offer.vehicle_plate}\nContacto del conductor: ${offer.whatsapp_no}\nCoordina directamente la recogida.`);
    } else {
      await client.sendMessage(jidFor(phone), "Oferta rechazada. Buscaremos otro conductor.");
      await dispatchNext(rideId, client);
    }
    return true;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};

const processExpiredOffers = async (client) => {
  const [expired] = await db.execute(
    `SELECT o.offer_id, o.ride_id, o.driver_id, d.whatsapp_no
     FROM ride_offers o JOIN drivers d ON d.driver_id = o.driver_id
     WHERE o.offer_status = 'pending'
       AND o.offered_at < DATE_SUB(NOW(), INTERVAL 60 SECOND)`
  );
  const rideIds = new Set();
  for (const offer of expired) {
    const [updated] = await db.execute(
      "UPDATE ride_offers SET offer_status = 'superseded', responded_at = NOW() WHERE offer_id = ? AND offer_status = 'pending'",
      [offer.offer_id]
    );
    if (!updated.affectedRows) continue;
    rideIds.add(offer.ride_id);
    await client.sendMessage(jidFor(offer.whatsapp_no), `La oferta #${offer.offer_id} venció por falta de respuesta.`).catch(() => {});
  }
  for (const rideId of rideIds) {
    await db.execute(
      "UPDATE user_ride SET dispatch_status = 'searching' WHERE r_id = ? AND assigned_driver_id IS NULL",
      [rideId]
    );
    await dispatchNext(rideId, client);
  }
};

const releaseDriverAfterCompletion = async (customerPhone, client) => {
  const [rides] = await db.execute(
    "SELECT assigned_driver_id FROM user_ride WHERE user_whatsapp_no = ? AND ride_status = 4 ORDER BY r_id DESC LIMIT 1",
    [normalizePhone(customerPhone)]
  );
  if (!rides.length || !rides[0].assigned_driver_id) return;
  const driverId = rides[0].assigned_driver_id;
  await db.execute(
    "UPDATE drivers SET is_available = 1 WHERE driver_id = ? AND approval_status = 'approved'",
    [driverId]
  );
  const [waiting] = await db.execute(
    "SELECT r_id FROM user_ride WHERE ride_status = 2 AND dispatch_status = 'unmatched' AND vehicle_type = (SELECT vehicle_type FROM drivers WHERE driver_id = ?) AND assigned_driver_id IS NULL ORDER BY registered_datetime ASC LIMIT 1",
    [driverId]
  );
  if (waiting.length) await dispatchNext(waiting[0].r_id, client);
};

const completeAssignedRide = async (phone, rideId, client) => {
  const conn = await db.getConnection();
  let customerPhone = null;
  let vehicleType = null;
  try {
    await conn.beginTransaction();
    const [drivers] = await conn.execute(
      "SELECT driver_id, full_name, approval_status FROM drivers WHERE whatsapp_no = ? AND approval_status IN ('approved', 'suspended') FOR UPDATE",
      [phone]
    );
    if (!drivers.length) {
      await conn.rollback();
      await client.sendMessage(jidFor(phone), "No tienes un registro de conductor aprobado.");
      return true;
    }
    const [rides] = await conn.execute(
      "SELECT * FROM user_ride WHERE r_id = ? AND assigned_driver_id = ? FOR UPDATE",
      [rideId, drivers[0].driver_id]
    );
    if (!rides.length || rides[0].ride_status !== 2) {
      await conn.rollback();
      await client.sendMessage(jidFor(phone), "Ese servicio no está asignado a tu cuenta o ya fue cerrado.");
      return true;
    }
    customerPhone = rides[0].user_whatsapp_no;
    vehicleType = rides[0].vehicle_type;
    await conn.execute(
      "UPDATE user_ride SET ride_status = 4, dispatch_status = 'completed' WHERE r_id = ?",
      [rideId]
    );
    await conn.execute(
      "UPDATE drivers SET is_available = IF(approval_status = 'approved', 1, 0) WHERE driver_id = ?",
      [drivers[0].driver_id]
    );
    await conn.execute("UPDATE users SET user_state = 1 WHERE user_whatsapp_no = ?", [customerPhone]);
    await conn.commit();
    await client.sendMessage(
      jidFor(phone),
      drivers[0].approval_status === "approved"
        ? `Servicio #${rideId} marcado como finalizado. Tu disponibilidad quedó activada.`
        : `Servicio #${rideId} marcado como finalizado. Tu cuenta continúa suspendida y no recibirás nuevas solicitudes.`
    );
    await client.sendMessage(jidFor(customerPhone), "El conductor reportó que el servicio finalizó. Gracias por usar Conecta Sincelejo.");
    const [waiting] = await db.execute(
      "SELECT r_id FROM user_ride WHERE ride_status = 2 AND dispatch_status = 'unmatched' AND vehicle_type = ? AND assigned_driver_id IS NULL ORDER BY registered_datetime ASC LIMIT 1",
      [vehicleType]
    );
    if (waiting.length) await dispatchNext(waiting[0].r_id, client);
    return true;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
};

const cancelLatestRide = async (customerPhone, client) => {
  const [rides] = await db.execute(
    "SELECT * FROM user_ride WHERE user_whatsapp_no = ? AND ride_status = 3 ORDER BY r_id DESC LIMIT 1",
    [normalizePhone(customerPhone)]
  );
  if (!rides.length) return false;
  const ride = rides[0];
  await db.execute(
    "UPDATE ride_offers SET offer_status = 'superseded', responded_at = NOW() WHERE ride_id = ? AND offer_status = 'pending'",
    [ride.r_id]
  );
  await db.execute("UPDATE user_ride SET dispatch_status = 'cancelled' WHERE r_id = ?", [ride.r_id]);
  if (ride.assigned_driver_id) {
    const [drivers] = await db.execute("SELECT whatsapp_no, vehicle_type FROM drivers WHERE driver_id = ?", [ride.assigned_driver_id]);
    await db.execute("UPDATE drivers SET is_available = 1 WHERE driver_id = ? AND approval_status = 'approved'", [ride.assigned_driver_id]);
    if (drivers.length) {
      await client.sendMessage(jidFor(drivers[0].whatsapp_no), `El pasajero canceló el servicio #${ride.r_id}. Tu disponibilidad quedó activada.`);
      const [waiting] = await db.execute(
        "SELECT r_id FROM user_ride WHERE ride_status = 2 AND dispatch_status = 'unmatched' AND vehicle_type = ? AND assigned_driver_id IS NULL ORDER BY registered_datetime ASC LIMIT 1",
        [drivers[0].vehicle_type]
      );
      if (waiting.length) await dispatchNext(waiting[0].r_id, client);
    }
  }
  return true;
};

const handleIncomingMessage = async ({ phone: rawPhone, body, isOwner, client }) => {
  if (!db) return false;
  const phone = normalizePhone(rawPhone);
  const text = String(body || "").trim();
  const lower = text.toLowerCase();

  if (isOwner) {
    if (lower === "conductores pendientes" || lower === "conductores") {
      const pendingOnly = lower === "conductores pendientes";
      const [drivers] = await db.execute(
        pendingOnly
          ? "SELECT full_name, whatsapp_no, vehicle_type, vehicle_plate, approval_status, is_available FROM drivers WHERE approval_status = 'pending' ORDER BY created_at ASC"
          : "SELECT full_name, whatsapp_no, vehicle_type, vehicle_plate, approval_status, is_available FROM drivers ORDER BY created_at DESC LIMIT 100"
      );
      const report = drivers.length
        ? drivers.map((item) => `- ${item.full_name || "Sin nombre"} | ${item.whatsapp_no} | ${item.vehicle_type || "Sin vehículo"} | ${item.vehicle_plate || "Sin placa"} | ${item.approval_status} | ${item.is_available ? "disponible" : "no disponible"}`).join("\n")
        : pendingOnly ? "No hay solicitudes pendientes." : "No hay conductores registrados.";
      await client.sendMessage(jidFor(phone), report);
      return true;
    }
    const adminAction = lower.match(/^(aprobar|rechazar|suspender|reactivar)\s+conductor\s+([+\d\s-]+)$/i);
    if (adminAction) {
      const target = normalizePhone(adminAction[2]);
      if (!target) {
        await client.sendMessage(jidFor(phone), "Número de WhatsApp no válido.");
      } else {
        const result = await updateDriverStatus(target, adminAction[1], client);
        await client.sendMessage(jidFor(phone), result);
      }
      return true;
    }
  }

  if (lower === "conductor" || lower === "registrarme como conductor") {
    await startRegistration(phone, client);
    return true;
  }

  const [driverRows] = await db.execute("SELECT * FROM drivers WHERE whatsapp_no = ? LIMIT 1", [phone]);
  const driver = driverRows[0];
  if (!driver) return false;

  if (driver.registration_step) return processRegistration(phone, text, driver, client);

  if (lower === "disponible" || lower === "ocupado") {
    if (driver.approval_status !== "approved") {
      await client.sendMessage(jidFor(phone), "Tu registro aún no está aprobado. No puedes activar disponibilidad.");
    } else {
      const available = lower === "disponible" ? 1 : 0;
      if (available) {
        const [activeRides] = await db.execute(
          "SELECT r_id FROM user_ride WHERE assigned_driver_id = ? AND ride_status = 2 LIMIT 1",
          [driver.driver_id]
        );
        if (activeRides.length) {
          await client.sendMessage(jidFor(phone), `Tienes el servicio #${activeRides[0].r_id} activo. Para liberar tu disponibilidad, responde *FINALIZADO ${activeRides[0].r_id}* al terminarlo.`);
          return true;
        }
      }
      await db.execute("UPDATE drivers SET is_available = ? WHERE whatsapp_no = ?", [available, phone]);
      await client.sendMessage(jidFor(phone), available
        ? "Estado actualizado: *disponible*. Recibirás solicitudes de tu modalidad."
        : "Estado actualizado: *ocupado*. No recibirás nuevas solicitudes.");
      if (available) {
        const [waiting] = await db.execute(
          "SELECT r_id FROM user_ride WHERE ride_status = 2 AND dispatch_status = 'unmatched' AND vehicle_type = ? AND assigned_driver_id IS NULL ORDER BY registered_datetime ASC LIMIT 1",
          [driver.vehicle_type]
        );
        if (waiting.length) await dispatchNext(waiting[0].r_id, client);
      }
    }
    return true;
  }

  const finishMatch = lower.match(/^finalizado\s+(\d+)$/);
  if (finishMatch) {
    return completeAssignedRide(phone, Number(finishMatch[1]), client);
  }

  const offerMatch = lower.match(/^(aceptar|rechazar)\s+(\d+)$/);
  if (offerMatch) {
    if (driver.approval_status !== "approved") {
      await client.sendMessage(jidFor(phone), "Tu registro no está aprobado.");
      return true;
    }
    return respondToOffer(phone, Number(offerMatch[2]), offerMatch[1] === "aceptar", client);
  }

  if (lower === "estado") {
    await client.sendMessage(jidFor(phone), `Registro: ${driver.approval_status}\nDisponibilidad: ${driver.is_available ? "Disponible" : "Ocupado"}\nVehículo: ${driver.vehicle_type || "Sin registrar"}`);
    return true;
  }

  return false;
};

module.exports = { initialize, handleIncomingMessage, dispatchLatestRide, processExpiredOffers, releaseDriverAfterCompletion, cancelLatestRide, getAssignedDriver };
