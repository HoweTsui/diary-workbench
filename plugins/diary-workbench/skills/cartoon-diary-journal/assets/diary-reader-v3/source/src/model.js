export function filterEntries(data, {query="", period="", character="", date=""} = {}) {
  const q=query.trim().toLocaleLowerCase();
  return data.entries.filter(e => (!period || e.periodId===period) && (!character || e.characterIds?.includes(character)) && (!date || e.date===date) && [e.date,e.title,e.summary,e.content,e.body,...(e.tags||[]),...(e.characterIds||[]).map(id=>data.characters?.find(c=>c.id===id)?.name||id)].join(" ").toLocaleLowerCase().includes(q));
}
export function spreadFromHash(hash, entries) {
  if(hash==="#cover") return 0;
  if(hash==="#intro" && entries[0]?.section==="intro")return 1;
  if(/^#contents(?:=\d{4})?$/.test(hash)){
    const i=entries.findIndex(e=>e.section==="contents" && (hash==="#contents" || e.volume?.year===hash.slice(10)));
    return i<0?null:i+1;
  }
  if(hash==="#back") return entries.length+1;
  if(!hash.startsWith("#entry=")) return null;
  try {const i=entries.findIndex(e=>e.id===decodeURIComponent(hash.slice(7))); return i<0?null:i+1;} catch{return null;}
}
export function entryHash(id){return "#entry="+encodeURIComponent(id);}
export function contain(w,h,W,H){const s=Math.min(W/w,H/h);return {x:(W-w*s)/2,y:(H-h*s)/2,width:w*s,height:h*s};}

// Keep front matter out of search, day counts, persisted entry IDs and archive data.
export function makeIndex(entries) {
  const years=new Map(), written=[];
  entries.forEach((entry,i)=>{
    if(entry.isBlank)return;
    written.push(entry);
    const year=entry.date.slice(0,4), key=entry.date.slice(5,7);
    if(!years.has(year))years.set(year,{year,months:[],count:0});
    const volume=years.get(year);
    volume.count++;
    if(volume.months.at(-1)?.key!==key){
      const title=(entry.title||'').replace(/^\d{4}-\d{2}-\d{2}\s*/, '').replace(/（预览）$/, '');
      const caption=title && title!=='日记'?title:entry.summary?.split(/[。！？\n]/)[0]||entry.date;
      volume.months.push({key,start:i,count:0,title:caption});
    }
    volume.months.at(-1).count++;
  });
  const volumes=[...years.values()].reverse();
  const prefix=[{section:"intro",title:"扉页"},{section:"contents",title:"目录",volume:volumes[0]}];
  for(const volume of volumes.slice(1))prefix.push({section:"contents",title:"目录",volume});
  return {spreads:[...prefix,...entries],offset:prefix.length,volumes,written};
}
