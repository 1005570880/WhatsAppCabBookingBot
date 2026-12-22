const poolRef = { current: null };

function configure(connectionPool) {
  if (!connectionPool || typeof connectionPool.execute !== "function") throw new TypeError("A mysql2 promise pool is required.");
  poolRef.current = connectionPool;
}
function db() {
  if (!poolRef.current) throw new Error("Local services database has not been configured.");
  return poolRef.current;
}
function phone(value) {
  const normalized = String(value || "").replace(/[^\d+]/g, "");
  if (!/^\+?\d{8,15}$/.test(normalized)) throw new Error("Invalid WhatsApp number.");
  return normalized;
}
async function listCategories() {
  const [rows] = await db().execute("SELECT id,name,slug,description FROM service_categories WHERE is_active=1 ORDER BY name");
  return rows;
}
async function getProviderByWhatsapp(whatsappNumber) {
  const [rows] = await db().execute("SELECT id,display_name,category_id,status,availability FROM providers WHERE whatsapp_number=? LIMIT 1", [phone(whatsappNumber)]);
  return rows[0] || null;
}
async function registerProvider({ whatsappNumber, displayName, categoryId, description = null }) {
  const normalizedPhone = phone(whatsappNumber);
  const name = String(displayName || "").trim(), category = Number(categoryId);
  if (!name || name.length > 120) throw new Error("Display name is required (max 120 characters).");
  if (!Number.isSafeInteger(category) || category < 1) throw new Error("Invalid category.");
  const existing = await getProviderByWhatsapp(normalizedPhone);
  if (existing) return { id: existing.id, status: existing.status, alreadyRegistered: true };
  const [result] = await db().execute("INSERT INTO providers (whatsapp_number,display_name,category_id,description) VALUES (?,?,?,?)",
    [normalizedPhone,name,category,description ? String(description).slice(0,1000) : null]);
  return { id: result.insertId, status: "pending", alreadyRegistered: false };
}
async function setProviderAvailability({ whatsappNumber, availability }) {
  if (!["offline","available","busy"].includes(availability)) throw new Error("Invalid availability.");
  const [result] = await db().execute("UPDATE providers SET availability=? WHERE whatsapp_number=? AND status='active'",
    [availability,phone(whatsappNumber)]);
  return result.affectedRows === 1;
}
async function updateProviderLocation({ whatsappNumber, latitude, longitude }) {
  const latValue = Number(latitude), lngValue = Number(longitude);
  if (!Number.isFinite(latValue) || latValue < -90 || latValue > 90 || !Number.isFinite(lngValue) || lngValue < -180 || lngValue > 180) throw new Error("Invalid coordinates.");
  const [result] = await db().execute("UPDATE providers SET latitude=?,longitude=?,location_updated_at=NOW() WHERE whatsapp_number=? AND status IN ('pending','active')",
    [latValue,lngValue,phone(whatsappNumber)]);
  return result.affectedRows === 1;
}
async function createRequest({ customerWhatsapp, categoryId, description, addressText = null, latitude = null, longitude = null }) {
  const category = Number(categoryId), details = String(description || "").trim();
  if (!Number.isSafeInteger(category) || category < 1) throw new Error("Invalid category.");
  if (!details || details.length > 1500) throw new Error("Description is required (max 1500 characters).");
  let latValue = null, lngValue = null;
  if (latitude !== null || longitude !== null) {
    latValue = Number(latitude); lngValue = Number(longitude);
    if (!Number.isFinite(latValue) || latValue < -90 || latValue > 90 || !Number.isFinite(lngValue) || lngValue < -180 || lngValue > 180) throw new Error("Both coordinates must be valid.");
  }
  const [result] = await db().execute("INSERT INTO service_requests (customer_whatsapp,category_id,description,address_text,latitude,longitude) VALUES (?,?,?,?,?,?)",
    [phone(customerWhatsapp),category,details,addressText ? String(addressText).slice(0,500) : null,latValue,lngValue]);
  return result.insertId;
}
async function findNearbyProviders({ categoryId, latitude, longitude, radiusKm = 5, limit = 10 }) {
  const category = Number(categoryId), latValue = Number(latitude), lngValue = Number(longitude);
  const radius = Number(radiusKm), take = Math.min(50,Math.max(1,Number(limit)||10));
  if (!Number.isSafeInteger(category) || category < 1 || !Number.isFinite(latValue) || latValue < -90 || latValue > 90 ||
      !Number.isFinite(lngValue) || lngValue < -180 || lngValue > 180 || !Number.isFinite(radius) || radius <= 0 || radius > 50) throw new Error("Invalid proximity search parameters.");
  const sql = "SELECT id,display_name,whatsapp_number,latitude,longitude,(6371 * 2 * ASIN(SQRT(POWER(SIN(RADIANS(latitude-?)/2),2) + COS(RADIANS(?))*COS(RADIANS(latitude))*POWER(SIN(RADIANS(longitude-?)/2),2)))) AS distance_km FROM providers WHERE category_id=? AND status='active' AND availability='available' AND latitude IS NOT NULL AND longitude IS NOT NULL AND location_updated_at >= NOW() - INTERVAL 15 MINUTE HAVING distance_km <= ? ORDER BY distance_km ASC LIMIT ?";
  const [rows] = await db().execute(sql,[latValue,latValue,lngValue,category,radius,take]);
  return rows;
}
module.exports = { configure,listCategories,getProviderByWhatsapp,registerProvider,setProviderAvailability,updateProviderLocation,createRequest,findNearbyProviders };
