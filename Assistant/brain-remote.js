/* BANDES · Asistente · Motor remoto (PREPARADO, desactivado por defecto)
   Mismo contrato que el motor local: reply({text, history, context}) -> Promise<BotReply>.
   Se activa con BANDES_ASSISTANT_CONFIG.brain = 'remote' y remote.endpoint = '/api/assistant' (ver config.js).
   IMPORTANTE: el navegador NUNCA habla con el proveedor de IA ni con n8n directamente y no guarda claves.
   El endpoint es un servidor propio que guarda las credenciales en variables de entorno (ver README.md).
   Si el servidor no responde, falla o devuelve algo inválido, se usa automáticamente el motor local (la web nunca queda sin asistente). */
(function (g) {
  'use strict';
  var BA = g.BandesAssistant = g.BandesAssistant || {};

  /* Valida y limpia cualquier respuesta externa: solo texto plano, acciones permitidas y anclas internas */
  function sanitize(r) {
    if (!r || typeof r.text !== 'string') return null;
    var out = { text: r.text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, 1200), actions: [], quick: [], intent: typeof r.intent === 'string' ? r.intent.slice(0, 40) : 'remote' };
    if (!out.text) return null;
    (Array.isArray(r.actions) ? r.actions : []).slice(0, 3).forEach(function (a) {
      if (!a || typeof a.label !== 'string') return;
      var label = a.label.slice(0, 40);
      if ((a.t || a.type) === 'go' && typeof a.href === 'string' && BA.knowledge.hasAnchor(a.href)) out.actions.push({ t: 'go', label: label, href: a.href });
      else if ((a.t || a.type) === 'wa' && typeof (a.msg || a.message) === 'string') out.actions.push({ t: 'wa', label: label, msg: String(a.msg || a.message).slice(0, 300) });
    });
    (Array.isArray(r.quick) ? r.quick : []).slice(0, 5).forEach(function (s) { if (typeof s === 'string' && s.trim()) out.quick.push(s.trim().slice(0, 60)); });
    out.lead = !!(r.lead);
    if (typeof r.topic === 'string') out.topic = r.topic.slice(0, 30);
    return out;
  }

  function RemoteBrain(cfg, fallback, sessionId) {
    this.reply = function (input) {
      var ctl = typeof AbortController !== 'undefined' ? new AbortController() : null, timer = setTimeout(function () { if (ctl) ctl.abort(); }, cfg.timeoutMs || 12000);
      var body = { sessionId: sessionId, message: input.text, history: (input.history || []).slice(-10), context: { topic: (input.context || {}).topic || null, lastIntent: (input.context || {}).lastIntent || null, page: location.pathname, locale: 'es-AR' } };
      return fetch(cfg.endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined, credentials: 'omit' })
        .then(function (r) { clearTimeout(timer); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
        .then(function (j) { var s = sanitize(j); if (!s) throw new Error('respuesta inválida'); return s; })
        .catch(function () { clearTimeout(timer); return fallback.reply(input); });
    };
  }
  BA.RemoteBrain = RemoteBrain;
})(window);
