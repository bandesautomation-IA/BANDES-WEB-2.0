/* BANDES · Asistente · Configuración (editar solo acá). Cargar ANTES de los demás scripts del asistente. */
window.BANDES_ASSISTANT_CONFIG = {
  /* 'local' = respuestas predefinidas por palabras clave (versión actual).
     'remote' = el servidor propio responde con IA (requiere endpoint; ver README.md). Si falla, vuelve al motor local. */
  brain: 'local',
  remote: { endpoint: '', timeoutMs: 12000 },
  /* Eventos para integraciones futuras (n8n, CRM): el asistente emite eventos DOM «bandes:assistant:*» (open, close, message, intent, lead, handoff).
     No envía datos a ningún servicio por sí mismo. Ver README.md. */
  /* Calidad del 3D: 'auto' (recomendado) baja a modo liviano solo si el navegador dibuja por software (sin GPU) o el equipo no da abasto.
     'high' fuerza siempre la calidad completa (resplandor, antialiasing y mayor resolución). */
  render: 'auto',
  /* Ruta del modelo 3D relativa a esta carpeta */
  model: 'bandes-assistant.glb',
  /* Mensaje de bienvenida junto al personaje: una vez por sesión, sin permanecer abierto */
  welcome: { enabled: true, delayMs: 2800, visibleMs: 7000 }
};
