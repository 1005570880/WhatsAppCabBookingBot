"use strict";

const { before, after, beforeEach, test } = require("node:test");
const assert = require("node:assert/strict");
const mysql = require("mysql2/promise");
const dispatch = require("../services/driver_dispatch");

const required = ["TEST_DB_HOST", "TEST_DB_USER", "TEST_DB_PASSWORD", "TEST_DB_NAME"];
const missing = required.filter((key) => !process.env[key]);

if (missing.length) {
  test("driver dispatch integration suite requires a dedicated test database", { skip: "Missing " + missing.join(", ") }, () => {});
} else {
  let pool;
  const messages = [];
  const client = {
    async sendMessage(to, body) {
      messages.push({ to, body });
      return {};
    },
  };

  const admin = "+573000000001";
  const passenger = "+573000000002";

  const addDriver = async (phone, vehicle = "moto", status = "approved", available = 1) => {
    const [result] = await pool.execute(
      "INSERT INTO drivers (whatsapp_no, full_name, vehicle_type, vehicle_plate, approval_status, is_available) VALUES (?, ?, ?, ?, ?, ?)",
      [phone, "Conductor " + phone, vehicle, "ABC123", status, available]
    );
    return result.insertId;
  };

  const addRide = async (phone = passenger, vehicle = "moto", status = 2) => {
    const [result] = await pool.execute(
      "INSERT INTO user_ride (user_whatsapp_no, vehicle_type, ride_status, pickup_location, drop_location) VALUES (?, ?, ?, '', '')",
      [phone, vehicle, status]
    );
    return result.insertId;
  };

  before(async () => {
    pool = mysql.createPool({
      host: process.env.TEST_DB_HOST,
      port: Number(process.env.TEST_DB_PORT || 3306),
      user: process.env.TEST_DB_USER,
      password: process.env.TEST_DB_PASSWORD,
      database: process.env.TEST_DB_NAME,
      waitForConnections: true,
      connectionLimit: 5,
      timezone: "Z",
    });

    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        u_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_fullname VARCHAR(100) NULL,
        user_whatsapp_no VARCHAR(20) NOT NULL,
        user_state INT NOT NULL DEFAULT 1
      ) ENGINE=InnoDB
    `);
    await pool.query(`
      CREATE TABLE IF NOT EXISTS user_ride (
        registered_datetime DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
        r_id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
        user_whatsapp_no VARCHAR(20) NOT NULL,
        vehicle_type VARCHAR(10) DEFAULT 'moto',
        pickup_location VARCHAR(200) NULL,
        drop_location VARCHAR(200) NULL,
        ride_status INT NOT NULL DEFAULT 1
      ) ENGINE=InnoDB
    `);
    await dispatch.initialize(pool);
  });

  after(async () => {
    if (pool) await pool.end();
  });

  beforeEach(async () => {
    messages.length = 0;
    await pool.query("SET FOREIGN_KEY_CHECKS = 0");
    await pool.query("TRUNCATE TABLE ride_offers");
    await pool.query("TRUNCATE TABLE drivers");
    await pool.query("TRUNCATE TABLE user_ride");
    await pool.query("TRUNCATE TABLE users");
    await pool.query("SET FOREIGN_KEY_CHECKS = 1");
  });

  test("admin can approve a driver, but approval does not activate availability", async () => {
    await addDriver("+573000000010", "moto", "pending", 0);
    const handled = await dispatch.handleIncomingMessage({
      phone: admin,
      body: "aprobar conductor +573000000010",
      isOwner: true,
      client,
    });
    const [rows] = await pool.execute(
      "SELECT approval_status, is_available FROM drivers WHERE whatsapp_no = ?",
      ["+573000000010"]
    );
    assert.equal(handled, true);
    assert.equal(rows[0].approval_status, "approved");
    assert.equal(rows[0].is_available, 0);
    assert.match(messages.at(-1).body, /aprobado/i);
  });

  test("driver registration collects name, vehicle and plate before pending approval", async () => {
    const phone = "+573000000020";
    await dispatch.handleIncomingMessage({ phone, body: "conductor", isOwner: false, client });
    await dispatch.handleIncomingMessage({ phone, body: "María Pérez", isOwner: false, client });
    await dispatch.handleIncomingMessage({ phone, body: "1", isOwner: false, client });
    await dispatch.handleIncomingMessage({ phone, body: "ABC123", isOwner: false, client });
    const [rows] = await pool.execute(
      "SELECT full_name, vehicle_type, vehicle_plate, approval_status, is_available FROM drivers WHERE whatsapp_no = ?",
      [phone]
    );
    assert.equal(rows[0].full_name, "María Pérez");
    assert.equal(rows[0].vehicle_type, "moto");
    assert.equal(rows[0].vehicle_plate, "ABC123");
    assert.equal(rows[0].approval_status, "pending");
    assert.equal(rows[0].is_available, 0);
  });

  test("dispatch selects only an available approved driver with matching vehicle", async () => {
    await addDriver("+573000000030", "carro", "approved", 1);
    const motoDriver = await addDriver("+573000000031", "moto", "approved", 1);
    const rideId = await addRide(passenger, "moto");
    await dispatch.dispatchLatestRide(passenger, client);
    const [offers] = await pool.execute(
      "SELECT driver_id, offer_status FROM ride_offers WHERE ride_id = ?",
      [rideId]
    );
    assert.equal(offers.length, 1);
    assert.equal(offers[0].driver_id, motoDriver);
    assert.equal(offers[0].offer_status, "pending");
  });

  test("acceptance assigns one driver and completion releases an approved driver", async () => {
    const phone = "+573000000040";
    const driverId = await addDriver(phone);
    const rideId = await addRide();
    await dispatch.dispatchLatestRide(passenger, client);
    const [[offer]] = await pool.execute("SELECT offer_id FROM ride_offers WHERE ride_id = ?", [rideId]);
    await dispatch.handleIncomingMessage({
      phone,
      body: "ACEPTAR " + offer.offer_id,
      isOwner: false,
      client,
    });
    const [[assignedRide]] = await pool.execute(
      "SELECT assigned_driver_id, dispatch_status FROM user_ride WHERE r_id = ?",
      [rideId]
    );
    assert.equal(assignedRide.assigned_driver_id, driverId);
    assert.equal(assignedRide.dispatch_status, "assigned");
    await dispatch.handleIncomingMessage({
      phone,
      body: "FINALIZADO " + rideId,
      isOwner: false,
      client,
    });
    const [[completedRide]] = await pool.execute("SELECT ride_status, dispatch_status FROM user_ride WHERE r_id = ?", [rideId]);
    const [[driver]] = await pool.execute("SELECT is_available FROM drivers WHERE driver_id = ?", [driverId]);
    assert.equal(completedRide.ride_status, 4);
    assert.equal(completedRide.dispatch_status, "completed");
    assert.equal(driver.is_available, 1);
  });

  test("rejecting an offer dispatches the ride to the next eligible driver", async () => {
    const first = "+573000000050";
    const second = "+573000000051";
    await addDriver(first);
    await addDriver(second);
    const rideId = await addRide();
    await dispatch.dispatchLatestRide(passenger, client);
    const [[firstOffer]] = await pool.execute("SELECT offer_id FROM ride_offers WHERE ride_id = ?", [rideId]);
    await dispatch.handleIncomingMessage({
      phone: first,
      body: "RECHAZAR " + firstOffer.offer_id,
      isOwner: false,
      client,
    });
    const [offers] = await pool.execute(
      "SELECT d.whatsapp_no, o.offer_status FROM ride_offers o JOIN drivers d ON d.driver_id = o.driver_id WHERE o.ride_id = ? ORDER BY o.offer_id",
      [rideId]
    );
    assert.equal(offers.length, 2);
    assert.equal(offers[0].offer_status, "rejected");
    assert.equal(offers[1].whatsapp_no, second);
    assert.equal(offers[1].offer_status, "pending");
  });

  test("a suspended driver may finish an assigned ride but remains unavailable", async () => {
    const phone = "+573000000060";
    const driverId = await addDriver(phone, "moto", "suspended", 0);
    const rideId = await addRide();
    await pool.execute(
      "UPDATE user_ride SET assigned_driver_id = ?, dispatch_status = 'assigned' WHERE r_id = ?",
      [driverId, rideId]
    );
    await dispatch.handleIncomingMessage({
      phone,
      body: "FINALIZADO " + rideId,
      isOwner: false,
      client,
    });
    const [[ride]] = await pool.execute("SELECT ride_status, dispatch_status FROM user_ride WHERE r_id = ?", [rideId]);
    const [[driver]] = await pool.execute("SELECT approval_status, is_available FROM drivers WHERE driver_id = ?", [driverId]);
    assert.equal(ride.ride_status, 4);
    assert.equal(ride.dispatch_status, "completed");
    assert.equal(driver.approval_status, "suspended");
    assert.equal(driver.is_available, 0);
  });

  test("expired offer is superseded and offered to the next driver", async () => {
    const first = "+573000000070";
    const second = "+573000000071";
    await addDriver(first);
    await addDriver(second);
    const rideId = await addRide();
    await dispatch.dispatchLatestRide(passenger, client);
    await pool.execute(
      "UPDATE ride_offers SET offered_at = DATE_SUB(NOW(), INTERVAL 2 MINUTE) WHERE ride_id = ?",
      [rideId]
    );
    await dispatch.processExpiredOffers(client);
    const [offers] = await pool.execute(
      "SELECT d.whatsapp_no, o.offer_status FROM ride_offers o JOIN drivers d ON d.driver_id = o.driver_id WHERE o.ride_id = ? ORDER BY o.offer_id",
      [rideId]
    );
    assert.equal(offers.length, 2);
    assert.equal(offers[0].offer_status, "superseded");
    assert.equal(offers[1].whatsapp_no, second);
    assert.equal(offers[1].offer_status, "pending");
  });
}
