const localServices = require("./local_services");
const dispatch = require("./dispatch");

// Conversation state is intentionally in memory for this prototype.
// Persist this state in MySQL before a public pilot.
const sessions = new Map();

function normalizeNumber(value) {
  return "+" + String(value || "").replace(/\\D/g, "");
}

function chatId(number) {
  return normalizeNumber(number).replace("+", "") + "@c.us";
}

async function send(client, number, text) {
  return client.sendMessage(chatId(number), text);
}

function menu() {
  return "¡Hola! 👋 Soy Conecta Sincelejo.\\n\\n¿Qué servicio necesitas?\\nResponde *1* Domicilios y entregas\\n*2* Mandados y diligencias\\n*3* Electricidad\\n*4* Plomería\\n*5* Reparaciones y mantenimiento\\n\\nEscribe *cancelar* para salir.";
}

async function startRequest(msg, client, number) {
  const categories = await localServices.listCategories();
  const choices = [
    ["domicilios-entregas", "Domicilios y entregas"],
    ["mandados-diligencias", "Mandados y diligencias"],
    ["electricidad", "Electricidad"],
    ["plomeria", "Plomería"],
    ["reparaciones-mantenimiento", "Reparaciones y mantenimiento"]
  ];
  const available = choices.map(([slug,label],i) => ({...categories.find(c=>c.slug===slug),label,number:i+1})).filter(c=>c.id);
  if (!available.length) {
    await send(client, number, "El catálogo aún no está configurado. Intenta más tarde.");
    return true;
  }
  sessions.set(number, {step:"category",categories:available});
  await send(client, number, menu());
  return true;
}

async function handleMessage(msg, client) {
  if (msg.from.endsWith("@g.us") || msg.from === "status@broadcast") return false;
  const number = normalizeNumber(msg.from);
  const body = String(msg.body || "").trim();
  const lower = body.toLowerCase();

  const offerMatch = lower.match(/^(aceptar|rechazar)\\s+(\\d+)$/);
  if (offerMatch) {
    try {
      const result = await dispatch.respondToOffer({
        offerId: Number(offerMatch[2]),
        providerWhatsapp: number,
        decision: offerMatch[1] === "aceptar" ? "accept" : "reject"
      });
      if (result.accepted) {
        await send(client, number, "¡Servicio aceptado! Coordina con el cliente mediante la información que te comparta la plataforma.");
        await send(client, result.customerWhatsapp, "¡Tu solicitud fue aceptada! El prestador se pondrá en contacto contigo.");
      } else if (result.rejected) {
        await send(client, number, "Has rechazado la solicitud. Gracias por responder.");
        const next = await dispatch.dispatchNextProvider({requestId:result.requestId});
        if (next.offered) {
          await send(client, next.provider.whatsappNumber, "Nueva solicitud #" + next.offerId + ". Responde ACEPTAR " + next.offerId + " o RECHAZAR " + next.offerId + ". Tienes 3 minutos.");
        } else {
          await send(client, result.customerWhatsapp, "Aún no encontramos un prestador disponible. Tu solicitud quedó pendiente de gestión.");
        }
      }
    } catch (error) {
      await send(client, number, "No pudimos procesar esa respuesta. Verifica el número de oferta o que siga vigente.");
    }
    return true;
  }

  if (["hola","buenas","buenos dias","buenas tardes","buenas noches","servicios","menu","menú","inicio"].includes(lower)) {
    sessions.delete(number);
    return startRequest(msg, client, number);
  }

  const session = sessions.get(number);
  if (!session) return false;
  if (lower === "cancelar") {
    sessions.delete(number);
    await send(client, number, "Solicitud cancelada. Cuando necesites un servicio, escribe *hola*.");
    return true;
  }

  if (session.step === "category") {
    const choice = Number(body);
    const category = session.categories.find(c=>c.number===choice);
    if (!category) {
      await send(client, number, "Selecciona una opción válida del 1 al " + session.categories.length + ".");
      return true;
    }
    session.categoryId = category.id;
    session.categoryName = category.label;
    session.step = "description";
    await send(client, number, "Describe brevemente qué necesitas en *" + category.label + "*.");
    return true;
  }

  if (session.step === "description") {
    if (!body || body.length > 1500) {
      await send(client, number, "La descripción debe tener entre 1 y 1500 caracteres.");
      return true;
    }
    session.description = body;
    session.step = "location";
    await send(client, number, "Comparte tu ubicación actual usando el clip 📎 → Ubicación → Enviar ubicación. También puedes escribir una dirección de referencia.");
    return true;
  }

  if (session.step === "location") {
    let latitude = null, longitude = null, addressText = null;
    if (msg.location && Number.isFinite(Number(msg.location.latitude)) && Number.isFinite(Number(msg.location.longitude))) {
      latitude = Number(msg.location.latitude);
      longitude = Number(msg.location.longitude);
    } else {
      addressText = body.slice(0,500);
    }
    if (latitude === null && (!addressText || addressText.length < 4)) {
      await send(client, number, "Comparte una ubicación válida o escribe una dirección de referencia.");
      return true;
    }
    try {
      const requestId = await localServices.createRequest({
        customerWhatsapp:number,
        categoryId:session.categoryId,
        description:session.description,
        addressText,
        latitude,
        longitude
      });
      sessions.delete(number);
      await send(client, number, "Solicitud #" + requestId + " registrada. Estamos buscando un prestador disponible.");
      if (latitude !== null) {
        const offer = await dispatch.dispatchNextProvider({requestId});
        if (offer.offered) {
          await send(client, offer.provider.whatsappNumber,
            "📩 Nueva solicitud #" + requestId + "\\nServicio: " + session.categoryName +
            "\\nDetalle: " + session.description + "\\nDistancia aproximada: " +
            offer.provider.distanceKm.toFixed(1) + " km\\nResponde *ACEPTAR " + offer.offerId +
            "* o *RECHAZAR " + offer.offerId + "*. Tienes 3 minutos.");
        } else {
          await send(client, number, "No hay prestadores disponibles en este momento. Conservamos el registro para gestión posterior.");
        }
      } else {
        await send(client, number, "Registramos la dirección. Un operador deberá revisar la solicitud y asignar un prestador.");
      }
    } catch (error) {
      console.error("Conecta Sincelejo request error:", error);
      await send(client, number, "No pudimos registrar la solicitud. Intenta nuevamente más tarde.");
    }
    return true;
  }
  return false;
}

module.exports = { handleMessage };
