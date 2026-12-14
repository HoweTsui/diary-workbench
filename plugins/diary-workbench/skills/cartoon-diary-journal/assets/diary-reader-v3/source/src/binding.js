import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {pageText,pageArt,back,data} from './books.js';

export const last=data.entries.length+1, W=1,H=4/3;
const boardW=1.029,boardH=H+.05,gap=.012,depth=.038,ring=.069;
const clamp=T.MathUtils.clamp;
const rows=Array.from({length:16},(_,i)=>(i-7.5)*.081);
const basic=options=>new T.MeshBasicMaterial(options);
function add(parent,geometry,material){
  const mesh=new T.Mesh(geometry,material);parent.add(mesh);return mesh;
}
function surface(map){
  map.colorSpace=T.SRGBColorSpace;
  map.anisotropy=2;
  return map;
}
function solid(w,h,r,d){
  const shape=new T.Shape(),x=-w/2,y=-h/2;
  shape.moveTo(x+r,y);shape.lineTo(-x-r,y);shape.quadraticCurveTo(-x,y,-x,y+r);
  shape.lineTo(-x,-y-r);shape.quadraticCurveTo(-x,-y,-x-r,-y);
  shape.lineTo(x+r,-y);shape.quadraticCurveTo(x,-y,x,-y-r);
  shape.lineTo(x,y+r);shape.quadraticCurveTo(x,y,x+r,y);
  const g=new T.ExtrudeGeometry(shape,{depth:d-.009,steps:1,bevelSegments:3,bevelThickness:.0045,bevelSize:.004,curveSegments:7});
  return g.translate(0,0,-(d-.009)/2);
}
function shadowMap(){
  const c=document.createElement('canvas');c.width=512;c.height=664;
  const ctx=c.getContext('2d');
  for(const [blur,color] of [[22,'#18181849'],[6,'#15151553']]){
    ctx.shadowBlur=blur;ctx.shadowColor=color;ctx.shadowOffsetY=6;
    ctx.beginPath();ctx.roundRect(36,37,440,586,22);ctx.fillStyle=color;ctx.fill();
  }
  return new T.CanvasTexture(c);
}
function binding(parent) {
  const loopsMaterial=new T.MeshLambertMaterial({color:0x77777a,emissive:0x202021});
  const loops=[],eyes=[];
  for(const y of rows){
    loops.push(new T.TorusGeometry(ring,.0056,10,36).rotateX(Math.PI/2).translate(0,y,0));
    for(const side of [-1,1])eyes.push(new T.CircleGeometry(.011,14).translate(side*ring,y,.002));
  }
  add(parent,mergeGeometries(loops),loopsMaterial);
  const eyesMesh=add(parent,mergeGeometries(eyes),basic({color:0x464648}));
  return eyesMesh;
}
// A leaf is inextensible along its width. Integrate tangent angles along
// the sheet, keeping the punched edge on the same path in both directions.
function leaf(parent,side){
  const geo=new T.PlaneGeometry(W,H,48,10), pos=geo.attributes.position;
  const uv=geo.attributes.uv;
  const colors=new T.BufferAttribute(new Float32Array(pos.count*3),3);
  geo.setAttribute('color',colors);
  if(side<0)for(let i=0;i<uv.count;i++)uv.setX(i,1-uv.getX(i));
  const mat=basic({side:side===1?T.FrontSide:T.BackSide,vertexColors:true});
  const mesh=add(parent,geo,mat);mesh.frustumCulled=false;
  mat.onBeforeCompile=shader=>{
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',T.ShaderChunk.map_fragment.replace('texture2D( map, vMapUv )','texture2D( map, vMapUv, -0.48 )'));
  };
  let previous='';
  return (map,t,stiff,shade=0,z=0,corner=0)=>{
    if(!mat.map!==!map)mat.needsUpdate=true;
    mat.map=map||null;
    const key=[t,stiff,shade,z,corner].join();
    if(key===previous)return;
    previous=key;
    const wave=Math.sin(t*Math.PI),dir=Math.cos(t*Math.PI);
    const exterior=stiff===side;
    const w=exterior?boardW:W,h=exterior?boardH:H;
    for(let j=0;j<=10;j++){
      const v=.5-j/10;
      let x=dir*gap,z0=z+wave*ring;
      for(let i=0;i<=48;i++){
        const u=i/48,k=j*49+i;
        const theta=Math.PI*t+(stiff?0:wave*(.60*(.5-u)+corner*v*.24*u));
        if(i){x+=Math.cos(theta)*w/48;z0+=Math.sin(theta)*w/48;}
        const round=exterior?.048:.015,edge=Math.max(0,round-Math.min(u,1-u)*w);
        const cut=round-Math.sqrt(Math.max(0,round*round-edge*edge));
        pos.setXYZ(k,x-side*(stiff?depth/2+.00045:.0004)*wave,v*(h-2*cut),z0+side*(stiff?depth/2+.00045:.0004)*dir);
        const ambient=1-.22*Math.exp(-u*19)-.035*(1-u);
        const cast=shade===0?0:.36*Math.sin(Math.PI*shade)*(1-clamp((u-shade+.23)/.48,0,1));
        const light=(exterior?1:ambient)*(1-.31*wave+.09*Math.sin(theta*2))-cast;
        colors.setXYZ(k,light,light,light);
      }
    }
    pos.needsUpdate=colors.needsUpdate=true;geo.boundingSphere=null;
  };
}
export function makeBook(root,invalidate) {
  const board=solid(boardW,boardH,.05,depth);
  const cloth=new T.MeshPhongMaterial({color:0x242426,shininess:13,specular:0x252526});
  const paper=solid(W-.006,H-.004,.015,.045),shadow=shadowMap();
  const eyes=binding(root);
  const sides=[-1,1].map(side=>{
    const stack=new T.Group();root.add(stack);
    const base=add(stack,board,cloth);base.position.set(side*(gap+boardW/2),0,-.066);
    const block=add(stack,paper,basic({color:0xdedbd0}));block.position.set(side*(gap+W/2),0,-.024);
    const edges=[];
    for(let i=0;i<5;i++){
      const x=side*(gap+W),y=-H/2,h=-.009*i-.004;
      edges.push(x,y+.012,h,x,-y-.012,h, x-side*.013,y,h,side*.024,y,h);
    }
    stack.add(new T.LineSegments(new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(edges,3)),new T.LineBasicMaterial({color:0xa9aaa2})));
    const shadowPlane=add(root,new T.PlaneGeometry(1.22,1.59),basic({map:shadow,transparent:true,depthWrite:false}));
    shadowPlane.position.set(base.position.x,-.014,-.09);
    const paint=leaf(stack,side);
    return {side,stack,base,shadowPlane,paint,page:stack.children.at(-1)};
  });
  const movable=new T.Group();root.add(movable);
  const cover=add(movable,board,cloth);
  const faces=[leaf(movable,1),leaf(movable,-1)];
  const cache=new Map();
  let wanted=new Set(),limit=0;
  function get(id){
    if(id<0||id>last*2-1)return null;
    wanted.add(id);
    let entry=cache.get(id);
    if(!entry){
      entry={};cache.set(id,entry);
      const index=Math.ceil(id/2);
      const source=id===last*2-1?back:id%2?pageText(index):pageArt(index);
      const finish=image=>{
        if(cache.get(id)!==entry)return;
        // Use the high resolution master for enlargement, a bounded copy for the GPU.
        if(image.width>limit){
          const small=document.createElement('canvas');small.width=limit;small.height=Math.round(limit*image.height/image.width);
          const ctx=small.getContext('2d');ctx.imageSmoothingQuality="high";
          ctx.drawImage(image,0,0,small.width,small.height);image=small;
        }
        const tex=surface(new T.Texture(image));tex.needsUpdate=true;entry.map=tex;
        invalidate();
      };
      if(source.then)source.then(finish).catch(()=>{if(cache.get(id)===entry){entry.failed=true;invalidate()}});
      else finish(source);
    }
    return entry.map;
  }
  return {
    reset(){for(const e of cache.values())e.map?.dispose();cache.clear()},
    pick(ray){
      for(const {stack,page,side} of sides){
        if(!stack.visible)continue;
        const hit=ray.intersectObject(page,false)[0];
        if(hit)return [side<0,hit.uv.x*900,(1-hit.uv.y)*1200];
      }
    },
    draw(n,t,next,corner,resolution,narrow){
      const target=resolution>900?1800:resolution>540?1200:900;
      if(target>limit){this.reset();limit=target}
      wanted=new Set();
      const turn=t>0;
      const opening=n===0,closing=turn&&next===last;
      const rigid=opening||closing;
      const wave=Math.sin(Math.PI*t),cos=Math.cos(Math.PI*t);
      const left=n>0||turn,right=n<last;
      eyes.visible=!narrow&&!opening&&!closing&&right;
      for(const {side,stack,base,paint,shadowPlane} of sides){
        const l=side<0;
        stack.visible=l?left&&(!narrow||closing||!right):right;
        shadowPlane.visible=stack.visible;
        shadowPlane.scale.x=1;
        shadowPlane.material.opacity=1;
        if(!stack.visible)continue;
        const underCover=l?(opening&&turn):(closing&&turn);
        const outer=l?n===last:n===0&&!turn;
        if(underCover){
          stack.visible=false;
          const reveal=Math.max(0,l?-cos:cos);
          shadowPlane.scale.x=reveal;shadowPlane.material.opacity=reveal*reveal;
          shadowPlane.position.x=base.position.x*reveal;
          continue;
        }
        shadowPlane.position.x=base.position.x;
        const id=l?n*2-1:next*2;
        paint(get(id),l?1:0,outer?side:0,turn?Math.max(0,l?-cos:cos):0,outer?depth/2+.002:0);
      }
      movable.visible=turn||!left||!right;
      cover.visible=rigid||!turn;
      if(movable.visible){
        const angle=turn?Math.PI*t:left?Math.PI:0;
        const axis=turn?(opening?1:closing?-1:0):0;
        const z=turn?.001+(axis?(.002+depth/2)*axis*cos:0):depth/2+.002;
        const mid=gap+boardW/2;
        cover.rotation.y=-angle;
        cover.position.set(mid*Math.cos(angle),0,z+(boardW/2+ring)*Math.sin(angle));
        if(turn){
          faces[0](get(n*2),t,axis,0,z,corner);
          faces[1](get(next*2-1),t,axis,0,z,corner);
        }
        movable.children[1].visible=movable.children[2].visible=turn;
      }
      // Keep the two adjacent spreads warm. No work scales with library length.
      const here=t>.5?next:n;
      if(!turn)for(let i=here-1;i<=here+1;i++){get(2*i-1);get(2*i)}
      else for(const id of cache.keys())if(Math.abs(id-2*here)<=4)wanted.add(id);
      for(const [id,item] of cache)if(!wanted.has(id)){item.map?.dispose();cache.delete(id)}
      const active=[here*2-1,here*2].map(id=>cache.get(id)).filter(Boolean);
      return {loading:active.some(e=>!e.map&&!e.failed),failed:active.some(e=>e.failed),count:cache.size};
    }
  };
}
