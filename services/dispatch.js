const localServices = require("./local_services");

const poolRef = { current: null };
const OFFER_TTL_MINUTES = 3;

function configure(pool) {
  if (!pool || typeof pool.getConnection !== "function") {
    throw new TypeError("A mysql2/promise pool is required.");
  }
  poolRef.current = pool;
}

function db() {
  if (!poolRef.current) throw new Error("Dispatch database has not been configured.");
  return poolRef.current;
}

async function dispatchNextProvider({ requestId, radiusKm = 5 }) {
  const pool = db();
  const connection = await pool.getConnection();
  let request;
  try {
    await connection.beginTransaction();
    const [requests] = await connection.execute(
      "SELECT id,category_id,latitude,longitude,status FROM service_requests WHERE id=? FOR UPDATE",
      [requestId]
    );
    request = requests[0];
    if (!request) throw new Error("Service request not found.");
    if (!["pending", "offered"].includes(request.status)) {
      await connection.rollback();
      return { offered: false, reason: "request_not_dispatchable" };
    }

    await connection.execute(
      "UPDATE request_offers SET status='expired',responded_at=NOW() WHERE request_id=? AND status='sent' AND offered_at < NOW() - INTERVAL ? MINUTE",
      [requestId, OFFER_TTL_MINUTES]
    );
    const [active] = await connection.execute(
      "SELECT id FROM request_offers WHERE request_id=? AND status='sent' LIMIT 1",
      [requestId]
    );
    if (active.length) {
      await connection.rollback();
      return { offered: false, reason: "offer_already_pending" };
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  if (request.latitude === null || request.longitude === null) {
    await pool.execute("UPDATE service_requests SET status='unassigned' WHERE id=? AND status IN ('pending','offered')", [requestId]);
    return { offered: false, reason: "request_has_no_coordinates" };
  }

  const candidates = await localServices.findNearbyProviders({
    categoryId: request.category_id,
    latitude: Number(request.latitude),
    longitude: Number(request.longitude),
    radiusKm,
    limit: 50
  });

  for (const provider of candidates) {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [lockedRequests] = await conn.execute(
        "SELECT status FROM service_requests WHERE id=? FOR UPDATE",
        [requestId]
      );
      if (!lockedRequests.length || !["pending", "offered"].includes(lockedRequests[0].status)) {
        await conn.rollback();
        return { offered: false, reason: "request_not_dispatchable" };
      }
      const [existing] = await conn.execute(
        "SELECT id FROM request_offers WHERE request_id=? AND provider_id=?",
        [requestId, provider.id]
      );
      if (existing.length) {
        await conn.rollback();
        continue;
      }
      await conn.execute(
        "INSERT INTO request_offers (request_id,provider_id,status) VALUES (?,?,'sent')",
        [requestId, provider.id]
      );
      await conn.execute("UPDATE service_requests SET status='offered' WHERE id=?", [requestId]);
      await conn.commit();
      return {
        offered: true,
        requestId: Number(requestId),
        offerId: (await pool.execute("SELECT id FROM request_offers WHERE request_id=? AND provider_id=? AND status='sent' ORDER BY id DESC LIMIT 1", [requestId, provider.id]))[0][0]?.id,
        provider: {
          id: provider.id,
          displayName: provider.display_name,
          whatsappNumber: provider.whatsapp_number,
          distanceKm: Number(provider.distance_km)
        },
        expiresInMinutes: OFFER_TTL_MINUTES
      };
    } catch (error) {
      await conn.rollback();
      if (error.code === "ER_DUP_ENTRY") continue;
      throw error;
    } finally {
      conn.release();
    }
  }

  await pool.execute(
    "UPDATE service_requests SET status='unassigned' WHERE id=? AND status IN ('pending','offered')",
    [requestId]
  );
  return { offered: false, reason: "no_available_provider" };
}

async function respondToOffer({ offerId, providerWhatsapp, decision }) {
  if (!["accept", "reject"].includes(decision)) throw new Error("Decision must be accept or reject.");
  const pool = db();
  const conn = await pool.getConnection();
  let requestId;
  try {
    await conn.beginTransaction();
    const [offers] = await conn.execute(
      "SELECT o.id,o.request_id,o.provider_id,o.status,o.offered_at,p.whatsapp_number,p.status AS provider_status FROM request_offers o JOIN providers p ON p.id=o.provider_id WHERE o.id=? FOR UPDATE",
      [offerId]
    );
    const offer = offers[0];
    if (!offer) throw new Error("Offer not found.");
    if (offer.whatsapp_number !== String(providerWhatsapp).replace(/[^\\d+]/g, "")) {
      throw new Error("This offer does not belong to this WhatsApp number.");
    }
    if (offer.status !== "sent") throw new Error("Offer is no longer active.");
    if (offer.offered_at && Date.now() - new Date(offer.offered_at).getTime() > OFFER_TTL_MINUTES * 60000) {
      await conn.execute("UPDATE request_offers SET status='expired',responded_at=NOW() WHERE id=?", [offerId]);
      await conn.commit();
      return { accepted: false, expired: true, requestId: offer.request_id };
    }
    requestId = offer.request_id;
    const [requests] = await conn.execute(
      "SELECT status,assigned_provider_id,customer_whatsapp FROM service_requests WHERE id=? FOR UPDATE",
      [requestId]
    );
    const request = requests[0];
    if (!request || !["pending", "offered"].includes(request.status) || request.assigned_provider_id !== null) {
      await conn.rollback();
      throw new Error("Request has already been assigned or closed.");
    }

    if (decision === "accept") {
      if (offer.provider_status !== "active") throw new Error("Provider is not active.");
      const [updated] = await conn.execute(
        "UPDATE providers SET availability='busy' WHERE id=? AND status='active' AND availability='available'",
        [offer.provider_id]
      );
      if (updated.affectedRows !== 1) {
        await conn.rollback();
        throw new Error("Provider is no longer available.");
      }
      await conn.execute(
        "UPDATE request_offers SET status='accepted',responded_at=NOW() WHERE id=?",
        [offerId]
      );
      await conn.execute(
        "UPDATE request_offers SET status='cancelled',responded_at=NOW() WHERE request_id=? AND id<>? AND status='sent'",
        [requestId, offerId]
      );
      await conn.execute(
        "UPDATE service_requests SET status='accepted',assigned_provider_id=? WHERE id=?",
        [offer.provider_id, requestId]
      );
      await conn.commit();
      return { accepted: true, requestId, providerId: offer.provider_id, customerWhatsapp: request.customer_whatsapp };
    }

    const [customerRows] = await conn.execute("SELECT customer_whatsapp FROM service_requests WHERE id=?", [requestId]);
    const requestCustomerWhatsapp = customerRows[0]?.customer_whatsapp;
    await conn.execute(
      "UPDATE request_offers SET status='rejected',responded_at=NOW() WHERE id=?",
      [offerId]
    );
    await conn.commit();
    return { accepted: false, rejected: true, requestId, customerWhatsapp: requestCustomerWhatsapp };
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

module.exports = { configure, dispatchNextProvider, respondToOffer, OFFER_TTL_MINUTES };
