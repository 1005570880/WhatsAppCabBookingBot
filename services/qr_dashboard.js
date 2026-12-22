"use strict";

const http = require("http");
const crypto = require("crypto");
const qrcode = require("qrcode-terminal");

let latestQrHtml = "";
let connected = false;
let server;

const htmlEscape = (value) =>
  String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);

// qrcode-terminal emits ANSI background-color sequences. Preserve those colors
// as local HTML spans so the QR is rendered by this service, not a third party.
const ansiQrToHtml = (value) => {
  let output = "";
  let activeClass = "";
  const tokens = String(value).split(/(\u001b\[[0-9;]*m)/g);
  for (const token of tokens) {
    if (token === "\u001b[40m") {
      if (activeClass) output += "</span>";
      activeClass = "black";
      output += '<span class="black">';
    } else if (token === "\u001b[47m") {
      if (activeClass) output += "</span>";
      activeClass = "white";
      output += '<span class="white">';
    } else if (/^\u001b\[[0-9;]*m$/.test(token)) {
      if (activeClass) output += "</span>";
      activeClass = "";
    } else {
      output += htmlEscape(token);
    }
  }
  if (activeClass) output += "</span>";
  return output;
};

const safeEqual = (left, right) => {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

const authorized = (request, username, password) => {
  const header = request.headers.authorization || "";
  if (!header.startsWith("Basic ")) return false;
  let supplied;
  try {
    supplied = Buffer.from(header.slice(6), "base64").toString("utf8");
  } catch {
    return false;
  }
  const separator = supplied.indexOf(":");
  if (separator < 0) return false;
  return safeEqual(supplied.slice(0, separator), username) &&
    safeEqual(supplied.slice(separator + 1), password);
};

const send = (response, status, type, body) => {
  response.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store, no-cache, must-revalidate, private",
    "Pragma": "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self';"
  });
  response.end(body);
};

const page = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Conecta Sincelejo · Vincular WhatsApp</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#0b1020;color:#f8fafc;font:16px system-ui,-apple-system,Segoe UI,sans-serif;display:grid;place-items:center;padding:24px}
main{width:min(100%,560px);background:#151d32;border:1px solid #334155;border-radius:20px;padding:28px;text-align:center;box-shadow:0 24px 80px #0006}
h1{font-size:25px;margin:0 0 8px}.sub{color:#b6c2d5;margin:0 0 22px}
#qr{display:inline-block;background:#fff;color:#000;padding:14px;border-radius:12px;min-width:280px;min-height:280px;overflow:auto}
#qr pre{font:12px/1 monospace;margin:0;white-space:pre}
.black{background:#000;color:#000}.white{background:#fff;color:#fff}
#status{margin:18px 0 8px;font-weight:700}.hint{font-size:14px;color:#b6c2d5;line-height:1.55}
button{border:0;border-radius:10px;padding:12px 18px;background:#dbeafe;color:#0b1020;font-weight:700;cursor:pointer;margin-top:14px}
.hidden{display:none}
</style>
</head>
<body><main>
<h1>Conecta Sincelejo</h1>
<p class="sub">Vinculación segura de WhatsApp</p>
<div id="qr"><p style="color:#111">Esperando el código QR…</p></div>
<div id="status">Iniciando el servicio…</div>
<p class="hint" id="hint">Cuando aparezca el código, abre WhatsApp en tu teléfono, entra a Dispositivos vinculados y escanéalo. No compartas esta pantalla.</p>
<button id="refresh" type="button">Actualizar estado</button>
</main>
<script>
const qr=document.getElementById("qr"),status=document.getElementById("status"),hint=document.getElementById("hint");
async function refresh(){
 try{
  const response=await fetch("/api/status",{cache:"no-store"});
  if(!response.ok)throw new Error("No fue posible consultar el servicio.");
  const data=await response.json();
  if(data.connected){qr.innerHTML='<p style="color:#111;font-weight:700">WhatsApp ya está vinculado.</p>';status.textContent="Conectado";hint.textContent="La sesión está activa. Puedes cerrar esta página.";}
  else if(data.qrHtml){qr.innerHTML="<pre>"+data.qrHtml+"</pre>";status.textContent="Código QR listo para escanear";hint.textContent="WhatsApp → Dispositivos vinculados → Vincular dispositivo. El código puede caducar; la página se actualiza automáticamente.";}
  else{qr.innerHTML='<p style="color:#111">Esperando el código QR…</p>';status.textContent="Esperando a que WhatsApp genere el código";hint.textContent="Mantén esta página abierta. El código aparecerá aquí cuando el servicio inicie la sesión.";}
 }catch(error){status.textContent="No se pudo conectar con el servicio";hint.textContent=error.message;}
}
document.getElementById("refresh").addEventListener("click",refresh);
refresh();setInterval(refresh,2500);
</script>
</body></html>`;

function setQr(qr) {
  connected = false;
  qrcode.generate(qr, { small: true }, (rendered) => {
    latestQrHtml = ansiQrToHtml(rendered);
  });
}

function setReady() {
  connected = true;
  latestQrHtml = "";
}

function start() {
  const username = String(process.env.QR_DASHBOARD_USER || "");
  const password = String(process.env.QR_DASHBOARD_PASSWORD || "");
  if (!username || !password) {
    console.warn("QR dashboard disabled: set QR_DASHBOARD_USER and QR_DASHBOARD_PASSWORD.");
    return;
  }

  const port = Number(process.env.QR_DASHBOARD_PORT || process.env.PORT || 3000);
  server = http.createServer((request, response) => {
    if (!authorized(request, username, password)) {
      response.writeHead(401, {
        "WWW-Authenticate": 'Basic realm="Conecta Sincelejo QR", charset="UTF-8"',
        "Cache-Control": "no-store"
      });
      response.end("Autenticación requerida.");
      return;
    }

    const pathname = new URL(request.url, "http://localhost").pathname;
    if (request.method !== "GET") return send(response, 405, "text/plain; charset=utf-8", "Método no permitido.");
    if (pathname === "/") return send(response, 200, "text/html; charset=utf-8", page);
    if (pathname === "/api/status") {
      return send(response, 200, "application/json; charset=utf-8", JSON.stringify({
        connected,
        qrHtml: latestQrHtml
      }));
    }
    return send(response, 404, "text/plain; charset=utf-8", "No encontrado.");
  });

  server.listen(port, "0.0.0.0", () => {
    console.log(`Protected QR dashboard listening on port ${port}.`);
  });
}

module.exports = { start, setQr, setReady };
