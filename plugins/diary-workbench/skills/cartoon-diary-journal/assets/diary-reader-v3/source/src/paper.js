export const handFont = '"Yozai"';
export const fontReady = document.fonts.load('32px Yozai', '纸上小日子快乐日记').then(faces => {
  if (!faces.length) throw new Error("手写字体未加载，请刷新重试");
  return document.fonts.ready;
}).catch(()=>undefined);

export function paperCanvas() {
  const canvas = document.createElement("canvas");
  canvas.width = 1800;
  canvas.height = 2400;
  const ctx = canvas.getContext("2d");
  ctx.scale(2, 2);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 900, 1200);
  ctx.strokeStyle = "rgba(124,207,223,.27)";
  ctx.lineWidth = 1.5;
  for (let y = 70; y < 1170; y += 58) {
    ctx.beginPath(); ctx.moveTo(30, y); ctx.lineTo(870, y); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(58, 28); ctx.lineTo(58, 1170); ctx.stroke();
  return canvas;
}

export async function loadImage(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

// Procedural book cloth and paper edges. A fixed seed keeps the cover stable in the editor.
function random(seed) {
  return () => ((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
function line(c, pts, color, width) {
  c.beginPath(); c.moveTo(...pts[0]); for(const p of pts.slice(1)) c.lineTo(...p);
  c.strokeStyle=color; c.lineWidth=width; c.stroke();
}
function cloth(c) {
  const rnd=random(97);
  let g=c.createLinearGradient(0,0,820,1170);
  g.addColorStop(0,'#4b4b4d');g.addColorStop(.53,'#303033');g.addColorStop(1,'#202022');
  c.fillStyle=g;c.fillRect(0,0,900,1200);
  const swatch=document.createElement("canvas");swatch.width=swatch.height=180;
  const t=swatch.getContext('2d');
  for(let i=0;i<180;i+=3) {
    t.fillStyle='rgba(233,233,233,'+(.04+rnd()*.085)+')'; t.fillRect(i,0,1.2,180);
    t.fillStyle='rgba(12,12,12,'+(.06+rnd()*.105)+')'; t.fillRect(0,i,180,1.5);
  }
  for(let i=0;i<3200;i++){t.fillStyle=rnd()>.5?'#10101030':'#ffffed27';t.fillRect(rnd()*180,rnd()*180,1,2+rnd()*4)}
  c.fillStyle=c.createPattern(swatch,'repeat');c.fillRect(0,0,900,1200);
  g=c.createLinearGradient(0,0,98,0);
  for(const [u,v] of [[0,'#14141655'],[.55,'#15151536'],[.71,'#fafafa1a'],[.79,'#10101075'],[.9,'#fafafa19'],[1,'#20202200']])g.addColorStop(u,v);
  c.fillStyle=g;c.fillRect(0,0,98,1200);
  c.beginPath(); c.roundRect(19,19,862,1162,32);
  c.strokeStyle='#14141466'; c.lineWidth=5;c.stroke();
  c.setLineDash([9,8]);c.lineWidth=2.6;c.strokeStyle='#dedbd4ae';c.stroke();c.setLineDash([]);
}
function sparkle(c,x,y,r,col) {
  c.beginPath();for(let i=0;i<8;i++){const a=i*Math.PI/4,d=i%2?r*.33:r;c.lineTo(x+Math.cos(a)*d*.78,y+Math.sin(a)*d)}
  c.closePath();c.fillStyle=col;c.fill();
}
function label(c,s,y,size,maxWidth,color) {
  c.save();c.translate(479,y); c.rotate(-.057);c.textAlign='center';c.textBaseline='middle';
  c.font=size+'px '+handFont;c.lineJoin='round';
  const chars=Array.from(s), widths=chars.map(ch=>c.measureText(ch).width+size*.042);
  const width=widths.reduce((a,b)=>a+b,0), scale=Math.min(1,maxWidth/width);
  c.scale(scale,scale);let x=-width/2;
  chars.forEach((ch,i)=>{
    c.save();c.translate(x+widths[i]/2,size*[-.04,.034,-.012,.048,-.024][i%5]);c.rotate([-.1,.09,-.05,.1,-.1][i%5]);
    c.lineWidth=size*.092;c.strokeStyle='#131313';c.strokeText(ch,3,8);
    c.lineWidth=size*.057;c.strokeStyle=c.fillStyle=color;c.strokeText(ch,0,0);c.fillText(ch,0,0);
    c.restore();x+=widths[i];
  });c.restore();
}
function tape(c,x,y,angle) {
  c.save();c.translate(x,y);c.rotate(angle);
  const g=c.createLinearGradient(0,-33,0,33);
  ['#ffffefa3','#e1ded970','#fffef9a0','#ebe9e468','#fffefaaf'].forEach((v,i)=>g.addColorStop(i/4,v));
  c.fillStyle=g;c.beginPath();c.moveTo(-100,-33);c.lineTo(100,-33);
  for(let i=0;i<22;i++) c.lineTo(100+(i%2)*4,-30+i*3);
  for(let i=0;i<22;i++) c.lineTo(-100+(i%2)*4,33-i*3);
  c.closePath();c.fill();c.strokeStyle='#fffbe676';c.lineWidth=1.8;c.stroke();
  line(c,[[-90,-25],[25,-25]],'#fff9dcb0',2);line(c,[[35,26],[94,26]],'#fff9dcb0',2);
  c.restore();
}
export function backCanvas(title) {
  const canvas=paperCanvas(),c=canvas.getContext('2d');
  c.save();c.translate(900,0);c.scale(-1,1);cloth(c);c.restore();
  sparkle(c,406,535,34,'#dddcd8');sparkle(c,448,504,14,'#fffef8');
  c.textAlign='center';c.fillStyle='#fffef8';c.font='46px '+handFont;
  c.fillText(title,420,636,700);c.font='29px '+handFont;c.fillStyle='#dcdad4';c.fillText('把日常，慢慢收藏。',420,703);
  return canvas;
}
export async function coverCanvas(title, source) {
  await fontReady;
  const image=await loadImage(source), canvas=paperCanvas(), c=canvas.getContext('2d');
  cloth(c);c.lineCap='round';
  const parts=title.match(/^([A-Za-z0-9 ]+)(的.+)$/u);
  if(parts){label(c,parts[1],164,180,547,'#fffef9');label(c,parts[2],333,132,580,'#e3e0da')}
  else if(Array.from(title).length>5){const chars=Array.from(title),mid=Math.ceil(chars.length/2);label(c,chars.slice(0,mid).join(''),170,145,615,'#fffef9');label(c,chars.slice(mid).join(''),329,131,598,'#e3e0da')}
  else label(c,title,248,156,635,'#fffef9');
  for(const [x,y,r] of [[158,216,29],[185,170,12],[781,110,24],[811,164,12],[819,364,27],[143,415,16],[732,1141,15]])sparkle(c,x,y,r,'#e7e5e0');
  c.save();c.translate(475,771);c.rotate(.064);
  const pts=[[-300,-313],[-96,-326],[60,-302],[248,-318],[302,-280],[294,12],[314,195],[292,306],[111,327],[79,312],[-123,328],[-287,300],[-310,27]];
  const rnd=random(777);
  c.beginPath();pts.forEach(([x,y],i)=>{
    const [xx,yy]=pts[(i+1)%pts.length],steps=Math.ceil(Math.hypot(xx-x,yy-y)/4);
    for(let j=0;j<steps;j++)c.lineTo(x+(xx-x)*j/steps+8*rnd(),y+(yy-y)*j/steps+8*rnd());
  });c.closePath();
  c.save();c.shadowColor='#131313d9';c.shadowBlur=30;c.shadowOffsetY=18;c.shadowOffsetX=5;
  c.fillStyle='#fffefb';c.fill();c.restore();
  c.save();c.clip();
  for(let i=-278;i<328;i+=45)line(c,[[-320,i],[330,i]],'#a8dbe5',1.65);
  line(c,[[-239,-345],[-239,350]],'#a8dbe5',1.7);
  for(let i=0;i<4500;i++){c.fillStyle='#82604010';c.fillRect(rnd()*640-320,rnd()*655-325,1+rnd()*3,1)}
  c.restore();
  const hero=source.includes('identity-cards/'), size=hero?713:515;
  const scale=Math.min(size/image.naturalWidth,size/image.naturalHeight);
  const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
  c.save();c.rotate(-.064);c.drawImage(image,-w/2-(hero?10:0),-h/2-(hero?20:0),w,h);c.restore();
  if(hero){
    for(let i=0;i<3;i++)line(c,[[121+12*i,-183+24*i],[143+24*i,-230+43*i]],'#282828',6);
    for(const [x,y,r] of [[-154,-106,25],[-178,-68,12],[136,105,22],[165,71,10]])sparkle(c,x,y,r,'#353535');
    line(c,[[-122,263],[-36,260],[99,256]],'#303030',4);
  }
  tape(c,-262,-270,-.75);tape(c,265,-265,.83);tape(c,-260,266,.73);tape(c,260,266,-.79);
  c.restore();return canvas;
}
