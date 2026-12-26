// The dice tray on the home page: two rounded dice ray-marched in one fragment
// shader, with the app's fire rising behind them as the pot grows. No library.
// The tray only draws while something moves (a throw, or fire on screen).

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }`

const FRAG = `
precision highp float;
uniform vec2 uRes; uniform float uTime, uHeat, uZoom;
uniform mat3 uRa, uRb; uniform vec3 uPa, uPb;
uniform vec2 uShift;

const vec3 ORANGE = vec3(1., .19, .045);
const vec3 TEAL = vec3(.10, .64, .58);

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 4; i++){ s += a*noise(p); p = p*2.03 + 17.1; a *= .5; } return s; }

float box(vec3 p){ vec3 q = abs(p) - .74; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.) - .26; }
vec2 scene(vec3 p){
  float a = box((p - uPa) * uRa), b = box((p - uPb) * uRb);
  return a < b ? vec2(a, 1.) : vec2(b, 2.);
}
bool sphere(vec3 ro, vec3 rd, vec3 c, out float t0, out float t1){
  vec3 o = ro - c; float b = dot(o, rd), d = b*b - dot(o, o) + 2.6; if (d < 0.) return false;
  d = sqrt(d); t0 = -b - d; t1 = -b + d; return t1 > 0.;
}
float march(vec3 ro, vec3 rd, out float id){
  float a0, a1, b0, b1; bool A = sphere(ro, rd, uPa, a0, a1), B = sphere(ro, rd, uPb, b0, b1);
  if (!A && !B) return -1.;
  float t = min(A ? a0 : 1e3, B ? b0 : 1e3), e = max(A ? a1 : -1e3, B ? b1 : -1e3);
  t = max(t, .0);
  for (int i = 0; i < 64; i++){ vec2 h = scene(ro + rd*t); if (h.x < .002){ id = h.y; return t; } t += h.x; if (t > e) break; }
  return -1.;
}
float shade(vec3 ro, vec3 rd){
  float a0, a1; if (!sphere(ro, rd, uPa, a0, a1) && !sphere(ro, rd, uPb, a0, a1)) return 1.;
  float r = 1., t = .06;
  for (int i = 0; i < 28; i++){ float h = scene(ro + rd*t).x; r = min(r, 9.*h/t); if (h < .002 || t > 9.) break; t += clamp(h, .04, .5); }
  return clamp(r, 0., 1.);
}
float dot2(vec2 a, vec2 c){ return length(a - c); }
// Distance to the nearest pip on a face, faces numbered like a real die (opposites sum to 7).
float pips(vec3 q){
  vec3 a = abs(q); vec2 u; float n;
  if (a.x > a.y && a.x > a.z){ u = q.yz; n = q.x > 0. ? 1. : 6.; }
  else if (a.y > a.z){ u = q.zx; n = q.y > 0. ? 2. : 5.; }
  else { u = q.xy; n = q.z > 0. ? 3. : 4.; }
  float d = 9., s = .47;
  if (n == 1. || n == 3. || n == 5.) d = length(u);
  if (n > 1.) d = min(d, min(dot2(u, vec2(s, s)), dot2(u, vec2(-s, -s))));
  if (n > 3.) d = min(d, min(dot2(u, vec2(s, -s)), dot2(u, vec2(-s, s))));
  if (n == 6.) d = min(d, min(dot2(u, vec2(s, 0.)), dot2(u, vec2(-s, 0.))));
  return d;
}
void main(){
  vec2 uv = (gl_FragCoord.xy - .5*uRes) / uRes.y; vec2 st = gl_FragCoord.xy / uRes;
  // the tray itself, and the app's fire
  vec3 col = mix(vec3(.066, .062, .08), vec3(.125, .10, .115), smoothstep(1.1, .1, length((st - vec2(.5, .62))*vec2(1., 1.25))));
  if (uHeat > .003){
    float asp = uRes.x/uRes.y; vec2 f = vec2(st.x*asp*1.7, st.y*2.1);
    float w = fbm(f*1.3 + vec2(0., -uTime*.35)); float n = fbm(f*1.6 + vec2(w*1.4, -uTime*.75));
    float h = .12 + .62*uHeat; float fl = smoothstep(0., 1., (n*1.35 + .1) - st.y/h*.85);
    vec3 fire = mix(vec3(.42, .07, .015), vec3(1., .36, .07), smoothstep(.12, .6, fl)); fire = mix(fire, vec3(1., .74, .27), smoothstep(.55, 1., fl)*smoothstep(.15, .7, uHeat)); // yellow only once it is hot
    fire *= mix(1., .56, smoothstep(.10, .19, st.y)*smoothstep(1., .5, st.x)); // keep the white text readable
    col = mix(col, fire, smoothstep(0., .45, fl) * min(1., .55 + uHeat));
  }
  // camera looks down at the tray
  vec3 ro = vec3(0., 11.5, 9.2), ta = vec3(0., .55, 0.), ww = normalize(ta - ro), uu = normalize(cross(ww, vec3(0,1,0))), vv = cross(uu, ww);
  vec2 s = (uv - uShift) * uZoom; vec3 rd = normalize(s.x*uu + s.y*vv + 2.6*ww);
  vec3 L = normalize(vec3(-.55, 1.35, .35));
  float id, t = march(ro, rd, id);
  if (t > 0.){
    vec3 p = ro + rd*t; vec2 e = vec2(.004, 0.);
    vec3 N = normalize(vec3(scene(p+e.xyy).x - scene(p-e.xyy).x, scene(p+e.yxy).x - scene(p-e.yxy).x, scene(p+e.yyx).x - scene(p-e.yyx).x));
    vec3 q = id < 1.5 ? (p - uPa)*uRa : (p - uPb)*uRb; vec3 base = id < 1.5 ? ORANGE : TEAL;
    float px = 2.2*t*uZoom/(2.6*uRes.y), d = pips(q), m = smoothstep(.175 + px, .175 - px, d);
    base = mix(base, vec3(.045, .04, .055), m);
    float dif = max(dot(N, L), 0.) * mix(.25, 1., shade(p + N*.03, L)), sky = .5 + .5*N.y, fr = pow(1. - max(dot(N, -rd), 0.), 3.);
    vec3 H = normalize(L - rd); float sp = pow(max(dot(N, H), 0.), 70.)*(1. - .6*m), sheen = pow(max(dot(N, H), 0.), 9.)*.16;
    float ao = clamp(.45 + .5*p.y, 0., 1.);
    col = base*(dif*.86 + sky*.24*ao + .05) + sp*.7*(1. - .5*m) + sheen*dif*(1. - m)*.55 + fr*.07;
    col += base*vec3(1., .42, .12)*uHeat*max(-N.y*.4 + N.z*.5, 0.)*.55;
    col = pow(clamp(col, 0., 1.), vec3(.4545*1.25));
  } else {
    float tg = -ro.y/rd.y; vec3 g = ro + rd*tg; col *= mix(.22, 1., shade(g, L));
  }
  col += (hash(gl_FragCoord.xy) - .5)/255.;
  gl_FragColor = vec4(col, 1.);
}`

// ── rotation helpers: 3×3 matrices as arrays of rows ──
const mul = (a, b) => a.map((r) => [0, 1, 2].map((c) => r[0] * b[0][c] + r[1] * b[1][c] + r[2] * b[2][c]))
function turn([x, y, z], a) {
  const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l
  const c = Math.cos(a), s = Math.sin(a), k = 1 - c
  return [[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]]
}
const H = Math.PI / 2
// Brings a face to the top: +x=1 +y=2 +z=3, opposites sum to 7.
const FACE_UP = { 1: turn([0, 0, 1], H), 6: turn([0, 0, 1], -H), 2: turn([0, 1, 0], 0), 5: turn([1, 0, 0], Math.PI), 3: turn([1, 0, 0], -H), 4: turn([1, 0, 0], H) }
const flat = (m) => [m[0][0], m[1][0], m[2][0], m[0][1], m[1][1], m[2][1], m[0][2], m[1][2], m[2][2]] // column-major

/** Resting height for any tilt, so a tumbling corner never sinks into the tray. */
const restY = (m) => 0.74 * (Math.abs(m[1][0]) + Math.abs(m[1][1]) + Math.abs(m[1][2])) + 0.26

const THROW_MS = 1050

export function createDiceScene(canvas, { still = false } = {}) {
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' })
  if (!gl) return null
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s }
  const prog = gl.createProgram()
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(prog)
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { if (!gl.isContextLost()) console.warn('dice tray:', gl.getProgramInfoLog(prog)); return null }
  gl.useProgram(prog)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0); gl.bindAttribLocation(prog, 0, 'p')
  gl.vertexAttribPointer(gl.getAttribLocation(prog, 'p'), 2, gl.FLOAT, false, 0, 0)
  const U = Object.fromEntries(['uRes', 'uTime', 'uHeat', 'uZoom', 'uRa', 'uRb', 'uPa', 'uPb', 'uShift'].map((n) => [n, gl.getUniformLocation(prog, n)]))

  const spot = (x, z, yaw) => ({ x, z, yaw })
  let faces = [6, 6], spots = [spot(-1.45, 0.45, 0.42), spot(1.4, -0.4, -0.3)], spins = [[1, 0, 0.5], [0.8, 0, -0.7]]
  let start = 0, done = null, heat = 0, heatTo = 0, raf = 0, seen = true, last = 0, quality = 1, slow = 0, dead = false

  function pose(i, k) { // k: 0 in the air, 1 at rest
    const s = spots[i], ease = 1 - Math.pow(1 - k, 2.4), away = 1 - ease
    const m = mul(turn(spins[i], away * (i ? 11 : -12.5)), mul(turn([0, 1, 0], s.yaw + away * 2.2), FACE_UP[faces[i]]))
    const hop = k >= 1 ? 0 : k < 0.42 ? 6.2 * (1 - Math.pow(k / 0.42, 2)) : k < 0.74 ? 1.5 * Math.sin(Math.PI * (k - 0.42) / 0.32) : 0.32 * Math.sin(Math.PI * (k - 0.74) / 0.26)
    return { m, p: [s.x + away * (i ? 7.5 : 9), restY(m) + hop, s.z + away * 3.4] }
  }
  function size() {
    const r = canvas.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2) * quality
    const w = Math.max(2, Math.round(r.width * d)), h = Math.max(2, Math.round(r.height * d))
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h }
    return w / h
  }
  function frame(now) {
    raf = 0
    if (dead) return
    const dt = last ? now - last : 16; last = now
    // A phone that can't keep up gets fewer pixels, not a slideshow.
    if (dt > 34 && dt < 400) { if (++slow > 8 && quality > 0.45) { quality *= 0.78; slow = 0 } } else slow = Math.max(0, slow - 1)
    heat = still ? heatTo : heat + (heatTo - heat) * Math.min(1, dt / 420)
    if (Math.abs(heat - heatTo) < 0.004) heat = heatTo
    const k = start && !still ? Math.min(1, (now - start) / THROW_MS) : 1
    const asp = size(), a = pose(0, k), b = pose(1, Math.min(1, k * 1.08))
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.uniform2f(U.uRes, canvas.width, canvas.height); gl.uniform1f(U.uTime, still ? 3 : (now / 1000) % 600); gl.uniform1f(U.uHeat, heat)
    const short = canvas.clientHeight < 400 // smaller dice, higher up, so they clear the pot
    gl.uniform1f(U.uZoom, short ? 1.75 : Math.max(1.32, 1.36 / asp)); gl.uniform2f(U.uShift, 0, short ? 0.2 : 0.155)
    gl.uniformMatrix3fv(U.uRa, false, flat(a.m)); gl.uniformMatrix3fv(U.uRb, false, flat(b.m))
    gl.uniform3fv(U.uPa, a.p); gl.uniform3fv(U.uPb, b.p)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    if (k >= 1 && start) { start = 0; const d = done; done = null; d?.() }
    if (start || (!still && (heat > 0 || heatTo > 0))) kick()
    else last = 0
  }
  function kick() { if (!raf && seen && !dead) raf = requestAnimationFrame(frame) }

  const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting || !!start; last = 0; kick() })
  io.observe(canvas)
  const ro = new ResizeObserver(kick); ro.observe(canvas)
  const lost = (e) => { e.preventDefault(); dead = true; const d = done; done = null; d?.(); canvas.dispatchEvent(new Event('traylost')) }
  canvas.addEventListener('webglcontextlost', lost)
  kick()

  return {
    /** Throws the dice so they land showing `a` and `b`; resolves when they settle. */
    roll(a, b) {
      return new Promise((resolve) => {
        const j = (n) => (Math.random() - 0.5) * n
        faces = [a, b]
        spots = [spot(-1.5 + j(0.5), 0.4 + j(0.9), 0.4 + j(0.9)), spot(1.45 + j(0.5), -0.35 + j(0.9), -0.3 + j(0.9))]
        spins = [[1, j(0.3), 0.5 + j(0.6)], [0.8, j(0.3), -0.7 + j(0.6)]]
        // A hidden tab gets no frames: never leave a throw hanging.
        const guard = setTimeout(() => { start = 0; done = null; resolve() }, THROW_MS + 900)
        done = () => { clearTimeout(guard); resolve() }
        start = performance.now(); last = 0; seen = true
        if (still) { setTimeout(() => { const d = done; done = null; d?.() }, 120) ; start = 0 }
        kick()
      })
    },
    heat(v) { heatTo = Math.max(0, Math.min(1, v)); last = 0; kick() },
    destroy() {
      dead = true; cancelAnimationFrame(raf); io.disconnect(); ro.disconnect()
      canvas.removeEventListener('webglcontextlost', lost)
    },
  }
}
