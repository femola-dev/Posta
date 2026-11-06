var e=e=>e<=.04045?e/12.92:((e+.055)/1.055)**2.4,t=e=>e<=.0031308?e*12.92:1.055*e**(1/2.4)-.055,n=(e,t,n)=>{let r=.4122214708*e+.5363325363*t+.0514459929*n,i=.2119034982*e+.6806995451*t+.1073969566*n,a=.0883024619*e+.2817188376*t+.6299787005*n,o=Math.cbrt(r),s=Math.cbrt(i),c=Math.cbrt(a);return[.2104542553*o+.793617785*s-.0040720468*c,1.9779984951*o-2.428592205*s+.4505937099*c,.0259040371*o+.7827717662*s-.808675766*c]},r=(e,t,n)=>{let r=e+.3963377774*t+.2158037573*n,i=e-.1055613458*t-.0638541728*n,a=e-.0894841775*t-1.291485548*n,o=r*r*r,s=i*i*i,c=a*a*a;return[4.0767416621*o-3.3077115913*s+.2309699292*c,-1.2684380046*o+2.6097574011*s-.3413193965*c,-.0041960863*o-.7034186147*s+1.707614701*c]},i=t=>{let[r,i,a]=n(e(t[0]),e(t[1]),e(t[2]));return{L:r,C:Math.sqrt(i*i+a*a),H:Math.atan2(a,i)}},a=({L:e,C:n,H:i})=>{let[a,o,s]=r(e,n*Math.cos(i),n*Math.sin(i)),c=e=>Math.max(0,Math.min(1,e));return[c(t(a)),c(t(o)),c(t(s))]},o=e=>{let t=parseInt(e.replace(`#`,``),16);return[(t>>16&255)/255,(t>>8&255)/255,(t&255)/255]},s=(e,t,n)=>{let r=t-e;return r>Math.PI&&(r-=2*Math.PI),r<-Math.PI&&(r+=2*Math.PI),e+r*n},c=(e,t,n)=>{let r=1e-4,i=e.C<r?t.H:e.H,a=t.C<r?e.H:t.H;return{L:e.L+(t.L-e.L)*n,C:e.C+(t.C-e.C)*n,H:s(i,a,n)}};function l(e,t){if(e.length===0)return[];if(e.length===1){let n=a(e[0]);return Array.from({length:t},()=>n)}let n=[],r=e.length;for(let i=0;i<t;i++){let o=i/(t-1)*(r-1),s=Math.min(r-2,Math.floor(o)),l=o-s;n.push(a(c(e[s],e[s+1],l)))}return n}var u={red:`#FF3D7F`,orange:`#FF7A1A`,yellow:`#FFD600`,green:`#C2FF3D`,mint:`#00FFA8`,teal:`#00E5D6`,cyan:`#1FC8FF`,blue:`#2E70FF`,indigo:`#7B4FFF`,purple:`#D33CFF`,pink:`#FF3DC0`,brown:`#D8A87B`},d=[`red`,`orange`,`yellow`,`green`,`mint`,`teal`,`cyan`,`blue`,`indigo`,`purple`,`pink`,`brown`],f=Object.fromEntries(Object.entries(u).map(([e,t])=>[e,i(o(t))]));function p(e,t){let n=e=>e[0][0]*(e[1][1]*e[2][2]-e[1][2]*e[2][1])-e[0][1]*(e[1][0]*e[2][2]-e[1][2]*e[2][0])+e[0][2]*(e[1][0]*e[2][1]-e[1][1]*e[2][0]),r=n(e);if(Math.abs(r)<1e-9)return null;let i=n=>e.map((e,r)=>e.map((e,i)=>i===n?t[r]:e));return[n(i(0))/r,n(i(1))/r,n(i(2))/r]}function m(e){let t=e.length,n=.5,r=e.map((e,n)=>n/(t-1)),i=r.map(e=>Math.cos(2*Math.PI*n*e)),a=r.map(e=>Math.sin(2*Math.PI*n*e)),o=i.reduce((e,t)=>e+t,0),s=a.reduce((e,t)=>e+t,0),c=i.reduce((e,t)=>e+t*t,0),l=a.reduce((e,t)=>e+t*t,0),u=i.reduce((e,t,n)=>e+t*a[n],0),d=[[t,o,s],[o,c,u],[s,u,l]],f=n=>{let r=e.map(e=>e[n]),o=r.reduce((e,t)=>e+t,0),s=r.reduce((e,t,n)=>e+t*i[n],0),c=r.reduce((e,t,n)=>e+t*a[n],0),l=p(d,[o,s,c]);if(!l)return{a:o/t,b:0,d:0};let[u,f,m]=l;return{a:u,b:Math.sqrt(f*f+m*m),d:(Math.atan2(-m,f)/(2*Math.PI)+1)%1}},m=f(0),h=f(1),g=f(2);return{a:[m.a,h.a,g.a],b:[m.b,h.b,g.b],c:[n,n,n],d:[m.d,h.d,g.d]}}var h=(e,t)=>{let n=l([i(o(e)),i(o(t))],17);return n[0]=o(e),n[n.length-1]=o(t),m(n)};function g(e){return e.length===0?h(u.indigo,u.cyan):e.length===1?{a:o(e[0]),b:[0,0,0],c:[1,1,1],d:[0,0,0]}:m(l(e.map(e=>i(o(e))),17))}var _={spectrum:{a:[.74,.72,.76],b:[.5,.52,.48],c:[1,1,1],d:[.92,.25,.58]},prism:g([`#00C0E8`,`#6155F5`,`#CB30E0`]),berry:g([`#FF2D55`,`#CB30E0`]),lagoon:g([`#0088FF`,`#00C0E8`,`#34C759`]),citrus:g([`#34C759`,`#FFCC00`,`#FF8D28`]),azure:g([`#00C0E8`,`#0088FF`,`#6155F5`]),ember:g([`#FFCC00`,`#FF8D28`,`#FF2D55`])};function v(e){return e?typeof e==`string`?_[e]:e:_.spectrum}function y(e,t){let n=f[e].H*180/Math.PI,r=f[t].H*180/Math.PI;return Math.abs((r-n+540)%360-180)}function b(e,t,n,r,i){let a=d.filter(n=>n!==`brown`&&!t.has(n)&&n!==e),o=d.indexOf(e),s=a.map(t=>{let r=d.indexOf(t);return{name:t,ringStep:n===1?(r-o+d.length)%d.length:(o-r+d.length)%d.length,dHue:y(e,t)}}).filter(e=>e.dHue>=r&&e.dHue<=i).sort((e,t)=>e.ringStep-t.ringStep);return s.length>0?s[0].name:a[0]??e}function x(){let e=Math.random(),t=e<.3?2:e<.7?3:e<.9?4:5,n=d.filter(e=>e!==`brown`),r=n[Math.floor(Math.random()*n.length)],i=Math.random()<.5?1:-1,[a,o]=Math.random()<.7?[25,65]:[70,150],s=new Set([r]),c=[r];for(let e=1;e<t;e++){let e=c[c.length-1],t=b(e,s,i,a,o);c.push(t),s.add(t)}return g(c.map(e=>u[e]))}var S=`
attribute vec2 a;
void main(){ gl_Position = vec4(a, 0.0, 1.0); }
`,C=`
precision mediump float;
uniform vec2 uRes;
uniform float uFeather; // device px faded at the canvas edges, 0 = off
uniform float uTime;
uniform float uProgress;
uniform float uAlpha;
uniform float uBandTight;
uniform float uPosStart;
uniform float uPosEnd;
uniform float uHueShift;
uniform float uDirection; // 0 = horizontal, 1 = vertical
uniform float uWaveAmount;   // 0..2, multiplies edge wave displacement
uniform float uRippleAmount; // 0..2, multiplies vertical ripple intensity
uniform float uWaveSpeed;    // 0..3, multiplies all time-based motion
uniform float uBrightness;   // 0..1.5, scales the band's RGB before composite
uniform float uSwellAmount;  // 0..1, depth/iridescence intensity. 0 = flat band.
uniform float uCurve;        // how far the band's ends trail its middle, in travel-axis UV
uniform float uSpan;         // 0..1, share of the cross axis the band covers, centred
uniform float uCenter;       // where the curve and span centre on the cross axis, in UV
uniform vec3 uPalA;
uniform vec3 uPalB;
uniform vec3 uPalC;
uniform vec3 uPalD;

#define PI 3.14159265359

vec3 pal(in float t, in vec3 a, in vec3 b, in vec3 c, in vec3 d) {
  return a + b * cos(2.0 * PI * (c * t + d));
}

void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float axis  = mix(uv.x, uv.y, uDirection);
  float cross = mix(uv.y, uv.x, uDirection);

  float pos = uPosStart + uProgress * (uPosEnd - uPosStart);

  float tw = uTime * uWaveSpeed;

  // One shallow bend keeps the silhouette organic without reading as a
  // wave. It moves less than 0.5% of the viewport and drifts slowly enough
  // to feel shaped rather than animated; richer motion stays inside the
  // foil texture below instead of distorting the band's sides.
  float waveX = sin(cross * 4.2 + tw * 0.08 + 0.3) * 0.004;
  waveX *= uWaveAmount;

  // Curve: the ends trail the middle on a parabola, reaching uCurve at the
  // edges of the span. Span: the band covers only the middle of the cross
  // axis and fades out towards its ends.
  float c = (cross - uCenter) / max(0.5 * uSpan, 0.001);
  float cc = clamp(c, -1.0, 1.0);
  float lag = uCurve * cc * cc;
  float spanMask = uSpan >= 1.0 ? 1.0 : 1.0 - smoothstep(0.45, 1.0, abs(c));

  float d = (axis - pos) - waveX + sign(uPosEnd - uPosStart) * lag;
  float band = exp(-d * d * uBandTight);

  // Analytic slope of the band's pseudo-elevation map along the travel
  // axis only. We deliberately ignore the cross-axis chain-rule term
  // (∂waveX/∂cross) — letting the high-frequency edge wobble leak into
  // the normal made iridescence shimmer at the wave's frequency, which
  // read as "too wavy". Keeping the cross slope at zero gives a clean
  // left→right hue sweep that matches the iOS name-drop feel.
  float dhDaxis = -2.0 * d * uBandTight * band;
  vec2 slope;
  slope.x = mix(dhDaxis, 0.0, uDirection);
  slope.y = mix(0.0, dhDaxis, uDirection);

  // Synthesised surface normal. The 0.18 gain controls perceived
  // height — higher = steeper flanks, more dramatic iridescent shift.
  vec3 N = normalize(vec3(-slope.x * 0.18, slope.y * 0.18, 1.0));

  // Keep a short, faint wake behind the crest, in the travel direction.
  // The old saturating trail tinted the entire revealed page until fade-out.
  float behind = max(-d * sign(uPosEnd - uPosStart), 0.0);
  float trail = smoothstep(0.0, 0.08, behind)
              * (1.0 - smoothstep(0.12, 0.65, behind)) * 0.10;

  float midpointFocus = 4.0 * uProgress * (1.0 - uProgress);
  float halo = exp(-d * d * 2.5) * 0.05 * midpointFocus;
  float intensity = max(band, trail) * spanMask;
  intensity = clamp(intensity + halo * (1.0 - band), 0.0, 1.0);

  // Keep the crest continuous to the viewport edges. A vertical fade here
  // exposes the hard snapshot boundary at the top and bottom of a wipe.
  float vfade = 1.0;

  // Hue rotates with the synthesised normal — the trick that reads as
  // iOS-name-drop iridescence — but on a deliberately gentle scale so
  // the foil shift looks calm, not strobing.
  // Ripple changes the foil texture, not the edge geometry. Keeping those
  // responsibilities separate lets the band stay calm while its colour
  // still feels alive.
  float ripple = sin(cross * 12.0 + axis * 3.0 + tw * 0.40)
               * 0.015 * uRippleAmount;
  float t = N.x * 0.12 + N.y * 0.08
          + axis * 0.90 + cross * 0.16
          + ripple + uHueShift + uTime * 0.04;
  // Low-pass the cosine palette across neighbouring samples. This keeps
  // adjacent hues flowing into one another instead of forming hard colour
  // lanes when the surface normal changes around the crest.
  vec3 col = pal(t, uPalA, uPalB, uPalC, uPalD) * 0.50
           + pal(t - 0.18, uPalA, uPalB, uPalC, uPalD) * 0.25
           + pal(t + 0.18, uPalA, uPalB, uPalC, uPalD) * 0.25;
  col *= uBrightness;

  // Fixed key light + camera looking down +z. View-independent because
  // there's no real camera; this gives a stable highlight that travels
  // across the crest as the band moves, instead of one that wobbles with
  // viewport size.
  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L = normalize(vec3(0.35, 0.55, 0.9));
  vec3 H = normalize(L + V);
  float NdotH = clamp(dot(N, H), 0.0, 1.0);
  float NdotV = clamp(dot(N, V), 0.0, 1.0);
  float fresnel = pow(1.0 - NdotV, 3.0);
  float spec    = pow(NdotH, 80.0);

  // Edge fade: as the band's traversal progress nears 0 or 1 (entering or
  // exiting the screen) the band reads at 20% alpha; at midpoint it's at
  // 100%. Softens the band's appearance/disappearance so it doesn't pop
  // into existence at full strength.
  float entryFade = mix(0.2, 1.0, 4.0 * uProgress * (1.0 - uProgress));

  // Body — palette colour where the band has presence. Premultiplied.
  float bodyA = intensity * vfade * uAlpha * entryFade;
  vec3  bodyPM = col * bodyA;

  // Highlights are emissive — they add light without occluding the page,
  // gated to the band's body so they only fire on the crest, not the wake.
  float highMask = band * spanMask * vfade * uAlpha * entryFade * uSwellAmount;
  vec3  highEmit = (col * fresnel * 0.55 + vec3(spec) * 1.1) * highMask;
  float highA    = (fresnel * 0.4 + spec * 0.9) * highMask;

  // Fade to nothing at the canvas edges, so a sweep inside a container has

  // no hard border. Off (0) when the canvas fills the viewport.

  vec2 edgeDist = min(gl_FragCoord.xy, uRes - gl_FragCoord.xy);

  float edgeFade = uFeather > 0.0 ? smoothstep(0.0, uFeather, min(edgeDist.x, edgeDist.y)) : 1.0;

  gl_FragColor = vec4(bodyPM + highEmit, min(bodyA + highA, 1.0)) * edgeFade;
}
`,ee=e=>Math.max(.2,Math.sqrt(4.6/Math.max(.1,e))),w=(e,t=.2)=>{switch(e){case`ltr`:return{axis:0,posStart:-t,posEnd:1+t};case`rtl`:return{axis:0,posStart:1+t,posEnd:-t};case`ttb`:return{axis:1,posStart:1+t,posEnd:-t};case`btt`:return{axis:1,posStart:-t,posEnd:1+t}}};function T(e={}){if(typeof window>`u`)return null;let t=e.canvas??document.createElement(`canvas`),n=t.getContext(`webgl`,{alpha:!0,antialias:!1,premultipliedAlpha:!0});if(!n)return null;let r=(e,t)=>{let r=n.createShader(e);return r?(n.shaderSource(r,t),n.compileShader(r),n.getShaderParameter(r,n.COMPILE_STATUS)?r:(console.error(`[glimm] shader compile error:`,n.getShaderInfoLog(r)),n.deleteShader(r),null)):null},i=r(n.VERTEX_SHADER,S);if(!i)return null;let a=r(n.FRAGMENT_SHADER,C);if(!a)return n.deleteShader(i),null;let o=n.createProgram();if(!o)return n.deleteShader(i),n.deleteShader(a),null;if(n.attachShader(o,i),n.attachShader(o,a),n.linkProgram(o),!n.getProgramParameter(o,n.LINK_STATUS))return console.error(`[glimm] shader link error:`,n.getProgramInfoLog(o)),n.deleteProgram(o),n.deleteShader(i),n.deleteShader(a),null;n.useProgram(o);let s=n.createBuffer();n.bindBuffer(n.ARRAY_BUFFER,s),n.bufferData(n.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),n.STATIC_DRAW);let c=n.getAttribLocation(o,`a`);n.enableVertexAttribArray(c),n.vertexAttribPointer(c,2,n.FLOAT,!1,0,0);let l=e=>n.getUniformLocation(o,e),u=l(`uRes`),d=l(`uFeather`),f=l(`uTime`),p=l(`uProgress`),m=l(`uAlpha`),h=l(`uBandTight`),g=l(`uPosStart`),_=l(`uPosEnd`),y=l(`uHueShift`),b=l(`uDirection`),x=l(`uWaveAmount`),T=l(`uRippleAmount`),E=l(`uWaveSpeed`),D=l(`uBrightness`),O=l(`uSwellAmount`),te=l(`uCurve`),ne=l(`uSpan`),k=l(`uCenter`),A=l(`uPalA`),re=l(`uPalB`),j=l(`uPalC`),M=l(`uPalD`);n.enable(n.BLEND),n.blendFunc(n.ONE,n.ONE_MINUS_SRC_ALPHA);let N=(e,t,n)=>Math.max(t,Math.min(n,e)),P={progress:0,alpha:0,palette:e.palette??v(void 0),bandTight:N(e.bandTight??14,.1,200),direction:e.direction??`ltr`,waveAmount:N(e.waveAmount??0,0,2),rippleAmount:N(e.rippleAmount??1,0,2),waveSpeed:N(e.waveSpeed??1,0,3),brightness:N(e.brightness??1,0,1.5),swellAmount:N(e.swellAmount??.55,0,1),curve:e.curve??0,span:N(e.span??1,.05,1),center:e.center??.5},F=Math.random()*.4,I=e.feather??`auto`,L=0,R=!1,z=()=>{let e=Math.min(window.devicePixelRatio||1,2),n=t.getBoundingClientRect(),r=n.width>=window.innerWidth-1&&n.height>=window.innerHeight-1;R=!r,L=I===`auto`?r?0:Math.min(24,.15*Math.min(n.width,n.height))*e:Math.max(0,I)*e},B=()=>{z();let e=Math.min(window.devicePixelRatio||1,2),r=t.getBoundingClientRect(),i=Math.max(1,Math.round(r.width*e)),a=Math.max(1,Math.round(r.height*e));(t.width!==i||t.height!==a)&&(t.width=i,t.height=a,n.viewport(0,0,i,a))};B();let V=new ResizeObserver(B);V.observe(t);let H=performance.now(),U=0,W=!1,G=()=>{if(U=0,W||P.alpha===0)return;let e=(performance.now()-H)/1e3,r=w(P.direction,R?ee(P.bandTight):.2);n.clearColor(0,0,0,0),n.clear(n.COLOR_BUFFER_BIT),n.uniform2f(u,t.width,t.height),n.uniform1f(d,L),n.uniform1f(f,e),n.uniform1f(p,P.progress),n.uniform1f(m,P.alpha),n.uniform1f(h,P.bandTight),n.uniform1f(g,r.posStart),n.uniform1f(_,r.posEnd),n.uniform1f(b,r.axis),n.uniform1f(x,P.waveAmount),n.uniform1f(T,P.rippleAmount),n.uniform1f(E,P.waveSpeed),n.uniform1f(D,P.brightness),n.uniform1f(O,P.swellAmount),n.uniform1f(te,P.curve),n.uniform1f(ne,P.span),n.uniform1f(k,P.center),n.uniform1f(y,F),n.uniform3f(A,P.palette.a[0],P.palette.a[1],P.palette.a[2]),n.uniform3f(re,P.palette.b[0],P.palette.b[1],P.palette.b[2]),n.uniform3f(j,P.palette.c[0],P.palette.c[1],P.palette.c[2]),n.uniform3f(M,P.palette.d[0],P.palette.d[1],P.palette.d[2]),n.drawArrays(n.TRIANGLE_STRIP,0,4),U=requestAnimationFrame(G)};return{canvas:t,setProgress:e=>{P.progress=N(e,0,1)},setAlpha:e=>{W||(P.alpha=N(e,0,1.5),P.alpha>0?U||=requestAnimationFrame(G):(cancelAnimationFrame(U),U=0,n.clearColor(0,0,0,0),n.clear(n.COLOR_BUFFER_BIT)))},setPalette:e=>{P.palette=e},setBandTight:e=>{P.bandTight=N(e,.1,200)},setDirection:e=>{P.direction=e},setWaveAmount:e=>{P.waveAmount=N(e,0,2)},setRippleAmount:e=>{P.rippleAmount=N(e,0,2)},setWaveSpeed:e=>{P.waveSpeed=N(e,0,3)},setBrightness:e=>{P.brightness=N(e,0,1.5)},setSwellAmount:e=>{P.swellAmount=N(e,0,1)},setCenter:e=>{P.center=e},setFeather:e=>{I=e,z()},getProgress:()=>P.progress,getAlpha:()=>P.alpha,destroy:()=>{W||(W=!0,cancelAnimationFrame(U),V.disconnect(),n.deleteProgram(o),n.deleteBuffer(s),n.deleteShader(i),n.deleteShader(a))}}}var E={asymmetricSwell:0,secondaryCrest:0,refraction:0,chromaticDispersion:0,noiseEdge:0,cameraSweep:0,bloom:0,sparkles:0,curlWake:0},D=`
attribute vec3 aPos;
attribute vec2 aUV;
uniform float uProgress;
uniform float uPosStart;
uniform float uPosEnd;
uniform float uBandTight;
uniform float uDirection;
uniform float uTime;
uniform float uWaveAmount;
uniform float uWaveSpeed;
uniform float uElevation;
uniform float uDistance;
uniform float uAspect;
uniform mat4  uProj;
// Idea blending amounts. 0 = base behaviour, 1 = idea fully applied.
uniform float uIdea1Asym;
uniform float uIdea2Secondary;
uniform float uIdea5Noise;
uniform float uIdea6Camera;
uniform float uIdea9Curl;
varying vec2  vUV;
varying float vZ;
varying float vD;
varying float vBand;

// 1-input hash (Inigo Quilez / Dave_Hoskins style). Cheap, no texture.
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  float axis  = mix(aUV.x, aUV.y, uDirection);
  float cross = mix(aUV.y, aUV.x, uDirection);
  float pos   = uPosStart + uProgress * (uPosEnd - uPosStart);
  float tw    = uTime * uWaveSpeed;

  // Base sine-harmonic edge wave. Same recipe as the fullscreen shader.
  float waveSine =
      sin(cross *  6.0 + tw * 1.3) * 0.020
    + sin(cross * 13.0 - tw * 0.9 + 1.4) * 0.012
    + sin(cross * 21.0 + tw * 1.7 + 2.6) * 0.006;

  // Idea 5: replace the sine harmonics with hash noise so the crest
  // line stops feeling periodic. Sampled in (cross, time) so it
  // animates rather than freezing in place. Blended via uIdea5Noise.
  float waveNoise = (hash21(vec2(cross * 7.5, tw * 0.45)) - 0.5) * 0.05;
  float waveX = mix(waveSine, waveNoise, uIdea5Noise) * uWaveAmount;

  float d = (axis - pos) - waveX;

  // Idea 1: asymmetric swell — leading face steeper, trailing wake
  // gentler. step(0, d) picks the leading side (d > 0 means we're
  // ahead of the crest), so we apply a higher tightness there and a
  // lower one in the wake.
  float kLead  = uBandTight * mix(1.0, 1.7, uIdea1Asym);
  float kTrail = uBandTight * mix(1.0, 0.55, uIdea1Asym);
  float k = mix(kTrail, kLead, step(0.0, d));
  float band = exp(-d * d * k);

  // Idea 2: secondary crest — a smaller bump trailing the primary peak
  // at d ≈ 0.12. Adds to band so both the elevation and the FS-side
  // intensity get the doubled silhouette.
  float secondary = exp(-(d - 0.12) * (d - 0.12) * uBandTight * 2.5) * 0.4;
  band += secondary * uIdea2Secondary;
  band = clamp(band, 0.0, 1.4);

  vec3 p = aPos;
  // Stretch the plane horizontally by uAspect so it always fills the
  // viewport regardless of canvas aspect; vertical stays at [-1, 1].
  p.x *= uAspect;
  p.z = band * uElevation;

  // Idea 9: curl wake — vertices behind the crest are pulled back
  // along the travel axis, mimicking the sticker peel's "the material
  // folds over itself instead of hovering" trick. exp(d*4) decays the
  // pull as we move further into the wake. Only applies for d < 0.
  float wakeMask = exp(min(d, 0.0) * 4.0) * (1.0 - step(0.0, d));
  vec2 axisDirUV = vec2(mix(1.0, 0.0, uDirection), mix(0.0, 1.0, uDirection));
  p.xy -= axisDirUV * 0.35 * wakeMask * uIdea9Curl;

  // Idea 6: camera sweep — gentle dolly that pushes the crest forward
  // when the band is in the middle of its traversal. sin(progress*PI)
  // peaks at uProgress=0.5 and is zero at the ends, so the dolly is
  // synced to the band, not the clock.
  float dolly = sin(uProgress * 3.14159) * 0.55 * uIdea6Camera;

  vec3 viewP = vec3(p.x, p.y, -uDistance + p.z + dolly);
  vUV = aUV;
  vZ = viewP.z;
  vD = d;
  vBand = band;
  gl_Position = uProj * vec4(viewP, 1.0);
}
`,O=`
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec2  vUV;
varying float vZ;
varying float vD;
varying float vBand;
uniform vec2  uRes;
uniform float uFeather; // device px faded at the canvas edges, 0 = off
uniform float uTime;
uniform float uProgress;
uniform float uAlpha;
uniform float uDirection;
uniform float uHueShift;
uniform float uBrightness;
uniform float uSwellAmount;
uniform float uAspect;
uniform float uDistance;
uniform vec3  uPalA;
uniform vec3  uPalB;
uniform vec3  uPalC;
uniform vec3  uPalD;
// FS-side idea amounts (matches uIdeaN naming used in VS for clarity).
uniform float uIdea3Refraction;
uniform float uIdea4Chromatic;
uniform float uIdea7Bloom;
uniform float uIdea8Sparkles;
// HTML-in-canvas texture support — when uUseTexture > 0, the band's
// body samples from this texture (the live page rasterised via
// drawElementImage) instead of emitting pure palette colour. The
// page swells with the mesh's z-displacement plus an N.xy-driven UV
// offset (uRefractStrength) that lenses light at the rim.
uniform sampler2D uTex;
uniform float uUseTexture;
uniform float uRefractStrength;
// MARGIN value the JS-side projection uses — needed to remap plane UV
// (which spans the overdrawn plane) into viewport UV (the un-displaced
// screen position) for the texture sample. Otherwise the page texture
// reads zoomed-in by 1/MARGIN.
uniform float uTexMargin;

#define PI 3.14159265359

vec3 pal(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
  return a + b * cos(2.0 * PI * (c * t + d));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

void main() {
  // Real screen-space normal from vZ derivatives. The 90.0 gain is the
  // same one sticker-gl.ts uses; it balances tilt sensitivity vs.
  // per-pixel noise from finite-difference normals.
  vec3 N = normalize(vec3(-dFdx(vZ) * 90.0, dFdy(vZ) * 90.0, 1.0));

  // View-space surface point (matches sticker-gl.ts's camera setup).
  vec3 surfPos = vec3((vUV.x - 0.5) * 2.0 * uAspect,
                      (0.5 - vUV.y) * 2.0,
                      vZ);
  // Fixed key light, parked off-screen up-and-to-the-left.
  vec3 lightPos = vec3(-0.4, 0.6, -uDistance + 1.6);
  vec3 L = normalize(lightPos - surfPos);
  vec3 V = normalize(-surfPos);
  vec3 H = normalize(L + V);
  vec3 R = reflect(-L, N);

  float NdotH = clamp(dot(N, H), 0.0, 1.0);
  float NdotV = clamp(dot(N, V), 0.0, 1.0);

  // Trailing wake — same dark-side glow that the flat shader uses, so
  // the band still has something behind it instead of a hard cutoff.
  float trail = clamp(0.5 - vD * 1.3, 0.0, 1.0);
  trail = pow(trail, 2.5) * 0.30;
  float intensity = max(vBand * 0.95, trail);

  float axis = mix(vUV.x, vUV.y, uDirection);
  // Edge taper driven by *screen-space* coords, not plane UV. The mesh
  // overdraws the viewport (MARGIN < 1 on the JS side), so plane-UV
  // edges sit off-screen and a UV-based fade would be invisible.
  // Sampling gl_FragCoord keeps the fade tied to actual viewport edges.
  vec2 screenUV = gl_FragCoord.xy / uRes;
  float screenCross = mix(screenUV.y, screenUV.x, uDirection);
  float vfade = smoothstep(0.0, 0.015, screenCross) * smoothstep(1.0, 0.985, screenCross);

  // Iridescence — hue driven primarily by the reflection vector (which
  // rotates as the crest rises and falls), with a slow secondary drift
  // from axis + time. This is the bit that reads as iOS-name-drop foil.
  float hueT = R.x * 1.1 + R.y * 0.7
             + axis * 0.6
             + uHueShift + uTime * 0.04;

  // Idea 4: chromatic dispersion — sample the palette at three offset
  // hues and recombine per RGB channel. Reads as a prism split on
  // edges where the normal tilts hard.
  float disp = 0.08 * uIdea4Chromatic;
  vec3 colCenter = pal(hueT,        uPalA, uPalB, uPalC, uPalD);
  vec3 colR      = pal(hueT + disp, uPalA, uPalB, uPalC, uPalD);
  vec3 colB      = pal(hueT - disp, uPalA, uPalB, uPalC, uPalD);
  vec3 colSplit  = vec3(colR.r, colCenter.g, colB.b);
  vec3 col = mix(colCenter, colSplit, uIdea4Chromatic) * uBrightness;

  float fresnel = pow(1.0 - NdotV, 3.0);
  float spec    = pow(NdotH, 64.0);

  // Idea 7: bloom (fake) — adds a wider, softer halo around the tight
  // catch-light. Real bloom would need an FBO + blur; this is the
  // cheapest 1-pass approximation that still reads as glow.
  float bloomHalo = pow(NdotH, 8.0) * uIdea7Bloom * 0.85;

  float entryFade = mix(0.2, 1.0, 4.0 * uProgress * (1.0 - uProgress));

  // Idea 3: fake refraction — when the surface tilts hard (low N.z),
  // body alpha drops so the page behind shows through. Reads as a
  // lens bending light rather than a coloured stripe. Body alpha is
  // multiplied by N.z (mapped through uIdea3Refraction).
  float refractMask = mix(1.0, N.z, uIdea3Refraction * 0.85);

  float bodyA  = intensity * vfade * uAlpha * entryFade * refractMask;
  vec3  bodyPM = col * bodyA;

  // Texture mode: read the live page (rasterised via html-in-canvas)
  // at a UV that's been offset by the screen-space normal. The
  // mesh's z displacement already foreshortens the texture over the
  // crest; this extra refraction adds glass-lens lateral bend, which
  // is what reads as "the page is actually swelling" rather than just
  // being colour-tinted. Texture sample is opaque so we override the
  // body's premultiplied colour + alpha completely.
  if (uUseTexture > 0.5) {
    // Remap plane UV → viewport UV. The plane overdraws the viewport
    // by 1/uTexMargin so the visible region only spans the central
    // strip of vUV; rescale it to span [0, 1] of the texture.
    vec2 viewportUV = (vUV - 0.5) / uTexMargin + 0.5;
    // FLIP_Y=true is set at upload (matches THREE.CanvasTexture's
    // default). With that flip, GL texture-Y=0 corresponds to the
    // page TOP. Our mesh has vUV.y=0 at the viewport top, so we
    // sample at viewportUV directly with no further inversion.
    vec2 sampleUV = viewportUV + N.xy * uRefractStrength * vBand;
    vec3 page = texture2D(uTex, clamp(sampleUV, vec2(0.0), vec2(1.0))).rgb;
    // Body composite: page texture as base everywhere; iridescent
    // band colour ADDED on top, weighted by vBand. Mixing was
    // washing out the colour against the typical white page
    // background. Additive composition keeps the page legible
    // away from the band and lets the band read as a bright
    // overlay where it passes — like a glossy iridescent strip
    // sliding across the page.
    bodyA = vfade * uAlpha;
    vec3 bandOverlay = col * vBand * 1.6;
    bodyPM = (page + bandOverlay) * bodyA;
  }

  float highMask = vBand * vfade * uAlpha * entryFade * uSwellAmount;
  vec3  highEmit = (col * fresnel * 0.55 + vec3(spec) * 1.2 + col * bloomHalo) * highMask;
  float highA    = (fresnel * 0.4 + spec * 0.9 + bloomHalo * 0.7) * highMask;

  // Idea 8: wake sparkles — tile-quantised hash noise sampled at a
  // coarse grid so the twinkle is point-like, not a uniform mist.
  // Restricted to the wake region (where trail > 0) so the body of
  // the band stays clean.
  float sGrid = 140.0;
  float sSeed = hash21(floor(vUV * sGrid + floor(uTime * 14.0)));
  float sparkle = step(0.965, sSeed) * trail * uIdea8Sparkles;
  highEmit += vec3(sparkle * 1.6) * vfade * uAlpha;
  highA    += sparkle * 1.0 * vfade * uAlpha;

  // Fade to nothing at the canvas edges, so a sweep inside a container has

  // no hard border. Off (0) when the canvas fills the viewport.

  vec2 edgeDist = min(gl_FragCoord.xy, uRes - gl_FragCoord.xy);

  float edgeFade = uFeather > 0.0 ? smoothstep(0.0, uFeather, min(edgeDist.x, edgeDist.y)) : 1.0;

  gl_FragColor = vec4(bodyPM + highEmit, clamp(bodyA + highA, 0.0, 1.0)) * edgeFade;
}
`,te=e=>Math.max(.2,Math.sqrt(4.6/Math.max(.1,e))),ne=(e,t=.2)=>{switch(e){case`ltr`:return{axis:0,posStart:-t,posEnd:1+t};case`rtl`:return{axis:0,posStart:1+t,posEnd:-t};case`ttb`:return{axis:1,posStart:-t,posEnd:1+t};case`btt`:return{axis:1,posStart:1+t,posEnd:-t}}};function k(e,t,n,r){let i=1/Math.tan(e/2);return new Float32Array([i/t,0,0,0,0,i,0,0,0,0,(r+n)/(n-r),-1,0,0,2*r*n/(n-r),0])}function A(e={}){if(typeof window>`u`)return null;let t=e.canvas??document.createElement(`canvas`),n=t.getContext(`webgl`,{alpha:!0,antialias:!0,premultipliedAlpha:!0});if(!n)return null;if(!n.getExtension(`OES_standard_derivatives`))return console.warn(`[glimm] OES_standard_derivatives unavailable — mesh sweep will lack proper lighting; falling back is the caller's responsibility`),null;let r=(e,t)=>{let r=n.createShader(e);return n.shaderSource(r,t),n.compileShader(r),n.getShaderParameter(r,n.COMPILE_STATUS)||console.error(`[glimm] mesh shader compile error:`,n.getShaderInfoLog(r)),r},i=r(n.VERTEX_SHADER,D),a=r(n.FRAGMENT_SHADER,O),o=n.createProgram();n.attachShader(o,i),n.attachShader(o,a),n.linkProgram(o),n.useProgram(o);let s=e.cols??96,c=e.rows??56,l=1,u=[],d=[],f=[];for(let e=0;e<=c;e++){let t=e/c,n=(1-t)*2-1;for(let e=0;e<=s;e++){let r=e/s,i=r*2-1;u.push(i,n,0),d.push(r,t)}}for(let e=0;e<c;e++)for(let t=0;t<s;t++){let n=e*(s+1)+t,r=n+1,i=n+(s+1),a=i+1;f.push(n,r,i,r,a,i)}let p=n.createBuffer();n.bindBuffer(n.ARRAY_BUFFER,p),n.bufferData(n.ARRAY_BUFFER,new Float32Array(u),n.STATIC_DRAW);let m=n.getAttribLocation(o,`aPos`);n.enableVertexAttribArray(m),n.vertexAttribPointer(m,3,n.FLOAT,!1,0,0);let h=n.createBuffer();n.bindBuffer(n.ARRAY_BUFFER,h),n.bufferData(n.ARRAY_BUFFER,new Float32Array(d),n.STATIC_DRAW);let g=n.getAttribLocation(o,`aUV`);n.enableVertexAttribArray(g),n.vertexAttribPointer(g,2,n.FLOAT,!1,0,0);let _=n.createBuffer();n.bindBuffer(n.ELEMENT_ARRAY_BUFFER,_),n.bufferData(n.ELEMENT_ARRAY_BUFFER,new Uint16Array(f),n.STATIC_DRAW);let y=e=>n.getUniformLocation(o,e),b=y(`uRes`),x=y(`uFeather`),S=y(`uProgress`),C=y(`uPosStart`),ee=y(`uPosEnd`),w=y(`uBandTight`),T=y(`uDirection`),A=y(`uTime`),re=y(`uAlpha`),j=y(`uHueShift`),M=y(`uWaveAmount`),N=y(`uWaveSpeed`),P=y(`uElevation`),F=y(`uBrightness`),I=y(`uSwellAmount`),L=y(`uAspect`),R=y(`uDistance`),z=y(`uProj`),B=y(`uPalA`),V=y(`uPalB`),H=y(`uPalC`),U=y(`uPalD`),W=y(`uIdea1Asym`),G=y(`uIdea2Secondary`),ie=y(`uIdea3Refraction`),K=y(`uIdea4Chromatic`),ae=y(`uIdea5Noise`),q=y(`uIdea6Camera`),J=y(`uIdea7Bloom`),Y=y(`uIdea8Sparkles`),oe=y(`uIdea9Curl`),X=y(`uTex`),Z=y(`uUseTexture`),se=y(`uRefractStrength`),ce=y(`uTexMargin`),Q=null,le=()=>Q||(Q=n.createTexture(),n.bindTexture(n.TEXTURE_2D,Q),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_S,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_T,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MIN_FILTER,n.LINEAR),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MAG_FILTER,n.LINEAR),Q),ue=3.4,de=.7;n.uniform1f(R,ue),n.enable(n.BLEND),n.blendFunc(n.ONE,n.ONE_MINUS_SRC_ALPHA);let $={progress:0,alpha:0,palette:e.palette??v(void 0),bandTight:e.bandTight??14,direction:e.direction??`ltr`,waveAmount:e.waveAmount??1,rippleAmount:e.rippleAmount??1,waveSpeed:e.waveSpeed??1,brightness:e.brightness??1,swellAmount:e.swellAmount??.9,elevation:e.elevation??.18,ideas:{...E,...e.ideas??{}},textureSource:null,useTexture:0,refractStrength:.025},fe=Math.random()*.4,pe=e.feather??`auto`,me=0,he=!1,ge=()=>{let e=Math.min(window.devicePixelRatio||1,2),n=t.getBoundingClientRect(),r=n.width>=window.innerWidth-1&&n.height>=window.innerHeight-1;he=!r,me=pe===`auto`?r?0:Math.min(24,.15*Math.min(n.width,n.height))*e:Math.max(0,pe)*e},_e=()=>{ge();let e=Math.min(window.devicePixelRatio||1,2),r=t.getBoundingClientRect(),i=Math.max(1,Math.round(r.width*e)),a=Math.max(1,Math.round(r.height*e));(t.width!==i||t.height!==a)&&(t.width=i,t.height=a,n.viewport(0,0,i,a)),l=Math.max(.01,i/Math.max(1,a));let s=k(2*Math.atan(de/ue),l,.1,10);n.useProgram(o),n.uniformMatrix4fv(z,!1,s),n.uniform1f(L,l)};_e();let ve=new ResizeObserver(_e);ve.observe(t);let ye=performance.now(),be=0,xe=()=>{let e=(performance.now()-ye)/1e3,r=ne($.direction,he?te($.bandTight):.2);if(n.clearColor(0,0,0,0),n.clear(n.COLOR_BUFFER_BIT),n.uniform2f(b,t.width,t.height),n.uniform1f(x,me),n.uniform1f(A,e),n.uniform1f(S,$.progress),n.uniform1f(re,$.alpha),n.uniform1f(w,$.bandTight),n.uniform1f(C,r.posStart),n.uniform1f(ee,r.posEnd),n.uniform1f(T,r.axis),n.uniform1f(M,$.waveAmount),n.uniform1f(N,$.waveSpeed),n.uniform1f(F,$.brightness),n.uniform1f(I,$.swellAmount),n.uniform1f(P,$.elevation),n.uniform1f(j,fe),n.uniform3f(B,$.palette.a[0],$.palette.a[1],$.palette.a[2]),n.uniform3f(V,$.palette.b[0],$.palette.b[1],$.palette.b[2]),n.uniform3f(H,$.palette.c[0],$.palette.c[1],$.palette.c[2]),n.uniform3f(U,$.palette.d[0],$.palette.d[1],$.palette.d[2]),n.uniform1f(W,$.ideas.asymmetricSwell),n.uniform1f(G,$.ideas.secondaryCrest),n.uniform1f(ie,$.ideas.refraction),n.uniform1f(K,$.ideas.chromaticDispersion),n.uniform1f(ae,$.ideas.noiseEdge),n.uniform1f(q,$.ideas.cameraSweep),n.uniform1f(J,$.ideas.bloom),n.uniform1f(Y,$.ideas.sparkles),n.uniform1f(oe,$.ideas.curlWake),$.useTexture>0&&$.textureSource){le(),n.activeTexture(n.TEXTURE0),n.bindTexture(n.TEXTURE_2D,Q);try{n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),n.texImage2D(n.TEXTURE_2D,0,n.RGBA,n.RGBA,n.UNSIGNED_BYTE,$.textureSource)}catch{}n.uniform1i(X,0),n.uniform1f(Z,1)}else n.uniform1f(Z,0);n.uniform1f(se,$.refractStrength),n.uniform1f(ce,de),n.drawElements(n.TRIANGLES,f.length,n.UNSIGNED_SHORT,0),be=requestAnimationFrame(xe)};return be=requestAnimationFrame(xe),{canvas:t,setProgress:e=>{$.progress=e},setAlpha:e=>{$.alpha=e},setPalette:e=>{$.palette=e},setBandTight:e=>{$.bandTight=e},setDirection:e=>{$.direction=e},setWaveAmount:e=>{$.waveAmount=e},setRippleAmount:e=>{$.rippleAmount=e},setWaveSpeed:e=>{$.waveSpeed=e},setBrightness:e=>{$.brightness=e},setSwellAmount:e=>{$.swellAmount=e},setFeather:e=>{pe=e,ge()},setElevation:e=>{$.elevation=e},setIdea:(e,t)=>{$.ideas={...$.ideas,[e]:t}},setIdeas:e=>{$.ideas={...e}},setTextureSource:e=>{$.textureSource=e},setUseTexture:e=>{$.useTexture=e},setRefractStrength:e=>{$.refractStrength=e},getProgress:()=>$.progress,getAlpha:()=>$.alpha,destroy:()=>{cancelAnimationFrame(be),ve.disconnect(),n.deleteProgram(o),n.deleteBuffer(p),n.deleteBuffer(h),n.deleteBuffer(_),Q&&n.deleteTexture(Q),n.deleteShader(i),n.deleteShader(a)}}}var re=`
attribute vec3 aPos;
attribute vec2 aUV;
uniform float uProgress;
uniform vec2  uAnchor;
uniform float uBulgeRadius;
uniform float uElevation;
uniform float uAspect;
uniform float uDistance;
uniform float uTravelMode;
uniform mat4  uProj;
varying vec2  vUV;
varying float vZ;
varying float vBulge;

#define PI 3.14159265359

void main() {
  // Travel mode: anchor.x linearly traverses [-0.2, 1.2] as progress
  // goes 0→1 (matches the project's sweep posStart/posEnd convention).
  // Static mode: anchor stays at uAnchor.
  vec2 anchorPos = mix(uAnchor,
                       vec2(mix(-0.2, 1.2, uProgress), uAnchor.y),
                       uTravelMode);

  // Aspect-correct radial distance from anchor in UV space. Without
  // the aspect correction the bulge would render as a vertical ellipse
  // on wide viewports; this keeps it circular.
  vec2 d = (aUV - anchorPos) * vec2(uAspect, 1.0);
  float r = length(d);

  // Envelope:
  //   Static mode: sin(p·π) grows to peak at progress=0.5 then
  //     deflates by progress=1.0 — the bulge swells in place.
  //   Travel mode: envelope stays at 1.0 — the bulge has constant
  //     amplitude as it traverses; it naturally fades in/out at the
  //     viewport edges as the anchor enters/leaves the screen.
  float envelope = mix(sin(uProgress * PI), 1.0, uTravelMode);

  // Radial profile — gaussian falloff inside the bulge. Effective
  // radius scales with envelope so the bulge visibly expands outward
  // as it grows, not just rises in place.
  float effR = max(uBulgeRadius * envelope, 0.001);
  float profile = exp(-(r * r) / (effR * effR));
  // Final bulge magnitude — combines envelope (overall height) with
  // radial profile (height at this vertex).
  float bulge = profile * envelope;

  vec3 p = aPos;
  // Stretch plane horizontally by aspect so it always fills the
  // viewport regardless of canvas dimensions.
  p.x *= uAspect;
  // Lift the vertex along +z toward the camera. The bulge centre
  // moves closest, edges stay flat. With perspective projection this
  // makes the centre's pixels expand outward, which reads as the
  // page surface "rising toward the screen" — the NameDrop feel.
  p.z = bulge * uElevation;

  vec3 viewP = vec3(p.x, p.y, -uDistance + p.z);
  vUV = aUV;
  vZ = viewP.z;
  vBulge = bulge;
  gl_Position = uProj * vec4(viewP, 1.0);
}
`,j=`
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec2  vUV;
varying float vZ;
varying float vBulge;
uniform vec2  uRes;
uniform float uTime;
uniform float uProgress;
uniform float uAlpha;
uniform float uHueShift;
uniform float uAspect;
uniform float uDistance;
uniform float uIridescence;
uniform float uRefractStrength;
uniform float uTexMargin;
uniform sampler2D uTex;
uniform float uUseTexture;
// Wipe support — when uHasSnapshot is on, uTexOld holds a frozen
// snapshot of the page as it was at sweep-start. The FS mixes
// between uTex (live, "after") and uTexOld ("before") based on
// whether the fragment's viewport X is left or right of the bulge
// anchor — producing a wipe that reveals the new page as the sweep
// crosses, instead of just showing the live page everywhere with a
// bulge on top.
uniform sampler2D uTexOld;
uniform float uHasSnapshot;
uniform vec3  uPalA;
uniform vec3  uPalB;
uniform vec3  uPalC;
uniform vec3  uPalD;

#define PI 3.14159265359

vec3 pal(float t, vec3 a, vec3 b, vec3 c, vec3 d) {
  return a + b * cos(2.0 * PI * (c * t + d));
}

void main() {
  // Real screen-space normal from z derivatives — same trick as the
  // mesh sweep and the sticker peel. The 90.0 gain matches sticker-
  // gl.ts; balances tilt sensitivity vs. per-pixel noise on the
  // bulge's flanks.
  vec3 N = normalize(vec3(-dFdx(vZ) * 90.0, dFdy(vZ) * 90.0, 1.0));

  // Plane-UV → viewport-UV remap (mesh overdraws viewport by
  // 1/uTexMargin so plane UV [0,1] covers more than just the visible
  // area; rescale to map the visible region to texture [0,1]).
  vec2 viewportUV = (vUV - 0.5) / uTexMargin + 0.5;

  // Refraction offset: sample the page at a UV shifted by the
  // surface normal. On flat plate, N.xy ≈ 0 so no shift. On bulge
  // flanks where N tilts hardest, the page lenses outward, which
  // reads as glass-like refraction at the bulge rim.
  vec2 sampleUV = viewportUV + N.xy * uRefractStrength * vBulge;
  // pageA tracks whether we have a real page texture to render.
  // When uUseTexture is 0 (host hasn't enabled it yet, or browser
  // lacks drawElementImage) we render the bulge with TRANSPARENT
  // background instead of opaque white — the source canvas's normal
  // DOM rendering shows through the GL canvas everywhere except the
  // raised bulge area. Without this guard the GL canvas paints
  // opaque white during the first 1-2 frames of every sweep (before
  // the host's pump catches up) and the page appears to flash white.
  vec3 page = vec3(0.0);
  float pageA = 0.0;
  if (uUseTexture > 0.5) {
    vec2 clampedUV = clamp(sampleUV, vec2(0.0), vec2(1.0));
    vec3 pageLive = texture2D(uTex, clampedUV).rgb;
    if (uHasSnapshot > 0.5) {
      // Wipe mode. Project the bulge's travel-mode anchor X (plane
      // UV) into viewport UV space (matching the remap above) so we
      // can compare it to viewportUV.x. The bulge centre is the
      // wipe boundary: fragments left of it have already been
      // "passed over" (show the live/new page), fragments right of
      // it haven't yet (show the snapshot/old page). A smoothstep
      // softens the boundary into a band the width of the bulge's
      // visible falloff.
      float anchorPlaneX = mix(-0.2, 1.2, uProgress);
      float anchorViewX = (anchorPlaneX - 0.5) / uTexMargin + 0.5;
      float wipeT = smoothstep(anchorViewX - 0.08, anchorViewX + 0.08, viewportUV.x);
      vec3 pageOld = texture2D(uTexOld, clampedUV).rgb;
      // wipeT = 0 left of bulge → live (new page)
      // wipeT = 1 right of bulge → snapshot (old page)
      page = mix(pageLive, pageOld, wipeT);
    } else {
      page = pageLive;
    }
    pageA = 1.0;
  }

  // View/light setup. Light parked off-screen up-and-to-the-left so
  // the bulge has a consistent specular catch on its left flank as
  // it expands.
  vec3 surfPos = vec3((vUV.x - 0.5) * 2.0 * uAspect,
                      (0.5 - vUV.y) * 2.0,
                      vZ);
  vec3 lightPos = vec3(-0.5, 0.7, -uDistance + 1.6);
  vec3 L = normalize(lightPos - surfPos);
  vec3 V = normalize(-surfPos);
  vec3 H = normalize(L + V);
  vec3 R = reflect(-L, N);

  float NdotH = clamp(dot(N, H), 0.0, 1.0);
  float NdotV = clamp(dot(N, V), 0.0, 1.0);

  // Screen-edge taper so the bulge can dissolve cleanly into the
  // viewport edges without exposing seams from the overdrawn plane.
  // Uses (1.0 - smoothstep(0.985, 1.0, x)) instead of the reversed-
  // arg smoothstep(1.0, 0.985, x): the latter is undefined behaviour
  // per the GLSL ES spec (edge0 must be < edge1) and some drivers
  // return 0 which would zero out vfade and make the shader invisible.
  vec2 screenUV = gl_FragCoord.xy / uRes;
  float vfade = smoothstep(0.0, 0.015, screenUV.x) * (1.0 - smoothstep(0.985, 1.0, screenUV.x))
              * smoothstep(0.0, 0.015, screenUV.y) * (1.0 - smoothstep(0.985, 1.0, screenUV.y));

  // Iridescent palette — hue driven primarily by the reflection
  // vector (rotates with normal tilt) plus a slow time/spatial
  // drift. This is what reads as NameDrop's foil shimmer.
  float hueT = R.x * 1.4 + R.y * 0.9
             + viewportUV.x * 0.3 + viewportUV.y * 0.2
             + uHueShift + uTime * 0.06;
  vec3 iri = pal(hueT, uPalA, uPalB, uPalC, uPalD);

  // Bulge surface highlights — Fresnel rim catches the bulge's
  // silhouette; tight specular gives a glass catch-light on the
  // crest. Both gated by vBulge so the flat plate stays clean.
  float fresnel = pow(1.0 - NdotV, 3.0) * vBulge;
  float spec    = pow(NdotH, 96.0) * vBulge;

  // Chromatic dispersion at the bulge edges — sample the palette
  // at three offset hues per RGB channel where the normal tilts
  // hard. Gives the rim a prismatic split, the NameDrop touch that
  // separates it from a generic radial gradient.
  float dispersion = (1.0 - NdotV) * vBulge * 0.06;
  vec3 iriR = pal(hueT + dispersion, uPalA, uPalB, uPalC, uPalD);
  vec3 iriB = pal(hueT - dispersion, uPalA, uPalB, uPalC, uPalD);
  vec3 iriSplit = vec3(iriR.r, iri.g, iriB.b);

  // Composite. Two modes:
  //   uUseTexture=1 (pageA=1): page covers viewport opaquely; bulge
  //     warps it visually + iridescent shimmer overlays the bulge.
  //   uUseTexture=0 (pageA=0): GL stays transparent except for the
  //     bulge area — the source canvas's normal DOM rendering shows
  //     through everywhere else.
  //
  // bodyA controls the GL canvas's opacity at this fragment. In
  // texture mode it's fully opaque (we *are* the page). Outside
  // texture mode it follows vBulge so flat areas read transparent.
  float bulgePresence = clamp(vBulge * 1.4, 0.0, 1.0);
  float bodyA = pageA + (1.0 - pageA) * bulgePresence;
  // bodyRgb is the page texture in texture mode; in fallback mode
  // it's just the iridescent palette colour weighted by vBulge so
  // the bulge area has *something* to show even with no texture.
  vec3 bodyRgb = page + (1.0 - pageA) * iri * vBulge;

  vec3 iriOverlay = iriSplit * vBulge * uIridescence * 0.55;
  vec3 highlights = iri * fresnel * 0.6 + vec3(spec) * 1.3;
  vec3 col = bodyRgb + iriOverlay + highlights * uIridescence;

  // Same reversed-arg avoidance as vfade above — entryFade ramps in
  // over progress 0..0.05, then out over 0.95..1.0.
  float entryFade = smoothstep(0.0, 0.05, uProgress) * (1.0 - smoothstep(0.95, 1.0, uProgress));
  float alpha = bodyA * vfade * uAlpha * entryFade;

  // Premultiplied alpha output (matches the project's blendFunc:
  // ONE, ONE_MINUS_SRC_ALPHA).
  gl_FragColor = vec4(col * alpha, alpha);
}
`;function M(e,t,n,r){let i=1/Math.tan(e/2);return new Float32Array([i/t,0,0,0,0,i,0,0,0,0,(r+n)/(n-r),-1,0,0,2*r*n/(n-r),0])}function N(e={}){if(typeof window>`u`)return null;let t=e.canvas??document.createElement(`canvas`),n=t.getContext(`webgl`,{alpha:!0,antialias:!0,premultipliedAlpha:!0});if(!n)return null;if(!n.getExtension(`OES_standard_derivatives`))return console.warn(`[glimm/namedrop] OES_standard_derivatives unavailable — bulge lighting will be missing`),null;let r=(e,t)=>{let r=n.createShader(e);return n.shaderSource(r,t),n.compileShader(r),n.getShaderParameter(r,n.COMPILE_STATUS)||console.error(`[glimm/namedrop] shader compile error:`,n.getShaderInfoLog(r)),r},i=r(n.VERTEX_SHADER,re),a=r(n.FRAGMENT_SHADER,j),o=n.createProgram();if(n.attachShader(o,i),n.attachShader(o,a),n.linkProgram(o),n.useProgram(o),!n.getProgramParameter(o,n.LINK_STATUS))return console.error(`[glimm/namedrop] program link error:`,n.getProgramInfoLog(o)),null;console.log(`[glimm/namedrop] shader created, canvas:`,t.width,`x`,t.height);let s=e.cols??96,c=e.rows??56,l=[],u=[],d=[];for(let e=0;e<=c;e++){let t=e/c,n=(1-t)*2-1;for(let e=0;e<=s;e++){let r=e/s,i=r*2-1;l.push(i,n,0),u.push(r,t)}}for(let e=0;e<c;e++)for(let t=0;t<s;t++){let n=e*(s+1)+t,r=n+1,i=n+(s+1),a=i+1;d.push(n,r,i,r,a,i)}let f=n.createBuffer();n.bindBuffer(n.ARRAY_BUFFER,f),n.bufferData(n.ARRAY_BUFFER,new Float32Array(l),n.STATIC_DRAW);let p=n.getAttribLocation(o,`aPos`);n.enableVertexAttribArray(p),n.vertexAttribPointer(p,3,n.FLOAT,!1,0,0);let m=n.createBuffer();n.bindBuffer(n.ARRAY_BUFFER,m),n.bufferData(n.ARRAY_BUFFER,new Float32Array(u),n.STATIC_DRAW);let h=n.getAttribLocation(o,`aUV`);n.enableVertexAttribArray(h),n.vertexAttribPointer(h,2,n.FLOAT,!1,0,0);let g=n.createBuffer();n.bindBuffer(n.ELEMENT_ARRAY_BUFFER,g),n.bufferData(n.ELEMENT_ARRAY_BUFFER,new Uint16Array(d),n.STATIC_DRAW);let _=e=>n.getUniformLocation(o,e),y=_(`uRes`),b=_(`uTime`),x=_(`uProgress`),S=_(`uAlpha`),C=_(`uHueShift`),ee=_(`uAspect`),w=_(`uDistance`),T=_(`uAnchor`),E=_(`uBulgeRadius`),D=_(`uElevation`),O=_(`uIridescence`),te=_(`uRefractStrength`),ne=_(`uTravelMode`),k=_(`uTexMargin`),A=_(`uTex`),N=_(`uUseTexture`),P=_(`uTexOld`),F=_(`uHasSnapshot`),I=_(`uProj`),L=_(`uPalA`),R=_(`uPalB`),z=_(`uPalC`),B=_(`uPalD`),V=3.4,H=.7,U=null,W=()=>U||(U=n.createTexture(),n.bindTexture(n.TEXTURE_2D,U),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_S,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_T,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MIN_FILTER,n.LINEAR),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MAG_FILTER,n.LINEAR),U),G=null,ie=()=>G||(G=n.createTexture(),n.bindTexture(n.TEXTURE_2D,G),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_S,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_WRAP_T,n.CLAMP_TO_EDGE),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MIN_FILTER,n.LINEAR),n.texParameteri(n.TEXTURE_2D,n.TEXTURE_MAG_FILTER,n.LINEAR),G);n.uniform1f(w,V),n.uniform1f(k,H),n.enable(n.BLEND),n.blendFunc(n.ONE,n.ONE_MINUS_SRC_ALPHA);let K={progress:0,alpha:0,palette:e.palette??v(void 0),anchor:e.anchor??[.5,.5],bulgeRadius:e.bulgeRadius??.55,elevation:e.elevation??.32,iridescence:e.iridescence??1,refractStrength:e.refractStrength??.04,travelMode:e.travelMode??0,direction:e.direction??`ltr`,bandTight:e.bandTight??14,waveAmount:1,rippleAmount:1,waveSpeed:1,brightness:1,swellAmount:1,textureSource:null,useTexture:0,snapshotSource:null},ae=Math.random()*.4,q=1,J=()=>{let e=Math.min(window.devicePixelRatio||1,2),r=t.getBoundingClientRect(),i=Math.max(1,Math.round(r.width*e)),a=Math.max(1,Math.round(r.height*e));(t.width!==i||t.height!==a)&&(t.width=i,t.height=a,n.viewport(0,0,i,a)),q=Math.max(.01,i/Math.max(1,a));let s=M(2*Math.atan(H/V),q,.1,10);n.useProgram(o),n.uniformMatrix4fv(I,!1,s),n.uniform1f(ee,q)};J();let Y=new ResizeObserver(J);Y.observe(t);let oe=performance.now(),X=0,Z=!1,se=()=>{let e=(performance.now()-oe)/1e3;if(!Z&&K.alpha>.001&&(Z=!0,console.log(`[glimm/namedrop] first active frame — alpha:`,K.alpha.toFixed(3),`progress:`,K.progress.toFixed(3),`useTexture:`,K.useTexture,`textureSource:`,K.textureSource?`set`:`null`)),n.clearColor(0,0,0,0),n.clear(n.COLOR_BUFFER_BIT),n.uniform2f(y,t.width,t.height),n.uniform1f(b,e),n.uniform1f(x,K.progress),n.uniform1f(S,K.alpha),n.uniform1f(C,ae),n.uniform2f(T,K.anchor[0],K.anchor[1]),n.uniform1f(E,K.bulgeRadius),n.uniform1f(D,K.elevation),n.uniform1f(O,K.iridescence),n.uniform1f(te,K.refractStrength),n.uniform1f(ne,K.travelMode),n.uniform3f(L,K.palette.a[0],K.palette.a[1],K.palette.a[2]),n.uniform3f(R,K.palette.b[0],K.palette.b[1],K.palette.b[2]),n.uniform3f(z,K.palette.c[0],K.palette.c[1],K.palette.c[2]),n.uniform3f(B,K.palette.d[0],K.palette.d[1],K.palette.d[2]),K.useTexture>0&&K.textureSource){W(),n.activeTexture(n.TEXTURE0),n.bindTexture(n.TEXTURE_2D,U);try{n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),n.texImage2D(n.TEXTURE_2D,0,n.RGBA,n.RGBA,n.UNSIGNED_BYTE,K.textureSource)}catch{}n.uniform1i(A,0),n.uniform1f(N,1)}else n.uniform1f(N,0);if(K.snapshotSource){ie(),n.activeTexture(n.TEXTURE1),n.bindTexture(n.TEXTURE_2D,G);try{n.pixelStorei(n.UNPACK_PREMULTIPLY_ALPHA_WEBGL,!1),n.pixelStorei(n.UNPACK_FLIP_Y_WEBGL,!1),n.texImage2D(n.TEXTURE_2D,0,n.RGBA,n.RGBA,n.UNSIGNED_BYTE,K.snapshotSource)}catch{}n.uniform1i(P,1),n.uniform1f(F,1)}else n.uniform1f(F,0);n.drawElements(n.TRIANGLES,d.length,n.UNSIGNED_SHORT,0),X=requestAnimationFrame(se)};return X=requestAnimationFrame(se),{canvas:t,setProgress:e=>{K.progress=e},setAlpha:e=>{K.alpha=e},setPalette:e=>{K.palette=e},setBandTight:e=>{K.bandTight=e},setDirection:e=>{K.direction=e},setWaveAmount:e=>{K.waveAmount=e},setRippleAmount:e=>{K.rippleAmount=e},setWaveSpeed:e=>{K.waveSpeed=e},setBrightness:e=>{K.brightness=e},setSwellAmount:e=>{K.swellAmount=e},setAnchor:(e,t)=>{K.anchor=[e,t]},setBulgeRadius:e=>{K.bulgeRadius=e},setElevation:e=>{K.elevation=e},setIridescence:e=>{K.iridescence=e},setRefractStrength:e=>{K.refractStrength=e},setTravelMode:e=>{K.travelMode=e},setTextureSource:e=>{K.textureSource=e},setUseTexture:e=>{K.useTexture=e},setSnapshotSource:e=>{K.snapshotSource=e},getProgress:()=>K.progress,getAlpha:()=>K.alpha,destroy:()=>{cancelAnimationFrame(X),Y.disconnect(),n.deleteProgram(o),n.deleteBuffer(f),n.deleteBuffer(m),n.deleteBuffer(g),U&&n.deleteTexture(U),G&&n.deleteTexture(G),n.deleteShader(i),n.deleteShader(a)}}}function P(e,t,n,r){let i=t=>3*(1-t)*(1-t)*t*e+3*(1-t)*t*t*n+t*t*t,a=e=>3*(1-e)*(1-e)*e*t+3*(1-e)*e*e*r+e*e*e,o=t=>3*(1-4*t+3*t*t)*e+3*(2*t-3*t*t)*n+3*t*t;return e=>{if(e<=0)return 0;if(e>=1)return 1;let t=e;for(let n=0;n<8;n++){let n=i(t)-e;if(Math.abs(n)<1e-6)break;let r=o(t);if(Math.abs(r)<1e-6)break;t-=n/r}return a(t)}}var F={linear:e=>e,easeOutQuart:e=>1-(1-e)**4,easeOutCubic:e=>1-(1-e)**3,easeInCubic:e=>e*e*e,easeInOutCubic:e=>e<.5?4*e*e*e:1-(-2*e+2)**3/2,easeOutExpo:e=>e===1?1:1-2**(-10*e),easeInOutQuint:e=>e<.5?16*e*e*e*e*e:1-(-2*e+2)**5/2,snap:P(1,0,.35,.95),ease:P(.25,.1,.25,1),back:P(.175,.885,.32,1.1)},I=e=>e?typeof e==`function`?e:F[e]:F.easeOutQuart,L=e=>1-(1-e)**4,R=e=>e<.5?4*e*e*e:1-(-2*e+2)**3/2;function z(e,t={}){let n=B(t.sweepMs,1100,0),r=B(t.outroMs,220,0),i=B(t.midpoint,.56,0,1),a=I(t.easing??`ease`)??L,o=B(t.peakAlpha,1,0,1.5);t.palette&&e.setPalette(v(t.palette)),t.bandTight!==void 0&&e.setBandTight(t.bandTight),t.direction&&e.setDirection(t.direction),t.waveAmount!==void 0&&e.setWaveAmount(t.waveAmount),t.rippleAmount!==void 0&&e.setRippleAmount(t.rippleAmount),t.waveSpeed!==void 0&&e.setWaveSpeed(t.waveSpeed),t.brightness!==void 0&&e.setBrightness(t.brightness),t.swellAmount!==void 0&&e.setSwellAmount(t.swellAmount);let s=!1,c=0,l,u,d,f,p=new Promise(e=>{f=e}),m=new Promise(e=>{u=e}),h=new Promise(e=>{d=e}),g=(e,t)=>new Promise((n,r)=>{l=n;let i=performance.now(),a=()=>{if(s)n();else try{let r=e===0?1:Math.min(1,(performance.now()-i)/e);t(r),s||r===1?n():c=requestAnimationFrame(a)}catch(e){r(e)}};c=requestAnimationFrame(a)});return(async()=>{let c=e.getProgress(),l=c>=.999?0:Math.max(0,Math.min(1,c));e.setAlpha(o),e.setProgress(l);let f=1-l,m=Math.max(80,n*f),h=!1,_=Promise.resolve(),v=()=>{h=!0,_=Promise.resolve().then(()=>{if(!s)return t.onMidpoint?.()}).then(()=>{}),_.then(u,e=>{console.error(`[glimm] midpoint callback failed:`,e),u()})};await g(m,t=>{let n=B(a(t),t,0,1),r=l+f*n;e.setProgress(r),!h&&r>=i&&v()}),!s&&(h||v(),await Promise.race([_.catch(()=>{}),p]),!s&&(await g(r,t=>e.setAlpha(o*(1-R(t)))),!s&&(e.setProgress(0),t.onComplete?.(),d())))})().catch(t=>{console.error(`[glimm] sweep callback failed:`,t),s||(e.setAlpha(0),e.setProgress(0))}).finally(()=>{u(),d()}),{midpoint:m,done:h,cancel:()=>{s=!0,cancelAnimationFrame(c),l?.(),f(),u(),d()}}}function B(e,t,n,r=1/0){return Number.isFinite(e)?Math.max(n,Math.min(r,e)):t}export{u as ACCENTS,d as ACCENT_ORDER,F as EASINGS,_ as PALETTES,g as accentChain,h as accentPair,A as createMeshShader,N as createNamedropShader,T as createShader,P as cubicBezier,o as hexToRgb,a as oklchToRgb,z as playSweep,I as resolveEasing,v as resolvePalette,i as rgbToOklch,x as shuffleAccentPalette};