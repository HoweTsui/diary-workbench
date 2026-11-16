// Workbench-only visibility adapter. Geometry, materials and flip timing stay intact.
export function installReaderVisibility(book) {
  if (book.workbenchVisibility) return;
  book.workbenchVisibility = true;
  const original = book.flipPages;
  book.flipPages = function (...args) {
    const current = Math.floor(this.progress);
    this.pages.forEach((sheet, index) => {
      // Retain both outer covers and neighboring surfaces, including reverse drags.
      sheet.visible = index === 0 || index === this.pages.length - 1 || Math.abs(index - current) <= 2;
      if (!sheet.visible) sheet.workbenchSleep?.();
    });
    for (const sheet of this.pages) if (sheet.visible) sheet.workbenchEnsure?.();
    return original.apply(this, args);
  };
}

export function deferredReaderSheet(Group, Sheet) {
  const pool = [];
  return class extends Group {
    constructor(subdivisions) {
      super(); this.subdivisions = subdivisions; this.materials = [];
      this.emptyPage = { geometry: { computeVertexNormals() {} } };
    }
    get page() { return this.paper?.page || this.emptyPage; }
    workbenchEnsure() {
      if (this.paper) return;
      this.paper = pool.pop() || new Sheet(this.subdivisions); this.add(this.paper);
      this.materials.forEach((material, side) => this.paper.setPageMaterial(material, side));
      if (this.pose) this.paper.flip(...this.pose);
      this.paper.page.geometry.computeVertexNormals();
    }
    workbenchSleep() {
      if (!this.paper) return;
      this.remove(this.paper); this.paper.reset(); pool.push(this.paper); this.paper = null;
    }
    flip(...args) {
      this.pose = args;
      if (!this.visible) return;
      this.workbenchEnsure(); this.paper.flip(...args);
    }
    setPageMaterial(material, side) { this.materials[side] = material; this.paper?.setPageMaterial(material, side); }
    reset() { this.workbenchSleep(); this.materials = []; this.pose = null; }
    dispose() { this.workbenchSleep(); }
  };
}

// String coercion keeps the original image dialog/static fallback compatible.
export function lazyReaderPage(paint) {
  let value;
  return {
    toString() { return value ??= paint(); },
    startsWith(...args) { return String(this).startsWith(...args); },
    replace(...args) { return String(this).replace(...args); },
    release() { value = undefined; },
  };
}

// The engine still owns every physical sheet; only its materials are streamed.
export function installReaderTextures(book, options) {
  const { load, release, notify } = options;
  let placeholder, edition, generation = 0, active = 0, queued = false;
  let wanted = new Set();
  const cache = new Map();
  const original = book.flipPages;
  function discard(record) {
    if (record.material && record.material !== placeholder) release(record.edition.id, record.source, record.material);
    record.source?.release?.();
  }
  function update() {
    queued = false;
    if (!edition || !book.pages.length) return;
    // During a long animated jump, prepare the destination, not every passed
    // page. Physical sheets still follow the unmodified animation progress.
    const current = Math.floor(Number.isFinite(book.currentPage) ? book.currentPage / 2 : book.progress), sheets = book.pages.length;
    wanted = new Set();
    for (let sheet = 0; sheet < sheets; sheet++) {
      if (sheet !== 0 && sheet !== sheets - 1 && Math.abs(sheet - current) > 2) continue;
      for (const index of [sheet * 2, sheet * 2 + 1]) if (index < edition.pages.length) wanted.add(index);
    }
    for (const [index, record] of cache) {
      if (wanted.has(index)) continue;
      cache.delete(index); discard(record);
      book.pages[Math.floor(index / 2)]?.setPageMaterial(placeholder, index % 2 ? 0 : 1);
    }
    pump();
  }
  function pump() {
    const order = [...wanted].sort((a, b) => Math.abs(a / 2 - book.progress) - Math.abs(b / 2 - book.progress));
    for (const index of order) {
      if (active >= 2) break;
      if (cache.has(index)) continue;
      const record = { edition, source: edition.pages[index], generation };
      cache.set(index, record); active++;
      // Defer rasterization so a date jump/flip can paint before texture work.
      Promise.resolve().then(() => load(record.edition.id, record.source)).then(material => {
        record.material = material;
        if (record.generation !== generation || cache.get(index) !== record || !wanted.has(index)) { discard(record); return; }
        book.pages[Math.floor(index / 2)]?.setPageMaterial(material, index % 2 ? 0 : 1);
      }).catch(() => { record.material = placeholder; }).finally(() => { active--; pump(); });
    }
    const pending = [...wanted].some(index => !cache.get(index)?.material);
    notify(pending, cache.size, active);
  }
  book.flipPages = function (...args) {
    const result = original.apply(this, args);
    if (!queued) { queued = true; queueMicrotask(update); }
    return result;
  };
  return {
    open(value) {
      generation++; edition = value; wanted = new Set(); placeholder = options.placeholder;
      for (const record of cache.values()) discard(record);
      cache.clear();
      return value.pages.map(() => placeholder);
    },
  };
}

export function adaptReaderScript(source) {
  if (source.includes('/* workbench-reader-lazy-pages */')) return source;
  if (source.includes('const E=[];c.entries.forEach') && source.includes('E.push(et(t.date),nt())')) {
    return '/* workbench-reader-lazy-pages */\n' + lazyReaderPage.toString() + '\n' + source
      .replace('E.push(et(t.date),nt())', 'E.push(lazyReaderPage(()=>et(t.date)),lazyReaderPage(()=>nt()))')
      .replace('E.push(O(t.title,', 'E.push(lazyReaderPage(()=>O(t.title,')
      .replace('],n),"data/"+t.posterSrc)', '],n)),"data/"+t.posterSrc)')
      .replace('...E,O("把日常，慢慢收藏。"', '...E,lazyReaderPage(()=>O("把日常，慢慢收藏。"')
      .replace('],"终")]', '],"终"))]');
  }
  if (source.includes('/* workbench-reader-visibility */')) return source;
  const instance = source.match(/\b(?:const|let)\s+([\w$]+)=new [\w$]+\(\{flipDuration:/)?.[1];
  if (!instance) return source;
  // Exact known engine boundary: no engine, paper geometry or timing rewrite.
  const eager = 'const n=await Promise.all(i.pages.map(r=>eg(i.id,r)));';
  const anchor = 'let qi=null,Ma=performance.now();';
  if (source.includes(eager) && source.includes(anchor) && source.includes('const n=e.startsWith("data:")?e:')) {
    const setup = `(${installReaderVisibility.toString()})(${instance});
    const workbenchSheet=(${deferredReaderSheet.toString()})(Vi,Om);
    const workbenchTextures=(${installReaderTextures.toString()})(${instance},{
      get placeholder(){return Sa},load:(id,source)=>{const pending=eg(id,source);bi.get(id)?.delete(source);return pending},
      release:(id,source,material)=>{bi.get(id)?.delete(source);material.map?.dispose();material.dispose()},
      notify:(pending,resident,active)=>{Et.dataset.workbenchTextures=pending?'loading':'ready';Et.dataset.workbenchSheets=String(${instance}.pages.filter(sheet=>sheet.paper).length);Et.dataset.workbenchResident=String(resident);Et.dataset.workbenchLoading=String(active);const note=document.querySelector('#render-note');if(pending&&!note.textContent)note.textContent='正在读取当前书页…';if(!pending&&note.textContent==='正在读取当前书页…')note.textContent='';Pt()}
    });`;
    // The placeholder getter is read by open(), after Sa is initialized.
    source = source.replace(anchor, anchor + '\n' + setup);
    source = source.replace('a||(a=new Om(this._pageSubdivisions))', 'a||(a=new workbenchSheet(this._pageSubdivisions))');
    source = source.replace(eager, 'const n=workbenchTextures.open(i);');
    source = source.replace('const n=e.startsWith("data:")?e:', 'const n=String(e).startsWith("data:")?String(e):');
  }
  return source + '\n/* workbench-reader-visibility */\n;(' + installReaderVisibility.toString() + ')(' + instance + ');\n';
}
