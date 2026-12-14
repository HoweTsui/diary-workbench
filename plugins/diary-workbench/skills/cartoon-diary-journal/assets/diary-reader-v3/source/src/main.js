import * as T from 'three';
import {index as contentsIndex} from './books.js';
import {makeBook,last,H} from './binding.js';
import {onSpread,requestedSpread,neighbor,hitPage,visit} from './reader.js';
import {dragFraction,shouldCompleteDrag,isPointerOverBook} from './drag.js';
const $=s=>document.querySelector(s), canvas=$('#book-scene');
const renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
const scene=new T.Scene(),camera=new T.PerspectiveCamera(15,1,.1,30);
const root=new T.Group();
scene.add(root,new T.HemisphereLight(0xffffff,0xd0d0d0,1.45));
const key=new T.DirectionalLight(0xffffff,2.1);key.position.set(-3,5,4);
const rim=new T.DirectionalLight(0xf5f5f5,1.4);rim.position.set(4,-1,2);
scene.add(key,rim);
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const clamp=T.MathUtils.clamp,book=makeBook(root,request);
let current=requestedSpread(),target=current,animation=null,drag=null,corner=0,raf=0;
const ray=new T.Raycaster();
let w,h,narrow,scale;
function resize(){
  w=canvas.clientWidth;h=canvas.clientHeight;
  if(!w||!h)return;
  narrow=w<660&&w/h<1.22;
  renderer.setPixelRatio(Math.min(2,devicePixelRatio,Math.sqrt(3400000/(w*h))));
  renderer.setSize(w,h,false);camera.aspect=w/h;
  request();
}
function request(){if(!raf&&!document.hidden)raf=requestAnimationFrame(frame)}
function frame(now){
  raf=0;if(!w||!h)return;
  if(animation){
    const t=motion.matches?1:clamp((now-animation.start)/animation.duration,0,1);
    animation.amount=T.MathUtils.lerp(animation.from,animation.end,t*t*(3-2*t));
    if(t>=1){
      current=animation.end?animation.to:current;
      animation=null;corner=0;
      if(current!==target)settle(target,true);
      else onSpread(current);
    }else request();
  }
  const turn=animation||drag;
  const amount=turn?.amount||0;
  const dest=amount?turn.to:current;
  const n=Math.min(current,dest),next=Math.max(current,dest);
  const phase=dest<current?1-amount:amount;
  const blend=(1-Math.cos(Math.PI*phase))/2;
  const first=n===0?1-blend:0,end=n===last?1:next===last?blend:0;
  const single=first+end;
  scale=Math.min(h/(1.59+.045*single*Math.abs(Math.sin(Math.PI*phase))),w/(narrow?1.21:2.32-single*1.1));
  const offset=narrow?1-2*end:first-end;
  root.position.set(-offset*.495,0,0);
  root.rotation.set(-.074-.076*single+(.073+.068*single)*Math.abs(Math.sin(phase*Math.PI)),-.115*(first-end),-.025*(first-end));
  camera.position.z=13;
  camera.fov=2*Math.atan(h/(2*scale*13))*180/Math.PI;
  camera.updateProjectionMatrix();
  const state=book.draw(n,phase,next,corner,scale*renderer.getPixelRatio(),narrow);
  canvas.dataset.settled=String(!animation&&!drag&&!state.loading);
  canvas.dataset.workbenchTextures=state.loading?'loading':'ready';
  canvas.dataset.workbenchResident=state.count;
  const msg=state.failed?'图片暂时无法读取，请稍后刷新。':'';
  if($('#render-note').textContent!==msg)$('#render-note').textContent=msg;
  renderer.render(scene,camera);
}
// While scrubbing, finish just one sheet and sample the latest destination.
// Never decode the hundreds of intermediate pages of a long jump.
function settle(to,fast=false,held=null){
  target=clamp(to,0,last);
  if(animation){if(fast)animation.duration=Math.min(animation.duration,230);return}
  const from=held?.amount||0;
  let dest=held?.to??target;
  if(Math.abs(current-dest)===last)dest=dest===last?last-1:1;
  const end=target===current?0:1;
  if(motion.matches||dest===current||Math.abs(end-from)<.001){
    current=target;corner=0;onSpread(current);
  }else{
    const cover=[current,dest].some(x=>x===0||x===last);
    const duration=(fast?220:cover?740:540)*Math.sqrt(Math.abs(end-from));
    animation={to:dest,start:performance.now(),duration,from,amount:from,end};
  }
  request();
}
function step(dir){
  if(!drag)settle(neighbor(target,dir));
}
function linkAt(e){
  if(animation||drag||current<1||current>contentsIndex.offset)return;
  ray.setFromCamera({x:e.offsetX/w*2-1,y:1-e.offsetY/h*2},camera);
  const point=book.pick(ray);
  if(point)return hitPage(current,...point);
}
$('#next-page').onclick=()=>step(1);
$('#previous-page').onclick=()=>step(-1);
window.addEventListener('keydown',e=>{
  if(e.metaKey||e.altKey||e.ctrlKey||e.shiftKey||document.querySelector('dialog[open]')||e.target.matches('input,select,textarea'))return;
  if(['ArrowRight','ArrowLeft','Home','End'].includes(e.key)){
    e.preventDefault();
    if(e.key==='Home'||e.key==='End'){drag=null;settle(e.key==='Home'?0:last,true)}
    else step(e.key==='ArrowRight'?1:-1);
  }
});
canvas.addEventListener('pointerdown',e=>{
  if(animation||drag||!e.isPrimary||e.button!==0)return;
  const x=e.offsetX,y=e.offsetY;
  if(!isPointerOverBook({sheet:narrow?0:target,maxSheet:last,pointerX:x,pointerY:y,centerX:w/2,centerY:h/2,pageWidth:scale*1.07,pageHeight:scale*(H+.08)}))return;
  drag={link:linkAt(e),id:e.pointerId,x:e.clientX,y:e.clientY,time:performance.now(),tap:target===0?1:target===last?-1:x<w/2?-1:1};
  corner=clamp((y/h-.5)*2,-1,1);
  canvas.setPointerCapture(e.pointerId);
});
canvas.addEventListener('pointermove',e=>{
  if(!drag){if(e.pointerType==='mouse')canvas.style.cursor=linkAt(e)?'pointer':'';return}
  if(drag.id!==e.pointerId)return;
  let dx=e.clientX-drag.x;
  if(!drag.dir){
    if(Math.abs(e.clientY-drag.y)>Math.max(7,Math.abs(dx))){drag=null;return}
    if(Math.abs(dx)<5)return;
    drag.dir=dx<0?1:-1;drag.to=neighbor(current,drag.dir);
  }
  const fraction=dragFraction(dx,drag.dir,Math.max(scale*(narrow?.9:1.4),1));
  drag.fraction=fraction;
  if(!motion.matches&&drag.to!==current){drag.amount=Math.min(.9999,fraction);request()}
});
function release(e){
  if(!drag||drag.id!==e.pointerId)return;
  const d=drag;drag=null;
  if(e.type==='pointerup'&&!d.dir&&d.link){corner=0;visit(d.link);return}
  const dir=e.type!=='pointerup'?0:!d.dir?d.tap:shouldCompleteDrag(d.fraction,performance.now()-d.time)?d.dir:0;
  settle(dir?neighbor(current,dir):current,false,d.dir?d:null);
}
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,release);
window.addEventListener('reader:scrub',e=>{drag=null;settle(e.detail,true)});
window.addEventListener('reader:goto',()=>{drag=null;settle(requestedSpread(),!!animation)});
window.addEventListener('reader:cover',()=>{book.reset();request()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)request()});
canvas.addEventListener('webglcontextlost',()=>{$('#render-note').textContent='正在恢复书页…'});
canvas.addEventListener('webglcontextrestored',()=>{book.reset();request()});
new ResizeObserver(resize).observe(canvas);
resize();
