"use client";

import { useEffect, useRef } from "react";

/*
 * The dark-blue flowing field behind the hero and the page cards, written for this site: domain-warped fractal noise read as a height
 * field, lit from above (normal shading with a cool rim and a warm sheen), plus film grain and a slow swirl that follows the
 * pointer. Palette: the reference's ink, navy, indigo, cobalt, rim, glacier, steel and warm tones.
 * It starts only when visible, pauses off screen and in a hidden tab, draws one still frame under reduced motion, renders at a
 * reduced internal resolution, and leaves the CSS gradient of .cx-flow in place when WebGL is missing.
 */
const VERT = `attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}`;
const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 uRes;uniform float uT;uniform vec2 uPtr;uniform float uPull;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
// Silk: a few broad diagonal folds, bent by one slow low-frequency noise. Smooth by construction, so the normals stay soft.
float silk(vec2 p,float t){
 float w=n(p*.55+vec2(t*.12,-t*.07))*2.-1.;float w2=n(p*.9-vec2(t*.05,t*.09)+7.3)*2.-1.;
 vec2 q=p+vec2(w*.85,w2*.55);
 float a=sin(q.x*1.35+q.y*.75+t*.22);float b=sin(q.x*-.55+q.y*1.7-t*.17+1.7);
 return .62*a+.38*b+.25*w;
}
void main(){
 vec2 uv=gl_FragCoord.xy/uRes;vec2 p=(gl_FragCoord.xy-.5*uRes)/min(uRes.x,uRes.y);
 vec2 d=p-uPtr;float fall=exp(-dot(d,d)*2.2)*uPull;float ang=fall*.7;
 p=mat2(cos(ang),-sin(ang),sin(ang),cos(ang))*d+uPtr;
 float t=uT*.35;vec2 s=p*.95+vec2(.2,.1);
 float e=.06;float f0=silk(s,t);
 float fx=silk(s+vec2(e,0.),t)-f0;float fy=silk(s+vec2(0.,e),t)-f0;
 vec3 nrm=normalize(vec3(-fx/e*1.7,-fy/e*1.7,1.));
 vec3 L=normalize(vec3(-.45,.6,.65));float dif=clamp(dot(nrm,L),0.,1.);
 float spec=pow(clamp(dot(reflect(-L,nrm),vec3(0,0,1)),0.,1.),14.);
 float rimv=pow(1.-nrm.z,1.6);
 vec3 ink=vec3(0.,.031,.078),base=vec3(.016,.11,.30),acc=vec3(.075,.17,.46),hi=vec3(.16,.33,.72);
 vec3 rim=vec3(.227,.576,.741),gla=vec3(.659,.812,.878);
 float k=smoothstep(-1.,1.,f0);
 vec3 c=mix(base,acc,k);
 c=mix(c,hi,pow(dif,4.)*.85);
 c=mix(c,ink,pow(1.-dif,1.4)*.85);
 c+=rim*rimv*.08+gla*spec*.10;
 float vig=smoothstep(1.4,.2,length((uv-vec2(.5,.45))*vec2(1.,1.25)));c*=mix(.62,1.,vig);
 c+=(h(gl_FragCoord.xy+fract(uT*.5)*91.)-.5)*.018;
 gl_FragColor=vec4(c,1.);
}`;

export function FlowField({ className = "", scale = 0.36 }: { className?: string; scale?: number }) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, premultipliedAlpha: false, powerPreference: "low-power" });
    if (!gl) return;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = sh(gl.VERTEX_SHADER, VERT);
    const fs = sh(gl.FRAGMENT_SHADER, FRAG);
    if (!vs || !fs) return;
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(prog, "uRes");
    const uT = gl.getUniformLocation(prog, "uT");
    const uPtr = gl.getUniformLocation(prog, "uPtr");
    const uPull = gl.getUniformLocation(prog, "uPull");
    el.appendChild(canvas);

    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    const size = () => {
      const r = el.getBoundingClientRect();
      w = Math.max(1, Math.round(r.width * scale));
      h = Math.max(1, Math.round(r.height * scale));
      canvas.width = w;
      canvas.height = h;
      gl.viewport(0, 0, w, h);
    };
    size();
    const target = { x: 0.15, y: -0.1 };
    const ptr = { x: 0.15, y: -0.1, pull: 0 };
    let pullTarget = 0;
    const t0 = performance.now();
    let raf = 0;
    let visible = false;
    let shown = false;
    const draw = (now: number) => {
      ptr.x += (target.x - ptr.x) * 0.04;
      ptr.y += (target.y - ptr.y) * 0.04;
      ptr.pull += (pullTarget - ptr.pull) * 0.03;
      gl.uniform2f(uRes, w, h);
      gl.uniform1f(uT, reduced ? 8 : (now - t0) / 1000 + 8);
      gl.uniform2f(uPtr, ptr.x, ptr.y);
      gl.uniform1f(uPull, ptr.pull);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!shown) {
        shown = true;
        canvas.classList.add("on");
      }
    };
    const loop = (now: number) => {
      draw(now);
      raf = visible && !document.hidden && !reduced ? requestAnimationFrame(loop) : 0;
    };
    const kick = () => {
      if (!raf && visible && !document.hidden) raf = requestAnimationFrame(loop);
    };
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) kick();
    });
    io.observe(el);
    const ro = new ResizeObserver(() => {
      size();
      if (reduced || !raf) requestAnimationFrame(draw);
    });
    ro.observe(el);
    const onVis = () => kick();
    document.addEventListener("visibilitychange", onVis);
    const onMove = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      if (ev.clientY < r.top || ev.clientY > r.bottom) return;
      const m = Math.min(r.width, r.height);
      target.x = (ev.clientX - r.left - r.width / 2) / m;
      target.y = -(ev.clientY - r.top - r.height / 2) / m;
      pullTarget = 1;
    };
    const onLeave = () => (pullTarget = 0);
    if (!reduced) {
      window.addEventListener("pointermove", onMove, { passive: true });
      document.addEventListener("pointerleave", onLeave);
    }
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerleave", onLeave);
      gl.getExtension("WEBGL_lose_context")?.loseContext();
      canvas.remove();
    };
  }, [scale]);
  return <div ref={host} className={`cx-flow ${className}`} aria-hidden="true" data-testid="flow" />;
}
