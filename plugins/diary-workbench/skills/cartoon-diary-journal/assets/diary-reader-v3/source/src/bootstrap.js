import "./style.css";
import {go,neighbor,requestedSpread,enableStaticReader} from "./reader.js";
import {data} from "./books.js";
const canvas=document.querySelector('#book-scene');
function fallback(){
  enableStaticReader();
  document.querySelector('#loading-card').hidden=true;
  document.querySelector('#previous-page').onclick=()=>go(neighbor(requestedSpread(),-1));
  document.querySelector('#next-page').onclick=()=>go(neighbor(requestedSpread(),1));
  window.addEventListener('keydown',e=>{
    if(e.target.matches('input,select,textarea')||document.querySelector('dialog[open]')||e.altKey||e.ctrlKey||e.metaKey)return;
    if(e.key==='Home')go(0);if(e.key==='End')go(data.entries.length+1);
    if(e.key==='ArrowRight')document.querySelector('#next-page').click();
    if(e.key==='ArrowLeft')document.querySelector('#previous-page').click();
  });
}
if(!canvas.getContext('webgl2',{antialias:true,alpha:true}))fallback();
else try {await import('./main.js');} catch(error){console.warn(error);fallback();}
