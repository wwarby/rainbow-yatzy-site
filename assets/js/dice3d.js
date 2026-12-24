/* Glossy 3D dice for the hero, drawn with WebGL.
   Each [data-die3d] element gets a canvas with one lacquered die: a rounded
   cube mesh, lit like the app's dice, with the pips drawn in the shader so no
   textures are needed. Without WebGL the 2D die inside the element stays. */
(function () {
  'use strict';
  var els = document.querySelectorAll('[data-die3d]');
  if (!els.length) return;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var COLOURS = { red: [0.878, 0.149, 0.169], green: [0.102, 0.651, 0.290], blue: [0.141, 0.388, 0.878] };

  var VS = [
    'attribute vec3 aPos; attribute vec3 aNormal;',
    'uniform mat4 uModel; uniform mat4 uProj;',
    'varying vec3 vObj; varying vec3 vNormal; varying vec3 vView;',
    'void main() {',
    '  vObj = aPos;',
    '  vec4 p = uModel * vec4(aPos, 1.0);',
    '  vNormal = (uModel * vec4(aNormal, 0.0)).xyz;',
    '  vView = -p.xyz;',
    '  gl_Position = uProj * p;',
    '}'
  ].join('\n');

  var FS = [
    'precision highp float;',
    'uniform vec3 uColour;',
    'varying vec3 vObj; varying vec3 vNormal; varying vec3 vView;',
    // Distance to the nearest pip on a face showing value v, in face coordinates (-1..1).
    'float pipDist(vec2 uv, float v) {',
    '  float a = 0.47; float d = 10.0;',
    '  if (v == 1.0 || v == 3.0 || v == 5.0) d = min(d, length(uv));',
    '  if (v >= 2.0) { d = min(d, length(uv - vec2(-a, a))); d = min(d, length(uv - vec2(a, -a))); }',
    '  if (v >= 4.0) { d = min(d, length(uv - vec2(a, a))); d = min(d, length(uv - vec2(-a, -a))); }',
    '  if (v == 6.0) { d = min(d, length(uv - vec2(-a, 0.0))); d = min(d, length(uv - vec2(a, 0.0))); }',
    '  return d;',
    '}',
    'void main() {',
    '  vec3 n = normalize(vNormal); vec3 v = normalize(vView);',
    '  vec3 o = vObj; vec3 ao = abs(o);',
    '  float value; vec2 uv;',
    // Opposite faces add up to seven, as on a real die.
    '  if (ao.z >= ao.x && ao.z >= ao.y) { value = o.z > 0.0 ? 1.0 : 6.0; uv = o.xy; }',
    '  else if (ao.x >= ao.y) { value = o.x > 0.0 ? 3.0 : 4.0; uv = o.zy; }',
    '  else { value = o.y > 0.0 ? 2.0 : 5.0; uv = o.xz; }',
    '  float r = value == 1.0 ? 0.22 : 0.165;',
    '  float d = pipDist(uv, value);',
    '  float edge = 0.018;',
    '  float pip = 1.0 - smoothstep(r - edge, r + edge, d);',
    '  float rim = smoothstep(r - 0.06, r, d) * pip;',
    // Lacquer: a coloured body with a strong white highlight and a soft rim.
    '  vec3 base = uColour;',
    '  vec3 ivory = mix(vec3(0.95, 0.91, 0.82), vec3(1.0), 0.35);',
    '  vec3 lightDir = normalize(vec3(-0.55, 0.75, 0.6));',
    '  vec3 fill = normalize(vec3(0.7, -0.2, 0.5));',
    '  float diff = max(dot(n, lightDir), 0.0);',
    '  float diffFill = max(dot(n, fill), 0.0);',
    '  vec3 body = base * (0.28 + 0.78 * diff + 0.18 * diffFill);',
    '  body += base * vec3(0.22, 0.14, 0.08) * max(n.y, 0.0);',
    '  vec3 pipCol = ivory * (0.55 + 0.5 * diff) - rim * 0.35;',
    '  vec3 col = mix(body, pipCol, pip);',
    '  vec3 h = normalize(lightDir + v);',
    '  float spec = pow(max(dot(n, h), 0.0), 90.0) * 1.1 + pow(max(dot(n, h), 0.0), 14.0) * 0.12;',
    '  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);',
    '  col += vec3(1.0, 0.97, 0.92) * spec * (1.0 - pip * 0.6);',
    '  col += mix(base, vec3(1.0, 0.85, 0.7), 0.5) * fres * 0.28;',
    '  gl_FragColor = vec4(pow(col, vec3(0.95)), 1.0);',
    '}'
  ].join('\n');

  /* A rounded cube: a subdivided cube with each point pulled onto a box of
     rounded edges and corners (radius r, half-size 1). */
  function roundedCube(seg, r) {
    var pos = [], nor = [], idx = [];
    var faces = [
      [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
      [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
      [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]]
    ];
    var inner = 1 - r;
    faces.forEach(function (f) {
      var start = pos.length / 3;
      for (var j = 0; j <= seg; j++) {
        for (var i = 0; i <= seg; i++) {
          // Spread grid points so more of them sit on the rounded edges.
          var s = i / seg * 2 - 1, t = j / seg * 2 - 1;
          s = Math.sin(s * Math.PI / 2); t = Math.sin(t * Math.PI / 2);
          var p = [0, 1, 2].map(function (k) { return f[0][k] + f[1][k] * s + f[2][k] * t; });
          var c = p.map(function (x) { return Math.max(-inner, Math.min(inner, x)); });
          var d = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
          var len = Math.hypot(d[0], d[1], d[2]) || 1;
          var nn = d.map(function (x) { return x / len; });
          pos.push(c[0] + nn[0] * r, c[1] + nn[1] * r, c[2] + nn[2] * r);
          nor.push(nn[0], nn[1], nn[2]);
        }
      }
      for (var b = 0; b < seg; b++) {
        for (var a = 0; a < seg; a++) {
          var q = start + b * (seg + 1) + a;
          idx.push(q, q + 1, q + seg + 1, q + 1, q + seg + 2, q + seg + 1);
        }
      }
    });
    return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint16Array(idx) };
  }

  function mul(a, b) {
    var o = new Float32Array(16);
    for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) {
      var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
      o[i * 4 + j] = s;
    }
    return o;
  }
  function rotX(t) { var c = Math.cos(t), s = Math.sin(t); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); }
  function rotY(t) { var c = Math.cos(t), s = Math.sin(t); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); }
  function rotZ(t) { var c = Math.cos(t), s = Math.sin(t); return new Float32Array([c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]); }
  function translate(z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, z, 1]); }
  function perspective(fov, near, far) {
    var f = 1 / Math.tan(fov / 2), nf = 1 / (near - far);
    return new Float32Array([f, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }

  var mesh = roundedCube(14, 0.3);
  var dice = [];

  function setup(el, i) {
    var canvas = document.createElement('canvas');
    canvas.className = 'die3d';
    // failIfMajorPerformanceCaveat: on a machine that can only draw WebGL in software the flat dice stay,
    // instead of three tumbling dice slowing the whole page down. (Tests set RY_FORCE_WEBGL to exercise the 3D path.)
    var gl = canvas.getContext('webgl', { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: 'low-power', failIfMajorPerformanceCaveat: !window.RY_FORCE_WEBGL });
    if (!gl) return null;
    // A computer that draws WebGL in software (no GPU) would spend the whole page's time on the tumbling dice: keep the flat dice there.
    var info = gl.getExtension('WEBGL_debug_renderer_info');
    if (!window.RY_FORCE_WEBGL && info && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)))) return null;
    function compile(type, src) {
      var s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    }
    var prog = gl.createProgram();
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VS));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    function buffer(data, attr) {
      var b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      var loc = gl.getAttribLocation(prog, attr); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    }
    buffer(mesh.pos, 'aPos');
    buffer(mesh.nor, 'aNormal');
    var ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.idx, gl.STATIC_DRAW);
    gl.enable(gl.DEPTH_TEST);
    gl.uniform3fv(gl.getUniformLocation(prog, 'uColour'), COLOURS[el.getAttribute('data-die3d')] || COLOURS.red);
    el.insertBefore(canvas, el.firstChild);
    el.classList.add('has-3d');
    return {
      el: el, canvas: canvas, gl: gl,
      uModel: gl.getUniformLocation(prog, 'uModel'), uProj: gl.getUniformLocation(prog, 'uProj'),
      // Each die tumbles at its own pace, from its own starting pose.
      speed: [0.21 + i * 0.05, 0.27 - i * 0.04, 0.09 + i * 0.03].map(function (x) { return x * (i % 2 ? -1 : 1); }),
      phase: [0.5 + i * 1.7, 0.7 + i * 2.3, 0.2 + i * 0.9],
      size: 0
    };
  }

  function resize(d) {
    var css = d.canvas.getBoundingClientRect().width;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var px = Math.round(css * dpr);
    if (px && px !== d.size) {
      d.size = px; d.canvas.width = px; d.canvas.height = px;
      d.gl.viewport(0, 0, px, px);
      d.gl.uniformMatrix4fv(d.uProj, false, perspective(0.62, 0.1, 50));
    }
  }

  function draw(d, t) {
    resize(d);
    var gl = d.gl;
    var a = d.phase.map(function (p, k) { return p + t * d.speed[k]; });
    var model = mul(translate(-6.3), mul(rotX(a[0]), mul(rotY(a[1]), rotZ(a[2]))));
    gl.uniformMatrix4fv(d.uModel, false, model);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.drawElements(gl.TRIANGLES, mesh.idx.length, gl.UNSIGNED_SHORT, 0);
  }

  /* Starting up compiles shaders and creates three WebGL contexts, which is the heaviest thing the page does.
     It waits until the browser is idle after the page has loaded, so it never delays the first paint or input. */
  function start() {
    // One die per task, so no single task holds the main thread for long.
    var i = 0;
    (function next() {
      try {
        if (i < els.length) { var d = setup(els[i], i); if (d) dice.push(d); i++; setTimeout(next, 0); return; }
      } catch (e) {
        return;
      }
      run();
    })();
  }

  function run() {
    if (!dice.length) return;

    var visible = true;
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; if (visible) frame(); })
        .observe(dice[0].el.parentElement);
    }
    var begin = performance.now(), queued = false, turn = 0;
    function frame() {
      if (queued) return;
      queued = true;
      requestAnimationFrame(function (now) {
        queued = false;
        // One die is redrawn per frame, in turn: the tumble is slow enough that each die at a third of the
        // frame rate looks the same, and no single frame ever does three dice's worth of work.
        var t = reduceMotion ? 0 : (now - begin) / 1000;
        if (reduceMotion) dice.forEach(function (d) { draw(d, t); });
        else draw(dice[turn++ % dice.length], t);
        if (visible && !reduceMotion) frame();
      });
    }
    frame();
    window.addEventListener('resize', function () { dice.forEach(function (d) { draw(d, reduceMotion ? 0 : (performance.now() - begin) / 1000); }); });
  }

  function whenIdle() {
    if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 1500 });
    else setTimeout(start, 200);
  }
  if (document.readyState === 'complete') whenIdle();
  else window.addEventListener('load', whenIdle);
})();
