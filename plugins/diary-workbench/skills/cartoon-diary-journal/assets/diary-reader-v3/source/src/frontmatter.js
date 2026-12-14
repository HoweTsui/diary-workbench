import {paperCanvas,handFont,loadImage} from './paper.js';

const center=450;
function sheet(){
  const canvas=paperCanvas(),ctx=canvas.getContext('2d');
  function text(str,x,y,size,width=690,align='center',color='#232326'){
    ctx.fillStyle=color;ctx.font=size+'px '+handFont;ctx.textAlign=align;
    ctx.fillText(str,x,y,width);
  }
  function rule(x,y,end){
    ctx.save();ctx.setLineDash([4,9]);ctx.lineWidth=2;ctx.strokeStyle='#828285';
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(end,y);ctx.stroke();ctx.restore();
  }
  return {canvas,ctx,text,rule};
}
function portrait(ctx,img,x,y,size){
  const ratio=size/Math.max(img.naturalWidth,img.naturalHeight);
  ctx.save();ctx.translate(x,y);ctx.scale(ratio,ratio);
  ctx.drawImage(img,-img.naturalWidth/2,-img.naturalHeight/2);ctx.restore();
}
export function frontMatter(index,library,hero,asset,coverImage){
  const {written,volumes,offset}=index;
  const counts=new Map();
  for(const e of written)for(const id of new Set(e.characterIds||[]))counts.set(id,(counts.get(id)||0)+1);
  const cast=library.characters.filter(c=>c!==hero && counts.has(c.id))
    .sort((a,b)=>counts.get(b.id)-counts.get(a.id)).slice(0,4);
  const dates=written.length?written[0].date.replaceAll('-','.')+'  —  '+written.at(-1).date.replaceAll('-','.'):'从第一篇日记开始';
  const positions=[[292,494],[614,494],[292,784],[614,784]];
  function hit(page,left,x,y){
    if(page.section==='intro'){
      if(left)return;
      if(y>975)return {spread:2};
      const i=positions.findIndex(([px,py])=>Math.abs(px-x)<125 && y>py-105 && y<py+158);
      if(cast[i])return {character:cast[i].id};
      return;
    }
    if(!page.volume)return;
    if(left){
      const i=Math.floor((y-305)/103);
      if(i>=0&&i<7&&x>100&&x<780&&volumes[group(page)+i])return {spread:group(page)+i+2};
    }else{
      const month=page.volume.months[Math.floor((y-214)/70)];
      if(month&&x>96&&x<827)return {spread:offset+1+month.start};
      if(y>1056)return {spread:offset+1+page.volume.months[0].start};
    }
  }
  function group(page){return Math.floor(volumes.indexOf(page.volume)/7)*7}
  async function render(page,left){
    const {canvas,ctx,text,rule}=sheet();
    if(page.section==='intro'){
      if(left){
        text('✦   扉  页   ✦',center,176,32);
        text(library.book.title,center,340,82);
        const image=await loadImage(coverImage()).catch(()=>null);
        if(image)portrait(ctx,image,center,667,530);
        text(dates,center,990,34);
        if(written.length)text('共 '+written.length+' 篇日记',center,1080,33);
      }else{
        text(cast.length?'这本日记里的我们':'写在前面',center,176,64);
        text(hero?'我是'+hero.name+'，这是我用图画和文字记下的日常。':'我把每天的小事，画成了这本日记。',center,282,36,672);
        if(cast.length){
          text('常和我一起出场的，还有',center,341,35);
          await Promise.all(cast.map(async(c,i)=>{
            const [x,y]=positions[i];
            const img=c.avatarSrc&&await loadImage(asset(c.avatarSrc)).catch(()=>null);
            ctx.save();ctx.beginPath();ctx.arc(x,y,93,0,Math.PI*2);ctx.fillStyle='white';ctx.fill();
            ctx.lineWidth=2;ctx.strokeStyle='#434345';ctx.stroke();ctx.clip();
            if(img)portrait(ctx,img,x,y,184);
            else text(c.name.slice(0,1),x,y+26,68);
            ctx.restore();text(c.name,x,y+144,38,245);
          }));
        }else{
          const img=await loadImage(coverImage()).catch(()=>null);
          if(img)portrait(ctx,img,center,649,484);
          text(library.book.title,center,938,49);
        }
        text('翻到目录  →',center,1080,40);
      }
    }else if(left){
      text('目  录',118,185,81,600,'left');
      text(dates,119,258,32,648,'left','#565659');
      volumes.slice(group(page),group(page)+7).forEach((v,i)=>{
        const y=370+i*103;
        text(v.year+' 年',120,y,48,216,'left');rule(323,y-10,530);
        text(v.count+' 篇',691,y,36,147,'right');
        text(v===page.volume?'●':'○',753,y-5,24);
      });
      text(written.length?'共 '+written.length+' 篇日记  ·  '+library.periods.length+' 个时期':'这一册，等你落笔',119,1090,35,652,'left');
    }else if(page.volume){
      const v=page.volume;
      text(v.year+' 年',115,164,68,430,'left');text('第 '+(volumes.indexOf(v)+1)+' / '+volumes.length+' 卷',809,157,31,265,'right');
      v.months.forEach((m,i)=>{
        const y=264+i*70;
        text(Number(m.key)+' 月',119,y,38,99,'left');
        const name=Array.from(m.title||'');
        text(name.length>10?name.slice(0,10).join('')+'…':name.join(''),244,y,34,373,'left');
        rule(629,y-9,677);text(m.count+' 篇',806,y,30,117,'right','#4d4d50');
      });
      text('从这一年的第一篇读起  →',center,1120,35);
    }else{
      text('目  录',center,333,70);
      text('还没有归档的日记',center,588,46);
      text('写下第一篇，目录就会从这里开始。',center,701,35);
    }
    return canvas;
  }
  return {render,hit};
}
