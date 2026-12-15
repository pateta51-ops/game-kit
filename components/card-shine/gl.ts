import { SHINE_DEFAULTS, rgbOf, type FinishDef } from './index.ts';

export interface PaintParams {
  /** pointer as fractions of the face, origin top-left */
  fx: number;
  fy: number;
  /** 0..1 */
  intensity: number;
  /** seconds; 0 for a still frame */
  time: number;
  finish: FinishDef;
}

/** at or below this the 2D fallback draws nothing (unless the finish is full-art) */
export const FALLBACK_THRESHOLD = 0.01;
const { w: W, h: H } = SHINE_DEFAULTS.textureSize;

const VERT = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x*.5+.5,.5-a.y*.5);gl_Position=vec4(a,0.,1.);}';
const FRAG = `precision mediump float;
varying vec2 v;
uniform vec2 u_p;
uniform float u_i,u_t,u_full,u_rb,u_mix,u_holo,u_spark,u_rim,u_rimw,u_alpha,u_speed;
uniform vec3 u_ca,u_cb,u_ra,u_rc;
float hs(vec2 c){return fract(sin(dot(c,vec2(12.9898,78.233)))*43758.5453);}
vec3 pal(float x){return .5+.5*cos(6.2831853*(x+vec3(0.,.33,.67)));}
float star(vec2 q,vec2 c,float r){vec2 d=abs(q-c);float core=exp(-dot(d,d)/(r*r));float cr=exp(-d.x*d.x/(r*r*.02))*exp(-d.y/(r*5.))+exp(-d.y*d.y/(r*r*.02))*exp(-d.x/(r*5.));return core+.5*cr;}
void main(){
  vec2 q=v;
  float t=u_t*u_speed*(1.+.7*u_full);
  vec2 d=(q-u_p)*vec2(1.,1.35);
  float spot=exp(-dot(d,d)*9.);
  float s=dot(q-u_p,vec2(.7071,.7071));
  float beam=exp(-s*s*38.)+.45*exp(-(s-.2)*(s-.2)*55.);
  vec3 col;float a;
  if(u_rb<.5&&u_full<.5){
    float g=.5+.5*sin(dot(q,vec2(1.,1.))*300.+t);
    col=mix(u_ca,u_cb,clamp(s*2.2+.5,0.,1.))*(.9+.1*g);
    a=u_alpha*(.3+.7*u_i)*clamp(beam*.8+spot*.6,0.,1.);
  }else{
    float c=dot(q,vec2(1.45,.85))+dot(u_p,vec2(1.45,.85))*.6+t*.15;
    vec3 rb=pal(c);
    if(u_full>.5){rb=(rb+pal(dot(q,vec2(-.9,1.3))*1.1-t*.12)+pal(dot(q,vec2(1.,-.4))*.8+t*.08))/3.;rb=pow(rb*1.28,vec3(.8));}
    else rb=mix(rb,mix(u_ca,u_cb,.5+.5*sin(c*3.+t*.4)),u_mix);
    float rib=pow(.5+.5*sin(c*9.),2.);
    float crs=pow(.5+.5*sin(dot(q,vec2(-.9,1.2))*13.+t),2.);
    float m=(rib*.6+crs*.25+beam*.7)*(.3+.9*spot);
    col=rb*(.55+.45*rib);
    a=m*u_holo*(.32+.68*u_i);
    vec2 sc=vec2(10.,14.4);
    vec2 cell=floor(q*sc+(u_p-.5)*1.5);vec2 f=fract(q*sc+(u_p-.5)*1.5);
    float hv=hs(cell);
    if(hv>.7){
      vec2 ctr=.25+.5*vec2(hs(cell+3.1),hs(cell+7.7));
      float pulse=.5+.5*sin(u_t*3.*step(.001,u_t)+hv*40.);
      float st=star((f-ctr)*vec2(1.,1.2),vec2(0.),.09)*pulse*u_spark;
      vec3 tint=u_full>.5?pal(hv+t*.2):mix(vec3(1.),mix(u_ca,u_cb,hv),.5);
      col=mix(col,tint,clamp(st,0.,1.));
      a+=st*.5*(.3+.7*u_i);
    }
    float hot=spot*u_i*.22;
    col=mix(col,vec3(1.,.97,.9),clamp(hot*2.,0.,1.));a+=hot;
  }
  if(u_rim>.5){
    float e=min(min(q.x,1.-q.x),min(q.y,1.-q.y));
    float r=1.-smoothstep(0.,u_rimw,e);
    vec3 rc=u_rim<1.5?u_ra:(u_rim<2.5?mix(u_ra,u_rc,.5+.5*sin(t*.8+q.x*4.)):pal(t*.1+u_p.x+q.x));
    col=mix(col,rc,r);a=max(a,r*.85);
  }
  gl_FragColor=vec4(clamp(col,0.,1.),clamp(a,0.,u_alpha));
}`;

interface Engine {
  canvas: HTMLCanvasElement;
  gl: WebGLRenderingContext;
  u: Record<string, WebGLUniformLocation | null>;
}

let engine: Engine | null = null;
let failed = false;
let lost = false;
let losses = 0;
let watching: HTMLCanvasElement | null = null;

const NAMES = ['u_p', 'u_i', 'u_t', 'u_full', 'u_rb', 'u_mix', 'u_holo', 'u_spark', 'u_rim', 'u_rimw', 'u_alpha', 'u_speed', 'u_ca', 'u_cb', 'u_ra', 'u_rc'];

function build(): Engine | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const gl = canvas.getContext('webgl', { antialias: false, depth: false, stencil: false, alpha: true, premultipliedAlpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
  if (!gl) return null;
  const sh = (type: number, src: string): WebGLShader | null => {
    const s = gl.createShader(type);
    if (!s) return null;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
  };
  const vs = sh(gl.VERTEX_SHADER, VERT);
  const fs = sh(gl.FRAGMENT_SHADER, FRAG);
  const prog = gl.createProgram();
  if (!vs || !fs || !prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'a');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  gl.viewport(0, 0, W, H);
  const u: Engine['u'] = {};
  for (const n of NAMES) u[n] = gl.getUniformLocation(prog, n);
  if (watching !== canvas) {
    canvas.addEventListener('webglcontextlost', (e) => {
      losses++;
      lost = true;
      engine = null;
      if (losses < 2) e.preventDefault();
    });
    canvas.addEventListener('webglcontextrestored', () => { if (losses < 2) lost = false; });
    watching = canvas;
  }
  return { canvas, gl, u };
}

function draw(en: Engine, p: PaintParams): void {
  const { gl, u } = en;
  const f = p.finish;
  const a = rgbOf(f.palette[0]);
  const b = rgbOf(f.palette[1]);
  const ra = rgbOf(f.rimColors[0]);
  const rc = rgbOf(f.rimColors[1]);
  gl.uniform2f(u['u_p'] ?? null, p.fx, p.fy);
  gl.uniform1f(u['u_i'] ?? null, p.intensity);
  gl.uniform1f(u['u_t'] ?? null, p.time);
  gl.uniform1f(u['u_full'] ?? null, f.fullArt ? 1 : 0);
  gl.uniform1f(u['u_rb'] ?? null, f.rainbow ? 1 : 0);
  gl.uniform1f(u['u_mix'] ?? null, f.mix);
  gl.uniform1f(u['u_holo'] ?? null, f.fullArt ? Math.max(f.holo, 0.44) : f.holo);
  gl.uniform1f(u['u_spark'] ?? null, f.sparkle);
  gl.uniform1f(u['u_rim'] ?? null, f.fullArt ? 3 : { none: 0, plain: 1, blend: 2, rainbow: 3 }[f.rim]);
  gl.uniform1f(u['u_rimw'] ?? null, f.fullArt ? Math.max(f.rimWidth, 0.02) : f.rimWidth);
  gl.uniform1f(u['u_alpha'] ?? null, f.alpha);
  gl.uniform1f(u['u_speed'] ?? null, f.speed);
  gl.uniform3f(u['u_ca'] ?? null, a[0], a[1], a[2]);
  gl.uniform3f(u['u_cb'] ?? null, b[0], b[1], b[2]);
  gl.uniform3f(u['u_ra'] ?? null, ra[0], ra[1], ra[2]);
  gl.uniform3f(u['u_rc'] ?? null, rc[0], rc[1], rc[2]);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function fallback(ctx: CanvasRenderingContext2D, p: PaintParams): void {
  ctx.clearRect(0, 0, W, H);
  const f = p.finish;
  if (p.intensity <= FALLBACK_THRESHOLD && !f.fullArt) return;
  const cx = p.fx * W;
  const cy = p.fy * H;
  const g = ctx.createLinearGradient(cx - 0.7 * W, cy - 0.5 * H, cx + 0.7 * W, cy + 0.5 * H);
  if (f.fullArt) {
    ['#ff5f8a', '#ffd25f', '#6fe39a', '#5fc8ff', '#b07cff'].forEach((c, i) => { g.addColorStop(i / 4, c); });
  } else {
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.35, f.palette[0]);
    g.addColorStop(0.65, f.palette[1]);
    g.addColorStop(1, 'rgba(0,0,0,0)');
  }
  ctx.globalAlpha = Math.min(1, 0.3 * Math.max(p.intensity, f.fullArt ? 0.5 : 0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  const r = ctx.createRadialGradient(cx, cy, 0, cx, cy, 0.65 * W);
  r.addColorStop(0, f.fullArt ? '#fff7e0' : f.palette[1]);
  r.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.globalAlpha = 0.22 * p.intensity;
  ctx.fillStyle = r;
  ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;
}

/** draws one finish into a face canvas: the shared WebGL texture when it can, else the 2D fallback. Returns whether it painted. */
export function paintShine(canvas: HTMLCanvasElement, p: PaintParams): boolean {
  if (canvas.width !== W) canvas.width = W;
  if (canvas.height !== H) canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) { canvas.removeAttribute('data-painted'); return false; }
  if (!engine && !failed && !lost && losses < 2) {
    engine = build();
    if (!engine) failed = true;
  }
  if (engine) {
    draw(engine, p);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(engine.canvas, 0, 0);
  } else fallback(ctx, p);
  canvas.setAttribute('data-painted', '');
  return true;
}

/** for tests: forget the shared context and the loss count */
export function resetShineGl(): void {
  engine = null; failed = false; lost = false; losses = 0; watching = null;
}
