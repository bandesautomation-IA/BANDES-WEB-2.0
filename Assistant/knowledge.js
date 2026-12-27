/* BANDES · Asistente · Base de conocimiento
   ÚNICA fuente de datos comerciales del asistente. Solo contiene información que ya está publicada en la página.
   Lo que cambia con frecuencia (precios, planes, preguntas frecuentes) se LEE de la propia web en el momento de responder, de modo que
   el asistente nunca contradice lo que ve el visitante; los textos fijos de abajo son el respaldo si la lectura falla.
   Regla: si un dato no está acá ni en la página, el asistente no lo inventa (ofrece contacto humano). */
(function (g) {
  'use strict';
  var BA = g.BandesAssistant = g.BandesAssistant || {};

  function txt(el) { return el ? String(el.textContent).replace(/\s+/g, ' ').trim() : ''; }
  function q(sel, root) { try { return (root || document).querySelector(sel); } catch (_) { return null; } }
  function qa(sel, root) { try { return [].slice.call((root || document).querySelectorAll(sel)); } catch (_) { return []; } }

  /* ---- Texto fijo verificado (sección Servicios, Soluciones, Proyectos y Hero) ---- */
  var SERVICES = [
    { id: 'web', name: 'Desarrollo web', go: '#planes', desc: 'Diseñamos y desarrollamos sitios web modernos, adaptables y optimizados para empresas y comercios.' },
    { id: 'automation', name: 'Automatización empresarial', go: '#automatizacion', desc: 'Conectamos herramientas y automatizamos tareas para reducir procesos manuales y mejorar la eficiencia operativa.' },
    { id: 'apps', name: 'Aplicaciones y sistemas', go: '#srv-aplicaciones', desc: 'Desarrollamos aplicaciones y sistemas personalizados para restaurantes, kioscos y comercios.' },
    { id: 'agents', name: 'Agentes de inteligencia artificial', go: '#srv-agentes', desc: 'Implementamos asistentes inteligentes capaces de atender consultas, gestionar solicitudes y automatizar interacciones comerciales.' }
  ];

  /* Planes de desarrollo web (respaldo; el asistente prefiere lo que muestra la página) */
  var PLANS_FALLBACK = [
    { key: 'basic', name: 'Plan Basic', price: '$150.000 ARS', desc: 'Una web profesional para presentar tu negocio.', top: ['Hasta 4 secciones.', 'Contacto por WhatsApp.', 'Diseño adaptable a celulares y computadoras.'] },
    { key: 'business', name: 'Plan Business', price: '$280.000 ARS', desc: 'Una web con catálogo para generar consultas.', top: ['Hasta 6 secciones.', 'Catálogo de productos o servicios.', 'Formularios y contacto por WhatsApp.'] },
    { key: 'premium', name: 'Plan Premium', price: 'Desde $650.000 ARS', note: 'El valor final depende de las funcionalidades y del alcance del proyecto', desc: 'Una solución a medida para negocios que necesitan más funciones.', top: ['Hasta 10 secciones o páginas.', 'Catálogo dinámico.', 'Integraciones y automatizaciones según el proyecto.'] }
  ];

  /* Respuestas de las preguntas frecuentes de la web (respaldo) */
  var FAQ_FALLBACK = {
    mensual: 'El desarrollo se abona una sola vez. Dominio, hosting y servicios externos pueden tener costos adicionales.',
    celulares: 'Sí. Todos nuestros desarrollos son adaptables a celulares, tablets y computadoras.',
    demora: 'Basic: 3 a 5 días hábiles. Business: 5 a 10 días hábiles. Premium: 10 a 20 días hábiles. Los plazos dependen de la complejidad y de la entrega de materiales.',
    dominio: 'No es obligatorio tenerlo inicialmente. Podemos asesorarte con la compra y configuración de uno propio.',
    modificar: 'Sí. Las modificaciones fuera del alcance contratado se presupuestan por separado.',
    publican: 'Sí. La publicación y configuración inicial están incluidas.',
    secciones: 'Sí. Se pueden incorporar nuevas funcionalidades mediante un presupuesto adicional.',
    mantenimiento: 'El mantenimiento mensual no está incluido. Se puede contratar como servicio adicional.'
  };
  var FAQ_KEYS = { mensual: 'todos los meses', celulares: 'funciona en celulares', demora: 'cuanto demora', dominio: 'necesito tener un dominio', modificar: 'modificar la pagina', publican: 'publican la pagina', secciones: 'agregar mas secciones', mantenimiento: 'incluye mantenimiento' };
  function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }

  var K = BA.knowledge = {
    brand: 'BANDES',
    about: 'Diseñamos soluciones digitales, desarrollamos sistemas inteligentes y automatizamos procesos para que las empresas trabajen mejor.',
    services: SERVICES,
    solutions: {
      restaurantes: 'Gestión de pedidos, automatización de atención, sistemas de administración e integración con WhatsApp.',
      comercios: 'Sistemas de ventas, gestión de productos, automatización de consultas y administración de pedidos.',
      empresas: 'Desarrollo web corporativo, automatización administrativa, gestión de clientes y agentes de IA.'
    },
    examples: 'Todavía no publicamos trabajos de clientes. En la sección Proyectos hay demostraciones conceptuales, identificadas como ejemplos.',

    /* Planes web: lee las tarjetas de la página */
    webPlans: function () {
      var cards = qa('#planes .plan');
      if (!cards.length) return PLANS_FALLBACK;
      var out = cards.map(function (c) {
        var name = txt(q('h3', c)), key = norm(name).replace('plan ', '');
        return { key: key, name: name, price: txt(q('.pl-amt', c)), note: txt(q('.pl-pn', c)), desc: txt(q('.pl-ds', c)), top: qa('.pl-ul:not(.dot) li', c).slice(0, 3).map(txt) };
      }).filter(function (p) { return p.name && p.price; });
      return out.length ? out : PLANS_FALLBACK;
    },
    /* Respuesta de una pregunta frecuente de la web de desarrollo web */
    webFaq: function (key) {
      var want = FAQ_KEYS[key];
      if (want) {
        var items = qa('#faq .fq-i');
        for (var i = 0; i < items.length; i++) {
          if (norm(txt(q('.fq-q', items[i]))).indexOf(want) >= 0) {
            var a = qa('.fq-b p, .fq-b li', items[i]).map(txt).filter(Boolean).join(' ');
            if (a) return a;
          }
        }
      }
      return FAQ_FALLBACK[key] || '';
    },
    /* Aplicación de automatización: lee la configuración comercial de la página (AUTOMATIZACION) */
    automation: function () {
      var C = g.AUTOMATIZACION || {};
      function ok(n) { return typeof n === 'number' && isFinite(n) && n > 0; }
      function fmt(n) { return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.'); }
      var cur = C.moneda || 'USD', m = ok(C.mensual) ? C.mensual : null, a = ok(C.anual) ? C.anual : null;
      return {
        currency: cur, monthly: m, annual: a,
        monthlyText: m ? cur + ' ' + fmt(m) : null,
        annualPerMonthText: a ? cur + ' ' + fmt(a / 12) : null,
        annualText: a ? cur + ' ' + fmt(a) : null,
        saving: (m && a && a < 12 * m) ? cur + ' ' + fmt(12 * m - a) : null,
        trialDays: C.pruebaDias > 0 ? C.pruebaDias : 0,
        implementation: C.implementacion || '',
        includes: ['Acceso a la aplicación'].concat(C.incluye || [])
      };
    },
    /* Enlaces: solo anclas que existen en la página */
    hasAnchor: function (h) { return /^#[A-Za-z0-9_-]+$/.test(h) && !!q(h); }
  };
})(window);
