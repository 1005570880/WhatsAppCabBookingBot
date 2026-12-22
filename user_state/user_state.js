const user_state_0 = () => {
    return "¡Hola! Bienvenido a Conecta Sincelejo.\n\nPara solicitar transporte, escribe tu nombre.";
};

const user_state_1 = (user_fullname) => {
    return `¡Hola ${user_fullname}!\n\n¿Cómo deseas viajar?\n1 - Moto\n2 - Carro`;
};
const user_state_15 = () => "¿Tu viaje es?\n1 - Dentro de Sincelejo\n2 - Fuera de Sincelejo";

const user_state_2 = () => "¿En qué horario viajarás?\n1 - Día\n2 - Noche";
const user_state_3 = () => "¿Qué tipo de viaje necesitas?\n1 - Solo ida\n2 - Ida y regreso";
const user_state_4 = () => "¿Deseas consultar la tarifa o solicitar el viaje?\n1 - Consultar tarifa\n2 - Solicitar transporte";
const user_state_5 = () => "Comparte el punto de recogida. Puedes escribir una dirección o enviar tu ubicación.";

const user_state_6 = () => "Indica el destino del viaje.";

const user_state_7 = () => "¿Para qué fecha necesitas el transporte? (DD/MM/AAAA)";
const user_state_8 = () => "¿A qué hora deseas viajar? (Ejemplo: 08:30 AM)";
const user_state_9 = () => "¿Confirmas esta solicitud?\n1 - Confirmar viaje\n2 - Cancelar";
const user_state_10 = (user_full_name) => `Gracias, ${user_full_name}. Recibimos tu solicitud de transporte. Te notificaremos cuando haya una confirmación.\n\nEscribe *cancelar* para cancelar la reserva.`;
const user_state_11 = () => "¿Qué deseas hacer?\n1 - Cambiar horario\n2 - Cambiar tipo de viaje\n3 - Detener\n4 - Reiniciar\n5 - Confirmar reserva";
const user_stop = (user_fullname) => `Gracias por comunicarte con Conecta Sincelejo, ${user_fullname}. Cuando necesites transporte, escríbenos.`;
const user_menu = () => "*Conecta Sincelejo*\n11 - Consultar viaje\n12 - Cancelar viaje";
const user_state_12 = () => "¿En qué horario viajarás?\n1 - Día\n2 - Noche";
const user_state_13 = () => "¿Qué tipo de viaje necesitas?\n1 - Solo ida\n2 - Ida y regreso";

module.exports = {
    user_state_0, user_state_1, user_state_2, user_state_3, user_state_4,
    user_state_5, user_state_6, user_state_7, user_state_8, user_state_9,
    user_state_10, user_state_11, user_stop, user_state_12, user_state_13, user_state_15,
    user_menu
};
