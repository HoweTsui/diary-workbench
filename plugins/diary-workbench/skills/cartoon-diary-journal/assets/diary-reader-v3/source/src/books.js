import {fontReady,handFont,paperCanvas,coverCanvas,backCanvas,loadImage} from "./paper.js";
import {readCover} from "./cover-store.js";
import {makeIndex} from './model.js';
import {frontMatter} from './frontmatter.js';
export const library = await fetch(import.meta.env.BASE_URL+"data/manifest.json").then(r=>{if(!r.ok)throw Error("日记清单加载失败");return r.json();});
export const index=makeIndex(library.entries);
export const data={...library,entries:index.spreads};
export const asset = path => import.meta.env.BASE_URL+"data/"+path;
const hero=data.characters.find(c=>c.id===data.protagonistId);
export const defaultCover = {title:data.book.title,image:asset((hero?.profile?.identity?.status==='confirmed' && (hero.profile.avatar?.fullBodySrc||hero.avatarSrc))||data.book.coverImageSrc||data.book.coverSrc)};
export let customCover=await readCover(data.book.id).catch(()=>null);
export let front,back;
export async function rebuildCover(value) {
  const settings=value||defaultCover;
  const next=await coverCanvas(settings.title,settings.image);
  customCover=value;data.book.title=settings.title;front=next;back=backCanvas(settings.title);
}
await fontReady;
await rebuildCover(customCover).catch(()=>rebuildCover(null));
export const pages=frontMatter(index,library,hero,asset,()=>customCover?.image||defaultCover.image);
const cast=new Map(data.characters.map(c=>[c.id,c.name]));
export function textOf(entry){return entry?.body||entry?.content||entry?.summary||""}
export function pageText(number) {
  if(data.entries[number-1].section)return pages.render(data.entries[number-1],true);
  const e=data.entries[number-1],paper=paperCanvas(),c=paper.getContext('2d');
  c.fillStyle='#343436';c.font="30px "+handFont;c.fillText(e.date,87,121);
  if(e.isBlank)return paper;
  c.fillStyle="#171715";c.font="49px "+handFont;c.fillText(e.title,84,235,728);
  c.font="32px "+handFont;
  const rows=[];
  for(const para of textOf(e).split(/\n+/)) {
    let row="";
    for(const ch of para){
      if(c.measureText(row+ch).width>713){rows.push(row);row=""}
      row+=ch;
    }
    if(row)rows.push(row);
    if(rows.length>13)break;
  }
  rows.slice(0,13).forEach((row,i)=>c.fillText(i===12&&rows.length>13?row.slice(0,-1)+"…":row,87,350+58*i));
  c.font='24px '+handFont;c.fillStyle='#575759';
  c.fillText((e.characterIds||[]).map(id=>cast.get(id)||id).join(' · '),87,1111,604);
  c.textAlign="right";c.fillText(String(number-index.offset).padStart(2,'0'),812,1111);
  return paper;
}
export async function pageArt(index){
  if(index===0)return front;
  const e=data.entries[index-1];
  if(e.section)return pages.render(e,false);
  if(e.isBlank)return paperCanvas();
  return loadImage(asset(e.posterSrc));
}
