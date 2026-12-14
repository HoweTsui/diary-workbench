import {data,library,index as contentsIndex,pages,asset,front,back,textOf} from "./books.js";
import "./cover-editor.js";
import {filterEntries,spreadFromHash,entryHash} from "./model.js";
const $=s=>document.querySelector(s);
const key="diary-reader-v3:"+data.book.id;
let saved="";try{saved=localStorage.getItem(key)||"";}catch{}
let spread=spreadFromHash(location.hash,data.entries)??spreadFromHash(saved,data.entries)??0;
let staticReader=false;
let staticPage=null;
export const requestedSpread=()=>spread;
const latest=data.entries.findLastIndex(e=>!e.section&&!e.isBlank)+1;
const slider=$("#scrub"),hint=$("#scrub-label"),skip=$("#skip-blank");
let stops=[],scrubbing=false;
function stopsForBook(){
  stops=Array.from({length:data.entries.length+2},(_,i)=>i).filter(i=>!skip.checked||!data.entries[i-1]?.isBlank);
  slider.max=stops.length-1;
  track(spread);
}
try{skip.checked=localStorage.getItem(key+":skip")!=="false"}catch{skip.checked=true}
skip.onchange=()=>{stopsForBook();try{localStorage.setItem(key+":skip",String(skip.checked))}catch{}};
export function neighbor(index,dir){
  let dest=index+dir;
  if(skip.checked)while(data.entries[dest-1]?.isBlank)dest+=dir;
  return Math.min(data.entries.length+1,Math.max(0,dest));
}
const labelOf=index=>index===0?"封面":data.entries[index-1]?.date||data.entries[index-1]?.title||"封底";
stopsForBook();
function track(index){
  slider.value=stops.findIndex(i=>i>=index);slider.setAttribute("aria-valuetext",labelOf(index));
  slider.style.setProperty("--progress",slider.value/Number(slider.max)*100+"%");
}
slider.oninput=()=>{
 const index=stops[Number(slider.value)];
 scrubbing=true;track(index);hint.hidden=false;
 const e=data.entries[index-1];
 hint.textContent=labelOf(index)+(e?.date?" · "+(e.isBlank?"留白":e.title):e?.volume?" · "+e.volume.year:"");
 window.dispatchEvent(new CustomEvent("reader:scrub",{detail:index}));
};
function finishScrub(cancel){
 if(!scrubbing)return;
 scrubbing=false;hint.hidden=true;
 go(cancel?spread:stops[Number(slider.value)]);
}
slider.onchange=slider.onpointerup=slider.onblur=()=>finishScrub(false);
slider.onpointercancel=()=>finishScrub(true);
const volume=$("#volume");
contentsIndex.volumes.forEach((v,i)=>volume.add(new Option(v.year+" 年",i+2)));
volume.onchange=()=>go(Number(volume.value));
$("#toc-page").onclick=()=>go(2);
$("#home-page").onclick=()=>go(0);
$("#latest-page").onclick=()=>go(latest);

export function onSpread(value){
 if(!scrubbing){
   spread=value;
   track(value);hint.hidden=true;
 }
 $("#home-page").disabled=value===0;$("#latest-page").disabled=!latest||value===latest;
 const page=data.entries[value-1],e=page?.section?null:page;
 $("#toc-page").disabled=value===2;
 volume.hidden=!page?.volume||volume.length<2;
 if(!volume.hidden)volume.value=value;
 $("#entry-title").textContent=e?(e.isBlank?"留白日":e.title):page?.title||"";
 $("#entry-title").hidden=!page;
 $("#period-label").textContent=e?e.date:page?.volume?page.volume.year+" 年 · "+page.volume.count+" 篇日记":value>data.entries.length?"这一册，已读完":contentsIndex.written.length+" 篇日记 · "+data.periods.length+" 个时期";
 const hash=page?.section?"#"+page.section+(page.volume?"="+page.volume.year:""):e?entryHash(e.id):value===0?"#cover":"#back";
 if(!scrubbing){
   history.replaceState(null,"",hash);try{localStorage.setItem(key,hash);}catch{}
 }
 $("#entry-characters").replaceChildren();
 for(const id of e?.characterIds||[]){const c=data.characters.find(c=>c.id===id);if(!c)continue;const a=document.createElement("a");a.href="#character="+encodeURIComponent(id);a.textContent=c.name;a.onclick=ev=>{ev.preventDefault();resetFilters();$("#character-filter").value=id;renderResults();$("#contents").showModal();};$("#entry-characters").append(a);}
 $("#enlarge").hidden=!!page?.section||value>data.entries.length||Boolean(e?.isBlank);
 $("#read-text").hidden=!e||e.isBlank;
 $("#previous-page").disabled=value===0;
 $("#next-page").disabled=value>data.entries.length;
 $("#page-state").textContent=e?e.date:"按日期跳转";
 $("#page-state").setAttribute("aria-label",labelOf(value)+"，按日期跳转");
 renderStaticPage(page,value);
}
export function hitPage(value,left,x,y){
 const page=data.entries[value-1];
 return page?.section && pages.hit(page,left,x,y);
}
export function visit(link){
 if(link.character){
   resetFilters();$("#character-filter").value=link.character;renderResults();$("#contents").showModal();
 }else go(link.spread);
}
let paintToken=0;
async function renderStaticPage(entry,value){
 if(!staticReader||!staticPage)return;
 const token=++paintToken;
 staticPage.replaceChildren();
 if(entry?.section){
   const c=await pages.render(entry,false);
   if(token!==paintToken)return;
   c.className="static-poster";
   c.onclick=e=>{
     const link=hitPage(value,false,e.offsetX/c.clientWidth*900,e.offsetY/c.clientHeight*1200);
     if(link)visit(link);
   };
   staticPage.append(c);return;
 }
 if(entry?.isBlank){const date=document.createElement("p");date.className="static-blank-date";date.textContent=entry.date;staticPage.append(date);return;}
 const image=document.createElement("img");image.className="static-poster";
 if(entry){image.src=asset(entry.posterSrc);image.alt=entry.title;}
 else {image.src=value===0?front.toDataURL():back.toDataURL();image.alt=value===0?data.book.title:"日记本封底";}
 staticPage.append(image);
}
export function enableStaticReader(){
 if(staticReader)return;
 staticReader=true;$("#book-scene").hidden=true;
 staticPage=document.createElement("article");staticPage.id="static-reader";staticPage.setAttribute("aria-label","平面日记页");$(".stage").append(staticPage);
 renderStaticPage(data.entries[spread-1],spread);
}
export function go(value){scrubbing=false;spread=value;window.dispatchEvent(new Event("reader:goto"));onSpread(value);}
window.addEventListener("hashchange",()=>{const v=spreadFromHash(location.hash,data.entries);if(v!==null)go(v);else if(location.hash.startsWith("#character=")){const id=decodeURIComponent(location.hash.slice(11));resetFilters();$("#character-filter").value=id;renderResults();if(!$("#contents").open)$("#contents").showModal();}});
for(const [selector,items,label] of [["#period-filter",data.periods,"所有时期"],["#character-filter",data.characters,"所有人物"]]){const select=$(selector);select.add(new Option(label,""));for(const item of items)select.add(new Option(item.title||item.name,item.id));}
const dateField=$("#date-filter"),more=$("#show-more");
dateField.min=library.entries[0]?.date||"";dateField.max=library.entries.at(-1)?.date||"";
function resetFilters(){
  for(const id of ["#search","#period-filter","#character-filter","#date-filter"])$(id).value="";
}
function renderResults(limit=50){
 const date=dateField.value;
 const entries=filterEntries(library,{query:$("#search").value,period:$("#period-filter").value,character:$("#character-filter").value,date}).filter(e=>!e.isBlank||date).reverse();
 const list=document.createDocumentFragment();
 let month;
 for(const e of entries.slice(0,limit)){
   if(month!==e.date.slice(0,7)){
     month=e.date.slice(0,7);
     const h=document.createElement("h3");h.textContent=month.slice(0,4)+" 年 "+Number(month.slice(5))+" 月";list.append(h);
   }
   const a=document.createElement("a");a.href=entryHash(e.id);
   const day=document.createElement("small");day.textContent=e.date.slice(-2)+" 日";
   const title=document.createElement("strong");title.textContent=e.isBlank?"留白日":e.title;
   a.append(day,title);
   a.onclick=ev=>{ev.preventDefault();$("#contents").close();go(data.entries.indexOf(e)+1)};
   list.append(a);
 }
 $("#results").replaceChildren(list);
 $("#result-count").textContent=entries.length?(date?"匹配日期":entries.length+" 篇日记 · 从新到旧"):"没有匹配的日记";
 more.hidden=entries.length<=limit;more.onclick=()=>renderResults(limit+50);
 $("#jump-date").disabled=!date||!dateField.validity.valid;
}
for(const id of ["#search","#period-filter","#character-filter","#date-filter"])$(id).addEventListener("input",()=>renderResults());
$("#clear-filter").onclick=()=>{resetFilters();renderResults()};
$("#jump-date").onclick=()=>{
 const index=data.entries.findIndex(e=>e.date===dateField.value);
 if(index>=0){$("#contents").close();go(index+1)}
 else $("#result-count").textContent="这一天不在本册中";
};
dateField.onkeydown=e=>{if(e.key==="Enter")$("#jump-date").click()};
function showContents(pick){
 resetFilters();
 if(pick)dateField.value=data.entries[spread-1]?.date||"";
 renderResults();$("#contents").showModal();$("#contents").scrollTop=0;
 if(pick){dateField.focus();try{dateField.showPicker?.()}catch{}}
}
$("#contents-toggle").onclick=()=>showContents(false);
$("#page-state").onclick=()=>showContents(true);
document.querySelectorAll("[data-close]").forEach(b=>b.onclick=()=>b.closest("dialog").close());
$("#enlarge").onclick=()=>{const e=data.entries[spread-1];if(e?.isBlank)return;$("#poster-title").textContent=e?e.date+" · "+e.title:data.book.title;$("#poster-image").src=e?asset(e.posterSrc):front.toDataURL();$("#poster-image").alt=e?.title||data.book.title;$("#poster-image").classList.remove("actual");$("#zoom-toggle").textContent="原始尺寸";$("#poster-dialog").showModal();$(".poster-scroll").scrollTo(0,0);};
$("#zoom-toggle").onclick=()=>{$("#poster-image").classList.toggle("actual");$("#zoom-toggle").textContent=$("#poster-image").classList.contains("actual")?"适应窗口":"原始尺寸";};
$("#read-text").onclick=()=>{
 const e=data.entries[spread-1];if(!e||e.isBlank)return;
 $("#text-title").textContent=e.title;
 $("#text-date").textContent=e.date;
 $("#text-body").textContent=textOf(e);
 $("#text-dialog").showModal();$("#text-dialog").scrollTop=0;
};
onSpread(spread);
function syncTitle(){$("#book-name").textContent=data.book.title;document.title=data.book.title+" · 日记阅读器";}
syncTitle();
window.addEventListener("reader:cover",()=>{syncTitle();go(0);});
