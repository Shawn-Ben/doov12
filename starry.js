// "Starry night", painted live: thousands of separate brush strokes that travel along the lines of Van Gogh's picture.
// The picture is only read once, for its colors and the direction of its brushwork; the sky, stars, moon, cypress and hills are then drawn stroke by stroke.
export const PAINTING = 'icons/starry-night.webp';
const PW = 764, PH = 401, M = 48, COLS = 16, DS = 2; // picture size; points per path, paths per texture row, pixels between points
const STARS = [[102, 38, 48], [208, 25, 26], [307, 28, 36], [372, 47, 24], [515, 55, 46], [205, 120, 38], [714, 96, 72], [610, 150, 36], [295, 222, 22], [312, 310, 54], [108, 330, 30], [18, 315, 22]]; // x, y, size
const TREE = [ // three flames of cypress: [y, left, right] from the tip down
  [[18, 167, 170], [45, 162, 175], [85, 159, 177], [120, 153, 177], [170, 154, 189], [215, 150, 199], [250, 143, 206], [300, 138, 212], [350, 132, 216], [410, 124, 222]],
  [[236, 141, 143], [262, 139, 152], [300, 136, 165], [350, 131, 180], [410, 124, 190]],
  [[338, 243, 246], [356, 234, 250], [380, 226, 252], [410, 218, 254]], [[342, 220, 223], [362, 215, 230], [410, 208, 236]]];
const HILL = [[0, 470], [400, 402], [450, 372], [520, 366], [562, 374], [590, 368], [640, 348], [690, 325], [740, 295], [764, 287], [900, 270]]; // the ridge line
const along = (K, y) => { let i = 1; while (i < K.length - 1 && K[i][0] < y) i++; const a = K[i - 1], b = K[i], f = Math.min(1, Math.max(0, (y - a[0]) / (b[0] - a[0]))); return a.slice(1).map((v, j) => v + (b[j + 1] - v) * f); };

function study(img) { // the picture's colors (cypress painted out, so the sky is whole behind it) and its brush direction
  const w = PW / 2, h = Math.ceil(PH / 2), n = w * h, c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, w, h);
  const D = g.getImageData(0, 0, w, h), d = D.data;
  for (let y = 0; y < h; y++) {
    const spans = TREE.filter(f => f[0][0] - 12 <= y * 2).map(f => along(f, y * 2)); if (!spans.length) continue;
    const a = Math.floor(Math.min(...spans.map(s => s[0])) / 2 - 5), b = Math.ceil(Math.max(...spans.map(s => s[1])) / 2 + 5);
    for (let x = a; x <= b; x++) for (let k = 0; k < 3; k++) { const q = (x - a) / (b - a), L = (y * w + a - 1 - (x - a) % 7) * 4 + k, R = (y * w + b + 1 + (b - x) % 7) * 4 + k; d[(y * w + x) * 4 + k] = d[L] * (1 - q) + d[R] * q; }
  }
  const l = new Float32Array(n), xx = new Float32Array(n), yy = new Float32Array(n), xy = new Float32Array(n);
  for (let i = 0; i < n; i++) l[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, a = l[i + 1] - l[i - 1], b = l[i + w] - l[i - w]; xx[i] = a * a; yy[i] = b * b; xy[i] = a * b; }
  const blur = (A, r) => { const B = new Float32Array(n); for (const [sx, N, st, O] of [[1, w, w, h], [w, h, 1, w]]) { for (let o = 0; o < O; o++) { let s = 0; const at = k => A[o * st + (k < 0 ? 0 : k >= N ? N - 1 : k) * sx]; for (let k = -r; k <= r; k++) s += at(k); for (let k = 0; k < N; k++) { B[o * st + k * sx] = s / (2 * r + 1); s += at(k + r + 1) - at(k - r); } } A.set(B); } return A; };
  for (const A of [xx, yy, xy]) { blur(A, 5); blur(A, 5); }
  const cs = new Float32Array(n), sn = new Float32Array(n); for (let i = 0; i < n; i++) { const a = .5 * Math.atan2(2 * xy[i], xx[i] - yy[i]) + Math.PI / 2; cs[i] = Math.cos(a); sn[i] = Math.sin(a); }
  return { D, w, h, dir(x, y) { const i = Math.min(h - 1, Math.max(0, Math.round(y / 2))) * w + Math.min(w - 1, Math.max(0, Math.round(x / 2))); return [cs[i], sn[i]]; } };
}

async function strokes(S) {
  let sd = 11, tick = performance.now(); const breathe = async () => { if (performance.now() - tick > 8) { await new Promise(r => setTimeout(r)); tick = performance.now(); } }; // in small steps, so the app never freezes
  const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647, paths = [], inst = [];
  const guide = (x, y) => { // which way the wind goes: along the wave, round both swirls
    let vx = .9, vy = .25 * Math.sin(x * .013 + y * .01);
    for (const [cx, cy, r, k] of [[432, 232, 95, 3.3], [576, 288, 52, 2.9]]) { const dx = x - cx, dy = y - cy, q = Math.hypot(dx, dy) / r, e = k * Math.exp(-q * q * 1.6) / r; vx -= dy * e; vy += dx * e; } return [vx, vy]; };
  const flow = (x, y, px, py) => {
    let [a, b] = S.dir(x, y); const g = px || py ? [px, py] : guide(x, y), s = a * g[0] + b * g[1] < 0 ? -1 : 1; a *= s; b *= s;
    for (const [cx, cy, r] of STARS) { const dx = x - cx, dy = y - cy, e = (dx * dx + dy * dy) / (r * r); if (e > 2.2) continue; const q = Math.sqrt(e) * r, k = Math.exp(-e * e * .8); if (q > .5) { a += (-dy / q - a) * k; b += (dx / q - b) * k; } }
    const m = Math.sqrt(a * a + b * b) || 1; return [a / m, b / m]; };
  const add = (pts, o) => { inst.push(paths.length, R() * 1, o.per, o.w, o.len, o.go, o.tint, o.star || 0, ...(o.rgb || [0, 0, 0]), o.mode || 0); paths.push(pts); };
  // Sky, stars, hills: start points on a jittered grid, shuffled so the overlaps look hand-made
  const ridge = Array.from({ length: 901 }, (_, x) => along(HILL, x)[0]), cell = 6.6, pts = []; for (let y = -8; y < PH + 10; y += cell) for (let x = -10; x < PW + 12; x += cell) pts.push([x + R() * cell, y + R() * cell]);
  for (const [cx, cy, r] of STARS) for (let k = 0; k < r * 2.4; k++) { const a = R() * 6.283, q = Math.sqrt(R()) * r * .8; pts.push([cx + Math.cos(a) * q, cy + Math.sin(a) * q]); }
  for (let i = pts.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [pts[i], pts[j]] = [pts[j], pts[i]]; }
  for (const [x, y] of pts) {
    if (!(inst.length % 384)) await breathe();
    let near = 9, sp = 0; STARS.forEach(([cx, cy, r], i) => { const q = Math.hypot(x - cx, y - cy) / r; if (q < near) { near = q; sp = i; } });
    const hill = y > ridge[Math.max(0, Math.min(900, Math.round(x)))], disc = sp === 6 && Math.hypot(x - 716, y - 97) < 31, lit = Math.hypot(x - 734, y - 84) < 23, moon = disc, core = near < .3, mid = STARS[sp], P = new Float32Array(M * 2), half = M >> 1; P[half * 2] = x; P[half * 2 + 1] = y;
    for (const s of [1, -1]) { let [a, b] = [x, y], v = flow(a, b); for (let k = 1; k <= half; k++) { if (half + s * k >= M) break; a += v[0] * DS * s; b += v[1] * DS * s;
      if (near < 1) { const q = near * mid[2] || 1, e = Math.sqrt((a - mid[0]) ** 2 + (b - mid[1]) ** 2) || 1, f = 1 + (q / e - 1) * .8; a = mid[0] + (a - mid[0]) * f; b = mid[1] + (b - mid[1]) * f; } // stars turn in true rings
      P[(half + s * k) * 2] = a; P[(half + s * k) * 2 + 1] = b; v = flow(a, b, v[0], v[1]); } }
    add(P, { per: 13 + R() * 9, w: core ? 2.6 + R() : near < 1 ? 3 + R() * 1.5 : 3.4 + R() * 2.4, len: core ? 3 + R() * 2 : near < 1 ? 5 + R() * 3 : 8 + R() * 7, go: hill ? .06 : moon ? .05 : 1, tint: R(), star: near < 1.15 ? 1 + sp : 0, mode: moon ? .7 : 0, rgb: lit ? [.99, .9, .36] : [.96, .5, .04] });
  }
  const G = ['#0b1710', '#12251a', '#1b3021', '#241d14', '#0c1420', '#2c2417', '#31472b', '#17261f'].map(c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255));
  // The cypress: broad dark strokes first, then licks of green and brown that climb it
  for (const F of TREE) { const top = F[0][0], low = 410, big = low - top; for (const pass of [0, 1]) for (let k = 0, N = big * (pass ? 1.5 : .9); k < N; k++) {
    if (!(k % 32)) await breathe();
    const f = R(), y0 = top + 4 + (pass ? Math.pow(R(), .8) : k / N) * (big + 40), w = R() * 6.28, P = new Float32Array(M * 2); for (let m = 0; m < M; m++) { const y = y0 - m * 1.7, [l, r] = along(F, Math.max(top, y)), up = Math.max(0, top - y); P[m * 2] = l + (r - l) * (.06 + .88 * f) + Math.sin(y * .05 + w) * 1.8 * Math.min(1, (r - l) / 30); P[m * 2 + 1] = y + up * .55; }
    const wide = along(F, Math.max(top, y0 - 20)), t = Math.min(1, (wide[1] - wide[0]) / 34); add(P, { per: 15 + R() * 10, w: (pass ? 2.2 + R() * 2 : 8 + R() * 6) * (.35 + .65 * t), len: pass ? 9 + R() * 12 : 20, go: pass ? .8 : 0, tint: R(), rgb: G[pass ? Math.floor(R() * 8) : Math.floor(R() * 2)], mode: pass ? 1 : 2 }); } }
  const n = paths.length, tw = M * COLS, th = Math.ceil(n / COLS), T = new Uint8Array(tw * th * 4);
  paths.forEach((P, i) => { for (let m = 0; m < M; m++) { const x = P[m * 2], y = P[m * 2 + 1], o = ((Math.floor(i / COLS)) * tw + (i % COLS) * M + m) * 4, X = Math.round((x + 128) * 60), Y = Math.round((y + 128) * 60); T[o] = X >> 8; T[o + 1] = X & 255; T[o + 2] = Y >> 8; T[o + 3] = Y & 255; } });
  return { inst: new Float32Array(inst), n, T, tw, th, D: S.D };
}

const HEAD = `precision highp float;uniform vec2 R;uniform float T;uniform sampler2D I;const vec2 P=vec2(${PW}.,${PH}.);`;
const VS = `${HEAD}uniform sampler2D Q;uniform vec2 QS;attribute vec2 c;attribute vec4 a,b,d;varying vec2 u;varying vec3 col;varying float al,sd,lt;varying vec2 as;
vec2 pt(float i){vec2 o=(vec2(mod(a.x,${COLS}.)*${M}.+clamp(i,0.,${M - 1}.),floor(a.x/${COLS}.))+.5)/QS;vec4 q=floor(texture2D(Q,o)*255.+.5);return vec2(q.x*256.+q.y,q.z*256.+q.w)/60.-128.;}
void main(){float life=fract(T/a.z+a.y),grow=smoothstep(0.,.16,life)*smoothstep(1.,.8,life),room=${M - 1}.-b.x,s0=room*(.5+(life-.5)*b.y),s=s0+c.x*b.x,i=floor(s),f=s-i;
if(d.w>1.5)grow=1.;vec2 A=pt(i-1.),B=pt(i),C=pt(i+1.),D=pt(i+2.),p=mix(B,C,f),t=mix(C-A,D-B,f);t/=max(length(t),.001);vec2 n=vec2(-t.y,t.x);float m=s0+b.x*.5;vec2 mid=mix(pt(floor(m)),pt(floor(m)+1.),fract(m));
col=d.w>.5?d.rgb*(.8+.5*b.z):texture2D(I,clamp((mid+vec2(b.z-.5,fract(b.z*7.)-.5)*5.)/P,.002,.998)).rgb;
if(d.w<.5){float l=dot(col,vec3(.3,.59,.11));col=mix(vec3(l),col,1.22)*(.8+.42*fract(b.z*13.));if(b.z>.93)col=mix(col,vec3(.86,.93,.95),.4*smoothstep(.2,.6,l));
if(b.w>.5){float w=.5+.5*sin(T*.8+b.w*2.1);col*=1.02+.15*w;}}
p+=n*c.y*a.w*.5*(.35+.65*grow)*(d.w>.5?1.:1.06);
if(d.w>.9){float h=clamp((401.-p.y)/385.,0.,1.);p.x+=pow(h,1.6)*(9.*sin(T*.55-h*2.2)+3.*sin(T*1.1-h*5.))+h*1.2*sin(T*1.7-p.y*.06+b.z*3.);}
lt=dot(n,vec2(-.5,-.86))*c.y;al=smoothstep(0.,.5,grow);u=c;sd=b.z*91.;as=vec2(b.x*2.,a.w);
float ra=R.x/R.y,pa=P.x/P.y;vec2 z=ra>pa?vec2(1.,pa/ra):vec2(ra/pa,1.),o=vec2(ra>pa?.5:clamp(.62,z.x*.5,1.-z.x*.5),ra>pa?.45*z.y+.05+.5*(1.-z.y):.5);vec2 q=(p/P-o)/z;gl_Position=vec4(q.x*2.,-q.y*2.,0.,1.);}`;
const FS = `precision highp float;varying vec2 u;varying vec3 col;varying float al,sd,lt;varying vec2 as;
float h(float x){return fract(sin(x*12.9898+sd)*43758.5453);}float ns(float x){float i=floor(x),f=fract(x);return mix(h(i),h(i+1.),f*f*(3.-2.*f));}
void main(){float hair=ns(u.y*4.5+sin(u.x*2.+sd)*.3),e=min(u.x,1.-u.x)*as.x/as.y*2.,tip=1.-clamp(e,0.,1.),q=length(vec2(tip,u.y)),edge=1.-smoothstep(.74,1.,q+(hair-.5)*.28*(.4+tip));
vec3 c=col*(.86+.28*hair)+lt*lt*lt*.1*(.3+col);gl_FragColor=vec4(c*.88,edge*al*.96);}`;
const BV = 'attribute vec2 c;void main(){gl_Position=vec4(c,0.,1.);}';
const BF = `${HEAD}void main(){vec2 u=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)/R;float ra=R.x/R.y,pa=P.x/P.y;vec2 z=ra>pa?vec2(1.,pa/ra):vec2(ra/pa,1.),o=vec2(ra>pa?.5:clamp(.62,z.x*.5,1.-z.x*.5),ra>pa?.45*z.y+.05+.5*(1.-z.y):.5);
vec2 p=(u-.5)*z+o;vec3 c=vec3(0.);for(int i=0;i<8;i++){float a=float(i)*.785;c+=texture2D(I,clamp(p+vec2(cos(a),sin(a)*1.9)*.011,.002,.998)).rgb;}gl_FragColor=vec4(c/8.*.8,1.);}`;

let ready = null; // worked out once, then shared by every place that shows it
const prepare = () => ready ??= new Promise((ok, no) => { const img = new Image(); img.onload = () => ok(img); img.onerror = no; img.src = PAINTING; }).then(img => strokes(study(img))).catch(() => (ready = null));

// Returns null without WebGL: the still picture underneath (CSS) then simply stays.
export function painting(cv, loop, fps = 30) {
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' }), X = gl?.getExtension('ANGLE_instanced_arrays');
  if (!X || gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 2) return null;
  const prog = (v, f) => { const p = gl.createProgram(); for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x); gl.attachShader(p, x); } ['c', 'a', 'b', 'd'].forEach((k, i) => gl.bindAttribLocation(p, i, k)); gl.linkProgram(p); return gl.getProgramParameter(p, gl.LINK_STATUS) ? p : null; };
  const back = prog(BV, BF), brush = prog(VS, FS); if (!back || !brush) return null;
  const buf = a => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); return b; };
  const full = buf(new Float32Array([-1, -1, 3, -1, -1, 3])), SEG = 5, strip = buf(new Float32Array(Array.from({ length: SEG + 1 }, (_, i) => [i / SEG, -1, i / SEG, 1]).flat()));
  let stop = null, dead = false, off = false, T = 30, A = null, ib = null; const t0 = performance.now(), U = (p, k) => gl.getUniformLocation(p, k);
  const uni = [back, brush].map(p => ['R', 'T', 'I', 'Q', 'QS'].map(k => U(p, k)));
  const paint = () => {
    if (!A) return; gl.disable(gl.BLEND);
    [back, brush].forEach((p, i) => { gl.useProgram(p); const [r, t, im, q, qs] = uni[i]; gl.uniform2f(r, cv.width, cv.height); gl.uniform1f(t, T); gl.uniform1i(im, 0); if (q) { gl.uniform1i(q, 1); gl.uniform2f(qs, A.tw, A.th); }
      gl.enableVertexAttribArray(0); gl.bindBuffer(gl.ARRAY_BUFFER, i ? strip : full); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      for (let k = 1; k < 4; k++) { if (!i) { gl.disableVertexAttribArray(k); continue; } gl.bindBuffer(gl.ARRAY_BUFFER, ib); gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, 48, (k - 1) * 16); X.vertexAttribDivisorANGLE(k, 1); }
      if (!i) gl.drawArrays(gl.TRIANGLES, 0, 3); else { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); X.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, SEG * 2 + 2, A.n); } });
  };
  const draw = now => { if (off) return; // on a hidden page: rest
    T = 30 + (now ? (now - t0) / 1000 : 0); paint(); };
  const size = () => { const w = cv.clientWidth, h = cv.clientHeight; off = !w || !h; if (off) return; const k = Math.min(1.5, devicePixelRatio || 1, 1600 / w); cv.width = Math.max(2, Math.round(w * k)); cv.height = Math.max(2, Math.round(h * k)); gl.viewport(0, 0, cv.width, cv.height); paint(); };
  const tex = (u, f) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, f); };
  const ro = new ResizeObserver(() => stop && size()); ro.observe(cv); cv.style.opacity = 0;
  prepare().then(P => {
    if (dead || !P) return; A = P; ib = buf(A.inst);
    tex(0, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, A.D); tex(1, gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, A.tw, A.th, 0, gl.RGBA, gl.UNSIGNED_BYTE, A.T);
    size(); stop = loop(draw, fps); cv.style.opacity = 1;
  });
  return () => { dead = true; stop?.(); ro.disconnect(); gl.getExtension('WEBGL_lose_context')?.loseContext(); };
}
