/* Paint engine: repaints any picture as thick, lit brushstrokes.
   planStrokes(sourceCanvas) decides the strokes; Painter lays them down and lights the ridges. */
const VS_STROKE=`#version 300 es
in vec2 q;in vec4 a;in vec4 b;in vec4 c;uniform vec2 res;out vec2 uv;out vec4 col;out vec2 k;
void main(){vec2 p=vec2(q.x*a.w,q.y*b.x*1.9);float s=sin(a.z),o=cos(a.z);
vec2 w=a.xy+vec2(p.x*o-p.y*s,p.x*s+p.y*o);uv=vec2(q.x+.5,q.y*3.8);col=c;k=b.yz;
gl_Position=vec4(w.x/res.x*2.-1.,1.-w.y/res.y*2.,0,1);}`;
const NOISE=`float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}`;
const FS_STROKE=`#version 300 es
precision highp float;in vec2 uv;in vec4 col;in vec2 k;uniform float pass;out vec4 o;${NOISE}
void main(){float u=uv.x,t=u*2.-1.,v=uv.y-k.x*(t*t-.4);
float n=ns(vec2(v*5.+k.y*91.,u*2.+k.y*37.)),f=ns(vec2(v*15.+k.y*17.,u*3.5+k.y*53.));
float e=1.-smoothstep(.62,1.,abs(v)+.35*(n-.5));
e*=smoothstep(0.,.14,u+.12*(n-.5))*(1.-smoothstep(.7,1.,u+.4*(f-.5)));
float al=smoothstep(.22,.5,e)*col.a;if(al<.01)discard;
if(pass<.5){vec3 c=col.rgb*(.88+.24*f)+(n-.5)*.05;o=vec4(c,al);}
else{float h=.22+.42*f+.2*n+.22*smoothstep(.45,.8,abs(v))+.16*smoothstep(.6,.95,u);o=vec4(vec3(h),al);}}`;
const VS_FULL=`#version 300 es
in vec2 q;out vec2 uv;void main(){uv=q+.5;gl_Position=vec4(q*2.,0,1);}`;
const FS_LIGHT=`#version 300 es
precision highp float;in vec2 uv;uniform sampler2D C,H;uniform vec2 res,light;out vec4 o;
float h(vec2 d){vec2 p=uv+d/res;vec2 g=p*res;return texture(H,p).r+.035*sin(g.x*2.1)*sin(g.y*2.1);}
void main(){float r=1.2;vec2 d=vec2(h(vec2(-r,0))-h(vec2(r,0)),h(vec2(0,-r))-h(vec2(0,r)));
vec3 N=normalize(vec3(d*2.3,1.)),L=normalize(vec3(light,1.05));
float df=max(dot(N,L),0.)/L.z,sp=pow(max(dot(N,normalize(L+vec3(0,0,1))),0.),46.);
float flat_=pow(max(dot(vec3(0,0,1),normalize(L+vec3(0,0,1))),0.),46.);
vec3 c=texture(C,uv).rgb;c=c*(.34+.66*df)+max(sp-flat_,0.)*.24;o=vec4(c,1);}`;
class Painter{
  constructor(cv){
    const g=this.g=cv.getContext('webgl2',{antialias:false,preserveDrawingBuffer:true,alpha:false});
    if(!g)throw Error('no webgl2');this.cv=cv;this.light=[-.5,.6];
    const mk=(v,f)=>{const p=g.createProgram();for(const[t,s]of[[g.VERTEX_SHADER,v],[g.FRAGMENT_SHADER,f]]){const x=g.createShader(t);g.shaderSource(x,s);g.compileShader(x);if(!g.getShaderParameter(x,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(x));g.attachShader(p,x)}
      ['q','a','b','c'].forEach((n,i)=>g.bindAttribLocation(p,i,n));g.linkProgram(p);return p};
    this.ps=mk(VS_STROKE,FS_STROKE);this.pl=mk(VS_FULL,FS_LIGHT);
    const qb=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,qb);g.bufferData(g.ARRAY_BUFFER,new Float32Array([-.5,-.5,.5,-.5,-.5,.5,.5,.5]),g.STATIC_DRAW);
    g.enableVertexAttribArray(0);g.vertexAttribPointer(0,2,g.FLOAT,false,0,0);this.ib=g.createBuffer();
  }
  size(w,h,ground=[1,1,1]){
    const g=this.g;this.cv.width=w;this.cv.height=h;(this.t||[]).forEach(t=>{g.deleteTexture(t.x);g.deleteFramebuffer(t.f)});
    this.t=[ground,[.3,.3,.3]].map(c=>{const x=g.createTexture(),f=g.createFramebuffer();g.bindTexture(g.TEXTURE_2D,x);g.texImage2D(g.TEXTURE_2D,0,g.RGBA,w,h,0,g.RGBA,g.UNSIGNED_BYTE,null);
      for(const[k,v]of[[g.TEXTURE_MIN_FILTER,g.LINEAR],[g.TEXTURE_MAG_FILTER,g.LINEAR],[g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE],[g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE]])g.texParameteri(g.TEXTURE_2D,k,v);
      g.bindFramebuffer(g.FRAMEBUFFER,f);g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,x,0);g.clearColor(...c,1);g.clear(g.COLOR_BUFFER_BIT);return{x,f}});
  }
  strokes(arr){ // 12 floats a stroke: x y angle length, width bend seed 0, r g b a
    const g=this.g,n=arr.length/12;if(!n)return;g.useProgram(this.ps);g.viewport(0,0,this.cv.width,this.cv.height);
    g.uniform2f(g.getUniformLocation(this.ps,'res'),this.cv.width,this.cv.height);
    g.bindBuffer(g.ARRAY_BUFFER,this.ib);g.bufferData(g.ARRAY_BUFFER,arr,g.DYNAMIC_DRAW);
    for(let i=0;i<3;i++){g.enableVertexAttribArray(i+1);g.vertexAttribPointer(i+1,4,g.FLOAT,false,48,i*16);g.vertexAttribDivisor(i+1,1)}
    g.enable(g.BLEND);g.blendFuncSeparate(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA,g.ONE,g.ONE);
    this.t.forEach((t,i)=>{g.bindFramebuffer(g.FRAMEBUFFER,t.f);g.uniform1f(g.getUniformLocation(this.ps,'pass'),i);g.drawArraysInstanced(g.TRIANGLE_STRIP,0,4,n)});g.disable(g.BLEND);
  }
  show(){
    const g=this.g,p=this.pl;g.bindFramebuffer(g.FRAMEBUFFER,null);g.viewport(0,0,this.cv.width,this.cv.height);g.useProgram(p);
    for(let i=1;i<4;i++)g.disableVertexAttribArray(i);
    this.t.forEach((t,i)=>{g.activeTexture(g.TEXTURE0+i);g.bindTexture(g.TEXTURE_2D,t.x);g.uniform1i(g.getUniformLocation(p,'CH'[i]),i)});g.activeTexture(g.TEXTURE0);
    g.uniform2f(g.getUniformLocation(p,'res'),this.cv.width,this.cv.height);g.uniform2f(g.getUniformLocation(p,'light'),...this.light);g.drawArrays(g.TRIANGLE_STRIP,0,4);
  }
}
function boxBlur(s,w,h,r){let d=new Float32Array(s.length);for(let k=0;k<2;k++){
  for(let y=0;y<h;y++){let t=0;for(let x=-r;x<=r;x++)t+=s[y*w+Math.min(w-1,Math.max(0,x))];for(let x=0;x<w;x++){d[y*w+x]=t/(2*r+1);t+=s[y*w+Math.min(w-1,x+r+1)]-s[y*w+Math.max(0,x-r)]}}
  for(let x=0;x<w;x++){let t=0;for(let y=-r;y<=r;y++)t+=d[Math.min(h-1,Math.max(0,y))*w+x];for(let y=0;y<h;y++){s[y*w+x]=t/(2*r+1);t+=d[Math.min(h-1,y+r+1)*w+x]-d[Math.max(0,y-r)*w+x]}}}return s}
function planStrokes(src,{sizes=[.13,.06,.03,.016],detail=[0,0,.05,.12],unit=Math.min(src.width,src.height),jitter=.05}={}){
  const W=src.width,H=src.height,px=src.getContext('2d').getImageData(0,0,W,H).data,q=4,w=Math.ceil(W/q),h=Math.ceil(H/q);
  let L=new Float32Array(w*h);const R=new Float32Array(w*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(Math.min(H-1,y*q)*W+Math.min(W-1,x*q))*4;L[y*w+x]=(px[i]*.35+px[i+1]*.5+px[i+2]*.15)/255;R[y*w+x]=px[i]/255}
  boxBlur(L,w,h,1);const A=new Float32Array(w*h),B=new Float32Array(w*h),C=new Float32Array(w*h),D=new Float32Array(w*h);
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x,gx=L[i+1]-L[i-1],gy=L[i+w]-L[i-w];A[i]=gx*gx;B[i]=gy*gy;C[i]=gx*gy;D[i]=Math.hypot(gx,gy)+Math.abs(R[i+1]-R[i-1])*.4+Math.abs(R[i+w]-R[i-w])*.4}
  for(const a of[A,B,C])boxBlur(a,w,h,3);boxBlur(D,w,h,2);
  const rnd=Math.random,at=(x,y)=>(Math.min(H-1,Math.max(0,y|0))*W+Math.min(W-1,Math.max(0,x|0)))*4;
  return sizes.map((s,l)=>{const sw=s*unit,st=sw*.52,out=[];
    for(let y=0;y<H+st;y+=st)for(let x=0;x<W+st;x+=st){
      const X=x+(rnd()-.5)*st*1.4,Y=y+(rnd()-.5)*st*1.4,i=Math.min(h-1,Math.max(0,Y/q|0))*w+Math.min(w-1,Math.max(0,X/q|0));
      if(D[i]<detail[l])continue;
      const e=A[i]+B[i];let t=e>1e-4?.5*Math.atan2(2*C[i],A[i]-B[i])+Math.PI/2:.5+Math.sin(X/unit*2.6+1)*.7+Math.cos(Y/unit*3.1)*.7;
      t+=(rnd()-.5)*.3+(rnd()<.5?Math.PI:0);
      const p=at(X,Y),r=px[p],g=px[p+1],b=px[p+2],dx=Math.cos(t),dy=Math.sin(t);
      const run=m=>{let n=0;for(;n<sw*2.4;n+=sw*.25){const z=at(X+dx*n*m,Y+dy*n*m);if(Math.abs(px[z]-r)+Math.abs(px[z+1]-g)+Math.abs(px[z+2]-b)>(l<2?150:90))break}return n};
      const f=run(1),k=run(-1),len=Math.max(sw*1.1,f+k),o=(f-k)/2,j=(rnd()-.5)*jitter*2,c=(rnd()-.5)*jitter;
      out.push({k:X/W+rnd()*.25,v:[X+dx*o,Y+dy*o,t,len*1.12,sw*(.8+rnd()*.4),(rnd()-.5)*.7,rnd(),0,r/255+j+c,g/255+j,b/255+j-c,1]})}
    out.sort((a,b)=>a.k-b.k);const F=new Float32Array(out.length*12);out.forEach((o,i)=>F.set(o.v,i*12));return F})}
/* one open blossom, seen from the front */
function blossom(c,x,y,r,cols,heart,seed=1){
  let s=seed*9301;const rn=()=>(s=(s*9301+49297)%233280)/233280;c.save();c.translate(x,y);
  [[1,9],[.8,8],[.58,7],[.36,5]].forEach(([k,n],ri)=>{const off=rn()*6;for(let i=0;i<n;i++){
    c.save();c.rotate(off+i/n*Math.PI*2+(rn()-.5)*.25);const R=r*k*(.88+rn()*.24),w=R*(.36+rn()*.1);
    const g=c.createLinearGradient(0,0,R,0);g.addColorStop(0,cols[0]);g.addColorStop(.5,cols[1+(rn()*2|0)]);g.addColorStop(1,cols[3]);
    c.beginPath();c.moveTo(0,0);c.bezierCurveTo(R*.3,-w*1.2,R*.95,-w*1.15,R,-w*.1);c.bezierCurveTo(R*1.02,w*.9,R*.4,w*1.2,0,0);
    c.fillStyle=g;c.fill();c.strokeStyle=cols[0];c.globalAlpha=.55;c.lineWidth=r*.022;c.stroke();c.restore()}});
  for(let i=0;i<26;i++){const a=rn()*6.3,d=r*.17*Math.sqrt(rn());c.fillStyle=heart[i%heart.length];c.beginPath();c.arc(Math.cos(a)*d,Math.sin(a)*d,r*.035,0,7);c.fill()}c.restore()}
function leaf(c,x,y,r,a,c1,c2){c.save();c.translate(x,y);c.rotate(a);const g=c.createLinearGradient(0,-r*.3,0,r*.3);g.addColorStop(0,c2);g.addColorStop(.5,c1);g.addColorStop(1,c1);
  c.fillStyle=g;c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(r*.5,-r*.42,r,0);c.quadraticCurveTo(r*.5,r*.42,0,0);c.fill();c.strokeStyle=c2;c.lineWidth=r*.025;c.beginPath();c.moveTo(0,0);c.lineTo(r*.94,0);c.stroke();c.restore()}
