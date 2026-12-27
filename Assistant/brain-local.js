/* BANDES · Asistente · Motor de respuestas local (v1, sin IA ni red)
   Interfaz de "cerebro" (la misma que usará el motor remoto/IA en el futuro):
     brain.reply({ text, history, context }) -> Promise<BotReply>
     BotReply = { text, actions?: Action[], quick?: string[], intent?: string, topic?: string, lead?: boolean }
     Action   = { t: 'go', label, href: '#ancla' } | { t: 'wa', label, msg }
   Reglas: no inventa precios ni características; usa solo BandesAssistant.knowledge; si no entiende, lo dice y ofrece contacto humano;
   no simula acciones que no existen (no "registra" ni "envía" nada: solo ofrece enlaces que el visitante acciona). */
(function (g) {
  'use strict';
  var BA = g.BandesAssistant = g.BandesAssistant || {};

  function norm(s) { return String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9$ ]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  function has(re, t) { return re.test(t); }

  /* ---- patrones (sobre texto normalizado: minúsculas, sin tildes ni signos) ---- */
  var P = {
    greet: /\b(hola|holi|holis|buenas|buen dia|buenos dias|buenas tardes|buenas noches|hey|ey|que tal|saludos)\b/,
    bye: /\b(chau|chao|adios|hasta luego|hasta pronto|nos vemos|me voy|hasta manana)\b/,
    thanks: /\b(gracias|muchas gracias|te agradezco|genial|excelente|perfecto|buenisimo|barbaro)\b/,
    how_are: /\bcomo (estas|andas|te va|vas|va)\b/,
    identity: /\b(sos|eres|es) (un |una )?(bot|robot|persona|humano|humana|real|ia|maquina)\b|\bhablo con (un |una )?(bot|robot|persona|humano)\b|\bquien sos\b|\bcomo te llamas\b|\bcual es tu nombre\b|\bsos real\b/,
    human: /\b(hablar|comunicar\w*|contactar\w*|pasar\w*|derivar\w*|conectar\w*|atender\w*|escribir\w*)\b.*\b(persona|humano|humana|asesor\w*|operador\w*|alguien|ejecutivo|vendedor|equipo|representante)\b|\b(persona real|atencion humana|agente humano|operador humano|quiero un asesor|un asesor)\b/,
    trial: /\b(prueba\w*|probar\w*|gratis|gratuit\w*|demo|sin cargo)\b/,
    price: /\b(precio\w*|costo\w*|cuesta\w*|cuestan|tarifa\w*|abono|valor|valores|cuanto (sale|salen|vale|valen|cobran|cobra|pago|pagar|es|seria|costaria|me sale|me cuesta|hay que pagar|cuesta)|cuanto\b.*\b(cuesta|sale)|lista de precios|planes y precios)\b/,
    quote: /\b(presupuest\w*|cotiz\w*)\b/,
    hire: /\b(contrat\w*|comprar|adquirir|suscrib\w*|suscripcion|quiero (el |un |una )?plan|empezar|comenzar|arrancar|iniciar)\b/,
    hours: /\b(horario\w*|atienden|abierto|abren|donde (estan|queda|se encuentran)|ubicacion|direccion|oficina)\b/,
    contact: /\b(contact\w*|comunicar\w*|escribir\w*|llamar\w*|telefono|mail|correo|email|numero|redes|instagram)\b/,
    time: /\b(tard\w*|demor\w*|plazo\w*|cuanto tiempo|entreg\w*|dias habiles|cuando (estaria|esta listo|lo tendria))\b/,
    payConfirm: /\bconfirm\w*.*\bpag\w*|\bpag\w*.*\b(confirm\w*|recib\w*|acredit\w*)|se considera pagado/,
    payMethods: /\b(medios? de pago|formas? de pago|como (se )?(paga|pago|abono|abona)|aceptan|transferencia|tarjeta|mercado pago|efectivo|factura\w*)\b/,
    benefits: /\b(benefici\w*|ventaja\w*|para que sirv\w*|por que (conviene|automatiz\w*)|que (gano|ganamos|aporta)|ahorr\w*|me conviene)\b/,
    how: /\b(como (funciona\w*|trabaja\w*|opera\w*|anda)|que hace|que puede hacer|en que consiste)\b/,
    examples: /\b(ejemplo\w*|portafolio|portfolio|trabajos|casos de exito|referencia\w*|demostraci\w*|proyectos)\b/,
    about: /\b(que hacen|a que se dedican|quienes son|que es bandes|que ofrecen|de que (se )?trata|que (puedo|pueden) hacer|sobre bandes|que hace bandes|que servicios|que soluciones|que productos)\b/,
    services: /\b(servicios?|productos?|soluciones)\b/,
    segment: /\b(restaurante\w*|gastronom\w*|kiosco\w*|comercio\w*|distribuidora\w*|negocio\w*|empresa\w*|pyme|emprendimiento\w*|tienda\w*|taller\w*)\b/
  };
  var T = { /* temas */
    catalog: /\bcatalog\w*/,
    wa: /\b(whatsapp|wasap|watsap|wsp|wpp)\b/,
    auto: /\b(automatiz\w*|automatic\w*|procesos?|tareas repetitivas|aplicacion de automatizacion|suscripcion)\b/,
    agents: /\b(asistente\w*|chatbot\w*|bot|bots|agente\w*|inteligencia artificial|ia|ai|chat gpt|chatgpt)\b/,
    apps: /\b(aplicacion\w*|app|apps|sistema\w*|software|punto de venta|stock|caja)\b/,
    web: /\b(pagina\w*|web|sitio\w*|landing|tienda online|ecommerce)\b/,
    custom: /\b(personaliz\w*|a medida|medida|especifico\w*|a pedido)\b/
  };
  var PLANKW = /\b(basic|business|premium)\b/;
  var PERIOD = /\b(mensual|anual|por mes|por ano|al ano|mes a mes|12 meses)\b/;
  var FAQKEY = [
    ['mensual', /\b(pagar todos los meses|todos los meses|pago unico|una sola vez)\b/],
    ['celulares', /\b(celular\w*|movil\w*|tablet\w*|responsive|adapta\w*)\b/],
    ['dominio', /\b(dominio|hosting|alojamiento)\b/],
    ['modificar', /\b(modificar|cambios|editar|actualizar)\b/],
    ['publican', /\b(publican|publicar|publicacion|subir la pagina)\b/],
    ['secciones', /\b(agregar mas|mas secciones|nuevas secciones|ampliar)\b/],
    ['mantenimiento', /\b(mantenimiento)\b/]
  ];

  function topicOf(t) {
    var s = {}; for (var k in T) s[k] = has(T[k], t); return s;
  }
  function mainTopic(s) {
    if (s.catalog) return 'catalog';
    if (s.wa && (s.auto || s.agents || s.apps)) return 'whatsapp';
    if (s.wa) return 'whatsapp';
    if (s.agents) return 'agents';
    if (s.auto) return 'automation';
    if (s.apps) return 'apps';
    if (s.web) return 'web';
    if (s.custom) return 'custom';
    return null;
  }

  function Brain() {
    var used = {}, fallbacks = 0, turns = 0;
    function pick(id, list) {
      var n = used[id] || 0; used[id] = n + 1; return list[n % list.length];
    }
    var K = function () { return BA.knowledge; };
    var WA = {
      human: 'Hola, BANDES. Quisiera hablar con una persona del equipo.',
      general: 'Hola, BANDES. Estoy interesado en conocer más sobre sus servicios y soluciones digitales.',
      quote: 'Hola, BANDES. Quisiera solicitar un presupuesto personalizado.',
      web: 'Hola, BANDES. Quisiera recibir información y un presupuesto sobre el desarrollo de una página web.',
      apps: 'Hola, BANDES. Quisiera recibir información y un presupuesto sobre aplicaciones y sistemas a medida.',
      agents: 'Hola, BANDES. Quisiera recibir información sobre asistentes de inteligencia artificial para mi negocio.',
      automation: 'Hola, BANDES. Quisiera recibir información sobre la aplicación de automatización empresarial.'
    };
    function wa(label, msg) { return { t: 'wa', label: label, msg: msg }; }
    function go(label, href) { return { t: 'go', label: label, href: href }; }
    var QUICK = ['¿Qué servicios ofrecen?', 'Precios de páginas web', 'Automatización de WhatsApp', 'Prueba gratuita', 'Hablar con una persona'];

    /* ---------- construcción de respuestas por intención ---------- */
    var H = {};
    H.greeting = function (c) {
      return { text: pick('greeting', ['¡Hola! Soy el asistente virtual de BANDES. Puedo contarte sobre nuestras páginas web, automatizaciones y asistentes con inteligencia artificial. ¿Qué te interesa?', '¡Hola de nuevo! ¿Sobre qué servicio querés saber más?', '¡Hola! Contame qué necesita tu negocio y te oriento.']), quick: QUICK };
    };
    H.how_are = function () { return { text: '¡Todo bien, gracias! ¿En qué te puedo ayudar con BANDES?', quick: QUICK.slice(0, 3) }; };
    H.farewell = function () { return { text: pick('farewell', ['¡Gracias por visitar BANDES! Si más adelante necesitás ayuda, acá voy a estar.', '¡Hasta pronto! Cuando quieras retomamos la conversación.']) }; };
    H.thanks = function () { return { text: pick('thanks', ['¡De nada! ¿Hay algo más en lo que pueda ayudarte?', 'Con gusto. Si te surge otra consulta, escribime.']) }; };
    H.identity = function () {
      return { text: 'Soy el asistente virtual de BANDES. Respondo de forma automática con la información publicada en esta página. Si preferís hablar con una persona, te comunico con el equipo por WhatsApp.', actions: [wa('Hablar con una persona', WA.human)] };
    };
    H.about = function (c) {
      var first = turns === 0 ? '¡Hola! ' : '';
      return { text: first + 'En BANDES desarrollamos soluciones digitales para empresas y emprendimientos. Creamos páginas web, automatizaciones empresariales y asistentes virtuales con inteligencia artificial para optimizar procesos y facilitar el crecimiento de los negocios.', actions: [go('Ver servicios', '#servicios')], quick: ['Precios de páginas web', 'Automatización de WhatsApp', 'Hablar con una persona'] };
    };
    H.services = function () {
      var lines = K().services.map(function (s) { return '• ' + s.name; }).join('\n');
      return { text: 'Trabajamos en cuatro áreas:\n' + lines + '\n¿Sobre cuál querés más información?', actions: [go('Ver servicios', '#servicios')], quick: ['Páginas web', 'Automatización empresarial', 'Aplicaciones y sistemas', 'Agentes de IA'] };
    };
    H.web = function () {
      var names = K().webPlans().map(function (p) { return p.name.replace('Plan ', ''); }).join(', ');
      return { text: 'Diseñamos y desarrollamos sitios web modernos, adaptables a celulares y optimizados para empresas y comercios. Tenemos planes (' + names + ') según lo que necesite cada negocio. ¿Querés que te cuente las diferencias?', actions: [go('Ver planes web', '#planes')], quick: ['Precios de páginas web', 'Catálogo digital', '¿Cuánto demora?'] };
    };
    H.catalog = function () {
      return { text: 'Sí, podemos incluir un catálogo de productos o servicios en tu web: el plan Business lo incluye como catálogo interactivo y el Premium como catálogo dinámico. El plan Basic es una página de presentación y no incluye catálogo.', actions: [go('Ver planes web', '#planes')], quick: ['Precios de páginas web', 'Hablar con una persona'] };
    };
    H.automation = function () {
      var a = K().automation();
      return { text: 'Conectamos herramientas y automatizamos tareas para reducir procesos manuales y mejorar la eficiencia. Nuestra aplicación de automatización empresarial atiende consultas por WhatsApp, registra y hace seguimiento de pedidos, y se adapta a cada negocio.' + (a.trialDays ? ' Podés empezar con ' + a.trialDays + ' días de prueba gratuita.' : ''), actions: [go('Ver la aplicación', '#automatizacion')], quick: ['Precios de la automatización', 'Prueba gratuita', 'Beneficios'] };
    };
    H.whatsapp = function () {
      return { text: pick('whatsapp', ['¡Por supuesto! Podemos desarrollar asistentes que respondan consultas, organicen pedidos y automaticen tareas comerciales directamente desde WhatsApp.', 'Sí. La aplicación de automatización de BANDES atiende consultas y registra pedidos desde WhatsApp, y deriva a una persona los casos que lo requieren.']), actions: [go('Ver la aplicación', '#automatizacion')], quick: ['Precios de la automatización', 'Prueba gratuita', 'Hablar con una persona'] };
    };
    H.agents = function () {
      return { text: 'Implementamos asistentes inteligentes capaces de atender consultas, gestionar solicitudes y automatizar interacciones comerciales, con atención las 24 horas y derivación a una persona cuando hace falta.', actions: [go('Ver agentes de IA', '#srv-agentes')], quick: ['¿Cómo funciona un asistente virtual?', 'Hablar con una persona'] };
    };
    H.how_assistant = function () {
      return { text: 'Un asistente virtual recibe las consultas de tus clientes (por ejemplo por WhatsApp), responde dentro del flujo que se configura para tu negocio, toma los datos necesarios y deriva a una persona los casos que requieren intervención humana.', actions: [go('Ver la aplicación', '#automatizacion')], quick: ['Beneficios', 'Prueba gratuita'] };
    };
    H.apps = function () {
      return { text: 'Desarrollamos aplicaciones y sistemas personalizados para restaurantes, kioscos y comercios: pedidos, ventas, productos y paneles de gestión.', actions: [go('Ver aplicaciones y sistemas', '#srv-aplicaciones')], quick: ['¿Cuánto cuesta una aplicación?', 'Pedir presupuesto'] };
    };
    H.custom = function () {
      return { text: 'Sí, trabajamos soluciones personalizadas: aplicaciones y sistemas a medida y automatizaciones adaptadas a cada negocio. Contanos qué necesitás; en el formulario de contacto hay una opción de proyecto personalizado.', actions: [go('Formulario de contacto', '#contacto'), wa('Escribir por WhatsApp', WA.quote)] };
    };
    H.segment = function () {
      var s = K().solutions;
      return { text: 'Armamos soluciones según el tipo de negocio:\n• Restaurantes: ' + s.restaurantes + '\n• Kioscos y comercios: ' + s.comercios + '\n• Empresas: ' + s.empresas, actions: [go('Ver soluciones', '#soluciones')] };
    };
    H.examples = function () {
      return { text: K().examples + ' Allí vas a ver, por ejemplo, una web corporativa, un tablero de pedidos, caja y stock, automatización de consultas y un asistente de atención.', actions: [go('Ver proyectos', '#proyectos')] };
    };
    H.pricing_web = function () {
      var plans = K().webPlans(), lines = plans.map(function (p) { return '• ' + p.name + ': ' + p.price; }).join('\n');
      var note = plans.filter(function (p) { return p.note; })[0];
      return { text: 'Estos son nuestros planes de desarrollo web:\n' + lines + (note ? '\n' + note.note + '.' : '') + '\nLos precios corresponden al desarrollo inicial; dominio, hosting y mantenimiento se presupuestan por separado. Si me contás qué tipo de página necesitás, te oriento sobre la mejor alternativa.', actions: [go('Ver planes web', '#planes'), wa('Pedir presupuesto', WA.web)], quick: ['¿Cuánto demora?', 'Catálogo digital', 'Hablar con una persona'], lead: true };
    };
    H.pricing_automation = function (c, info) {
      var a = K().automation(), parts = [];
      if (!a.monthly && !a.annual) return { text: 'El precio de la aplicación de automatización se informa por consulta. Puedo comunicarte con el equipo.', actions: [wa('Consultar precio', WA.automation)], lead: true };
      if (a.monthly) parts.push('• Mensual: ' + a.monthlyText + ' por mes.');
      if (a.annual) parts.push('• Anual: ' + a.annualPerMonthText + ' por mes, con pago completo por adelantado (' + a.annualText + ' por año, no en cuotas).' + (a.saving ? ' Ahorrás ' + a.saving + ' al año.' : ''));
      var extra = (a.trialDays ? ' Podés empezar con ' + a.trialDays + ' días de prueba gratuita.' : '') + (a.implementation ? ' La implementación inicial ' + a.implementation + '.' : '');
      var focus = info && info.period === 'mensual' ? [parts[0]] : info && info.period === 'anual' ? [parts[1] || parts[0]] : parts;
      var head = info && info.period ? 'Para la aplicación de automatización empresarial:\n' : 'La aplicación de automatización empresarial tiene dos modalidades:\n';
      return { text: head + focus.filter(Boolean).join('\n') + '\n' + extra.trim(), actions: [go('Ver planes y contratar', '#automatizacion'), wa('Comenzar prueba gratuita', trialMsg())], quick: ['Prueba gratuita', 'Beneficios'], lead: true };
    };
    H.pricing_apps = function () {
      return { text: 'Las aplicaciones y sistemas a medida no tienen un precio publicado: se presupuestan según lo que necesite tu negocio. Si me contás qué querés resolver, puedo comunicarte con el equipo para pedir un presupuesto.', actions: [wa('Pedir presupuesto', WA.apps), go('Formulario de contacto', '#contacto')], lead: true };
    };
    H.pricing_agents = function () {
      return { text: 'Los asistentes con inteligencia artificial no tienen un precio publicado: se presupuestan según el alcance. Puedo comunicarte con el equipo para pedir un presupuesto.', actions: [wa('Pedir presupuesto', WA.agents), go('Formulario de contacto', '#contacto')], lead: true };
    };
    H.pricing_general = function () {
      var plans = K().webPlans(), a = K().automation();
      var lines = ['Páginas web: ' + plans.map(function (p) { return p.name.replace('Plan ', '') + ' ' + p.price; }).join(', ') + '.'];
      if (a.monthly) lines.push('Aplicación de automatización: ' + a.monthlyText + ' por mes' + (a.annual ? ' o ' + a.annualPerMonthText + ' por mes con pago anual por adelantado' : '') + '.');
      lines.push('Aplicaciones y sistemas a medida y agentes de IA: se presupuestan según el alcance.');
      return { text: 'Esto es lo que tenemos publicado:\n• ' + lines.join('\n• ') + '\n¿Sobre cuál querés más detalle?', actions: [go('Ver planes web', '#planes'), go('Ver automatización', '#automatizacion')], quick: ['Precios de páginas web', 'Precios de la automatización', 'Pedir presupuesto'], lead: true };
    };
    H.plan_detail = function (c, info) {
      var p = K().webPlans().filter(function (x) { return x.key === info.plan; })[0];
      if (!p) return H.pricing_web(c);
      return { text: p.name + ' — ' + p.price + '. ' + p.desc + '\n' + p.top.map(function (t) { return '• ' + t; }).join('\n') + (p.note ? '\n' + p.note + '.' : '') + '\nEn la tarjeta del plan están todos los detalles.', actions: [go('Ver planes web', '#planes'), wa('Consultar este plan', 'Hola, BANDES. Quisiera recibir información sobre el ' + p.name + ' de desarrollo web.')], lead: true };
    };
    H.quote = function () {
      return { text: 'Para pedir un presupuesto personalizado, contanos qué necesita tu negocio: podés completar el formulario de contacto de esta página (elegís el servicio y describís tu proyecto) o escribirnos por WhatsApp.', actions: [go('Formulario de contacto', '#contacto'), wa('Pedir presupuesto', WA.quote)], lead: true };
    };
    H.hire = function (c, info) {
      var t = info.topic || c.topic;
      if (t === 'automation' || t === 'whatsapp') {
        var a = K().automation();
        return { text: 'Podés contratar desde la tarjeta de la aplicación: los botones de plan mensual y anual abren WhatsApp con el mensaje listo para coordinar los pasos con el equipo.' + (a.trialDays ? ' También podés empezar con ' + a.trialDays + ' días de prueba gratuita.' : ''), actions: [go('Ver planes y contratar', '#automatizacion'), wa('Comenzar prueba gratuita', trialMsg())], lead: true };
      }
      if (t === 'web' || t === 'catalog') {
        return { text: 'Elegí el plan que mejor se adapte en la sección de páginas web y pulsá el botón del plan: se abre WhatsApp con el mensaje listo para coordinar con el equipo. Si preferís, te oriento primero sobre cuál te conviene.', actions: [go('Ver planes web', '#planes')], quick: ['Precios de páginas web', 'Hablar con una persona'], lead: true };
      }
      return { text: 'Contratar es simple: contanos qué necesita tu negocio, analizamos tus necesidades, elegimos el plan y comenzamos. Podés escribirnos por WhatsApp o usar el formulario de contacto.', actions: [wa('Escribir por WhatsApp', WA.general), go('Formulario de contacto', '#contacto')], lead: true };
    };
    H.human = function () {
      return { text: pick('human', ['¡Claro! Podés comunicarte directamente con nuestro equipo mediante WhatsApp.', 'Por supuesto. Te dejo el acceso directo al WhatsApp del equipo.']), actions: [wa('Hablar por WhatsApp', WA.human)], lead: true };
    };
    H.contact = function () {
      return { text: 'Podés contactarnos por WhatsApp o desde el formulario de contacto de esta página, donde elegís el servicio de interés y describís tu proyecto.', actions: [wa('Escribir por WhatsApp', WA.general), go('Formulario de contacto', '#contacto')] };
    };
    H.hours = function () {
      return { text: 'No tengo publicados los horarios ni la ubicación de BANDES. Podés consultarlo directamente con el equipo por WhatsApp.', actions: [wa('Consultar por WhatsApp', WA.general)] };
    };
    H.benefits = function () {
      return { text: 'Las automatizaciones reducen procesos manuales y errores, y mejoran la eficiencia: tu equipo dedica menos tiempo a cargar datos y más a atender clientes. Además, las consultas y los pedidos quedan registrados con seguimiento.', actions: [go('Ver la aplicación', '#automatizacion')], quick: ['Precios de la automatización', 'Prueba gratuita'] };
    };
    H.trial = function () {
      var a = K().automation();
      if (!a.trialDays) return { text: 'Por ahora no tengo información sobre una prueba gratuita. Podés consultarlo con el equipo.', actions: [wa('Consultar por WhatsApp', WA.general)] };
      return { text: 'Ofrecemos ' + a.trialDays + ' días de prueba gratuita de la aplicación de automatización empresarial. Se solicita por WhatsApp y no se piden datos de pago ni se activa ninguna suscripción automática.', actions: [wa('Comenzar prueba gratuita', trialMsg()), go('Ver la aplicación', '#automatizacion')], lead: true };
    };
    H.time = function (c, info) {
      var t = info.topic || c.topic;
      if (t === 'automation' || t === 'whatsapp' || t === 'agents' || t === 'apps') return { text: 'El tiempo de implementación se confirma después de revisar los procesos y las integraciones necesarias.', actions: [wa('Consultar por WhatsApp', WA.general)] };
      return { text: K().webFaq('demora'), actions: [go('Ver planes web', '#planes')] };
    };
    H.payConfirm = function () {
      return { text: 'Depende del medio de pago y de las integraciones contratadas. Un pedido no se considera pagado solo porque el cliente lo indique.' };
    };
    H.payMethods = function () {
      return { text: 'No tengo publicados los medios de pago. Se coordinan con el equipo al contratar; podés consultarlo por WhatsApp.', actions: [wa('Consultar por WhatsApp', WA.general)] };
    };
    H.integrate = function () {
      return { text: 'No hace falta que cambies de sistema: evaluamos las herramientas que ya usás y qué se puede integrar.', actions: [wa('Consultar por WhatsApp', WA.automation)] };
    };
    H.addAutomations = function () {
      return { text: 'Sí, se pueden agregar automatizaciones: se evalúan y se presupuestan según el alcance.', actions: [wa('Consultar por WhatsApp', WA.automation)], lead: true };
    };
    H.includes = function () {
      var a = K().automation();
      return { text: 'La mensualidad incluye:\n' + a.includes.map(function (t) { return '• ' + t; }).join('\n') };
    };
    H.faq = function (c, info) {
      return { text: K().webFaq(info.faq), actions: [go('Ver planes web', '#planes')] };
    };
    H.fallback = function () {
      fallbacks++;
      var text = fallbacks >= 2
        ? 'Sigo sin poder interpretar tu consulta. Para no hacerte perder tiempo, mejor hablá con una persona del equipo por WhatsApp.'
        : pick('fallback', ['No estoy seguro de haber entendido tu consulta. Puedo ayudarte con servicios, precios, cómo contratar o cómo contactarnos. Si preferís, te comunico con una persona del equipo por WhatsApp.', 'Esa consulta no la tengo clara. Probá contarme qué necesitás (por ejemplo: una página web, automatizar WhatsApp o un sistema de pedidos) o hablá con una persona del equipo.']);
      return { text: text, actions: [wa('Hablar con una persona', WA.human)], quick: QUICK.slice(0, 4) };
    };
    function trialMsg() { var d = K().automation().trialDays || 7; return 'Hola, BANDES. Quiero comenzar mis ' + d + ' días de prueba gratuita de la aplicación de automatización empresarial.'; }

    /* ---------- clasificación ---------- */
    function route(raw, c) {
      var t = norm(raw), s = topicOf(t), topic = mainTopic(s), info = { topic: topic };
      var words = t ? t.split(' ') : [];
      var plan = (t.match(PLANKW) || [])[1]; if (plan) info.plan = plan;
      var period = (t.match(PERIOD) || [])[1]; if (period) info.period = /mensual|por mes|mes a mes/.test(period) ? 'mensual' : 'anual';
      /* saludos / cortesía cuando son el mensaje completo */
      var rest = words.filter(function (w) { return !P.greet.test(w) && !/^(buen|buenas|buenos|dia|dias|tardes|noches|que|tal|bandes|por|favor|te|me|muy|a|todos|equipo|de|nuevo)$/.test(w); });
      if (has(P.greet, t) && rest.length <= 1) return ['greeting', info];
      if (has(P.bye, t) && words.length <= 6 && !has(P.price, t)) return ['farewell', info];
      if (has(P.thanks, t) && words.length <= 6 && !has(P.price, t) && !has(P.hire, t)) return ['thanks', info];
      if (has(P.how_are, t) && words.length <= 5) return ['how_are', info];
      if (has(P.identity, t)) return ['identity', info];
      if (has(P.human, t)) return ['human', info];
      if (has(P.trial, t)) return ['trial', info];
      if (has(P.time, t)) return ['time', info];
      if (has(P.payConfirm, t)) return ['payConfirm', info];
      if (has(P.price, t)) {
        if (plan) return ['plan_detail', info];
        var tp = topic || c.topic;
        if (info.period && !topic) tp = 'automation';
        if (tp === 'web' || tp === 'catalog') return ['pricing_web', info];
        if (tp === 'automation' || tp === 'whatsapp') return ['pricing_automation', info];
        if (tp === 'apps' || tp === 'custom') return ['pricing_apps', info];
        if (tp === 'agents') return ['pricing_agents', info];
        return ['pricing_general', info];
      }
      if (has(P.payMethods, t)) return ['payMethods', info];
      if (has(P.quote, t)) return ['quote', info];
      if (has(P.hire, t)) return ['hire', info];
      if (has(P.hours, t)) return ['hours', info];
      if (has(P.contact, t) && !topic) return ['contact', info];
      if (has(P.benefits, t)) return ['benefits', info];
      if (has(P.how, t) && (topic === 'agents' || topic === 'automation' || topic === 'whatsapp' || c.topic === 'agents')) return ['how_assistant', info];
      if (has(P.examples, t)) return ['examples', info];
      if (plan) return ['plan_detail', info];
      if (info.period) return ['pricing_automation', info];
      if (/\b(mensualidad)\b/.test(t) || (/\bincluye\b/.test(t) && (topic === 'automation' || c.topic === 'automation'))) return ['includes', info];
      if (/\b(cambiar|reemplazar|migrar)\b.*\bsistema|\bintegr\w*\b|\bherramientas que (ya )?uso\b/.test(t) && (topic !== 'web')) return ['integrate', info];
      if (/\b(agregar|sumar|incorporar|nuevas?)\b.*\bautomatiz\w*/.test(t)) return ['addAutomations', info];
      for (var i = 0; i < FAQKEY.length; i++) if (has(FAQKEY[i][1], t)) { info.faq = FAQKEY[i][0]; return ['faq', info]; }
      if (topic === 'catalog') return ['catalog', info];
      if (topic === 'whatsapp') return ['whatsapp', info];
      if (topic === 'agents') return ['agents', info];
      if (topic === 'automation') return ['automation', info];
      if (topic === 'apps') return ['apps', info];
      if (topic === 'web') return ['web', info];
      if (topic === 'custom') return ['custom', info];
      if (has(P.segment, t) && words.length <= 8) return ['segment', info];
      if (has(P.about, t)) return ['about', info];
      if (has(P.services, t)) return ['services', info];
      if (has(P.contact, t)) return ['contact', info];
      if (has(P.greet, t)) return ['greeting', info];
      if (has(P.thanks, t)) return ['thanks', info];
      if (has(P.bye, t)) return ['farewell', info];
      return ['fallback', info];
    }

    this.reply = function (input) {
      var c = input.context || {}, r = route(input.text, c), id = r[0], info = r[1];
      var out = H[id](c, info) || H.fallback();
      if (id !== 'fallback') fallbacks = 0;
      out.intent = id;
      var pt = id.indexOf('pricing_') === 0 ? id.replace('pricing_', '') : null; if (pt === 'general') pt = null;
      out.topic = info.topic || pt || c.topic || null;
      if (out.topic === 'catalog') out.topic = 'web';
      if (out.topic === 'whatsapp') out.topic = 'automation';
      turns++;
      return Promise.resolve(out);
    };
  }
  BA.LocalBrain = Brain;
})(window);
