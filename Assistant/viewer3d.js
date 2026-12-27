/* BANDES · Visor 3D del asistente
   Renderizador WebGL mínimo y sin dependencias para un único modelo .glb (malla con KHR_mesh_quantization + texturas PBR).
   - Carga progresiva: primero la geometría (se ve enseguida con material neutro) y luego las texturas, a medida que se decodifican.
   - Una sola instancia, un solo contexto WebGL; se pausa con la pestaña oculta y se libera con destroy().
   - Tolera la pérdida de contexto (móviles) y cualquier fallo: onError() deja el botón funcionando con su alternativa visual.
   API: BandesViewer.create(canvas, {url, reducedMotion, onReady, onError}) -> {setHover, setPointer, pulse, setGlow, snapshot, resize, pause, resume, destroy} */
(function (global) {
  'use strict';

  /* ---------- álgebra mínima (matrices 4x4 column-major) ---------- */
  var M = {
    id: function () { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; },
    mul: function (a, b) { var o = new Array(16), i, j, k, s; for (i = 0; i < 4; i++) for (j = 0; j < 4; j++) { s = 0; for (k = 0; k < 4; k++) s += a[k*4+j] * b[i*4+k]; o[i*4+j] = s; } return o; },
    tr: function (x, y, z) { var m = M.id(); m[12] = x; m[13] = y; m[14] = z; return m; },
    sc: function (x, y, z) { var m = M.id(); m[0] = x; m[5] = y; m[10] = z; return m; },
    rx: function (a) { var c = Math.cos(a), s = Math.sin(a), m = M.id(); m[5] = c; m[6] = s; m[9] = -s; m[10] = c; return m; },
    ry: function (a) { var c = Math.cos(a), s = Math.sin(a), m = M.id(); m[0] = c; m[2] = -s; m[8] = s; m[10] = c; return m; },
    rz: function (a) { var c = Math.cos(a), s = Math.sin(a), m = M.id(); m[0] = c; m[1] = s; m[4] = -s; m[5] = c; return m; },
    persp: function (fov, asp, n, f) { var t = 1 / Math.tan(fov / 2), m = new Array(16).fill(0); m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f); return m; },
    nrm: function (m) { /* inversa transpuesta del bloque 3x3 */
      var a = m[0], b = m[1], c = m[2], d = m[4], e = m[5], f = m[6], g = m[8], h = m[9], i = m[10];
      var A = e*i - f*h, B = f*g - d*i, C = d*h - e*g, det = a*A + b*B + c*C; if (!det) return [1,0,0,0,1,0,0,0,1]; var r = 1 / det;
      return [A*r, B*r, C*r, (c*h - b*i)*r, (a*i - c*g)*r, (b*g - a*h)*r, (b*f - c*e)*r, (c*d - a*f)*r, (a*e - b*d)*r];
    }
  };

  /* ---------- shaders (GLSL ES 1.00, válidos en WebGL1 y WebGL2) ---------- */
  var VS = 'attribute vec3 aPos;attribute vec3 aNor;attribute vec2 aUv;uniform mat4 uMVP;uniform mat4 uModel;uniform mat3 uNrm;' +
    'varying vec3 vN;varying vec3 vP;varying vec2 vUv;' +
    'void main(){vec4 w=uModel*vec4(aPos,1.0);vP=w.xyz;vN=normalize(uNrm*aNor);vUv=aUv;gl_Position=uMVP*vec4(aPos,1.0);}';
  var VS2 = 'attribute vec2 aP;uniform vec2 uC;uniform vec2 uR;varying vec2 vQ;void main(){vQ=aP;gl_Position=vec4(uC+aP*uR,0.0,1.0);}';
  var FS2 = '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
    'uniform float uA;varying vec2 vQ;void main(){float d=length(vQ);float a=pow(1.0-smoothstep(0.0,1.0,d),1.7)*uA;gl_FragColor=vec4(vec3(0.25,0.9,0.75)*a,a);}';
  var FS = '#extension GL_OES_standard_derivatives : enable\n' +
    '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif\n' +
    'uniform sampler2D tBase;uniform sampler2D tMR;uniform sampler2D tNrm;uniform vec3 uCam;uniform float uGlow;uniform float uNY;uniform float uLite;' +
    'varying vec3 vN;varying vec3 vP;varying vec2 vUv;' +
    'mat3 tbn(vec3 N,vec3 p,vec2 uv){vec3 dp1=dFdx(p),dp2=dFdy(p);vec2 d1=dFdx(uv),d2=dFdy(uv);vec3 a=cross(dp2,N),b=cross(N,dp1);' +
    'vec3 T=a*d1.x+b*d2.x;vec3 B=(a*d1.y+b*d2.y)*uNY;float m=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-12));return mat3(T*m,B*m,N);}' +
    'float ggx(float nh,float r){float a=r*r,a2=a*a,d=nh*nh*(a2-1.0)+1.0;return a2/(3.14159*d*d+1e-4);}' +
    'vec3 light(vec3 L,vec3 col,vec3 N,vec3 V,vec3 alb,float met,float r,vec3 f0){float nl=max(dot(N,L),0.0);vec3 H=normalize(L+V);float nh=max(dot(N,H),0.0),vh=max(dot(V,H),0.0);' +
    'vec3 F=f0+(1.0-f0)*pow(1.0-vh,5.0);vec3 spec=F*ggx(nh,r)*0.25;vec3 dif=(1.0-F)*(1.0-met)*alb/3.14159;return (dif+spec)*col*nl;}' +
    'void main(){vec3 N=normalize(vN);if(!gl_FrontFacing)N=-N;' +
    'vec3 alb=pow(texture2D(tBase,vUv).rgb,vec3(2.2));vec3 mr=texture2D(tMR,vUv).rgb;float rough=clamp(mr.g,0.12,1.0);float met=mr.b;' +
    'vec3 nm=texture2D(tNrm,vUv).xyz*2.0-1.0;nm.xy*=0.85;N=normalize(tbn(N,vP,vUv)*nm);' +
    'vec3 V=normalize(uCam-vP);vec3 f0=mix(vec3(0.04),alb,met);' +
    'vec3 c=light(normalize(vec3(-0.5,0.7,0.8)),vec3(2.35,2.3,2.25),N,V,alb,met,rough,f0);' +
    'if(uLite<0.5){c+=light(normalize(vec3(0.9,0.2,0.45)),vec3(0.34,0.85,0.72),N,V,alb,met,rough,f0);' +
    'c+=light(normalize(vec3(-0.4,0.45,-1.0)),vec3(0.5,0.9,1.2),N,V,alb,met,rough,f0);}' +
    'vec3 amb=mix(vec3(0.06,0.10,0.11),vec3(0.36,0.45,0.49),N.y*0.5+0.5);c+=amb*alb*(1.0-met*0.7)+amb*f0*0.6;' +
    'float rim=pow(1.0-max(dot(N,V),0.0),2.6);c+=rim*vec3(0.25,0.95,0.8)*(0.24+uGlow*0.9);' +
    'float cy=clamp((alb.b-alb.r)*4.0,0.0,1.0);c+=alb*cy*(0.7+uGlow*0.9);' +
    'c=clamp((c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14),0.0,1.0);c=pow(c,vec3(1.0/2.2));gl_FragColor=vec4(c,1.0);}';

  function parseGLB(buf) {
    var dv = new DataView(buf);
    if (dv.getUint32(0, true) !== 0x46546C67) throw new Error('GLB inválido');
    var off = 12, json = null, bin = null;
    while (off < buf.byteLength) {
      var len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
      if (type === 0x4E4F534A) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, len)));
      else if (type === 0x004E4942) bin = new Uint8Array(buf, off + 8, len);
      off += 8 + len;
    }
    if (!json || !bin) throw new Error('GLB incompleto');
    return { json: json, bin: bin };
  }
  var CT = { 5120: 'BYTE', 5121: 'UNSIGNED_BYTE', 5122: 'SHORT', 5123: 'UNSIGNED_SHORT', 5126: 'FLOAT' };
  var NC = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

  function create(canvas, opts) {
    opts = opts || {};
    if (opts.aniso === undefined) opts.aniso = 0; /* el filtrado anisotrópico no aporta en esta vista y es lo más caro de la textura */
    var gl = null, glv = 0, prog = null, loc = {}, bufs = [], tex = [], count = 0, data = null, nodeM = M.id();
    var running = false, destroyed = false, raf = 0, last = 0, baseIvl = 1000 / (opts.fps || 30), t0 = performance.now();
    var tier = 0, bad = 0, busy = false, lite = !!opts.lite, maxDpr = opts.maxDpr || 2, prog2 = null, loc2 = {}, quad = null, lastT = 0, spx = 0, spy = 0;
    var hover = 0, hoverT = 0, glow = 0, glowT = 0, pulse = 0, px = 0, py = 0, snap = false, ready = false, still = !!opts.reducedMotion, W = 0, H = 0, dpr = 1;
    var FIT = 1.0, CAM = 4.8;

    function fail(e) { if (destroyed) return; destroyed = true; cleanup(); try { opts.onError && opts.onError(e); } catch (_) {} }

    function conv(src, fs) {
      if (glv !== 2) return src;
      src = src.replace(/#extension[^\n]*\n/, '').replace(/\battribute\b/g, 'in').replace(/\bvarying\b/g, fs ? 'in' : 'out').replace(/texture2D/g, 'texture');
      if (fs) src = src.replace('gl_FragColor', 'outC').replace('\n#endif\n', '\n#endif\nout vec4 outC;');
      return '#version 300 es\n' + src;
    }
    function sh(type, src) { src = conv(src, type === gl.FRAGMENT_SHADER); var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
    function init() {
      var attrs = { alpha: true, antialias: opts.antialias !== false, premultipliedAlpha: true, depth: true, powerPreference: 'low-power', preserveDrawingBuffer: false };
      gl = canvas.getContext('webgl2', attrs); glv = 2;
      if (!gl) { gl = canvas.getContext('webgl', attrs) || canvas.getContext('experimental-webgl', attrs); glv = 1; }
      if (!gl) throw new Error('WebGL no disponible');
      if (glv === 1 && !gl.getExtension('OES_standard_derivatives')) throw new Error('Falta OES_standard_derivatives');
      /* Si el navegador dibuja por software (sin GPU real) arranca en modo liviano: 1x, menos luces y 20 fps (se lee del contexto real; no se crea ninguno de prueba) */
      try { var dbg = gl.getExtension('WEBGL_debug_renderer_info'); if (opts.auto !== false && dbg && /swiftshader|llvmpipe|software|softpipe|basic render/i.test(String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)))) { lite = true; maxDpr = 1; baseIvl = Math.max(baseIvl, 50); } } catch (_) {}
      var p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS));
      gl.bindAttribLocation(p, 0, 'aPos'); gl.bindAttribLocation(p, 1, 'aNor'); gl.bindAttribLocation(p, 2, 'aUv'); gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      prog = p; gl.useProgram(p);
      ['aPos', 'aNor', 'aUv'].forEach(function (n) { loc[n] = gl.getAttribLocation(p, n); });
      /* resplandor bajo el personaje: programa propio (atributo en la ubicación 3, sin pisar los del modelo) */
      var p2 = gl.createProgram(); gl.attachShader(p2, sh(gl.VERTEX_SHADER, VS2)); gl.attachShader(p2, sh(gl.FRAGMENT_SHADER, FS2)); gl.bindAttribLocation(p2, 3, 'aP'); gl.linkProgram(p2);
      if (!gl.getProgramParameter(p2, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p2));
      prog2 = p2; ['uC', 'uR', 'uA'].forEach(function (n) { loc2[n] = gl.getUniformLocation(p2, n); });
      quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); bufs.push(quad);
      ['uMVP', 'uModel', 'uNrm', 'uCam', 'uGlow', 'uNY', 'uLite', 'tBase', 'tMR', 'tNrm'].forEach(function (n) { loc[n] = gl.getUniformLocation(p, n); });
      gl.uniform1i(loc.tBase, 0); gl.uniform1i(loc.tMR, 1); gl.uniform1i(loc.tNrm, 2); gl.uniform1f(loc.uNY, opts.normalFlip === 1 ? 1.0 : -1.0);
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.clearColor(0, 0, 0, 0);
      /* texturas neutras hasta que lleguen las reales: base blanca, rugosidad media sin metal, normal plana */
      [[255, 255, 255], [255, 140, 0], [128, 128, 255]].forEach(function (c, i) { tex[i] = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([c[0], c[1], c[2], 255])); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); });
    }
    function acc(i) { return data.json.accessors[i]; }
    function view(a) { return data.json.bufferViews[a.bufferView]; }
    function upload() {
      var j = data.json, prim = j.meshes[0].primitives[0], node = j.nodes[0], i;
      var ib = gl.createBuffer(), ia = acc(prim.indices), iv = view(ia);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.bin.subarray(iv.byteOffset + (ia.byteOffset || 0), iv.byteOffset + (ia.byteOffset || 0) + ia.count * 2), gl.STATIC_DRAW); bufs.push(ib); count = ia.count;
      var vbo = {}; ['POSITION', 'NORMAL', 'TEXCOORD_0'].forEach(function (k) {
        var a = acc(prim.attributes[k]), v = view(a);
        if (!vbo[a.bufferView]) { var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data.bin.subarray(v.byteOffset, v.byteOffset + v.byteLength), gl.STATIC_DRAW); vbo[a.bufferView] = b; bufs.push(b); }
      });
      var map = { aPos: 'POSITION', aNor: 'NORMAL', aUv: 'TEXCOORD_0' };
      Object.keys(map).forEach(function (n) {
        var a = acc(prim.attributes[map[n]]), v = view(a); gl.bindBuffer(gl.ARRAY_BUFFER, vbo[a.bufferView]);
        gl.enableVertexAttribArray(loc[n]); gl.vertexAttribPointer(loc[n], NC[a.type], gl[CT[a.componentType]], !!a.normalized, v.byteStride || 0, a.byteOffset || 0);
      });
      var t = node.translation || [0, 0, 0], s = node.scale || [1, 1, 1]; nodeM = M.mul(M.tr(t[0], t[1], t[2]), M.sc(s[0], s[1], s[2]));
      FIT = 1.0;
    }
    function loadTextures() {
      var j = data.json, mat = j.materials[0], slots = [mat.pbrMetallicRoughness.baseColorTexture, mat.pbrMetallicRoughness.metallicRoughnessTexture, mat.normalTexture];
      slots.forEach(function (ti, slot) {
        if (!ti) return; var im = j.images[j.textures[ti.index].source], v = j.bufferViews[im.bufferView];
        var blob = new Blob([data.bin.subarray(v.byteOffset, v.byteOffset + v.byteLength)], { type: im.mimeType });
        var done = function (src) {
          if (destroyed || !gl || gl.isContextLost()) return;
          gl.bindTexture(gl.TEXTURE_2D, tex[slot]); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
          gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          var an = opts.aniso === 0 ? null : gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, opts.aniso || 4);
          if (src.close) src.close(); if (slot === 0) { ready = true; opts.onReady && opts.onReady(); }
          if (!running && !still) return; render(performance.now());
        };
        if (global.createImageBitmap) global.createImageBitmap(blob, { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).then(done).catch(fail);
        else { var img = new Image(), u = URL.createObjectURL(blob); img.onload = function () { URL.revokeObjectURL(u); done(img); }; img.onerror = fail; img.src = u; }
      });
    }
    function resize() {
      if (destroyed || !gl) return; /* tamaño de LAYOUT (clientWidth): no cambia con scale/animaciones CSS; getBoundingClientRect sí y dejaba el canvas con poca resolución */ var r = { width: canvas.clientWidth || canvas.getBoundingClientRect().width, height: canvas.clientHeight || canvas.getBoundingClientRect().height }; dpr = Math.min(global.devicePixelRatio || 1, maxDpr); if (!lite && dpr < 1.5) dpr = 1.5; /* en pantallas 1x se dibuja a 1,5x y el navegador reduce: bordes más suaves */
      var w = Math.max(2, Math.round(r.width * dpr)), h = Math.max(2, Math.round(r.height * dpr));
      if (w !== W || h !== H) { W = canvas.width = w; H = canvas.height = h; gl.viewport(0, 0, W, H); }
      if (still || !running) render(performance.now());
    }
    function render(now) {
      if (destroyed || !gl || gl.isContextLost() || !count) return;
      var t = still ? 0.8 : (now - t0) / 1000;
      var dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0.016; lastT = now;
      var k1 = 1 - Math.exp(-dt * 7), k2 = 1 - Math.exp(-dt * 6);
      hover += (hoverT - hover) * k1; glow += (glowT - glow) * k1; pulse *= Math.exp(-dt * 5); spx += (px - spx) * k2; spy += (py - spy) * k2;
      var yaw = still ? -0.2 : Math.sin(t * 0.6) * 0.2, bob = still ? 0 : Math.sin(t * 1.3) * 0.045, roll = still ? 0 : Math.sin(t * 0.9 + 1.0) * 0.022;
      yaw += spx * 0.3 * hover; var pitch = -spy * 0.15 * hover + (still ? 0.04 : Math.sin(t * 0.75) * 0.02);
      if (snap) { yaw = -0.12; bob = 0; roll = 0; pitch = 0.02; }
      var s = FIT * (1 + hover * 0.05 + pulse * 0.08);
      var model = M.mul(M.tr(-0.06, bob, 0), M.mul(M.rz(roll), M.mul(M.rx(pitch), M.mul(M.ry(yaw), M.mul(M.sc(s, s, s), nodeM)))));
      var d = CAM, half = Math.tan(14 * Math.PI / 180) * d; var asp = W / H;
      var mvp = M.mul(M.persp(28 * Math.PI / 180, asp, 0.5, 20), M.mul(M.tr(0, 0, -d), model));
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      /* resplandor de levitación: se achica y atenúa cuando el personaje sube (sincronizado con su vuelo) */
      var bn = still || snap ? 0 : bob / 0.045;
      if (!lite) { /* el resplandor se omite en modo liviano (software / dispositivos lentos) */
        gl.useProgram(prog2); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform2f(loc2.uC, 0, -0.875); gl.uniform2f(loc2.uR, 0.46 * (1 - bn * 0.07), 0.07 * (1 - bn * 0.1)); gl.uniform1f(loc2.uA, (0.34 + glow * 0.2 + hover * 0.15) * (1 - bn * 0.12));
        gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 2, gl.FLOAT, false, 0, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.disableVertexAttribArray(3);
        gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
      }
      gl.useProgram(prog);
      gl.uniformMatrix4fv(loc.uMVP, false, mvp); gl.uniformMatrix4fv(loc.uModel, false, model); gl.uniformMatrix3fv(loc.uNrm, false, M.nrm(model));
      gl.uniform3f(loc.uCam, 0, 0, d); gl.uniform1f(loc.uGlow, Math.min(1, glow + hover * 0.5 + pulse)); gl.uniform1f(loc.uLite, lite ? 1 : 0);
      for (var i = 0; i < 3; i++) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex[i]); }
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0);
    }
    /* Ritmo: 30 fps (tiempo absoluto, sin acumular). Si el dispositivo no lo sostiene baja por niveles:
       1) resolución 1x y menos luces · 2) 20 fps · 3) 12 fps · 4) pose estática (sigue reaccionando al cursor/toque). Durante el scroll rinde 10 fps. */
    function curIvl() { var v = tier >= 3 ? 83 : tier >= 2 ? 50 : baseIvl; return busy ? Math.max(v, 100) : v; }
    function degrade() {
      bad = 0; if (tier >= 4) return; tier++;
      if (tier === 1) { lite = true; maxDpr = 1; W = H = 0; resize(); }
      if (tier === 4) { still = true; pause(); render(performance.now()); }
    }
    function loop(now) {
      raf = 0; if (!running || destroyed) return; raf = requestAnimationFrame(loop);
      var iv = curIvl(); if (now - last < iv - 4) return;
      var dt = now - last;
      if (last && dt < 1000 && !busy && now - t0 > 4000) { if (dt > iv * 1.6) bad++; else if (bad > 0) bad--; if (bad > 25) degrade(); }
      last = now; render(now);
    }
    function onVis() { if (document.hidden) pause(); else if (!still) resume(); }
    function pause() { running = false; if (raf) { cancelAnimationFrame(raf); raf = 0; } }
    function resume() { if (destroyed || running || still || !count) return; running = true; if (!raf) raf = requestAnimationFrame(loop); }
    function cleanup() {
      pause(); document.removeEventListener('visibilitychange', onVis);
      canvas.removeEventListener('webglcontextlost', onLost); canvas.removeEventListener('webglcontextrestored', onRestored);
      try { if (gl && !gl.isContextLost()) { bufs.forEach(function (b) { gl.deleteBuffer(b); }); tex.forEach(function (t) { gl.deleteTexture(t); }); if (prog) gl.deleteProgram(prog); if (prog2) gl.deleteProgram(prog2); var x = gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } } catch (_) {}
      bufs = []; tex = []; prog = null; prog2 = null; quad = null;
    }
    function onLost(e) { e.preventDefault(); pause(); }
    function onRestored() { try { bufs = []; tex = []; count = 0; init(); upload(); loadTextures(); W = H = 0; resize(); resume(); } catch (e) { fail(e); } }

    function start() {
      try { init(); } catch (e) { return fail(e); }
      canvas.addEventListener('webglcontextlost', onLost); canvas.addEventListener('webglcontextrestored', onRestored);
      document.addEventListener('visibilitychange', onVis);
      fetch(opts.url).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.arrayBuffer(); }).then(function (buf) {
        if (destroyed) return; data = parseGLB(buf); upload(); resize(); loadTextures();
        if (!still) { running = true; raf = requestAnimationFrame(loop); } else render(performance.now());
      }).catch(fail);
    }
    start();
    return {
      setHover: function (h) { hoverT = h ? 1 : 0; if (still && ready) render(performance.now()); },
      setPointer: function (x, y) { px = x; py = y; },
      setGlow: function (g) { glowT = g; if (still && ready) render(performance.now()); },
      pulse: function () { pulse = 1; if (still && ready) render(performance.now()); },
      resize: resize, pause: pause, resume: resume, destroy: function () { destroyed = true; cleanup(); },
      isReady: function () { return ready; },
      setBusy: function (b) { busy = !!b; },
      tier: function () { return tier; },
      /* captura del modelo ya renderizado (mismo "tick": el búfer aún es válido) para usarla como icono en el chat */
      snapshot: function (size, crop) {
        try {
          snap = true; render(performance.now()); snap = false;
          var cw = crop ? crop.w : 1, cx = crop ? crop.x : 0, cy = crop ? crop.y : 0, c = document.createElement('canvas'); c.width = c.height = size; var x = c.getContext('2d');
          x.drawImage(canvas, cx * canvas.width, cy * canvas.height, cw * canvas.width, cw * canvas.height, 0, 0, size, size); return c.toDataURL('image/png');
        } catch (_) { snap = false; return null; }
      }
    };
  }
  global.BandesViewer = { create: create };
})(window);
