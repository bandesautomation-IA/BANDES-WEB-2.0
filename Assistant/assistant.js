/* BANDES · Asistente virtual · controlador de interfaz
   Monta el personaje 3D (botón flotante arriba a la izquierda), el mensaje de bienvenida y la ventana de chat.
   Depende de: knowledge.js, brain-local.js (y opcionalmente brain-remote.js, viewer3d.js). Si algo falla, la web sigue funcionando igual.
   Seguridad: todo texto (del visitante o del motor) se inserta con textContent; nunca como HTML. Las acciones solo permiten anclas internas
   existentes y enlaces de WhatsApp construidos acá con el número ya configurado en la página (WHATSAPP). No guarda ni envía datos a terceros. */
(function (g) {
  'use strict';
  var BA = g.BandesAssistant = g.BandesAssistant || {};
  if (BA.mounted) return;
  var SCRIPT = document.currentScript, BASE = SCRIPT && SCRIPT.src ? SCRIPT.src.replace(/[^\/]*$/, '') : 'assistant/';
  var CFG = (function () { var u = g.BANDES_ASSISTANT_CONFIG || {}; return { brain: u.brain || 'local', remote: u.remote || {}, model: u.model || 'bandes-assistant.glb', render: u.render || 'auto', welcome: Object.assign({ enabled: true, delayMs: 2800, visibleMs: 7000 }, u.welcome || {}) }; })();

  var WELCOME = '¡Hola! Soy el asistente virtual de BANDES. ¿Necesitás ayuda?';
  var FIRST = '¡Hola! Soy el Asistente BANDES. Puedo ayudarte con información sobre nuestros servicios, precios y cómo contratar. ¿Qué querés saber?';
  var QUICK = ['¿Qué servicios ofrecen?', 'Precios de páginas web', 'Automatización de WhatsApp', 'Prueba gratuita', 'Hablar con una persona'];
  var SVG = {
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    send: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.4 20.4l17.4-8a.5.5 0 000-.9L3.4 3.6a.5.5 0 00-.7.6L5 11l9 1-9 1-2.3 6.8a.5.5 0 00.7.6z"/></svg>',
    /* alternativa visual mientras carga el modelo 3D (o si el navegador no puede mostrarlo) */
    orb: '<svg viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="asg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#48D6A0"/><stop offset="1" stop-color="#72D9F5"/></linearGradient></defs>' +
      '<circle cx="50" cy="50" r="40" fill="#0b1618" stroke="url(#asg)" stroke-width="2.5"/><rect x="24" y="36" width="52" height="30" rx="14" fill="#04090a" stroke="rgba(142,245,193,.5)"/>' +
      '<path d="M36 52q5-8 10 0M54 52q5-8 10 0" fill="none" stroke="#72D9F5" stroke-width="3.4" stroke-linecap="round"/></svg>'
  };

  function el(tag, cls, attrs) { var e = document.createElement(tag); if (cls) e.className = cls; if (attrs) for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }
  function isMobile() { return g.matchMedia('(max-width:700px)').matches; }
  function emit(name, detail) { try { g.dispatchEvent(new CustomEvent('bandes:assistant:' + name, { detail: detail || {} })); } catch (_) {} }
  function cleanInput(v) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300); }
  function sid() { try { return (g.crypto && crypto.randomUUID) ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2); } catch (_) { return String(Date.now()); } }
  function waNumber() { var n = String(g.WHATSAPP == null ? '' : g.WHATSAPP).replace(/\D/g, ''); return n.length >= 8 ? n : ''; }
  function session(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (_) {} return null; }

  function init() {
    if (!BA.knowledge || !BA.LocalBrain) { console.warn('[BANDES asistente] faltan módulos; no se muestra.'); return; }
    BA.mounted = true;
    var local = new BA.LocalBrain(), brain = local;
    if (CFG.brain === 'remote' && CFG.remote.endpoint && BA.RemoteBrain) brain = new BA.RemoteBrain(CFG.remote, local, sid());
    var S = { open: false, busy: false, ctx: { topic: null, lastIntent: null }, hist: [], lastSend: 0, started: false, avatar: null };

    /* ---------- DOM ---------- */
    var root = el('div', 'asst'); root.id = 'bandes-asst';
    var char = el('button', 'asst-char loading', { type: 'button', 'aria-label': 'Abrir chat con el Asistente BANDES', 'aria-expanded': 'false', 'aria-controls': 'asst-panel' });
    var glow = el('span', 'asst-glow', { 'aria-hidden': 'true' }), cv = el('canvas', 'asst-cv', { 'aria-hidden': 'true' }), ph = el('span', 'asst-ph', { 'aria-hidden': 'true' }); ph.innerHTML = SVG.orb;
    char.appendChild(glow); char.appendChild(ph); char.appendChild(cv);
    var bubble = el('div', 'asst-bubble', { role: 'status' }), bt = el('button', 'asst-bt', { type: 'button' }), bx = el('button', 'asst-bx', { type: 'button', 'aria-label': 'Cerrar mensaje' });
    bt.textContent = WELCOME; bx.textContent = '×'; bubble.appendChild(bt); bubble.appendChild(bx);
    var panel = el('div', 'asst-panel', { id: 'asst-panel', role: 'dialog', 'aria-label': 'Chat con el Asistente BANDES' });
    var hd = el('div', 'asst-hd'), av = el('span', 'asst-av', { 'aria-hidden': 'true' }), id = el('div', 'asst-id'), nm = el('strong'), st = el('span', 'asst-st'), dot = el('i'), stt = el('span'), cls = el('button', 'asst-x', { type: 'button', 'aria-label': 'Cerrar chat' });
    av.innerHTML = SVG.orb; nm.textContent = 'Asistente BANDES'; stt.textContent = 'Disponible ahora'; st.appendChild(dot); st.appendChild(stt); id.appendChild(nm); id.appendChild(st); cls.innerHTML = SVG.close;
    hd.appendChild(av); hd.appendChild(id); hd.appendChild(cls);
    var log = el('div', 'asst-log', { role: 'log', 'aria-live': 'polite', 'aria-relevant': 'additions' });
    var qk = el('div', 'asst-qk', { 'aria-label': 'Preguntas sugeridas' });
    var form = el('form', 'asst-form', { autocomplete: 'off', novalidate: '' }), input = el('input', 'asst-in', { type: 'text', maxlength: '300', placeholder: 'Escribí tu consulta…', 'aria-label': 'Escribí tu consulta', enterkeyhint: 'send', autocomplete: 'off', autocapitalize: 'sentences' }), send = el('button', 'asst-send', { type: 'submit', 'aria-label': 'Enviar mensaje' }); send.innerHTML = SVG.send;
    form.appendChild(input); form.appendChild(send);
    var note = el('p', 'asst-note'); note.textContent = 'Asistente automático con información de esta página. Para hablar con una persona, escribinos por WhatsApp.';
    [hd, log, qk, form, note].forEach(function (n) { panel.appendChild(n); });
    root.appendChild(char); root.appendChild(bubble); root.appendChild(panel); document.body.appendChild(root);

    /* ---------- render de mensajes (siempre textContent) ---------- */
    function miniAvatar() { var m = el('span', 'mini', { 'aria-hidden': 'true' }); if (S.avatar) { var i = el('img', 'asst-avimg', { alt: '', src: S.avatar }); m.appendChild(i); } else m.innerHTML = SVG.orb; return m; }
    function fillText(box, text) {
      var lines = String(text).split('\n'), ul = null, p;
      lines.forEach(function (ln) {
        if (/^•\s/.test(ln)) { if (!ul) { ul = el('ul'); box.appendChild(ul); } var li = el('li'); li.textContent = ln.replace(/^•\s/, ''); ul.appendChild(li); }
        else { ul = null; if (!ln.trim()) return; p = el('p'); p.textContent = ln; box.appendChild(p); }
      });
    }
    function scrollEnd() { log.scrollTop = log.scrollHeight; }
    function addMsg(role, text, actions) {
      var m = el('div', 'asst-m ' + role), b = el('div', 'asst-b');
      if (role === 'bot') m.appendChild(miniAvatar());
      fillText(b, text);
      if (actions && actions.length) {
        var ac = el('div', 'asst-ac');
        actions.forEach(function (a) {
          var btn = el('button', 'asst-a' + (a.t === 'wa' ? ' wa' : ''), { type: 'button' }); btn.textContent = a.label;
          btn.addEventListener('click', function () { doAction(a); }); ac.appendChild(btn);
        });
        b.appendChild(ac);
      }
      m.appendChild(b); log.appendChild(m); scrollEnd(); return m;
    }
    function setQuick(list) {
      qk.textContent = '';
      (list || []).slice(0, 5).forEach(function (t) { var c = el('button', 'asst-c', { type: 'button' }); c.textContent = t; c.addEventListener('click', function () { ask(t); }); qk.appendChild(c); });
      scrollEnd(); /* las sugerencias reducen el alto del historial: se vuelve al último mensaje */
    }
    function typing() { var m = el('div', 'asst-m bot'), b = el('div', 'asst-b asst-typing', { 'aria-label': 'El asistente está escribiendo' }); b.innerHTML = '<i></i><i></i><i></i>'; m.appendChild(miniAvatar()); m.appendChild(b); log.appendChild(m); scrollEnd(); return m; }
    function setBusy(b) { S.busy = b; send.disabled = b; input.setAttribute('aria-busy', b ? 'true' : 'false'); }

    /* ---------- acciones (solo enlaces internos existentes y WhatsApp) ---------- */
    function doAction(a) {
      if (a.t === 'go' && BA.knowledge.hasAnchor(a.href)) {
        var t = document.querySelector(a.href); emit('navigate', { href: a.href });
        t.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (isMobile()) close(false);
      } else if (a.t === 'wa') whatsapp(String(a.msg || '').slice(0, 300));
    }
    function whatsapp(msg) {
      var n = waNumber(); emit('handoff', { via: n ? 'whatsapp' : 'form' });
      if (n) { g.open('https://wa.me/' + n + '?text=' + encodeURIComponent(msg), '_blank', 'noopener'); return; }
      /* sin número configurado: se lleva al formulario de contacto con el mensaje escrito (no se simula ningún envío) */
      var ta = document.querySelector('textarea[name=m]'); if (ta && (!ta.value.trim() || ta.dataset.auto)) { ta.value = msg; ta.dataset.auto = '1'; ta.dispatchEvent(new Event('input')); }
      addMsg('bot', 'Todavía no hay un número de WhatsApp configurado en esta página, así que te llevo al formulario de contacto con el mensaje ya escrito.');
      var c = document.querySelector('#contacto'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); if (isMobile()) close(false);
    }

    /* ---------- conversación ---------- */
    function ask(raw) {
      var text = cleanInput(raw), now = Date.now();
      if (!text || S.busy || now - S.lastSend < 400) return;
      S.lastSend = now; input.value = ''; setQuick([]);
      addMsg('user', text); S.hist.push({ role: 'user', text: text }); if (S.hist.length > 40) S.hist.shift();
      emit('message', { role: 'user', text: text }); setBusy(true);
      var t = typing(), t0 = performance.now();
      Promise.resolve().then(function () { return brain.reply({ text: text, history: S.hist.slice(-10), context: S.ctx }); }).then(function (r) {
        if (!r || typeof r.text !== 'string') throw new Error('respuesta vacía');
        var wait = Math.max(0, Math.min(1100, 380 + r.text.length * 5) - (performance.now() - t0));
        setTimeout(function () {
          if (t.parentNode) t.parentNode.removeChild(t);
          addMsg('bot', r.text, r.actions); setQuick(r.quick); setBusy(false);
          S.ctx.topic = r.topic || S.ctx.topic; S.ctx.lastIntent = r.intent || null;
          S.hist.push({ role: 'assistant', text: r.text }); emit('intent', { intent: r.intent, topic: r.topic });
          if (r.lead) emit('lead', { intent: r.intent, topic: r.topic, text: text });
          if (!S.open) return; if (!isMobile()) input.focus();
        }, wait);
      }).catch(function () {
        if (t.parentNode) t.parentNode.removeChild(t); setBusy(false);
        addMsg('bot', 'Tuve un problema para responder. Probá de nuevo o escribinos por WhatsApp.', [{ t: 'wa', label: 'Hablar por WhatsApp', msg: 'Hola, BANDES. Quisiera hablar con una persona del equipo.' }]);
      });
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); ask(input.value); });

    /* ---------- abrir / cerrar ---------- */
    var closeT = 0, lastPointer = 'mouse';
    function fit() {
      var vv = g.visualViewport;
      if (!isMobile() || !S.open || !vv) { panel.style.removeProperty('--asst-bottom'); panel.style.removeProperty('--asst-h'); return; }
      var kb = Math.max(0, g.innerHeight - (vv.height + vv.offsetTop));
      if (kb > 80) panel.style.setProperty('--asst-bottom', (kb + 8) + 'px'); else panel.style.removeProperty('--asst-bottom');
      scrollEnd();
    }
    function open(focus) {
      if (S.open) return; S.open = true; clearTimeout(closeT); hideBubble(true);
      root.setAttribute('data-open', ''); root.classList.remove('is-compact'); panel.classList.add('open'); char.setAttribute('aria-expanded', 'true'); char.setAttribute('aria-label', 'Cerrar chat con el Asistente BANDES'); char.classList.add('is-lit');
      if (viewer) { viewer.setGlow(0.5); viewer.pulse(); }
      if (!S.started) { S.started = true; addMsg('bot', FIRST); setQuick(QUICK); }
      emit('open'); fit(); if (focus !== false && lastPointer === 'mouse') setTimeout(function () { input.focus({ preventScroll: true }); }, 60);
    }
    function close(refocus) {
      if (!S.open) return; S.open = false; panel.classList.remove('open'); root.removeAttribute('data-open'); char.setAttribute('aria-expanded', 'false'); char.setAttribute('aria-label', 'Abrir chat con el Asistente BANDES'); char.classList.remove('is-lit');
      if (viewer) viewer.setGlow(0); panel.style.removeProperty('--asst-bottom'); emit('close'); reqCompact(); if (refocus) char.focus();
    }
    function toggle() { S.open ? close(false) : open(); }
    char.addEventListener('pointerdown', function (e) { lastPointer = e.pointerType || 'mouse'; });
    char.addEventListener('click', function () { if (viewer) viewer.pulse(); toggle(); startViewer(); });
    cls.addEventListener('click', function () { close(true); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && S.open) { close(true); } });
    bt.addEventListener('click', function () { open(); }); bx.addEventListener('click', function () { hideBubble(); });
    if (g.visualViewport) { g.visualViewport.addEventListener('resize', fit); g.visualViewport.addEventListener('scroll', fit); }
    input.addEventListener('focus', function () { setTimeout(function () { fit(); scrollEnd(); }, 250); });

    /* ---------- mensaje de bienvenida: una vez por sesión, nunca permanente ---------- */
    var bubbleT = 0, welcomeT = 0;
    function showBubble() { if (S.open || g.scrollY > 40 || session('bandes-asst-welcomed')) return; session('bandes-asst-welcomed', '1'); bubble.classList.add('show'); bubbleT = setTimeout(function () { hideBubble(); }, CFG.welcome.visibleMs); emit('welcome'); }
    function hideBubble(silent) { clearTimeout(bubbleT); clearTimeout(welcomeT); bubble.classList.remove('show'); if (silent) session('bandes-asst-welcomed', '1'); }
    function scheduleWelcome() { if (!CFG.welcome.enabled || welcomeT) return; welcomeT = setTimeout(showBubble, CFG.welcome.delayMs); }

    /* ---------- personaje 3D ---------- */
    var viewer = null, viewerStarted = false, reduced = g.matchMedia('(prefers-reduced-motion:reduce)');
    function setAvatar() {
      var url = viewer && viewer.snapshot(112, { x: 0.19, y: 0.1, w: 0.46 }); if (!url) return; S.avatar = url;
      var a = av.querySelector('svg'); if (a) av.removeChild(a); var im = el('img', 'asst-avimg', { alt: '', src: url }); av.appendChild(im);
      [].slice.call(log.querySelectorAll('.mini')).forEach(function (m) { m.textContent = ''; var i = el('img', 'asst-avimg', { alt: '', src: url }); m.appendChild(i); });
    }
    function startViewer() {
      if (viewerStarted || !BandesViewer_ok()) return; viewerStarted = true;
      var low = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory && navigator.deviceMemory <= 4);
      try {
        viewer = g.BandesViewer.create(cv, {
          url: BASE + CFG.model, auto: CFG.render !== 'high', reducedMotion: reduced.matches, fps: low ? 30 : 60, maxDpr: low ? 1.5 : 2,
          onReady: function () { char.classList.remove('loading'); char.classList.add('ready'); setAvatar(); scheduleWelcome(); },
          onError: function () { char.classList.remove('loading'); char.classList.add('fallback'); viewer = null; scheduleWelcome(); }
        });
      } catch (_) { char.classList.remove('loading'); scheduleWelcome(); }
      if (g.ResizeObserver && viewer) { var rq = 0; new ResizeObserver(function () { if (rq) return; rq = requestAnimationFrame(function () { rq = 0; if (viewer) viewer.resize(); }); }).observe(char); }
    }
    function BandesViewer_ok() { return !!g.BandesViewer; }
    /* reacciones del personaje */
    char.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { char.classList.add('is-lit'); if (viewer) viewer.setHover(true); startViewer(); } });
    char.addEventListener('pointerleave', function () { if (!S.open) char.classList.remove('is-lit'); if (viewer) { viewer.setHover(false); viewer.setPointer(0, 0); } });
    char.addEventListener('pointermove', function (e) { if (!viewer || e.pointerType !== 'mouse') return; var r = char.getBoundingClientRect(); viewer.setPointer((e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1); });
    /* mientras se hace scroll el personaje baja su ritmo para no competir con la página */
    var scT = 0; g.addEventListener('scroll', function () { if (!viewer) return; viewer.setBusy(true); clearTimeout(scT); scT = setTimeout(function () { if (viewer) viewer.setBusy(false); }, 160); }, { passive: true });
    /* modo compacto del personaje (pantallas > 700 px) y cierre de la burbuja si el visitante ya está navegando */
    var cq = 0, needCompact = false;
    /* La medida del margen se toma solo al cargar y al redimensionar; en cada scroll solo se lee scrollY (sin forzar layout) */
    function measureCompact() {
      var w = document.querySelector('.wrap'), gutter = w ? w.getBoundingClientRect().left : 999;
      needCompact = g.innerWidth > 700 && gutter < char.offsetWidth + 24; root.style.setProperty('--ck', g.innerWidth <= 1100 ? '.5' : '.6'); compact();
    }
    function compact() {
      cq = 0; var y = g.scrollY;
      root.classList.toggle('is-compact', needCompact && !S.open && y > g.innerHeight * 0.45);
      if (y > 40) hideBubble(true);
    }
    function reqCompact() { if (!cq) cq = requestAnimationFrame(compact); }
    g.addEventListener('scroll', reqCompact, { passive: true }); g.addEventListener('resize', measureCompact); measureCompact();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureCompact);
        char.addEventListener('focus', function () { if (viewer && !char.matches(':hover')) viewer.setGlow(0.6); }); char.addEventListener('blur', function () { if (viewer && !S.open) viewer.setGlow(0); });
    /* carga progresiva: el modelo (~0,7 MB) se pide cuando la página ya terminó de cargar y el navegador está libre */
    function idle(fn, t) { if (g.requestIdleCallback) requestIdleCallback(fn, { timeout: t }); else setTimeout(fn, 600); }
    var saver = navigator.connection && navigator.connection.saveData;
    function boot() { if (saver) { char.classList.remove('loading'); scheduleWelcome(); return; } idle(startViewer, 2500); if (!g.BandesViewer) { char.classList.remove('loading'); scheduleWelcome(); } }
    if (document.readyState === 'complete') boot(); else g.addEventListener('load', boot, { once: true });
    g.addEventListener('pagehide', function (e) { if (!e.persisted && viewer) { viewer.destroy(); viewer = null; } });

    /* ---------- API pública ---------- */
    BA.open = open; BA.close = function () { close(false); }; BA.toggle = toggle; BA.ask = ask;
    BA.setBrain = function (b) { if (b && typeof b.reply === 'function') brain = b; };
    BA.on = function (n, fn) { g.addEventListener('bandes:assistant:' + n, function (e) { fn(e.detail); }); };
    BA.state = function () { return { open: S.open, ctx: S.ctx, turns: S.hist.length, viewerTier: viewer ? viewer.tier() : null, viewer3d: !!viewer }; };
  }

  try { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { try { init(); } catch (e) { console.error('[BANDES asistente]', e); } }); else init(); }
  catch (e) { console.error('[BANDES asistente]', e); }
})(window);
