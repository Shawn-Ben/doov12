// The big drawn places of the Theme Editor: Aurora, The slums, Dark Forest, Green Forest and Gothic skulls. No photos: the parts with texture
// (brick, asphalt, snow, mountains, bone) are worked out per pixel by small shaders, and everything that moves is drawn over them.
// One WebGL canvas, kept off the page, is shared by every scene and tile; its result is copied into the scene's own 2D canvas.
// wild(h) takes scenes.js's drawing helpers and returns make(W, H, C) -> draw(g, t) for each, like the scenes there.
const HEAD = `precision highp float;uniform vec2 R;uniform float O,T;uniform vec4 A;
float h1(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*ns(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
vec2 px(){return vec2(gl_FragCoord.x,R.y-(gl_FragCoord.y-O));}
`; // px(): this pixel from the top left, in pixels of the picture being made
let GL = null;
function ready() {
  if (GL && !GL.g.isContextLost()) return GL;
  const c = document.createElement('canvas'), g = c.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false }); if (!g) return null;
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  return (GL = { c, g, p: new Map(), par: g.getExtension('KHR_parallel_shader_compile') });
}
function prog(frag) {
  const G = ready(); if (!G) return null; if (G.p.has(frag)) return G.p.get(frag);
  const g = G.g, sh = (t, s) => { const x = g.createShader(t); g.shaderSource(x, s); g.compileShader(x); return x; }, p = g.createProgram();
  g.attachShader(p, sh(g.VERTEX_SHADER, 'attribute vec2 c;void main(){gl_Position=vec4(c,0.,1.);}')); g.attachShader(p, sh(g.FRAGMENT_SHADER, HEAD + frag)); g.bindAttribLocation(p, 0, 'c'); g.linkProgram(p);
  const r = { p, ok: null, u: n => g.getUniformLocation(p, n) }; G.p.set(frag, r); return r;
}
function good(q) { // asking whether a shader worked waits for it, so only ask once it's needed
  const g = GL.g; if (q.ok === null && !(q.ok = g.getProgramParameter(q.p, g.LINK_STATUS))) console.warn('[Doo] scene', g.getProgramInfoLog(q.p), g.getShaderInfoLog(g.getAttachedShaders(q.p)[1]));
  return q.ok;
}
// Shaders take a moment the first time. prep(id) gets a scene's ready in the background (where the browser can), so the app never stops for them
const NEED = () => ({ aurora: [MTN, AUR], slums: [SLUM], darkwood: [SNOW, FOG], greenwood: [PLANK], skulls: [WORN] });
export function prep(id) {
  const n = NEED()[id], G = n && ready(); if (!G) return null;
  const qs = n.map(prog), done = () => qs.every(q => q.ok !== null || G.g.isContextLost() || !G.par || G.g.getProgramParameter(q.p, G.par.COMPLETION_STATUS_KHR));
  return done() ? null : new Promise(ok => { const look = () => (done() ? ok() : setTimeout(look, 40)); setTimeout(look, 40); });
}
// Run a shader at w x h and draw it into the 2D context at x, y, dw, dh
function shade(to, frag, w, h, x, y, dw, dh, T = 0, A = [0, 0, 0, 0]) {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); const q = prog(frag); if (!q || !good(q)) return false; const { c, g } = GL;
  if (c.width < w || c.height < h) { c.width = Math.max(c.width, w); c.height = Math.max(c.height, h); }
  const o = c.height - h; g.viewport(0, o, w, h); g.useProgram(q.p); g.uniform2f(q.u('R'), w, h); g.uniform1f(q.u('O'), o); g.uniform1f(q.u('T'), T); g.uniform4f(q.u('A'), ...A);
  g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT); g.drawArrays(g.TRIANGLES, 0, 3); to.drawImage(c, .5, .5, w - 1, h - 1, x, y, dw, dh); return true;
}

// ---------- Shaders ----------
// Aurora: curtains hanging over a bright lower edge. Rays fan out from the horizon; each curtain is green at its foot and turns purple as it rises
const AUR = `
float ray(float f,float s){return .35+.65*pow(ns(vec2(f*13.+s,T*.16+s)),1.3)*(.55+.75*ns(vec2(f*52.+s*3.,T*.34)));}
vec2 cur(float f,float y,float b,float h,float s){float w=(ns(vec2(f*2.3+s,T*.07))-.5)*.13+(ns(vec2(f*7.+s,T*.13))-.5)*.035;float d=y-b-w;float r=ray(f,s);
 float e=smoothstep(-.035,.045,d);return vec2(e*exp(-max(d,0.)/(h*(.55+.9*r)))*r,e*smoothstep(.02,h*1.5,d)*exp(-max(d,0.)/(h*2.6))*r);}
void main(){vec2 u=px()/R;float y=1.-u.y,asp=R.x/R.y,X=(u.x-.55)*max(asp,1.25);float f=X/(1.+y*.5)+sin(T*.05)*.012;
 float l=max(-f,0.),q=max(f,0.);vec3 c=vec3(0.);vec3 G=vec3(.10,1.,.24),L=vec3(.46,1.,.20),P=vec3(.62,.13,.78),B=vec3(.05,.62,.55);
 vec2 a=cur(f,y,.075+.50*pow(l,1.15)+.16*q,.10,1.);c+=mix(G,L,.35)*a.x*1.15*smoothstep(.45,-.05,f)+B*a.y*.10;
 vec2 b=cur(f,y,.12+1.55*pow(l,1.45)+.2*q,.19,7.3);c+=G*b.x*1.25*smoothstep(.30,-.08,f)+P*b.y*.28;
 vec2 d=cur(f,y,.10+.36*pow(q,1.15)+.5*l,.12,13.7);c+=mix(L,G,.5)*d.x*1.05*smoothstep(-.30,.10,f)+B*d.y*.18;
 vec2 e=cur(f*1.05,y,.26+.22*abs(f-.20),.26,21.1);c+=P*(e.x*.95+e.y*.75)*smoothstep(-.28,.06,f)*smoothstep(1.05,.45,f);
 vec2 k=cur(f,y,.30+.5*abs(f-.02),.30,31.);c+=mix(P,B,.35)*k.x*.30;
 c+=vec3(.02,.16,.09)*exp(-y*4.2);c*=.82+.18*sin(T*.21+f*3.);c=1.-exp(-c*1.5);c*=smoothstep(0.,.035,y);gl_FragColor=vec4(c,1.);}`;
// The snowy mountains on the horizon, see-through above the ridge. A.x: how wide a picture of this height is, A.y: width of the app's picture
const MTN = `
float pk(float x,float c,float w,float h){return h*max(0.,1.-abs(x-c)/w);}
float ridge(float x){float n=(fb(vec2(x*5.,2.))-.5)*.16+(fb(vec2(x*19.,7.))-.5)*.05;
 return max(max(pk(x,-.09,.50,.62)+n,pk(x,.16,.62,.40)+n),max(pk(x,A.x*.49,.85,1.02)+n*1.2,max(pk(x,-A.x*.52,.80,.74)+n,.13+n*.4)));}
void main(){vec2 u=px()/R;float x=(u.x-.52)*A.x*1.02,y=1.-u.y;float r=ridge(x),far=.17+(fb(vec2(x*3.+9.,4.))-.5)*.22;
 float e=2.2/R.y;float a=smoothstep(r+e,r-e,y),fa=smoothstep(far+e,far-e,y);
 vec2 p=vec2(x*7.,y*5.+x*1.5);float g=fb(p*1.5)-fb(p*1.5+vec2(.16,.10));float st=fb(vec2(x*26.+y*9.,y*7.)),dp=max(0.,r-y);
 float sn=smoothstep(-.05,.10,g*1.2+.03-dp*.10+(st-.5)*.22);vec3 rock=vec3(.035,.05,.085),snow=vec3(.46,.54,.70)*(.62+.9*max(0.,g*3.+.25));
 vec3 c=mix(rock,snow,sn*(.45+.55*smoothstep(0.,.5,y+.15)));c+=vec3(.0,.10,.05)*sn*smoothstep(.0,.7,y);c*=.55+.5*smoothstep(0.,.35,y);
 vec3 fc=mix(vec3(.07,.09,.17),vec3(.16,.16,.27),y*3.);float al=max(a,fa*.9);gl_FragColor=vec4(mix(fc,c,a)*al,al);}`;
// The slums: the brick wall, the road and the sky, in the lamp's teal. A.x: the wall's right edge (px at 800 tall), A.y: where the lamps stand, A.z: the picture's width
const SLUM = `
void main(){float s=R.y/800.;vec2 p=px()/s;float W=A.z,ex=A.x-13.*p.y/620.;vec3 c;
 float gr=(h1(px()+.5)-.5);
 vec3 sky=mix(vec3(.008,.072,.085),vec3(.045,.215,.225),smoothstep(0.,560.,p.y));sky+=vec3(.02,.10,.10)*exp(-length((p-vec2(A.y,330.))*vec2(1.,1.2))/230.);c=sky+gr*.022;
 if(p.y>548.){float d=(p.y-548.)/252.;vec2 q=vec2((p.x-W*.55)/(d*1.6+.16),30./(d+.07));float as=fb(q*.55)*.6+ns(p*vec2(.9,1.5))*.28+h1(floor(p*1.1))*.22;
  float pool=exp(-length((p-vec2(A.y-30.,590.))*vec2(.0042,.011)))*1.5+exp(-length((p-vec2(W*.48,600.))*vec2(.0045,.016)))*.55;
  c=vec3(.035,.20,.185)*(as*1.15+.12)*(.44+pool);c*=mix(1.,.62,smoothstep(.55,1.,d));
  float cr=abs(p.x-(W*.40+(800.-p.y)*1.35)+(fb(p*.03)-.5)*60.);c*=1.-.35*smoothstep(3.,0.,cr)*smoothstep(.1,.5,d);
  float k1=W*.925+(p.y-560.)*.17,k2=W*.962+(p.y-560.)*.36;float side=smoothstep(k1-1.,k1+1.,p.x)*smoothstep(k2+1.,k2-1.,p.x);c=mix(c,vec3(.11,.30,.27)*(.5+as*.6)*(.4+pool),side*.85);c+=vec3(.12,.32,.28)*smoothstep(2.4,.4,abs(p.x-k1))*.5;
  vec2 m=p-vec2(A.x+25.,626.);float ln=abs(m.y+m.x*.118-m.x*m.x*.0000)/1.;c+=vec3(.42,.55,.40)*smoothstep(3.4,.6,ln)*step(0.,m.x)*smoothstep(230.,150.,m.x)*.75;}
 float bt=640.-p.x*.085;
 if(p.x<ex&&p.y<bt){float wx=p.x/A.x,k=1.-.40*wx;float u=-log(k)/.40*A.x/25.,v=(p.y-430.)/k/10.4;float row=floor(v);u+=mod(row,2.)*.5;vec2 b=vec2(floor(u),row),f=vec2(fract(u),fract(v));
  float mo=smoothstep(.0,.09,f.x)*smoothstep(1.,.91,f.x)*smoothstep(.0,.2,f.y)*smoothstep(1.,.8,f.y);float bs=.80+.28*h1(b)+.25*(ns(p*.35)-.5);bs*=step(.04,h1(b+9.))*.35+.65;
  float lit=.80+.25*smoothstep(0.,1.,wx)-.35*smoothstep(330.,560.,p.y)*(1.-.4*wx);lit*=.82+.36*fb(p*.008+4.);lit*=1.-.42*smoothstep(8.,-8.,p.y-250.-wx*30.+(p.x-A.x*.45)*.12)*smoothstep(.75,.2,wx)*.5;
  vec3 w=vec3(.105,.40,.365)*bs*mix(.60,1.,mo);if(p.y>bt-88.+wx*14.){w=vec3(.07,.27,.25)*(.65+.5*fb(p*.05));}
  c=w*lit;c*=smoothstep(0.,60.,bt-p.y)*.4+.6;c*=1.-.55*smoothstep(9.,0.,ex-p.x);c+=gr*.03;}
 else if(p.y>bt-4.&&p.x<ex+60.)c*=.55+.45*smoothstep(0.,46.,p.y-bt);
 gl_FragColor=vec4(max(c,0.),1.);}`;
// Dark Forest's floor: long soft drifts of snow, bright in the middle and lost in the fog. A.x: where the floor starts (0-1)
const SNOW = `
float hh(vec2 q){return fb(q*.8)*.8+fb(q*2.7+5.)*.16;}
void main(){vec2 u=px()/R;float asp=R.x/R.y;float d=(u.y-A.x)/(1.-A.x);
 vec3 top=mix(vec3(.004,.005,.006),vec3(.155,.175,.19),pow(clamp(u.y/A.x,0.,1.),2.6));top*=1.-.35*pow(abs(u.x-.48)*1.7,2.);
 float edge=(fb(vec2(u.x*asp*3.5,1.))-.5)*.05;float k=smoothstep(-.012,.035,d+edge);d=max(d+edge,.001);
 vec2 q=vec2((u.x-.5)*asp/(d*.9+.11),1./(d+.14));float a=hh(q),b=hh(q+vec2(.10,.06)),rl=(a-b)*5.5;float sp=h1(px());
 float v=.80+rl*.42+(sp-.5)*.055*d+(ns(px()*.35)-.5)*.05;v*=mix(.62,1.06,smoothstep(0.,.35,d))*(1.-.30*smoothstep(.55,1.,d));v*=1.-.42*pow(abs(u.x-.5)*1.75,2.2);
 vec3 s=vec3(.80,.84,.89)*clamp(v,0.,1.);s=mix(vec3(.23,.255,.28),s,smoothstep(0.,.22,d));gl_FragColor=vec4(mix(top,s,k)+(sp-.5)*.012,1.);}`;
// Fog, slowly rolling. A.x: how strong, A.yzw: its color
const FOG = `void main(){vec2 u=px()/R;float asp=R.x/R.y;vec2 p=vec2(u.x*asp*1.5-T*.022,u.y*3.2+T*.006);float n=fb(p+fb(p*1.7+T*.02)*.9);float b=smoothstep(0.,.45,u.y)*smoothstep(1.,.62,u.y);float a=smoothstep(.34,.85,n)*b*A.x;gl_FragColor=vec4(A.yzw*a,a);}`;
// Old planks. A.yzw: color
const PLANK = `void main(){vec2 u=px()/R;float n=9.,v=(u.x-.5)/(.72+.28*u.y)+.5;float i=floor(v*n),f=fract(v*n);float y=u.y*1.6+h1(vec2(i,2.))*9.;vec2 q=vec2((f-.5)*1.5+h1(vec2(i,5.))*7.,y);
  float k=h1(vec2(i,8.));vec2 kn=vec2((f-.5)*1.5-(h1(vec2(i,4.))-.5)*.5,(u.y-.3-.4*h1(vec2(i,6.)))*1.4);float rg=length(kn*vec2(1.,.55))*13.+fb(q*3.)*3.2;float g=.5+.5*sin(rg*3.4);g=mix(fb(vec2(q.x*16.,q.y*1.2)),g,step(.45,k)*.5);
  vec3 c=A.yzw*(.45+.62*g)*(.8+.35*k);c*=smoothstep(0.,.022,f)*smoothstep(1.,.978,f)*.75+.25;c*=.72+.5*smoothstep(0.,.8,u.y);gl_FragColor=vec4(c,1.);}`;
// Worn cloth over the wallpaper: weave, blotches and scratches, as a see-through dark
const WORN = `void main(){vec2 p=px(),u=p/R;float k=A.x;vec2 q=p/k;float b=fb(q*.010+3.),w=ns(vec2(q.x*.9,q.y*.12))*.5+ns(vec2(q.x*.12,q.y*.9))*.5,sc=smoothstep(.80,.92,ns(vec2(q.x*.9+q.y*.15,q.y*.02)));
  float a=.16+.42*smoothstep(.35,.75,b)+.26*(w-.5)+.12*(h1(p)-.5)-.10*sc;gl_FragColor=vec4(vec3(0.),clamp(a,0.,1.));}`;

export const wild = ({ rng, hash, rgba, ease, mod, canvas, glow, stamp, vgrad, dot, line, mix, starfield, twinkle, DPR }) => {
  const TAU = Math.PI * 2, { sin, cos, floor, min, max, abs, PI } = Math, K = () => min(1.75, DPR());
  // A still layer at the screen's own sharpness, drawn in page units
  // A glow that dies out gently: on a near-black night a plain one shows its edge
  const soft = (hex, a = 1, r = 128) => canvas(r * 2, r * 2, g => { const x = g.createRadialGradient(r, r, 0, r, r, r); for (let i = 0; i <= 14; i++) { const f = i / 14; x.addColorStop(f, rgba(hex, a * (1 - f) ** 2.6 * (1 - f * .2))); } g.fillStyle = x; g.fillRect(0, 0, r * 2, r * 2); });
  // INK>
  // A skull drawn like comic ink, three quarters on and looking left, on a 440-unit page. tone: how light its paper is; n: which skull (its cracks, grain and teeth differ)
  const curve = (p, shut) => { // a smooth line through points, as many small steps
    const out = [], n = p.length, at = i => (shut ? p[(i + n) % n] : p[max(0, min(n - 1, i))]);
    for (let i = 0; i < (shut ? n : n - 1); i++) { const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; for (let k = 0; k < 7; k++) { const t = k / 7, q = j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); out.push([q(0), q(1)]); } }
    if (!shut) out.push(p[n - 1]); return out;
  };
  function inkSkull(g, tone, n) {
    const R = rng(n * 77 + 5), v = x => { const c = Math.round(255 * min(1, x * tone)); return `rgb(${c},${c},${c})`; }, INK = '#050505';
    const path = p => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); }, blob = (p, c) => { path(curve(p, 1)); g.fillStyle = c; g.fill(); };
    // a brush stroke: thin at both ends, w across at its fattest, which is at f
    const brush = (p, w, f = .5, c = INK) => { const q = curve(p), m = q.length - 1, a = [], b = []; q.forEach(([x, y], i) => { const u = i / m, [x0, y0] = q[max(0, i - 1)], [x1, y1] = q[min(m, i + 1)], l = Math.hypot(x1 - x0, y1 - y0) || 1, h = w / 2 * sin(PI * (u < f ? u / f * .5 : .5 + (u - f) / (1 - f) * .5)) ** .8; a.push([x - (y1 - y0) / l * h, y + (x1 - x0) / l * h]); b.unshift([x + (y1 - y0) / l * h, y - (x1 - x0) / l * h]); }); path([...a, ...b]); g.fillStyle = c; g.fill(); };
    const dome = curve([[19, 178], [26, 140], [47, 97], [83, 55], [134, 23], [196, 7], [262, 8], [322, 27], [371, 62], [402, 108], [413, 160], [405, 207], [382, 238], [350, 254], [300, 262], [200, 250], [90, 220]], 1);
    const face = curve([[19, 176], [13, 192], [19, 212], [13, 232], [20, 252], [19, 276], [10, 300], [15, 322], [9, 348], [40, 372], [84, 384], [130, 386], [176, 380], [208, 366], [220, 342], [219, 320], [234, 304], [264, 298], [298, 302], [328, 310], [350, 300], [356, 276], [340, 260], [306, 248], [280, 200], [220, 120], [100, 110], [40, 140]], 1);
    // teeth: [x, gum, width, length, lean]; the far row peeks out under the near one
    const far = [[52, 388, 22, 30], [72, 394, 22, 34], [93, 397, 23, 31], [115, 396, 24, 30], [138, 392, 23, 25]], near = [[19, 352, 20, 33], [38, 363, 22, 36], [60, 372, 23, 35], [84, 378, 24, 47], [109, 381, 25, 34], [134, 381, 25, 31], [159, 378, 26, 30], [184, 371, 25, 28], [206, 361, 21, 24]];
    const tooth = ([x, y, w, l], i, c) => { const h = w / 2, d = (R() - .5) * 4, e = l + (R() - .5) * 5, fang = i === 3; return { c, q: curve(fang ? [[x - h, y - 10], [x - h * .95, y + e * .38], [x - h * .34 + d, y + e * .86], [x + d, y + e], [x + h * .4 + d, y + e * .8], [x + h, y + e * .32], [x + h * .9, y - 10], [x, y - 15]] : [[x - h * .86, y - 9], [x - h, y + e * .4], [x - h * .72 + d, y + e * .88], [x + d * .6, y + e], [x + h * .74 + d, y + e * .86], [x + h, y + e * .36], [x + h * .84, y - 9], [x, y - 13]], 1), x, y, h, e }; };
    const set = [...far.map((t, i) => tooth(t, i === 3 ? 4 : i, .58)), ...near.map((t, i) => tooth(t, i, 1))].filter((_, i) => n % 4 || i !== 7); // some have lost one
    g.lineJoin = 'round'; g.strokeStyle = INK; g.lineWidth = 17; for (const p of [dome, face, ...set.map(t => t.q)]) { path(p); g.stroke(); }
    for (const t of set.slice(0, far.length)) { path(t.q); g.fillStyle = v(t.c); g.fill(); g.lineWidth = 4.5; g.stroke(); }
    g.save(); path(dome); g.fillStyle = v(.95); g.fill(); g.clip();
    // the dome: shade gathers at the back and under the temple, with a light pool above it
    blob([[440, 60], [440, 270], [290, 270], [270, 236], [300, 216], [330, 190], [345, 152], [346, 116], [362, 88], [388, 66]], v(.74)); blob([[440, 116], [440, 280], [300, 270], [304, 240], [346, 222], [376, 190], [388, 152], [394, 118]], v(.50));
    blob([[232, 62], [272, 46], [312, 62], [330, 98], [322, 136], [296, 152], [268, 138], [262, 108], [240, 92]], v(.80)); blob([[262, 70], [290, 66], [308, 86], [306, 114], [288, 124], [276, 102]], v(1.03));
    blob([[30, 150], [52, 104], [90, 66], [132, 42], [112, 74], [86, 104], [70, 140], [58, 168], [28, 176]], v(.84));
    for (let i = 0; i < 9; i++) { const x = 318 + i * 10, y = 250 - i * 9; brush([[x, y], [x + 10 + i, y - 22], [x + 30 + i * 2, y - 44 - R() * 14]], 3.4, .25); }
    g.restore(); path(face); g.fillStyle = v(.97); g.save(); g.clip(); blob([[13, 170], [90, 120], [200, 126], [262, 168], [292, 214], [312, 246], [366, 256], [366, 322], [220, 330], [226, 396], [0, 396], [0, 180]], v(.97));
    // gray in the hollows of the face
    blob([[138, 300], [160, 284], [192, 286], [216, 300], [224, 330], [212, 366], [182, 360], [156, 344], [142, 322]], v(.60)); blob([[226, 286], [262, 280], [304, 286], [344, 286], [356, 318], [300, 316], [240, 312]], v(.72)); blob([[70, 336], [92, 326], [104, 344], [96, 366], [78, 366]], v(.78)); blob([[60, 178], [72, 172], [82, 200], [84, 236], [72, 250], [64, 216]], v(.80)); blob([[112, 250], [150, 260], [196, 252], [214, 262], [176, 276], [132, 274]], v(.84));
    g.restore();
    // the hollow behind the cheek, then the eyes and nose
    blob([[231, 150], [246, 160], [262, 186], [286, 212], [314, 236], [334, 252], [304, 252], [270, 242], [246, 226], [237, 198], [238, 174]], INK);
    blob([[99, 190], [104, 165], [128, 151], [166, 147], [202, 155], [219, 177], [215, 207], [194, 232], [160, 244], [127, 238], [106, 218]], INK); blob([[106, 190], [112, 172], [121, 168], [119, 192], [126, 216], [139, 235], [122, 229], [109, 212]], v(.88)); brush([[113, 178], [112, 200], [124, 226]], 3, .5);
    blob([[21, 192], [32, 179], [47, 178], [56, 190], [57, 212], [51, 233], [37, 244], [24, 236], [19, 214]], INK); blob([[46, 184], [54, 194], [54, 212], [47, 230], [46, 208]], v(.62));
    blob([[29, 266], [41, 254], [52, 258], [61, 280], [74, 304], [78, 322], [62, 327], [44, 333], [28, 320], [20, 300], [24, 282]], INK); blob([[43, 268], [50, 278], [56, 302], [58, 320], [48, 316], [45, 294]], v(.66));
    // ink: brow, nose, cheekbone and the arch to the ear
    brush([[60, 176], [78, 160], [104, 148], [146, 137], [192, 140], [228, 156]], 8, .35); brush([[66, 168], [61, 190], [68, 218], [64, 250]], 6, .3); brush([[90, 188], [86, 214], [96, 240], [122, 256], [152, 260]], 5, .4); brush([[224, 168], [231, 196], [226, 226], [204, 246]], 4.5, .5);
    brush([[60, 252], [76, 268], [84, 296], [98, 318]], 5, .3); brush([[104, 284], [126, 290], [148, 306], [156, 330], [172, 352]], 8, .55); brush([[150, 276], [186, 274], [222, 290], [262, 296], [300, 298], [326, 306]], 10, .62); brush([[218, 298], [212, 318], [220, 344], [210, 364]], 13, .4); brush([[224, 250], [256, 262], [300, 264], [336, 270]], 5, .4); brush([[338, 264], [348, 276], [344, 292], [332, 300]], 6, .5);
    blob([[113, 272], [120, 269], [124, 275], [118, 280]], INK); blob([[76, 250], [81, 251], [80, 257], [75, 255]], INK); brush([[18, 250], [26, 254], [32, 250]], 5); brush([[14, 326], [30, 338], [52, 336]], 5, .3);
    brush([[124, 144], [118, 124], [122, 100]], 5, .2); brush([[134, 143], [133, 130], [138, 118]], 4, .2); brush([[206, 146], [220, 132], [226, 112]], 5, .2); brush([[46, 172], [42, 152], [48, 134]], 4.5, .2); brush([[238, 152], [262, 140], [290, 152], [318, 176], [332, 206]], 5, .3);
    for (const t of set.slice(far.length)) { path(t.q); g.fillStyle = v(1.02); g.fill(); g.lineWidth = 5; g.stroke(); g.save(); path(t.q); g.clip(); blob([[t.x + t.h * .3, t.y - 14], [t.x + t.h * 1.4, t.y - 14], [t.x + t.h * 1.4, t.y + t.e], [t.x + t.h * .3, t.y + t.e], [t.x + t.h * .55, t.y + t.e * .4]], v(.74)); g.restore(); brush([[t.x - t.h * .1, t.y - 9], [t.x - t.h * .2, t.y - 22], [t.x, t.y - 34]], 4, .2); }
    // a crack of its own, then worn paper: specks, stains and scratches, only where there is bone
    let x = 150 + R() * 130, y = 12, a = 1.2 + R() * .9; const ck = [[x, y]]; for (let i = 0; i < 6; i++) { a += (R() - .5) * 1.5; a = max(.5, min(2.6, a)); x += cos(a) * 15; y += sin(a) * 15; ck.push([x, y]); } brush(ck, 4, .1); brush([ck[3], [ck[3][0] + 13, ck[3][1] + 5], [ck[3][0] + 24, ck[3][1] + 17]], 2.6, .1);
    g.globalCompositeOperation = 'source-atop'; const st = soft('#000000', .5, 32); for (let i = 0; i < 16; i++) { g.globalAlpha = .18 + R() * .3; stamp(g, st, R() * 420, R() * 400, 30 + R() * 70); }
    g.fillStyle = '#000'; for (let i = 0; i < 1500; i++) { g.globalAlpha = .08 + R() * .24; const r = .5 + R() ** 3 * 2.4; g.fillRect(R() * 440, R() * 440, r * 1.4, r); } for (let i = 0; i < 26; i++) { g.globalAlpha = .06 + R() * .14; g.strokeStyle = R() < .5 ? '#000' : '#fff'; g.lineWidth = .8; const sx = R() * 420, sy = R() * 400, l = 20 + R() * 80; line(g, [[sx, sy], [sx + l * .35, sy + l]]); g.stroke(); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
// <INK
  const layer = (W, H, f) => { const k = K(); return canvas(W * k, H * k, g => { g.scale(k, k); f(g, k); }); };
  const put = (g, c, W, H, y = 0) => g.drawImage(c, 0, y, W, H);

  return {
    // Aurora: tall green and purple curtains over snowy mountains, all of it mirrored in a still lake
    aurora(W, H) {
      const R = rng(19), hz = Math.round(H * .765), mh = hz * .255, mw = W / mh, lake = H - hz, k = K();
      const sky = layer(W, hz, g => {
        g.fillStyle = vgrad(g, hz, [0, '#080a22'], [.45, '#141238'], [.8, '#1c2550'], [1, '#2b3a5c']); g.fillRect(0, 0, W, hz);
        const gl = glow('#ff9a4a', .5); g.save(); g.translate(W * .16, hz); g.scale(1, .22); stamp(g, gl, 0, 0, W * .3); g.restore();
        g.save(); g.translate(W * .85, hz * .97); g.scale(1, .2); stamp(g, glow('#c46aa0', .4), 0, 0, W * .3); g.restore();
        g.fillStyle = 'rgba(10,12,32,.5)'; for (const [x, y, w] of [[.12, .945, .15], [.22, .925, .1], [.86, .9, .14], [.73, .935, .1]]) { g.beginPath(); g.ellipse(x * W, y * hz, w * W, 3.5, 0, 0, TAU); g.fill(); }
      });
      const mtn = layer(W, mh, (g, q) => { if (!shade(g, MTN, W * q, mh * q, 0, 0, W, mh, 0, [mw * .52, 0, 0, 0])) { g.fillStyle = '#1b2440'; line(g, [[0, mh], [0, mh * .5], [W * .3, mh * .8], [W * .5, mh * .35], [W * .75, mh * .8], [W, mh * .2], [W, mh]]); g.fill(); } });
      const town = Array.from({ length: Math.round(min(34, 10 + W / 40)) }, (_, i) => [W * (.70 + .30 * R()), R() * 5, .6 + R() * 1.1, i % 5 ? '#ffc46b' : '#fff0cf', R() * 9]), warm = glow('#ffb04d', .7);
      const shore = layer(W, lake, g => { // wet stones, a little snow on each
        const z = min(1, max(.6, H / 800)), stones = Array.from({ length: 46 }, () => { const v = R() ** .8; return [R() ** 1.4 * W * (.10 + .30 * v), lake * (.14 + v * .88), (6 + R() * 15) * z * (.5 + v)]; }).sort((a, b) => a[1] - b[1]);
        for (const [x, y, r] of stones) {
          const a0 = R() * 9, ed = Array.from({ length: 9 }, (_, i) => { const a = a0 + i / 9 * TAU, q = .78 + R() * .34; return [x + cos(a) * r * 1.45 * q, y + sin(a) * r * .74 * q]; }); line(g, ed); g.closePath(); g.save(); g.clip();
          g.fillStyle = mix('#04070d', '#0d1420', R()); g.fillRect(x - r * 2, y - r, r * 4, r * 2); g.fillStyle = rgba('#5f9f8a', .20); line(g, [[x - r * 1.7, y - r], [x + r * 1.5, y - r], [x + r * .6, y - r * .18], [x - r * .5, y - r * .30]]); g.fill();
          if (R() < .5) { g.fillStyle = rgba('#aebfd8', .55); line(g, [[x - r * 2, y - r], [x + r, y - r], [x + r * .5, y - r * (.42 + R() * .2)], [x - r * .2, y - r * .5], [x - r * .9, y - r * (.2 + R() * .2)]]); g.fill(); } g.restore();
        }
        // a bank of snow in the corner, soft and lumpy
        const snow = [[0, lake]]; for (let i = 0; i <= 24; i++) { const f = i / 24; snow.push([W * .17 * f, lake * (.50 + .52 * f ** 1.6 + .05 * sin(f * 21) * (1 - f) + .03 * sin(f * 47))]); } const q = g.createLinearGradient(0, lake * .45, 0, lake); q.addColorStop(0, '#8ea3c4'); q.addColorStop(.35, '#54698c'); q.addColorStop(1, '#22304a'); g.fillStyle = q; line(g, snow); g.fill();
        for (let i = 0; i < 60; i++) { const f = R(), y = lake * (.54 + .5 * f ** 1.6 + R() * .4); g.globalAlpha = .12; g.fillStyle = R() < .5 ? '#dfe9fb' : '#0e1830'; g.beginPath(); g.ellipse(W * .16 * f * R(), y, 5 + R() * 18, 1.5 + R() * 3, .15, 0, TAU); g.fill(); } g.globalAlpha = 1;
      });
      const aw = min(560, max(120, W * .62)), ah = aw * hz / W > 420 ? 420 : aw * hz / W, air = canvas(aw, ah, () => {}), ag = air.getContext('2d'), st = starfield(R, min(190, W * hz / 4200), W, hz * .86).map(s => [s[0], s[1], s[2] * .8, s[3]]);
      return (g, t) => {
        g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; put(g, sky, W, hz); twinkle(g, st, t, .25, .6); g.globalAlpha = 1;
        const on = shade(ag, AUR, air.width, air.height, 0, 0, air.width, air.height, t);
        if (!on) { ag.clearRect(0, 0, air.width, air.height); ag.fillStyle = vgrad(ag, air.height, [0, '#2a0f40'], [.5, '#0d6b45'], [.9, '#2bd46a'], [1, '#0a2a20']); ag.globalAlpha = .6; ag.fillRect(0, 0, air.width, air.height); ag.globalAlpha = 1; }
        g.globalCompositeOperation = 'lighter'; g.drawImage(air, 0, 0, W, hz); g.globalCompositeOperation = 'source-over';
        put(g, mtn, W, mh, hz - mh);
        // the lake: the same sky and mountains upside down, broken into ripples that widen toward you
        g.fillStyle = vgrad(g, H, [0, '#0b1a2c'], [hz / H, '#12283a'], [1, '#050b16']); g.fillRect(0, hz, W, lake);
        for (let y = 0; y < lake;) {
          const v = y / lake, hgt = 1 + v * 2.2, dx = sin(y * .33 + t * 1.2) * (1 + v * 6) + sin(y * .11 - t * .7) * (1 + v * 8), sy = (1 - min(.98, v * 1.02)) * hz;
          g.globalAlpha = .62; g.drawImage(mtn, 0, max(0, (1 - y / mh / .8)) * mtn.height, mtn.width, 1.5, dx, hz + y, W, hgt + .5 > 0 && y < mh * .8 ? hgt + .5 : 0.001);
          g.globalCompositeOperation = 'lighter'; g.globalAlpha = .52 + .09 * sin(y * .42 / (.3 + v) + t * 1.6); g.drawImage(air, 0, min(air.height - 2, sy / hz * air.height), air.width, 2, dx - 6, hz + y, W + 12, hgt + .6); g.globalCompositeOperation = 'source-over'; y += hgt;
        }
        for (const [x, y, r, c, o] of town) {
          const f = .75 + .25 * sin(t * 1.7 + o); g.globalAlpha = f; stamp(g, warm, x, hz - 3 - y, r * 7); g.fillStyle = c; dot(g, x, hz - 3 - y, r);
          g.globalAlpha = .13 * f; g.fillStyle = c; for (let q = 0; q < 7; q++) g.fillRect(x - r + sin(q * 2 + t * 2 + o) * (1 + q * .5), hz + 3 + q * lake * .07, r * 2.2, lake * .05);
        }
        g.globalAlpha = .9; g.fillStyle = '#060a14'; g.fillRect(0, hz - 1.5, W, 2.2); g.globalAlpha = 1; put(g, shore, W, lake, hz);
      };
    },

    // The slums: an empty teal street at night. Lamps that can't quite stay on, wires in the wind, a thin moon
    slums(W, H) {
      const s = H / 800, VW = W / s, R = rng(41), wall = min(330, max(96, VW * .275)), pole = wall + min(46, VW * .03), X = f => (pole + 40) + (VW - pole - 40) * ((f - .33) / .67);
      const big = X(.783), l1 = [X(.80), 200], l2 = [X(.84) + 6, 303], moon = [X(.508), 337], still = layer(W, H, (g, k) => {
        if (!shade(g, SLUM, W * k, H * k, 0, 0, W, H, 0, [wall, l1[0], VW, 0])) { g.fillStyle = vgrad(g, H, [0, '#02161a'], [.7, '#0c3a3c'], [1, '#062020']); g.fillRect(0, 0, W, H); }
        g.scale(s, s); const D = '#020d0f', box = (x, y, w, h, c = '#03171a') => { g.fillStyle = c; g.fillRect(x, y, w, h); };
        // far blocks, the factory across the road and its water tower, the lit offices on the right
        box(X(.50), 452, VW, 100, '#041d20'); box(X(.33) - 10, 424, X(.60) - X(.33), 128, '#05272a'); box(X(.335), 438, X(.55) - X(.335), 5, '#0c4443'); box(X(.40), 396, 3, 30, D); box(X(.428), 400, 22, 18, D); box(X(.428) + 2, 418, 3, 12, D); box(X(.428) + 17, 418, 3, 12, D);
        box(X(.88), 420, VW, 34, '#0d3736'); for (let i = 0; i < 26; i++) { const x = X(.90) + i * 11; if (x < VW + 20 && hash(i, 3) > .2) box(x, 426 + (i % 2) * 11, 7, 4, hash(i, 1) > .5 ? '#e8c48a' : '#b9e4d4'); } box(X(.835), 455, VW, 95, '#031619'); box(X(.86), 486, VW, 6, '#0a2f30');
        box(X(.33) - 10, 487, X(.62) - X(.33), 64, '#04191b'); for (let i = 0; i < 9; i++) { g.globalAlpha = .25 + .35 * hash(i, 5); box(X(.43) + i * (X(.60) - X(.43)) / 9, 494 + (i % 2) * 8, (X(.60) - X(.43)) / 9.6, 26 - (i % 2) * 6, '#0d4744'); } g.globalAlpha = 1;
        // the pale tank and the doorway light beside it
        g.fillStyle = vgrad(g, 800, [0, '#1f8f78'], [.6, '#2aa98c'], [1, '#1f8f78']); g.fillRect(X(.442), 417, 9, 72); for (const [x, y, w, h, c] of [[.378, 486, 14, 34, '#a8f5df'], [.398, 488, 16, 32, '#4fd6bd'], [.43, 484, 20, 3, '#d8fff2'], [.605, 494, 3, 30, '#b9efdd']]) { g.save(); g.globalAlpha = .5; stamp(g, glow(c, .6), X(x) + w / 2, y + h / 2, 48); g.restore(); box(X(x), y, w, h, c); }
        // the fence with its leaning barbed arms
        g.strokeStyle = rgba('#3b7f78', .55); g.lineWidth = 1; for (let x = X(.34), i = 0; x < VW + 30; x += 54, i++) { const r = x > X(.82), y0 = r ? 492 : 430; g.lineWidth = 2; line(g, [[x, 552], [x, y0]]); g.stroke(); if (!r) { line(g, [[x, y0], [x + 9, y0 - 13]]); g.stroke(); } }
        g.lineWidth = .8; line(g, [[X(.34), 424], [X(.81), 438]]); g.stroke(); line(g, [[X(.34), 418], [X(.81), 431]]); g.stroke(); line(g, [[X(.82), 492], [VW, 494]]); g.stroke(); g.globalAlpha = .16; for (let x = X(.82); x < VW + 60; x += 7) { line(g, [[x, 494], [x + 56, 550]]); g.stroke(); line(g, [[x + 56, 494], [x, 550]]); g.stroke(); } g.globalAlpha = 1;
        box(X(.92), 508, 24, 16, '#9fc9bd'); box(X(.92) + 3, 512, 18, 2, '#17433f'); box(X(.92) + 3, 517, 18, 2, '#17433f'); box(X(.875), 514, 8, 12, '#8fbcb0');
        // scrub and junk along the curb
        g.fillStyle = '#04181a'; for (let i = 0; i < 26; i++) dot(g, X(.71) + R() * (X(.83) - X(.71)), 545 - R() * 20, 6 + R() * 11); box(X(.755), 480, X(.83) - X(.755), 66, '#083231'); box(X(.80), 486, 30, 58, '#0f4a46'); box(X(.695), 500, 5, 52, '#1c7565');
        g.fillStyle = '#031113'; g.fillRect(pole, 546, X(.835) - pole, 8); g.fillStyle = rgba('#2f8076', .55); g.fillRect(pole, 554, X(.835) - pole, 2);
        // the lattice tower
        const tx = X(.965); g.strokeStyle = '#03191b'; g.lineWidth = 2.6; line(g, [[tx - 24, 432], [tx - 5, 210], [tx + 5, 210], [tx + 24, 432]]); g.stroke(); g.lineWidth = 1.3; for (let i = 0; i < 12; i++) { const y = 222 + i * 18, w = 5 + i * 1.6, w2 = w + 1.6; line(g, [[tx - w, y], [tx + w2, y + 18], [tx - w2, y + 18], [tx + w, y]]); g.stroke(); }
      });
      // the poles, in front of the wires that hang far away but behind the near one
      const post = (g, x, y0, y1, w0, w1, c) => { g.fillStyle = c; line(g, [[x - w0 / 2, y0], [x + w0 / 2, y0], [x + w1 / 2, y1], [x - w1 / 2, y1]]); g.fill(); };
      const poles = layer(W, H, g => {
        g.scale(s, s); const D = '#020c0e', near = g.createLinearGradient(pole - 19, 0, pole + 19, 0); near.addColorStop(0, '#174844'); near.addColorStop(.2, '#0d2c2b'); near.addColorStop(.6, '#061716'); near.addColorStop(1, '#020a0b');
        post(g, X(.66), 246, 552, 8, 11, D); post(g, X(.731), 216, 552, 5, 7, '#1c5752'); post(g, X(.757), 200, 546, 8, 11, D); post(g, big, 24, 548, 11, 17, '#031315'); g.fillStyle = rgba('#4fb5a6', .35); line(g, [[big + 4, 210], [big + 6, 210], [big + 8, 546], [big + 5, 546]]); g.fill();
        g.fillStyle = D; for (const [x, y, w] of [[big, 74, 92], [big, 128, 90], [X(.757), 205, 70], [X(.757), 214, 60]]) { g.fillRect(x - w / 2, y, w, 5); for (let i = -2; i < 3; i++) if (i) g.fillRect(x + i * w * .22 - 1.5, y - 7, 3, 8); } g.fillRect(X(.757) - 22, 246, 16, 20); g.fillRect(X(.757) + 6, 248, 14, 18);
        g.strokeStyle = '#2b6f68'; g.lineWidth = 3; g.beginPath(); g.moveTo(X(.805), 552); g.lineTo(X(.805), 340); g.quadraticCurveTo(X(.808), 306, l2[0], l2[1] - 2); g.stroke();
        g.strokeStyle = rgba('#0f4743', .9); g.lineWidth = 1.2; line(g, [[X(.757), 250], [X(.722), 450], [X(.722), 380], [X(.78), 380]]); g.stroke();
        // the near pole: splintered wood, two reflector bands, its shadow on the road
        g.fillStyle = 'rgba(0,8,9,.5)'; line(g, [[pole - 16, 668], [pole + 22, 668], [pole + 130, 630], [pole + 70, 622]]); g.fill(); g.fillStyle = near; line(g, [[pole - 15, -4], [pole + 16, -4], [pole + 20, 674], [pole - 22, 674]]); g.fill();
        const q = rng(7); for (let i = 0; i < 90; i++) { const x = pole - 15 + q() * 31, y = q() * 650; g.strokeStyle = rgba(q() < .5 ? '#000000' : '#2f6b64', .12 + q() * .25); g.lineWidth = .6 + q(); line(g, [[x, y], [x + (q() - .5) * 2, min(668, y + 20 + q() * 110)]]); g.stroke(); }
        g.fillStyle = '#8fd0a0'; g.globalAlpha = .75; g.fillRect(pole - 15, 339, 25, 5); g.fillRect(pole - 16, 400, 27, 5); g.globalAlpha = 1;
        g.strokeStyle = '#4f9a8f'; g.lineWidth = 1.4; line(g, [[pole - 15, 0], [pole - 17, 340], [pole - 21, 670]]); g.stroke();
        // old cables bundled on the wall
        g.strokeStyle = '#031012'; for (let i = 0; i < 7; i++) { g.lineWidth = 1.2 + (i % 3) * .7; g.beginPath(); g.moveTo(-4, 10 + i * 5); g.bezierCurveTo(30 + i * 7, 30, 10 + i * 3, 110 + i * 10, 6 + i * 4, 150 + i * 14); g.stroke(); } g.beginPath(); g.arc(34, 38, 26, 0, TAU); g.stroke(); g.lineWidth = 1; g.beginPath(); g.ellipse(18, 190, 10, 46, .1, 0, TAU); g.stroke();
        g.fillStyle = '#b9ddd2'; g.globalAlpha = .55; g.fillRect(0, 498, 18, 58); g.fillStyle = '#2b6660'; for (let i = 0; i < 8; i++) g.fillRect(2, 504 + i * 6, 13, 1.6); g.globalAlpha = 1;
      });
      const white = glow('#dffff5', .95), teal = soft('#3fcdb6', .62), mg = soft('#e8f6ee', .6), amber = soft('#ffd79a', .8), haze = soft('#2f8a82', .3);
      const wires = [[[pole + 40, 296], [VW, 250], 26], [[pole + 30, 318], [VW, 300], 22], [[pole + 10, 238], [big, 210], 20], [[pole + 10, 286], [big, 262], 18], [[pole, 352], [VW, 338], 14], [[big, 76], [VW + 60, 20], 24], [[big, 130], [VW + 60, 108], 24], [[big, 78], [VW + 60, 60], 30], [[l2[0] - 6, 306], [VW, 330], 16]].map((w, i) => [...w, i * 1.7]);
      const flick = (t, o) => { const q = t * .31 + o, n = floor(q), f = q - n; if (hash(n, o) > .42) return 1 - .05 * hash(floor(t * 20), o); return f > .22 ? 1 : .25 + .75 * (hash(floor(t * 17), o + 2) > .45 ? 1 : 0); }; // steady, then a stutter now and then
      const win = [[X(.405), 416, 9, 6], [X(.462), 419, 7, 5], [X(.355), 418, 8, 5], [X(.52), 452, 10, 6]];
      return (g, t) => {
        g.globalAlpha = 1; put(g, still, W, H); g.save(); g.scale(s, s);
        g.globalCompositeOperation = 'lighter'; stamp(g, mg, ...moon, 70); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#f6fff9'; g.beginPath(); g.arc(moon[0], moon[1], 10, -.35, PI * .86); g.quadraticCurveTo(moon[0] + 2, moon[1] + 6, moon[0] + 10 * cos(.35), moon[1] - 10 * sin(.35)); g.fill();
        g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 5; i++) { g.globalAlpha = .5; const x = mod(i * 340 + t * (5 + i), VW + 700) - 350; g.save(); g.translate(x, 250 + i * 60); g.scale(2.6, .42); stamp(g, haze, 0, 0, 130); g.restore(); } g.globalCompositeOperation = 'source-over';
        win.forEach(([x, y, w, h], i) => { const on = hash(floor(t / (17 + i * 5) + i), i) > .4; g.globalAlpha = on ? .9 : .12; g.fillStyle = '#d7f5d0'; g.fillRect(x, y, w, h); });
        g.globalAlpha = .75; g.strokeStyle = '#021012'; g.lineWidth = 1.5; for (const [a, b, sag, o] of wires) { const sw = sin(t * .7 + o) * 3 + sin(t * 1.9 + o) * 1.2; g.beginPath(); g.moveTo(...a); g.quadraticCurveTo((a[0] + b[0]) / 2 + sw, (a[1] + b[1]) / 2 + sag * 2 + sw * .6, ...b); g.stroke(); }
        g.globalAlpha = 1; g.restore(); put(g, poles, W, H); g.save(); g.scale(s, s);
        const sw = sin(t * .62) * 7 + sin(t * 1.7) * 2, x0 = X(.43) - 4; g.strokeStyle = '#010809'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0, -6); g.bezierCurveTo(x0 + (X(.72) - x0) * .33 + sw, 125 + sw, x0 + (X(.72) - x0) * .66 + sw, 300 + sw, X(.72), 320); g.lineTo(X(.757), 318); g.stroke();
        // the lamps, the light they throw on the road, and moths
        g.globalCompositeOperation = 'lighter'; [[l1, 1, 1], [l2, .72, 5]].forEach(([[x, y], a, o]) => {
          const f = flick(t, o) * a; g.globalAlpha = f; stamp(g, teal, x, y, 250); stamp(g, white, x, y, 40); g.globalAlpha = f * .85; g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(x, y, o > 1 ? 7 : 9, o > 1 ? 4 : 8, 0, 0, TAU); g.fill();
          g.globalAlpha = f * .5; g.save(); g.translate(x, y); for (let i = 0; i < 4; i++) { g.rotate(PI / 4); g.drawImage(white, -46, -1.5, 92, 3); } g.restore();
          g.globalAlpha = f * .34; g.save(); g.translate(x - 30, 600); g.scale(1, .2); stamp(g, teal, 0, 0, 330); g.restore();
          g.globalAlpha = f * .8; g.fillStyle = '#dffff5'; for (let i = 0; i < 4; i++) dot(g, x + sin(t * (2.1 + i * .6) + i * 2) * (14 + i * 6), y + cos(t * (2.7 + i * .5) + i) * (9 + i * 4), .9);
        });
        // once in a while a car passes behind the fence
        const cq = mod(t, 23) / 6; if (cq < 1) { const x = X(.34) + (VW + 200 - X(.34)) * cq; g.globalAlpha = .8; stamp(g, amber, x, 536, 26); stamp(g, amber, x + 18, 536, 22); g.globalAlpha = .3; g.drawImage(amber, x, 526, 190, 22); }
        g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.restore();
      };
    },

    // Dark Forest: black trunks standing in snow, fog rolling between them, snow coming down
    darkwood(W, H) {
      const R = rng(53), s = H / 666, VW = W / s, hy = .575, wide = max(.42, min(1.15, VW / 1000)), X = f => f * VW;
      const bg = layer(W, H, (g, k) => { if (!shade(g, SNOW, W * k, H * k, 0, 0, W, H, 0, [hy, 0, 0, 0])) { g.fillStyle = vgrad(g, H, [0, '#000'], [hy, '#2c3236'], [hy + .05, '#8f979e'], [1, '#7d858c']); g.fillRect(0, 0, W, H); } });
      const trunk = (g, x, y, w, lean, tone, tex) => { // x, y: the foot; tone: how far it fades into the fog
        const c0 = mix('#060708', '#2b3034', tone), c1 = mix('#111315', '#30363a', tone), tx = x + lean, tw = w * .74, q = g.createLinearGradient(x - w / 2, 0, x + w / 2, 0); q.addColorStop(0, c1); q.addColorStop(.35, c0); q.addColorStop(1, c0);
        g.fillStyle = q; g.beginPath(); g.moveTo(tx - tw / 2, -6); g.lineTo(tx + tw / 2, -6); g.lineTo(x + w * .42, y - w * .5); g.quadraticCurveTo(x + w * .5, y - w * .1, x + w * .66, y + w * .02); g.quadraticCurveTo(x, y + w * .22, x - w * .64, y + w * .03); g.quadraticCurveTo(x - w * .48, y - w * .12, x - w * .42, y - w * .5); g.fill();
        if (!tex) return; g.save(); g.clip(); for (let i = 0; i < w * 5; i++) { const v = R(), yy = v * y, xx = x + lean * (1 - v) + (R() - .5) * w * (.74 + .18 * v); g.strokeStyle = rgba(R() < .6 ? '#000000' : '#3a4044', .1 + R() * .28); g.lineWidth = .6 + R() * 1.6; line(g, [[xx, yy], [xx + (R() - .5) * 3, yy + 8 + R() * 46]]); g.stroke(); } g.restore();
        g.strokeStyle = c0; for (let i = 0; i < 5; i++) { const yy = y * (.45 + R() * .4), d = R() < .5 ? -1 : 1, bx = x + lean * (1 - yy / y); g.lineWidth = 1.4; line(g, [[bx + d * w * .3, yy], [bx + d * (w * .5 + 6 + R() * 16), yy - 2 + R() * 8]]); g.stroke(); }
      };
      const row = (n, y0, y1, w0, w1, tone) => layer(W, H, g => { g.save(); g.scale(s, s); for (let i = 0; i < n; i++) { const d = R(); trunk(g, X((i + .15 + R() * .7) / n), y0 + (y1 - y0) * d, w0 + (w1 - w0) * d, (R() - .5) * 8, tone * (1 - d * .35), false); } g.restore(); g.globalCompositeOperation = 'source-atop'; g.fillStyle = vgrad(g, H, [0, 'rgba(2,3,3,1)'], [.22, 'rgba(2,3,3,.92)'], [.5, 'rgba(2,3,3,.25)'], [.6, 'rgba(2,3,3,0)']); g.fillRect(0, 0, W, H); });
      const far = row(Math.round(46 * wide), 386, 412, 4, 10, .92), mid = row(Math.round(17 * wide), 418, 452, 13, 21, .5);
      const list = VW > 640 ? [[.065, 506, 40, 22], [.122, 486, 37, 26], [.23, 462, 24, 12], [.255, 503, 34, 18], [.33, 452, 19, 8], [.585, 509, 32, 2], [.628, 471, 18, 4], [.705, 492, 29, 4], [.826, 478, 25, 4], [.931, 527, 37, -8], [.475, 558, 52, 14], [.412, 628, 73, 20]]
        : [[.06, 500, 32, 14], [.2, 470, 20, 10], [.66, 486, 24, 2], [.8, 468, 18, 2], [.94, 520, 34, -6], [.5, 520, 34, 8], [.3, 600, 58, 14]];
      const near = layer(W, H, g => { g.scale(s, s); for (const [x, y, w, l] of list) trunk(g, X(x), y, w, l, y < 480 ? .22 : 0, true); g.strokeStyle = '#15181a'; g.lineWidth = 1; const gx = X(list.at(-1)[0]) - 34, gy = list.at(-1)[1]; for (let i = 0; i < 26; i++) { line(g, [[gx + R() * 30, gy + 3], [gx - 12 + R() * 48, gy - 5 - R() * 14]]); g.stroke(); } });
      const flakes = Array.from({ length: Math.round(min(170, W * H / 5200)) }, () => { const z = R(); return [R(), R(), .7 + z * z * 2.3, .025 + z * .05, R() * 9, .25 + z * .55]; }), fw = min(320, W * .4), fh = fw * .5;
      const fog = (g, t, y, h, a, c) => shade(g, FOG, fw, fh, 0, y, W, h, t, [a, ...c]);
      return (g, t) => {
        g.globalAlpha = 1; put(g, bg, W, H); put(g, far, W, H); fog(g, t * 1.1, H * .22, H * .5, .62, [.25, .28, .30]); put(g, mid, W, H); fog(g, t * 1.6 + 60, H * .34, H * .42, .5, [.34, .37, .40]);
        put(g, near, W, H); fog(g, t * 2.4 + 140, H * .5, H * .4, .22, [.62, .66, .70]);
        g.fillStyle = '#e9eef3'; for (const [x, y, r, v, o, a] of flakes) { const yy = mod(y + t * v, 1.04) - .02, xx = mod(x + t * v * .22 + sin(t * .6 + o) * .012, 1.02) - .01; g.globalAlpha = a; dot(g, xx * W, yy * H, r * max(.8, s)); }
        g.globalAlpha = 1;
      };
    },

    // Green Forest: a garden seen from inside a dark wooden room. The trees breathe, leaves come down, light moves over the moss
    greenwood(W, H) {
      const R = rng(67), nar = W < H, x0 = W * (nar ? .055 : .09), x1 = W * (nar ? .945 : .92), y0 = H * (nar ? .085 : .148), y1 = H * .845, yb = H * .92, ow = x1 - x0, oh = y1 - y0, u = oh / 560, OX = f => x0 + ow * f, OY = f => y0 + oh * f;
      const leaf = (g, x, y, r, a) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); for (let i = 0; i < 5; i++) { const q = (i - 2) * .62 - PI / 2, l = r * (i === 2 ? 1 : i % 2 ? .9 : .62); g.lineTo(cos(q - .31) * r * .26, sin(q - .31) * r * .26); g.lineTo(cos(q) * l, sin(q) * l); } g.lineTo(cos(.93 - .0) * r * .26, sin(.93) * r * .26); g.lineTo(0, r * .45); g.closePath(); g.fill(); g.restore(); };
      // a bough: a flat fan of small maple leaves, light on top and deep green beneath
      const bw = 250, bh = 118, pal = [['#16291f', '#3f6140', '#7d9a5c'], ['#10251f', '#2f5a42', '#5f8f62'], ['#0c1f1c', '#22473b', '#3f7258'], ['#091614', '#15302a', '#24483d'], ['#1a2a17', '#55703a', '#9bb063']];
      const boughs = pal.flatMap(([lo, md, hi], p) => [0, 1].map(v => layer(bw, bh, g => {
        const q = rng(100 + p * 9 + v * 41), n = 300; for (let i = 0; i < n; i++) { const k = i / n, a = q() * TAU, d = q() ** .62, x = bw / 2 + cos(a) * d * bw * .46, top = bh * .30 + abs(x - bw / 2) ** 1.6 * .012, y = top + (1 - k) * bh * .40 * (1 - d * .45) + sin(a) * d * bh * .12; const lit = k * .8 + q() * .35 - d * .12; g.globalAlpha = .9; g.fillStyle = lit < .5 ? mix(lo, md, max(0, lit * 2)) : mix(md, hi, min(1, (lit - .5) * 2)); leaf(g, x, y, 5 + q() * 4.6, (q() - .5) * 2.4 + PI); }
      })));
      const back = layer(W, H, g => {
        g.fillStyle = vgrad(g, H, [0, '#07120f'], [.55, '#0b1c17'], [1, '#12261a']); g.fillRect(0, 0, W, H);
        for (let i = 0; i < 520; i++) { const x = OX(R()), y = OY(R() * .72), k = R(); g.fillStyle = mix('#050d0b', '#1d3d31', k * (x < OX(.25) || x > OX(.5) ? 1 : .55)); g.globalAlpha = .5; dot(g, x, y, (4 + R() * 15) * u); } g.globalAlpha = 1;
        g.fillStyle = '#8fd0d8'; for (let i = 0; i < 12; i++) { g.globalAlpha = .12 + R() * .4; dot(g, OX(.41) + (R() - .5) * 22 * u, OY(.46) + (R() - .5) * 40 * u, (.8 + R() * 2.2) * u); } g.globalAlpha = 1;
        g.strokeStyle = '#050a09'; g.lineCap = 'round'; for (const [x, y, dx, w] of [[.36, .9, .03, 13], [.39, .9, -.06, 9], [.72, .95, -.05, 15], [.75, .9, .09, 10], [.13, .85, .05, 10]]) { g.lineWidth = w * u; g.beginPath(); g.moveTo(OX(x), OY(y)); g.quadraticCurveTo(OX(x), OY(y - .3), OX(x + dx), OY(.12)); g.stroke(); }
        // the old fence at the right, the moss, the clipped round bushes and a stone
        g.fillStyle = '#4a3427'; for (let i = 0; i < 9; i++) { g.globalAlpha = .5 + R() * .3; g.fillRect(OX(.945) + i * ow * .0065, OY(.52), ow * .0042, OY(.82) - OY(.52)); } g.globalAlpha = 1;
        g.fillStyle = vgrad(g, H, [0, '#16301d'], [.78, '#1f3a1e'], [1, '#35501f']); g.fillRect(x0, OY(.80), ow, oh * .2); for (let i = 0; i < 900; i++) { g.fillStyle = mix('#142a17', '#6d8a3a', R() ** 1.5); g.globalAlpha = .5; const x = OX(R()), y = OY(.80 + R() * .2); g.fillRect(x, y, 2 + R() * 4, 1 + R() * 1.6); } g.globalAlpha = 1;
      });
      const bush = layer(W, H, g => {
        for (const [x, y, r, sq, hi] of [[.0, .70, 62, .62, '#5f7c3a'], [.105, .68, 60, .74, '#4c6a3d'], [.185, .685, 58, .78, '#445f3a'], [.315, .705, 84, .60, '#6d8a42'], [.47, .74, 50, .8, '#35573a'], [.55, .745, 58, .62, '#2f5a3e'], [.78, .74, 66, .7, '#2f5540']]) {
          const cx = OX(x), cy = OY(y + .06), rr = min(r * u, ow * .22), n = Math.round(rr * 11); g.fillStyle = '#0d1d12'; g.beginPath(); g.ellipse(cx, cy, rr, rr * sq, 0, 0, TAU); g.fill();
          for (let i = 0; i < n; i++) { const a = R() * TAU, d = R() ** .5, px = cos(a) * d, py = sin(a) * d, l = max(0, min(1, .55 - py * .62 - d * d * .12 + (R() - .5) * .35)); g.fillStyle = mix('#0e2013', hi, l); g.globalAlpha = .9; g.beginPath(); g.ellipse(cx + px * rr, cy + py * rr * sq, 1.5 + R() * 2.2, 1 + R() * 1.4, R() * 3, 0, TAU); g.fill(); } g.globalAlpha = 1;
        }
        g.fillStyle = '#39413f'; g.beginPath(); g.ellipse(OX(.145), OY(.865), 30 * u, 15 * u, 0, 0, TAU); g.fill(); g.fillStyle = '#69736f'; g.beginPath(); g.ellipse(OX(.14), OY(.853), 22 * u, 8 * u, -.1, 0, TAU); g.fill();
      });
      // where the boughs hang: the deep ones first, then the left tree and the big tree on the right
      const put1 = (n, fx, fw, fy, fh, ps, sz) => Array.from({ length: n }, () => { const v = R(); return { x: OX(fx + R() * fw), y: OY(fy + v * fh), p: ps[floor(R() * ps.length)] * 2 + (R() < .5 ? 1 : 0), z: sz * (.75 + R() * .5) * u, o: R() * 9, r: (R() - .5) * .22, v }; }).sort((a, b) => a.y - b.y);
      const nn = max(.5, min(1.15, ow / oh / 1.75)), all = [...put1(Math.round(34 * nn), -.02, 1.04, -.02, .62, [3, 3, 2], 1.25), ...put1(Math.round(26 * nn), -.02, .33, .12, .52, [0, 4, 1], .82), ...put1(Math.round(46 * nn), .44, .58, .02, .68, [1, 2, 1, 0], .95)];
      const room = layer(W, H, (g, k) => {
        g.fillStyle = '#050707'; g.fillRect(0, 0, W, H); g.fillStyle = vgrad(g, H, [0, '#040606'], [.5, '#0a0d0c'], [1, '#060909']); g.fillRect(0, 0, W, H); g.strokeStyle = 'rgba(70,85,80,.10)'; g.lineWidth = 1; for (let y = y0; y < yb; y += H * .075) { line(g, [[0, y], [x0 * .8, y]]); g.stroke(); line(g, [[x1 + (W - x1) * .25, y], [W, y]]); g.stroke(); }
        const fy = yb + 4; g.fillStyle = vgrad(g, H, [0, '#15201e'], [fy / H, '#1d2a28'], [1, '#0b1110']); g.fillRect(0, fy, W, H - fy); g.strokeStyle = 'rgba(0,0,0,.55)'; g.lineWidth = 2; line(g, [[W * .22, fy], [W * .16, H]]); g.stroke(); line(g, [[W * .83, fy], [W * .9, H]]); g.stroke(); g.fillStyle = '#020303'; g.fillRect(0, yb, W, 4);
        g.clearRect(x0, y0, ow, yb - y0);
        if (!shade(g, PLANK, ow * k, (yb - y1) * k, x0, y1, ow, yb - y1, 0, [0, .17, .215, .205])) { g.fillStyle = '#1c2523'; g.fillRect(x0, y1, ow, yb - y1); }
        // the eave of the next roof, then the rail
        g.fillStyle = '#030606'; line(g, [[x0, y0], [OX(.035), y0], [OX(.195), OY(.215)], [OX(.12), OY(.27)], [x0, OY(.26)]]); g.fill(); for (let i = 0; i < 17; i++) { const f = i / 16, x = OX(.035 + .16 * f), y = y0 + OY(.215) * f - y0 * f; g.fillStyle = '#56706c'; g.beginPath(); g.ellipse(x, y, 4.4 * u, 2.8 * u, .8, 0, TAU); g.fill(); g.fillStyle = '#0a1211'; g.beginPath(); g.ellipse(x + 1, y + 1.5, 2.6 * u, 1.6 * u, .8, 0, TAU); g.fill(); }
        const bar = (x, y, w, h) => { g.fillStyle = '#070b0b'; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(120,150,140,.28)'; g.fillRect(x, y, w, max(1, h * .12)); };
        bar(x0, OY(.795), ow, oh * .030); bar(x0, OY(.866), ow, oh * .020); bar(x0, OY(.965), ow, oh * .036); for (const f of nar ? [.2, .52, .84] : [.222, .49, .755]) { g.fillStyle = '#060a0a'; g.fillRect(OX(f) - 11 * u, OY(.81), 22 * u, oh * .18); g.fillStyle = 'rgba(120,150,140,.14)'; g.fillRect(OX(f) - 11 * u, OY(.82), 2, oh * .15); }
        g.strokeStyle = '#000'; g.lineWidth = 3; g.strokeRect(x0, y0, ow, yb - y0);
      });
      const dusk = canvas(W / 4, H / 4, (g, w, h) => { g.fillStyle = 'rgba(4,16,17,.14)'; g.fillRect(0, 0, w, h); const q = g.createRadialGradient(w * .56, h * .42, h * .12, w * .56, h * .42, max(w, h) * .56); q.addColorStop(0, 'rgba(2,9,9,0)'); q.addColorStop(1, 'rgba(2,9,9,.50)'); g.fillStyle = q; g.fillRect(0, 0, w, h); });
      const fall = Array.from({ length: 13 }, (_, i) => ({ x: R(), p: 9 + R() * 9, o: R(), r: (5 + R() * 4) * max(.7, u), w: R() * 9, c: ['#8fae5e', '#6f9a58', '#b8b25a', '#c98a4a'][i % 4] })), ray = glow('#cfe8a8', .22);
      return (g, t) => {
        g.globalAlpha = 1; g.save(); g.beginPath(); g.rect(x0, y0, ow, yb - y0); g.clip(); put(g, back, W, H);
        const wind = .6 + .4 * sin(t * .23) + .25 * sin(t * .61), part = (a, b) => { for (let i = a; i < b; i++) { const q = all[i], sw = sin(t * .9 + q.o + q.x * .006), w2 = sin(t * 2.1 + q.o * 2); g.save(); g.translate(q.x + (sw * 4 + w2 * .8) * wind * u, q.y); g.rotate(q.r + (sw * .030 + w2 * .010) * wind); g.drawImage(boughs[q.p], -bw / 2 * q.z, -bh / 2 * q.z, bw * q.z, bh * q.z); g.restore(); } }, d = Math.round(34 * nn);
        part(0, d); put(g, bush, W, H); part(d, all.length);
        g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 4; i++) { g.globalAlpha = .30 + .25 * sin(t * .35 + i * 2); stamp(g, ray, OX(.18 + i * .22) + sin(t * .12 + i) * 30, OY(.3 + (i % 2) * .22), 190 * u); } g.globalCompositeOperation = 'source-over';
        for (const f of fall) { const q = mod(t / f.p + f.o, 1), x = OX(f.x) + sin(q * 9 + f.w) * 34 * u - q * 50 * u, y = OY(-.05 + q * 1.0); g.globalAlpha = min(1, (1 - q) * 6) * .95; g.fillStyle = f.c; g.save(); g.translate(x, y); g.scale(1, .45 + .55 * abs(sin(q * 14 + f.w))); leaf(g, 0, 0, f.r, q * 10 + f.w); g.restore(); }
        g.globalAlpha = 1; g.drawImage(dusk, 0, 0, W, H); g.restore(); put(g, room, W, H);
      };
    },

    // Gothic skulls: a pile of inked skulls on each side, looking in at each other over dark damask wallpaper. Every skull sways on its own
    skulls(W, H) {
      const kk = K(), s = min(H / 640, max(W / 1060, min(W / 660, .62))), rows = Math.ceil(H / (640 * s) - .04), R = rng(83), cx = W / 2;
      // one pile, drawn back to front: [x, y, height, gray, turn, nod], measured on a 640-tall page
      const PILE = [[36, 18, 225, .46, 1, .10], [246, 160, 204, 1, .96, .03], [152, 116, 104, .80, 1, .06], [268, 384, 202, 1, 1, -.02], [66, 226, 296, .62, 1, .02], [216, 238, 116, .86, 1, .10], [106, 392, 112, .70, .96, .04], [192, 392, 124, .84, 1, .12], [4, 426, 200, .54, .98, .04], [138, 574, 280, .90, 1, .02], [68, 462, 84, .78, 1, .08], [34, 520, 68, .64, .96, -.04], [6, 590, 140, .54, 1, .08], [278, 524, 80, 1, 1, .05]];
      const heads = PILE.map(([x, y, h, c, a, n], i) => { const z = h * 1.06 * s, m = z * kk; return { x: x * s, y: y * s, z, o: i * 2.39, c: canvas(m, m, g => { g.translate(m / 2, m / 2); g.rotate(-n); g.scale(-m / 476 * a, m / 476); g.translate(-212, -216); inkSkull(g, c, i + 1); }) }; });
      // the wallpaper: one damask figure (half of it, mirrored), repeated in a half-drop
      const tw = 232, th = 300, fig = layer(tw, th, g => {
        const leafs = (x, y, a, l, w) => { g.save(); g.translate(x, y); g.rotate(a); g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * .25, -w, l * .7, -w * .9, l, 0); g.bezierCurveTo(l * .7, w * .5, l * .3, w * .7, 0, 0); g.fill(); g.restore(); };
        const half = () => {
          g.lineWidth = 5; g.lineCap = 'round'; const c = (...p) => { g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 6) g.bezierCurveTo(...p.slice(i, i + 6)); g.stroke(); };
          c(0, 246, 46, 238, 92, 206, 84, 160, 78, 126, 36, 130, 42, 158, 46, 176, 66, 172, 62, 158); c(4, 130, 30, 118, 66, 104, 70, 70, 72, 44, 44, 40, 42, 58, 41, 70, 56, 72, 56, 62); g.lineWidth = 3.4; c(84, 170, 108, 150, 112, 120, 98, 104); c(0, 284, 30, 280, 60, 268, 84, 232); c(70, 74, 92, 60, 104, 34, 92, 14); c(58, 222, 84, 240, 108, 232, 112, 212);
          for (const [x, y, a, l, w] of [[84, 196, -.3, 30, 9], [80, 208, .5, 28, 9], [72, 136, -1.2, 26, 9], [88, 150, -.1, 24, 8], [60, 90, -.2, 26, 8], [70, 62, -.7, 28, 9], [40, 236, .9, 30, 9], [20, 244, 1.3, 26, 8], [44, 268, .3, 24, 7], [98, 104, -1.9, 24, 8], [98, 104, -.9, 20, 7], [92, 14, -2, 20, 7], [112, 212, -1.7, 22, 7]]) leafs(x, y, a, l, w);
          for (let i = 0; i < 5; i++) leafs(0, 206, -PI / 2 + i * .36, 60 - i * 7, 10); for (let i = 0; i < 4; i++) leafs(0, 84, -PI / 2 + i * .46, 50 - i * 8, 9); leafs(0, 206, 1.2, 26, 8); leafs(0, 84, 1.1, 22, 7); for (const [x, y, q] of [[44, 110, 4], [26, 176, 4.6], [104, 186, 3.6], [30, 30, 3.6], [100, 262, 4.4]]) { for (let i = 0; i < 5; i++) dot(g, x + cos(i * TAU / 5) * q * 1.5, y + sin(i * TAU / 5) * q * 1.5, q); }
        };
        g.fillStyle = g.strokeStyle = '#646464'; for (const d of [1, -1]) { g.save(); g.translate(tw / 2, 0); g.scale(d, 1); half(); g.restore(); }
      });
      const wall = layer(W, H, (g, k) => {
        g.fillStyle = '#3a3a3a'; g.fillRect(0, 0, W, H); const z = max(.5, min(1.1, s * .94)), a = tw * z, b = th * z; g.globalAlpha = .85;
        for (let i = -Math.ceil(W / a / 2) - 1; i <= Math.ceil(W / a / 2) + 1; i++) for (let y = -b * (i & 1 ? .5 : 0) - b * .2; y < H; y += b) g.drawImage(fig, cx + (i - .5) * a, y, a, b);
        g.globalAlpha = 1; shade(g, WORN, W * k * .7, H * k * .7, 0, 0, W, H, 0, [k * .7, 0, 0, 0]);
        const q = g.createRadialGradient(cx, H * .46, min(W, H) * .12, cx, H * .46, Math.hypot(W, H) * .56); q.addColorStop(0, 'rgba(0,0,0,0)'); q.addColorStop(1, 'rgba(0,0,0,.60)'); g.fillStyle = q; g.fillRect(0, 0, W, H);
        // the dark the piles stand in, with a ragged edge
        const sh = soft('#000000', 1), e = rng(5); for (let y = -40 * s; y < H + 60 * s; y += 34 * s) for (const d of [0, 1]) { const x = (70 + e() * 190) * s, r = (150 + e() * 90) * s; stamp(g, sh, d ? W - x : x, y, r); stamp(g, sh, d ? W - 40 * s : 40 * s, y, 170 * s); }
      });
      const mist = soft('#9aa0a8', .12), motes = Array.from({ length: 30 }, () => [R(), R(), .6 + R() * 1.1, .006 + R() * .012, R() * 9]);
      return (g, t) => {
        g.globalAlpha = 1; put(g, wall, W, H);
        g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 4; i++) { g.globalAlpha = .6 + .4 * sin(t * .2 + i * 2); stamp(g, mist, cx + sin(t * .09 + i * 1.8) * W * .22, H * (.2 + i * .22), min(W, H) * .42); } g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
        for (const d of [1, -1]) {
          g.save(); if (d < 0) { g.translate(W, 0); g.scale(-1, 1); }
          for (let r = 0; r < rows; r++) for (const q of heads) { // a slow sway and nod, each in its own time; now and then one shivers
            const o = q.o + r * 1.7 + (d < 0 ? .9 : 0), y = q.y + r * 636 * s; if (y - q.z / 2 > H) continue; const n = floor(t / 7 + o), f = (t / 7 + o - n) * 7, jit = hash(n, o) > .72 && f < .7 ? sin(f * 46) * .016 * (1 - f / .7) : 0;
            g.save(); g.translate(q.x + sin(t * .61 + o) * q.z * .016, y + q.z * .4 + sin(t * .83 + o * 1.3) * q.z * .014); g.rotate(sin(t * .72 + o) * .034 + sin(t * 1.31 + o * 2) * .010 + jit); g.drawImage(q.c, -q.z / 2, -q.z * .9, q.z, q.z); g.restore();
          }
          g.restore();
        }
        g.fillStyle = '#cfd2d6'; for (const [x, y, r, v, o] of motes) { g.globalAlpha = .08 + .16 * (.5 + .5 * sin(t * .9 + o)); dot(g, mod(x + sin(t * .1 + o) * .03, 1) * W, (1 - mod(y + t * v, 1)) * H, r); } g.globalAlpha = 1;
      };
    },
  };
};
